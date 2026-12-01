'use client';

import React, { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AdminShell } from '@/components/AdminShell';
import { adminFetch } from '@/lib/adminApi';

interface UserDetailResponse {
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
  };
  moderation: {
    warnings: { id: string; reason: string; createdAt: number }[];
    reportsAgainst: { id: string; reason: string; status: string; createdAt: number }[];
    verifications: { id: string; status: string; confidenceScore: number; createdAt: number }[];
  };
}

export default function UserDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const [tab, setTab] = useState<'profile' | 'account' | 'safety'>('profile');
  const [busy, setBusy] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['admin-user', id],
    queryFn: () => adminFetch<UserDetailResponse>(`/api/admin/users/${id}`),
  });

  const runAction = async (
    action: 'suspend' | 'unsuspend' | 'force_reverification' | 'grant_badge' | 'revoke_badge',
  ) => {
    const reason = window.prompt(`Audit reason for ${action}:`, '') || '';
    if ((action === 'grant_badge' || action === 'revoke_badge') && !reason.trim()) {
      alert('Audit reason is required.');
      return;
    }
    setBusy(true);
    try {
      await adminFetch(`/api/admin/users/${id}/action`, {
        method: 'POST',
        body: { action, reason },
      });
      await qc.invalidateQueries({ queryKey: ['admin-user', id] });
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    const reason = window.prompt('PERMANENT DELETION — enter audit reason:', '') || '';
    if (!reason.trim()) return;
    if (!window.confirm('Permanently delete this user and cascade all records?')) return;
    setBusy(true);
    try {
      await adminFetch(`/api/admin/users/${id}`, {
        method: 'DELETE',
        body: { reason },
      });
      router.replace('/users');
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setBusy(false);
    }
  };

  const u = data?.user;

  return (
    <AdminShell breadcrumb={`User Management / Users / ${id}`}>
      {isLoading || !u ? (
        <div className="rounded-2xl border border-[#f2e8e8] bg-white p-8 text-center text-sm text-[#6e6262]">
          Loading user profile...
        </div>
      ) : (
        <div className="space-y-5">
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
                {u.id} · {u.city} · {u.gender}, {u.age} · Tier: {u.subscriptionTier} · Status:{' '}
                <b>{u.accountStatus}</b>
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                disabled={busy}
                onClick={() => runAction('force_reverification')}
                className="rounded-full border border-[#eadddd] px-3.5 py-1.5 text-xs font-semibold hover:border-[#a91d2e]"
              >
                Force Re-verify
              </button>
              <button
                disabled={busy}
                onClick={() => runAction(u.isVerified ? 'revoke_badge' : 'grant_badge')}
                className="rounded-full border border-[#eadddd] px-3.5 py-1.5 text-xs font-semibold hover:border-[#a91d2e]"
              >
                {u.isVerified ? 'Revoke Badge' : 'Grant Badge'}
              </button>
              <button
                disabled={busy}
                onClick={() => runAction(u.accountStatus === 'suspended' ? 'unsuspend' : 'suspend')}
                className="rounded-full bg-[#a91d2e] px-4 py-1.5 text-xs font-bold text-white"
              >
                {u.accountStatus === 'suspended' ? 'Unsuspend' : 'Suspend'}
              </button>
              <button
                disabled={busy}
                onClick={handleDelete}
                className="rounded-full bg-[#dc2626] px-4 py-1.5 text-xs font-bold text-white"
              >
                Delete
              </button>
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
                {t === 'safety' ? 'Safety History' : t}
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
                  {u.photos.map((p, idx) => (
                    <img
                      key={idx}
                      src={p}
                      alt=""
                      className="h-32 w-full rounded-xl object-cover"
                    />
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'account' && (
            <div className="rounded-2xl border border-[#f2e8e8] bg-white p-5 text-xs space-y-2">
              <div>Email: <b>{u.email || '-'}</b></div>
              <div>Phone: <b>{u.phone || '-'}</b></div>
              <div>Onboarding Stage: <b>{String(u.onboardingStage)}</b></div>
              <div>Registered: <b>{new Date(u.createdAt).toLocaleString()}</b></div>
              <div>Safety Settings: <pre className="mt-2 rounded-xl bg-[#fdf9f8] p-3">{JSON.stringify(u.safetySettings, null, 2)}</pre></div>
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
                    • {r.id}: {r.reason} [{r.status}]
                  </div>
                ))}
              </div>
              <div>
                <h3 className="font-bold text-[#1c1515]">
                  Face Verifications ({data.moderation.verifications.length})
                </h3>
                {data.moderation.verifications.map((v) => (
                  <div key={v.id} className="mt-1 text-[#6e6262]">
                    • {v.id}: {v.status} (confidence {v.confidenceScore})
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </AdminShell>
  );
}
