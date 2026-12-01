'use client';

import React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AdminShell } from '@/components/AdminShell';
import { adminFetch } from '@/lib/adminApi';

interface HangoutRow {
  id: string;
  title: string;
  description: string;
  category: string;
  location: string;
  hostName: string;
  maxPeople: number;
  interestedUserIds?: string[];
  joinRequests?: { userId: string; status: string }[];
}

export default function HangoutsPage() {
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['admin-hangouts'],
    queryFn: () => adminFetch<{ hangouts: HangoutRow[] }>('/api/admin/hangouts'),
  });

  const cancelHangout = async (id: string) => {
    const reason = window.prompt('Reason for removing hangout:', 'Unsafe or spam') || '';
    await adminFetch(`/api/admin/hangouts/${id}`, { method: 'DELETE', body: { reason } });
    await qc.invalidateQueries({ queryKey: ['admin-hangouts'] });
  };

  return (
    <AdminShell breadcrumb="Trust & Safety / Hangouts">
      <div className="mb-5">
        <h1 className="text-xl font-bold text-[#1c1515]">Hangouts Management</h1>
        <p className="text-xs text-[#6e6262]">
          Review local meetups, host capacity, join requests, and safety flags
        </p>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-[#f2e8e8] bg-white">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#fdf2f2] text-[11px] font-bold uppercase text-[#6e6262]">
            <tr>
              <th className="px-4 py-3">Hangout</th>
              <th className="px-4 py-3">Category</th>
              <th className="px-4 py-3">Location</th>
              <th className="px-4 py-3">Host</th>
              <th className="px-4 py-3">Interested / Requests</th>
              <th className="px-4 py-3">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#f2e8e8]">
            {isLoading ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-[#6e6262]">
                  Loading hangouts...
                </td>
              </tr>
            ) : (
              (data?.hangouts || []).map((h) => (
                <tr key={h.id}>
                  <td className="px-4 py-3">
                    <div className="font-bold text-[#1c1515]">{h.title}</div>
                    <div className="text-[11px] text-[#6e6262]">{h.description}</div>
                  </td>
                  <td className="px-4 py-3">{h.category}</td>
                  <td className="px-4 py-3">{h.location}</td>
                  <td className="px-4 py-3">{h.hostName}</td>
                  <td className="px-4 py-3">
                    {h.interestedUserIds?.length || 0} / {h.joinRequests?.length || 0} (max {h.maxPeople})
                  </td>
                  <td className="px-4 py-3">
                    <button
                      onClick={() => cancelHangout(h.id)}
                      className="rounded-full bg-[#fdeceb] px-3 py-1 font-bold text-[#a91d2e]"
                    >
                      Cancel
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
