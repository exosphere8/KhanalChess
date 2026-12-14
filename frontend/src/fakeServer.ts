import { vi } from "vitest";

type Answer = { status?: number; body?: unknown } | ((init: RequestInit | undefined) => { status?: number; body?: unknown });

// A stand-in for the API in tests: "GET /me" or "POST /games" maps to an
// answer; anything else is a 404. Returns the fetch mock to check calls.
export function fakeServer(routes: Record<string, Answer>) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const path = url.replace("http://localhost:8000", "");
    const route = routes[`${init?.method ?? "GET"} ${path}`];
    const answer = typeof route === "function" ? route(init) : route;
    const status = answer ? (answer.status ?? 200) : 404;
    return { ok: status < 400, status, json: async () => answer?.body ?? {} };
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

// The calls made to one route, with their JSON bodies.
export function callsTo(fetchMock: ReturnType<typeof fakeServer>, method: string, path: string) {
  return fetchMock.mock.calls
    .filter(([url, init]) => url === `http://localhost:8000${path}` && (init?.method ?? "GET") === method)
    .map(([, init]) => (init?.body ? JSON.parse(init.body as string) : undefined));
}
