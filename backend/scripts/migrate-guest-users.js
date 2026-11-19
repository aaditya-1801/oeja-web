import 'dotenv/config';
import { pathToFileURL } from 'node:url';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Patient from '../models/Patient.js';
import GuestUser from '../models/GuestUser.js';
import Payment from '../models/Payment.js';
import EmergencyRequest from '../models/EmergencyRequest.js';
import AuditLog from '../models/AuditLog.js';
import Appointment from '../models/Appointment.js';
import { canonicalPhone, E164 } from '../src/modules/auth/phone.js';
import { generateUniqueOejaId } from '../src/modules/auth/utils/oejaId.generator.js';

export async function migrateGuestUsers({ dryRun = false } = {}) {
    // Counters contain no names, phones, credentials, or database error messages.
    const counts = {
        totalScanned: 0, 
        migratedNew: 0, 
        linkedExisting: 0, 
        skippedInvalidPhone: 0,
        updatedPayments: 0, 
        updatedEmergencyRequests: 0, 
        updatedAuditLogs: 0,
        updatedAppointments: 0, 
        errors: 0,
    };
    const guests = GuestUser.find({ isVerified: true, phone: { $exists: true, $nin: [null, ''] } }).lean().cursor();

    for await (const guest of guests) {
        counts.totalScanned++;
        // Only originally valid E.164 strings qualify; canonicalPhone throws otherwise.
        if (typeof guest.phone !== 'string' || !E164.test(guest.phone)) {
            counts.skippedInvalidPhone++;
            continue;
        }

        const session = await mongoose.startSession();
        try {
            const result = await session.withTransaction(async () => {
                // Retry-local counters prevent transaction retries from inflating totals.
                const delta = {};
                const phone = canonicalPhone(guest.phone);
                const matches = await User.find({ $or: [{ authPhone: phone }, { phone: guest.phone }, { phone }] }).session(session);
                if (matches.length > 1) throw new Error('Conflicting identities');
                let user = matches[0];
                if (user && (user.role !== 'Patient' || !user.isActive || user.status !== 'Approved')) {
                    throw new Error('Ineligible existing identity');
                }

                delta[user ? 'linkedExisting' : 'migratedNew'] = 1;
                if (!user) {
                    // Preserve names on GuestUser; do not invent first/last name mappings.
                    const data = { phone, role: 'Patient', authMethod: 'phone', isActive: true, status: 'Approved' };
                    user = dryRun ? new User(data) : (await User.create([data], { session }))[0];
                }

                let patient = await Patient.findOne({ user: user._id }).session(session);
                if (!patient) {
                    const data = { user: user._id, oejaId: await generateUniqueOejaId(session) };
                    patient = dryRun ? new Patient(data) : (await Patient.create([data], { session }))[0];
                }

                // Map actors to User and clinical subjects to Patient, never audit targets.
                const mappings = [
                    [Payment, 'guestUser', 'patient', patient._id, 'updatedPayments', {}],
                    [Appointment, 'guestUser', 'patient', patient._id, 'updatedAppointments', {}],
                    [AuditLog, 'performedByGuest', 'performedBy', user._id, 'updatedAuditLogs', {}],
                    [EmergencyRequest, 'requesterGuest', 'requesterUser', user._id, 'updatedEmergencyRequests', { requesterType: 'User' }],
                ];
                for (const [Model, source, target, id, counter, extra] of mappings) {
                    // A conflict rolls back the entire guest, protecting existing ownership.
                    const conflict = await Model.exists({ [source]: guest._id, [target]: { $nin: [null, id] } }).session(session);
                    if (conflict) throw new Error('Conflicting reference');
                    const filter = { [source]: guest._id, $or: [{ [target]: null }, ...Object.entries(extra).map(([key, value]) => ({ [key]: { $ne: value } }))] };
                    // Dry run performs reads only; legacy references and history stay intact.
                    delta[counter] = dryRun
                        ? await Model.countDocuments(filter).session(session)
                        : (await Model.updateMany(filter, { $set: { [target]: id, ...extra } }, { session })).modifiedCount;
                }
                return delta;
            });

            // Publish results only after a successful commit.
            for (const [key, value] of Object.entries(result))
                counts[key] += value;

        } catch (error) {
            // Log only safe error metadata (name, Mongo code, and failed schema field paths)
            // Never log error.message or error.keyValue because they can contain phone numbers
            console.error('Migration record failed:', {
                name: error.name,
                code: error.code || null,
                validationFields: error.errors ? Object.keys(error.errors) : null,
            });
            counts.errors++;
        } finally {
            await session.endSession();
        }
    }
    return counts;
}

// Imports are side-effect free with respect to connections and migration writes.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    try {
        if (!process.env.MONGO_URI || process.argv.slice(2).some(arg => arg !== '--dry-run')) {
            throw new Error('Invalid migration configuration');
        }
        // Disable automatic index/collection creation so dry run cannot mutate schema.
        await mongoose.connect(process.env.MONGO_URI, { autoIndex: false, autoCreate: false });
        const counts = await migrateGuestUsers({ dryRun: process.argv.includes('--dry-run') });

        console.log(JSON.stringify(counts));

        if (counts.errors)
            process.exitCode = 1;

    } catch (error) {
        console.log(JSON.stringify({ errors: 1 }));
        process.exitCode = 1;
    } finally {
        await mongoose.disconnect();
    }
}

