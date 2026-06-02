import { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { motion } from 'motion/react';
import { ArrowLeft, Crown, Dumbbell, Bomb, Trophy, LayoutGrid, Timer } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { PlayerAvatar } from '../../components/PlayerAvatar';
import { useStore } from '../../lib/storeContext';
import { landMinesLeaderboard } from '../../lib/landmines';
import { formatMs } from '../../lib/stats';
import { isLandMinesSession } from '../../types';
import type { BoxClaim } from '../../types';

export function LandMinesResults() {
  const { classId } = useParams();
  const { data, getClass, getSession } = useStore();
  const cls = classId ? getClass(classId) : undefined;
  const raw = classId ? getSession(classId) : undefined;
  const session = isLandMinesSession(raw) ? raw : undefined;

  const ranked = useMemo(() => (session ? landMinesLeaderboard(session) : []), [session]);

  if (!cls || !session) {
    return (
      <div className="text-center py-20">
        <p className="text-text-muted mb-4">No Land Mines results for this class.</p>
        <Link to="/classes">
          <Button variant="secondary">Back to classes</Button>
        </Link>
      </div>
    );
  }

  const teamById = new Map(session.teams.map((t) => [t.id, t]));
  const memberName = (id: string) => data.members.find((m) => m.id === id)?.name ?? '—';
  const member = (id: string) => data.members.find((m) => m.id === id);
  const winner = ranked[0] && ranked[0].points > 0 ? teamById.get(ranked[0].teamId) : null;

  return (
    <div>
      <Link
        to={`/classes/${cls.id}`}
        className="inline-flex items-center gap-1.5 text-text-muted hover:text-text-primary text-sm mb-5"
      >
        <ArrowLeft size={16} /> Back to {cls.name}
      </Link>

      <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
        <div>
          <h1 className="text-4xl sm:text-5xl text-text-primary uppercase">Results</h1>
          <p className="text-text-muted mt-1.5">
            {cls.name} · {cls.date} · Land Mines
          </p>
        </div>
      </div>

      {/* Winner spotlight */}
      {winner && (
        <Card glow className="mb-6 flex items-center gap-4 border-warning/40">
          <Crown className="text-warning" size={32} />
          <span className="h-14 w-14 rounded-full grid place-items-center text-lg font-bold text-white shrink-0" style={{ background: winner.color }}>
            {winner.name.slice(0, 2).toUpperCase()}
          </span>
          <div>
            <div className="text-text-muted text-sm">Winning team — most points</div>
            <div className="text-3xl text-text-primary font-display font-bold uppercase">
              {winner.name}
            </div>
          </div>
          <div className="ml-auto text-right">
            <div className="numeric text-5xl font-bold" style={{ color: winner.color }}>
              {ranked[0].points}
            </div>
            <div className="text-text-muted text-xs uppercase">points</div>
          </div>
        </Card>
      )}

      <div className="grid md:grid-cols-2 gap-4">
        {ranked.map((st, i) => {
          const team = teamById.get(st.teamId);
          if (!team) return null;
          const exClaims = Object.values(session.claims)
            .filter((c) => c.teamId === st.teamId && c.kind === 'exercise' && c.completed)
            .sort((a, b) => a.claimedAt - b.claimedAt);
          return (
            <motion.div
              key={st.teamId}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.05 }}
            >
              <Card style={{ borderColor: `${team.color}66` }}>
                <div className="flex items-center gap-3 mb-4">
                  <div className="numeric text-3xl text-text-muted w-8 text-center">{i + 1}</div>
                  <span className="h-12 w-12 rounded-full grid place-items-center font-bold text-white shrink-0" style={{ background: team.color }}>
                    {team.name.slice(0, 2).toUpperCase()}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="font-display font-bold text-2xl text-text-primary uppercase leading-none truncate">
                      {team.name}
                    </div>
                    <div className="mt-1 flex gap-2">
                      {i === 0 && st.points > 0 && (
                        <Badge tone="warning">
                          <Crown size={12} /> Winner
                        </Badge>
                      )}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="numeric text-3xl font-bold" style={{ color: team.color }}>
                      {st.points}
                    </div>
                    <div className="text-text-muted text-[10px] uppercase">points</div>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
                  <Stat icon={Dumbbell} label="Exercises" value={String(st.exercisesDone)} />
                  <Stat icon={Timer} label="Active time" value={formatMs(st.activeMs)} />
                  <Stat icon={Bomb} label="Mines hit" value={String(st.minesHit)} />
                  <Stat icon={LayoutGrid} label="Boxes" value={String(st.boxesClaimed)} />
                </div>

                <TeamExerciseBreakdown exercises={exClaims} />

                {team.memberIds.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-4">
                    {team.memberIds.map((mid) => {
                      const m = member(mid);
                      return m ? (
                        <div
                          key={mid}
                          className="flex items-center gap-1.5 bg-base/40 rounded-full pl-1 pr-2.5 py-0.5"
                        >
                          <PlayerAvatar member={m} size={20} />
                          <span className="text-xs text-text-primary">{memberName(mid)}</span>
                        </div>
                      ) : null;
                    })}
                  </div>
                )}
              </Card>
            </motion.div>
          );
        })}
      </div>

      <div className="flex justify-center mt-8">
        <Link to={`/classes/${cls.id}`}>
          <Button variant="secondary" icon={<Trophy size={18} />}>
            Back to class
          </Button>
        </Link>
      </div>
    </div>
  );
}

/** Per-team list of every completed exercise with the time spent on it. */
function TeamExerciseBreakdown({ exercises }: { exercises: BoxClaim[] }) {
  return (
    <div>
      <div className="flex items-center gap-1.5 text-text-muted text-xs mb-2">
        <Dumbbell size={13} /> Exercises done ({exercises.length})
      </div>
      {exercises.length === 0 ? (
        <p className="text-xs text-text-muted">No exercises completed.</p>
      ) : (
        <ul className="space-y-1 max-h-44 overflow-auto pr-1">
          {exercises.map((c) => {
            const ms = Math.max(0, (c.completedAt ?? c.claimedAt) - c.claimedAt);
            return (
              <li
                key={c.box}
                className="flex items-center justify-between gap-2 text-sm bg-base/40 rounded-lg px-3 py-1.5"
              >
                <span className="text-text-primary truncate">
                  {c.exercise!.name}
                  <span className="text-text-muted">
                    {' '}
                    ·{' '}
                    {c.exercise!.mode === 'reps'
                      ? `${c.exercise!.amount} reps`
                      : `${c.exercise!.amount}s`}
                  </span>
                </span>
                <span className="flex items-center gap-2 shrink-0">
                  <span className="numeric text-warning">+{c.points}</span>
                  <span className="numeric text-brand-light">{formatMs(ms)}</span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function Stat({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Dumbbell;
  label: string;
  value: string;
}) {
  return (
    <div className="bg-base/40 rounded-xl p-3 text-center">
      <div className="flex items-center justify-center gap-1.5 text-text-muted text-xs mb-1">
        <Icon size={13} /> {label}
      </div>
      <div className="numeric text-text-primary text-xl font-bold">{value}</div>
    </div>
  );
}
