/** Sign-in and phone verification codes are six digits everywhere they are typed. */
export const OTP_LENGTH = 6;
export const OTP_SLOTS = Array.from({ length: OTP_LENGTH }, (_, index) => index);
export const otpDigits = (raw: string) => raw.replace(/\D/g, '').slice(0, OTP_LENGTH);
export const otpComplete = (code: string) => otpDigits(code).length === OTP_LENGTH && code.length === OTP_LENGTH;
