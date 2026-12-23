import { effectiveApprovedServices, helperServiceFilter, presentWorkingHours } from '../services/rekhaServiceAccess.js';
import Helper from '../models/Helper.js';
import User from '../models/User.js';
import logger from '../utils/logger.js';
import { workerAvailabilityQuerySchema } from '../validations/helper.validation.js';
import { validateDate } from '../validations/rekhaBooking.validation.js';
import { emitRekhaEvent } from '../services/rekhaNotification.service.js';
import { getIO } from '../sockets/index.js';
import { publishChange } from '../sockets/liveChanges.js';
import { rekhaAssignmentOfferService } from '../services/rekhaAssignmentOffer.service.js';

/**
 * Public worker profile card shown to families before booking.
 * PRIVACY INVARIANT: Home address (privateAddress), phone, email, and KYC documents
 * are NEVER returned here — only locality, gender, ratings, skills, and verified badges.
 */
export const toPublicWorkerCard = (helper) => ({
  id: helper._id,
  name: `${helper.user?.firstName || ''} ${helper.user?.lastName || ''}`.trim() || 'Rekha Worker',
  photoUrl: helper.photoUrl || '',
  gender: helper.gender || helper.user?.gender || '',
  locality: helper.locality || '',
  city: helper.city || '',
  languages: helper.languages || [],
  skills: helper.skills || [],
  bio: helper.bio || '',
  approvedServices: effectiveApprovedServices(helper),
  workingHours: presentWorkingHours(helper.workingHours),
  isOnline: Boolean(helper.isOnline),
  ratingAvg: helper.ratingAvg || 0,
  ratingCount: helper.ratingCount || 0,
  completedTripsCount: helper.completedTripsCount || 0,
  policeVerified: helper.verificationStatus === 'Approved',
  backgroundChecked: helper.verificationStatus === 'Approved',
  trainingCompleted: Boolean(helper.trainingCompleted),
  isOejaHero: Boolean(helper.isOejaHero),
  heroReason: helper.isOejaHero ? (helper.heroReason || '') : '',
  onMandatoryBreak: Boolean(helper.breakUntil && new Date(helper.breakUntil) > new Date()),
  breakUntil: helper.breakUntil || null,
});

export const getMyHelperProfile = async (req, res) => {
  try {
    const helper = await Helper.findOne({ user: req.user._id }).select('-documents.objectKey +privateAddress');
    if (!helper) return res.status(404).json({ message: 'Helper profile not found.' });

    return res.json({
      helper: {
        id: helper._id,
        verificationStatus: helper.verificationStatus,
        documents: helper.documents.map(({ documentType, originalName, submittedAt }) => ({
          documentType,
          originalName,
          submittedAt,
        })),
        reviewedAt: helper.reviewedAt,
        rejectionReason: helper.rejectionReason,
        photoUrl: helper.photoUrl,
        gender: helper.gender,
        locality: helper.locality,
        city: helper.city,
        privateAddress: helper.privateAddress,
        languages: helper.languages,
        skills: helper.skills,
        bio: helper.bio,
        requestedServices: helper.verificationStatus === 'Approved' ? effectiveApprovedServices(helper) : helper.requestedServices,
        approvedServices: helper.verificationStatus === 'Approved' ? effectiveApprovedServices(helper) : [],
        trainingCompleted: helper.trainingCompleted,
        trainingCompletedAt: helper.trainingCompletedAt,
        serviceArea: helper.serviceArea,
        workingHours: presentWorkingHours(helper.workingHours),
        isOnline: helper.isOnline,
        ratingAvg: helper.ratingAvg,
        ratingCount: helper.ratingCount,
        completedTripsCount: helper.completedTripsCount,
        isOejaHero: helper.isOejaHero,
        heroReason: helper.heroReason,
        breakUntil: helper.breakUntil,
        penaltyBalancePaise: helper.penaltyBalancePaise,
        welfare: helper.welfare,
      },
    });
  } catch (error) {
    logger.error('getMyHelperProfile failed', { userId: req.user?._id, error });
    return res.status(500).json({ message: 'Unable to load Helper profile.' });
  }
};

const serviceSelectionUpdates = (services) => ({
  requestedServices: [...new Set(services)],
  approvedServices: [...new Set(services)],
  approvedServicesExplicit: true,
  ...(services.length === 0 ? { isOnline: false } : {}),
});

const refreshHelperOffers = async (helper) => {
  if (helper.isOnline) {
    try {
      await rekhaAssignmentOfferService.wakeWaitingOffers({ services: effectiveApprovedServices(helper) });
    } catch (error) {
      logger.warn('Unable to wake pending Rekha requests; assignment worker will retry', { errorName: error.name });
    }
  }
  emitRekhaEvent({ userIds: [helper.user], event: 'rekha:offers_changed', payload: {}, notifyOps: false });
  try {
    await publishChange(getIO(), 'Helper', helper, helper._id, ['approvedServices', 'isOnline']);
  } catch {
    // REST and the durable assignment worker remain available without sockets.
  }
};

export const updateMyHelperProfile = async (req, res) => {
  try {
    const allowed = [
      'photoUrl', 'gender', 'locality', 'city', 'privateAddress', 'languages', 'skills',
      'bio', 'requestedServices', 'serviceArea', 'workingHours', 'welfare',
    ];
    const updates = {};
    for (const key of allowed) {
      if (req.body[key] !== undefined) updates[key] = req.body[key];
    }
    if (req.body.trainingCompleted === true) {
      updates.trainingCompleted = true;
      updates.trainingCompletedAt = new Date();
    }
    let helper;
    if (updates.requestedServices !== undefined) {
      // Older mobile builds submit service choices with their profile form.
      // Apply the same verified-account service selection semantics atomically.
      helper = await Helper.findOneAndUpdate(
        { user: req.user._id, verificationStatus: 'Approved' },
        { $set: { ...updates, ...serviceSelectionUpdates(updates.requestedServices) }, $inc: { __v: 1 } },
        { new: true, runValidators: true },
      ).select('-documents.objectKey +privateAddress');
      if (!helper) {
        helper = await Helper.findOneAndUpdate(
          { user: req.user._id, verificationStatus: { $ne: 'Approved' } },
          { $set: updates },
          { new: true, runValidators: true },
        ).select('-documents.objectKey +privateAddress');
      }
    } else {
      helper = await Helper.findOneAndUpdate(
        { user: req.user._id },
        { $set: updates },
        { new: true, runValidators: true },
      ).select('-documents.objectKey +privateAddress');
    }
    if (!helper) return res.status(404).json({ message: 'Helper profile not found or verification changed.' });
    if (helper.verificationStatus === 'Approved' && (updates.requestedServices !== undefined || updates.workingHours !== undefined)) {
      await refreshHelperOffers(helper);
    }
    return res.json({ helper });
  } catch (error) {
    logger.error('updateMyHelperProfile failed', { userId: req.user?._id, error });
    return res.status(500).json({ message: 'Unable to update Helper profile.' });
  }
};

// Once the account is verified, the helper can choose the non-medical services
// they offer. This writes only their own service list and availability.
export const updateMyHelperServices = async (req, res) => {
  try {
    const services = req.body.services;
    const updates = serviceSelectionUpdates(services);
    const helper = await Helper.findOneAndUpdate(
      { _id: req.helper._id, user: req.user._id, verificationStatus: 'Approved' },
      { $set: updates, $inc: { __v: 1 } },
      { new: true, runValidators: true },
    ).select('user verificationStatus requestedServices approvedServices approvedServicesExplicit isOnline');
    if (!helper) return res.status(403).json({ message: 'Approved Helper verification is required for this action.' });

    await refreshHelperOffers(helper);
    return res.json({
      requestedServices: helper.requestedServices,
      approvedServices: effectiveApprovedServices(helper),
      isOnline: helper.isOnline,
    });
  } catch (error) {
    logger.error('updateMyHelperServices failed', { userId: req.user?._id, error });
    return res.status(500).json({ message: 'Unable to update offered services.' });
  }
};

export const toggleMyHelperAvailability = async (req, res) => {
  try {
    if (typeof req.body?.isOnline !== 'boolean') return res.status(400).json({ message: 'isOnline must be a boolean.' });
    const isOnline = req.body.isOnline;
    const helper = await Helper.findOne({ user: req.user._id });
    if (!helper) return res.status(404).json({ message: 'Helper profile not found.' });
    if (isOnline && helper.verificationStatus !== 'Approved') {
      return res.status(403).json({ message: 'Complete Admin verification before going online.' });
    }
    if (isOnline && !effectiveApprovedServices(helper).length) {
      return res.status(409).json({ message: 'Choose at least one service in your profile before going online.' });
    }
    if (isOnline && helper.breakUntil && helper.breakUntil > new Date()) {
      return res.status(409).json({
        message: `Mandatory 5-hour rest break active until ${helper.breakUntil.toISOString()}.`,
        breakUntil: helper.breakUntil,
      });
    }
    const updates = { isOnline };
    if (Number.isFinite(req.body?.lat) && Number.isFinite(req.body?.lng)) {
      updates.currentLocation = { lat: req.body.lat, lng: req.body.lng, updatedAt: new Date() };
    }
    const filter = { _id: helper._id };
    if (isOnline) Object.assign(filter, {
      verificationStatus: 'Approved',
      $and: [
        { $or: [{ breakUntil: null }, { breakUntil: { $lte: new Date() } }] },
        { $or: [{ 'approvedServices.0': { $exists: true } }, { approvedServicesExplicit: { $ne: true } }] },
      ],
    });
    const updated = await Helper.findOneAndUpdate(filter, { $set: updates, $inc: { __v: 1 } }, { new: true, runValidators: true });
    if (!updated) return res.status(409).json({ message: 'Your availability changed. Refresh and try again.' });
    await refreshHelperOffers(updated);
    return res.json({ isOnline: updated.isOnline, currentLocation: updated.currentLocation });
  } catch (error) {
    logger.error('toggleMyHelperAvailability failed', { userId: req.user?._id, error });
    return res.status(500).json({ message: 'Unable to update availability.' });
  }
};

/**
 * Booker-facing discovery of available, police-verified Rekha Workers.
 */
export const countAvailableRekhaWorkers = async (req, res) => {
  const { value, error } = workerAvailabilityQuerySchema.validate(req.query);
  if (error || !validateDate(value.date)) return res.status(400).json({ message: 'Choose a valid service and visit time.' });
  try {
    const { city, locality, language, gender, ...booking } = value;
    const filters = {};
    const match = (text) => new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    if (city) filters.city = match(city);
    if (locality) filters.locality = match(locality);
    if (language) filters.languages = match(language);
    if (gender) filters.gender = gender;
    const count = await rekhaAssignmentOfferService.countAvailableHelpers({ booking, filters });
    return res.json({ count });
  } catch (error) {
    logger.error('Unable to load Rekha companion availability', { errorName: error.name });
    return res.status(500).json({ message: 'Unable to load available Rekha workers.' });
  }
};

export const discoverAvailableRekhaWorkers = async (req, res) => {
  try {
    const {
      serviceType = 'hospital_visit',
      locality = '',
      city = '',
      gender = '',
      language = '',
      excludeHelperId = '',
      includeOffline = 'false',
    } = req.query;

    const now = new Date();
    const filter = {
      verificationStatus: 'Approved',
      $or: [{ breakUntil: null }, { breakUntil: { $lte: now } }],
    };
    if (includeOffline !== 'true') {
      filter.isOnline = true;
    }
    if (serviceType) {
      filter.$and = [helperServiceFilter(serviceType)];
    }
    if (gender && ['Male', 'Female', 'Other'].includes(gender)) filter.gender = gender;
    if (locality) filter.locality = new RegExp(locality.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    if (city) filter.city = new RegExp(city.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    if (language) filter.languages = new RegExp(language.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    if (excludeHelperId && /^[a-f\d]{24}$/i.test(excludeHelperId)) filter._id = { $ne: excludeHelperId };

    const helpers = await Helper.find(filter)
      .select('-documents -privateAddress')
      .populate('user', 'firstName lastName gender isActive status')
      .sort({ isOejaHero: -1, ratingAvg: -1, completedTripsCount: -1 })
      .limit(50)
      .lean();

    const activeWorkers = helpers
      .filter((item) => item.user?.status === 'Approved' && item.user.isActive !== false)
      .map(toPublicWorkerCard);

    return res.json({ workers: activeWorkers });
  } catch (error) {
    logger.error('discoverAvailableRekhaWorkers failed', { error });
    return res.status(500).json({ message: 'Unable to load available Rekha workers.' });
  }
};
