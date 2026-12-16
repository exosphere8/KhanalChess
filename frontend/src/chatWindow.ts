// Where the large chat window sits and how big it is, in pixels from the
// top left of the browser window. It can be moved by its title bar and
// stretched or shrunk from any edge or corner, like a window on a computer.
export type Rect = { left: number; top: number; width: number; height: number };

// Which edges a handle pulls: n, s, e, w, a corner such as "se", or
// "move" for the title bar, which carries the whole window.
export type Pull = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw" | "move";

export const MIN_WIDTH = 256;
export const MIN_HEIGHT = 224;
const MARGIN = 16;

// The browser window's size without its scroll bar.
export function viewport() {
  const root = document.documentElement;
  return { width: root.clientWidth || window.innerWidth, height: root.clientHeight || window.innerHeight };
}

function between(value: number, low: number, high: number) {
  return Math.min(Math.max(value, low), Math.max(low, high));
}

// A small window in the bottom right corner, clear of the board.
export function defaultRect(view = viewport()): Rect {
  const width = Math.min(336, view.width - 2 * MARGIN);
  const height = Math.min(448, view.height - 2 * MARGIN);
  return { left: view.width - width - MARGIN, top: view.height - height - MARGIN, width, height };
}

// Keeps the window whole and on screen, for instance after the browser
// window gets smaller.
export function keepOnScreen(rect: Rect, view = viewport()): Rect {
  const width = between(rect.width, Math.min(MIN_WIDTH, view.width), view.width);
  const height = between(rect.height, Math.min(MIN_HEIGHT, view.height), view.height);
  return {
    left: between(rect.left, 0, view.width - width),
    top: between(rect.top, 0, view.height - height),
    width,
    height,
  };
}

// The window after its handle moved dx, dy from where the drag began. The
// edges not being pulled stay where they are.
export function pull(start: Rect, edge: Pull, dx: number, dy: number, view = viewport()): Rect {
  if (edge === "move") {
    return {
      ...start,
      left: between(start.left + dx, 0, view.width - start.width),
      top: between(start.top + dy, 0, view.height - start.height),
    };
  }
  let { left, top, width, height } = start;
  const right = left + width;
  const bottom = top + height;
  if (edge.includes("e")) width = between(width + dx, MIN_WIDTH, view.width - left);
  if (edge.includes("s")) height = between(height + dy, MIN_HEIGHT, view.height - top);
  if (edge.includes("w")) {
    left = between(left + dx, 0, right - MIN_WIDTH);
    width = right - left;
  }
  if (edge.includes("n")) {
    top = between(top + dy, 0, bottom - MIN_HEIGHT);
    height = bottom - top;
  }
  return { left, top, width, height };
}

const KEY = "kc-chat-window";

// The last place the window was left, kept on screen, or the default.
export function savedRect(): Rect {
  try {
    const rect = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (rect && [rect.left, rect.top, rect.width, rect.height].every(Number.isFinite)) return keepOnScreen(rect);
  } catch {
    // A broken saved value falls back to the default.
  }
  return defaultRect();
}

export function saveRect(rect: Rect) {
  try {
    localStorage.setItem(KEY, JSON.stringify(rect));
  } catch {
    // Private browsing may refuse storage; the window still stays put for now.
  }
}
