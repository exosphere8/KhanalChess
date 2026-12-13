// What KhanalBot says in the chat. Lines are written by hand and picked at
// random; nothing is sent to a server.

export type BotEvent =
  | "start"
  | "you-capture"
  | "bot-captures"
  | "you-check"
  | "bot-checks"
  | "you-win"
  | "bot-wins"
  | "draw";

const LINES: Record<BotEvent, string[]> = {
  start: [
    "Hello! I am KhanalBot. Gold moves first, so the pressure is all yours.",
    "Welcome to the board. I promise to be gentle. Mostly.",
    "Ready when you are. I have been practising against myself. I won.",
  ],
  "you-capture": [
    "Hey, I was using that!",
    "Fine, take it. I have plenty more.",
    "That piece had a family, you know.",
  ],
  "bot-captures": [
    "Thank you, that one looked lonely.",
    "Yum. Pieces taste better in gold.",
    "I will keep that safe for you.",
  ],
  "you-check": [
    "Check? My king was only resting.",
    "Easy now, my king is shy.",
    "Rude. But fair.",
  ],
  "bot-checks": [
    "Check! Your king should get some exercise.",
    "Knock knock. It's check.",
    "Check. No pressure.",
  ],
  "you-win": [
    "Well played! I demand a rematch.",
    "You beat me. I will be telling everyone it was lag.",
    "GG. You earned that one.",
  ],
  "bot-wins": [
    "GG! Same time tomorrow?",
    "Checkmate. Don't worry, I only practise all day.",
    "That was fun. Want a rematch?",
  ],
  draw: [
    "A draw. We are equally brilliant.",
    "Nobody wins, nobody cries. Rematch?",
  ],
};

const REPLIES: [RegExp, string[]][] = [
  [/good luck|\bgl\b/i, ["Thanks! Luck is nice, but I have alpha-beta.", "Good luck to you too. You may need it."]],
  [/\bgg\b|good game/i, ["GG! Thanks for playing.", "GG. That was a good one."]],
  [/nice|great|good move|wow/i, ["I know. But thank you!", "Thanks! I practise a lot."]],
  [/\b(hi|hello|hey|namaste)\b/i, ["Hello! Your move, by the way.", "Namaste! Let's play."]],
  [/sorry|oops/i, ["No need to apologise. I accept pieces as gifts."]],
];

const DEFAULT_REPLIES = [
  "Interesting. I will think about that on my next move.",
  "Less chatting, more chess!",
  "I only speak chess, but I like your style.",
];

const pick = (lines: string[], rng: () => number) => lines[Math.floor(rng() * lines.length)];

export function botLine(event: BotEvent, rng: () => number = Math.random): string {
  return pick(LINES[event], rng);
}

export function botReply(text: string, rng: () => number = Math.random): string {
  const match = REPLIES.find(([pattern]) => pattern.test(text));
  return pick(match ? match[1] : DEFAULT_REPLIES, rng);
}

// What the bot reacts to after a move, from the move's notation (x for a
// capture, + for check) and whose move it was. Check matters more.
export function eventFor(san: string, byBot: boolean): BotEvent | null {
  if (san.endsWith("+")) return byBot ? "bot-checks" : "you-check";
  if (san.includes("x")) return byBot ? "bot-captures" : "you-capture";
  return null;
}
