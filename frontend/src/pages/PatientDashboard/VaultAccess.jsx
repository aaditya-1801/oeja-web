import { useLiveRevision } from '../../services/useLiveRevision';
import { useCallback, useEffect, useState } from "react";
import Sidebar from "../../components/common/Sidebar";
import {
  getVaultAccess,
  respondVaultAccess,
  revokeVaultAccess,
} from "../../services/vault.service";

const TYPES = ["Report", "Prescription", "Lab", "Discharge", "Bill", "Photo"];
const doctorName = (grant) => {
  const user = grant.doctor?.user;
  return user
    ? `Dr. ${user.firstName || ""} ${user.lastName || ""}`.trim()
    : "Doctor";
};

export default function VaultAccess() {
  const [data, setData] = useState({ requests: [], grants: [] });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [scopeById, setScopeById] = useState({});
  const [daysById, setDaysById] = useState({});

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setData(await getVaultAccess());
    } catch (e) {
      setError(
        e.response?.data?.message || "Unable to load Vault access information.",
      );
    } finally {
      setLoading(false);
    }
  }, []);
  const liveRevision = useLiveRevision('records family');
  useEffect(() => {
    refresh();
  }, [refresh, liveRevision]);

  const toggleScope = (id, type, checked, initial) => {
    setScopeById((old) => {
      const current = old[id] || initial;
      return {
        ...old,
        [id]: checked ? [...current, type] : current.filter((v) => v !== type),
      };
    });
  };
  const approve = async (request) => {
    const scope = scopeById[request._id] || request.scope;
    const days = Number(daysById[request._id] || request.requestedDays);
    if (!scope.length) {
      setError("Select at least one record type.");
      return;
    }
    setBusy(request._id);
    setError("");
    try {
      await respondVaultAccess(request._id, {
        decision: "approve",
        scope,
        days,
      });
      await refresh();
    } catch (e) {
      setError(e.response?.data?.message || "Could not approve request.");
    } finally {
      setBusy("");
    }
  };
  const deny = async (request) => {
    setBusy(request._id);
    setError("");
    try {
      await respondVaultAccess(request._id, { decision: "deny" });
      await refresh();
    } catch (e) {
      setError(e.response?.data?.message || "Could not deny request.");
    } finally {
      setBusy("");
    }
  };
  const revoke = async (grant) => {
    if (!window.confirm(`Revoke ${doctorName(grant)}'s access immediately?`))
      return;
    setBusy(grant._id);
    setError("");
    try {
      await revokeVaultAccess(grant._id);
      await refresh();
    } catch (e) {
      setError(e.response?.data?.message || "Could not revoke access.");
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="flex min-h-[calc(100vh-64px)] bg-[#f3f8ff]">
      <Sidebar />
      <main className="mx-auto w-full max-w-6xl p-5 md:p-8">
        <div className="mb-7">
          <h1 className="text-3xl font-bold text-[#10265f]">
            Vault Access Control
          </h1>
          <p className="mt-2 text-slate-600">
            Approve, limit, and revoke doctors' access to your medical records.
          </p>
        </div>
        {error && (
          <div className="mb-5 rounded-lg bg-red-50 p-4 text-red-700">
            {error}
          </div>
        )}
        {loading ? (
          <p className="p-8 text-center">Loading access information…</p>
        ) : (
          <>
            <section className="mb-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="mb-4 text-xl font-bold text-[#10265f]">
                Pending requests ({data.requests.length})
              </h2>
              {!data.requests.length ? (
                <p className="text-sm text-slate-500">
                  No pending doctor requests.
                </p>
              ) : (
                <div className="space-y-5">
                  {data.requests.map((r) => (
                    <article
                      key={r._id}
                      className="rounded-xl border border-slate-200 p-4"
                    >
                      <div className="flex flex-wrap justify-between gap-2">
                        <div>
                          <h3 className="font-semibold text-slate-800">
                            {doctorName(r)}
                          </h3>
                          <p className="text-sm text-slate-500">
                            Requested {r.requestedDays} day(s) ·{" "}
                            {new Date(r.createdAt).toLocaleString()}
                          </p>
                          {r.reason && (
                            <p className="mt-1 text-xs italic text-slate-600">
                              Reason: &ldquo;{r.reason}&rdquo;
                            </p>
                          )}
                        </div>
                        <span className="h-fit rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700">
                          Pending
                        </span>
                      </div>
                      <p className="mt-4 text-sm font-medium">
                        Choose which record types to share
                      </p>
                      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {r.scope.map((type) => (
                          <label
                            key={type}
                            className="flex items-center gap-2 text-sm"
                          >
                            <input
                              type="checkbox"
                              checked={(scopeById[r._id] || r.scope).includes(
                                type,
                              )}
                              onChange={(e) =>
                                toggleScope(
                                  r._id,
                                  type,
                                  e.target.checked,
                                  r.scope,
                                )
                              }
                            />
                            {type}
                          </label>
                        ))}
                      </div>
                      <label className="mt-4 flex items-center gap-3 text-sm">
                        Access duration{" "}
                        <select
                          className="rounded-lg border p-2"
                          value={daysById[r._id] || r.requestedDays}
                          onChange={(e) =>
                            setDaysById((old) => ({
                              ...old,
                              [r._id]: e.target.value,
                            }))
                          }
                        >
                          {Array.from(
                            { length: r.requestedDays },
                            (_, i) => i + 1,
                          ).map((d) => (
                            <option key={d} value={d}>
                              {d} day(s)
                            </option>
                          ))}
                        </select>
                      </label>
                      <div className="mt-4 flex gap-2">
                        <button
                          disabled={busy === r._id}
                          onClick={() => approve(r)}
                          className="rounded-lg bg-[#0f8f84] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                        >
                          Approve selected
                        </button>
                        <button
                          disabled={busy === r._id}
                          onClick={() => deny(r)}
                          className="rounded-lg border border-red-200 px-4 py-2 text-sm font-semibold text-red-700 disabled:opacity-50"
                        >
                          Deny
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="mb-4 text-xl font-bold text-[#10265f]">
                Access history
              </h2>
              {!data.grants.length ? (
                <p className="text-sm text-slate-500">
                  No previous access grants.
                </p>
              ) : (
                <div className="space-y-3">
                  {data.grants.map((g) => (
                    <article
                      key={g._id}
                      className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 p-4"
                    >
                      <div>
                        <h3 className="font-semibold">{doctorName(g)}</h3>
                        <p className="text-sm text-slate-600">
                          {g.scope?.join(", ") || "No scope"} · {g.status}
                        </p>
                        {g.expiresAt && (
                          <p className="text-xs text-slate-500">
                            Expires: {new Date(g.expiresAt).toLocaleString()}
                          </p>
                        )}
                      </div>
                      {g.status === "active" && (
                        <button
                          disabled={busy === g._id}
                          onClick={() => revoke(g)}
                          className="rounded-lg border border-red-200 px-4 py-2 text-sm font-semibold text-red-700 disabled:opacity-50"
                        >
                          Revoke access
                        </button>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
