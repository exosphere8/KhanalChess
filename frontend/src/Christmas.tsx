import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { play } from "./sound";
import "./christmas.css";

// The Christmas theme's extras: snow, lights, Santa's sleigh on the menus
// and elves during a game. Holiday.tsx loads this file only with the theme.

const SANTA = { first: 2_500, every: 30_000 };
const ELVES = { first: 20_000, every: 60_000 };

type Vars = CSSProperties & Record<`--${string}`, string>;

const wantsStillness = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

export default function Christmas({ board }: { board: boolean }) {
  const [still] = useState(wantsStillness);
  return (
    <>
      <div className="xmas-lights" aria-hidden="true" />
      {!still && <Snow behind={board} />}
      {!still && (board ? <Elves /> : <Santa />)}
    </>
  );
}

// Someone who comes by now and then: true while here. Nobody comes to a
// tab that is not being looked at.
function useVisits({ first, every }: { first: number; every: number }): [boolean, () => void] {
  const [here, setHere] = useState(false);
  const wait = useRef(first);
  useEffect(() => {
    if (here) return;
    const timer = setInterval(() => {
      if (document.hidden) return;
      wait.current = every;
      setHere(true);
    }, wait.current);
    return () => clearInterval(timer);
  }, [here, every]);
  return [here, useCallback(() => setHere(false), [])];
}

// Falling snow on a canvas. On the menus it falls in front of the page,
// during a game behind it, so the board stays clear.
function Snow({ behind }: { behind: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const pen = canvas?.getContext("2d");
    if (!canvas || !pen) return;
    let width = 0;
    let height = 0;
    function fit() {
      const sharp = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas!.width = width * sharp;
      canvas!.height = height * sharp;
      pen!.setTransform(sharp, 0, 0, sharp, 0, 0);
      pen!.fillStyle = "#fff";
    }
    fit();
    window.addEventListener("resize", fit);

    const flakes = Array.from({ length: Math.round(Math.min(120, (width * height) / 6500)) }, () => {
      const size = 1 + Math.random() * 2.6;
      // Bigger flakes look nearer: they fall faster and show brighter.
      return { x: Math.random(), y: Math.random() * height, size, speed: 14 + size * 15, phase: Math.random() * 6.3 };
    });
    let before = performance.now();
    let frame = requestAnimationFrame(function draw(now) {
      const seconds = Math.min(0.05, (now - before) / 1000);
      before = now;
      pen.clearRect(0, 0, width, height);
      for (const flake of flakes) {
        flake.y += flake.speed * seconds;
        if (flake.y > height + 5) {
          flake.y = -5;
          flake.x = Math.random();
        }
        pen.globalAlpha = 0.25 + flake.size * 0.17;
        pen.beginPath();
        pen.arc(flake.x * width + Math.sin(now / 1400 + flake.phase) * 14, flake.y, flake.size, 0, 6.3);
        pen.fill();
      }
      frame = requestAnimationFrame(draw);
    });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", fit);
    };
  }, []);
  return <canvas ref={ref} className={`xmas-snow${behind ? " behind" : ""}`} aria-hidden="true" />;
}

// Santa's sleigh crosses the top of the page. Touch it and he laughs,
// drops some presents and dashes off.
function Santa() {
  const [here, leave] = useVisits(SANTA);
  const sleigh = useRef<HTMLButtonElement>(null);
  // Where he was touched, while he dashes off.
  const [from, setFrom] = useState<number | null>(null);
  const [party, setParty] = useState<{ x: number; y: number } | null>(null);
  const [top, setTop] = useState(12);

  useEffect(() => {
    if (!here) return;
    setTop(8 + Math.random() * 16);
    play("jingle");
  }, [here]);

  function touch() {
    if (!sleigh.current || from !== null) return;
    const box = sleigh.current.getBoundingClientRect();
    setFrom(box.left);
    // The words stay on the screen even when he is half off it.
    const middle = box.left + box.width / 2;
    setParty({ x: Math.max(90, Math.min(window.innerWidth - 90, middle)), y: box.top + box.height / 2 });
    play("hohoho");
  }

  return (
    <>
      {here && (
        <button
          ref={sleigh}
          type="button"
          className={`xmas-santa${from === null ? "" : " dash"}`}
          style={{ "--top": `${top}vh`, "--from": `${from ?? 0}px` } as Vars}
          aria-label="Santa Claus in his sleigh"
          onClick={touch}
          onAnimationEnd={(event) => {
            if (event.target !== event.currentTarget) return;
            setFrom(null);
            leave();
          }}
        >
          <Sleigh />
        </button>
      )}
      {party && (
        <div className="xmas-party" style={{ left: party.x, top: party.y }} role="status">
          <span
            className="xmas-hohoho"
            onAnimationEnd={() => setParty(null)}
          >
            Ho ho ho!
          </span>
          {["#E23B3B", "#F2C14E", "#4FA3D9", "#3FA35C"].map((color, i) => (
            <Gift key={color} color={color} style={{ "--drift": `${(i - 1.5) * 46}px`, "--turn": `${(i - 1.5) * 150}deg`, animationDelay: `${i * 70}ms` } as Vars} />
          ))}
        </div>
      )}
    </>
  );
}

// Elves run along the bottom of a game with a present. They cannot be
// touched, so they never get in the way of a move.
function Elves() {
  const [here, leave] = useVisits(ELVES);
  useEffect(() => {
    if (here) play("elves");
  }, [here]);
  if (!here) return null;
  return (
    <div className="xmas-elves" aria-hidden="true" onAnimationEnd={(event) => event.target === event.currentTarget && leave()}>
      <Elf coat="#2E9E57" hat="#C62828" />
      <Elf coat="#C62828" hat="#2E9E57" present />
      <Elf coat="#2E9E57" hat="#C62828" />
    </div>
  );
}

function Gift({ color, style }: { color: string; style?: Vars }) {
  return (
    <svg className="xmas-gift" viewBox="0 0 24 24" style={style} aria-hidden="true">
      <rect x="3" y="8" width="18" height="14" rx="1.5" fill={color} />
      <path d="M3 13.5h18M12 8v14" stroke="#FFF6DC" strokeWidth="2.6" />
      <path d="M12 8C8 8 5.5 5.5 7 3.6 8.6 1.8 11.4 4 12 8c.6-4 3.4-6.2 5-4.4C18.5 5.5 16 8 12 8Z" fill="none" stroke="#FFF6DC" strokeWidth="1.8" />
    </svg>
  );
}

function Reindeer({ x, late }: { x: number; late: string }) {
  const leg = (at: number, name: string) => (
    <path className={`xmas-leg ${name}`} style={{ animationDelay: late }} d={`M${at} 48 l2 13 l-3 12`} fill="none" stroke="#7A4A26" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
  );
  return (
    <g transform={`translate(${x} 26)`}>
      <g className="xmas-hop" style={{ animationDelay: late }}>
        {leg(16, "back")}
        {leg(42, "front")}
        <ellipse cx="6" cy="35" rx="5" ry="3" fill="#F3E3CB" transform="rotate(-35 6 35)" />
        <path d="M8 42C8 32 20 30 32 31c6 0 9-4 12-12l12 6c-2 9-4 16-7 21-5 8-15 8-25 7C13 53 8 50 8 42Z" fill="#A66A3A" />
        <path d="M20 31c5-1 11-1 16 0l1 14c-6 3-12 3-18 0Z" fill="#C62828" stroke="#F2C14E" strokeWidth="1.6" />
        {leg(22, "front")}
        {leg(48, "back")}
        <path d="M50 12c-2-6-6-9-7-15M47 4l-6 0M55 11c1-6 0-9 2-15M56 3l5-3" fill="none" stroke="#E7CDA4" strokeWidth="2.4" strokeLinecap="round" />
        <ellipse cx="45" cy="14" rx="5.5" ry="2.6" fill="#8A552C" transform="rotate(-20 45 14)" />
        <path d="M46 20c0-6 5-10 11-9 7 1 14 5 14 9 0 5-6 6-12 6-7 0-13-1-13-6Z" fill="#A66A3A" />
        <circle cx="70" cy="18.5" r="2.9" fill="#3A2113" />
        <circle cx="58.5" cy="16.5" r="1.6" fill="#20120A" />
        <path d="M44 27l12 4" stroke="#F2C14E" strokeWidth="3" strokeLinecap="round" />
        <circle cx="51" cy="33" r="3" fill="#F7D27A" />
      </g>
    </g>
  );
}

function Sleigh() {
  return (
    <svg className="xmas-bob" viewBox="0 0 400 124" aria-hidden="true">
      <path d="M112 62C160 74 330 66 356 58" fill="none" stroke="#F2C14E" strokeWidth="2" />
      <Reindeer x={156} late="0ms" />
      <Reindeer x={234} late="-160ms" />
      <Reindeer x={312} late="-320ms" />
      {/* The sack, with presents looking out. */}
      <rect x="22" y="16" width="17" height="20" rx="2" fill="#4FA3D9" transform="rotate(-14 30 26)" />
      <path d="M31 14v22" stroke="#FFF6DC" strokeWidth="3" transform="rotate(-14 30 26)" />
      <rect x="42" y="12" width="15" height="20" rx="2" fill="#F2C14E" transform="rotate(10 50 22)" />
      <path d="M14 78C6 50 18 34 38 32c20-2 32 14 28 46Z" fill="#8A5A2E" />
      <path d="M22 38c10 5 24 5 34 0" fill="none" stroke="#F2C14E" strokeWidth="3" strokeLinecap="round" />
      {/* Santa */}
      <path d="M62 86c-3-26 6-42 24-42s28 16 26 42Z" fill="#D42F2F" />
      <path d="M61 76h52" stroke="#2A1A12" strokeWidth="6" />
      <rect x="83" y="72" width="9" height="8" rx="1.5" fill="none" stroke="#F2C14E" strokeWidth="2.4" />
      <circle cx="91" cy="31" r="12" fill="#F7CDA8" />
      <path d="M78 32c0 18 6 26 15 26s15-9 13-25c-3 5-7 5-12 4-6 1-12 0-16-5Z" fill="#fff" />
      <path d="M89 37c4-3 11-3 14 1-4 2-10 2-14-1Z" fill="#E9EEF2" />
      <circle cx="103" cy="33.5" r="3" fill="#E98C72" />
      <circle cx="97" cy="28.5" r="1.7" fill="#20120A" />
      <path d="M77 25C78 8 92 2 104 20Z" fill="#D42F2F" />
      <path d="M83 12C74 8 66 12 64 20l8 2c2-4 5-5 9-3Z" fill="#D42F2F" />
      <path d="M77 26c8-4 19-6 28-4" stroke="#fff" strokeWidth="7" strokeLinecap="round" />
      <circle cx="66.5" cy="23" r="5" fill="#fff" />
      <g className="xmas-wave">
        <path d="M100 54c8 2 12 5 15 9" stroke="#B92525" strokeWidth="10" strokeLinecap="round" fill="none" />
        <circle cx="117" cy="64" r="6" fill="#2F7D4A" />
      </g>
      {/* The sleigh, in front of them */}
      <path d="M6 58c-4 26 8 42 32 42h70c22 0 32-16 30-40-8-2-13 2-14 9-1 8-6 11-14 11H56c-16 0-20-8-24-18C28 52 12 46 6 58Z" fill="#B71C1C" stroke="#F2C14E" strokeWidth="3" strokeLinejoin="round" />
      <path d="M34 100v10M96 100v10M14 110h100c14 0 22-6 24-16" fill="none" stroke="#F2C14E" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

function Elf({ coat, hat, present = false }: { coat: string; hat: string; present?: boolean }) {
  return (
    <svg className="xmas-elf" viewBox="0 0 64 88" aria-hidden="true">
      <path className="xmas-leg front" d="M27 62v14h8" fill="none" stroke="#F4EDE0" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      <path className="xmas-leg back" d="M36 62v14h8" fill="none" stroke="#F4EDE0" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M18 66c0-16 4-26 14-26s14 10 14 26c-9 4-19 4-28 0Z" fill={coat} />
      <path d="M19 57h26" stroke="#2A1A12" strokeWidth="4" />
      <rect x="29" y="54" width="7" height="6" fill="#F2C14E" />
      <path d="M17 27L5 22c1 8 6 11 13 11ZM47 27l12-5c-1 8-6 11-13 11Z" fill="#F0BD94" />
      <circle cx="32" cy="29" r="15" fill="#F7CDA8" />
      <circle cx="29" cy="29" r="2" fill="#20120A" />
      <circle cx="40" cy="29" r="2" fill="#20120A" />
      <circle cx="24" cy="34" r="2.8" fill="#EFA08A" />
      <circle cx="44" cy="34" r="2.8" fill="#EFA08A" />
      <path d="M30 35c3 4 7 4 9 0" fill="none" stroke="#7A3B26" strokeWidth="2" strokeLinecap="round" />
      <path d="M15 23C18 8 26 4 12 1c18-3 34 6 37 22-11-5-23-5-34 0Z" fill={hat} />
      <path d="M15 23c11-5 23-5 34 0" fill="none" stroke="#FFF6DC" strokeWidth="5" strokeLinecap="round" />
      <circle cx="12" cy="3" r="3.5" fill="#F2C14E" />
      <path d="M22 47c4 6 12 7 22 4" fill="none" stroke={coat} strokeWidth="7" strokeLinecap="round" />
      {present && (
        <g transform="translate(38 34) scale(0.95)">
          <rect x="3" y="8" width="18" height="14" rx="1.5" fill="#F2C14E" />
          <path d="M3 14h18M12 8v14" stroke="#C62828" strokeWidth="2.6" />
        </g>
      )}
    </svg>
  );
}
