'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, Heart } from 'lucide-react';
import { adminFetch, AdminUserSession, saveAdminTokens } from '@/lib/adminApi';

export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaRequired, setMfaRequired] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await adminFetch<{
        accessToken: string;
        refreshToken: string;
        admin: AdminUserSession;
      }>('/api/admin/auth/login', {
        method: 'POST',
        body: { email, password, ...(mfaCode ? { mfaCode } : {}) },
      });
      saveAdminTokens(res.accessToken, res.refreshToken, res.admin);
      router.replace('/');
    } catch (err) {
      const e2 = err as Error & { code?: string };
      if (e2.code === 'MFA_REQUIRED') {
        setMfaRequired(true);
      }
      setError(e2.message || 'Sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#fdf9f8] p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-2xl border border-[#f2e8e8] bg-white p-8 shadow-sm"
      >
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#a91d2e] text-white">
            <Heart className="h-5 w-5 fill-white" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-[#1c1515]">AfforDating Admin</h1>
            <p className="text-xs text-[#6e6262]">
              Internal Operations & Trust Console
            </p>
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#6e6262]">
              Admin Username or Email
            </label>
            <input
              type="text"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter admin username or email"
              autoComplete="username"
              required
              className="w-full rounded-xl border border-[#eadddd] bg-[#fdf9f8] px-3.5 py-2.5 text-sm focus:border-[#a91d2e] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#6e6262]">
              Password
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="w-full rounded-xl border border-[#eadddd] bg-[#fdf9f8] px-3.5 py-2.5 pr-10 text-sm focus:border-[#a91d2e] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6e6262] hover:text-[#a91d2e]"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {(mfaRequired || mfaCode) && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#6e6262]">
                MFA Authenticator Code
              </label>
              <input
                type="text"
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value)}
                placeholder="6-digit code"
                maxLength={6}
                className="w-full rounded-xl border border-[#eadddd] bg-[#fdf9f8] px-3.5 py-2.5 text-sm tracking-widest focus:border-[#a91d2e] focus:outline-none"
              />
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-[#fee2e2] px-3.5 py-2 text-xs font-medium text-[#dc2626]">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-full bg-[#a91d2e] py-3 text-sm font-bold text-white transition hover:bg-[#8e1625] disabled:opacity-60"
          >
            {loading ? 'Signing in...' : 'Sign In to Console'}
          </button>
        </div>

        <p className="mt-4 text-center text-[11px] text-[#9a8e8e]">
          Protected by RBAC, TOTP MFA, and immutable audit logging.
        </p>
      </form>
    </div>
  );
}
