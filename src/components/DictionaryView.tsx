import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowUp,
  Loader2,
  Mic,
  MicOff,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { buildSparkApiHeaders } from '../services/accountService';
import type { DictionaryEntryResult } from '../types';
import { ThinkingAnimation } from './ThinkingAnimation';

interface DictionaryViewProps {
  responseLanguage?: string;
  isOwnerAdmin?: boolean;
  sparkUpgraded?: boolean;
  purpleGalaxy?: boolean;
  onOpenUpgrade: () => void;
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

export function DictionaryView({
  responseLanguage,
  isOwnerAdmin = false,
  sparkUpgraded = false,
  purpleGalaxy = false,
  onOpenUpgrade,
}: DictionaryViewProps) {
  const [wordInput, setWordInput] = useState('');
  const [entry, setEntry] = useState<DictionaryEntryResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    return () => {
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

  const handleSpeak = (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setError('Speech pronunciation is not supported in this browser.');
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(clean);
      utter.rate = 0.92;
      utter.onstart = () => setSpeaking(true);
      utter.onend = () => setSpeaking(false);
      utter.onerror = () => setSpeaking(false);
      window.speechSynthesis.speak(utter);
    } catch {
      setSpeaking(false);
      setError('Unable to play audio pronunciation in this browser.');
    }
  };

  const lookupWord = async (rawWord: string) => {
    const clean = rawWord.trim();
    if (!clean || loading) return;
    setLoading(true);
    setError(null);
    try {
      const sparkHeaders = await buildSparkApiHeaders();
      const res = await fetch('/api/dictionary', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          ...sparkHeaders,
        },
        body: JSON.stringify({
          word: clean,
          responseLanguage,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        entry?: DictionaryEntryResult;
        error?: string;
      };
      if (!res.ok || !data.entry) {
        throw new Error(data.error || 'Unable to look up that word.');
      }
      setEntry(data.entry);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to look up that word.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void lookupWord(wordInput);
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
          setWordInput(transcript);
          void lookupWord(transcript);
        }
      };
      rec.onerror = (event) => {
        setListening(false);
        if (event?.error === 'not-allowed' || event?.error === 'service-not-allowed') {
          setError('Microphone permission was blocked.');
        }
      };
      rec.onend = () => {
        setListening(false);
      };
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
        <div className="mx-auto w-full max-w-2xl space-y-6">
          {/* Header matching Sketch 1 */}
          <div className="space-y-1.5 text-center">
            <h1 className="font-display text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-white">
              AI Dictionary
            </h1>
            <p className="mx-auto max-w-md text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Pronounce words, learn meanings, and explore example sentences with Quora Dictionary.
            </p>
          </div>

          {loading && (
            <div className="flex justify-center">
              <ThinkingAnimation purpleGalaxy={purpleGalaxy} preset="dictionary" />
            </div>
          )}

          {/* Dictionary output card */}
          <div className={`min-w-0 space-y-5 rounded-xl border p-4 sm:p-6 ${surfaceClass}`}>
            <div className="flex min-w-0 flex-wrap items-baseline justify-center gap-2 border-b border-slate-200/70 pb-3 text-center dark:border-slate-800/70">
              <span className="max-w-full break-words font-display text-lg font-semibold tracking-tight text-slate-950 dark:text-white">
                {entry ? entry.word : wordInput.trim() || '[ Word ]'}
              </span>
              {entry?.partOfSpeech && (
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  · {entry.partOfSpeech}
                </span>
              )}
            </div>

            {/* Speaker = Word / Pronunciation */}
            <div className="min-w-0 space-y-1.5">
              <div className="flex min-w-0 flex-wrap items-center gap-2.5 sm:gap-3">
                <button
                  type="button"
                  disabled={!entry?.word && !wordInput.trim()}
                  onClick={() => handleSpeak(entry?.word || wordInput)}
                  aria-label="Play word pronunciation"
                  className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border transition-colors disabled:opacity-45 ${
                    speaking
                      ? 'border-blue-500 bg-blue-600 text-white'
                      : 'border-slate-300 bg-slate-50 text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Volume2 className="h-4 w-4" />
                </button>
                <span className="font-mono text-sm text-slate-400">=</span>
                <span className="min-w-0 break-words font-display text-base font-medium text-slate-900 dark:text-white">
                  {entry ? entry.word : wordInput.trim() || '[ Word ]'}
                </span>
                {entry?.phonetic && (
                  <span className="min-w-0 break-words font-mono text-xs text-slate-500 dark:text-slate-400">
                    {entry.phonetic}
                  </span>
                )}
              </div>
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Pronunciation
              </div>
            </div>

            {/* Meaning */}
            <div className="min-w-0 space-y-1 text-sm leading-relaxed break-words">
              <div>
                <span className="font-semibold text-slate-900 dark:text-white">
                  Meaning
                </span>{' '}
                <span className="font-mono text-slate-400">=</span>{' '}
                <span className="text-slate-700 dark:text-slate-200">
                  {loading
                    ? 'Looking up definition...'
                    : entry
                      ? entry.meaning
                      : '[ ? ]'}
                </span>
              </div>
            </div>

            {/* Example */}
            <div className="min-w-0 space-y-1 text-sm leading-relaxed break-words">
              <div>
                <span className="font-semibold text-slate-900 dark:text-white">
                  Example
                </span>{' '}
                <span className="font-mono text-slate-400">=</span>{' '}
                <span className="text-slate-700 dark:text-slate-200">
                  {loading
                    ? 'Generating example sentence...'
                    : entry
                      ? entry.example
                      : '[ ? ]'}
                </span>
              </div>
            </div>
          </div>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Area matching Sketch 1: Upgrade to Quantum right-aligned above [ Enter word ] [ ↑ ] */}
      <div
        className={`shrink-0 border-t px-3 pt-2 pb-3 sm:px-6 ${
          purpleGalaxy
            ? 'galaxy-surface border-purple-400/25'
            : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950'
        }`}
      >
        <div className="mx-auto max-w-2xl space-y-2">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onOpenUpgrade}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                purpleGalaxy
                  ? 'border-purple-400/40 bg-purple-950/60 text-purple-100 hover:bg-purple-900/70'
                  : 'border-slate-300 bg-slate-50 text-slate-900 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5 text-purple-600 dark:text-purple-400 shrink-0" />
              <span>
                {isOwnerAdmin
                  ? 'Quantum (Owner Free)'
                  : sparkUpgraded
                    ? 'Quantum Active'
                    : 'Upgrade to Quantum'}
              </span>
            </button>
          </div>

          <form onSubmit={handleSubmit} className="flex items-center gap-2">
            <input
              type="text"
              value={wordInput}
              onChange={(e) => setWordInput(e.target.value)}
              placeholder="Enter word"
              aria-label="Enter word"
              maxLength={120}
              className={`min-w-0 flex-1 rounded-lg border px-3.5 py-2.5 text-sm focus:outline-none ${
                purpleGalaxy
                  ? 'border-purple-400/35 bg-purple-950/50 text-white placeholder:text-purple-200/60 focus:border-purple-300'
                  : 'border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:border-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-slate-400'
              }`}
            />

            <button
              type="button"
              onClick={toggleVoiceInput}
              aria-label={listening ? 'Stop listening' : 'Speak word'}
              title={listening ? 'Stop listening' : 'Speak word'}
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
              disabled={loading || !wordInput.trim()}
              aria-label="Look up word"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white transition-colors hover:bg-slate-800 disabled:opacity-45 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ArrowUp className="h-4 w-4" />
              )}
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}
