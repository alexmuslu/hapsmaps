import os
from functools import lru_cache

from psycopg_pool import ConnectionPool

TOKEN_SCOPE = "https://ossrdbms-aad.database.windows.net/.default"
SESSION_OPTIONS = "-c default_transaction_read_only=on -c statement_timeout=5000"


@lru_cache(maxsize=1)
def credential():
    from azure.identity import ManagedIdentityCredential

    return ManagedIdentityCredential(client_id=os.environ.get("AZURE_CLIENT_ID"))


def connection_kwargs():
    kwargs = {"options": SESSION_OPTIONS, "connect_timeout": 10}
    if os.environ.get("HAPSMAPS_DATABASE_AUTH") == "entra":
        kwargs["password"] = credential().get_token(TOKEN_SCOPE).token
    return kwargs


@lru_cache(maxsize=1)
def pool():
    url = os.environ.get("HAPSMAPS_DATABASE_URL")
    if not url:
        raise RuntimeError("HAPSMAPS_DATABASE_URL is not set")
    return ConnectionPool(
        url,
        kwargs=connection_kwargs,
        min_size=0,
        max_size=4,
        max_idle=120,
        timeout=12,
        reconnect_timeout=10,
        check=ConnectionPool.check_connection,
        open=True,
    )
