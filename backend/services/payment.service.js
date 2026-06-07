import Razorpay from 'razorpay';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '../../backend-.env') });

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

export const isRazorpayMock =
  process.env.RAZORPAY_MOCK === 'true' ||
  RAZORPAY_KEY_ID.includes('placeholder') ||
  RAZORPAY_KEY_SECRET.includes('placeholder');