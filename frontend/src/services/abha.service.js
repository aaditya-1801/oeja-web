import api from "./api";

//  ABHA verify + link
export const getAbhaLink = async () => (await api.get("/abha/link")).data;
export const giveAbhaConsent = async () =>
  (await api.post("/abha/consent", { agree: true })).data;
export const startAbhaVerification = async ({ loginHint, abhaId, otpChannel }) =>
  (await api.post("/abha/verify/init", { loginHint, abhaId, otpChannel })).data;
export const confirmAbhaVerification = async (otp) =>
  (await api.post("/abha/verify/confirm", { otp })).data;
export const unlinkAbha = async () => (await api.delete("/abha/link")).data;
