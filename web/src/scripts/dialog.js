import { groupOf } from "../config/groups.js";
import { placeView } from "./places.js";
import { shareData, sharePlace } from "./share.js";

const SHARE_ICON =
  '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="M8 7l4-4 4 4"/><path d="M8 10H6.5A1.5 1.5 0 0 0 5 11.5v8A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-8a1.5 1.5 0 0 0-1.5-1.5H16"/></svg>';

function shareButton(place) {
  const button = element("button", "place-share");
  button.type = "button";
  button.title = "Share";
  button.setAttribute("aria-label", `Share ${place.name}`);
  button.innerHTML = SHARE_ICON;
  button.addEventListener("click", async () => {
    const result = await sharePlace(shareData(place, location.origin));
    if (result !== "copied") return;
    button.classList.add("is-copied");
    button.title = "Link copied";
    setTimeout(() => {
      button.classList.remove("is-copied");
      button.title = "Share";
    }, 1500);
  });
  return button;
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

export const slugsOf = (place) => [place.slug, ...(place.aliases ?? [])].filter(Boolean);

function placeItem(place, onPick) {
  const view = placeView(place);
  const item = element("li", "place");
  item.dataset.slugs = slugsOf(place).join(" ");
  if (place.slug) {
    item.tabIndex = 0;
    item.addEventListener("click", (event) => {
      if (!event.target.closest("a, button")) onPick(place);
    });
    item.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && event.target === item) onPick(place);
    });
  }
  item.append(element("h3", "place-name", view.name));
  if (view.category) {
    const category = element("p", "place-category", view.category);
    const dot = element("span", "place-dot");
    dot.style.background = groupOf(place).color;
    category.prepend(dot);
    item.append(category);
  }
  if (view.address) item.append(element("p", "place-address", view.address));
  const actions = element("p", "place-links");
  for (const phone of view.phones) {
    const link = element("a", null, phone.label);
    link.href = phone.href;
    actions.append(link);
  }
  for (const { url, label } of view.links) {
    const link = element("a", null, label);
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    actions.append(link);
  }
  if (place.slug) actions.append(shareButton(place));
  if (actions.childElementCount) item.append(actions);
  return item;
}

export function createDialog(root, { onClose, onPick = () => {} }) {
  const title = root.querySelector("[data-title]");
  const list = root.querySelector("[data-list]");
  const empty = root.querySelector("[data-empty]");

  const close = () => {
    root.hidden = true;
    onClose();
  };
  root.querySelector("[data-close]").addEventListener("click", close);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !root.hidden) close();
  });

  return {
    show(places, activeSlug = null) {
      title.textContent = places.length === 1 ? "1 business here" : `${places.length} businesses here`;
      list.replaceChildren(...places.map((place) => placeItem(place, onPick)));
      empty.hidden = places.length > 0;
      root.hidden = false;
      list.scrollTop = 0;
      this.highlight(activeSlug);
    },
    highlight(slug) {
      for (const item of list.children) {
        const active = Boolean(slug) && item.dataset.slugs.split(" ").includes(slug);
        item.classList.toggle("is-active", active);
        if (active) item.scrollIntoView({ block: "nearest" });
      }
    },
    hide() {
      root.hidden = true;
    },
    offset() {
      if (root.hidden) return [0, 0];
      const box = root.getBoundingClientRect();
      return window.matchMedia("(max-width: 640px)").matches ? [0, -box.height / 2] : [-box.width / 2, 0];
    },
  };
}
