import User from '../models/User.js';
import Doctor from '../models/Doctor.js';
import Partner from '../models/Partner.js';
import logger from '../utils/logger.js';

const clientMessage = (err) =>
  process.env.NODE_ENV === 'production' ? 'Internal Server Error' : err.message;

// Medicine sellers register as either type; both can offer home delivery.
const HOME_DELIVERY_TYPES = ['Chemist', 'Pharmacy'];

// @desc    Get Partner profile and associated data
// @route   GET /api/partner/profile
// @access  Private (Partner only)
export const getPartnerProfile = async (req, res) => {
  try {
    const partner = await Partner.findOne({ user: req.user._id })
      .populate('user', 'firstName lastName email phone')
      .populate('hospitalDetails.associatedDoctors', 'user specialization consultationFee'); // Pull doctor info if it's a hospital

    if (!partner) {
      return res.status(404).json({ message: 'Partner profile not found' });
    }

    res.json(partner);
  } catch (error) {
    logger.error('getPartnerProfile failed', { userId: req.user?._id, error });
    res.status(500).json({ message: clientMessage(error) });
  }
};

// @desc    Get Partner dashboard stats
// @route   GET /api/partner/stats
// @access  Private (Partner only)
export const getPartnerStats = async (req, res) => {
  try {
    const partner = await Partner.findOne({ user: req.user._id });
    if (!partner) {
      return res.status(404).json({ message: 'Partner not found' });
    }

    const activeStaff       = partner.hospitalDetails?.associatedDoctors?.length || 0;
    // TODO: Replace with actual service requests model when available
    const serviceRequests   = 0;
    const verificationStatus = partner.verificationStatus || 'Pending';

    res.json({ activeStaff, serviceRequests, verificationStatus });
  } catch (error) {
    logger.error('getPartnerStats failed', { userId: req.user?._id, error });
    res.status(500).json({ message: clientMessage(error) });
  }
};

// @desc    Add a Doctor to the Partner's facility (Hospitals/Clinics only)
// @route   POST /api/partner/doctors
// @access  Private (Partner only)
export const addDoctorToPartner = async (req, res) => {
  try {
    const { doctorId } = req.body;
    const partner      = await Partner.findOne({ user: req.user._id });

    if (!partner) {
      return res.status(404).json({ message: 'Partner not found' });
    }

    // Ensure only Hospitals can add doctors
    if (partner.partnerType !== 'Hospital') {
      return res.status(403).json({ message: 'Only Hospitals/Clinics can add associated doctors.' });
    }

    // Check if doctor exists in the database
    const doctorExists = await Doctor.findById(doctorId);
    if (!doctorExists) {
      return res.status(404).json({ message: 'Doctor not found in the system' });
    }

    // Check if doctor is already added to this specific hospital
    if (partner.hospitalDetails.associatedDoctors.includes(doctorId)) {
      return res.status(400).json({ message: 'Doctor already assigned to this facility' });
    }

    // Push to the new hospitalDetails structure
    partner.hospitalDetails.associatedDoctors.push(doctorId);
    await partner.save();

    res.status(200).json({ message: 'Doctor added to facility successfully', partner });
  } catch (error) {
    logger.error('addDoctorToPartner failed', { userId: req.user?._id, doctorId: req.body?.doctorId, error });
    res.status(500).json({ message: clientMessage(error) });
  }
};

// @desc    Update Partner profile, facilities, and specific services
// @route   PUT /api/partner/profile
// @access  Private (Partner only)
export const updatePartnerProfile = async (req, res) => {
  try {
    const partner = await Partner.findOne({ user: req.user._id });

    if (!partner) {
      return res.status(404).json({ message: 'Partner not found' });
    }

    const {
      clinicName,
      officialPhone,
      address,
      facilities,
      operatingHours,
      hospitalDetails,
      ambulanceDetails,
      chemistDetails
    } = req.body;

    // 1. Update general shared details
    if (clinicName)     partner.clinicName     = clinicName;
    if (officialPhone)  partner.officialPhone  = officialPhone;
    if (facilities)     partner.facilities     = facilities;

    // Safely merge nested objects like address and operatingHours
    if (address) {
      partner.address = { ...partner.address, ...address };
    }
    if (operatingHours) {
      partner.operatingHours = { ...partner.operatingHours, ...operatingHours };
    }

    // 2. Update Role-Specific details dynamically based on partner type
    if (partner.partnerType === 'Hospital' && hospitalDetails) {
      partner.hospitalDetails.beds = {
        totalICUBeds:         hospitalDetails.totalICUBeds        ?? partner.hospitalDetails.beds.totalICUBeds,
        availableICUBeds:     hospitalDetails.availableICUBeds    ?? partner.hospitalDetails.beds.availableICUBeds,
        totalGeneralBeds:     hospitalDetails.totalGeneralBeds    ?? partner.hospitalDetails.beds.totalGeneralBeds,
        availableGeneralBeds: hospitalDetails.availableGeneralBeds ?? partner.hospitalDetails.beds.availableGeneralBeds
      };
    } else if (partner.partnerType === 'Ambulance' && ambulanceDetails) {
      partner.ambulanceDetails.vehicleNumber = ambulanceDetails.vehicleNumber ?? partner.ambulanceDetails.vehicleNumber;
      partner.ambulanceDetails.isAvailable   = ambulanceDetails.isAvailable   ?? partner.ambulanceDetails.isAvailable;
    } else if (HOME_DELIVERY_TYPES.includes(partner.partnerType) && chemistDetails) {
      if (typeof chemistDetails.homeDeliveryAvailable === 'boolean') {
        partner.chemistDetails.homeDeliveryAvailable = chemistDetails.homeDeliveryAvailable;
      }
    }

    const updatedPartner = await partner.save();
    res.json({ message: 'Profile updated successfully', partner: updatedPartner });
  } catch (error) {
    logger.error('updatePartnerProfile failed', { userId: req.user?._id, error });
    res.status(500).json({ message: clientMessage(error) });
  }
};