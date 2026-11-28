
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import MedicalRecord from './models/MedicalRecord.js';
import MedicalRecordAccess from './models/MedicalRecordAccess.js';

dotenv.config();

try {
  await mongoose.connect(process.env.MONGO_URI);

  console.log(
    'Database:',
    mongoose.connection.name
  );

  console.log(
    'MedicalRecord count:',
    await MedicalRecord.countDocuments()
  );

  console.log(
    'Records with fileUrl:',
    await MedicalRecord.countDocuments({
      fileUrl: { $exists: true, $nin: ['', null] },
    })
  );

  console.log(
    'MedicalRecordAccess count:',
    await MedicalRecordAccess.countDocuments()
  );
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
