import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import Redis from 'ioredis';
import User from '../../../../models/User.js';
import Patient from '../../../../models/Patient.js';
import { RefreshToken } from '../models.js';
import AuditLog from '../../../../models/AuditLog.js';
import { OtpStore, VERIFY_LUA } from '../otp.store.js';
import { SessionService } from '../session.service.js';
import { initializeAuthDatabase } from '../index.js';
import { sha256, STAFF_ROLES } from '../crypto.js';

const enabled = process.env.AUTH_TEST_MONGO_URI && process.env.AUTH_TEST_REDIS_URL;

test('real Redis atomic operations and MongoDB transaction races', { skip: !enabled, timeout: 120_000 }, async t => {
    const suffix = crypto.randomBytes(8).toString('hex');
    const dbName = `oeja_auth_test_${suffix}`;
    const prefix = `auth-test:${suffix}:`;
    process.env.JWT_ACCESS_SECRET = 'integration-test-only-secret';
    await mongoose.connect(process.env.AUTH_TEST_MONGO_URI, { dbName, serverSelectionTimeoutMS: 5000 });
    const redis = new Redis(process.env.AUTH_TEST_REDIS_URL, { keyPrefix: prefix, lazyConnect: true, maxRetriesPerRequest: 1 });
    t.after(async () => {
        // Only the generated database and generated Redis namespace are removed.
        if (mongoose.connection.name !== dbName || !/^oeja_auth_test_[a-f0-9]{16}$/.test(dbName)) throw new Error('Unsafe test cleanup');
        await mongoose.connection.dropDatabase();
        await mongoose.disconnect();
        if (redis.status !== 'ready') { redis.disconnect(); return; }
        const cleanup = redis.duplicate({ keyPrefix: '', lazyConnect: true });
        await cleanup.connect();
        try {
            let cursor = '0';
            do {
                const [next, keys] = await cleanup.scan(cursor, 'MATCH', `${prefix}*`, 'COUNT', 100);
                if (keys.some(key => !key.startsWith(prefix))) throw new Error('Unsafe Redis cleanup');
                if (keys.length) await cleanup.del(...keys);
                cursor = next;
            } while (cursor !== '0');
        } finally { cleanup.disconnect(); redis.disconnect(); }
    });
    await redis.connect();
    await initializeAuthDatabase();
    const sent = new Map();
    const otp = new OtpStore(redis, { sendOtp: async (phone, value) => sent.set(phone, value) }, 'test-otp-secret');
    const sessions = new SessionService();
    const device = { userAgent: 'integration test', ip: '127.0.0.1' };

    await t.test('one OTP can be consumed only once under concurrent verification', async () => {
        const phone = '+919000000001';
        await otp.send(phone, 'ip-one');
        const results = await Promise.allSettled(Array.from({ length: 10 }, () => otp.verify(phone, sent.get(phone))));
        assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
        assert.equal(await redis.get(`otp:hash:${phone}`), null);
    });

    await t.test('five failed guesses atomically lock all later verification and sends', async () => {
        const phone = '+919000000002';
        await otp.send(phone, 'ip-two');
        const results = await Promise.allSettled(Array.from({ length: 5 }, () => otp.verify(phone, '000000')));
        assert.equal(results.filter(result => result.reason?.code === 'OTP_LOCKED').length, 1);
        assert.equal(await redis.get(`otp:hash:${phone}`), null);
        assert.ok(await redis.pttl(`otp:lock:${phone}`) > 890_000);
        await assert.rejects(otp.verify(phone, sent.get(phone)), error => error.code === 'OTP_LOCKED');
        await assert.rejects(otp.send(phone, 'ip-two'), error => error.code === 'OTP_LOCKED');
    });

    await t.test('a stale verifier cannot consume a newer OTP generation', async () => {
        const phone = '+919000000003';
        await otp.send(phone, 'ip-three');
        const keys = otp.keys(phone, 'patient');
        const [oldHash, oldVersion] = await redis.mget(keys[1], keys[3]);
        await redis.del(`otp:cooldown:${phone}`);
        await otp.send(phone, 'ip-three');
        assert.deepEqual(await redis.eval(VERIFY_LUA, 4, ...keys, oldHash, oldVersion, '1'), ['INVALID', 0]);
        await otp.verify(phone, sent.get(phone));
    });

    await t.test('cooldown, phone limits and IP limits are enforced atomically', async () => {
        const phone = '+919000000004';
        await otp.send(phone, 'ip-four');
        await assert.rejects(otp.send(phone, 'ip-four'), error => error.code === 'OTP_COOLDOWN');
        for (let i = 1; i < 5; i++) { await redis.del(`otp:cooldown:${phone}`); await otp.send(phone, 'ip-four'); }
        await redis.del(`otp:cooldown:${phone}`);
        await assert.rejects(otp.send(phone, 'ip-four'), error => error.code === 'OTP_RATE_LIMITED');
        assert.ok(await redis.ttl(`otp:count:phone:${phone}`) > 3500);
        const results = await Promise.allSettled(Array.from({ length: 25 }, (_, i) => otp.send(`+91800000${String(i).padStart(4, '0')}`, 'shared-ip')));
        assert.equal(results.filter(result => result.status === 'fulfilled').length, 20);
        assert.equal(await redis.get('otp:count:ip:shared-ip'), '20');
    });

    await t.test('staff and patient OTPs are separate and challenge-bound', async () => {
        const phone = '+919000000005';
        await otp.send(phone, 'ip-five', 'staff', 'challenge-one');
        await assert.rejects(otp.verify(phone, sent.get(phone)), /OTP expired or invalid/);
        await assert.rejects(otp.verify(phone, sent.get(phone), 'staff', 'challenge-two'), /OTP expired or invalid/);
        await otp.verify(phone, sent.get(phone), 'staff', 'challenge-one');
    });

    await t.test('concurrent provisioning creates one patient and caps active devices at five', async () => {
        const phone = '+919000000006';
        const results = await Promise.all(Array.from({ length: 7 }, () => sessions.patient(phone, device)));
        const userId = results[0].user._id;
        assert.equal(await User.countDocuments({ phone }), 1);
        assert.equal(await Patient.countDocuments({ user: userId }), 1);
        assert.equal(await RefreshToken.countDocuments({ userId, state: 'active' }), 5);
        assert.equal(await RefreshToken.countDocuments({ userId, state: 'revoked' }), 2);
        for (const token of await RefreshToken.find({ userId }).lean()) {
            assert.match(token.tokenHash, /^[a-f0-9]{64}$/);
            assert.ok(!results.some(result => result.refreshToken === token.tokenHash));
        }
        const active = await RefreshToken.findOne({ userId, state: 'active' });
        const original = results.find(result => sha256(result.refreshToken) === active.tokenHash);
        const rotated = await sessions.refresh(original.refreshToken);
        assert.notEqual(rotated.refreshToken, original.refreshToken);
        const next = await RefreshToken.findOne({ tokenHash: sha256(rotated.refreshToken) });
        assert.equal(next.familyId, active.familyId);
        assert.equal(next.expiresAt.getTime(), active.expiresAt.getTime());
        await assert.rejects(sessions.refresh(original.refreshToken), error => error.code === 'TOKEN_REUSED');
        assert.equal(await RefreshToken.countDocuments({ userId, state: 'active' }), 0);
        assert.equal(await AuditLog.countDocuments({ performedBy: userId, action: 'TOKEN_REUSED' }), 1);
    });

    await t.test('concurrent refresh of one token detects replay and revokes all families', async () => {
        const first = await sessions.patient('+919000000007', device);
        await sessions.patient('+919000000007', device);
        const results = await Promise.allSettled([sessions.refresh(first.refreshToken), sessions.refresh(first.refreshToken)]);
        assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
        assert.equal(results.filter(result => result.reason?.code === 'TOKEN_REUSED').length, 1);
        assert.equal(await RefreshToken.countDocuments({ userId: first.user._id, state: 'active' }), 0);
    });

    await t.test('devices and logout are user-scoped and audited', async () => {
        const first = await sessions.patient('+919000000020', device);
        const second = await sessions.patient('+919000000020', device);
        const other = await sessions.patient('+919000000021', device);
        const list = await sessions.devices(first.user._id);
        assert.equal(list.length, 2);
        assert.equal(list[0].tokenHash, undefined);
        await sessions.logout(first.refreshToken);
        assert.equal((await sessions.devices(first.user._id)).length, 1);
        await sessions.logoutAll(first.user._id);
        assert.equal((await sessions.devices(first.user._id)).length, 0);
        assert.equal((await sessions.devices(other.user._id)).length, 1);
        assert.equal(await AuditLog.countDocuments({ performedBy: first.user._id, action: 'LOGOUT_ALL' }), 1);
        await assert.rejects(sessions.refresh(second.refreshToken), error => error.code === 'TOKEN_REUSED');
    });
    await t.test('password and phone sessions share device listing, rotation and logout-all', async () => {
        const phoneSession = await sessions.patient('+919000000099', device);
        const passwordSession = await sessions.password(phoneSession.user._id, device);
        assert.equal((await sessions.devices(phoneSession.user._id)).length, 2);
        assert.equal(await RefreshToken.countDocuments({ tokenHash: sha256(passwordSession.refreshToken) }), 1);
        const rotated = await sessions.refresh(passwordSession.refreshToken);
        await sessions.logoutAll(phoneSession.user._id);
        assert.equal((await sessions.devices(phoneSession.user._id)).length, 0);
        await assert.rejects(sessions.refresh(rotated.refreshToken), error => error.code === 'TOKEN_REUSED');
        await assert.rejects(sessions.refresh(phoneSession.refreshToken), error => error.code === 'TOKEN_REUSED');
    });
    await t.test('all staff roles are denied patient login and require staff issuance', async () => {
        let number = 10;
        for (const role of STAFF_ROLES) {
            const phone = `+9190000000${number++}`;
            const user = await User.create({
                phone, role, firstName: 'Test', lastName: 'Staff',
                email: `${role.toLowerCase()}@example.test`, password: 'test-password', status: 'Approved'
            });
            await assert.rejects(sessions.patient(phone, device), error => error.code === 'AUTH_INVALID');
            assert.equal(await RefreshToken.countDocuments({ userId: user._id }), 0);
            const result = await sessions.staff(user._id, phone, device);
            assert.equal(result.user.role, role);
            assert.equal((await RefreshToken.findOne({ userId: user._id })).mfa, true);
        }
    });
});
