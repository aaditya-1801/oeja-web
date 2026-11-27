// register our bridge URL with the ABDM sandbox gateway.
// Usage: npm run abdm:register-bridge   (needs ABDM_ENV=sandbox + ABDM_BRIDGE_URL, e.g. https://abdm.<oeja-domain>)
import dotenv from 'dotenv';
dotenv.config();
const { default: abdmConfig } = await import('../config/abdm.js');
const { default: abdmClient } = await import('../services/abdmClient.service.js');

if (!abdmConfig.enabled) throw new Error('ABDM_ENV is disabled.');
if (!abdmConfig.bridgeUrl) throw new Error('Set ABDM_BRIDGE_URL (your named Cloudflare tunnel URL) first.');
if (!/^https:\/\//.test(abdmConfig.bridgeUrl) && !abdmConfig.isMock) throw new Error('ABDM_BRIDGE_URL must be https.');

const url = abdmConfig.bridgeUrl.replace(/\/+$/, '');
console.log(`Checking ${url}/abdm/health ...`);
if (!abdmConfig.isMock) {
  const res = await fetch(`${url}/abdm/health`).catch((e) => ({ ok: false, status: e.message }));
  if (!res.ok) throw new Error(`Tunnel does not reach this server (${res.status}). Start the backend and the tunnel first.`);
}
console.log(await abdmClient.registerBridgeUrl(url));
