// "Did you know?" facts shown while you play. Each one is a settled fact
// with a date, not news, so none of them goes out of date.
export type FunFact = { tag: string; text: string };

export const FUN_FACTS: FunFact[] = [
  // Big numbers
  { tag: "Big numbers", text: "There are more possible chess games than atoms in the observable universe. Claude Shannon estimated about 10¹²⁰ games in 1950; the universe has about 10⁸⁰ atoms." },
  { tag: "Big numbers", text: "Put 1 grain of wheat on the first square, 2 on the next, 4 on the next, doubling each time. The whole board holds 18,446,744,073,709,551,615 grains: over 18 quintillion." },
  { tag: "Big numbers", text: "There are about 4.8 × 10⁴⁴ legal chess positions, a 48 followed by 43 zeros. That is the careful estimate of the computer scientist John Tromp." },
  { tag: "Big numbers", text: "After White and Black have each made one move, 400 different positions are possible." },
  { tag: "Big numbers", text: "After both players have made two moves, there are 197,281 possible games. After three moves each, there are 119,060,324." },
  { tag: "Big numbers", text: "The longest possible chess game is about 5,949 moves. The 50-move rule stops it from going on forever." },
  { tag: "Big numbers", text: "The longest tournament game ever played was Nikolić against Arsović in Belgrade, 1989: 269 moves over more than 20 hours. It ended in a draw." },

  // Magnus Carlsen
  { tag: "Magnus Carlsen", text: "Magnus Carlsen reached a classical rating of 2882 in May 2014, the highest in history." },
  { tag: "Magnus Carlsen", text: "Magnus Carlsen became a grandmaster at 13 years and 148 days old, in 2004." },
  { tag: "Magnus Carlsen", text: "Magnus Carlsen went 125 classical games in a row without a loss, from 2018 to 2020." },
  { tag: "Magnus Carlsen", text: "Magnus Carlsen was world champion from 2013 to 2023, then chose not to defend the title." },
  { tag: "Magnus Carlsen", text: "Magnus Carlsen became world number one in January 2010, at 19 years old." },

  // Hikaru Nakamura
  { tag: "Hikaru Nakamura", text: "Hikaru Nakamura became a grandmaster at 15 in 2003, younger than Bobby Fischer had been, a US record at the time." },
  { tag: "Hikaru Nakamura", text: "Hikaru Nakamura has won the US Championship five times: 2005, 2009, 2012, 2015 and 2019." },
  { tag: "Hikaru Nakamura", text: "Hikaru Nakamura is one of the most watched chess streamers in the world and among the best at bullet and blitz." },

  // World champions
  { tag: "World champions", text: "Gukesh Dommaraju became the youngest undisputed world champion in December 2024, at 18, by beating Ding Liren." },
  { tag: "World champions", text: "Garry Kasparov became world champion at 22 in 1985, a record that stood until Gukesh in 2024." },
  { tag: "World champions", text: "Ding Liren became China's first men's world champion in 2023." },
  { tag: "World champions", text: "Viswanathan Anand became India's first grandmaster in 1988 and later won the world championship five times." },
  { tag: "World champions", text: "Bobby Fischer beat Boris Spassky in Reykjavík in 1972, in a match the whole world followed during the Cold War." },

  // Record breakers
  { tag: "Records", text: "Abhimanyu Mishra became the youngest grandmaster ever in 2021, at 12 years, 4 months and 25 days." },
  { tag: "Records", text: "Judit Polgár became a grandmaster at 15 in 1991 and is the strongest woman player in history. She beat Garry Kasparov in 2002." },
  { tag: "Records", text: "IBM's Deep Blue beat world champion Garry Kasparov in a six-game match in 1997, the first time a computer won a match against a reigning champion." },
  { tag: "Records", text: "Today the free, open-source engine Stockfish plays far stronger than any human ever has." },

  // History
  { tag: "History", text: "Chess began in India around the 6th century as chaturanga, then travelled through Persia to the rest of the world." },
  { tag: "History", text: "The word checkmate comes from the Persian shāh māt: the king is helpless." },
  { tag: "History", text: "The queen only became the strongest piece in Spain around 1475. Before that she could move just one square diagonally." },
  { tag: "History", text: "The Elo rating system is named after Arpad Elo, a physics professor. FIDE adopted it in 1970, and KhanalChess uses it too." },

  // On the board
  { tag: "On the board", text: "The fastest checkmate is Fool's Mate, where Black mates on move two: 1. f3 e5 2. g4 Qh4#." },
  { tag: "On the board", text: "En passant is the only capture where the capturing piece does not land on the square of the piece it takes." },
  { tag: "On the board", text: "A knight can visit every square of the board exactly once. This puzzle, the knight's tour, has been studied for over a thousand years." },
  { tag: "On the board", text: "Castling is the only move where two of your pieces move at once." },
];

// The facts in a new random order, so each game starts somewhere different.
export function shuffled(facts: FunFact[], random: () => number = Math.random): FunFact[] {
  const out = [...facts];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
