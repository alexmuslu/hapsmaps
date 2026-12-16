import { placeView } from "./places.js";

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function placeItem(place) {
  const view = placeView(place);
  const item = element("li", "place");
  item.append(element("h3", "place-name", view.name));
  if (view.category) item.append(element("p", "place-category", view.category));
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
  if (actions.childElementCount) item.append(actions);
  return item;
}

export function createDialog(root, { onClose }) {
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
    show(places) {
      title.textContent = places.length === 1 ? "1 business here" : `${places.length} businesses here`;
      list.replaceChildren(...places.map(placeItem));
      empty.hidden = places.length > 0;
      root.hidden = false;
      list.scrollTop = 0;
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
