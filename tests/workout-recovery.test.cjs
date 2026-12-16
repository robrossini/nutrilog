const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const vm = require("node:vm");
function load(path) {
  const code = ts.transpileModule(fs.readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }
  }).outputText;
  const context = { exports: {}, Response };
  vm.runInNewContext(code, context, { filename: path });
  return context.exports;
}
const { workoutFetch, WorkoutAuthError } = load("lib/workout-auth.ts");
const { readWorkoutDraft, writeWorkoutDraft, clearWorkoutDraft } = load("lib/workout-draft.ts");
const session = (token, id = "rob") => ({ data: { session: { access_token: token, user: { id } } }, error: null });
const noSession = { data: { session: null }, error: null };

test("save uses current token rather than the token from page mount", async () => {
  const calls = [];
  const result = await workoutFetch({
    getSession: async () => session("current"), refreshSession: async () => assert.fail("unnecessary refresh")
  }, "rob", async token => { calls.push(token); return new Response(null, { status: 201 }); });
  assert.deepEqual(calls, ["current"]);
  assert.equal(result.status, 201);
});

test("401 refreshes and retries exactly once", async () => {
  const calls = [];
  const result = await workoutFetch({
    getSession: async () => session("old"), refreshSession: async () => session("new")
  }, "rob", async token => { calls.push(token); return new Response(null, { status: token === "old" ? 401 : 201 }); });
  assert.deepEqual(calls, ["old", "new"]);
  assert.equal(result.status, 201);
});

test("failed refresh or account change never submits under another account", async () => {
  for (const refreshed of [noSession, session("new", "other")]) {
    let calls = 0;
    await assert.rejects(workoutFetch({
      getSession: async () => session("old"), refreshSession: async () => refreshed
    }, "rob", async () => { calls++; return new Response(null, { status: 401 }); }), WorkoutAuthError);
    assert.equal(calls, 1);
  }
  await assert.rejects(workoutFetch({
    getSession: async () => session("new", "other"), refreshSession: async () => assert.fail()
  }, "rob", async () => assert.fail("wrong account")), WorkoutAuthError);
});

test("second 401 stops and requests login", async () => {
  let calls = 0;
  await assert.rejects(workoutFetch({
    getSession: async () => session("old"), refreshSession: async () => session("new")
  }, "rob", async () => { calls++; return new Response(null, { status: 401 }); }), WorkoutAuthError);
  assert.equal(calls, 2);
});

test("network and server errors do not automatically replay a workout", async () => {
  const auth = { getSession: async () => session("current"), refreshSession: async () => assert.fail("no replay") };
  const result = await workoutFetch(auth, "rob", async () => new Response(null, { status: 500 }));
  assert.equal(result.status, 500);
  await assert.rejects(workoutFetch(auth, "rob", async () => { throw new Error("network"); }), /network/);
});

test("draft round-trips all workout fields, remains account scoped and clears after save", () => {
  const data = new Map();
  const storage = {
    getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: k => data.delete(k)
  };
  const draft = {
    type: "strength", title: "Gym A", performedAt: "2026-12-16", notes: "Notes", distance: "", minutes: "", effort: "",
    sets: [{ exercise_name: "Row", exercise_order: 0, set_number: 1, weight_kg: 38, reps: 10, rir: null }],
    planned: { training_plan_id: "plan", planned_day_id: "gym-a", planned_week: 2 },
    suggestions: { 0: { weight_kg: 38, next_weight_kg: 40.5, increased: true, message: "Suggestion" } },
    planTargets: { 0: { id: "row", name: "Row", target_sets: 2, rep_min: 8, rep_max: 10, starting_weight_kg: 38 } },
    runTargetMinutes: null
  };
  writeWorkoutDraft(storage, "rob", draft);
  assert.equal(JSON.stringify(readWorkoutDraft(storage, "rob")), JSON.stringify(draft));
  assert.equal(readWorkoutDraft(storage, "other"), null);
  clearWorkoutDraft(storage, "rob");
  assert.equal(readWorkoutDraft(storage, "rob"), null);
});
