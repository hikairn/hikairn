/** What opens over the map, and what it can cover. What is open at the side is among both. */
const [panels, others] = [new Set<Element>(), new Set<Element>()];

/** Each part of a column of buttons gives its own room, as the column goes lower than they do. */
const partsOf = (other: Element) =>
  other.hasAttribute("data-parts") ? [...other.children] : [other];

/** Tells each of the others whether a panel covers it, which then `gives-room` in the theme. */
function settle() {
  for (const other of [...others].flatMap(partsOf)) {
    const { left, top, right, bottom } = other.getBoundingClientRect();
    const isCovered = [...panels].some((panel) => {
      const over = panel.getBoundingClientRect();
      return (
        panel !== other &&
        // A sheet as wide as the screen slides over the rest, and leaves nothing of it beside.
        over.width < innerWidth &&
        panel.checkVisibility({ visibilityProperty: true }) &&
        Math.max(left, over.left) < Math.min(right, over.right) &&
        Math.max(top, over.top) < Math.min(bottom, over.bottom)
      );
    });
    other.toggleAttribute("data-covered", isCovered);
  }
}

const joins = (group: Set<Element>) => (element: Element | null) => {
  if (!element) return;
  const sizes = new ResizeObserver(settle);
  // Panels beside a button are moved by the style of what holds them.
  const moves = new MutationObserver(settle);
  group.add(element);
  sizes.observe(element);
  moves.observe(element.parentElement!, { attributeFilter: ["style"] });
  return () => {
    group.delete(element);
    sizes.disconnect();
    moves.disconnect();
    settle();
  };
};

/** To give as `ref` to what opens over the map, then to what must not show in part under it. */
export const [covers, givesRoom] = [joins(panels), joins(others)];
