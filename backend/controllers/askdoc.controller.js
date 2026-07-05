import User from "../models/User.js";
import GuestUser from "../models/GuestUser.js";
import generateToken from "../utils/generateToken.js";
import { sendSms } from "../services/sms.service.js";
import { createZoomMeeting } from "../services/zoom.service.js";
import { sendEmailNotification } from "../services/email.service.js";
import Doctor from "../models/Doctor.js";
import Appointment from "../models/Appointment.js";
import logger from "../utils/logger.js";

const clientMessage = (err) =>
  process.env.NODE_ENV === 'production' ? 'Internal Server Error' : err.message;

const generateOtp = () =>
  Math.floor(100000 + Math.random() * 900000).toString();

// @desc    Initiate AskDoc flow — check if user exists, else create guest + send OTP
// @route   POST /api/askdoc/init
// @access  Public
export const initAskDoc = async (req, res) => {
  try {
    const { name, phone } = req.body;

    if (!name || !phone) {
      return res
        .status(400)
        .json({ message: "Name and phone number are required" });
    }

    // Check if this phone belongs to a registered user
    const existingUser = await User.findOne({ phone });

    if (existingUser) {
      // Silent login — issue token and send straight to payment
      const token = generateToken(existingUser._id);
      return res.status(200).json({
        isRegistered: true,
        message: "Welcome back! Redirecting to payment.",
        token,
        user: {
          _id:       existingUser._id,
          firstName: existingUser.firstName,
          lastName:  existingUser.lastName,
          phone:     existingUser.phone,
          role:      existingUser.role,
        },
      });
    }

    // New user — create or refresh GuestUser and send OTP
    const otp          = generateOtp();
    const otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    // Upsert: if guest tried before but never verified, update their record
    let guest = await GuestUser.findOneAndUpdate(
      { phone },
      { name, otp, otpExpiresAt, isVerified: false },
      { upsert: true, new: true },
    );

    // Send OTP via SMS — failures here ARE fatal for this flow (the user can't
    // proceed without the OTP), so we let the error propagate to the catch block.
    await sendSms(phone, `Your AskDoc OTP is ${otp}. Valid for 10 minutes.`);

    return res.status(200).json({
      isRegistered: false,
      message: "OTP sent to your mobile number.",
      guestId: guest._id,
    });
  } catch (error) {
    logger.error('initAskDoc failed', { phone: req.body?.phone, error });
    res.status(500).json({ message: clientMessage(error) });
  }
};

// @desc    Verify OTP for guest user
// @route   POST /api/askdoc/verify-otp
// @access  Public
export const verifyOtp = async (req, res) => {
  try {
    const { guestId, otp } = req.body;

    if (!guestId || !otp) {
      return res.status(400).json({ message: "Guest ID and OTP are required" });
    }

    const guest = await GuestUser.findById(guestId);

    if (!guest) {
      return res
        .status(404)
        .json({ message: "Guest session not found. Please start again." });
    }

    if (guest.otpExpiresAt < new Date()) {
      return res
        .status(400)
        .json({ message: "OTP has expired. Please request a new one." });
    }

    if (guest.otp !== otp) {
      // Log failed OTP attempts for security monitoring.
      logger.warn('Failed OTP verification attempt', { guestId });
      return res.status(400).json({ message: "Invalid OTP." });
    }

    // Mark guest as verified
    guest.isVerified    = true;
    guest.otp           = undefined; // clear OTP from DB once used
    guest.otpExpiresAt  = undefined;
    await guest.save();

    // Issue a guest token — frontend uses this for the payment + appointment steps
    const token = generateToken(guest._id, "guest");

    return res.status(200).json({
      message: "OTP verified. Proceeding to payment.",
      token,
      guest: {
        _id:   guest._id,
        name:  guest.name,
        phone: guest.phone,
      },
    });
  } catch (error) {
    logger.error('verifyOtp failed', { guestId: req.body?.guestId, error });
    res.status(500).json({ message: clientMessage(error) });
  }
};

// @desc    Resend OTP for guest
// @route   POST /api/askdoc/resend-otp
// @access  Public
export const resendOtp = async (req, res) => {
  try {
    const { guestId } = req.body;

    const guest = await GuestUser.findById(guestId);
    if (!guest) {
      return res.status(404).json({ message: "Guest session not found." });
    }

    const otp = generateOtp();
    guest.otp          = otp;
    guest.otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
    await guest.save();

    await sendSms(
      guest.phone,
      `Your new AskDoc OTP is ${otp}. Valid for 10 minutes.`,
    );

    return res.status(200).json({ message: "OTP resent successfully." });
  } catch (error) {
    logger.error('resendOtp failed', { guestId: req.body?.guestId, error });
    res.status(500).json({ message: clientMessage(error) });
  }
};

// @desc    Select a doctor, create appointment + Zoom meeting
// @route   POST /api/askdoc/select-doctor
// @access  Private (Patient or Guest)
export const selectDoctor = async (req, res) => {
  try {
    const { doctorId, symptoms } = req.body;

    if (!doctorId) {
      return res.status(400).json({ message: "Doctor ID is required" });
    }

    // Fetch doctor with their user info for the meeting topic
    const doctor = await Doctor.findById(doctorId).populate(
      "user",
      "firstName lastName phone email",
    );
    if (!doctor) {
      return res.status(404).json({ message: "Doctor not found" });
    }

    if (!doctor.isOnline || !doctor.isVerified) {
      return res
        .status(400)
        .json({
          message: "This doctor is no longer available. Please select another.",
        });
    }

    // Resolve caller identity — guest or registered user
    const isGuest    = req.isGuest;
    const patientName = isGuest
      ? req.guest.name
      : `${req.user.firstName} ${req.user.lastName}`;
    const patientPhone = isGuest ? req.guest.phone : req.user.phone;

    // Create Zoom meeting
    const meeting = await createZoomMeeting({
      doctorName: `Dr. ${doctor.user.firstName} ${doctor.user.lastName}`,
      patientName,
    });

    // Create appointment record
    const appointmentData = {
      doctor:     doctor._id,
      date:       new Date(),
      timeSlot:   new Date().toTimeString().slice(0, 5), // current time as HH:MM
      symptoms:   symptoms || "",
      meetingId:  meeting.meetingId,
      meetingLink: meeting.joinUrl,
      startUrl:   meeting.startUrl,
      password:   meeting.password,
      provider:   meeting.provider,
      status:     "Accepted",
    };

    if (isGuest) {
      appointmentData.guestUser = req.guest._id;
    } else {
      appointmentData.patient = req.user.patientProfile;
    }

    const appointment = await Appointment.create(appointmentData);

    // ── Isolated notification calls ──────────────────────────────────────────
    // SMS/email failures must NOT cause the entire endpoint to fail — the Zoom
    // meeting and appointment are already created and the consultation can proceed.
    // Each channel is wrapped independently so one failure doesn't block others.

    // Notify patient via SMS
    try {
      await sendSms(
        patientPhone,
        `Your AskDoc consultation is ready. Join here: ${meeting.joinUrl}`,
      );
    } catch (smsErr) {
      logger.warn('selectDoctor: patient SMS notification failed', {
        appointmentId: appointment._id,
        error: smsErr,
      });
    }

    // Notify doctor via SMS with their host link
    try {
      await sendSms(
        doctor.user.phone,
        `New AskDoc consultation request from ${patientName}. Start here: ${meeting.startUrl}`,
      );
    } catch (smsErr) {
      logger.warn('selectDoctor: doctor SMS notification failed', {
        appointmentId: appointment._id,
        doctorId:      doctor._id,
        error: smsErr,
      });
    }

    // Notify patient via email (only if registered user — guests have no email)
    if (!isGuest && req.user.email) {
      try {
        await sendEmailNotification(
          req.user.email,
          "Your AskDoc Consultation is Ready",
          `Your consultation with Dr. ${doctor.user.firstName} ${doctor.user.lastName} is confirmed. Join here: ${meeting.joinUrl}`,
        );
      } catch (emailErr) {
        logger.warn('selectDoctor: patient email notification failed', {
          appointmentId: appointment._id,
          error: emailErr,
        });
      }
    }

    // Notify doctor via email
    if (doctor.user.email) {
      try {
        await sendEmailNotification(
          doctor.user.email,
          "New AskDoc Consultation Request",
          `You have a new instant consultation request from ${patientName}. Start here: ${meeting.startUrl}`,
        );
      } catch (emailErr) {
        logger.warn('selectDoctor: doctor email notification failed', {
          appointmentId: appointment._id,
          doctorId:      doctor._id,
          error: emailErr,
        });
      }
    }

    return res.status(201).json({
      message: "Consultation created successfully.",
      appointment: {
        _id:         appointment._id,
        meetingLink: meeting.joinUrl,
        password:    meeting.password,
        doctor: {
          name:           `Dr. ${doctor.user.firstName} ${doctor.user.lastName}`,
          specialization: doctor.specialization,
        },
      },
    });
  } catch (error) {
    logger.error('selectDoctor failed', {
      userId:   req.user?._id,
      guestId:  req.guest?._id,
      doctorId: req.body?.doctorId,
      error,
    });
    res.status(500).json({ message: clientMessage(error) });
  }
};
