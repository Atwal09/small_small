'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AdminShell } from '@/components/AdminShell';
import { adminFetch, AdminUserSession } from '@/lib/adminApi';

export default function AdminProfilePage() {
  const [secret, setSecret] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  const { data, refetch } = useQuery({
    queryKey: ['admin-me'],
    queryFn: () => adminFetch<{ admin: AdminUserSession }>('/api/admin/auth/me'),
  });

  const startMfa = async () => {
    const res = await adminFetch<{ secret: string }>('/api/admin/auth/mfa/setup', {
      method: 'POST',
    });
    setSecret(res.secret);
  };

  const enableMfa = async () => {
    try {
      await adminFetch('/api/admin/auth/mfa/enable', {
        method: 'POST',
        body: { code },
      });
      setMsg('TOTP MFA enabled successfully.');
      setSecret(null);
      setCode('');
      await refetch();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Invalid code');
    }
  };

  return (
    <AdminShell breadcrumb="Administration / Admin Profile">
      <div className="mb-5">
        <h1 className="text-xl font-bold text-[#1c1515]">Admin Profile & Preferences</h1>
        <p className="text-xs text-[#6e6262]">Account credentials and TOTP MFA configuration</p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 text-xs">
        <div className="rounded-2xl border border-[#f2e8e8] bg-white p-5 space-y-2">
          <h2 className="text-sm font-bold">Session Identity</h2>
          <div>Name: <b>{data?.admin.name}</b></div>
          <div>Email: <b>{data?.admin.email}</b></div>
          <div>Role: <b className="capitalize">{data?.admin.role?.replace('_', ' ')}</b></div>
        </div>

        <div className="rounded-2xl border border-[#f2e8e8] bg-white p-5 space-y-3">
          <h2 className="text-sm font-bold">Security & MFA</h2>
          <div>
            MFA Status:{' '}
            <b>{data?.admin.mfaEnabled ? 'Enabled (TOTP)' : 'Not Enabled'}</b>
          </div>
          {!data?.admin.mfaEnabled && !secret && (
            <button
              onClick={startMfa}
              className="rounded-full bg-[#a91d2e] px-4 py-2 font-bold text-white"
            >
              Setup TOTP Authenticator
            </button>
          )}
          {secret && (
            <div className="space-y-2 rounded-xl bg-[#fdf9f8] p-3">
              <div>Add this secret to Google Authenticator / 1Password:</div>
              <div className="font-mono font-bold">{secret}</div>
              <div className="flex gap-2">
                <input
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="Enter 6-digit code"
                  className="rounded-xl border border-[#eadddd] px-3 py-1.5"
                />
                <button
                  onClick={enableMfa}
                  className="rounded-full bg-[#107a4d] px-4 py-1.5 font-bold text-white"
                >
                  Verify & Enable
                </button>
              </div>
            </div>
          )}
          {msg && <div className="font-semibold text-[#a91d2e]">{msg}</div>}
        </div>
      </div>
    </AdminShell>
  );
}
