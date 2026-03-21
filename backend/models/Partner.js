import mongoose from 'mongoose';

const partnerSchema = new mongoose.Schema(
  {
    // The 1-to-1 relationship with the base User account
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    clinicName: {
      type: String,
      required: [true, 'Entity name is required'],
      trim: true,
    },
    // ---> NEW: Defines what kind of partner this is <---
    partnerType: { 
      type: String, 
      enum: ['Hospital', 'Ambulance', 'Chemist'], 
      required: true 
    },
    // Partner's business registration or license number for auditing
    licenseNumber: {
      type: String,
      required: true,
    },
    address: {
      street: String,
      city: String,
      state: String,
      zipCode: String,
      country: { 
        type: String, 
        default: 'India' 
      },
    },
    facilities: [
      {
        type: String, // e.g., 'X-Ray', 'ICU', 'Pharmacy', 'Pathology Lab'
      }
    ],
    operatingHours: {
      openTime: String, // e.g., '08:00 AM'
      closeTime: String, // e.g., '10:00 PM'
      is24x7: {
        type: Boolean,
        default: false,
      }
    },
    // Like Doctors, Partners must be verified by an Admin
    isVerified: {
      type: Boolean,
      default: false,
    },

    // ==========================================
    // ROLE-SPECIFIC DATA BLOCKS
    // ==========================================

    // --- HOSPITAL / CLINIC SPECIFIC ---
    hospitalDetails: {
      associatedDoctors: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Doctor' }],
      totalBeds: { type: Number, default: 0 },
      availableBeds: { type: Number, default: 0 }
    },
    
    // --- AMBULANCE SPECIFIC ---
    ambulanceDetails: {
      vehicleNumber: { type: String, default: '' },
      isAvailable: { type: Boolean, default: true }
    },
    
    // --- CHEMIST SPECIFIC ---
    chemistDetails: {
      homeDeliveryAvailable: { type: Boolean, default: false },
    }
  },
  {
    timestamps: true,
  }
);

const Partner = mongoose.model('Partner', partnerSchema);

export default Partner;