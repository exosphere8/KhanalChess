"""The computer opponent: an alpha-beta search with python-chess.

How it thinks:

* Evaluation: material plus piece-square tables (where each piece likes
  to stand), with a separate king table for the endgame, so the king
  hides early and walks to the centre late.
* Search: negamax alpha-beta with iterative deepening. Each pass starts
  with the best move of the last one, and a transposition table remembers
  positions already searched, so deeper passes cost much less.
* Quiescence: at the end of the main search it keeps looking at captures
  and promotions until the position is quiet, so it never stops halfway
  through an exchange and misjudges it.

Three levels. Each searches a little deeper, and all stop at a time limit
so one request cannot hold the small API server for long. The same search
suggests moves on the analysis board.

Variety: games start from a random line of the opening book
(backend/book.py). After that the bot picks at random among the moves that
are about as good as its best (within SPREAD centipawns), so no two games
go the same way. A move that loses material or misses a mate is never
among them. Easy and Medium also add random noise to every score, which is
what makes them weaker.
"""

import random
import time

import chess
import chess.polyglot

from backend.book import book_move

VALUES = {
    chess.PAWN: 100,
    chess.KNIGHT: 320,
    chess.BISHOP: 330,
    chess.ROOK: 500,
    chess.QUEEN: 900,
    chess.KING: 0,
}

# Piece-square tables from White's side, a8 first (as the board is drawn),
# in centipawns: the well known "simplified evaluation function" values.
# fmt: off
_TABLES = {
    chess.PAWN: [
        0,  0,  0,  0,  0,  0,  0,  0,
        50, 50, 50, 50, 50, 50, 50, 50,
        10, 10, 20, 30, 30, 20, 10, 10,
        5,  5, 10, 25, 25, 10,  5,  5,
        0,  0,  0, 20, 20,  0,  0,  0,
        5, -5,-10,  0,  0,-10, -5,  5,
        5, 10, 10,-20,-20, 10, 10,  5,
        0,  0,  0,  0,  0,  0,  0,  0,
    ],
    chess.KNIGHT: [
        -50,-40,-30,-30,-30,-30,-40,-50,
        -40,-20,  0,  0,  0,  0,-20,-40,
        -30,  0, 10, 15, 15, 10,  0,-30,
        -30,  5, 15, 20, 20, 15,  5,-30,
        -30,  0, 15, 20, 20, 15,  0,-30,
        -30,  5, 10, 15, 15, 10,  5,-30,
        -40,-20,  0,  5,  5,  0,-20,-40,
        -50,-40,-30,-30,-30,-30,-40,-50,
    ],
    chess.BISHOP: [
        -20,-10,-10,-10,-10,-10,-10,-20,
        -10,  0,  0,  0,  0,  0,  0,-10,
        -10,  0,  5, 10, 10,  5,  0,-10,
        -10,  5,  5, 10, 10,  5,  5,-10,
        -10,  0, 10, 10, 10, 10,  0,-10,
        -10, 10, 10, 10, 10, 10, 10,-10,
        -10,  5,  0,  0,  0,  0,  5,-10,
        -20,-10,-10,-10,-10,-10,-10,-20,
    ],
    chess.ROOK: [
        0,  0,  0,  0,  0,  0,  0,  0,
        5, 10, 10, 10, 10, 10, 10,  5,
        -5,  0,  0,  0,  0,  0,  0, -5,
        -5,  0,  0,  0,  0,  0,  0, -5,
        -5,  0,  0,  0,  0,  0,  0, -5,
        -5,  0,  0,  0,  0,  0,  0, -5,
        -5,  0,  0,  0,  0,  0,  0, -5,
        0,  0,  0,  5,  5,  0,  0,  0,
    ],
    chess.QUEEN: [
        -20,-10,-10, -5, -5,-10,-10,-20,
        -10,  0,  0,  0,  0,  0,  0,-10,
        -10,  0,  5,  5,  5,  5,  0,-10,
        -5,  0,  5,  5,  5,  5,  0, -5,
        0,  0,  5,  5,  5,  5,  0, -5,
        -10,  5,  5,  5,  5,  5,  0,-10,
        -10,  0,  5,  0,  0,  0,  0,-10,
        -20,-10,-10, -5, -5,-10,-10,-20,
    ],
    chess.KING: [
        -30,-40,-40,-50,-50,-40,-40,-30,
        -30,-40,-40,-50,-50,-40,-40,-30,
        -30,-40,-40,-50,-50,-40,-40,-30,
        -30,-40,-40,-50,-50,-40,-40,-30,
        -20,-30,-30,-40,-40,-30,-30,-20,
        -10,-20,-20,-20,-20,-20,-20,-10,
        20, 20,  0,  0,  0,  0, 20, 20,
        20, 30, 10,  0,  0, 10, 30, 20,
    ],
}
_KING_ENDGAME = [
    -50,-40,-30,-20,-20,-30,-40,-50,
    -30,-20,-10,  0,  0,-10,-20,-30,
    -30,-10, 20, 30, 30, 20,-10,-30,
    -30,-10, 30, 40, 40, 30,-10,-30,
    -30,-10, 30, 40, 40, 30,-10,-30,
    -30,-10, 20, 30, 30, 20,-10,-30,
    -30,-30,  0,  0,  0,  0,-30,-30,
    -50,-30,-30,-30,-30,-30,-30,-50,
]
# fmt: on

# (search depth, random noise in centipawns) for each level.
LEVELS = {1: (1, 120), 2: (2, 25), 3: (4, 0)}
# Moves within this many centipawns (a tenth of a pawn) of the best are all
# fair picks.
SPREAD = 10
TIME_LIMIT = 1.5  # seconds
MATE = 100_000


class _OutOfTime(Exception):
    pass


def _table_value(table: list[int], square: chess.Square, color: chess.Color) -> int:
    # The tables are drawn from White's side with a8 first; python-chess
    # numbers a1 as 0. Black reads the table upside down.
    rank, file = chess.square_rank(square), chess.square_file(square)
    row = 7 - rank if color == chess.WHITE else rank
    return table[row * 8 + file]


def _endgame(board: chess.Board) -> bool:
    """No queens, or little else left besides them."""
    minor_and_major = 0
    for piece_type in (chess.KNIGHT, chess.BISHOP, chess.ROOK, chess.QUEEN):
        minor_and_major += len(board.pieces(piece_type, chess.WHITE))
        minor_and_major += len(board.pieces(piece_type, chess.BLACK))
    queens = len(board.pieces(chess.QUEEN, chess.WHITE)) + len(
        board.pieces(chess.QUEEN, chess.BLACK)
    )
    return queens == 0 or minor_and_major <= 4


def evaluate(board: chess.Board) -> int:
    """Score for the side to move, in centipawns."""
    late = _endgame(board)
    score = 0
    for square, piece in board.piece_map().items():
        table = (
            _KING_ENDGAME
            if piece.piece_type == chess.KING and late
            else _TABLES[piece.piece_type]
        )
        value = VALUES[piece.piece_type] + _table_value(table, square, piece.color)
        score += value if piece.color == board.turn else -value
    return score


def _victim_value(board: chess.Board, move: chess.Move) -> int:
    if board.is_en_passant(move):
        return VALUES[chess.PAWN]
    victim = board.piece_at(move.to_square)
    return VALUES[victim.piece_type] if victim else 0


def _ordered(board: chess.Board, first: chess.Move | None = None) -> list[chess.Move]:
    """The remembered best move first, then captures (best victim, cheapest
    attacker first) and promotions, then the rest."""

    def key(move: chess.Move) -> int:
        if move == first:
            return 1_000_000
        score = 0
        if board.is_capture(move):
            attacker = board.piece_at(move.from_square)
            score += 10 * _victim_value(board, move) - (
                VALUES[attacker.piece_type] if attacker else 0
            )
            score += 10_000
        if move.promotion:
            score += 8_000 + VALUES[move.promotion]
        return score

    return sorted(board.legal_moves, key=key, reverse=True)


class _Search:
    def __init__(self, deadline: float):
        self.deadline = deadline
        self.nodes = 0
        # zobrist hash -> (depth, score, best move)
        self.table: dict[int, tuple[int, int, chess.Move | None]] = {}

    def _tick(self) -> None:
        self.nodes += 1
        if self.nodes % 512 == 0 and time.monotonic() > self.deadline:
            raise _OutOfTime

    def quiesce(self, board: chess.Board, alpha: int, beta: int, ply: int) -> int:
        """Only captures and promotions, until the position is quiet."""
        self._tick()
        if board.is_checkmate():
            return -MATE + ply
        stand = evaluate(board)
        if stand >= beta:
            return beta
        alpha = max(alpha, stand)
        noisy = [
            m
            for m in board.generate_legal_moves()
            if m.promotion or board.is_capture(m)
        ]
        noisy.sort(
            key=lambda m: (
                _victim_value(board, m) + (VALUES[m.promotion] if m.promotion else 0)
            ),
            reverse=True,
        )
        for move in noisy:
            board.push(move)
            score = -self.quiesce(board, -beta, -alpha, ply + 1)
            board.pop()
            if score >= beta:
                return beta
            alpha = max(alpha, score)
        return alpha

    def search(
        self, board: chess.Board, depth: int, alpha: int, beta: int, ply: int
    ) -> int:
        self._tick()
        if board.is_checkmate():
            return -MATE + ply  # sooner mates score higher for the winner
        if ply > 0 and (
            board.is_stalemate()
            or board.is_insufficient_material()
            or board.is_repetition(2)
            or board.halfmove_clock >= 100
        ):
            return 0
        if depth <= 0:
            return self.quiesce(board, alpha, beta, ply)
        key = chess.polyglot.zobrist_hash(board)
        known = self.table.get(key)
        first = known[2] if known else None
        if known and known[0] >= depth and ply > 0 and abs(known[1]) < MATE - 1000:
            # Exact enough for a cut when it already settles the window.
            if known[1] >= beta:
                return beta
        best_score, best_move = -MATE * 2, None
        start_alpha = alpha
        for move in _ordered(board, first):
            board.push(move)
            score = -self.search(board, depth - 1, -beta, -alpha, ply + 1)
            board.pop()
            if score > best_score:
                best_score, best_move = score, move
            if score >= beta:
                self.table[key] = (depth, beta, move)
                return beta
            alpha = max(alpha, score)
        if best_move is not None and alpha > start_alpha:
            self.table[key] = (depth, alpha, best_move)
        elif best_move is not None and key not in self.table:
            self.table[key] = (depth, -MATE * 2, best_move)
        return alpha


def _pick(
    scored: list[tuple[int, int, chess.Move]], spread: int, rng: random.Random
) -> tuple[int, int, chess.Move]:
    """A random move among those within spread of the best (noisy) score."""
    top = max(noisy for noisy, _, _ in scored)
    return rng.choice([item for item in scored if item[0] >= top - spread])


def _best(
    board: chess.Board,
    depth: int,
    noise: int,
    rng: random.Random,
    deadline: float,
    spread: int = 0,
) -> tuple[chess.Move, int, int]:
    """(move, score for the side to move, depth completed)."""
    search = _Search(deadline)
    moves = _ordered(board)
    top, top_score, done = moves[0], 0, 0
    scored: list[tuple[int, int, chess.Move]] = []
    # Deepen one ply at a time, keeping every score of the last full pass.
    for current in range(1, depth + 1):
        try:
            this_pass = []
            alpha = -MATE * 2
            # A copy, so running out of time mid-search leaves the board as
            # it was.
            work = board.copy()
            for move in _ordered(work, top):
                work.push(move)
                score = -search.search(work, current - 1, -MATE * 2, -alpha, 1)
                work.pop()
                this_pass.append((score + rng.randint(0, noise), score, move))
                if noise == 0:
                    # Only moves within spread of the best so far need an
                    # exact score; the rest are cut off below the line.
                    alpha = max(alpha, score - spread - 1)
            scored = this_pass
            _, top_score, top = max(scored, key=lambda item: item[1])
            done = current
        except _OutOfTime:
            break
        if abs(top_score) >= MATE - 1000:
            break  # a forced mate was found: no need to look deeper
    if not scored:
        return top, top_score, done
    _, score, move = _pick(scored, spread, rng)
    return move, score, done


def choose_move(
    fen: str, level: int = 2, rng: random.Random | None = None
) -> chess.Move:
    """The bot's move in a position that is not over."""
    board = chess.Board(fen)
    rng = rng or random.Random()
    move = book_move(board, rng)
    if move is not None:
        return move
    depth, noise = LEVELS[level]
    deadline = time.monotonic() + TIME_LIMIT
    move, _, _ = _best(board, depth, noise, rng, deadline, SPREAD)
    return move


def suggest(fen: str, depth: int = 5) -> dict:
    """KhanalBot's best move and its view of the position, for the analysis
    board. score is in centipawns from White's side; mate is the number of
    moves to a forced mate (negative when Black mates), or None."""
    board = chess.Board(fen)
    deadline = time.monotonic() + TIME_LIMIT
    move, score, done = _best(board, depth, 0, random.Random(0), deadline)
    white_score = score if board.turn == chess.WHITE else -score
    mate = None
    if abs(score) >= MATE - 1000:
        plies = MATE - abs(score)
        moves = (plies + 1) // 2
        mate = moves if white_score > 0 else -moves
    return {
        "move": move.uci(),
        "san": board.san(move),
        "score": max(-MATE, min(MATE, white_score)) if mate is None else None,
        "mate": mate,
        "depth": done,
    }
