import crypto from "node:crypto";
import Redis from "ioredis";
import { SmsAdapter } from "../src/modules/auth/sms.adapter.js";
import { canonicalPhone } from "../src/modules/auth/phone.js";
import logger from "../utils/logger.js";

const OTP_TTL_SECONDS = 300;
const OTP_COOLDOWN_SECONDS = 30;
const MAX_ATTEMPTS = 5;
const LOCK_SECONDS = 900;

let redis = null;
let redisAvailable = false;

if (process.env.REDIS_URL) {
  redis = new Redis(process.env.REDIS_URL, {
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
    connectTimeout: 2000,
    commandTimeout: 2000,
    lazyConnect: true,
  });
  redis.on("ready", () => {
    redisAvailable = true;
  });
  redis.on("error", () => {
    redisAvailable = false;
  });
  redis.connect().catch(() => {
    redisAvailable = false;
  });
}

// Local dev/test in-memory TTL store fallback when Redis is not running
const memStore = new Map();
const memGet = (k) => {
  const entry = memStore.get(k);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    memStore.delete(k);
    return null;
  }
  return entry.value;
};
const memSet = (k, value, ttlSec, nx = false) => {
  if (nx && memGet(k) !== null) return null;
  memStore.set(k, { value: String(value), expiresAt: Date.now() + ttlSec * 1000 });
  return "OK";
};
const memDel = (...keys) => {
  keys.forEach((k) => memStore.delete(k));
};
const memIncr = (k, ttlSec) => {
  const existing = memGet(k);
  const next = (Number(existing) || 0) + 1;
  const entry = memStore.get(k);
  memStore.set(k, {
    value: String(next),
    expiresAt: entry ? entry.expiresAt : Date.now() + ttlSec * 1000,
  });
  return next;
};

const kv = {
  async exists(k) {
    if (redis && redisAvailable) return (await redis.exists(k)) > 0;
    return memGet(k) !== null;
  },
  async get(k) {
    if (redis && redisAvailable) return redis.get(k);
    return memGet(k);
  },
  async set(k, val, ttlSec, nx = false) {
    if (redis && redisAvailable) {
      return nx
        ? redis.set(k, String(val), "EX", ttlSec, "NX")
        : redis.set(k, String(val), "EX", ttlSec);
    }
    return memSet(k, val, ttlSec, nx);
  },
  async del(...keys) {
    if (redis && redisAvailable) return redis.del(...keys);
    return memDel(...keys);
  },
  async incr(k, ttlSec) {
    if (redis && redisAvailable) {
      const val = await redis.incr(k);
      if (val === 1) await redis.expire(k, ttlSec);
      return val;
    }
    return memIncr(k, ttlSec);
  },
};

const sms = new SmsAdapter(process.env);

const getOtpSecret = () =>
  process.env.OTP_SECRET ||
  (process.env.NODE_ENV !== "production"
    ? process.env.JWT_SECRET || "oeja-local-dev-otp-secret"
    : "");

const getKey = (shareLinkId, phone) => {
  const phoneHash = crypto.createHash("sha256").update(phone).digest("hex");
  return `vault:share:otp:${shareLinkId}:${phoneHash}`;
};

const hashOtp = (shareLinkId, phone, otp) =>
  crypto
    .createHmac("sha256", getOtpSecret())
    .update(`${shareLinkId}:${phone}:${otp}`)
    .digest("hex");

const safeCompare = (stored, candidate) => {
  if (!stored || !/^[a-f0-9]{64}$/.test(stored)) return false;
  return crypto.timingSafeEqual(
    Buffer.from(stored, "hex"),
    Buffer.from(candidate, "hex"),
  );
};

export const hashCanonicalPhone = (rawPhone) => {
  const phone = canonicalPhone(rawPhone);
  return {
    phone,
    phoneHash: crypto.createHash("sha256").update(phone).digest("hex"),
  };
};

export const sendShareOtp = async (shareLinkId, rawPhone) => {
  const phone = canonicalPhone(rawPhone);

  if (!getOtpSecret()) {
    throw new Error("OTP_SECRET is not configured");
  }

  const key = getKey(shareLinkId, phone);
  const lockKey = `${key}:lock`;
  const cooldownKey = `${key}:cooldown`;
  const attemptsKey = `${key}:attempts`;

  if (await kv.exists(lockKey)) {
    const error = new Error(
      "Too many incorrect OTP attempts. Try again later.",
    );
    error.status = 429;
    throw error;
  }

  const cooldown = await kv.set(cooldownKey, "1", OTP_COOLDOWN_SECONDS, true);
  if (!cooldown) {
    const error = new Error("Please wait before requesting another OTP.");
    error.status = 429;
    throw error;
  }

  const otp = String(crypto.randomInt(100000, 1000000));
  const otpHash = hashOtp(shareLinkId, phone, otp);

  await kv.set(key, otpHash, OTP_TTL_SECONDS);
  await kv.set(attemptsKey, "0", OTP_TTL_SECONDS);

  try {
    await sms.sendOtp(phone, otp);
  } catch (error) {
    if (process.env.NODE_ENV === "production") {
      await kv.del(key, attemptsKey);
      throw error;
    }
    logger.info("Vault Share OTP generated in local dev mode", {
      shareLinkId,
      otpHint: "Check local terminal output",
    });
    // eslint-disable-next-line no-console
    console.log(`[OEJA VAULT SHARE DEV OTP] shareLink=${shareLinkId} phone=****${phone.slice(-4)} otp=${otp}`);
  }

  return {
    phone,
    expiresIn: OTP_TTL_SECONDS,
    ...(process.env.NODE_ENV !== "production" && process.env.VAULT_EXPOSE_DEV_OTP !== "false"
      ? { devOtp: otp }
      : {}),
  };
};

export const verifyShareOtp = async (shareLinkId, rawPhone, otp) => {
  const phone = canonicalPhone(rawPhone);

  if (typeof otp !== "string" || !/^\d{6}$/.test(otp)) {
    const error = new Error("Enter a valid six-digit OTP.");
    error.status = 400;
    throw error;
  }

  const key = getKey(shareLinkId, phone);
  const lockKey = `${key}:lock`;
  const attemptsKey = `${key}:attempts`;

  if (await kv.exists(lockKey)) {
    const error = new Error(
      "Too many incorrect OTP attempts. Try again later.",
    );
    error.status = 429;
    throw error;
  }

  const storedHash = await kv.get(key);
  if (!storedHash) {
    const error = new Error("OTP expired or not requested.");
    error.status = 400;
    throw error;
  }

  const candidateHash = hashOtp(shareLinkId, phone, otp);
  if (!safeCompare(storedHash, candidateHash)) {
    const attempts = await kv.incr(attemptsKey, OTP_TTL_SECONDS);

    if (attempts >= MAX_ATTEMPTS) {
      await kv.del(key, attemptsKey);
      await kv.set(lockKey, "1", LOCK_SECONDS);
    }

    const error = new Error("OTP is incorrect.");
    error.status = attempts >= MAX_ATTEMPTS ? 429 : 400;
    throw error;
  }

  await kv.del(key, attemptsKey);

  return { phone, verified: true };
};
