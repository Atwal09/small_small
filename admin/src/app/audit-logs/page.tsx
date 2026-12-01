'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AdminShell } from '@/components/AdminShell';
import { adminFetch } from '@/lib/adminApi';

interface AuditRow {
  id: string;
  adminId: string;
  action: string;
  targetResource: string;
  reason: string;
  ipAddress: string;
  createdAt: number;
}

export default function AuditLogsPage() {
  const [search, setSearch] = useState('');

  const { data } = useQuery({
    queryKey: ['admin-audit-logs', search],
    queryFn: () =>
      adminFetch<{ logs: AuditRow[] }>(
        `/api/admin/audit-logs?search=${encodeURIComponent(search)}`,
      ),
  });

  return (
    <AdminShell breadcrumb="Administration / Audit Logs">
      <div className="mb-5 flex items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#1c1515]">Immutable Audit Logs</h1>
          <p className="text-xs text-[#6e6262]">
            Append-only history of administrative actions (cannot be edited or deleted)
          </p>
        </div>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search admin, action, resource..."
          className="w-64 rounded-xl border border-[#eadddd] bg-white px-3 py-2 text-xs"
        />
      </div>

      <div className="overflow-x-auto rounded-2xl border border-[#f2e8e8] bg-white">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#fdf2f2] text-[11px] font-bold uppercase text-[#6e6262]">
            <tr>
              <th className="px-4 py-3">Admin ID</th>
              <th className="px-4 py-3">Action</th>
              <th className="px-4 py-3">Target</th>
              <th className="px-4 py-3">Reason</th>
              <th className="px-4 py-3">IP</th>
              <th className="px-4 py-3">Timestamp</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#f2e8e8]">
            {(data?.logs || []).map((l) => (
              <tr key={l.id}>
                <td className="px-4 py-3 font-mono">{l.adminId}</td>
                <td className="px-4 py-3 font-bold">{l.action}</td>
                <td className="px-4 py-3 font-mono">{l.targetResource}</td>
                <td className="px-4 py-3">{l.reason || '-'}</td>
                <td className="px-4 py-3">{l.ipAddress || '-'}</td>
                <td className="px-4 py-3">{new Date(l.createdAt).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AdminShell>
  );
}
