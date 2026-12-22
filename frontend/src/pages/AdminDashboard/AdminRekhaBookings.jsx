import { useLiveRevision } from '../../services/useLiveRevision';
import { useEffect, useState } from 'react';
import Sidebar from '../../components/common/Sidebar';
import { getAdminRekhaBookings } from '../../services/rekha.service';
import { formatHospitalAddress } from '../../utils/formatHospitalAddress';

const displayStatus = (value) => (value || 'unknown').replaceAll('_', ' ');

export default function AdminRekhaBookings() {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const liveRevision = useLiveRevision('rekha helpers');
  useEffect(() => {
    getAdminRekhaBookings().then(({ data }) => setBookings(data.bookings || []))
      .catch((requestError) => setError(requestError.response?.data?.message || 'Could not load Rekha bookings.'))
      .finally(() => setLoading(false));
  }, [liveRevision]);

  return <div className="flex min-h-screen bg-slate-50"><Sidebar /><main className="mx-auto w-full max-w-6xl flex-1 p-6 md:p-10">
    <p className="text-sm font-semibold uppercase tracking-widest text-blue-700">Oeja Rekha</p>
    <h1 className="mt-1 text-3xl font-bold text-slate-900">Booking operations</h1>
    <p className="mt-2 text-slate-600">Review booking holds, payment-confirmed visits and Helper assignments.</p>
    {error && <p role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-red-800">{error}</p>}
    {loading ? <p className="mt-6">Loading bookings…</p> : bookings.length ? <div className="mt-6 overflow-x-auto rounded-2xl border bg-white shadow-sm">
      <table className="w-full min-w-[980px] text-left text-sm"><thead className="bg-slate-100 text-slate-600"><tr><th className="p-4">Patient</th><th className="p-4">Visit</th><th className="p-4">Price</th><th className="p-4">Booking status</th><th className="p-4">Helper</th><th className="p-4">Offers / operations</th></tr></thead>
        <tbody className="divide-y">{bookings.map((booking) => <tr key={booking._id}>
          <td className="p-4 font-medium">{booking.patient?.user?.firstName} {booking.patient?.user?.lastName}</td>
          <td className="p-4"><strong>{booking.hospital?.name || 'Oeja Rekha Service'}</strong>{booking.hospital?.address && <p className="text-sm text-slate-600">{formatHospitalAddress(booking.hospital.address)}</p>}{booking.department} · {booking.date} at {booking.slotStart}<br /><span className="text-slate-500">{displayStatus(booking.durationCode)}</span></td>
          <td className="p-4">{booking.priceSnapshot ? `₹${(booking.priceSnapshot.totalAmountPaise / 100).toFixed(2)} ${booking.priceSnapshot.currency}` : 'No snapshot'}</td>
          <td className="p-4"><span className="capitalize">{displayStatus(booking.status)}</span>{booking.visitStatus && booking.visitStatus !== 'unassigned' && <span className="block capitalize text-xs text-blue-800">Visit: {displayStatus(booking.visitStatus)}</span>}{booking.status === 'pending_payment' && booking.expiresAt && <span className="block text-xs text-amber-800">Hold until {new Date(booking.expiresAt).toLocaleTimeString()}</span>}</td>
          <td className="p-4">{booking.helper?.user ? `${booking.helper.user.firstName} ${booking.helper.user.lastName}` : 'Unassigned'}</td>
          <td className="p-4"><span className="block capitalize">{displayStatus(booking.assignmentState)}</span>{booking.assignmentAlert && <strong className="mt-1 block text-xs text-rose-700">Operations alert: all three Helper offers failed</strong>}{booking.assignmentOffers?.length > 0 && <details className="mt-1"><summary className="cursor-pointer text-xs font-semibold text-blue-800">History ({booking.assignmentOffers.length})</summary><ul className="mt-2 space-y-2">{booking.assignmentOffers.map((offer) => <li key={offer._id} className="border-l-2 border-slate-200 pl-2 text-xs"><span className="font-semibold">Offer {offer.sequence}: {offer.helper?.user ? `${offer.helper.user.firstName} ${offer.helper.user.lastName}` : 'Helper'}</span><br /><span className="capitalize">{displayStatus(offer.state)}</span> · sent {new Date(offer.offeredAt).toLocaleString()}{offer.respondedAt && <> · closed {new Date(offer.respondedAt).toLocaleString()}</>}</li>)}</ul></details>}</td>
        </tr>)}</tbody>
      </table>
    </div> : <p className="mt-6 rounded-xl border bg-white p-6 text-slate-600">No Rekha bookings yet. Patient-created holds will appear here.</p>}
  </main></div>;
}
