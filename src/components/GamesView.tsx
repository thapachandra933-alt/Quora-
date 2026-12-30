import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Clock,
  Code2,
  Coins,
  Gamepad2,
  Maximize2,
  Menu,
  Minimize2,
  Monitor,
  Play,
  RotateCcw,
  Smartphone,
  Sparkles,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import {
  getSparkGameById,
  SPARK_GAMES,
  type SparkGameEntry,
} from '../data/gamesCatalog';
import {
  ARCADE_COINS_PER_MATCH,
  formatResetCountdown,
} from '../services/accountService';
import type { ArcadeMatchStatus, ChessProfile, UserAccountProfile } from '../types';
import { ChessArena } from './ChessArena';

type CategoryFilter = 'All' | SparkGameEntry['category'];

interface GamesViewProps {
  selectedGameId: string | null;
  onSelectGameId: (id: string | null) => void;
  onCustomizeInBuilder: (game: SparkGameEntry) => void;
  onBuildCustomGame: (prompt: string) => void;
  account?: UserAccountProfile | null;
  chessProfile?: ChessProfile;
  onRecordChessResult?: (
    outcome: 'win' | 'loss' | 'draw',
    opponentElo: number
  ) => Promise<void>;
  onOpenAuth?: () => void;
  purpleGalaxy?: boolean;
  abuseTokens?: number;
  abusePoints?: number;
  activeMultiplier?: number;
  adminAbuseActive?: boolean;
  abuseCanClaim?: boolean;
  onClaimAbuseTokens?: () => Promise<void>;
  onOpenBalanceSettings?: () => void;
  arcadeMatchStatus?: ArcadeMatchStatus | null;
  onStartArcadeMatch?: (
    gameId: string,
    gameTitle: string
  ) => Promise<{
    ok: boolean;
    granted: boolean;
    coinsAdded: number;
    error?: string;
    status: ArcadeMatchStatus | null;
  }>;
  onRefreshArcadeMatchStatus?: () => Promise<void>;
}

const DEFAULT_CHESS_PROFILE: ChessProfile = {
  uid: 'guest',
  displayName: 'Guest Player',
  elo: 1200,
  wins: 0,
  losses: 0,
  draws: 0,
  gamesPlayed: 0,
};

const CATEGORIES: CategoryFilter[] = [
  'All',
  'Board',
  'Strategy',
  'Puzzle',
  'Arcade',
];

function triggerDownload(filename: string, content: string, mime = 'text/html;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function GamesView({
  selectedGameId,
  onSelectGameId,
  onCustomizeInBuilder,
  onBuildCustomGame,
  account = null,
  chessProfile = DEFAULT_CHESS_PROFILE,
  onRecordChessResult,
  onOpenAuth,
  purpleGalaxy = false,
  abuseTokens = 0,
  abusePoints = 0,
  activeMultiplier = 1,
  adminAbuseActive = false,
  abuseCanClaim = false,
  onClaimAbuseTokens,
  onOpenBalanceSettings,
  arcadeMatchStatus = null,
  onStartArcadeMatch,
  onRefreshArcadeMatchStatus,
}: GamesViewProps) {
  const [filter, setFilter] = useState<CategoryFilter>('All');
  const [fullscreen, setFullscreen] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [gamePrompt, setGamePrompt] = useState('');
  const [arcadeMenuOpen, setArcadeMenuOpen] = useState(false);
  const [earnCoinsOpen, setEarnCoinsOpen] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [startingGameId, setStartingGameId] = useState<string | null>(null);
  const [unlockedMatchGameId, setUnlockedMatchGameId] = useState<string | null>(null);
  const [clockMs, setClockMs] = useState(() => Date.now());
  const serverOffsetRef = useRef(0);
  const refreshedOnExpiryRef = useRef(false);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  const noopRecord = async () => undefined;
  const noopAuth = () => undefined;

  useEffect(() => {
    if (!arcadeMatchStatus?.serverNowMs) return;
    serverOffsetRef.current = arcadeMatchStatus.serverNowMs - Date.now();
    refreshedOnExpiryRef.current = false;
  }, [arcadeMatchStatus?.serverNowMs, arcadeMatchStatus?.resetAtMs]);

  const syncedNowMs = clockMs + serverOffsetRef.current;
  const remainingCooldownMs =
    arcadeMatchStatus && arcadeMatchStatus.resetAtMs > 0
      ? Math.max(0, arcadeMatchStatus.resetAtMs - syncedNowMs)
      : 0;
  const canStartNewMatch = arcadeMatchStatus ? remainingCooldownMs <= 0 : true;
  const coinsPerMatch = arcadeMatchStatus?.coinsPerMatch ?? ARCADE_COINS_PER_MATCH;

  useEffect(() => {
    if (!arcadeMatchStatus || arcadeMatchStatus.resetAtMs <= 0) return;
    const timer = window.setInterval(() => {
      const nowWithOffset = Date.now() + serverOffsetRef.current;
      setClockMs(Date.now());
      if (nowWithOffset >= arcadeMatchStatus.resetAtMs && !refreshedOnExpiryRef.current) {
        refreshedOnExpiryRef.current = true;
        void onRefreshArcadeMatchStatus?.();
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [arcadeMatchStatus, onRefreshArcadeMatchStatus]);

  const activeGame = useMemo(
    () => getSparkGameById(selectedGameId),
    [selectedGameId]
  );

  const filteredGames = useMemo(() => {
    if (filter === 'All') return SPARK_GAMES;
    return SPARK_GAMES.filter((g) => g.category === filter);
  }, [filter]);

  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setFullscreen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fullscreen]);

  useEffect(() => {
    if (!arcadeMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(e.target as Node)
      ) {
        setArcadeMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [arcadeMenuOpen]);

  useEffect(() => {
    if (!activeGame) {
      setFullscreen(false);
      setUnlockedMatchGameId(null);
    }
  }, [activeGame]);

  const handlePlay = async (id: string, openFullscreen = false) => {
    const game = getSparkGameById(id);
    if (!game || startingGameId) return;

    if (onStartArcadeMatch) {
      if (!canStartNewMatch) {
        setStatusNotice(
          `You already played your 1 arcade match. Next match reloads in ${formatResetCountdown(remainingCooldownMs)}.`
        );
        return;
      }
      setStartingGameId(id);
      try {
        const res = await onStartArcadeMatch(id, game.title);
        if (!res.ok) {
          setStatusNotice(
            res.error ||
              (res.status?.remainingMs
                ? `Next arcade match reloads in ${formatResetCountdown(res.status.remainingMs)}.`
                : 'Unable to start arcade match right now.')
          );
          return;
        }
        setUnlockedMatchGameId(id);
        onSelectGameId(id);
        setReloadNonce((n) => n + 1);
        setFullscreen(openFullscreen);
        if (res.granted && res.coinsAdded > 0) {
          setStatusNotice(
            `+${res.coinsAdded} coins earned for playing ${game.title}! Your next arcade match reloads in 12h 00m 00s.`
          );
        }
      } finally {
        setStartingGameId(null);
      }
      return;
    }

    setUnlockedMatchGameId(id);
    onSelectGameId(id);
    setReloadNonce((n) => n + 1);
    setFullscreen(openFullscreen);
  };

  const handleExitToCatalog = () => {
    setUnlockedMatchGameId(null);
    setFullscreen(false);
    onSelectGameId(null);
  };

  const handleRestartMatch = () => {
    if (!activeGame) return;
    if (!canStartNewMatch && onStartArcadeMatch) {
      setStatusNotice(
        `One match per 12 hours. Your next arcade match reloads in ${formatResetCountdown(remainingCooldownMs)}.`
      );
      return;
    }
    void handlePlay(activeGame.id, fullscreen);
  };

  const getDownloadableGame = (): SparkGameEntry => {
    if (activeGame && activeGame.id !== 'chess') return activeGame;
    return SPARK_GAMES.find((g) => g.id !== 'chess' && Boolean(g.code)) || SPARK_GAMES[0];
  };

  const handleDownloadCode = () => {
    const target = getDownloadableGame();
    if (!target?.code) {
      setStatusNotice('Select an HTML5 arcade game (e.g. Snake or 2048) to export standalone source code.');
      return;
    }
    const slug = target.title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    triggerDownload(`quora-arcade-${slug}.html`, target.code, 'text/html;charset=utf-8');
    setStatusNotice(`Downloaded standalone HTML5 source for "${target.title}".`);
    setArcadeMenuOpen(false);
  };

  const handleDownloadApkBundle = () => {
    const target = getDownloadableGame();
    const slug = target.title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const mobileWrapper = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover" />
  <meta name="mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <title>Quora Arcade — ${target.title}</title>
</head>
<body style="margin:0;padding:0;background:#020617;overflow:hidden;">
<!-- Quora Arcade Mobile WebView / Capacitor Android App Wrapper (${target.title}) -->
<!-- To package as an Android .apk: drop this file into capacitor/android www/index.html and run ./gradlew assembleRelease -->
${target.code || `<div style="color:#fff;font-family:sans-serif;padding:24px;">Open ${target.title} inside Quora Arcade.</div>`}
</body>
</html>`;
    triggerDownload(
      `quora-arcade-${slug}-android-webview.html`,
      mobileWrapper,
      'text/html;charset=utf-8'
    );
    setStatusNotice(
      `Downloaded Android WebView / APK starter shell for "${target.title}" (installable on Android Chrome or wrap with Capacitor).`
    );
    setArcadeMenuOpen(false);
  };

  const handleSubmitDescribeGame = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = gamePrompt.trim();
    if (!trimmed) return;
    setGamePrompt('');
    onBuildCustomGame(trimmed);
  };

  const claimRewardPts = Math.max(1, Math.round(2 * Math.max(0.1, activeMultiplier)));

  return (
    <>
      <main
        className={`flex min-h-0 flex-1 flex-col overflow-hidden ${
          purpleGalaxy ? 'bg-transparent text-purple-50' : 'bg-white dark:bg-slate-950'
        }`}
      >
        {/* Top Arcade Header matching Sketch 2: [Gamepad] Quora Arcade [Monitor] + top-right [↓] */}
        <div
          className={`flex shrink-0 items-center justify-between gap-3 border-b px-4 py-3 sm:px-6 ${
            purpleGalaxy
              ? 'border-purple-400/20 bg-purple-950/25'
              : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <Gamepad2 className="h-5 w-5 text-blue-600 dark:text-blue-400 shrink-0" />
            <h1 className="font-display text-lg font-semibold tracking-tight text-slate-900 sm:text-xl dark:text-white">
              Quora Arcade
            </h1>
            <Monitor className="h-4 w-4 text-slate-400 dark:text-slate-500 shrink-0" />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div
              className={`hidden items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium sm:inline-flex ${
                canStartNewMatch
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200'
                  : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200'
              }`}
            >
              {canStartNewMatch ? (
                <>
                  <Coins className="h-3.5 w-3.5 shrink-0" />
                  <span className="tabular-nums">1 match ready · +{coinsPerMatch} coins</span>
                </>
              ) : (
                <>
                  <Clock className="h-3.5 w-3.5 shrink-0" />
                  <span className="tabular-nums">
                    Reloads in {formatResetCountdown(remainingCooldownMs)}
                  </span>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={handleDownloadCode}
              title="Download game code"
              aria-label="Download game code"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <ArrowDown className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Compact mobile cooldown strip */}
        <div
          className={`flex shrink-0 items-center justify-between gap-2 border-b px-4 py-1.5 text-[11px] font-medium sm:hidden ${
            canStartNewMatch
              ? 'border-emerald-200/70 bg-emerald-50/80 text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/35 dark:text-emerald-200'
              : 'border-amber-200/70 bg-amber-50/80 text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/35 dark:text-amber-200'
          }`}
        >
          <span className="inline-flex items-center gap-1.5 tabular-nums">
            {canStartNewMatch ? (
              <>
                <Coins className="h-3.5 w-3.5 shrink-0" />
                <span>1 match ready · +{coinsPerMatch} coins</span>
              </>
            ) : (
              <>
                <Clock className="h-3.5 w-3.5 shrink-0" />
                <span>Reloads in {formatResetCountdown(remainingCooldownMs)}</span>
              </>
            )}
          </span>
          <span className="tabular-nums text-slate-600 dark:text-slate-300">
            {abusePoints.toLocaleString()} coins
          </span>
        </div>

        {/* Optional Status Notice & Earn Coins Panel */}
        {(statusNotice || earnCoinsOpen) && (
          <div className="shrink-0 space-y-2 border-b border-slate-200 px-4 py-3 sm:px-6 dark:border-slate-800">
            {statusNotice && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-200">
                <span>{statusNotice}</span>
                <button
                  type="button"
                  onClick={() => setStatusNotice(null)}
                  className="rounded p-0.5 hover:bg-blue-100 dark:hover:bg-blue-900/40"
                  aria-label="Dismiss notice"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {earnCoinsOpen && (
              <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50/80 px-4 py-3 text-xs dark:border-indigo-900/60 dark:bg-indigo-950/40">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 font-semibold text-indigo-950 dark:text-indigo-100">
                    <Coins className="h-4 w-4 text-amber-500" />
                    <span>
                      Coins &amp; Points: {abuseTokens.toLocaleString()} Tokens ·{' '}
                      {abusePoints.toLocaleString()} Pts
                    </span>
                    {activeMultiplier !== 1 && (
                      <span className="font-mono text-blue-700 dark:text-blue-300">
                        ({activeMultiplier}x boost)
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-indigo-800 dark:text-indigo-200">
                    Play 1 arcade match every 12 hours to earn {coinsPerMatch} coins automatically. You can also claim 2 base points during live Admin Abuse events or convert 1,000 points into 1 token.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {adminAbuseActive && abuseCanClaim && onClaimAbuseTokens && (
                    <button
                      type="button"
                      onClick={() => void onClaimAbuseTokens()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900 whitespace-nowrap"
                    >
                      <Zap className="h-3.5 w-3.5" />
                      <span>
                        Claim {claimRewardPts} pt{claimRewardPts === 1 ? '' : 's'}
                      </span>
                    </button>
                  )}
                  {onOpenBalanceSettings && (
                    <button
                      type="button"
                      onClick={onOpenBalanceSettings}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-300 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-900 hover:bg-indigo-50 dark:border-indigo-700 dark:bg-slate-900 dark:text-indigo-100 whitespace-nowrap"
                    >
                      <Wallet className="h-3.5 w-3.5" />
                      <span>Open Wallet</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setEarnCoinsOpen(false)}
                    className="rounded p-1 text-indigo-600 hover:bg-indigo-100 dark:text-indigo-300 dark:hover:bg-indigo-900/50"
                    aria-label="Close Earn coins panel"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Active Game Stage or Catalog */}
        {activeGame ? (
          <div className="flex min-h-0 flex-1 flex-col px-3 py-3 sm:px-5 sm:py-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <button
                  type="button"
                  onClick={handleExitToCatalog}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>All Games</span>
                </button>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <h2 className="truncate font-display text-sm font-semibold text-slate-900 sm:text-base dark:text-slate-100">
                      {activeGame.title}
                    </h2>
                    <select
                      aria-label="Switch game"
                      value={activeGame.id}
                      onChange={(e) => void handlePlay(e.target.value, false)}
                      className="max-w-[160px] rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-700 focus:border-slate-400 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      {SPARK_GAMES.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.title}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                    {activeGame.category} · {activeGame.players}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleRestartMatch}
                  disabled={!canStartNewMatch && Boolean(onStartArcadeMatch)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>
                    {canStartNewMatch || !onStartArcadeMatch
                      ? 'Restart'
                      : formatResetCountdown(remainingCooldownMs)}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setFullscreen(true)}
                  disabled={unlockedMatchGameId !== activeGame.id}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white whitespace-nowrap shrink-0"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                  <span>Fullscreen</span>
                </button>
                <button
                  type="button"
                  onClick={() => onCustomizeInBuilder(activeGame)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <Code2 className="h-3.5 w-3.5" />
                  <span>Build Studio</span>
                </button>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-hidden rounded-xl border border-slate-300 bg-slate-950 dark:border-slate-700">
              {unlockedMatchGameId !== activeGame.id ? (
                <div className="flex h-full w-full flex-col items-center justify-center gap-3 p-6 text-center text-white">
                  <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-slate-700 bg-slate-900">
                    {canStartNewMatch ? (
                      <Coins className="h-6 w-6 text-amber-400" />
                    ) : (
                      <Clock className="h-6 w-6 text-amber-400" />
                    )}
                  </div>
                  <div>
                    <h3 className="font-display text-base font-semibold">
                      {canStartNewMatch
                        ? `Start ${activeGame.title}`
                        : 'Arcade Match Reloading'}
                    </h3>
                    <p className="mt-1 max-w-sm text-xs text-slate-300">
                      {canStartNewMatch
                        ? `Play your match to earn +${coinsPerMatch} coins. You get 1 match every 12 hours.`
                        : `You already played your 1 match. Next match reloads in ${formatResetCountdown(remainingCooldownMs)}.`}
                    </p>
                  </div>
                  {canStartNewMatch ? (
                    <button
                      type="button"
                      disabled={startingGameId === activeGame.id}
                      onClick={() => void handlePlay(activeGame.id, false)}
                      className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-60"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      <span>
                        {startingGameId === activeGame.id
                          ? 'Starting…'
                          : `Play Match (+${coinsPerMatch} Coins)`}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleExitToCatalog}
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      <span>Back to Arcade</span>
                    </button>
                  )}
                </div>
              ) : activeGame.id === 'chess' ? (
                <ChessArena
                  key={`chess-inline-${reloadNonce}`}
                  account={account}
                  chessProfile={chessProfile}
                  onRecordGameResult={onRecordChessResult ?? noopRecord}
                  onOpenAuth={onOpenAuth ?? noopAuth}
                />
              ) : (
                <iframe
                  key={`${activeGame.id}-${reloadNonce}`}
                  title={activeGame.title}
                  srcDoc={activeGame.code}
                  sandbox="allow-scripts allow-forms allow-modals"
                  className="h-full w-full border-0 bg-slate-950"
                />
              )}
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
            <div className="mx-auto max-w-5xl space-y-5">
              {/* Category Filter Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div
                  role="tablist"
                  aria-label="Filter games by category"
                  className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900"
                >
                  {CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      role="tab"
                      aria-selected={filter === cat}
                      onClick={() => setFilter(cat)}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        filter === cat
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onBuildCustomGame(
                      'Create a fun interactive HTML5 arcade game with score tracking, smooth controls, and restart button.'
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-slate-400 hover:text-slate-950 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-500 dark:hover:text-white whitespace-nowrap shrink-0"
                >
                  <Sparkles className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                  <span>Quick AI Game</span>
                </button>
              </div>

              {/* Games Grid */}
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                {filteredGames.map((game) => (
                  <article
                    key={game.id}
                    className={`flex flex-col justify-between gap-3 rounded-xl border p-4 transition-colors ${
                      purpleGalaxy
                        ? 'galaxy-surface border-purple-400/30 hover:border-purple-300/60'
                        : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700'
                    }`}
                  >
                    <div>
                      <div className="flex items-baseline justify-between gap-2">
                        <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {game.title}
                        </h2>
                        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 shrink-0">
                          {game.category}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {game.players}
                      </div>
                      <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                        {game.description}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3 dark:border-slate-800">
                      <button
                        type="button"
                        disabled={!canStartNewMatch || startingGameId === game.id}
                        onClick={() => void handlePlay(game.id, false)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-55 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white whitespace-nowrap shrink-0"
                      >
                        {canStartNewMatch ? (
                          <>
                            <Play className="h-3.5 w-3.5 fill-current" />
                            <span>
                              {startingGameId === game.id
                                ? 'Starting…'
                                : `Play · +${coinsPerMatch} Coins`}
                            </span>
                          </>
                        ) : (
                          <>
                            <Clock className="h-3.5 w-3.5" />
                            <span className="tabular-nums">
                              {formatResetCountdown(remainingCooldownMs)}
                            </span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={!canStartNewMatch || startingGameId === game.id}
                        onClick={() => void handlePlay(game.id, true)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                      >
                        <Maximize2 className="h-3.5 w-3.5" />
                        <span>Fullscreen</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onCustomizeInBuilder(game)}
                        title="Open source code in Build Studio"
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                      >
                        <Code2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Bottom Arcade Composer & Floating [≡] Quick Menu matching Sketch 2 */}
        <div
          ref={menuContainerRef}
          className={`relative shrink-0 border-t px-3 py-3 sm:px-6 ${
            purpleGalaxy
              ? 'galaxy-surface border-purple-400/25'
              : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950'
          }`}
        >
          {arcadeMenuOpen && (
            <div className="absolute right-3 bottom-full z-30 mb-2 w-56 overflow-hidden rounded-xl border border-slate-300 bg-white shadow-xl sm:right-6 dark:border-slate-700 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => {
                  setEarnCoinsOpen(true);
                  setArcadeMenuOpen(false);
                }}
                className="flex w-full items-center gap-2.5 border-b border-slate-200 px-3.5 py-2.5 text-left text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-800 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                <Coins className="h-4 w-4 text-amber-500 shrink-0" />
                <span>Earn coins</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  handlePlay('chess', false);
                  setArcadeMenuOpen(false);
                }}
                className="flex w-full items-center gap-2.5 border-b border-slate-200 px-3.5 py-2.5 text-left text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-800 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                <Gamepad2 className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <span>Play AI game</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadCode}
                className="flex w-full items-center gap-2.5 border-b border-slate-200 px-3.5 py-2.5 text-left text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-800 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                <Code2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Download code</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadApkBundle}
                className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                <Smartphone className="h-4 w-4 text-purple-600 dark:text-purple-400 shrink-0" />
                <span>Download apk</span>
              </button>
            </div>
          )}

          <form
            onSubmit={handleSubmitDescribeGame}
            className="mx-auto flex max-w-4xl items-center gap-2"
          >
            <input
              type="text"
              value={gamePrompt}
              onChange={(e) => setGamePrompt(e.target.value)}
              placeholder="Describe the game"
              aria-label="Describe the game"
              maxLength={400}
              className={`min-w-0 flex-1 rounded-lg border px-3.5 py-2.5 text-sm focus:outline-none ${
                purpleGalaxy
                  ? 'border-purple-400/35 bg-purple-950/50 text-white placeholder:text-purple-200/60 focus:border-purple-300'
                  : 'border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:border-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-slate-400'
              }`}
            />

            <button
              type="submit"
              disabled={!gamePrompt.trim()}
              aria-label="Create custom AI game"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white transition-colors hover:bg-slate-800 disabled:opacity-45 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
            >
              <ArrowUp className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => setArcadeMenuOpen((prev) => !prev)}
              aria-label="Arcade actions menu"
              aria-expanded={arcadeMenuOpen}
              className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                arcadeMenuOpen
                  ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              <Menu className="h-4 w-4" />
            </button>
          </form>
        </div>
      </main>

      {fullscreen && activeGame && (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-slate-950"
          role="dialog"
          aria-modal="true"
          aria-label={`${activeGame.title} fullscreen`}
        >
          <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-800 bg-slate-900 px-4 py-2.5 text-white">
            <div className="min-w-0 flex-1">
              <div className="truncate font-display text-sm font-semibold">
                {activeGame.title}
              </div>
              <div className="truncate text-xs text-slate-400">
                {activeGame.category} · {activeGame.players}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleRestartMatch}
                disabled={!canStartNewMatch && Boolean(onStartArcadeMatch)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>
                  {canStartNewMatch || !onStartArcadeMatch
                    ? 'Restart'
                    : formatResetCountdown(remainingCooldownMs)}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setFullscreen(false)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-200 whitespace-nowrap shrink-0"
              >
                <Minimize2 className="h-3.5 w-3.5" />
                <span>Exit Fullscreen</span>
              </button>
            </div>
          </header>
          {activeGame.id === 'chess' ? (
            <div className="min-h-0 flex-1 overflow-hidden bg-slate-950">
              <ChessArena
                key={`chess-full-${reloadNonce}`}
                account={account}
                chessProfile={chessProfile}
                onRecordGameResult={onRecordChessResult ?? noopRecord}
                onOpenAuth={onOpenAuth ?? noopAuth}
              />
            </div>
          ) : (
            <iframe
              key={`full-arcade-${activeGame.id}-${reloadNonce}`}
              title={`${activeGame.title} fullscreen`}
              srcDoc={activeGame.code}
              sandbox="allow-scripts allow-forms allow-modals"
              className="min-h-0 flex-1 w-full border-0 bg-slate-950"
            />
          )}
        </div>
      )}
    </>
  );
}
