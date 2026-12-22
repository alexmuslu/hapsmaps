SELECT_PLACE = """
    SELECT id, slug, name, category, detailed_category, category_group, location, address, city, brand,
           websites, socials, phones, ST_X(geom), ST_Y(geom)
    FROM places.published
"""


def to_place(row):
    return {
        "id": row[0],
        "slug": row[1],
        "name": row[2],
        "category": row[3],
        "detailed_category": row[4],
        "group": row[5],
        "location": row[6],
        "address": row[7],
        "city": row[8],
        "brand": row[9],
        "websites": row[10],
        "socials": row[11],
        "phones": row[12],
        "coordinates": {"lon": row[13], "lat": row[14]},
    }


def get_place(conn, place_id):
    row = conn.execute(f"{SELECT_PLACE} WHERE id = %s ORDER BY region LIMIT 1", (place_id,)).fetchone()
    return to_place(row) if row else None


def list_places(conn, region, limit, after=None, ids=None):
    clauses = ["region = %(region)s"]
    if after is not None:
        clauses.append("id > %(after)s")
    if ids is not None:
        clauses.append("id = ANY(%(ids)s)")
    rows = conn.execute(
        f"{SELECT_PLACE} WHERE {' AND '.join(clauses)} ORDER BY id LIMIT %(limit)s",
        {"region": region, "after": after, "ids": ids, "limit": limit + 1},
    ).fetchall()
    places = [to_place(row) for row in rows[:limit]]
    return places, places[-1]["id"] if len(rows) > limit else None


def latest_publication(conn):
    row = conn.execute("SELECT release, published_at FROM places.publications ORDER BY published_at DESC LIMIT 1").fetchone()
    return {"release": row[0], "published_at": row[1].isoformat()} if row else None
