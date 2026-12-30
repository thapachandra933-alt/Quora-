import { useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Download,
  FileText,
  ListChecks,
  MessageSquarePlus,
  Star,
  Upload,
  X,
} from 'lucide-react';
import { buildSparkApiHeaders } from '../services/accountService';
import type { SummaryStyle, TextSummaryResult } from '../types';

interface SummarizerViewProps {
  onDiscussInChat: (summary: TextSummaryResult) => void;
  responseLanguage?: string;
}

const STYLE_OPTIONS: Array<{ id: SummaryStyle; label: string }> = [
  { id: 'concise', label: 'Concise' },
  { id: 'balanced', label: 'Balanced' },
  { id: 'detailed', label: 'Detailed' },
];

const SAMPLE_PASSAGES: Array<{ label: string; focus: string; text: string }> = [
  {
    label: 'Grid Battery Storage Report',
    focus: 'Economic impact and technical bottlenecks',
    text: `Utility-scale battery energy storage systems (BESS) have transitioned from niche frequency-regulation assets to core pillars of regional grid reliability. Between 2022 and 2025, global stationary storage installations more than tripled as lithium iron phosphate (LFP) cell prices declined by over 40%, driven by manufacturing scale in East Asia and standardized containerized inverter blocks. In grids with high solar penetration such as California, Texas, and South Australia, 4-hour battery fleets now routinely supply 15% to 25% of evening net-peak electricity demand, displacing older natural gas peaker plants during sunset ramp periods.

However, operators face emerging bottlenecks beyond cell cost. Interconnection queues in North America and Europe frequently delay storage projects by three to five years due to transformer shortages and legacy transmission studies. Meanwhile, 4-hour lithium systems cannot single-handedly bridge multi-day winter wind lulls ("Dunkelflaute"), prompting utilities to pilot 10-to-100-hour iron-air, sodium-ion, and compressed-air storage alongside grid-forming inverters that synthesize virtual inertia. Analysts conclude that pairing faster interconnection reform with hybrid short- and long-duration storage will determine how quickly renewables scale past 70% annual generation.`,
  },
  {
    label: 'Remote Engineering Postmortem',
    focus: 'Root causes and action items',
    text: `On Tuesday at 14:12 UTC, our primary checkout API experienced a 28-minute elevation in 502 Bad Gateway responses affecting approximately 14% of European customer requests. Automated alerting paged the on-call engineer within two minutes, and traffic was stabilized by 14:40 UTC after rolling back a configuration change to the edge connection pooler.

Post-incident analysis revealed two compounding factors. First, a routine morning deployment updated the database connection timeout from 5 seconds to 30 seconds while leaving max pool connections at 40 per worker. When a regional payment provider briefly slowed down by 12 seconds per authorization call, checkout workers held database connections open far longer than usual, exhausting the pool and causing downstream health checks to fail. Second, our staging load tests used a mocked payment gateway with constant 50ms latency, masking how upstream tail latency cascades into connection starvation. Going forward, the platform team will cap database lock/hold durations independently of external HTTP timeouts, add latency-injection chaos tests to CI, and enforce automated canary rollback whenever p95 gateway error rates exceed 1.5% for 60 seconds.`,
  },
];

export function SummarizerView({
  onDiscussInChat,
  responseLanguage,
}: SummarizerViewProps) {
  const [sourceText, setSourceText] = useState('');
  const [style, setStyle] = useState<SummaryStyle>('balanced');
  const [focus, setFocus] = useState('');
  const [result, setResult] = useState<TextSummaryResult | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const wordCount = sourceText.trim()
    ? sourceText.trim().split(/\s+/).filter(Boolean).length
    : 0;

  const handleUploadTextFile = async (file: File) => {
    setError(null);
    if (file.size > 2 * 1024 * 1024) {
      setError('Uploaded text file must be under 2 MB.');
      return;
    }
    try {
      const content = await file.text();
      setSourceText(content.slice(0, 150000));
    } catch {
      setError(`Could not read ${file.name}.`);
    }
  };

  const handleSummarize = async (overrideText?: string, overrideFocus?: string) => {
    const payloadText = (overrideText ?? sourceText).trim();
    const payloadFocus = (overrideFocus ?? focus).trim();
    if (payloadText.length < 20) {
      setError('Paste or upload at least 20 characters of long-form text.');
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const sparkHeaders = await buildSparkApiHeaders();
      const res = await fetch('/api/summarize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...sparkHeaders },
        body: JSON.stringify({
          text: payloadText,
          style,
          focus: payloadFocus,
          responseLanguage,
        }),
      });

      const data = (await res.json()) as {
        summary?: TextSummaryResult;
        error?: string;
      };

      if (!res.ok || !data.summary) {
        throw new Error(data.error || 'Unable to generate summary.');
      }

      setResult(data.summary);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to summarize text.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const buildMarkdown = (summary: TextSummaryResult) => {
    const primary = summary.takeaways.filter((t) => t.priority === 'primary');
    const supporting = summary.takeaways.filter((t) => t.priority !== 'primary');

    const lines: string[] = [`# ${summary.title}\n`, `${summary.overview}\n`];
    if (primary.length > 0) {
      lines.push('## Key Takeaways');
      for (const item of primary) {
        lines.push(`- **${item.headline}:** ${item.detail}`);
      }
      lines.push('');
    }
    if (supporting.length > 0) {
      lines.push('## Supporting Points');
      for (const item of supporting) {
        lines.push(`- **${item.headline}:** ${item.detail}`);
      }
      lines.push('');
    }
    return lines.join('\n');
  };

  const handleCopy = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(buildMarkdown(result));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDownload = () => {
    if (!result) return;
    const blob = new Blob([buildMarkdown(result)], {
      type: 'text/markdown;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const slug = result.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    link.download = `${slug || 'spark-summary'}.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const primaryTakeaways = result
    ? result.takeaways.filter((t) => t.priority === 'primary')
    : [];
  const supportingTakeaways = result
    ? result.takeaways.filter((t) => t.priority !== 'primary')
    : [];

  const reductionPct =
    result && result.sourceWords > 0
      ? Math.max(
          0,
          Math.round(
            ((result.sourceWords - result.summaryWords) / result.sourceWords) * 100
          )
        )
      : 0;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-6">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Intro */}
        <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end dark:border-slate-800">
          <div className="space-y-1">
            <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 [text-wrap:balance]">
              Long-Form Text Summarizer
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Paste articles, reports, or transcripts to distill a structured bulleted summary with the most important takeaways highlighted.
            </p>
          </div>

          <div
            role="group"
            aria-label="Summary length"
            className="flex shrink-0 items-center gap-1 self-start rounded-lg bg-slate-200/70 p-1 sm:self-auto dark:bg-slate-900"
          >
            {STYLE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStyle(opt.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  style === opt.id
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Two-Column Workspace */}
        <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-2">
          {/* Left: Long-Form Input */}
          <section className="flex flex-col rounded-xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                <span className="font-display font-semibold text-slate-900 dark:text-slate-100">
                  Source Text
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {wordCount.toLocaleString()} {wordCount === 1 ? 'word' : 'words'}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".txt,.md,.markdown,.csv,.log"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      void handleUploadTextFile(file);
                      e.target.value = '';
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Upload .txt / .md</span>
                </button>
                {sourceText && (
                  <button
                    type="button"
                    onClick={() => {
                      setSourceText('');
                      setError(null);
                    }}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 whitespace-nowrap shrink-0"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>Clear</span>
                  </button>
                )}
              </div>
            </div>

            <textarea
              value={sourceText}
              onChange={(e) => setSourceText(e.target.value)}
              placeholder="Paste an article, meeting transcript, research paper, or essay here..."
              aria-label="Long-form source text"
              className="min-h-[300px] flex-1 resize-y rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500 dark:focus:bg-slate-950"
            />

            <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center">
              <input
                type="text"
                value={focus}
                onChange={(e) => setFocus(e.target.value)}
                placeholder="Optional focus (e.g., action items, technical risks, key dates)"
                aria-label="Optional summary focus"
                className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
              <button
                type="button"
                onClick={() => void handleSummarize()}
                disabled={isLoading || sourceText.trim().length < 20}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-600 whitespace-nowrap shrink-0"
              >
                <ListChecks className="h-4 w-4" />
                <span>{isLoading ? 'Summarizing...' : 'Summarize Text'}</span>
              </button>
            </div>

            {error && (
              <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                {error}
              </div>
            )}

            {/* Quick Sample Passages */}
            <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
              <div className="mb-2 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                Try a sample passage
              </div>
              <div className="flex flex-wrap gap-2">
                {SAMPLE_PASSAGES.map((sample) => (
                  <button
                    key={sample.label}
                    type="button"
                    onClick={() => {
                      setSourceText(sample.text);
                      setFocus(sample.focus);
                      void handleSummarize(sample.text, sample.focus);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-blue-500/60 hover:text-blue-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:border-blue-500/60 dark:hover:text-blue-400 whitespace-nowrap shrink-0"
                  >
                    <span>{sample.label}</span>
                    <ArrowRight className="h-3 w-3" />
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* Right: Bulleted Summary & Highlighted Takeaways */}
          <section className="flex flex-col rounded-xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                <span className="font-display font-semibold text-slate-900 dark:text-slate-100">
                  Summary & Takeaways
                </span>
                {result && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      {result.summaryWords} words ({reductionPct}% shorter)
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-[11px]">
                      {(result.latencyMs / 1000).toFixed(1)}s
                    </span>
                  </>
                )}
              </div>

              {result && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 whitespace-nowrap shrink-0"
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
                    onClick={handleDownload}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                    aria-label="Download summary as Markdown"
                    title="Download .md"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>

            {isLoading ? (
              <div className="flex-1 space-y-5 py-2">
                <div className="h-6 w-2/3 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                <div className="space-y-2">
                  <div className="h-4 w-full animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
                  <div className="h-4 w-5/6 animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
                </div>
                <div className="space-y-3 pt-2">
                  <div className="h-20 w-full animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800/60" />
                  <div className="h-20 w-full animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800/60" />
                  <div className="h-14 w-full animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800/50" />
                </div>
              </div>
            ) : !result ? (
              <div className="flex flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 p-8 text-center dark:border-slate-800">
                <FileText className="h-8 w-8 text-slate-300 dark:text-slate-700" />
                <p className="mt-3 font-display text-sm font-semibold text-slate-800 dark:text-slate-200">
                  Ready to distill your text
                </p>
                <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  Paste long-form content on the left or click a sample passage to generate a bulleted summary with the top takeaways highlighted.
                </p>
              </div>
            ) : (
              <div className="flex flex-1 flex-col justify-between space-y-6">
                <div className="space-y-5">
                  <div>
                    <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100 [text-wrap:balance]">
                      {result.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                      {result.overview}
                    </p>
                  </div>

                  {/* Highlighted Most Important Key Takeaways */}
                  {primaryTakeaways.length > 0 && (
                    <div className="space-y-2.5">
                      <div className="flex items-center gap-1.5 font-display text-xs font-semibold text-blue-700 dark:text-blue-400">
                        <Star className="h-3.5 w-3.5" />
                        <span>Most Important Takeaways</span>
                      </div>
                      <ul className="space-y-2.5">
                        {primaryTakeaways.map((item, idx) => (
                          <li
                            key={idx}
                            className="rounded-lg border border-blue-200/80 bg-blue-50/60 p-3.5 dark:border-blue-900/50 dark:bg-blue-950/30"
                          >
                            <div className="flex items-start gap-2.5">
                              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-600 dark:bg-blue-400" />
                              <div className="text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                                <span className="font-display font-semibold text-slate-950 dark:text-white">
                                  {item.headline}:{' '}
                                </span>
                                <span>{item.detail}</span>
                              </div>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Supporting Bulleted Points */}
                  {supportingTakeaways.length > 0 && (
                    <div className="space-y-2.5 border-t border-slate-100 pt-4 dark:border-slate-800">
                      <div className="font-display text-xs font-semibold text-slate-500 dark:text-slate-400">
                        Supporting Points
                      </div>
                      <ul className="space-y-2.5">
                        {supportingTakeaways.map((item, idx) => (
                          <li key={idx} className="flex items-start gap-2.5 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                            <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400 dark:bg-slate-600" />
                            <div>
                              <span className="font-display font-semibold text-slate-900 dark:text-slate-100">
                                {item.headline}:{' '}
                              </span>
                              <span>{item.detail}</span>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                {/* Follow-up Action */}
                <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => onDiscussInChat(result)}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-800 transition-colors hover:border-blue-500/60 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-blue-500/60 dark:hover:text-blue-400 whitespace-nowrap shrink-0"
                  >
                    <MessageSquarePlus className="h-3.5 w-3.5" />
                    <span>Discuss Takeaways in Chat</span>
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
