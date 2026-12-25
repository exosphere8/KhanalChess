import { getSettings } from "./settings";

// The game's sounds, made on the spot with the Web Audio API: no sound
// files to download, and nothing borrowed from anyone. A move is a short
// knock of filtered noise over a low thump, like a wooden piece set down.

export type Sound =
  | "move"
  | "capture"
  | "castle"
  | "check"
  | "promote"
  | "start"
  | "win"
  | "lose"
  | "draw"
  | "lowtime"
  | "notify"
  | "illegal"
  | "correct"
  | "wrong"
  | "jingle"
  | "hohoho"
  | "elves";

let context: AudioContext | null = null;
let noise: AudioBuffer | null = null;

function audio(): AudioContext | null {
  if (context) return context;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    context = new Ctor();
  } catch {
    return null;
  }
  // Half a second of white noise, reused by every knock.
  noise = context.createBuffer(1, context.sampleRate / 2, context.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return context;
}

// Browsers only let sound start after the player has touched the page, so
// the first touch wakes the audio up for the moves that come later.
if (typeof window !== "undefined") {
  const wake = () => {
    if (!getSettings().sound) return;
    const ctx = audio();
    if (ctx?.state === "suspended") void ctx.resume();
  };
  window.addEventListener("pointerdown", wake, { passive: true });
  // For a finger, browsers count the touch only when it lifts.
  window.addEventListener("pointerup", wake, { passive: true });
  window.addEventListener("keydown", wake);
}

function knock(ctx: AudioContext, at: number, pitch: number, loud: number) {
  const source = ctx.createBufferSource();
  source.buffer = noise;
  const band = ctx.createBiquadFilter();
  band.type = "bandpass";
  band.frequency.value = pitch;
  band.Q.value = 1.1;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(loud, at + 0.002);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.07);
  source.connect(band).connect(gain).connect(ctx.destination);
  source.start(at);
  source.stop(at + 0.09);

  // The body of the knock: a quick low thump that falls in pitch.
  const body = ctx.createOscillator();
  body.type = "sine";
  body.frequency.setValueAtTime(pitch / 7, at);
  body.frequency.exponentialRampToValueAtTime(pitch / 11, at + 0.08);
  const thump = ctx.createGain();
  thump.gain.setValueAtTime(0.0001, at);
  thump.gain.exponentialRampToValueAtTime(loud * 0.6, at + 0.003);
  thump.gain.exponentialRampToValueAtTime(0.0001, at + 0.1);
  body.connect(thump).connect(ctx.destination);
  body.start(at);
  body.stop(at + 0.12);
}

function tone(ctx: AudioContext, at: number, freq: number, length: number, loud: number, type: OscillatorType = "sine") {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.value = freq;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(loud, at + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  osc.connect(gain).connect(ctx.destination);
  osc.start(at);
  osc.stop(at + length + 0.02);
}

// One "ho" of Santa's laugh: a breath, then a low voice shaped by the three
// resonances of an open "oh".
function ho(ctx: AudioContext, at: number, pitch: number, length: number) {
  const breath = ctx.createBufferSource();
  breath.buffer = noise;
  const air = ctx.createBiquadFilter();
  air.type = "bandpass";
  air.frequency.value = 900;
  const puff = ctx.createGain();
  puff.gain.setValueAtTime(0.0001, at);
  puff.gain.exponentialRampToValueAtTime(0.14, at + 0.03);
  puff.gain.exponentialRampToValueAtTime(0.0001, at + 0.1);
  breath.connect(air).connect(puff).connect(ctx.destination);
  breath.start(at);
  breath.stop(at + 0.12);

  const voice = ctx.createOscillator();
  voice.type = "sawtooth";
  voice.frequency.setValueAtTime(pitch * 1.15, at + 0.04);
  voice.frequency.exponentialRampToValueAtTime(pitch * 0.82, at + length);
  const loud = ctx.createGain();
  loud.gain.setValueAtTime(0.0001, at + 0.04);
  loud.gain.exponentialRampToValueAtTime(0.5, at + 0.09);
  loud.gain.setValueAtTime(0.5, at + length * 0.5);
  loud.gain.exponentialRampToValueAtTime(0.0001, at + length);
  for (const [freq, share] of [[430, 1], [780, 0.55], [2500, 0.08]]) {
    const mouth = ctx.createBiquadFilter();
    mouth.type = "bandpass";
    mouth.frequency.value = freq;
    mouth.Q.value = 5;
    const level = ctx.createGain();
    level.gain.value = share;
    voice.connect(mouth).connect(level).connect(loud);
  }
  loud.connect(ctx.destination);
  voice.start(at + 0.04);
  voice.stop(at + length + 0.02);
}

// Sounds the page makes by itself, not in answer to a touch.
const UNASKED: Sound[] = ["jingle", "elves"];

export function play(sound: Sound) {
  if (!getSettings().sound) return;
  const ctx = audio();
  if (!ctx) return;
  // Before the first touch the browser keeps sound off. These would wait
  // and then ring late, so they are left out.
  if (ctx.state !== "running" && UNASKED.includes(sound)) return;
  if (ctx.state === "suspended") void ctx.resume();
  const t = ctx.currentTime + 0.005;
  switch (sound) {
    case "move":
      knock(ctx, t, 1500, 0.55);
      break;
    case "capture":
      knock(ctx, t, 2300, 0.7);
      knock(ctx, t + 0.035, 1100, 0.45);
      break;
    case "castle":
      knock(ctx, t, 1500, 0.5);
      knock(ctx, t + 0.1, 1300, 0.45);
      break;
    case "check":
      knock(ctx, t, 1700, 0.55);
      tone(ctx, t + 0.04, 988, 0.18, 0.09, "triangle");
      break;
    case "promote":
      knock(ctx, t, 1500, 0.5);
      tone(ctx, t + 0.05, 784, 0.15, 0.08);
      tone(ctx, t + 0.13, 1175, 0.22, 0.08);
      break;
    case "start":
      tone(ctx, t, 523.25, 0.3, 0.09);
      tone(ctx, t + 0.12, 783.99, 0.4, 0.09);
      break;
    case "win":
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(ctx, t + i * 0.1, f, 0.45, 0.09));
      break;
    case "lose":
      [392, 329.63, 261.63].forEach((f, i) => tone(ctx, t + i * 0.14, f, 0.5, 0.09));
      break;
    case "draw":
      tone(ctx, t, 440, 0.35, 0.08);
      tone(ctx, t + 0.16, 440, 0.45, 0.08);
      break;
    case "lowtime":
      tone(ctx, t, 1046.5, 0.07, 0.05, "square");
      break;
    case "notify":
      tone(ctx, t, 880, 0.18, 0.08);
      tone(ctx, t + 0.1, 1318.5, 0.3, 0.08);
      break;
    case "illegal":
      tone(ctx, t, 155, 0.14, 0.12, "triangle");
      break;
    case "correct":
      tone(ctx, t, 783.99, 0.2, 0.09);
      tone(ctx, t + 0.09, 1046.5, 0.35, 0.09);
      break;
    case "wrong":
      tone(ctx, t, 220, 0.16, 0.1, "triangle");
      tone(ctx, t + 0.12, 185, 0.25, 0.1, "triangle");
      break;
    case "jingle":
      // Sleigh bells: quick shakes of a few high notes, every other one softer.
      for (let i = 0; i < 10; i++) {
        for (const f of [2960, 3951, 5274]) tone(ctx, t + i * 0.14, f, 0.13, i % 2 ? 0.009 : 0.018);
      }
      break;
    case "hohoho":
      ho(ctx, t, 128, 0.32);
      ho(ctx, t + 0.36, 120, 0.32);
      ho(ctx, t + 0.72, 106, 0.55);
      for (let i = 0; i < 8; i++) tone(ctx, t + 0.9 + i * 0.09, i % 2 ? 3951 : 2960, 0.12, 0.018);
      break;
    case "elves":
      [1568, 1975.5, 1760, 2349.3].forEach((f, i) => tone(ctx, t + i * 0.09, f, 0.12, 0.03, "triangle"));
      break;
  }
}

// The sound for a move, from its SAN (Nxe5+, O-O, e8=Q#).
export function soundFor(san: string): Sound {
  if (san.includes("+") || san.includes("#")) return "check";
  if (san.includes("=")) return "promote";
  if (san.startsWith("O-O")) return "castle";
  if (san.includes("x")) return "capture";
  return "move";
}
