'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AdminShell } from '@/components/AdminShell';
import { adminFetch, getStoredAdmin, sanitizeImageUrl } from '@/lib/adminApi';

interface AuditEntry {
  id: string;
  adminId: string;
  action: string;
  reason: string;
  newValue?: Record<string, unknown>;
  createdAt: number;
}

interface UserDetailResponse {
  deleted?: boolean;
  user: {
    id: string;
    firstName: string;
    lastName: string;
    username: string;
    email: string;
    phone: string;
    age: number;
    dateOfBirth: string;
    city: string;
    neighborhood: string;
    gender: string;
    bio: string;
    interests: string[];
    profession: string;
    education: string;
    openTo: string[];
    photos: string[];
    onboardingStage: string | number;
    isVerified: boolean;
    accountStatus: string;
    subscriptionTier: string;
    safetySettings: Record<string, unknown>;
    createdAt: number;
  } | null;
  moderation: {
    warnings: { id: string; reason: string; createdAt: number }[];
    reportsAgainst: { id: string; reason: string; status: string; createdAt: number }[];
    verifications: { id: string; status: string; confidenceScore: number; createdAt: number }[];
    adminAuditLogs?: AuditEntry[];
  };
}

type PendingAction = 'suspend' | 'unsuspend' | 'force_reverification' | 'grant_badge' | 'revoke_badge';

export default function UserDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const currentAdmin = getStoredAdmin();
  const [tab, setTab] = useState<'profile' | 'account' | 'safety'>('profile');
  const [busy, setBusy] = useState(false);

  const [modalAction, setModalAction] = useState<PendingAction | 'delete' | null>(null);
  const [actionReason, setActionReason] = useState('');
  const [notifyUser, setNotifyUser] = useState(false);
  const [lastReceipt, setLastReceipt] = useState<{
    userId: string;
    email: string;
    action: string;
    comment: string;
    actorEmail: string;
    timestamp: number;
  } | null>(null);

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['admin-user', id],
    queryFn: () => adminFetch<UserDetailResponse>(`/api/admin/users/${id}`),
    retry: 1,
  });

  const canModerate =
    currentAdmin?.role === 'super_admin' ||
    currentAdmin?.role === 'moderator' ||
    currentAdmin?.role === 'support_admin';
  const canVerifyBadge =
    currentAdmin?.role === 'super_admin' ||
    currentAdmin?.role === 'moderator' ||
    currentAdmin?.role === 'verification_reviewer';
  const canDelete = currentAdmin?.role === 'super_admin';

  const openActionModal = (act: PendingAction | 'delete') => {
    setModalAction(act);
    setActionReason('');
    setNotifyUser(act === 'force_reverification');
  };

  const submitAction = async () => {
    if (!modalAction) return;
    if (!actionReason.trim()) {
      alert('Please enter an audit comment/reason.');
      return;
    }
    setBusy(true);
    try {
      if (modalAction === 'delete') {
        await adminFetch(`/api/admin/users/${id}`, {
          method: 'DELETE',
          body: { reason: actionReason.trim() },
        });
        setModalAction(null);
        await qc.invalidateQueries({ queryKey: ['admin-users'] });
        router.replace('/users');
        return;
      }

      const res = await adminFetch<{
        actionSummary?: {
          userId: string;
          email: string;
          action: string;
          comment: string;
          actorEmail: string;
          timestamp: number;
        };
      }>(`/api/admin/users/${id}/action`, {
        method: 'POST',
        body: { action: modalAction, reason: actionReason.trim(), notifyUser },
      });
      if (res.actionSummary) {
        setLastReceipt(res.actionSummary);
      }
      setModalAction(null);
      await qc.invalidateQueries({ queryKey: ['admin-user', id] });
      await qc.invalidateQueries({ queryKey: ['admin-users'] });
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  };

  const u = data?.user;

  return (
    <AdminShell breadcrumb={`User Management / Users / ${id}`}>
      {isLoading ? (
        <div className="rounded-2xl border border-[#f2e8e8] bg-white p-8 text-center text-sm text-[#6e6262]">
          Loading user profile...
        </div>
      ) : isError ? (
        <div className="rounded-2xl border border-[#fee2e2] bg-white p-8 text-center space-y-3">
          <div className="text-base font-bold text-[#dc2626]">
            Unable to load user profile
          </div>
          <p className="text-xs text-[#6e6262]">
            {error instanceof Error ? error.message : 'User profile could not be retrieved.'}
          </p>
          <Link
            href="/users"
            className="inline-block rounded-full bg-[#a91d2e] px-5 py-2 text-xs font-bold text-white"
          >
            Back to Users
          </Link>
        </div>
      ) : data?.deleted || !u ? (
        <div className="rounded-2xl border border-[#f2e8e8] bg-white p-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="rounded-full bg-[#fee2e2] px-3 py-1 text-[11px] font-bold text-[#dc2626]">
                ACCOUNT DELETED
              </span>
              <h1 className="mt-2 text-lg font-bold text-[#1c1515]">
                User {id} deleted their account
              </h1>
              <p className="text-xs text-[#6e6262]">
                Personal profile data has been removed. Any surviving safety/audit references are listed below.
              </p>
            </div>
            <Link
              href="/users"
              className="rounded-full bg-[#a91d2e] px-5 py-2 text-xs font-bold text-white"
            >
              Back to Users
            </Link>
          </div>

          {data?.moderation?.adminAuditLogs && data.moderation.adminAuditLogs.length > 0 && (
            <div className="rounded-xl bg-[#fdf9f8] p-4 text-xs space-y-2">
              <div className="font-bold text-[#1c1515]">Surviving Audit Trail</div>
              {data.moderation.adminAuditLogs.map((a) => (
                <div key={a.id} className="border-b border-[#f2e8e8] pb-2 text-[#6e6262]">
                  <b>{a.action}</b> · {a.reason || '-'} · {new Date(a.createdAt).toLocaleString()}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          {lastReceipt && (
            <div className="rounded-2xl border border-[#107a4d]/30 bg-[#d9fbe8]/40 p-4 text-xs text-[#1c1515]">
              <div className="font-bold text-[#107a4d]">Action Recorded & Saved</div>
              <div className="mt-1 grid grid-cols-1 gap-1 sm:grid-cols-2 lg:grid-cols-4">
                <div><b>User ID:</b> {lastReceipt.userId}</div>
                <div><b>Email:</b> {lastReceipt.email || '-'}</div>
                <div><b>Action:</b> {lastReceipt.action}</div>
                <div><b>Comments:</b> {lastReceipt.comment}</div>
              </div>
            </div>
          )}

          {/* Header Card */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#f2e8e8] bg-white p-5">
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold text-[#1c1515]">
                  {u.firstName} {u.lastName} (@{u.username})
                </h1>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                    u.isVerified
                      ? 'bg-[#d9fbe8] text-[#107a4d]'
                      : 'bg-[#fef3c7] text-[#d97706]'
                  }`}
                >
                  {u.isVerified ? 'Verified' : 'Unverified'}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[#6e6262]">
                <b>ID:</b> {u.id} · <b>Email:</b> {u.email || '-'} · {u.city} · {u.gender || 'Not specified'}, {u.age} · Tier:{' '}
                {u.subscriptionTier} · Status: <b>{u.accountStatus}</b>
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {canModerate && (
                <button
                  disabled={busy}
                  onClick={() => openActionModal('force_reverification')}
                  className="rounded-full border border-[#eadddd] px-3.5 py-1.5 text-xs font-semibold hover:border-[#a91d2e]"
                >
                  Force Re-verify
                </button>
              )}
              {canVerifyBadge && (
                <button
                  disabled={busy}
                  onClick={() => openActionModal(u.isVerified ? 'revoke_badge' : 'grant_badge')}
                  className="rounded-full border border-[#eadddd] px-3.5 py-1.5 text-xs font-semibold hover:border-[#a91d2e]"
                >
                  {u.isVerified ? 'Revoke Badge' : 'Grant Badge'}
                </button>
              )}
              {canModerate && (
                <button
                  disabled={busy}
                  onClick={() => openActionModal(u.accountStatus === 'suspended' ? 'unsuspend' : 'suspend')}
                  className="rounded-full bg-[#a91d2e] px-4 py-1.5 text-xs font-bold text-white"
                >
                  {u.accountStatus === 'suspended' ? 'Unsuspend' : 'Suspend'}
                </button>
              )}
              {canDelete && (
                <button
                  disabled={busy}
                  onClick={() => openActionModal('delete')}
                  className="rounded-full bg-[#dc2626] px-4 py-1.5 text-xs font-bold text-white"
                >
                  Delete
                </button>
              )}
            </div>
          </div>

          {/* Sub-tabs */}
          <div className="flex gap-2">
            {(['profile', 'account', 'safety'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`rounded-full px-4 py-1.5 text-xs font-semibold capitalize ${
                  tab === t ? 'bg-[#a91d2e] text-white' : 'bg-white text-[#6e6262]'
                }`}
              >
                {t === 'safety' ? 'Safety & Audit History' : t}
              </button>
            ))}
          </div>

          {tab === 'profile' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
              <div className="col-span-2 rounded-2xl border border-[#f2e8e8] bg-white p-5 space-y-3 text-xs">
                <div>
                  <div className="font-bold text-[#6e6262]">Bio</div>
                  <p className="mt-1 text-sm text-[#1c1515]">{u.bio || '-'}</p>
                </div>
                <div className="grid grid-cols-2 gap-4 pt-2">
                  <div>
                    <div className="font-bold text-[#6e6262]">Profession & Education</div>
                    <p className="mt-1">
                      {u.profession || '-'} · {u.education || '-'}
                    </p>
                  </div>
                  <div>
                    <div className="font-bold text-[#6e6262]">Declared DOB & City</div>
                    <p className="mt-1">
                      {u.dateOfBirth || '-'} ({u.age} yrs) · {u.city} {u.neighborhood}
                    </p>
                  </div>
                </div>
                <div className="pt-2">
                  <div className="font-bold text-[#6e6262]">Interests</div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {u.interests.map((i) => (
                      <span
                        key={i}
                        className="rounded-full bg-[#fdeceb] px-3 py-1 font-semibold text-[#a91d2e]"
                      >
                        {i}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-[#f2e8e8] bg-white p-5">
                <div className="mb-3 text-xs font-bold text-[#6e6262]">Profile Photos</div>
                <div className="grid grid-cols-2 gap-2">
                  {u.photos.map((p, idx) => {
                    const safeUrl = sanitizeImageUrl(p);
                    return safeUrl ? (
                      <img
                        key={idx}
                        src={safeUrl}
                        referrerPolicy="no-referrer"
                        alt=""
                        className="h-32 w-full rounded-xl object-cover"
                      />
                    ) : null;
                  })}
                </div>
              </div>
            </div>
          )}

          {tab === 'account' && (
            <div className="rounded-2xl border border-[#f2e8e8] bg-white p-5 text-xs space-y-2">
              <div>User ID: <b>{u.id}</b></div>
              <div>Email: <b>{u.email || '-'}</b></div>
              <div>Phone: <b>{u.phone || '-'}</b></div>
              <div>Onboarding Stage: <b>{String(u.onboardingStage)}</b></div>
              <div>Registered: <b>{new Date(u.createdAt).toLocaleString()}</b></div>
              <div>Safety Settings: <pre className="mt-2 rounded-xl bg-[#fdf9f8] p-3 overflow-x-auto">{JSON.stringify(u.safetySettings, null, 2)}</pre></div>
            </div>
          )}

          {tab === 'safety' && (
            <div className="rounded-2xl border border-[#f2e8e8] bg-white p-5 text-xs space-y-4">
              <div>
                <h3 className="font-bold text-[#1c1515]">Warnings ({data.moderation.warnings.length})</h3>
                {data.moderation.warnings.map((w) => (
                  <div key={w.id} className="mt-1 text-[#6e6262]">
                    • {w.reason} ({new Date(w.createdAt).toLocaleString()})
                  </div>
                ))}
              </div>
              <div>
                <h3 className="font-bold text-[#1c1515]">
                  Reports Against ({data.moderation.reportsAgainst.length})
                </h3>
                {data.moderation.reportsAgainst.map((r) => (
                  <div key={r.id} className="mt-1 text-[#6e6262]">
                    • <Link href={`/reports/${r.id}`} className="font-semibold text-[#a91d2e] underline">{r.id}</Link>: {r.reason} [{r.status}]
                  </div>
                ))}
              </div>
              <div>
                <h3 className="font-bold text-[#1c1515]">
                  Face Verifications ({data.moderation.verifications.length})
                </h3>
                {data.moderation.verifications.map((v) => (
                  <div key={v.id} className="mt-1 text-[#6e6262]">
                    • <Link href={`/verifications/${v.id}`} className="font-semibold text-[#a91d2e] underline">{v.id}</Link>: {v.status} (confidence {v.confidenceScore})
                  </div>
                ))}
              </div>
              <div>
                <h3 className="font-bold text-[#1c1515]">
                  Admin Action Audit Log ({data.moderation.adminAuditLogs?.length || 0})
                </h3>
                {(data.moderation.adminAuditLogs || []).map((a) => (
                  <div key={a.id} className="mt-2 rounded-xl bg-[#fdf9f8] p-3 text-[#1c1515]">
                    <div><b>User:</b> {u.id} · <b>Email:</b> {u.email || '-'}</div>
                    <div><b>Action:</b> {a.action} · <b>By:</b> {String(a.newValue?.actorEmail || a.adminId)}</div>
                    <div><b>Comments:</b> {a.reason || '-'}</div>
                    <div className="text-[11px] text-[#6e6262]">{new Date(a.createdAt).toLocaleString()}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {modalAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl space-y-4">
            <h3 className="text-base font-bold text-[#1c1515]">
              Confirm {modalAction.replace('_', ' ')}
            </h3>
            <p className="text-xs text-[#6e6262]">
              Target User: <b>{u?.id || id}</b> ({u?.email || '-'})
            </p>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#6e6262]">
                Audit Reason / Comment (Required)
              </label>
              <textarea
                rows={3}
                value={actionReason}
                onChange={(e) => setActionReason(e.target.value)}
                placeholder="Enter detailed reason logged to immutable audit trail..."
                className="w-full rounded-xl border border-[#eadddd] p-3 text-xs focus:border-[#a91d2e] focus:outline-none"
              />
            </div>
            {modalAction !== 'delete' && (
              <label className="flex items-center gap-2 text-xs text-[#1c1515]">
                <input
                  type="checkbox"
                  checked={notifyUser}
                  onChange={(e) => setNotifyUser(e.target.checked)}
                />
                Notify user in app (unchecked keeps moderation note internal)
              </label>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setModalAction(null)}
                className="rounded-full border border-[#eadddd] px-4 py-2 text-xs font-semibold text-[#6e6262]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={submitAction}
                className="rounded-full bg-[#a91d2e] px-5 py-2 text-xs font-bold text-white disabled:opacity-50"
              >
                {busy ? 'Saving...' : 'Confirm Action'}
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
