'use client';

import React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AdminShell } from '@/components/AdminShell';
import { adminFetch } from '@/lib/adminApi';

interface BlindPair {
  pairId: string;
  conversationId: string;
  userA: { id: string; firstName: string };
  userB: { id: string; firstName: string };
  mutualReveal: boolean;
  expiresAt: number;
  status: string;
}

export default function BlindDatesPage() {
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['admin-blind-dates'],
    queryFn: () => adminFetch<{ pairs: BlindPair[] }>('/api/admin/blind-dates'),
  });

  const terminate = async (pairId: string) => {
    const reason = window.prompt('Reason for terminating pairing:', 'Safety review') || '';
    await adminFetch(`/api/admin/blind-dates/${encodeURIComponent(pairId)}/terminate`, {
      method: 'POST',
      body: { reason },
    });
    await qc.invalidateQueries({ queryKey: ['admin-blind-dates'] });
  };

  return (
    <AdminShell breadcrumb="Trust & Safety / Blind Date Monitoring">
      <div className="mb-5">
        <h1 className="text-xl font-bold text-[#1c1515]">Blind Date Monitoring</h1>
        <p className="text-xs text-[#6e6262]">
          Metadata-only session oversight (private voice or message content is never exposed)
        </p>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-[#f2e8e8] bg-white">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#fdf2f2] text-[11px] font-bold uppercase text-[#6e6262]">
            <tr>
              <th className="px-4 py-3">Pair ID</th>
              <th className="px-4 py-3">Participants</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Mutual Reveal</th>
              <th className="px-4 py-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#f2e8e8]">
            {isLoading ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-[#6e6262]">
                  Loading pairings...
                </td>
              </tr>
            ) : !data?.pairs.length ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-[#6e6262]">
                  No active Blind Date pairings right now.
                </td>
              </tr>
            ) : (
              data.pairs.map((p) => (
                <tr key={p.pairId}>
                  <td className="px-4 py-3 font-mono">{p.pairId}</td>
                  <td className="px-4 py-3">
                    {p.userA.firstName} ({p.userA.id}) ↔ {p.userB.firstName} ({p.userB.id})
                  </td>
                  <td className="px-4 py-3 font-bold capitalize">{p.status}</td>
                  <td className="px-4 py-3">{p.mutualReveal ? 'Revealed' : 'Pending'}</td>
                  <td className="px-4 py-3">
                    <button
                      onClick={() => terminate(p.pairId)}
                      className="rounded-full bg-[#fee2e2] px-3 py-1 font-bold text-[#dc2626]"
                    >
                      Force Unpair
                    </button>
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
