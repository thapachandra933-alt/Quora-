import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
} from 'react';
import {
  BookOpen,
  Bookmark,
  Bot,
  Calculator,
  Check,
  CheckSquare,
  ChevronDown,
  Code2,
  Compass,
  Copy,
  Download,
  ExternalLink,
  Feather,
  FileCode,
  FileText,
  Film,
  Gamepad2,
  Gift,
  Globe,
  Hammer,
  Heart,
  Languages,
  ListChecks,
  Loader2,
  Mail,
  Megaphone,
  Menu,
  MessageSquare,
  Paperclip,
  PanelRight,
  Pencil,
  Plus,
  PowerOff,
  RotateCcw,
  ShieldCheck,
  User as UserIcon,
  Users,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth } from './firebase';
import { Sidebar } from './components/Sidebar';
import { MarkdownRenderer } from './components/MarkdownRenderer';
import { BriefPanel } from './components/BriefPanel';
import { SummarizerView } from './components/SummarizerView';
import { TasksView } from './components/TasksView';
import { AppBuilderView } from './components/AppBuilderView';
import { ContentGeneratorView } from './components/ContentGeneratorView';
import { MediaStudioView } from './components/MediaStudioView';
import { GamesView } from './components/GamesView';
import { FriendsView, type FriendsSocketSignal } from './components/FriendsView';
import { AdminView } from './components/AdminView';
import { AdminAbuseView } from './components/AdminAbuseView';
import { DictionaryView } from './components/DictionaryView';
import { TranslatorView } from './components/TranslatorView';
import { ThinkingAnimation, type ThinkingPreset } from './components/ThinkingAnimation';
import { AuthModal } from './components/AuthModal';
import { SettingsModal, type SettingsTab } from './components/SettingsModal';
import { VerifiedBadge } from './components/VerifiedBadge';
import { ChatCalculatorBox } from './components/ChatCalculatorBox';
import { ChatMediaCard, ChatMediaTokenCard, ChatWebsiteCard } from './components/ChatArtifactCards';
import { ChatGamesCard } from './components/ChatGamesCard';
import { ChatLinksCard } from './components/ChatLinksCard';
import { ChatComposer, ChatInterface } from './components/ChatInterface';
import { isSafeHttpUrl } from './utils/linkUtils';
import { AI_EXAMPLE_APPS } from './data/exampleApps';
import { sparkGameToBuiltApp, type SparkGameEntry } from './data/gamesCatalog';
import {
  AI_PERSONAS,
  getPersonaById,
  loadSavedPersonaId,
  savePersonaId,
  type AiPersonaId,
} from './data/personas';
import {
  ADMIN_ABUSE_BONUS_POINTS,
  buildSparkApiHeaders,
  buyAdminDayPass,
  buyBackgroundSkin,
  buyChatLimitPack,
  CHAT_RESET_INTERVAL_MS,
  claimRedeemTokenCodeGuess,
  type ChatLimitPack,
  claimServerAbuseActivityPoints,
  claimServerGuestAbuseTokens,
  consumeAbuseWalletCredit,
  consumeChatWindowSlot,
  consumeMediaTokenCredit,
  convertPointsToTokens,
  createTaskInFirestore,
  DEFAULT_OWNER_USAGE_LIMITS,
  DEFAULT_USAGE_LIMITS,
  deleteAppFromFirestore,
  deleteTaskFromFirestore,
  deleteThreadFromFirestore,
  ensureUserProfileExists,
  equipBackgroundSkin,
  fetchArcadeMatchStatus,
  fetchBackgroundSkins,
  fetchChatWindowStatus,
  fetchFriendsState,
  fetchServerAdminAbuseStatus,
  fetchServerWalletStatus,
  startArcadeMatchAndClaimCoins,
  fetchServerWorkspaceState,
  formatResetCountdown,
  getPrimaryAuthBearerToken,
  getTodayDateKey,
  incrementUserDailyUsage,
  isAdminAbuseActiveClient,
  isOwnerAdminUser,
  isRevokedAdminUser,
  markUserMailRead,
  normalizeMediaTokenCode,
  POINTS_PER_TOKEN,
  recordChessGameResult,
  refreshLocalAccountStatus,
  resetServerUserChatWindow,
  resetUserDailyUsage,
  restoreLocalSessionOnBoot,
  signOutAccount,
  subscribeDefaultUsageLimits,
  subscribeLocalAccount,
  subscribeMediaToken,
  subscribeMyAbuseWallet,
  subscribeMyAdminGift,
  subscribeMyChessProfile,
  subscribeMyDailyUsage,
  subscribeMyUserAccess,
  subscribeMyUserCustomLimit,
  subscribeMyUserMails,
  subscribeMyVerifiedBadge,
  subscribeOwnerUsageLimits,
  subscribeUserAccountData,
  subscribeWorkspaceConfig,
  syncMyPublicFriendProfile,
  TOKEN_PACKS,
  updateTaskInFirestore,
  upsertAppInFirestore,
  upsertThreadInFirestore,
  verifyAndRedeemMediaToken,
  verifyCardCheckoutPurchase,
  type ServerWorkspaceState,
} from './services/accountService';
import { calculateNewElo } from './utils/chessEngine';
import {
  clearMediaGalleryFromDB,
  deleteMediaItemFromDB,
  loadMediaGalleryFromDB,
  saveMediaItemToDB,
} from './utils/mediaGalleryStorage';
import type {
  AbuseTokenWallet,
  AdminGift,
  ArcadeMatchStatus,
  Attachment,
  BackgroundSkin,
  BriefArtifact,
  BuildStreamState,
  BuiltApp,
  ChatCalculatorArtifact,
  ChatGameArtifact,
  ChatLinkCard,
  ChatMediaArtifact,
  ChatMessage,
  ChatTokenGateArtifact,
  ChatWebsiteArtifact,
  ChessProfile,
  DefaultUsageLimits,
  EffectiveUsageLimits,
  GeneratedMediaItem,
  GroundedSource,
  MediaAccessToken,
  OwnerUsageLimits,
  ReasoningDepth,
  ServerAdminAbuseStatus,
  SmartTask,
  TaskPriority,
  TextSummaryResult,
  Thread,
  TokenPackId,
  TokenWalletTransaction,
  UserAccessControl,
  UserAccountProfile,
  UserCustomLimit,
  UserDailyUsage,
  UserMailMessage,
  UserPreferences,
  VerifiedBadgeRecord,
  WorkspaceConfig,
  WorkspaceMode,
  WorkspaceView,
} from './types';

const STORAGE_THREADS_KEY = 'meridian_ai_threads_v1';
const STORAGE_ACTIVE_ID_KEY = 'meridian_ai_active_thread_v1';
const STORAGE_THEME_KEY = 'meridian_ai_theme_v1';
const STORAGE_TASKS_KEY = 'spark_ai_tasks_v1';
const STORAGE_APPS_KEY = 'spark_ai_apps_v1';
const STORAGE_SEEN_ANNOUNCEMENTS_KEY = 'spark_seen_chat_announcements_v1';
const STORAGE_PREFS_KEY = 'spark_user_preferences_v1';
const STORAGE_GUEST_USAGE_PREFIX = 'spark_guest_usage_';
const STORAGE_MEDIA_TOKEN_KEY = 'spark_media_token_code_v1';
const STORAGE_GUEST_CHESS_KEY = 'spark_guest_chess_profile_v1';

function formatSyncNotice(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  let detail = raw;
  try {
    const parsed = JSON.parse(raw) as { error?: string };
    if (parsed && typeof parsed.error === 'string' && parsed.error.trim()) {
      detail = parsed.error;
    }
  } catch {
    // not JSON
  }
  const lower = detail.toLowerCase();
  if (lower.includes('quota exceeded') || lower.includes('resource-exhausted')) {
    return 'Cloud sync quota reached for today. You can keep using Quora locally.';
  }
  if (lower.includes('offline') || lower.includes('network') || lower.includes('unavailable')) {
    return 'You appear to be offline. Changes are kept locally in Quora.';
  }
  if (lower.includes('permission') || lower.includes('insufficient')) {
    return 'Cloud sync is temporarily unavailable for this account. You can keep using Quora locally.';
  }
  return 'Could not sync one change to the cloud. You can keep using Quora locally.';
}

function loadGuestChessProfile(): ChessProfile {
  try {
    const raw = localStorage.getItem(STORAGE_GUEST_CHESS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ChessProfile>;
      return {
        uid: 'guest',
        displayName:
          typeof parsed.displayName === 'string' && parsed.displayName.trim()
            ? parsed.displayName.trim()
            : 'Guest Player',
        elo: Math.max(100, Math.min(4000, Math.round(Number(parsed.elo ?? 1200)))),
        wins: Math.max(0, Math.round(Number(parsed.wins ?? 0))),
        losses: Math.max(0, Math.round(Number(parsed.losses ?? 0))),
        draws: Math.max(0, Math.round(Number(parsed.draws ?? 0))),
        gamesPlayed: Math.max(0, Math.round(Number(parsed.gamesPlayed ?? 0))),
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    uid: 'guest',
    displayName: 'Guest Player',
    elo: 1200,
    wins: 0,
    losses: 0,
    draws: 0,
    gamesPlayed: 0,
  };
}

function loadGuestDailyUsage(dateKey: string): UserDailyUsage {
  try {
    const raw = localStorage.getItem(`${STORAGE_GUEST_USAGE_PREFIX}${dateKey}`);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<UserDailyUsage>;
      return {
        dateKey,
        ownerId: 'guest',
        photosUsed: Math.max(0, Math.round(Number(parsed.photosUsed ?? 0))),
        videosUsed: Math.max(0, Math.round(Number(parsed.videosUsed ?? 0))),
        chatsUsed: Math.max(0, Math.round(Number(parsed.chatsUsed ?? 0))),
      };
    }
  } catch {
    // ignore storage errors
  }
  return { dateKey, ownerId: 'guest', photosUsed: 0, videosUsed: 0, chatsUsed: 0 };
}

function saveGuestDailyUsage(usage: UserDailyUsage): void {
  try {
    localStorage.setItem(
      `${STORAGE_GUEST_USAGE_PREFIX}${usage.dateKey}`,
      JSON.stringify(usage)
    );
  } catch {
    // ignore storage errors
  }
}

interface LocalChatWindowState {
  chatsUsed: number;
  bonusChatLimit: number;
  windowStartedAtMs: number;
  resetAtMs: number;
}

const EMPTY_CHAT_WINDOW: LocalChatWindowState = {
  chatsUsed: 0,
  bonusChatLimit: 0,
  windowStartedAtMs: 0,
  resetAtMs: 0,
};

function chatWindowStorageKey(uid: string | null | undefined): string {
  return `spark_chat_window_${uid || 'guest'}`;
}

function loadLocalChatWindow(uid: string | null | undefined): LocalChatWindowState {
  try {
    const raw = localStorage.getItem(chatWindowStorageKey(uid));
    if (!raw) return EMPTY_CHAT_WINDOW;
    const parsed = JSON.parse(raw) as Partial<LocalChatWindowState>;
    const bonusChatLimit = Math.max(0, Math.round(Number(parsed.bonusChatLimit ?? 0)));
    const resetAtMs = Math.max(0, Math.round(Number(parsed.resetAtMs ?? 0)));
    if (resetAtMs > 0 && Date.now() >= resetAtMs) {
      return {
        ...EMPTY_CHAT_WINDOW,
        bonusChatLimit,
      };
    }
    return {
      chatsUsed: Math.max(0, Math.round(Number(parsed.chatsUsed ?? 0))),
      bonusChatLimit,
      windowStartedAtMs: Math.max(0, Math.round(Number(parsed.windowStartedAtMs ?? 0))),
      resetAtMs,
    };
  } catch {
    return EMPTY_CHAT_WINDOW;
  }
}

function saveLocalChatWindow(
  uid: string | null | undefined,
  state: LocalChatWindowState
): void {
  try {
    const key = chatWindowStorageKey(uid);
    if (state.chatsUsed <= 0 && state.resetAtMs <= 0 && state.bonusChatLimit <= 0) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(state));
    }
  } catch {
    // ignore storage errors
  }
}

const DEFAULT_PREFERENCES: UserPreferences = {
  defaultDepth: 'fast',
  autoScroll: true,
  customInstructionsEnabled: false,
  aboutUser: '',
  responseStyle: '',
  responseLanguage: 'auto',
};

function loadInitialPreferences(): UserPreferences {
  try {
    const raw = localStorage.getItem(STORAGE_PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<UserPreferences>;
      return {
        defaultDepth:
          parsed.defaultDepth === 'balanced' || parsed.defaultDepth === 'deep'
            ? parsed.defaultDepth
            : 'fast',
        autoScroll: parsed.autoScroll !== false,
        customInstructionsEnabled: Boolean(parsed.customInstructionsEnabled),
        aboutUser: typeof parsed.aboutUser === 'string' ? parsed.aboutUser : '',
        responseStyle:
          typeof parsed.responseStyle === 'string' ? parsed.responseStyle : '',
        responseLanguage:
          typeof parsed.responseLanguage === 'string' &&
          parsed.responseLanguage.trim().length > 0
            ? parsed.responseLanguage.trim()
            : 'auto',
      };
    }
  } catch {
    // ignore storage read errors
  }
  return DEFAULT_PREFERENCES;
}

const DEPTH_OPTIONS: Array<{ id: ReasoningDepth; label: string }> = [
  { id: 'fast', label: 'Fast' },
  { id: 'balanced', label: 'Balanced' },
  { id: 'deep', label: 'Deep' },
];

function inferChatThinkingPreset(
  prompt: string,
  mode: WorkspaceMode,
  attachments?: Attachment[]
): ThinkingPreset {
  const clean = prompt.trim().toLowerCase();
  if (/(https?:\/\/|www\.|youtu\.be\/|fb\.watch\/)/i.test(clean)) {
    return 'inspect';
  }
  if (
    /\b(generate|create|make|draw|paint|render|animate|show)\b.*\b(photo|image|picture|wallpaper|portrait|poster|art|illustration|video|clip|animation)\b|\b(ai\s+(photo|image|video)|text\s+to\s+(image|video))\b/i.test(
      clean
    )
  ) {
    return 'media';
  }
  if (
    /\b(calculator|calculate|calc|compute|evaluate|solve\s+equation)\b|^\s*[-+(]*\d[\d\s.,()+\-*/^×÷%√πe!]+$/i.test(
      clean
    )
  ) {
    return 'calculator';
  }
  if (/\b(video|videos|reel|reels|short|shorts|watch|clip|clips)\b/i.test(clean)) {
    return 'video';
  }
  if (
    /\b(link|links|url|website|site|official|app)\b/i.test(clean) ||
    /\b(give|send|open|show|share|find)\b.*\b(youtube|facebook|instagram|tiktok|whatsapp|telegram|snapchat|messenger|spotify|netflix|twitter|reddit|discord|linkedin|github|wikipedia|gmail|maps|drive|canva|amazon|zoom|pinterest|twitch|vimeo|dailymotion|capcut|threads|google)\b/i.test(
      clean
    )
  ) {
    return 'links';
  }
  if (mode === 'research' || /\b(search|find|latest|news|who|when|where|look up)\b/i.test(clean)) {
    return 'search';
  }
  if (mode === 'analysis' || (attachments && attachments.length > 0)) {
    return 'analysis';
  }
  return 'chat';
}

const COMPOSER_LANGUAGE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'auto', label: 'Auto (Match prompt)' },
  { value: 'English', label: 'English' },
  { value: 'Nepali', label: 'Nepali (नेपाली)' },
  { value: 'Hindi', label: 'Hindi (हिन्दी)' },
  { value: 'Spanish', label: 'Spanish (Español)' },
  { value: 'French', label: 'French (Français)' },
  { value: 'German', label: 'German (Deutsch)' },
  { value: 'Arabic', label: 'Arabic (العربية)' },
  { value: 'Japanese', label: 'Japanese (日本語)' },
  { value: 'Korean', label: 'Korean (한국어)' },
  { value: 'Chinese', label: 'Chinese (中文)' },
  { value: 'Portuguese', label: 'Portuguese (Português)' },
];

const STARTER_PROMPTS: Array<{
  title: string;
  prompt?: string;
  action?: 'calculator_box';
}> = [
  {
    title: 'Explain a Topic',
    prompt: 'Explain how a solar eclipse works step by step',
  },
  {
    title: '10s AI Video (Google)',
    prompt: 'Generate a 10 second AI video of Northern Lights over Tromso Norway',
  },
  {
    title: 'Casio Scientific Calculator',
    action: 'calculator_box',
  },
  {
    title: 'Build a Website',
    prompt: 'Give me an interactive website for a modern specialty coffee shop',
  },
  {
    title: 'Play Games (Chess & Ludo)',
    prompt: 'Do you have some games like Chess and Ludo?',
  },
];

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function createEmptyThread(
  mode: WorkspaceMode = 'assistant',
  reasoningDepth: ReasoningDepth = 'fast'
): Thread {
  const now = Date.now();
  return {
    id: createId(),
    title: 'Untitled Thread',
    mode,
    reasoningDepth,
    messages: [],
    pinnedExcerpts: [],
    createdAt: now,
    updatedAt: now,
  };
}

function deriveTitleFromPrompt(text: string, attachments?: Attachment[]): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (cleaned) {
    return cleaned.length > 46 ? `${cleaned.slice(0, 46).trimEnd()}...` : cleaned;
  }
  if (attachments && attachments.length > 0) {
    return `Analysis: ${attachments[0].name}`;
  }
  return 'Untitled Thread';
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isTextFile(file: File): boolean {
  if (file.type.startsWith('text/')) return true;
  if (
    [
      'application/json',
      'application/javascript',
      'application/typescript',
      'application/xml',
    ].includes(file.type)
  ) {
    return true;
  }
  return /\.(txt|md|markdown|csv|tsv|json|ts|tsx|js|jsx|py|rb|go|rs|java|sql|yaml|yml|toml|html|css|svg)$/i.test(
    file.name
  );
}

async function readFileAsAttachment(file: File): Promise<Attachment> {
  if (file.size > 10 * 1024 * 1024) {
    throw new Error(`${file.name} exceeds the 10 MB attachment limit.`);
  }

  if (isTextFile(file)) {
    const text = await file.text();
    return {
      id: createId(),
      name: file.name,
      mimeType: file.type || 'text/plain',
      size: file.size,
      kind: 'text',
      data: text.slice(0, 180000),
    };
  }

  const isImage = file.type.startsWith('image/');
  const isPdf = file.type === 'application/pdf';
  if (!isImage && !isPdf) {
    throw new Error(
      `Unsupported file type (${file.type || file.name}). Upload images, PDFs, or text/code files.`
    );
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.readAsDataURL(file);
  });

  const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
  return {
    id: createId(),
    name: file.name,
    mimeType: file.type,
    size: file.size,
    kind: isImage ? 'image' : 'document',
    data: base64,
    previewUrl: isImage ? dataUrl : undefined,
  };
}

function loadInitialThreads(): Thread[] {
  try {
    const raw = localStorage.getItem(STORAGE_THREADS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Thread[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return [createEmptyThread()];
}

function loadInitialTasks(): SmartTask[] {
  try {
    const raw = localStorage.getItem(STORAGE_TASKS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SmartTask[];
      if (Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return [];
}

function loadInitialApps(): BuiltApp[] {
  try {
    const raw = localStorage.getItem(STORAGE_APPS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as BuiltApp[];
      if (Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return [];
}

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark' | 'galaxy'>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_THEME_KEY);
      if (saved === 'dark' || saved === 'light' || saved === 'galaxy') return saved;
    } catch {
      // ignore
    }
    return 'light';
  });

  const [threads, setThreads] = useState<Thread[]>(loadInitialThreads);
  const [tasks, setTasks] = useState<SmartTask[]>(loadInitialTasks);
  const [apps, setApps] = useState<BuiltApp[]>(loadInitialApps);
  const [activeAppId, setActiveAppId] = useState<string | null>(null);
  const [selectedArcadeGameId, setSelectedArcadeGameId] = useState<string | null>(null);
  const [arcadeMatchStatus, setArcadeMatchStatus] = useState<ArcadeMatchStatus | null>(null);
  const [isBuildingApp, setIsBuildingApp] = useState(false);
  const [buildStreamState, setBuildStreamState] =
    useState<BuildStreamState | null>(null);
  const [buildAppError, setBuildAppError] = useState<string | null>(null);
  const [activeThreadId, setActiveThreadId] = useState<string>(() => {
    try {
      const savedId = localStorage.getItem(STORAGE_ACTIVE_ID_KEY);
      if (savedId) return savedId;
    } catch {
      // ignore
    }
    return '';
  });

  const [input, setInput] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState<Attachment[]>([]);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingThreadId, setStreamingThreadId] = useState<string | null>(null);
  const [analyzedMsgId, setAnalyzedMsgId] = useState<string | null>(null);
  const [revealedMsgIds, setRevealedMsgIds] = useState<Record<string, boolean>>({});

  const waitAnalyzedBeat = useCallback(
    async (msgId: string, signal?: AbortSignal) => {
      if (signal?.aborted) return;
      setAnalyzedMsgId(msgId);
      try {
        await new Promise<void>((resolve, reject) => {
          const timer = window.setTimeout(() => {
            signal?.removeEventListener('abort', onAbort);
            resolve();
          }, 1000);
          const onAbort = () => {
            window.clearTimeout(timer);
            reject(new DOMException('Aborted', 'AbortError'));
          };
          if (signal) {
            signal.addEventListener('abort', onAbort, { once: true });
          }
        });
      } finally {
        setAnalyzedMsgId((prev) => (prev === msgId ? null : prev));
      }
      if (!signal?.aborted) {
        setRevealedMsgIds((prev) => ({ ...prev, [msgId]: true }));
      }
    },
    []
  );

  const [authUser, setAuthUser] = useState<User | null>(null);
  const [firebaseAuthReady, setFirebaseAuthReady] = useState(false);
  const [localSessionBootReady, setLocalSessionBootReady] = useState(false);
  const authReady = firebaseAuthReady && localSessionBootReady;
  const [accountProfile, setAccountProfile] =
    useState<UserAccountProfile | null>(null);
  const [localAccountProfile, setLocalAccountProfile] =
    useState<UserAccountProfile | null>(null);
  const [localOfflineStatus, setLocalOfflineStatus] = useState<{
    forceOffline: boolean;
    reason?: string;
  } | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTab>('general');
  const openSettingsToTab = useCallback((tab: SettingsTab = 'general') => {
    setSettingsInitialTab(tab);
    setSettingsModalOpen(true);
  }, []);
  const [preferences, setPreferences] = useState<UserPreferences>(
    loadInitialPreferences
  );
  const [composerMenuOpen, setComposerMenuOpen] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const reportSyncError = useCallback((err: unknown) => {
    console.warn('Quora cloud sync warning:', err);
    setSyncNotice(formatSyncNotice(err));
  }, []);

  const [workspaceView, setWorkspaceView] = useState<WorkspaceView>('chat');
  const [personaId, setPersonaId] = useState<AiPersonaId>(() => loadSavedPersonaId());
  const [personaMenuOpen, setPersonaMenuOpen] = useState(false);
  const personaMenuWrapRef = useRef<HTMLDivElement | null>(null);
  const activePersona = useMemo(() => getPersonaById(personaId), [personaId]);

  useEffect(() => {
    if (!personaMenuOpen) return;
    const onMouseDown = (event: MouseEvent) => {
      if (
        personaMenuWrapRef.current &&
        !personaMenuWrapRef.current.contains(event.target as Node)
      ) {
        setPersonaMenuOpen(false);
      }
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setPersonaMenuOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [personaMenuOpen]);

  const handleSelectPersona = useCallback((nextId: AiPersonaId) => {
    setPersonaId(nextId);
    savePersonaId(nextId);
    setPersonaMenuOpen(false);
  }, []);

  const PERSONA_ICON_MAP: Record<AiPersonaId, typeof Bot> = {
    general: Bot,
    coding: Code2,
    writer: Feather,
    companion: Heart,
    tutor: BookOpen,
    researcher: Compass,
  };
  const ActivePersonaIcon = PERSONA_ICON_MAP[activePersona.id];

  const [mediaItems, setMediaItems] = useState<GeneratedMediaItem[]>([]);
  const [firestoreWorkspaceConfig, setFirestoreWorkspaceConfig] =
    useState<WorkspaceConfig | null>(null);
  const [serverWorkspaceState, setServerWorkspaceState] =
    useState<ServerWorkspaceState | null>(null);
  const [myAdminGift, setMyAdminGift] = useState<AdminGift | null>(null);
  const [defaultLimits, setDefaultLimits] =
    useState<DefaultUsageLimits>(DEFAULT_USAGE_LIMITS);
  const [ownerLimits, setOwnerLimits] = useState<OwnerUsageLimits>(
    DEFAULT_OWNER_USAGE_LIMITS
  );
  const [myCustomLimit, setMyCustomLimit] = useState<UserCustomLimit | null>(null);
  const [todayKey] = useState<string>(() => getTodayDateKey());
  const [cloudDailyUsage, setCloudDailyUsage] = useState<UserDailyUsage>(() => ({
    dateKey: getTodayDateKey(),
    ownerId: '',
    photosUsed: 0,
    videosUsed: 0,
    chatsUsed: 0,
  }));
  const [guestDailyUsage, setGuestDailyUsage] = useState<UserDailyUsage>(() =>
    loadGuestDailyUsage(getTodayDateKey())
  );
  const [chatWindow, setChatWindow] = useState<LocalChatWindowState>(() =>
    loadLocalChatWindow(null)
  );
  const [chatClockMs, setChatClockMs] = useState<number>(() => Date.now());
  const chatServerOffsetMsRef = useRef<number>(0);
  const [cloudThreadsReady, setCloudThreadsReady] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [briefPanelOpen, setBriefPanelOpen] = useState(false);
  const [isSynthesizing, setIsSynthesizing] = useState(false);
  const [synthesizeError, setSynthesizeError] = useState<string | null>(null);
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [editingUserMsgId, setEditingUserMsgId] = useState<string | null>(null);
  const [editingUserText, setEditingUserText] = useState('');
  useEffect(() => {
    setEditingUserMsgId(null);
    setEditingUserText('');
  }, [activeThreadId]);
  const [activeMediaTokenCode, setActiveMediaTokenCode] = useState<string>(() => {
    try {
      return normalizeMediaTokenCode(localStorage.getItem(STORAGE_MEDIA_TOKEN_KEY) || '');
    } catch {
      return '';
    }
  });
  const [activeMediaToken, setActiveMediaToken] = useState<MediaAccessToken | null>(null);
  const mediaTokenCodeRef = useRef<string>(activeMediaTokenCode);
  useEffect(() => {
    mediaTokenCodeRef.current = activeMediaTokenCode;
  }, [activeMediaTokenCode]);

  const [myUserAccess, setMyUserAccess] = useState<UserAccessControl | null>(null);
  const [abuseWallet, setAbuseWallet] = useState<AbuseTokenWallet | null>(null);
  const [serverAdminAbuse, setServerAdminAbuse] =
    useState<ServerAdminAbuseStatus | null>(null);
  const [abuseClockMs, setAbuseClockMs] = useState(() => Date.now());
  const [guestAbuseTokens, setGuestAbuseTokens] = useState(0);
  const [guestAbusePoints, setGuestAbusePoints] = useState(0);
  const [serverPaidTokens, setServerPaidTokens] = useState(0);
  const [debitedFirestoreTokens, setDebitedFirestoreTokens] = useState(0);
  const [sparkUpgraded, setSparkUpgraded] = useState(false);
  const [backgroundSkins, setBackgroundSkins] = useState<BackgroundSkin[]>([]);
  const [equippedSkin, setEquippedSkin] = useState<BackgroundSkin | null>(null);
  const [activeSkinMultiplier, setActiveSkinMultiplier] = useState(1);
  const [friendsUnreadCount, setFriendsUnreadCount] = useState(0);
  const [pendingAddFriendTarget, setPendingAddFriendTarget] = useState<string | null>(null);
  const [friendsWsConnected, setFriendsWsConnected] = useState(false);
  const [lastFriendSocketSignal, setLastFriendSocketSignal] =
    useState<FriendsSocketSignal | null>(null);
  const friendsWsRef = useRef<WebSocket | null>(null);
  const workspaceViewRef = useRef<WorkspaceView>(workspaceView);
  useEffect(() => {
    workspaceViewRef.current = workspaceView;
  }, [workspaceView]);
  const [walletTransactions, setWalletTransactions] = useState<TokenWalletTransaction[]>([]);
  const [cloudChessProfile, setCloudChessProfile] =
    useState<ChessProfile | null>(null);
  const [guestChessProfile, setGuestChessProfile] = useState<ChessProfile>(
    loadGuestChessProfile
  );
  const [myVerifiedBadge, setMyVerifiedBadge] =
    useState<VerifiedBadgeRecord | null>(null);
  const [userMails, setUserMails] = useState<UserMailMessage[]>([]);
  const claimedAbuseAttemptRef = useRef<Set<string>>(new Set());
  const wasAbuseCountdownActiveRef = useRef(false);

  const isRevokedIdentity = useMemo(
    () => isRevokedAdminUser(authUser, localAccountProfile),
    [authUser, localAccountProfile]
  );

  const workspaceConfig = useMemo<WorkspaceConfig | null>(() => {
    const fbCfg = firestoreWorkspaceConfig;
    const srvCfg = serverWorkspaceState?.workspaceConfig ?? null;
    if (srvCfg && fbCfg) {
      return (srvCfg.updatedAt ?? 0) >= (fbCfg.updatedAt ?? 0) ? srvCfg : fbCfg;
    }
    return srvCfg ?? fbCfg ?? null;
  }, [firestoreWorkspaceConfig, serverWorkspaceState?.workspaceConfig]);

  const effectiveDefaultLimits = useMemo<DefaultUsageLimits>(() => {
    const srvDef = serverWorkspaceState?.defaultLimits;
    if (srvDef && (srvDef.updatedAt ?? 0) >= (defaultLimits.updatedAt ?? 0)) {
      return srvDef;
    }
    return defaultLimits;
  }, [defaultLimits, serverWorkspaceState?.defaultLimits]);

  const effectiveOwnerLimits = useMemo<OwnerUsageLimits>(() => {
    const srvOwner = serverWorkspaceState?.ownerLimits;
    if (srvOwner && (srvOwner.updatedAt ?? 0) >= (ownerLimits.updatedAt ?? 0)) {
      return srvOwner;
    }
    return ownerLimits;
  }, [ownerLimits, serverWorkspaceState?.ownerLimits]);

  const effectiveMyCustomLimit = myCustomLimit ?? serverWorkspaceState?.myCustomLimit ?? null;

  const isOwnerAdmin = useMemo(
    () =>
      Boolean(
        authReady &&
          !isRevokedIdentity &&
          (isOwnerAdminUser(authUser, localAccountProfile) ||
            serverWorkspaceState?.isOwner)
      ),
    [
      authReady,
      isRevokedIdentity,
      authUser,
      localAccountProfile,
      serverWorkspaceState?.isOwner,
    ]
  );

  const isGiftedAdmin = useMemo(
    () =>
      Boolean(
        authReady &&
          !isRevokedIdentity &&
          !isOwnerAdmin &&
          (myAdminGift ||
            serverWorkspaceState?.myAdminGift ||
            serverWorkspaceState?.isGiftedAdmin)
      ),
    [authReady, isRevokedIdentity, isOwnerAdmin, myAdminGift, serverWorkspaceState]
  );

  const hasAdminAccess = isOwnerAdmin || isGiftedAdmin;
  const adminPassExpiresAtMs =
    !isOwnerAdmin &&
    serverWorkspaceState?.adminPassExpiresAtMs &&
    serverWorkspaceState.adminPassExpiresAtMs > Date.now()
      ? serverWorkspaceState.adminPassExpiresAtMs
      : null;
  const allFeaturesUnlocked =
    isOwnerAdmin || Boolean(serverWorkspaceState?.allFeaturesUnlocked);
  const featureUnlockConfigured =
    serverWorkspaceState?.featureUnlockConfigured ?? true;
  const adminPassCostTokens =
    serverWorkspaceState?.adminPassCostTokens ?? 5000;

  const effectiveMyUserAccess = isOwnerAdmin
    ? null
    : myUserAccess ?? serverWorkspaceState?.myUserAccess ?? null;

  const effectiveVerifiedBadge = useMemo<VerifiedBadgeRecord | null>(() => {
    const candidate = myVerifiedBadge ?? serverWorkspaceState?.verifiedBadge ?? null;
    if (isRevokedIdentity && candidate?.label === 'Verified Owner') {
      return null;
    }
    return candidate;
  }, [myVerifiedBadge, serverWorkspaceState?.verifiedBadge, isRevokedIdentity]);

  const adminAbuseInfo = useMemo(
    () => isAdminAbuseActiveClient(workspaceConfig, serverAdminAbuse, abuseClockMs),
    [workspaceConfig, serverAdminAbuse, abuseClockMs]
  );

  const isPurpleGalaxy = adminAbuseInfo.active || theme === 'galaxy';

  const effectiveAccountProfile =
    localAccountProfile ?? (authUser ? accountProfile : null);

  const effectiveIdentityUid = localAccountProfile?.uid || authUser?.uid || null;
  const unreadMailCount = useMemo(
    () => userMails.filter((m) => !m.read).length,
    [userMails]
  );

  const effectiveAbuseTokens =
    Math.max(
      0,
      authUser
        ? (abuseWallet?.tokensBalance ?? 0) - debitedFirestoreTokens
        : guestAbuseTokens
    ) + serverPaidTokens;

  const effectiveAbusePoints = authUser
    ? (abuseWallet?.pointsBalance ?? 0) + guestAbusePoints
    : guestAbusePoints;

  const boostActiveUntilOk = Boolean(
    serverAdminAbuse?.earningsBoost?.enabled &&
      (serverAdminAbuse.earningsBoost.unlimited ||
        (serverAdminAbuse.earningsBoost.expiresAtMs || 0) > abuseClockMs)
  );

  const effectiveActiveMultiplier = useMemo(() => {
    const skinMult = equippedSkin ? equippedSkin.multiplier : 1;
    const boostMult = boostActiveUntilOk
      ? serverAdminAbuse?.earningsBoost?.multiplier ?? 1
      : 1;
    const combined = Number((skinMult * boostMult).toFixed(4));
    if (!Number.isFinite(combined) || combined <= 0) return activeSkinMultiplier || 1;
    return Math.max(0.1, Math.min(1000, combined));
  }, [
    equippedSkin,
    boostActiveUntilOk,
    serverAdminAbuse?.earningsBoost?.multiplier,
    activeSkinMultiplier,
  ]);

  const abuseCanClaim = useMemo(() => {
    if (!adminAbuseInfo.active || !adminAbuseInfo.eventId) return false;
    if (serverAdminAbuse?.guestClaimed) return false;
    const key = `${effectiveIdentityUid || 'guest'}:${adminAbuseInfo.eventId}`;
    return !claimedAbuseAttemptRef.current.has(key);
  }, [
    adminAbuseInfo.active,
    adminAbuseInfo.eventId,
    serverAdminAbuse?.guestClaimed,
    effectiveIdentityUid,
  ]);

  const effectiveChessProfile: ChessProfile = useMemo(() => {
    if (authUser && cloudChessProfile) {
      return {
        ...cloudChessProfile,
        displayName:
          effectiveAccountProfile?.displayName ||
          cloudChessProfile.displayName ||
          'Player',
      };
    }
    return {
      ...guestChessProfile,
      displayName:
        effectiveAccountProfile?.displayName ||
        guestChessProfile.displayName ||
        'Player',
    };
  }, [
    authUser,
    cloudChessProfile,
    effectiveAccountProfile?.displayName,
    guestChessProfile,
  ]);

  const syncChatWindowFromServer = useCallback(async () => {
    const status = await fetchChatWindowStatus();
    if (!status) return;
    if (effectiveIdentityUid && status.authenticated === false) {
      return;
    }
    chatServerOffsetMsRef.current = status.serverNowMs - Date.now();
    const bonus = Math.max(0, Math.round(Number(status.bonusChatLimit ?? 0)));
    setChatWindow((prev) => {
      const nextBonus = Math.max(bonus, 0);
      const next: LocalChatWindowState =
        status.resetAtMs > 0 && status.serverNowMs < status.resetAtMs
          ? {
              chatsUsed: status.chatsUsed,
              bonusChatLimit: nextBonus,
              windowStartedAtMs: status.windowStartedAtMs,
              resetAtMs: status.resetAtMs,
            }
          : {
              ...EMPTY_CHAT_WINDOW,
              bonusChatLimit: nextBonus,
            };
      saveLocalChatWindow(effectiveIdentityUid, next);
      return next;
    });
    setChatClockMs(Date.now() + chatServerOffsetMsRef.current);
  }, [effectiveIdentityUid]);

  useEffect(() => {
    if (!authReady) return;
    setChatWindow(loadLocalChatWindow(effectiveIdentityUid));
    void syncChatWindowFromServer();
    const handleFocus = () => {
      void syncChatWindowFromServer();
    };
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [authReady, effectiveIdentityUid, syncChatWindowFromServer]);

  useEffect(() => {
    if (chatWindow.resetAtMs <= 0) return;
    const tick = () => {
      const serverNow = Date.now() + chatServerOffsetMsRef.current;
      setChatClockMs(serverNow);
      if (serverNow >= chatWindow.resetAtMs) {
        setChatWindow((prev) => {
          const cleared: LocalChatWindowState = {
            ...EMPTY_CHAT_WINDOW,
            bonusChatLimit: prev.bonusChatLimit,
          };
          saveLocalChatWindow(effectiveIdentityUid, cleared);
          return cleared;
        });
        void syncChatWindowFromServer();
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [chatWindow.resetAtMs, effectiveIdentityUid, syncChatWindowFromServer]);

  const activeChatWindowExpired =
    chatWindow.resetAtMs > 0 && chatClockMs >= chatWindow.resetAtMs;
  const activeChatUsed = activeChatWindowExpired ? 0 : chatWindow.chatsUsed;
  const bonusChatLimit = Math.max(
    0,
    chatWindow.bonusChatLimit || 0,
    Math.round(Number(serverWorkspaceState?.bonusChatLimit ?? 0))
  );
  const chatRemainingMs =
    !activeChatWindowExpired && chatWindow.resetAtMs > chatClockMs
      ? chatWindow.resetAtMs - chatClockMs
      : 0;

  const currentDailyUsage: UserDailyUsage = useMemo(() => {
    const base = authUser ? cloudDailyUsage : guestDailyUsage;
    return {
      ...base,
      chatsUsed: activeChatUsed,
    };
  }, [authUser, cloudDailyUsage, guestDailyUsage, activeChatUsed]);

  const baseChatLimit = useMemo(() => {
    if (isOwnerAdmin) return effectiveOwnerLimits.chatDailyLimit;
    if (effectiveMyCustomLimit) return effectiveMyCustomLimit.chatDailyLimit;
    return effectiveDefaultLimits.chatDailyLimit;
  }, [isOwnerAdmin, effectiveOwnerLimits, effectiveMyCustomLimit, effectiveDefaultLimits]);

  const effectiveLimits: EffectiveUsageLimits = useMemo(() => {
    const withBonus = (base: number) => (base === -1 ? -1 : Math.max(0, base) + bonusChatLimit);
    if (isOwnerAdmin) {
      return {
        source: 'owner',
        unlimited: effectiveOwnerLimits.unlimited,
        photoDailyLimit: effectiveOwnerLimits.photoDailyLimit,
        videoDailyLimit: effectiveOwnerLimits.videoDailyLimit,
        chatDailyLimit: withBonus(effectiveOwnerLimits.chatDailyLimit),
      };
    }
    if (effectiveMyCustomLimit) {
      return {
        source: 'custom',
        unlimited: effectiveMyCustomLimit.unlimited,
        photoDailyLimit: effectiveMyCustomLimit.photoDailyLimit,
        videoDailyLimit: effectiveMyCustomLimit.videoDailyLimit,
        chatDailyLimit: withBonus(effectiveMyCustomLimit.chatDailyLimit),
      };
    }
    const allUnlimited =
      effectiveDefaultLimits.photoDailyLimit === -1 &&
      effectiveDefaultLimits.videoDailyLimit === -1 &&
      effectiveDefaultLimits.chatDailyLimit === -1;
    return {
      source: 'default',
      unlimited: allUnlimited,
      photoDailyLimit: effectiveDefaultLimits.photoDailyLimit,
      videoDailyLimit: effectiveDefaultLimits.videoDailyLimit,
      chatDailyLimit: withBonus(effectiveDefaultLimits.chatDailyLimit),
    };
  }, [
    isOwnerAdmin,
    effectiveOwnerLimits,
    effectiveMyCustomLimit,
    effectiveDefaultLimits,
    bonusChatLimit,
  ]);

  useEffect(() => {
    if (authReady && !hasAdminAccess && workspaceView === 'admin') {
      setWorkspaceView('chat');
    }
  }, [authReady, hasAdminAccess, workspaceView]);

  const abortControllerRef = useRef<AbortController | null>(null);
  const buildAbortControllerRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const composerMenuRef = useRef<HTMLDivElement | null>(null);
  const syncedThreadIdsRef = useRef<Set<string>>(new Set());
  const syncedAppIdsRef = useRef<Set<string>>(new Set());
  const profileEnsuredUidRef = useRef<string | null>(null);
  const ensureProfilePromiseRef = useRef<Promise<unknown> | null>(null);
  const latestThreadsRef = useRef<Thread[]>(threads);
  const isStreamingRef = useRef(false);

  // Load persisted AI photo & video gallery from IndexedDB on mount
  useEffect(() => {
    let active = true;
    void loadMediaGalleryFromDB().then((saved) => {
      if (!active || saved.length === 0) return;
      setMediaItems((prev) => {
        if (prev.length === 0) return saved;
        const existingIds = new Set(prev.map((p) => p.id));
        const merged = [...prev, ...saved.filter((s) => !existingIds.has(s.id))];
        return merged.sort((a, b) => b.createdAt - a.createdAt);
      });
    });
    return () => {
      active = false;
    };
  }, []);

  const handleAddMediaItem = useCallback((item: GeneratedMediaItem) => {
    setMediaItems((prev) => [item, ...prev.filter((p) => p.id !== item.id)]);
    void saveMediaItemToDB(item);
  }, []);

  const handleRemoveMediaItem = useCallback((id: string) => {
    setMediaItems((prev) => prev.filter((item) => item.id !== id));
    void deleteMediaItemFromDB(id);
  }, []);

  const handleClearMediaGallery = useCallback(() => {
    setMediaItems([]);
    void clearMediaGalleryFromDB();
  }, []);

  useEffect(() => {
    if (!composerMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        composerMenuRef.current &&
        !composerMenuRef.current.contains(e.target as Node)
      ) {
        setComposerMenuOpen(false);
      }
    };
    const handleEsc = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setComposerMenuOpen(false);
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [composerMenuOpen]);

  useEffect(() => {
    latestThreadsRef.current = threads;
  }, [threads]);

  useEffect(() => {
    isStreamingRef.current = isStreaming;
  }, [isStreaming]);

  const refreshServerWorkspaceState = useCallback(async () => {
    const state = await fetchServerWorkspaceState();
    if (state) {
      setServerWorkspaceState(state);
    }
  }, []);

  useEffect(() => {
    const unsubConfig = subscribeWorkspaceConfig((cfg) => {
      setFirestoreWorkspaceConfig(cfg);
    });
    const unsubDefaults = subscribeDefaultUsageLimits((limits) => {
      setDefaultLimits(limits);
    });
    return () => {
      unsubConfig();
      unsubDefaults();
    };
  }, []);

  useEffect(() => {
    if (!authReady) return;
    void refreshServerWorkspaceState();
    const timer = window.setInterval(() => {
      void refreshServerWorkspaceState();
    }, 12000);
    const onFocus = () => {
      void refreshServerWorkspaceState();
    };
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [authReady, authUser?.uid, localAccountProfile?.uid, refreshServerWorkspaceState]);

  useEffect(() => {
    if (!isOwnerAdmin) {
      setOwnerLimits(DEFAULT_OWNER_USAGE_LIMITS);
      return;
    }
    return subscribeOwnerUsageLimits((limits) => {
      setOwnerLimits(limits);
    });
  }, [isOwnerAdmin]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setFirebaseAuthReady(true);
      if (!user) {
        setAccountProfile(null);
        setMyAdminGift(null);
        setMyCustomLimit(null);
        setMyUserAccess(null);
        setAbuseWallet(null);
        setCloudChessProfile(null);
        setCloudDailyUsage({
          dateKey: todayKey,
          ownerId: '',
          photosUsed: 0,
          videosUsed: 0,
          chatsUsed: 0,
        });
        setCloudThreadsReady(false);
        syncedThreadIdsRef.current.clear();
        syncedAppIdsRef.current.clear();
        profileEnsuredUidRef.current = null;
        ensureProfilePromiseRef.current = null;
        setThreads(loadInitialThreads());
        setTasks(loadInitialTasks());
        setApps(loadInitialApps());
        setActiveAppId(null);
        setSyncNotice(null);
        setWorkspaceView((prev) => (prev === 'admin' ? 'chat' : prev));
      } else {
        setCloudThreadsReady(false);
        setSyncNotice(null);
      }
    });
    return () => unsub();
  }, [todayKey]);

  useEffect(() => {
    let active = true;
    void restoreLocalSessionOnBoot().finally(() => {
      if (active) setLocalSessionBootReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const unsubLocal = subscribeLocalAccount((acc) => {
      setLocalAccountProfile(acc);
      if (!acc) {
        setLocalOfflineStatus(null);
      }
    });
    return () => unsubLocal();
  }, []);

  useEffect(() => {
    if (!localAccountProfile) {
      setLocalOfflineStatus(null);
      return;
    }
    let active = true;
    const syncLocalStatus = async () => {
      const status = await refreshLocalAccountStatus();
      if (!active) return;
      if (!status) {
        setLocalOfflineStatus(null);
      } else {
        setLocalOfflineStatus({
          forceOffline: status.forceOffline,
          reason: status.offlineReason,
        });
      }
    };
    void syncLocalStatus();
    const intervalId = window.setInterval(() => {
      void syncLocalStatus();
    }, 30000);
    const handleFocus = () => {
      void syncLocalStatus();
    };
    window.addEventListener('focus', handleFocus);
    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleFocus);
    };
  }, [authUser, localAccountProfile?.uid]);

  useEffect(() => {
    if (!authReady) return;
    const unsubBadge = subscribeMyVerifiedBadge(effectiveIdentityUid, (badge) => {
      setMyVerifiedBadge(badge);
    });
    const unsubMails = subscribeMyUserMails(effectiveIdentityUid, (mails) => {
      setUserMails(mails);
    });
    return () => {
      unsubBadge();
      unsubMails();
    };
  }, [authReady, effectiveIdentityUid]);

  const refreshPaidTokenBalance = useCallback(async () => {
    const status = await fetchServerWalletStatus();
    setServerPaidTokens(status.paidTokensBalance);
    setDebitedFirestoreTokens(status.debitedFirestoreTokens);
    setSparkUpgraded(status.sparkUpgraded);
    setActiveSkinMultiplier(status.activeMultiplier);
    setEquippedSkin(status.equippedSkin);
  }, []);

  const refreshBackgroundSkins = useCallback(async () => {
    try {
      const state = await fetchBackgroundSkins();
      setBackgroundSkins(state.skins);
      setEquippedSkin(state.equippedSkin);
      setActiveSkinMultiplier(state.activeMultiplier);
    } catch {
      // keep existing skins state on transient network failure
    }
  }, []);

  const refreshArcadeMatchStatus = useCallback(async () => {
    const status = await fetchArcadeMatchStatus();
    if (status) {
      setArcadeMatchStatus(status);
      setGuestAbusePoints(status.pointsBalance);
    }
  }, []);

  const handleStartArcadeMatch = useCallback(
    async (gameId: string, gameTitle: string) => {
      const result = await startArcadeMatchAndClaimCoins(gameId);
      if (result.status) {
        setArcadeMatchStatus(result.status);
        setGuestAbusePoints(result.status.pointsBalance);
      }
      if (result.ok && result.granted && result.coinsAdded > 0) {
        setWalletTransactions((prev) => [
          {
            id: createId(),
            kind: 'arcade_match_reward',
            summary: `Arcade Match Reward (${gameTitle})`,
            tokensDelta: 0,
            pointsDelta: result.coinsAdded,
            createdAt: Date.now(),
          },
          ...prev.slice(0, 19),
        ]);
      }
      return result;
    },
    []
  );

  useEffect(() => {
    if (!authReady) return;
    void refreshPaidTokenBalance();
    void refreshBackgroundSkins();
    void refreshArcadeMatchStatus();
  }, [
    authReady,
    effectiveIdentityUid,
    refreshPaidTokenBalance,
    refreshBackgroundSkins,
    refreshArcadeMatchStatus,
  ]);

  useEffect(() => {
    if (!authReady || !effectiveAccountProfile) return;
    void syncMyPublicFriendProfile({
      uid: effectiveAccountProfile.uid,
      displayName: effectiveAccountProfile.displayName,
      username: effectiveAccountProfile.username,
      verifiedLabel: isOwnerAdmin ? 'Verified Owner' : effectiveVerifiedBadge?.label,
    }).catch(() => undefined);
  }, [authReady, effectiveAccountProfile, isOwnerAdmin, effectiveVerifiedBadge?.label]);

  useEffect(() => {
    const url = new URL(window.location.href);
    const friendParam = url.searchParams.get('add_friend');
    if (!friendParam) return;
    url.searchParams.delete('add_friend');
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    setPendingAddFriendTarget(friendParam);
    setWorkspaceView('friends');
  }, []);

  useEffect(() => {
    if (!authReady || !effectiveIdentityUid) {
      setFriendsUnreadCount(0);
      setFriendsWsConnected(false);
      return;
    }

    let cancelled = false;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;
    let socket: WebSocket | null = null;

    void fetchFriendsState()
      .then((state) => {
        if (!cancelled) {
          setFriendsUnreadCount(state.totalUnread);
        }
      })
      .catch(() => undefined);

    const connectSocket = async () => {
      if (cancelled) return;
      const bearer = await getPrimaryAuthBearerToken();
      if (!bearer || cancelled) return;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws/friends`);
      socket = ws;
      friendsWsRef.current = ws;

      ws.addEventListener('open', () => {
        if (cancelled) {
          ws.close();
          return;
        }
        ws.send(JSON.stringify({ type: 'auth', token: bearer }));
        pingTimer = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 25000);
      });

      ws.addEventListener('message', (event) => {
        try {
          const payload = JSON.parse(String(event.data || '{}')) as {
            type?: string;
            message?: FriendsSocketSignal['message'];
            uid?: string;
            fromUid?: string;
            online?: boolean;
            isTyping?: boolean;
          };
          if (payload.type === 'auth_ok') {
            setFriendsWsConnected(true);
            return;
          }
          if (payload.type === 'friend_message' && payload.message) {
            setLastFriendSocketSignal({
              type: 'friend_message',
              message: payload.message,
            });
            if (
              workspaceViewRef.current !== 'friends' &&
              payload.message.recipientUid === effectiveIdentityUid
            ) {
              setFriendsUnreadCount((prev) => prev + 1);
            }
          } else if (payload.type === 'friend_state_changed') {
            setLastFriendSocketSignal({ type: 'friend_state_changed' });
            void fetchFriendsState()
              .then((state) => {
                if (!cancelled) {
                  setFriendsUnreadCount(state.totalUnread);
                }
              })
              .catch(() => undefined);
          } else if (payload.type === 'presence' && payload.uid) {
            setLastFriendSocketSignal({
              type: 'presence',
              uid: payload.uid,
              online: Boolean(payload.online),
            });
          } else if (payload.type === 'typing' && payload.fromUid) {
            setLastFriendSocketSignal({
              type: 'typing',
              fromUid: payload.fromUid,
              isTyping: Boolean(payload.isTyping),
            });
          }
        } catch {
          // ignore malformed WS frames
        }
      });

      ws.addEventListener('close', () => {
        if (pingTimer !== null) {
          window.clearInterval(pingTimer);
          pingTimer = null;
        }
        if (friendsWsRef.current === ws) {
          friendsWsRef.current = null;
        }
        setFriendsWsConnected(false);
        if (!cancelled) {
          reconnectTimer = window.setTimeout(() => {
            void connectSocket();
          }, 4000);
        }
      });
    };

    void connectSocket();

    return () => {
      cancelled = true;
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      if (pingTimer !== null) {
        window.clearInterval(pingTimer);
      }
      if (socket) {
        socket.close();
      }
      if (friendsWsRef.current === socket) {
        friendsWsRef.current = null;
      }
      setFriendsWsConnected(false);
    };
  }, [authReady, effectiveIdentityUid]);

  const sendFriendTypingSignal = useCallback((toUid: string, isTyping: boolean) => {
    const ws = friendsWsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'typing', toUid, isTyping }));
    }
  }, []);

  const refreshAdminAbuse = useCallback(async () => {
    const status = await fetchServerAdminAbuseStatus();
    if (status) {
      setServerAdminAbuse(status);
      if (typeof status.guestTokensBalance === 'number') {
        setGuestAbuseTokens(Math.max(0, Math.round(status.guestTokensBalance)));
      }
      if (typeof status.guestPointsBalance === 'number') {
        setGuestAbusePoints(Math.max(0, Math.round(status.guestPointsBalance)));
      }
    }
  }, []);

  useEffect(() => {
    void refreshAdminAbuse();
    const timer = window.setInterval(() => {
      void refreshAdminAbuse();
    }, 30000);
    return () => window.clearInterval(timer);
  }, [
    refreshAdminAbuse,
    authUser?.uid,
    localAccountProfile?.uid,
    workspaceConfig?.adminAbuseEnabled,
    workspaceConfig?.adminAbuseEventId,
    workspaceConfig?.adminAbuseStartedAtMs,
    workspaceConfig?.adminAbuseUntilMs,
  ]);

  const isAbuseCountdownActive =
    adminAbuseInfo.countdownRemainingMs > 0 || adminAbuseInfo.isZeroHold;
  useEffect(() => {
    if (isAbuseCountdownActive) {
      wasAbuseCountdownActiveRef.current = true;
    } else if (wasAbuseCountdownActiveRef.current) {
      wasAbuseCountdownActiveRef.current = false;
      void refreshAdminAbuse();
    }
  }, [isAbuseCountdownActive, refreshAdminAbuse]);

  useEffect(() => {
    const tickMs = isAbuseCountdownActive
      ? 30
      : adminAbuseInfo.isSaturdayNearLaunch
        ? 100
        : 1000;
    const timer = window.setInterval(() => {
      setAbuseClockMs(Date.now());
    }, tickMs);
    return () => window.clearInterval(timer);
  }, [isAbuseCountdownActive, adminAbuseInfo.isSaturdayNearLaunch]);

  useEffect(() => {
    if (!authReady || !authUser) return;
    let active = true;
    let unsubscribeData: (() => void) | null = null;
    const unsubscribeGift = subscribeMyAdminGift(authUser.uid, (gift) => {
      if (active) {
        setMyAdminGift(isRevokedAdminUser(authUser, localAccountProfile) ? null : gift);
      }
    });
    const unsubscribeCustomLimit = subscribeMyUserCustomLimit(
      authUser.uid,
      (lim) => {
        if (active) setMyCustomLimit(lim);
      }
    );
    const unsubscribeAccess = subscribeMyUserAccess(authUser.uid, (access) => {
      if (active) setMyUserAccess(access);
    });
    const unsubscribeAbuseWallet = subscribeMyAbuseWallet(
      authUser.uid,
      (wallet) => {
        if (active) setAbuseWallet(wallet);
      }
    );
    const unsubscribeChessProfile = subscribeMyChessProfile(
      authUser.uid,
      authUser.displayName || 'Player',
      (profile) => {
        if (active) setCloudChessProfile(profile);
      }
    );
    let unsubscribeDailyUsage: (() => void) | null = null;
    if (profileEnsuredUidRef.current !== authUser.uid) {
      profileEnsuredUidRef.current = null;
    }
    const profilePromise = ensureUserProfileExists(authUser);
    ensureProfilePromiseRef.current = profilePromise;

    void profilePromise
      .then((profile) => {
        if (!active) return;
        profileEnsuredUidRef.current = authUser.uid;
        setAccountProfile(profile);
        unsubscribeDailyUsage = subscribeMyDailyUsage(
          authUser.uid,
          todayKey,
          (usage) => {
            if (active) setCloudDailyUsage(usage);
          }
        );
        unsubscribeData = subscribeUserAccountData(authUser.uid, {
          onProfile: (nextProfile) => {
            if (nextProfile) {
              setAccountProfile(nextProfile);
              setSyncNotice(null);
            }
          },
          onThreads: (cloudThreads) => {
            syncedThreadIdsRef.current = new Set(cloudThreads.map((t) => t.id));
            setCloudThreadsReady(true);
            setSyncNotice(null);
            if (isStreamingRef.current) return;
            if (cloudThreads.length > 0) {
              setThreads(cloudThreads);
              setActiveThreadId((prevId) =>
                cloudThreads.some((t) => t.id === prevId)
                  ? prevId
                  : cloudThreads[0].id
              );
            } else {
              const fresh = createEmptyThread();
              setThreads([fresh]);
              setActiveThreadId(fresh.id);
            }
          },
          onTasks: (cloudTasks) => {
            setTasks(cloudTasks);
            setSyncNotice(null);
          },
          onApps: (cloudApps) => {
            syncedAppIdsRef.current = new Set(cloudApps.map((a) => a.id));
            setApps(cloudApps);
            setSyncNotice(null);
            setActiveAppId((prevId) =>
              prevId && cloudApps.some((a) => a.id === prevId) ? prevId : null
            );
          },
          onError: (err) => {
            if (active) reportSyncError(err);
          },
        });
      })
      .catch((err) => {
        if (active) {
          reportSyncError(err);
        }
      });

    return () => {
      active = false;
      unsubscribeGift();
      unsubscribeCustomLimit();
      unsubscribeAccess();
      unsubscribeAbuseWallet();
      unsubscribeChessProfile();
      unsubscribeDailyUsage?.();
      unsubscribeData?.();
    };
  }, [authReady, authUser, todayKey]);

  const handleClaimAbuseTokens = useCallback(async () => {
    if (!adminAbuseInfo.active || !adminAbuseInfo.eventId) return;
    if (authUser && !isOwnerAdmin && effectiveMyUserAccess?.forceOffline) return;
    if (!authUser && localAccountProfile && localOfflineStatus?.forceOffline) return;

    const attemptKey = `${effectiveIdentityUid || 'guest'}:${adminAbuseInfo.eventId}`;
    claimedAbuseAttemptRef.current.add(attemptKey);

    try {
      const res = await claimServerGuestAbuseTokens();
      if (res) {
        if (typeof res.tokensBalance === 'number') {
          setGuestAbuseTokens(res.tokensBalance);
        }
        if (typeof res.serverBonusPointsBalance === 'number') {
          setGuestAbusePoints(res.serverBonusPointsBalance);
        } else if (typeof res.pointsBalance === 'number') {
          setGuestAbusePoints(res.pointsBalance);
        }
        if (typeof res.paidTokensBalance === 'number') {
          setServerPaidTokens(res.paidTokensBalance);
        }
        const pointsDelta = res.pointsAdded ?? ADMIN_ABUSE_BONUS_POINTS;
        const mult = res.multiplierApplied ?? effectiveActiveMultiplier;
        setWalletTransactions((prev) => [
          {
            id: createId(),
            kind: 'admin_abuse_bonus',
            summary:
              mult !== 1
                ? `Admin Abuse Points Claim (${mult}x Multiplier)`
                : 'Admin Abuse Points Claim',
            tokensDelta: 0,
            pointsDelta,
            createdAt: Date.now(),
          },
          ...prev,
        ]);
        await refreshAdminAbuse();
      }
    } catch (err) {
      console.warn('Unable to claim Admin Abuse points:', err);
    }
  }, [
    adminAbuseInfo.active,
    adminAbuseInfo.eventId,
    authUser,
    isOwnerAdmin,
    effectiveMyUserAccess?.forceOffline,
    localAccountProfile,
    localOfflineStatus?.forceOffline,
    effectiveIdentityUid,
    effectiveActiveMultiplier,
    refreshAdminAbuse,
  ]);

  useEffect(() => {
    if (!authReady || !adminAbuseInfo.active || !adminAbuseInfo.eventId) return;
    if (authUser && !isOwnerAdmin && effectiveMyUserAccess?.forceOffline) return;
    if (!authUser && localAccountProfile && localOfflineStatus?.forceOffline) return;
    if (serverAdminAbuse?.guestClaimed) return;
    const attemptKey = `${effectiveIdentityUid || 'guest'}:${adminAbuseInfo.eventId}`;
    if (claimedAbuseAttemptRef.current.has(attemptKey)) return;

    claimedAbuseAttemptRef.current.add(attemptKey);
    void handleClaimAbuseTokens();
  }, [
    authReady,
    authUser,
    localAccountProfile,
    localOfflineStatus?.forceOffline,
    isOwnerAdmin,
    effectiveMyUserAccess?.forceOffline,
    adminAbuseInfo.active,
    adminAbuseInfo.eventId,
    serverAdminAbuse?.guestClaimed,
    effectiveIdentityUid,
    handleClaimAbuseTokens,
  ]);

  const handleAbuseCreditConsumed = useCallback(async () => {
    await refreshPaidTokenBalance();
    if (authUser?.uid) {
      const updated = await consumeAbuseWalletCredit(authUser.uid);
      if (updated) {
        setAbuseWallet(updated);
      }
    } else {
      setGuestAbuseTokens((prev) => Math.max(0, prev - 1));
      await refreshAdminAbuse();
    }
  }, [authUser, refreshAdminAbuse, refreshPaidTokenBalance]);

  const handleAbuseActivityPointsEarned = useCallback(async () => {
    let earnedPoints = ADMIN_ABUSE_BONUS_POINTS;
    let appliedMult = effectiveActiveMultiplier;

    try {
      const srvActivity = await claimServerAbuseActivityPoints();
      if (srvActivity) {
        earnedPoints = srvActivity.pointsAdded;
        appliedMult = srvActivity.multiplierApplied;
        if (typeof srvActivity.serverBonusPointsBalance === 'number') {
          setGuestAbusePoints(srvActivity.serverBonusPointsBalance);
        } else if (typeof srvActivity.pointsBalance === 'number') {
          setGuestAbusePoints(srvActivity.pointsBalance);
        }
      }
      await refreshAdminAbuse();
    } catch (err) {
      console.warn('Unable to award Admin Abuse activity points:', err);
      return;
    }

    setWalletTransactions((prev) => [
      {
        id: createId(),
        kind: 'admin_abuse_activity',
        summary:
          appliedMult !== 1
            ? `Admin Abuse AI Photo Reward (${appliedMult}x Multiplier)`
            : 'Admin Abuse AI Photo Reward',
        tokensDelta: 0,
        pointsDelta: earnedPoints,
        createdAt: Date.now(),
      },
      ...prev.slice(0, 19),
    ]);
  }, [refreshAdminAbuse, effectiveActiveMultiplier]);

  const handleVerifyCardSession = useCallback(
    async (sessionId: string) => {
      const res = await verifyCardCheckoutPurchase({
        uid: authUser?.uid ?? null,
        sessionId,
      });
      const pack = TOKEN_PACKS.find((p) => p.id === res.packId);
      setServerPaidTokens(res.paidTokensBalance);
      await refreshPaidTokenBalance();
      setWalletTransactions((prev) => [
        {
          id: createId(),
          kind: 'purchase',
          summary: `Card Purchase: +${res.tokensAdded.toLocaleString()} Tokens (${pack?.priceLabel || 'Verified'})`,
          tokensDelta: res.tokensAdded,
          pointsDelta: 0,
          priceLabel: pack?.priceLabel,
          createdAt: Date.now(),
        },
        ...prev.slice(0, 19),
      ]);
      return {
        packId: res.packId,
        tokensAdded: res.tokensAdded,
      };
    },
    [authUser?.uid, refreshPaidTokenBalance]
  );

  useEffect(() => {
    if (!authReady) return;
    const url = new URL(window.location.href);
    const returnedSessionId = url.searchParams.get('stripe_session_id');
    const canceledFlag = url.searchParams.get('stripe_canceled');
    if (!returnedSessionId && !canceledFlag) return;

    url.searchParams.delete('stripe_session_id');
    url.searchParams.delete('stripe_canceled');
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);

    if (returnedSessionId) {
      void handleVerifyCardSession(returnedSessionId)
        .then(() => {
          setSettingsInitialTab('balance');
          setSettingsModalOpen(true);
        })
        .catch(() => {
          setSettingsInitialTab('balance');
          setSettingsModalOpen(true);
        });
    }
  }, [authReady, handleVerifyCardSession]);

  const handleConvertPointsToTokens = useCallback(
    async (tokensToMint: number) => {
      const res = await convertPointsToTokens({
        uid: authUser?.uid ?? null,
        tokensToMint,
      });
      if (typeof res.paidTokensBalance === 'number') {
        setServerPaidTokens(res.paidTokensBalance);
      }
      if (res.wallet) {
        setAbuseWallet(res.wallet);
      } else {
        setGuestAbuseTokens(res.tokensBalance);
        setGuestAbusePoints(res.pointsBalance);
      }
      await Promise.all([refreshAdminAbuse(), refreshPaidTokenBalance()]);
      const pointsCost = tokensToMint * POINTS_PER_TOKEN;
      setWalletTransactions((prev) => [
        {
          id: createId(),
          kind: 'convert',
          summary: `Converted ${pointsCost.toLocaleString()} pts to ${tokensToMint} token${tokensToMint === 1 ? '' : 's'}`,
          tokensDelta: tokensToMint,
          pointsDelta: -pointsCost,
          createdAt: Date.now(),
        },
        ...prev.slice(0, 19),
      ]);
    },
    [authUser?.uid, refreshAdminAbuse, refreshPaidTokenBalance]
  );

  const handleRedeemCodeGuess = useCallback(
    async (guessCode: string) => {
      const res = await claimRedeemTokenCodeGuess({
        uid: authUser?.uid ?? null,
        code: guessCode,
      });
      if (res.wallet) {
        setAbuseWallet(res.wallet);
        await Promise.all([refreshAdminAbuse(), refreshPaidTokenBalance()]);
      } else {
        setGuestAbuseTokens(res.tokensBalance);
        setGuestAbusePoints(res.pointsBalance);
        await Promise.all([refreshAdminAbuse(), refreshPaidTokenBalance()]);
      }
      setWalletTransactions((prev) => [
        {
          id: createId(),
          kind: 'redeem_code',
          summary: `Redeemed Code (${res.label}): +${res.tokenReward}T, +${res.pointsReward.toLocaleString()} pts`,
          tokensDelta: res.tokenReward,
          pointsDelta: res.pointsReward,
          createdAt: Date.now(),
        },
        ...prev.slice(0, 19),
      ]);
      return {
        label: res.label,
        tokenReward: res.tokenReward,
        pointsReward: res.pointsReward,
      };
    },
    [authUser?.uid, refreshAdminAbuse, refreshPaidTokenBalance]
  );

  const handleBuyBackgroundSkin = useCallback(
    async (skinId: string) => {
      const res = await buyBackgroundSkin(skinId, true);
      setServerPaidTokens(res.paidTokensBalance);
      setDebitedFirestoreTokens(res.debitedFirestoreTokens);
      if (typeof res.tokensBalance === 'number' && !authUser) {
        setGuestAbuseTokens(res.tokensBalance);
      }
      setEquippedSkin(res.equippedSkin);
      setActiveSkinMultiplier(res.activeMultiplier);
      if (res.tokensSpent > 0) {
        setWalletTransactions((prev) => [
          {
            id: createId(),
            kind: 'skin_purchase',
            summary: `Background Skin (${res.skin.name} · ${res.skin.multiplier}x)`,
            tokensDelta: -res.tokensSpent,
            pointsDelta: 0,
            createdAt: Date.now(),
          },
          ...prev.slice(0, 19),
        ]);
      }
      await Promise.all([refreshBackgroundSkins(), refreshPaidTokenBalance()]);
      return {
        alreadyOwned: res.alreadyOwned,
        tokensSpent: res.tokensSpent,
        skin: res.skin,
      };
    },
    [authUser, refreshBackgroundSkins, refreshPaidTokenBalance]
  );

  const handleEquipBackgroundSkin = useCallback(
    async (skinId: string | null) => {
      const res = await equipBackgroundSkin(skinId);
      setEquippedSkin(res.equippedSkin);
      setActiveSkinMultiplier(res.activeMultiplier);
      setBackgroundSkins((prev) =>
        prev.map((s) => ({ ...s, equippedByMe: res.equippedSkinId === s.id }))
      );
      await refreshBackgroundSkins();
    },
    [refreshBackgroundSkins]
  );

  const handleBuyAdminPass = useCallback(async () => {
    const res = await buyAdminDayPass();
    setServerPaidTokens(res.paidTokensBalance);
    setDebitedFirestoreTokens(res.debitedFirestoreTokens);
    if (typeof res.tokensBalance === 'number' && !authUser) {
      setGuestAbuseTokens(res.tokensBalance);
    }
    setWalletTransactions((prev) => [
      {
        id: createId(),
        kind: 'admin_pass',
        summary: '1-Day Admin Panel Pass (24 hours)',
        tokensDelta: -res.tokensSpent,
        pointsDelta: 0,
        createdAt: Date.now(),
      },
      ...prev.slice(0, 19),
    ]);
    await Promise.all([refreshServerWorkspaceState(), refreshPaidTokenBalance()]);
  }, [authUser, refreshPaidTokenBalance, refreshServerWorkspaceState]);

  const handleBuyChatLimitPack = useCallback(
    async (packId: ChatLimitPack['id']) => {
      const res = await buyChatLimitPack(packId);
      setServerPaidTokens(res.paidTokensBalance);
      setDebitedFirestoreTokens(res.debitedFirestoreTokens);
      if (typeof res.tokensBalance === 'number' && !authUser) {
        setGuestAbuseTokens(res.tokensBalance);
      }
      setChatWindow((prev) => {
        const next: LocalChatWindowState = {
          ...prev,
          bonusChatLimit: res.bonusChatLimit,
        };
        saveLocalChatWindow(effectiveIdentityUid, next);
        return next;
      });
      setServerWorkspaceState((prev) =>
        prev ? { ...prev, bonusChatLimit: res.bonusChatLimit } : prev
      );
      setWalletTransactions((prev) => [
        {
          id: createId(),
          kind: 'chat_limit_purchase',
          summary: `Extra Chat Limit (+${res.chatsAdded.toLocaleString()} chats / 12h)`,
          tokensDelta: -res.tokensSpent,
          pointsDelta: 0,
          createdAt: Date.now(),
        },
        ...prev.slice(0, 19),
      ]);
      await Promise.all([
        refreshPaidTokenBalance(),
        refreshServerWorkspaceState(),
        syncChatWindowFromServer(),
      ]);
      return {
        chatsAdded: res.chatsAdded,
        bonusChatLimit: res.bonusChatLimit,
        tokensSpent: res.tokensSpent,
      };
    },
    [
      authUser,
      effectiveIdentityUid,
      refreshPaidTokenBalance,
      refreshServerWorkspaceState,
      syncChatWindowFromServer,
    ]
  );

  const handleMarkMailRead = useCallback(
    async (mail: UserMailMessage) => {
      await markUserMailRead(mail, effectiveIdentityUid);
      setUserMails((prev) =>
        prev.map((m) => (m.id === mail.id ? { ...m, read: true } : m))
      );
    },
    [effectiveIdentityUid]
  );

  const handleRecordChessResult = useCallback(
    async (outcome: 'win' | 'loss' | 'draw', opponentElo: number) => {
      const score: 1 | 0.5 | 0 =
        outcome === 'win' ? 1 : outcome === 'draw' ? 0.5 : 0;
      const baseElo = effectiveChessProfile.elo || 1200;
      const nextElo = calculateNewElo(baseElo, opponentElo, score);

      if (authUser) {
        const updated = await recordChessGameResult({
          uid: authUser.uid,
          displayName:
            effectiveAccountProfile?.displayName ||
            authUser.displayName ||
            'Player',
          outcome,
          newElo: nextElo,
        });
        setCloudChessProfile(updated);
      } else {
        setGuestChessProfile((prev) => {
          const updated: ChessProfile = {
            ...prev,
            displayName:
              effectiveAccountProfile?.displayName ||
              prev.displayName ||
              'Guest',
            elo: nextElo,
            wins: prev.wins + (outcome === 'win' ? 1 : 0),
            losses: prev.losses + (outcome === 'loss' ? 1 : 0),
            draws: prev.draws + (outcome === 'draw' ? 1 : 0),
            gamesPlayed: prev.gamesPlayed + 1,
          };
          try {
            localStorage.setItem(STORAGE_GUEST_CHESS_KEY, JSON.stringify(updated));
          } catch {
            // ignore storage errors
          }
          return updated;
        });
      }
    },
    [authUser, effectiveAccountProfile?.displayName, effectiveChessProfile.elo]
  );

  const recordUsage = useCallback(
    (field: 'photosUsed' | 'videosUsed' | 'chatsUsed') => {
      const activeKey = getTodayDateKey();
      if (field === 'chatsUsed') {
        const serverNow = Date.now() + chatServerOffsetMsRef.current;
        setChatWindow((prev) => {
          const expired =
            prev.resetAtMs <= 0 || serverNow >= prev.resetAtMs;
          const next: LocalChatWindowState = expired
            ? {
                chatsUsed: 1,
                bonusChatLimit: prev.bonusChatLimit,
                windowStartedAtMs: serverNow,
                resetAtMs: serverNow + CHAT_RESET_INTERVAL_MS,
              }
            : {
                chatsUsed: prev.chatsUsed + 1,
                bonusChatLimit: prev.bonusChatLimit,
                windowStartedAtMs: prev.windowStartedAtMs || serverNow,
                resetAtMs: prev.resetAtMs,
              };
          saveLocalChatWindow(effectiveIdentityUid, next);
          return next;
        });
        setChatClockMs(serverNow);
        void consumeChatWindowSlot().then((status) => {
          if (!status) return;
          chatServerOffsetMsRef.current = status.serverNowMs - Date.now();
          const bonus = Math.max(0, Math.round(Number(status.bonusChatLimit ?? 0)));
          const reconciled: LocalChatWindowState =
            status.resetAtMs > 0 && status.serverNowMs < status.resetAtMs
              ? {
                  chatsUsed: status.chatsUsed,
                  bonusChatLimit: bonus,
                  windowStartedAtMs: status.windowStartedAtMs,
                  resetAtMs: status.resetAtMs,
                }
              : {
                  ...EMPTY_CHAT_WINDOW,
                  bonusChatLimit: bonus,
                };
          setChatWindow(reconciled);
          saveLocalChatWindow(effectiveIdentityUid, reconciled);
          setChatClockMs(Date.now() + chatServerOffsetMsRef.current);
        });
      }
      if (authUser) {
        setCloudDailyUsage((prev) => ({
          ...prev,
          dateKey: activeKey,
          ownerId: authUser.uid,
          [field]: prev[field] + 1,
        }));
        void incrementUserDailyUsage(authUser.uid, field, activeKey).catch((err) =>
          console.warn('Usage sync skipped:', err)
        );
      } else {
        setGuestDailyUsage((prev) => {
          const base =
            prev.dateKey === activeKey
              ? prev
              : {
                  dateKey: activeKey,
                  ownerId: 'guest',
                  photosUsed: 0,
                  videosUsed: 0,
                  chatsUsed: 0,
                };
          const next: UserDailyUsage = {
            ...base,
            [field]: base[field] + 1,
          };
          saveGuestDailyUsage(next);
          return next;
        });
      }
    },
    [authUser, effectiveIdentityUid]
  );

  const getQuotaBlockReason = useCallback(
    (kind: 'chat' | 'photo' | 'video'): string | null => {
      if (kind === 'photo' && adminAbuseInfo.active) return null;
      if (effectiveLimits.unlimited) return null;
      const limit =
        kind === 'photo'
          ? effectiveLimits.photoDailyLimit
          : kind === 'video'
            ? effectiveLimits.videoDailyLimit
            : effectiveLimits.chatDailyLimit;
      if (limit === -1) return null;
      const used =
        kind === 'photo'
          ? currentDailyUsage.photosUsed
          : kind === 'video'
            ? currentDailyUsage.videosUsed
            : currentDailyUsage.chatsUsed;
      const label =
        kind === 'photo' ? 'AI photo' : kind === 'video' ? 'AI video' : 'AI chat';
      if (limit === 0) {
        return `${label} access is currently paused by your workspace limit.`;
      }
      if (used >= limit) {
        if (kind === 'chat') {
          const countdown =
            chatRemainingMs > 0
              ? ` Resets in ${formatResetCountdown(chatRemainingMs)}.`
              : ' Resets every 12 hours.';
          return `Chat limit reached (${used} / ${limit}).${countdown} Buy more chat limits in Settings → Balance.`;
        }
        return `Daily ${label} limit reached (${used} / ${limit} used today). An admin can adjust or reset your limit in the Admin Panel.`;
      }
      return null;
    },
    [adminAbuseInfo.active, effectiveLimits, currentDailyUsage, chatRemainingMs]
  );

  const refreshGuestTokenFromServer = useCallback(async (code: string) => {
    const clean = normalizeMediaTokenCode(code);
    if (!clean) return;
    try {
      const res = await fetch('/api/media/tokens/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: clean, kind: 'any' }),
      });
      if (!res.ok) return;
      const data = (await res.json().catch(() => ({}))) as {
        token?: { photosUsed?: number; videosUsed?: number };
      };
      if (data.token) {
        setActiveMediaToken((prev) =>
          prev && prev.id === clean
            ? {
                ...prev,
                photosUsed:
                  typeof data.token?.photosUsed === 'number'
                    ? data.token.photosUsed
                    : prev.photosUsed,
                videosUsed:
                  typeof data.token?.videosUsed === 'number'
                    ? data.token.videosUsed
                    : prev.videosUsed,
              }
            : prev
        );
      }
    } catch {
      // ignore guest usage sync failure
    }
  }, []);

  useEffect(() => {
    try {
      if (activeMediaTokenCode) {
        localStorage.setItem(STORAGE_MEDIA_TOKEN_KEY, activeMediaTokenCode);
      } else {
        localStorage.removeItem(STORAGE_MEDIA_TOKEN_KEY);
      }
    } catch {
      // ignore storage failure
    }
  }, [activeMediaTokenCode]);

  useEffect(() => {
    if (!authReady || isOwnerAdmin || !activeMediaTokenCode) {
      setActiveMediaToken(null);
      return;
    }
    const unsub = subscribeMediaToken(activeMediaTokenCode, (tok) => {
      setActiveMediaToken(tok);
      if (!authUser && tok) {
        void refreshGuestTokenFromServer(tok.id);
      }
    });
    return () => unsub();
  }, [authReady, authUser, isOwnerAdmin, activeMediaTokenCode, refreshGuestTokenFromServer]);

  const getUsableMediaTokenCode = useCallback(
    (kind: 'image' | 'video' | 'any' = 'any'): string => {
      if (isOwnerAdmin || !activeMediaToken || !activeMediaToken.active) return '';
      if (
        activeMediaToken.expiresAtMs > 0 &&
        Date.now() > activeMediaToken.expiresAtMs
      ) {
        return '';
      }
      const hasPhoto =
        activeMediaToken.photoAllowance === -1 ||
        activeMediaToken.photosUsed < activeMediaToken.photoAllowance;
      const hasVideo =
        activeMediaToken.videoAllowance === -1 ||
        activeMediaToken.videosUsed < activeMediaToken.videoAllowance;
      if (kind === 'image') return hasPhoto ? activeMediaToken.id : '';
      if (kind === 'video') return hasVideo ? activeMediaToken.id : '';
      return hasPhoto || hasVideo ? activeMediaToken.id : '';
    },
    [isOwnerAdmin, activeMediaToken]
  );

  const getMediaRequestHeaders = useCallback(
    async (explicitCode?: string): Promise<Record<string, string>> => {
      const codeToSend =
        explicitCode !== undefined
          ? normalizeMediaTokenCode(explicitCode)
          : getUsableMediaTokenCode('any');
      return buildSparkApiHeaders(codeToSend || undefined);
    },
    [getUsableMediaTokenCode]
  );

  const handleUnlockMediaToken = useCallback(
    async (rawCode: string, kind?: 'image' | 'video'): Promise<MediaAccessToken> => {
      let idToken: string | null = null;
      if (auth.currentUser) {
        idToken = await auth.currentUser.getIdToken().catch(() => null);
      }
      const unlocked = await verifyAndRedeemMediaToken({
        code: rawCode,
        uid: auth.currentUser?.uid ?? null,
        kind,
        idToken,
      });
      mediaTokenCodeRef.current = unlocked.id;
      setActiveMediaTokenCode(unlocked.id);
      setActiveMediaToken(unlocked);
      return unlocked;
    },
    []
  );

  const handleClearMediaToken = useCallback(() => {
    mediaTokenCodeRef.current = '';
    setActiveMediaTokenCode('');
    setActiveMediaToken(null);
  }, []);

  const handleTokenCreditConsumed = useCallback(
    async (kind: 'image' | 'video') => {
      if (isOwnerAdmin) return;
      const code = mediaTokenCodeRef.current;
      if (!code) return;
      if (auth.currentUser?.uid) {
        try {
          const updated = await consumeMediaTokenCredit(code, kind, auth.currentUser.uid);
          if (updated) {
            setActiveMediaToken(updated);
          }
        } catch (err) {
          console.warn('Media token credit sync skipped:', err);
        }
      } else {
        await refreshGuestTokenFromServer(code);
      }
    },
    [isOwnerAdmin, refreshGuestTokenFromServer]
  );

  const activeThread = useMemo(() => {
    return threads.find((t) => t.id === activeThreadId) ?? threads[0];
  }, [threads, activeThreadId]);

  // Ensure activeThreadId always points to a valid thread
  useEffect(() => {
    if (activeThread && activeThread.id !== activeThreadId) {
      setActiveThreadId(activeThread.id);
    }
  }, [activeThread, activeThreadId]);

  // Sync dark and purple-galaxy classes on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark' || isPurpleGalaxy) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    if (isPurpleGalaxy) {
      root.classList.add('spark-galaxy');
    } else {
      root.classList.remove('spark-galaxy');
    }
    try {
      localStorage.setItem(STORAGE_THEME_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme, isPurpleGalaxy]);

  // Persist active thread ID
  useEffect(() => {
    if (!activeThread?.id) return;
    try {
      localStorage.setItem(STORAGE_ACTIVE_ID_KEY, activeThread.id);
    } catch {
      // ignore
    }
  }, [activeThread?.id]);

  // Persist guest threads safely when signed out
  useEffect(() => {
    if (!authReady || authUser) return;
    try {
      localStorage.setItem(STORAGE_THREADS_KEY, JSON.stringify(threads));
    } catch {
      try {
        const compact = threads.map((t) => ({
          ...t,
          messages: t.messages.map((m) => ({
            ...m,
            mediaArtifact: m.mediaArtifact
              ? {
                  ...m.mediaArtifact,
                  url: m.mediaArtifact.url.startsWith('data:')
                    ? ''
                    : m.mediaArtifact.url,
                  omittedFromCloudSync: m.mediaArtifact.url.startsWith('data:')
                    ? true
                    : m.mediaArtifact.omittedFromCloudSync,
                }
              : undefined,
            attachments: m.attachments?.map((a) => ({
              ...a,
              data: a.kind === 'text' ? a.data.slice(0, 4000) : '',
              previewUrl: undefined,
            })),
          })),
        }));
        localStorage.setItem(STORAGE_THREADS_KEY, JSON.stringify(compact));
      } catch {
        // Ignore if storage is completely full
      }
    }
  }, [threads, authReady, authUser]);

  // Persist guest AI tasks when signed out
  useEffect(() => {
    if (!authReady || authUser) return;
    try {
      localStorage.setItem(STORAGE_TASKS_KEY, JSON.stringify(tasks));
    } catch {
      // Ignore storage quota errors
    }
  }, [tasks, authReady, authUser]);

  // Persist guest built apps when signed out
  useEffect(() => {
    if (!authReady || authUser) return;
    try {
      localStorage.setItem(STORAGE_APPS_KEY, JSON.stringify(apps));
    } catch {
      // Ignore storage quota errors
    }
  }, [apps, authReady, authUser]);

  // Auto-resize textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [input]);

  const lastMessageLength =
    activeThread?.messages[activeThread.messages.length - 1]?.text.length ?? 0;

  // Persist user preferences
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PREFS_KEY, JSON.stringify(preferences));
    } catch {
      // ignore storage errors
    }
  }, [preferences]);

  // Scroll to bottom when messages or streamed chunks update
  useEffect(() => {
    if (!preferences.autoScroll) return;
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [
    activeThread?.messages.length,
    lastMessageLength,
    isStreaming,
    preferences.autoScroll,
  ]);

  const persistThreadToCloud = useCallback(
    (thread: Thread) => {
      if (!authUser || thread.messages.length === 0) return;
      const uid = authUser.uid;
      const knownExists = syncedThreadIdsRef.current.has(thread.id);
      const runSync = async () => {
        if (profileEnsuredUidRef.current !== uid) {
          const pending = ensureProfilePromiseRef.current;
          if (pending) {
            await pending.catch(() => undefined);
          }
          if (profileEnsuredUidRef.current !== uid) {
            await ensureUserProfileExists(authUser);
            profileEnsuredUidRef.current = uid;
          }
        }
        await upsertThreadInFirestore(uid, thread, knownExists);
        syncedThreadIdsRef.current.add(thread.id);
      };
      void runSync().catch((err) => {
        console.warn('Thread cloud sync skipped:', err);
      });
    },
    [authUser]
  );

  const updateThread = useCallback(
    (threadId: string, updater: (prev: Thread) => Thread) => {
      setThreads((prev) => {
        const next = prev.map((t) => (t.id === threadId ? updater(t) : t));
        latestThreadsRef.current = next;
        return next;
      });
    },
    []
  );

  // Deliver live owner chat announcements into the active chat thread once
  useEffect(() => {
    const annId = workspaceConfig?.chatAnnouncementId;
    const annText = workspaceConfig?.chatAnnouncementText?.trim();
    if (!authReady || !annId || !annText || isStreaming) return;
    if (authUser && !cloudThreadsReady) return;
    if (!activeThread) return;

    const msgId = `ann-${annId}`;
    const alreadyInThreads = latestThreadsRef.current.some((t) =>
      t.messages.some((m) => m.id === msgId)
    );
    if (alreadyInThreads) return;

    let seenIds: string[] = [];
    try {
      const raw = localStorage.getItem(STORAGE_SEEN_ANNOUNCEMENTS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          seenIds = parsed.filter((x): x is string => typeof x === 'string');
        }
      }
    } catch {
      // ignore storage errors
    }

    if (seenIds.includes(annId)) return;

    try {
      localStorage.setItem(
        STORAGE_SEEN_ANNOUNCEMENTS_KEY,
        JSON.stringify([...seenIds.slice(-49), annId])
      );
    } catch {
      // ignore storage errors
    }

    const rawSender = workspaceConfig?.chatAnnouncementBy?.trim() || '';
    const cleanSender =
      rawSender && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawSender)
        ? rawSender
        : 'Sm5nix';
    const announcementMsg: ChatMessage = {
      id: msgId,
      role: 'model',
      text: annText,
      createdAt: workspaceConfig?.chatAnnouncementAt ?? Date.now(),
      isAnnouncement: true,
      announcementSenderName: cleanSender,
      announcementSenderVerified: workspaceConfig?.chatAnnouncementByVerified ?? true,
      announcementSenderBadgeLabel:
        workspaceConfig?.chatAnnouncementByBadgeLabel || 'Verified Owner',
    };

    const updatedThread: Thread = {
      ...activeThread,
      messages: [...activeThread.messages, announcementMsg],
      updatedAt: Date.now(),
    };

    updateThread(activeThread.id, (t) => {
      if (t.messages.some((m) => m.id === msgId)) return t;
      return {
        ...t,
        messages: [...t.messages, announcementMsg],
        updatedAt: updatedThread.updatedAt,
      };
    });
    persistThreadToCloud(updatedThread);
  }, [
    authReady,
    authUser,
    cloudThreadsReady,
    isStreaming,
    activeThread,
    workspaceConfig?.chatAnnouncementId,
    workspaceConfig?.chatAnnouncementText,
    workspaceConfig?.chatAnnouncementAt,
    workspaceConfig?.chatAnnouncementBy,
    workspaceConfig?.chatAnnouncementByVerified,
    workspaceConfig?.chatAnnouncementByBadgeLabel,
    updateThread,
    persistThreadToCloud,
  ]);

  const handleNewThread = () => {
    if (isStreaming) {
      abortControllerRef.current?.abort();
    }
    const fresh = createEmptyThread(
      activeThread?.mode ?? 'assistant',
      preferences.defaultDepth
    );
    setThreads((prev) => [fresh, ...prev]);
    setActiveThreadId(fresh.id);
    setInput('');
    setPendingAttachments([]);
    setAttachmentError(null);
    setSynthesizeError(null);
    setTimeout(() => textareaRef.current?.focus(), 40);
  };

  const handleDeleteThread = (id: string) => {
    if (isStreaming && streamingThreadId === id) {
      abortControllerRef.current?.abort();
    }
    if (authUser && syncedThreadIdsRef.current.has(id)) {
      syncedThreadIdsRef.current.delete(id);
      void deleteThreadFromFirestore(authUser.uid, id).catch(reportSyncError);
    }
    setThreads((prev) => {
      const remaining = prev.filter((t) => t.id !== id);
      if (remaining.length === 0) {
        const fresh = createEmptyThread('assistant', preferences.defaultDepth);
        setActiveThreadId(fresh.id);
        return [fresh];
      }
      if (id === activeThread?.id) {
        setActiveThreadId(remaining[0].id);
      }
      return remaining;
    });
  };

  const handleRenameThread = (id: string, title: string) => {
    updateThread(id, (t) => {
      const updated = { ...t, title, updatedAt: Date.now() };
      persistThreadToCloud(updated);
      return updated;
    });
  };

  const handleFilesSelected = async (files: FileList | File[]) => {
    setAttachmentError(null);
    const list = Array.from(files);
    if (list.length === 0) return;

    const added: Attachment[] = [];
    for (const file of list.slice(0, 4)) {
      try {
        const att = await readFileAsAttachment(file);
        added.push(att);
      } catch (err) {
        setAttachmentError(
          err instanceof Error ? err.message : 'Unable to attach file.'
        );
      }
    }
    if (added.length > 0) {
      setPendingAttachments((prev) => [...prev, ...added].slice(0, 4));
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer?.files?.length) {
      void handleFilesSelected(e.dataTransfer.files);
    }
  };

  const streamConversation = async (
    targetThreadId: string,
    conversationHistory: ChatMessage[],
    mode: WorkspaceMode,
    reasoningDepth: ReasoningDepth,
    existingAssistantMsgId?: string,
    existingController?: AbortController
  ) => {
    const assistantMsgId = existingAssistantMsgId ?? createId();
    if (!existingAssistantMsgId) {
      const placeholder: ChatMessage = {
        id: assistantMsgId,
        role: 'model',
        text: '',
        mode,
        createdAt: Date.now(),
      };

      updateThread(targetThreadId, (t) => ({
        ...t,
        messages: [...conversationHistory, placeholder],
        updatedAt: Date.now(),
      }));
    }

    const controller = existingController ?? new AbortController();
    abortControllerRef.current = controller;
    setIsStreaming(true);
    setStreamingThreadId(targetThreadId);

    try {
      const payloadMessages = conversationHistory
        .filter(
          (m) =>
            !m.isAnnouncement &&
            !m.error &&
            ((typeof m.text === 'string' && m.text.trim().length > 0) ||
              (Array.isArray(m.attachments) && m.attachments.length > 0))
        )
        .slice(-24)
        .map((m) => ({
          role: m.role,
          text: m.text,
          attachments: m.attachments?.map((a) => ({
            name: a.name,
            mimeType: a.mimeType,
            kind: a.kind,
            data: a.data,
          })),
        }));

      const sparkHeaders = await buildSparkApiHeaders();
      const mergedResponseStyle = [
        activePersona.systemPrompt,
        preferences.customInstructionsEnabled ? preferences.responseStyle : '',
      ]
        .filter(Boolean)
        .join('\n');
      const requestBody = JSON.stringify({
        messages: payloadMessages,
        answerOnly: false,
        personaId: activePersona.id,
        mode,
        reasoningDepth,
        responseLanguage: preferences.responseLanguage,
        customInstructions: {
          aboutUser: isOwnerAdmin
            ? `The user is the owner. ${preferences.customInstructionsEnabled ? preferences.aboutUser : ''}`.trim()
            : preferences.customInstructionsEnabled
              ? preferences.aboutUser
              : '',
          responseStyle: mergedResponseStyle,
        },
      });

      let accumulatedText = '';
      let sources: GroundedSource[] | undefined;
      let linkCards: ChatLinkCard[] | undefined;
      let pendingLatencyMs: number | undefined;
      let isRevealReady = true;
      let analyzedPromise: Promise<void> | null = null;
      let streamErrorMessage: string | null = null;

      const flushBufferedResponse = () => {
        updateThread(targetThreadId, (t) => ({
          ...t,
          messages: t.messages.map((m) =>
            m.id === assistantMsgId
              ? {
                  ...m,
                  error: undefined,
                  ...(accumulatedText ? { text: accumulatedText } : {}),
                  ...(linkCards ? { linkCards } : {}),
                  ...(sources ? { sources } : {}),
                  ...(pendingLatencyMs !== undefined
                    ? { latencyMs: pendingLatencyMs }
                    : {}),
                }
              : m
          ),
          updatedAt: Date.now(),
        }));
      };

      const ensureAnalyzedBeat = () => {
        if (!isRevealReady) {
          isRevealReady = true;
          flushBufferedResponse();
        }
      };

      const processRawEvent = (rawEvent: string) => {
        const line = rawEvent
          .split('\n')
          .find((l) => l.startsWith('data: '));
        if (!line) return;

        let data: {
          type: string;
          text?: string;
          sources?: GroundedSource[];
          linkCards?: ChatLinkCard[];
          latencyMs?: number;
          error?: string;
        };
        try {
          data = JSON.parse(line.slice(6));
        } catch {
          return;
        }

        if (data.type === 'chunk' && data.text) {
          accumulatedText += data.text;
          if (!isRevealReady) {
            ensureAnalyzedBeat();
            return;
          }
          updateThread(targetThreadId, (t) => ({
            ...t,
            messages: t.messages.map((m) =>
              m.id === assistantMsgId ? { ...m, error: undefined, text: accumulatedText } : m
            ),
            updatedAt: Date.now(),
          }));
        } else if (data.type === 'linkCards' && Array.isArray(data.linkCards)) {
          linkCards = data.linkCards;
          if (!isRevealReady) {
            ensureAnalyzedBeat();
            return;
          }
          updateThread(targetThreadId, (t) => ({
            ...t,
            messages: t.messages.map((m) =>
              m.id === assistantMsgId ? { ...m, linkCards } : m
            ),
          }));
        } else if (data.type === 'sources' && Array.isArray(data.sources)) {
          sources = data.sources;
          if (!isRevealReady) {
            ensureAnalyzedBeat();
            return;
          }
          updateThread(targetThreadId, (t) => ({
            ...t,
            messages: t.messages.map((m) =>
              m.id === assistantMsgId ? { ...m, sources } : m
            ),
          }));
        } else if (data.type === 'done') {
          pendingLatencyMs = data.latencyMs;
          if (!isRevealReady) {
            return;
          }
          updateThread(targetThreadId, (t) => ({
            ...t,
            messages: t.messages.map((m) =>
              m.id === assistantMsgId
                ? { ...m, latencyMs: data.latencyMs }
                : m
            ),
            updatedAt: Date.now(),
          }));
        } else if (data.type === 'error') {
          streamErrorMessage = data.error || 'Gemini generation failed.';
          throw new Error(streamErrorMessage);
        }
      };

      const requestUnaryChatFallback = async (): Promise<boolean> => {
        for (let attempt = 0; attempt < 2; attempt++) {
          if (controller.signal.aborted) return false;
          if (attempt > 0) {
            await new Promise((r) => window.setTimeout(r, 400));
            if (controller.signal.aborted) return false;
          }
          const attemptController = new AbortController();
          const onParentAbort = () => attemptController.abort();
          controller.signal.addEventListener('abort', onParentAbort, { once: true });
          const timer = window.setTimeout(() => attemptController.abort(), 16000);
          try {
            const fallbackRes = await fetch('/api/chat', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', ...sparkHeaders },
              body: requestBody,
              signal: attemptController.signal,
            });
            if (!fallbackRes.ok) {
              const errBody = (await fallbackRes.json().catch(() => ({}))) as { error?: string };
              streamErrorMessage = errBody.error || `Request failed (${fallbackRes.status})`;
              continue;
            }
            const data = (await fallbackRes.json().catch(() => ({}))) as {
              text?: string;
              sources?: GroundedSource[];
              linkCards?: ChatLinkCard[];
              latencyMs?: number;
            };
            const text = typeof data.text === 'string' ? data.text.trim() : '';
            if (!text && (!Array.isArray(data.linkCards) || data.linkCards.length === 0)) {
              streamErrorMessage = 'The answer came back empty. Please retry.';
              continue;
            }
            accumulatedText = text;
            if (Array.isArray(data.sources) && data.sources.length > 0) {
              sources = data.sources;
            }
            if (Array.isArray(data.linkCards) && data.linkCards.length > 0) {
              linkCards = data.linkCards;
            }
            pendingLatencyMs = data.latencyMs;
            ensureAnalyzedBeat();
            return true;
          } catch (fallbackErr) {
            if (controller.signal.aborted) return false;
            streamErrorMessage =
              fallbackErr instanceof Error
                ? fallbackErr.message
                : 'Unable to generate response.';
          } finally {
            window.clearTimeout(timer);
            controller.signal.removeEventListener('abort', onParentAbort);
          }
        }
        return false;
      };

      // Primary SSE stream with client-side stall guard
      const streamController = new AbortController();
      const onOuterAbort = () => streamController.abort();
      controller.signal.addEventListener('abort', onOuterAbort, { once: true });
      let stallTimer: number | undefined = window.setTimeout(() => {
        if (!accumulatedText && !linkCards && !sources) {
          streamController.abort();
        }
      }, 12000);

      try {
        const res = await fetch('/api/chat/stream', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...sparkHeaders },
          body: requestBody,
          signal: streamController.signal,
        });

        if (!res.ok) {
          const errBody = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errBody.error || `Request failed (${res.status})`);
        }

        if (!res.body) {
          throw new Error('Streaming response body unavailable.');
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            buffer += decoder.decode();
            if (buffer.trim()) {
              for (const trailing of buffer.split('\n\n')) {
                if (trailing.trim()) processRawEvent(trailing);
              }
            }
            break;
          }

          buffer += decoder.decode(value, { stream: true });
          const events = buffer.split('\n\n');
          buffer = events.pop() ?? '';

          for (const rawEvent of events) {
            processRawEvent(rawEvent);
            if (stallTimer !== undefined && (accumulatedText || linkCards || sources)) {
              window.clearTimeout(stallTimer);
              stallTimer = undefined;
            }
          }
        }
      } catch (streamErr) {
        if (controller.signal.aborted) {
          throw streamErr;
        }
        if (!streamErrorMessage) {
          streamErrorMessage =
            streamErr instanceof Error ? streamErr.message : 'Streaming connection interrupted.';
        }
      } finally {
        if (stallTimer !== undefined) {
          window.clearTimeout(stallTimer);
          stallTimer = undefined;
        }
        controller.signal.removeEventListener('abort', onOuterAbort);
      }

      // Automatic unary /api/chat rescue if SSE errored, stalled, or closed with zero text
      if (
        !controller.signal.aborted &&
        !accumulatedText.trim() &&
        (!linkCards || linkCards.length === 0)
      ) {
        const rescued = await requestUnaryChatFallback();
        if (!rescued && !controller.signal.aborted) {
          throw new Error(
            streamErrorMessage || 'The answer took a bit too long right now. Please tap Retry.'
          );
        }
      }

      if (analyzedPromise) {
        await analyzedPromise;
      }
      if (!controller.signal.aborted && (accumulatedText || linkCards || sources)) {
        isRevealReady = true;
        flushBufferedResponse();
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        // User stopped streaming cleanly
        return;
      }
      const message =
        err instanceof Error ? err.message : 'Unable to generate response.';
      updateThread(targetThreadId, (t) => ({
        ...t,
        messages: t.messages.map((m) =>
          m.id === assistantMsgId ? { ...m, error: message } : m
        ),
        updatedAt: Date.now(),
      }));
    } finally {
      abortControllerRef.current = null;
      setIsStreaming(false);
      setStreamingThreadId(null);
      setAnalyzedMsgId((prev) => (prev === assistantMsgId ? null : prev));
      const finalThread = latestThreadsRef.current.find(
        (t) => t.id === targetThreadId
      );
      if (finalThread) {
        persistThreadToCloud(finalThread);
      }
    }
  };

  const handleOpenCalculatorBox = () => {
    if (isStreaming || !activeThread) return;
    const now = Date.now();
    const calcMsg: ChatMessage = {
      id: createId(),
      role: 'model',
      mode: activeThread.mode,
      text: 'Opened the **Casio Scientific Calculator** below (`COMP` trig/log/powers/nCr/S⇔D, `EQN` quadratic solver, `BASE` hex/bin/oct, and `CONV` unit & constant converter).',
      calculatorArtifact: {
        expression: '',
        normalizedExpression: '',
        result: '0',
        openedBoxOnly: true,
      },
      createdAt: now,
    };

    const isFirstMessage = activeThread.messages.every((m) => m.isAnnouncement);
    const updatedThread: Thread = {
      ...activeThread,
      title: isFirstMessage ? 'Calculator Box' : activeThread.title,
      messages: [...activeThread.messages, calcMsg],
      updatedAt: now,
    };

    updateThread(activeThread.id, (t) => ({
      ...t,
      title: isFirstMessage ? 'Calculator Box' : t.title,
      messages: [...t.messages, calcMsg],
      updatedAt: now,
    }));
    persistThreadToCloud(updatedThread);
  };

  const handleSend = async (overridePrompt?: string, overrideMode?: WorkspaceMode) => {
    if (isStreaming || !activeThread) return;

    const textToSend = (overridePrompt ?? input).trim();
    const attachmentsToSend = overridePrompt ? [] : pendingAttachments;

    if (!textToSend && attachmentsToSend.length === 0) return;

    const chatBlock = getQuotaBlockReason('chat');
    if (chatBlock) {
      setAttachmentError(chatBlock);
      return;
    }

    const targetThreadId = activeThread.id;
    const chosenMode = overrideMode ?? activeThread.mode;
    const userMessage: ChatMessage = {
      id: createId(),
      role: 'user',
      text: textToSend,
      attachments: attachmentsToSend.length > 0 ? attachmentsToSend : undefined,
      createdAt: Date.now(),
    };

    const isFirstMessage = activeThread.messages.every((m) => m.isAnnouncement);
    const nextHistory = [...activeThread.messages, userMessage];

    updateThread(targetThreadId, (t) => ({
      ...t,
      mode: chosenMode,
      title: isFirstMessage
        ? deriveTitleFromPrompt(textToSend, attachmentsToSend)
        : t.title,
      messages: nextHistory,
      updatedAt: Date.now(),
    }));

    if (!overridePrompt) {
      setInput('');
      setPendingAttachments([]);
      setAttachmentError(null);
    }

    recordUsage('chatsUsed');

    // If user attached files or images directly, only route to /api/spark/dispatch when
    // there is a single image with an explicit edit or animate-to-video instruction.
    const singleImageAttachment =
      attachmentsToSend.length === 1 && attachmentsToSend[0].kind === 'image'
        ? attachmentsToSend[0]
        : null;
    const isChatMediaTransform = Boolean(
      singleImageAttachment &&
        /\b(edit|modify|change|add|remove|replace|turn\s+this|make\s+this|transform|recolor|upscale|relight|animate|video|clip|animation|reel)\b/i.test(
          textToSend
        )
    );

    if (attachmentsToSend.length > 0 && !isChatMediaTransform) {
      await streamConversation(
        targetThreadId,
        nextHistory,
        chosenMode,
        activeThread.reasoningDepth
      );
      return;
    }

    const assistantMsgId = createId();
    const placeholder: ChatMessage = {
      id: assistantMsgId,
      role: 'model',
      text: '',
      mode: chosenMode,
      createdAt: Date.now(),
    };

    updateThread(targetThreadId, (t) => ({
      ...t,
      messages: [...nextHistory, placeholder],
      updatedAt: Date.now(),
    }));

    const controller = new AbortController();
    abortControllerRef.current = controller;
    setIsStreaming(true);
    setStreamingThreadId(targetThreadId);

    let updatedThreadForSync: Thread | null = null;
    const baseThreadTitle = isFirstMessage
      ? deriveTitleFromPrompt(textToSend, attachmentsToSend)
      : activeThread.title;

    try {
      const usableCode = getUsableMediaTokenCode('any');
      const mediaHeaders = await getMediaRequestHeaders(usableCode);
      const dispatchController = new AbortController();
      const onOuterAbort = () => dispatchController.abort();
      controller.signal.addEventListener('abort', onOuterAbort, { once: true });
      const likelySlowDispatch =
        isChatMediaTransform ||
        /\b(photo|photograph|picture|pic|image|img|draw|paint|sketch|illustrate|render|video|clip|animation|reel|movie|shorts|wallpaper|poster|logo|banner|thumbnail|website|webpage|web\s*app|landing\s*page|portfolio|html|link|links|url|youtube|facebook|tiktok|instagram)\b|https?:\/\/|www\./i.test(
          textToSend
        );
      const dispatchTimer = window.setTimeout(
        () => dispatchController.abort(),
        likelySlowDispatch ? 120000 : 6500
      );

      let dispatchRes: Response | null = null;
      let dispatchData: {
        action?: string;
        text?: string;
        error?: string;
        latencyMs?: number;
        sources?: GroundedSource[];
        linkCards?: ChatLinkCard[];
        calculator?: ChatCalculatorArtifact;
        media?: ChatMediaArtifact;
        website?: ChatWebsiteArtifact;
        game?: ChatGameArtifact;
        tokenGate?: ChatTokenGateArtifact;
        tokenConsumed?: boolean;
        consumeType?: 'media_token' | 'abuse_wallet' | 'paid_wallet' | 'none';
        adminAbuseUnlimited?: boolean;
      } = {};

      try {
        dispatchRes = await fetch('/api/spark/dispatch', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...mediaHeaders,
          },
          body: JSON.stringify({
            message: textToSend,
            reasoningDepth: activeThread.reasoningDepth,
            responseLanguage: preferences.responseLanguage,
            mediaAccessToken: usableCode || undefined,
            ...(isChatMediaTransform && singleImageAttachment
              ? {
                  referenceImage: {
                    data: singleImageAttachment.data,
                    mimeType: singleImageAttachment.mimeType,
                  },
                }
              : {}),
          }),
          signal: dispatchController.signal,
        });
        dispatchData = (await dispatchRes.json().catch(() => ({}))) as typeof dispatchData;
      } catch {
        if (controller.signal.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        // Dispatch timed out or errored transiently: fall straight through to normal chat streaming
        dispatchRes = null;
      } finally {
        window.clearTimeout(dispatchTimer);
        controller.signal.removeEventListener('abort', onOuterAbort);
      }

      // Never let a dispatch glitch block a normal chat answer
      if (
        !dispatchRes ||
        (!dispatchRes.ok && dispatchRes.status !== 403 && !isChatMediaTransform) ||
        !dispatchData.action ||
        dispatchData.action === 'chat'
      ) {
        await streamConversation(
          targetThreadId,
          nextHistory,
          chosenMode,
          activeThread.reasoningDepth,
          assistantMsgId,
          controller
        );
        return;
      }

      if (!dispatchRes.ok) {
        throw new Error(dispatchData.error || `Request failed (${dispatchRes.status})`);
      }

      await waitAnalyzedBeat(assistantMsgId, controller.signal);

      const commitAssistantMessage = (patch: Partial<ChatMessage>) => {
        const now = Date.now();
        const completedMsg: ChatMessage = {
          ...placeholder,
          ...patch,
        };
        updatedThreadForSync = {
          ...activeThread,
          mode: chosenMode,
          title: baseThreadTitle,
          messages: [...nextHistory, completedMsg],
          updatedAt: now,
        };
        updateThread(targetThreadId, (t) => ({
          ...t,
          messages: t.messages.map((m) =>
            m.id === assistantMsgId ? { ...m, ...patch } : m
          ),
          updatedAt: now,
        }));
      };

      if (dispatchData.action === 'media_token_required' && dispatchData.tokenGate) {
        commitAssistantMessage({
          text: dispatchData.text || '',
          tokenGateArtifact: dispatchData.tokenGate,
          latencyMs: dispatchData.latencyMs,
        });
      } else if (dispatchData.action === 'calculator' && dispatchData.calculator) {
        commitAssistantMessage({
          text: dispatchData.text || '',
          calculatorArtifact: dispatchData.calculator,
          latencyMs: dispatchData.latencyMs,
        });
      } else if (dispatchData.action === 'games' && dispatchData.game) {
        commitAssistantMessage({
          text: dispatchData.text || '',
          gameArtifact: dispatchData.game,
          latencyMs: dispatchData.latencyMs,
        });
      } else if (
        dispatchData.action === 'visual_answer' ||
        ((dispatchData.action === 'object_photo' ||
          dispatchData.action === 'ai_image' ||
          dispatchData.action === 'ai_video') &&
          dispatchData.media)
      ) {
        const mediaArtifact = dispatchData.media;
        const cleanSources =
          Array.isArray(dispatchData.sources) && dispatchData.sources.length > 0
            ? dispatchData.sources
            : undefined;
        commitAssistantMessage({
          text: dispatchData.text || '',
          ...(mediaArtifact ? { mediaArtifact } : {}),
          sources: cleanSources,
          latencyMs: dispatchData.latencyMs,
        });

        if (mediaArtifact) {
          if (dispatchData.adminAbuseUnlimited) {
            void handleAbuseActivityPointsEarned();
          } else {
            recordUsage(mediaArtifact.kind === 'video' ? 'videosUsed' : 'photosUsed');
          }
          if (
            dispatchData.consumeType === 'abuse_wallet' ||
            dispatchData.consumeType === 'paid_wallet'
          ) {
            void handleAbuseCreditConsumed();
          } else if (dispatchData.tokenConsumed) {
            void handleTokenCreditConsumed(mediaArtifact.kind);
          }
          const studioItem: GeneratedMediaItem = {
            id: createId(),
            kind: mediaArtifact.kind,
            prompt: mediaArtifact.prompt,
            url: mediaArtifact.url,
            mimeType: mediaArtifact.mimeType,
            model: mediaArtifact.model,
            aspectRatio: mediaArtifact.aspectRatio,
            interactionId: mediaArtifact.interactionId,
            sources: cleanSources,
            latencyMs: dispatchData.latencyMs ?? 0,
            createdAt: Date.now(),
          };
          handleAddMediaItem(studioItem);
        }
      } else if (dispatchData.action === 'website' && dispatchData.website) {
        const now = Date.now();
        const createdApp: BuiltApp = {
          id: createId(),
          title: dispatchData.website.title || 'Custom Website',
          prompt: textToSend,
          description: dispatchData.website.description || '',
          code: dispatchData.website.code,
          createdAt: now,
          updatedAt: now,
          latencyMs: dispatchData.latencyMs,
        };
        setApps((prev) => [createdApp, ...prev]);
        setActiveAppId(createdApp.id);
        if (authUser) {
          void upsertAppInFirestore(authUser.uid, createdApp, false)
            .then(() => {
              syncedAppIdsRef.current.add(createdApp.id);
            })
            .catch(reportSyncError);
        }

        const websiteArtifact: ChatWebsiteArtifact = {
          appId: createdApp.id,
          title: createdApp.title,
          description: createdApp.description,
          code: createdApp.code,
        };

        commitAssistantMessage({
          text: dispatchData.text || '',
          websiteArtifact,
          latencyMs: dispatchData.latencyMs,
        });
      } else if (
        dispatchData.action === 'web_links' ||
        dispatchData.action === 'inspect_link'
      ) {
        const cleanSources =
          Array.isArray(dispatchData.sources) && dispatchData.sources.length > 0
            ? dispatchData.sources
            : undefined;
        const cleanLinkCards =
          Array.isArray(dispatchData.linkCards) && dispatchData.linkCards.length > 0
            ? dispatchData.linkCards
            : undefined;
        commitAssistantMessage({
          text: dispatchData.text || '',
          sources: cleanSources,
          linkCards: cleanLinkCards,
          latencyMs: dispatchData.latencyMs,
        });
      } else if (dispatchData.text) {
        const cleanSources =
          Array.isArray(dispatchData.sources) && dispatchData.sources.length > 0
            ? dispatchData.sources
            : undefined;
        const cleanLinkCards =
          Array.isArray(dispatchData.linkCards) && dispatchData.linkCards.length > 0
            ? dispatchData.linkCards
            : undefined;
        commitAssistantMessage({
          text: dispatchData.text,
          sources: cleanSources,
          linkCards: cleanLinkCards,
          latencyMs: dispatchData.latencyMs,
        });
      } else {
        // Safety net: if dispatch returned an unexpected action without content/artifact, answer via chat
        await streamConversation(
          targetThreadId,
          nextHistory,
          chosenMode,
          activeThread.reasoningDepth,
          assistantMsgId,
          controller
        );
        return;
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      const message =
        err instanceof Error ? err.message : 'Unable to process request.';
      updateThread(targetThreadId, (t) => ({
        ...t,
        messages: t.messages.map((m) =>
          m.id === assistantMsgId ? { ...m, error: message } : m
        ),
        updatedAt: Date.now(),
      }));
    } finally {
      abortControllerRef.current = null;
      setIsStreaming(false);
      setStreamingThreadId(null);
      setAnalyzedMsgId((prev) => (prev === assistantMsgId ? null : prev));
      const finalThread =
        updatedThreadForSync ??
        latestThreadsRef.current.find((t) => t.id === targetThreadId);
      if (finalThread) {
        persistThreadToCloud(finalThread);
      }
    }
  };

  const handleRegenerate = async (assistantMessageId: string) => {
    if (isStreaming || !activeThread) return;
    const chatBlock = getQuotaBlockReason('chat');
    if (chatBlock) {
      setAttachmentError(chatBlock);
      return;
    }
    const idx = activeThread.messages.findIndex((m) => m.id === assistantMessageId);
    if (idx <= 0) return;
    recordUsage('chatsUsed');
    const historyUpToUser = activeThread.messages.slice(0, idx);
    await streamConversation(
      activeThread.id,
      historyUpToUser,
      activeThread.mode,
      activeThread.reasoningDepth
    );
  };

  const handleSaveEditedUserMessage = async (userMessageId: string) => {
    if (isStreaming || !activeThread) return;
    const idx = activeThread.messages.findIndex((m) => m.id === userMessageId);
    if (idx === -1) return;
    const trimmed = editingUserText.trim();
    if (!trimmed) return;
    const targetMsg = activeThread.messages[idx];
    if (trimmed === targetMsg.text.trim()) {
      setEditingUserMsgId(null);
      setEditingUserText('');
      return;
    }
    const chatBlock = getQuotaBlockReason('chat');
    if (chatBlock) {
      setAttachmentError(chatBlock);
      return;
    }
    recordUsage('chatsUsed');
    const updatedUserMsg: ChatMessage = {
      ...targetMsg,
      text: trimmed,
    };
    const historyUpToEdited = [...activeThread.messages.slice(0, idx), updatedUserMsg];
    setEditingUserMsgId(null);
    setEditingUserText('');
    await streamConversation(
      activeThread.id,
      historyUpToEdited,
      activeThread.mode,
      activeThread.reasoningDepth
    );
  };

  const handleStopStreaming = () => {
    abortControllerRef.current?.abort();
  };

  const handleSynthesizeThread = async () => {
    if (!activeThread || activeThread.messages.length === 0 || isSynthesizing) {
      return;
    }
    setBriefPanelOpen(true);
    setIsSynthesizing(true);
    setSynthesizeError(null);

    try {
      const sparkHeaders = await buildSparkApiHeaders();
      const res = await fetch('/api/synthesize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...sparkHeaders },
        body: JSON.stringify({
          messages: activeThread.messages
            .filter((m) => !m.isAnnouncement && m.text.trim().length > 0)
            .map((m) => ({ role: m.role, text: m.text })),
          responseLanguage: preferences.responseLanguage,
        }),
      });

      const data = (await res.json()) as {
        brief?: BriefArtifact;
        error?: string;
      };

      if (!res.ok || !data.brief) {
        throw new Error(data.error || 'Failed to synthesize conversation.');
      }

      updateThread(activeThread.id, (t) => {
        const updated = {
          ...t,
          brief: data.brief,
          updatedAt: Date.now(),
        };
        persistThreadToCloud(updated);
        return updated;
      });
    } catch (err) {
      setSynthesizeError(
        err instanceof Error ? err.message : 'Unable to synthesize brief.'
      );
    } finally {
      setIsSynthesizing(false);
    }
  };

  const handlePinExcerpt = (text: string) => {
    if (!activeThread || !text.trim()) return;
    setBriefPanelOpen(true);
    updateThread(activeThread.id, (t) => {
      const updated = {
        ...t,
        pinnedExcerpts: [
          { id: createId(), text: text.trim(), createdAt: Date.now() },
          ...t.pinnedExcerpts,
        ],
        updatedAt: Date.now(),
      };
      persistThreadToCloud(updated);
      return updated;
    });
  };

  const handleRemovePinned = (excerptId: string) => {
    if (!activeThread) return;
    updateThread(activeThread.id, (t) => {
      const updated = {
        ...t,
        pinnedExcerpts: t.pinnedExcerpts.filter((p) => p.id !== excerptId),
      };
      persistThreadToCloud(updated);
      return updated;
    });
  };

  const handleCopyMessage = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMessageId(id);
      setTimeout(() => setCopiedMessageId(null), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleExportThread = () => {
    if (!activeThread || activeThread.messages.length === 0) return;
    const lines: string[] = [`# ${activeThread.title}\n`];
    for (const msg of activeThread.messages) {
      lines.push(
        `### ${msg.role === 'user' ? 'User' : 'Quora'}\n\n${msg.text}\n`
      );
      if (msg.sources && msg.sources.length > 0) {
        lines.push(
          `**Sources:**\n${msg.sources.map((s) => `- [${s.title}](${s.uri})`).join('\n')}\n`
        );
      }
    }
    const blob = new Blob([lines.join('\n')], {
      type: 'text/markdown;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const slug = activeThread.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    a.download = `${slug || 'quora-thread'}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleExportAllThreads = () => {
    const nonEmpty = threads.filter((t) => t.messages.length > 0);
    if (nonEmpty.length === 0) return;
    const sections = nonEmpty.map((t) => {
      const msgs = t.messages.map((m) =>
        `### ${m.role === 'user' ? 'User' : m.isAnnouncement ? 'Owner (Verified)' : 'Quora'}\n\n${m.text}\n`
      );
      return `# ${t.title}\n\n${msgs.join('\n')}`;
    });
    const blob = new Blob([sections.join('\n---\n\n')], {
      type: 'text/markdown;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'quora-conversations-export.md';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleClearAllThreads = () => {
    if (isStreaming) {
      abortControllerRef.current?.abort();
    }
    if (authUser) {
      const toDelete = Array.from(syncedThreadIdsRef.current);
      syncedThreadIdsRef.current.clear();
      for (const tid of toDelete) {
        void deleteThreadFromFirestore(authUser.uid, tid).catch(reportSyncError);
      }
    }
    const fresh = createEmptyThread('assistant', preferences.defaultDepth);
    setThreads([fresh]);
    setActiveThreadId(fresh.id);
    setInput('');
    setPendingAttachments([]);
    setSynthesizeError(null);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleComposerSubmit();
    }
  };

  const handleDiscussSummaryInChat = (summary: TextSummaryResult) => {
    const primary = summary.takeaways.filter((t) => t.priority === 'primary');
    const supporting = summary.takeaways.filter((t) => t.priority !== 'primary');

    const sections: string[] = [`**Overview:** ${summary.overview}`];
    if (primary.length > 0) {
      sections.push(
        `### Most Important Takeaways\n${primary
          .map((t) => `- **${t.headline}:** ${t.detail}`)
          .join('\n')}`
      );
    }
    if (supporting.length > 0) {
      sections.push(
        `### Supporting Points\n${supporting
          .map((t) => `- **${t.headline}:** ${t.detail}`)
          .join('\n')}`
      );
    }

    const now = Date.now();
    const newThread: Thread = {
      id: createId(),
      title: summary.title,
      mode: 'assistant',
      reasoningDepth: 'balanced',
      messages: [
        {
          id: createId(),
          role: 'model',
          mode: 'assistant',
          text: sections.join('\n\n'),
          createdAt: now,
          latencyMs: summary.latencyMs,
        },
      ],
      pinnedExcerpts: [],
      createdAt: now,
      updatedAt: now,
    };

    setThreads((prev) => [newThread, ...prev]);
    setActiveThreadId(newThread.id);
    setWorkspaceView('chat');
    persistThreadToCloud(newThread);
    setTimeout(() => textareaRef.current?.focus(), 60);
  };

  const handleAddTasks = (newTasks: SmartTask[]) => {
    setTasks((prev) => [...newTasks, ...prev]);
    if (authUser) {
      for (const task of newTasks) {
        void createTaskInFirestore(authUser.uid, task).catch(reportSyncError);
      }
    }
  };

  const handleToggleTask = (id: string) => {
    let nextCompleted: boolean | undefined;
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id !== id) return t;
        nextCompleted = !t.completed;
        return { ...t, completed: nextCompleted };
      })
    );
    if (authUser && nextCompleted !== undefined) {
      void updateTaskInFirestore(authUser.uid, id, {
        completed: nextCompleted,
      }).catch(reportSyncError);
    }
  };

  const handleChangeTaskPriority = (id: string, priority: TaskPriority) => {
    setTasks((prev) =>
      prev.map((t) => (t.id === id ? { ...t, priority } : t))
    );
    if (authUser) {
      void updateTaskInFirestore(authUser.uid, id, { priority }).catch(reportSyncError);
    }
  };

  const handleDeleteTask = (id: string) => {
    setTasks((prev) => prev.filter((t) => t.id !== id));
    if (authUser) {
      void deleteTaskFromFirestore(authUser.uid, id).catch(reportSyncError);
    }
  };

  const handleClearCompletedTasks = () => {
    const completedIds = tasks.filter((t) => t.completed).map((t) => t.id);
    setTasks((prev) => prev.filter((t) => !t.completed));
    if (authUser) {
      for (const id of completedIds) {
        void deleteTaskFromFirestore(authUser.uid, id).catch(reportSyncError);
      }
    }
  };

  const handleBreakDownTaskInChat = (task: SmartTask) => {
    if (isStreaming) {
      abortControllerRef.current?.abort();
    }

    const now = Date.now();
    const promptText = [
      `Help me plan and execute this task step by step:`,
      `- Task: ${task.title}`,
      `- Category: ${task.category}`,
      `- Priority: ${task.priority} (${task.priorityReason})`,
      `- Target duration: ${task.suggestedDurationMinutes} minutes (${task.suggestedWindow})`,
      `- Suggested next step: ${task.nextStep}`,
      ``,
      `Give me a concise, practical checklist with time blocks and potential blockers to watch out for.`,
    ].join('\n');

    const userMessage: ChatMessage = {
      id: createId(),
      role: 'user',
      text: promptText,
      createdAt: now,
    };

    const newThread: Thread = {
      id: createId(),
      title: task.title,
      mode: 'assistant',
      reasoningDepth: 'balanced',
      messages: [userMessage],
      pinnedExcerpts: [],
      createdAt: now,
      updatedAt: now,
    };

    setThreads((prev) => [newThread, ...prev]);
    setActiveThreadId(newThread.id);
    setWorkspaceView('chat');
    void streamConversation(newThread.id, [userMessage], 'assistant', 'balanced');
  };

  const activeApp = useMemo(
    () =>
      activeAppId
        ? apps.find((a) => a.id === activeAppId) ??
          AI_EXAMPLE_APPS.find((e) => e.id === activeAppId) ??
          null
        : null,
    [apps, activeAppId]
  );

  const handleStopBuild = () => {
    buildAbortControllerRef.current?.abort();
  };

  const handleBuildApp = async (overridePrompt?: string) => {
    if (isBuildingApp) return;

    const promptText = (overridePrompt ?? input).trim();
    const attachmentsToSend = overridePrompt ? [] : pendingAttachments;
    if (!promptText && attachmentsToSend.length === 0) return;

    const targetExisting = overridePrompt ? null : activeApp;
    const isTargetBuiltinExample = Boolean(
      targetExisting && AI_EXAMPLE_APPS.some((e) => e.id === targetExisting.id)
    );

    setWorkspaceView('build');
    setIsBuildingApp(true);
    setBuildAppError(null);
    setBuildStreamState({
      prompt: promptText || 'App from attachment',
      title: targetExisting?.title || 'Building app...',
      description: '',
      steps: [],
      activeStepIndex: 0,
      streamedCode: '',
      streamedNotes: '',
      phase: 'planning',
    });

    if (!overridePrompt) {
      setInput('');
      setPendingAttachments([]);
      setAttachmentError(null);
    }

    const controller = new AbortController();
    buildAbortControllerRef.current = controller;

    try {
      const sparkHeaders = await buildSparkApiHeaders();
      const res = await fetch('/api/apps/build/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...sparkHeaders },
        body: JSON.stringify({
          prompt: promptText,
          currentCode: targetExisting?.code ?? '',
          currentTitle: targetExisting?.title ?? '',
          reasoningDepth: activeThread?.reasoningDepth ?? 'balanced',
          attachments: attachmentsToSend.map((a) => ({
            name: a.name,
            mimeType: a.mimeType,
            kind: a.kind,
            data: a.data,
          })),
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || `Failed to build app (${res.status}).`);
      }

      if (!res.body) {
        throw new Error('Build stream unavailable.');
      }

      interface CompletedAppPayload {
        title: string;
        description: string;
        code: string;
        steps?: string[];
        notes?: string;
        latencyMs?: number;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let completedApp: CompletedAppPayload | null = null;

      const processBuildEvent = (rawEvent: string): CompletedAppPayload | null => {
        const line = rawEvent
          .split('\n')
          .find((l) => l.startsWith('data: '));
        if (!line) return null;

        let evt: {
          type: string;
          phase?: 'planning' | 'coding' | 'done';
          title?: string;
          description?: string;
          steps?: string[];
          activeIndex?: number;
          text?: string;
          error?: string;
          app?: CompletedAppPayload;
        };
        try {
          evt = JSON.parse(line.slice(6));
        } catch {
          return null;
        }

        if (evt.type === 'phase' && evt.phase) {
          setBuildStreamState((prev) =>
            prev ? { ...prev, phase: evt.phase ?? prev.phase } : prev
          );
        } else if (evt.type === 'plan') {
          setBuildStreamState((prev) =>
            prev
              ? {
                  ...prev,
                  title: evt.title || prev.title,
                  description: evt.description ?? prev.description,
                  steps: Array.isArray(evt.steps) ? evt.steps : prev.steps,
                  activeStepIndex: 0,
                  phase: 'coding',
                }
              : prev
          );
        } else if (evt.type === 'step' && typeof evt.activeIndex === 'number') {
          const nextIdx = evt.activeIndex;
          setBuildStreamState((prev) =>
            prev
              ? {
                  ...prev,
                  activeStepIndex: Math.max(prev.activeStepIndex, nextIdx),
                }
              : prev
          );
        } else if (evt.type === 'code_delta' && evt.text) {
          const delta = evt.text;
          setBuildStreamState((prev) =>
            prev
              ? {
                  ...prev,
                  phase: 'coding',
                  streamedCode: prev.streamedCode + delta,
                }
              : prev
          );
        } else if (evt.type === 'notes_delta' && evt.text) {
          const delta = evt.text;
          setBuildStreamState((prev) =>
            prev
              ? {
                  ...prev,
                  streamedNotes: prev.streamedNotes + delta,
                }
              : prev
          );
        } else if (evt.type === 'done' && evt.app) {
          return evt.app;
        } else if (evt.type === 'error') {
          throw new Error(evt.error || 'App generation failed.');
        }
        return null;
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          buffer += decoder.decode();
          if (buffer.trim()) {
            for (const trailing of buffer.split('\n\n')) {
              if (trailing.trim()) {
                const doneApp = processBuildEvent(trailing);
                if (doneApp) completedApp = doneApp;
              }
            }
          }
          break;
        }

        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() ?? '';

        for (const rawEvent of events) {
          const doneApp = processBuildEvent(rawEvent);
          if (doneApp) completedApp = doneApp;
        }
      }

      if (!completedApp) {
        throw new Error('App build ended before finishing. Please try again.');
      }

      const builtPayload = completedApp;
      const now = Date.now();
      if (targetExisting && !isTargetBuiltinExample) {
        const updatedApp: BuiltApp = {
          ...targetExisting,
          title: builtPayload.title || targetExisting.title,
          description: builtPayload.description || targetExisting.description,
          prompt: promptText || targetExisting.prompt,
          code: builtPayload.code,
          updatedAt: now,
          latencyMs: builtPayload.latencyMs,
          buildSteps: builtPayload.steps,
          buildNotes: builtPayload.notes,
        };
        setApps((prev) =>
          prev.map((a) => (a.id === updatedApp.id ? updatedApp : a))
        );
        if (authUser) {
          const knownExists = syncedAppIdsRef.current.has(updatedApp.id);
          void upsertAppInFirestore(authUser.uid, updatedApp, knownExists)
            .then(() => {
              syncedAppIdsRef.current.add(updatedApp.id);
            })
            .catch(reportSyncError);
        }
      } else {
        const createdApp: BuiltApp = {
          id: createId(),
          title: builtPayload.title || 'Custom App',
          prompt: promptText || 'App from attachment',
          description: builtPayload.description || '',
          code: builtPayload.code,
          createdAt: now,
          updatedAt: now,
          latencyMs: builtPayload.latencyMs,
          buildSteps: builtPayload.steps,
          buildNotes: builtPayload.notes,
        };
        setApps((prev) => [createdApp, ...prev]);
        setActiveAppId(createdApp.id);
        if (authUser) {
          void upsertAppInFirestore(authUser.uid, createdApp, false)
            .then(() => {
              syncedAppIdsRef.current.add(createdApp.id);
            })
            .catch(reportSyncError);
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      setBuildAppError(
        err instanceof Error ? err.message : 'Unable to build app.'
      );
    } finally {
      buildAbortControllerRef.current = null;
      setIsBuildingApp(false);
      setBuildStreamState(null);
    }
  };

  const handleDeleteApp = (id: string) => {
    setApps((prev) => prev.filter((a) => a.id !== id));
    if (activeAppId === id) {
      setActiveAppId(null);
    }
    if (authUser && syncedAppIdsRef.current.has(id)) {
      syncedAppIdsRef.current.delete(id);
      void deleteAppFromFirestore(authUser.uid, id).catch(reportSyncError);
    }
  };

  const handleCustomizeGameInBuilder = (game: SparkGameEntry) => {
    const converted = sparkGameToBuiltApp(game);
    const existing = apps.find((a) => a.id === converted.id);
    if (!existing) {
      setApps((prev) => [converted, ...prev]);
    }
    setActiveAppId(converted.id);
    setBuildAppError(null);
    setWorkspaceView('build');
  };

  const handleComposerSubmit = () => {
    if (workspaceView === 'build') {
      void handleBuildApp();
    } else {
      void handleSend();
    }
  };

  const activeTopTab: 'study' | 'arcade' =
    workspaceView === 'games' ? 'arcade' : 'study';

  const handleSelectStudyTab = () => {
    setWorkspaceView('chat');
  };

  const handleSelectArcadeTab = () => {
    setWorkspaceView('games');
  };


  const isCloudUserForcedOffline = Boolean(
    authReady && authUser && !isOwnerAdmin && effectiveMyUserAccess?.forceOffline
  );
  const isLocalUserForcedOffline = Boolean(
    authReady &&
      !isOwnerAdmin &&
      localAccountProfile &&
      (localOfflineStatus?.forceOffline || effectiveMyUserAccess?.forceOffline)
  );

  if (isCloudUserForcedOffline || isLocalUserForcedOffline) {
    const offlineReason = isCloudUserForcedOffline
      ? effectiveMyUserAccess?.reason
      : localOfflineStatus?.reason || effectiveMyUserAccess?.reason;
    const signedInLabel = effectiveAccountProfile?.username
      ? `@${effectiveAccountProfile.username}`
      : effectiveAccountProfile?.displayName ||
        authUser?.email ||
        authUser?.uid ||
        'Quora User';

    return (
      <div
        className={`flex h-dvh w-full flex-col overflow-hidden ${
          isPurpleGalaxy
            ? 'spark-purple-galaxy text-purple-50'
            : 'bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100'
        }`}
      >
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-red-200 bg-red-50 px-4 py-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/60 dark:text-red-200">
          <div className="flex min-w-0 items-center gap-2">
            <PowerOff className="h-3.5 w-3.5 shrink-0" />
            <span className="min-w-0 truncate">
              Account workspace features paused for <strong>{signedInLabel}</strong>
              {offlineReason ? ` — ${offlineReason}` : ''}. Quotam AI Q&amp;A remains open.
            </span>
          </div>
          <button
            type="button"
            onClick={() => void signOutAccount()}
            className="shrink-0 rounded-md border border-red-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-800 transition-colors hover:bg-red-100 dark:border-red-800 dark:bg-red-950 dark:text-red-100 dark:hover:bg-red-900"
          >
            Sign Out
          </button>
        </div>
        <ChatInterface
          messages={activeThread?.messages ?? []}
          input={input}
          onInputChange={setInput}
          onSend={() => void handleSend()}
          isStreaming={isStreaming}
          onStopStreaming={handleStopStreaming}
          autoScroll={preferences.autoScroll}
          isPurpleGalaxy={isPurpleGalaxy}
          userDisplayName={effectiveAccountProfile?.displayName || 'You'}
          assistantDisplayName={activePersona.label}
          messagesEndRef={messagesEndRef}
          emptyState={
            <div className="mx-auto flex min-h-full max-w-2xl flex-col items-center justify-center py-10 text-center">
              <p className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
                {activePersona.label}
              </p>
              <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                {activePersona.description}
              </p>
            </div>
          }
          renderAssistantMessage={(msg, { isThisStreaming }) =>
            msg.error ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                <span className="min-w-0 flex-1">{msg.error}</span>
                <button
                  type="button"
                  disabled={isStreaming}
                  onClick={() => void handleRegenerate(msg.id)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-red-300 bg-white px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-50"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Retry</span>
                </button>
              </div>
            ) : msg.text ? (
              <MarkdownRenderer content={msg.text} />
            ) : isThisStreaming ? (
              <ThinkingAnimation purpleGalaxy={isPurpleGalaxy} preset="chat" />
            ) : null
          }
        />
      </div>
    );
  }

  return (
    <div
      className={`relative flex h-dvh w-full overflow-hidden ${
        isPurpleGalaxy
          ? 'spark-purple-galaxy spark-galaxy-shell text-purple-50'
          : 'bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100'
      } ${equippedSkin ? 'spark-skin-shell' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragging(false);
      }}
      onDrop={handleDrop}
    >
      {equippedSkin && (
        <div
          data-skin-backdrop="true"
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0"
        >
          <img
            src={equippedSkin.imageUrl}
            alt=""
            className="h-full w-full object-cover"
          />
          <div
            className={`absolute inset-0 ${
              isPurpleGalaxy
                ? 'bg-[#09051f]/65'
                : 'bg-white/72 dark:bg-slate-950/74'
            }`}
          />
        </div>
      )}

      {/* Left Navigation Sidebar */}
      <Sidebar
        threads={threads}
        activeThreadId={activeThread?.id ?? ''}
        activeView={workspaceView}
        onSelectView={(view) => {
          if (view === 'admin' && !hasAdminAccess) return;
          setWorkspaceView(view === 'quotam' ? 'chat' : view);
        }}
        onSelectThread={(id) => {
          setActiveThreadId(id);
          setWorkspaceView('chat');
          setSynthesizeError(null);
        }}
        onNewThread={handleNewThread}
        onRenameThread={handleRenameThread}
        onDeleteThread={handleDeleteThread}
        theme={theme}
        onSetTheme={(nextTheme) => setTheme(nextTheme)}
        onToggleTheme={() =>
          setTheme((prev) =>
            prev === 'light' ? 'dark' : prev === 'dark' ? 'galaxy' : 'light'
          )
        }
        purpleGalaxy={isPurpleGalaxy}
        account={effectiveAccountProfile}
        authReady={authReady}
        isOwnerAdmin={isOwnerAdmin}
        isGiftedAdmin={isGiftedAdmin}
        allFeaturesUnlocked={allFeaturesUnlocked}
        adminPassExpiresAtMs={adminPassExpiresAtMs}
        sparkUpgraded={isOwnerAdmin || sparkUpgraded}
        verifiedBadge={effectiveVerifiedBadge}
        onOpenAuth={() => setAuthModalOpen(true)}
        onOpenSettings={() => openSettingsToTab('general')}
        onOpenBalance={() => openSettingsToTab('balance')}
        friendsUnreadCount={friendsUnreadCount}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
      />

      {/* Main Workspace Column */}
      <div
        className={`relative flex min-h-0 min-w-0 flex-1 flex-col ${
          isPurpleGalaxy || equippedSkin ? 'bg-transparent' : 'bg-white dark:bg-slate-950'
        }`}
      >
        {/* Top Bar: ≡ | Quotam AI / Arcade | Admin | Friends | Inbox | Account */}
        <header
          className={`relative flex h-14 shrink-0 items-stretch justify-between gap-1 border-b ${
            isPurpleGalaxy
              ? 'galaxy-surface border-purple-400/25'
              : 'border-slate-300 bg-white dark:border-slate-800 dark:bg-slate-950'
          }`}
        >
          {/* Left hamburger menu */}
          <div className="flex shrink-0 items-center pl-2 pr-1 sm:pl-4 sm:pr-2">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
          </div>

          {/* Diagonal Split Tabs: Quotam AI / Arcade */}
          <div
            role="tablist"
            aria-label="Workspace mode"
            className="flex min-w-0 flex-1 max-w-md items-stretch"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTopTab === 'study'}
              onClick={handleSelectStudyTab}
              className={`relative flex min-w-0 flex-1 items-center justify-center px-2 font-display text-sm font-medium transition-colors sm:px-4 sm:text-base whitespace-nowrap ${
                activeTopTab === 'study'
                  ? 'text-slate-950 dark:text-white'
                  : 'text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-300'
              }`}
            >
              <span>Quotam AI</span>
              {activeTopTab === 'study' && (
                <span
                  aria-hidden="true"
                  className="absolute right-2 bottom-0 left-1 h-[2.5px] bg-slate-900 sm:right-4 sm:left-2 dark:bg-slate-100"
                />
              )}
            </button>

            {/* Diagonal slash separator matching sketch */}
            <div
              aria-hidden="true"
              className="flex w-5 shrink-0 items-stretch justify-center select-none sm:w-7"
            >
              <svg
                viewBox="0 0 28 56"
                preserveAspectRatio="none"
                className="h-full w-full text-slate-300 dark:text-slate-700"
              >
                <line
                  x1="25"
                  y1="0"
                  x2="3"
                  y2="56"
                  stroke="currentColor"
                  strokeWidth="1.5"
                />
              </svg>
            </div>

            <button
              type="button"
              role="tab"
              aria-selected={activeTopTab === 'arcade'}
              onClick={handleSelectArcadeTab}
              className={`relative flex min-w-0 flex-1 items-center justify-center px-2 font-display text-sm font-medium transition-colors sm:px-4 sm:text-base whitespace-nowrap ${
                activeTopTab === 'arcade'
                  ? 'text-slate-950 dark:text-white'
                  : 'text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-300'
              }`}
            >
              <span>Arcade</span>
              {activeTopTab === 'arcade' && (
                <span
                  aria-hidden="true"
                  className="absolute right-1 bottom-0 left-2 h-[2.5px] bg-slate-900 sm:right-2 sm:left-4 dark:bg-slate-100"
                />
              )}
            </button>
          </div>

          {/* Minimal Account Button (+ Owner or Gifted Admin launcher) on top right */}
          <div className="flex shrink-0 items-center gap-0.5 pr-2 pl-1 sm:gap-1 sm:pr-4 sm:pl-2">
            {hasAdminAccess && (
              <button
                type="button"
                onClick={() =>
                  setWorkspaceView((prev) => (prev === 'admin' ? 'chat' : 'admin'))
                }
                aria-label={
                  isGiftedAdmin && !isOwnerAdmin
                    ? 'Gifted Admin Panel'
                    : 'Owner Admin Panel'
                }
                title={
                  isGiftedAdmin && !isOwnerAdmin
                    ? 'Gifted Admin Panel (cannot gift others)'
                    : 'Owner Admin Panel'
                }
                className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-none border px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  workspaceView === 'admin'
                    ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 hover:text-slate-950 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white'
                }`}
              >
                {isGiftedAdmin && !isOwnerAdmin ? (
                  <Gift className="h-4 w-4 shrink-0 text-amber-500 dark:text-amber-400" />
                ) : (
                  <ShieldCheck className="h-4 w-4 shrink-0" />
                )}
                <span className="hidden sm:inline">
                  {isGiftedAdmin && !isOwnerAdmin
                    ? allFeaturesUnlocked
                      ? 'Full Admin'
                      : adminPassExpiresAtMs
                        ? 'Admin Pass'
                        : 'Gifted Admin'
                    : 'Admin'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                setWorkspaceView((prev) => (prev === 'friends' ? 'chat' : 'friends'))
              }
              aria-label={
                friendsUnreadCount > 0
                  ? `Friends & Messages (${friendsUnreadCount} unread)`
                  : 'Friends & Messages'
              }
              title="Friends, QR Add & Study Messages"
              className={`relative inline-flex h-9 items-center gap-1 rounded-lg px-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                workspaceView === 'friends'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
              }`}
            >
              <Users className="h-4 w-4 shrink-0" />
              {friendsUnreadCount > 0 && (
                <span className="rounded bg-blue-600 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                  {friendsUnreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => openSettingsToTab('inbox')}
              disabled={!authReady}
              aria-label={unreadMailCount > 0 ? `Inbox (${unreadMailCount} unread)` : 'Inbox'}
              title={unreadMailCount > 0 ? `${unreadMailCount} unread mail` : 'Mail Inbox'}
              className="relative inline-flex h-9 items-center gap-1 rounded-lg px-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950 disabled:opacity-60 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white whitespace-nowrap shrink-0"
            >
              <Mail className="h-4 w-4 shrink-0" />
              {unreadMailCount > 0 && (
                <span className="rounded bg-blue-600 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                  {unreadMailCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              disabled={!authReady}
              aria-label={
                effectiveAccountProfile
                  ? `Account: ${effectiveAccountProfile.displayName}`
                  : 'Sign in to Quora account'
              }
              title={
                effectiveAccountProfile
                  ? effectiveAccountProfile.username
                    ? `@${effectiveAccountProfile.username}`
                    : effectiveAccountProfile.displayName
                  : 'Quora Account'
              }
              className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950 disabled:opacity-60 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white whitespace-nowrap shrink-0"
            >
              <UserIcon className="h-4 w-4 shrink-0" />
              {effectiveAccountProfile && (
                <span className="hidden max-w-[110px] truncate sm:inline">
                  {effectiveAccountProfile.username
                    ? `@${effectiveAccountProfile.username}`
                    : effectiveAccountProfile.displayName}
                </span>
              )}
            </button>
          </div>
        </header>

        {workspaceConfig?.maintenanceMode && !hasAdminAccess && (
          <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-xs font-medium text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
            Quora is currently undergoing scheduled maintenance by the owner. Some features may be limited.
          </div>
        )}

        {syncNotice && (
          <div
            role="status"
            className="flex items-center justify-between gap-3 border-b border-amber-200/80 bg-amber-50/90 px-4 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200"
          >
            <span className="truncate">{syncNotice}</span>
            <button
              type="button"
              onClick={() => setSyncNotice(null)}
              aria-label="Dismiss sync notice"
              className="shrink-0 rounded p-0.5 text-amber-700 transition-colors hover:bg-amber-100 hover:text-amber-950 dark:text-amber-300 dark:hover:bg-amber-900/60 dark:hover:text-amber-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {(workspaceConfig?.announcementBanner?.trim() ||
          workspaceConfig?.chatAnnouncementText?.trim()) && (() => {
          const bannerText = workspaceConfig?.announcementBanner?.trim() || '';
          const chatText = workspaceConfig?.chatAnnouncementText?.trim() || '';
          const entries: Array<{
            key: string;
            sender: string;
            verified: boolean;
            badgeLabel: string;
            text: string;
          }> = [];
          const stripEmailSender = (raw: string | undefined | null, fallback = 'Sm5nix') => {
            const s = typeof raw === 'string' ? raw.trim() : '';
            if (!s || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) return fallback;
            return s;
          };
          if (chatText) {
            entries.push({
              key: 'chat-ann',
              sender: stripEmailSender(
                workspaceConfig?.chatAnnouncementBy || workspaceConfig?.updatedBy,
                'Sm5nix'
              ),
              verified: workspaceConfig?.chatAnnouncementByVerified !== false,
              badgeLabel:
                workspaceConfig?.chatAnnouncementByBadgeLabel || 'Verified Owner',
              text: chatText,
            });
          }
          if (bannerText && bannerText !== chatText) {
            entries.push({
              key: 'banner-ann',
              sender: stripEmailSender(
                workspaceConfig?.announcementBannerBy || workspaceConfig?.updatedBy,
                'Sm5nix'
              ),
              verified: workspaceConfig?.announcementBannerByVerified !== false,
              badgeLabel:
                workspaceConfig?.announcementBannerByBadgeLabel || 'Verified Owner',
              text: bannerText,
            });
          }
          return (
            <div className="divide-y divide-blue-200/70 border-b border-blue-200 bg-blue-50/75 dark:divide-blue-900/50 dark:border-blue-900/60 dark:bg-blue-950/35">
              {entries.map((entry) => (
                <div
                  key={entry.key}
                  className="flex items-center justify-center gap-1.5 px-4 py-2 text-center text-xs leading-snug text-slate-900 dark:text-slate-100"
                >
                  <Megaphone className="h-3.5 w-3.5 shrink-0 text-[#1877F2]" />
                  <span className="min-w-0 break-words">
                    <span className="inline-flex items-center gap-1 align-baseline font-display font-semibold text-slate-950 dark:text-white">
                      <span>{entry.sender}</span>
                      {entry.verified && (
                        <VerifiedBadge
                          className="h-3.5 w-3.5 translate-y-[0.5px]"
                          label={entry.badgeLabel}
                        />
                      )}
                      <span>:</span>
                    </span>{' '}
                    <span className="text-slate-800 dark:text-slate-100">
                      {entry.text}
                    </span>
                  </span>
                </div>
              ))}
            </div>
          );
        })()}

        {adminAbuseInfo.active && workspaceView !== 'abuse' && (
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-indigo-400/40 bg-gradient-to-r from-[#1d4ed8] via-[#4338ca] to-[#7e22ce] px-4 py-2 text-xs text-white">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <Zap className="h-3.5 w-3.5 text-indigo-100" />
              <span>
                Admin Abuse Live
                {adminAbuseInfo.scheduledActive && !adminAbuseInfo.manualActive
                  ? ' (Saturday 5:00–6:00 PM PT)'
                  : ''}
                !
              </span>
            </span>
            <span className="text-indigo-50">
              Unlimited AI Photos +{' '}
              {Math.max(1, Math.round(2 * Math.max(0.1, effectiveActiveMultiplier))).toLocaleString()}{' '}
              {Math.max(1, Math.round(2 * Math.max(0.1, effectiveActiveMultiplier))) === 1 ? 'Pt' : 'Pts'}
              {effectiveActiveMultiplier !== 1 ? ` (${effectiveActiveMultiplier}x Boost)` : ''}
              <span className="font-mono">
                {` (${effectiveAbuseTokens.toLocaleString()}T · ${effectiveAbusePoints.toLocaleString()} pts)`}
              </span>
              {adminAbuseInfo.note ? ` · ${adminAbuseInfo.note}` : ''}
            </span>
            {abuseCanClaim && (
              <button
                type="button"
                onClick={() => void handleClaimAbuseTokens()}
                className="rounded-md bg-white px-2.5 py-0.5 text-[11px] font-semibold text-indigo-950 hover:bg-indigo-50"
              >
                Claim +{Math.max(1, Math.round(2 * Math.max(0.1, effectiveActiveMultiplier))).toLocaleString()}{' '}
                {Math.max(1, Math.round(2 * Math.max(0.1, effectiveActiveMultiplier))) === 1 ? 'pt' : 'pts'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setWorkspaceView('abuse')}
              className="inline-flex items-center gap-1 rounded-md border border-white/30 bg-white/15 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-white/25"
            >
              <Zap className="h-3 w-3" />
              <span>Admin Abuse</span>
            </button>
            <button
              type="button"
              onClick={() => openSettingsToTab('balance')}
              className="inline-flex items-center gap-1 rounded-md border border-white/30 bg-white/15 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-white/25"
            >
              <Wallet className="h-3 w-3" />
              <span>My Balance</span>
            </button>
          </div>
        )}

        {workspaceView === 'admin' && hasAdminAccess ? (
          <AdminView
            isOwner={isOwnerAdmin}
            isGiftedAdmin={isGiftedAdmin}
            allFeaturesUnlocked={allFeaturesUnlocked}
            adminPassExpiresAtMs={adminPassExpiresAtMs}
            adminPassCostTokens={adminPassCostTokens}
            featureUnlockConfigured={featureUnlockConfigured}
            tokensBalance={effectiveAbuseTokens}
            currentUserUid={effectiveIdentityUid}
            ownerEmail={(() => {
              const rawName = effectiveAccountProfile?.displayName?.trim() || '';
              if (rawName && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawName)) return rawName;
              if (effectiveAccountProfile?.username) return `@${effectiveAccountProfile.username}`;
              return isOwnerAdmin ? 'Sm5nix' : 'Admin';
            })()}
            ownerDisplayName={(() => {
              const rawName = effectiveAccountProfile?.displayName?.trim() || '';
              if (rawName && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawName)) return rawName;
              if (effectiveAccountProfile?.username) return effectiveAccountProfile.username;
              return isOwnerAdmin ? 'Sm5nix' : 'Admin';
            })()}
            workspaceConfig={workspaceConfig}
            defaultLimits={effectiveDefaultLimits}
            ownerLimits={effectiveOwnerLimits}
            myDailyUsage={currentDailyUsage}
            serverAdminAbuse={serverAdminAbuse}
            onBuyAdminPass={handleBuyAdminPass}
            onFeaturesUnlocked={async () => {
              await refreshServerWorkspaceState();
            }}
            onRefreshAbuseStatus={async () => {
              await Promise.all([
                refreshAdminAbuse(),
                refreshServerWorkspaceState(),
                refreshPaidTokenBalance(),
              ]);
            }}
            onAdminAbuseStarted={() => {
              setAbuseClockMs(Date.now());
              setWorkspaceView('chat');
            }}
            onResetMyUsage={async () => {
              await resetServerUserChatWindow(effectiveIdentityUid || undefined);
              setChatWindow((prev) => {
                const cleared: LocalChatWindowState = {
                  ...EMPTY_CHAT_WINDOW,
                  bonusChatLimit: prev.bonusChatLimit,
                };
                saveLocalChatWindow(effectiveIdentityUid, cleared);
                return cleared;
              });
              if (authUser && !localAccountProfile) {
                const reset = await resetUserDailyUsage(
                  authUser.uid,
                  getTodayDateKey()
                );
                setCloudDailyUsage(reset);
              } else {
                const reset: UserDailyUsage = {
                  dateKey: getTodayDateKey(),
                  ownerId: effectiveIdentityUid || 'guest',
                  photosUsed: 0,
                  videosUsed: 0,
                  chatsUsed: 0,
                };
                saveGuestDailyUsage(reset);
                setGuestDailyUsage(reset);
              }
            }}
            onOpenAuth={() => setAuthModalOpen(true)}
            onSkinsUpdated={() => {
              void refreshBackgroundSkins();
              void refreshPaidTokenBalance();
            }}
          />
        ) : workspaceView === 'friends' ? (
          <FriendsView
            account={effectiveAccountProfile}
            verifiedLabel={isOwnerAdmin ? 'Verified Owner' : effectiveVerifiedBadge?.label}
            initialFriendTarget={pendingAddFriendTarget}
            onConsumeInitialTarget={() => setPendingAddFriendTarget(null)}
            onAccountUpdated={(profile) => {
              if (profile.uid.startsWith('local_')) {
                setLocalAccountProfile(profile);
              } else {
                setAccountProfile(profile);
              }
            }}
            onOpenAuth={() => setAuthModalOpen(true)}
            onUnreadCountChange={setFriendsUnreadCount}
            onAskSparkInStudy={(studyPrompt) => {
              const fresh = createEmptyThread('assistant', preferences.defaultDepth);
              fresh.title = 'Study with Friend';
              setThreads((prev) => [fresh, ...prev]);
              setActiveThreadId(fresh.id);
              setWorkspaceView('chat');
              setInput(studyPrompt);
              setTimeout(() => textareaRef.current?.focus(), 60);
            }}
            onSendTypingSignal={sendFriendTypingSignal}
            lastSocketSignal={lastFriendSocketSignal}
            wsConnected={friendsWsConnected}
          />
        ) : workspaceView === 'games' ? (
          <GamesView
            selectedGameId={selectedArcadeGameId}
            onSelectGameId={setSelectedArcadeGameId}
            onCustomizeInBuilder={handleCustomizeGameInBuilder}
            onBuildCustomGame={(prompt) => void handleBuildApp(prompt)}
            account={effectiveAccountProfile}
            chessProfile={effectiveChessProfile}
            onRecordChessResult={handleRecordChessResult}
            onOpenAuth={() => setAuthModalOpen(true)}
            purpleGalaxy={isPurpleGalaxy}
            abuseTokens={effectiveAbuseTokens}
            abusePoints={effectiveAbusePoints}
            activeMultiplier={effectiveActiveMultiplier}
            adminAbuseActive={adminAbuseInfo.active}
            abuseCanClaim={abuseCanClaim}
            onClaimAbuseTokens={handleClaimAbuseTokens}
            onOpenBalanceSettings={() => openSettingsToTab('balance')}
            arcadeMatchStatus={arcadeMatchStatus}
            onStartArcadeMatch={handleStartArcadeMatch}
            onRefreshArcadeMatchStatus={refreshArcadeMatchStatus}
          />
        ) : workspaceView === 'media' ? (
          <MediaStudioView
            items={mediaItems}
            limits={effectiveLimits}
            dailyUsage={currentDailyUsage}
            isOwnerAdmin={isOwnerAdmin}
            adminAbuseActive={adminAbuseInfo.active}
            adminAbuseUntilMs={adminAbuseInfo.untilMs}
            adminAbuseNote={adminAbuseInfo.note}
            abuseWalletTokens={effectiveAbuseTokens}
            abuseWalletPoints={effectiveAbusePoints}
            activeMultiplier={effectiveActiveMultiplier}
            abuseCanClaim={abuseCanClaim}
            onClaimAbuseTokens={handleClaimAbuseTokens}
            onAbuseCreditConsumed={handleAbuseCreditConsumed}
            onAbuseActivityPointsEarned={handleAbuseActivityPointsEarned}
            onOpenBalanceSettings={() => openSettingsToTab('balance')}
            onRedeemCodeGuess={handleRedeemCodeGuess}
            activeTokenCode={activeMediaTokenCode}
            activeToken={activeMediaToken}
            onUnlockToken={handleUnlockMediaToken}
            onClearToken={handleClearMediaToken}
            getRequestHeaders={getMediaRequestHeaders}
            onTokenCreditConsumed={handleTokenCreditConsumed}
            onConsumePhotoQuota={() => recordUsage('photosUsed')}
            onConsumeVideoQuota={() => recordUsage('videosUsed')}
            onAddItem={handleAddMediaItem}
            onRemoveItem={handleRemoveMediaItem}
            onClearGallery={handleClearMediaGallery}
            onSendImageToChat={(item) => {
              if (item.kind !== 'image') return;
              const base64 = item.url.includes(',')
                ? item.url.split(',')[1]
                : item.url;
              const approxSize = Math.round((base64.length * 3) / 4);
              const att: Attachment = {
                id: createId(),
                name: `generated-${item.createdAt}.${item.mimeType.includes('jpeg') ? 'jpg' : 'png'}`,
                mimeType: item.mimeType || 'image/png',
                size: approxSize,
                kind: 'image',
                data: base64,
                previewUrl: item.url,
              };
              setPendingAttachments([att]);
              setWorkspaceView('chat');
              setInput(`Tell me about or help improve this image: ${item.prompt}`);
              setTimeout(() => textareaRef.current?.focus(), 60);
            }}
          />
        ) : workspaceView === 'content' ? (
          <ContentGeneratorView
            responseLanguage={preferences.responseLanguage}
            onRefineInChat={(title, formattedContent) => {
              const fresh = createEmptyThread('assistant');
              fresh.title = title;
              setThreads((prev) => [fresh, ...prev]);
              setActiveThreadId(fresh.id);
              setWorkspaceView('chat');
              setInput(
                `Help me refine and polish this draft:\n\n${formattedContent.slice(0, 6000)}`
              );
            }}
          />
        ) : workspaceView === 'summarizer' ? (
          <SummarizerView
            responseLanguage={preferences.responseLanguage}
            onDiscussInChat={handleDiscussSummaryInChat}
          />
        ) : workspaceView === 'tasks' ? (
          <TasksView
            tasks={tasks}
            responseLanguage={preferences.responseLanguage}
            onAddTasks={handleAddTasks}
            onToggleTask={handleToggleTask}
            onChangePriority={handleChangeTaskPriority}
            onDeleteTask={handleDeleteTask}
            onClearCompleted={handleClearCompletedTasks}
            onBreakDownInChat={handleBreakDownTaskInChat}
          />
        ) : workspaceView === 'dictionary' ? (
          <DictionaryView
            purpleGalaxy={isPurpleGalaxy}
            sparkUpgraded={sparkUpgraded}
            isOwnerAdmin={isOwnerAdmin}
            onOpenUpgrade={() => openSettingsToTab('balance')}
          />
        ) : workspaceView === 'translator' ? (
          <TranslatorView purpleGalaxy={isPurpleGalaxy} />
        ) : workspaceView === 'abuse' ? (
          <AdminAbuseView
            purpleGalaxy={isPurpleGalaxy}
            isOwnerAdmin={isOwnerAdmin}
            adminAbuseActive={adminAbuseInfo.active}
            adminAbuseUntilMs={adminAbuseInfo.untilMs}
            adminAbuseNote={adminAbuseInfo.note}
            countdownRemainingMs={adminAbuseInfo.countdownRemainingMs}
            isZeroHold={adminAbuseInfo.isZeroHold}
            canClaim={abuseCanClaim}
            abusePoints={effectiveAbusePoints}
            abuseTokens={effectiveAbuseTokens}
            activeMultiplier={effectiveActiveMultiplier}
            earningsBoost={serverAdminAbuse?.earningsBoost ?? null}
            onClaim={handleClaimAbuseTokens}
            onOpenWallet={() => openSettingsToTab('balance')}
            onOpenAdminPanel={hasAdminAccess ? () => setWorkspaceView('admin') : undefined}
            onAskPrompt={(prompt) => {
              setWorkspaceView('chat');
              void handleSend(prompt, 'assistant');
            }}
          />
        ) : (
        <>
        {(workspaceView === 'chat' || workspaceView === 'quotam') && (
          <div
            className={`flex shrink-0 items-center justify-between gap-2 border-b px-3 py-2 sm:px-6 ${
              isPurpleGalaxy
                ? 'border-purple-400/20 bg-purple-950/25'
                : 'border-slate-200/80 bg-slate-50/60 dark:border-slate-800/80 dark:bg-slate-950/70'
            }`}
          >
            <div ref={personaMenuWrapRef} className="relative min-w-0">
              <button
                type="button"
                onClick={() => setPersonaMenuOpen((open) => !open)}
                aria-haspopup="listbox"
                aria-expanded={personaMenuOpen}
                aria-label={`Select AI persona, currently ${activePersona.label}`}
                className={`inline-flex h-8 max-w-[min(320px,68vw)] items-center gap-2 rounded-lg border px-2.5 text-left text-xs font-medium transition-colors ${
                  isPurpleGalaxy
                    ? 'border-purple-400/35 bg-purple-950/50 text-white hover:bg-purple-900/55'
                    : 'border-slate-200 bg-white text-slate-900 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <ActivePersonaIcon className="h-3.5 w-3.5 shrink-0 opacity-85" />
                <span className="truncate font-display font-semibold whitespace-nowrap">
                  {activePersona.label}
                </span>
                <span className="hidden text-[11px] font-normal text-slate-500 sm:inline dark:text-slate-400 whitespace-nowrap">
                  · {activePersona.subtitle}
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 shrink-0 opacity-70 transition-transform duration-150 ${
                    personaMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {personaMenuOpen && (
                <div
                  role="listbox"
                  aria-label="Choose AI persona"
                  className={`absolute top-full left-0 z-30 mt-1.5 max-h-[min(70vh,420px)] w-[min(320px,calc(100vw-2rem))] overflow-y-auto rounded-xl border p-1.5 shadow-lg ${
                    isPurpleGalaxy
                      ? 'border-purple-400/35 bg-[#120933] text-purple-50'
                      : 'border-slate-200 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100'
                  }`}
                >
                  {AI_PERSONAS.map((persona) => {
                    const Icon = PERSONA_ICON_MAP[persona.id];
                    const isSelected = persona.id === activePersona.id;
                    return (
                      <button
                        key={persona.id}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => handleSelectPersona(persona.id)}
                        className={`flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
                          isSelected
                            ? isPurpleGalaxy
                              ? 'bg-purple-600/35 text-white'
                              : 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-white'
                            : isPurpleGalaxy
                              ? 'text-purple-100 hover:bg-purple-900/45'
                              : 'text-slate-800 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800/70'
                        }`}
                      >
                        <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-85" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold whitespace-nowrap">
                              {persona.label}
                            </span>
                            {isSelected && <Check className="h-3.5 w-3.5 shrink-0" />}
                          </div>
                          <p className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                            {persona.description}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={handleNewThread}
                disabled={isStreaming}
                className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-medium transition-colors disabled:opacity-40 whitespace-nowrap ${
                  isPurpleGalaxy
                    ? 'border-purple-400/30 bg-purple-950/40 text-purple-100 hover:bg-purple-900/50'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <Plus className="h-3 w-3" />
                <span>New chat</span>
              </button>
            </div>
          </div>
        )}
        {(workspaceView === 'chat' || workspaceView === 'quotam') &&
          (adminAbuseInfo.countdownRemainingMs > 0 || adminAbuseInfo.isZeroHold) &&
          (() => {
            const countdownText = adminAbuseInfo.isZeroHold
              ? '0.0'
              : Math.max(0.1, adminAbuseInfo.countdownRemainingMs / 1000).toFixed(1);
            const isEvenNumber = Number(countdownText) % 2 === 0;
            return (
              <div
                role="status"
                aria-live="polite"
                aria-label={
                  adminAbuseInfo.countdownSource === 'saturday'
                    ? 'Saturday 5:00 PM PT Admin Abuse starting'
                    : 'Admin Abuse starting'
                }
                className={`pointer-events-none flex shrink-0 items-center justify-center border-b py-2 ${
                  isPurpleGalaxy
                    ? 'border-purple-400/20 bg-purple-950/45 backdrop-blur-sm'
                    : 'border-slate-100 bg-white/95 dark:border-slate-900 dark:bg-slate-950/95'
                }`}
              >
                <span
                  className={`font-mono text-base font-semibold tracking-tight tabular-nums ${
                    isEvenNumber
                      ? 'text-red-600 dark:text-red-500'
                      : 'text-slate-800 dark:text-slate-100'
                  }`}
                >
                  {countdownText}
                </span>
              </div>
            );
          })()}
        {workspaceView === 'build' ? (
          <AppBuilderView
            apps={apps}
            examples={AI_EXAMPLE_APPS}
            activeAppId={activeAppId}
            isBuilding={isBuildingApp}
            streamState={buildStreamState}
            buildError={buildAppError}
            onDismissError={() => setBuildAppError(null)}
            onSelectApp={(id) => {
              setActiveAppId(id);
              setBuildAppError(null);
            }}
            onNewApp={() => {
              setActiveAppId(null);
              setBuildAppError(null);
              setTimeout(() => textareaRef.current?.focus(), 40);
            }}
            onDeleteApp={handleDeleteApp}
            onQuickBuild={(prompt) => void handleBuildApp(prompt)}
            onStopBuild={handleStopBuild}
          />
        ) : (
        <ChatInterface
          messages={activeThread?.messages ?? []}
          input={input}
          onInputChange={setInput}
          onSend={handleComposerSubmit}
          isStreaming={isStreaming}
          onStopStreaming={handleStopStreaming}
          autoScroll={preferences.autoScroll}
          isPurpleGalaxy={isPurpleGalaxy}
          userDisplayName={effectiveAccountProfile?.displayName || 'You'}
          assistantDisplayName={activePersona.label}
          messagesEndRef={messagesEndRef}
          editingUserMsgId={editingUserMsgId}
          showComposer={false}
          emptyState={
            <div className="mx-auto flex min-h-full max-w-2xl flex-col items-center justify-center py-8 text-center">
              <div
                className={`mb-3 inline-flex h-11 w-11 items-center justify-center rounded-xl border ${
                  isPurpleGalaxy
                    ? 'galaxy-surface border-purple-400/40 text-purple-100'
                    : 'border-slate-200 bg-slate-50 text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100'
                }`}
              >
                <ActivePersonaIcon className="h-5 w-5" />
              </div>
              <p className="font-display text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                {activePersona.label}
                {isOwnerAdmin
                  ? ' · Owner (Free)'
                  : sparkUpgraded
                    ? ' · Quantum'
                    : ''}
              </p>
              <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                {activePersona.description} Ask anything for answers, live web links, AI photos or 10s videos, math in a calculator box, games, or live websites.
              </p>

              <div className="mt-5 grid w-full max-w-xl grid-cols-1 gap-2 sm:grid-cols-2">
                {activePersona.samplePrompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void handleSend(prompt, 'assistant')}
                    className={`rounded-xl border px-3.5 py-2.5 text-left text-xs leading-snug font-medium transition-colors ${
                      isPurpleGalaxy
                        ? 'galaxy-surface text-purple-100 hover:border-purple-300/60 hover:text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-700 dark:hover:bg-slate-800'
                    }`}
                  >
                    {prompt}
                  </button>
                ))}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                {STARTER_PROMPTS.map((starter) => (
                  <button
                    key={starter.title}
                    type="button"
                    onClick={() => {
                      if (starter.action === 'calculator_box') {
                        handleOpenCalculatorBox();
                      } else if (starter.prompt) {
                        void handleSend(starter.prompt, 'assistant');
                      }
                    }}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                      isPurpleGalaxy
                        ? 'galaxy-surface text-purple-100 hover:border-purple-300/60 hover:text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400 hover:text-slate-950 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-slate-600 dark:hover:text-white'
                    }`}
                  >
                    {starter.title}
                  </button>
                ))}
              </div>
            </div>
          }
          renderUserMessageBody={(msg) => (
            <>
                        {msg.attachments && msg.attachments.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {msg.attachments.map((att) =>
                              att.kind === 'image' && att.previewUrl ? (
                                <img
                                  key={att.id}
                                  src={att.previewUrl}
                                  alt={att.name}
                                  referrerPolicy="no-referrer"
                                  className="max-h-44 rounded-lg border border-slate-200 object-cover dark:border-slate-700"
                                />
                              ) : (
                                <div
                                  key={att.id}
                                  className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
                                >
                                  <FileCode className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                                  <span className="max-w-[180px] truncate font-medium">
                                    {att.name}
                                  </span>
                                  <span className="text-slate-400 tabular-nums">
                                    {formatBytes(att.size)}
                                  </span>
                                </div>
                              )
                            )}
                          </div>
                        )}
                        {editingUserMsgId === msg.id ? (
                          <div className="space-y-2.5">
                            <textarea
                              value={editingUserText}
                              onChange={(e) => setEditingUserText(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && !e.shiftKey) {
                                  e.preventDefault();
                                  void handleSaveEditedUserMessage(msg.id);
                                } else if (e.key === 'Escape') {
                                  setEditingUserMsgId(null);
                                  setEditingUserText('');
                                }
                              }}
                              rows={3}
                              autoFocus
                              aria-label="Edit message to Quora"
                              className="w-full resize-y rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                            />
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingUserMsgId(null);
                                  setEditingUserText('');
                                }}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                              >
                                <X className="h-3.5 w-3.5" />
                                <span>Cancel</span>
                              </button>
                              <button
                                type="button"
                                disabled={!editingUserText.trim() || isStreaming}
                                onClick={() => void handleSaveEditedUserMessage(msg.id)}
                                className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-3 py-1 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-40 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200 whitespace-nowrap shrink-0"
                              >
                                <Check className="h-3.5 w-3.5" />
                                <span>Done</span>
                              </button>
                            </div>
                          </div>
                        ) : (
                          msg.text && <p className="whitespace-pre-wrap">{msg.text}</p>
                        )}
            </>
          )}
          renderUserMessageFooter={(msg) =>
            editingUserMsgId !== msg.id ? (
              <div className="flex items-center gap-1.5 pr-0.5">
                <button
                  type="button"
                  disabled={isStreaming}
                  onClick={() => {
                    setEditingUserMsgId(msg.id);
                    setEditingUserText(msg.text || '');
                  }}
                  title="Edit text sent to AI"
                  aria-label="Edit message"
                  className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 whitespace-nowrap shrink-0"
                >
                  <Pencil className="h-3 w-3" />
                  <span>Edit</span>
                </button>
              </div>
            ) : null
          }
          renderCustomMessage={(msg) => {
            if (!msg.isAnnouncement) return null;
            const rawSender =
              msg.announcementSenderName?.trim() ||
              workspaceConfig?.chatAnnouncementBy?.trim() ||
              '';
            const senderName =
              rawSender && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawSender)
                ? rawSender
                : 'Sm5nix';
            const senderVerified = msg.announcementSenderVerified !== false;
            const senderBadgeLabel =
              msg.announcementSenderBadgeLabel || 'Verified Owner';
            return (
              <article className="space-y-2.5 rounded-xl border border-blue-200 bg-blue-50/50 px-4 py-3.5 dark:border-blue-900/60 dark:bg-blue-950/25">
                      <div className="flex items-start gap-2.5 text-sm leading-relaxed text-slate-900 dark:text-slate-100">
                        <Megaphone className="mt-1 h-4 w-4 shrink-0 text-[#1877F2]" />
                        <div className="min-w-0 flex-1">
                          <span className="inline-flex items-center gap-1 align-baseline font-display font-semibold text-slate-950 dark:text-white">
                            <span>{senderName}</span>
                            {senderVerified && (
                              <VerifiedBadge
                                className="h-4 w-4 translate-y-[1px]"
                                label={senderBadgeLabel}
                              />
                            )}
                            <span>:</span>
                          </span>{' '}
                          <span className="whitespace-pre-wrap text-slate-800 dark:text-slate-100">
                            {msg.text}
                          </span>
                        </div>
                      </div>
                      {msg.text && (
                        <div className="flex items-center gap-1 pl-6">
                          <button
                            type="button"
                            onClick={() => void handleCopyMessage(msg.id, msg.text)}
                            className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-slate-500 transition-colors hover:bg-blue-100/60 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 whitespace-nowrap shrink-0"
                          >
                            {copiedMessageId === msg.id ? (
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
                        </div>
                      )}
              </article>
            );
          }}
          renderAssistantMessage={(msg, { idx, isLast, isThisStreaming }) => (
            <>

                    {msg.error ? (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                        <span className="min-w-0 flex-1">{msg.error}</span>
                        <button
                          type="button"
                          disabled={isStreaming}
                          onClick={() => void handleRegenerate(msg.id)}
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-red-300 bg-white px-2.5 py-1 text-xs font-medium text-red-700 transition-colors hover:bg-red-100 disabled:opacity-50 dark:border-red-800 dark:bg-red-950/70 dark:text-red-200 dark:hover:bg-red-900/60"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Retry</span>
                        </button>
                      </div>
                    ) : analyzedMsgId === msg.id ? (
                      <ThinkingAnimation
                        purpleGalaxy={isPurpleGalaxy}
                        stage="analyzed"
                        showAnalyzedBar
                      />
                    ) : msg.text ? (
                      <div className={revealedMsgIds[msg.id] ? 'animate-answer-reveal space-y-2' : undefined}>
                        {revealedMsgIds[msg.id] && (
                          <div className="inline-flex items-center">
                            <ThinkingAnimation
                              compact
                              purpleGalaxy={isPurpleGalaxy}
                              stage="analyzed"
                            />
                          </div>
                        )}
                        <MarkdownRenderer content={msg.text} />
                      </div>
                    ) : isThisStreaming ? (
                      <ThinkingAnimation
                        purpleGalaxy={isPurpleGalaxy}
                        preset={(() => {
                          const prevUser =
                            idx > 0
                              ? [...activeThread.messages.slice(0, idx)]
                                  .reverse()
                                  .find((m) => m.role === 'user')
                              : undefined;
                          return inferChatThinkingPreset(
                            prevUser?.text || '',
                            msg.mode ?? activeThread.mode,
                            prevUser?.attachments
                          );
                        })()}
                      />
                    ) : null}

                    {msg.calculatorArtifact && activeThread && (
                      <ChatCalculatorBox
                        artifact={msg.calculatorArtifact}
                        onUpdateArtifact={(nextCalc) => {
                          updateThread(activeThread.id, (t) => {
                            const updated = {
                              ...t,
                              messages: t.messages.map((item) =>
                                item.id === msg.id
                                  ? { ...item, calculatorArtifact: nextCalc }
                                  : item
                              ),
                              updatedAt: Date.now(),
                            };
                            persistThreadToCloud(updated);
                            return updated;
                          });
                        }}
                      />
                    )}

                    {msg.mediaArtifact && (
                      <ChatMediaCard
                        artifact={msg.mediaArtifact}
                        onOpenStudio={() => setWorkspaceView('media')}
                        onRegeneratePrompt={(p) =>
                          void handleSend(
                            msg.mediaArtifact?.purpose === 'object_photo'
                              ? `Give me a photo of ${p}`
                              : msg.mediaArtifact?.kind === 'video'
                                ? `Generate an AI video: ${p}`
                                : `Generate an AI photo: ${p}`,
                            'assistant'
                          )
                        }
                      />
                    )}

                    {msg.tokenGateArtifact && activeThread && (
                      <ChatMediaTokenCard
                        artifact={msg.tokenGateArtifact}
                        activeTokenCode={activeMediaTokenCode}
                        activeToken={activeMediaToken}
                        isOwnerAdmin={isOwnerAdmin}
                        adminAbuseActive={adminAbuseInfo.active}
                        abuseWalletTokens={effectiveAbuseTokens}
                        onSubmitCode={(code, kind) => handleUnlockMediaToken(code, kind)}
                        onOpenStudio={() => setWorkspaceView('media')}
                        onOpenBalanceSettings={() => openSettingsToTab('balance')}
                        onGenerateAfterUnlock={() => {
                          const msgIdx = activeThread.messages.findIndex(
                            (m) => m.id === msg.id
                          );
                          const prevUser =
                            msgIdx > 0
                              ? [...activeThread.messages.slice(0, msgIdx)]
                                  .reverse()
                                  .find((m) => m.role === 'user' && m.text.trim())
                              : undefined;
                          const replayPrompt =
                            prevUser?.text ||
                            (msg.tokenGateArtifact?.kind === 'video'
                              ? `Generate an AI video: ${msg.tokenGateArtifact.prompt}`
                              : `Generate an AI photo: ${msg.tokenGateArtifact?.prompt}`);
                          void handleSend(replayPrompt, msg.mode ?? activeThread.mode);
                        }}
                      />
                    )}

                    {msg.websiteArtifact && (
                      <ChatWebsiteCard
                        artifact={msg.websiteArtifact}
                        resolvedCode={
                          (msg.websiteArtifact.appId
                            ? apps.find((a) => a.id === msg.websiteArtifact?.appId)?.code
                            : undefined) || msg.websiteArtifact.code
                        }
                        onOpenInBuilder={() => {
                          const targetId = msg.websiteArtifact?.appId;
                          if (targetId && apps.some((a) => a.id === targetId)) {
                            setActiveAppId(targetId);
                            setWorkspaceView('build');
                            return;
                          }
                          if (msg.websiteArtifact) {
                            const now = Date.now();
                            const restoredApp: BuiltApp = {
                              id: createId(),
                              title: msg.websiteArtifact.title,
                              prompt: msg.websiteArtifact.description || msg.websiteArtifact.title,
                              description: msg.websiteArtifact.description,
                              code: msg.websiteArtifact.code,
                              createdAt: now,
                              updatedAt: now,
                            };
                            setApps((prev) => [restoredApp, ...prev]);
                            setActiveAppId(restoredApp.id);
                            setWorkspaceView('build');
                          }
                        }}
                      />
                    )}

                    {msg.gameArtifact && activeThread && (
                      <ChatGamesCard
                        artifact={msg.gameArtifact}
                        account={effectiveAccountProfile}
                        chessProfile={effectiveChessProfile}
                        onRecordChessResult={handleRecordChessResult}
                        onOpenAuth={() => setAuthModalOpen(true)}
                        onSelectGame={(nextGameId) => {
                          updateThread(activeThread.id, (t) => {
                            const updated = {
                              ...t,
                              messages: t.messages.map((item) =>
                                item.id === msg.id
                                  ? {
                                      ...item,
                                      gameArtifact: { selectedGameId: nextGameId },
                                    }
                                  : item
                              ),
                              updatedAt: Date.now(),
                            };
                            persistThreadToCloud(updated);
                            return updated;
                          });
                        }}
                        onOpenArcade={(gid) => {
                          setSelectedArcadeGameId(gid || null);
                          setWorkspaceView('games');
                        }}
                        onCustomizeGame={handleCustomizeGameInBuilder}
                      />
                    )}

                    {/* Website & Video Link Cards */}
                    {analyzedMsgId !== msg.id && msg.linkCards && msg.linkCards.length > 0 && (
                      <div className={revealedMsgIds[msg.id] ? 'animate-answer-reveal' : undefined}>
                        <ChatLinksCard
                          cards={msg.linkCards}
                          getAuthHeaders={buildSparkApiHeaders}
                          responseLanguage={preferences.responseLanguage}
                        />
                      </div>
                    )}

                    {/* Grounded Web Sources (extra links not already rendered as rich cards) */}
                    {analyzedMsgId !== msg.id && msg.sources &&
                      (() => {
                        const cardUrlSet = new Set(
                          (msg.linkCards || []).map((c) => c.url.trim().toLowerCase())
                        );
                        const extraSources = msg.sources.filter(
                          (src) =>
                            isSafeHttpUrl(src.uri) &&
                            !cardUrlSet.has(src.uri.trim().toLowerCase())
                        );
                        if (extraSources.length === 0) return null;
                        return (
                          <div className="pt-1">
                            <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                              <Globe className="h-3.5 w-3.5" />
                              <span>Grounded Sources</span>
                            </div>
                            <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                              {extraSources.map((src, sIdx) => (
                                <li key={`${src.uri}-${sIdx}`}>
                                  <a
                                    href={src.uri}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 transition-colors hover:border-blue-500/50 hover:text-blue-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-blue-500/50 dark:hover:text-blue-400"
                                  >
                                    <span className="truncate font-medium">
                                      {src.title}
                                    </span>
                                    <ExternalLink className="h-3 w-3 shrink-0 text-slate-400" />
                                  </a>
                                </li>
                              ))}
                            </ul>
                          </div>
                        );
                      })()}

                    {/* Message Actions */}
                    {msg.text && !isThisStreaming && (
                      <div className="flex flex-wrap items-center gap-1 pt-1">
                        <button
                          type="button"
                          onClick={() => void handleCopyMessage(msg.id, msg.text)}
                          className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 whitespace-nowrap shrink-0"
                        >
                          {copiedMessageId === msg.id ? (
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
                          onClick={() => handlePinExcerpt(msg.text)}
                          className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 whitespace-nowrap shrink-0"
                        >
                          <Bookmark className="h-3.5 w-3.5" />
                          <span>Pin to Brief</span>
                        </button>

                        {isLast && !msg.isAnnouncement && (
                          <button
                            type="button"
                            onClick={() => void handleRegenerate(msg.id)}
                            className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 whitespace-nowrap shrink-0"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span>Regenerate</span>
                          </button>
                        )}
                      </div>
                    )}
            </>
          )}
        />
        )}

        {/* Shared Bottom Composer powered by ChatComposer */}
        <ChatComposer
          input={input}
          onInputChange={setInput}
          onSend={handleComposerSubmit}
          isStreaming={isStreaming || (workspaceView === 'build' && isBuildingApp)}
          onStopStreaming={
            workspaceView === 'build' && isBuildingApp
              ? handleStopBuild
              : handleStopStreaming
          }
          disabled={isBuildingApp}
          canSubmit={Boolean(input.trim() || pendingAttachments.length > 0)}
          isPurpleGalaxy={isPurpleGalaxy}
          isDragging={isDragging}
          textareaRef={textareaRef}
          containerRef={composerMenuRef}
          onKeyDown={handleKeyDown}
          placeholder={
            workspaceView === 'build'
              ? activeApp
                ? 'Describe changes to update this app...'
                : 'Describe an app to build...'
              : activePersona.placeholder
          }
          inputAriaLabel={
            workspaceView === 'build' ? 'Describe an app to build' : activePersona.placeholder
          }
          submitLabel={workspaceView === 'build' ? 'Build app' : 'Send message'}
          stopLabel={
            workspaceView === 'build' && isBuildingApp
              ? 'Stop building app'
              : 'Stop generation'
          }
          topSlot={
            <>
              {/* Attachment Error Feedback */}
              {attachmentError && (
                <div className="flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                  <span>{attachmentError}</span>
                  <button
                    type="button"
                    onClick={() => setAttachmentError(null)}
                    className="ml-2 rounded p-0.5 hover:bg-red-100 dark:hover:bg-red-900/40"
                    aria-label="Dismiss attachment error"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {workspaceView === 'chat' &&
                ((preferences.responseLanguage &&
                  preferences.responseLanguage !== 'auto') ||
                  (!effectiveLimits.unlimited &&
                    effectiveLimits.chatDailyLimit !== -1)) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {preferences.responseLanguage &&
                    preferences.responseLanguage !== 'auto' ? (
                      <span className="inline-flex items-center gap-1.5">
                        <Languages className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                        <span>
                          Answering strictly in{' '}
                          <strong className="font-semibold text-slate-800 dark:text-slate-200">
                            {preferences.responseLanguage}
                          </strong>{' '}
                          only
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setPreferences((prev) => ({
                              ...prev,
                              responseLanguage: 'auto',
                            }))
                          }
                          className="ml-1 font-medium text-blue-600 hover:underline dark:text-blue-400"
                        >
                          Reset
                        </button>
                      </span>
                    ) : (
                      <span />
                    )}
                    {!effectiveLimits.unlimited &&
                      effectiveLimits.chatDailyLimit !== -1 && (
                        <span className="inline-flex items-center gap-2 font-mono tabular-nums">
                          <span>
                            Chats (12h): {currentDailyUsage.chatsUsed.toLocaleString()}/
                            {effectiveLimits.chatDailyLimit.toLocaleString()}
                            {bonusChatLimit > 0
                              ? ` (+${bonusChatLimit.toLocaleString()} bought)`
                              : ''}
                            {chatRemainingMs > 0
                              ? ` · Resets in ${formatResetCountdown(chatRemainingMs)}`
                              : ''}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setSettingsInitialTab('balance');
                              setSettingsModalOpen(true);
                            }}
                            className="font-sans text-[11px] font-medium text-blue-600 hover:underline dark:text-blue-400"
                          >
                            + Buy Limit
                          </button>
                        </span>
                      )}
                  </div>
                )}
            </>
          }
          popoverSlot={
            <>
              {/* Popover menu triggered by [+] */}
              {composerMenuOpen && (
                <div className="absolute bottom-full left-0 z-30 mb-2 max-h-[min(440px,62dvh)] w-72 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-xl border border-slate-200 bg-white p-3 shadow-lg dark:border-slate-700 dark:bg-slate-900">
                  <div className="space-y-3">
                    <div>
                      <div className="mb-1.5 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                        Reasoning Depth
                      </div>
                      <div className="grid grid-cols-3 gap-1">
                        {DEPTH_OPTIONS.map((d) => {
                          const active = activeThread?.reasoningDepth === d.id;
                          return (
                            <button
                              key={d.id}
                              type="button"
                              onClick={() => {
                                if (activeThread) {
                                  updateThread(activeThread.id, (t) => ({
                                    ...t,
                                    reasoningDepth: d.id,
                                  }));
                                }
                                setComposerMenuOpen(false);
                              }}
                              className={`rounded-lg px-2 py-1.5 text-xs font-medium transition-colors ${
                                active
                                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                              }`}
                            >
                              {d.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="border-t border-slate-200 pt-2 dark:border-slate-800">
                      <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-slate-400 dark:text-slate-500">
                        <span>Answer Language (Strict)</span>
                        <button
                          type="button"
                          onClick={() => {
                            setComposerMenuOpen(false);
                            openSettingsToTab('personalization');
                          }}
                          className="text-blue-600 hover:underline dark:text-blue-400"
                        >
                          Custom
                        </button>
                      </div>
                      <select
                        aria-label="Answer language"
                        value={preferences.responseLanguage || 'auto'}
                        onChange={(e) => {
                          const val = e.target.value;
                          setPreferences((prev) => ({
                            ...prev,
                            responseLanguage: val,
                          }));
                        }}
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                      >
                        {COMPOSER_LANGUAGE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                        {preferences.responseLanguage &&
                          !COMPOSER_LANGUAGE_OPTIONS.some(
                            (o) => o.value === preferences.responseLanguage
                          ) && (
                            <option value={preferences.responseLanguage}>
                              {preferences.responseLanguage}
                            </option>
                          )}
                      </select>
                    </div>

                    <div className="border-t border-slate-200 pt-2 dark:border-slate-800">
                      <div className="grid grid-cols-2 gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setComposerMenuOpen(false);
                            fileInputRef.current?.click();
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <Paperclip className="h-3.5 w-3.5" />
                          <span>Attach file</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setComposerMenuOpen(false);
                            setWorkspaceView('chat');
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <MessageSquare className="h-3.5 w-3.5" />
                          <span>Quotam AI</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setComposerMenuOpen(false);
                            setWorkspaceView('build');
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <Hammer className="h-3.5 w-3.5" />
                          <span>Build apps</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setComposerMenuOpen(false);
                            setWorkspaceView('tasks');
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <CheckSquare className="h-3.5 w-3.5" />
                          <span>Tasks</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setComposerMenuOpen(false);
                            setWorkspaceView('summarizer');
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <ListChecks className="h-3.5 w-3.5" />
                          <span>Summarize</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setComposerMenuOpen(false);
                            setWorkspaceView('media');
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <Film className="h-3.5 w-3.5" />
                          <span>Media Studio</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setComposerMenuOpen(false);
                            setWorkspaceView('chat');
                            handleOpenCalculatorBox();
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <Calculator className="h-3.5 w-3.5" />
                          <span>Calculator Box</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setComposerMenuOpen(false);
                            setWorkspaceView('games');
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <Gamepad2 className="h-3.5 w-3.5" />
                          <span>Games Arcade</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setComposerMenuOpen(false);
                            setWorkspaceView('dictionary');
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <BookOpen className="h-3.5 w-3.5" />
                          <span>Dictionary AI</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setComposerMenuOpen(false);
                            setWorkspaceView('translator');
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <Languages className="h-3.5 w-3.5" />
                          <span>Translator AI</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setComposerMenuOpen(false);
                            setWorkspaceView('abuse');
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <Zap className="h-3.5 w-3.5" />
                          <span>Admin Abuse</span>
                        </button>
                        {workspaceView === 'chat' && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setComposerMenuOpen(false);
                                setBriefPanelOpen((prev) => !prev);
                              }}
                              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              <PanelRight className="h-3.5 w-3.5" />
                              <span>Brief</span>
                            </button>
                            <button
                              type="button"
                              disabled={!activeThread || activeThread.messages.length === 0}
                              onClick={() => {
                                setComposerMenuOpen(false);
                                handleExportThread();
                              }}
                              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              <Download className="h-3.5 w-3.5" />
                              <span>Export</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </>
          }
          headerSlot={
              pendingAttachments.length > 0 ? (
                <div className="flex flex-wrap gap-2 border-b border-slate-200 px-3.5 py-2.5 dark:border-slate-800">
                  {pendingAttachments.map((att) => (
                    <div
                      key={att.id}
                      className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
                    >
                      {att.kind === 'image' && att.previewUrl ? (
                        <img
                          src={att.previewUrl}
                          alt={att.name}
                          referrerPolicy="no-referrer"
                          className="h-6 w-6 rounded object-cover"
                        />
                      ) : (
                        <FileText className="h-3.5 w-3.5 text-slate-400" />
                      )}
                      <span className="max-w-[140px] truncate font-medium">
                        {att.name}
                      </span>
                      <span className="text-slate-400 tabular-nums">
                        {formatBytes(att.size)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setPendingAttachments((prev) =>
                            prev.filter((item) => item.id !== att.id)
                          )
                        }
                        className="rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                        aria-label={`Remove ${att.name}`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              ) : null
          }
          leadingSlot={
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="image/*,.pdf,.txt,.md,.csv,.json,.ts,.tsx,.js,.jsx,.py,.html,.css,.sql"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files) {
                      void handleFilesSelected(e.target.files);
                      e.target.value = '';
                    }
                  }}
                />

                <button
                  type="button"
                  onClick={() => setComposerMenuOpen((prev) => !prev)}
                  disabled={isStreaming || isBuildingApp}
                  aria-label="Open tools and options"
                  aria-expanded={composerMenuOpen}
                  title="Tools, mode, depth, and attachments"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-950 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </>
          }
          trailingSlot={
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isStreaming || isBuildingApp}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                    aria-label="Attach file"
                    title="Attach image, PDF, or file"
                  >
                    <Paperclip className="h-4 w-4" />
                  </button>
          }
        />
        </>
        )}
      </div>

      {/* Right Synthesis Brief Panel */}
      {workspaceView === 'chat' && (
        <BriefPanel
          open={briefPanelOpen}
          onClose={() => setBriefPanelOpen(false)}
          brief={activeThread?.brief}
          pinnedExcerpts={activeThread?.pinnedExcerpts ?? []}
          hasMessages={Boolean(activeThread && activeThread.messages.length > 0)}
          isSynthesizing={isSynthesizing}
          synthesizeError={synthesizeError}
          onSynthesize={() => void handleSynthesizeThread()}
          onRemovePinned={handleRemovePinned}
        />
      )}

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        account={effectiveAccountProfile}
        allowNewSignups={workspaceConfig?.allowNewSignups ?? true}
        isOwnerAdmin={isOwnerAdmin}
        isGiftedAdmin={isGiftedAdmin}
        verifiedBadge={effectiveVerifiedBadge}
        onOpenAdmin={() => {
          setAuthModalOpen(false);
          setWorkspaceView('admin');
        }}
        onAccountUpdated={(profile) => {
          if (profile.uid.startsWith('local_')) {
            setLocalAccountProfile(profile);
          } else {
            setAccountProfile(profile);
          }
        }}
      />

      <SettingsModal
        open={settingsModalOpen}
        initialTab={settingsInitialTab}
        onClose={() => setSettingsModalOpen(false)}
        theme={theme}
        onSetTheme={(nextTheme) => setTheme(nextTheme)}
        preferences={preferences}
        onUpdatePreferences={(nextPrefs) => {
          setPreferences(nextPrefs);
          if (activeThread && activeThread.messages.length === 0) {
            updateThread(activeThread.id, (t) => ({
              ...t,
              reasoningDepth: nextPrefs.defaultDepth,
            }));
          }
        }}
        account={effectiveAccountProfile}
        isOwnerAdmin={isOwnerAdmin}
        isGiftedAdmin={isGiftedAdmin}
        allFeaturesUnlocked={allFeaturesUnlocked}
        adminPassExpiresAtMs={adminPassExpiresAtMs}
        adminPassCostTokens={adminPassCostTokens}
        onBuyAdminPass={handleBuyAdminPass}
        baseChatLimit={baseChatLimit}
        bonusChatLimit={bonusChatLimit}
        chatLimitUnlimited={effectiveLimits.unlimited || baseChatLimit === -1}
        onBuyChatLimitPack={handleBuyChatLimitPack}
        sparkUpgraded={isOwnerAdmin || sparkUpgraded}
        verifiedBadge={effectiveVerifiedBadge}
        onOpenAuth={() => setAuthModalOpen(true)}
        onOpenAdmin={() => setWorkspaceView('admin')}
        onAccountUpdated={(profile) => {
          if (profile.uid.startsWith('local_')) {
            setLocalAccountProfile(profile);
          } else {
            setAccountProfile(profile);
          }
        }}
        threadCount={threads.length}
        messageCount={threads.reduce((sum, t) => sum + t.messages.length, 0)}
        onExportAllThreads={handleExportAllThreads}
        onClearAllThreads={handleClearAllThreads}
        tokensBalance={effectiveAbuseTokens}
        pointsBalance={effectiveAbusePoints}
        adminAbuseActive={adminAbuseInfo.active}
        adminAbuseCanClaim={abuseCanClaim}
        onClaimAdminAbuse={handleClaimAbuseTokens}
        onVerifyCardSession={handleVerifyCardSession}
        onConvertPointsToTokens={handleConvertPointsToTokens}
        onRedeemCodeGuess={handleRedeemCodeGuess}
        userMails={userMails}
        onMarkMailRead={handleMarkMailRead}
        walletTransactions={walletTransactions}
        backgroundSkins={backgroundSkins}
        equippedSkin={equippedSkin}
        activeMultiplier={effectiveActiveMultiplier}
        onBuySkin={handleBuyBackgroundSkin}
        onEquipSkin={handleEquipBackgroundSkin}
        onRefreshSkins={async () => {
          await Promise.all([
            refreshBackgroundSkins(),
            refreshAdminAbuse(),
            refreshPaidTokenBalance(),
            syncChatWindowFromServer(),
            refreshServerWorkspaceState(),
          ]);
        }}
      />
    </div>
  );
}
