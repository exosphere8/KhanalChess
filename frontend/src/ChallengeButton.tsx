import { useState } from "react";
import { createChallenge } from "./api";

// Challenge a friend to an online game (random colours). Their screen
// shows it at once; your list of challenges is on Play online.
export default function ChallengeButton({ id, name }: { id: number; name: string }) {
  const [state, setState] = useState<"idle" | "busy" | "sent" | "failed">("idle");

  async function send() {
    setState("busy");
    try {
      await createChallenge(id, "random");
      setState("sent");
    } catch {
      setState("failed");
    }
  }

  if (state === "sent") {
    return (
      <a className="chip" href="#online">
        Challenge sent
      </a>
    );
  }
  return (
    <button
      type="button"
      className="chip chip-gold"
      disabled={state === "busy"}
      onClick={() => void send()}
      aria-label={`Challenge ${name} to a game`}
      title={state === "failed" ? "That did not work. Try again." : undefined}
    >
      {state === "failed" ? "Try again" : "Challenge"}
    </button>
  );
}
