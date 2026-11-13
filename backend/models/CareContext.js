import mongoose from 'mongoose';

const careContextSchema = new mongoose.Schema(
  {
    patient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    case: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ScanCase',
      required: true,
      index: true,
    },
    careContextReference: {
      type: String,
      required: true,
      unique: true,
      index: true,
    }, // e.g. 'CC-OS-20431'
    display: {
      type: String,
      required: true, // e.g. 'Chest X-Ray Consultation & Radiology Report'
    },
    hipId: {
      type: String,
      default: 'IN-HIP-OEJA-01',
    },
    linkToken: {
      type: String,
    },
    status: {
      type: String,
      enum: ['linked', 'pending', 'unlinked'],
      default: 'linked',
    },
    linkedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true }
);

const CareContext = mongoose.model('CareContext', careContextSchema);
export default CareContext;
