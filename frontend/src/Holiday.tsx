import { lazy, Suspense, type ComponentType } from "react";
import { useSettings } from "./settings";
import { useHash } from "./useHash";

// Screens with a board: here nothing may fly in front of the pieces.
const BOARD = /^#(play|play-friend|online\/.+|review\/.+|analysis.*|puzzles.*)$/;

// Downloaded only when someone picks the theme. If the download fails, the
// site goes on without the extras.
const Christmas = lazy<ComponentType<{ board: boolean }>>(() =>
  import("./Christmas").catch(() => ({ default: () => null })),
);

// The moving extras of a holiday theme, over whatever screen is open.
export default function Holiday() {
  const { theme } = useSettings();
  const hash = useHash();
  if (theme !== "christmas") return null;
  return (
    <Suspense fallback={null}>
      <Christmas board={BOARD.test(hash)} />
    </Suspense>
  );
}
