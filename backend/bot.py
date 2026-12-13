"""The computer opponent: a small alpha-beta search with python-chess.

Three levels. Each searches a little deeper, and all stop at a time limit so
one request cannot hold the small API server for long.
"""

import random
import time

import chess

VALUES = {
    chess.PAWN: 100,
    chess.KNIGHT: 320,
    chess.BISHOP: 330,
    chess.ROOK: 500,
    chess.QUEEN: 900,
    chess.KING: 0,
}

# (search depth, random noise in centipawns) for each level.
LEVELS = {1: (1, 120), 2: (2, 25), 3: (3, 0)}
TIME_LIMIT = 1.5  # seconds
MATE = 100_000


class _OutOfTime(Exception):
    pass


def _centre(square: chess.Square) -> int:
    """0 on the edge, 6 in the middle four squares."""
    file, rank = chess.square_file(square), chess.square_rank(square)
    return 6 - int(abs(3.5 - file) + abs(3.5 - rank))


def evaluate(board: chess.Board) -> int:
    """Score for the side to move: material, plus a little for the centre."""
    score = 0
    for square, piece in board.piece_map().items():
        value = VALUES[piece.piece_type]
        if piece.piece_type in (chess.KNIGHT, chess.BISHOP, chess.PAWN):
            value += _centre(square) * 4
        score += value if piece.color == board.turn else -value
    return score


def _ordered(board: chess.Board) -> list[chess.Move]:
    """Captures and promotions first, best victims first."""

    def key(move: chess.Move) -> int:
        victim = board.piece_at(move.to_square)
        return (VALUES[victim.piece_type] if victim else 0) + (
            800 if move.promotion else 0
        )

    return sorted(board.legal_moves, key=key, reverse=True)


def _search(
    board: chess.Board, depth: int, alpha: int, beta: int, deadline: float
) -> int:
    if time.monotonic() > deadline:
        raise _OutOfTime
    if board.is_checkmate():
        return -MATE - depth  # sooner mates score higher for the winner
    if board.is_game_over():
        return 0
    if depth == 0:
        return evaluate(board)
    for move in _ordered(board):
        board.push(move)
        score = -_search(board, depth - 1, -beta, -alpha, deadline)
        board.pop()
        if score >= beta:
            return beta
        alpha = max(alpha, score)
    return alpha


def choose_move(
    fen: str, level: int = 2, rng: random.Random | None = None
) -> chess.Move:
    """The bot's move in a position that is not over."""
    board = chess.Board(fen)
    depth, noise = LEVELS[level]
    rng = rng or random.Random()
    deadline = time.monotonic() + TIME_LIMIT
    moves = _ordered(board)
    best = moves[0]
    # Deepen one ply at a time, keeping the best move of the last full pass.
    for current in range(1, depth + 1):
        try:
            scored = []
            for move in moves:
                board.push(move)
                score = -_search(board, current - 1, -MATE * 2, MATE * 2, deadline)
                board.pop()
                scored.append((score + rng.randint(0, noise), move))
            best = max(scored, key=lambda item: item[0])[1]
        except _OutOfTime:
            break
    return best
