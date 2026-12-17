import pytest

from hapsmaps.groups import GROUPS, group_of


@pytest.mark.parametrize(
    ("hierarchy", "group"),
    [
        (["food_and_drink", "restaurant", "sushi_restaurant"], "restaurants"),
        (["food_and_drink", "casual_eatery"], "cafes"),
        (["food_and_drink", "non_alcoholic_beverage_venue", "coffee_shop"], "cafes"),
        (["food_and_drink", "alcoholic_beverage_venue", "bar"], "bars"),
        (["food_and_drink"], "restaurants"),
        (["arts_and_entertainment", "nightlife_venue"], "bars"),
        (["arts_and_entertainment", "performing_arts_venue"], "things_to_do"),
        (["cultural_and_historic", "historic_site"], "things_to_do"),
        (["sports_and_recreation", "park"], "things_to_do"),
        (["shopping", "fashion_and_apparel_store"], "shopping"),
        (["lifestyle_services", "personal_or_beauty_service"], "beauty_health"),
        (["health_care", "hospital"], "beauty_health"),
        (["lodging", "hotel"], "hotels"),
        (["services_and_business", "financial_service"], "work_services"),
        (["education", "library"], "work_services"),
        (["community_and_government"], "work_services"),
        (["travel_and_transportation", "parking"], "work_services"),
        (["geographic_entities", "land_feature"], "other"),
        (None, "other"),
        ([], "other"),
    ],
)
def test_group_of(hierarchy, group):
    assert group_of(hierarchy) == group
    assert group in GROUPS
