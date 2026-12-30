import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  Code2,
  Download,
  ExternalLink,
  Eye,
  Film,
  ImageIcon,
  KeyRound,
  Loader2,
  Lock,
  Maximize2,
  RotateCcw,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import type {
  ChatMediaArtifact,
  ChatTokenGateArtifact,
  ChatWebsiteArtifact,
  MediaAccessToken,
} from '../types';

interface ChatMediaCardProps {
  artifact: ChatMediaArtifact;
  onOpenStudio?: () => void;
  onRegeneratePrompt?: (prompt: string) => void;
}

export function ChatMediaCard({
  artifact,
  onOpenStudio,
  onRegeneratePrompt,
}: ChatMediaCardProps) {
  const [imageError, setImageError] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  useEffect(() => {
    setImageError(false);
  }, [artifact.url]);

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxOpen]);

  const titleLabel =
    artifact.kind === 'video'
      ? 'SparkAI Video'
      : artifact.purpose === 'object_photo'
        ? 'Object Photo'
        : 'SparkAI Photo';

  const providerModelLabel =
    artifact.model === 'gemini-nano-banana-3'
      ? 'Google · Nano Banana 3'
      : artifact.model === 'gemini-3.1-flash-lite-image'
        ? 'Google · Gemini Image'
        : artifact.model === 'gemini-omni-1.2-flash'
          ? 'Google · Gemini Omni Flash'
          : artifact.model?.includes('gemini')
            ? `Google · ${artifact.model}`
            : '';

  const handleDownload = () => {
    if (!artifact.url) return;
    const ext =
      artifact.kind === 'video'
        ? 'mp4'
        : artifact.mimeType.includes('jpeg')
          ? 'jpg'
          : 'png';
    const filename = `sparkai-${artifact.kind}-${Date.now()}.${ext}`;
    const downloadHref = artifact.url.startsWith('https://')
      ? `/api/media/proxy?url=${encodeURIComponent(artifact.url)}&name=${encodeURIComponent(filename)}`
      : artifact.url;
    const a = document.createElement('a');
    a.href = downloadHref;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <>
      <div className="max-w-xl overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3.5 py-2 dark:border-slate-800 dark:bg-slate-950/60">
          <div className="flex min-w-0 items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
            {artifact.kind === 'video' ? (
              <Film className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
            ) : artifact.purpose === 'object_photo' ? (
              <Camera className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
            ) : (
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
            )}
            <span className="whitespace-nowrap">{titleLabel}</span>
            {providerModelLabel && (
              <span className="truncate font-sans text-[11px] font-medium text-blue-600 dark:text-blue-400">
                {providerModelLabel}
              </span>
            )}
            <span className="font-mono text-[11px] font-normal text-slate-500 dark:text-slate-400">
              {artifact.aspectRatio}
            </span>
          </div>

          <div className="flex items-center gap-1">
            {onRegeneratePrompt && artifact.url && !imageError && (
              <button
                type="button"
                onClick={() => onRegeneratePrompt(artifact.prompt)}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Regenerate</span>
              </button>
            )}
            {artifact.url && artifact.kind === 'image' && !imageError && (
              <button
                type="button"
                onClick={() => setLightboxOpen(true)}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white whitespace-nowrap shrink-0"
              >
                <Maximize2 className="h-3 w-3" />
                <span>Expand</span>
              </button>
            )}
            {artifact.url && !imageError && (
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white whitespace-nowrap shrink-0"
              >
                <Download className="h-3 w-3" />
                <span>Download</span>
              </button>
            )}
            {onOpenStudio && (
              <button
                type="button"
                onClick={onOpenStudio}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/50 whitespace-nowrap shrink-0"
              >
                <ExternalLink className="h-3 w-3" />
                <span>Studio</span>
              </button>
            )}
          </div>
        </div>

        {!artifact.url || imageError ? (
          <div className="flex flex-col items-center justify-center gap-2 px-4 py-8 text-center">
            <ImageIcon className="h-6 w-6 text-slate-400" />
            <p className="max-w-xs text-xs text-slate-600 dark:text-slate-400">
              {artifact.omittedFromCloudSync
                ? 'This generated media was kept local to the device where it was created. Generate again to view it here.'
                : 'Media preview unavailable.'}
            </p>
            {onRegeneratePrompt && (
              <button
                type="button"
                onClick={() => onRegeneratePrompt(artifact.prompt)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Generate again</span>
              </button>
            )}
          </div>
        ) : artifact.kind === 'video' ? (
          <div className="bg-slate-950">
            <video
              src={artifact.url}
              controls
              playsInline
              className="max-h-[420px] w-full bg-black object-contain"
            />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setLightboxOpen(true)}
            className="block w-full bg-slate-100 text-left dark:bg-slate-950"
            aria-label={`View full size image for ${artifact.prompt}`}
          >
            <img
              src={artifact.url}
              alt={artifact.prompt}
              referrerPolicy="no-referrer"
              onError={() => setImageError(true)}
              className="max-h-[420px] w-full object-contain"
            />
          </button>
        )}

        <div className="border-t border-slate-200 px-3.5 py-2 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
          <span className="line-clamp-2">
            <span className="font-medium text-slate-700 dark:text-slate-300">Prompt: </span>
            {artifact.prompt}
          </span>
        </div>
      </div>

      {lightboxOpen && artifact.kind === 'image' && artifact.url && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4"
          onClick={() => setLightboxOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label={artifact.prompt}
        >
          <div
            className="relative max-h-[90vh] max-w-4xl overflow-hidden rounded-xl border border-slate-700 bg-slate-950"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setLightboxOpen(false)}
              aria-label="Close image preview"
              className="absolute top-3 right-3 z-10 inline-flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900/90 text-white hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
            <img
              src={artifact.url}
              alt={artifact.prompt}
              referrerPolicy="no-referrer"
              className="max-h-[85vh] w-auto object-contain"
            />
          </div>
        </div>
      )}
    </>
  );
}

interface ChatWebsiteCardProps {
  artifact: ChatWebsiteArtifact;
  resolvedCode: string;
  onOpenInBuilder?: () => void;
}

export function ChatWebsiteCard({
  artifact,
  resolvedCode,
  onOpenInBuilder,
}: ChatWebsiteCardProps) {
  const [tab, setTab] = useState<'preview' | 'code'>('preview');
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setFullscreen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fullscreen]);

  const handleDownload = () => {
    if (!resolvedCode) return;
    const blob = new Blob([resolvedCode], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const slug = artifact.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    a.href = url;
    a.download = `${slug || 'sparkai-website'}.html`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/60">
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
              {artifact.title}
            </div>
            {artifact.description && (
              <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {artifact.description}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1">
            <div
              role="tablist"
              aria-label="Website preview mode"
              className="flex items-center rounded-lg bg-slate-200/70 p-0.5 dark:bg-slate-800"
            >
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'preview'}
                onClick={() => setTab('preview')}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  tab === 'preview'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Eye className="h-3 w-3" />
                <span>Preview</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'code'}
                onClick={() => setTab('code')}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  tab === 'code'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Code2 className="h-3 w-3" />
                <span>HTML</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setFullscreen(true)}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white whitespace-nowrap shrink-0"
            >
              <Maximize2 className="h-3 w-3" />
              <span>Full</span>
            </button>

            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white whitespace-nowrap shrink-0"
            >
              <Download className="h-3 w-3" />
              <span>HTML</span>
            </button>

            {onOpenInBuilder && (
              <button
                type="button"
                onClick={onOpenInBuilder}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/50 whitespace-nowrap shrink-0"
              >
                <ExternalLink className="h-3 w-3" />
                <span>Build Studio</span>
              </button>
            )}
          </div>
        </div>

        {tab === 'preview' ? (
          <iframe
            title={artifact.title}
            srcDoc={resolvedCode}
            sandbox="allow-scripts allow-forms allow-modals"
            className="h-[400px] w-full border-0 bg-white"
          />
        ) : (
          <pre className="max-h-[400px] overflow-auto bg-slate-950 p-3.5 font-mono text-xs leading-relaxed text-slate-200">
            <code>{resolvedCode}</code>
          </pre>
        )}
      </div>

      {fullscreen && (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-slate-950/90 p-3 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={artifact.title}
        >
          <div className="mb-2 flex items-center justify-between gap-3 rounded-t-xl border border-b-0 border-slate-700 bg-slate-900 px-4 py-2.5 text-white">
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold">{artifact.title}</div>
              {artifact.description && (
                <div className="truncate text-xs text-slate-400">
                  {artifact.description}
                </div>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download HTML</span>
              </button>
              <button
                type="button"
                onClick={() => setFullscreen(false)}
                aria-label="Close fullscreen preview"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          <iframe
            title={`${artifact.title} fullscreen`}
            srcDoc={resolvedCode}
            sandbox="allow-scripts allow-forms allow-modals"
            className="min-h-0 flex-1 rounded-b-xl border border-slate-700 bg-white"
          />
        </div>
      )}
    </>
  );
}

interface ChatMediaTokenCardProps {
  artifact: ChatTokenGateArtifact;
  activeTokenCode?: string;
  activeToken?: MediaAccessToken | null;
  isOwnerAdmin?: boolean;
  adminAbuseActive?: boolean;
  abuseWalletTokens?: number;
  onSubmitCode: (code: string, kind: 'image' | 'video') => Promise<MediaAccessToken>;
  onGenerateAfterUnlock: () => void;
  onOpenStudio?: () => void;
  onOpenBalanceSettings?: () => void;
}

export function ChatMediaTokenCard({
  artifact,
  activeTokenCode = '',
  activeToken = null,
  isOwnerAdmin = false,
  adminAbuseActive = false,
  abuseWalletTokens = 0,
  onSubmitCode,
  onGenerateAfterUnlock,
  onOpenStudio,
  onOpenBalanceSettings,
}: ChatMediaTokenCardProps) {
  const [codeInput, setCodeInput] = useState(activeTokenCode || '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (activeTokenCode && !codeInput) {
      setCodeInput(activeTokenCode);
    }
  }, [activeTokenCode, codeInput]);

  const isVideo = artifact.kind === 'video';
  const kindLabel = isVideo ? 'AI Video' : 'AI Photo';

  const tokenExpired = Boolean(
    activeToken && activeToken.expiresAtMs > 0 && Date.now() > activeToken.expiresAtMs
  );
  const tokenHasCredit = Boolean(
    activeToken &&
      activeToken.active &&
      !tokenExpired &&
      (isVideo
        ? activeToken.videoAllowance === -1 ||
          activeToken.videosUsed < activeToken.videoAllowance
        : activeToken.photoAllowance === -1 ||
          activeToken.photosUsed < activeToken.photoAllowance)
  );
  const isUnlocked = Boolean(
    isOwnerAdmin ||
      (!isVideo && adminAbuseActive) ||
      abuseWalletTokens > 0 ||
      tokenHasCredit
  );

  const remainingLabel = isOwnerAdmin
    ? 'Owner Unlimited'
    : !isVideo && adminAbuseActive
      ? 'Admin Abuse Unlimited'
      : abuseWalletTokens > 0 && !tokenHasCredit
        ? `${abuseWalletTokens} Bonus Tokens`
        : activeToken
          ? isVideo
            ? activeToken.videoAllowance === -1
              ? 'Videos: Unlimited'
              : `Videos left: ${Math.max(0, activeToken.videoAllowance - activeToken.videosUsed)}/${activeToken.videoAllowance}`
            : activeToken.photoAllowance === -1
              ? 'Photos: Unlimited'
              : `Photos left: ${Math.max(0, activeToken.photoAllowance - activeToken.photosUsed)}/${activeToken.photoAllowance}`
          : null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = codeInput.trim().toUpperCase();
    if (!cleaned || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await onSubmitCode(cleaned, artifact.kind);
      onGenerateAfterUnlock();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to validate this access token.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className={`max-w-xl overflow-hidden rounded-xl border bg-white dark:bg-slate-900 ${
        isUnlocked
          ? 'border-emerald-200 dark:border-emerald-900/60'
          : 'border-amber-200 dark:border-amber-900/60'
      }`}
    >
      <div
        className={`flex flex-wrap items-center justify-between gap-2 border-b px-3.5 py-2.5 ${
          isUnlocked
            ? 'border-emerald-100 bg-emerald-50/70 dark:border-emerald-900/50 dark:bg-emerald-950/30'
            : 'border-amber-100 bg-amber-50/70 dark:border-amber-900/50 dark:bg-amber-950/30'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
          {isUnlocked ? (
            <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <Lock className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
          )}
          <span className="truncate">
            {isUnlocked
              ? `${kindLabel} Unlocked`
              : `Owner Token Required for ${kindLabel}`}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {remainingLabel && isUnlocked && (
            <span className="font-mono text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
              {remainingLabel}
            </span>
          )}
          {onOpenStudio && (
            <button
              type="button"
              onClick={onOpenStudio}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/50 whitespace-nowrap shrink-0"
            >
              <ExternalLink className="h-3 w-3" />
              <span>Studio</span>
            </button>
          )}
        </div>
      </div>

      <div className="space-y-3 p-3.5">
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
          <div className="mb-1 flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
            {isVideo ? (
              <Film className="h-3 w-3 text-blue-600 dark:text-blue-400" />
            ) : (
              <Sparkles className="h-3 w-3 text-blue-600 dark:text-blue-400" />
            )}
            <span className="font-sans font-medium text-slate-700 dark:text-slate-300">
              {kindLabel} Prompt
            </span>
            <span>·</span>
            <span>{artifact.aspectRatio}</span>
            {artifact.duration && (
              <>
                <span>·</span>
                <span>{artifact.duration}</span>
              </>
            )}
          </div>
          <p className="line-clamp-2 leading-relaxed">{artifact.prompt}</p>
        </div>

        {isUnlocked ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-slate-600 dark:text-slate-300">
              {isOwnerAdmin
                ? 'Owner privileges verified.'
                : activeToken?.id || activeTokenCode
                  ? `Active code: ${activeToken?.id || activeTokenCode}`
                  : `${abuseWalletTokens} token${abuseWalletTokens === 1 ? '' : 's'} in your balance`}
            </span>
            <button
              type="button"
              onClick={onGenerateAfterUnlock}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white whitespace-nowrap shrink-0"
            >
              {isVideo ? (
                <Film className="h-3.5 w-3.5" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              <span>Generate {kindLabel}</span>
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-2.5">
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              {artifact.reason}
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <KeyRound className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={codeInput}
                  onChange={(e) => {
                    setCodeInput(e.target.value.toUpperCase());
                    if (error) setError(null);
                  }}
                  placeholder="Enter Owner code (e.g. SPK-XXXX-XXXX)"
                  autoComplete="off"
                  spellCheck={false}
                  className="h-9 w-full rounded-lg border border-slate-300 bg-slate-50 pr-3 pl-8 font-mono text-xs uppercase tracking-wider text-slate-900 placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
              <button
                type="submit"
                disabled={submitting || codeInput.trim().length < 4}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Checking...</span>
                  </>
                ) : (
                  <>
                    <KeyRound className="h-3.5 w-3.5" />
                    <span>Unlock &amp; Generate</span>
                  </>
                )}
              </button>
              {onOpenBalanceSettings && (
                <button
                  type="button"
                  onClick={onOpenBalanceSettings}
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <Wallet className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                  <span>Buy Tokens</span>
                </button>
              )}
            </div>
            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}
          </form>
        )}
      </div>
    </div>
  );
}

