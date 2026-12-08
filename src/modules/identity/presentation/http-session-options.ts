export const HTTP_SESSION_OPTIONS = Symbol('HTTP_SESSION_OPTIONS');

export interface HttpSessionOptions {
  /** Cookie with the Secure flag (production). */
  secureCookie: boolean;
  /** Accept `Authorization: Bearer` besides the cookie (outside production). */
  allowBearer: boolean;
}
