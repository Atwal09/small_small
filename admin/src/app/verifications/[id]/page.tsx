'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AdminShell } from '@/components/AdminShell';
import { adminFetch, fetchAdminFrameBlobUrl, getStoredAdmin } from '@/lib/adminApi';

interface ChallengeItem {
  challengeId: string;
  type: string;
  completed: boolean;
  confirmingFrames: number;
  durationMs?: number;
  peakMetric?: number;
}

interface EvidenceFrameMeta {
  id: string;
  challengeStage: string;
  capturedAt: number;
  qualityScore?: number;
  retained: boolean;
  retentionReason?: string | null;
  retentionBy?: string | null;
  retainedAt?: number | null;
  expiresAt?: number | null;
  deletedAt?: number | null;
  deletedReason?: string | null;
  available: boolean;
}

interface VerificationDetailResponse {
  record: {
    verificationId: string;
    userId: string;
    status: string;
    manualReviewStatus: string;
    confidenceScore: number;
    failedReason: string | null;
    decisionComment: string | null;
    decidedBy: string | null;
    decidedAt: number | null;
    retentionReason: string | null;
    retentionUntil: number | null;
    retentionBy: string | null;
    retentionAt: number | null;
    retryCount: number;
    expiresAt: number;
    createdAt: number;
    updatedAt: number;
    activeChallengeResults: ChallengeItem[];
    challenges: { id: string; type: string; label: string; holdMs: number }[];
    padResult: {
      padStatus?: string;
      padModelLoaded?: boolean;
      padModelName?: string | null;
      padModelLicense?: string | null;
      padCertifiedStandard?: string | null;
      liveConfidence?: number | null;
      spoofProbability?: number | null;
      opticalScore?: number | null;
      temporalDepthScore?: number | null;
      inferenceLatencyMs?: number | null;
      riskLevel?: string;
    } | null;
    riskIndicators: string[];
    suspiciousIndicators: string[];
    telemetrySummary: {
      engine?: string;
      faceDetectionConfidence?: number;
      trackingConsistency?: number;
      temporalConsistency?: number;
      interruptionEvents?: string[];
      consentAcceptedAt?: number;
      evidenceFrameCount?: number;
    } | null;
  };
  riskClassification: {
    riskLevel: string;
    padStatus: string;
    riskReasons: { code: string; explanation: string }[];
  };
  user: {
    id: string;
    firstName: string;
    lastName: string;
    username: string;
    email: string;
    phone: string;
    age: number;
    dateOfBirth: string;
    gender: string;
    city: string;
    isVerified: boolean;
    accountStatus: string;
    createdAt: number;
  } | null;
  evidenceFrames: EvidenceFrameMeta[];
  canViewImages: boolean;
  retryHistory: {
    verificationId: string;
    status: string;
    retryCount: number;
    confidenceScore: number;
    riskLevel: string;
    createdAt: number;
    updatedAt: number;
  }[];
  auditTrail: {
    id: string;
    userId: string;
    actorId: string;
    actorRole: string;
    action: string;
    reason: string;
    metadata?: Record<string, unknown>;
    createdAt: number;
  }[];
}

function EvidenceImageTile({
  verificationId,
  frame,
  canViewImages,
}: {
  verificationId: string;
  frame: EvidenceFrameMeta;
  canViewImages: boolean;
}) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [imgErr, setImgErr] = useState<string | null>(null);

  useEffect(() => {
    if (!frame.available || !canViewImages) {
      setBlobUrl(null);
      return;
    }
    let active = true;
    let createdUrl: string | null = null;
    fetchAdminFrameBlobUrl(verificationId, frame.id)
      .then((u) => {
        if (!active) {
          URL.revokeObjectURL(u);
          return;
        }
        createdUrl = u;
        setBlobUrl(u);
      })
      .catch((err) => {
        if (active) setImgErr(err instanceof Error ? err.message : 'Unable to decrypt frame');
      });
    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [verificationId, frame.id, frame.available, canViewImages]);

  return (
    <div className="rounded-xl border border-[#f2e8e8] bg-[#fdf9f8] p-3 text-xs space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold text-[#1c1515]">{frame.challengeStage}</span>
        {frame.deletedAt ? (
          <span className="rounded-full bg-[#e5e7eb] px-2 py-0.5 text-[10px] font-bold text-[#374151]">
            DELETED
          </span>
        ) : frame.retained ? (
          <span className="rounded-full bg-[#fef3c7] px-2 py-0.5 text-[10px] font-bold text-[#d97706]">
            RETAINED
          </span>
        ) : (
          <span className="rounded-full bg-[#d9fbe8] px-2 py-0.5 text-[10px] font-bold text-[#107a4d]">
            ENCRYPTED TEMP
          </span>
        )}
      </div>

      {frame.deletedAt ? (
        <div className="flex h-40 flex-col items-center justify-center rounded-lg border border-dashed border-[#d1d5db] bg-white p-3 text-center text-[11px] text-[#6b7280]">
          <div>Permanently Purged</div>
          <div className="mt-1">{new Date(frame.deletedAt).toLocaleString()}</div>
          {frame.deletedReason && <div className="mt-0.5 font-mono">{frame.deletedReason}</div>}
        </div>
      ) : !canViewImages ? (
        <div className="flex h-40 items-center justify-center rounded-lg bg-white text-[11px] text-[#6b7280]">
          Restricted (requires reviewer/moderator role)
        </div>
      ) : blobUrl ? (
        <img
          src={blobUrl}
          alt={frame.challengeStage}
          className="h-44 w-full rounded-lg object-cover border border-[#eadddd]"
        />
      ) : imgErr ? (
        <div className="flex h-40 items-center justify-center rounded-lg bg-[#fee2e2] p-2 text-center text-[11px] text-[#dc2626]">
          {imgErr}
        </div>
      ) : (
        <div className="flex h-40 items-center justify-center rounded-lg bg-white text-[11px] text-[#6e6262]">
          Decrypting temporary frame...
        </div>
      )}

      <div className="space-y-0.5 text-[11px] text-[#6e6262]">
        <div>Captured: {new Date(frame.capturedAt).toLocaleString()}</div>
        {frame.retained && frame.expiresAt && (
          <div className="text-[#d97706]">
            Retention deadline: {new Date(frame.expiresAt).toLocaleString()}
          </div>
        )}
      </div>
    </div>
  );
}

export default function VerificationDetailPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const currentAdmin = getStoredAdmin();
  const [busy, setBusy] = useState(false);

  // Decision modal state (replaces window.prompt + handles mandatory rejection retention dialog)
  const [modalDecision, setModalDecision] = useState<'approve' | 'reject' | 'request_reverification' | null>(null);
  const [comment, setComment] = useState('');
  const [retentionAction, setRetentionAction] = useState<'delete' | 'retain'>('delete');
  const [retentionReason, setRetentionReason] = useState('');
  const [retentionDays, setRetentionDays] = useState('14');
  const [notifyUser, setNotifyUser] = useState(true);
  const [decisionReceipt, setDecisionReceipt] = useState<{
    userId: string;
    email: string;
    action: string;
    comment: string;
    actorEmail: string;
    timestamp: number;
  } | null>(null);

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['admin-verification', id],
    queryFn: () => adminFetch<VerificationDetailResponse>(`/api/admin/verifications/${id}`),
    retry: 1,
  });

  const canDecide =
    currentAdmin?.role === 'super_admin' ||
    currentAdmin?.role === 'verification_reviewer' ||
    currentAdmin?.role === 'moderator';

  const openModal = (decision: 'approve' | 'reject' | 'request_reverification') => {
    setModalDecision(decision);
    setComment('');
    setRetentionAction('delete');
    setRetentionReason('');
    setRetentionDays('14');
    setNotifyUser(true);
  };

  const submitDecision = async () => {
    if (!modalDecision) return;
    if (!comment.trim()) {
      alert('Audit reason/comment is required.');
      return;
    }
    if (modalDecision === 'reject' && retentionAction === 'retain' && !retentionReason.trim()) {
      alert('A documented investigation reason is required to retain verification images.');
      return;
    }

    setBusy(true);
    try {
      const res = await adminFetch<{
        decisionSummary?: {
          userId: string;
          email: string;
          action: string;
          comment: string;
          actorEmail: string;
          timestamp: number;
        };
      }>(`/api/admin/verifications/${id}/decision`, {
        method: 'POST',
        body: {
          decision: modalDecision,
          reason: comment.trim(),
          notifyUser,
          ...(modalDecision === 'reject'
            ? {
                retentionAction,
                ...(retentionAction === 'retain'
                  ? {
                      retentionReason: retentionReason.trim(),
                      retentionDays: Number(retentionDays) || 14,
                    }
                  : {}),
              }
            : {}),
        },
      });
      if (res.decisionSummary) {
        setDecisionReceipt(res.decisionSummary);
      }
      setModalDecision(null);
      await qc.invalidateQueries({ queryKey: ['admin-verification', id] });
      await qc.invalidateQueries({ queryKey: ['admin-verifications'] });
      await qc.invalidateQueries({ queryKey: ['admin-badges'] });
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Decision failed.');
    } finally {
      setBusy(false);
    }
  };

  const rec = data?.record;
  const user = data?.user;
  const pad = rec?.padResult;
  const cls = data?.riskClassification;
  const ageEligible = Number(user?.age || 0) >= 18;

  return (
    <AdminShell breadcrumb={`Face Verification & PAD / ${id}`}>
      {isLoading ? (
        <div className="rounded-2xl border border-[#f2e8e8] bg-white p-8 text-center text-sm text-[#6e6262]">
          Loading 10-section verification dossier...
        </div>
      ) : isError || !rec ? (
        <div className="rounded-2xl border border-[#fee2e2] bg-white p-8 text-center space-y-3">
          <div className="text-base font-bold text-[#dc2626]">Verification record unavailable</div>
          <p className="text-xs text-[#6e6262]">
            {error instanceof Error ? error.message : 'Record not found.'}
          </p>
          <Link href="/verifications" className="inline-block rounded-full bg-[#a91d2e] px-5 py-2 text-xs font-bold text-white">
            Back to Verification Queue
          </Link>
        </div>
      ) : (
        <div className="space-y-5">
          {decisionReceipt && (
            <div className="rounded-2xl border border-[#107a4d]/40 bg-[#d9fbe8]/40 p-4 text-xs text-[#1c1515]">
              <div className="font-bold text-[#107a4d]">Verification Decision Saved & Audited</div>
              <div className="mt-1.5 grid grid-cols-1 gap-1 sm:grid-cols-2 lg:grid-cols-4">
                <div><b>User ID:</b> {decisionReceipt.userId}</div>
                <div><b>Email:</b> {decisionReceipt.email || '-'}</div>
                <div><b>Action:</b> {decisionReceipt.action.toUpperCase()}</div>
                <div><b>Comments:</b> {decisionReceipt.comment}</div>
              </div>
            </div>
          )}

          {/* Section 1 & 10: Verification Overview + Admin Decision Actions */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#f2e8e8] bg-white p-5">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold text-[#1c1515]">
                  1. Verification Overview — {rec.verificationId}
                </h1>
                <span className="rounded-full bg-[#fdf2f2] px-3 py-0.5 text-[11px] font-bold text-[#a91d2e]">
                  {rec.status}
                </span>
                <span className="rounded-full bg-[#f3f4f6] px-3 py-0.5 text-[11px] font-bold text-[#374151]">
                  {(cls?.riskLevel || 'MANUAL_REVIEW_REQUIRED').replace(/_/g, ' ')}
                </span>
              </div>
              <p className="mt-1 text-xs text-[#6e6262]">
                Review Status: <b>{rec.manualReviewStatus}</b> · Confidence Score: <b>{rec.confidenceScore}</b> ·
                Created: {new Date(rec.createdAt).toLocaleString()}
              </p>
              {rec.decisionComment && (
                <p className="mt-1 text-xs text-[#1c1515]">
                  <b>Latest Decision:</b> {rec.decidedBy || 'Reviewer'} · Comment: {rec.decisionComment}
                </p>
              )}
            </div>

            {canDecide && (
              <div className="flex flex-wrap gap-2">
                <button
                  disabled={busy}
                  onClick={() => openModal('request_reverification')}
                  className="rounded-full border border-[#eadddd] px-4 py-1.5 text-xs font-semibold hover:border-[#a91d2e]"
                >
                  Request Re-verification
                </button>
                <button
                  disabled={busy}
                  onClick={() => openModal('reject')}
                  className="rounded-full bg-[#dc2626] px-4 py-1.5 text-xs font-bold text-white"
                >
                  Reject
                </button>
                <button
                  disabled={busy || !ageEligible}
                  title={!ageEligible ? 'Approval blocked: declared age below 18' : 'Approve and delete temporary frames'}
                  onClick={() => openModal('approve')}
                  className="rounded-full bg-[#107a4d] px-4 py-1.5 text-xs font-bold text-white disabled:opacity-50"
                >
                  Approve
                </button>
              </div>
            )}
          </div>

          {/* 2. User Information */}
          <div className="rounded-2xl border border-[#f2e8e8] bg-white p-5 text-xs">
            <h2 className="mb-3 text-sm font-bold text-[#1c1515]">2. User Information</h2>
            {user ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div><b>User ID:</b> <Link href={`/users/${user.id}`} className="font-mono text-[#a91d2e] underline">{user.id}</Link></div>
                <div><b>Name:</b> {user.firstName} {user.lastName} (@{user.username})</div>
                <div><b>Email:</b> {user.email || '-'}</div>
                <div><b>Phone:</b> {user.phone || '-'}</div>
                <div><b>Declared DOB / Age:</b> {user.dateOfBirth || '-'} ({user.age} yrs)</div>
                <div><b>18+ Eligibility:</b> <b className={ageEligible ? 'text-[#107a4d]' : 'text-[#dc2626]'}>{ageEligible ? 'ELIGIBLE (18+)' : 'INELIGIBLE (<18)'}</b></div>
                <div><b>Gender:</b> {user.gender || 'Not specified'}</div>
                <div><b>City / Verified Badge:</b> {user.city} · {user.isVerified ? 'Verified' : 'Unverified'}</div>
              </div>
            ) : (
              <div className="text-[#6e6262]">User account {rec.userId} was deleted.</div>
            )}
          </div>

          {/* 3. Active Liveness + 4. Passive PAD Results */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="rounded-2xl border border-[#f2e8e8] bg-white p-5 text-xs space-y-2">
              <h2 className="text-sm font-bold text-[#1c1515]">3. Active Liveness Results</h2>
              {rec.activeChallengeResults.length === 0 ? (
                <div className="text-[#6e6262]">No challenge executions recorded.</div>
              ) : (
                rec.activeChallengeResults.map((c) => (
                  <div key={c.challengeId} className="flex items-center justify-between border-b border-[#f2e8e8] py-2">
                    <div>
                      <div className="font-semibold text-[#1c1515]">{c.type}</div>
                      <div className="text-[11px] text-[#6e6262]">
                        Duration: {c.durationMs ?? '-'} ms · Peak metric: {c.peakMetric ?? '-'}
                      </div>
                    </div>
                    <span className={c.completed ? 'font-bold text-[#107a4d]' : 'font-bold text-[#dc2626]'}>
                      {c.completed ? `PASS (${c.confirmingFrames}f)` : 'FAIL'}
                    </span>
                  </div>
                ))
              )}
            </div>

            <div className="rounded-2xl border border-[#f2e8e8] bg-white p-5 text-xs space-y-2">
              <h2 className="text-sm font-bold text-[#1c1515]">4. Passive Anti-Spoofing (PAD) Results</h2>
              <div className="flex justify-between py-1">
                <span>PAD Execution Status</span>
                <b className="font-mono">{cls?.padStatus || pad?.padStatus || 'NOT_RUN'}</b>
              </div>
              {pad?.padStatus === 'MODEL_AVAILABLE' && pad.padModelLoaded ? (
                <>
                  <div className="flex justify-between py-1">
                    <span>Genuine Live Confidence</span>
                    <b>{pad.liveConfidence !== null && pad.liveConfidence !== undefined ? `${Math.round(pad.liveConfidence * 100)}%` : 'N/A'}</b>
                  </div>
                  <div className="flex justify-between py-1">
                    <span>Spoof Probability</span>
                    <b>{pad.spoofProbability !== null && pad.spoofProbability !== undefined ? `${Math.round(pad.spoofProbability * 100)}%` : 'N/A'}</b>
                  </div>
                </>
              ) : (
                <div className="rounded-xl bg-[#e0e7ff]/50 p-3 text-[#3730a3]">
                  Calibrated passive PAD TFLite model did not run ({cls?.padStatus || 'MODEL_UNAVAILABLE'}).
                  Live/spoof confidence percentages are intentionally omitted (never fabricated); reviewer inspection is required.
                </div>
              )}
              <div className="flex justify-between py-1">
                <span>Optical Texture Score</span>
                <b>{pad?.opticalScore ?? '-'}</b>
              </div>
              <div className="flex justify-between py-1">
                <span>Depth / Parallax Score</span>
                <b>{pad?.temporalDepthScore ?? '-'}</b>
              </div>
            </div>
          </div>

          {/* 5. Three Verification Evidence Images */}
          <div className="rounded-2xl border border-[#f2e8e8] bg-white p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[#1c1515]">
                  5. Three Verification Evidence Images ({data.evidenceFrames.length})
                </h2>
                <p className="text-xs text-[#6e6262]">
                  Encrypted at rest (AES-256-GCM), private access only, auto-deleted on approval.
                </p>
              </div>
              {rec.retentionUntil && (
                <span className="rounded-full bg-[#fef3c7] px-3 py-1 text-[11px] font-bold text-[#d97706]">
                  Retained until {new Date(rec.retentionUntil).toLocaleString()} ({rec.retentionReason})
                </span>
              )}
            </div>

            {data.evidenceFrames.length === 0 ? (
              <div className="rounded-xl bg-[#fdf9f8] p-4 text-xs text-[#6e6262]">
                No evidence frames attached to this session.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {data.evidenceFrames.map((f) => (
                  <EvidenceImageTile
                    key={f.id}
                    verificationId={rec.verificationId}
                    frame={f}
                    canViewImages={data.canViewImages}
                  />
                ))}
              </div>
            )}
          </div>

          {/* 6. Suspicious Indicators + 7. Technical Model Information */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="rounded-2xl border border-[#f2e8e8] bg-white p-5 text-xs space-y-2">
              <h2 className="text-sm font-bold text-[#1c1515]">6. Suspicious Indicators & Risk Classification</h2>
              <div>
                Classification: <b>{(cls?.riskLevel || 'MANUAL_REVIEW_REQUIRED').replace(/_/g, ' ')}</b>
              </div>
              {(cls?.riskReasons || []).length === 0 ? (
                <div className="rounded-xl bg-[#d9fbe8]/40 p-3 text-[#107a4d]">
                  No fraud or presentation-attack indicators detected.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {(cls?.riskReasons || []).map((rr) => (
                    <div key={rr.code} className="rounded-xl bg-[#fdf9f8] p-2.5">
                      <div className="font-bold text-[#a91d2e]">{rr.code}</div>
                      <div className="text-[#6e6262]">{rr.explanation}</div>
                    </div>
                  ))}
                </div>
              )}
              {rec.suspiciousIndicators.length > 0 && (
                <div className="text-[11px] text-[#6e6262]">
                  Raw Telemetry Flags: {rec.suspiciousIndicators.join(', ')}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-[#f2e8e8] bg-white p-5 text-xs space-y-1.5">
              <h2 className="text-sm font-bold text-[#1c1515]">7. Technical Model & Telemetry Info</h2>
              <div>Active Liveness Engine: <b>{rec.telemetrySummary?.engine || 'mediapipe'}</b></div>
              <div>PAD Model Card: <b>{pad?.padModelName || 'None active (manual review mode)'}</b></div>
              <div>PAD License: <b>{pad?.padModelLicense || '-'}</b></div>
              <div>Face Detection Confidence: <b>{rec.telemetrySummary?.faceDetectionConfidence ?? '-'}</b></div>
              <div>Tracking Consistency: <b>{rec.telemetrySummary?.trackingConsistency ?? '-'}</b></div>
              <div>Temporal Consistency: <b>{rec.telemetrySummary?.temporalConsistency ?? '-'}</b></div>
              <div>Interruptions: <b>{(rec.telemetrySummary?.interruptionEvents || []).join(', ') || 'None'}</b></div>
            </div>
          </div>

          {/* 8. Retry History */}
          <div className="rounded-2xl border border-[#f2e8e8] bg-white p-5 text-xs">
            <h2 className="mb-2 text-sm font-bold text-[#1c1515]">
              8. Retry & Session History ({data.retryHistory.length})
            </h2>
            <div className="space-y-1.5">
              {data.retryHistory.map((h) => (
                <div key={h.verificationId} className="flex flex-wrap items-center justify-between border-b border-[#f2e8e8] py-1.5">
                  <Link href={`/verifications/${h.verificationId}`} className="font-mono font-bold text-[#a91d2e] hover:underline">
                    {h.verificationId}
                  </Link>
                  <span>Status: <b>{h.status}</b></span>
                  <span>Risk: <b>{h.riskLevel.replace(/_/g, ' ')}</b></span>
                  <span>Retries: {h.retryCount}</span>
                  <span>{new Date(h.updatedAt).toLocaleString()}</span>
                </div>
              ))}
            </div>
          </div>

          {/* 9. Immutable Audit Trail */}
          <div className="rounded-2xl border border-[#f2e8e8] bg-white p-5 text-xs">
            <h2 className="mb-2 text-sm font-bold text-[#1c1515]">
              9. Immutable Audit Trail ({data.auditTrail.length})
            </h2>
            <div className="space-y-2">
              {data.auditTrail.map((a) => (
                <div key={a.id} className="rounded-xl bg-[#fdf9f8] p-3">
                  <div className="flex flex-wrap justify-between gap-2">
                    <span><b>Action:</b> {a.action}</span>
                    <span className="text-[#6e6262]">{new Date(a.createdAt).toLocaleString()}</span>
                  </div>
                  <div className="mt-1 text-[#1c1515]">
                    <b>User:</b> {a.userId} · <b>Email:</b> {String(a.metadata?.userEmail || user?.email || '-')} ·{' '}
                    <b>Actor:</b> {String(a.metadata?.actorEmail || a.actorId)} ({a.actorRole})
                  </div>
                  <div className="mt-0.5 text-[#6e6262]"><b>Comments:</b> {a.reason || '-'}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 10. Admin Decision & Mandatory Evidence Retention Modal */}
      {modalDecision && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl space-y-4">
            <h3 className="text-base font-bold text-[#1c1515]">
              {modalDecision === 'approve'
                ? 'Approve Identity Verification'
                : modalDecision === 'reject'
                  ? 'Reject Verification — Evidence Disposal Decision'
                  : 'Request Re-verification'}
            </h3>

            {modalDecision === 'approve' && (
              <div className="rounded-xl bg-[#d9fbe8]/50 p-3 text-xs text-[#107a4d]">
                Approving will grant verified status and <b>immediately delete all 3 temporary verification images</b> while preserving metadata and the audit log.
              </div>
            )}

            {modalDecision === 'reject' && (
              <div className="rounded-xl border border-[#fecaca] bg-[#fef2f2] p-3.5 text-xs space-y-2.5">
                <div className="font-bold text-[#991b1b]">
                  Would you like to retain verification images for a safety investigation?
                </div>
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="retentionAction"
                    checked={retentionAction === 'delete'}
                    onChange={() => setRetentionAction('delete')}
                  />
                  <span><b>Reject and permanently delete images</b> (Default privacy choice)</span>
                </label>
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="retentionAction"
                    checked={retentionAction === 'retain'}
                    onChange={() => setRetentionAction('retain')}
                  />
                  <span><b>Reject and retain evidence for investigation</b> (Encrypted private storage with fixed auto-purge deadline)</span>
                </label>

                {retentionAction === 'retain' && (
                  <div className="mt-2 space-y-2 border-t border-[#fecaca] pt-2">
                    <div>
                      <label className="mb-1 block font-semibold text-[#991b1b]">
                        Documented Investigation Reason (Required)
                      </label>
                      <input
                        value={retentionReason}
                        onChange={(e) => setRetentionReason(e.target.value)}
                        placeholder="e.g. Suspected printed photo replay / impersonation investigation"
                        className="w-full rounded-lg border border-[#eadddd] bg-white px-3 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-semibold text-[#991b1b]">
                        Auto-Delete Deadline (Days, max 90)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={90}
                        value={retentionDays}
                        onChange={(e) => setRetentionDays(e.target.value)}
                        className="w-28 rounded-lg border border-[#eadddd] bg-white px-3 py-1.5 text-xs"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#6e6262]">
                Decision Audit Reason / Comment (Required)
              </label>
              <textarea
                rows={3}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Enter review comment saved with User ID, Email, and Action..."
                className="w-full rounded-xl border border-[#eadddd] p-3 text-xs focus:border-[#a91d2e] focus:outline-none"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-[#1c1515]">
              <input
                type="checkbox"
                checked={notifyUser}
                onChange={(e) => setNotifyUser(e.target.checked)}
              />
              Send important status notification to user
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setModalDecision(null)}
                className="rounded-full border border-[#eadddd] px-4 py-2 text-xs font-semibold text-[#6e6262]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={submitDecision}
                className={`rounded-full px-5 py-2 text-xs font-bold text-white disabled:opacity-50 ${
                  modalDecision === 'reject' ? 'bg-[#dc2626]' : 'bg-[#a91d2e]'
                }`}
              >
                {busy ? 'Submitting...' : 'Confirm Decision'}
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
