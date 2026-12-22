// Scheduled appointment pricing. AskDoc has its own checkout.
export const appointmentDurations = [5, 10, 15];

export function isConsultationAmount(value) {
  return typeof value === 'number' && value >= 0 &&
    Number.isSafeInteger(Math.round(value * 100)) &&
    Number(value.toFixed(2)) === value;
}

export function appointmentPricing(doctor, slotMinutes, mode) {
  const baseFee = mode === 'Offline' && doctor.consultationModes?.includes('Online') !== false
    ? doctor.clinicConsultationFee ?? doctor.consultationFee : doctor.consultationFee;
  if (!isConsultationAmount(baseFee)) return [];
  const addOns = [0, doctor.appointmentExtra5Fee, doctor.appointmentExtra10Fee];
  return appointmentDurations.flatMap((durationMinutes, index) => {
    const additionalFee = addOns[index];
    if (!isConsultationAmount(additionalFee) || durationMinutes > slotMinutes) return [];
    const totalPaise = Math.round(baseFee * 100) + Math.round(additionalFee * 100);
    return Number.isSafeInteger(totalPaise)
      ? [{ durationMinutes, baseFee, additionalFee, totalFee: totalPaise / 100 }]
      : [];
  });
}
