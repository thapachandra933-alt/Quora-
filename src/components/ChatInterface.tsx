import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import {
  ArrowDown,
  ArrowUp,
  Sparkles,
  Square,
  User as UserIcon,
} from 'lucide-react';
import type { ChatMessage } from '../types';

export interface ChatMessageRenderContext {
  idx: number;
  isLast: boolean;
  isThisStreaming: boolean;
}

export interface ChatComposerProps {
  input: string;
  onInputChange: (value: string) => void;
  onSend: () => void;
  isStreaming?: boolean;
  onStopStreaming?: () => void;
  disabled?: boolean;
  canSubmit?: boolean;
  isPurpleGalaxy?: boolean;
  isDragging?: boolean;
  placeholder?: string;
  inputAriaLabel?: string;
  submitLabel?: string;
  stopLabel?: string;
  textareaRef?: RefObject<HTMLTextAreaElement | null>;
  containerRef?: RefObject<HTMLDivElement | null>;
  onKeyDown?: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
  topSlot?: ReactNode;
  headerSlot?: ReactNode;
  popoverSlot?: ReactNode;
  leadingSlot?: ReactNode;
  trailingSlot?: ReactNode;
}

export function ChatComposer({
  input,
  onInputChange,
  onSend,
  isStreaming = false,
  onStopStreaming,
  disabled = false,
  canSubmit,
  isPurpleGalaxy = false,
  isDragging = false,
  placeholder = 'Ask anything',
  inputAriaLabel,
  submitLabel = 'Send message',
  stopLabel = 'Stop generation',
  textareaRef,
  containerRef,
  onKeyDown,
  topSlot,
  headerSlot,
  popoverSlot,
  leadingSlot,
  trailingSlot,
}: ChatComposerProps) {
  const internalTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const resolvedTextareaRef = textareaRef ?? internalTextareaRef;

  useEffect(() => {
    const el = resolvedTextareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [input, resolvedTextareaRef]);

  const submitEnabled =
    !disabled && (typeof canSubmit === 'boolean' ? canSubmit : Boolean(input.trim()));

  const handleInternalKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (onKeyDown) {
      onKeyDown(e);
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (submitEnabled && !isStreaming) {
        onSend();
      }
    }
  };

  return (
    <div
      className={`shrink-0 px-3 pt-2 pb-4 sm:px-6 sm:pb-5 ${
        isPurpleGalaxy ? 'bg-transparent' : 'bg-white dark:bg-slate-950'
      }`}
    >
      <div className="mx-auto max-w-3xl space-y-2">
        {topSlot}

        <div
          ref={containerRef}
          className={`relative rounded-2xl border transition-colors ${
            isPurpleGalaxy ? 'galaxy-surface' : 'bg-white dark:bg-slate-900'
          } ${
            isDragging
              ? 'border-blue-500 ring-2 ring-blue-500/20'
              : isPurpleGalaxy
                ? 'border-purple-400/35 focus-within:border-purple-300/70'
                : 'border-slate-300 focus-within:border-slate-500 dark:border-slate-700 dark:focus-within:border-slate-500'
          }`}
        >
          {popoverSlot}
          {headerSlot}

          <div className="flex items-end gap-2 px-2.5 py-2 sm:gap-2.5 sm:px-3 sm:py-2.5">
            {leadingSlot}

            <textarea
              ref={resolvedTextareaRef}
              rows={1}
              value={input}
              onChange={(e) => onInputChange(e.target.value)}
              onKeyDown={handleInternalKeyDown}
              placeholder={placeholder}
              aria-label={inputAriaLabel || placeholder}
              className="max-h-44 min-h-[36px] flex-1 resize-none bg-transparent py-1.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-500 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-400"
            />

            <div className="flex shrink-0 items-center gap-1">
              {trailingSlot}

              {isStreaming && onStopStreaming ? (
                <button
                  type="button"
                  onClick={onStopStreaming}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-white transition-colors hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
                  aria-label={stopLabel}
                  title={stopLabel}
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onSend}
                  disabled={!submitEnabled}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-white transition-all hover:bg-slate-800 active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white dark:disabled:bg-slate-800 dark:disabled:text-slate-600"
                  aria-label={submitLabel}
                  title={submitLabel}
                >
                  <ArrowUp className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export interface ChatInterfaceProps {
  messages: ChatMessage[];
  input: string;
  onInputChange: (value: string) => void;
  onSend: () => void;
  isStreaming?: boolean;
  onStopStreaming?: () => void;
  autoScroll?: boolean;
  isPurpleGalaxy?: boolean;
  userDisplayName?: string;
  assistantDisplayName?: string;
  emptyState?: ReactNode;
  messagesEndRef?: RefObject<HTMLDivElement | null>;
  renderUserMessageBody?: (
    msg: ChatMessage,
    ctx: ChatMessageRenderContext
  ) => ReactNode;
  renderUserMessageFooter?: (
    msg: ChatMessage,
    ctx: ChatMessageRenderContext
  ) => ReactNode;
  renderAssistantMessage?: (
    msg: ChatMessage,
    ctx: ChatMessageRenderContext
  ) => ReactNode;
  renderCustomMessage?: (
    msg: ChatMessage,
    ctx: ChatMessageRenderContext
  ) => ReactNode | null;
  editingUserMsgId?: string | null;
  showComposer?: boolean;
  composerProps?: Omit<
    ChatComposerProps,
    'input' | 'onInputChange' | 'onSend' | 'isStreaming' | 'onStopStreaming' | 'isPurpleGalaxy'
  >;
}

function formatMessageTime(timestamp?: number): string | null {
  if (!timestamp || !Number.isFinite(timestamp)) return null;
  try {
    return new Intl.DateTimeFormat(undefined, {
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(timestamp));
  } catch {
    return null;
  }
}

export function ChatInterface({
  messages,
  input,
  onInputChange,
  onSend,
  isStreaming = false,
  onStopStreaming,
  autoScroll = true,
  isPurpleGalaxy = false,
  userDisplayName = 'You',
  assistantDisplayName = 'Quora AI',
  emptyState,
  messagesEndRef,
  renderUserMessageBody,
  renderUserMessageFooter,
  renderAssistantMessage,
  renderCustomMessage,
  editingUserMsgId = null,
  showComposer = true,
  composerProps,
}: ChatInterfaceProps) {
  const scrollContainerRef = useRef<HTMLElement | null>(null);
  const internalEndRef = useRef<HTMLDivElement | null>(null);
  const endRef = messagesEndRef ?? internalEndRef;
  const [isNearBottom, setIsNearBottom] = useState(true);

  const checkNearBottom = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return true;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    return distance < 120;
  }, []);

  const handleScroll = useCallback(() => {
    setIsNearBottom(checkNearBottom());
  }, [checkNearBottom]);

  const scrollToBottom = useCallback(
    (behavior: ScrollBehavior = 'smooth') => {
      endRef.current?.scrollIntoView({ behavior, block: 'end' });
      setIsNearBottom(true);
    },
    [endRef]
  );

  const lastMessageLength = messages[messages.length - 1]?.text.length ?? 0;

  useEffect(() => {
    if (!autoScroll || !isNearBottom) return;
    endRef.current?.scrollIntoView({
      behavior: isStreaming ? 'auto' : 'smooth',
      block: 'end',
    });
  }, [messages.length, lastMessageLength, isStreaming, autoScroll, isNearBottom, endRef]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="relative flex min-h-0 flex-1 flex-col">
        <main
          ref={scrollContainerRef}
          onScroll={handleScroll}
          role="log"
          aria-live="polite"
          aria-label="Message history"
          className="min-h-0 flex-1 overflow-y-auto px-3 py-5 sm:px-6 sm:py-6"
        >
          {messages.length === 0 ? (
            emptyState ?? (
              <div className="mx-auto flex min-h-full max-w-2xl flex-col items-center justify-center py-10 text-center">
                <span
                  aria-hidden="true"
                  className={`mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl border ${
                    isPurpleGalaxy
                      ? 'galaxy-surface border-purple-400/40 text-purple-100'
                      : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200'
                  }`}
                >
                  <Sparkles className="h-5 w-5" />
                </span>
                <p className="font-display text-lg font-medium text-slate-800 dark:text-slate-200">
                  Start a conversation
                </p>
                <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  Send a message below to begin chatting. Your conversation stays organized here as you go.
                </p>
              </div>
            )
          ) : (
            <div className="mx-auto flex max-w-3xl flex-col gap-5 pb-4 sm:gap-6">
              {messages.map((msg, idx) => {
                const isLast = idx === messages.length - 1;
                const isThisStreaming = isStreaming && isLast && msg.role === 'model';
                const ctx: ChatMessageRenderContext = { idx, isLast, isThisStreaming };

                if (renderCustomMessage) {
                  const customNode = renderCustomMessage(msg, ctx);
                  if (customNode !== null) {
                    return <div key={msg.id}>{customNode}</div>;
                  }
                }

                const timeLabel = formatMessageTime(msg.createdAt);

                if (msg.role === 'user') {
                  const isEditingThis = editingUserMsgId === msg.id;
                  return (
                    <div
                      key={msg.id}
                      className="flex flex-col items-end gap-1.5"
                    >
                      {/* Role & timestamp header */}
                      <div className="flex items-center gap-1.5 pr-1 text-[11px] text-slate-500 dark:text-slate-400">
                        {timeLabel && (
                          <span className="tabular-nums">{timeLabel}</span>
                        )}
                        <span className="font-medium text-slate-700 dark:text-slate-300">
                          {userDisplayName}
                        </span>
                        <span
                          aria-hidden="true"
                          className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                            isPurpleGalaxy
                              ? 'bg-purple-500/30 text-purple-100 ring-1 ring-purple-300/40'
                              : 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                          }`}
                        >
                          <UserIcon className="h-3 w-3" />
                        </span>
                      </div>

                      {/* Distinct right-aligned User bubble */}
                      <div
                        className={`min-w-0 max-w-[90%] space-y-2.5 overflow-hidden rounded-2xl rounded-tr-sm border px-3.5 py-2.5 text-sm leading-relaxed break-words shadow-xs sm:max-w-[80%] sm:px-4 sm:py-3 ${
                          isEditingThis ? 'w-full sm:w-[75%]' : ''
                        } ${
                          isPurpleGalaxy
                            ? 'galaxy-surface border-purple-300/40 text-purple-50'
                            : 'border-slate-300/90 bg-slate-100 text-slate-900 dark:border-slate-700 dark:bg-slate-800/95 dark:text-slate-50'
                        }`}
                      >
                        {renderUserMessageBody ? (
                          renderUserMessageBody(msg, ctx)
                        ) : (
                          msg.text && <p className="whitespace-pre-wrap">{msg.text}</p>
                        )}
                      </div>

                      {renderUserMessageFooter?.(msg, ctx)}
                    </div>
                  );
                }

                // Distinct left-aligned AI message with avatar badge & clean card
                return (
                  <article
                    key={msg.id}
                    className="flex min-w-0 flex-col items-start gap-2"
                  >
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      <span
                        aria-hidden="true"
                        className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border ${
                          isPurpleGalaxy
                            ? 'border-purple-400/40 bg-purple-950/70 text-purple-200'
                            : 'border-blue-200 bg-blue-50 text-blue-600 dark:border-blue-900/60 dark:bg-blue-950/50 dark:text-blue-400'
                        }`}
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                      </span>
                      <span className="font-display font-semibold text-slate-900 dark:text-slate-100">
                        {assistantDisplayName}
                      </span>
                      {typeof msg.latencyMs === 'number' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-[11px]">
                            {(msg.latencyMs / 1000).toFixed(1)}s
                          </span>
                        </>
                      )}
                      {timeLabel && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[11px]">{timeLabel}</span>
                        </>
                      )}
                    </div>

                    <div
                      className={`w-full min-w-0 max-w-full space-y-3 rounded-2xl rounded-tl-sm border px-3.5 py-3 break-words sm:px-4 sm:py-3.5 ${
                        isPurpleGalaxy
                          ? 'galaxy-surface border-purple-400/25 text-purple-50'
                          : 'border-slate-200 bg-white text-slate-900 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-100'
                      }`}
                    >
                      {renderAssistantMessage ? (
                        renderAssistantMessage(msg, ctx)
                      ) : msg.error ? (
                        <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                          {msg.error}
                        </div>
                      ) : (
                        <p className="whitespace-pre-wrap text-sm leading-relaxed">
                          {msg.text}
                        </p>
                      )}
                    </div>
                  </article>
                );
              })}
              <div ref={endRef} />
            </div>
          )}
        </main>

        {/* Floating scroll-to-latest button when scrolled up during conversation */}
        {!isNearBottom && messages.length > 0 && (
          <button
            type="button"
            onClick={() => scrollToBottom('smooth')}
            aria-label="Scroll to latest message"
            className={`absolute right-4 bottom-3 z-20 inline-flex h-8 w-8 items-center justify-center rounded-full border shadow-md transition-colors sm:right-6 ${
              isPurpleGalaxy
                ? 'border-purple-300/45 bg-purple-950/90 text-purple-100 hover:bg-purple-900'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <ArrowDown className="h-4 w-4" />
          </button>
        )}
      </div>

      {showComposer && (
        <ChatComposer
          input={input}
          onInputChange={onInputChange}
          onSend={onSend}
          isStreaming={isStreaming}
          onStopStreaming={onStopStreaming}
          isPurpleGalaxy={isPurpleGalaxy}
          {...composerProps}
        />
      )}
    </div>
  );
}
