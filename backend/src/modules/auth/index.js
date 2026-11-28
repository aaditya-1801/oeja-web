import Redis from 'ioredis';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import User from '../../../models/User.js';
import Patient from '../../../models/Patient.js';
import FamilyLink from '../../../models/FamilyLink.js';
import logger from '../../../utils/logger.js';
import { opaqueToken } from './crypto.js';
import { canonicalPhone } from './phone.js';
import { SmsAdapter } from './sms.adapter.js';
import { OtpStore } from './otp.store.js';
import { SessionService } from './session.service.js';
import { RefreshToken } from './models.js';
import AuditLog from '../../../models/AuditLog.js';
import { createAuthRouter } from './auth.routes.js';
import { createDevResilientRedis } from './dev.redis.js';

export function createAuthModule(env = process.env) {
    for (const key of ['OTP_SECRET', 'JWT_ACCESS_SECRET', 'REDIS_URL']) {
        if (typeof env[key] !== 'string' || !env[key].trim()) 
            throw new Error(`FATAL: ${key} is required`);
    }


    // Validate before opening a connection or listening on an HTTP port.
    const sms = new SmsAdapter(env);
    if ((env.NODE_ENV === 'production') !== (env.APP_ENV === 'production')) {
        throw new Error('FATAL: APP_ENV and NODE_ENV must both be production for production operation');
    }


    const redis = new Redis(env.REDIS_URL, {
        enableOfflineQueue: false, 
        maxRetriesPerRequest: 1, 
        connectTimeout: 3000,
        commandTimeout: 3000, 
        retryStrategy: times => Math.min(times * 200, 3000),
    });

    let redisWarned = false;
    redis.on(
        'error', 
        error => {
            if (!redisWarned || env.NODE_ENV === 'production') {
                redisWarned = true;
                logger.error(
                    'Auth Redis error', { 
                        errorName: error.name, 
                        code: error.code 
                    }
                );
            }
        }
    );
    const isProduction = env.NODE_ENV === 'production' || env.APP_ENV === 'production';
    const authRedis = isProduction ? redis : createDevResilientRedis(redis);

    const otpStore = new OtpStore(
        authRedis, 
        sms, 
        env.OTP_SECRET
    );

    const sessions = new SessionService();
    const router = createAuthRouter({ 
        redis: authRedis, 
        otpStore, 
        sessions, 
        sms,
        dummyPasswordHash: bcrypt.hashSync(opaqueToken(), 12) 
    });
    return { router, redis, sms, otpStore };
}

export async function initializeAuthDatabase() {
    const topology = await mongoose.connection.db.admin().command({
         hello: 1 
    });


    if (!topology.setName && topology.msg !== 'isdbgrid') {
        if (process.env.NODE_ENV === 'production' || process.env.APP_ENV === 'production') {
            throw new Error('Auth sessions require a MongoDB replica set or sharded cluster');
        }
        logger.warn('MongoDB is running as standalone (no replica set). Phone/OTP session transactions require a replica set.');
    }


    await User.createIndexes();
    // Add an indexed canonical identity without rewriting existing phone fields.
    // Missing country configuration or duplicate identities fail startup; no
    // records are merged. Concurrent startups perform the same idempotent writes.
    for await (const user of User.find().select('_id phone +authPhone').cursor()) {
        const authPhone = canonicalPhone(user.phone);
        if (user.authPhone !== authPhone) {
            const result = await User.updateOne({ _id: user._id, phone: user.phone }, { $set: { authPhone } });
            if (!result.matchedCount) throw new Error('Phone changed during auth migration; retry startup');
        }
    }

    // Phase 5 introduces managed profiles with `user: null`. The legacy schema
    // had a non-partial unique `user_1` index, which would allow exactly one such
    // profile and reject every additional family member. Drop it before the new
    // partial index is built; concurrent startups tolerate the index already
    // being gone (code 27).
    const patientIndexes = await Patient.collection.indexes().catch((error) => {
        if (error.code === 26) return []; // collection does not exist yet
        throw error;
    });
    const legacyUserIndex = patientIndexes.find(
        index => index.name === 'user_1' && !index.partialFilterExpression
    );
    if (legacyUserIndex) {
        try {
            await Patient.collection.dropIndex('user_1');
        } catch (error) {
            if (error.code !== 27) throw error;
            logger.info('Legacy patient user index was already migrated by another application instance');
        }
    }
    await Patient.createIndexes();
    await FamilyLink.createIndexes();
    await RefreshToken.createIndexes();
    await AuditLog.createCollection();
    // Preserve unique email enforcement while allowing phone-only users. Build
    // the partial unique replacement first, then remove only the old known index.


    const indexes = await User.collection.indexes();
    const oldEmail = indexes.find(index => index.name === 'email_1');

    if (oldEmail && Object.keys(oldEmail.key).length === 1 && oldEmail.key.email === 1 && oldEmail.unique && !oldEmail.partialFilterExpression) {
        try {
            await User.collection.dropIndex('email_1');
        } catch (error) {
            if (error.code !== 27) throw error;
            logger.info('Legacy email index was already migrated by another application instance');
        }
    }
}
