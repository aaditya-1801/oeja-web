import axios from 'axios';

const baseURL =
  import.meta.env.VITE_API_URL ||
  import.meta.env.NEXT_PUBLIC_API_URL ||
  'http://localhost:5000/api';

const askdocApi = axios.create({
  baseURL,
  headers: {
    'Content-Type': 'application/json',
  },
});

const authHeaders = (token) => ({
  headers: {
    Authorization: `Bearer ${token}`,
  },
});

export const initAskDoc = async ({ name, phone }) => {
  const { data } = await askdocApi.post('/askdoc/init', { name, phone });
  return data;
};

export const verifyAskDocOtp = async ({ guestId, otp }) => {
  const { data } = await askdocApi.post('/askdoc/verify-otp', { guestId, otp });
  return data;
};

export const resendAskDocOtp = async ({ guestId }) => {
  const { data } = await askdocApi.post('/askdoc/resend-otp', { guestId });
  return data;
};

export const createAskDocPaymentOrder = async ({ token, amount }) => {
  const { data } = await askdocApi.post(
    '/payments/create-order',
    {
      appointmentId: null,
      amount,
    },
    authHeaders(token)
  );
  return data;
};

export const verifyAskDocPayment = async ({
  token,
  razorpay_order_id,
  razorpay_payment_id,
  razorpay_signature,
  paymentId,
}) => {
  const { data } = await askdocApi.post(
    '/payments/verify',
    {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      paymentId,
    },
    authHeaders(token)
  );
  return data;
};

export const getAvailableAskDocDoctors = async (token) => {
  const { data } = await askdocApi.get('/askdoc/doctors/available', authHeaders(token));
  return data;
};

export const selectAskDocDoctor = async ({ token, doctorId, symptoms }) => {
  const { data } = await askdocApi.post(
    '/askdoc/select-doctor',
    {
      doctorId,
      symptoms,
    },
    authHeaders(token)
  );
  return data;
};
