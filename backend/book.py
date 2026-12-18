"""KhanalBot's opening book: a few dozen well-known openings, so its games
start the way real games do, and differently each time.

While the game is still on one of these lines, the bot picks the next move
at random, more often the moves that more lines go through (so 1.e4 comes up
more than 1.c4, as in real games). Positions are matched, not move orders,
so a line reached by another order still counts. Once the game leaves the
book, the search takes over.
"""

import random

import chess

# Main lines in SAN, each a sound way to start a game.
LINES = [
    # 1.e4 e5
    "e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6",  # Italian Game
    "e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7 O-O O-O",  # Two Knights, quiet
    "e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7",  # Ruy Lopez
    "e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 d4 Nd6",  # Ruy Lopez, Berlin
    "e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6",  # Scotch Game
    "e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5",  # Petrov Defence
    "e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5 Bb4 O-O O-O",  # Four Knights
    "e4 e5 Nf3 d6 d4 Nf6 Nc3 Nbd7",  # Philidor Defence
    # 1.e4, other replies
    "e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6",  # Sicilian, Najdorf
    "e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5",  # Sicilian, Sveshnikov
    "e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6 Nc3 Qc7",  # Sicilian, Taimanov
    "e4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7 d3 d6",  # Closed Sicilian
    "e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3 Nc6",  # Alapin Sicilian
    "e4 e6 d4 d5 Nc3 Nf6 Bg5 Be7 e5 Nfd7",  # French, Classical
    "e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6",  # French, Advance
    "e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6",  # Caro-Kann, Classical
    "e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5",  # Caro-Kann, Advance
    "e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 c6",  # Scandinavian
    "e4 d6 d4 Nf6 Nc3 g6 Nf3 Bg7 Be2 O-O",  # Pirc Defence
    # 1.d4
    "d4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O",  # Queen's Gambit Declined
    "d4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5",  # Slav Defence
    "d4 d5 c4 dxc4 Nf3 Nf6 e3 e6 Bxc4 c5",  # Queen's Gambit Accepted
    "d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O",  # King's Indian
    "d4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5",  # Nimzo-Indian
    "d4 Nf6 c4 e6 Nf3 b6 g3 Bb7 Bg2 Be7",  # Queen's Indian
    "d4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3",  # Grünfeld
    "d4 d5 Nf3 Nf6 Bf4 e6 e3 c5 c3 Nc6",  # London System
    "d4 Nf6 Bf4 g6 e3 Bg7 Nf3 O-O Be2 d6",  # London against the fianchetto
    "d4 f5 g3 Nf6 Bg2 g6 Nf3 Bg7 O-O O-O",  # Dutch, Leningrad
    # 1.c4 and 1.Nf3
    "c4 e5 Nc3 Nf6 Nf3 Nc6 g3 d5 cxd5 Nxd5",  # English, Four Knights
    "c4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7 Nf3 Nf6",  # English, Symmetrical
    "Nf3 d5 g3 Nf6 Bg2 e6 O-O Be7 d3 O-O",  # Reti, King's Indian Attack
    "Nf3 Nf6 c4 g6 Nc3 Bg7 e4 d6 d4 O-O",  # King's Indian by another order
]


def _key(board: chess.Board) -> str:
    """The position without the move counters, so transpositions match."""
    return " ".join(board.fen().split()[:4])


def _build() -> dict[str, list[str]]:
    """Position -> the book moves played from it (UCI), once per line."""
    book: dict[str, list[str]] = {}
    for line in LINES:
        board = chess.Board()
        for san in line.split():
            move = board.parse_san(san)  # raises on a mistake in a line
            book.setdefault(_key(board), []).append(move.uci())
            board.push(move)
    return book


BOOK = _build()


def book_move(board: chess.Board, rng: random.Random) -> chess.Move | None:
    """A random book move for this position, or None out of the book."""
    moves = BOOK.get(_key(board))
    if not moves:
        return None
    return chess.Move.from_uci(rng.choice(moves))
