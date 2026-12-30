import { useEffect, useMemo, useState } from 'react';

export type ThinkingStageId =
  | 'searching'
  | 'finding'
  | 'opening'
  | 'fetching_videos'
  | 'verifying'
  | 'analyzed'
  | 'working'
  | 'generating';

export type ThinkingPreset =
  | 'chat'
  | 'search'
  | 'links'
  | 'video'
  | 'inspect'
  | 'dictionary'
  | 'analysis'
  | 'media'
  | 'calculator';

interface ThinkingAnimationProps {
  purpleGalaxy?: boolean;
  preset?: ThinkingPreset;
  stages?: ThinkingStageId[];
  /** Lock directly onto a specific stage instead of auto-advancing */
  stage?: ThinkingStageId;
  labelOverride?: string;
  intervalMs?: number;
  compact?: boolean;
  /** Show a 1-second progress hairline when locked onto the "analyzed" beat */
  showAnalyzedBar?: boolean;
}

const STAGE_META: Record<ThinkingStageId, { label: string }> = {
  searching: { label: 'Searching' },
  finding: { label: 'Finding result' },
  opening: { label: 'Opening link' },
  fetching_videos: { label: 'Finding videos' },
  verifying: { label: 'Verifying link' },
  analyzed: { label: 'Analyzed' },
  working: { label: 'Working' },
  generating: { label: 'Generating' },
};

const PRESET_STAGES: Record<ThinkingPreset, ThinkingStageId[]> = {
  chat: ['searching', 'finding', 'working'],
  search: ['searching', 'finding'],
  links: ['searching', 'verifying'],
  video: ['searching', 'fetching_videos'],
  inspect: ['opening', 'finding'],
  dictionary: ['searching', 'finding'],
  analysis: ['working', 'verifying'],
  media: ['working', 'generating'],
  calculator: ['generating'],
};

export function ThinkingAnimation({
  purpleGalaxy = false,
  preset = 'chat',
  stages,
  stage,
  labelOverride,
  intervalMs = 950,
  compact = false,
  showAnalyzedBar = false,
}: ThinkingAnimationProps) {
  const resolvedStages = useMemo<ThinkingStageId[]>(() => {
    if (stage) return [stage];
    if (stages && stages.length > 0) return stages;
    return PRESET_STAGES[preset] ?? PRESET_STAGES.chat;
  }, [stage, stages, preset]);

  const stagesKey = resolvedStages.join(',');
  const [stageIndex, setStageIndex] = useState(0);

  useEffect(() => {
    setStageIndex(0);
    if (resolvedStages.length <= 1) return;

    const timer = window.setInterval(() => {
      setStageIndex((prev) =>
        prev < resolvedStages.length - 1 ? prev + 1 : prev
      );
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [stagesKey, resolvedStages.length, intervalMs]);

  const currentStage =
    resolvedStages[Math.min(stageIndex, resolvedStages.length - 1)] ?? 'working';
  const currentLabel = labelOverride || STAGE_META[currentStage].label;
  const isAnalyzed = currentStage === 'analyzed';

  const iconClass = isAnalyzed
    ? purpleGalaxy
      ? 'text-emerald-300'
      : 'text-emerald-600 dark:text-emerald-400'
    : purpleGalaxy
      ? 'text-purple-200'
      : 'text-blue-600 dark:text-blue-400';

  const renderStageIcon = (id: ThinkingStageId) => {
    const sizeClass = compact ? 'h-3.5 w-3.5' : 'h-4 w-4';
    switch (id) {
      case 'searching':
        return (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            className={`${sizeClass} shrink-0 ${iconClass} animate-spin`}
            style={{ animationDuration: '2.8s' }}
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="9" />
            <ellipse cx="12" cy="12" rx="4.2" ry="9" />
            <path d="M3 12h18" />
          </svg>
        );
      case 'finding':
        return (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            className={`${sizeClass} shrink-0 ${iconClass} animate-scan-sweep`}
            aria-hidden="true"
          >
            <circle cx="10.8" cy="10.8" r="6.6" />
            <path d="M15.8 15.8l4.4 4.4" />
            <path d="M11.2 11.2l2.1 2.1" />
          </svg>
        );
      case 'opening':
        return (
          <span className={`relative inline-flex ${sizeClass} shrink-0 items-center justify-center ${iconClass}`}>
            <span className="animate-radar-ripple absolute inset-0 rounded-full border border-current" />
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="relative h-3.5 w-3.5"
              aria-hidden="true"
            >
              <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
              <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
            </svg>
          </span>
        );
      case 'fetching_videos':
        return (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={`${sizeClass} shrink-0 ${iconClass} animate-video-pulse`}
            aria-hidden="true"
          >
            <rect x="2.5" y="5" width="19" height="14" rx="3" />
            <polygon points="10,9 16,12 10,15" fill="currentColor" stroke="none" />
          </svg>
        );
      case 'verifying':
        return (
          <span className={`relative inline-flex ${sizeClass} shrink-0 items-center justify-center ${iconClass}`}>
            <span className="animate-radar-ripple absolute inset-0 rounded-full border border-current" />
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="relative h-3.5 w-3.5"
              aria-hidden="true"
            >
              <path d="M12 2.5l7.5 3.3v5.7c0 4.6-3.2 8.8-7.5 10-4.3-1.2-7.5-5.4-7.5-10V5.8L12 2.5z" />
              <circle cx="12" cy="11.5" r="2" fill="currentColor" stroke="none" className="animate-lens-pulse" />
            </svg>
          </span>
        );
      case 'analyzed':
        return (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={`${sizeClass} shrink-0 ${iconClass} animate-calc-pop`}
            aria-hidden="true"
          >
            <polygon points="12,2.5 20,7.2 20,16.8 12,21.5 4,16.8 4,7.2" />
            <path d="M8.5 12.2l2.3 2.4 4.8-5" className="animate-check-draw" />
          </svg>
        );
      case 'working':
        return (
          <span
            className={`inline-flex ${compact ? 'h-3.5 w-4.5' : 'h-4 w-5'} shrink-0 items-center justify-center gap-0.5 ${iconClass}`}
            aria-hidden="true"
          >
            <span
              className="h-1.5 w-1.5 rounded-full bg-current animate-bounce"
              style={{ animationDelay: '0ms', animationDuration: '0.85s' }}
            />
            <span
              className="h-1.5 w-1.5 rounded-full bg-current animate-bounce"
              style={{ animationDelay: '150ms', animationDuration: '0.85s' }}
            />
            <span
              className="h-1.5 w-1.5 rounded-full bg-current animate-bounce"
              style={{ animationDelay: '300ms', animationDuration: '0.85s' }}
            />
          </span>
        );
      case 'generating':
        return (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
            className={`${sizeClass} shrink-0 ${iconClass}`}
            aria-hidden="true"
          >
            <polygon points="5,6 19,6 21,18 3,18" />
            <circle
              cx="12"
              cy="12"
              r="2.4"
              fill="currentColor"
              className="animate-lens-pulse"
            />
          </svg>
        );
    }
  };

  if (compact) {
    return (
      <span
        key={currentStage}
        role="status"
        aria-live="polite"
        className={`animate-stage-enter inline-flex items-center gap-1.5 font-display text-[11px] font-semibold tracking-tight whitespace-nowrap ${
          isAnalyzed
            ? purpleGalaxy
              ? 'text-emerald-300'
              : 'text-emerald-700 dark:text-emerald-400'
            : purpleGalaxy
              ? 'text-purple-100'
              : 'text-slate-700 dark:text-slate-200'
        }`}
      >
        {renderStageIcon(currentStage)}
        <span>{currentLabel}</span>
      </span>
    );
  }

  return (
    <div
      key={currentStage}
      role="status"
      aria-live="polite"
      className={`animate-stage-enter relative inline-flex flex-col overflow-hidden rounded-xl border px-3.5 py-2 text-xs shadow-sm ${
        isAnalyzed
          ? purpleGalaxy
            ? 'galaxy-surface border-emerald-400/40 text-emerald-200'
            : 'border-emerald-200 bg-emerald-50/90 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-300'
          : purpleGalaxy
            ? 'galaxy-surface border-purple-400/30 text-purple-100'
            : 'border-slate-200 bg-slate-50/90 text-slate-800 dark:border-slate-800 dark:bg-slate-900/90 dark:text-slate-100'
      }`}
    >
      <div className="inline-flex items-center gap-2.5">
        {renderStageIcon(currentStage)}
        <span className="font-display text-xs font-semibold tracking-tight whitespace-nowrap">
          {currentLabel}
        </span>
      </div>
      {isAnalyzed && showAnalyzedBar && (
        <span className="animate-analyzed-progress absolute right-0 bottom-0 left-0 h-0.5 bg-emerald-500/80 dark:bg-emerald-400/80" />
      )}
    </div>
  );
}
