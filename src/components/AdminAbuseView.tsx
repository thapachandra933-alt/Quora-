import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowUp,
  Check,
  Clock,
  Loader2,
  Plus,
  ShieldCheck,
  Sparkles,
  Wallet,
  Zap,
} from 'lucide-react';
import type { EarningsBoostConfig } from '../types';

interface AdminAbuseViewProps {
  purpleGalaxy?: boolean;
  isOwnerAdmin: boolean;
  adminAbuseActive: boolean;
  adminAbuseUntilMs: number;
  adminAbuseNote?: string;
  countdownRemainingMs: number;
  isZeroHold: boolean;
  canClaim: boolean;
  abusePoints: number;
  abuseTokens: number;
  activeMultiplier: number;
  earningsBoost?: EarningsBoostConfig | null;
  onClaim: () => Promise<void>;
  onOpenWallet: () => void;
  onOpenAdminPanel?: () => void;
  onAskPrompt: (prompt: string) => void;
}

function formatDurationLeft(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) return `${hrs}h ${mins}m ${secs}s`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

export function AdminAbuseView({
  purpleGalaxy = false,
  isOwnerAdmin,
  adminAbuseActive,
  adminAbuseUntilMs,
  adminAbuseNote,
  countdownRemainingMs,
  isZeroHold,
  canClaim,
  abusePoints,
  abuseTokens,
  activeMultiplier,
  earningsBoost,
  onClaim,
  onOpenWallet,
  onOpenAdminPanel,
  onAskPrompt,
}: AdminAbuseViewProps) {
  const [claiming, setClaiming] = useState(false);
  const [claimFeedback, setClaimFeedback] = useState<string | null>(null);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [draftPrompt, setDraftPrompt] = useState('');
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const claimablePoints = Math.max(1, Math.round(2 * Math.max(0.1, activeMultiplier)));

  const handleClaimClick = async () => {
    if (!canClaim || claiming) return;
    setClaiming(true);
    setClaimError(null);
    setClaimFeedback(null);
    try {
      await onClaim();
      setClaimFeedback(
        `Claimed +${claimablePoints.toLocaleString()} Admin Abuse ${claimablePoints === 1 ? 'pt' : 'pts'}${
          activeMultiplier !== 1 ? ` (${activeMultiplier}x active)` : ''
        }.`
      );
    } catch (err) {
      setClaimError(
        err instanceof Error ? err.message : 'Unable to claim Admin Abuse points.'
      );
    } finally {
      setClaiming(false);
    }
  };

  const handlePromptSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = draftPrompt.trim();
    if (!trimmed) return;
    setDraftPrompt('');
    onAskPrompt(trimmed);
  };

  const countdownLabel = isZeroHold
    ? '0.0'
    : countdownRemainingMs > 0
      ? (countdownRemainingMs / 1000).toFixed(1)
      : null;

  const boostRemainingMs =
    earningsBoost?.active && !earningsBoost.unlimited && earningsBoost.expiresAtMs > 0
      ? Math.max(0, earningsBoost.expiresAtMs - nowMs)
      : 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-8 sm:px-8">
        <div className="mx-auto flex max-w-2xl flex-col">
          {/* Centered heading matching sketch */}
          <h1
            className={`text-center font-display text-3xl font-bold tracking-tight sm:text-4xl ${
              purpleGalaxy
                ? 'text-white'
                : 'text-slate-900 dark:text-slate-100'
            }`}
          >
            Admin Abuse
          </h1>

          <p
            className={`mt-2 text-center text-xs sm:text-sm ${
              purpleGalaxy
                ? 'text-purple-200/80'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            Every Admin Abuse event awards <strong className="font-semibold">2 base points</strong>
            {activeMultiplier !== 1
              ? ` · Current boost: ${activeMultiplier}x (${claimablePoints} ${
                  claimablePoints === 1 ? 'pt' : 'pts'
                })`
              : ' · Convert 1,000 pts into 1 AI token anytime.'}
          </p>

          {/* Left-aligned prominent Claim button matching sketch */}
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={!adminAbuseActive || !canClaim || claiming}
              onClick={() => void handleClaimClick()}
              className={`inline-flex min-h-11 items-center gap-2 rounded-xl border-2 px-5 py-2.5 text-base font-semibold transition-all whitespace-nowrap shrink-0 ${
                adminAbuseActive && canClaim
                  ? purpleGalaxy
                    ? 'border-purple-300/70 bg-purple-600 text-white shadow-sm hover:bg-purple-500'
                    : 'border-slate-900 bg-slate-900 text-white shadow-sm hover:bg-slate-800 dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white'
                  : purpleGalaxy
                    ? 'cursor-not-allowed border-purple-400/30 bg-purple-950/50 text-purple-200/70'
                    : 'cursor-not-allowed border-slate-300 bg-slate-100 text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-500'
              }`}
            >
              {claiming ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : adminAbuseActive && !canClaim ? (
                <Check className="h-4 w-4" />
              ) : (
                <Zap className="h-4 w-4" />
              )}
              <span>
                {adminAbuseActive && !canClaim
                  ? `Claimed (${claimablePoints} ${claimablePoints === 1 ? 'pt' : 'pts'})`
                  : `Claim ${claimablePoints.toLocaleString()} ${
                      claimablePoints === 1 ? 'pt' : 'pts'
                    }`}
              </span>
            </button>

            {isOwnerAdmin && onOpenAdminPanel && (
              <button
                type="button"
                onClick={onOpenAdminPanel}
                className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  purpleGalaxy
                    ? 'border-purple-400/40 bg-purple-950/40 text-purple-100 hover:bg-purple-900/50'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                <ShieldCheck className="h-4 w-4" />
                <span>Manage Event &amp; Multiplier</span>
              </button>
            )}
          </div>

          {claimFeedback && (
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
              <Check className="h-4 w-4 shrink-0" />
              <span>{claimFeedback}</span>
            </div>
          )}

          {claimError && (
            <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
              {claimError}
            </div>
          )}

          {/* Status & Wallet Readout */}
          <div
            className={`mt-6 divide-y rounded-2xl border ${
              purpleGalaxy
                ? 'divide-purple-400/20 border-purple-400/30 bg-purple-950/35'
                : 'divide-slate-200 border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs">
              <span
                className={
                  purpleGalaxy
                    ? 'text-purple-200/75'
                    : 'text-slate-500 dark:text-slate-400'
                }
              >
                Event Status
              </span>
              <span className="font-semibold tabular-nums">
                {adminAbuseActive
                  ? adminAbuseUntilMs > nowMs
                    ? `Live · Ends in ${formatDurationLeft(adminAbuseUntilMs - nowMs)}`
                    : 'Live Now'
                  : countdownLabel
                    ? `Starting in ${countdownLabel}s`
                    : 'Standby (Sat 5:00–6:00 PM PT)'}
              </span>
            </div>

            {adminAbuseNote && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs">
                <span
                  className={
                    purpleGalaxy
                      ? 'text-purple-200/75'
                      : 'text-slate-500 dark:text-slate-400'
                  }
                >
                  Note
                </span>
                <span className="font-medium">{adminAbuseNote}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs">
              <span
                className={
                  purpleGalaxy
                    ? 'text-purple-200/75'
                    : 'text-slate-500 dark:text-slate-400'
                }
              >
                Earnings Multiplier
              </span>
              <span className="inline-flex items-center gap-1.5 font-semibold tabular-nums">
                <Sparkles className="h-3.5 w-3.5 text-purple-400" />
                <span>
                  {activeMultiplier}x
                  {earningsBoost?.active
                    ? earningsBoost.unlimited
                      ? ' (Unlimited until stopped)'
                      : boostRemainingMs > 0
                        ? ` (${formatDurationLeft(boostRemainingMs)} left)`
                        : ''
                    : ''}
                </span>
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs">
              <span
                className={
                  purpleGalaxy
                    ? 'text-purple-200/75'
                    : 'text-slate-500 dark:text-slate-400'
                }
              >
                Your Points &amp; Tokens
              </span>
              <div className="flex items-center gap-3">
                <span className="font-mono font-semibold tabular-nums">
                  {abusePoints.toLocaleString()} pts ·{' '}
                  {isOwnerAdmin ? 'Unlimited tokens' : `${abuseTokens.toLocaleString()} tokens`}
                </span>
                <button
                  type="button"
                  onClick={onOpenWallet}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    purpleGalaxy
                      ? 'border-purple-400/35 bg-purple-900/50 text-purple-100 hover:bg-purple-800/60'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  <Wallet className="h-3 w-3" />
                  <span>Wallet</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Composer Bar matching sketch */}
      <div
        className={`shrink-0 border-t px-3 py-3 sm:px-6 ${
          purpleGalaxy
            ? 'border-purple-400/20 bg-transparent'
            : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950'
        }`}
      >
        <form
          onSubmit={handlePromptSubmit}
          className="relative mx-auto flex max-w-2xl items-center gap-2"
        >
          {plusMenuOpen && (
            <div className="absolute bottom-full left-0 z-20 mb-2 w-56 rounded-xl border border-slate-200 bg-white p-2 shadow-lg dark:border-slate-700 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => {
                  setPlusMenuOpen(false);
                  onOpenWallet();
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Wallet className="h-3.5 w-3.5" />
                <span>Convert 1,000 pts → 1 token</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPlusMenuOpen(false);
                  onAskPrompt('When is the next Admin Abuse event?');
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Clock className="h-3.5 w-3.5" />
                <span>Ask schedule in Study chat</span>
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setPlusMenuOpen((prev) => !prev)}
            aria-label="Admin Abuse options"
            className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-colors ${
              purpleGalaxy
                ? 'border-purple-400/35 bg-purple-950/50 text-purple-100 hover:bg-purple-900/50'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <Plus className="h-4 w-4" />
          </button>

          <input
            type="text"
            value={draftPrompt}
            onChange={(e) => setDraftPrompt(e.target.value)}
            placeholder="Ask anything about Admin Abuse..."
            className={`h-10 min-w-0 flex-1 rounded-xl border px-3.5 text-sm focus:outline-none ${
              purpleGalaxy
                ? 'border-purple-400/35 bg-purple-950/45 text-white placeholder:text-purple-200/60 focus:border-purple-300'
                : 'border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:border-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500'
            }`}
          />

          <button
            type="submit"
            disabled={!draftPrompt.trim()}
            aria-label="Send message"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
          >
            <ArrowUp className="h-4 w-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
