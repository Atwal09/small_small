'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AdminShell } from '@/components/AdminShell';
import { adminFetch } from '@/lib/adminApi';

interface DashboardResponse {
  range: string;
  userMetrics: {
    totalUsers: number;
    onlineUsers: number;
    newToday: number;
    new7d: number;
    new30d: number;
    verifiedUsers: number;
    unverifiedUsers: number;
    activeAccounts: number;
    deactivatedAccounts: number;
    suspendedAccounts: number;
    onboardingFunnel: {
      stage1: number;
      stage2: number;
      stage3: number;
      complete: number;
    };
  };
  engagementMetrics: {
    totalMatches: number;
    activeConversations: number;
    openChatConversations: number;
    mutualMatchConversations: number;
    messagesSent: number;
    activeStories: number;
    activeHangouts: number;
    activeBlindDatePairings: number;
  };
  safetyMetrics: {
    pendingManualVerifications: number;
    highRiskVerifications: number;
    openReports: number;
    suspendedAccounts: number;
  };
  registrationSeries: { label: string; registrations: number }[];
}

export default function DashboardPage() {
  const [range, setRange] = useState<'today' | '7d' | '30d'>('7d');

  const { data, isLoading } = useQuery({
    queryKey: ['admin-dashboard', range],
    queryFn: () => adminFetch<DashboardResponse>(`/api/admin/dashboard?range=${range}`),
    refetchInterval: 30_000,
  });

  const u = data?.userMetrics;
  const e = data?.engagementMetrics;
  const s = data?.safetyMetrics;
  const total = Math.max(1, u?.totalUsers || 1);

  return (
    <AdminShell breadcrumb="Overview / Dashboard">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#1c1515]">Platform Overview</h1>
          <p className="text-xs text-[#6e6262]">
            Real-time user growth, verification safety, and engagement metrics
          </p>
        </div>

        <div className="flex gap-1.5 rounded-full border border-[#eadddd] bg-white p-1">
          {(
            [
              { key: 'today', label: 'Today' },
              { key: '7d', label: 'Last 7 Days' },
              { key: '30d', label: 'Last 30 Days' },
            ] as const
          ).map((r) => (
            <button
              key={r.key}
              onClick={() => setRange(r.key)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                range === r.key
                  ? 'bg-[#a91d2e] text-white'
                  : 'text-[#6e6262] hover:text-[#1c1515]'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {isLoading || !data ? (
        <div className="rounded-2xl border border-[#f2e8e8] bg-white p-8 text-center text-sm text-[#6e6262]">
          Loading live platform metrics...
        </div>
      ) : (
        <div className="space-y-5">
          {/* Top KPI Row */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Link
              href="/users"
              className="rounded-2xl border border-[#f2e8e8] bg-white p-4 transition hover:border-[#a91d2e]"
            >
              <div className="text-xs font-medium text-[#6e6262]">Total Registered Users</div>
              <div className="mt-1 text-2xl font-extrabold text-[#1c1515]">
                {u?.totalUsers.toLocaleString()}
              </div>
              <div className="mt-1 text-[11px] text-[#107a4d]">
                Today: +{u?.newToday} · 7d: +{u?.new7d} · 30d: +{u?.new30d}
              </div>
            </Link>

            <Link
              href="/users"
              className="rounded-2xl border border-[#f2e8e8] bg-white p-4 transition hover:border-[#a91d2e]"
            >
              <div className="text-xs font-medium text-[#6e6262]">Active / Online Users</div>
              <div className="mt-1 text-2xl font-extrabold text-[#1c1515]">
                {u?.onlineUsers.toLocaleString()}
              </div>
              <div className="mt-1 text-[11px] text-[#6e6262]">
                Verified: {u?.verifiedUsers} · Suspended: {u?.suspendedAccounts}
              </div>
            </Link>

            <Link
              href="/verifications?status=MANUAL_REVIEW"
              className="rounded-2xl border border-[#f2e8e8] bg-white p-4 transition hover:border-[#a91d2e]"
            >
              <div className="text-xs font-medium text-[#6e6262]">Pending Manual Verifications</div>
              <div className="mt-1 text-2xl font-extrabold text-[#a91d2e]">
                {s?.pendingManualVerifications}
              </div>
              <div className="mt-1 text-[11px] text-[#dc2626]">
                {s?.highRiskVerifications} high-risk PAD flags
              </div>
            </Link>

            <Link
              href="/reports"
              className="rounded-2xl border border-[#f2e8e8] bg-white p-4 transition hover:border-[#a91d2e]"
            >
              <div className="text-xs font-medium text-[#6e6262]">Open Safety Reports</div>
              <div className="mt-1 text-2xl font-extrabold text-[#1c1515]">
                {s?.openReports}
              </div>
              <div className="mt-1 text-[11px] text-[#6e6262]">
                Click to inspect moderation queue
              </div>
            </Link>
          </div>

          {/* Secondary Engagement Row */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Link
              href="/matches"
              className="rounded-2xl border border-[#f2e8e8] bg-white p-4 hover:border-[#a91d2e]"
            >
              <div className="text-xs font-medium text-[#6e6262]">Mutual Matches</div>
              <div className="mt-1 text-xl font-bold">{e?.totalMatches}</div>
            </Link>
            <Link
              href="/messages"
              className="rounded-2xl border border-[#f2e8e8] bg-white p-4 hover:border-[#a91d2e]"
            >
              <div className="text-xs font-medium text-[#6e6262]">Active Conversations</div>
              <div className="mt-1 text-xl font-bold">{e?.activeConversations}</div>
              <div className="mt-1 text-[11px] text-[#6e6262]">
                {e?.openChatConversations} Open Chat · {e?.mutualMatchConversations} Match
              </div>
            </Link>
            <Link
              href="/messages"
              className="rounded-2xl border border-[#f2e8e8] bg-white p-4 hover:border-[#a91d2e]"
            >
              <div className="text-xs font-medium text-[#6e6262]">Messages Sent</div>
              <div className="mt-1 text-xl font-bold">{e?.messagesSent}</div>
            </Link>
            <div className="rounded-2xl border border-[#f2e8e8] bg-white p-4">
              <div className="text-xs font-medium text-[#6e6262]">Stories / Hangouts / Blind Date</div>
              <div className="mt-1 flex items-center gap-1.5 text-xl font-bold">
                <Link href="/stories" className="hover:text-[#a91d2e]">{e?.activeStories ?? 0}</Link>
                <span className="text-[#9a8e8e]">/</span>
                <Link href="/hangouts" className="hover:text-[#a91d2e]">{e?.activeHangouts ?? 0}</Link>
                <span className="text-[#9a8e8e]">/</span>
                <Link href="/blind-dates" className="hover:text-[#a91d2e]">{e?.activeBlindDatePairings ?? 0}</Link>
              </div>
            </div>
          </div>

          {/* Registrations Chart */}
          <div className="rounded-2xl border border-[#f2e8e8] bg-white p-5">
            <h2 className="text-sm font-bold text-[#1c1515]">
              User Registrations ({range})
            </h2>
            <p className="mb-4 text-xs text-[#6e6262]">
              New account signups aggregated from PostgreSQL / Store
            </p>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.registrationSeries}>
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="registrations" fill="#a91d2e" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
