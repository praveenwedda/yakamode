import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { Crown, Flag, Dumbbell, Timer, ChevronRight, Check, Trophy } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { PlayerAvatar, initialsOf } from '../components/PlayerAvatar';
import { Dice } from '../components/Dice';
import type { DiceHandle } from '../components/Dice';
import { BoardView } from '../components/board/BoardView';
import type { BoardToken } from '../components/board/BoardView';
import { Confetti } from '../components/Confetti';
import { TransportOverlay } from '../components/TransportOverlay';
import { useStore } from '../lib/storeContext';
import { resolveMove, rollDie } from '../lib/engine';
import { playSound } from '../lib/sound';
import { uid } from '../lib/ids';
import { LandMinesGame } from './landmines/LandMinesGame';
import { isLandMinesSession } from '../types';
import type { GameSession, Member, TurnRecord } from '../types';

type Phase = 'idle' | 'rolling' | 'moving' | 'transport' | 'exercise';

/** A duration exercise running non-blocking in the corner while others play. */
interface BgTimer {
  id: string;
  memberId: string;
  name: string;
  amount: number; // target seconds
  startedAt: number;
  turn: TurnRecord; // pending record, committed when the countdown ends
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function Gameplay() {
  const { classId } = useParams();
  const navigate = useNavigate();
  const { data, getClass, getBoard, getSession, saveSession, updateClass } = useStore();

  const cls = classId ? getClass(classId) : undefined;
  const board = cls ? getBoard(cls.boardId) : undefined;
  const rawSession = classId ? getSession(classId) : undefined;
  // This component handles Snakes & Ladders; narrow away the Land Mines shape.
  const session = isLandMinesSession(rawSession) ? undefined : rawSession;

  const members = useMemo(() => {
    const map = new Map(data.members.map((m) => [m.id, m]));
    return (session?.turnOrder ?? []).map((id) => map.get(id)).filter((m): m is Member => !!m);
  }, [data.members, session?.turnOrder]);

  // Keep a live ref to the session so async sequences read the latest state.
  const sessionRef = useRef<GameSession | undefined>(session);
  sessionRef.current = session;

  const diceRef = useRef<DiceHandle>(null);

  const [phase, setPhase] = useState<Phase>('idle');
  // Who is currently at the screen taking a turn. null → the player picker.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [displayPos, setDisplayPos] = useState<Record<string, number>>(
    () => session?.positions ?? {},
  );
  const [lastRoll, setLastRoll] = useState<number | null>(null);
  const [activeExercise, setActiveExercise] = useState<{
    memberId: string;
    name: string;
    mode: 'reps' | 'duration';
    amount: number;
    startedAt: number;
  } | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  // Duration exercises run as non-blocking corner countdowns so other players
  // can keep taking their turns. `nowTs` is a shared clock driving them.
  const [timers, setTimers] = useState<BgTimer[]>([]);
  const [nowTs, setNowTs] = useState(() => Date.now());
  const [banner, setBanner] = useState<string | null>(null);
  const [showConfetti, setShowConfetti] = useState(false);
  const [transportFx, setTransportFx] = useState<{ kind: 'snake' | 'ladder'; to: number } | null>(
    null,
  );
  const [endModal, setEndModal] = useState(false);

  // Hold the in-progress turn record between the move and the exercise being done.
  const pendingTurnRef = useRef<TurnRecord | null>(null);

  // Resync the rendered token positions when (re)opening a class.
  useEffect(() => {
    if (session) setDisplayPos(session.positions);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classId]);

  // ── Exercise count-up timer ───────────────────────────────────────────────
  useEffect(() => {
    if (phase !== 'exercise' || !activeExercise) return;
    let raf = 0;
    const tick = () => {
      setElapsedMs(Date.now() - activeExercise.startedAt);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [phase, activeExercise]);

  // ── Turn bookkeeping (self-paced) ─────────────────────────────────────────
  const turnsByMember = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const t of session?.turns ?? []) {
      counts[t.memberId] = (counts[t.memberId] ?? 0) + 1;
    }
    return counts;
  }, [session?.turns]);

  const isFinished = useCallback(
    (id: string) => !!session?.finishedRank.includes(id),
    [session?.finishedRank],
  );

  // Members currently mid duration-exercise (running a corner countdown).
  const busyIds = useMemo(() => new Set(timers.map((t) => t.memberId)), [timers]);

  // Round one follows the toss order; a player who has neither rolled yet nor is
  // mid-countdown is still "up" in round one.
  const round1NextId =
    session?.turnOrder.find(
      (id) => (turnsByMember[id] ?? 0) === 0 && !busyIds.has(id),
    ) ?? null;
  const inRound1 = round1NextId !== null;

  const canSelect = useCallback(
    (id: string) => {
      if (isFinished(id) || busyIds.has(id)) return false;
      return inRound1 ? id === round1NextId : true;
    },
    [isFinished, busyIds, inRound1, round1NextId],
  );

  const allFinished =
    !!session && session.finishedRank.length >= session.turnOrder.length;
  const activeMember = selectedId ? members.find((m) => m.id === selectedId) : undefined;

  // ── Record a turn into the session (no UI side effects) ───────────────────
  const recordTurn = useCallback(
    (turn: TurnRecord) => {
      const s = sessionRef.current;
      if (!s) return;
      const positions = { ...s.positions, [turn.memberId]: turn.finalBox };
      let finishedRank = s.finishedRank;
      let winnerId = s.winnerId;
      const justWon = turn.finalBox === 100 && !finishedRank.includes(turn.memberId);
      if (justWon) {
        finishedRank = [...finishedRank, turn.memberId];
        if (!winnerId) {
          winnerId = turn.memberId;
          setShowConfetti(true);
          playSound('win', data.settings.soundEnabled);
          setTimeout(() => setShowConfetti(false), 4000);
        }
      }
      const next: GameSession = {
        ...s,
        positions,
        turns: [...s.turns, turn],
        finishedRank,
        winnerId,
      };
      saveSession(next);
      sessionRef.current = next;
    },
    [data.settings.soundEnabled, saveSession],
  );

  // Record a foreground turn (reps / no-exercise) and hand the screen back.
  const finishForeground = useCallback(
    (turn: TurnRecord) => {
      recordTurn(turn);
      pendingTurnRef.current = null;
      setActiveExercise(null);
      setSelectedId(null);
      setPhase('idle');
    },
    [recordTurn],
  );

  // ── Complete a reps exercise (the player tapped "Done") ───────────────────
  const completeExercise = useCallback(() => {
    const ex = activeExercise;
    const pending = pendingTurnRef.current;
    if (!ex || !pending) return;
    const completedAt = Date.now();
    playSound('complete', data.settings.soundEnabled);
    finishForeground({
      ...pending,
      exerciseStartedAt: ex.startedAt,
      exerciseCompletedAt: completedAt,
      durationMs: completedAt - ex.startedAt,
    });
    setBanner('💚 Complete!');
    setTimeout(() => setBanner(null), 1100);
  }, [activeExercise, data.settings.soundEnabled, finishForeground]);

  // ── Drive corner countdowns + auto-complete them when time's up ───────────
  useEffect(() => {
    if (timers.length === 0) return;
    const iv = setInterval(() => setNowTs(Date.now()), 200);
    return () => clearInterval(iv);
  }, [timers.length]);

  useEffect(() => {
    if (timers.length === 0) return;
    const isDone = (t: BgTimer) => nowTs - t.startedAt >= t.amount * 1000;
    const finished = timers.filter(isDone);
    if (finished.length === 0) return;
    for (const t of finished) {
      const completedAt = t.startedAt + t.amount * 1000;
      recordTurn({ ...t.turn, exerciseCompletedAt: completedAt, durationMs: t.amount * 1000 });
    }
    playSound('complete', data.settings.soundEnabled);
    setTimers((cur) => cur.filter((t) => !isDone(t)));
  }, [nowTs, timers, recordTurn, data.settings.soundEnabled]);

  if (cls?.gameType === 'land_mines') return <LandMinesGame />;

  if (!cls || !board || !session) {
    return (
      <div className="grid place-items-center min-h-screen">
        <div className="text-center">
          <p className="text-text-muted mb-4">No active game for this class.</p>
          <Link to={`/classes/${classId ?? ''}`}>
            <Button variant="secondary">Back to class</Button>
          </Link>
        </div>
      </div>
    );
  }

  // ── The roll → move → transport → exercise sequence ───────────────────────
  async function takeTurn() {
    if (phase !== 'idle' || !activeMember) return;
    const s = sessionRef.current!;
    const memberId = activeMember.id;
    const fromBox = s.positions[memberId] ?? 1;
    const value = rollDie();
    setLastRoll(value);

    setPhase('rolling');
    playSound('roll', data.settings.soundEnabled);
    await diceRef.current?.roll(value);

    const move = resolveMove(board!, fromBox, value);

    if (move.moved) {
      // Hop cell-by-cell to the landed box.
      setPhase('moving');
      for (let b = fromBox + 1; b <= move.landedBox; b++) {
        setDisplayPos((p) => ({ ...p, [memberId]: b }));
        await wait(150);
      }

      // Snake / ladder transport — with a celebration / disaster flourish.
      if (move.transport && move.transportTo != null) {
        setPhase('transport');
        setTransportFx({ kind: move.transport, to: move.transportTo });
        await wait(700);
        setDisplayPos((p) => ({ ...p, [memberId]: move.transportTo! }));
        await wait(1100);
        setTransportFx(null);
      }
    } else {
      // Stayed put (exact-win overshoot): the player redoes this box's exercise.
      setBanner(`Rolled ${value} — need an exact roll. Stay on ${fromBox} and redo it!`);
      await wait(1400);
      setBanner(null);
    }

    const turnBase = {
      memberId,
      roll: value,
      fromBox,
      landedBox: move.landedBox,
      finalBox: move.finalBox,
    };

    // Exercise on the resolved box (works for both moving and staying put).
    if (move.exercise) {
      const exercise = move.exercise;
      const startedAt = Date.now();
      const pending: TurnRecord = {
        ...turnBase,
        exercise,
        exerciseStartedAt: startedAt,
        exerciseCompletedAt: null,
        durationMs: 0,
      };

      if (exercise.mode === 'duration') {
        // Non-blocking: announce it, drop a corner countdown, and free the
        // screen so other players can keep rolling. It auto-completes on zero.
        setBanner(`⏱️ ${activeMember.name}: ${exercise.name} — ${exercise.amount}s, go!`);
        setTimeout(() => setBanner(null), 1800);
        setTimers((cur) => [
          ...cur,
          { id: uid('tmr'), memberId, name: exercise.name, amount: exercise.amount, startedAt, turn: pending },
        ]);
        setSelectedId(null);
        setPhase('idle');
        return;
      }

      // Reps: the player counts them out at the screen, then taps Done.
      pendingTurnRef.current = pending;
      setElapsedMs(0);
      setActiveExercise({ memberId, ...exercise, startedAt });
      setPhase('exercise');
      return;
    }

    // No exercise on this box — record and hand back to the picker.
    await wait(400);
    finishForeground({
      ...turnBase,
      exercise: null,
      exerciseStartedAt: null,
      exerciseCompletedAt: null,
      durationMs: 0,
    });
  }

  function endClass() {
    // Finalise any in-flight countdowns so their volume counts toward results.
    const endedAt = Date.now();
    for (const t of timers) {
      const completedAt = Math.min(endedAt, t.startedAt + t.amount * 1000);
      recordTurn({ ...t.turn, exerciseCompletedAt: completedAt, durationMs: completedAt - t.startedAt });
    }
    setTimers([]);
    saveSession({ ...sessionRef.current!, endedAt });
    updateClass(cls!.id, { status: 'finished' });
    navigate(`/classes/${cls!.id}/results`);
  }

  // Tokens for the board.
  const tokens: BoardToken[] = members.map((m) => ({
    id: m.id,
    color: m.displayColor,
    initials: initialsOf(m),
    box: displayPos[m.id] ?? 1,
  }));

  // Leaderboard: by board position desc, finished players first by rank.
  const leaderboard = [...members].sort((a, b) => {
    const ra = session.finishedRank.indexOf(a.id);
    const rb = session.finishedRank.indexOf(b.id);
    if (ra >= 0 || rb >= 0) {
      if (ra < 0) return 1;
      if (rb < 0) return -1;
      return ra - rb;
    }
    return (displayPos[b.id] ?? 1) - (displayPos[a.id] ?? 1);
  });

  // Seconds left per player running a corner countdown (for the picker labels).
  const busyRemaining: Record<string, number> = {};
  for (const t of timers) {
    busyRemaining[t.memberId] = Math.max(0, Math.ceil(t.amount - (nowTs - t.startedAt) / 1000));
  }

  const recentTurns = [...session.turns].slice(-8).reverse();
  const timerColor =
    elapsedMs > 45000 ? 'var(--danger)' : elapsedMs > 20000 ? 'var(--warning)' : 'var(--text-primary)';

  // Centre banner contents.
  let headline: ReactNode;
  if (allFinished) {
    headline = (
      <h1 className="text-3xl sm:text-4xl text-success uppercase">Everyone finished! 🎉</h1>
    );
  } else if (banner) {
    headline = <h1 className="text-2xl sm:text-3xl text-brand-light uppercase">{banner}</h1>;
  } else if (activeMember) {
    headline = (
      <h1 className="text-2xl sm:text-3xl text-text-primary uppercase flex items-center gap-2">
        <span style={{ color: activeMember.displayColor }}>💜</span>
        {activeMember.name}'s turn
      </h1>
    );
  } else if (inRound1 && round1NextId) {
    const nextName = members.find((m) => m.id === round1NextId)?.name;
    headline = (
      <h1 className="text-2xl sm:text-3xl text-text-primary uppercase">
        Round 1 — {nextName}, you're up
      </h1>
    );
  } else {
    headline = (
      <h1 className="text-2xl sm:text-3xl text-text-primary uppercase">
        Finished your exercise? Tap your name
      </h1>
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      {showConfetti && <Confetti />}
      <AnimatePresence>
        {transportFx && <TransportOverlay kind={transportFx.kind} to={transportFx.to} />}
      </AnimatePresence>

      {/* Corner countdowns for duration exercises running in the background. */}
      {timers.length > 0 && (
        <div className="fixed bottom-4 right-4 z-[55] flex flex-col items-end gap-2">
          <AnimatePresence>
            {timers.map((t) => {
              const m = members.find((x) => x.id === t.memberId);
              const remaining = Math.max(0, t.amount - (nowTs - t.startedAt) / 1000);
              const pct = Math.min(1, (nowTs - t.startedAt) / (t.amount * 1000));
              return (
                <CountdownChip
                  key={t.id}
                  member={m}
                  name={t.name}
                  remaining={remaining}
                  pct={pct}
                />
              );
            })}
          </AnimatePresence>
        </div>
      )}

      {/* Top bar */}
      <header className="flex items-center justify-between px-4 sm:px-6 py-3 border-b border-border bg-base/80 backdrop-blur-xl">
        <div className="flex items-center gap-3">
          <span className="af-wordmark text-brand-light text-lg">ANYTIME FITNESS</span>
          <span className="text-text-muted text-sm hidden sm:inline">· {cls.name}</span>
        </div>
        <Button variant="danger" icon={<Flag size={16} />} onClick={() => setEndModal(true)}>
          End class
        </Button>
      </header>

      {/* Three-column gameplay layout (collapses on small screens) */}
      <div className="flex-1 grid grid-cols-1 xl:grid-cols-[300px_1fr_320px] gap-4 p-4 sm:p-6">
        {/* Left rail: leaderboard */}
        <aside className="order-2 xl:order-1 space-y-3">
          <h2 className="text-2xl text-text-primary">Leaderboard</h2>
          {leaderboard.map((m) => {
            const rank = session.finishedRank.indexOf(m.id);
            const isActive = activeMember?.id === m.id;
            return (
              <div
                key={m.id}
                className={`flex items-center gap-3 p-3 rounded-xl border transition-colors ${
                  isActive
                    ? 'bg-brand/20 border-brand-light/50 shadow-glow'
                    : 'bg-surface border-border'
                }`}
              >
                <PlayerAvatar member={m} size={40} glow={isActive} />
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-text-primary truncate flex items-center gap-1.5">
                    {m.name}
                    {session.winnerId === m.id && <Crown size={14} className="text-warning" />}
                  </div>
                  <div className="text-xs text-text-muted">
                    {rank >= 0 ? `Finished #${rank + 1}` : `Box ${displayPos[m.id] ?? 1}`}
                  </div>
                </div>
                {isActive && phase === 'exercise' && (
                  <span className="text-xs text-brand-light">working…</span>
                )}
              </div>
            );
          })}
        </aside>

        {/* Centre: banner + board */}
        <main className="order-1 xl:order-2 flex flex-col items-center gap-5">
          <AnimatePresence mode="wait">
            <motion.div
              key={banner ?? activeMember?.id ?? (inRound1 ? round1NextId ?? 'r1' : 'pick')}
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              className="text-center"
            >
              {headline}
            </motion.div>
          </AnimatePresence>

          <div className="w-full max-w-[560px]">
            <BoardView board={board} tokens={tokens} />
          </div>
        </main>

        {/* Right rail: picker / dice / exercise + turn log */}
        <aside className="order-3 space-y-4">
          {allFinished ? (
            <div className="surface-card p-5 flex flex-col items-center gap-4">
              <Trophy size={40} className="text-warning" />
              <p className="text-center text-text-muted">
                Every player has reached 100. Time for the scoreboard.
              </p>
              <Button size="lg" full icon={<Flag size={18} />} onClick={endClass}>
                See results
              </Button>
            </div>
          ) : selectedId == null ? (
            <PlayerPicker
              members={leaderboard}
              displayPos={displayPos}
              isFinished={isFinished}
              canSelect={canSelect}
              busyRemaining={busyRemaining}
              inRound1={inRound1}
              onPick={(id) => {
                setSelectedId(id);
                setPhase('idle');
              }}
            />
          ) : (
            <div className="surface-card p-5 flex flex-col items-center gap-4">
              <div className="flex items-center gap-2 text-text-primary">
                <PlayerAvatar member={activeMember!} size={32} />
                <span className="font-medium">{activeMember!.name}</span>
              </div>
              <div className="grid place-items-center min-h-[150px]">
                <Dice ref={diceRef} size={130} initialValue={lastRoll ?? 1} />
              </div>
              {phase === 'exercise' ? (
                <ExercisePanel
                  member={activeMember}
                  exercise={activeExercise}
                  elapsedMs={elapsedMs}
                  timerColor={timerColor}
                  onComplete={completeExercise}
                />
              ) : (
                <>
                  <Button size="xl" full disabled={phase !== 'idle'} onClick={takeTurn}>
                    {phase === 'idle' ? 'Roll' : '…'}
                  </Button>
                  {phase === 'idle' && (
                    <button
                      onClick={() => setSelectedId(null)}
                      className="text-xs text-text-muted hover:text-text-primary transition-colors"
                    >
                      Not you? Switch player
                    </button>
                  )}
                </>
              )}
            </div>
          )}

          {/* Turn log */}
          <div className="surface-card p-4">
            <h3 className="text-lg text-text-primary mb-2">Turn log</h3>
            {recentTurns.length === 0 ? (
              <p className="text-xs text-text-muted">No turns yet — roll to start.</p>
            ) : (
              <ul className="space-y-1.5 text-sm">
                {recentTurns.map((t, i) => {
                  const m = members.find((x) => x.id === t.memberId);
                  return (
                    <li key={i} className="flex items-center gap-2 text-text-muted">
                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{ background: m?.displayColor }}
                      />
                      <span className="text-text-primary">{m?.name}</span>
                      <span className="numeric">rolled {t.roll}</span>
                      <ChevronRight size={12} />
                      <span className="numeric">box {t.finalBox}</span>
                      {t.exercise && (
                        <span className="text-brand-light text-xs">· {t.exercise.name}</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </aside>
      </div>

      <Modal
        open={endModal}
        onClose={() => setEndModal(false)}
        title="End this class?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setEndModal(false)}>
              Keep playing
            </Button>
            <Button variant="danger" icon={<Flag size={16} />} onClick={endClass}>
              End &amp; see results
            </Button>
          </>
        }
      >
        <p className="text-text-muted">
          Ending the class stops play and shows the post-match scoreboard. You can always view
          the results again later from the class page.
        </p>
      </Modal>
    </div>
  );
}

// ── Player picker — self-paced: tap whoever's ready to roll ───────────────────
function PlayerPicker({
  members,
  displayPos,
  isFinished,
  canSelect,
  busyRemaining,
  inRound1,
  onPick,
}: {
  members: Member[];
  displayPos: Record<string, number>;
  isFinished: (id: string) => boolean;
  canSelect: (id: string) => boolean;
  busyRemaining: Record<string, number>;
  inRound1: boolean;
  onPick: (id: string) => void;
}) {
  return (
    <div className="surface-card p-5">
      <h3 className="text-lg text-text-primary mb-1">Who's rolling?</h3>
      <p className="text-xs text-text-muted mb-4">
        {inRound1
          ? 'Round 1 rolls follow the toss order.'
          : 'Tap your name once you finish your exercise.'}
      </p>
      <div className="space-y-2">
        {members.map((m) => {
          const finished = isFinished(m.id);
          const selectable = canSelect(m.id);
          const secsLeft = busyRemaining[m.id];
          const busy = secsLeft != null;
          return (
            <button
              key={m.id}
              disabled={!selectable}
              onClick={() => onPick(m.id)}
              className={`w-full flex items-center gap-3 p-3 rounded-xl border text-left transition-colors ${
                selectable
                  ? 'bg-surface border-border hover:border-brand-light/50 hover:bg-brand/10'
                  : 'bg-surface/40 border-border opacity-50 cursor-not-allowed'
              }`}
            >
              <PlayerAvatar member={m} size={40} />
              <div className="min-w-0 flex-1">
                <div className="font-medium text-text-primary truncate">{m.name}</div>
                <div className="text-xs text-text-muted">
                  {finished ? 'Finished' : busy ? 'Exercising…' : `Box ${displayPos[m.id] ?? 1}`}
                </div>
              </div>
              {finished ? (
                <Trophy size={16} className="text-warning" />
              ) : busy ? (
                <span className="numeric text-sm font-bold text-brand-light flex items-center gap-1">
                  <Timer size={13} /> {secsLeft}s
                </span>
              ) : selectable ? (
                <span className="text-xs font-medium text-brand-light uppercase">Roll →</span>
              ) : (
                <span className="text-xs text-text-muted">waiting</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function CountdownChip({
  member,
  name,
  remaining,
  pct,
}: {
  member?: Member;
  name: string;
  remaining: number;
  pct: number;
}) {
  const secs = Math.ceil(remaining);
  const urgent = remaining <= 5;
  const accent = urgent ? 'var(--danger)' : member?.displayColor ?? 'var(--brand-purple-l)';
  return (
    <motion.div
      layout
      initial={{ opacity: 0, x: 40, scale: 0.9 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      exit={{ opacity: 0, x: 40, scale: 0.9 }}
      className="surface-card px-3 py-2 flex items-center gap-3 min-w-[230px] shadow-glow"
      style={{ borderColor: accent }}
    >
      {member && <PlayerAvatar member={member} size={34} />}
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span className="font-medium text-text-primary truncate text-sm">{member?.name}</span>
          <span
            className="numeric font-bold tabular-nums"
            style={{ fontSize: 22, lineHeight: 1, color: accent }}
          >
            {secs}s
          </span>
        </div>
        <div className="text-xs text-brand-light truncate flex items-center gap-1">
          <Dumbbell size={11} /> {name}
        </div>
        <div className="mt-1 h-1.5 rounded-full bg-base overflow-hidden">
          <div
            className="h-full rounded-full"
            style={{ width: `${(1 - pct) * 100}%`, background: accent, transition: 'width 0.2s linear' }}
          />
        </div>
      </div>
    </motion.div>
  );
}

function ExercisePanel({
  member,
  exercise,
  elapsedMs,
  timerColor,
  onComplete,
}: {
  member?: Member;
  exercise: { name: string; mode: 'reps' | 'duration'; amount: number } | null;
  elapsedMs: number;
  timerColor: string;
  onComplete: () => void;
}) {
  if (!exercise || !member) return null;
  const secs = (elapsedMs / 1000).toFixed(1);
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      className="w-full rounded-xl border border-brand/40 bg-gradient-to-b from-brand/15 to-transparent p-4 text-center"
    >
      <div className="flex items-center justify-center gap-2 text-brand-light mb-1">
        <Dumbbell size={18} />
        <span className="font-display font-bold text-2xl uppercase text-text-primary">
          {exercise.name}
        </span>
      </div>
      <div className="numeric text-xl text-brand-light mb-3">
        {exercise.mode === 'reps' ? `${exercise.amount} reps` : `${exercise.amount} seconds`}
      </div>
      <div
        className="numeric font-bold tabular-nums mb-3 flex items-center justify-center gap-2"
        style={{ color: timerColor, fontSize: 44, lineHeight: 1 }}
      >
        <Timer size={28} />
        {secs}s
      </div>
      <Button size="lg" full icon={<Check size={18} />} onClick={onComplete}>
        Done — next player
      </Button>
    </motion.div>
  );
}
