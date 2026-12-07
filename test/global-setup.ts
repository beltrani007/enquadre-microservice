import { execFileSync } from 'node:child_process';
import './setup-env';

/** Applies the Prisma migrations once before the test run. */
export default function setup(): void {
  try {
    execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
      stdio: 'pipe',
      env: process.env,
    });
  } catch (error) {
    const stderr = (error as { stderr?: Buffer }).stderr?.toString() ?? '';
    throw new Error(`Could not apply the migrations before the tests:\n${stderr}`, {
      cause: error,
    });
  }
}
