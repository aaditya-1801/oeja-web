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