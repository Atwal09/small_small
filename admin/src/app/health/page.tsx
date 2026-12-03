'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AdminShell } from '@/components/AdminShell';
import { adminFetch } from '@/lib/adminApi';

interface HealthCheck {
  service: string;
  status: string;
  detail?: string;
  responseTimeMs: number;
  lastCheck: number;
}

export default function SystemHealthPage() {
  const [manualProbing, setManualProbing] = useState(false);

  const { data, refetch, isLoading, isError, error } = useQuery({
    queryKey: ['admin-health'],
    queryFn: () =>
      adminFetch<{ checks: HealthCheck[] }>('/api/admin/health', { timeoutMs: 8000 }),
    refetchInterval: 30_000,
    retry: 1,
  });

  const handleManualProbe = async () => {
    setManualProbing(true);
    try {
      await refetch();
    } finally {
      setManualProbing(false);
    }
  };

  return (
    <AdminShell breadcrumb="Platform / System Health">
      <div className="mb-5 flex items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#1c1515]">System Health Monitor</h1>
          <p className="text-xs text-[#6e6262]">
            Bounded timeout live probe across PostgreSQL, PostGIS, Redis, Socket.IO, FCM, S3, and OAuth
          </p>
        </div>
        <button
          disabled={manualProbing}
          onClick={handleManualProbe}
          className="rounded-full bg-[#a91d2e] px-4 py-2 text-xs font-bold text-white disabled:opacity-60"
        >
          {manualProbing ? 'Running Probe...' : 'Run Live Probe'}
        </button>
      </div>

      {isError && (
        <div className="mb-4 rounded-xl bg-[#fee2e2] px-4 py-3 text-xs text-[#dc2626]">
          {error instanceof Error ? error.message : 'Health probe failed or timed out.'}
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl border border-[#f2e8e8] bg-white">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#fdf2f2] text-[11px] font-bold uppercase text-[#6e6262]">
            <tr>
              <th className="px-4 py-3">Service</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Detail</th>
              <th className="px-4 py-3">Response Time</th>
              <th className="px-4 py-3">Last Check</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#f2e8e8]">
            {isLoading ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-[#6e6262]">
                  Running initial service check...
                </td>
              </tr>
            ) : !(data?.checks || []).length ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-[#6e6262]">
                  No health metrics available.
                </td>
              </tr>
            ) : (
              (data?.checks || []).map((c) => (
                <tr key={c.service}>
                  <td className="px-4 py-3 font-bold">{c.service}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        c.status === 'operational'
                          ? 'bg-[#d9fbe8] text-[#107a4d]'
                          : c.status === 'degraded'
                            ? 'bg-[#fee2e2] text-[#dc2626]'
                            : 'bg-[#fef3c7] text-[#d97706]'
                      }`}
                    >
                      {c.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-[#6e6262]">{c.detail || '-'}</td>
                  <td className="px-4 py-3">{c.responseTimeMs} ms</td>
                  <td className="px-4 py-3">{new Date(c.lastCheck).toLocaleTimeString()}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </AdminShell>
  );
}
