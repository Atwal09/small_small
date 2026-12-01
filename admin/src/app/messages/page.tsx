'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AdminShell } from '@/components/AdminShell';
import { adminFetch } from '@/lib/adminApi';

interface MessagesResponse {
  stats: {
    totalMessages: number;
    activeConversations: number;
    openChatConversations: number;
    mutualMatchConversations: number;
    sevenMessageLimitReached: number;
    reportedConversations: number;
  };
  conversations: {
    id: string;
    participantIds: string[];
    isMutualMatch: boolean;
    messageCount: number;
    maxFreeMessagesUsed: number;
    isReported: boolean;
  }[];
}

export default function MessagesPage() {
  const [inspectConv, setInspectConv] = useState<{
    id: string;
    messages: { id: string; senderId: string; text: string; timestampLabel: string }[];
  } | null>(null);

  const { data } = useQuery({
    queryKey: ['admin-messages'],
    queryFn: () => adminFetch<MessagesResponse>('/api/admin/messages'),
  });

  const openReportedConv = async (id: string) => {
    try {
      const res = await adminFetch<{
        conversation: {
          id: string;
          messages: { id: string; senderId: string; text: string; timestampLabel: string }[];
        };
      }>(`/api/admin/messages/reported/${id}`);
      setInspectConv(res.conversation);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Unable to inspect conversation.');
    }
  };

  return (
    <AdminShell breadcrumb="Engagement / Messages">
      <div className="mb-5">
        <h1 className="text-xl font-bold text-[#1c1515]">Messages Management</h1>
        <p className="text-xs text-[#6e6262]">
          7-message Open Chat allowance tracking and report-scoped safety inspection only
        </p>
      </div>

      {data && (
        <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-[#f2e8e8] bg-white p-4">
            <div className="text-xs text-[#6e6262]">Total Messages</div>
            <div className="text-xl font-bold">{data.stats.totalMessages}</div>
          </div>
          <div className="rounded-2xl border border-[#f2e8e8] bg-white p-4">
            <div className="text-xs text-[#6e6262]">Open Chat vs Match</div>
            <div className="text-xl font-bold">
              {data.stats.openChatConversations} / {data.stats.mutualMatchConversations}
            </div>
          </div>
          <div className="rounded-2xl border border-[#f2e8e8] bg-white p-4">
            <div className="text-xs text-[#6e6262]">7-Free Limit Reached</div>
            <div className="text-xl font-bold">{data.stats.sevenMessageLimitReached}</div>
          </div>
          <div className="rounded-2xl border border-[#f2e8e8] bg-white p-4">
            <div className="text-xs text-[#6e6262]">Reported Conversations</div>
            <div className="text-xl font-bold text-[#dc2626]">
              {data.stats.reportedConversations}
            </div>
          </div>
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl border border-[#f2e8e8] bg-white">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#fdf2f2] text-[11px] font-bold uppercase text-[#6e6262]">
            <tr>
              <th className="px-4 py-3">Conversation ID</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">7-Msg Allowance</th>
              <th className="px-4 py-3">Messages</th>
              <th className="px-4 py-3">Report Linkage</th>
              <th className="px-4 py-3">Authorized Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#f2e8e8]">
            {(data?.conversations || []).map((c) => (
              <tr key={c.id}>
                <td className="px-4 py-3 font-mono font-bold">{c.id}</td>
                <td className="px-4 py-3">{c.isMutualMatch ? 'Mutual Match' : 'Open Chat'}</td>
                <td className="px-4 py-3">
                  {c.isMutualMatch ? 'Unlimited' : `${c.maxFreeMessagesUsed} / 7 used`}
                </td>
                <td className="px-4 py-3">{c.messageCount}</td>
                <td className="px-4 py-3">{c.isReported ? 'Reported' : 'None'}</td>
                <td className="px-4 py-3">
                  {c.isReported ? (
                    <button
                      onClick={() => openReportedConv(c.id)}
                      className="font-bold text-[#a91d2e] hover:underline"
                    >
                      Inspect via Report
                    </button>
                  ) : (
                    <span className="text-[#9a8e8e]">Private (No Report)</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {inspectConv && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-5 text-xs">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-bold">Reported Conversation {inspectConv.id}</h3>
              <button onClick={() => setInspectConv(null)} className="font-bold text-[#a91d2e]">
                Close
              </button>
            </div>
            <div className="max-h-80 space-y-2 overflow-y-auto">
              {inspectConv.messages.map((m) => (
                <div key={m.id} className="rounded-xl bg-[#fdf9f8] p-2.5">
                  <div className="font-bold">
                    {m.senderId} · {m.timestampLabel}
                  </div>
                  <div>{m.text}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
