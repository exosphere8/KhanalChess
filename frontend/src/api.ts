// One place for the API address. In production it is /api on the site's own
// address (Caddy sends it to the API); locally the default is port 8000.
export const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:8000";

export type Result = { winner: "white" | "black" | null; reason: string };

export type MoveResult =
  | { valid: true; san: string; fen: string; game_over: boolean; result: Result | null }
  | { valid: false; error: string };

export type BotResult = { move: string; san: string; fen: string; game_over: boolean; result: Result | null };

export type User = { id: number; display_name: string };

// A failed request, with the HTTP status (0 when the server was unreachable).
export class ApiError extends Error {
  constructor(public status: number) {
    super(`API answered ${status}`);
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    credentials: "include",
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  if (!response.ok) throw new ApiError(response.status);
  return (await response.json()) as T;
}

// Asks the backend whether a move is legal (POST /move, python-chess).
export const postMove = (fen: string, move: string) =>
  call<MoveResult>("/move", { method: "POST", body: JSON.stringify({ fen, move }) });

// Asks the bot for its reply (signed-in players only).
export const postBotMove = (fen: string, level: number) =>
  call<BotResult>("/bot/move", { method: "POST", body: JSON.stringify({ fen, level }) });

// The signed-in player, or null when nobody is signed in.
export async function getMe(): Promise<User | null> {
  try {
    return await call<User>("/me");
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

export async function logout(): Promise<void> {
  await fetch(`${API_URL}/logout`, { method: "POST", credentials: "include" });
}
