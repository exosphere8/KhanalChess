import Icon from "./icons";

// The More tab: everything else, as a list.
export default function More({ onSignOut }: { onSignOut: () => void }) {
  return (
    <main className="screen more">
      <header className="screen-bar">
        <span className="icon-btn" aria-hidden="true" />
        <h1>More</h1>
        <span className="icon-btn" aria-hidden="true" />
      </header>
      <h2 className="menu-heading">Account</h2>
      <nav className="menu-list" aria-label="Account">
        <a href="#profile">
          <Icon name="user" />
          <span>Profile</span>
          <Icon name="chevron" className="icon menu-chevron" />
        </a>
        <a href="#friends">
          <Icon name="friends" />
          <span>Friends</span>
          <Icon name="chevron" className="icon menu-chevron" />
        </a>
        <a href="#leaderboard">
          <Icon name="trophy" />
          <span>Leaderboard</span>
          <Icon name="chevron" className="icon menu-chevron" />
        </a>
      </nav>
      <h2 className="menu-heading">Play and learn</h2>
      <nav className="menu-list" aria-label="Play and learn">
        <a href="#puzzles">
          <Icon name="puzzle" />
          <span>Puzzles</span>
          <Icon name="chevron" className="icon menu-chevron" />
        </a>
        <a href="#puzzles/daily">
          <Icon name="flame" />
          <span>Daily puzzle</span>
          <Icon name="chevron" className="icon menu-chevron" />
        </a>
        <a href="#analysis">
          <Icon name="board" />
          <span>Analysis board</span>
          <Icon name="chevron" className="icon menu-chevron" />
        </a>
        <a href="#online">
          <Icon name="globe" />
          <span>Challenges and links</span>
          <Icon name="chevron" className="icon menu-chevron" />
        </a>
        <a href="#play">
          <Icon name="bot" />
          <span>KhanalBot</span>
          <Icon name="chevron" className="icon menu-chevron" />
        </a>
      </nav>
      <h2 className="menu-heading">Settings</h2>
      <nav className="menu-list" aria-label="Settings">
        <a href="#settings">
          <Icon name="gear" />
          <span>Board, sound and account</span>
          <Icon name="chevron" className="icon menu-chevron" />
        </a>
      </nav>
      <h2 className="menu-heading">Help</h2>
      <nav className="menu-list" aria-label="Help">
        <a href="#about">
          <Icon name="info" />
          <span>About Us and support</span>
          <Icon name="chevron" className="icon menu-chevron" />
        </a>
        <button type="button" onClick={onSignOut}>
          <Icon name="signout" />
          <span>Sign out</span>
        </button>
      </nav>
    </main>
  );
}
