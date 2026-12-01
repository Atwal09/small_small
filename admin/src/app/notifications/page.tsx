'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AdminShell } from '@/components/AdminShell';
import { adminFetch } from '@/lib/adminApi';

interface RuleCondition {
  field: string;
  value: unknown;
}

interface RuleGroup {
  operator: 'AND' | 'OR' | 'NOT';
  children: RuleCondition[];
}

interface AudiencePreview {
  totalUsers: number;
  eligibleCount: number;
  excludedCount: number;
  excludedBreakdown: { suspended: number; optedOut: number; notMatched: number };
  sampleRecipients: { id: string; firstName: string; city: string; isVerified: boolean }[];
}

interface SavedAudience {
  id: string;
  name: string;
  rules: RuleGroup;
  rulesSummary: string;
  lastEligibleCount: number;
  updatedAt: number;
}

interface Campaign {
  id: string;
  name: string;
  title: string;
  body: string;
  channel: string;
  status: string;
  scheduledFor: number | null;
  eligibleCount: number;
  deliveredCount: number;
  failedCount: number;
  openedCount: number;
  clickedCount: number;
  createdAt: number;
}

const FILTER_FIELDS = [
  { field: 'tier', label: 'Membership: Tier (free / plus)', defaultVal: 'free' },
  { field: 'seven_message_limit_reached', label: 'Membership: 7-Message Limit Reached', defaultVal: true },
  { field: 'onboarding_incomplete', label: 'Onboarding: Incomplete', defaultVal: true },
  { field: 'onboarding_stage', label: 'Onboarding: Specific Stage (1/2/3)', defaultVal: '3' },
  { field: 'is_verified', label: 'Verification: Verified (true/false)', defaultVal: false },
  { field: 'verification_status', label: 'Verification: Status (MANUAL_REVIEW/FAILED)', defaultVal: 'MANUAL_REVIEW' },
  { field: 'incomplete_profile', label: 'Onboarding: Incomplete Profile', defaultVal: true },
  { field: 'is_online', label: 'Engagement: Currently Online', defaultVal: true },
  { field: 'inactive_days_gte', label: 'Engagement: Inactive >= N days', defaultVal: 7 },
  { field: 'unread_likes', label: 'Engagement: Has Unread Likes', defaultVal: true },
  { field: 'unread_messages', label: 'Engagement: Has Unread Messages', defaultVal: true },
  { field: 'matched_never_messaged', label: 'Engagement: Matched Never Messaged', defaultVal: true },
  { field: 'city', label: 'Location: City Name', defaultVal: 'Chandigarh' },
  { field: 'gender', label: 'Demographics: Gender (Woman/Man/Non-binary)', defaultVal: 'Woman' },
  { field: 'open_to', label: 'Intent: Open To (Dating / New friends / Activity buddies)', defaultVal: 'Dating' },
  { field: 'hangout_host', label: 'Usage: Hangout Host', defaultVal: true },
  { field: 'never_tried_hangouts', label: 'Usage: Never Tried Hangouts', defaultVal: true },
  { field: 'never_used_stories', label: 'Usage: Never Used Stories', defaultVal: true },
  { field: 'blind_date_opted_in', label: 'Usage: Blind Date Opted-In', defaultVal: true },
  { field: 'has_push_token', label: 'Trust: Has Registered Push Token', defaultVal: true },
];

export default function NotificationsPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'builder' | 'saved' | 'create' | 'scheduled' | 'analytics'>('builder');
  const [operator, setOperator] = useState<'AND' | 'OR' | 'NOT'>('AND');
  const [conditions, setConditions] = useState<RuleCondition[]>([
    { field: 'tier', value: 'free' },
  ]);
  const [preview, setPreview] = useState<AudiencePreview | null>(null);
  const [segmentName, setSegmentName] = useState('');

  // Campaign form state
  const [campName, setCampName] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [channel, setChannel] = useState<'both' | 'push' | 'in_app'>('both');
  const [deepLink, setDeepLink] = useState('/(tabs)/discover');
  const [scheduledAt, setScheduledAt] = useState('');
  const [promotional, setPromotional] = useState(true);
  const [busy, setBusy] = useState(false);

  const { data: savedData } = useQuery({
    queryKey: ['admin-audiences'],
    queryFn: () => adminFetch<{ audiences: SavedAudience[] }>('/api/admin/audiences'),
  });

  const { data: campData } = useQuery({
    queryKey: ['admin-campaigns'],
    queryFn: () => adminFetch<{ campaigns: Campaign[] }>('/api/admin/campaigns'),
    refetchInterval: 10_000,
  });

  const currentRules: RuleGroup = { operator, children: conditions };

  const runPreview = async () => {
    setBusy(true);
    try {
      const res = await adminFetch<AudiencePreview>('/api/admin/audiences/preview', {
        method: 'POST',
        body: { rules: currentRules, promotional },
      });
      setPreview(res);
    } finally {
      setBusy(false);
    }
  };

  const saveSegment = async () => {
    if (!segmentName.trim()) return alert('Enter a segment name.');
    setBusy(true);
    try {
      await adminFetch('/api/admin/audiences', {
        method: 'POST',
        body: {
          name: segmentName,
          rules: currentRules,
          rulesSummary: `${operator}: ${conditions.map((c) => `${c.field}=${String(c.value)}`).join(', ')}`,
        },
      });
      setSegmentName('');
      await qc.invalidateQueries({ queryKey: ['admin-audiences'] });
      setTab('saved');
    } finally {
      setBusy(false);
    }
  };

  const launchCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const scheduledFor = scheduledAt ? new Date(scheduledAt).getTime() : null;
      await adminFetch('/api/admin/campaigns', {
        method: 'POST',
        body: {
          name: campName,
          title,
          body,
          channel,
          deepLink,
          rules: currentRules,
          scheduledFor,
          promotional,
        },
      });
      setCampName('');
      setTitle('');
      setBody('');
      setScheduledAt('');
      await qc.invalidateQueries({ queryKey: ['admin-campaigns'] });
      setTab(scheduledFor ? 'scheduled' : 'analytics');
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to launch campaign.');
    } finally {
      setBusy(false);
    }
  };

  const cancelCampaign = async (id: string) => {
    await adminFetch(`/api/admin/campaigns/${id}/cancel`, { method: 'POST' });
    await qc.invalidateQueries({ queryKey: ['admin-campaigns'] });
  };

  const campaigns = campData?.campaigns || [];
  const scheduledList = campaigns.filter((c) => c.status === 'scheduled');

  return (
    <AdminShell breadcrumb="Engagement / Notifications & Campaigns">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#1c1515]">
            Notifications & Campaign Centre
          </h1>
          <p className="text-xs text-[#6e6262]">
            Filter users by Membership, Onboarding, Engagement, Location, Intent & Trust, then send Push + In-App campaigns
          </p>
        </div>

        <button
          onClick={() => setTab('create')}
          className="rounded-full bg-[#a91d2e] px-5 py-2 text-xs font-bold text-white"
        >
          + New Campaign
        </button>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="mb-5 flex flex-wrap gap-2">
        {(
          [
            { key: 'builder', label: 'Audience Builder' },
            { key: 'saved', label: `Saved Audiences (${savedData?.audiences.length || 0})` },
            { key: 'create', label: 'Create Campaign' },
            { key: 'scheduled', label: `Scheduled (${scheduledList.length})` },
            { key: 'analytics', label: `Campaign Analytics (${campaigns.length})` },
          ] as const
        ).map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`rounded-full px-4 py-1.5 text-xs font-semibold ${
              tab === t.key
                ? 'bg-[#a91d2e] text-white'
                : 'border border-[#eadddd] bg-white text-[#6e6262]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'builder' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <div className="col-span-2 rounded-2xl border border-[#f2e8e8] bg-white p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold">
                <span>Match Logic:</span>
                {(['AND', 'OR', 'NOT'] as const).map((op) => (
                  <button
                    key={op}
                    onClick={() => setOperator(op)}
                    className={`rounded-full px-3 py-1 ${
                      operator === op ? 'bg-[#a91d2e] text-white' : 'bg-[#fdf9f8] text-[#6e6262]'
                    }`}
                  >
                    {op}
                  </button>
                ))}
              </div>
              <button
                onClick={() =>
                  setConditions((prev) => [...prev, { field: 'is_verified', value: true }])
                }
                className="rounded-full bg-[#fdeceb] px-3 py-1 text-xs font-bold text-[#a91d2e]"
              >
                + Add Filter Rule
              </button>
            </div>

            <div className="space-y-2.5">
              {conditions.map((c, idx) => (
                <div
                  key={idx}
                  className="flex flex-wrap items-center gap-2 rounded-xl border border-[#f2e8e8] bg-[#fdf9f8] p-3 text-xs"
                >
                  <select
                    value={c.field}
                    onChange={(e) => {
                      const def = FILTER_FIELDS.find((f) => f.field === e.target.value);
                      setConditions((prev) =>
                        prev.map((x, i) =>
                          i === idx
                            ? { field: e.target.value, value: def ? def.defaultVal : '' }
                            : x,
                        ),
                      );
                    }}
                    className="flex-1 rounded-lg border border-[#eadddd] bg-white px-2.5 py-1.5"
                  >
                    {FILTER_FIELDS.map((f) => (
                      <option key={f.field} value={f.field}>
                        {f.label}
                      </option>
                    ))}
                  </select>

                  <input
                    value={String(c.value)}
                    onChange={(e) => {
                      const raw = e.target.value;
                      const parsed =
                        raw === 'true' ? true : raw === 'false' ? false : raw;
                      setConditions((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, value: parsed } : x)),
                      );
                    }}
                    className="w-36 rounded-lg border border-[#eadddd] bg-white px-2.5 py-1.5"
                  />

                  <button
                    onClick={() =>
                      setConditions((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="font-bold text-[#dc2626]"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                disabled={busy}
                onClick={runPreview}
                className="rounded-full bg-[#a91d2e] px-5 py-2 text-xs font-bold text-white"
              >
                {busy ? 'Calculating...' : 'Preview Eligible Users'}
              </button>
              <input
                value={segmentName}
                onChange={(e) => setSegmentName(e.target.value)}
                placeholder="Save segment name..."
                className="rounded-full border border-[#eadddd] px-4 py-1.5 text-xs"
              />
              <button
                disabled={busy}
                onClick={saveSegment}
                className="rounded-full border border-[#eadddd] bg-white px-4 py-1.5 text-xs font-semibold"
              >
                Save Audience
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-[#f2e8e8] bg-white p-5 text-xs space-y-3">
            <h2 className="text-sm font-bold text-[#1c1515]">Audience Preview</h2>
            {!preview ? (
              <p className="text-[#6e6262]">
                Click &ldquo;Preview Eligible Users&rdquo; to evaluate rules on the backend.
              </p>
            ) : (
              <>
                <div className="rounded-xl bg-[#fdeceb] p-4">
                  <div className="text-[11px] font-bold text-[#a91d2e]">ELIGIBLE RECIPIENTS</div>
                  <div className="text-3xl font-extrabold text-[#1c1515]">
                    {preview.eligibleCount}
                  </div>
                  <div className="mt-1 text-[11px] text-[#6e6262]">
                    Excluded: {preview.excludedCount} (Suspended: {preview.excludedBreakdown.suspended}, Opted-out: {preview.excludedBreakdown.optedOut})
                  </div>
                </div>
                <div className="font-bold text-[#6e6262]">Sample Recipients:</div>
                {preview.sampleRecipients.map((u) => (
                  <div key={u.id} className="flex justify-between border-b border-[#f2e8e8] py-1">
                    <span>{u.firstName} ({u.city})</span>
                    <span>{u.isVerified ? 'Verified' : 'Unverified'}</span>
                  </div>
                ))}
                <button
                  onClick={() => setTab('create')}
                  className="w-full rounded-full bg-[#a91d2e] py-2 font-bold text-white"
                >
                  Use This Audience in Campaign →
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {tab === 'saved' && (
        <div className="rounded-2xl border border-[#f2e8e8] bg-white overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#fdf2f2] text-[11px] font-bold uppercase text-[#6e6262]">
              <tr>
                <th className="px-4 py-3">Segment Name</th>
                <th className="px-4 py-3">Rules Summary</th>
                <th className="px-4 py-3">Eligible Count</th>
                <th className="px-4 py-3">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f2e8e8]">
              {(savedData?.audiences || []).map((a) => (
                <tr key={a.id}>
                  <td className="px-4 py-3 font-bold">{a.name}</td>
                  <td className="px-4 py-3">{a.rulesSummary}</td>
                  <td className="px-4 py-3 font-bold">{a.lastEligibleCount}</td>
                  <td className="px-4 py-3">
                    <button
                      onClick={() => {
                        setOperator(a.rules.operator || 'AND');
                        setConditions(a.rules.children || []);
                        setTab('create');
                      }}
                      className="font-bold text-[#a91d2e] hover:underline"
                    >
                      Launch Campaign
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'create' && (
        <form
          onSubmit={launchCampaign}
          className="grid grid-cols-1 gap-5 lg:grid-cols-3"
        >
          <div className="col-span-2 rounded-2xl border border-[#f2e8e8] bg-white p-5 space-y-4 text-xs">
            <div>
              <label className="mb-1 block font-bold text-[#6e6262]">Campaign Name</label>
              <input
                required
                value={campName}
                onChange={(e) => setCampName(e.target.value)}
                placeholder="e.g. Weekend Hangout & Affordating+ Nudge"
                className="w-full rounded-xl border border-[#eadddd] px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-bold text-[#6e6262]">Notification Title</label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Your Weekend Plans Start Nearby"
                className="w-full rounded-xl border border-[#eadddd] px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-bold text-[#6e6262]">Message Body</label>
              <textarea
                required
                rows={3}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Unlock unlimited Open Chat notes or join a local coffee hangout..."
                className="w-full rounded-xl border border-[#eadddd] px-3 py-2"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-bold text-[#6e6262]">Delivery Channel</label>
                <select
                  value={channel}
                  onChange={(e) => setChannel(e.target.value as 'both' | 'push' | 'in_app')}
                  className="w-full rounded-xl border border-[#eadddd] px-3 py-2"
                >
                  <option value="both">Push + In-App</option>
                  <option value="push">Push Notification Only</option>
                  <option value="in_app">In-App Feed Only</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-bold text-[#6e6262]">Deep Link Route</label>
                <input
                  value={deepLink}
                  onChange={(e) => setDeepLink(e.target.value)}
                  className="w-full rounded-xl border border-[#eadddd] px-3 py-2"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-bold text-[#6e6262]">
                  Schedule For (leave blank for immediate)
                </label>
                <input
                  type="datetime-local"
                  value={scheduledAt}
                  onChange={(e) => setScheduledAt(e.target.value)}
                  className="w-full rounded-xl border border-[#eadddd] px-3 py-2"
                />
              </div>
              <label className="flex items-center gap-2 pt-5 font-semibold">
                <input
                  type="checkbox"
                  checked={promotional}
                  onChange={(e) => setPromotional(e.target.checked)}
                />
                Respect promotional opt-out & 24h cooldown
              </label>
            </div>
          </div>

          <div className="rounded-2xl border border-[#f2e8e8] bg-white p-5 text-xs space-y-4">
            <h2 className="text-sm font-bold">Safety & Preview</h2>
            <div className="rounded-xl bg-[#fdeceb] p-3.5">
              <div className="font-bold text-[#1c1515]">{title || 'Notification Title'}</div>
              <div className="mt-1 text-[#6e6262]">{body || 'Notification body preview...'}</div>
            </div>
            <div className="text-[#6e6262]">
              Active Segment: <b>{operator}</b> ({conditions.length} rule(s))
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-full bg-[#a91d2e] py-3 font-bold text-white"
            >
              {busy ? 'Dispatching...' : scheduledAt ? 'Schedule Campaign' : 'Confirm & Send Now'}
            </button>
          </div>
        </form>
      )}

      {tab === 'scheduled' && (
        <div className="rounded-2xl border border-[#f2e8e8] bg-white overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#fdf2f2] text-[11px] font-bold uppercase text-[#6e6262]">
              <tr>
                <th className="px-4 py-3">Campaign</th>
                <th className="px-4 py-3">Eligible</th>
                <th className="px-4 py-3">Channel</th>
                <th className="px-4 py-3">Scheduled For</th>
                <th className="px-4 py-3">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f2e8e8]">
              {scheduledList.map((c) => (
                <tr key={c.id}>
                  <td className="px-4 py-3 font-bold">{c.name}</td>
                  <td className="px-4 py-3">{c.eligibleCount}</td>
                  <td className="px-4 py-3">{c.channel}</td>
                  <td className="px-4 py-3">
                    {c.scheduledFor ? new Date(c.scheduledFor).toLocaleString() : '-'}
                  </td>
                  <td className="px-4 py-3">
                    <button
                      onClick={() => cancelCampaign(c.id)}
                      className="font-bold text-[#dc2626]"
                    >
                      Cancel
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'analytics' && (
        <div className="rounded-2xl border border-[#f2e8e8] bg-white overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#fdf2f2] text-[11px] font-bold uppercase text-[#6e6262]">
              <tr>
                <th className="px-4 py-3">Campaign</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Eligible</th>
                <th className="px-4 py-3">Delivered</th>
                <th className="px-4 py-3">Failed</th>
                <th className="px-4 py-3">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f2e8e8]">
              {campaigns.map((c) => (
                <tr key={c.id}>
                  <td className="px-4 py-3">
                    <div className="font-bold">{c.name}</div>
                    <div className="text-[11px] text-[#6e6262]">{c.title}</div>
                  </td>
                  <td className="px-4 py-3 font-bold uppercase">{c.status}</td>
                  <td className="px-4 py-3">{c.eligibleCount}</td>
                  <td className="px-4 py-3 text-[#107a4d] font-bold">{c.deliveredCount}</td>
                  <td className="px-4 py-3 text-[#dc2626]">{c.failedCount}</td>
                  <td className="px-4 py-3">{new Date(c.createdAt).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AdminShell>
  );
}
