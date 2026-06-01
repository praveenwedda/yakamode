import { motion } from 'motion/react';
import { Bomb, Dumbbell } from 'lucide-react';
import type { Board, BoxClaim } from '../../types';
import { ALL_BOXES } from '../../lib/board';
import { boxKind, mineAt } from '../../lib/landmines';

interface LandMinesGridProps {
  board: Board;
  mode: 'build' | 'play';
  // build mode
  onEditBox?: (box: number) => void;
  selectedBox?: number | null;
  // play mode
  claims?: Record<number, BoxClaim>;
  teamColorOf?: (teamId: string) => string;
  teamNameOf?: (teamId: string) => string;
  canPick?: boolean;
  onPick?: (box: number) => void;
}

/** 10×10 grid of boxes. In `build` mode every box shows its content and is
 *  editable; in `play` mode unclaimed boxes are face-down and claimed boxes
 *  reveal what they held, tinted in the claiming team's colour. */
export function LandMinesGrid({
  board,
  mode,
  onEditBox,
  selectedBox,
  claims = {},
  teamColorOf,
  teamNameOf,
  canPick = false,
  onPick,
}: LandMinesGridProps) {
  return (
    <div
      className="grid gap-1.5 sm:gap-2 w-full"
      style={{ gridTemplateColumns: 'repeat(10, minmax(0, 1fr))' }}
    >
      {ALL_BOXES.map((n) =>
        mode === 'build' ? (
          <BuildCell
            key={n}
            box={n}
            board={board}
            selected={selectedBox === n}
            onClick={() => onEditBox?.(n)}
          />
        ) : (
          <PlayCell
            key={n}
            box={n}
            claim={claims[n]}
            color={claims[n] ? teamColorOf?.(claims[n].teamId) : undefined}
            teamName={claims[n] ? teamNameOf?.(claims[n].teamId) : undefined}
            canPick={canPick}
            onPick={() => onPick?.(n)}
          />
        ),
      )}
    </div>
  );
}

function BuildCell({
  box,
  board,
  selected,
  onClick,
}: {
  box: number;
  board: Board;
  selected: boolean;
  onClick: () => void;
}) {
  const kind = boxKind(board, box);
  const ex = board.exercises[box];
  const mine = mineAt(board, box);
  return (
    <button
      onClick={onClick}
      title={`Box ${box}`}
      className={`relative aspect-square rounded-lg border flex flex-col items-center justify-center p-0.5 text-center transition-colors ${
        selected
          ? 'border-brand-light ring-2 ring-brand-light/50'
          : kind === 'mine'
            ? 'border-danger/50 bg-danger/10 hover:bg-danger/20'
            : kind === 'exercise'
              ? 'border-brand/40 bg-brand/10 hover:bg-brand/20'
              : 'border-border bg-surface hover:border-brand-light/40'
      }`}
    >
      <span className="absolute top-0.5 left-1 text-[9px] text-text-muted numeric">{box}</span>
      {kind === 'mine' ? (
        <>
          <Bomb size={16} className="text-danger" />
          <span className="numeric text-[10px] text-danger font-bold leading-tight">
            -{mine!.penalty}
          </span>
        </>
      ) : kind === 'exercise' ? (
        <>
          <Dumbbell size={14} className="text-brand-light" />
          <span className="numeric text-[10px] text-brand-light font-bold leading-tight">
            +{ex!.points ?? 0}
          </span>
        </>
      ) : null}
    </button>
  );
}

function PlayCell({
  box,
  claim,
  color,
  teamName,
  canPick,
  onPick,
}: {
  box: number;
  claim?: BoxClaim;
  color?: string;
  teamName?: string;
  canPick: boolean;
  onPick: () => void;
}) {
  if (claim) {
    const isMine = claim.kind === 'mine';
    const tint = color ?? 'var(--brand-purple-l)';
    return (
      <motion.div
        initial={{ rotateY: 90, opacity: 0 }}
        animate={{ rotateY: 0, opacity: 1 }}
        transition={{ duration: 0.35 }}
        title={`Box ${box} — ${teamName ?? ''}`}
        className="relative aspect-square rounded-lg border flex flex-col items-center justify-center overflow-hidden"
        style={{
          borderColor: tint,
          background: isMine ? 'rgba(240,71,107,0.16)' : `${tint}22`,
        }}
      >
        <span className="absolute top-0.5 left-1 text-[9px] text-text-muted numeric">{box}</span>
        {/* Claiming-team colour dot */}
        <span
          className="absolute top-1 right-1 h-2 w-2 rounded-full"
          style={{ background: tint }}
        />
        {isMine ? (
          <>
            <span className="text-base leading-none">💥</span>
            <span className="numeric text-[10px] font-bold text-danger leading-tight">
              {claim.points}
            </span>
          </>
        ) : claim.kind === 'exercise' ? (
          <>
            <Dumbbell size={13} style={{ color: tint }} />
            <span className="numeric text-[10px] font-bold leading-tight" style={{ color: tint }}>
              {claim.completed ? `+${claim.points}` : '…'}
            </span>
          </>
        ) : (
          <span className="text-[10px] text-text-muted">safe</span>
        )}
      </motion.div>
    );
  }

  // Face-down, available box.
  return (
    <button
      disabled={!canPick}
      onClick={onPick}
      title={`Box ${box}`}
      className={`relative aspect-square rounded-lg border grid place-items-center transition-all ${
        canPick
          ? 'border-brand/40 bg-gradient-to-b from-brand/15 to-surface hover:from-brand/30 hover:border-brand-light hover:scale-[1.04] cursor-pointer'
          : 'border-border bg-surface/60 cursor-default'
      }`}
    >
      <span className="numeric text-xs sm:text-sm font-bold text-text-muted">{box}</span>
    </button>
  );
}
