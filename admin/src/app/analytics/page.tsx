'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { AdminShell } from '@/components/AdminShell';
import { adminFetch } from '@/lib/adminApi';

interface AnalyticsResponse {
  totals: {
    users: number;
    verifiedUsers: number;
    matches: number;
    conversations: number;
    messages: number;
    campaignsSent: number;
    reportsOpen: number;
  };
  verificationPassRate: number;
}

export default function AnalyticsPage() {
  const { data } = useQuery({
    queryKey: ['admin-analytics'],
    queryFn: () => adminFetch<AnalyticsResponse>('/api/admin/analytics'),
  });

  return (
    <AdminShell breadcrumb="Platform / Analytics">
      <div className="mb-5">
        <h1 className="text-xl font-bold text-[#1c1515]">Platform Analytics Centre</h1>
        <p className="text-xs text-[#6e6262]">
          Aggregated conversion, verification performance, and engagement metrics
        </p>
      </div>

      {data && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-[#f2e8e8] bg-white p-5">
            <div className="text-xs text-[#6e6262]">Verification Pass Rate</div>
            <div className="mt-1 text-2xl font-extrabold text-[#107a4d]">
              {data.verificationPassRate}%
            </div>
          </div>
          <div className="rounded-2xl border border-[#f2e8e8] bg-white p-5">
            <div className="text-xs text-[#6e6262]">Verified / Total Users</div>
            <div className="mt-1 text-2xl font-extrabold">
              {data.totals.verifiedUsers} / {data.totals.users}
            </div>
          </div>
          <div className="rounded-2xl border border-[#f2e8e8] bg-white p-5">
            <div className="text-xs text-[#6e6262]">Matches / Conversations</div>
            <div className="mt-1 text-2xl font-extrabold">
              {data.totals.matches} / {data.totals.conversations}
            </div>
          </div>
          <div className="rounded-2xl border border-[#f2e8e8] bg-white p-5">
            <div className="text-xs text-[#6e6262]">Campaigns Sent</div>
            <div className="mt-1 text-2xl font-extrabold">{data.totals.campaignsSent}</div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
