import { useEffect, useState } from "react";

// Opening names, from the lichess opening list (public domain), made into
// openings.json by scripts/make_openings.py. The list is fetched only
// when a board first needs a name, so it never slows the first load.

type Table = Record<string, string>;
let table: Table | null = null;
let loading: Promise<Table> | null = null;

function load(): Promise<Table> {
  loading ??= import("./openings.json").then((module) => {
    table = module.default as Table;
    return table;
  });
  return loading;
}

export type Opening = { eco: string; name: string };

// The name of the last named position in a game, given its positions.
export function openingOf(names: Table, fens: string[]): Opening | null {
  for (let i = fens.length - 1; i > 0; i--) {
    const found = names[fens[i].split(" ").slice(0, 3).join(" ")];
    if (found) {
      const space = found.indexOf(" ");
      return { eco: found.slice(0, space), name: found.slice(space + 1) };
    }
  }
  return null;
}

// The opening list, once it has loaded (null until then).
export function useOpeningNames(): Table | null {
  const [names, setNames] = useState<Table | null>(table);
  useEffect(() => {
    if (names) return;
    let alive = true;
    load().then(
      (loaded) => alive && setNames(loaded),
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [names]);
  return names;
}

// Is this position a named opening? (The list is keyed by the board, the
// side to move and castling.)
export function isBook(names: Table, fen: string): boolean {
  return fen.split(" ").slice(0, 3).join(" ") in names;
}

export function useOpening(fens: string[]): Opening | null {
  const names = useOpeningNames();
  return names ? openingOf(names, fens) : null;
}
