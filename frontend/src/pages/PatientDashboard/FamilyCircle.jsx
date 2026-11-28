import Sidebar from '../../components/common/Sidebar';
import FamilyManagement from '../../components/family/FamilyManagement';

/**
 * Dedicated family management page.
 *
 * Uses the same shell as the patient dashboard so the sidebar, background and
 * typography stay consistent. The actual CRUD lives in `<FamilyManagement />`.
 */
const FamilyCircle = () => (
  <div className="flex bg-[#f3f8ff]" style={{ minHeight: '100vh' }}>
    <Sidebar />

    <div className="relative flex-1 overflow-hidden">
      <div className="absolute inset-0 bg-[linear-gradient(rgba(0,71,171,0.055)_1px,transparent_1px),linear-gradient(90deg,rgba(0,71,171,0.055)_1px,transparent_1px)] bg-[size:66px_66px]" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_82%_12%,rgba(20,163,151,0.16),transparent_30%),linear-gradient(110deg,#f8fbff_0%,#eef6ff_52%,#e9f8f6_100%)]" />

      <div className="relative p-8 overflow-y-auto">
        <div className="mx-auto max-w-5xl">
          <FamilyManagement />
        </div>
      </div>
    </div>
  </div>
);

export default FamilyCircle;
