import type { ReactNode } from "react";

// A page with a back button and a title: profile, friends, leaderboard.
// back is null on a page the tab bar opens, which has nowhere to go back to.
export default function Screen({
  title,
  back = "#",
  children,
}: {
  title: string;
  back?: string | null;
  children: ReactNode;
}) {
  return (
    <main className="screen">
      <header className="screen-bar">
        {back === null ? (
          <span className="icon-btn" aria-hidden="true" />
        ) : (
          <a className="icon-btn" href={back} aria-label={back === "#" ? "Back to home" : "Back"}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
          </a>
        )}
        <h1>{title}</h1>
        <span className="icon-btn" aria-hidden="true" />
      </header>
      {children}
    </main>
  );
}
