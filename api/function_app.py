import functools
import json
import logging
from pathlib import Path

import azure.functions as func
import psycopg
from psycopg_pool import PoolTimeout

from hapsapi import places
from hapsapi.database import pool
from hapsapi.problems import Problem
from hapsapi.requests import encode_cursor, parse_list_query, parse_place_id

PLACES_CACHE = "public, max-age=300"
NO_STORE = "no-store"
OPENAPI_PATH = Path(__file__).with_name("openapi.yaml")

app = func.FunctionApp(http_auth_level=func.AuthLevel.ANONYMOUS)


def json_response(body, status=200, cache=NO_STORE, mimetype="application/json", headers=None):
    return func.HttpResponse(
        json.dumps(body, ensure_ascii=False, separators=(",", ":")),
        status_code=status,
        mimetype=mimetype,
        charset="utf-8",
        headers={"Cache-Control": cache, "X-Content-Type-Options": "nosniff", **(headers or {})},
    )


def problem_response(problem):
    return json_response(problem.body(), problem.status, mimetype="application/problem+json", headers=problem.headers)


def endpoint(handler):
    @functools.wraps(handler)
    def wrapper(req):
        try:
            return handler(req)
        except Problem as problem:
            return problem_response(problem)
        except (psycopg.OperationalError, PoolTimeout):
            logging.exception("Database is not available")
            return problem_response(Problem(503, "The database is not available, try again shortly", {"Retry-After": "10"}))
        except Exception:
            logging.exception("Unhandled error")
            return problem_response(Problem(500, "Something went wrong"))

    return wrapper


@app.function_name("list_places")
@app.route(route="v1/places", methods=["GET"])
@endpoint
def list_places(req: func.HttpRequest) -> func.HttpResponse:
    query = parse_list_query(req.params)
    with pool().connection() as conn:
        found, last_id = places.list_places(conn, **query)
    return json_response({"data": found, "next_cursor": encode_cursor(last_id) if last_id else None}, cache=PLACES_CACHE)


@app.function_name("get_place")
@app.route(route="v1/places/{id}", methods=["GET"])
@endpoint
def get_place(req: func.HttpRequest) -> func.HttpResponse:
    place_id = parse_place_id(req.route_params.get("id"))
    with pool().connection() as conn:
        place = places.get_place(conn, place_id)
    if place is None:
        raise Problem(404, "No place has this id")
    return json_response(place, cache=PLACES_CACHE)


@app.function_name("health")
@app.route(route="v1/health", methods=["GET"])
@endpoint
def health(req: func.HttpRequest) -> func.HttpResponse:
    with pool().connection() as conn:
        publication = places.latest_publication(conn)
    if publication is None:
        raise Problem(503, "No places are published yet")
    return json_response({"status": "ok", **publication})


@app.function_name("openapi")
@app.route(route="v1/openapi.yaml", methods=["GET"])
@endpoint
def openapi(req: func.HttpRequest) -> func.HttpResponse:
    return func.HttpResponse(
        OPENAPI_PATH.read_text(encoding="utf-8"),
        mimetype="application/yaml",
        charset="utf-8",
        headers={"Cache-Control": PLACES_CACHE, "X-Content-Type-Options": "nosniff"},
    )
