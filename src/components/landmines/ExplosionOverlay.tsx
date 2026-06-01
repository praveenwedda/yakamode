import { useMemo } from 'react';
import { motion } from 'motion/react';

/**
 * Full-screen blast played when a team picks a landmine box. Auto-dismissed by
 * the caller after a beat. Shows the point penalty taken.
 */
export function ExplosionOverlay({ penalty }: { penalty: number }) {
  return (
    <motion.div
      className="pointer-events-none fixed inset-0 z-[70] grid place-items-center overflow-hidden"
      animate={{ x: [0, -20, 16, -12, 8, -4, 0] }}
      transition={{ duration: 0.6 }}
    >
      {/* Red blast wash */}
      <motion.div
        className="absolute inset-0"
        initial={{ opacity: 0 }}
        animate={{ opacity: [0, 1, 0.5, 0] }}
        transition={{ duration: 1.7, times: [0, 0.1, 0.6, 1] }}
        style={{
          background:
            'radial-gradient(circle at 50% 45%, rgba(240,71,107,0.55), rgba(255,112,67,0.25) 35%, transparent 62%)',
        }}
      />

      <Debris />

      <motion.div
        initial={{ scale: 0.1, opacity: 0 }}
        animate={{ scale: [0.1, 1.4, 1], opacity: [0, 1, 1], rotate: [-10, 8, 0] }}
        transition={{ duration: 0.9, ease: 'easeOut' }}
        className="relative text-center px-6"
      >
        <div style={{ fontSize: 140, lineHeight: 1 }}>💥</div>
        <div
          className="font-display font-extrabold uppercase tracking-wide"
          style={{
            fontSize: 'clamp(48px, 9vw, 88px)',
            color: 'var(--danger)',
            textShadow: '0 0 48px rgba(240,71,107,0.9)',
          }}
        >
          Landmine!
        </div>
        <div className="numeric text-3xl sm:text-4xl text-text-primary mt-1 font-bold">
          −{penalty} points
        </div>
      </motion.div>
    </motion.div>
  );
}

/** Outward-bursting debris (red shards + glyphs) for the blast. */
function Debris({ count = 46 }: { count?: number }) {
  const pieces = useMemo(
    () =>
      Array.from({ length: count }).map((_, i) => {
        const glyphs = ['💥', '🔥', '☠️', '🧨'];
        const isGlyph = i % 5 === 0;
        const angle = Math.random() * Math.PI * 2;
        const dist = 180 + Math.random() * 320;
        return {
          id: i,
          dx: Math.cos(angle) * dist,
          dy: Math.sin(angle) * dist,
          delay: Math.random() * 0.1,
          duration: 0.9 + Math.random() * 0.7,
          size: 8 + Math.random() * 14,
          rotate: Math.random() * 720 - 360,
          glyph: isGlyph ? glyphs[i % glyphs.length] : null,
          color: ['#f0476b', '#b3163b', '#ff7043', '#ffb84d'][i % 4],
        };
      }),
    [count],
  );

  return (
    <div className="pointer-events-none absolute inset-0 grid place-items-center" aria-hidden>
      {pieces.map((p) => (
        <motion.span
          key={p.id}
          initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
          animate={{ x: p.dx, y: p.dy, opacity: 0, rotate: p.rotate, scale: 0.4 }}
          transition={{ duration: p.duration, delay: p.delay, ease: 'easeOut' }}
          style={{
            position: 'absolute',
            fontSize: p.glyph ? p.size + 10 : undefined,
            width: p.glyph ? undefined : p.size,
            height: p.glyph ? undefined : p.size * 0.5,
            background: p.glyph ? undefined : p.color,
            borderRadius: 2,
          }}
        >
          {p.glyph}
        </motion.span>
      ))}
    </div>
  );
}
