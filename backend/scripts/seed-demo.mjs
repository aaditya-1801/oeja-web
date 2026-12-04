import dotenv from 'dotenv';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Doctor from '../models/Doctor.js';
import Patient from '../models/Patient.js';
import Partner from '../models/Partner.js';
import Volunteer from '../models/Volunteer.js';

dotenv.config();

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/oejaswasthsetu';

const demoUsers = [
  {
    email: 'admin@example.com',
    password: 'password123',
    firstName: 'System',
    lastName: 'Admin',
    role: 'Admin',
    phone: '+919876543210',
    status: 'Approved',
  },
  {
    email: 'alex.johnson@example.com',
    password: 'password123',
    firstName: 'Alex',
    lastName: 'Johnson',
    role: 'Doctor',
    phone: '+919876543211',
    status: 'Approved',
    specialization: 'Cardiology',
    medicalRegistrationNumber: 'MRN-CARD-1001',
    clinicName: 'Oeja Heart Care Clinic',
    clinicAddress: '42 Health Avenue, New Delhi',
    consultationFee: 500,
    experienceYears: 12,
  },
  {
    email: 'patient@example.com',
    password: 'password123',
    firstName: 'John',
    lastName: 'Doe',
    role: 'Patient',
    phone: '+919876543212',
    status: 'Approved',
    gender: 'Male',
  },
  {
    email: 'partner@example.com',
    password: 'password123',
    firstName: 'CarePlus',
    lastName: 'Hospital',
    role: 'Partner',
    phone: '+919876543213',
    status: 'Approved',
    organizationName: 'CarePlus Healthcare Foundation',
  },
  {
    email: 'volunteer@example.com',
    password: 'password123',
    firstName: 'Sara',
    lastName: 'Sharma',
    role: 'Volunteer',
    phone: '+919876543214',
    status: 'Approved',
    skillTags: ['First Aid', 'Patient Counseling'],
  }
];

const seedDemoUsers = async () => {
  try {
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('  OejaSwasthSetu — Demo Seeder');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log(`Connecting to MongoDB at: ${MONGO_URI}`);
    await mongoose.connect(MONGO_URI);
    console.log('✅ Connected to MongoDB.');

    for (const data of demoUsers) {
      let user = await User.findOne({ email: data.email });
      if (!user) {
        user = await User.create({
          email: data.email,
          password: data.password,
          firstName: data.firstName,
          lastName: data.lastName,
          role: data.role,
          phone: data.phone,
          status: data.status,
        });
        console.log(`✅ Created user  : ${data.email} (${data.role})`);
      } else {
        user.firstName = data.firstName;
        user.lastName = data.lastName;
        user.role = data.role;
        user.phone = data.phone;
        user.status = data.status;
        user.isActive = true;
        user.password = data.password;
        await user.save();
        console.log(`⚡ Updated user  : ${data.email} (${data.role})`);
      }

      if (data.role === 'Doctor') {
        let doctor = await Doctor.findOne({ user: user._id });
        if (!doctor) {
          await Doctor.create({
            user: user._id,
            specialization: data.specialization,
            medicalRegistrationNumber: data.medicalRegistrationNumber,
            qualifications: [{ degree: 'MD', institution: 'AIIMS New Delhi', yearCompleted: 2014 }],
            experienceYears: data.experienceYears,
            clinicName: data.clinicName,
            clinicAddress: data.clinicAddress,
            consultationFee: data.consultationFee,
            availability: [
              { day: 'Monday', isAvailable: true, startTime: '09:00', endTime: '17:00' },
              { day: 'Tuesday', isAvailable: true, startTime: '09:00', endTime: '17:00' },
              { day: 'Wednesday', isAvailable: true, startTime: '09:00', endTime: '17:00' },
              { day: 'Thursday', isAvailable: true, startTime: '09:00', endTime: '17:00' },
              { day: 'Friday', isAvailable: true, startTime: '09:00', endTime: '17:00' },
              { day: 'Saturday', isAvailable: true, startTime: '10:00', endTime: '14:00' },
              { day: 'Sunday', isAvailable: false, startTime: '09:00', endTime: '17:00' },
            ],
            verificationStatus: 'Approved',
            isVerified: true,
            isOnline: true,
          });
          console.log(`   └─ Created Doctor Profile: ${data.clinicName}`);
        } else if (doctor.verificationStatus !== 'Approved' || !doctor.isVerified) {
          doctor.verificationStatus = 'Approved';
          doctor.isVerified = true;
          await doctor.save();
        }
      }

      if (data.role === 'Patient') {
        let patient = await Patient.findOne({ user: user._id });
        if (!patient) {
          await Patient.create({
            user: user._id,
            dateOfBirth: new Date('1990-05-15'),
            gender: data.gender,
          });
          console.log(`   └─ Created Patient Profile`);
        }
      }

      if (data.role === 'Partner') {
        let partner = await Partner.findOne({ user: user._id });
        if (!partner) {
          await Partner.create({
            user: user._id,
            clinicName: data.organizationName,
            partnerType: 'Hospital',
            licenseNumber: 'LIC-PART-1001',
            status: 'Approved',
          });
          console.log(`   └─ Created Partner Profile: ${data.organizationName}`);
        } else if (partner.status !== 'Approved') {
          partner.status = 'Approved';
          await partner.save();
        }
      }

      if (data.role === 'Volunteer') {
        let volunteer = await Volunteer.findOne({ user: user._id });
        if (!volunteer) {
          await Volunteer.create({
            user: user._id,
            contact: { phone: data.phone, email: data.email },
            skillTags: data.skillTags,
          });
          console.log(`   └─ Created Volunteer Profile`);
        }
      }
    }

    console.log('');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('  Seeded Demo Accounts (Password for all: password123)');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('  Admin     : admin@example.com          (Role: Admin)');
    console.log('  Doctor    : alex.johnson@example.com   (Role: Doctor, Dr. Alex Johnson)');
    console.log('  Patient   : patient@example.com        (Role: Patient)');
    console.log('  Partner   : partner@example.com        (Role: Partner)');
    console.log('  Volunteer : volunteer@example.com      (Role: Volunteer)');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('');
    await mongoose.disconnect();
    process.exit(0);
  } catch (error) {
    console.error('❌ Seeding failed:', error);
    await mongoose.disconnect();
    process.exit(1);
  }
};

seedDemoUsers();
