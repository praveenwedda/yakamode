import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Plus, Trash2, Users, UsersRound, Trophy } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input, Select } from '../../components/ui/Input';
import { EmptyState } from '../../components/ui/EmptyState';
import { PlayerAvatar } from '../../components/PlayerAvatar';
import { useStore } from '../../lib/storeContext';
import { newLandMinesSession } from '../../lib/landmines';
import { PLAYER_COLORS } from '../../types';
import type { Team } from '../../types';
import { uid } from '../../lib/ids';

const UNASSIGNED = '';

export function LandMinesSetup() {
  const { classId } = useParams();
  const navigate = useNavigate();
  const { data, getClass, updateClass, saveSession } = useStore();
  const cls = classId ? getClass(classId) : undefined;

  const activeMembers = useMemo(
    () => data.members.filter((m) => !m.archived),
    [data.members],
  );

  // Seed teams from the class (resume) or with two empty teams.
  const [teams, setTeams] = useState<Team[]>(() => {
    if (cls?.teams && cls.teams.length > 0) return cls.teams.map((t) => ({ ...t }));
    return [makeTeam(0), makeTeam(1)];
  });
  // memberId -> teamId ('' = unassigned). Seeded from existing teams.
  const [assignment, setAssignment] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    (cls?.teams ?? []).forEach((t) => t.memberIds.forEach((mid) => (init[mid] = t.id)));
    return init;
  });
  const [error, setError] = useState<string | null>(null);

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

  function makeTeamLocal() {
    setTeams((cur) => [...cur, makeTeam(cur.length)]);
  }

  function removeTeam(id: string) {
    setTeams((cur) => cur.filter((t) => t.id !== id));
    setAssignment((cur) => {
      const next = { ...cur };
      for (const mid of Object.keys(next)) if (next[mid] === id) next[mid] = UNASSIGNED;
      return next;
    });
  }

  function renameTeam(id: string, name: string) {
    setTeams((cur) => cur.map((t) => (t.id === id ? { ...t, name } : t)));
  }

  function assign(memberId: string, teamId: string) {
    setAssignment((cur) => ({ ...cur, [memberId]: teamId }));
    setError(null);
  }

  const membersOf = (teamId: string) =>
    activeMembers.filter((m) => assignment[m.id] === teamId);

  function start() {
    if (teams.length < 2) return setError('Create at least two teams.');
    const finalTeams: Team[] = teams.map((t) => ({
      ...t,
      name: t.name.trim() || 'Team',
      memberIds: membersOf(t.id).map((m) => m.id),
    }));
    const empty = finalTeams.find((t) => t.memberIds.length === 0);
    if (empty) return setError(`${empty.name} has no players — assign at least one.`);

    const participantIds = finalTeams.flatMap((t) => t.memberIds);
    saveSession(newLandMinesSession(cls!.id, finalTeams));
    updateClass(cls!.id, { teams: finalTeams, participantIds, status: 'in_progress' });
    navigate(`/classes/${cls!.id}/play`);
  }

  const unassigned = activeMembers.filter((m) => !assignment[m.id]);

  if (activeMembers.length < 2) {
    return (
      <div>
        <BackLink cls={cls} />
        <Card>
          <EmptyState
            icon={<Users size={32} />}
            title="Not enough members"
            message="Add at least two members to your roster before forming teams."
            action={
              <Link to="/members">
                <Button>Go to Members</Button>
              </Link>
            }
          />
        </Card>
      </div>
    );
  }

  return (
    <div>
      <BackLink cls={cls} />
      <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="text-4xl sm:text-5xl text-text-primary uppercase">Team setup</h1>
          <p className="text-text-muted mt-1.5">
            Split the class into teams. Each team picks boxes at its own pace.
          </p>
        </div>
        <Button variant="secondary" icon={<Plus size={16} />} onClick={makeTeamLocal}>
          Add team
        </Button>
      </div>

      <div className="grid lg:grid-cols-[1fr_320px] gap-6 items-start">
        {/* Teams */}
        <div className="grid sm:grid-cols-2 gap-4">
          {teams.map((t) => {
            const members = membersOf(t.id);
            return (
              <Card key={t.id} style={{ borderColor: `${t.color}66` }}>
                <div className="flex items-center gap-2 mb-3">
                  <span
                    className="h-4 w-4 rounded-full shrink-0"
                    style={{ background: t.color }}
                  />
                  <Input
                    value={t.name}
                    onChange={(e) => renameTeam(t.id, e.target.value)}
                    className="flex-1"
                  />
                  {teams.length > 2 && (
                    <button
                      onClick={() => removeTeam(t.id)}
                      className="text-text-muted hover:text-danger transition-colors"
                      aria-label="Remove team"
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>
                {members.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {members.map((m) => (
                      <div
                        key={m.id}
                        className="flex items-center gap-1.5 bg-base/40 rounded-full pl-1 pr-2.5 py-1"
                      >
                        <PlayerAvatar member={m} size={24} />
                        <span className="text-xs text-text-primary">{m.name}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-text-muted">No players yet.</p>
                )}
              </Card>
            );
          })}
        </div>

        {/* Roster assignment */}
        <Card>
          <div className="flex items-center gap-2 mb-3">
            <UsersRound size={18} className="text-brand-light" />
            <h3 className="text-xl text-text-primary">Assign players</h3>
          </div>
          {unassigned.length > 0 && (
            <p className="text-xs text-warning mb-3">
              {unassigned.length} player{unassigned.length === 1 ? '' : 's'} not on a team.
            </p>
          )}
          <div className="space-y-2">
            {activeMembers.map((m) => (
              <div key={m.id} className="flex items-center gap-2">
                <PlayerAvatar member={m} size={32} />
                <span className="flex-1 text-sm text-text-primary truncate">{m.name}</span>
                <Select
                  value={assignment[m.id] ?? UNASSIGNED}
                  onChange={(e) => assign(m.id, e.target.value)}
                  className="w-32"
                >
                  <option value={UNASSIGNED}>Unassigned</option>
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </Select>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {error && (
        <p className="text-danger text-sm mt-4 flex items-center gap-1.5">{error}</p>
      )}

      <div className="flex justify-end mt-6">
        <Button size="xl" icon={<Trophy size={22} />} onClick={start}>
          Start game
        </Button>
      </div>
    </div>
  );
}

function makeTeam(index: number): Team {
  const color = PLAYER_COLORS[index % PLAYER_COLORS.length].hex;
  return { id: uid('team'), name: `Team ${index + 1}`, color, memberIds: [] };
}

function BackLink({ cls }: { cls: { id: string; name: string } }) {
  return (
    <Link
      to={`/classes/${cls.id}`}
      className="inline-flex items-center gap-1.5 text-text-muted hover:text-text-primary text-sm mb-5"
    >
      <ArrowLeft size={16} /> Back to {cls.name}
    </Link>
  );
}
