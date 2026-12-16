import { useEffect, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { keepOnScreen, pull, saveRect, savedRect, type Pull, type Rect } from "./chatWindow";

// from is "you", or the other side: KhanalBot or the other player.
export type ChatMessage = { id: number; from: "you" | "bot" | "them"; text: string };

const QUICK = ["Good luck!", "Nice move!", "GG"];

// Like a window on a computer, the chat can be folded down to its title
// bar, opened as a window over the page, or left in its place. Folded or
// not is remembered, and so is where the window was left.
type Size = "normal" | "min" | "max";
const SIZE_KEY = "kc-chat-size";

function savedSize(): Size {
  try {
    return localStorage.getItem(SIZE_KEY) === "min" ? "min" : "normal";
  } catch {
    return "normal";
  }
}

const ICONS: Record<Size, ReactNode> = {
  min: <path d="M3.5 11.5h9" />,
  max: <rect x="3.5" y="3.5" width="9" height="9" rx="1" />,
  normal: (
    <>
      <rect x="3" y="5.5" width="7.5" height="7.5" rx="1" />
      <path d="M5.5 5.5V4a1 1 0 0 1 1-1H12a1 1 0 0 1 1 1v5.5a1 1 0 0 1-1 1h-1.5" />
    </>
  ),
};
const LABELS: Record<Size, string> = { min: "Minimise", normal: "Restore", max: "Maximise" };
// The window's edges and corners, each a handle to stretch or shrink it.
const EDGES: Exclude<Pull, "move">[] = ["n", "s", "e", "w", "ne", "nw", "se", "sw"];

// The chat beside a game: your messages, the other side's (KhanalBot or
// the other player online), and three quick messages to send with one tap.
export default function Chat({
  messages,
  playerName,
  otherName = "KhanalBot",
  note,
  onSend,
}: {
  messages: ChatMessage[];
  playerName: string;
  otherName?: string;
  // A line under the title, such as how online chat is kept.
  note?: string;
  onSend: (text: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const [size, setSize] = useState<Size>(savedSize);
  // How many messages there were when the chat was folded, to count new ones.
  const [foldedAt, setFoldedAt] = useState(() => messages.length);
  const [rect, setRect] = useState<Rect | null>(null);
  const feed = useRef<HTMLUListElement>(null);
  // Ends a drag that is still going when the chat goes away.
  const stopDrag = useRef<(() => void) | null>(null);
  useEffect(() => () => stopDrag.current?.(), []);
  useEffect(() => {
    if (feed.current) feed.current.scrollTop = feed.current.scrollHeight;
  }, [messages.length, size]);
  // Esc puts a large chat back in its place.
  useEffect(() => {
    if (size !== "max") return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSize("normal");
    };
    // A browser window made smaller still shows the whole chat window.
    const onResize = () => setRect((r) => r && keepOnScreen(r));
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
    };
  }, [size]);

  function resize(next: Size) {
    if (next === "min") setFoldedAt(messages.length);
    if (next === "max") setRect(savedRect());
    setSize(next);
    try {
      localStorage.setItem(SIZE_KEY, next === "min" ? "min" : "normal");
    } catch {
      // Private browsing may refuse storage; the size still holds for now.
    }
  }

  // Moves the window by its title bar, or stretches it by an edge or corner,
  // as the pointer goes; where it ends up is remembered.
  function startDrag(edge: Pull, event: ReactPointerEvent<HTMLElement>) {
    if (!rect || event.button !== 0) return;
    if (edge === "move" && (event.target as HTMLElement).closest("button")) return;
    event.preventDefault();
    const start = rect;
    const x = event.clientX;
    const y = event.clientY;
    let last = start;
    const root = document.documentElement;
    root.style.setProperty("--drag-cursor", getComputedStyle(event.currentTarget).cursor);
    root.classList.add("dragging-window");
    const move = (e: PointerEvent) => {
      last = pull(start, edge, e.clientX - x, e.clientY - y);
      setRect(last);
    };
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      root.classList.remove("dragging-window");
      root.style.removeProperty("--drag-cursor");
      stopDrag.current = null;
      saveRect(last);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
    stopDrag.current = stop;
  }

  const unread = size === "min" ? messages.slice(foldedAt).filter((m) => m.from !== "you").length : 0;

  function submit(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (!text) return;
    onSend(text);
    setDraft("");
  }

  return (
    <section
      className={size === "normal" ? "panel chat" : `panel chat chat-${size}`}
      aria-label="Chat"
      style={size === "max" && rect ? rect : undefined}
    >
      {size === "max" &&
        EDGES.map((edge) => (
          <span key={edge} className={`window-edge edge-${edge}`} onPointerDown={(e) => startDrag(edge, e)} aria-hidden="true" />
        ))}
      <div className="chat-bar" onPointerDown={size === "max" ? (e) => startDrag("move", e) : undefined}>
        <h2 className="panel-title">Chat</h2>
        {unread > 0 && <span className="chat-unread">{unread} new</span>}
        <div className="window-buttons">
          {(["min", "normal", "max"] as const)
            .filter((s) => s !== size)
            .map((s) => (
              <button key={s} type="button" onClick={() => resize(s)} aria-label={`${LABELS[s]} chat`} title={LABELS[s]}>
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  {ICONS[s]}
                </svg>
              </button>
            ))}
        </div>
      </div>
      {size !== "min" && (
        <>
          {note && <p className="chat-note">{note}</p>}
          <ul className="chat-feed" ref={feed} aria-live="polite">
            {messages.map((m) => (
              <li key={m.id} className={`chat-msg ${m.from}`}>
                <span className="chat-from">{m.from === "you" ? playerName : otherName}</span>
                {m.text}
              </li>
            ))}
          </ul>
          <div className="chips">
            {QUICK.map((text) => (
              <button key={text} type="button" onClick={() => onSend(text)}>
                {text}
              </button>
            ))}
          </div>
          <form className="chat-form" onSubmit={submit}>
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={200}
              placeholder="Say something…"
              aria-label="Chat message"
            />
            <button type="submit">Send</button>
          </form>
        </>
      )}
    </section>
  );
}
