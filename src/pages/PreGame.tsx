import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Users,
  Dices,
  Crown,
  Trophy,
} from 'lucide-react';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { EmptyState } from '../components/ui/EmptyState';
import { PlayerAvatar, initialsOf } from '../components/PlayerAvatar';
import { Dice } from '../components/Dice';
import type { DiceHandle } from '../components/Dice';
import { useStore } from '../lib/storeContext';
import { rollDie } from '../lib/engine';
import { playSound } from '../lib/sound';
import { LandMinesSetup } from './landmines/LandMinesSetup';
import { isLandMinesSession } from '../types';
import type { GameSession, Member } from '../types';

type Step = 'participants' | 'toss';

export function PreGame() {
  const { classId } = useParams();
  const navigate = useNavigate();
  const { data, getClass, updateClass, getSession, saveSession } = useStore();
  const cls = classId ? getClass(classId) : undefined;
  const existingRaw = classId ? getSession(classId) : undefined;
  // This setup is for Snakes & Ladders; narrow away the Land Mines shape.
  const existing = isLandMinesSession(existingRaw) ? undefined : existingRaw;

  const activeMembers = useMemo(
    () => data.members.filter((m) => !m.archived),
    [data.members],
  );

  const [step, setStep] = useState<Step>('participants');
  const [selected, setSelected] = useState<string[]>(
    existing?.turnOrder ?? cls?.participantIds ?? [],
  );
  const [order, setOrder] = useState<string[]>(existing?.turnOrder ?? []);

  if (cls?.gameType === 'land_mines') return <LandMinesSetup />;

  if (!cls) {
    return (
      <div className="text-center py-20">
        <p className="text-text-muted mb-4">Class not found.</p>
        <Link to="/classes">
          <Button variant="secondary">Back to classes</Button>
        </Link>
      </div>
    );
  }

  const selectedMembers = selected
    .map((id) => activeMembers.find((m) => m.id === id))
    .filter((m): m is Member => !!m);

  function toggle(id: string) {
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  }

  function startGame(finalOrder: string[]) {
    const positions: Record<string, number> = {};
    finalOrder.forEach((id) => (positions[id] = 1));
    const session: GameSession = {
      classId: cls!.id,
      turnOrder: finalOrder,
      positions,
      winnerId: null,
      finishedRank: [],
      turns: [],
      startedAt: Date.now(),
      endedAt: null,
    };
    saveSession(session);
    updateClass(cls!.id, {
      participantIds: finalOrder,
      status: 'in_progress',
    });
    navigate(`/classes/${cls!.id}/play`);
  }

  return (
    <div>
      <Link
        to={`/classes/${cls.id}`}
        className="inline-flex items-center gap-1.5 text-text-muted hover:text-text-primary text-sm mb-5"
      >
        <ArrowLeft size={16} /> Back to {cls.name}
      </Link>

      <h1 className="text-4xl sm:text-5xl text-text-primary uppercase mb-2">
        Game setup
      </h1>

      {/* Stepper */}
      <div className="flex items-center gap-2 mb-8 text-sm">
        {(
          [
            ['participants', 'Players', Users],
            ['toss', 'The toss', Dices],
          ] as const
        ).map(([s, label, Icon], i) => {
          const idx = ['participants', 'toss'].indexOf(step);
          const active = step === s;
          const done = idx > i;
          return (
            <div key={s} className="flex items-center gap-2">
              <div
                className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border ${
                  active
                    ? 'bg-brand/20 border-brand/40 text-text-primary'
                    : done
                      ? 'border-success/30 text-success'
                      : 'border-border text-text-muted'
                }`}
              >
                {done ? <Check size={14} /> : <Icon size={14} />}
                {label}
              </div>
              {i < 1 && <div className="w-6 h-px bg-border" />}
            </div>
          );
        })}
      </div>

      {step === 'participants' && (
        <ParticipantStep
          members={activeMembers}
          selected={selected}
          onToggle={toggle}
          onNext={() => setStep('toss')}
        />
      )}

      {step === 'toss' && (
        <TossStep
          members={selectedMembers}
          order={order}
          setOrder={setOrder}
          soundEnabled={data.settings.soundEnabled}
          onBack={() => setStep('participants')}
          onStart={startGame}
        />
      )}
    </div>
  );
}

// ── Step 1: participants ─────────────────────────────────────────────────────
function ParticipantStep({
  members,
  selected,
  onToggle,
  onNext,
}: {
  members: Member[];
  selected: string[];
  onToggle: (id: string) => void;
  onNext: () => void;
}) {
  if (members.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={<Users size={32} />}
          title="No active members"
          message="Add members to your roster before setting up a class."
          action={
            <Link to="/members">
              <Button>Go to Members</Button>
            </Link>
          }
        />
      </Card>
    );
  }
  return (
    <div>
      <p className="text-text-muted mb-4">
        Select who's playing this class. ({selected.length} selected)
      </p>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 mb-6">
        {members.map((m) => {
          const on = selected.includes(m.id);
          return (
            <button
              key={m.id}
              onClick={() => onToggle(m.id)}
              className={`flex items-center gap-3 p-4 rounded-xl border text-left transition-colors ${
                on
                  ? 'bg-brand/15 border-brand/40'
                  : 'bg-surface border-border hover:border-brand-light/30'
              }`}
            >
              <PlayerAvatar member={m} size={44} glow={on} />
              <span className="flex-1 font-medium text-text-primary">{m.name}</span>
              <div
                className={`grid place-items-center h-6 w-6 rounded-full border ${
                  on ? 'bg-brand border-brand text-accent-white' : 'border-border'
                }`}
              >
                {on && <Check size={14} />}
              </div>
            </button>
          );
        })}
      </div>
      <div className="flex justify-end">
        <Button
          size="lg"
          icon={<ArrowRight size={18} />}
          disabled={selected.length < 2}
          onClick={onNext}
        >
          {selected.length < 2 ? 'Pick at least 2 players' : 'Run the toss'}
        </Button>
      </div>
    </div>
  );
}

// ── Step 2: the toss (animated roll-off) ─────────────────────────────────────
function TossStep({
  members,
  order,
  setOrder,
  soundEnabled,
  onBack,
  onStart,
}: {
  members: Member[];
  order: string[];
  setOrder: (o: string[]) => void;
  soundEnabled: boolean;
  onBack: () => void;
  onStart: (order: string[]) => void;
}) {
  const diceRef = useRef<DiceHandle>(null);
  const [rolls, setRolls] = useState<Record<string, number[]>>({});
  const [activeId, setActiveId] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(order.length > 0);

  // Compare players by their roll sequence, highest first (tie-break by next roll).
  function compareSeq(a: number[], b: number[]): number {
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      const av = a[i] ?? -1;
      const bv = b[i] ?? -1;
      if (av !== bv) return bv - av;
    }
    return 0;
  }

  async function runToss() {
    setRunning(true);
    setDone(false);
    const seq: Record<string, number[]> = {};
    members.forEach((m) => (seq[m.id] = []));

    // Round 1: everyone rolls once.
    let contenders = members.map((m) => m.id);
    let round = 0;
    while (contenders.length > 0 && round < 8) {
      for (const id of contenders) {
        setActiveId(id);
        const value = rollDie();
        playSound('roll', soundEnabled);
        await diceRef.current?.roll(value);
        seq[id] = [...seq[id], value];
        setRolls({ ...seq });
        await wait(250);
      }
      // Find groups still tied on their full sequence and re-roll just those.
      const groups = new Map<string, string[]>();
      for (const id of contenders) {
        const key = seq[id].join('-');
        groups.set(key, [...(groups.get(key) ?? []), id]);
      }
      contenders = [...groups.values()].filter((g) => g.length > 1).flat();
      round += 1;
    }

    setActiveId(null);
    const finalOrder = [...members]
      .sort((a, b) => compareSeq(seq[a.id], seq[b.id]))
      .map((m) => m.id);
    setOrder(finalOrder);
    setRunning(false);
    setDone(true);
  }

  const ranked = done
    ? order.map((id) => members.find((m) => m.id === id)!).filter(Boolean)
    : [];

  return (
    <div>
      <p className="text-text-muted mb-6">
        Everyone rolls — highest goes first. This sets the order for round one;
        after that, players roll at their own pace. Ties re-roll automatically.
      </p>

      <div className="grid lg:grid-cols-[320px_1fr] gap-8 items-start">
        {/* The die */}
        <div className="flex flex-col items-center gap-6">
          <div className="grid place-items-center min-h-[200px]">
            <Dice ref={diceRef} size={170} />
          </div>
          {activeId && (
            <div className="flex items-center gap-2 text-text-primary">
              <PlayerAvatar
                member={members.find((m) => m.id === activeId)!}
                size={32}
              />
              <span className="font-medium">
                {members.find((m) => m.id === activeId)?.name} rolling…
              </span>
            </div>
          )}
          {!running && !done && (
            <Button size="xl" icon={<Dices size={22} />} onClick={runToss}>
              Roll the toss
            </Button>
          )}
          {!running && done && (
            <Button variant="secondary" onClick={runToss}>
              Re-run toss
            </Button>
          )}
        </div>

        {/* Results */}
        <div>
          {!done ? (
            <div className="grid sm:grid-cols-2 gap-3">
              {members.map((m) => (
                <Card
                  key={m.id}
                  className={`flex items-center gap-3 ${activeId === m.id ? 'border-brand-light/60 shadow-glow' : ''}`}
                >
                  <PlayerAvatar member={m} size={40} />
                  <span className="flex-1 font-medium text-text-primary">
                    {m.name}
                  </span>
                  <span className="numeric text-2xl text-brand-light">
                    {rolls[m.id]?.length ? rolls[m.id].join(' · ') : '—'}
                  </span>
                </Card>
              ))}
            </div>
          ) : (
            <AnimatePresence>
              <div className="space-y-3">
                {ranked.map((m, i) => (
                  <motion.div
                    key={m.id}
                    initial={{ opacity: 0, x: 20 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.12 }}
                  >
                    <Card
                      className={`flex items-center gap-4 ${i === 0 ? 'border-warning/40 shadow-glow' : ''}`}
                    >
                      <div className="numeric text-3xl text-text-muted w-10 text-center">
                        {i + 1}
                      </div>
                      <PlayerAvatar member={m} size={44} />
                      <span className="flex-1 font-medium text-text-primary text-lg">
                        {m.name}
                      </span>
                      {i === 0 ? (
                        <Badge tone="warning">
                          <Crown size={12} /> First
                        </Badge>
                      ) : (
                        <span className="text-text-muted text-sm">
                          {initialsOf(m)}
                        </span>
                      )}
                    </Card>
                  </motion.div>
                ))}
              </div>
            </AnimatePresence>
          )}
        </div>
      </div>

      <div className="flex justify-between mt-8">
        <Button variant="ghost" onClick={onBack} icon={<ArrowLeft size={18} />}>
          Back
        </Button>
        <Button
          size="xl"
          icon={<Trophy size={22} />}
          disabled={!done}
          onClick={() => onStart(order)}
        >
          Start game
        </Button>
      </div>
    </div>
  );
}

function wait(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}
