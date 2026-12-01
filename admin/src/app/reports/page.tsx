'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { AdminShell } from '@/components/AdminShell';
import { adminFetch } from '@/lib/adminApi';

interface ReportRow {
  id: string;
  reporterId: string;
  reporterName: string;
  targetUserId: string;
  targetName: string;
  reason: string;
  status: string;
  priority: string;
  assignedTo: string | null;
  createdAt: number;
  repeatOffenderStats: { totalReportsReceived: number; warningsCount: number };
}

export default function ReportsPage() {
  const [status, setStatus] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['admin-reports', status],
    queryFn: () =>
      adminFetch<{ reports: ReportRow[] }>(
        `/api/admin/reports${status ? `?status=${status}` : ''}`,
      ),
  });

  return (
    <AdminShell breadcrumb="Trust & Safety / Reports & Moderation">
      <div className="mb-5">
        <h1 className="text-xl font-bold text-[#1c1515]">Reports & Moderation Queue</h1>
        <p className="text-xs text-[#6e6262]">
          Investigate user safety reports across Discover, Chat, Profile, Stories, and Hangouts
        </p>
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        {[
          { key: '', label: 'All' },
          { key: 'open', label: 'Open' },
          { key: 'escalated', label: 'Escalated' },
          { key: 'resolved', label: 'Resolved' },
          { key: 'dismissed', label: 'Dismissed' },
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
              <th className="px-4 py-3">Report ID</th>
              <th className="px-4 py-3">Reporter</th>
              <th className="px-4 py-3">Reported User</th>
              <th className="px-4 py-3">Reason</th>
              <th className="px-4 py-3">Priority</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#f2e8e8]">
            {isLoading ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-[#6e6262]">
                  Loading reports...
                </td>
              </tr>
            ) : !data?.reports.length ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-[#6e6262]">
                  No reports found.
                </td>
              </tr>
            ) : (
              data.reports.map((r) => (
                <tr key={r.id} className="hover:bg-[#fdf9f8]">
                  <td className="px-4 py-3 font-mono font-bold">{r.id}</td>
                  <td className="px-4 py-3">{r.reporterName}</td>
                  <td className="px-4 py-3">
                    {r.targetName}{' '}
                    {r.repeatOffenderStats.totalReportsReceived >= 2 && (
                      <span className="ml-1 rounded-full bg-[#fee2e2] px-2 py-0.5 text-[10px] font-bold text-[#dc2626]">
                        {r.repeatOffenderStats.totalReportsReceived}x reported
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">{r.reason}</td>
                  <td className="px-4 py-3 capitalize">{r.priority}</td>
                  <td className="px-4 py-3 capitalize font-bold">{r.status}</td>
                  <td className="px-4 py-3">{new Date(r.createdAt).toLocaleDateString()}</td>
                  <td className="px-4 py-3">
                    <Link
                      href={`/reports/${r.id}`}
                      className="font-bold text-[#a91d2e] hover:underline"
                    >
                      Review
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
