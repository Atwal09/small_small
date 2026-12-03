'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { AdminShell } from '@/components/AdminShell';
import { adminFetch } from '@/lib/adminApi';

interface AdminUserRow {
  id: string;
  firstName: string;
  lastName: string;
  username: string;
  email: string;
  phone: string;
  city: string;
  gender: string;
  age: number;
  isVerified: boolean;
  accountStatus: string;
  subscriptionTier: string;
  createdAt: number;
}

export default function UsersPage() {
  const [search, setSearch] = useState('');
  const [city, setCity] = useState('');
  const [verified, setVerified] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: ['admin-users', search, city, verified, status, page],
    queryFn: () => {
      const qs = new URLSearchParams({
        search,
        city,
        verified,
        status,
        page: String(page),
        limit: '15',
      }).toString();
      return adminFetch<{ users: AdminUserRow[]; total: number; page: number; limit: number }>(
        `/api/admin/users?${qs}`,
      );
    },
  });

  const sanitizeCsvCell = (val: unknown) => {
    const str = String(val ?? '');
    const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
    return `"${neutralized.replace(/"/g, '""')}"`;
  };

  const exportCsv = () => {
    if (!data?.users.length) return;
    const rows = [
      ['ID', 'Name', 'Username', 'Email', 'City', 'Gender', 'Age', 'Verified', 'Status'].join(','),
      ...data.users.map((u) =>
        [
          u.id,
          `${u.firstName} ${u.lastName}`.trim(),
          u.username,
          u.email,
          u.city,
          u.gender,
          u.age,
          u.isVerified,
          u.accountStatus,
        ]
          .map(sanitizeCsvCell)
          .join(','),
      ),
    ].join('\n');
    const blob = new Blob([rows], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'affordating-users.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <AdminShell breadcrumb="User Management / Users">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#1c1515]">User Management</h1>
          <p className="text-xs text-[#6e6262]">
            Search, filter, and moderate registered AfforDating accounts
          </p>
        </div>
        <button
          onClick={exportCsv}
          className="rounded-full border border-[#eadddd] bg-white px-4 py-2 text-xs font-semibold hover:border-[#a91d2e]"
        >
          Export CSV
        </button>
      </div>

      {/* Filter Bar */}
      <div className="mb-4 flex flex-wrap gap-3 rounded-2xl border border-[#f2e8e8] bg-white p-4">
        <input
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder="Search User ID, Name, Username, Email, Phone..."
          className="min-w-[240px] flex-1 rounded-xl border border-[#eadddd] bg-[#fdf9f8] px-3 py-2 text-xs"
        />
        <input
          value={city}
          onChange={(e) => {
            setCity(e.target.value);
            setPage(1);
          }}
          placeholder="Filter City"
          className="w-36 rounded-xl border border-[#eadddd] bg-[#fdf9f8] px-3 py-2 text-xs"
        />
        <select
          value={verified}
          onChange={(e) => {
            setVerified(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-[#eadddd] bg-[#fdf9f8] px-3 py-2 text-xs"
        >
          <option value="">Verification: All</option>
          <option value="true">Verified</option>
          <option value="false">Unverified</option>
        </select>
        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-[#eadddd] bg-[#fdf9f8] px-3 py-2 text-xs"
        >
          <option value="">Status: All</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
          <option value="deactivated">Deactivated</option>
        </select>
      </div>

      {/* Table */}
      <div className="overflow-x-auto rounded-2xl border border-[#f2e8e8] bg-white">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#fdf2f2] text-[11px] font-bold uppercase text-[#6e6262]">
            <tr>
              <th className="px-4 py-3">User</th>
              <th className="px-4 py-3">User ID</th>
              <th className="px-4 py-3">Contact</th>
              <th className="px-4 py-3">City</th>
              <th className="px-4 py-3">Gender / Age</th>
              <th className="px-4 py-3">Verification</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#f2e8e8]">
            {isLoading ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-[#6e6262]">
                  Loading users...
                </td>
              </tr>
            ) : !data?.users.length ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-[#6e6262]">
                  No matching users found.
                </td>
              </tr>
            ) : (
              data.users.map((u) => (
                <tr key={u.id} className="hover:bg-[#fdf9f8]">
                  <td className="px-4 py-3">
                    <div className="font-bold text-[#1c1515]">
                      {u.firstName} {u.lastName}
                    </div>
                    <div className="text-[11px] text-[#6e6262]">@{u.username}</div>
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px]">{u.id}</td>
                  <td className="px-4 py-3">
                    <div>{u.email || '-'}</div>
                    <div className="text-[11px] text-[#6e6262]">{u.phone || ''}</div>
                  </td>
                  <td className="px-4 py-3">{u.city}</td>
                  <td className="px-4 py-3">
                    {u.gender}, {u.age}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        u.isVerified
                          ? 'bg-[#d9fbe8] text-[#107a4d]'
                          : 'bg-[#fef3c7] text-[#d97706]'
                      }`}
                    >
                      {u.isVerified ? 'Verified' : 'Unverified'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold capitalize ${
                        u.accountStatus === 'active'
                          ? 'bg-[#d9fbe8] text-[#107a4d]'
                          : 'bg-[#fee2e2] text-[#dc2626]'
                      }`}
                    >
                      {u.accountStatus}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <Link
                      href={`/users/${u.id}`}
                      className="font-bold text-[#a91d2e] hover:underline"
                    >
                      Inspect
                    </Link>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>

        {data && (
          <div className="flex items-center justify-between border-t border-[#f2e8e8] px-4 py-3 text-xs text-[#6e6262]">
            <span>
              Showing {data.users.length} of {data.total} users (Page {data.page})
            </span>
            <div className="flex gap-2">
              <button
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-[#eadddd] px-3 py-1 disabled:opacity-40"
              >
                Previous
              </button>
              <button
                disabled={page * 15 >= data.total}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-lg border border-[#eadddd] px-3 py-1 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </AdminShell>
  );
}
