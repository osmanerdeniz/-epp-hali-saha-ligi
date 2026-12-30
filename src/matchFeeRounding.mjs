// Round the total cost per payer upward to the next 25 TL increment.
// Work in integer kuruş to avoid rounding an exact multiple upward due to binary floating point.
export function roundMatchFee(total, participantCount) {
  if (!Number.isFinite(total) || total < 0 || !Number.isInteger(participantCount) || participantCount <= 0) return null;
  return Math.ceil(Math.round(total * 100) / (participantCount * 2500)) * 25;
}
