FOOD = {
    "restaurant": "restaurants",
    "casual_eatery": "cafes",
    "non_alcoholic_beverage_venue": "cafes",
    "alcoholic_beverage_venue": "bars",
}
TOP_LEVEL = {
    "shopping": "shopping",
    "lifestyle_services": "beauty_health",
    "health_care": "beauty_health",
    "arts_and_entertainment": "things_to_do",
    "cultural_and_historic": "things_to_do",
    "sports_and_recreation": "things_to_do",
    "lodging": "hotels",
    "services_and_business": "work_services",
    "education": "work_services",
    "community_and_government": "work_services",
    "travel_and_transportation": "work_services",
}
GROUPS = ("restaurants", "cafes", "bars", "shopping", "beauty_health", "things_to_do", "hotels", "work_services", "other")


def group_of(hierarchy):
    if not hierarchy:
        return "other"
    top = hierarchy[0]
    second = hierarchy[1] if len(hierarchy) > 1 else None
    if top == "food_and_drink":
        return FOOD.get(second, "restaurants")
    if top == "arts_and_entertainment" and second == "nightlife_venue":
        return "bars"
    return TOP_LEVEL.get(top, "other")
