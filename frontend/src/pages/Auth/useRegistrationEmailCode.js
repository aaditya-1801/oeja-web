import { useState } from 'react';
import api from '../../services/api';

export function useRegistrationEmailCode(email, kind) {
  const address = email?.trim().toLowerCase();
  const [challenge, setChallenge] = useState(null);
  const [otp, setOtp] = useState('');
  const current = challenge?.address === address ? challenge : null;

  const reset = () => {
    setChallenge(null);
    setOtp('');
  };

  async function verify() {
    if (current?.verificationToken) return current.verificationToken;
    if (!current) {
      const { data } = await api.post('/auth/phone/email/registration', { email: address, kind });
      setOtp('');
      setChallenge({ address, token: data.challengeToken });
      return null;
    }
    const { data } = await api.post('/auth/phone/email/registration/verify', { challengeToken: current.token, otp });
    setChallenge({ ...current, verificationToken: data.verificationToken });
    setOtp('');
    return data.verificationToken;
  }

  return { address, otp, setOtp, reset, verify, awaitingCode: !!current && !current.verificationToken };
}
