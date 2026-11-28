import { useCallback, useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import { ChevronDown, Loader2, Settings2, ShieldCheck, Users } from 'lucide-react';
import { getFamilyContext, getFamilyMembers } from '../../services/family.service';
import {
  setActingForId,
  setFamilyContext,
  setFamilyError,
  setFamilyLoading,
  setFamilyOverview,
} from '../../store/slices/familySlice';

/**
 * Phase 5 — family context switcher for the patient dashboard.
 *
 * The selected profile id is stored in Redux and localStorage; the axios
 * interceptor forwards it as `X-Acting-For`. The server re-authorizes the link on
 * every request, so changing this value can never expose a profile the account
 * does not own. When the server rejects a selection (revoked link, another
 * account) the UI reverts immediately instead of showing a stale context.
 */
const FamilyContextSwitcher = () => {
  const dispatch = useDispatch();
  const { user } = useSelector((state) => state.auth);
  const { members, pendingInvites, context, actingForId, isLoading, error } = useSelector(
    (state) => state.family
  );
  const [isSwitching, setIsSwitching] = useState(false);

  const selfLabel = user?.firstName ? `${user.firstName} (you)` : 'You';

  const selectedMember = members.find(
    (member) => String(member.profile?._id) === String(actingForId)
  );
  const activeLabel = selectedMember?.profile?.name || selfLabel;

  // Load the circle once per mount, then verify the persisted selection. A stale
  // id (revoked link, different account on this browser) is dropped silently.
  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      dispatch(setFamilyLoading(true));
      try {
        const overview = await getFamilyMembers();
        if (cancelled) return;
        dispatch(setFamilyOverview(overview));

        try {
          const resolved = await getFamilyContext();
          if (!cancelled) dispatch(setFamilyContext(resolved));
        } catch (contextError) {
          if (cancelled) return;
          // 403/404 mean the stored id is no longer valid for this account.
          if ([403, 404].includes(contextError?.response?.status)) {
            dispatch(setActingForId(null));
          }
          dispatch(setFamilyContext(null));
        }
      } catch (loadError) {
        if (cancelled) return;
        dispatch(
          setFamilyError(
            loadError?.response?.data?.message || 'Could not load your family circle'
          )
        );
      } finally {
        if (!cancelled) dispatch(setFamilyLoading(false));
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [dispatch]);

  const handleChange = useCallback(
    async (event) => {
      const nextId = event.target.value || null;
      const previousId = actingForId;

      // The reducer persists synchronously, so the request below already carries
      // the new header. Redux dispatch is synchronous by contract.
      dispatch(setActingForId(nextId));
      dispatch(setFamilyError(''));
      setIsSwitching(true);

      try {
        const resolved = await getFamilyContext();
        dispatch(setFamilyContext(resolved));
      } catch (switchError) {
        // Revert both the store and localStorage — never keep a rejected context.
        dispatch(setActingForId(previousId));
        dispatch(
          setFamilyError(
            switchError?.response?.data?.message || 'That profile is not available'
          )
        );
      } finally {
        setIsSwitching(false);
      }
    },
    [actingForId, dispatch]
  );

  // Nothing to switch between yet: the bar still explains the state quietly.
  const hasChoices = members.length > 0;

  return (
    <div
      className="mt-5 rounded-2xl bg-white/86 backdrop-blur px-5 py-3.5"
      style={{ border: '1px solid #cfe0f3', boxShadow: '0 12px 32px rgba(0,71,171,0.06)' }}
    >
      <div className="flex flex-wrap items-center gap-3">
        <span className="p-2 rounded-xl" style={{ background: '#e8f2ff' }}>
          <Users className="w-4 h-4" style={{ color: '#0047ab' }} />
        </span>

        <div className="min-w-0">
          <p
            className="text-[10px] font-bold uppercase tracking-widest"
            style={{ color: '#60748f', fontFamily: "'DM Sans', sans-serif" }}
          >
            Acting for
          </p>
          <p
            className="text-sm font-semibold truncate"
            style={{ color: '#07112e', fontFamily: "'DM Sans', sans-serif" }}
          >
            {activeLabel}
          </p>
        </div>

        {context?.isSelf === false && (
          <span
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest"
            style={{ background: '#ddf7f4', color: '#0f8f84', border: '1px solid rgba(15,143,132,0.22)' }}
          >
            <ShieldCheck className="w-3 h-3" />
            Family context
          </span>
        )}

        <div className="relative ml-auto">
          <select
            aria-label="Select the profile you are acting for"
            value={actingForId || ''}
            onChange={handleChange}
            disabled={isLoading || isSwitching}
            className="appearance-none pr-9 pl-3.5 py-2 rounded-xl text-sm font-semibold bg-white focus:outline-none focus:ring-2 disabled:opacity-60"
            style={{
              border: '1px solid #cfe0f3',
              color: '#0c2a4d',
              fontFamily: "'DM Sans', sans-serif",
              minWidth: 190,
            }}
          >
            <option value="">{selfLabel}</option>
            {members.map((member) => (
              <option key={String(member.linkId)} value={String(member.profile?._id)}>
                {member.profile?.name || 'Family member'}
              </option>
            ))}
          </select>

          {isLoading || isSwitching ? (
            <Loader2
              className="w-4 h-4 animate-spin absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
              style={{ color: '#0047ab' }}
            />
          ) : (
            <ChevronDown
              className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
              style={{ color: '#60748f' }}
            />
          )}
        </div>

        <Link
          to="/patient/family"
          className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-[11px] font-bold uppercase tracking-widest transition-colors hover:bg-[#f3f8ff]"
          style={{
            borderColor: '#cfe0f3',
            color: '#0047ab',
            fontFamily: "'DM Sans', sans-serif",
          }}
        >
          <Settings2 className="w-3.5 h-3.5" />
          Manage
        </Link>
      </div>

      {!isLoading && !hasChoices && (
        <p
          className="mt-2.5 text-xs leading-relaxed"
          style={{ color: '#60748f', fontFamily: "'DM Sans', sans-serif" }}
        >
          Add a child or dependent profile to manage their care from this dashboard.
        </p>
      )}

      {pendingInvites.length > 0 && (
        <p
          className="mt-2.5 text-xs leading-relaxed"
          style={{ color: '#60748f', fontFamily: "'DM Sans', sans-serif" }}
        >
          {pendingInvites.length} family invitation{pendingInvites.length > 1 ? 's' : ''} awaiting
          acceptance.
        </p>
      )}

      {error && (
        <p className="mt-2.5 text-xs font-semibold" style={{ color: '#b42318' }}>
          {error}
        </p>
      )}
    </div>
  );
};

export default FamilyContextSwitcher;
