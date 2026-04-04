import MedicalRecord from '../models/MedicalRecord.js';
import Doctor from '../models/Doctor.js';

// @desc    Create a new Medical Record / Prescription
// @route   POST /api/medical-records
// @access  Private (Doctor only)
export const createMedicalRecord = async (req, res) => {
  try {
    const { patientId, diagnosis, medications, doctorNotes } = req.body;

    // 1. Find the Doctor's internal profile ID using their logged-in User token
    const doctor = await Doctor.findOne({ user: req.user._id });
    if (!doctor) {
      return res.status(404).json({ message: 'Doctor profile not found. Cannot create record.' });
    }

    // 2. Create the record in MongoDB (Translating frontend terms to DB terms)
    const record = await MedicalRecord.create({
      patient: patientId,
      doctor: doctor._id,
      
      // THE FIX: Map frontend 'diagnosis' to the backend schema's required 'condition' field
      condition: diagnosis, 
      diagnosis: diagnosis, // Keeping this just in case your schema uses both
      
      medications: medications,
      
      // Map notes safely to handle different possible schema names
      notes: doctorNotes,
      doctorNotes: doctorNotes,
      
      recordType: 'Prescription'
    });

    res.status(201).json({ message: 'Prescription saved successfully!', record });
  } catch (error) {
    console.error("Record Creation Error:", error);
    // This will send the exact Mongoose error back to the frontend if anything else is missing
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get all medical records for a specific patient
// @route   GET /api/medical-records/patient/:patientId
// @access  Private (Doctor, Patient, Admin)
export const getPatientRecords = async (req, res) => {
  try {
    const { patientId } = req.params;

    // Fetch records and populate the doctor's name so the patient knows who wrote it
    const records = await MedicalRecord.find({ patient: patientId })
      .populate({
        path: 'doctor',
        populate: { path: 'user', select: 'firstName lastName specialization' }
      })
      .sort({ createdAt: -1 }); // Sorts by newest first

    res.json(records);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

  // upload fucntion 
export const uploadMedicalRecord = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: "No file uploaded" });
    }

    // Find the patient profile linked to this user
    const Patient = (await import('../models/Patient.js')).default;
    const patient = await Patient.findOne({ user: req.user._id });
    if (!patient) {
      return res.status(404).json({ message: "Patient profile not found" });
    }

    // Build file URL:
    // - Cloudinary gives req.file.path directly as a full URL
    // - Local multer gives a relative path, so we build a full URL
    const fileUrl = req.file.path.startsWith('http')
      ? req.file.path
      : `${req.protocol}://${req.get('host')}/${req.file.path.replace(/\\/g, '/')}`;

    const newRecord = await MedicalRecord.create({
      patient: patient._id,       // ← use patient profile _id, not user _id
      fileUrl,
      recordType: "Uploaded Document",
      diagnosis: "Uploaded Report",
    });

    res.status(201).json({
      message: "File uploaded & saved",
      record: newRecord,
    });

  } catch (error) {
    console.error("Upload error:", error);
    res.status(500).json({ message: error.message || "Upload failed" });
  }
};