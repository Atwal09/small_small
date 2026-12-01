'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { AdminShell } from '@/components/AdminShell';
import { adminFetch } from '@/lib/adminApi';

interface HealthCheck {
  service: string;
  status: string;
  responseTimeMs: number;
  lastCheck: number;
}

export default function SystemHealthPage() {
  const { data, refetch, isFetching } = useQuery({
    queryKey: ['admin-health'],
    queryFn: () => adminFetch<{ checks: HealthCheck[] }>('/api/admin/health'),
    refetchInterval: 20_000,
  });

  return (
    <AdminShell breadcrumb="Platform / System Health">
      <div className="mb-5 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-[#1c1515]">System Health Monitor</h1>
          <p className="text-xs text-[#6e6262]">
            Live probe status across PostgreSQL, PostGIS, Redis, Socket.IO, FCM, S3, and OAuth
          </p>
        </div>
        <button
          onClick={() => refetch()}
          className="rounded-full bg-[#a91d2e] px-4 py-2 text-xs font-bold text-white"
        >
          {isFetching ? 'Probing...' : 'Run Live Probe'}
        </button>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-[#f2e8e8] bg-white">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#fdf2f2] text-[11px] font-bold uppercase text-[#6e6262]">
            <tr>
              <th className="px-4 py-3">Service</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Response Time</th>
              <th className="px-4 py-3">Last Check</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#f2e8e8]">
            {(data?.checks || []).map((c) => (
              <tr key={c.service}>
                <td className="px-4 py-3 font-bold">{c.service}</td>
                <td className="px-4 py-3">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      c.status === 'operational'
                        ? 'bg-[#d9fbe8] text-[#107a4d]'
                        : 'bg-[#fef3c7] text-[#d97706]'
                    }`}
                  >
                    {c.status}
                  </span>
                </td>
                <td className="px-4 py-3">{c.responseTimeMs} ms</td>
                <td className="px-4 py-3">{new Date(c.lastCheck).toLocaleTimeString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AdminShell>
  );
}
