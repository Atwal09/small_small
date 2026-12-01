'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AdminShell } from '@/components/AdminShell';
import { adminFetch } from '@/lib/adminApi';

interface MatchRow {
  id: string;
  userA: { id: string; name: string };
  userB: { id: string; name: string };
  createdAt: number;
  status: string;
}

export default function MatchesPage() {
  const [search, setSearch] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['admin-matches', search],
    queryFn: () =>
      adminFetch<{ matches: MatchRow[] }>(
        `/api/admin/matches?search=${encodeURIComponent(search)}`,
      ),
  });

  return (
    <AdminShell breadcrumb="Engagement / Matches & Connections">
      <div className="mb-5 flex items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#1c1515]">Matches & Connections</h1>
          <p className="text-xs text-[#6e6262]">Connection lifecycle metadata</p>
        </div>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search Match ID or User ID..."
          className="w-64 rounded-xl border border-[#eadddd] bg-white px-3 py-2 text-xs"
        />
      </div>

      <div className="overflow-x-auto rounded-2xl border border-[#f2e8e8] bg-white">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#fdf2f2] text-[11px] font-bold uppercase text-[#6e6262]">
            <tr>
              <th className="px-4 py-3">Match ID</th>
              <th className="px-4 py-3">Users</th>
              <th className="px-4 py-3">Created</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#f2e8e8]">
            {isLoading ? (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-[#6e6262]">
                  Loading matches...
                </td>
              </tr>
            ) : (
              (data?.matches || []).map((m) => (
                <tr key={m.id}>
                  <td className="px-4 py-3 font-mono font-bold">{m.id}</td>
                  <td className="px-4 py-3">
                    {m.userA.name} ({m.userA.id}) ↔ {m.userB.name} ({m.userB.id})
                  </td>
                  <td className="px-4 py-3">{new Date(m.createdAt).toLocaleDateString()}</td>
                  <td className="px-4 py-3 font-bold text-[#107a4d]">{m.status}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </AdminShell>
  );
}
