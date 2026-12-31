import mongoose from 'mongoose';

// Registration documents are stored privately. `publicId` identifies the object; `url` only exists on legacy
// records created before private delivery and is replaced by a short-lived signed link when an admin reviews it.
const privateDocumentFields = {
  url: String,
  publicId: String,
  resourceType: { type: String, enum: ['image', 'raw'] },
  deliveryType: { type: String, enum: ['upload', 'authenticated'] },
  format: String,
  uploadedAt: Date,
};

const partnerSchema = new mongoose.Schema(
  {
    // The 1-to-1 relationship with the base User account
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    // --- ORGANIZATION DETAILS ---
    clinicName: { // Mapped from orgName in frontend
      type: String,
      required: [true, 'Entity name is required'],
      trim: true,
    },
    partnerType: { 
      type: String, 
      // Expanded enum to support all old and new types
      enum: ['Hospital', 'Clinic', 'Pharmacy', 'Lab', 'Ambulance', 'Chemist'], 
      required: true 
    },
    licenseNumber: { // Mapped from registrationNumber
      type: String,
      required: true,
    },
    establishmentYear: { type: Number },
    description: { type: String },
    officialPhone: { type: String },
    officialEmail: { type: String },
    
    // --- CONTACT PERSON ---
    contactRole: { 
      type: String, 
      enum: ['Owner', 'Manager', ''] 
    },

    // --- LOCATION DETAILS ---
    address: {
      street: String,
      city: String,
      state: String,
      zipCode: String, // Mapped from pincode
      landmark: String,
      country: { type: String, default: 'India' },
    },
    
    // --- DOCUMENTS ---
    registrationDocuments: {
      governmentIdProof: { ...privateDocumentFields },
      medicalRegistrationCert: { ...privateDocumentFields },
      drugLicenseNumber: { type: String } // Text field for pharmacies
    },

    // --- OPERATIONAL DETAILS ---
    facilities: [{ type: String }],
    operatingHours: {
      openTime: String,
      closeTime: String,
      is24x7: { type: Boolean, default: false }
    },
    isVerified: { type: Boolean, default: false },
    verificationStatus: {
      type: String,
      enum: ['Pending', 'Fully Operational', 'Rejected'],
      default: 'Pending'
    },

    // ==========================================
    // ROLE-SPECIFIC DATA BLOCKS
    // ==========================================
    hospitalDetails: {
      associatedDoctors: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Doctor' }],
      beds: {
        totalICUBeds: { type: Number, default: 0 },
        availableICUBeds: { type: Number, default: 0 },
        totalGeneralBeds: { type: Number, default: 0 },
        availableGeneralBeds: { type: Number, default: 0 }
      }
    },
    ambulanceDetails: {
      vehicleNumber: { type: String, default: '' },
      isAvailable: { type: Boolean, default: true }
    },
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