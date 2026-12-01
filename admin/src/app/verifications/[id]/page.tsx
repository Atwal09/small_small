'use client';

import React, { useState } from 'react';
import { useParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AdminShell } from '@/components/AdminShell';
import { adminFetch } from '@/lib/adminApi';

interface VerifDetail {
  verificationId: string;
  userId: string;
  userLabel: string;
  declaredAge: number | null;
  declaredGender: string | null;
  status: string;
  activeChallengeResults: {
    challengeId: string;
    type: string;
    completed: boolean;
    confirmingFrames: number;
  }[];
  padResult: {
    padModelLoaded?: boolean;
    padModelName?: string;
    liveConfidence?: number;
    spoofProbability?: number;
  } | null;
  confidenceScore: number;
  riskIndicators: string[];
  suspiciousIndicators: string[];
  failedReason: string | null;
  retryCount: number;
  timestamp: number;
  manualReviewStatus: string;
  auditTrail: { id: string; actorId: string; action: string; reason: string; createdAt: number }[];
}

export default function VerificationDetailPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['admin-verif-detail', id],
    queryFn: async () => {
      const res = await adminFetch<{ records: VerifDetail[] }>('/api/admin/verifications');
      return res.records.find((r) => r.verificationId === id) || null;
    },
  });

  const decide = async (decision: 'approve' | 'reject' | 'request_reverification') => {
    const reason = window.prompt(`Audit reason for ${decision}:`, '') || '';
    setBusy(true);
    try {
      await adminFetch(`/api/admin/verifications/${id}/decision`, {
        method: 'POST',
        body: { decision, reason },
      });
      await qc.invalidateQueries({ queryKey: ['admin-verif-detail', id] });
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Decision failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AdminShell breadcrumb={`Face Verification & PAD / ${id}`}>
      {isLoading || !data ? (
        <div className="rounded-2xl border border-[#f2e8e8] bg-white p-8 text-center text-sm text-[#6e6262]">
          {isLoading ? 'Loading verification detail...' : 'Record not found.'}
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#f2e8e8] bg-white p-5">
            <div>
              <h1 className="text-xl font-bold text-[#1c1515]">
                Verification Detail — {data.verificationId}
              </h1>
              <p className="text-xs text-[#6e6262]">
                User: {data.userLabel} · Declared: {data.declaredGender}, {data.declaredAge} ·
                Status: <b>{data.status}</b>
              </p>
            </div>
            <div className="flex gap-2">
              <button
                disabled={busy}
                onClick={() => decide('request_reverification')}
                className="rounded-full border border-[#eadddd] px-4 py-1.5 text-xs font-semibold"
              >
                Request Re-verify
              </button>
              <button
                disabled={busy}
                onClick={() => decide('reject')}
                className="rounded-full bg-[#dc2626] px-4 py-1.5 text-xs font-bold text-white"
              >
                Reject
              </button>
              <button
                disabled={busy}
                onClick={() => decide('approve')}
                className="rounded-full bg-[#a91d2e] px-4 py-1.5 text-xs font-bold text-white"
              >
                Approve
              </button>
            </div>
          </div>

          {data.failedReason && (
            <div className="rounded-xl bg-[#fdeceb] px-4 py-3 text-xs font-semibold text-[#a91d2e]">
              {data.failedReason}
            </div>
          )}

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            <div className="rounded-2xl border border-[#f2e8e8] bg-white p-5 text-xs space-y-2">
              <h2 className="text-sm font-bold text-[#1c1515]">Active Liveness</h2>
              {data.activeChallengeResults.map((c) => (
                <div key={c.challengeId} className="flex justify-between border-b border-[#f2e8e8] py-1.5">
                  <span>{c.type}</span>
                  <span className={c.completed ? 'font-bold text-[#107a4d]' : 'font-bold text-[#dc2626]'}>
                    {c.completed ? `Passed (${c.confirmingFrames}f)` : 'Failed'}
                  </span>
                </div>
              ))}
            </div>

            <div className="rounded-2xl border border-[#f2e8e8] bg-white p-5 text-xs space-y-2">
              <h2 className="text-sm font-bold text-[#1c1515]">Passive PAD</h2>
              <div className="flex justify-between py-1">
                <span>Model Loaded</span>
                <b>{data.padResult?.padModelLoaded ? 'Yes (TFLite)' : 'No'}</b>
              </div>
              <div className="flex justify-between py-1">
                <span>Live Confidence</span>
                <b>{data.padResult?.liveConfidence ?? '-'}</b>
              </div>
              <div className="flex justify-between py-1">
                <span>Spoof Probability</span>
                <b>{data.padResult?.spoofProbability ?? '-'}</b>
              </div>
              <div className="flex justify-between py-1">
                <span>Combined Score</span>
                <b>{data.confidenceScore}</b>
              </div>
            </div>

            <div className="rounded-2xl border border-[#f2e8e8] bg-white p-5 text-xs space-y-2">
              <h2 className="text-sm font-bold text-[#1c1515]">Suspicious Indicators</h2>
              <div>Risks: {data.riskIndicators.join(', ') || 'None'}</div>
              <div>Flags: {data.suspiciousIndicators.join(', ') || 'None'}</div>
              <div>Retry Count: <b>{data.retryCount}</b></div>
            </div>
          </div>

          <div className="rounded-2xl border border-[#f2e8e8] bg-white p-5 text-xs">
            <h2 className="mb-2 text-sm font-bold text-[#1c1515]">Immutable Audit Trail</h2>
            {data.auditTrail.map((a) => (
              <div key={a.id} className="border-b border-[#f2e8e8] py-2">
                <b>{a.action}</b> by {a.actorId} · {a.reason || '-'} ·{' '}
                {new Date(a.createdAt).toLocaleString()}
              </div>
            ))}
          </div>
        </div>
      )}
    </AdminShell>
  );
}
