import User from '../models/User.js';
import Doctor from '../models/Doctor.js';
import Partner from '../models/Partner.js';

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
    res.status(500).json({ message: error.message });
  }
};

// @desc    Add a Doctor to the Partner's facility (Hospitals/Clinics only)
// @route   POST /api/partner/doctors
// @access  Private (Partner only)
export const addDoctorToPartner = async (req, res) => {
  try {
    const { doctorId } = req.body;
    const partner = await Partner.findOne({ user: req.user._id });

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
    res.status(500).json({ message: error.message });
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
      address, 
      facilities, 
      operatingHours, 
      hospitalDetails, 
      ambulanceDetails, 
      chemistDetails 
    } = req.body;
    
    // 1. Update general shared details
    if (clinicName) partner.clinicName = clinicName;
    if (facilities) partner.facilities = facilities;
    
    // Safely merge nested objects like address and operatingHours
    if (address) {
      partner.address = { ...partner.address, ...address };
    }
    if (operatingHours) {
      partner.operatingHours = { ...partner.operatingHours, ...operatingHours };
    }

    // 2. Update Role-Specific details dynamically based on partner type
    if (partner.partnerType === 'Hospital' && hospitalDetails) {
      partner.hospitalDetails.totalBeds = hospitalDetails.totalBeds ?? partner.hospitalDetails.totalBeds;
      partner.hospitalDetails.availableBeds = hospitalDetails.availableBeds ?? partner.hospitalDetails.availableBeds;
    } 
    else if (partner.partnerType === 'Ambulance' && ambulanceDetails) {
      partner.ambulanceDetails.vehicleNumber = ambulanceDetails.vehicleNumber ?? partner.ambulanceDetails.vehicleNumber;
      partner.ambulanceDetails.isAvailable = ambulanceDetails.isAvailable ?? partner.ambulanceDetails.isAvailable;
    } 
    else if (partner.partnerType === 'Chemist' && chemistDetails) {
      partner.chemistDetails.homeDeliveryAvailable = chemistDetails.homeDeliveryAvailable ?? partner.chemistDetails.homeDeliveryAvailable;
    }

    const updatedPartner = await partner.save();
    res.json({ message: 'Profile updated successfully', partner: updatedPartner });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};