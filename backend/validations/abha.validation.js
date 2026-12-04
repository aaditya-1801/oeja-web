import Joi from 'joi';

//  request schemas.
export const abhaConsentSchema = Joi.object({
  agree: Joi.boolean().valid(true).required().messages({
    'any.only': 'You must agree to the ABHA consent to continue.',
  }),
});

export const abhaVerifyInitSchema = Joi.object({
  loginHint: Joi.string().valid('abha-number', 'abha-address').required(),
  abhaId: Joi.string()
    .trim()
    .required()
    .when('loginHint', {
      is: 'abha-number',
      then: Joi.string().pattern(/^\d{2}-?\d{4}-?\d{4}-?\d{4}$/).messages({
        'string.pattern.base': 'ABHA number must be 14 digits, e.g. 91-1234-5678-9012.',
      }),
      otherwise: Joi.string().pattern(/^[a-zA-Z0-9][a-zA-Z0-9._]{2,31}@(sbx|abdm)$/i).messages({
        'string.pattern.base': 'ABHA address must look like name@sbx (sandbox) or name@abdm.',
      }),
    }),
  otpChannel: Joi.string().valid('mobile', 'aadhaar').default('mobile'),
});

export const abhaVerifyConfirmSchema = Joi.object({
  otp: Joi.string().trim().pattern(/^\d{6}$/).required().messages({
    'string.pattern.base': 'OTP must be 6 digits.',
  }),
});
