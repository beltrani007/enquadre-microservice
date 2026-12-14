import { AuthenticateSession } from '../../../src/modules/identity/application/authenticate-session.use-case';
import { DisableTotp } from '../../../src/modules/identity/application/disable-totp.use-case';
import { EnableTotp } from '../../../src/modules/identity/application/enable-totp.use-case';
import { GetProfile } from '../../../src/modules/identity/application/get-profile.use-case';
import { Logout } from '../../../src/modules/identity/application/logout.use-case';
import { RequestMagicLink } from '../../../src/modules/identity/application/request-magic-link.use-case';
import { SetupTotp } from '../../../src/modules/identity/application/setup-totp.use-case';
import { TotpCodeChecker } from '../../../src/modules/identity/application/totp-code-checker';
import { VerifyMagicLink } from '../../../src/modules/identity/application/verify-magic-link.use-case';
import { VerifyTotpLogin } from '../../../src/modules/identity/application/verify-totp-login.use-case';
import { Rfc6238Totp } from '../../../src/modules/identity/infrastructure/rfc6238-totp';
import { InMemoryMailer } from '../../../src/shared/infrastructure/mail/in-memory.mailer';
import { FakeClock } from '../../fakes/fake-clock';
import { FakeCipher, SequentialTokenGenerator } from '../../fakes/fake-crypto';
import {
  InMemoryMagicLinkRepository,
  InMemorySessionRepository,
  InMemoryUserRepository,
  SequentialRecoveryCodes,
} from '../../fakes/identity';

/** The identity use cases wired to in-memory adapters. */
export function identity() {
  const clock = new FakeClock();
  const users = new InMemoryUserRepository();
  const sessions = new InMemorySessionRepository(users);
  const links = new InMemoryMagicLinkRepository();
  const tokens = new SequentialTokenGenerator();
  const mailer = new InMemoryMailer();
  const cipher = new FakeCipher();
  const totp = new Rfc6238Totp();
  const checker = new TotpCodeChecker(users, cipher, totp, tokens, clock);
  return {
    clock,
    users,
    sessions,
    links,
    tokens,
    mailer,
    cipher,
    totp,
    requestMagicLink: new RequestMagicLink(links, tokens, mailer, clock, {
      appUrl: 'https://app.example.test/',
      magicLinksPerHour: 5,
    }),
    verifyMagicLink: new VerifyMagicLink(links, users, sessions, tokens, clock),
    authenticate: new AuthenticateSession(sessions, tokens, clock),
    logout: new Logout(sessions),
    profile: new GetProfile(users),
    setupTotp: new SetupTotp(users, cipher, totp),
    enableTotp: new EnableTotp(users, cipher, totp, new SequentialRecoveryCodes(), tokens, clock),
    verifyTotpLogin: new VerifyTotpLogin(checker, sessions),
    disableTotp: new DisableTotp(checker, users),
  };
}

export type Identity = ReturnType<typeof identity>;
