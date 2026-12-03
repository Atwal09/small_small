'use client';

import React, { useState } from 'react';
import { useParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AdminShell } from '@/components/AdminShell';
import { adminFetch } from '@/lib/adminApi';

interface ReportDetail {
  id: string;
  reporterName: string;
  targetUserId: string;
  targetName: string;
  targetStatus: string;
  reason: string;
  details: string;
  status: string;
  priority: string;
  internalNotes: string;
  timeline: { actorId: string; action: string; reason: string; at: number }[];
  repeatOffenderStats: { totalReportsReceived: number; warningsCount: number };
}

export default function ReportDetailPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['admin-report', id],
    queryFn: async () => {
      const res = await adminFetch<{ reports: ReportDetail[] }>('/api/admin/reports');
      const found = res.reports.find((r) => r.id === id) || null;
      if (found) setNotes(found.internalNotes || '');
      return found;
    },
  });

  const runAction = async (
    action: 'dismiss' | 'warn' | 'suspend' | 'escalate' | 'resolve',
  ) => {
    const reason = window.prompt(`Reason for ${action}:`, '') || '';
    setBusy(true);
    try {
      await adminFetch(`/api/admin/reports/${id}/action`, {
        method: 'POST',
        body: { action, internalNotes: notes, reason },
      });
      await qc.invalidateQueries({ queryKey: ['admin-report', id] });
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AdminShell breadcrumb={`Trust & Safety / Reports / ${id}`}>
      {isLoading || !data ? (
        <div className="rounded-2xl border border-[#f2e8e8] bg-white p-8 text-center text-sm text-[#6e6262]">
          {isLoading ? 'Loading report...' : 'Report not found.'}
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#f2e8e8] bg-white p-5">
            <div>
              <h1 className="text-xl font-bold text-[#1c1515]">
                Case {data.id} — {data.reason}
              </h1>
              <p className="text-xs text-[#6e6262]">
                Status: <b>{data.status}</b> · Priority: <b>{data.priority}</b> · Target Status:{' '}
                <b>{data.targetStatus}</b>
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                disabled={busy}
                onClick={() => runAction('dismiss')}
                className="rounded-full border border-[#eadddd] px-3.5 py-1.5 text-xs font-semibold"
              >
                Dismiss
              </button>
              <button
                disabled={busy}
                onClick={() => runAction('warn')}
                className="rounded-full border border-[#eadddd] px-3.5 py-1.5 text-xs font-semibold"
              >
                Warn User
              </button>
              <button
                disabled={busy}
                onClick={() => runAction('escalate')}
                className="rounded-full bg-[#fef3c7] px-3.5 py-1.5 text-xs font-bold text-[#d97706]"
              >
                Escalate
              </button>
              <button
                disabled={busy}
                onClick={() => runAction('suspend')}
                className="rounded-full bg-[#a91d2e] px-3.5 py-1.5 text-xs font-bold text-white"
              >
                Suspend Account
              </button>
              <button
                disabled={busy}
                onClick={() => runAction('resolve')}
                className="rounded-full bg-[#107a4d] px-3.5 py-1.5 text-xs font-bold text-white"
              >
                Resolve
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            <div className="col-span-2 rounded-2xl border border-[#f2e8e8] bg-white p-5 space-y-3 text-xs">
              <div>
                <b>Reporter:</b> {data.reporterName}
              </div>
              <div>
                <b>Reported User:</b> {data.targetName} ({data.targetUserId}) ·{' '}
                {data.repeatOffenderStats.totalReportsReceived} total reports ·{' '}
                {data.repeatOffenderStats.warningsCount} warnings
              </div>
              <div>
                <b>Details:</b>
                <p className="mt-1 rounded-xl bg-[#fdf9f8] p-3 text-sm">{data.details || '-'}</p>
              </div>
              <div>
                <b>Internal Moderator Notes:</b>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={3}
                  className="mt-1 w-full rounded-xl border border-[#eadddd] p-2.5 text-xs"
                />
              </div>
            </div>

            <div className="rounded-2xl border border-[#f2e8e8] bg-white p-5 text-xs">
              <h2 className="mb-3 text-sm font-bold text-[#1c1515]">Investigation Timeline</h2>
              {(data.timeline || []).length === 0 ? (
                <div className="text-[#6e6262]">No moderator actions recorded yet.</div>
              ) : (
                data.timeline.map((t, idx) => (
                  <div key={idx} className="border-b border-[#f2e8e8] py-2">
                    <div className="font-bold">{t.action}</div>
                    <div className="text-[#6e6262]">
                      {t.actorId} · {t.reason || '-'} · {new Date(t.at).toLocaleString()}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
