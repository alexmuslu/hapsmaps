import json
from pathlib import Path

import azure.functions as func
import psycopg
import pytest
import yaml
from jsonschema import Draft202012Validator
from openapi_spec_validator import validate

import function_app
from hapsapi import database

SPEC = yaml.safe_load((Path(__file__).resolve().parents[1] / "openapi.yaml").read_text())
FUNCTIONS = {function.get_function_name(): function for function in function_app.app.get_functions()}


def call(name, params=None, **route_params):
    request = func.HttpRequest(method="GET", url=f"/api/v1/{name}", params=params or {}, route_params=route_params, body=b"")
    return FUNCTIONS[name].get_user_function()(request)


def body_of(response, schema, status=200):
    assert response.status_code == status
    body = json.loads(response.get_body())
    Draft202012Validator({"$ref": f"#/components/schemas/{schema}", "components": SPEC["components"]}).validate(body)
    return body


def problem_of(response, status):
    assert response.mimetype == "application/problem+json"
    assert response.headers["Cache-Control"] == "no-store"
    body = body_of(response, "Problem", status)
    assert body["status"] == status
    return body


def test_openapi_document_is_valid():
    validate(SPEC)


def test_every_documented_path_has_a_function():
    routes = {
        f"/{binding.route.removeprefix('v1/')}"
        for function in FUNCTIONS.values()
        for binding in function.get_bindings()
        if getattr(binding, "route", None)
    }
    assert routes == set(SPEC["paths"])


def test_openapi_document_is_served():
    response = call("openapi")
    assert response.status_code == 200
    assert yaml.safe_load(response.get_body()) == SPEC


def test_list_pages_through_every_place_once(published):
    seen, params = [], {"limit": "2"}
    for _ in range(3):
        page = body_of(call("list_places", params), "PlacePage")
        seen += [place["id"] for place in page["data"]]
        params = {"limit": "2", "cursor": page["next_cursor"]}
    assert page["next_cursor"] is None
    assert seen == [f"place-{number}" for number in range(1, 6)]


def test_list_is_cacheable_and_keeps_details(published):
    response = call("list_places")
    place = body_of(response, "PlacePage")["data"][0]
    assert response.headers["Cache-Control"] == "public, max-age=300"
    assert place["name"] == "Café 1"
    assert place["phones"] == ["+6491234567"]
    assert place["coordinates"] == {"lon": 174.765, "lat": -36.848}


def test_list_by_ids_leaves_out_unknown_ids(published):
    page = body_of(call("list_places", {"ids": "place-4,missing,place-2"}), "PlacePage")
    assert [place["id"] for place in page["data"]] == ["place-2", "place-4"]


def test_list_of_another_region_is_empty(published):
    assert body_of(call("list_places", {"region": "wellington"}), "PlacePage") == {"data": [], "next_cursor": None}


@pytest.mark.parametrize(
    "params",
    [
        {"limit": "0"},
        {"limit": "101"},
        {"limit": "ten"},
        {"cursor": "***"},
        {"cursor": "_w"},
        {"ids": ""},
        {"ids": "a,b'; DROP TABLE places"},
        {"ids": ",".join(f"id-{number}" for number in range(101))},
        {"region": "Auckland CBD"},
        {"page": "2"},
    ],
)
def test_bad_list_parameters_are_rejected_without_a_database(params):
    problem_of(call("list_places", params), 400)


def test_get_place(published):
    assert body_of(call("get_place", id="place-3"), "Place")["slug"] == "cafe-3"


def test_unknown_place_is_not_found(published):
    assert problem_of(call("get_place", id="missing"), 404)["title"] == "Not Found"


def test_bad_place_id_is_rejected():
    problem_of(call("get_place", id="a b"), 400)


def test_health_reports_the_publication(published):
    response = call("health")
    assert body_of(response, "Health")["release"] == "2026-12-16.0"
    assert response.headers["Cache-Control"] == "no-store"


def test_health_fails_when_nothing_is_published(empty_database):
    problem_of(call("health"), 503)


def test_unreachable_database_answers_503(monkeypatch):
    monkeypatch.setenv("HAPSMAPS_DATABASE_URL", "postgresql://nobody@127.0.0.1:1/none")
    pool = database.pool()
    pool.timeout = 1
    response = call("health")
    problem_of(response, 503)
    assert response.headers["Retry-After"] == "10"


def test_unexpected_errors_do_not_leak_details():
    assert "HAPSMAPS_DATABASE_URL" not in problem_of(call("health"), 500)["detail"]


def test_connections_are_read_only(published):
    with pytest.raises(psycopg.errors.ReadOnlySqlTransaction):
        with database.pool().connection() as conn:
            conn.execute("DELETE FROM places.published")


def test_entra_token_is_used_as_the_password(monkeypatch):
    class Credential:
        def get_token(self, scope):
            assert scope == database.TOKEN_SCOPE
            return type("Token", (), {"token": "secret-token"})

    monkeypatch.setattr(database, "credential", Credential)
    assert "password" not in database.connection_kwargs()
    monkeypatch.setenv("HAPSMAPS_DATABASE_AUTH", "entra")
    assert database.connection_kwargs()["password"] == "secret-token"
