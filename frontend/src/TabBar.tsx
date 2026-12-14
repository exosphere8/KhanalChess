import Icon from "./icons";

type Tab = { href: string; label: string; icon: Parameters<typeof Icon>[0]["name"]; match: RegExp };

const TABS: Tab[] = [
  { href: "#", label: "Home", icon: "home", match: /^#?$|^#profile$/ },
  { href: "#new", label: "Play", icon: "play", match: /^#new$|^#online$|^#join\// },
  { href: "#puzzles", label: "Puzzles", icon: "puzzle", match: /^#puzzles/ },
  { href: "#friends", label: "Friends", icon: "friends", match: /^#friends$|^#player\// },
  { href: "#leaderboard", label: "Ranks", icon: "trophy", match: /^#leaderboard$/ },
  { href: "#more", label: "More", icon: "more", match: /^#more$|^#about$|^#settings$/ },
];

// The bar along the bottom once you are signed in, as in a phone app.
// The screens it leads to are its children, so they keep clear of it.
export default function TabBar({ hash }: { hash: string }) {
  return (
    <nav className="tab-bar" aria-label="Main">
      {TABS.map((tab) => {
        const current = tab.match.test(hash);
        return (
          <a key={tab.href} href={tab.href} className="tab" aria-current={current ? "page" : undefined}>
            <Icon name={tab.icon} />
            <span>{tab.label}</span>
          </a>
        );
      })}
    </nav>
  );
}
