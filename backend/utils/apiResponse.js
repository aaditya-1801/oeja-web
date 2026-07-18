/**
 * Standardised API response helpers.
 *
 * Usage:
 *   import { apiSuccess, apiError } from '../utils/apiResponse.js';
 *   return apiSuccess(res, 201, 'User created', { user });
 *   return apiError(res, 404, 'Not found');
 */

/**
 * Send a success response.
 * @param {import('express').Response} res
 * @param {number} statusCode  HTTP status (default 200)
 * @param {string} message     Human-readable message
 * @param {object} [data]      Optional payload
 */
export const apiSuccess = (res, statusCode = 200, message = 'OK', data = undefined) => {
  const body = { success: true, message };
  if (data !== undefined) body.data = data;
  return res.status(statusCode).json(body);
};

/**
 * Send an error response.
 * In production the raw error detail is suppressed to avoid information leakage.
 * @param {import('express').Response} res
 * @param {number} statusCode  HTTP status (default 500)
 * @param {string} message     Client-safe message
 * @param {Array}  [errors]    Optional validation errors array
 */
export const apiError = (res, statusCode = 500, message = 'Internal Server Error', errors = undefined) => {
  const body = { success: false, message };
  if (errors !== undefined) body.errors = errors;
  return res.status(statusCode).json(body);
};
