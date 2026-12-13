import chess


def validate_move(fen: str, uci_move: str) -> dict:
    """Check a move against a position.

    fen: the position as a FEN string.
    uci_move: the move in UCI format, for example "e2e4".
    """
    try:
        board = chess.Board(fen)
    except ValueError:
        return {"valid": False, "error": "invalid position"}

    try:
        move = chess.Move.from_uci(uci_move)
    except ValueError:
        return {"valid": False, "error": "invalid move format"}

    if move not in board.legal_moves:
        return {"valid": False, "error": "illegal move"}

    # The move in standard notation (e4, Nxf7+), for the move list.
    san = board.san(move)
    board.push(move)
    return {"valid": True, "san": san, "fen": board.fen(), **game_state(board)}


def game_state(board: chess.Board) -> dict:
    """Whether the game is over and, if so, who won and why."""
    outcome = board.outcome()
    if outcome is None:
        return {"game_over": False, "result": None}
    winner = {chess.WHITE: "white", chess.BLACK: "black"}.get(outcome.winner)
    reason = outcome.termination.name.lower().replace("_", " ")
    return {"game_over": True, "result": {"winner": winner, "reason": reason}}
