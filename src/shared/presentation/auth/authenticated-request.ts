import type { Request } from 'express';
import type { AuthContext } from '../../application/auth-context';

export interface AuthenticatedRequest extends Request {
  auth?: AuthContext;
}
