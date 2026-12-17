export const GROUPS = [
  { key: "restaurants", label: "Restaurants", color: "#e5484d" },
  { key: "cafes", label: "Cafés & quick bites", color: "#ee8a1f" },
  { key: "bars", label: "Bars & nightlife", color: "#00a888" },
  { key: "shopping", label: "Shopping", color: "#9887ef" },
  { key: "beauty_health", label: "Beauty & health", color: "#e24d8b" },
  { key: "things_to_do", label: "Things to do", color: "#0aac23" },
  { key: "hotels", label: "Hotels", color: "#d28e05" },
  { key: "work_services", label: "Work & services", color: "#338ced" },
  { key: "other", label: "Other", color: "#8a8a93" },
];

const BY_KEY = Object.fromEntries(GROUPS.map((group) => [group.key, group]));

export const groupOf = (place) => BY_KEY[place?.group] ?? BY_KEY.other;
