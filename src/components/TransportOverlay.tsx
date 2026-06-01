import { useMemo } from 'react';
import { motion } from 'motion/react';
import { Confetti } from './Confetti';

/**
 * Full-screen flourish played when a token hits a snake head ("disaster") or the
 * foot of a ladder ("celebration"). Auto-dismissed by the caller after a beat.
 */
export function TransportOverlay({
  kind,
  to,
}: {
  kind: 'snake' | 'ladder';
  to: number;
}) {
  const isLadder = kind === 'ladder';
  return (
    <motion.div
      className="pointer-events-none fixed inset-0 z-[70] grid place-items-center overflow-hidden"
      // Snake: a sharp screen shake. Ladder: a buoyant lift.
      animate={
        isLadder
          ? { y: [0, -6, 0] }
          : { x: [0, -16, 14, -10, 8, -4, 0] }
      }
      transition={{ duration: isLadder ? 0.6 : 0.55 }}
    >
      {/* Colour wash */}
      <motion.div
        className="absolute inset-0"
        initial={{ opacity: 0 }}
        animate={{ opacity: [0, 1, 0.5, 0] }}
        transition={{ duration: 1.7, times: [0, 0.12, 0.6, 1] }}
        style={{
          background: isLadder
            ? 'radial-gradient(circle at 50% 50%, rgba(61,214,140,0.35), transparent 62%)'
            : 'radial-gradient(circle at 50% 45%, rgba(240,71,107,0.45), transparent 60%)',
        }}
      />

      {isLadder ? <Confetti count={130} /> : <SnakeDebris />}

      <motion.div
        initial={{ scale: 0.2, opacity: 0 }}
        animate={
          isLadder
            ? { scale: [0.2, 1.3, 1], opacity: [0, 1, 1], y: [50, -12, 0] }
            : { scale: [0.2, 1.25, 1], opacity: [0, 1, 1], rotate: [-8, 6, 0] }
        }
        transition={{ duration: 1.0, ease: 'easeOut' }}
        className="relative text-center px-6"
      >
        <div style={{ fontSize: 128, lineHeight: 1 }}>{isLadder ? '🪜' : '🐍'}</div>
        <div
          className="font-display font-extrabold uppercase tracking-wide"
          style={{
            fontSize: 'clamp(48px, 9vw, 84px)',
            color: isLadder ? 'var(--success)' : 'var(--danger)',
            textShadow: `0 0 48px ${
              isLadder ? 'rgba(61,214,140,0.85)' : 'rgba(240,71,107,0.85)'
            }`,
          }}
        >
          {isLadder ? 'Ladder!' : 'Snake!'}
        </div>
        <div className="numeric text-2xl sm:text-3xl text-text-primary mt-1">
          {isLadder ? `Climb up to ${to} 🎉` : `Slide down to ${to} 💥`}
        </div>
      </motion.div>
    </motion.div>
  );
}

/** Falling debris for the snake "disaster" — red shards + skull/snake glyphs. */
function SnakeDebris({ count = 40 }: { count?: number }) {
  const pieces = useMemo(
    () =>
      Array.from({ length: count }).map((_, i) => {
        const glyphs = ['💥', '🐍', '☠️', '🔥'];
        const isGlyph = i % 4 === 0;
        return {
          id: i,
          left: Math.random() * 100,
          delay: Math.random() * 0.4,
          duration: 1.6 + Math.random() * 1.2,
          size: 8 + Math.random() * 12,
          rotate: Math.random() * 360,
          glyph: isGlyph ? glyphs[i % glyphs.length] : null,
          color: ['#f0476b', '#b3163b', '#ff7043'][i % 3],
        };
      }),
    [count],
  );

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      {pieces.map((p) =>
        p.glyph ? (
          <span
            key={p.id}
            style={{
              position: 'absolute',
              top: '-6vh',
              left: `${p.left}%`,
              fontSize: p.size + 10,
              transform: `rotate(${p.rotate}deg)`,
              animation: `confetti-fall ${p.duration}s linear ${p.delay}s forwards`,
            }}
          >
            {p.glyph}
          </span>
        ) : (
          <span
            key={p.id}
            style={{
              position: 'absolute',
              top: '-6vh',
              left: `${p.left}%`,
              width: p.size,
              height: p.size * 0.45,
              background: p.color,
              borderRadius: 2,
              transform: `rotate(${p.rotate}deg)`,
              animation: `confetti-fall ${p.duration}s linear ${p.delay}s forwards`,
            }}
          />
        ),
      )}
    </div>
  );
}
