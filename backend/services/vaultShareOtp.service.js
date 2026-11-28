import crypto from "node:crypto";
import Redis from "ioredis";
import { SmsAdapter } from "../src/modules/auth/sms.adapter.js";
import { canonicalPhone } from "../src/modules/auth/phone.js";

const OTP_TTL_SECONDS = 300;
const OTP_COOLDOWN_SECONDS = 30;
const MAX_ATTEMPTS = 5;
const LOCK_SECONDS = 900;

const redis = new Redis(process.env.REDIS_URL, {
  enableOfflineQueue: false,
  maxRetriesPerRequest: 1,
  connectTimeout: 3000,
  commandTimeout: 3000,
});

const sms = new SmsAdapter(process.env);

const getKey = (shareLinkId, phone) => {
  const phoneHash = crypto.createHash("sha256").update(phone).digest("hex");

  return `vault:share:otp:${shareLinkId}:${phoneHash}`;
};

const hashOtp = (shareLinkId, phone, otp) =>
  crypto
    .createHmac("sha256", process.env.OTP_SECRET)
    .update(`${shareLinkId}:${phone}:${otp}`)
    .digest("hex");

const safeCompare = (stored, candidate) => {
  if (!stored || !/^[a-f0-9]{64}$/.test(stored)) return false;

  return crypto.timingSafeEqual(
    Buffer.from(stored, "hex"),
    Buffer.from(candidate, "hex"),
  );
};

export const sendShareOtp = async (shareLinkId, rawPhone) => {
  const phone = canonicalPhone(rawPhone);

  if (!process.env.OTP_SECRET) {
    throw new Error("OTP_SECRET is not configured");
  }

  const key = getKey(shareLinkId, phone);
  const lockKey = `${key}:lock`;
  const cooldownKey = `${key}:cooldown`;
  const attemptsKey = `${key}:attempts`;

  if (await redis.exists(lockKey)) {
    const error = new Error(
      "Too many incorrect OTP attempts. Try again later.",
    );
    error.status = 429;
    throw error;
  }

  const cooldown = await redis.set(
    cooldownKey,
    "1",
    "EX",
    OTP_COOLDOWN_SECONDS,
    "NX",
  );

  if (!cooldown) {
    const error = new Error("Please wait before requesting another OTP.");
    error.status = 429;
    throw error;
  }

  const otp = String(crypto.randomInt(100000, 1000000));
  const otpHash = hashOtp(shareLinkId, phone, otp);

  await redis
    .multi()
    .set(key, otpHash, "EX", OTP_TTL_SECONDS)
    .set(attemptsKey, "0", "EX", OTP_TTL_SECONDS)
    .exec();

  try {
    await sms.sendOtp(phone, otp);
  } catch (error) {
    await redis.del(key, attemptsKey);
    throw error;
  }

  return { phone, expiresIn: OTP_TTL_SECONDS };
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

  if (await redis.exists(lockKey)) {
    const error = new Error(
      "Too many incorrect OTP attempts. Try again later.",
    );
    error.status = 429;
    throw error;
  }

  const storedHash = await redis.get(key);

  if (!storedHash) {
    const error = new Error("OTP expired or not requested.");
    error.status = 400;
    throw error;
  }

  const candidateHash = hashOtp(shareLinkId, phone, otp);

  if (!safeCompare(storedHash, candidateHash)) {
    const attempts = await redis.incr(attemptsKey);

    if (attempts === 1) {
      await redis.expire(attemptsKey, OTP_TTL_SECONDS);
    }

    if (attempts >= MAX_ATTEMPTS) {
      await redis.del(key, attemptsKey);
      await redis.set(lockKey, "1", "EX", LOCK_SECONDS);
    }

    const error = new Error("OTP is incorrect.");
    error.status = attempts >= MAX_ATTEMPTS ? 429 : 400;
    throw error;
  }

  await redis.del(key, attemptsKey);

  return { phone, verified: true };
};
