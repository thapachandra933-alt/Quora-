import { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileText,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import type { BriefArtifact, PinnedExcerpt } from '../types';

interface BriefPanelProps {
  open: boolean;
  onClose: () => void;
  brief?: BriefArtifact;
  pinnedExcerpts: PinnedExcerpt[];
  hasMessages: boolean;
  isSynthesizing: boolean;
  synthesizeError: string | null;
  onSynthesize: () => void;
  onRemovePinned: (id: string) => void;
}

export function BriefPanel({
  open,
  onClose,
  brief,
  pinnedExcerpts,
  hasMessages,
  isSynthesizing,
  synthesizeError,
  onSynthesize,
  onRemovePinned,
}: BriefPanelProps) {
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const buildMarkdown = () => {
    const sections: string[] = [];
    if (brief) {
      sections.push(`# ${brief.title}\n`);
      if (brief.summary) {
        sections.push(`## Executive Summary\n${brief.summary}\n`);
      }
      if (brief.keyFindings.length > 0) {
        sections.push(
          `## Key Findings\n${brief.keyFindings.map((f) => `- ${f}`).join('\n')}\n`
        );
      }
      if (brief.actionItems.length > 0) {
        sections.push(
          `## Action Items\n${brief.actionItems.map((a) => `- [ ] ${a}`).join('\n')}\n`
        );
      }
      if (brief.openQuestions.length > 0) {
        sections.push(
          `## Open Questions\n${brief.openQuestions.map((q) => `- ${q}`).join('\n')}\n`
        );
      }
    }
    if (pinnedExcerpts.length > 0) {
      sections.push(
        `## Pinned Excerpts\n${pinnedExcerpts.map((p) => `> ${p.text.replace(/\n/g, '\n> ')}`).join('\n\n')}\n`
      );
    }
    return sections.join('\n');
  };

  const handleCopyBrief = async () => {
    const md = buildMarkdown();
    if (!md) return;
    try {
      await navigator.clipboard.writeText(md);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDownloadBrief = () => {
    const md = buildMarkdown();
    if (!md) return;
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const slug = (brief?.title || 'spark-brief')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    link.download = `${slug || 'spark-brief'}.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const canExport = Boolean(brief) || pinnedExcerpts.length > 0;

  return (
    <aside className="fixed inset-y-0 right-0 z-30 flex w-full max-w-[380px] flex-col border-l border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 xl:static xl:z-auto">
      {/* Header */}
      <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <FileText className="h-4 w-4 text-slate-500 dark:text-slate-400" />
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
            Synthesis Brief
          </h2>
        </div>
        <div className="flex items-center gap-1">
          {canExport && (
            <>
              <button
                type="button"
                onClick={handleCopyBrief}
                className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 whitespace-nowrap shrink-0"
                title="Copy brief as Markdown"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleDownloadBrief}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                aria-label="Download brief as Markdown"
                title="Download .md"
              >
                <Download className="h-3.5 w-3.5" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            aria-label="Close synthesis brief"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Action bar */}
      <div className="border-b border-slate-200 p-4 dark:border-slate-800">
        <button
          type="button"
          onClick={onSynthesize}
          disabled={!hasMessages || isSynthesizing}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-medium text-slate-900 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isSynthesizing ? 'animate-spin' : ''}`} />
          <span>
            {isSynthesizing
              ? 'Synthesizing...'
              : brief
                ? 'Refresh Brief'
                : 'Synthesize Thread'}
          </span>
        </button>
        {synthesizeError && (
          <p className="mt-2 text-xs text-red-600 dark:text-red-400">{synthesizeError}</p>
        )}
      </div>

      {/* Body */}
      <div className="flex-1 space-y-6 overflow-y-auto p-4">
        {isSynthesizing && !brief && (
          <div className="space-y-4">
            <div className="h-5 w-2/3 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
            <div className="space-y-2">
              <div className="h-3.5 w-full animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
              <div className="h-3.5 w-5/6 animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
              <div className="h-3.5 w-4/6 animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
            </div>
            <div className="space-y-2 pt-2">
              <div className="h-4 w-1/3 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-3.5 w-full animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
              <div className="h-3.5 w-11/12 animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
            </div>
          </div>
        )}

        {!isSynthesizing && !brief && pinnedExcerpts.length === 0 && (
          <div className="rounded-lg border border-dashed border-slate-200 p-5 text-center dark:border-slate-800">
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
              No brief generated yet
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Click Synthesize Thread to extract an executive summary, key findings, and action items, or pin responses directly from the conversation.
            </p>
          </div>
        )}

        {brief && (
          <div className="space-y-5">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                {brief.title}
              </h3>
              <p className="mt-1 text-xs text-slate-400 dark:text-slate-500 tabular-nums">
                Updated {new Date(brief.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </p>
            </div>

            {brief.summary && (
              <section>
                <h4 className="font-display text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Executive Summary
                </h4>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                  {brief.summary}
                </p>
              </section>
            )}

            {brief.keyFindings.length > 0 && (
              <section className="border-t border-slate-200 pt-4 dark:border-slate-800">
                <h4 className="font-display text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Key Findings
                </h4>
                <ul className="mt-2 space-y-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                  {brief.keyFindings.map((item, idx) => (
                    <li key={idx} className="flex gap-2">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-600 dark:bg-blue-400" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {brief.actionItems.length > 0 && (
              <section className="border-t border-slate-200 pt-4 dark:border-slate-800">
                <h4 className="font-display text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Action Items
                </h4>
                <ul className="mt-2 space-y-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                  {brief.actionItems.map((item, idx) => (
                    <li key={idx} className="flex gap-2">
                      <span className="font-mono text-xs text-slate-400 tabular-nums">
                        {String(idx + 1).padStart(2, '0')}.
                      </span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {brief.openQuestions.length > 0 && (
              <section className="border-t border-slate-200 pt-4 dark:border-slate-800">
                <h4 className="font-display text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Open Questions
                </h4>
                <ul className="mt-2 space-y-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  {brief.openQuestions.map((q, idx) => (
                    <li key={idx}>• {q}</li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}

        {pinnedExcerpts.length > 0 && (
          <section className="border-t border-slate-200 pt-4 dark:border-slate-800">
            <h4 className="font-display text-xs font-semibold text-slate-500 dark:text-slate-400">
              Pinned Excerpts
            </h4>
            <div className="mt-2.5 space-y-2.5">
              {pinnedExcerpts.map((item) => (
                <div
                  key={item.id}
                  className="group relative rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300"
                >
                  <button
                    type="button"
                    onClick={() => onRemovePinned(item.id)}
                    className="absolute top-2 right-2 rounded p-1 text-slate-400 opacity-0 transition-opacity hover:bg-slate-200 hover:text-red-600 group-hover:opacity-100 focus-visible:opacity-100 dark:hover:bg-slate-800 dark:hover:text-red-400"
                    aria-label="Remove pinned excerpt"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                  <p className="line-clamp-6 pr-5 whitespace-pre-wrap">{item.text}</p>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </aside>
  );
}
