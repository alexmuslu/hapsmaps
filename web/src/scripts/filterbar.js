import { GROUPS } from "../config/groups.js";
import { emptyFilter, searchCategories } from "./filters.js";

function chip(label, color, { pressed = false, removable = false } = {}) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "chip";
  button.setAttribute("aria-pressed", String(pressed));
  button.style.setProperty("--chip-color", color);
  const dot = document.createElement("span");
  dot.className = "chip-dot";
  button.append(dot, document.createTextNode(label));
  if (removable) {
    const close = document.createElement("span");
    close.className = "chip-remove";
    close.setAttribute("aria-hidden", "true");
    close.textContent = "×";
    button.append(close);
    button.setAttribute("aria-label", `Remove ${label}`);
  }
  return button;
}

export function createFilterBar(root, { categories, onChange }) {
  const chips = root.querySelector("[data-chips]");
  const search = root.querySelector("[data-search]");
  const results = root.querySelector("[data-results]");
  const filter = emptyFilter();
  const chosen = new Map();

  const changed = () => {
    render();
    onChange(filter);
  };

  const render = () => {
    const groupChips = GROUPS.map((group) => {
      const button = chip(group.label, group.color, { pressed: filter.groups.has(group.key) });
      button.addEventListener("click", () => {
        if (filter.groups.has(group.key)) filter.groups.delete(group.key);
        else filter.groups.add(group.key);
        changed();
      });
      return button;
    });
    const categoryChips = [...chosen.values()].map((entry) => {
      const button = chip(entry.label, entry.group.color, { pressed: true, removable: true });
      button.addEventListener("click", () => {
        filter.categories.delete(entry.key);
        chosen.delete(entry.key);
        changed();
      });
      return button;
    });
    chips.replaceChildren(...categoryChips, ...groupChips);
  };

  let found = [];

  const pick = (entry) => {
    filter.categories.add(entry.key);
    chosen.set(entry.key, entry);
    search.value = "";
    results.hidden = true;
    changed();
  };

  const showResults = () => {
    found = searchCategories(categories(), search.value);
    results.replaceChildren(
      ...found.map((entry) => {
        const item = document.createElement("li");
        const button = chip(`${entry.label} · ${entry.count}`, entry.group.color);
        button.addEventListener("click", () => pick(entry));
        item.append(button);
        return item;
      }),
    );
    results.hidden = found.length === 0;
  };

  search.addEventListener("input", showResults);
  search.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && found.length > 0) {
      event.preventDefault();
      pick(found[0]);
    }
    if (event.key === "Escape") {
      search.value = "";
      results.hidden = true;
    }
  });

  render();
  return { filter };
}
