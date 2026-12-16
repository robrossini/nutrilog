import type { WeightSuggestion } from "./progression";
import type { PlanExercise } from "./training-plan";

export type SetRow = {
  exercise_name: string;
  exercise_order: number;
  set_number: number;
  weight_kg: number | null;
  reps: number;
  rir: number | null;
};

export type WorkoutDraft = {
  type: "strength" | "run";
  title: string;
  sets: SetRow[];
  planned: { training_plan_id: string; planned_day_id: string; planned_week: number } | null;
  suggestions: Record<number, WeightSuggestion>;
  planTargets: Record<number, PlanExercise>;
  distance: string;
  minutes: string;
  effort: string;
  runTargetMinutes: number | null;
  notes: string;
  performedAt: string;
};

type DraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;
function key(userId: string) { return "nutrilog:workout-draft:v1:" + userId; }

export function hasWorkoutDraft(draft: WorkoutDraft) {
  return !!(draft.sets.length || draft.planned || draft.distance || draft.minutes || draft.effort || draft.notes);
}

export function readWorkoutDraft(storage: DraftStorage, userId: string): WorkoutDraft | null {
  const raw = storage.getItem(key(userId));
  if (!raw) return null;
  let d: WorkoutDraft;
  try { d = JSON.parse(raw); } catch { return null; }
  if (!d || !["strength", "run"].includes(d.type) ||
      ![d.title, d.distance, d.minutes, d.effort, d.notes, d.performedAt].every(v => typeof v === "string") ||
      !Array.isArray(d.sets) || !d.sets.every(s => s && typeof s.exercise_name === "string" &&
        Number.isFinite(s.exercise_order) && Number.isFinite(s.set_number) && Number.isFinite(s.reps) &&
        (s.weight_kg === null || Number.isFinite(s.weight_kg)) && (s.rir === null || Number.isFinite(s.rir))) ||
      !d.suggestions || !d.planTargets ||
      (d.planned !== null && (!d.planned || typeof d.planned.training_plan_id !== "string" ||
        typeof d.planned.planned_day_id !== "string" || !Number.isFinite(d.planned.planned_week)))) return null;
  return d;
}

export function writeWorkoutDraft(storage: DraftStorage, userId: string, draft: WorkoutDraft) {
  if (hasWorkoutDraft(draft)) storage.setItem(key(userId), JSON.stringify(draft));
  else clearWorkoutDraft(storage, userId);
}

export function clearWorkoutDraft(storage: DraftStorage, userId: string) {
  storage.removeItem(key(userId));
}
