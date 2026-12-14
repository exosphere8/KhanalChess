// The KhanalChess battle unicorn: a knight with a golden horn and armour.
// Drawn on the same 45 by 45 grid as the knight in Pieces.tsx, so it is
// original artwork and sits well beside the board pieces. The motion lives
// in style.css (.unicorn) and stops when the device asks for reduced motion.
type UnicornProps = {
  className?: string;
};

export default function Unicorn({ className = "unicorn" }: UnicornProps) {
  return (
    <svg
      className={className}
      viewBox="9 1.5 28 38.5"
      role="img"
      aria-label="KhanalChess battle unicorn"
      focusable="false"
    >
      <g className="unicorn-body">
        {/* golden horn, with a spiral of darker stripes */}
        <g className="unicorn-horn">
          <path d="M23.3 14.3L12.5 3.2L19.4 17Z" fill="var(--accent)" stroke="#06323C" strokeWidth="0.6" strokeLinejoin="round" />
          <path
            d="M21.06 12.55L18.14 13.21M19.05 10.35L16.67 10.61M17.03 8.15L15.21 8.01M15.22 6.17L13.89 5.67"
            stroke="#B97A16"
            strokeWidth="0.55"
            strokeLinecap="round"
          />
          <path className="unicorn-shine" d="M21.4 13.4L13.6 4.6" stroke="#fff" strokeWidth="0.4" opacity="0.7" strokeLinecap="round" />
        </g>

        {/* mane flowing down the neck */}
        <path
          d="M25.4 12.4C30 12 34.2 14.6 35.8 19l-2.6-.3c2.2 2.2 3.2 5.2 3 8.4l-2.3-1.3c1.3 2.5 1.5 5.4.6 8.2L31 33.6 29 20z"
          fill="var(--accent)"
          stroke="#06323C"
          strokeWidth="0.6"
          strokeLinejoin="round"
        />

        {/* the knight's head, as in Pieces.tsx */}
        <path
          d="M17 34c0-5.8 2.2-8.8 5-11.2-2 .5-3.7 1.4-5.3 2.8l-1.9-2.8c1.6-4 4.2-7.8 8.2-9.6l.6-3.2 2.4 2.7c4.6 1.2 7 6.2 7 11.8 0 3.6-.8 6.4-1.7 9.5z"
          fill="var(--text)"
          stroke="#06323C"
          strokeWidth="0.9"
          strokeLinejoin="round"
        />

        {/* armour: a gold chanfron down the face and a band across the neck */}
        <path d="M20.4 17.6l1.6 1-4.6 5.1-1.5-1.5z" fill="var(--accent)" stroke="#06323C" strokeWidth="0.5" strokeLinejoin="round" />
        <path d="M22.4 28.6c2.6-.9 5.6-.9 9.3.2l-.4 2.2c-3.4-1-6.2-1-9.3-.1z" fill="var(--accent)" stroke="#06323C" strokeWidth="0.5" strokeLinejoin="round" />

        <circle cx="22.3" cy="15.4" r="1.1" fill="#06323C" />
        <circle cx="21.95" cy="15.05" r="0.35" fill="#fff" />

        {/* plinth */}
        <rect x="13.5" y="34" width="18" height="4" rx="1.6" fill="var(--accent)" stroke="#06323C" strokeWidth="0.9" />
      </g>
    </svg>
  );
}
