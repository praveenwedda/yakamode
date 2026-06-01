// ════════════════════════════════════════════════════════════════════════
// Domain types for Anytime Fitness – Canberra City.
// These describe the entire persisted data model (see src/lib/store.ts).
// ════════════════════════════════════════════════════════════════════════

/** Game types. The enum leaves room for additional game modes without a rewrite.
 *  · snakes_and_ladders — roll, move, do the box's exercise; snakes/ladders transport.
 *  · land_mines — teams pick face-down boxes to reveal exercises (points) or mines. */
export type GameType = 'snakes_and_ladders' | 'land_mines';

export const PLAYER_COLORS = [
  { name: 'Violet', hex: '#9B4DBB' },
  { name: 'Magenta', hex: '#E040FB' },
  { name: 'Cobalt', hex: '#4087FF' },
  { name: 'Teal', hex: '#00BCD4' },
  { name: 'Amber', hex: '#FFC107' },
  { name: 'Coral', hex: '#FF7043' },
] as const;

// ── Members (global, app-wide, permanent) ──────────────────────────────────
export interface Member {
  id: string;
  name: string;
  displayColor: string; // hex from PLAYER_COLORS (editable)
  avatarInitials?: string;
  createdAt: number;
  archived: boolean;
}

// ── Exercises ───────────────────────────────────────────────────────────────
export type ExerciseMode = 'reps' | 'duration';

export interface Exercise {
  name: string;
  mode: ExerciseMode;
  amount: number; // reps count, or seconds for duration. Summed for volume.
  points?: number; // points earned on completion (Land Mines only; S&L ignores).
}

// ── Board (Snakes & Ladders configuration) ──────────────────────────────────
export interface Snake {
  from: number; // head (higher number)
  to: number; // tail (lower number) — from > to
}

export interface Ladder {
  from: number; // bottom (lower number)
  to: number; // top (higher number) — from < to
}

/** Land Mines: a box that, when picked, blows up and deducts points. */
export interface Mine {
  box: number; // 1..100
  penalty: number; // points subtracted (positive number)
}

export type WinRule = 'reach_or_pass' | 'exact';
export type ExerciseTrigger = 'landing_box' | 'final_box';

export interface BoardRules {
  winRule: WinRule;
  exerciseTrigger: ExerciseTrigger;
}

export interface Board {
  id: string;
  /** Which game this board is for. Absent ⇒ snakes_and_ladders (back-compat). */
  gameType?: GameType;
  snakes: Snake[];
  ladders: Ladder[];
  mines?: Mine[]; // Land Mines only; S&L leaves this empty/undefined.
  exercises: Record<number, Exercise | null>; // box 1..100 -> exercise | null
  rules: BoardRules;
}

// ── Teams (Land Mines) ───────────────────────────────────────────────────────
export interface Team {
  id: string;
  name: string;
  color: string; // hex from PLAYER_COLORS
  memberIds: string[];
}

// ── Classes ──────────────────────────────────────────────────────────────────
export type ClassStatus = 'setup' | 'in_progress' | 'finished';

export interface GymClass {
  id: string;
  name: string;
  date: string; // ISO date (yyyy-mm-dd)
  gameType: GameType;
  boardId: string;
  participantIds: string[];
  teams?: Team[]; // Land Mines only; S&L leaves this undefined.
  status: ClassStatus;
  createdAt: number;
}

// ── Game sessions (live + recorded play state) ───────────────────────────────
export interface TurnRecord {
  memberId: string;
  roll: number;
  fromBox: number;
  landedBox: number; // box after dice move, before transport
  finalBox: number; // box after snake/ladder transport
  exercise: Exercise | null;
  exerciseStartedAt: number | null;
  exerciseCompletedAt: number | null;
  durationMs: number; // active exercise time for this turn
}

export interface GameSession {
  /** Discriminator. Absent ⇒ snakes_and_ladders (back-compat with old saves). */
  kind?: 'snakes_and_ladders';
  classId: string;
  turnOrder: string[]; // toss result — the order players roll in for round 1
  positions: Record<string, number>; // memberId -> current box
  winnerId: string | null;
  finishedRank: string[]; // memberIds in order they reached 100
  turns: TurnRecord[];
  startedAt: number | null;
  endedAt: number | null;
}

// ── Land Mines session (live + recorded play state) ───────────────────────────
/** What a team found when it picked a box, and the points it moved. */
export interface BoxClaim {
  box: number; // 1..100
  teamId: string;
  kind: 'exercise' | 'mine' | 'empty';
  exercise: Exercise | null;
  points: number; // exercise points once completed, -penalty for a mine, 0 otherwise
  completed: boolean; // mine/empty resolve instantly; an exercise completes on Done/countdown
  claimedAt: number;
  completedAt: number | null;
}

export interface LandMinesSession {
  kind: 'land_mines';
  classId: string;
  teams: Team[]; // snapshot of the teams at game start
  claims: Record<number, BoxClaim>; // box -> claim (a box present here is unavailable)
  startedAt: number | null;
  endedAt: number | null;
}

/** A session is either game's shape; narrow with `isLandMinesSession`. */
export type AnySession = GameSession | LandMinesSession;

export function isLandMinesSession(s: AnySession | undefined): s is LandMinesSession {
  return !!s && (s as LandMinesSession).kind === 'land_mines';
}

// ── Root persisted shape ──────────────────────────────────────────────────────
export interface AppData {
  schemaVersion: number;
  members: Member[];
  boards: Board[];
  classes: GymClass[];
  sessions: Record<string, AnySession>; // classId -> session (either game shape)
  settings: AppSettings;
}

export interface AppSettings {
  /** Lightweight hash of the admin password. NOT cryptographically secure —
   *  this is a convenience gate only (see README / Settings notes). */
  adminPasswordHash: string | null;
  soundEnabled: boolean;
}
