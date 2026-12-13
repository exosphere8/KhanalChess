// One place for the API address. Render sets VITE_API_URL to /api, so the
// browser talks to one origin; locally the default is the API on port 8000.
export const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:8000";

export type MoveResult =
  | { valid: true; fen: string; game_over: boolean }
  | { valid: false; error: string };

// Asks the backend whether a move is legal (POST /move, python-chess).
export async function postMove(fen: string, move: string): Promise<MoveResult> {
  const response = await fetch(`${API_URL}/move`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fen, move }),
  });
  if (!response.ok) {
    throw new Error(`POST /move answered ${response.status}`);
  }
  return (await response.json()) as MoveResult;
}
