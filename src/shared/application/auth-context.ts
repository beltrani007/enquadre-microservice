/** The session and user behind a request. */
export interface AuthContext {
  sessionId: string;
  userId: string;
  email: string;
  /** True while a user with TOTP has not entered the code yet. */
  mfaPending: boolean;
  /** When the session was opened with a magic link. */
  authenticatedAt: Date;
}
