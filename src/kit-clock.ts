/**
 * The clock of a part that moves on its own: a flow, a buffer or a list of live values.
 *
 * - The clock operates only while the part is on the screen and the tab of the browser is in view.
 * - A person who asks for less motion gets no clock. Such a part has a button for one step, or it does not move.
 * - A part that left the page stops its clock.
 */

/** This function tells if the person asks for less motion. */
export const prefersCalm = (): boolean => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** This function calls `step` each `every` milliseconds while `el` is in view. It gives the function that stops the clock. */
export function runInView(el: Element, every: number, step: () => void): () => void {
  if (prefersCalm()) return () => undefined;
  // A browser with no observer cannot tell, so the part is in view.
  let seen = typeof IntersectionObserver !== "function";
  const screen = seen ? undefined : new IntersectionObserver((entries) => { seen = entries[entries.length - 1]?.isIntersecting ?? seen; });
  let placed = false;
  const stop = (): void => {
    clearInterval(timer);
    screen?.disconnect();
  };
  const timer = setInterval(() => {
    if (el.isConnected) placed = true;
    else if (placed) return stop();
    if (seen && !document.hidden) step();
  }, every);
  screen?.observe(el);
  return stop;
}
