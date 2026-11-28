import crypto from 'node:crypto';
import { equalHash, hashOtp } from './crypto.js';

// A single Redis primary is required: phone + IP keys must execute in one script.
export const SEND_LUA = `
if redis.call('EXISTS', KEYS[1]) == 1 then return {'OTP_LOCKED', redis.call('PTTL', KEYS[1])} end
if redis.call('EXISTS', KEYS[2]) == 1 then return {'OTP_COOLDOWN', redis.call('PTTL', KEYS[2])} end
if tonumber(redis.call('GET', KEYS[3]) or '0') >= 5 then return {'OTP_RATE_LIMITED', redis.call('PTTL', KEYS[3])} end
if tonumber(redis.call('GET', KEYS[4]) or '0') >= 20 then return {'OTP_RATE_LIMITED', redis.call('PTTL', KEYS[4])} end
for i=3,4 do
  if redis.call('INCR', KEYS[i]) == 1 then redis.call('EXPIRE', KEYS[i], 3600) end
end
redis.call('SET', KEYS[2], '1', 'EX', 30)
redis.call('SET', KEYS[5], ARGV[1], 'EX', 300)
redis.call('SET', KEYS[6], '0', 'EX', 300)
redis.call('SET', KEYS[7], ARGV[2], 'EX', 300)
return {'OK', 0}
`;

// The application compares hashes in constant time. This script conditionally
// consumes THAT exact generation, preventing double use and send/verify races.
// ARGV[3] modes: '1' consume on match, '0' count a failed attempt, '2' confirm a
// match but leave the keys in place so the caller can delete them after a
// database commit (used by family profile claiming).
export const VERIFY_LUA = `
if redis.call('EXISTS', KEYS[1]) == 1 then return {'OTP_LOCKED', redis.call('PTTL', KEYS[1])} end
if redis.call('GET', KEYS[2]) ~= ARGV[1] or redis.call('GET', KEYS[4]) ~= ARGV[2] then return {'INVALID', 0} end
if ARGV[3] == '1' then
  redis.call('DEL', KEYS[2], KEYS[3], KEYS[4])
  return {'OK', 0}
end
if ARGV[3] == '2' then return {'OK', 0} end
local attempts = redis.call('INCR', KEYS[3])
redis.call('PEXPIRE', KEYS[3], redis.call('PTTL', KEYS[2]))
if attempts >= 5 then
  redis.call('DEL', KEYS[2], KEYS[3], KEYS[4])
  redis.call('SET', KEYS[1], '1', 'EX', 900)
  return {'OTP_LOCKED', 900000}
end
return {'INVALID', 0}
`;

export const LIMIT_LUA = `
for i=1,#KEYS do
  if tonumber(redis.call('GET', KEYS[i]) or '0') >= tonumber(ARGV[i]) then return 0 end
end
for i=1,#KEYS do
  if redis.call('INCR', KEYS[i]) == 1 then redis.call('EXPIRE', KEYS[i], 3600) end
end
return 1
`;

export class AuthError extends Error {
  constructor(status, code, message = code, retryAfter) {
    super(message); this.status = status; this.code = code; this.retryAfter = retryAfter;
  }
}

const checked = ([code, ttl]) => {
  if (code === 'OK') return;
  if (code === 'INVALID') throw new AuthError(400, 'OTP_INVALID', 'OTP expired or invalid');
  throw new AuthError(429, code, code, Number(ttl));
};

export class OtpStore {
  constructor(redis, sms, secret) { this.redis = redis; this.sms = sms; this.secret = secret; }
  keys(phone, scope) {
    const prefix = scope === 'patient' ? 'otp' : 'staff:otp';
    return [`otp:lock:${phone}`, `${prefix}:hash:${phone}`, `${prefix}:attempts:${phone}`, `${prefix}:generation:${phone}`];
  }
  async send(phone, ip, scope = 'patient', generation = crypto.randomUUID()) {
    const otp = String(crypto.randomInt(100000, 1000000));
    const [lock, hash, attempts, version] = this.keys(phone, scope);
    checked(await this.redis.eval(SEND_LUA, 7, lock, `otp:cooldown:${phone}`,
      `otp:count:phone:${phone}`, `otp:count:ip:${ip}`, hash, attempts, version,
      hashOtp(phone, otp, this.secret), generation));
    // A failed delivery retains limits and propagates to the error handler.
    await this.sms.sendOtp(phone, otp);
  }
  async verify(phone, otp, scope = 'patient', generation) {
    const keys = this.keys(phone, scope);
    const [stored, version] = await this.redis.mget(keys[1], keys[3]);
    const matches = equalHash(stored, hashOtp(phone, otp, this.secret));
    checked(await this.redis.eval(VERIFY_LUA, 4, ...keys, stored || '',
      generation || version || '', matches ? '1' : '0'));
  }

  /**
   * Verify an OTP WITHOUT deleting it.
   *
   * Used when the code must only be burned after a database transaction commits
   * (D1). A wrong code still increments the attempt counter and locks the phone
   * after five failures, so deferred verification cannot be brute-forced. On
   * success the keys stay valid until `consume()` runs; callers must record the
   * consumed fact in the database before deleting the code.
   */
  async verifyNonConsuming(phone, otp, scope = 'patient', generation) {
    const keys = this.keys(phone, scope);
    const [stored, version] = await this.redis.mget(keys[1], keys[3]);
    const matches = equalHash(stored, hashOtp(phone, otp, this.secret));
    // Mode '2' returns OK for a matching code without removing any key.
    checked(await this.redis.eval(VERIFY_LUA, 4, ...keys, stored || '',
      generation || version || '', matches ? '2' : '0'));
  }

  /**
   * Delete a verified code after the database work is durable.
   *
   * Deleting the generation as well as the hash closes the send/verify race: an
   * OTP issued concurrently with a claim is invalidated too, instead of becoming
   * the next valid code for a now-claimed profile.
   */
  async consume(phone, scope = 'patient') {
    const keys = this.keys(phone, scope);
    await this.redis.del(keys[1], keys[2], keys[3]);
  }
}
