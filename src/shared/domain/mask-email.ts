/** `ana.paula@example.test` → `an***@example.test`: enough to tell inboxes apart in a log. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  if (at < 1) return '***';
  return `${email.slice(0, Math.min(2, at))}***${email.slice(at)}`;
}
