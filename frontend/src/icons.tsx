// Small line icons for the menus, drawn for KhanalChess on a 24 by 24
// grid. They take their colour from the text around them.
type IconProps = { name: keyof typeof PATHS; className?: string };

const PATHS = {
  home: "M4 11l8-7 8 7M6 9.5V20h4.5v-5h3v5H18V9.5",
  play: "M9 20h6M8.5 17h7l-1-5.5M10 11.5h4M12 4.5a2.3 2.3 0 1 1 0 4.6a2.3 2.3 0 0 1 0-4.6M9.5 11.5L8.5 17",
  friends: "M9 11a3 3 0 1 0 0-6a3 3 0 0 0 0 6M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5M16 11a2.6 2.6 0 1 0-.9-5.05M17.5 14.2c1.7.6 2.7 2.2 3 4.8",
  trophy: "M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v3M8.5 20h7l-1-4h-5z",
  more: "M4 7h16M4 12h16M4 17h16",
  puzzle: "M5 8h3.5a2 2 0 1 1 4 0H16v3.5a2 2 0 1 1 0 4V19h-3.5a2 2 0 1 0-4 0H5v-3.5a2 2 0 1 0 0-4z",
  board: "M4 4h16v16H4zM4 12h16M12 4v16M8 4v4M4 8h4M16 12v4M12 16h4M8 12v4M4 16h4M16 4v4M12 8h4M20 8h-4M20 16h-4M16 20v-4M12 20v-4M8 20v-4",
  gear: "M12 15a3 3 0 1 0 0-6a3 3 0 0 0 0 6M19.4 13.5l1.6 1.2-2 3.4-1.9-.7a7 7 0 0 1-1.9 1.1L15 20.5h-4l-.3-2a7 7 0 0 1-1.9-1.1l-1.9.7-2-3.4 1.6-1.2a7 7 0 0 1 0-3l-1.6-1.2 2-3.4 1.9.7a7 7 0 0 1 1.9-1.1l.3-2h4l.3 2a7 7 0 0 1 1.9 1.1l1.9-.7 2 3.4-1.6 1.2a7 7 0 0 1 0 3",
  trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",
  clock: "M12 21a8 8 0 1 0 0-16a8 8 0 0 0 0 16M12 9v4l2.5 2M10 2.5h4",
  bot: "M6 9h12v9H6zM9.5 13h.01M14.5 13h.01M12 9V6M12 5.5a1 1 0 1 0 0-.01M4 12v3M20 12v3M10 16h4",
  globe: "M12 21a9 9 0 1 0 0-18a9 9 0 0 0 0 18M3 12h18M12 3c2.6 2.6 3.6 5.6 3.6 9S14.6 18.4 12 21M12 3c-2.6 2.6-3.6 5.6-3.6 9s1 6.4 3.6 9",
  device: "M7 3h10v18H7zM11 18h2",
  user: "M12 12a4 4 0 1 0 0-8a4 4 0 0 0 0 8M4.5 20c.8-3.8 3.7-6 7.5-6s6.7 2.2 7.5 6",
  info: "M12 21a9 9 0 1 0 0-18a9 9 0 0 0 0 18M12 11v6M12 7.5v.01",
  signout: "M10 4H5v16h5M14 8l4 4-4 4M18 12H9",
  chevron: "M9 5l7 7-7 7",
  down: "M6 9l6 6 6-6",
  qr: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM18 14h2M14 18v2",
  addFriend: "M10 11a3.5 3.5 0 1 0 0-7a3.5 3.5 0 0 0 0 7M3.5 20c.7-3.6 3.3-5.5 6.5-5.5c1.4 0 2.7.4 3.7 1M18 14v6M15 17h6",
  flame: "M12 21c-3.6 0-6-2.4-6-5.6c0-3.4 2.8-5.2 3.6-8.4c1.8 1.2 2.4 3 2.4 4.4c.8-.6 1.4-1.6 1.6-2.8c2 1.6 4.4 4 4.4 6.8c0 3.2-2.4 5.6-6 5.6z",
} as const;

export default function Icon({ name, className = "icon" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d={PATHS[name]} />
    </svg>
  );
}
