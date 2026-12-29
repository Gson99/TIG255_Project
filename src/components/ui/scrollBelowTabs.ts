/** Smooth, unless the user has asked for less motion (in the app or on the device). */
function scrollBehavior(): ScrollBehavior {
  const reduce = document.documentElement.dataset.motion === "reduce" || matchMedia("(prefers-reduced-motion: reduce)").matches;
  return reduce ? "auto" : "smooth";
}

/** Scrolls so that the element starts right below the sticky tab bar on Min beredskap. */
export function scrollBelowTabs(el: HTMLElement, behavior: ScrollBehavior = scrollBehavior()): void {
  // Measured, because the tab bar wraps to more rows with large text.
  const tabBar = document.querySelector('[role="tablist"]')?.parentElement;
  el.style.scrollMarginTop = `${(tabBar?.offsetHeight ?? 0) + 2}px`;
  el.scrollIntoView({ block: "start", behavior });
}
