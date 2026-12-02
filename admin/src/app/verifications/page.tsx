'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { AdminShell } from '@/components/AdminShell';
import { adminFetch } from '@/lib/adminApi';

interface VerifRecord {
  verificationId: string;
  userId: string;
  userEmail?: string;
  userName?: string;
  userLabel: string;
  declaredAge: number | null;
  declaredGender: string | null;
  status: string;
  retryCount: number;
  confidenceScore: number;
  padStatus?: string;
  riskLevel?: string;
  evidenceFrameCount?: number;
  riskIndicators: string[];
  padResult: { padModelLoaded?: boolean; liveConfidence?: number | null } | null;
  decisionComment?: string | null;
  decidedBy?: string | null;
  timestamp: number;
}

function riskBadgeStyle(level?: string): string {
  switch (level) {
    case 'LOW_RISK':
      return 'bg-[#d9fbe8] text-[#107a4d]';
    case 'MEDIUM_RISK':
      return 'bg-[#fef3c7] text-[#d97706]';
    case 'HIGH_RISK':
      return 'bg-[#fee2e2] text-[#dc2626]';
    case 'MODEL_UNAVAILABLE':
      return 'bg-[#e0e7ff] text-[#3730a3]';
    default:
      return 'bg-[#f3f4f6] text-[#374151]';
  }
}

function formatRiskLabel(level?: string): string {
  return (level || 'MANUAL_REVIEW_REQUIRED').replace(/_/g, ' ');
}

export default function VerificationsPage() {
  const [status, setStatus] = useState('ALL');

  useEffect(() => {
    const param = new URLSearchParams(window.location.search).get('status');
    if (param) setStatus(param);
  }, []);

  const { data, isLoading, isError, error } = useQuery({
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
          Review active liveness challenges, honest passive PAD status, calibrated risk classification, and 3 encrypted evidence frames
        </p>
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        {[
          { key: 'ALL', label: 'All' },
          { key: 'MANUAL_REVIEW', label: 'Manual Review' },
          { key: 'FAILED', label: 'Failed' },
          { key: 'RETRY_REQUIRED', label: 'Retry Required' },
          { key: 'VERIFIED', label: 'Verified' },
          { key: 'HIGH_RISK', label: 'High-Risk Only' },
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

      {isError && (
        <div className="mb-4 rounded-xl bg-[#fee2e2] px-4 py-3 text-xs text-[#dc2626]">
          {error instanceof Error ? error.message : 'Unable to load verifications.'}
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl border border-[#f2e8e8] bg-white">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#fdf2f2] text-[11px] font-bold uppercase text-[#6e6262]">
            <tr>
              <th className="px-4 py-3">Verification ID</th>
              <th className="px-4 py-3">User (ID & Email)</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">PAD Status</th>
              <th className="px-4 py-3">Risk Classification</th>
              <th className="px-4 py-3">Frames</th>
              <th className="px-4 py-3">Retries</th>
              <th className="px-4 py-3">Updated</th>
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
                  <td className="px-4 py-3">
                    <div className="font-semibold text-[#1c1515]">{r.userLabel}</div>
                    <div className="text-[11px] text-[#6e6262]">
                      ID: {r.userId} · {r.declaredAge ?? '-'} yrs · {r.declaredGender || '-'}
                    </div>
                    {r.decidedBy && (
                      <div className="text-[10px] text-[#107a4d]">
                        Reviewed by {r.decidedBy}: {r.decisionComment || '-'}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 font-bold">{r.status}</td>
                  <td className="px-4 py-3">
                    <span className="font-mono text-[11px]">
                      {r.padStatus || (r.padResult?.padModelLoaded ? 'MODEL_AVAILABLE' : 'MODEL_UNAVAILABLE')}
                    </span>
                    {r.padResult?.padModelLoaded && r.padResult.liveConfidence !== null && r.padResult.liveConfidence !== undefined ? (
                      <div className="text-[11px] text-[#6e6262]">
                        Live: {Math.round(r.padResult.liveConfidence * 100)}%
                      </div>
                    ) : null}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold ${riskBadgeStyle(
                        r.riskLevel,
                      )}`}
                    >
                      {formatRiskLabel(r.riskLevel)}
                    </span>
                  </td>
                  <td className="px-4 py-3">{r.evidenceFrameCount ?? 0} / 3</td>
                  <td className="px-4 py-3">{r.retryCount}</td>
                  <td className="px-4 py-3">{new Date(r.timestamp).toLocaleString()}</td>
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
