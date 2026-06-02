// ════════════════════════════════════════════════════════════════════════
// Land Mines — board factories, validation, and scoring.
//
// A Land Mines board reuses the 100-box grid geometry from board.ts. Each box
// is one of: a points-earning exercise, a landmine (point penalty), or empty.
// Teams pick face-down boxes; a picked box is "claimed" and revealed. The
// winner is the team with the most points (tie-break: exercises completed).
// ════════════════════════════════════════════════════════════════════════

import type { Board, Exercise, LandMinesSession, Mine } from '../types';
import { ALL_BOXES, emptyExercises } from './board';
import { uid } from './ids';

export const DEFAULT_EXERCISE_POINTS = 10;
export const DEFAULT_MINE_PENALTY = 15;

// ── Factories ────────────────────────────────────────────────────────────
export function emptyLandMinesBoard(): Omit<Board, 'id'> {
  return {
    gameType: 'land_mines',
    snakes: [],
    ladders: [],
    mines: [],
    exercises: emptyExercises(),
    // rules are unused by Land Mines but kept so the Board shape stays uniform.
    rules: { winRule: 'reach_or_pass', exerciseTrigger: 'landing_box' },
  };
}

/** A ready-made spread of exercises (with points) and mines for a quick start. */
export function sampleLandMinesBoard(): Omit<Board, 'id'> {
  const exercises = emptyExercises();
  const set = (n: number, ex: Exercise) => (exercises[n] = ex);

  set(2, { name: 'Squats', mode: 'reps', amount: 15, points: 10 });
  set(5, { name: 'Push-ups', mode: 'reps', amount: 10, points: 10 });
  set(9, { name: 'Plank', mode: 'duration', amount: 30, points: 15 });
  set(13, { name: 'Lunges', mode: 'reps', amount: 12, points: 10 });
  set(18, { name: 'Mountain Climbers', mode: 'reps', amount: 20, points: 15 });
  set(24, { name: 'Burpees', mode: 'reps', amount: 8, points: 20 });
  set(29, { name: 'Wall Sit', mode: 'duration', amount: 40, points: 15 });
  set(34, { name: 'Jumping Jacks', mode: 'reps', amount: 25, points: 10 });
  set(41, { name: 'Sit-ups', mode: 'reps', amount: 15, points: 10 });
  set(47, { name: 'High Knees', mode: 'duration', amount: 30, points: 15 });
  set(52, { name: 'Tricep Dips', mode: 'reps', amount: 12, points: 10 });
  set(58, { name: 'Russian Twists', mode: 'reps', amount: 20, points: 15 });
  set(63, { name: 'Plank', mode: 'duration', amount: 45, points: 20 });
  set(69, { name: 'Squat Jumps', mode: 'reps', amount: 12, points: 15 });
  set(74, { name: 'Push-ups', mode: 'reps', amount: 15, points: 15 });
  set(80, { name: 'Bicycle Crunches', mode: 'reps', amount: 24, points: 15 });
  set(85, { name: 'Bear Crawl', mode: 'duration', amount: 30, points: 15 });
  set(90, { name: 'Lunges', mode: 'reps', amount: 16, points: 15 });
  set(94, { name: 'Burpees', mode: 'reps', amount: 10, points: 25 });
  set(98, { name: 'Plank', mode: 'duration', amount: 60, points: 25 });

  const mines: Mine[] = [
    { box: 7, penalty: 15 },
    { box: 16, penalty: 10 },
    { box: 27, penalty: 20 },
    { box: 38, penalty: 15 },
    { box: 45, penalty: 25 },
    { box: 56, penalty: 15 },
    { box: 66, penalty: 20 },
    { box: 77, penalty: 15 },
    { box: 88, penalty: 25 },
    { box: 96, penalty: 30 },
  ];

  return {
    gameType: 'land_mines',
    snakes: [],
    ladders: [],
    mines,
    exercises,
    rules: { winRule: 'reach_or_pass', exerciseTrigger: 'landing_box' },
  };
}

// ── Per-box helpers ──────────────────────────────────────────────────────
export type BoxKind = 'exercise' | 'mine' | 'empty';

export function mineAt(board: Board, box: number): Mine | undefined {
  return (board.mines ?? []).find((m) => m.box === box);
}

export function boxKind(board: Board, box: number): BoxKind {
  if (mineAt(board, box)) return 'mine';
  if (board.exercises[box]) return 'exercise';
  return 'empty';
}

// ── Validation ─────────────────────────────────────────────────────────────
export interface ValidationResult {
  ok: boolean;
  errors: string[];
}

export function validateLandMinesBoard(board: Board): ValidationResult {
  const errors: string[] = [];
  const inRange = (n: number) => Number.isInteger(n) && n >= 1 && n <= 100;

  const mineBoxes = new Set<number>();
  for (const m of board.mines ?? []) {
    if (!inRange(m.box)) {
      errors.push(`Mine on box ${m.box}: boxes must be 1–100.`);
      continue;
    }
    if (mineBoxes.has(m.box)) errors.push(`Two mines share box ${m.box}.`);
    mineBoxes.add(m.box);
    if (!(m.penalty > 0)) errors.push(`Mine on box ${m.box}: penalty must be above 0.`);
    if (board.exercises[m.box]) errors.push(`Box ${m.box} is both a mine and an exercise.`);
  }

  for (const n of ALL_BOXES) {
    const ex = board.exercises[n];
    if (ex && !(Number(ex.points) > 0)) {
      errors.push(`Box ${n} exercise (${ex.name}): points must be above 0.`);
    }
  }

  const exerciseCount = ALL_BOXES.filter((n) => board.exercises[n]).length;
  if (exerciseCount === 0 && mineBoxes.size === 0) {
    errors.push('Add at least one exercise or mine before playing.');
  }

  return { ok: errors.length === 0, errors: Array.from(new Set(errors)) };
}

// ── Scoring ──────────────────────────────────────────────────────────────────
export interface TeamStats {
  teamId: string;
  points: number; // total (exercise points minus mine penalties), completed only
  exercisesDone: number;
  minesHit: number;
  boxesClaimed: number;
  activeMs: number; // total time spent on completed exercises
}

export function teamStats(session: LandMinesSession, teamId: string): TeamStats {
  let points = 0;
  let exercisesDone = 0;
  let minesHit = 0;
  let boxesClaimed = 0;
  let activeMs = 0;
  for (const claim of Object.values(session.claims)) {
    if (claim.teamId !== teamId) continue;
    boxesClaimed += 1;
    if (claim.completed) points += claim.points;
    if (claim.kind === 'exercise' && claim.completed) {
      exercisesDone += 1;
      activeMs += Math.max(0, (claim.completedAt ?? claim.claimedAt) - claim.claimedAt);
    }
    if (claim.kind === 'mine') minesHit += 1;
  }
  return { teamId, points, exercisesDone, minesHit, boxesClaimed, activeMs };
}

/** Teams ranked best → worst: most points, then most exercises completed. */
export function landMinesLeaderboard(session: LandMinesSession): TeamStats[] {
  return session.teams
    .map((t) => teamStats(session, t.id))
    .sort((a, b) => b.points - a.points || b.exercisesDone - a.exercisesDone);
}

/** Build a fresh Land Mines session for a class. */
export function newLandMinesSession(
  classId: string,
  teams: LandMinesSession['teams'],
): LandMinesSession {
  return {
    kind: 'land_mines',
    classId,
    teams,
    claims: {},
    startedAt: Date.now(),
    endedAt: null,
  };
}

export function newTeam(name: string, color: string): LandMinesSession['teams'][number] {
  return { id: uid('team'), name: name.trim(), color, memberIds: [] };
}
