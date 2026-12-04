'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AdminShell } from '@/components/AdminShell';
import { adminFetch } from '@/lib/adminApi';

interface AppConfigState {
  mediapipeModelUrl: string;
  padModelUrl: string;
  maxVerificationRetries: number;
  verificationSessionTtlSec: number;
  freeOpenChatLimit: number;
  otpRateLimitPer10Min: number;
  blindDateEnabled: boolean;
  storiesEnabled: boolean;
  hangoutsEnabled: boolean;
  showSeedData?: boolean;
}

export default function ConfigPage() {
  const qc = useQueryClient();
  const [draft, setDraft] = useState<AppConfigState | null>(null);
  const [saving, setSaving] = useState(false);
  const [removingSeed, setRemovingSeed] = useState(false);

  const { data } = useQuery({
    queryKey: ['admin-config'],
    queryFn: () =>
      adminFetch<{ config: AppConfigState; history: { id: string; configKey: string; updatedBy: string; createdAt: number }[] }>(
        '/api/admin/config',
      ),
  });

  const form = draft ?? data?.config ?? null;
  const setForm = (next: AppConfigState) => setDraft(next);

  const saveConfig = async () => {
    if (!form) return;
    const reason = window.prompt('Audit reason for configuration change:', 'Updated config') || '';
    setSaving(true);
    try {
      await adminFetch('/api/admin/config', {
        method: 'PATCH',
        body: { patch: form, reason },
      });
      await qc.invalidateQueries({ queryKey: ['admin-config'] });
      alert('Configuration saved.');
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminShell breadcrumb="Platform / App Configuration">
      <div className="mb-5 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-[#1c1515]">App Configuration</h1>
          <p className="text-xs text-[#6e6262]">
            All configuration edits are validated, audited, and secret keys are never exposed
          </p>
        </div>
        <button
          disabled={saving || !form}
          onClick={saveConfig}
          className="rounded-full bg-[#a91d2e] px-5 py-2 text-xs font-bold text-white"
        >
          {saving ? 'Saving...' : 'Save Changes'}
        </button>
      </div>

      {form && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 text-xs">
          <div className="rounded-2xl border border-[#f2e8e8] bg-white p-5 space-y-3">
            <h2 className="text-sm font-bold">Verification & PAD</h2>
            <div>
              <label className="mb-1 block font-semibold">MediaPipe Model URL</label>
              <input
                value={form.mediapipeModelUrl}
                onChange={(e) => setForm({ ...form, mediapipeModelUrl: e.target.value })}
                className="w-full rounded-xl border border-[#eadddd] px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">PAD TFLite Model URL</label>
              <input
                value={form.padModelUrl}
                onChange={(e) => setForm({ ...form, padModelUrl: e.target.value })}
                placeholder="https://.../pad_minifasnet.tflite"
                className="w-full rounded-xl border border-[#eadddd] px-3 py-2"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-semibold">Max Retries</label>
                <input
                  type="number"
                  value={form.maxVerificationRetries}
                  onChange={(e) =>
                    setForm({ ...form, maxVerificationRetries: Number(e.target.value) })
                  }
                  className="w-full rounded-xl border border-[#eadddd] px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Session TTL (sec)</label>
                <input
                  type="number"
                  value={form.verificationSessionTtlSec}
                  onChange={(e) =>
                    setForm({ ...form, verificationSessionTtlSec: Number(e.target.value) })
                  }
                  className="w-full rounded-xl border border-[#eadddd] px-3 py-2"
                />
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-[#f2e8e8] bg-white p-5 space-y-3">
            <h2 className="text-sm font-bold">Discovery, Messaging & Feature Controls</h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-semibold">Free Open Chat Limit</label>
                <input
                  type="number"
                  value={form.freeOpenChatLimit}
                  onChange={(e) =>
                    setForm({ ...form, freeOpenChatLimit: Number(e.target.value) })
                  }
                  className="w-full rounded-xl border border-[#eadddd] px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">OTP Rate Limit / 10 min</label>
                <input
                  type="number"
                  value={form.otpRateLimitPer10Min}
                  onChange={(e) =>
                    setForm({ ...form, otpRateLimitPer10Min: Number(e.target.value) })
                  }
                  className="w-full rounded-xl border border-[#eadddd] px-3 py-2"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 pt-2 font-semibold">
              <input
                type="checkbox"
                checked={form.blindDateEnabled}
                onChange={(e) => setForm({ ...form, blindDateEnabled: e.target.checked })}
              />
              Blind Date Feature Enabled
            </label>
            <label className="flex items-center gap-2 font-semibold">
              <input
                type="checkbox"
                checked={form.storiesEnabled}
                onChange={(e) => setForm({ ...form, storiesEnabled: e.target.checked })}
              />
              24h Stories Enabled
            </label>
            <label className="flex items-center gap-2 font-semibold">
              <input
                type="checkbox"
                checked={form.hangoutsEnabled}
                onChange={(e) => setForm({ ...form, hangoutsEnabled: e.target.checked })}
              />
              Local Hangouts Enabled
            </label>

            <div className="mt-4 rounded-xl border border-[#f2e8e8] bg-[#fdf9f8] p-3.5 space-y-2">
              <div className="text-xs font-bold text-[#1c1515]">Seed / Demo Data Controls (Real-Time)</div>
              <label className="flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={form.showSeedData !== false}
                  onChange={async (e) => {
                    const nextVal = e.target.checked;
                    setForm({ ...form, showSeedData: nextVal });
                    try {
                      await adminFetch('/api/admin/config', {
                        method: 'PATCH',
                        body: {
                          patch: { showSeedData: nextVal },
                          reason: nextVal ? 'Enabled demo seed data' : 'Hid demo seed data in real time',
                        },
                      });
                      await qc.invalidateQueries({ queryKey: ['admin-config'] });
                    } catch (err) {
                      alert(err instanceof Error ? err.message : 'Failed to update seed visibility.');
                    }
                  }}
                />
                Display Demo Seed Profiles & Hangouts in App
              </label>
              <button
                type="button"
                disabled={removingSeed}
                onClick={async () => {
                  if (
                    !window.confirm(
                      'Permanently remove all demo seed profiles (Ananya, Kabir, Meera, Rohan) and their seed stories/hangouts in real time?',
                    )
                  ) {
                    return;
                  }
                  setRemovingSeed(true);
                  try {
                    const res = await adminFetch<{ deletedCount: number; config: AppConfigState }>(
                      '/api/admin/seed-data',
                      { method: 'DELETE' },
                    );
                    setDraft(res.config);
                    await qc.invalidateQueries();
                    alert(`Removed ${res.deletedCount} seed accounts and hid seed data.`);
                  } catch (err) {
                    alert(err instanceof Error ? err.message : 'Failed to remove seed data.');
                  } finally {
                    setRemovingSeed(false);
                  }
                }}
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50"
              >
                {removingSeed ? 'Removing Seed Data...' : 'Remove Seed Data Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
