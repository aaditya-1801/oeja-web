import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ClipboardPlus } from 'lucide-react';
import {
  createAskDocPaymentOrder,
  getAvailableAskDocDoctors,
  initAskDoc,
  resendAskDocOtp,
  selectAskDocDoctor,
  verifyAskDocOtp,
  verifyAskDocPayment,
} from '../../services/askdoc.service';
import { clearAskDocToken, getAskDocToken, setAskDocToken } from '../../utils/askdocSession';
import { loadRazorpaySdk, openRazorpayCheckout } from '../../utils/razorpay';
import AskDocAlerts from './components/AskDocAlerts';
import AskDocHeader from './components/AskDocHeader';
import StepConfirmation from './components/StepConfirmation';
import StepDoctorSelection from './components/StepDoctorSelection';
import StepOtpVerification from './components/StepOtpVerification';
import StepPayment from './components/StepPayment';
import StepUserDetails from './components/StepUserDetails';
import {
  CONSULTATION_FEE,
  extractError,
  normalizePhone,
  OTP_LENGTH,
  PAYMENT_TEST_MODE,
} from './askdoc.constants';

const AskDocPage = () => {
  const [currentStep, setCurrentStep] = useState(1);
  const [form, setForm] = useState({ name: '', phone: '', symptoms: '' });
  const [guestId, setGuestId] = useState('');
  const [otpDigits, setOtpDigits] = useState(Array(OTP_LENGTH).fill(''));
  const [token, setToken] = useState('');
  const [doctors, setDoctors] = useState([]);
  const [consultation, setConsultation] = useState(null);
  const [paymentMeta, setPaymentMeta] = useState({ paymentId: '', orderId: '' });
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [loading, setLoading] = useState({
    init: false,
    verifyOtp: false,
    resendOtp: false,
    payment: false,
    doctors: false,
    selectingDoctorId: '',
  });

  const otpRefs = useRef([]);
  const doctorsFetchedRef = useRef(false);

  const otpValue = useMemo(() => otpDigits.join(''), [otpDigits]);

  useEffect(() => {
    const savedToken = getAskDocToken();
    if (!savedToken) return;

    setToken(savedToken);
    setCurrentStep(3);
    setSuccess(
      PAYMENT_TEST_MODE
        ? 'Resumed your AskDoc session. Razorpay payment is bypassed in development mode.'
        : 'Resumed your AskDoc session. Continue with payment to proceed.'
    );
  }, []);

  useEffect(() => {
    if (currentStep !== 2) return;
    otpRefs.current[0]?.focus();
  }, [currentStep]);

  useEffect(() => {
    if (currentStep !== 4 || !token || doctorsFetchedRef.current) return;

    const loadDoctors = async () => {
      setLoading((prev) => ({ ...prev, doctors: true }));
      setError('');
      try {
        const response = await getAvailableAskDocDoctors(token);
        setDoctors(response?.doctors || []);
        doctorsFetchedRef.current = true;
      } catch (apiError) {
        setError(extractError(apiError, 'Failed to fetch available doctors.'));
      } finally {
        setLoading((prev) => ({ ...prev, doctors: false }));
      }
    };

    loadDoctors();
  }, [currentStep, token]);

  const updateFormField = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleBack = () => {
    setError('');
    setSuccess('');

    if (currentStep <= 1) return;
    if (currentStep === 3 && !guestId) {
      setCurrentStep(1);
      return;
    }

    setCurrentStep((prev) => Math.max(1, prev - 1));
  };

  const handleInitSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setSuccess('');

    if (!form.name.trim()) {
      setError('Please enter your full name.');
      return;
    }

    if (normalizePhone(form.phone).length !== 10) {
      setError('Please enter a valid 10-digit mobile number.');
      return;
    }

    setLoading((prev) => ({ ...prev, init: true }));
    try {
      const response = await initAskDoc({
        name: form.name.trim(),
        phone: normalizePhone(form.phone),
      });

      if (response?.isRegistered && response?.token) {
        setToken(response.token);
        setAskDocToken(response.token);
        setGuestId('');
        setCurrentStep(3);
        setSuccess('Welcome back. OTP skipped for your registered account.');
        return;
      }

      if (response?.guestId) {
        setGuestId(response.guestId);
        setCurrentStep(2);
        setSuccess(response?.message || 'OTP sent to your mobile number.');
        return;
      }

      setError('Unable to start AskDoc flow. Please try again.');
    } catch (apiError) {
      setError(extractError(apiError, 'Unable to send OTP right now.'));
    } finally {
      setLoading((prev) => ({ ...prev, init: false }));
    }
  };

  const handleOtpChange = (index, rawValue) => {
    const value = rawValue.replace(/\D/g, '').slice(-1);
    const nextOtp = [...otpDigits];
    nextOtp[index] = value;
    setOtpDigits(nextOtp);

    if (value && index < OTP_LENGTH - 1) {
      otpRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index, event) => {
    if (event.key === 'Backspace' && !otpDigits[index] && index > 0) {
      otpRefs.current[index - 1]?.focus();
    }
  };

  const handleOtpPaste = (event) => {
    event.preventDefault();
    const pastedDigits = event.clipboardData
      .getData('text')
      .replace(/\D/g, '')
      .slice(0, OTP_LENGTH)
      .split('');

    if (!pastedDigits.length) return;

    const nextOtp = Array(OTP_LENGTH).fill('');
    pastedDigits.forEach((digit, idx) => {
      nextOtp[idx] = digit;
    });
    setOtpDigits(nextOtp);

    const focusIndex = Math.min(pastedDigits.length, OTP_LENGTH - 1);
    otpRefs.current[focusIndex]?.focus();
  };

  const handleVerifyOtp = async (event) => {
    event.preventDefault();
    setError('');
    setSuccess('');

    if (!guestId) {
      setError('Guest session missing. Please restart from Step 1.');
      return;
    }

    if (otpValue.length !== OTP_LENGTH) {
      setError('Please enter the full 6-digit OTP.');
      return;
    }

    setLoading((prev) => ({ ...prev, verifyOtp: true }));
    try {
      const response = await verifyAskDocOtp({ guestId, otp: otpValue });
      if (!response?.token) {
        setError('OTP verified but token not received. Please retry.');
        return;
      }

      setToken(response.token);
      setAskDocToken(response.token);
      setCurrentStep(3);
      setSuccess(response?.message || 'OTP verified successfully.');
    } catch (apiError) {
      setError(extractError(apiError, 'OTP verification failed.'));
    } finally {
      setLoading((prev) => ({ ...prev, verifyOtp: false }));
    }
  };

  const handleResendOtp = async () => {
    setError('');
    setSuccess('');

    if (!guestId) {
      setError('Guest session missing. Please restart from Step 1.');
      return;
    }

    setLoading((prev) => ({ ...prev, resendOtp: true }));
    try {
      const response = await resendAskDocOtp({ guestId });
      setOtpDigits(Array(OTP_LENGTH).fill(''));
      setSuccess(response?.message || 'OTP resent successfully.');
      otpRefs.current[0]?.focus();
    } catch (apiError) {
      setError(extractError(apiError, 'Unable to resend OTP right now.'));
    } finally {
      setLoading((prev) => ({ ...prev, resendOtp: false }));
    }
  };

  const handlePayment = async () => {
    setError('');
    setSuccess('');

    if (!token) {
      setError('Session token missing. Please restart AskDoc flow.');
      return;
    }

    if (PAYMENT_TEST_MODE) {
      setPaymentMeta({
        paymentId: `dev_bypass_payment_${Date.now()}`,
        orderId: `dev_bypass_order_${Date.now()}`,
      });
      setCurrentStep(4);
      setSuccess('Dev mode: Razorpay payment bypassed. Choose your doctor now.');
      return;
    }

    const razorpayKey =
      import.meta.env.VITE_RAZORPAY_KEY_ID || import.meta.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;

    if (!razorpayKey) {
      setError('Razorpay key is missing. Please configure VITE_RAZORPAY_KEY_ID.');
      return;
    }

    setLoading((prev) => ({ ...prev, payment: true }));

    try {
      const sdkLoaded = await loadRazorpaySdk();
      if (!sdkLoaded) {
        setError('Unable to load Razorpay checkout. Please check your connection and retry.');
        return;
      }

      const orderResponse = await createAskDocPaymentOrder({
        token,
        amount: CONSULTATION_FEE,
      });

      const order = orderResponse?.order;
      const paymentId = orderResponse?.paymentId;

      if (!order?.id || !paymentId) {
        setError('Payment order creation failed. Please try again.');
        return;
      }

      setPaymentMeta({ paymentId, orderId: order.id });

      setLoading((prev) => ({ ...prev, payment: false }));

      const paymentResult = await openRazorpayCheckout({
        key: razorpayKey,
        amount: order.amount,
        currency: order.currency,
        name: 'Oeja SwasthSetu',
        description: 'AskDoc Instant Consultation',
        order_id: order.id,
        prefill: {
          name: form.name,
          contact: normalizePhone(form.phone),
        },
        notes: {
          source: 'askdoc',
        },
        theme: {
          color: '#2563eb',
        },
      });

      setLoading((prev) => ({ ...prev, payment: true }));

      await verifyAskDocPayment({
        token,
        razorpay_order_id: paymentResult.razorpay_order_id,
        razorpay_payment_id: paymentResult.razorpay_payment_id,
        razorpay_signature: paymentResult.razorpay_signature,
        paymentId,
      });

      setCurrentStep(4);
      setSuccess('Payment verified successfully. Choose your doctor now.');
    } catch (apiError) {
      setError(extractError(apiError, 'Payment failed. Please try again.'));
    } finally {
      setLoading((prev) => ({ ...prev, payment: false }));
    }
  };

  const handleSelectDoctor = async (doctorId) => {
    setError('');
    setSuccess('');

    if (!token) {
      setError('Session token missing. Please restart AskDoc flow.');
      return;
    }

    setLoading((prev) => ({ ...prev, selectingDoctorId: doctorId }));

    try {
      const response = await selectAskDocDoctor({
        token,
        doctorId,
        symptoms: form.symptoms?.trim() || '',
      });

      if (!response?.appointment?.meetingLink) {
        setError('Consultation created but meeting details were missing. Please retry.');
        return;
      }

      setConsultation(response.appointment);
      setCurrentStep(5);
      clearAskDocToken();
      setToken('');
      setSuccess('Consultation is ready. Join using the link below.');
    } catch (apiError) {
      setError(extractError(apiError, 'Unable to connect with doctor right now.'));
    } finally {
      setLoading((prev) => ({ ...prev, selectingDoctorId: '' }));
    }
  };

  const renderCurrentStep = () => {
    switch (currentStep) {
      case 1:
        return (
          <StepUserDetails
            form={form}
            loadingInit={loading.init}
            onSubmit={handleInitSubmit}
            onFieldChange={updateFormField}
          />
        );
      case 2:
        return (
          <StepOtpVerification
            otpDigits={otpDigits}
            loading={loading}
            normalizedPhone={normalizePhone(form.phone)}
            otpRefs={otpRefs}
            onPaste={handleOtpPaste}
            onChange={handleOtpChange}
            onKeyDown={handleOtpKeyDown}
            onSubmit={handleVerifyOtp}
            onResend={handleResendOtp}
          />
        );
      case 3:
        return (
          <StepPayment
            consultationFee={CONSULTATION_FEE}
            isPaymentTestMode={PAYMENT_TEST_MODE}
            loadingPayment={loading.payment}
            orderId={paymentMeta.orderId}
            onPay={handlePayment}
          />
        );
      case 4:
        return (
          <StepDoctorSelection
            loading={loading}
            doctors={doctors}
            consultationFee={CONSULTATION_FEE}
            onSelect={handleSelectDoctor}
          />
        );
      case 5:
        return <StepConfirmation consultation={consultation} />;
      default:
        return (
          <StepUserDetails
            form={form}
            loadingInit={loading.init}
            onSubmit={handleInitSubmit}
            onFieldChange={updateFormField}
          />
        );
    }
  };

  return (
    <div className="min-h-screen oeja-grid-surface py-10 sm:py-14 px-4">
      <div className="max-w-3xl mx-auto">
        <div className="mb-6 flex items-center justify-between gap-4">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.08em] text-[#475b75] hover:text-[#07112e]"
          >
            <ArrowLeft className="w-4 h-4" /> Back to Home
          </Link>
          <span className="inline-flex items-center gap-2 rounded-full border border-[#bae6df] bg-[#f0fdfa] px-3 py-1 text-[11px] font-bold uppercase tracking-[0.12em] text-[#0f766e]">
            AskDoc Instant Consult
          </span>
        </div>

        <section className="rounded-2xl bg-white border border-[#d5e2f0] shadow-[0_20px_56px_rgba(7,17,46,0.08)] overflow-hidden">
          <AskDocHeader currentStep={currentStep} onBack={handleBack} />

          <div className="px-5 sm:px-8 py-6 sm:py-8">
            <AskDocAlerts error={error} success={success} />

            {renderCurrentStep()}
          </div>
        </section>

        <p className="mt-5 text-center text-xs text-[#647892] flex items-center justify-center gap-1.5">
          <ClipboardPlus className="w-4 h-4 text-[#0d9488]" /> Your details are encrypted and used strictly for this clinical consultation.
        </p>
      </div>
    </div>
  );
};

export default AskDocPage;
