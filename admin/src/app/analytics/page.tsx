'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart,
  Bar,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  Legend,
} from 'recharts';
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
    verificationsTotal?: number;
  };
  verificationPassRate: number;
  dailySeries?: {
    label: string;
    users: number;
    matches: number;
    verifications: number;
  }[];
}

export default function AnalyticsPage() {
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['admin-analytics'],
    queryFn: () => adminFetch<AnalyticsResponse>('/api/admin/analytics'),
    refetchInterval: 30_000,
  });

  return (
    <AdminShell breadcrumb="Platform / Analytics">
      <div className="mb-5">
        <h1 className="text-xl font-bold text-[#1c1515]">Platform Analytics Centre</h1>
        <p className="text-xs text-[#6e6262]">
          Live verified database counts, engagement metrics, and 14-day activity chart
        </p>
      </div>

      {isLoading && (
        <div className="rounded-2xl border border-[#f2e8e8] bg-white p-8 text-center text-xs text-[#6e6262]">
          Loading analytics metrics...
        </div>
      )}

      {isError && (
        <div className="rounded-xl bg-[#fee2e2] px-4 py-3 text-xs text-[#dc2626]">
          {error instanceof Error ? error.message : 'Unable to load analytics.'}
        </div>
      )}

      {data && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-2xl border border-[#f2e8e8] bg-white p-5">
              <div className="text-xs text-[#6e6262]">Verification Pass Rate</div>
              <div className="mt-1 text-2xl font-extrabold text-[#107a4d]">
                {data.verificationPassRate}%
              </div>
              <div className="mt-1 text-[11px] text-[#6e6262]">
                Across {data.totals.verificationsTotal ?? 0} evaluated sessions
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
              <div className="text-xs text-[#6e6262]">Active 3-Day Messages</div>
              <div className="mt-1 text-2xl font-extrabold">{data.totals.messages}</div>
            </div>
            <div className="rounded-2xl border border-[#f2e8e8] bg-white p-5">
              <div className="text-xs text-[#6e6262]">Open / Escalated Reports</div>
              <div className="mt-1 text-2xl font-extrabold text-[#a91d2e]">
                {data.totals.reportsOpen}
              </div>
            </div>
            <div className="rounded-2xl border border-[#f2e8e8] bg-white p-5">
              <div className="text-xs text-[#6e6262]">Delivered Campaigns</div>
              <div className="mt-1 text-2xl font-extrabold">{data.totals.campaignsSent}</div>
            </div>
          </div>

          {data.dailySeries && data.dailySeries.length > 0 && (
            <div className="rounded-2xl border border-[#f2e8e8] bg-white p-5">
              <h2 className="mb-4 text-sm font-bold text-[#1c1515]">
                14-Day Signups, Matches & Verifications Trend
              </h2>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.dailySeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f2e8e8" />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="users" name="New Users" fill="#a91d2e" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="matches" name="Matches" fill="#ff5459" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="verifications" name="Verifications" fill="#107a4d" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </div>
      )}
    </AdminShell>
  );
}
