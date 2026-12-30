import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeftRight,
  ArrowUp,
  Check,
  Copy,
  Mic,
  MicOff,
  Plus,
  Square,
  Volume2,
} from 'lucide-react';
import { buildSparkApiHeaders } from '../services/accountService';
import type { TranslationResult } from '../types';

interface TranslatorViewProps {
  purpleGalaxy?: boolean;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const SOURCE_LANGUAGES = [
  'Auto Detect',
  'English',
  'Nepali',
  'Hindi',
  'Spanish',
  'French',
  'German',
  'Arabic',
  'Japanese',
  'Korean',
  'Chinese',
  'Portuguese',
  'Italian',
  'Russian',
];

const TARGET_LANGUAGES = [
  'English',
  'Nepali',
  'Hindi',
  'Spanish',
  'French',
  'German',
  'Arabic',
  'Japanese',
  'Korean',
  'Chinese',
  'Portuguese',
  'Italian',
  'Russian',
];

export function TranslatorView({ purpleGalaxy = false }: TranslatorViewProps) {
  const [sourceLang, setSourceLang] = useState('Auto Detect');
  const [targetLang, setTargetLang] = useState('Spanish');
  const [textInput, setTextInput] = useState('');
  const [result, setResult] = useState<TranslationResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [listening, setListening] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const runTranslate = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || loading) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError(null);
    setCopied(false);

    try {
      const sparkHeaders = await buildSparkApiHeaders();
      const res = await fetch('/api/translate', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          ...sparkHeaders,
        },
        signal: controller.signal,
        body: JSON.stringify({
          text: trimmed,
          sourceLanguage: sourceLang,
          targetLanguage: targetLang,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        result?: TranslationResult;
        error?: string;
      };
      if (!res.ok || !data.result) {
        throw new Error(data.error || 'Translation failed.');
      }
      setResult(data.result);
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      setError(err instanceof Error ? err.message : 'Translation failed.');
    } finally {
      abortRef.current = null;
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (loading) {
      abortRef.current?.abort();
      return;
    }
    void runTranslate(textInput);
  };

  const handleSwapLanguages = () => {
    if (sourceLang === 'Auto Detect') {
      const prevTarget = targetLang;
      setSourceLang(prevTarget);
      setTargetLang(prevTarget === 'English' ? 'Spanish' : 'English');
      return;
    }
    const prevSource = sourceLang;
    setSourceLang(targetLang);
    setTargetLang(prevSource);
  };

  const handleCopy = async () => {
    if (!result?.translation) return;
    try {
      await navigator.clipboard.writeText(result.translation);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore
    }
  };

  const handleSpeak = () => {
    if (!result?.translation) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setError('Audio playback is not supported in this browser.');
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(result.translation);
      window.speechSynthesis.speak(utter);
    } catch {
      setError('Unable to play audio in this browser.');
    }
  };

  const toggleVoiceInput = () => {
    if (listening && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      setListening(false);
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setError('Voice input is not supported in this browser.');
      return;
    }
    setError(null);
    try {
      const rec = new SpeechRec();
      rec.lang = 'en-US';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim() || '';
        if (transcript) {
          setTextInput(transcript);
          void runTranslate(transcript);
        }
      };
      rec.onerror = (event) => {
        setListening(false);
        if (event?.error === 'not-allowed' || event?.error === 'service-not-allowed') {
          setError('Microphone permission was blocked.');
        }
      };
      rec.onend = () => setListening(false);
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
      setError('Unable to start microphone voice input.');
    }
  };

  const surfaceClass = purpleGalaxy
    ? 'galaxy-surface border-purple-400/30 text-purple-50'
    : 'border-slate-200 bg-white text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100';

  return (
    <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-6 sm:py-8">
        <div className="mx-auto w-full max-w-2xl space-y-6 sm:space-y-8">
          {/* Header matching sketch */}
          <div className="space-y-2 text-center">
            <h1 className="font-display text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-white">
              Quora AI Translator
            </h1>
            <p className="mx-auto max-w-md text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              This helps to convert any language into another
            </p>
          </div>

          {/* Language Selector Row matching sketch: [Select =] ⇄ [Select =] */}
          <div className="space-y-3">
            <div className="mx-auto flex w-full max-w-md items-center justify-center gap-2">
              <select
                aria-label="Source language"
                value={sourceLang}
                onChange={(e) => setSourceLang(e.target.value)}
                className={`min-w-0 flex-1 rounded-lg border px-2.5 py-2 text-xs font-medium focus:outline-none sm:px-3 ${
                  purpleGalaxy
                    ? 'border-purple-400/35 bg-purple-950/60 text-white'
                    : 'border-slate-300 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100'
                }`}
              >
                {SOURCE_LANGUAGES.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang === 'Auto Detect' ? 'Select (Auto)' : lang}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={handleSwapLanguages}
                aria-label="Swap languages"
                title="Swap languages"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <ArrowLeftRight className="h-4 w-4" />
              </button>

              <select
                aria-label="Target language"
                value={targetLang}
                onChange={(e) => setTargetLang(e.target.value)}
                className={`min-w-0 flex-1 rounded-lg border px-2.5 py-2 text-xs font-medium focus:outline-none sm:px-3 ${
                  purpleGalaxy
                    ? 'border-purple-400/35 bg-purple-950/60 text-white'
                    : 'border-slate-300 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100'
                }`}
              >
                {TARGET_LANGUAGES.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
            </div>

            <div className="text-center text-xs font-medium text-slate-500 dark:text-slate-400">
              Conversion
            </div>
          </div>

          {/* Conversion Result Box */}
          <div className={`min-h-[140px] min-w-0 rounded-xl border p-4 sm:p-5 ${surfaceClass}`}>
            {loading ? (
              <div className="space-y-2.5 py-2">
                <div className="h-3.5 w-3/4 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                <div className="h-3.5 w-1/2 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
              </div>
            ) : result ? (
              <div className="min-w-0 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>
                    {result.detectedSourceLanguage} → {result.targetLanguage}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={handleSpeak}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                      <span>Listen</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopy()}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                    >
                      {copied ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-500" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
                <p className="break-words whitespace-pre-wrap text-base leading-relaxed text-slate-950 dark:text-white">
                  {result.translation}
                </p>
                {result.pronunciation && (
                  <p className="break-words font-mono text-xs text-slate-500 dark:text-slate-400">
                    {result.pronunciation}
                  </p>
                )}
              </div>
            ) : (
              <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Type your text below to convert it into {targetLang}.
              </p>
            )}
          </div>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Bar matching sketch: [+] [Type your text] [Mic] [■ / ↑] */}
      <div
        className={`shrink-0 border-t px-3 py-3 sm:px-6 ${
          purpleGalaxy
            ? 'galaxy-surface border-purple-400/25'
            : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950'
        }`}
      >
        <form
          onSubmit={handleSubmit}
          className="mx-auto flex max-w-2xl items-center gap-2"
        >
          <button
            type="button"
            onClick={() => {
              setTextInput('');
              setResult(null);
              setError(null);
              inputRef.current?.focus();
            }}
            aria-label="New translation"
            title="New translation"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Plus className="h-4 w-4" />
          </button>

          <input
            ref={inputRef}
            type="text"
            value={textInput}
            onChange={(e) => setTextInput(e.target.value)}
            placeholder="Type your text"
            aria-label="Type your text"
            maxLength={20000}
            className={`min-w-0 flex-1 rounded-lg border px-3.5 py-2.5 text-sm focus:outline-none ${
              purpleGalaxy
                ? 'border-purple-400/35 bg-purple-950/50 text-white placeholder:text-purple-200/60 focus:border-purple-300'
                : 'border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:border-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-slate-400'
            }`}
          />

          <button
            type="button"
            onClick={toggleVoiceInput}
            aria-label={listening ? 'Stop listening' : 'Speak text'}
            title={listening ? 'Stop listening' : 'Speak text'}
            className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border transition-colors ${
              listening
                ? 'border-red-500 bg-red-600 text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </button>

          <button
            type="submit"
            disabled={!loading && !textInput.trim()}
            aria-label={loading ? 'Stop translation' : 'Translate text'}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white transition-colors hover:bg-slate-800 disabled:opacity-45 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
          >
            {loading ? (
              <Square className="h-3.5 w-3.5 fill-current" />
            ) : (
              <ArrowUp className="h-4 w-4" />
            )}
          </button>
        </form>
      </div>
    </main>
  );
}
