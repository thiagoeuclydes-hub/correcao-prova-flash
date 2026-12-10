import crypto from 'crypto';

interface StoredCredential {
  username: string;
  salt: string;
  hash: string;
}

interface GlobalAuthStore {
  sessionSecret?: string;
  claimedCredential?: StoredCredential | null;
  failedAttempts?: Map<string, { count: number; resetAt: number }>;
}

const globalStore = globalThis as unknown as { __provaFlashAuth?: GlobalAuthStore };
if (!globalStore.__provaFlashAuth) {
  globalStore.__provaFlashAuth = {
    claimedCredential: null,
    failedAttempts: new Map(),
  };
}
const store = globalStore.__provaFlashAuth;

function getSessionSecret(): string {
  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret) return envSecret;
  if (!store.sessionSecret) {
    store.sessionSecret = crypto.randomBytes(32).toString('hex');
  }
  return store.sessionSecret;
}

function sha256Buffer(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

function safeEqualStrings(a: string, b: string): boolean {
  return crypto.timingSafeEqual(sha256Buffer(a), sha256Buffer(b));
}

function getEnvCredentials(): { username: string; password: string } | null {
  const envPassword = process.env.ADMIN_PASSWORD?.trim();
  if (!envPassword) return null;
  const envUsername = process.env.ADMIN_USERNAME?.trim() || 'professor';
  return { username: envUsername, password: envPassword };
}

export function getAuthStatus(): { mode: 'env' | 'claimed' | 'unclaimed' } {
  if (getEnvCredentials()) {
    return { mode: 'env' };
  }
  if (store.claimedCredential) {
    return { mode: 'claimed' };
  }
  return { mode: 'unclaimed' };
}

export function claimFirstAdmin(usernameRaw: string, passwordRaw: string): {
  ok: boolean;
  token?: string;
  username?: string;
  error?: string;
  status?: number;
} {
  if (getEnvCredentials() || store.claimedCredential) {
    return {
      ok: false,
      status: 403,
      error: 'O acesso inicial já foi configurado. Faça login com seu usuário e senha.',
    };
  }

  const username = usernameRaw.trim();
  const password = passwordRaw;

  if (username.length < 2 || username.length > 64) {
    return {
      ok: false,
      status: 400,
      error: 'O usuário deve ter entre 2 e 64 caracteres.',
    };
  }

  if (password.length < 4 || password.length > 128) {
    return {
      ok: false,
      status: 400,
      error: 'A senha deve ter entre 4 e 128 caracteres.',
    };
  }

  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');

  store.claimedCredential = { username, salt, hash };
  const token = createSessionToken(username);

  return { ok: true, token, username };
}

export function verifyLogin(
  usernameRaw: string,
  passwordRaw: string,
  clientIp = 'unknown'
): {
  ok: boolean;
  token?: string;
  username?: string;
  error?: string;
  status?: number;
} {
  const attemptsMap = store.failedAttempts!;
  const now = Date.now();
  const record = attemptsMap.get(clientIp);
  if (record && record.resetAt > now && record.count >= 10) {
    return {
      ok: false,
      status: 429,
      error: 'Muitas tentativas incorretas. Aguarde alguns minutos.',
    };
  }

  const username = usernameRaw.trim();
  const password = passwordRaw;

  const envCreds = getEnvCredentials();
  if (envCreds) {
    const userOk = safeEqualStrings(username.toLowerCase(), envCreds.username.toLowerCase());
    const passOk = safeEqualStrings(password, envCreds.password);
    if (userOk && passOk) {
      attemptsMap.delete(clientIp);
      return {
        ok: true,
        token: createSessionToken(envCreds.username),
        username: envCreds.username,
      };
    }
  } else if (store.claimedCredential) {
    const userOk = safeEqualStrings(
      username.toLowerCase(),
      store.claimedCredential.username.toLowerCase()
    );
    const derived = crypto.scryptSync(password, store.claimedCredential.salt, 64);
    const expected = Buffer.from(store.claimedCredential.hash, 'hex');
    const passOk =
      derived.length === expected.length && crypto.timingSafeEqual(derived, expected);

    if (userOk && passOk) {
      attemptsMap.delete(clientIp);
      return {
        ok: true,
        token: createSessionToken(store.claimedCredential.username),
        username: store.claimedCredential.username,
      };
    }
  } else {
    return {
      ok: false,
      status: 400,
      error: 'Configure o usuário e a senha de primeiro acesso antes de entrar.',
    };
  }

  const nextCount = record && record.resetAt > now ? record.count + 1 : 1;
  attemptsMap.set(clientIp, { count: nextCount, resetAt: now + 5 * 60 * 1000 });

  return {
    ok: false,
    status: 401,
    error: 'Usuário ou senha incorretos.',
  };
}

export function createSessionToken(username: string): string {
  const payload = {
    sub: username,
    exp: Date.now() + 12 * 60 * 60 * 1000,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

export function verifySessionHeader(authHeader?: string): { valid: boolean; username?: string } {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { valid: false };
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const parts = token.split('.');
  if (parts.length !== 2) return { valid: false };

  const [payloadB64, sigB64] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payloadB64)
    .digest('base64url');

  const sigBuf = Buffer.from(sigB64, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { valid: false };
  }

  try {
    const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      sub?: string;
      exp?: number;
    };
    if (!decoded.sub || typeof decoded.exp !== 'number' || decoded.exp <= Date.now()) {
      return { valid: false };
    }
    return { valid: true, username: decoded.sub };
  } catch {
    return { valid: false };
  }
}
