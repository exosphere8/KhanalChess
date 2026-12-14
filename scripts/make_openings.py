"""Make frontend/src/openings.json, the names of chess openings.

    python scripts/make_openings.py a.tsv b.tsv c.tsv d.tsv e.tsv

The .tsv files are the lichess opening list,
https://github.com/lichess-org/chess-openings, which is in the public
domain (CC0). Each line is an ECO code, a name, and the moves.

The JSON maps a position (pieces, side to move and castling rights, so
move orders that reach the same position share a name) to "ECO Name".
"""

import csv
import io
import json
import sys
from pathlib import Path

import chess
import chess.pgn

OUT = Path(__file__).resolve().parent.parent / "frontend" / "src" / "openings.json"


def key(board: chess.Board) -> str:
    return " ".join(board.fen().split(" ")[:3])


def main(paths: list[str]) -> None:
    names: dict[str, str] = {}
    for path in paths:
        with open(path, encoding="utf-8") as tsv:
            for row in csv.DictReader(tsv, delimiter="\t"):
                game = chess.pgn.read_game(io.StringIO(row["pgn"]))
                board = game.end().board()
                # The first name given for a position wins, as on lichess.
                names.setdefault(key(board), f"{row['eco']} {row['name']}")
    OUT.write_text(json.dumps(names, separators=(",", ":"), sort_keys=True) + "\n")
    print(f"{len(names)} positions -> {OUT}")


if __name__ == "__main__":
    main(sys.argv[1:])
