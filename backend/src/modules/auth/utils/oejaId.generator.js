import crypto from 'node:crypto';
import Patient from '../../../../models/Patient.js';

export const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const randomOejaId = () => Array.from(crypto.randomBytes(10), byte => ALPHABET[byte & 31]).join('');

export async function generateUniqueOejaId(session = null) {
  for (;;) {
    const oejaId = randomOejaId();
    if (!await Patient.findOne({ oejaId }).session(session).select('_id').lean()) return oejaId;
  }
}
