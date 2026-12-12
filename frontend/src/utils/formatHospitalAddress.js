export const formatHospitalAddress = (address) => (
  [address?.line1, address?.line2, address?.city, address?.state, address?.pinCode].filter(Boolean).join(', ')
);
