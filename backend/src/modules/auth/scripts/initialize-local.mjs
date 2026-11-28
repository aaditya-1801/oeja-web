import mongoose from 'mongoose';
import { randomBytes } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const localEnv = fileURLToPath(new URL('../../../../.env.local', import.meta.url));
if (!existsSync(localEnv)) {
    const secret = () => randomBytes(32).toString('hex');

    writeFileSync(localEnv, [
        '# Generated local-only configuration. Never commit this file.',
        'NODE_ENV=development', 'APP_ENV=development', 'PORT=5000',
        'MONGO_URI=mongodb://127.0.0.1:27018/oeja_local?replicaSet=oeja-local',
        'REDIS_URL=redis://127.0.0.1:6380', 'SMS_DRIVER=console',

        `OTP_SECRET=${secret()}`, `JWT_ACCESS_SECRET=${secret()}`,
        `JWT_SECRET=${secret()}`, `JWT_REFRESH_SECRET=${secret()}`,
        'AUTH_LEGACY_PHONE_COUNTRY_CODE=91',
        'ALLOWED_ORIGINS=http://127.0.0.1:5173,http://localhost:5173',

        'RAZORPAY_MOCK=true',
        'AI_MOCK=true',

        // Uploads are not part of auth tests; these point only to a local MinIO
        // endpoint, which must be installed separately to exercise storage.
        'MINIO_ENDPOINT=http://127.0.0.1:9000', 'MINIO_BUCKET=oeja-local',
        `MINIO_ACCESS_KEY=${secret()}`, `MINIO_SECRET_KEY=${secret()}`,
        'AUTH_TEST_MONGO_URI=mongodb://127.0.0.1:27018/?replicaSet=oeja-local',
        'AUTH_TEST_REDIS_URL=redis://127.0.0.1:6380', '',
    ].join('\n'), {
        flag: 'wx',
        mode: 0o600
    });

    console.log('Created backend/.env.local with fresh local secrets (values hidden).');
}

try {
    await mongoose.connect(
        'mongodb://127.0.0.1:27018/admin?directConnection=true', {
        serverSelectionTimeoutMS: 10_000
    });
    const admin = mongoose.connection.db.admin();

    try {
        const { config } = await admin.command({
            replSetGetConfig: 1
        });

        if (config._id !== 'oeja-local' || config.members.length !== 1 || config.members[0].host !== '127.0.0.1:27018') {
            throw new Error('Port 27018 belongs to a different replica-set configuration; refusing to change it.');
        }

    } catch (error) {
        if (error.code !== 94)
            throw error;

        await admin.command({
            replSetInitiate: {
                _id: 'oeja-local',
                members: [{
                    _id: 0,
                    host: '127.0.0.1:27018'
                }]
            }
        });
    }

    let primary = false;

    for (let i = 0; i < 40; i++) {
        if ((await admin.command({ hello: 1 })).isWritablePrimary) { primary = true; break; }

        await new Promise(resolve => setTimeout(resolve, 500));
    }
    if (!primary) throw new Error('Local MongoDB did not elect a primary in time.');

    console.log('MongoDB oeja-local replica set is PRIMARY at 127.0.0.1:27018.');

} finally {
    await mongoose.disconnect();
}
