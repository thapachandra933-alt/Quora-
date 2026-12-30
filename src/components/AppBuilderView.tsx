import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Circle,
  Code2,
  Columns2,
  Copy,
  Download,
  Eye,
  Loader2,
  Maximize2,
  Minimize2,
  PanelLeft,
  Plus,
  RotateCcw,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { AI_EXAMPLE_APPS } from '../data/exampleApps';
import type { BuildStreamState, BuiltApp } from '../types';

type BuilderViewMode = 'preview' | 'split' | 'code';

interface AppBuilderViewProps {
  apps: BuiltApp[];
  examples?: BuiltApp[];
  activeAppId: string | null;
  isBuilding: boolean;
  streamState: BuildStreamState | null;
  buildError: string | null;
  onDismissError: () => void;
  onSelectApp: (id: string) => void;
  onNewApp: () => void;
  onDeleteApp: (id: string) => void;
  onQuickBuild: (prompt: string) => void;
  onStopBuild: () => void;
}

const APP_STARTERS: Array<{ label: string; prompt: string }> = [
  {
    label: 'Pomodoro Focus Timer',
    prompt:
      'Create a clean Pomodoro focus timer app with 25/5/15 minute presets, start/pause/reset controls, a session task checklist, and session counter.',
  },
  {
    label: 'Expense Tracker',
    prompt:
      'Build a personal expense tracker app with amount, category, date inputs, total spend summary, category breakdown bars, and delete support.',
  },
  {
    label: 'Habit Streak Board',
    prompt:
      'Create a daily habit tracker app where users can add habits, toggle daily completion for the 7 days of the week, and view current streaks.',
  },
  {
    label: 'Flashcard Quiz',
    prompt:
      'Build an interactive study flashcard app with flip cards, custom card creator, shuffle mode, and known/review progress tracking.',
  },
];

export function AppBuilderView({
  apps,
  examples = AI_EXAMPLE_APPS,
  activeAppId,
  isBuilding,
  streamState,
  buildError,
  onDismissError,
  onSelectApp,
  onNewApp,
  onDeleteApp,
  onQuickBuild,
  onStopBuild,
}: AppBuilderViewProps) {
  const [viewMode, setViewMode] = useState<BuilderViewMode>('preview');
  const [fullscreenOpen, setFullscreenOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [previewNonce, setPreviewNonce] = useState(0);
  const [copied, setCopied] = useState(false);
  const prevBuildingRef = useRef(false);
  const prevViewModeRef = useRef<BuilderViewMode>('preview');
  const codeContainerRef = useRef<HTMLPreElement | null>(null);

  const activeApp = useMemo(() => {
    if (!activeAppId) return null;
    return (
      apps.find((a) => a.id === activeAppId) ??
      examples.find((e) => e.id === activeAppId) ??
      null
    );
  }, [apps, examples, activeAppId]);

  const isActiveExample = useMemo(
    () => Boolean(activeApp && examples.some((e) => e.id === activeApp.id)),
    [activeApp, examples]
  );

  // Auto-switch to live Code while building, and launch Preview/Side-by-Side on completion
  useEffect(() => {
    const wasBuilding = prevBuildingRef.current;
    if (isBuilding && !wasBuilding) {
      prevViewModeRef.current = viewMode;
      setFullscreenOpen(false);
      setViewMode('code');
      setSidebarOpen(true);
    } else if (!isBuilding && wasBuilding && activeApp) {
      setViewMode(prevViewModeRef.current === 'split' ? 'split' : 'preview');
    }
    prevBuildingRef.current = isBuilding;
  }, [isBuilding, activeApp, viewMode]);

  // Follow live code stream to bottom while generating
  useEffect(() => {
    if (
      !isBuilding ||
      (viewMode !== 'code' && viewMode !== 'split') ||
      !codeContainerRef.current
    ) {
      return;
    }
    const el = codeContainerRef.current;
    el.scrollTop = el.scrollHeight;
  }, [isBuilding, viewMode, streamState?.streamedCode]);

  // Escape closes fullscreen preview
  useEffect(() => {
    if (!fullscreenOpen) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setFullscreenOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fullscreenOpen]);

  // Close fullscreen if user navigates away from active app
  useEffect(() => {
    if (!activeApp) {
      setFullscreenOpen(false);
    }
  }, [activeApp]);

  const displayedCode = isBuilding
    ? streamState?.streamedCode ?? ''
    : activeApp?.code ?? '';

  const displayedTitle =
    (isBuilding ? streamState?.title : activeApp?.title) ||
    activeApp?.title ||
    'Building app...';

  const displayedDescription =
    (isBuilding ? streamState?.description : activeApp?.description) ||
    activeApp?.description ||
    '';

  const displayedPrompt =
    (isBuilding ? streamState?.prompt : activeApp?.prompt) ||
    activeApp?.prompt ||
    '';

  const displayedSteps = useMemo(() => {
    if (isBuilding && streamState) {
      return streamState.steps;
    }
    if (activeApp?.buildSteps && activeApp.buildSteps.length > 0) {
      return activeApp.buildSteps;
    }
    return [];
  }, [isBuilding, streamState, activeApp]);

  const displayedNotes = isBuilding
    ? streamState?.streamedNotes ?? ''
    : activeApp?.buildNotes || activeApp?.description || '';

  const codeLineCount = useMemo(() => {
    if (!displayedCode) return 0;
    return displayedCode.split('\n').length;
  }, [displayedCode]);

  const handleCopyCode = async () => {
    if (!displayedCode) return;
    try {
      await navigator.clipboard.writeText(displayedCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore clipboard failures
    }
  };

  const handleDownloadHtml = () => {
    if (!activeApp) return;
    const blob = new Blob([activeApp.code], {
      type: 'text/html;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const slug = activeApp.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    a.href = url;
    a.download = `${slug || 'spark-app'}.html`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleOpenApp = (
    id: string,
    mode: BuilderViewMode = 'preview',
    openFullscreen = false
  ) => {
    setViewMode(mode);
    if (mode === 'split') {
      setSidebarOpen(false);
    }
    setFullscreenOpen(openFullscreen);
    onSelectApp(id);
  };

  const showStudio = Boolean(activeApp || isBuilding);

  return (
    <>
      <main className="flex min-h-0 flex-1 flex-col overflow-hidden bg-white dark:bg-slate-950">
        {buildError && (
          <div className="mx-auto mt-3 w-full max-w-6xl px-4 sm:px-6">
            <div className="flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
              <span>{buildError}</span>
              <button
                type="button"
                onClick={onDismissError}
                aria-label="Dismiss build error"
                className="ml-2 rounded p-0.5 hover:bg-red-100 dark:hover:bg-red-900/40"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {showStudio ? (
          <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
            {/* Left Build Activity & Steps Pane (collapsible to maximize side-by-side preview) */}
            {sidebarOpen && (
              <aside className="flex max-h-56 shrink-0 flex-col border-b border-slate-200 bg-slate-50/70 lg:max-h-none lg:w-[280px] lg:border-r lg:border-b-0 xl:w-[320px] dark:border-slate-800 dark:bg-slate-900/40">
                <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4">
                  {/* User Prompt */}
                  {displayedPrompt && (
                    <div>
                      <div className="mb-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        {isActiveExample ? 'AI Example Prompt' : 'Request'}
                      </div>
                      <p className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
                        {displayedPrompt}
                      </p>
                    </div>
                  )}

                  {/* Live Build Plan & Steps */}
                  <div>
                    <div className="mb-2 flex items-center justify-between gap-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      <span>Build plan</span>
                      {displayedSteps.length > 0 && (
                        <span className="tabular-nums">
                          {isBuilding
                            ? `${Math.min((streamState?.activeStepIndex ?? 0) + 1, displayedSteps.length)} / ${displayedSteps.length}`
                            : `${displayedSteps.length} / ${displayedSteps.length} done`}
                        </span>
                      )}
                    </div>

                    {isBuilding && displayedSteps.length === 0 ? (
                      <div className="flex items-center gap-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-300">
                        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-slate-700 dark:text-slate-300" />
                        <span>Planning architecture and steps...</span>
                      </div>
                    ) : displayedSteps.length > 0 ? (
                      <ul className="space-y-2">
                        {displayedSteps.map((step, idx) => {
                          const activeIdx = streamState?.activeStepIndex ?? 0;
                          const isStepDone = !isBuilding || idx < activeIdx;
                          const isStepActive = isBuilding && idx === activeIdx;
                          return (
                            <li
                              key={`${idx}-${step}`}
                              className="flex items-start gap-2.5 text-xs leading-snug"
                            >
                              {isStepDone ? (
                                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                              ) : isStepActive ? (
                                <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-slate-900 dark:text-slate-100" />
                              ) : (
                                <Circle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-300 dark:text-slate-600" />
                              )}
                              <span
                                className={
                                  isStepActive
                                    ? 'font-medium text-slate-950 dark:text-white'
                                    : isStepDone
                                      ? 'text-slate-700 dark:text-slate-300'
                                      : 'text-slate-400 dark:text-slate-500'
                                }
                              >
                                {step}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        App generated and ready in preview.
                      </p>
                    )}
                  </div>

                  {/* Build Summary / Notes */}
                  {(displayedNotes || (isBuilding && streamState?.phase === 'coding')) && (
                    <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
                      <div className="mb-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        Summary
                      </div>
                      {displayedNotes ? (
                        <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                          {displayedNotes}
                        </p>
                      ) : (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Writing HTML, styles, and interactive logic...
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {isBuilding && (
                  <div className="border-t border-slate-200 px-4 py-2.5 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={onStopBuild}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      <Square className="h-3 w-3 fill-current" />
                      <span>Stop building</span>
                    </button>
                  </div>
                )}
              </aside>
            )}

            {/* Right Live Code / Side-by-Side / Interactive Preview Pane */}
            <section className="flex min-h-0 min-w-0 flex-1 flex-col px-3 py-3 sm:px-5 sm:py-4">
              {/* App Toolbar */}
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSidebarOpen((prev) => !prev)}
                    aria-label={sidebarOpen ? 'Hide build plan' : 'Show build plan'}
                    title={sidebarOpen ? 'Hide build plan' : 'Show build plan'}
                    className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                      sidebarOpen
                        ? 'border-slate-300 bg-slate-100 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <PanelLeft className="h-3.5 w-3.5" />
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h2 className="truncate font-display text-sm font-semibold text-slate-900 sm:text-base dark:text-slate-100">
                        {displayedTitle}
                      </h2>
                      {!isBuilding && activeApp && (apps.length + examples.length) > 1 && (
                        <select
                          aria-label="Switch app"
                          value={activeApp.id}
                          onChange={(e) => onSelectApp(e.target.value)}
                          className="max-w-[175px] rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-700 focus:border-slate-400 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                        >
                          {apps.length > 0 && (
                            <optgroup label="Your Built Apps">
                              {apps.map((item) => (
                                <option key={item.id} value={item.id}>
                                  {item.title}
                                </option>
                              ))}
                            </optgroup>
                          )}
                          {examples.length > 0 && (
                            <optgroup label="AI-Created Examples">
                              {examples.map((item) => (
                                <option key={item.id} value={item.id}>
                                  {item.title}
                                </option>
                              ))}
                            </optgroup>
                          )}
                        </select>
                      )}
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {isBuilding ? (
                        <>
                          <span>
                            {streamState?.streamedCode
                              ? 'Writing index.html'
                              : 'Planning build'}
                          </span>
                          {codeLineCount > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{codeLineCount} lines</span>
                            </>
                          )}
                        </>
                      ) : (
                        <>
                          {isActiveExample && (
                            <span className="font-medium text-blue-600 dark:text-blue-400 shrink-0">
                              AI Example
                            </span>
                          )}
                          {displayedDescription && (
                            <>
                              {isActiveExample && <span aria-hidden="true">·</span>}
                              <span className="truncate">{displayedDescription}</span>
                            </>
                          )}
                          {typeof activeApp?.latencyMs === 'number' && (
                            <>
                              {displayedDescription && <span aria-hidden="true">·</span>}
                              <span className="font-mono text-[11px] shrink-0">
                                {(activeApp.latencyMs / 1000).toFixed(1)}s
                              </span>
                            </>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <div
                    role="tablist"
                    aria-label="App view mode"
                    className="flex items-center rounded-lg bg-slate-100 p-0.5 dark:bg-slate-900"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={viewMode === 'preview'}
                      disabled={isBuilding && !activeApp}
                      onClick={() => setViewMode('preview')}
                      className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-45 ${
                        viewMode === 'preview'
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                      }`}
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span>Preview</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={viewMode === 'split'}
                      disabled={isBuilding && !activeApp}
                      onClick={() => {
                        setViewMode('split');
                        setSidebarOpen(false);
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-45 ${
                        viewMode === 'split'
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                      }`}
                    >
                      <Columns2 className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Side-by-Side</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={viewMode === 'code'}
                      onClick={() => setViewMode('code')}
                      className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        viewMode === 'code'
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                      }`}
                    >
                      <Code2 className="h-3.5 w-3.5" />
                      <span>Code</span>
                    </button>
                  </div>

                  {activeApp && (
                    <button
                      type="button"
                      onClick={() => setPreviewNonce((n) => n + 1)}
                      disabled={isBuilding}
                      aria-label="Reload preview"
                      title="Reload live preview"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-45 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 shrink-0"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                  )}

                  {activeApp && (
                    <button
                      type="button"
                      onClick={() => setFullscreenOpen(true)}
                      disabled={isBuilding}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-45 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                      title="Open fullscreen app preview"
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Fullscreen</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleCopyCode()}
                    disabled={!displayedCode}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-45 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                    title="Copy HTML code"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span className="hidden md:inline">Copy</span>
                      </>
                    )}
                  </button>

                  {activeApp && (
                    <button
                      type="button"
                      onClick={handleDownloadHtml}
                      disabled={isBuilding}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-45 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                      title="Download standalone HTML file"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span className="hidden md:inline">Download</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={onNewApp}
                    disabled={isBuilding}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-45 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                    title="Back to AI examples and new app"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Examples</span>
                  </button>

                  {activeApp && !isActiveExample && (
                    <button
                      type="button"
                      onClick={() => onDeleteApp(activeApp.id)}
                      disabled={isBuilding}
                      aria-label="Delete app"
                      title="Delete app"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:opacity-45 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400 dark:hover:border-red-900/60 dark:hover:bg-red-950/40 dark:hover:text-red-400 shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Live Preview, Side-by-Side Split, or Live Streamed Code */}
              <div className="relative min-h-0 flex-1 overflow-hidden rounded-xl border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900">
                {viewMode === 'preview' && activeApp ? (
                  <iframe
                    key={`${activeApp.id}-${activeApp.updatedAt}-${previewNonce}`}
                    title={activeApp.title}
                    srcDoc={activeApp.code}
                    sandbox="allow-scripts allow-forms allow-modals"
                    className="h-full w-full border-0 bg-white"
                  />
                ) : viewMode === 'split' && activeApp ? (
                  <div className="grid h-full min-h-0 grid-cols-1 divide-y divide-slate-300 md:grid-cols-2 md:divide-x md:divide-y-0 dark:divide-slate-700">
                    <div className="flex min-h-0 flex-col bg-slate-950">
                      <div className="flex items-center justify-between border-b border-slate-800 px-3 py-1.5 text-[11px] font-medium text-slate-400">
                        <span>index.html</span>
                        <span className="font-mono tabular-nums">{codeLineCount} lines</span>
                      </div>
                      <pre
                        ref={codeContainerRef}
                        className="min-h-0 flex-1 overflow-auto p-3.5 font-mono text-xs leading-relaxed text-slate-200"
                      >
                        <code>{displayedCode}</code>
                      </pre>
                    </div>
                    <div className="flex min-h-0 flex-col bg-white">
                      <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-medium text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                        <span>Live Preview</span>
                        <button
                          type="button"
                          onClick={() => setFullscreenOpen(true)}
                          className="inline-flex items-center gap-1 text-blue-600 hover:underline dark:text-blue-400 whitespace-nowrap"
                        >
                          <Maximize2 className="h-3 w-3" />
                          <span>Fullscreen</span>
                        </button>
                      </div>
                      <iframe
                        key={`split-${activeApp.id}-${activeApp.updatedAt}-${previewNonce}`}
                        title={`${activeApp.title} side preview`}
                        srcDoc={activeApp.code}
                        sandbox="allow-scripts allow-forms allow-modals"
                        className="min-h-0 flex-1 w-full border-0 bg-white"
                      />
                    </div>
                  </div>
                ) : (
                  <pre
                    ref={codeContainerRef}
                    className="h-full w-full overflow-auto bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-200"
                  >
                    <code>
                      {displayedCode ||
                        '<!-- Planning app layout, styles, and interactive logic... -->'}
                    </code>
                    {isBuilding && (
                      <span
                        aria-hidden="true"
                        className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-slate-300 align-middle"
                      />
                    )}
                  </pre>
                )}
              </div>
            </section>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6 sm:py-8">
            <div className="mx-auto max-w-4xl space-y-8">
              <div>
                <h1 className="font-display text-lg font-semibold tracking-tight text-slate-900 sm:text-xl dark:text-slate-100">
                  Build Studio
                </h1>
                <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  Preview ready-made apps created by AI side by side or fullscreen, customize any example, or describe a brand-new web app in the prompt box below.
                </p>
              </div>

              {/* AI-Created Example Apps */}
              {examples.length > 0 && (
                <section aria-labelledby="ai-examples-heading" className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2
                      id="ai-examples-heading"
                      className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400"
                    >
                      AI-Created Examples (Ready to Preview)
                    </h2>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {examples.length} interactive apps
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {examples.map((example) => (
                      <article
                        key={example.id}
                        className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {example.title}
                            </h3>
                            <span className="shrink-0 font-mono text-[11px] text-slate-400 dark:text-slate-500">
                              HTML5
                            </span>
                          </div>
                          {example.description && (
                            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                              {example.description}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3 dark:border-slate-800">
                          <button
                            type="button"
                            onClick={() => handleOpenApp(example.id, 'preview', false)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white whitespace-nowrap shrink-0"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>Preview</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenApp(example.id, 'split', false)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                          >
                            <Columns2 className="h-3.5 w-3.5" />
                            <span>Side-by-Side</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenApp(example.id, 'preview', true)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                          >
                            <Maximize2 className="h-3.5 w-3.5" />
                            <span>Fullscreen</span>
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                </section>
              )}

              {/* User Built Apps */}
              {apps.length > 0 && (
                <section aria-labelledby="your-apps-heading" className="space-y-3">
                  <h2
                    id="your-apps-heading"
                    className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400"
                  >
                    Your Built Apps
                  </h2>
                  <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
                    {apps.map((item) => (
                      <li
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                      >
                        <button
                          type="button"
                          onClick={() => handleOpenApp(item.id, 'preview', false)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {item.title}
                          </div>
                          {item.description && (
                            <div className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                              {item.description}
                            </div>
                          )}
                        </button>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleOpenApp(item.id, 'split', false)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                          >
                            <Columns2 className="h-3 w-3" />
                            <span>Split</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenApp(item.id, 'preview', true)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                          >
                            <Maximize2 className="h-3 w-3" />
                            <span>Full</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteApp(item.id)}
                            aria-label={`Delete ${item.title}`}
                            className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {/* Quick AI Prompt Starters */}
              <section aria-labelledby="ai-starters-heading" className="space-y-3">
                <h2
                  id="ai-starters-heading"
                  className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400"
                >
                  Create a New App with AI
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  {APP_STARTERS.map((starter) => (
                    <button
                      key={starter.label}
                      type="button"
                      onClick={() => onQuickBuild(starter.prompt)}
                      className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:border-slate-400 hover:text-slate-950 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-slate-600 dark:hover:text-white whitespace-nowrap"
                    >
                      {starter.label}
                    </button>
                  ))}
                </div>
              </section>
            </div>
          </div>
        )}
      </main>

      {/* Edge-to-Edge Fullscreen App Preview Modal */}
      {fullscreenOpen && activeApp && (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-slate-950"
          role="dialog"
          aria-modal="true"
          aria-label={`${activeApp.title} fullscreen preview`}
        >
          <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-800 bg-slate-900 px-4 py-2.5 text-white">
            <div className="min-w-0 flex-1">
              <div className="truncate font-display text-sm font-semibold">
                {activeApp.title}
              </div>
              {activeApp.description && (
                <div className="truncate text-xs text-slate-400">
                  {activeApp.description}
                </div>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setPreviewNonce((n) => n + 1)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 whitespace-nowrap shrink-0"
                title="Reload app"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Reload</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadHtml}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Download HTML</span>
              </button>
              <button
                type="button"
                onClick={() => setFullscreenOpen(false)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-200 whitespace-nowrap shrink-0"
              >
                <Minimize2 className="h-3.5 w-3.5" />
                <span>Exit Fullscreen</span>
              </button>
            </div>
          </header>
          <iframe
            key={`full-${activeApp.id}-${activeApp.updatedAt}-${previewNonce}`}
            title={`${activeApp.title} fullscreen`}
            srcDoc={activeApp.code}
            sandbox="allow-scripts allow-forms allow-modals"
            className="min-h-0 flex-1 w-full border-0 bg-white"
          />
        </div>
      )}
    </>
  );
}
