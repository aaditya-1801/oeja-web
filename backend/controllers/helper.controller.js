import Helper, { computeHelperAge, formatHelperCode } from '../models/Helper.js';
import User from '../models/User.js';
import logger from '../utils/logger.js';

/**
 * Public worker profile card shown to families before booking and in live chat.
 * PRIVACY & LEGAL INVARIANT (Aadhaar Act 2016 / DPDP Act 2023):
 * Home address (privateAddress), phone, email, and raw KYC/Aadhaar documents
 * are NEVER returned here — only photo, Oeja Verified Helper ID (OEJA-RKH-XXXXX),
 * age, gender, locality, ratings, skills, and verified badges.
 */
export const toPublicWorkerCard = (helper) => ({
  id: helper._id,
  helperCode: formatHelperCode(helper),
  name: `${helper.user?.firstName || ''} ${helper.user?.lastName || ''}`.trim() || 'Rekha Worker',
  photoUrl: helper.photoUrl || '',
  gender: helper.gender || helper.user?.gender || '',
  age: computeHelperAge(helper.dateOfBirth),
  locality: helper.locality || '',
  city: helper.city || '',
  languages: helper.languages || [],
  skills: helper.skills || [],
  bio: helper.bio || '',
  approvedServices: helper.approvedServices || [],
  workingHours: helper.workingHours || { start: '07:00', end: '21:00', daysOfWeek: [0, 1, 2, 3, 4, 5, 6] },
  isOnline: Boolean(helper.isOnline),
  ratingAvg: helper.ratingAvg || 0,
  ratingCount: helper.ratingCount || 0,
  completedTripsCount: helper.completedTripsCount || 0,
  kycVerified: helper.verificationStatus === 'Approved',
  policeVerified: helper.verificationStatus === 'Approved',
  backgroundChecked: helper.verificationStatus === 'Approved',
  trainingCompleted: Boolean(helper.trainingCompleted),
  isOejaHero: Boolean(helper.isOejaHero),
  heroReason: helper.isOejaHero ? (helper.heroReason || '') : '',
  onMandatoryBreak: Boolean(helper.breakUntil && new Date(helper.breakUntil) > new Date()),
  breakUntil: helper.breakUntil || null,
});

const textMatches = (haystack = '', needle = '') => {
  const cleanNeedle = String(needle || '').trim().toLowerCase();
  if (!cleanNeedle) return true;
  return String(haystack || '').toLowerCase().includes(cleanNeedle);
};

export const evaluateHelperMatch = (helper, preferences = {}) => {
  const age = computeHelperAge(helper.dateOfBirth);
  const gender = (helper.gender || helper.user?.gender || '').trim();
  const locality = (helper.locality || '').trim();
  const city = (helper.city || '').trim();
  const serviceLocalities = Array.isArray(helper.serviceArea?.localities) ? helper.serviceArea.localities : [];

  const ageMin = Number.isFinite(Number(preferences.ageMin)) && preferences.ageMin !== '' && preferences.ageMin != null
    ? Number(preferences.ageMin)
    : null;
  const ageMax = Number.isFinite(Number(preferences.ageMax)) && preferences.ageMax !== '' && preferences.ageMax != null
    ? Number(preferences.ageMax)
    : null;
  const prefGender = ['Male', 'Female', 'Other'].includes(preferences.gender) ? preferences.gender : '';
  const prefLocality = String(preferences.locality || '').trim();
  const prefCity = String(preferences.city || '').trim();
  const prefLocation = String(preferences.location || '').trim();

  const mismatchReasons = [];
  let matchedFilters = 0;
  let totalFilters = 0;

  if (prefGender) {
    totalFilters += 1;
    if (gender.toLowerCase() === prefGender.toLowerCase()) matchedFilters += 1;
    else mismatchReasons.push(`Gender: ${gender || 'Not specified'}`);
  }

  if (ageMin != null || ageMax != null) {
    totalFilters += 1;
    const minOk = ageMin == null || (age != null && age >= ageMin);
    const maxOk = ageMax == null || (age != null && age <= ageMax);
    if (age != null && minOk && maxOk) matchedFilters += 1;
    else mismatchReasons.push(age != null ? `Age: ${age} yrs` : 'Age not listed');
  }

  if (prefLocation) {
    totalFilters += 1;
    const combinedLocation = `${locality} ${city} ${serviceLocalities.join(' ')}`;
    if (textMatches(combinedLocation, prefLocation)) matchedFilters += 1;
    else mismatchReasons.push(`Area: ${[locality, city].filter(Boolean).join(', ') || 'Nearby'}`);
  } else {
    if (prefCity) {
      totalFilters += 1;
      if (textMatches(city, prefCity)) matchedFilters += 1;
      else mismatchReasons.push(`City: ${city || 'Other area'}`);
    }
    if (prefLocality) {
      totalFilters += 1;
      const combinedLocality = `${locality} ${city} ${serviceLocalities.join(' ')}`;
      if (textMatches(combinedLocality, prefLocality)) matchedFilters += 1;
      else mismatchReasons.push(`Area: ${locality || city || 'Nearby'}`);
    }
  }

  return {
    exactMatch: mismatchReasons.length === 0,
    matchedFilters,
    totalFilters,
    mismatchReasons,
  };
};

export const doesHelperMatchPreferences = (helper, preferences = {}) => {
  if (!preferences || typeof preferences !== 'object') return true;
  if (preferences.usedFallback) return true;
  return evaluateHelperMatch(helper, preferences).exactMatch;
};

export const getMyHelperProfile = async (req, res) => {
  try {
    const helper = await Helper.findOne({ user: req.user._id }).select('-documents.objectKey +privateAddress');
    if (!helper) return res.status(404).json({ message: 'Helper profile not found.' });

    return res.json({
      helper: {
        id: helper._id,
        helperCode: formatHelperCode(helper),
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
        dateOfBirth: helper.dateOfBirth,
        age: computeHelperAge(helper.dateOfBirth),
        locality: helper.locality,
        city: helper.city,
        privateAddress: helper.privateAddress,
        languages: helper.languages,
        skills: helper.skills,
        bio: helper.bio,
        requestedServices: helper.requestedServices,
        approvedServices: helper.approvedServices,
        trainingCompleted: helper.trainingCompleted,
        trainingCompletedAt: helper.trainingCompletedAt,
        serviceArea: helper.serviceArea,
        workingHours: helper.workingHours,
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

export const updateMyHelperProfile = async (req, res) => {
  try {
    const allowed = [
      'photoUrl', 'gender', 'dateOfBirth', 'locality', 'city', 'privateAddress', 'languages', 'skills',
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
    const helper = await Helper.findOneAndUpdate(
      { user: req.user._id },
      { $set: updates },
      { new: true, runValidators: true },
    ).select('-documents.objectKey +privateAddress');
    if (!helper) return res.status(404).json({ message: 'Helper profile not found.' });
    return res.json({ helper });
  } catch (error) {
    logger.error('updateMyHelperProfile failed', { userId: req.user?._id, error });
    return res.status(500).json({ message: 'Unable to update Helper profile.' });
  }
};

export const toggleMyHelperAvailability = async (req, res) => {
  try {
    const isOnline = Boolean(req.body?.isOnline);
    const helper = await Helper.findOne({ user: req.user._id });
    if (!helper) return res.status(404).json({ message: 'Helper profile not found.' });
    if (isOnline && helper.verificationStatus !== 'Approved') {
      return res.status(403).json({ message: 'Complete Admin verification before going online.' });
    }
    if (isOnline && helper.breakUntil && helper.breakUntil > new Date()) {
      return res.status(409).json({
        message: `Mandatory 5-hour rest break active until ${helper.breakUntil.toISOString()}.`,
        breakUntil: helper.breakUntil,
      });
    }
    helper.isOnline = isOnline;
    if (Number.isFinite(req.body?.lat) && Number.isFinite(req.body?.lng)) {
      helper.currentLocation = { lat: req.body.lat, lng: req.body.lng, updatedAt: new Date() };
    }
    await helper.save();
    return res.json({ isOnline: helper.isOnline, currentLocation: helper.currentLocation });
  } catch (error) {
    logger.error('toggleMyHelperAvailability failed', { userId: req.user?._id, error });
    return res.status(500).json({ message: 'Unable to update availability.' });
  }
};

/**
 * Booker-facing discovery of available, KYC & police-verified Rekha Workers.
 * Supports Age, Gender, and Location filters, and automatically surfaces remaining
 * available verified helpers as ranked fallback options when 0 helpers match all filters.
 */
export const discoverAvailableRekhaWorkers = async (req, res) => {
  try {
    const {
      serviceType = 'hospital_visit',
      locality = '',
      city = '',
      location = '',
      gender = '',
      ageMin = '',
      ageMax = '',
      language = '',
      excludeHelperId = '',
      includeOffline = 'false',
    } = req.query;

    const now = new Date();
    const baseFilter = {
      verificationStatus: 'Approved',
      $or: [{ breakUntil: null }, { breakUntil: { $lte: now } }],
    };
    if (includeOffline !== 'true') {
      baseFilter.isOnline = true;
    }
    if (serviceType) {
      // Allow legacy approved helpers with empty approvedServices to serve core hospital_visit
      baseFilter.$and = [
        {
          $or: [
            { approvedServices: serviceType },
            ...(serviceType === 'hospital_visit' ? [{ approvedServices: { $size: 0 } }] : []),
          ],
        },
      ];
    }
    if (language) baseFilter.languages = new RegExp(language.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    if (excludeHelperId && /^[a-f\d]{24}$/i.test(excludeHelperId)) baseFilter._id = { $ne: excludeHelperId };

    const helpers = await Helper.find(baseFilter)
      .select('user helperCode photoUrl gender dateOfBirth locality city serviceArea languages skills bio approvedServices workingHours isOnline ratingAvg ratingCount completedTripsCount verificationStatus trainingCompleted isOejaHero heroReason breakUntil')
      .populate('user', 'firstName lastName gender isActive')
      .sort({ isOejaHero: -1, ratingAvg: -1, completedTripsCount: -1 })
      .limit(100)
      .lean();

    const activeHelpers = helpers.filter((item) => item.user && item.user.isActive !== false);
    const preferences = { gender, ageMin, ageMax, locality, city, location };
    const hasActiveFilters = Boolean(
      (gender && ['Male', 'Female', 'Other'].includes(gender))
      || (ageMin !== '' && ageMin != null)
      || (ageMax !== '' && ageMax != null)
      || String(locality || '').trim()
      || String(city || '').trim()
      || String(location || '').trim(),
    );

    const exactMatches = [];
    const fallbackCandidates = [];

    for (const helper of activeHelpers) {
      const evaluation = evaluateHelperMatch(helper, preferences);
      const card = {
        ...toPublicWorkerCard(helper),
        exactMatch: evaluation.exactMatch,
        mismatchReasons: evaluation.mismatchReasons,
      };
      if (evaluation.exactMatch) {
        exactMatches.push(card);
      } else {
        fallbackCandidates.push({
          card,
          matchedFilters: evaluation.matchedFilters,
          rating: helper.ratingAvg || 0,
        });
      }
    }

    fallbackCandidates.sort((a, b) => (b.matchedFilters - a.matchedFilters) || (b.rating - a.rating));
    const fallbackWorkers = exactMatches.length === 0 && hasActiveFilters
      ? fallbackCandidates.slice(0, 25).map((item) => item.card)
      : [];

    return res.json({
      workers: exactMatches.slice(0, 50),
      fallbackWorkers,
      filterMatched: exactMatches.length > 0,
      hasActiveFilters,
      totalAvailableCount: activeHelpers.length,
    });
  } catch (error) {
    logger.error('discoverAvailableRekhaWorkers failed', { error });
    return res.status(500).json({ message: 'Unable to load available Rekha workers.' });
  }
};
