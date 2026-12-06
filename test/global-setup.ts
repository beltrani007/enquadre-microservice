import { execFileSync } from 'node:child_process';
import './setup-env';

/** Applies the Prisma migrations once before the test run. */
export default function setup(): void {
  execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
    stdio: 'pipe',
    env: process.env,
  });
}
