import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Calendar,
  CheckCircle2,
  Clock,
  Lock,
  MapPin,
  MessageSquare,
  Plus,
  ShieldCheck,
} from 'lucide-react';
import Sidebar from '../../components/common/Sidebar';
import { cancelRekhaBooking, getMyRekhaBookings } from '../../services/rekha.service';

const rupees = (paise) => (Number.isSafeInteger(paise) ? `₹${(paise / 100).toFixed(2)}` : '—');

export default function RekhaBookingsPage() {
  const [bookings, setBookings] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = () =>
    getMyRekhaBookings()
      .then(({ data }) => setBookings(data.bookings || []))
      .catch(() => setError('Could not load your bookings.'))
      .finally(() => setLoading(false));

  useEffect(() => { load(); }, []);

  const cancel = async (id) => {
    setError('');
    try {
      await cancelRekhaBooking(id);
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not cancel this booking.');
    }
  };

  const activeBookings = bookings.filter(
    (b) => !['cancelled', 'expired', 'unfulfilled'].includes(b.status) && b.chatSession?.status !== 'closed',
  );
  const pastBookings = bookings.filter(
    (b) => ['cancelled', 'expired', 'unfulfilled'].includes(b.status) || b.chatSession?.status === 'closed',
  );

  const renderCard = (booking) => {
    const title = booking.hospitalName || booking.hospital?.name || 'Hospital Visit';
    const isClosed = booking.chatSession?.status === 'closed';
    const isConfirmed = booking.status === 'confirmed';

    return (
      <article
        key={booking._id}
        className="rounded-3xl border border-[#d2e2f3] bg-white p-5 shadow-sm transition hover:border-[#9ec0e6]"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-[#07112e]">{title}</h2>
              <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                isClosed
                  ? 'bg-slate-100 text-slate-600'
                  : isConfirmed
                    ? 'bg-emerald-50 text-emerald-700'
                    : booking.status === 'pending_payment'
                      ? 'bg-amber-50 text-amber-700'
                      : 'bg-red-50 text-red-700'
              }`}>
                {isClosed ? <Lock className="h-3 w-3" /> : <CheckCircle2 className="h-3 w-3" />}
                {isClosed ? 'Closed (Audited)' : booking.status.replace('_', ' ')}
              </span>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5 text-[#0047ab]" />
                {booking.date} at {booking.slotStart}
              </span>
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5 text-[#0047ab]" />
                {booking.expectedHours ? `${booking.expectedHours} hrs` : booking.durationCode?.replace('_', ' ')}
              </span>
              {booking.pickupAddress?.locality && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5 text-rose-500" />
                  {booking.pickupAddress.locality}
                </span>
              )}
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
              {booking.priceSnapshot && (
                <span className="rounded-lg bg-[#f3f8ff] px-2.5 py-1 font-semibold text-[#10265f]">
                  Upfront Deposit: {rupees(booking.priceSnapshot.totalAmountPaise)}
                </span>
              )}
              {booking.finalBill?.totalAmountPaise > 0 && (
                <span className="rounded-lg bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-800">
                  Final Bill: {rupees(booking.finalBill.totalAmountPaise)}
                </span>
              )}
              {booking.helper?.name ? (
                <span className="inline-flex items-center gap-1 rounded-lg bg-teal-50 px-2.5 py-1 font-semibold text-teal-800">
                  <ShieldCheck className="h-3.5 w-3.5" /> Helper: {booking.helper.name}
                </span>
              ) : isConfirmed ? (
                <span className="text-amber-700 font-medium">Waiting for a verified helper to accept…</span>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={`/patient/rekha/bookings/${booking._id}`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0047ab] px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-[#003a8c]"
            >
              <MessageSquare className="h-4 w-4" />
              {booking.status === 'pending_payment'
                ? 'Pay & Open Chat'
                : isClosed
                  ? 'View Chat & Bill'
                  : 'Open Live Chat'}
            </Link>
            {booking.status === 'pending_payment' && (
              <button
                type="button"
                onClick={() => cancel(booking._id)}
                className="rounded-xl border border-red-200 px-3.5 py-2.5 text-xs font-semibold text-red-700 hover:bg-red-50"
              >
                Cancel
              </button>
            )}
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="flex flex-col lg:flex-row min-h-screen bg-[#f3f8ff]">
      <Sidebar />
      <main className="mx-auto w-full max-w-5xl p-6 md:p-10">
        <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#0047ab]">Oeja Rekha</p>
            <h1 className="mt-1 text-3xl font-bold text-[#07112e]">My Rekha Bookings</h1>
            <p className="mt-1 text-sm text-slate-600">Open your live booking chat or review past audited sessions and bills.</p>
          </div>
          <Link
            to="/patient/rekha/book"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0047ab] px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-[#003a8c]"
          >
            <Plus className="h-4 w-4" /> Book Rekha Helper
          </Link>
        </div>

        {error && (
          <p role="alert" className="mb-4 rounded-2xl bg-red-50 p-4 text-sm font-medium text-red-800">
            {error}
          </p>
        )}

        {loading ? (
          <p className="rounded-2xl border bg-white p-8 text-slate-500">Loading your bookings…</p>
        ) : bookings.length === 0 ? (
          <div className="rounded-3xl border border-[#d2e2f3] bg-white p-10 text-center">
            <p className="text-base font-bold text-[#10265f]">No Rekha bookings yet</p>
            <p className="mt-1 text-sm text-slate-500">Need a trusted companion for a hospital visit? Book one in 30 seconds.</p>
            <Link
              to="/patient/rekha/book"
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#0047ab] px-5 py-2.5 text-sm font-bold text-white"
            >
              Book Rekha Helper
            </Link>
          </div>
        ) : (
          <div className="space-y-8">
            {activeBookings.length > 0 && (
              <section>
                <h2 className="mb-3 text-xs font-bold uppercase tracking-widest text-[#355276]">
                  Active Bookings ({activeBookings.length})
                </h2>
                <div className="space-y-4">{activeBookings.map(renderCard)}</div>
              </section>
            )}

            {pastBookings.length > 0 && (
              <section>
                <h2 className="mb-3 text-xs font-bold uppercase tracking-widest text-slate-500">
                  Booking History & Audited Chats ({pastBookings.length})
                </h2>
                <div className="space-y-4">{pastBookings.map(renderCard)}</div>
              </section>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
