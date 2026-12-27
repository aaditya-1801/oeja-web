import AskDocCheckout from '../models/AskDocCheckout.js';
import Payment from '../models/Payment.js';
import { renderSummaryPdfBuffer } from './abdm/abdmFhir.service.js';

const inr = value => 'INR ' + value.toFixed(2);

async function receiptPaymentLines(appointment, askDoc) {
  const demo = appointment.demoPayment;
  if (demo?.method === 'free') return [['Amount paid', inr(0)], ['Payment', 'No payment required']];
  if (demo) {
    return [
      ['Simulated payment', inr(demo.amount)],
      ['Amount charged', inr(0)],
      ['Demo reference', demo.reference],
    ];
  }
  const owner = appointment.patient?._id ? { patient: appointment.patient._id } : { guestUser: appointment.guestUser._id };
  // AskDoc's verified checkout stores paise. Legacy Appointment Payment documents store rupees.
  if (askDoc) {
    const checkout = await AskDocCheckout.findOne({
      _id: appointment._id, ...owner, status: 'confirmed',
      paymentId: { $type: 'string', $ne: '' },
    }).select('amount paymentId').lean();
    if (checkout && Number.isSafeInteger(checkout.amount) && checkout.amount > 0) {
      return [['Amount paid', inr(checkout.amount / 100)], ['Razorpay reference', checkout.paymentId]];
    }
  }
  const payment = await Payment.findOne({
    appointment: appointment._id, ...owner, currency: 'INR', status: 'Completed',
    razorpayPaymentId: { $type: 'string', $ne: '' },
  }).sort({ createdAt: -1 }).select('amount razorpayPaymentId').lean();
  if (payment && Number.isFinite(payment.amount) && payment.amount > 0) {
    return [['Amount paid', inr(payment.amount)], ['Razorpay reference', payment.razorpayPaymentId]];
  }
  return [['Payment', 'No verified payment recorded for this appointment']];
}

export async function completionMail(appointment) {
  const patient = appointment.patient?.user;
  const guest = appointment.guestUser;
  const recipient = patient?.email ? patient : !appointment.patient && guest?.isVerified && guest.email ? guest : null;
  if (!recipient) return null;

  const askDoc = appointment.testName === 'AskDoc consultation';
  const kind = askDoc ? 'AskDoc consultation' : 'Online consultation';
  const name = [appointment.doctor?.user?.firstName, appointment.doctor?.user?.lastName].filter(Boolean).join(' ');
  const doctor = name ? 'Dr. ' + name : 'your doctor';
  const date = appointment.date.toLocaleDateString('en-IN', {
    timeZone: askDoc ? 'Asia/Kolkata' : 'UTC', dateStyle: 'medium',
  });
  const subject = kind + ' completed | Oeja SwasthSetu';
  const lines = [
    ['Visit', kind],
    ['Doctor', doctor],
    ['Appointment', date + ' at ' + appointment.timeSlot + ' IST'],
    ['Booking reference', String(appointment._id)],
    ...await receiptPaymentLines(appointment, askDoc),
  ];
  const content = await renderSummaryPdfBuffer({
    title: 'Consultation receipt',
    lines: lines.map(([label, value]) => label + ': ' + value),
    footer: 'Keep this receipt for your records.',
  });
  return {
    from: { name: 'Oeja SwasthSetu', address: process.env.EMAIL_USER },
    to: { address: recipient.email },
    subject,
    text: [
      'Hello ' + (recipient.firstName || recipient.name || 'there') + ',',
      'Your ' + kind.toLowerCase() + ' with ' + doctor + ' is complete.',
      patient && 'Open My Appointments in the Oeja SwasthSetu app to rate your doctor.',
      'Your consultation receipt is attached.',
      'Oeja SwasthSetu',
    ].filter(Boolean).join('\n\n'),
    attachments: [{ filename: 'Oeja-consultation-' + appointment._id + '.pdf', content, contentType: 'application/pdf' }],
    messageId: '<appointment-completion-' + appointment._id + '@oeja.local>',
  };
}
