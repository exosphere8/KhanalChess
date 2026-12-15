import { useEffect, useState } from "react";
import { FUN_FACTS, shuffled } from "./funFacts";

export const FACT_EVERY_MS = 30_000;

// A "Did you know?" card that changes every 30 seconds while you play.
export default function FunFacts() {
  const [facts] = useState(() => shuffled(FUN_FACTS));
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => setIndex((i) => (i + 1) % facts.length), FACT_EVERY_MS);
    return () => clearInterval(timer);
  }, [facts.length, index]);

  const fact = facts[index];
  return (
    <aside className="fun-fact" aria-label="Did you know?">
      <p className="fun-fact-head">
        <span>Did you know?</span>
        <span className="fun-fact-tag">{fact.tag}</span>
      </p>
      <p className="fun-fact-text" key={index}>{fact.text}</p>
      <button type="button" className="fun-fact-next" onClick={() => setIndex((i) => (i + 1) % facts.length)}>
        Another fact
      </button>
    </aside>
  );
}
