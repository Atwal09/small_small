'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { AdminShell } from '@/components/AdminShell';
import { adminFetch } from '@/lib/adminApi';

interface VerifRecord {
  verificationId: string;
  userId: string;
  userLabel: string;
  declaredAge: number | null;
  declaredGender: string | null;
  status: string;
  retryCount: number;
  confidenceScore: number;
  riskIndicators: string[];
  padResult: { padModelLoaded?: boolean; liveConfidence?: number } | null;
  timestamp: number;
}

export default function VerificationsPage() {
  const [status, setStatus] = useState('ALL');

  const { data, isLoading } = useQuery({
    queryKey: ['admin-verifications', status],
    queryFn: () =>
      adminFetch<{ records: VerifRecord[] }>(
        `/api/admin/verifications?status=${encodeURIComponent(status)}`,
      ),
    refetchInterval: 15_000,
  });

  return (
    <AdminShell breadcrumb="User Management / Face Verification & PAD">
      <div className="mb-5">
        <h1 className="text-xl font-bold text-[#1c1515]">
          Face Verification & Anti-Spoofing (PAD)
        </h1>
        <p className="text-xs text-[#6e6262]">
          Review multi-layer liveness and passive PAD results without exposing raw biometric templates
        </p>
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        {[
          { key: 'ALL', label: 'All' },
          { key: 'MANUAL_REVIEW', label: 'Manual Review' },
          { key: 'FAILED', label: 'Failed' },
          { key: 'RETRY_REQUIRED', label: 'Retry Required' },
          { key: 'VERIFIED', label: 'Verified' },
          { key: 'HIGH_RISK', label: 'High-Risk' },
        ].map((t) => (
          <button
            key={t.key}
            onClick={() => setStatus(t.key)}
            className={`rounded-full px-4 py-1.5 text-xs font-semibold ${
              status === t.key
                ? 'bg-[#a91d2e] text-white'
                : 'border border-[#eadddd] bg-white text-[#6e6262]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="overflow-x-auto rounded-2xl border border-[#f2e8e8] bg-white">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#fdf2f2] text-[11px] font-bold uppercase text-[#6e6262]">
            <tr>
              <th className="px-4 py-3">Verification ID</th>
              <th className="px-4 py-3">User</th>
              <th className="px-4 py-3">Age / Gender</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Retries</th>
              <th className="px-4 py-3">PAD Result</th>
              <th className="px-4 py-3">Risk</th>
              <th className="px-4 py-3">Created</th>
              <th className="px-4 py-3">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#f2e8e8]">
            {isLoading ? (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-[#6e6262]">
                  Loading verification queue...
                </td>
              </tr>
            ) : !data?.records.length ? (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-[#6e6262]">
                  No verification records in this queue.
                </td>
              </tr>
            ) : (
              data.records.map((r) => (
                <tr key={r.verificationId} className="hover:bg-[#fdf9f8]">
                  <td className="px-4 py-3 font-mono font-bold">{r.verificationId}</td>
                  <td className="px-4 py-3">{r.userLabel}</td>
                  <td className="px-4 py-3">
                    {r.declaredAge ?? '-'} · {r.declaredGender ?? '-'}
                  </td>
                  <td className="px-4 py-3 font-bold">{r.status}</td>
                  <td className="px-4 py-3">{r.retryCount}</td>
                  <td className="px-4 py-3">
                    {r.padResult?.padModelLoaded ? 'TFLite' : 'No Weights'} (
                    {r.padResult?.liveConfidence ?? '-'})
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        r.riskIndicators.length > 0
                          ? 'bg-[#fee2e2] text-[#dc2626]'
                          : 'bg-[#d9fbe8] text-[#107a4d]'
                      }`}
                    >
                      {r.riskIndicators.length > 0 ? 'High' : 'Low'}
                    </span>
                  </td>
                  <td className="px-4 py-3">{new Date(r.timestamp).toLocaleDateString()}</td>
                  <td className="px-4 py-3">
                    <Link
                      href={`/verifications/${r.verificationId}`}
                      className="font-bold text-[#a91d2e] hover:underline"
                    >
                      Inspect
                    </Link>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </AdminShell>
  );
}
