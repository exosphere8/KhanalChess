import Logo from "./Logo";

const WHATSAPP = "+977 986 319 1775";
const WHATSAPP_LINK = "https://wa.me/9779863191775";
const EMAIL = "khanalchess.0001@gmail.com";

export default function About() {
  return (
    <main className="about">
      <a className="icon-btn" href="#" aria-label="Back to menu">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
      </a>
      <Logo />
      <h1>About KhanalChess</h1>

      <p className="lead">
        KhanalChess is a minimalist chess game made by Midnight Croissant.
      </p>
      <p>
        It began on 11 November 2026 as my final-year computer engineering
        project and a personal challenge: take an idea from my head to a
        deployed product, one small reviewed change at a time, and learn
        DevOps and clean code from end to end along the way.
      </p>
      <p>
        You can play KhanalBot, players online, puzzles and friends on the same device.
        Every move is checked on our server, which runs on AWS in Sydney.
      </p>
      <p>
        Game reports use <a href="https://stockfishchess.org" rel="noopener">Stockfish</a>, the free chess engine,
        running in your own browser. It is free software under the GNU GPL version 3:
        see <a href="/engine/NOTICE.txt">where its source code is</a>.
      </p>

      <h2>Support</h2>
      <p>Questions, problems or ideas? I would love to hear from you.</p>
      <ul className="contacts">
        <li>
          WhatsApp: <a href={WHATSAPP_LINK} rel="noopener">{WHATSAPP}</a>
        </li>
        <li>
          Email: <a href={`mailto:${EMAIL}`}>{EMAIL}</a>
        </li>
      </ul>

      <h2>Thank you</h2>
      <p>
        Thank you for choosing KhanalChess. Every game you play here means a
        lot to me, and every message helps make it better.
      </p>
      <p className="signature">Midnight Croissant</p>
    </main>
  );
}
