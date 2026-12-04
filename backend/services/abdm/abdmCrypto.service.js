import crypto from 'node:crypto';

const X25519_SPKI_PREFIX = Buffer.from('302a300506032b656e032100', 'hex');
const X25519_PKCS8_PREFIX = Buffer.from('302e020100300506032b656e04220420', 'hex');

const xorBuffers = (a, b) => {
  if (a.length !== b.length) {
    throw new Error('Nonce buffers must be equal length for XOR.');
  }
  const out = Buffer.alloc(a.length);
  for (let i = 0; i < a.length; i += 1) {
    out[i] = a[i] ^ b[i];
  }
  return out;
};

/**
 * Generates an ABDM Fidelius-compatible ephemeral X25519 keypair + 32-byte nonce.
 */
export const generateAbdmKeyMaterial = () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('x25519');
  const pubDer = publicKey.export({ type: 'spki', format: 'der' });
  const privDer = privateKey.export({ type: 'pkcs8', format: 'der' });

  // Raw 32-byte keys (interoperable with Fidelius / Curve25519)
  const rawPub = pubDer.subarray(pubDer.length - 32);
  const rawPriv = privDer.subarray(privDer.length - 32);
  const nonce = crypto.randomBytes(32);

  return {
    publicKeyBase64: rawPub.toString('base64'),
    privateKeyBase64: rawPriv.toString('base64'),
    nonceBase64: nonce.toString('base64'),
  };
};

const importX25519Public = (base64Key) => {
  const raw = Buffer.from(base64Key, 'base64');
  const der = raw.length === 32 ? Buffer.concat([X25519_SPKI_PREFIX, raw]) : raw;
  return crypto.createPublicKey({ key: der, format: 'der', type: 'spki' });
};

const importX25519Private = (base64Key) => {
  const raw = Buffer.from(base64Key, 'base64');
  const der = raw.length === 32 ? Buffer.concat([X25519_PKCS8_PREFIX, raw]) : raw;
  return crypto.createPrivateKey({ key: der, format: 'der', type: 'pkcs8' });
};

/**
 * Derives a 32-byte AES-256-GCM key and 12-byte IV via X25519 ECDH + XOR(nonces) + HKDF-SHA256.
 */
export const deriveFideliusSessionKey = ({
  privateKeyBase64,
  peerPublicKeyBase64,
  senderNonceBase64,
  receiverNonceBase64,
}) => {
  const privateKey = importX25519Private(privateKeyBase64);
  const peerPublicKey = importX25519Public(peerPublicKeyBase64);

  const sharedSecret = crypto.diffieHellman({
    privateKey,
    publicKey: peerPublicKey,
  });

  const senderNonce = Buffer.from(senderNonceBase64, 'base64');
  const receiverNonce = Buffer.from(receiverNonceBase64, 'base64');
  const xorNonce = xorBuffers(senderNonce, receiverNonce);

  const salt = xorNonce.subarray(0, 20);
  const iv = xorNonce.subarray(xorNonce.length - 12);

  const aesKey = Buffer.from(
    crypto.hkdfSync('sha256', sharedSecret, salt, Buffer.from('oeja-abdm-fidelius'), 32)
  );

  return { aesKey, iv };
};

/**
 * Encrypts a FHIR bundle (HIP M2 outbound or HIU M3 test transfer) with AES-256-GCM.
 */
export const encryptAbdmPayload = ({
  payload,
  receiverPublicKeyBase64,
  receiverNonceBase64,
}) => {
  const senderKeys = generateAbdmKeyMaterial();
  const { aesKey, iv } = deriveFideliusSessionKey({
    privateKeyBase64: senderKeys.privateKeyBase64,
    peerPublicKeyBase64: receiverPublicKeyBase64,
    senderNonceBase64: senderKeys.nonceBase64,
    receiverNonceBase64,
  });

  const plaintext = Buffer.from(
    typeof payload === 'string' ? payload : JSON.stringify(payload),
    'utf8'
  );
  const cipher = crypto.createCipheriv('aes-256-gcm', aesKey, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  const combined = Buffer.concat([ciphertext, authTag]);

  return {
    encryptedData: combined.toString('base64'),
    keyMaterial: {
      cryptoAlg: 'ECDH',
      curve: 'Curve25519',
      dhPublicKey: {
        expiry: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        parameters: 'Curve25519/32byte random key',
        keyValue: senderKeys.publicKeyBase64,
      },
      nonce: senderKeys.nonceBase64,
    },
  };
};

/**
 * Decrypts an ABDM AES-256-GCM encrypted FHIR bundle (HIU M3 inbound).
 */
export const decryptAbdmPayload = ({
  encryptedData,
  senderPublicKeyBase64,
  senderNonceBase64,
  receiverPrivateKeyBase64,
  receiverNonceBase64,
}) => {
  const { aesKey, iv } = deriveFideliusSessionKey({
    privateKeyBase64: receiverPrivateKeyBase64,
    peerPublicKeyBase64: senderPublicKeyBase64,
    senderNonceBase64,
    receiverNonceBase64,
  });

  const combined = Buffer.from(encryptedData, 'base64');
  if (combined.length <= 16) {
    throw new Error('Encrypted payload is malformed or truncated.');
  }
  const authTag = combined.subarray(combined.length - 16);
  const ciphertext = combined.subarray(0, combined.length - 16);

  const decipher = crypto.createDecipheriv('aes-256-gcm', aesKey, iv);
  decipher.setAuthTag(authTag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString(
    'utf8'
  );

  try {
    return JSON.parse(plaintext);
  } catch {
    return plaintext;
  }
};
