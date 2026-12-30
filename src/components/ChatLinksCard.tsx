import { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Eye,
  Globe,
  Loader2,
  Play,
  X,
} from 'lucide-react';
import type { ChatLinkCard } from '../types';
import {
  getPlatformDisplayMeta,
  isSafeHttpUrl,
  isValidYoutubeVideoId,
  safeDomainLabel,
} from '../utils/linkUtils';
import { MarkdownRenderer } from './MarkdownRenderer';

interface ChatLinksCardProps {
  cards: ChatLinkCard[];
  getAuthHeaders: () => Promise<Record<string, string>>;
  responseLanguage?: string;
}

interface InspectState {
  loading: boolean;
  error?: string;
  card?: ChatLinkCard;
  analysis?: string;
}

export function ChatLinksCard({
  cards,
  getAuthHeaders,
  responseLanguage,
}: ChatLinksCardProps) {
  const [inspectMap, setInspectMap] = useState<Record<string, InspectState>>({});
  const [expandedMap, setExpandedMap] = useState<Record<string, boolean>>({});
  const [playingYoutubeMap, setPlayingYoutubeMap] = useState<Record<string, boolean>>({});
  const [brokenThumbs, setBrokenThumbs] = useState<Record<string, boolean>>({});

  const safeCards = cards.filter((c) => isSafeHttpUrl(c.url));
  if (safeCards.length === 0) return null;

  const handleInspect = async (card: ChatLinkCard) => {
    const key = card.url;
    const existing = inspectMap[key];
    if (existing?.analysis) {
      setExpandedMap((prev) => ({ ...prev, [key]: !prev[key] }));
      return;
    }

    setExpandedMap((prev) => ({ ...prev, [key]: true }));
    setInspectMap((prev) => ({ ...prev, [key]: { loading: true } }));

    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/links/inspect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ url: card.url, responseLanguage }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        analysis?: string;
        card?: ChatLinkCard;
      };
      if (!res.ok) {
        throw new Error(data.error || `Could not open link (${res.status})`);
      }
      setInspectMap((prev) => ({
        ...prev,
        [key]: {
          loading: false,
          analysis: data.analysis || data.card?.summary || 'Opened link successfully.',
          card: data.card,
        },
      }));
    } catch (err) {
      setInspectMap((prev) => ({
        ...prev,
        [key]: {
          loading: false,
          error: err instanceof Error ? err.message : 'Unable to inspect link.',
        },
      }));
    }
  };

  const singleWide = safeCards.length === 1;
  const allVideos = safeCards.every((c) => c.kind === 'video');
  const sectionTitle = singleWide
    ? safeCards[0].kind === 'video'
      ? 'Video Link'
      : 'App / Website Link'
    : allVideos
      ? 'Video Links'
      : 'Websites & Links';

  return (
    <div className="space-y-2.5 pt-1">
      <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
        {allVideos ? <Play className="h-3.5 w-3.5" /> : <Globe className="h-3.5 w-3.5" />}
        <span>{sectionTitle}</span>
      </div>

      <div className={singleWide ? 'grid grid-cols-1 gap-3' : 'grid grid-cols-1 gap-3 sm:grid-cols-2'}>
        {safeCards.map((baseCard, cardIdx) => {
          const inspectState = inspectMap[baseCard.url];
          const card = inspectState?.card ? { ...baseCard, ...inspectState.card } : baseCard;
          const platformMeta = getPlatformDisplayMeta(card.platform);
          const safeUrl = isSafeHttpUrl(card.url) ? card.url : '';
          const safeThumb =
            card.thumbnailUrl &&
            isSafeHttpUrl(card.thumbnailUrl) &&
            !brokenThumbs[card.thumbnailUrl]
              ? card.thumbnailUrl
              : '';
          const ytId = isValidYoutubeVideoId(card.youtubeVideoId)
            ? card.youtubeVideoId
            : undefined;
          const isPlaying = Boolean(ytId && playingYoutubeMap[card.url]);
          const isExpanded = Boolean(expandedMap[baseCard.url]);
          const domain = card.domain || safeDomainLabel(card.url);

          return (
            <div
              key={baseCard.url}
              style={{ animationDelay: `${Math.min(cardIdx * 70, 350)}ms` }}
              className="animate-card-reveal flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md dark:border-slate-800 dark:bg-slate-900/90 dark:hover:border-slate-700"
            >
              {/* Inline YouTube Player or Thumbnail */}
              {isPlaying && ytId ? (
                <div className="relative aspect-video w-full bg-black">
                  <iframe
                    src={`https://www.youtube-nocookie.com/embed/${ytId}?autoplay=1&rel=0`}
                    title={card.title || 'YouTube video preview'}
                    className="h-full w-full border-0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    referrerPolicy="strict-origin-when-cross-origin"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setPlayingYoutubeMap((prev) => ({ ...prev, [card.url]: false }))
                    }
                    aria-label="Close video preview"
                    className="absolute top-2 right-2 inline-flex h-7 w-7 items-center justify-center rounded-full bg-black/70 text-white transition-colors hover:bg-black/90"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ) : safeThumb ? (
                <div className="relative aspect-video w-full overflow-hidden bg-slate-100 dark:bg-slate-800">
                  <img
                    src={safeThumb}
                    alt={card.title}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setBrokenThumbs((prev) => ({ ...prev, [safeThumb]: true }))
                    }
                    className="h-full w-full object-cover transition-transform duration-300 hover:scale-[1.03]"
                  />
                  {ytId && (
                    <button
                      type="button"
                      onClick={() =>
                        setPlayingYoutubeMap((prev) => ({ ...prev, [card.url]: true }))
                      }
                      aria-label={`Play ${card.title}`}
                      className="absolute inset-0 flex items-center justify-center bg-black/25 transition-colors hover:bg-black/40"
                    >
                      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-red-600 text-white shadow-lg transition-transform hover:scale-105">
                        <Play className="ml-0.5 h-5 w-5 fill-current" />
                      </span>
                    </button>
                  )}
                </div>
              ) : null}

              <div className="flex flex-1 flex-col gap-2 p-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[11px] font-semibold ${platformMeta.badgeClass}`}
                  >
                    {platformMeta.label}
                  </span>
                  <span className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                    {domain}
                  </span>
                  {card.openedStatus === 'opened' && (
                    <span className="ml-auto inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="h-3 w-3" />
                      Read
                    </span>
                  )}
                </div>

                <div className="space-y-1">
                  <a
                    href={safeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="line-clamp-2 text-sm font-semibold leading-snug text-slate-900 transition-colors hover:text-blue-600 dark:text-slate-100 dark:hover:text-blue-400"
                  >
                    {card.title || domain}
                  </a>
                  {card.author && (
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {card.author}
                    </p>
                  )}
                  {card.description && (
                    <p className="line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      {card.description}
                    </p>
                  )}
                </div>

                <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
                  <a
                    href={safeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-2.5 py-1.5 text-xs font-medium text-white transition-all hover:bg-blue-700 active:scale-[0.98] whitespace-nowrap"
                  >
                    <span>{card.kind === 'video' ? 'Watch Video' : 'Open App / Site'}</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>

                  {ytId && !isPlaying && (
                    <button
                      type="button"
                      onClick={() =>
                        setPlayingYoutubeMap((prev) => ({ ...prev, [card.url]: true }))
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 transition-all hover:bg-red-100 active:scale-[0.98] dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300 dark:hover:bg-red-500/20 whitespace-nowrap"
                    >
                      <Play className="h-3 w-3 fill-current" />
                      <span>Play</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleInspect(card)}
                    disabled={Boolean(inspectState?.loading)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-all hover:bg-slate-100 active:scale-[0.98] disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
                  >
                    {inspectState?.loading ? (
                      <>
                        <Loader2 className="h-3 w-3 animate-spin" />
                        <span>Opening...</span>
                      </>
                    ) : (
                      <>
                        <Eye className="h-3 w-3" />
                        <span>{inspectState?.analysis ? (isExpanded ? 'Hide Details' : 'See Inside') : 'See Inside'}</span>
                        {inspectState?.analysis &&
                          (isExpanded ? (
                            <ChevronUp className="h-3 w-3" />
                          ) : (
                            <ChevronDown className="h-3 w-3" />
                          ))}
                      </>
                    )}
                  </button>
                </div>

                {/* Shimmer loading skeleton while opening link */}
                {isExpanded && inspectState?.loading && (
                  <div className="animate-expand-down mt-1 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-700/80 dark:bg-slate-950/60">
                    <div className="animate-shimmer-sweep h-2.5 w-2/3 rounded" />
                    <div className="animate-shimmer-sweep h-2.5 w-full rounded" />
                    <div className="animate-shimmer-sweep h-2.5 w-5/6 rounded" />
                  </div>
                )}

                {/* Inline Link Inspection Result */}
                {isExpanded && inspectState && !inspectState.loading && (
                  <div className="animate-expand-down mt-1 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs dark:border-slate-700/80 dark:bg-slate-950/60">
                    {inspectState.error ? (
                      <p className="text-red-600 dark:text-red-400">{inspectState.error}</p>
                    ) : (
                      <div className="space-y-2">
                        {inspectState.card?.headings && inspectState.card.headings.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {inspectState.card.headings.slice(0, 4).map((h, i) => (
                              <span
                                key={`${h}-${i}`}
                                className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                              >
                                {h}
                              </span>
                            ))}
                          </div>
                        )}
                        {inspectState.analysis && (
                          <div className="text-xs leading-relaxed">
                            <MarkdownRenderer content={inspectState.analysis} />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
