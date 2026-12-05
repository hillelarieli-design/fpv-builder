/**
 * Faint topographic contour lines — the field-guide theme's signature texture, lifted verbatim
 * from the Side Qwest ID card. Purely decorative: hidden from assistive tech, never interactive,
 * and it takes its colour from `currentColor` so the caller sets the ink (contour brown).
 */
export function Topo({ className = "" }: { className?: string }) {
  return (
    <svg
      className={`pointer-events-none ${className}`}
      viewBox="0 0 200 200"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.3}
      aria-hidden="true"
    >
      <path d="M100 18c40 2 74 26 78 64s-14 80-54 92-88-4-102-42 4-72 32-94 30-22 46-20z" />
      <path d="M102 40c30 2 54 20 58 48s-12 58-42 66-64-4-74-32 4-52 26-68 20-16 32-14z" />
      <path d="M104 62c20 2 36 14 38 32s-8 38-28 42-42-2-48-22 4-34 18-44 12-10 20-8z" />
      <path d="M105 84c10 1 18 8 19 17s-4 19-14 21-21-1-24-10 2-17 9-22 6-6 10-6z" />
    </svg>
  );
}
