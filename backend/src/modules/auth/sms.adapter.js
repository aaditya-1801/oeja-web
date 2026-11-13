export class SmsAdapter {
  #devInbox = [];
  constructor(env = process.env) {
    if (env.APP_ENV === 'production' && env.SMS_DRIVER === 'console') {
      throw new Error("FATAL: SMS_DRIVER cannot be set to 'console' in production environment!");
    }
    if (!['console', 'msg91'].includes(env.SMS_DRIVER)) throw new Error('SMS_DRIVER must be console or msg91');
    this.driver = env.SMS_DRIVER;
    this.env = env;
    if (this.driver === 'msg91' && (!env.MSG91_AUTH_KEY || !env.MSG91_TEMPLATE_ID || !env.MSG91_OTP_VARIABLE)) {
      throw new Error('MSG91_AUTH_KEY, MSG91_TEMPLATE_ID and MSG91_OTP_VARIABLE are required');
    }
  }

  getDevInbox() {
    const cutoff = Date.now() - 300_000;
    this.#devInbox = this.#devInbox.filter(entry => entry.sentAt > cutoff);
    return this.#devInbox.map(entry => ({ ...entry }));
  }

  async sendOtp(phone, otp) {
    if (this.driver === 'console') {
      this.getDevInbox();
      this.#devInbox.push({ phone, otp, sentAt: Date.now() });
      this.#devInbox = this.#devInbox.slice(-100);
      console.info(`[Dev SMS] ${phone}: ${otp}`);
      return;
    }
    const response = await fetch('https://control.msg91.com/api/v5/flow/', {
      method: 'POST', signal: AbortSignal.timeout(10_000),
      headers: { authkey: this.env.MSG91_AUTH_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ template_id: this.env.MSG91_TEMPLATE_ID, short_url: '0',
        recipients: [{ mobiles: phone.slice(1), [this.env.MSG91_OTP_VARIABLE]: otp }] }),
    });
    if (!response.ok) throw new Error('SMS provider rejected delivery');
    const body = await response.json();
    if (body.type !== 'success') throw new Error('SMS provider did not accept delivery');
  }
}
