import { describe, expect, it } from 'vitest';
import { DeleteAccount } from '../../../src/modules/identity/application/delete-account.use-case';
import { TotpCodeChecker } from '../../../src/modules/identity/application/totp-code-checker';
import { generateTotp } from '../../../src/modules/identity/infrastructure/rfc6238-totp';
import type { AuthContext } from '../../../src/shared/application/auth-context';
import { identity, type Identity } from './setup';

const MINUTE = 60_000;

function deleter(id: Identity) {
  const checker = new TotpCodeChecker(id.users, id.cipher, id.totp, id.tokens, id.clock);
  return new DeleteAccount(id.users, checker, id.clock);
}

/** Logs in with a magic link and returns the session's context. */
async function loggedIn(id: Identity): Promise<AuthContext> {
  await id.requestMagicLink.execute('ana@example.test');
  const token = /^hash\((.+)\)$/.exec(id.links.links.at(-1)!.tokenHash)![1]!;
  const session = await id.verifyMagicLink.execute(token);
  return (await id.authenticate.execute(session.token))!.auth;
}

async function withTotp(id: Identity, userId: string) {
  const { secret } = await id.setupTotp.execute(userId);
  await id.enableTotp.execute(userId, generateTotp(secret, id.clock.now()));
  id.clock.advance(30_000);
  return secret;
}

describe('DeleteAccount (PRD RNF-03)', () => {
  it('deletes the account right after a magic link login', async () => {
    const id = identity();
    const auth = await loggedIn(id);
    id.clock.advance(15 * MINUTE);

    await deleter(id).execute(auth);

    expect(await id.users.findById(auth.userId)).toBeNull();
  });

  it('asks to log in again once the login is older than 15 minutes', async () => {
    const id = identity();
    const auth = await loggedIn(id);
    id.clock.advance(15 * MINUTE + 1);

    await expect(deleter(id).execute(auth)).rejects.toMatchObject({
      kind: 'forbidden',
      code: 'reauthentication_required',
      details: { methods: ['magic_link'], maxLoginAgeMinutes: 15 },
    });
    expect(await id.users.findById(auth.userId)).not.toBeNull();
  });

  it('accepts a TOTP code instead of a recent login', async () => {
    const id = identity();
    const auth = await loggedIn(id);
    const secret = await withTotp(id, auth.userId);
    id.clock.advance(60 * MINUTE);

    await expect(deleter(id).execute(auth)).rejects.toMatchObject({
      details: { methods: ['totp', 'magic_link'] },
    });
    await deleter(id).execute(auth, generateTotp(secret, id.clock.now()));

    expect(await id.users.findById(auth.userId)).toBeNull();
  });

  it('refuses a wrong code, even right after the login', async () => {
    const id = identity();
    const auth = await loggedIn(id);
    await withTotp(id, auth.userId);

    await expect(deleter(id).execute(auth, '000000')).rejects.toMatchObject({
      kind: 'forbidden',
      code: 'invalid_code',
    });
    expect(await id.users.findById(auth.userId)).not.toBeNull();
  });
});
