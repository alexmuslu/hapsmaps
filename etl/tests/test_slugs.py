from hapsmaps.slugs import assign_slugs, base_slug, locations, slugify, street_name, street_of


def test_slugify_lowercases_and_strips_accents():
    assert slugify("Kāpiti Café & Bar!") == "kapiti-cafe-bar"
    assert slugify("트리 유학이민") == ""


def test_base_slug_drops_category_words_at_the_end_of_the_name():
    assert base_slug("Frida Bar", "bar") == "frida-bar"
    assert base_slug("ANZ Bank", "bank_or_credit_union") == "anz-bank-or-credit-union"
    assert base_slug("The Bar", "bar") == "the-bar"
    assert base_slug("Hotel Debrett", "hotel") == "hotel-debrett"


def test_base_slug_keeps_the_name_when_it_already_holds_the_category():
    assert base_slug("Bar Celona", "bar") == "bar-celona"
    assert base_slug("Sushi Bar Hanabi", "bar") == "sushi-bar-hanabi"
    assert base_slug("Bar", "bar") == "bar"
    assert base_slug("The Coffee Club", "coffee_shop") == "the-coffee-club-coffee-shop"


def test_base_slug_without_a_latin_name_is_the_category():
    assert base_slug("奧克蘭華人長老教會", "church") == "church"


def test_street_of_reads_the_street_from_messy_addresses():
    assert street_of("Unit G2 166-174 Queen Street, Auckland, Auckland 1010, New Zealand") == "queen-street"
    assert street_of("Mid-City Arcade G14/20 Elliott St") == "elliott-street"
    assert street_of("Victoria Str.") == "victoria-street"
    assert street_of("University of Auckland 9 Symonds St") == "symonds-street"
    assert street_of("Ground/2 Park Rd") == "park-road"
    assert street_of("Level 12/120 Albert St") == "albert-street"
    assert street_of(None) is None
    assert street_of("Britomart") is None


def place(id, name, category="casual_eatery", address=None, city=None, suburb=None):
    return {"id": id, "name": name, "category": category, "address": address, "city": city, "suburb": suburb}


def test_first_place_by_id_keeps_the_short_slug():
    slugs = assign_slugs([place("b", "Subway", address="316 Queen St"), place("a", "Subway", address="25 Symonds St")])
    assert slugs == {"a": "subway-casual-eatery", "b": "subway-casual-eatery-queen-street"}


def test_city_comes_before_suburb_and_street():
    slugs = assign_slugs([
        place("a", "Cupra", "restaurant", "1 Main Road", city="Whitianga", suburb="Centre"),
        place("b", "Cupra", "restaurant", "1 Main Road", city="Auckland", suburb="Ponsonby"),
    ])
    assert slugs["b"] == "cupra-restaurant-auckland"


def test_suburb_comes_before_street_in_the_same_city():
    slugs = assign_slugs([
        place("a", "Cupra", "restaurant", "1 Main Road", city="Auckland", suburb="Ponsonby"),
        place("b", "Cupra", "restaurant", "5 Other Road", city="Auckland", suburb="Parnell"),
    ])
    assert slugs["b"] == "cupra-restaurant-parnell"


def test_same_street_falls_back_to_a_number():
    slugs = assign_slugs([
        place("a", "Tank", "smoothie_juice_bar", "Queen St"),
        place("b", "Tank", "smoothie_juice_bar", "10 Queen Street"),
        place("c", "Tank", "smoothie_juice_bar", "99 Queen St."),
    ])
    assert slugs == {"a": "tank-smoothie-juice-bar", "b": "tank-smoothie-juice-bar-2", "c": "tank-smoothie-juice-bar-3"}


def test_reserved_words_and_bare_categories_get_a_qualifier():
    slugs = assign_slugs(
        [place("a", "Admin", "", "4 Lorne St"), place("b", "教會", "church", "9 Lorne St"), place("c", "教會", "church")],
        categories=["church"],
    )
    assert slugs == {"a": "admin-lorne-street", "b": "church-lorne-street", "c": "church-2"}


def test_street_name_is_readable():
    assert street_name("Unit G2 166-174 Queen Street, Auckland") == "Queen Street"
    assert street_name("Victoria Str.") == "Victoria Street"
    assert street_name("9 vulcan ln") == "Vulcan Lane"
    assert street_name("Britomart") is None


def test_locations_only_for_names_that_repeat():
    streets = locations([
        place("a", "Subway", address="316 Queen St"),
        place("b", "Subway", address="25 Victoria St"),
        place("c", "Subway", address="Britomart"),
        place("d", "Frida Bar", "bar", "1 Queen St"),
    ])
    assert streets == {"a": "Queen Street", "b": "Victoria Street"}


def test_every_slug_is_unique():
    places = [place(str(i), "Subway", address=f"{i} Queen St") for i in range(10)]
    slugs = assign_slugs(places)
    assert len(set(slugs.values())) == 10
