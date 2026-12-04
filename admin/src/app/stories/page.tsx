'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AdminShell } from '@/components/AdminShell';
import { adminFetch } from '@/lib/adminApi';

interface StoryRow {
  id: string;
  userId: string;
  userName: string;
  storyImageUrl?: string;
  imageUrl?: string;
  caption: string;
  expiresInHours: number;
  expired: boolean;
  createdAt: number;
}

export default function StoriesPage() {
  const qc = useQueryClient();
  const [filter, setFilter] = useState<'active' | 'expired'>('active');

  const { data, isLoading } = useQuery({
    queryKey: ['admin-stories'],
    queryFn: () => adminFetch<{ stories: StoryRow[] }>('/api/admin/stories'),
  });

  const removeStory = async (id: string) => {
    const reason = window.prompt('Reason for removing story:', 'Policy violation') || '';
    await adminFetch(`/api/admin/stories/${id}`, { method: 'DELETE', body: { reason } });
    await qc.invalidateQueries({ queryKey: ['admin-stories'] });
  };

  const list = (data?.stories || []).filter((s) =>
    filter === 'active' ? !s.expired : s.expired,
  );

  return (
    <AdminShell breadcrumb="Trust & Safety / Stories">
      <div className="mb-5 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-[#1c1515]">Stories Management</h1>
          <p className="text-xs text-[#6e6262]">Monitor active and expired 24-hour user stories</p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setFilter('active')}
            className={`rounded-full px-4 py-1.5 text-xs font-semibold ${
              filter === 'active' ? 'bg-[#a91d2e] text-white' : 'bg-white text-[#6e6262]'
            }`}
          >
            Active
          </button>
          <button
            onClick={() => setFilter('expired')}
            className={`rounded-full px-4 py-1.5 text-xs font-semibold ${
              filter === 'expired' ? 'bg-[#a91d2e] text-white' : 'bg-white text-[#6e6262]'
            }`}
          >
            Expired
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="rounded-2xl bg-white p-8 text-center text-xs text-[#6e6262]">
          Loading stories...
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((s) => (
            <div key={s.id} className="overflow-hidden rounded-2xl border border-[#f2e8e8] bg-white">
              <img
                src={
                  /^https?:\/\//i.test(s.imageUrl || s.storyImageUrl || '') ||
                  (s.imageUrl || s.storyImageUrl || '').startsWith('/uploads/')
                    ? s.imageUrl || s.storyImageUrl
                    : ''
                }
                referrerPolicy="no-referrer"
                alt=""
                className="h-44 w-full object-cover"
              />
              <div className="p-4 text-xs">
                <div className="font-bold text-[#1c1515]">
                  {s.userName} · Expires {s.expiresInHours}h
                </div>
                <p className="mt-1 text-[#6e6262]">{s.caption || 'No caption'}</p>
                <button
                  onClick={() => removeStory(s.id)}
                  className="mt-3 w-full rounded-full bg-[#fdeceb] py-2 font-bold text-[#a91d2e] hover:bg-[#a91d2e] hover:text-white"
                >
                  Remove Story
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </AdminShell>
  );
}
