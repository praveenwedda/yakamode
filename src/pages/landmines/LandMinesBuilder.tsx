import { useMemo, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Sparkles,
  Eraser,
  Dumbbell,
  Bomb,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { Field, Input, Select } from '../../components/ui/Input';
import { Badge } from '../../components/ui/Badge';
import { LandMinesGrid } from '../../components/landmines/LandMinesGrid';
import { useStore } from '../../lib/storeContext';
import { ALL_BOXES, emptyExercises } from '../../lib/board';
import {
  DEFAULT_EXERCISE_POINTS,
  DEFAULT_MINE_PENALTY,
  boxKind,
  mineAt,
  sampleLandMinesBoard,
  validateLandMinesBoard,
} from '../../lib/landmines';
import type { Board, Exercise, ExerciseMode, Mine } from '../../types';

export function LandMinesBuilder() {
  const { classId } = useParams();
  const { getClass, getBoard, updateBoard } = useStore();
  const cls = classId ? getClass(classId) : undefined;
  const board = cls ? getBoard(cls.boardId) : undefined;

  const [editingBox, setEditingBox] = useState<number | null>(null);

  const validation = useMemo(
    () => (board ? validateLandMinesBoard(board) : { ok: true, errors: [] }),
    [board],
  );

  if (!cls || !board) {
    return (
      <div className="text-center py-20">
        <p className="text-text-muted mb-4">Class or board not found.</p>
        <Link to="/classes">
          <Button variant="secondary">Back to classes</Button>
        </Link>
      </div>
    );
  }

  const exerciseCount = ALL_BOXES.filter((n) => board.exercises[n]).length;
  const mineCount = (board.mines ?? []).length;

  function saveBox(box: number, patch: { exercise: Exercise | null; mine: Mine | null }) {
    const exercises = { ...board!.exercises, [box]: patch.exercise };
    const mines = (board!.mines ?? []).filter((m) => m.box !== box);
    if (patch.mine) mines.push(patch.mine);
    updateBoard(board!.id, { exercises, mines });
    setEditingBox(null);
  }

  return (
    <div>
      <Link
        to={`/classes/${cls.id}`}
        className="inline-flex items-center gap-1.5 text-text-muted hover:text-text-primary text-sm mb-5"
      >
        <ArrowLeft size={16} /> Back to {cls.name}
      </Link>

      <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="text-4xl sm:text-5xl text-text-primary uppercase">Land Mines board</h1>
          <p className="text-text-muted mt-1.5">
            Click any box to set an exercise (with points) or plant a landmine. Boxes
            are hidden from teams until they pick them.
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="secondary"
            icon={<Sparkles size={16} />}
            onClick={() => updateBoard(board.id, sampleLandMinesBoard())}
          >
            Load sample
          </Button>
          <Button
            variant="danger"
            icon={<Eraser size={16} />}
            onClick={() =>
              updateBoard(board.id, { exercises: emptyExercises(), mines: [] })
            }
          >
            Clear board
          </Button>
        </div>
      </div>

      <div className="grid lg:grid-cols-[1fr_320px] gap-6 items-start">
        <div className="lg:sticky lg:top-20">
          <Card>
            <LandMinesGrid
              board={board}
              mode="build"
              onEditBox={setEditingBox}
              selectedBox={editingBox}
            />
          </Card>
          <div className="flex flex-wrap gap-2 mt-4 justify-center">
            <Badge tone="brand">
              <Dumbbell size={12} /> {exerciseCount} exercises
            </Badge>
            <Badge tone="danger">
              <Bomb size={12} /> {mineCount} mines
            </Badge>
          </div>
        </div>

        <div className="space-y-4">
          <Card className={validation.ok ? 'border-success/30' : 'border-danger/30'}>
            {validation.ok ? (
              <div className="flex items-center gap-2 text-success">
                <CheckCircle2 size={18} />
                <span className="text-sm font-medium">Board is valid.</span>
              </div>
            ) : (
              <div>
                <div className="flex items-center gap-2 text-danger mb-2">
                  <AlertCircle size={18} />
                  <span className="text-sm font-medium">
                    {validation.errors.length} issue
                    {validation.errors.length === 1 ? '' : 's'}
                  </span>
                </div>
                <ul className="text-xs text-text-muted space-y-1 list-disc pl-4">
                  {validation.errors.map((e, i) => (
                    <li key={i}>{e}</li>
                  ))}
                </ul>
              </div>
            )}
          </Card>

          <Card>
            <h3 className="text-xl text-text-primary mb-2">How it works</h3>
            <ul className="text-sm text-text-muted space-y-2">
              <li className="flex gap-2">
                <Dumbbell size={16} className="text-brand-light shrink-0 mt-0.5" />
                <span>
                  <strong className="text-text-primary">Exercise boxes</strong> award
                  their points when a team completes them.
                </span>
              </li>
              <li className="flex gap-2">
                <Bomb size={16} className="text-danger shrink-0 mt-0.5" />
                <span>
                  <strong className="text-text-primary">Landmines</strong> blow up and
                  subtract points — teams can't see them until picked.
                </span>
              </li>
            </ul>
          </Card>
        </div>
      </div>

      {editingBox != null && (
        <BoxEditor
          box={editingBox}
          board={board}
          onClose={() => setEditingBox(null)}
          onSave={(patch) => saveBox(editingBox, patch)}
        />
      )}
    </div>
  );
}

type EditorKind = 'none' | 'exercise' | 'mine';

function BoxEditor({
  box,
  board,
  onClose,
  onSave,
}: {
  box: number;
  board: Board;
  onClose: () => void;
  onSave: (patch: { exercise: Exercise | null; mine: Mine | null }) => void;
}) {
  const existingEx = board.exercises[box] ?? null;
  const existingMine = mineAt(board, box) ?? null;
  const bk = boxKind(board, box);
  const initialKind: EditorKind = bk === 'empty' ? 'none' : bk;

  const [kind, setKind] = useState<EditorKind>(initialKind);
  const [name, setName] = useState(existingEx?.name ?? '');
  const [mode, setMode] = useState<ExerciseMode>(existingEx?.mode ?? 'reps');
  const [amount, setAmount] = useState(String(existingEx?.amount ?? 10));
  const [points, setPoints] = useState(
    String(existingEx?.points ?? DEFAULT_EXERCISE_POINTS),
  );
  const [penalty, setPenalty] = useState(
    String(existingMine?.penalty ?? DEFAULT_MINE_PENALTY),
  );
  const [error, setError] = useState<string | null>(null);

  function submit() {
    if (kind === 'none') return onSave({ exercise: null, mine: null });
    if (kind === 'mine') {
      const pen = Number(penalty);
      if (!Number.isFinite(pen) || pen <= 0) return setError('Penalty must be above 0.');
      return onSave({ exercise: null, mine: { box, penalty: Math.round(pen) } });
    }
    // exercise
    if (!name.trim()) return setError('Enter an exercise name.');
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) return setError('Amount must be above 0.');
    const pts = Number(points);
    if (!Number.isFinite(pts) || pts <= 0) return setError('Points must be above 0.');
    onSave({
      exercise: {
        name: name.trim(),
        mode,
        amount: Math.round(amt),
        points: Math.round(pts),
      },
      mine: null,
    });
  }

  const TYPES: { id: EditorKind; label: string; icon: ReactNode }[] = [
    { id: 'exercise', label: 'Exercise', icon: <Dumbbell size={16} /> },
    { id: 'mine', label: 'Landmine', icon: <Bomb size={16} /> },
    { id: 'none', label: 'Empty', icon: <span className="text-xs">∅</span> },
  ];

  return (
    <Modal
      open
      onClose={onClose}
      title={`Box ${box}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit}>Save</Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-2">
          {TYPES.map((t) => (
            <button
              key={t.id}
              onClick={() => {
                setKind(t.id);
                setError(null);
              }}
              className={`flex flex-col items-center gap-1 py-3 rounded-xl border transition-colors ${
                kind === t.id
                  ? t.id === 'mine'
                    ? 'border-danger/50 bg-danger/15 text-danger'
                    : 'border-brand/50 bg-brand/15 text-brand-light'
                  : 'border-border bg-surface-2 text-text-muted hover:border-brand-light/30'
              }`}
            >
              {t.icon}
              <span className="text-sm font-medium">{t.label}</span>
            </button>
          ))}
        </div>

        {kind === 'exercise' && (
          <>
            <Field label="Exercise name" error={error ?? undefined}>
              <Input
                autoFocus
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setError(null);
                }}
                placeholder="e.g. Squats, Plank, Burpees"
              />
            </Field>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Mode">
                <Select value={mode} onChange={(e) => setMode(e.target.value as ExerciseMode)}>
                  <option value="reps">Reps</option>
                  <option value="duration">Duration</option>
                </Select>
              </Field>
              <Field label={mode === 'reps' ? 'Reps' : 'Seconds'}>
                <Input
                  type="number"
                  min={1}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </Field>
              <Field label="Points">
                <Input
                  type="number"
                  min={1}
                  value={points}
                  onChange={(e) => setPoints(e.target.value)}
                />
              </Field>
            </div>
          </>
        )}

        {kind === 'mine' && (
          <Field label="Point penalty" error={error ?? undefined}>
            <Input
              autoFocus
              type="number"
              min={1}
              value={penalty}
              onChange={(e) => {
                setPenalty(e.target.value);
                setError(null);
              }}
            />
          </Field>
        )}

        {kind === 'none' && (
          <p className="text-sm text-text-muted">
            This box holds nothing — a safe, no-points pick.
          </p>
        )}
      </div>
    </Modal>
  );
}
