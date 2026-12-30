import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  Copy,
  FileText,
  Loader2,
  Mail,
  MessageSquarePlus,
  PenTool,
  Share2,
  Sliders,
} from 'lucide-react';
import { buildSparkApiHeaders } from '../services/accountService';
import { MarkdownRenderer } from './MarkdownRenderer';
import type {
  ContentGenerationResponse,
  ContentTemplateMetadata,
  ContentType,
  GeneratedBlogContent,
  GeneratedEmailContent,
  GeneratedSocialContent,
} from '../types';

interface ContentGeneratorViewProps {
  onRefineInChat: (title: string, formattedContent: string) => void;
  responseLanguage?: string;
}

const SAMPLE_INPUTS: Record<ContentType, Record<string, string>> = {
  blog: {
    topic: 'How small teams can cut weekly status meetings in half with async briefs',
    audience: 'Product and engineering leads at 10-50 person startups',
    tone: 'Practical, clear, and direct',
    length: '700-word',
    keywords: 'async communication, status brief, remote workflow',
    goal: 'Encourage readers to try a 1-page Friday brief template',
  },
  email: {
    topic: 'Announcing 2x faster workspace exports and instant Markdown sharing',
    emailType: 'Product update',
    audience: 'Active Spark workspace users',
    tone: 'Warm, crisp, and helpful',
    offer: '2x faster export speed plus one-click Markdown download',
    goal: 'Open the workspace and try exporting a summary',
  },
  social: {
    topic: '3 prompt engineering habits that cut AI output editing time in half',
    platform: 'LinkedIn',
    audience: 'Founders, marketers, and builders',
    tone: 'Conversational, insightful, and punchy',
    goal: 'Ask readers which prompt habit saves them the most time',
    keywords: '#PromptEngineering #AIWorkflows #Productivity',
  },
};

const TYPE_ICONS: Record<ContentType, typeof FileText> = {
  blog: FileText,
  email: Mail,
  social: Share2,
};

function formatGeneratedAsText(res: ContentGenerationResponse): string {
  if (res.contentType === 'blog') {
    const blog = res.output as GeneratedBlogContent;
    return [
      `# ${blog.headline}`,
      `Meta Description: ${blog.metaDescription}`,
      '',
      blog.bodyMarkdown,
      '',
      blog.seoKeywords?.length ? `Keywords: ${blog.seoKeywords.join(', ')}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }
  if (res.contentType === 'email') {
    const email = res.output as GeneratedEmailContent;
    return [
      'Subject Line Options:',
      ...(email.subjectLines || []).map((s, i) => `${i + 1}. ${s}`),
      `Preview Text: ${email.previewText}`,
      '',
      email.body,
      '',
      `CTA: ${email.callToAction}`,
    ].join('\n');
  }
  const social = res.output as GeneratedSocialContent;
  return [
    social.caption,
    '',
    (social.hashtags || []).join(' '),
  ]
    .filter(Boolean)
    .join('\n');
}

export function ContentGeneratorView({
  onRefineInChat,
  responseLanguage,
}: ContentGeneratorViewProps) {
  const [templates, setTemplates] = useState<ContentTemplateMetadata[]>([]);
  const [pipelineSteps, setPipelineSteps] = useState<string[]>([]);
  const [loadingTemplates, setLoadingTemplates] = useState(true);
  const [templateError, setTemplateError] = useState<string | null>(null);

  const [contentType, setContentType] = useState<ContentType>('blog');
  const [variablesByType, setVariablesByType] = useState<
    Record<ContentType, Record<string, string>>
  >({
    blog: {},
    email: {},
    social: {},
  });
  const [customConstraint, setCustomConstraint] = useState('');
  const [showAdvancedPrompt, setShowAdvancedPrompt] = useState(false);
  const [customSystemInstruction, setCustomSystemInstruction] = useState('');

  const [rightTab, setRightTab] = useState<'output' | 'guide'>('guide');
  const [isGenerating, setIsGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [result, setResult] = useState<ContentGenerationResponse | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    setLoadingTemplates(true);
    fetch('/api/content/templates')
      .then(async (res) => {
        const data = (await res.json()) as {
          templates?: ContentTemplateMetadata[];
          architecture?: { pipeline?: string[] };
          error?: string;
        };
        if (!res.ok || !Array.isArray(data.templates)) {
          throw new Error(data.error || 'Failed to load prompt templates.');
        }
        if (!active) return;
        setTemplates(data.templates);
        setPipelineSteps(data.architecture?.pipeline ?? []);
      })
      .catch((err) => {
        if (!active) return;
        setTemplateError(
          err instanceof Error ? err.message : 'Unable to load backend templates.'
        );
      })
      .finally(() => {
        if (active) setLoadingTemplates(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const activeTemplate = useMemo(
    () => templates.find((t) => t.id === contentType) ?? templates[0] ?? null,
    [templates, contentType]
  );

  const currentValues = variablesByType[contentType] ?? {};

  const liveInterpolatedPrompt = useMemo(() => {
    if (!activeTemplate) return '';
    const map: Record<string, string> = {};
    for (const field of activeTemplate.variables) {
      const val = (currentValues[field.key] ?? '').trim();
      map[field.key] = val || field.defaultValue || `{{${field.key}}}`;
    }
    map.constraints = customConstraint.trim() || 'None';
    return activeTemplate.userPromptTemplate.replace(
      /\{\{([a-zA-Z0-9_]+)\}\}/g,
      (_m, key: string) => map[key] ?? ''
    );
  }, [activeTemplate, currentValues, customConstraint]);

  const handleFieldChange = (key: string, value: string) => {
    setVariablesByType((prev) => ({
      ...prev,
      [contentType]: {
        ...(prev[contentType] ?? {}),
        [key]: value,
      },
    }));
  };

  const handleLoadSample = () => {
    setVariablesByType((prev) => ({
      ...prev,
      [contentType]: { ...SAMPLE_INPUTS[contentType] },
    }));
    setGenerateError(null);
  };

  const handleGenerate = async () => {
    if (!activeTemplate || isGenerating) return;
    setGenerateError(null);
    setIsGenerating(true);

    try {
      const sparkHeaders = await buildSparkApiHeaders();
      const res = await fetch('/api/content/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...sparkHeaders },
        body: JSON.stringify({
          contentType,
          variables: currentValues,
          customConstraint,
          customSystemInstruction: showAdvancedPrompt
            ? customSystemInstruction
            : undefined,
          responseLanguage,
        }),
      });

      const data = (await res.json()) as Partial<ContentGenerationResponse> & {
        error?: string;
      };

      if (!res.ok || !data.output) {
        throw new Error(data.error || 'Content generation failed.');
      }

      setResult(data as ContentGenerationResponse);
      setRightTab('output');
    } catch (err) {
      setGenerateError(
        err instanceof Error ? err.message : 'Unable to generate content.'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCopyOutput = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(formatGeneratedAsText(result));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  if (loadingTemplates) {
    return (
      <main className="flex min-h-0 flex-1 items-center justify-center bg-white dark:bg-slate-950">
        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>Loading content templates...</span>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-0 flex-1 overflow-y-auto bg-slate-50 px-4 py-6 sm:px-6 dark:bg-slate-950">
      <div className="mx-auto max-w-6xl space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div>
            <div className="flex items-center gap-2">
              <PenTool className="h-4 w-4 text-slate-800 dark:text-slate-200" />
              <h1 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                AI Content Generator &amp; Prompt Templates
              </h1>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Generate blog posts, emails, and social captions using structured backend prompt templates.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Content type"
            className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1 dark:bg-slate-900"
          >
            {templates.map((tpl) => {
              const Icon = TYPE_ICONS[tpl.id];
              const isSelected = tpl.id === contentType;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => {
                    setContentType(tpl.id);
                    setGenerateError(null);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isSelected
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{tpl.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {templateError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
            {templateError}
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[400px_1fr]">
          {/* Left Pane: Input Variables */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
              <div>
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {activeTemplate?.label} Inputs
                </h2>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  {activeTemplate?.description}
                </p>
              </div>
              <button
                type="button"
                onClick={handleLoadSample}
                className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 whitespace-nowrap shrink-0"
              >
                Load Example
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleGenerate();
              }}
              className="mt-4 space-y-3.5"
            >
              {activeTemplate?.variables.map((field) => (
                <div key={field.key}>
                  <label
                    htmlFor={`content-field-${field.key}`}
                    className="mb-1 flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    <span>
                      {field.label}
                      {field.required && <span className="ml-0.5 text-red-500">*</span>}
                    </span>
                    <span className="font-mono text-[10px] text-slate-400">
                      {`{{${field.key}}}`}
                    </span>
                  </label>
                  <input
                    id={`content-field-${field.key}`}
                    type="text"
                    required={field.required}
                    value={currentValues[field.key] ?? ''}
                    onChange={(e) => handleFieldChange(field.key, e.target.value)}
                    placeholder={field.placeholder}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
                  />
                  <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
                    {field.guide}
                  </p>
                </div>
              ))}

              <div>
                <label
                  htmlFor="content-field-constraints"
                  className="mb-1 flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  <span>Extra Constraints (optional)</span>
                  <span className="font-mono text-[10px] text-slate-400">
                    {'{{constraints}}'}
                  </span>
                </label>
                <input
                  id="content-field-constraints"
                  type="text"
                  value={customConstraint}
                  onChange={(e) => setCustomConstraint(e.target.value)}
                  placeholder="e.g. Avoid jargon; include one concrete statistic"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => {
                    if (!showAdvancedPrompt && activeTemplate && !customSystemInstruction) {
                      setCustomSystemInstruction(activeTemplate.systemInstruction);
                    }
                    setShowAdvancedPrompt((prev) => !prev);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                >
                  <Sliders className="h-3.5 w-3.5" />
                  <span>
                    {showAdvancedPrompt
                      ? 'Hide system prompt override'
                      : 'Customize system prompt'}
                  </span>
                </button>

                {showAdvancedPrompt && (
                  <textarea
                    rows={4}
                    value={customSystemInstruction}
                    onChange={(e) => setCustomSystemInstruction(e.target.value)}
                    aria-label="Custom system instruction"
                    className="mt-2 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono text-[11px] leading-relaxed text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                  />
                )}
              </div>

              {generateError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                  {generateError}
                </div>
              )}

              <button
                type="submit"
                disabled={isGenerating}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Generating {activeTemplate?.label}...</span>
                  </>
                ) : (
                  <>
                    <span>Generate {activeTemplate?.label}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </>
                )}
              </button>
            </form>
          </section>

          {/* Right Pane: Output + Prompt Template Setup Guide */}
          <section className="flex min-w-0 flex-col rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3 dark:border-slate-800">
              <div
                role="tablist"
                aria-label="Content workspace view"
                className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-950"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={rightTab === 'output'}
                  onClick={() => setRightTab('output')}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    rightTab === 'output'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  Generated Output
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={rightTab === 'guide'}
                  onClick={() => setRightTab('guide')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    rightTab === 'guide'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  <span>Prompt Template &amp; Setup Guide</span>
                </button>
              </div>

              {rightTab === 'output' && result && (
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                    {(result.latencyMs / 1000).toFixed(1)}s
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyOutput()}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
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
                    onClick={() =>
                      onRefineInChat(
                        `${activeTemplate?.label ?? 'Content'} Draft`,
                        formatGeneratedAsText(result)
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 whitespace-nowrap"
                  >
                    <MessageSquarePlus className="h-3.5 w-3.5" />
                    <span>Refine in Chat</span>
                  </button>
                </div>
              )}
            </div>

            <div className="flex-1 p-5">
              {rightTab === 'output' ? (
                result ? (
                  result.contentType === 'blog' ? (
                    (() => {
                      const blog = result.output as GeneratedBlogContent;
                      return (
                        <div className="space-y-5">
                          <div className="border-b border-slate-200 pb-4 dark:border-slate-800">
                            <h3 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
                              {blog.headline}
                            </h3>
                            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                              <strong>Meta Description:</strong> {blog.metaDescription}
                            </p>
                            {blog.seoKeywords?.length > 0 && (
                              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                                <strong>Keywords:</strong> {blog.seoKeywords.join(' · ')}
                              </p>
                            )}
                          </div>
                          <MarkdownRenderer content={blog.bodyMarkdown} />
                        </div>
                      );
                    })()
                  ) : result.contentType === 'email' ? (
                    (() => {
                      const email = result.output as GeneratedEmailContent;
                      return (
                        <div className="space-y-4">
                          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
                            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              Subject Line Options
                            </div>
                            <ul className="mt-1.5 space-y-1 text-xs font-medium text-slate-900 dark:text-slate-100">
                              {(email.subjectLines ?? []).map((subj, idx) => (
                                <li key={idx}>
                                  {idx + 1}. {subj}
                                </li>
                              ))}
                            </ul>
                            <div className="mt-3 text-xs text-slate-600 dark:text-slate-400">
                              <strong>Preview Text:</strong> {email.previewText}
                            </div>
                          </div>
                          <div className="whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-4 text-sm leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
                            {email.body}
                          </div>
                          <div className="text-xs font-medium text-blue-600 dark:text-blue-400">
                            Primary CTA: {email.callToAction}
                          </div>
                        </div>
                      );
                    })()
                  ) : (
                    (() => {
                      const social = result.output as GeneratedSocialContent;
                      return (
                        <div className="space-y-4">
                          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
                            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              Opening Hook
                            </div>
                            <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {social.hook}
                            </p>
                          </div>
                          <div className="whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-4 text-sm leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
                            {social.caption}
                            {social.hashtags?.length > 0 && (
                              <div className="mt-3 text-xs font-medium text-blue-600 dark:text-blue-400">
                                {social.hashtags.join(' ')}
                              </div>
                            )}
                          </div>
                          {social.variations?.length > 0 && (
                            <div className="space-y-2">
                              <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                                Alternative Variations
                              </div>
                              {social.variations.map((v, i) => (
                                <div
                                  key={i}
                                  className="whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300"
                                >
                                  {v}
                                </div>
                              ))}
                            </div>
                          )}
                          {social.platformNotes && (
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              <strong>Platform Tip:</strong> {social.platformNotes}
                            </p>
                          )}
                        </div>
                      );
                    })()
                  )
                ) : (
                  <div className="flex flex-col items-center justify-center py-16 text-center">
                    <p className="font-display text-sm font-medium text-slate-700 dark:text-slate-300">
                      Fill out the inputs on the left and click Generate
                    </p>
                    <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
                      Or switch to the Prompt Template &amp; Setup Guide tab to inspect how the backend interpolates templates and enforces JSON schemas.
                    </p>
                  </div>
                )
              ) : (
                <div className="space-y-5 text-xs">
                  {/* Backend Pipeline */}
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
                    <h3 className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Backend Content Generation Pipeline
                    </h3>
                    <ol className="mt-2 space-y-1 text-slate-600 dark:text-slate-300">
                      {pipelineSteps.map((step) => (
                        <li key={step}>{step}</li>
                      ))}
                    </ol>
                  </div>

                  {/* Setup Instructions for Active Template */}
                  {activeTemplate && (
                    <>
                      <div>
                        <h3 className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100">
                          How to Set Up the {activeTemplate.label} Prompt Template
                        </h3>
                        <ul className="mt-2 list-disc space-y-1.5 pl-4 text-slate-600 dark:text-slate-300">
                          {activeTemplate.setupGuide.map((item, idx) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                      </div>

                      <div className="space-y-2">
                        <div className="font-medium text-slate-700 dark:text-slate-300">
                          System Instruction (Role + Guardrails)
                        </div>
                        <pre className="overflow-x-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
                          {activeTemplate.systemInstruction}
                        </pre>
                      </div>

                      <div className="space-y-2">
                        <div className="font-medium text-slate-700 dark:text-slate-300">
                          Live Interpolated Prompt Template
                        </div>
                        <pre className="overflow-x-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
                          {liveInterpolatedPrompt}
                        </pre>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
