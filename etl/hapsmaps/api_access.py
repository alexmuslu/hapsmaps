import argparse

import psycopg
from psycopg import sql

from hapsmaps.db import connect, database_url

READABLE_TABLES = ["publications", "published"]


def create_login(conn, name, object_id):
    if conn.execute("SELECT 1 FROM pg_roles WHERE rolname = %s", (name,)).fetchone():
        return False
    conn.execute("SELECT * FROM pgaadauth_create_principal_with_oid(%s, %s, 'service', false, false)", (name, object_id))
    return True


def grant_read_access(conn, name):
    role = sql.Identifier(name)
    with conn.transaction():
        conn.execute(sql.SQL("GRANT USAGE ON SCHEMA places TO {}").format(role))
        for table in READABLE_TABLES:
            conn.execute(sql.SQL("GRANT SELECT ON {} TO {}").format(sql.Identifier("places", table), role))


def main():
    parser = argparse.ArgumentParser(description="Let the API identity read the published places and nothing else.")
    parser.add_argument("--name", required=True, help="name of the managed identity")
    parser.add_argument("--object-id", required=True, help="principal id of the managed identity")
    args = parser.parse_args()
    with connect(psycopg.conninfo.make_conninfo(database_url(), dbname="postgres")) as conn:
        created = create_login(conn, args.name, args.object_id)
    with connect() as conn:
        grant_read_access(conn, args.name)
    print(f"API database login {'created' if created else 'exists'}: {args.name}")


if __name__ == "__main__":
    main()
