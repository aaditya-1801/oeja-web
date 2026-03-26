import Razorpay from 'razorpay';
import dotenv from 'dotenv';

dotenv.config(); 

const { RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET } = {
  RAZORPAY_KEY_ID: process.env.RAZORPAY_KEY_ID,
  RAZORPAY_KEY_SECRET: process.env.RAZORPAY_KEY_SECRET
};

if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET) {
  throw new Error(
    'Razorpay config error: set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in .env'
  );
}

export const razorpayInstance = new Razorpay({
  key_id: RAZORPAY_KEY_ID,
  key_secret: RAZORPAY_KEY_SECRET,
});