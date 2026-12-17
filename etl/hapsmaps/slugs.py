import re
import unicodedata

STREET_TYPES = {
    "st": "street", "str": "street", "street": "street",
    "rd": "road", "road": "road",
    "ave": "avenue", "av": "avenue", "avenue": "avenue",
    "ln": "lane", "lane": "lane",
    "pl": "place", "place": "place",
    "dr": "drive", "drive": "drive",
    "tce": "terrace", "terrace": "terrace",
    "sq": "square", "square": "square",
    "cres": "crescent", "crescent": "crescent",
    "pde": "parade", "parade": "parade",
    "hwy": "highway", "highway": "highway",
    "quay": "quay", "way": "way", "wharf": "wharf", "mall": "mall",
}
NOT_STREET_WORDS = {"unit", "shop", "suite", "level", "floor", "ground", "tenancy", "the", "of", "and", "corner", "cnr"}
RESERVED = frozenset({
    "404", "500", "_astro", "about", "account", "admin", "api", "app", "assets", "auth", "contact", "data",
    "favicon", "haps", "help", "index", "licenses", "login", "logout", "map", "me", "privacy", "register", "robots",
    "search", "settings", "signin", "signup", "sitemap", "static", "terms",
})


def slugify(text):
    if not text:
        return ""
    ascii_text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", ascii_text.lower()).strip("-")


def base_slug(name, category):
    name_slug = slugify(name)
    name_words = name_slug.split("-") if name_slug else []
    category_slug = slugify(category)
    category_words = set(category_slug.split("-")) if category_slug else set()
    if category_words and category_words <= set(name_words):
        return name_slug
    while len(name_words) > 1 and name_words[-1] in category_words:
        name_words.pop()
    return "-".join(part for part in ["-".join(name_words), category_slug] if part)


def street_name(address):
    if not address:
        return None
    first_part = address.split(",")[0]
    words = re.findall(r"[A-Za-z0-9'/-]+", first_part)
    for index, word in enumerate(words):
        street_type = STREET_TYPES.get(word.lower().rstrip("."))
        if not street_type or index == 0:
            continue
        name = []
        for previous in reversed(words[:index]):
            if not previous.isalpha() or previous.lower() in NOT_STREET_WORDS or len(name) == 3:
                break
            name.insert(0, previous)
        if name:
            words = [word if word[0].isupper() else word.capitalize() for word in name]
            return " ".join([*words, street_type.capitalize()])
    return None


def street_of(address):
    name = street_name(address)
    return slugify(name) if name else None


def locations(places):
    groups = {}
    for place in places:
        groups.setdefault(base_slug(place.get("name"), place.get("category")), []).append(place)
    result = {}
    for members in groups.values():
        if len(members) < 2:
            continue
        for place in members:
            street = street_name(place.get("address"))
            if street:
                result[place["id"]] = street
    return result


def qualifiers(place, owner):
    steps = []
    for key in ("city", "suburb"):
        mine = slugify(place.get(key))
        theirs = slugify(owner.get(key)) if owner else ""
        if mine and theirs and mine != theirs:
            steps.append(mine)
            return steps
    street = street_of(place.get("address"))
    if street and (owner is None or street != street_of(owner.get("address"))):
        steps.append(street)
    return steps


def assign_slugs(places, categories=()):
    blocked = RESERVED | {slugify(category) for category in categories}
    owners = {}
    result = {}
    for place in sorted(places, key=lambda item: item["id"]):
        base = base_slug(place.get("name"), place.get("category")) or "place"
        if base not in blocked and base not in owners:
            owners[base] = place
            result[place["id"]] = base
            continue
        slug = next(
            (f"{base}-{step}" for step in qualifiers(place, owners.get(base)) if f"{base}-{step}" not in owners),
            None,
        )
        number = 2
        while slug is None or slug in owners or slug in blocked:
            slug = f"{base}-{number}"
            number += 1
        owners[slug] = place
        result[place["id"]] = slug
    return result
