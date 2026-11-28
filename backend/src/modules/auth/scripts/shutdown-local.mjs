import mongoose from 'mongoose';
import Redis from 'ioredis';

// The PowerShell owner checks are repeated against the listening server so a
// reused port cannot cause an unrelated database to be shut down.
const [service, expectedPid] = process.argv.slice(2);

if (!/^\d+$/.test(expectedPid || '')) throw new Error('Expected owned process ID');


if (service === 'mongodb') {
    try {
        await mongoose.connect('mongodb://127.0.0.1:27018/admin?directConnection=true', {
            serverSelectionTimeoutMS: 5000, socketTimeoutMS: 15000,
        });

        const admin = mongoose.connection.db.admin();
        const status = await admin.command({ serverStatus: 1 });

        if (String(status.pid) !== expectedPid) throw new Error('MongoDB process ownership mismatch');

        try {
            await admin.command({ shutdown: 1, timeoutSecs: 10 });
        } catch (error) {
            // MongoDB closes the connection during a successful shutdown. The caller
            // must also observe process exit before reporting success.
            if (!(error instanceof mongoose.mongo.MongoNetworkError)) throw error;
        }
    } finally {
        await mongoose.disconnect();
    }
} 
else if (service === 'redis') {
    const redis = new Redis('redis://127.0.0.1:6380', {
        lazyConnect: true, retryStrategy: () => null, maxRetriesPerRequest: 0,
        connectTimeout: 5000, commandTimeout: 15000,
    });

    redis.on('error', error => console.error(`Local Redis shutdown: ${error.message}`));

    try {
        await redis.connect();
        const info = await redis.info('server');

        if (info.match(/^process_id:(\d+)/m)?.[1] !== expectedPid) 
            throw new Error('Redis process ownership mismatch');

        try { 
            await redis.shutdown('SAVE'); 
        }
        catch (error) {
            if (error.message !== 'Connection is closed.') throw error;
        }
    } finally { 
        redis.disconnect(); 
    }
} else {
    throw new Error('Unknown local service');
}
