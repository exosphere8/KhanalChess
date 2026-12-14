import { useEffect, useSyncExternalStore } from "react";
import { API_URL } from "./api";

// The live connection to the server (backend/live.py): one WebSocket for
// the whole tab. It reconnects on its own, and joins again the games this
// tab is showing. Moves, challenges and chat arrive here the moment they
// happen. On https the socket is wss, encrypted the same way as the page.

export type LiveMessage = { type: string; [key: string]: unknown };
export type LiveStatus = "off" | "connecting" | "open";
type Listener = (message: LiveMessage) => void;

export function liveUrl(): string {
  if (API_URL.startsWith("/")) {
    const scheme = window.location.protocol === "https:" ? "wss" : "ws";
    return `${scheme}://${window.location.host}${API_URL}/ws`;
  }
  return `${API_URL.replace(/^http/, "ws")}/ws`;
}

const PING_EVERY = 25_000;
const MAX_WAIT = 15_000;
// The server closes with 1008 when the session or the site is not right:
// trying again would not help.
const POLICY = 1008;

class Live {
  private socket: WebSocket | null = null;
  private listeners = new Set<Listener>();
  private statusListeners = new Set<() => void>();
  private joined = new Set<number>();
  private wanted = false;
  private tries = 0;
  private retry: ReturnType<typeof setTimeout> | undefined;
  private ping: ReturnType<typeof setInterval> | undefined;
  status: LiveStatus = "off";

  start() {
    if (this.wanted) return;
    this.wanted = true;
    this.connect();
  }

  stop() {
    this.wanted = false;
    clearTimeout(this.retry);
    this.socket?.close();
    this.socket = null;
    this.joined.clear();
    this.setStatus("off");
  }

  // Send if connected. Moves are not queued: a move on a stale board
  // would be refused anyway, so the screen locks the board instead.
  send(message: LiveMessage): boolean {
    if (this.socket?.readyState !== WebSocket.OPEN) return false;
    this.socket.send(JSON.stringify(message));
    return true;
  }

  join(game: number) {
    this.joined.add(game);
    this.send({ type: "join", game });
  }

  leave(game: number) {
    this.joined.delete(game);
    this.send({ type: "leave", game });
  }

  subscribe(listener: Listener) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  subscribeStatus = (listener: () => void) => {
    this.statusListeners.add(listener);
    return () => {
      this.statusListeners.delete(listener);
    };
  };

  getStatus = () => this.status;

  private setStatus(status: LiveStatus) {
    this.status = status;
    this.statusListeners.forEach((listener) => listener());
  }

  private connect() {
    this.setStatus("connecting");
    const socket = new WebSocket(liveUrl());
    this.socket = socket;
    socket.onopen = () => {
      this.tries = 0;
      this.setStatus("open");
      this.joined.forEach((game) => socket.send(JSON.stringify({ type: "join", game })));
      clearInterval(this.ping);
      this.ping = setInterval(() => this.send({ type: "ping" }), PING_EVERY);
    };
    socket.onmessage = (event) => {
      let message: LiveMessage;
      try {
        message = JSON.parse(String(event.data)) as LiveMessage;
      } catch {
        return;
      }
      this.listeners.forEach((listener) => listener(message));
    };
    socket.onclose = (event) => {
      clearInterval(this.ping);
      if (this.socket !== socket) return;
      this.socket = null;
      if (!this.wanted || event.code === POLICY) {
        this.setStatus("off");
        return;
      }
      this.setStatus("connecting");
      // Wait a little longer after each failure: 1, 2, 4… up to 15 seconds.
      const wait = Math.min(MAX_WAIT, 1000 * 2 ** this.tries++);
      this.retry = setTimeout(() => this.connect(), wait);
    };
  }
}

export const live = new Live();

// Run a function for each live message while a component is shown.
export function useLive(listener: Listener) {
  useEffect(() => live.subscribe(listener), [listener]);
}

export function useLiveStatus(): LiveStatus {
  return useSyncExternalStore(live.subscribeStatus, live.getStatus);
}
