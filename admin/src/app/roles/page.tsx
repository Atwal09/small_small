'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AdminShell } from '@/components/AdminShell';
import { adminFetch, AdminRole } from '@/lib/adminApi';

interface AdminRow {
  id: string;
  email: string;
  name: string;
  role: AdminRole;
  mfaEnabled: boolean;
  status: string;
  lastLoginAt: number | null;
}

export default function RolesPage() {
  const qc = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<AdminRole>('moderator');
  const [password, setPassword] = useState('');

  const { data } = useQuery({
    queryKey: ['admin-roles'],
    queryFn: () => adminFetch<{ admins: AdminRow[] }>('/api/admin/roles'),
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    await adminFetch('/api/admin/roles', {
      method: 'POST',
      body: { email, name, role, password },
    });
    setCreating(false);
    setEmail('');
    setName('');
    setPassword('');
    await qc.invalidateQueries({ queryKey: ['admin-roles'] });
  };

  return (
    <AdminShell breadcrumb="Administration / Admin Users & Roles">
      <div className="mb-5 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-[#1c1515]">Admin Users & RBAC Roles</h1>
          <p className="text-xs text-[#6e6262]">
            Manage role-based permissions enforced on the Node.js backend
          </p>
        </div>
        <button
          onClick={() => setCreating((v) => !v)}
          className="rounded-full bg-[#a91d2e] px-4 py-2 text-xs font-bold text-white"
        >
          + Create Admin
        </button>
      </div>

      {creating && (
        <form
          onSubmit={handleCreate}
          className="mb-5 grid grid-cols-1 gap-3 rounded-2xl border border-[#f2e8e8] bg-white p-4 text-xs sm:grid-cols-5"
        >
          <input
            required
            placeholder="Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="rounded-xl border border-[#eadddd] px-3 py-2"
          />
          <input
            required
            type="email"
            placeholder="Work Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="rounded-xl border border-[#eadddd] px-3 py-2"
          />
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as AdminRole)}
            className="rounded-xl border border-[#eadddd] px-3 py-2"
          >
            <option value="super_admin">Super Admin</option>
            <option value="moderator">Moderator</option>
            <option value="verification_reviewer">Verification Reviewer</option>
            <option value="support_admin">Support Admin</option>
            <option value="analyst">Analyst</option>
          </select>
          <input
            required
            type="password"
            placeholder="Initial Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="rounded-xl border border-[#eadddd] px-3 py-2"
          />
          <button type="submit" className="rounded-full bg-[#a91d2e] font-bold text-white">
            Save Admin
          </button>
        </form>
      )}

      <div className="overflow-x-auto rounded-2xl border border-[#f2e8e8] bg-white">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#fdf2f2] text-[11px] font-bold uppercase text-[#6e6262]">
            <tr>
              <th className="px-4 py-3">Admin</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">MFA</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Last Login</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#f2e8e8]">
            {(data?.admins || []).map((a) => (
              <tr key={a.id}>
                <td className="px-4 py-3">
                  <div className="font-bold">{a.name}</div>
                  <div className="text-[11px] text-[#6e6262]">{a.email}</div>
                </td>
                <td className="px-4 py-3 capitalize font-semibold">
                  {a.role.replace('_', ' ')}
                </td>
                <td className="px-4 py-3">{a.mfaEnabled ? 'TOTP Enabled' : 'Disabled'}</td>
                <td className="px-4 py-3 capitalize">{a.status}</td>
                <td className="px-4 py-3">
                  {a.lastLoginAt ? new Date(a.lastLoginAt).toLocaleString() : 'Never'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AdminShell>
  );
}
