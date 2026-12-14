import { useState } from "react";
import { acceptFriend, addFriend, ApiError, removeFriend, type FriendStatus } from "./api";

type Props = {
  id: number;
  name: string;
  status: FriendStatus;
  onChange: (status: FriendStatus) => void;
};

// What you can do with another player: add them, take back your request,
// answer theirs, or unfriend them (which asks first).
export default function FriendButton({ id, name, status, onChange }: Props) {
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const [error, setError] = useState("");

  async function run(action: () => Promise<FriendStatus>) {
    setBusy(true);
    setError("");
    try {
      onChange(await action());
    } catch (failure) {
      setError(
        failure instanceof ApiError && failure.status === 429
          ? "Too many requests are waiting. Wait for some answers first."
          : "That did not work. Try again.",
      );
    } finally {
      setBusy(false);
      setSure(false);
    }
  }

  const add = () => run(async () => (await addFriend(id)).friend_status);
  const accept = () =>
    run(async () => {
      await acceptFriend(id);
      return "friends";
    });
  const remove = () =>
    run(async () => {
      await removeFriend(id);
      return "none";
    });

  let buttons;
  if (status === "self") buttons = <span className="friend-state">You</span>;
  else if (status === "none")
    buttons = (
      <button type="button" className="chip chip-gold" disabled={busy} onClick={add} aria-label={`Add ${name} as a friend`}>
        Add friend
      </button>
    );
  else if (status === "outgoing")
    buttons = (
      <>
        <span className="friend-state">Request sent</span>
        <button type="button" className="chip" disabled={busy} onClick={remove} aria-label={`Cancel your request to ${name}`}>
          Cancel
        </button>
      </>
    );
  else if (status === "incoming")
    buttons = (
      <>
        <button type="button" className="chip chip-gold" disabled={busy} onClick={accept} aria-label={`Accept ${name}'s request`}>
          Accept
        </button>
        <button type="button" className="chip" disabled={busy} onClick={remove} aria-label={`Decline ${name}'s request`}>
          Decline
        </button>
      </>
    );
  else
    buttons = (
      <>
        <span className="friend-state">Friends</span>
        <button
          type="button"
          className={sure ? "chip chip-warn" : "chip"}
          disabled={busy}
          onClick={sure ? remove : () => setSure(true)}
          onBlur={() => setSure(false)}
          aria-label={sure ? `Yes, remove ${name}` : `Remove ${name} from friends`}
        >
          {sure ? "Sure?" : "Remove"}
        </button>
      </>
    );

  return (
    <span className="friend-actions">
      {buttons}
      {error && <span className="friend-error" role="alert">{error}</span>}
    </span>
  );
}
