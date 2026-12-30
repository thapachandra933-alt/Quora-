import { useEffect, useMemo, useState } from 'react';
import {
  Code2,
  ExternalLink,
  Gamepad2,
  Grid2x2,
  Maximize2,
  Minimize2,
  Play,
  RotateCcw,
} from 'lucide-react';
import {
  getSparkGameById,
  SPARK_GAMES,
  type SparkGameEntry,
} from '../data/gamesCatalog';
import type {
  ChatGameArtifact,
  ChessProfile,
  UserAccountProfile,
} from '../types';
import { ChessArena } from './ChessArena';

interface ChatGamesCardProps {
  artifact: ChatGameArtifact;
  onSelectGame?: (gameId: string) => void;
  onOpenArcade?: (gameId?: string) => void;
  onCustomizeGame?: (game: SparkGameEntry) => void;
  account?: UserAccountProfile | null;
  chessProfile?: ChessProfile;
  onRecordChessResult?: (
    outcome: 'win' | 'loss' | 'draw',
    opponentElo: number
  ) => Promise<void>;
  onOpenAuth?: () => void;
}

const DEFAULT_CHAT_CHESS_PROFILE: ChessProfile = {
  uid: 'guest',
  displayName: 'Guest Player',
  elo: 1200,
  wins: 0,
  losses: 0,
  draws: 0,
  gamesPlayed: 0,
};

export function ChatGamesCard({
  artifact,
  onSelectGame,
  onOpenArcade,
  onCustomizeGame,
  account = null,
  chessProfile = DEFAULT_CHAT_CHESS_PROFILE,
  onRecordChessResult,
  onOpenAuth,
}: ChatGamesCardProps) {
  const noopRecord = async () => undefined;
  const noopAuth = () => undefined;
  const [activeGameId, setActiveGameId] = useState<string>(
    artifact.selectedGameId || ''
  );
  const [fullscreen, setFullscreen] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    setActiveGameId(artifact.selectedGameId || '');
  }, [artifact.selectedGameId]);

  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setFullscreen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fullscreen]);

  const activeGame = useMemo(
    () => getSparkGameById(activeGameId),
    [activeGameId]
  );

  const launchGame = (id: string, openFull = false) => {
    setActiveGameId(id);
    setReloadNonce((n) => n + 1);
    setFullscreen(openFull);
    onSelectGame?.(id);
  };

  return (
    <>
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/60">
          <div className="flex min-w-0 items-center gap-2">
            <Gamepad2 className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                {activeGame ? activeGame.title : 'SparkAI Games Arcade'}
              </div>
              <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {activeGame
                  ? `${activeGame.category} · ${activeGame.players}`
                  : `${SPARK_GAMES.length} playable games ready now`}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {activeGame && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setActiveGameId('');
                    onSelectGame?.('');
                  }}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white whitespace-nowrap shrink-0"
                >
                  <Grid2x2 className="h-3 w-3" />
                  <span>All Games</span>
                </button>
                <button
                  type="button"
                  onClick={() => setReloadNonce((n) => n + 1)}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Restart</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFullscreen(true)}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white whitespace-nowrap shrink-0"
                >
                  <Maximize2 className="h-3 w-3" />
                  <span>Full</span>
                </button>
                {onCustomizeGame && (
                  <button
                    type="button"
                    onClick={() => onCustomizeGame(activeGame)}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white whitespace-nowrap shrink-0"
                  >
                    <Code2 className="h-3 w-3" />
                    <span>Build Studio</span>
                  </button>
                )}
              </>
            )}

            {onOpenArcade && (
              <button
                type="button"
                onClick={() => onOpenArcade(activeGame?.id)}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/50 whitespace-nowrap shrink-0"
              >
                <ExternalLink className="h-3 w-3" />
                <span>Games Arcade</span>
              </button>
            )}
          </div>
        </div>

        {activeGame ? (
          activeGame.id === 'chess' ? (
            <div className="h-[580px] w-full overflow-hidden bg-slate-950 sm:h-[620px]">
              <ChessArena
                key={`chat-chess-${reloadNonce}`}
                compact
                account={account}
                chessProfile={chessProfile}
                onRecordGameResult={onRecordChessResult ?? noopRecord}
                onOpenAuth={onOpenAuth ?? noopAuth}
              />
            </div>
          ) : (
            <iframe
              key={`${activeGame.id}-${reloadNonce}`}
              title={activeGame.title}
              srcDoc={activeGame.code}
              sandbox="allow-scripts allow-forms allow-modals"
              className="h-[520px] w-full border-0 bg-slate-950 sm:h-[580px]"
            />
          )
        ) : (
          <div className="grid grid-cols-1 gap-2.5 p-3.5 sm:grid-cols-2">
            {SPARK_GAMES.map((game) => (
              <div
                key={game.id}
                className="flex flex-col justify-between gap-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/70"
              >
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <h4 className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {game.title}
                    </h4>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                      {game.category}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                    {game.description}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-slate-200/70 pt-2 dark:border-slate-800">
                  <span className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                    {game.players}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => launchGame(game.id, false)}
                      className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white whitespace-nowrap shrink-0"
                    >
                      <Play className="h-3 w-3 fill-current" />
                      <span>Play</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => launchGame(game.id, true)}
                      aria-label={`Play ${game.title} fullscreen`}
                      title="Play fullscreen"
                      className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <Maximize2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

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
                onClick={() => setReloadNonce((n) => n + 1)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Restart</span>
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
                key={`chat-chess-full-${reloadNonce}`}
                account={account}
                chessProfile={chessProfile}
                onRecordGameResult={onRecordChessResult ?? noopRecord}
                onOpenAuth={onOpenAuth ?? noopAuth}
              />
            </div>
          ) : (
            <iframe
              key={`full-${activeGame.id}-${reloadNonce}`}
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
