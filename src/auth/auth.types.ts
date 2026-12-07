import type { Request } from 'express';

export interface AuthContext {
  sessionId: string;
  userId: string;
  email: string;
  mfaPending: boolean;
}

export interface AuthenticatedRequest extends Request {
  auth?: AuthContext;
}
