// The KhanalChess unicorn: a lifelike unicorn head on a gold chess
// plinth, drawn as plain SVG for this site. A pearl-white coat with soft
// shading, a flowing golden mane and a spiral golden horn. The motion
// lives in style.css (.unicorn) and stops when the device asks for
// reduced motion.
type UnicornProps = {
  className?: string;
};

export default function Unicorn({ className = "unicorn" }: UnicornProps) {
  return (
    <svg
      className={className}
      viewBox="22 0 202 220"
      role="img"
      aria-label="KhanalChess unicorn"
      focusable="false"
    >
      <defs>
        <linearGradient id="kc-uni-coat" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="0.55" stopColor="#F4EFE6" />
          <stop offset="1" stopColor="#CFC6B6" />
        </linearGradient>
        <radialGradient id="kc-uni-cheek" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#B9AE9C" stopOpacity="0.45" />
          <stop offset="1" stopColor="#B9AE9C" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="kc-uni-mane" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFE7B0" />
          <stop offset="0.45" stopColor="#F4B03E" />
          <stop offset="1" stopColor="#A8701C" />
        </linearGradient>
        <linearGradient id="kc-uni-horn" x1="0" y1="0" x2="1" y2="0.3">
          <stop offset="0" stopColor="#FFF3CF" />
          <stop offset="0.5" stopColor="#F4B03E" />
          <stop offset="1" stopColor="#9C6516" />
        </linearGradient>
        <linearGradient id="kc-uni-gold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFE7B0" />
          <stop offset="0.5" stopColor="#F4B03E" />
          <stop offset="1" stopColor="#A8701C" />
        </linearGradient>
      </defs>

      <g className="unicorn-body">
        {/* mane behind the neck, falling in locks */}
        <path
          d="M116 50C138 40 166 50 182 70c12 14 14 28 24 40c-6 0-10-2-14-6c10 14 14 30 24 44c-6 0-12-2-16-6c8 16 10 34 18 50c-8-2-14-6-18-12c2 10 4 18 10 26L180 206C178 160 168 110 150 80C140 64 128 54 116 50Z"
          fill="url(#kc-uni-mane)"
          stroke="#7A4F12"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        <g fill="none" stroke="#FFF3CF" strokeWidth="1.6" strokeLinecap="round" opacity="0.65">
          <path d="M146 54c16 6 28 18 34 34" />
          <path d="M184 96c8 14 12 28 22 42" />
          <path d="M194 150c6 14 8 28 16 42" />
        </g>
        <g fill="none" stroke="#8A5A14" strokeWidth="1.3" strokeLinecap="round" opacity="0.5">
          <path d="M176 82c10 20 14 40 16 60" />
          <path d="M190 140c6 20 8 40 6 60" />
        </g>

        {/* ear, behind the head */}
        <path d="M116 58C114 42 118 28 127 17c6 12 9 26 8 42z" fill="url(#kc-uni-coat)" stroke="#06323C" strokeWidth="2" strokeLinejoin="round" />
        <path d="M120 54c0-10 2-20 7-28c3 9 4 18 3 28z" fill="#C9A98A" opacity="0.7" />

        {/* head and neck */}
        <path
          d="M118 52C104 56 90 68 78 82C64 98 52 114 42 128C36 136 32 146 33 154C34 162 40 166 47 164C50 168 56 173 64 172C76 170 90 162 104 152C112 147 118 142 122 146C124 164 126 184 128 206L192 206C190 176 186 140 178 112C170 84 150 56 118 52Z"
          fill="url(#kc-uni-coat)"
          stroke="#06323C"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        {/* shading: cheek, jaw, throat and muzzle */}
        <ellipse cx="104" cy="122" rx="24" ry="20" fill="url(#kc-uni-cheek)" />
        <g fill="none" stroke="#9E9381" strokeLinecap="round">
          <path d="M66 166C84 160 100 150 110 138C118 128 118 116 110 106" strokeWidth="1.8" opacity="0.7" />
          <path d="M126 152C128 170 130 186 132 200" strokeWidth="1.6" opacity="0.45" />
          <path d="M72 96C80 92 88 92 94 96" strokeWidth="1.2" opacity="0.45" />
          <path d="M44 136C48 144 50 150 48 158" strokeWidth="1.2" opacity="0.45" />
        </g>
        <path d="M158 92c10 26 16 60 18 104" fill="none" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" opacity="0.55" />

        {/* nostril and mouth */}
        <path d="M40 140c4-4 10-3 11 2c1 4-2 7-6 6" fill="none" stroke="#06323C" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M37 158c5 1 10 0 15 3" fill="none" stroke="#06323C" strokeWidth="1.6" strokeLinecap="round" />

        {/* eye: almond shape, dark iris, light catch and lashes */}
        <path d="M80 98C86 90 96 89 102 94C97 101 87 103 80 98Z" fill="#1B2B2E" stroke="#06323C" strokeWidth="1.4" strokeLinejoin="round" />
        <circle cx="92" cy="95" r="3.6" fill="#3E2A16" />
        <circle cx="94" cy="93.6" r="1.3" fill="#FFFFFF" />
        <path d="M79 97C85 87 97 86 104 93" fill="none" stroke="#06323C" strokeWidth="1.6" strokeLinecap="round" />
        <path d="M84 91l-3-4M89 89l-1-4M95 89l1-4" fill="none" stroke="#06323C" strokeWidth="1.2" strokeLinecap="round" />

        {/* forelock falling over the brow */}
        <path
          d="M127 48C115 50 106 58 100 70C105 66 109 65 113 66C108 72 105 80 105 90C110 82 115 77 121 74C120 82 122 88 126 92C126 78 130 62 127 48Z"
          fill="url(#kc-uni-mane)"
          stroke="#7A4F12"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />

        {/* the golden spiral horn */}
        <g className="unicorn-horn">
          <path d="M107.5 55.3L60 3L94.5 64.7Z" fill="url(#kc-uni-horn)" stroke="#7A4F12" strokeWidth="1.4" strokeLinejoin="round" />
          <path
            d="M102.8 50.1Q94.5 50.5 90 55.6M97.2 43.7Q89.6 43.7 85.8 48.2M91.5 37.4Q84.7 36.8 81.6 40.8M85.9 31.1Q79.8 30 77.4 33.5M80.2 24.8Q74.8 23.2 73.1 26.2M74.5 18.5Q69.9 16.3 68.9 18.9M69.2 12.8Q65.4 10 64.9 12"
            fill="none"
            stroke="#8A5A14"
            strokeWidth="1.3"
            strokeLinecap="round"
          />
          <path className="unicorn-shine" d="M103.5 53.9L64.3 8.6" stroke="#FFFFFF" strokeWidth="1.4" strokeLinecap="round" opacity="0.7" />
        </g>

        {/* gold chess plinth */}
        <path d="M120 204h82a6 6 0 0 1 6 6v0a6 6 0 0 1-6 6h-82a6 6 0 0 1-6-6v0a6 6 0 0 1 6-6z" fill="url(#kc-uni-gold)" stroke="#06323C" strokeWidth="2" />
      </g>
    </svg>
  );
}
