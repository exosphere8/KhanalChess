import type { ReportData } from "./report";

// One place for the API address. In production it is /api on the site's own
// address (Caddy sends it to the API); locally the default is port 8000.
export const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:8000";

export type Result = { winner: "white" | "black" | null; reason: string };

export type MoveResult =
  | { valid: true; san: string; fen: string; game_over: boolean; result: Result | null }
  | { valid: false; error: string };

// next_name_change_at: when you may change your name again; null (or
// missing) when you may change it now.
export type User = { id: number; display_name: string; next_name_change_at?: string | null };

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
  // When it finished, or began if it has not.
  played_at?: string;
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

export type Friend = { id: number; display_name: string; rating: number; online?: boolean };

// A player as an online game or a challenge names them. In a finished
// game, a player who has deleted their account has no id or rating.
export type Person = { id: number; display_name: string; rating: number };
export type GamePerson = { id: number | null; display_name: string; rating: number | null };

// A game between two players online, as the server keeps it.
export type OnlineGame = {
  id: number;
  white: GamePerson;
  black: GamePerson;
  moves: string[];
  fen: string;
  turn: "white" | "black";
  status: "playing" | "finished";
  winner: "white" | "black" | null;
  reason: string | null;
  draw_offer: "white" | "black" | null;
  white_change: number | null;
  black_change: number | null;
  clock: GameClock | null;
  played_at?: string;
};

export type ChallengeColor = "white" | "black" | "random";

// Time controls: minutes each plus seconds added after every move.
export const TIME_CONTROLS = ["3+2", "5+3", "10+0", "15+10"] as const;
export type TimeControl = (typeof TIME_CONTROLS)[number];

// A timed game's clock: each side's time left in milliseconds when the
// server sent it, and the side whose clock is running (none until both
// sides have moved, and after the game).
export type GameClock = {
  control: TimeControl;
  initial: number;
  increment: number;
  white: number;
  black: number;
  running: "white" | "black" | null;
};

// A challenge to a friend (opponent set) or an open link (opponent null).
// color is the challenger's. rematch_of is the finished game a rematch was
// asked from.
export type Challenge = {
  code: string;
  challenger: Person;
  opponent: Person | null;
  color: ChallengeColor;
  status: "open" | "accepted" | "declined" | "cancelled" | "expired";
  game_id: number | null;
  created_at: string;
  rematch_of: number | null;
  clock: TimeControl | null;
};

export type FriendLists = { friends: Friend[]; incoming: Friend[]; outgoing: Friend[] };

// A failed request, with the HTTP status (0 when the server was unreachable).
export class ApiError extends Error {
  constructor(
    public status: number,
    // The server's explanation, when it sent one.
    public detail: unknown = null,
  ) {
    super(`API answered ${status}`);
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    credentials: "include",
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  if (!response.ok) {
    let detail: unknown = null;
    try {
      detail = ((await response.json()) as { detail?: unknown }).detail ?? null;
    } catch {
      // No JSON body: the status says enough.
    }
    throw new ApiError(response.status, detail);
  }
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
export const getGame = (id: number) => call<ServerGame>(`/games/${id}`);

// KhanalBot's suggestion on the analysis board. score is in centipawns
// from White's side; mate counts moves to mate (negative: Black mates).
export type Suggestion = { move: string; san: string; score: number | null; mate: number | null; depth: number };
export const suggestMove = (fen: string) => call<Suggestion>("/analyse", post({ fen }));

// Deleting your account: the server needs the word DELETE.
export const deleteAccount = () =>
  call<void>("/me", { method: "DELETE", body: JSON.stringify({ confirm: "DELETE" }) });

// Puzzles: a position, the move that gave the chance away, then the
// winning line. Your puzzle rating moves with each first try.
export type Puzzle = { id: number; fen: string; moves: string[]; rating: number; themes: string[] };
export type PuzzleNext = {
  puzzle: Puzzle;
  rating: number;
  solved: number;
  streak: number;
  // Your plan, and the free puzzles left today (null: no limit today).
  plan: "free" | "pro";
  left_today: number | null;
  free_per_day: number;
  limits_from: string;
};
export type PuzzleResult = { rating: number; change: number; rated: boolean };
export const nextPuzzle = () => call<PuzzleNext>("/puzzles/next");
export const getPuzzle = (id: number) => call<PuzzleNext>(`/puzzles/${id}`);
export const dailyPuzzle = () => call<PuzzleNext>("/puzzles/daily");
export const sendPuzzleResult = (id: number, solved: boolean, hinted: boolean) =>
  call<PuzzleResult>(`/puzzles/${id}/result`, post({ solved, hinted }));

// Players, friends and the leaderboard.
export const getPlayer = (id: number) => call<Player>(`/users/${id}`);

// A finished game in your history, from your side. KhanalBot has no id.
export type PastGame = {
  kind: "bot" | "online";
  id: number;
  opponent: { id: number | null; display_name: string; rating: number | null };
  clock: TimeControl | null;
  result: "won" | "lost" | "drawn";
  reason: string | null;
  rating_change: number | null;
  finished_at: string | null;
};
export type Home = { joined: string; friends: number; total_games: number; games: PastGame[] };
export const getHome = () => call<Home>("/me/home");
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

// Online play: challenges start games; the live socket (live.ts) does the rest.
export const createChallenge = (opponent_id: number | null, color: ChallengeColor, clock: TimeControl | null = null) =>
  call<Challenge>("/challenges", post({ opponent_id, color, clock }));
export const getChallenges = () =>
  call<{ incoming: Challenge[]; outgoing: Challenge[] }>("/challenges");
export const getChallenge = (code: string) =>
  call<Challenge>(`/challenges/${encodeURIComponent(code)}`);
export const acceptChallenge = (code: string) =>
  call<OnlineGame>(`/challenges/${encodeURIComponent(code)}/accept`, post());
export const closeChallenge = (code: string) =>
  call<void>(`/challenges/${encodeURIComponent(code)}`, { method: "DELETE" });
export const getOnlineGames = () => call<{ games: OnlineGame[] }>("/online-games");
export const getOnlineGame = (id: number) => call<OnlineGame>(`/online-games/${id}`);
// Ask for a rematch, or accept the one already asked: the answer is the
// waiting challenge or the new game.
export const askRematch = (id: number) =>
  call<{ challenge?: Challenge; game?: OnlineGame }>(`/online-games/${id}/rematch`, post());

// The link that opens a challenge.
export const challengeLink = (code: string) => `${window.location.origin}/#join/${code}`;

// Game reports (Stockfish runs in the browser; the server counts reports
// against the daily limit and keeps them). left_today is null when there
// is no limit today.
export type AnalysisLimits = {
  plan: "free" | "pro";
  left_today: number | null;
  per_day: number;
  free_per_day: number;
  pro_per_day: number;
  limits_from: string;
};
export type AnalysisState = AnalysisLimits & { started: boolean; report: ReportData | null };
export const getAnalysis = (kind: "bot" | "online", id: number) => call<AnalysisState>(`/analyses/${kind}/${id}`);
export const startAnalysis = (kind: "bot" | "online", id: number) =>
  call<AnalysisLimits & { started: true }>(`/analyses/${kind}/${id}`, post());
export const saveAnalysis = (kind: "bot" | "online", id: number, report: ReportData) =>
  call<{ saved: true }>(`/analyses/${kind}/${id}`, { method: "PUT", body: JSON.stringify(report) });
