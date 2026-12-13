import { useEffect, useRef, useState, type FormEvent } from "react";

export type ChatMessage = { id: number; from: "you" | "bot"; text: string };

const QUICK = ["Good luck!", "Nice move!", "GG"];

// The chat beside a bot game: your messages, KhanalBot's answers, and three
// quick messages to send with one tap.
export default function Chat({
  messages,
  playerName,
  onSend,
}: {
  messages: ChatMessage[];
  playerName: string;
  onSend: (text: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const feed = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (feed.current) feed.current.scrollTop = feed.current.scrollHeight;
  }, [messages.length]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (!text) return;
    onSend(text);
    setDraft("");
  }

  return (
    <section className="panel chat" aria-label="Chat">
      <h2 className="panel-title">Chat</h2>
      <ul className="chat-feed" ref={feed} aria-live="polite">
        {messages.map((m) => (
          <li key={m.id} className={`chat-msg ${m.from}`}>
            <span className="chat-from">{m.from === "bot" ? "KhanalBot" : playerName}</span>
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
    </section>
  );
}
