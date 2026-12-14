// One place for the API address. In production it is /api on the site's own
// address (Caddy sends it to the API); locally the default is port 8000.
export const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:8000";

export type Result = { winner: "white" | "black" | null; reason: string };

export type MoveResult =
  | { valid: true; san: string; fen: string; game_over: boolean; result: Result | null }
  | { valid: false; error: string };

export type User = { id: number; display_name: string };

// A rated game against KhanalBot, as the server keeps it. moves are UCI
// (e2e4); status is from the player's side.
export type ServerGame = {
  id: number;
  level: number;
  color: "white" | "black";
  moves: string[];
  status: "playing" | "won" | "lost" | "drawn";
  reason: string | null;
  rating_change: number | null;
  fen: string;
  rating: number;
};

// How you stand with another player: outgoing means you asked them,
// incoming means they asked you.
export type FriendStatus = "self" | "friends" | "outgoing" | "incoming" | "none";

export type Player = {
  id: number;
  display_name: string;
  rating: number;
  wins: number;
  losses: number;
  draws: number;
  friend_status: FriendStatus;
};

export type RankedPlayer = Player & { rank: number };

export type Friend = { id: number; display_name: string; rating: number };

export type FriendLists = { friends: Friend[]; incoming: Friend[]; outgoing: Friend[] };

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
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

// Asks the backend whether a move is legal (POST /move, python-chess).
export const postMove = (fen: string, move: string) =>
  call<MoveResult>("/move", { method: "POST", body: JSON.stringify({ fen, move }) });

const post = (body?: unknown): RequestInit => ({
  method: "POST",
  body: body === undefined ? undefined : JSON.stringify(body),
});

// Rated games: the server plays KhanalBot's replies and keeps the result.
export const getCurrentGame = () => call<{ game: ServerGame | null }>("/games/current");
export const startGame = (level: number, side: "white" | "black") =>
  call<ServerGame>("/games", post({ level, side }));
export const playGameMove = (id: number, move: string) =>
  call<{ game: ServerGame; reply: string | null }>(`/games/${id}/moves`, post({ move }));
export const resignGame = (id: number) => call<ServerGame>(`/games/${id}/resign`, post());

// Players, friends and the leaderboard.
export const getPlayer = (id: number) => call<Player>(`/users/${id}`);
export const searchPlayers = (q: string) =>
  call<{ players: Player[] }>(`/users/search?q=${encodeURIComponent(q)}`);
export const getLeaderboard = () =>
  call<{ players: RankedPlayer[]; me: RankedPlayer | null }>("/leaderboard");
export const getFriends = () => call<FriendLists>("/friends");
export const addFriend = (id: number) =>
  call<{ friend_status: FriendStatus }>("/friends/requests", post({ user_id: id }));
export const acceptFriend = (id: number) => call<void>(`/friends/requests/${id}/accept`, post());
export const removeFriend = (id: number) => call<void>(`/friends/${id}`, { method: "DELETE" });
export const renameMe = (display_name: string) =>
  call<User>("/me", { method: "PATCH", body: JSON.stringify({ display_name }) });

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
