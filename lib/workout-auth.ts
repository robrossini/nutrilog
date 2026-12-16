// The workout API validates the Bearer token before performing any writes.
// Only an explicit 401 is safe to retry; never replay ambiguous network/5xx failures.
type Session = { access_token: string; user: { id: string } };
type SessionResult = { data: { session: Session | null }; error: unknown };
type Auth = {
  getSession: () => Promise<SessionResult>;
  refreshSession: () => Promise<SessionResult>;
};

export class WorkoutAuthError extends Error {
  constructor() {
    super("Your session has expired. Sign in again to continue.");
    this.name = "WorkoutAuthError";
  }
}

export async function workoutFetch(
  auth: Auth,
  userId: string,
  request: (token: string) => Promise<Response>,
): Promise<Response> {
  const current = await auth.getSession();
  const session = current.data.session;
  if (current.error || !session || session.user.id !== userId) throw new WorkoutAuthError();

  const response = await request(session.access_token);
  if (response.status !== 401) return response;

  const refreshed = await auth.refreshSession();
  const next = refreshed.data.session;
  if (refreshed.error || !next || next.user.id !== userId) throw new WorkoutAuthError();

  const retry = await request(next.access_token);
  if (retry.status === 401) throw new WorkoutAuthError();
  return retry;
}
