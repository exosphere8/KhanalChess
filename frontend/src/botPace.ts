// KhanalBot takes a moment before it moves, as a person would: between 1.3
// and 2 seconds after your move, however fast the server answered.
export const MIN_THINK = 1300;
export const MAX_THINK = 2000;

export function thinkingTime(random = Math.random) {
  return MIN_THINK + random() * (MAX_THINK - MIN_THINK);
}

// Waits out what is left of the thinking time that began at `since`
// (a Date.now() value), so a slow answer is not made slower still.
export function waitForBot(since: number, think = thinkingTime()) {
  const left = think - (Date.now() - since);
  return left > 0 ? new Promise<void>((done) => setTimeout(done, left)) : Promise.resolve();
}
