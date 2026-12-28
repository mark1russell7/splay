/**
 * The drag of a thing with one pointer.
 *
 * - The module uses pointer events, not the drag events of HTML. Thus a finger, a pen and a mouse do the same, and the page below gets no event.
 * - The module only gives the points of the drag. The page tells what a drop means.
 * - With `scroll`, a list scrolls while the pointer is near its upper or its lower end. A finger that drags has no other way to a row out of view.
 * - It writes no data and imports nothing.
 */

/** A point of the viewport, in CSS pixels. */
export interface DragPoint {
  readonly x: number;
  readonly y: number;
}

/** The list that scrolls while a drag is near one of its ends. */
export interface DragScroll {
  /** The list or an element in it. The nearest scroll box scrolls, from this element up. With none, the page scrolls. */
  readonly of: Element;
  /** This function gives the upper edge of a box that covers the end of the list, in CSS pixels of the viewport. With undefined, no box covers it. */
  cover?(): number | undefined;
}

/** The parts of one drag. */
export interface DragOptions {
  /** The text of the box that follows the pointer. */
  readonly label: string;
  /** The class of that box. The default is `k-ghost`. The page gives the style. */
  readonly ghostClass?: string;
  /**
   * The time in ms that a finger holds before the drag starts. A finger that moves before that time scrolls the page.
   * With none, a finger starts a drag as a mouse does.
   */
  readonly hold?: number;
  /** The list that scrolls while the pointer is near one of its ends. After each step, `move` gets the same point again. */
  readonly scroll?: DragScroll;
  /** This function starts in place of the drop when a finger holds and then goes up with no move. */
  held?(): void;
  /** This function starts when the pointer has moved `DRAG_START_PX`. Before that, the press is a click. */
  start?(): void;
  /** This function gets each point of the drag. `copy` is true while the person holds Alt or Ctrl. */
  move?(point: DragPoint, copy: boolean): void;
  /** This function gets the point of the drop. A drag that stops early gives no drop. */
  drop(point: DragPoint, copy: boolean): void;
  /** This function starts after each drag: after its drop, and after a stop. */
  end?(): void;
}

/** The distance in CSS pixels that makes a drag of a press. A shorter move is a click. */
export const DRAG_START_PX = 6;

/** The time in ms that a finger holds a row of a list before its drag starts. */
export const HOLD_MS = 350;

/** The height in CSS pixels of the band at each end of a list that scrolls it. */
export const EDGE_PX = 56;

/** The largest speed of the scroll at an end of a list, in CSS pixels for each second. */
export const EDGE_SPEED = 900;

/**
 * This function gives the speed of the scroll for a height of the pointer: below 0 is up, and 0 is no scroll.
 * The speed rises to the end of the list. Above `top` it stays the largest speed. Below `bottom` there can be a place for a drop, so the speed is 0.
 */
export function edgeSpeed(y: number, top: number, bottom: number): number {
  if (y > bottom) return 0;
  const down = y - (bottom - EDGE_PX), up = top + EDGE_PX - y;
  // In a list that is lower than its two bands, the nearer end wins.
  const deep = Math.max(down, up);
  return deep <= 0 ? 0 : (down >= up ? 1 : -1) * Math.min(1, deep / EDGE_PX) * EDGE_SPEED;
}

/** This function tells if an element scrolls its own content. */
const scrolls = (el: Element, win: Window): boolean => el.scrollHeight > el.clientHeight && /^(auto|scroll)$/.test(win.getComputedStyle(el).overflowY);

/**
 * This function scrolls a list on each frame while the pointer is near one of its ends. It gives back the function that stops it.
 * A drag that starts in a band scrolls only after the pointer goes out of the band or nearer to that end.
 */
function edgeScroll({ of, cover }: DragScroll, win: Window, from: DragPoint, now: () => DragPoint, scrolled: () => void): () => void {
  const page = of.ownerDocument;
  let box: Element | null = of;
  while (box !== null && box !== page.body && !scrolls(box, win)) box = box.parentElement;
  if (box === page.body) box = null;
  const target = box ?? page.scrollingElement;
  if (target === null) return () => undefined;
  let frame = 0, before: number | undefined, rest = 0, ready = false;
  const step = (time: number): void => {
    frame = win.requestAnimationFrame(step);
    const seconds = Math.min(50, time - (before ?? time)) / 1000;
    before = time;
    const { y } = now();
    const edge = box?.getBoundingClientRect();
    const top = Math.max(0, edge?.top ?? 0), end = Math.min(win.innerHeight, edge?.bottom ?? win.innerHeight), covered = cover?.();
    // A mouse outside the window counts as a mouse at its edge. Below the list there can be a place for a drop, so the list stays there.
    const speed = edgeSpeed(Math.min(y, win.innerHeight), top, Math.min(end, covered ?? end));
    ready ||= speed === 0 || (y - from.y) * speed > 0;
    if (!ready || speed === 0) return void (rest = 0);
    // A browser can round the place of the scroll, so the part of a pixel waits for the next frame.
    rest += speed * seconds;
    const by = Math.trunc(rest), old = target.scrollTop;
    rest -= by;
    if (by === 0) return;
    target.scrollBy({ top: by, behavior: "instant" });
    if (target.scrollTop !== old) scrolled();
  };
  frame = win.requestAnimationFrame(step);
  return () => win.cancelAnimationFrame(frame);
}

/** The option of the listeners of the window. It is an object, because the `EventTarget` of Node.js 22 and 24 does not remove a listener for the value `true`. */
const CAPTURE = { capture: true } as const;

/** The sources that a finger drags at this time. `dragFrom` stops the scroll of the page for them. */
const active = new WeakSet<Element>();

/**
 * This function starts a drag at a `pointerdown` event. Only the first button of the pointer starts one.
 * Escape, a lost pointer and a second finger stop the drag, and a stop gives no drop.
 * A touch moves the box only when the element has `touch-action: none`. Else the browser scrolls and stops the drag.
 */
export function startDrag(event: PointerEvent, options: DragOptions): void {
  if (event.button !== 0 || !event.isPrimary) return;
  const source = event.currentTarget as HTMLElement;
  const page = source.ownerDocument;
  const win = page.defaultView;
  if (win === null) return;
  const holds = (options.hold ?? 0) > 0 && event.pointerType === "touch";
  const from: DragPoint = { x: event.clientX, y: event.clientY };
  let last = from, moved = false;
  let ghost: HTMLElement | undefined;
  let copies = false;
  let still = (): void => undefined;
  const place = (point: DragPoint): void => {
    if (ghost) ghost.style.transform = `translate(${Math.round(point.x)}px, ${Math.round(point.y)}px)`;
  };
  const begin = (): void => {
    ghost = page.createElement("div");
    ghost.className = options.ghostClass ?? "k-ghost";
    ghost.textContent = options.label;
    page.body.append(ghost);
    active.add(source);
    options.start?.();
    if (options.scroll !== undefined) still = edgeScroll(options.scroll, win, from, () => last, () => options.move?.(last, copies));
  };
  const timer = holds ? win.setTimeout(() => {
    begin();
    place(last);
    options.move?.(last, false);
  }, options.hold) : undefined;
  const move = (e: PointerEvent): void => {
    if (e.pointerId !== event.pointerId) return;
    const point = { x: e.clientX, y: e.clientY };
    const far = Math.hypot(point.x - from.x, point.y - from.y) >= DRAG_START_PX;
    last = point;
    if (ghost === undefined) {
      if (!far) return;
      // The finger moves before the end of the hold, so it scrolls the page.
      if (holds) return stop();
      begin();
    }
    moved ||= far;
    e.preventDefault();
    place(point);
    copies = e.altKey || e.ctrlKey;
    options.move?.(point, copies);
  };
  const stop = (point?: DragPoint, copy = false): void => {
    win.clearTimeout(timer);
    win.removeEventListener("pointermove", move, CAPTURE);
    win.removeEventListener("pointerup", up, CAPTURE);
    win.removeEventListener("pointercancel", cancel, CAPTURE);
    win.removeEventListener("pointerdown", second, CAPTURE);
    win.removeEventListener("keydown", key, CAPTURE);
    if (ghost === undefined) return;
    still();
    ghost.remove();
    active.delete(source);
    if (point !== undefined) {
      // The browser can give a click after the drop. It is the end of the drag, not a click of the person.
      const swallow = (e: Event): void => { e.preventDefault(); e.stopPropagation(); };
      win.addEventListener("click", swallow, { capture: true, once: true });
      win.setTimeout(() => win.removeEventListener("click", swallow, CAPTURE), 0);
    }
    try {
      if (point !== undefined && holds && !moved) options.held?.();
      else if (point !== undefined) options.drop(point, copy);
    } finally {
      options.end?.();
    }
  };
  const up = (e: PointerEvent): void => { if (e.pointerId === event.pointerId) stop({ x: e.clientX, y: e.clientY }, e.altKey || e.ctrlKey); };
  const cancel = (e: PointerEvent): void => { if (e.pointerId === event.pointerId) stop(); };
  const second = (e: PointerEvent): void => { if (e.pointerId !== event.pointerId) stop(); };
  const key = (e: KeyboardEvent): void => {
    if (e.key !== "Escape" || ghost === undefined) return;
    e.preventDefault();
    e.stopPropagation();
    stop();
  };
  win.addEventListener("pointermove", move, CAPTURE);
  win.addEventListener("pointerup", up, CAPTURE);
  win.addEventListener("pointercancel", cancel, CAPTURE);
  win.addEventListener("pointerdown", second, CAPTURE);
  win.addEventListener("keydown", key, CAPTURE);
}

/**
 * This function makes an element the source of drags. `pick` gives the drag of a press, or undefined for a press that drags nothing.
 * A finger holds a row to drag it. While it drags, the page does not scroll, and the browser shows no menu and no drag of a link.
 * The function gives back the function that removes the listeners.
 */
export function dragFrom(root: HTMLElement, pick: (event: PointerEvent) => DragOptions | undefined): () => void {
  const stops = new AbortController();
  const on = { signal: stops.signal };
  let finger = false;
  root.addEventListener("pointerdown", (event) => {
    const options = pick(event);
    finger = options !== undefined && event.pointerType === "touch";
    if (options !== undefined) startDrag(event, { hold: HOLD_MS, ...options });
  }, on);
  // The listener is there before the press, because the browser asks at the start of a touch if a page can stop the scroll.
  root.addEventListener("touchmove", (event) => { if (active.has(root) && event.cancelable) event.preventDefault(); }, { ...on, passive: false });
  root.addEventListener("contextmenu", (event) => { if (finger) event.preventDefault(); }, on);
  root.addEventListener("dragstart", (event) => event.preventDefault(), on);
  return () => stops.abort();
}
