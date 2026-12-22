import { FAIL_LUA, LIMIT_LUA, OTP_COOLDOWN_SECONDS, SEND_LUA, VERIFY_LUA } from './otp.store.js';
import logger from '../../../utils/logger.js';

/**
 * Development-only resilient Redis adapter.
 * - Whenever real Redis is connected (`status === 'ready'`), all commands execute on real Redis.
 * - When real Redis is unavailable in local development (NODE_ENV !== 'production' && APP_ENV !== 'production'),
 *   falls back to an in-memory TTL store implementing the exact SEND_LUA, VERIFY_LUA, and LIMIT_LUA contracts
 *   so seeded staff and patient two-factor sign-ins work without Docker/Memurai.
 * - NEVER instantiated in production.
 */
export function createDevResilientRedis(realRedis) {
  const store = new Map(); // key -> { value: string, expiresAt: number | null }
  let fallbackWarned = false;

  const isRealReady = () => realRedis && realRedis.status === 'ready';

  const warnFallbackOnce = () => {
    if (!fallbackWarned) {
      fallbackWarned = true;
      logger.warn(
        'Auth Redis unavailable in development mode — using in-memory dev OTP/challenge fallback. Production strictly requires Redis.'
      );
    }
  };

  const getEntry = (key) => {
    const entry = store.get(key);
    if (!entry) return null;
    if (entry.expiresAt !== null && entry.expiresAt <= Date.now()) {
      store.delete(key);
      return null;
    }
    return entry;
  };

  const getVal = (key) => {
    const entry = getEntry(key);
    return entry ? entry.value : null;
  };

  const pttl = (key) => {
    const entry = getEntry(key);
    if (!entry) return -2;
    if (entry.expiresAt === null) return -1;
    return Math.max(0, entry.expiresAt - Date.now());
  };

  const setVal = (key, value, exSeconds = null) => {
    store.set(key, {
      value: String(value),
      expiresAt: exSeconds ? Date.now() + Number(exSeconds) * 1000 : null,
    });
    return 'OK';
  };

  const delKeys = (...keys) => {
    let count = 0;
    for (const key of keys) {
      if (store.delete(key)) count += 1;
    }
    return count;
  };

  const incrKey = (key) => {
    const existing = getEntry(key);
    const next = (existing ? Number(existing.value) || 0 : 0) + 1;
    store.set(key, { value: String(next), expiresAt: existing ? existing.expiresAt : null });
    return next;
  };

  const expireKey = (key, seconds) => {
    const existing = getEntry(key);
    if (!existing) return 0;
    existing.expiresAt = Date.now() + Number(seconds) * 1000;
    return 1;
  };

  const pexpireKey = (key, ms) => {
    const existing = getEntry(key);
    if (!existing) return 0;
    existing.expiresAt = Date.now() + Math.max(0, Number(ms));
    return 1;
  };

  const evalMemory = (script, numKeys, ...rest) => {
    const keys = rest.slice(0, numKeys);
    const argv = rest.slice(numKeys);

    if (script === LIMIT_LUA) {
      for (let i = 0; i < keys.length; i += 1) {
        if ((Number(getVal(keys[i])) || 0) >= Number(argv[i])) return 0;
      }
      for (let i = 0; i < keys.length; i += 1) {
        if (incrKey(keys[i]) === 1) expireKey(keys[i], 3600);
      }
      return 1;
    }

    if (script === FAIL_LUA) {
      for (const key of keys) {
        if (incrKey(key) === 1) expireKey(key, 3600);
      }
      return 1;
    }

    if (script === SEND_LUA) {
      if (getEntry(keys[0])) return ['OTP_LOCKED', pttl(keys[0])];
      if (getEntry(keys[1])) return ['OTP_COOLDOWN', pttl(keys[1])];
      if ((Number(getVal(keys[2])) || 0) >= 5) return ['OTP_RATE_LIMITED', pttl(keys[2])];
      if ((Number(getVal(keys[3])) || 0) >= 20) return ['OTP_RATE_LIMITED', pttl(keys[3])];
      for (let i = 2; i <= 3; i += 1) {
        if (incrKey(keys[i]) === 1) expireKey(keys[i], argv[2]);
      }
      setVal(keys[1], '1', OTP_COOLDOWN_SECONDS);
      setVal(keys[4], argv[0], 300);
      setVal(keys[5], '0', 300);
      setVal(keys[6], argv[1], 300);
      return ['OK', 0];
    }

    if (script === VERIFY_LUA) {
      if (getEntry(keys[0])) return ['OTP_LOCKED', pttl(keys[0])];
      if (getVal(keys[1]) !== String(argv[0]) || getVal(keys[3]) !== String(argv[1])) {
        return ['INVALID', 0];
      }
      if (String(argv[2]) === '1') {
        delKeys(keys[1], keys[2], keys[3]);
        return ['OK', 0];
      }
      const attempts = incrKey(keys[2]);
      pexpireKey(keys[2], pttl(keys[1]));
      if (attempts >= 5) {
        delKeys(keys[1], keys[2], keys[3]);
        setVal(keys[0], '1', 900);
        return ['OTP_LOCKED', 900000];
      }
      return ['INVALID', 0];
    }

    throw new Error('Unsupported Lua script in dev Redis fallback');
  };

  return {
    get status() {
      return 'ready';
    },
    async ping() {
      if (isRealReady()) {
        try {
          return await realRedis.ping();
        } catch {
          // Fall through to dev memory fallback
        }
      }
      warnFallbackOnce();
      return 'PONG';
    },
    async get(key) {
      if (isRealReady()) return realRedis.get(key);
      warnFallbackOnce();
      return getVal(key);
    },
    async mget(...keys) {
      if (isRealReady()) return realRedis.mget(...keys);
      warnFallbackOnce();
      return keys.map((k) => getVal(k));
    },
    async set(key, value, mode, duration) {
      if (isRealReady()) {
        return mode ? realRedis.set(key, value, mode, duration) : realRedis.set(key, value);
      }
      warnFallbackOnce();
      return setVal(key, value, mode === 'EX' ? duration : null);
    },
    async del(...keys) {
      if (isRealReady()) return realRedis.del(...keys);
      warnFallbackOnce();
      return delKeys(...keys);
    },
    async eval(script, numKeys, ...args) {
      if (isRealReady()) return realRedis.eval(script, numKeys, ...args);
      warnFallbackOnce();
      return evalMemory(script, numKeys, ...args);
    },
    disconnect() {
      store.clear();
      return realRedis?.disconnect?.();
    },
  };
}
