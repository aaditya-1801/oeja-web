import mongoose from 'mongoose';

const labReportSchema = new mongoose.Schema(
  {
    patient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Patient',
      required: true,
    },
    doctor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Doctor',
      required: true,
    },
    appointment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Appointment',
      required: false,
    },
    testName: {
      type: String,
      required: [true, 'Test name is required'],
      trim: true,
    },
    resultSummary: {
      type: String,
      required: [true, 'Result summary is required'],
      trim: true,
    },
    reportUrl: {
      type: String,
      default: '',
    },
  },
  { timestamps: true }
);

const LabReport = mongoose.model('LabReport', labReportSchema);

export default LabReport;
