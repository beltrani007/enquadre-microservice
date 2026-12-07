import { describe, expect, it } from 'vitest';
import type { AuthContext } from '../../../src/shared/application/auth-context';
import { DomainError } from '../../../src/shared/domain/domain-error';
import { generateTotp } from '../../../src/modules/identity/infrastructure/rfc6238-totp';
import { identity, type Identity } from './setup';

const STEP = 30_000;

async function enabled() {
  const id = identity();
  const user = await id.users.findOrCreate('ana@example.test');
  const { secret, otpauthUrl } = await id.setupTotp.execute(user.id);
  const { recoveryCodes } = await id.enableTotp.execute(
    user.id,
    generateTotp(secret, id.clock.now()),
  );
  id.clock.advance(STEP);
  return { id, userId: user.id, secret, otpauthUrl, recoveryCodes };
}

/** A login waiting for the TOTP code. */
async function pendingLogin(id: Identity): Promise<AuthContext> {
  await id.requestMagicLink.execute('ana@example.test');
  // The fake generator hashes token-N as hash(token-N).
  const token = /^hash\((.+)\)$/.exec(id.links.links.at(-1)!.tokenHash)![1]!;
  const session = await id.verifyMagicLink.execute(token);
  return (await id.authenticate.execute(session.token))!.auth;
}

describe('SetupTotp and EnableTotp', () => {
  it('stores the secret encrypted and returns the otpauth URL', async () => {
    const id = identity();
    const user = await id.users.findOrCreate('ana@example.test');

    const { secret, otpauthUrl } = await id.setupTotp.execute(user.id);

    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(otpauthUrl).toContain('otpauth://totp/PSIEnquadre:ana%40example.test?secret=');
    const stored = (await id.users.findById(user.id))?.totpSecretEncrypted;
    expect(id.cipher.decrypt(stored!, 'user.totp_secret')).toBe(secret);
  });

  it('enables TOTP with a valid code and returns 10 recovery codes, stored as hashes', async () => {
    const { id, userId, recoveryCodes } = await enabled();

    expect(recoveryCodes).toHaveLength(10);
    const user = await id.users.findById(userId);
    expect(user?.totpEnabledAt).not.toBeNull();
    expect(user?.recoveryCodeHashes).toEqual(
      recoveryCodes.map((c) => id.tokens.hash(c.replace('-', ''))),
    );
  });

  it('refuses a wrong code, a second setup and enabling before the setup', async () => {
    const id = identity();
    const user = await id.users.findOrCreate('ana@example.test');
    await expect(id.enableTotp.execute(user.id, '000000')).rejects.toEqual(
      new DomainError('conflict', 'totp_setup_not_started'),
    );
    await id.setupTotp.execute(user.id);
    await expect(id.enableTotp.execute(user.id, 'abcdef')).rejects.toEqual(
      new DomainError('invalid', 'invalid_totp_code'),
    );

    const { id: other, userId } = await enabled();
    await expect(other.setupTotp.execute(userId)).rejects.toEqual(
      new DomainError('conflict', 'totp_already_enabled'),
    );
  });
});

describe('VerifyTotpLogin', () => {
  it('completes a pending login with a valid code, once', async () => {
    const { id, secret } = await enabled();
    const auth = await pendingLogin(id);
    const code = generateTotp(secret, id.clock.now());

    await id.verifyTotpLogin.execute(auth, code);

    const session = [...id.sessions.sessions.values()][0];
    expect(session?.mfaPending).toBe(false);
    await expect(id.verifyTotpLogin.execute({ ...auth, mfaPending: true }, code)).rejects.toEqual(
      new DomainError('unauthorized', 'invalid_totp_code'),
    );
  });

  it('accepts each recovery code once, in any case and without the dash', async () => {
    const { id, recoveryCodes } = await enabled();
    const code = recoveryCodes[0]!.replace('-', '').toLowerCase();

    await id.verifyTotpLogin.execute(await pendingLogin(id), code);
    await expect(id.verifyTotpLogin.execute(await pendingLogin(id), code)).rejects.toEqual(
      new DomainError('unauthorized', 'invalid_totp_code'),
    );
  });

  it('ends the pending session after 5 wrong codes', async () => {
    const { id } = await enabled();
    const auth = await pendingLogin(id);

    for (let i = 0; i < 5; i++) {
      await expect(id.verifyTotpLogin.execute(auth, '000000')).rejects.toBeInstanceOf(DomainError);
    }
    expect(id.sessions.sessions.has(auth.sessionId)).toBe(false);
  });

  it('refuses a session that is not waiting for a code', async () => {
    const { id } = await enabled();
    const auth = await pendingLogin(id);

    await expect(
      id.verifyTotpLogin.execute({ ...auth, mfaPending: false }, '000000'),
    ).rejects.toEqual(new DomainError('conflict', 'mfa_not_pending'));
  });
});

describe('DisableTotp', () => {
  it('needs a valid code and then clears every TOTP field', async () => {
    const { id, userId, secret } = await enabled();
    await expect(id.disableTotp.execute(userId, '000000')).rejects.toEqual(
      new DomainError('invalid', 'invalid_totp_code'),
    );

    await id.disableTotp.execute(userId, generateTotp(secret, id.clock.now()));

    expect(await id.users.findById(userId)).toMatchObject({
      totpSecretEncrypted: null,
      totpEnabledAt: null,
      recoveryCodeHashes: [],
    });
  });
});
