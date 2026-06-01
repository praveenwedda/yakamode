import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { Flag, Dumbbell, Timer, Bomb, Crown, Check, X } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { Confetti } from '../../components/Confetti';
import { ExplosionOverlay } from '../../components/landmines/ExplosionOverlay';
import { LandMinesGrid } from '../../components/landmines/LandMinesGrid';
import { useStore } from '../../lib/storeContext';
import { ALL_BOXES } from '../../lib/board';
import { boxKind, mineAt, teamStats, landMinesLeaderboard } from '../../lib/landmines';
import { isLandMinesSession } from '../../types';
import { playSound } from '../../lib/sound';
import { uid } from '../../lib/ids';
import type { BoxClaim, LandMinesSession, Team } from '../../types';

type Phase = 'idle' | 'picking' | 'exercise';

interface BgTimer {
  id: string;
  teamId: string;
  box: number;
  name: string;
  amount: number;
  startedAt: number;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function LandMinesGame() {
  const { classId } = useParams();
  const navigate = useNavigate();
  const { data, getClass, getBoard, getSession, saveSession, updateClass } = useStore();

  const cls = classId ? getClass(classId) : undefined;
  const board = cls ? getBoard(cls.boardId) : undefined;
  const rawSession = classId ? getSession(classId) : undefined;
  const session = isLandMinesSession(rawSession) ? rawSession : undefined;

  const sessionRef = useRef<LandMinesSession | undefined>(session);
  sessionRef.current = session;

  const [phase, setPhase] = useState<Phase>('idle');
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null);
  const [activeExercise, setActiveExercise] = useState<
    { teamId: string; box: number; name: string; mode: 'reps' | 'duration'; amount: number; points: number; startedAt: number } | null
  >(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [timers, setTimers] = useState<BgTimer[]>([]);
  const [nowTs, setNowTs] = useState(() => Date.now());
  const [banner, setBanner] = useState<string | null>(null);
  const [showConfetti, setShowConfetti] = useState(false);
  const [explosionFx, setExplosionFx] = useState<{ penalty: number } | null>(null);
  const [endModal, setEndModal] = useState(false);

  const teams = session?.teams ?? [];
  const teamById = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);

  // ── Reps count-up timer ───────────────────────────────────────────────────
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

  // ── Record a claim into the session ───────────────────────────────────────
  const recordClaim = useCallback(
    (claim: BoxClaim) => {
      const s = sessionRef.current;
      if (!s) return;
      const next: LandMinesSession = {
        ...s,
        claims: { ...s.claims, [claim.box]: claim },
      };
      saveSession(next);
      sessionRef.current = next;
    },
    [saveSession],
  );

  const completeClaim = useCallback(
    (box: number, completedAt: number) => {
      const s = sessionRef.current;
      if (!s) return;
      const claim = s.claims[box];
      if (!claim) return;
      const next: LandMinesSession = {
        ...s,
        claims: { ...s.claims, [box]: { ...claim, completed: true, completedAt } },
      };
      saveSession(next);
      sessionRef.current = next;
    },
    [saveSession],
  );

  // ── Drive duration countdowns + auto-complete ─────────────────────────────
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
    for (const t of finished) completeClaim(t.box, t.startedAt + t.amount * 1000);
    playSound('complete', data.settings.soundEnabled);
    setTimers((cur) => cur.filter((t) => !isDone(t)));
  }, [nowTs, timers, completeClaim, data.settings.soundEnabled]);

  if (!cls || !board || !session) {
    return (
      <div className="grid place-items-center min-h-screen">
        <div className="text-center">
          <p className="text-text-muted mb-4">No active Land Mines game for this class.</p>
          <Link to={`/classes/${classId ?? ''}`}>
            <Button variant="secondary">Back to class</Button>
          </Link>
        </div>
      </div>
    );
  }

  const claims = session.claims;
  const claimedCount = Object.keys(claims).length;
  const allClaimed = claimedCount >= ALL_BOXES.length;
  const activeTeam = selectedTeamId ? teamById.get(selectedTeamId) : undefined;

  function backToPicker() {
    setSelectedTeamId(null);
    setActiveExercise(null);
    setPhase('idle');
  }

  // ── Pick a box ────────────────────────────────────────────────────────────
  async function pickBox(box: number) {
    if (phase !== 'picking' || !activeTeam || claims[box]) return;
    const teamId = activeTeam.id;
    const kind = boxKind(board!, box);
    const now = Date.now();

    if (kind === 'mine') {
      const penalty = mineAt(board!, box)!.penalty;
      recordClaim({
        box,
        teamId,
        kind: 'mine',
        exercise: null,
        points: -penalty,
        completed: true,
        claimedAt: now,
        completedAt: now,
      });
      setExplosionFx({ penalty });
      playSound('roll', data.settings.soundEnabled);
      backToPicker();
      await wait(1900);
      setExplosionFx(null);
      return;
    }

    if (kind === 'empty') {
      recordClaim({
        box,
        teamId,
        kind: 'empty',
        exercise: null,
        points: 0,
        completed: true,
        claimedAt: now,
        completedAt: now,
      });
      setBanner('🟢 Safe — nothing in this box.');
      setTimeout(() => setBanner(null), 1500);
      backToPicker();
      return;
    }

    // exercise — claim the box immediately so no one else takes it.
    const ex = board!.exercises[box]!;
    const points = ex.points ?? 0;
    recordClaim({
      box,
      teamId,
      kind: 'exercise',
      exercise: ex,
      points,
      completed: false,
      claimedAt: now,
      completedAt: null,
    });

    if (ex.mode === 'duration') {
      setBanner(`⏱️ ${activeTeam.name}: ${ex.name} — ${ex.amount}s, go!`);
      setTimeout(() => setBanner(null), 1800);
      setTimers((cur) => [
        ...cur,
        { id: uid('tmr'), teamId, box, name: ex.name, amount: ex.amount, startedAt: now },
      ]);
      backToPicker();
      return;
    }

    // reps — blocking panel with a Done button.
    setActiveExercise({ teamId, box, name: ex.name, mode: ex.mode, amount: ex.amount, points, startedAt: now });
    setElapsedMs(0);
    setPhase('exercise');
  }

  function completeReps() {
    const ex = activeExercise;
    if (!ex) return;
    completeClaim(ex.box, Date.now());
    playSound('complete', data.settings.soundEnabled);
    setShowConfetti(true);
    setTimeout(() => setShowConfetti(false), 1400);
    setBanner(`💚 +${ex.points} for ${teamById.get(ex.teamId)?.name ?? 'team'}!`);
    setTimeout(() => setBanner(null), 1400);
    backToPicker();
  }

  function endClass() {
    const endedAt = Date.now();
    // Finalise in-flight duration exercises so their points count.
    for (const t of timers) {
      completeClaim(t.box, Math.min(endedAt, t.startedAt + t.amount * 1000));
    }
    // Finalise an in-progress reps exercise too.
    if (activeExercise) completeClaim(activeExercise.box, endedAt);
    setTimers([]);
    saveSession({ ...sessionRef.current!, endedAt });
    updateClass(cls!.id, { status: 'finished' });
    navigate(`/classes/${cls!.id}/results`);
  }

  const ranked = landMinesLeaderboard(session);
  const leader = ranked[0];
  const recentClaims = Object.values(claims)
    .sort((a, b) => b.claimedAt - a.claimedAt)
    .slice(0, 8);

  const busyRemaining: Record<string, number> = {};
  for (const t of timers) {
    busyRemaining[t.teamId] = Math.max(0, Math.ceil(t.amount - (nowTs - t.startedAt) / 1000));
  }

  const timerColor =
    elapsedMs > 45000 ? 'var(--danger)' : elapsedMs > 20000 ? 'var(--warning)' : 'var(--text-primary)';

  return (
    <div className="min-h-screen flex flex-col">
      {showConfetti && <Confetti />}
      <AnimatePresence>
        {explosionFx && <ExplosionOverlay penalty={explosionFx.penalty} />}
      </AnimatePresence>

      {/* Corner countdowns for duration exercises. */}
      {timers.length > 0 && (
        <div className="fixed bottom-4 right-4 z-[55] flex flex-col items-end gap-2">
          <AnimatePresence>
            {timers.map((t) => {
              const team = teamById.get(t.teamId);
              const remaining = Math.max(0, t.amount - (nowTs - t.startedAt) / 1000);
              const pct = Math.min(1, (nowTs - t.startedAt) / (t.amount * 1000));
              return (
                <CountdownChip
                  key={t.id}
                  color={team?.color ?? 'var(--brand-purple-l)'}
                  teamName={team?.name ?? ''}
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
          <span className="text-text-muted text-sm hidden sm:inline">
            · {cls.name} · Land Mines
          </span>
        </div>
        <Button variant="danger" icon={<Flag size={16} />} onClick={() => setEndModal(true)}>
          End class
        </Button>
      </header>

      <div className="flex-1 grid grid-cols-1 xl:grid-cols-[280px_1fr_320px] gap-4 p-4 sm:p-6">
        {/* Left rail: scoreboard */}
        <aside className="order-2 xl:order-1 space-y-3">
          <h2 className="text-2xl text-text-primary">Scoreboard</h2>
          {ranked.map((st, i) => {
            const team = teamById.get(st.teamId)!;
            const isActive = activeTeam?.id === team.id;
            return (
              <div
                key={team.id}
                className={`p-3 rounded-xl border transition-colors ${
                  isActive ? 'bg-brand/20 border-brand-light/50 shadow-glow' : 'bg-surface border-border'
                }`}
                style={isActive ? undefined : { borderColor: `${team.color}55` }}
              >
                <div className="flex items-center gap-2">
                  <span className="numeric text-lg text-text-muted w-5 text-center">{i + 1}</span>
                  <span className="h-3 w-3 rounded-full shrink-0" style={{ background: team.color }} />
                  <span className="flex-1 font-medium text-text-primary truncate">{team.name}</span>
                  {leader && st.teamId === leader.teamId && st.points > 0 && (
                    <Crown size={15} className="text-warning" />
                  )}
                  <span className="numeric text-xl font-bold" style={{ color: team.color }}>
                    {st.points}
                  </span>
                </div>
                <div className="flex items-center gap-3 mt-1 pl-7 text-xs text-text-muted">
                  <span className="flex items-center gap-1">
                    <Dumbbell size={11} /> {st.exercisesDone}
                  </span>
                  <span className="flex items-center gap-1">
                    <Bomb size={11} /> {st.minesHit}
                  </span>
                  {busyRemaining[team.id] != null && (
                    <span className="text-brand-light flex items-center gap-1">
                      <Timer size={11} /> {busyRemaining[team.id]}s
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </aside>

        {/* Centre: banner + grid */}
        <main className="order-1 xl:order-2 flex flex-col items-center gap-4">
          <AnimatePresence mode="wait">
            <motion.div
              key={banner ?? activeTeam?.id ?? 'pick'}
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              className="text-center min-h-[40px]"
            >
              {banner ? (
                <h1 className="text-2xl sm:text-3xl text-brand-light uppercase">{banner}</h1>
              ) : activeTeam && phase === 'picking' ? (
                <h1 className="text-2xl sm:text-3xl uppercase flex items-center justify-center gap-2">
                  <span className="h-3.5 w-3.5 rounded-full" style={{ background: activeTeam.color }} />
                  <span className="text-text-primary">{activeTeam.name} — pick a box</span>
                </h1>
              ) : (
                <h1 className="text-2xl sm:text-3xl text-text-primary uppercase">
                  {allClaimed ? 'All boxes claimed!' : 'Pick a team to play'}
                </h1>
              )}
            </motion.div>
          </AnimatePresence>

          <div className="w-full max-w-[680px]">
            <LandMinesGrid
              board={board}
              mode="play"
              claims={claims}
              teamColorOf={(id) => teamById.get(id)?.color ?? 'var(--brand-purple-l)'}
              teamNameOf={(id) => teamById.get(id)?.name ?? ''}
              canPick={phase === 'picking' && !!activeTeam}
              onPick={pickBox}
            />
          </div>
          <p className="text-xs text-text-muted">
            {claimedCount}/100 boxes claimed · hidden until picked
          </p>
        </main>

        {/* Right rail: picker / exercise + log */}
        <aside className="order-3 space-y-4">
          {phase === 'exercise' && activeExercise ? (
            <RepsPanel
              teamName={teamById.get(activeExercise.teamId)?.name ?? ''}
              color={teamById.get(activeExercise.teamId)?.color ?? 'var(--brand-purple-l)'}
              exercise={activeExercise}
              elapsedMs={elapsedMs}
              timerColor={timerColor}
              onComplete={completeReps}
            />
          ) : selectedTeamId && phase === 'picking' ? (
            <div className="surface-card p-5 text-center space-y-3">
              <p className="text-text-muted text-sm">
                <strong className="text-text-primary">{activeTeam?.name}</strong>, tap any
                glowing box on the board to reveal it.
              </p>
              <Button variant="ghost" icon={<X size={16} />} onClick={backToPicker} full>
                Switch team
              </Button>
            </div>
          ) : (
            <TeamPicker
              teams={teams}
              stats={ranked}
              busyRemaining={busyRemaining}
              allClaimed={allClaimed}
              onPick={(id) => {
                setSelectedTeamId(id);
                setPhase('picking');
              }}
            />
          )}

          {/* Claim log */}
          <div className="surface-card p-4">
            <h3 className="text-lg text-text-primary mb-2">Recent picks</h3>
            {recentClaims.length === 0 ? (
              <p className="text-xs text-text-muted">No picks yet — choose a team to start.</p>
            ) : (
              <ul className="space-y-1.5 text-sm">
                {recentClaims.map((c) => {
                  const team = teamById.get(c.teamId);
                  return (
                    <li key={c.box} className="flex items-center gap-2 text-text-muted">
                      <span className="h-2 w-2 rounded-full shrink-0" style={{ background: team?.color }} />
                      <span className="text-text-primary">{team?.name}</span>
                      <span className="numeric">box {c.box}</span>
                      {c.kind === 'mine' ? (
                        <span className="text-danger text-xs flex items-center gap-0.5">
                          <Bomb size={11} /> {c.points}
                        </span>
                      ) : c.kind === 'exercise' ? (
                        <span className="text-brand-light text-xs">
                          {c.exercise?.name} {c.completed ? `+${c.points}` : '…'}
                        </span>
                      ) : (
                        <span className="text-xs">safe</span>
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
          Ending the class tallies every team's points and shows the final scoreboard.
          Any exercise still in progress is counted.
        </p>
      </Modal>
    </div>
  );
}

function TeamPicker({
  teams,
  stats,
  busyRemaining,
  allClaimed,
  onPick,
}: {
  teams: Team[];
  stats: ReturnType<typeof teamStats>[];
  busyRemaining: Record<string, number>;
  allClaimed: boolean;
  onPick: (id: string) => void;
}) {
  const pointsOf = (id: string) => stats.find((s) => s.teamId === id)?.points ?? 0;
  return (
    <div className="surface-card p-5">
      <h3 className="text-lg text-text-primary mb-1">Whose turn?</h3>
      <p className="text-xs text-text-muted mb-4">
        {allClaimed
          ? 'Every box is claimed — end the class for the results.'
          : 'Tap a team when it has finished its exercise and is ready to pick.'}
      </p>
      <div className="space-y-2">
        {teams.map((t) => {
          const secsLeft = busyRemaining[t.id];
          const busy = secsLeft != null;
          const selectable = !busy && !allClaimed;
          return (
            <button
              key={t.id}
              disabled={!selectable}
              onClick={() => onPick(t.id)}
              className={`w-full flex items-center gap-3 p-3 rounded-xl border text-left transition-colors ${
                selectable
                  ? 'bg-surface hover:border-brand-light/50 hover:bg-brand/10'
                  : 'bg-surface/40 opacity-50 cursor-not-allowed'
              }`}
              style={{ borderColor: `${t.color}55` }}
            >
              <span className="h-9 w-9 rounded-full grid place-items-center shrink-0 text-sm font-bold text-white" style={{ background: t.color }}>
                {t.name.slice(0, 2).toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <div className="font-medium text-text-primary truncate">{t.name}</div>
                <div className="text-xs text-text-muted">{pointsOf(t.id)} pts</div>
              </div>
              {busy ? (
                <span className="numeric text-sm font-bold text-brand-light flex items-center gap-1">
                  <Timer size={13} /> {secsLeft}s
                </span>
              ) : selectable ? (
                <span className="text-xs font-medium text-brand-light uppercase">Pick →</span>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function RepsPanel({
  teamName,
  color,
  exercise,
  elapsedMs,
  timerColor,
  onComplete,
}: {
  teamName: string;
  color: string;
  exercise: { name: string; amount: number; points: number };
  elapsedMs: number;
  timerColor: string;
  onComplete: () => void;
}) {
  const secs = (elapsedMs / 1000).toFixed(1);
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      className="surface-card p-5 text-center"
      style={{ borderColor: color }}
    >
      <div className="flex items-center justify-center gap-2 mb-1">
        <span className="h-3 w-3 rounded-full" style={{ background: color }} />
        <span className="text-sm text-text-muted">{teamName}</span>
      </div>
      <div className="flex items-center justify-center gap-2 text-brand-light mb-1">
        <Dumbbell size={18} />
        <span className="font-display font-bold text-2xl uppercase text-text-primary">
          {exercise.name}
        </span>
      </div>
      <div className="numeric text-lg text-brand-light mb-1">{exercise.amount} reps</div>
      <div className="numeric text-sm text-warning mb-3">worth {exercise.points} pts</div>
      <div
        className="numeric font-bold tabular-nums mb-3 flex items-center justify-center gap-2"
        style={{ color: timerColor, fontSize: 40, lineHeight: 1 }}
      >
        <Timer size={26} />
        {secs}s
      </div>
      <Button size="lg" full icon={<Check size={18} />} onClick={onComplete}>
        Done — claim points
      </Button>
    </motion.div>
  );
}

function CountdownChip({
  color,
  teamName,
  name,
  remaining,
  pct,
}: {
  color: string;
  teamName: string;
  name: string;
  remaining: number;
  pct: number;
}) {
  const secs = Math.ceil(remaining);
  const urgent = remaining <= 5;
  const accent = urgent ? 'var(--danger)' : color;
  return (
    <motion.div
      layout
      initial={{ opacity: 0, x: 40, scale: 0.9 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      exit={{ opacity: 0, x: 40, scale: 0.9 }}
      className="surface-card px-3 py-2 min-w-[230px] shadow-glow"
      style={{ borderColor: accent }}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium text-text-primary truncate text-sm flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} />
          {teamName}
        </span>
        <span className="numeric font-bold tabular-nums" style={{ fontSize: 22, lineHeight: 1, color: accent }}>
          {secs}s
        </span>
      </div>
      <div className="text-xs text-brand-light truncate flex items-center gap-1 mt-0.5">
        <Dumbbell size={11} /> {name}
      </div>
      <div className="mt-1 h-1.5 rounded-full bg-base overflow-hidden">
        <div
          className="h-full rounded-full"
          style={{ width: `${(1 - pct) * 100}%`, background: accent, transition: 'width 0.2s linear' }}
        />
      </div>
    </motion.div>
  );
}
