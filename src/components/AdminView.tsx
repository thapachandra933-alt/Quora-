import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BadgeCheck,
  Bot,
  Check,
  CheckSquare,
  Clock,
  Coins,
  Copy,
  Eye,
  EyeOff,
  Gauge,
  Gift,
  Hammer,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Megaphone,
  MessageSquare,
  Pause,
  Play,
  Plus,
  Power,
  PowerOff,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Search,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Ticket,
  Trash2,
  TrendingUp,
  Unlock,
  Upload,
  Users,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import {
  adminDeleteUserApp,
  adminDeleteUserTask,
  adminDeleteUserThread,
  clearActiveChatAnnouncement,
  createMediaAccessToken,
  createRedeemTokenCode,
  deleteAdminBackgroundSkin,
  deleteMediaAccessToken,
  deleteOwnerAnnouncement,
  deleteRedeemTokenCode,
  deleteUserCustomLimit,
  deleteUserMailRecord,
  fetchAdminDashboardData,
  fetchAdminEarningsBoost,
  fetchBackgroundSkins,
  generateMediaTokenCode,
  generateSecretRedeemCode,
  giftAdminAccessToUser,
  grantAdminUserWallet,
  isAdminAbuseActiveClient,
  normalizeMediaTokenCode,
  normalizeRedeemCode,
  resetUserDailyUsage,
  revokeAdminGift,
  sanitizeLimitNumber,
  saveAdminAbuseConfig,
  saveAdminBackgroundSkin,
  saveAdminEarningsBoost,
  saveDefaultUsageLimits,
  saveOwnerUsageLimits,
  saveUserCustomLimit,
  saveWorkspaceConfig,
  sendOwnerChatAnnouncement,
  sendUserMail,
  setAdminFeatureUnlockPassword,
  setUserOfflineStatus,
  setUserVerificationBadge,
  unlockAllAdminFeatures,
  updateMediaAccessToken,
  updateRedeemTokenCode,
  cancelScheduledOwnerBotTask,
  createScheduledOwnerBotTask,
  fetchScheduledOwnerBotTasks,
  runQuoraOwnerBotCommand,
  runScheduledOwnerBotTaskNow,
  type AdminAppRecord,
  type AdminDashboardData,
  type AdminTaskRecord,
  type AdminThreadRecord,
  type AdminUserRecord,
  type OwnerBotExecutedAction,
  type ScheduledOwnerBotTask,
} from '../services/accountService';
import type {
  BackgroundSkin,
  DefaultUsageLimits,
  EarningsBoostConfig,
  MediaAccessToken,
  OwnerUsageLimits,
  RedeemTokenCode,
  ServerAdminAbuseStatus,
  UserAccessControl,
  UserCustomLimit,
  UserDailyUsage,
  WorkspaceConfig,
} from '../types';
import { VerifiedBadge } from './VerifiedBadge';

interface AdminViewProps {
  isOwner: boolean;
  isGiftedAdmin: boolean;
  allFeaturesUnlocked?: boolean;
  adminPassExpiresAtMs?: number | null;
  adminPassCostTokens?: number;
  featureUnlockConfigured?: boolean;
  tokensBalance?: number;
  currentUserUid: string | null;
  ownerEmail: string | null;
  ownerDisplayName?: string;
  workspaceConfig: WorkspaceConfig | null;
  defaultLimits: DefaultUsageLimits;
  ownerLimits: OwnerUsageLimits;
  myDailyUsage: UserDailyUsage;
  serverAdminAbuse?: ServerAdminAbuseStatus | null;
  onRefreshAbuseStatus?: () => Promise<void>;
  onBuyAdminPass?: () => Promise<void>;
  onFeaturesUnlocked?: () => Promise<void> | void;
  onSkinsUpdated?: () => Promise<void> | void;
  onAdminAbuseStarted?: () => void;
  onResetMyUsage?: () => Promise<void>;
  onOpenAuth: () => void;
}

type ConsoleSection =
  | 'moderation'
  | 'gift'
  | 'abuse'
  | 'multiplier'
  | 'broadcasts'
  | 'tokens'
  | 'mails'
  | 'bot'
  | 'redeem'
  | 'badges'
  | 'offline'
  | 'skins';
type DirectoryTab = 'users' | 'apps' | 'threads' | 'tasks';

function formatLimitShort(value: number): string {
  if (value === -1) return 'Unlimited';
  if (value === 0) return 'Paused';
  return `${value}/d`;
}

function parseLimitField(raw: string, fallback: number): number {
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return fallback;
  return sanitizeLimitNumber(parsed);
}

function formatDate(ms: number): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(ms));
  } catch {
    return '—';
  }
}

function formatDateTime(ms: number): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return '—';
  }
}

export function AdminView({
  isOwner,
  isGiftedAdmin,
  allFeaturesUnlocked = false,
  adminPassExpiresAtMs = null,
  adminPassCostTokens = 5000,
  featureUnlockConfigured = true,
  tokensBalance = 0,
  currentUserUid,
  ownerEmail,
  ownerDisplayName,
  workspaceConfig,
  defaultLimits,
  ownerLimits,
  myDailyUsage,
  serverAdminAbuse,
  onRefreshAbuseStatus,
  onBuyAdminPass,
  onFeaturesUnlocked,
  onSkinsUpdated,
  onAdminAbuseStarted,
  onResetMyUsage,
  onOpenAuth,
}: AdminViewProps) {
  const hasAccess = isOwner || isGiftedAdmin;
  const canUseAllFeatures = isOwner || Boolean(allFeaturesUnlocked);
  const isEmailLike = (val: string | undefined | null) =>
    Boolean(val && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim()));
  const displayActorName = (() => {
    const cleanDisplay = ownerDisplayName?.trim();
    if (cleanDisplay && !isEmailLike(cleanDisplay)) return cleanDisplay;
    const cleanEmailProp = ownerEmail?.trim();
    if (cleanEmailProp && !isEmailLike(cleanEmailProp)) return cleanEmailProp;
    return isOwner ? 'Sm5nix' : 'Admin';
  })();
  const actorIdentity = displayActorName || currentUserUid;
  const [unlockPwInput, setUnlockPwInput] = useState('');
  const [showUnlockPw, setShowUnlockPw] = useState(false);
  const [unlockBusy, setUnlockBusy] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [unlockNotice, setUnlockNotice] = useState<string | null>(null);
  const [extendingPass, setExtendingPass] = useState(false);
  const [ownerNewPwInput, setOwnerNewPwInput] = useState('');
  const [showOwnerNewPw, setShowOwnerNewPw] = useState(false);
  const [savingOwnerPw, setSavingOwnerPw] = useState(false);
  const [ownerPwMessage, setOwnerPwMessage] = useState<string | null>(null);
  const [ownerPwError, setOwnerPwError] = useState<string | null>(null);

  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [section, setSection] = useState<ConsoleSection | null>(null);
  const [botSubView, setBotSubView] = useState<'bot' | 'limits'>('bot');
  const [directoryTab, setDirectoryTab] = useState<DirectoryTab>('users');
  const [searchQuery, setSearchQuery] = useState('');

  // Workspace Controls state
  const [maintenanceMode, setMaintenanceMode] = useState(
    workspaceConfig?.maintenanceMode ?? false
  );
  const [allowNewSignups, setAllowNewSignups] = useState(
    workspaceConfig?.allowNewSignups ?? true
  );
  const [announcementBanner, setAnnouncementBanner] = useState(
    workspaceConfig?.announcementBanner ?? ''
  );
  const [savingConfig, setSavingConfig] = useState(false);
  const [configSaved, setConfigSaved] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);

  // Owner & Global & Per-User Usage Limits state
  const [ownerUnlimitedDraft, setOwnerUnlimitedDraft] = useState(
    ownerLimits.unlimited
  );
  const [ownerPhotoDraft, setOwnerPhotoDraft] = useState(
    String(ownerLimits.photoDailyLimit)
  );
  const [ownerVideoDraft, setOwnerVideoDraft] = useState(
    String(ownerLimits.videoDailyLimit)
  );
  const [ownerChatDraft, setOwnerChatDraft] = useState(
    String(ownerLimits.chatDailyLimit)
  );
  const [savingOwnerLimits, setSavingOwnerLimits] = useState(false);
  const [ownerLimitsSaved, setOwnerLimitsSaved] = useState(false);
  const [ownerLimitsError, setOwnerLimitsError] = useState<string | null>(null);
  const [resettingMyUsage, setResettingMyUsage] = useState(false);

  const [defPhotoDraft, setDefPhotoDraft] = useState(
    String(defaultLimits.photoDailyLimit)
  );
  const [defVideoDraft, setDefVideoDraft] = useState(
    String(defaultLimits.videoDailyLimit)
  );
  const [defChatDraft, setDefChatDraft] = useState(
    String(defaultLimits.chatDailyLimit)
  );
  const [savingDefaultLimits, setSavingDefaultLimits] = useState(false);
  const [defaultLimitsSaved, setDefaultLimitsSaved] = useState(false);
  const [defaultLimitsError, setDefaultLimitsError] = useState<string | null>(null);

  const [customTargetIdentifier, setCustomTargetIdentifier] = useState('');
  const [customUnlimitedDraft, setCustomUnlimitedDraft] = useState(false);
  const [customPhotoDraft, setCustomPhotoDraft] = useState(
    String(defaultLimits.photoDailyLimit)
  );
  const [customVideoDraft, setCustomVideoDraft] = useState(
    String(defaultLimits.videoDailyLimit)
  );
  const [customChatDraft, setCustomChatDraft] = useState(
    String(defaultLimits.chatDailyLimit)
  );
  const [customNoteDraft, setCustomNoteDraft] = useState('');
  const [savingCustomLimit, setSavingCustomLimit] = useState(false);
  const [customLimitSuccess, setCustomLimitSuccess] = useState<string | null>(null);
  const [customLimitError, setCustomLimitError] = useState<string | null>(null);
  const [limitBusyUid, setLimitBusyUid] = useState<string | null>(null);

  // Chat Announcements state
  const [chatAnnouncementDraft, setChatAnnouncementDraft] = useState('');
  const [sendingChatAnnouncement, setSendingChatAnnouncement] = useState(false);
  const [chatAnnouncementSent, setChatAnnouncementSent] = useState(false);
  const [chatAnnouncementError, setChatAnnouncementError] = useState<string | null>(
    null
  );

  // Owner-only AI Media Access Tokens state
  const [tokenCodeDraft, setTokenCodeDraft] = useState(() => generateMediaTokenCode());
  const [tokenLabelDraft, setTokenLabelDraft] = useState('AI Media Pass');
  const [tokenTargetDraft, setTokenTargetDraft] = useState('');
  const [tokenPhotoDraft, setTokenPhotoDraft] = useState('10');
  const [tokenVideoDraft, setTokenVideoDraft] = useState('3');
  const [tokenMaxUsersDraft, setTokenMaxUsersDraft] = useState('1');
  const [tokenExpiryDraft, setTokenExpiryDraft] = useState<'0' | '24h' | '7d' | '30d'>('0');
  const [tokenNoteDraft, setTokenNoteDraft] = useState('');
  const [creatingToken, setCreatingToken] = useState(false);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [tokenSuccess, setTokenSuccess] = useState<string | null>(null);
  const [tokenBusyId, setTokenBusyId] = useState<string | null>(null);
  const [copiedTokenId, setCopiedTokenId] = useState<string | null>(null);
  const [editingTokenId, setEditingTokenId] = useState<string | null>(null);
  const [editTokenPhotoDraft, setEditTokenPhotoDraft] = useState('10');
  const [editTokenVideoDraft, setEditTokenVideoDraft] = useState('3');

  // Gift Admin state
  const [giftIdentifier, setGiftIdentifier] = useState('');
  const [giftNote, setGiftNote] = useState('');
  const [giftingBusy, setGiftingBusy] = useState(false);
  const [giftSuccess, setGiftSuccess] = useState<string | null>(null);
  const [giftError, setGiftError] = useState<string | null>(null);

  // Moderation modals & feedback
  const [previewApp, setPreviewApp] = useState<AdminAppRecord | null>(null);
  const [inspectThread, setInspectThread] = useState<AdminThreadRecord | null>(null);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);
  const [copiedUid, setCopiedUid] = useState<string | null>(null);

  // Admin Abuse Event controls state
  const [abuseDurationDraft, setAbuseDurationDraft] = useState<'15' | '30' | '60' | '0'>('60');
  const [abuseNoteDraft, setAbuseNoteDraft] = useState(
    workspaceConfig?.adminAbuseNote ?? ''
  );
  const [savingAbuse, setSavingAbuse] = useState(false);
  const [abuseSuccess, setAbuseSuccess] = useState<string | null>(null);
  const [abuseError, setAbuseError] = useState<string | null>(null);

  // Owner Force-Offline controls state
  const [offlineTargetUser, setOfflineTargetUser] = useState<AdminUserRecord | null>(null);
  const [offlineReasonDraft, setOfflineReasonDraft] = useState('');
  const [offlineBusyUid, setOfflineBusyUid] = useState<string | null>(null);
  const [offlineError, setOfflineError] = useState<string | null>(null);

  // Owner Wallet Grant (Tokens & Admin Abuse Points) modal & quick form state
  const [walletGrantTarget, setWalletGrantTarget] = useState<AdminUserRecord | null>(null);
  const [walletGrantTokensDraft, setWalletGrantTokensDraft] = useState('50');
  const [walletGrantPointsDraft, setWalletGrantPointsDraft] = useState('5000');
  const [walletGrantBusy, setWalletGrantBusy] = useState(false);
  const [walletGrantError, setWalletGrantError] = useState<string | null>(null);
  const [quickGrantIdentifier, setQuickGrantIdentifier] = useState('');
  const [quickGrantTokens, setQuickGrantTokens] = useState('50');
  const [quickGrantPoints, setQuickGrantPoints] = useState('5000');
  const [quickGrantSuccess, setQuickGrantSuccess] = useState<string | null>(null);

  // Guess-to-Redeem Token Codes state (Owner Only)
  const [redeemCodeDraft, setRedeemCodeDraft] = useState(() => generateSecretRedeemCode());
  const [redeemLabelDraft, setRedeemLabelDraft] = useState('Secret Token Drop');
  const [redeemHintDraft, setRedeemHintDraft] = useState('');
  const [redeemTokensDraft, setRedeemTokensDraft] = useState('25');
  const [redeemPointsDraft, setRedeemPointsDraft] = useState('0');
  const [redeemMaxClaimsDraft, setRedeemMaxClaimsDraft] = useState('25');
  const [redeemExpiryDraft, setRedeemExpiryDraft] = useState<'0' | '24h' | '7d' | '30d'>('0');
  const [creatingRedeem, setCreatingRedeem] = useState(false);
  const [redeemBusyId, setRedeemBusyId] = useState<string | null>(null);
  const [redeemError, setRedeemError] = useState<string | null>(null);
  const [redeemSuccess, setRedeemSuccess] = useState<string | null>(null);
  const [copiedRedeemId, setCopiedRedeemId] = useState<string | null>(null);

  // Verification Badge Management state (Owner Only)
  const [badgeTargetIdentifier, setBadgeTargetIdentifier] = useState('');
  const [badgeLabelDraft, setBadgeLabelDraft] = useState('Verified');
  const [badgeBusyUid, setBadgeBusyUid] = useState<string | null>(null);
  const [badgeError, setBadgeError] = useState<string | null>(null);
  const [badgeSuccess, setBadgeSuccess] = useState<string | null>(null);
  const [badgeSearch, setBadgeSearch] = useState('');

  // Send Mails to User state
  const [mailRecipientDraft, setMailRecipientDraft] = useState('ALL');
  const [mailSubjectDraft, setMailSubjectDraft] = useState('');
  const [mailBodyDraft, setMailBodyDraft] = useState('');
  const [sendingMail, setSendingMail] = useState(false);
  const [mailBusyId, setMailBusyId] = useState<string | null>(null);
  const [mailError, setMailError] = useState<string | null>(null);
  const [mailSuccess, setMailSuccess] = useState<string | null>(null);

  // Quora AI Owner Bot state
  const [botQuestionDraft, setBotQuestionDraft] = useState('');
  const [botContextDraft, setBotContextDraft] = useState('');
  const [botAnswer, setBotAnswer] = useState('');
  const [botActions, setBotActions] = useState<OwnerBotExecutedAction[]>([]);
  const [botHistory, setBotHistory] = useState<Array<{ role: 'user' | 'model'; text: string }>>([]);
  const [botAsking, setBotAsking] = useState(false);
  const [botError, setBotError] = useState<string | null>(null);
  const [botCopied, setBotCopied] = useState(false);
  const [botScheduleAtDraft, setBotScheduleAtDraft] = useState('');
  const [botDelayAmountDraft, setBotDelayAmountDraft] = useState('');
  const [botDelayUnitDraft, setBotDelayUnitDraft] = useState<'seconds' | 'minutes' | 'hours'>('minutes');
  const [botScheduledTasks, setBotScheduledTasks] = useState<ScheduledOwnerBotTask[]>([]);
  const [loadingBotSchedules, setLoadingBotSchedules] = useState(false);
  const [botScheduleBusyId, setBotScheduleBusyId] = useState<string | null>(null);
  const [botScheduleNowMs, setBotScheduleNowMs] = useState(() => Date.now());
  const prevScheduledStatusRef = useRef<Map<string, ScheduledOwnerBotTask['status']>>(new Map());

  // Offline Mode Use dedicated filter state
  const [offlineUserFilter, setOfflineUserFilter] = useState('');

  // Background Skins Creator & Manager state (Owner Only)
  const [adminSkins, setAdminSkins] = useState<BackgroundSkin[]>([]);
  const [loadingAdminSkins, setLoadingAdminSkins] = useState(false);
  const [editingSkinId, setEditingSkinId] = useState<string | null>(null);
  const [skinNameDraft, setSkinNameDraft] = useState('');
  const [skinImageDraft, setSkinImageDraft] = useState('');
  const [skinMultiplierDraft, setSkinMultiplierDraft] = useState('2');
  const [skinTokenPriceDraft, setSkinTokenPriceDraft] = useState('50');
  const [skinUnlimitedBuyers, setSkinUnlimitedBuyers] = useState(false);
  const [skinMaxPurchasesDraft, setSkinMaxPurchasesDraft] = useState('10');
  const [savingSkin, setSavingSkin] = useState(false);
  const [skinBusyId, setSkinBusyId] = useState<string | null>(null);
  const [skinError, setSkinError] = useState<string | null>(null);
  const [skinSuccess, setSkinSuccess] = useState<string | null>(null);
  const skinFileInputRef = useRef<HTMLInputElement | null>(null);

  // Global Earnings Multiplier state (Owner Only: x2, 0.5x, etc. for Limited Time or Unlimited)
  const [earningsBoostState, setEarningsBoostState] = useState<EarningsBoostConfig | null>(
    () => serverAdminAbuse?.earningsBoost ?? null
  );
  const [boostMultiplierDraft, setBoostMultiplierDraft] = useState(() =>
    String(serverAdminAbuse?.earningsBoost?.multiplier ?? 2)
  );
  const [boostUnlimitedDraft, setBoostUnlimitedDraft] = useState(() =>
    Boolean(serverAdminAbuse?.earningsBoost?.unlimited ?? false)
  );
  const [boostDurationDraft, setBoostDurationDraft] = useState('15');
  const [boostNoteDraft, setBoostNoteDraft] = useState(() =>
    serverAdminAbuse?.earningsBoost?.note ?? ''
  );
  const [savingBoost, setSavingBoost] = useState(false);
  const [boostError, setBoostError] = useState<string | null>(null);
  const [boostSuccess, setBoostSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!workspaceConfig) return;
    setMaintenanceMode(workspaceConfig.maintenanceMode);
    setAllowNewSignups(workspaceConfig.allowNewSignups);
    setAnnouncementBanner(workspaceConfig.announcementBanner);
    if (typeof workspaceConfig.adminAbuseNote === 'string') {
      setAbuseNoteDraft(workspaceConfig.adminAbuseNote);
    }
  }, [workspaceConfig]);

  useEffect(() => {
    setOwnerUnlimitedDraft(ownerLimits.unlimited);
    setOwnerPhotoDraft(String(ownerLimits.photoDailyLimit));
    setOwnerVideoDraft(String(ownerLimits.videoDailyLimit));
    setOwnerChatDraft(String(ownerLimits.chatDailyLimit));
  }, [ownerLimits]);

  useEffect(() => {
    setDefPhotoDraft(String(defaultLimits.photoDailyLimit));
    setDefVideoDraft(String(defaultLimits.videoDailyLimit));
    setDefChatDraft(String(defaultLimits.chatDailyLimit));
  }, [defaultLimits]);

  useEffect(() => {
    if (
      !canUseAllFeatures &&
      (section === 'gift' ||
        section === 'multiplier' ||
        section === 'tokens' ||
        section === 'redeem' ||
        section === 'badges' ||
        section === 'offline' ||
        section === 'skins')
    ) {
      setSection('moderation');
    }
  }, [canUseAllFeatures, section]);

  const loadAdminSkins = useCallback(async () => {
    if (!canUseAllFeatures) return;
    setLoadingAdminSkins(true);
    try {
      const payload = await fetchBackgroundSkins();
      setAdminSkins(payload.skins);
    } catch {
      // non-fatal
    } finally {
      setLoadingAdminSkins(false);
    }
  }, [canUseAllFeatures]);

  const loadDashboard = useCallback(async () => {
    if (!hasAccess) return;
    setLoading(true);
    setLoadError(null);
    try {
      const next = await fetchAdminDashboardData(canUseAllFeatures);
      setData(next);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to load admin records.'
      );
    } finally {
      setLoading(false);
    }
  }, [hasAccess, canUseAllFeatures]);

  const loadAdminEarningsBoost = useCallback(async () => {
    if (!hasAccess) return;
    const boost = await fetchAdminEarningsBoost();
    if (boost) {
      setEarningsBoostState(boost);
      if (boost.active) {
        setBoostMultiplierDraft(String(boost.multiplier));
        setBoostUnlimitedDraft(boost.unlimited);
        setBoostNoteDraft(boost.note || '');
      }
    }
  }, [hasAccess]);

  useEffect(() => {
    if (hasAccess) {
      void loadDashboard();
      void loadAdminEarningsBoost();
    }
  }, [hasAccess, loadDashboard, loadAdminEarningsBoost]);

  useEffect(() => {
    if (canUseAllFeatures) {
      void loadAdminSkins();
    }
  }, [canUseAllFeatures, loadAdminSkins]);

  const handleCopyUid = async (uid: string) => {
    try {
      await navigator.clipboard.writeText(uid);
      setCopiedUid(uid);
      setTimeout(() => setCopiedUid(null), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSaveConfig = async () => {
    if (!hasAccess || !actorIdentity || savingConfig) return;
    setSavingConfig(true);
    setConfigError(null);
    setConfigSaved(false);
    try {
      await saveWorkspaceConfig({
        maintenanceMode,
        allowNewSignups,
        announcementBanner,
        ownerEmail: actorIdentity,
      });
      await onRefreshAbuseStatus?.();
      setConfigSaved(true);
      setTimeout(() => setConfigSaved(false), 2000);
    } catch (err) {
      setConfigError(
        err instanceof Error ? err.message : 'Failed to update workspace settings.'
      );
    } finally {
      setSavingConfig(false);
    }
  };

  const handleToggleAdminAbuse = async (enabled: boolean) => {
    if (!hasAccess || !actorIdentity || savingAbuse) return;
    setSavingAbuse(true);
    setAbuseError(null);
    setAbuseSuccess(null);
    try {
      await saveAdminAbuseConfig({
        enabled,
        durationMinutes: enabled ? Number(abuseDurationDraft) || 0 : 0,
        note: enabled ? abuseNoteDraft : '',
        actorIdentity,
      });
      await onRefreshAbuseStatus?.();
      if (enabled) {
        onAdminAbuseStarted?.();
        setAbuseSuccess(
          'Admin Abuse started! 5.0s countdown active — every claim awards 2 Points (scaled by active Earnings Multiplier).'
        );
      } else {
        setAbuseSuccess('Manual Admin Abuse stopped.');
      }
      setTimeout(() => setAbuseSuccess(null), 4000);
    } catch (err) {
      setAbuseError(
        err instanceof Error ? err.message : 'Failed to update Admin Abuse status.'
      );
    } finally {
      setSavingAbuse(false);
    }
  };

  const handleSaveEarningsBoost = async (enabled: boolean) => {
    if (!canUseAllFeatures || savingBoost) return;
    setBoostError(null);
    setBoostSuccess(null);
    const parsedMult = Number(boostMultiplierDraft);
    if (enabled && (!Number.isFinite(parsedMult) || parsedMult < 0.1 || parsedMult > 1000)) {
      setBoostError('Enter a multiplier between 0.1x and 1000x (e.g. 0.5 or 2).');
      return;
    }
    const mins = Math.max(1, Math.min(43200, Math.round(Number(boostDurationDraft) || 15)));
    setSavingBoost(true);
    try {
      const updated = await saveAdminEarningsBoost({
        enabled,
        multiplier: enabled ? Math.round(parsedMult * 100) / 100 : 1,
        unlimited: enabled ? boostUnlimitedDraft : true,
        durationMinutes: enabled && !boostUnlimitedDraft ? mins : 0,
        note: enabled ? boostNoteDraft : '',
      });
      setEarningsBoostState(updated);
      await onRefreshAbuseStatus?.();
      await onSkinsUpdated?.();
      setBoostSuccess(
        enabled
          ? `Earnings Multiplier set to ${updated.multiplier}x (${
              updated.unlimited ? 'Unlimited time' : `${mins} minutes`
            }).`
          : 'Global Earnings Multiplier reset to 1x.'
      );
    } catch (err) {
      setBoostError(
        err instanceof Error ? err.message : 'Unable to save Earnings Multiplier.'
      );
    } finally {
      setSavingBoost(false);
    }
  };

  const handleConfirmGrantWallet = async () => {
    if (!canUseAllFeatures || !walletGrantTarget || walletGrantBusy) return;
    const rawTokens = Math.round(Number(walletGrantTokensDraft) || 0);
    const rawPoints = Math.round(Number(walletGrantPointsDraft) || 0);
    const addTokens = Number.isFinite(rawTokens)
      ? Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, rawTokens))
      : 0;
    const addPoints = Number.isFinite(rawPoints)
      ? Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, rawPoints))
      : 0;
    if (addTokens === 0 && addPoints === 0) {
      setWalletGrantError('Enter tokens or points to grant.');
      return;
    }
    setWalletGrantBusy(true);
    setWalletGrantError(null);
    try {
      const updatedWallet = await grantAdminUserWallet({
        targetUid: walletGrantTarget.uid,
        addTokens,
        addPoints,
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              abuseWalletsByUid: {
                ...prev.abuseWalletsByUid,
                [walletGrantTarget.uid]: updatedWallet,
              },
            }
          : prev
      );
      setWalletGrantTarget(null);
    } catch (err) {
      setWalletGrantError(
        err instanceof Error ? err.message : 'Unable to grant wallet balance.'
      );
    } finally {
      setWalletGrantBusy(false);
    }
  };

  const handleSetUserOffline = async (
    targetUser: AdminUserRecord,
    forceOffline: boolean,
    reason = ''
  ) => {
    if (!canUseAllFeatures || !actorIdentity || offlineBusyUid) return;
    setOfflineBusyUid(targetUser.uid);
    setOfflineError(null);
    try {
      const updated: UserAccessControl = await setUserOfflineStatus({
        targetUid: targetUser.uid,
        forceOffline,
        reason,
        updatedBy: actorIdentity,
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              userAccessControls: {
                ...prev.userAccessControls,
                [targetUser.uid]: updated,
              },
            }
          : prev
      );
      setOfflineTargetUser(null);
      setOfflineReasonDraft('');
    } catch (err) {
      setOfflineError(
        err instanceof Error ? err.message : 'Failed to update user online/offline access.'
      );
    } finally {
      setOfflineBusyUid(null);
    }
  };

  const handleDeleteApp = async (app: AdminAppRecord) => {
    const key = `app:${app.ownerId}/${app.id}`;
    setDeletingKey(key);
    try {
      await adminDeleteUserApp(app.ownerId, app.id);
      setData((prev) =>
        prev
          ? {
              ...prev,
              apps: prev.apps.filter(
                (a) => !(a.id === app.id && a.ownerId === app.ownerId)
              ),
            }
          : prev
      );
      setConfirmDeleteKey(null);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to delete built app.'
      );
    } finally {
      setDeletingKey(null);
    }
  };

  const handleDeleteThread = async (threadItem: AdminThreadRecord) => {
    const key = `thread:${threadItem.ownerId}/${threadItem.id}`;
    setDeletingKey(key);
    try {
      await adminDeleteUserThread(threadItem.ownerId, threadItem.id);
      setData((prev) =>
        prev
          ? {
              ...prev,
              threads: prev.threads.filter(
                (t) => !(t.id === threadItem.id && t.ownerId === threadItem.ownerId)
              ),
            }
          : prev
      );
      if (
        inspectThread &&
        inspectThread.id === threadItem.id &&
        inspectThread.ownerId === threadItem.ownerId
      ) {
        setInspectThread(null);
      }
      setConfirmDeleteKey(null);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to delete thread.'
      );
    } finally {
      setDeletingKey(null);
    }
  };

  const handleDeleteTask = async (taskItem: AdminTaskRecord) => {
    const key = `task:${taskItem.ownerId}/${taskItem.id}`;
    setDeletingKey(key);
    try {
      await adminDeleteUserTask(taskItem.ownerId, taskItem.id);
      setData((prev) =>
        prev
          ? {
              ...prev,
              tasks: prev.tasks.filter(
                (t) => !(t.id === taskItem.id && t.ownerId === taskItem.ownerId)
              ),
              totalTasks: Math.max(0, prev.totalTasks - 1),
              completedTasks: taskItem.completed
                ? Math.max(0, prev.completedTasks - 1)
                : prev.completedTasks,
            }
          : prev
      );
      setConfirmDeleteKey(null);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to delete task.'
      );
    } finally {
      setDeletingKey(null);
    }
  };

  const handleSendChatAnnouncement = async (overrideMessage?: string) => {
    if (!hasAccess || !actorIdentity || sendingChatAnnouncement) return;
    const trimmed = (overrideMessage ?? chatAnnouncementDraft).trim();
    if (!trimmed) return;
    setSendingChatAnnouncement(true);
    setChatAnnouncementError(null);
    setChatAnnouncementSent(false);
    try {
      const created = await sendOwnerChatAnnouncement({
        message: trimmed,
        ownerEmail: actorIdentity,
      });
      await onRefreshAbuseStatus?.();
      if (!overrideMessage) {
        setChatAnnouncementDraft('');
      }
      setData((prev) =>
        prev
          ? { ...prev, announcements: [created, ...prev.announcements] }
          : prev
      );
      setChatAnnouncementSent(true);
      setTimeout(() => setChatAnnouncementSent(false), 2400);
    } catch (err) {
      setChatAnnouncementError(
        err instanceof Error ? err.message : 'Unable to send chat announcement.'
      );
    } finally {
      setSendingChatAnnouncement(false);
    }
  };

  const handleClearActiveChatAnnouncement = async () => {
    if (!hasAccess || !actorIdentity || sendingChatAnnouncement) return;
    setSendingChatAnnouncement(true);
    setChatAnnouncementError(null);
    try {
      await clearActiveChatAnnouncement(actorIdentity);
      await onRefreshAbuseStatus?.();
    } catch (err) {
      setChatAnnouncementError(
        err instanceof Error ? err.message : 'Unable to clear active announcement.'
      );
    } finally {
      setSendingChatAnnouncement(false);
    }
  };

  const handleGiftAdmin = async (targetIdentifier?: string) => {
    if (!canUseAllFeatures || !ownerEmail || !currentUserUid || giftingBusy) return;
    const idToGift = (targetIdentifier ?? giftIdentifier).trim();
    if (!idToGift) return;
    setGiftingBusy(true);
    setGiftError(null);
    setGiftSuccess(null);
    try {
      const createdGift = await giftAdminAccessToUser({
        identifier: idToGift,
        ownerEmail,
        ownerUid: currentUserUid,
        note: targetIdentifier ? undefined : giftNote,
      });
      if (!targetIdentifier) {
        setGiftIdentifier('');
        setGiftNote('');
      }
      setData((prev) =>
        prev
          ? { ...prev, gifts: [createdGift, ...prev.gifts] }
          : prev
      );
      setGiftSuccess(`Gifted Admin Panel access to ${createdGift.recipientName}.`);
      setTimeout(() => setGiftSuccess(null), 3000);
    } catch (err) {
      setGiftError(
        err instanceof Error ? err.message : 'Unable to gift Admin Panel access.'
      );
    } finally {
      setGiftingBusy(false);
    }
  };

  const handleRevokeGift = async (recipientUid: string) => {
    if (!isOwner || giftingBusy) return;
    setGiftingBusy(true);
    setGiftError(null);
    try {
      await revokeAdminGift(recipientUid);
      setData((prev) =>
        prev
          ? {
              ...prev,
              gifts: prev.gifts.filter((g) => g.recipientUid !== recipientUid),
            }
          : prev
      );
    } catch (err) {
      setGiftError(
        err instanceof Error ? err.message : 'Unable to revoke admin gift.'
      );
    } finally {
      setGiftingBusy(false);
    }
  };

  const handleDeleteAnnouncement = async (id: string) => {
    try {
      await deleteOwnerAnnouncement(id);
      setData((prev) =>
        prev
          ? {
              ...prev,
              announcements: prev.announcements.filter((a) => a.id !== id),
            }
          : prev
      );
    } catch (err) {
      setChatAnnouncementError(
        err instanceof Error ? err.message : 'Unable to delete announcement.'
      );
    }
  };

  const handleSaveOwnerLimits = async () => {
    if (!isOwner || !actorIdentity || savingOwnerLimits) return;
    setSavingOwnerLimits(true);
    setOwnerLimitsError(null);
    setOwnerLimitsSaved(false);
    try {
      await saveOwnerUsageLimits({
        unlimited: ownerUnlimitedDraft,
        photoDailyLimit: ownerUnlimitedDraft
          ? -1
          : parseLimitField(ownerPhotoDraft, ownerLimits.photoDailyLimit),
        videoDailyLimit: ownerUnlimitedDraft
          ? -1
          : parseLimitField(ownerVideoDraft, ownerLimits.videoDailyLimit),
        chatDailyLimit: ownerUnlimitedDraft
          ? -1
          : parseLimitField(ownerChatDraft, ownerLimits.chatDailyLimit),
        actorIdentity,
      });
      await onRefreshAbuseStatus?.();
      setOwnerLimitsSaved(true);
      setTimeout(() => setOwnerLimitsSaved(false), 2200);
    } catch (err) {
      setOwnerLimitsError(
        err instanceof Error ? err.message : 'Unable to save owner limits.'
      );
    } finally {
      setSavingOwnerLimits(false);
    }
  };

  const handleResetOwnUsage = async () => {
    if (!currentUserUid || resettingMyUsage) return;
    setResettingMyUsage(true);
    setOwnerLimitsError(null);
    try {
      if (onResetMyUsage) {
        await onResetMyUsage();
      } else {
        await resetUserDailyUsage(currentUserUid);
      }
      setData((prev) =>
        prev
          ? {
              ...prev,
              todayUsageByUid: {
                ...prev.todayUsageByUid,
                [currentUserUid]: {
                  dateKey: myDailyUsage.dateKey,
                  ownerId: currentUserUid,
                  photosUsed: 0,
                  videosUsed: 0,
                  chatsUsed: 0,
                },
              },
            }
          : prev
      );
    } catch (err) {
      setOwnerLimitsError(
        err instanceof Error ? err.message : 'Unable to reset usage.'
      );
    } finally {
      setResettingMyUsage(false);
    }
  };

  const handleSaveDefaultLimits = async () => {
    if (!hasAccess || !actorIdentity || savingDefaultLimits) return;
    setSavingDefaultLimits(true);
    setDefaultLimitsError(null);
    setDefaultLimitsSaved(false);
    try {
      await saveDefaultUsageLimits({
        photoDailyLimit: parseLimitField(
          defPhotoDraft,
          defaultLimits.photoDailyLimit
        ),
        videoDailyLimit: parseLimitField(
          defVideoDraft,
          defaultLimits.videoDailyLimit
        ),
        chatDailyLimit: parseLimitField(
          defChatDraft,
          defaultLimits.chatDailyLimit
        ),
        actorIdentity,
      });
      await onRefreshAbuseStatus?.();
      setDefaultLimitsSaved(true);
      setTimeout(() => setDefaultLimitsSaved(false), 2200);
    } catch (err) {
      setDefaultLimitsError(
        err instanceof Error ? err.message : 'Unable to save default limits.'
      );
    } finally {
      setSavingDefaultLimits(false);
    }
  };

  const handleSaveCustomLimit = async () => {
    if (!hasAccess || !actorIdentity || savingCustomLimit) return;
    const target = customTargetIdentifier.trim();
    if (!target) {
      setCustomLimitError('Enter a @username or User ID.');
      return;
    }
    setSavingCustomLimit(true);
    setCustomLimitError(null);
    setCustomLimitSuccess(null);
    try {
      const saved = await saveUserCustomLimit({
        targetIdentifier: target,
        unlimited: customUnlimitedDraft,
        photoDailyLimit: customUnlimitedDraft
          ? -1
          : parseLimitField(customPhotoDraft, defaultLimits.photoDailyLimit),
        videoDailyLimit: customUnlimitedDraft
          ? -1
          : parseLimitField(customVideoDraft, defaultLimits.videoDailyLimit),
        chatDailyLimit: customUnlimitedDraft
          ? -1
          : parseLimitField(customChatDraft, defaultLimits.chatDailyLimit),
        note: customNoteDraft,
        actorIdentity,
      });
      await onRefreshAbuseStatus?.();
      setData((prev) =>
        prev
          ? {
              ...prev,
              userLimits: [
                saved,
                ...prev.userLimits.filter((item) => item.uid !== saved.uid),
              ],
            }
          : prev
      );
      setCustomLimitSuccess(
        `Saved custom limit for ${formatOwnerLabel(saved.uid)}.`
      );
      setTimeout(() => setCustomLimitSuccess(null), 2800);
    } catch (err) {
      setCustomLimitError(
        err instanceof Error ? err.message : 'Unable to save custom user limit.'
      );
    } finally {
      setSavingCustomLimit(false);
    }
  };

  const handleDeleteCustomLimit = async (targetUid: string) => {
    if (!isOwner || limitBusyUid) return;
    setLimitBusyUid(targetUid);
    setCustomLimitError(null);
    try {
      await deleteUserCustomLimit(targetUid);
      await onRefreshAbuseStatus?.();
      setData((prev) =>
        prev
          ? {
              ...prev,
              userLimits: prev.userLimits.filter((l) => l.uid !== targetUid),
            }
          : prev
      );
    } catch (err) {
      setCustomLimitError(
        err instanceof Error ? err.message : 'Unable to remove custom limit.'
      );
    } finally {
      setLimitBusyUid(null);
    }
  };

  const handleResetTargetUsage = async (targetUid: string) => {
    if (!hasAccess || limitBusyUid) return;
    setLimitBusyUid(targetUid);
    setCustomLimitError(null);
    try {
      const reset = await resetUserDailyUsage(targetUid);
      setData((prev) =>
        prev
          ? {
              ...prev,
              todayUsageByUid: {
                ...prev.todayUsageByUid,
                [targetUid]: reset,
              },
            }
          : prev
      );
    } catch (err) {
      setCustomLimitError(
        err instanceof Error ? err.message : 'Unable to reset user daily usage.'
      );
    } finally {
      setLimitBusyUid(null);
    }
  };

  const handleOpenLimitEditorForUser = (u: AdminUserRecord) => {
    if (isOwner && currentUserUid === u.uid) {
      setBotSubView('limits');
      setSection('bot');
      return;
    }
    const existingCustom = data?.userLimits.find((item) => item.uid === u.uid);
    setCustomTargetIdentifier(u.username ? `@${u.username}` : u.uid);
    if (existingCustom) {
      setCustomUnlimitedDraft(existingCustom.unlimited);
      setCustomPhotoDraft(String(existingCustom.photoDailyLimit));
      setCustomVideoDraft(String(existingCustom.videoDailyLimit));
      setCustomChatDraft(String(existingCustom.chatDailyLimit));
      setCustomNoteDraft(existingCustom.note ?? '');
    } else {
      setCustomUnlimitedDraft(false);
      setCustomPhotoDraft(String(defaultLimits.photoDailyLimit));
      setCustomVideoDraft(String(defaultLimits.videoDailyLimit));
      setCustomChatDraft(String(defaultLimits.chatDailyLimit));
      setCustomNoteDraft('');
    }
    setCustomLimitError(null);
    setCustomLimitSuccess(null);
    setBotSubView('limits');
    setSection('bot');
  };

  const handleCopyTokenCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedTokenId(code);
      setTimeout(() => setCopiedTokenId(null), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleCreateMediaToken = async () => {
    if (!canUseAllFeatures || !actorIdentity || creatingToken) return;
    setCreatingToken(true);
    setTokenError(null);
    setTokenSuccess(null);
    try {
      const now = Date.now();
      const expiryOffsetMs =
        tokenExpiryDraft === '24h'
          ? 24 * 60 * 60 * 1000
          : tokenExpiryDraft === '7d'
            ? 7 * 24 * 60 * 60 * 1000
            : tokenExpiryDraft === '30d'
              ? 30 * 24 * 60 * 60 * 1000
              : 0;
      const created = await createMediaAccessToken({
        code: tokenCodeDraft,
        label: tokenLabelDraft,
        targetIdentifier: tokenTargetDraft,
        photoAllowance: parseLimitField(tokenPhotoDraft, 10),
        videoAllowance: parseLimitField(tokenVideoDraft, 3),
        maxRedemptions: Math.max(1, Math.min(50, Math.round(Number(tokenMaxUsersDraft) || 1))),
        expiresAtMs: expiryOffsetMs > 0 ? now + expiryOffsetMs : 0,
        note: tokenNoteDraft,
        ownerEmail: actorIdentity,
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              mediaTokens: [created, ...prev.mediaTokens],
            }
          : prev
      );
      setTokenSuccess(`Issued access token ${created.id}`);
      setTokenCodeDraft(generateMediaTokenCode());
      setTokenTargetDraft('');
      setTokenNoteDraft('');
      setTimeout(() => setTokenSuccess(null), 4000);
    } catch (err) {
      setTokenError(
        err instanceof Error ? err.message : 'Unable to create AI Media Access Token.'
      );
    } finally {
      setCreatingToken(false);
    }
  };

  const handleToggleMediaTokenActive = async (tok: MediaAccessToken) => {
    if (!isOwner || tokenBusyId) return;
    setTokenBusyId(tok.id);
    setTokenError(null);
    try {
      const updated = await updateMediaAccessToken(tok.id, { active: !tok.active });
      setData((prev) =>
        prev
          ? {
              ...prev,
              mediaTokens: prev.mediaTokens.map((t) => (t.id === tok.id ? updated : t)),
            }
          : prev
      );
    } catch (err) {
      setTokenError(err instanceof Error ? err.message : 'Unable to update token status.');
    } finally {
      setTokenBusyId(null);
    }
  };

  const handleResetMediaTokenUsage = async (tok: MediaAccessToken) => {
    if (!canUseAllFeatures || tokenBusyId) return;
    setTokenBusyId(tok.id);
    setTokenError(null);
    try {
      const updated = await updateMediaAccessToken(tok.id, {
        photosUsed: 0,
        videosUsed: 0,
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              mediaTokens: prev.mediaTokens.map((t) => (t.id === tok.id ? updated : t)),
            }
          : prev
      );
    } catch (err) {
      setTokenError(err instanceof Error ? err.message : 'Unable to reset token usage.');
    } finally {
      setTokenBusyId(null);
    }
  };

  const handleSaveMediaTokenAllowances = async (tok: MediaAccessToken) => {
    if (!canUseAllFeatures || tokenBusyId) return;
    setTokenBusyId(tok.id);
    setTokenError(null);
    try {
      const updated = await updateMediaAccessToken(tok.id, {
        photoAllowance: parseLimitField(editTokenPhotoDraft, tok.photoAllowance),
        videoAllowance: parseLimitField(editTokenVideoDraft, tok.videoAllowance),
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              mediaTokens: prev.mediaTokens.map((t) => (t.id === tok.id ? updated : t)),
            }
          : prev
      );
      setEditingTokenId(null);
    } catch (err) {
      setTokenError(err instanceof Error ? err.message : 'Unable to save token allowances.');
    } finally {
      setTokenBusyId(null);
    }
  };

  const handleDeleteMediaToken = async (tokenId: string) => {
    if (!isOwner || tokenBusyId) return;
    setTokenBusyId(tokenId);
    setTokenError(null);
    try {
      await deleteMediaAccessToken(tokenId);
      setData((prev) =>
        prev
          ? {
              ...prev,
              mediaTokens: prev.mediaTokens.filter((t) => t.id !== tokenId),
            }
          : prev
      );
    } catch (err) {
      setTokenError(err instanceof Error ? err.message : 'Unable to delete access token.');
    } finally {
      setTokenBusyId(null);
    }
  };

  const handleOpenTokenCreatorForUser = (u: AdminUserRecord) => {
    if (!canUseAllFeatures) return;
    setTokenCodeDraft(generateMediaTokenCode());
    setTokenLabelDraft(`${u.displayName} Pass`.slice(0, 80));
    setTokenTargetDraft(u.username ? `@${u.username}` : u.uid);
    setQuickGrantIdentifier(u.username ? `@${u.username}` : u.uid);
    setTokenError(null);
    setTokenSuccess(null);
    setSection('tokens');
  };

  const resolveAdminTargetUser = (identifier: string): AdminUserRecord | null => {
    const cleaned = identifier.trim();
    if (!cleaned) return null;
    const handle = cleaned.startsWith('@') ? cleaned.slice(1).toLowerCase() : cleaned.toLowerCase();
    return (
      (data?.users ?? []).find(
        (u) => u.uid === cleaned || (u.username && u.username.toLowerCase() === handle)
      ) ?? null
    );
  };

  const handleQuickGrantWallet = async () => {
    if (!canUseAllFeatures || walletGrantBusy) return;
    const target = resolveAdminTargetUser(quickGrantIdentifier);
    if (!target) {
      setWalletGrantError('Select a registered user by @username or UID.');
      return;
    }
    const rawTokens = Math.round(Number(quickGrantTokens) || 0);
    const rawPoints = Math.round(Number(quickGrantPoints) || 0);
    const addTokens = Number.isFinite(rawTokens)
      ? Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, rawTokens))
      : 0;
    const addPoints = Number.isFinite(rawPoints)
      ? Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, rawPoints))
      : 0;
    if (addTokens === 0 && addPoints === 0) {
      setWalletGrantError('Enter tokens or points to grant.');
      return;
    }
    setWalletGrantBusy(true);
    setWalletGrantError(null);
    setQuickGrantSuccess(null);
    try {
      const updatedWallet = await grantAdminUserWallet({
        targetUid: target.uid,
        addTokens,
        addPoints,
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              abuseWalletsByUid: {
                ...prev.abuseWalletsByUid,
                [target.uid]: updatedWallet,
              },
            }
          : prev
      );
      setQuickGrantSuccess(
        `Granted +${addTokens.toLocaleString()} Tokens & +${addPoints.toLocaleString()} Points to ${target.displayName}.`
      );
      setTimeout(() => setQuickGrantSuccess(null), 3200);
    } catch (err) {
      setWalletGrantError(
        err instanceof Error ? err.message : 'Unable to grant tokens or points.'
      );
    } finally {
      setWalletGrantBusy(false);
    }
  };

  const handleCreateRedeemCode = async () => {
    if (!canUseAllFeatures || !actorIdentity || creatingRedeem) return;
    setCreatingRedeem(true);
    setRedeemError(null);
    setRedeemSuccess(null);
    try {
      const now = Date.now();
      const expiryOffsetMs =
        redeemExpiryDraft === '24h'
          ? 24 * 60 * 60 * 1000
          : redeemExpiryDraft === '7d'
            ? 7 * 24 * 60 * 60 * 1000
            : redeemExpiryDraft === '30d'
              ? 30 * 24 * 60 * 60 * 1000
              : 0;
      const created = await createRedeemTokenCode({
        code: redeemCodeDraft,
        label: redeemLabelDraft,
        hint: redeemHintDraft,
        tokenReward: Math.max(
          0,
          Math.min(
            Number.MAX_SAFE_INTEGER,
            Number.isFinite(Number(redeemTokensDraft))
              ? Math.round(Number(redeemTokensDraft))
              : 0
          )
        ),
        pointsReward: Math.max(
          0,
          Math.min(
            Number.MAX_SAFE_INTEGER,
            Number.isFinite(Number(redeemPointsDraft))
              ? Math.round(Number(redeemPointsDraft))
              : 0
          )
        ),
        maxClaims: Math.max(1, Math.min(500, Math.round(Number(redeemMaxClaimsDraft) || 1))),
        expiresAtMs: expiryOffsetMs > 0 ? now + expiryOffsetMs : 0,
        ownerUid: currentUserUid || 'owner',
      });
      setData((prev) =>
        prev ? { ...prev, redeemCodes: [created, ...prev.redeemCodes] } : prev
      );
      setRedeemSuccess(
        `Created secret redeem code ${created.id} (+${created.tokenReward}T). Users can now guess it!`
      );
      setRedeemCodeDraft(generateSecretRedeemCode());
      setRedeemHintDraft('');
      setTimeout(() => setRedeemSuccess(null), 4000);
    } catch (err) {
      setRedeemError(
        err instanceof Error ? err.message : 'Unable to create redeem code.'
      );
    } finally {
      setCreatingRedeem(false);
    }
  };

  const handleToggleRedeemActive = async (item: RedeemTokenCode) => {
    if (!canUseAllFeatures || redeemBusyId) return;
    setRedeemBusyId(item.id);
    setRedeemError(null);
    try {
      const updated = await updateRedeemTokenCode(item, { active: !item.active });
      setData((prev) =>
        prev
          ? {
              ...prev,
              redeemCodes: prev.redeemCodes.map((r) => (r.id === item.id ? updated : r)),
            }
          : prev
      );
    } catch (err) {
      setRedeemError(err instanceof Error ? err.message : 'Unable to update code.');
    } finally {
      setRedeemBusyId(null);
    }
  };

  const handleDeleteRedeemCode = async (codeItem: RedeemTokenCode) => {
    if (!canUseAllFeatures || redeemBusyId) return;
    setRedeemBusyId(codeItem.id);
    setRedeemError(null);
    try {
      await deleteRedeemTokenCode(codeItem);
      setData((prev) =>
        prev
          ? {
              ...prev,
              redeemCodes: prev.redeemCodes.filter((r) => r.id !== codeItem.id),
            }
          : prev
      );
    } catch (err) {
      setRedeemError(err instanceof Error ? err.message : 'Unable to delete redeem code.');
    } finally {
      setRedeemBusyId(null);
    }
  };

  const handleCopyRedeemCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedRedeemId(code);
      setTimeout(() => setCopiedRedeemId(null), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleGrantOrRevokeBadge = async (
    targetUser: AdminUserRecord,
    verified: boolean,
    labelOverride?: string
  ) => {
    if (!canUseAllFeatures || !actorIdentity || badgeBusyUid) return;
    if (!verified && !isOwner) {
      setBadgeError('Only the Owner can remove gifted verified badges.');
      return;
    }
    setBadgeBusyUid(targetUser.uid);
    setBadgeError(null);
    setBadgeSuccess(null);
    try {
      const cleanLabel = (labelOverride ?? badgeLabelDraft).trim() || 'Verified';
      const updated = await setUserVerificationBadge({
        targetUid: targetUser.uid,
        grant: verified,
        label: cleanLabel,
        ownerUid: currentUserUid || 'owner',
      });
      setData((prev) => {
        if (!prev) return prev;
        const nextMap = { ...prev.verifiedBadgesByUid };
        if (updated) {
          nextMap[targetUser.uid] = updated;
        } else {
          delete nextMap[targetUser.uid];
        }
        return {
          ...prev,
          verifiedBadgesByUid: nextMap,
          users: prev.users.map((u) =>
            u.uid === targetUser.uid
              ? {
                  ...u,
                  verifiedBadge: updated
                    ? { label: updated.label, grantedAt: updated.clientCreatedAt }
                    : null,
                }
              : u
          ),
        };
      });
      setBadgeSuccess(
        verified
          ? `Granted blue verification badge (${cleanLabel}) to ${targetUser.displayName}.`
          : `Removed verification badge from ${targetUser.displayName}.`
      );
      setTimeout(() => setBadgeSuccess(null), 3000);
    } catch (err) {
      setBadgeError(
        err instanceof Error ? err.message : 'Unable to update verification badge.'
      );
    } finally {
      setBadgeBusyUid(null);
    }
  };

  const handleGrantBadgeFromForm = async () => {
    const target = resolveAdminTargetUser(badgeTargetIdentifier);
    if (!target) {
      setBadgeError('Enter a valid @username or User ID from registered users.');
      return;
    }
    await handleGrantOrRevokeBadge(target, true, badgeLabelDraft);
    setBadgeTargetIdentifier('');
  };

  const handleSendMailSubmit = async () => {
    if (!hasAccess || !actorIdentity || sendingMail) return;
    setSendingMail(true);
    setMailError(null);
    setMailSuccess(null);
    try {
      const created = await sendUserMail({
        recipientIdentifier: mailRecipientDraft,
        subject: mailSubjectDraft,
        body: mailBodyDraft,
        senderName: isOwner ? 'Owner' : 'Gifted Admin',
        senderUid: currentUserUid || 'owner',
        knownUsers: data?.users,
      });
      setData((prev) =>
        prev ? { ...prev, sentMails: [created, ...prev.sentMails] } : prev
      );
      setMailSubjectDraft('');
      setMailBodyDraft('');
      setMailSuccess(
        created.recipientUid === 'ALL'
          ? 'Broadcast mail delivered to all user inboxes!'
          : `Mail sent to ${created.recipientLabel}.`
      );
      setTimeout(() => setMailSuccess(null), 3200);
    } catch (err) {
      setMailError(err instanceof Error ? err.message : 'Unable to send mail.');
    } finally {
      setSendingMail(false);
    }
  };

  const handleDeleteMail = async (mailId: string) => {
    if (!hasAccess || mailBusyId) return;
    setMailBusyId(mailId);
    setMailError(null);
    try {
      await deleteUserMailRecord(mailId);
      setData((prev) =>
        prev
          ? { ...prev, sentMails: prev.sentMails.filter((m) => m.id !== mailId) }
          : prev
      );
    } catch (err) {
      setMailError(err instanceof Error ? err.message : 'Unable to delete mail.');
    } finally {
      setMailBusyId(null);
    }
  };

  const refreshScheduledBotTasks = useCallback(async (silent = false) => {
    if (!hasAccess) return;
    if (!silent) setLoadingBotSchedules(true);
    try {
      const { tasks, serverNowMs } = await fetchScheduledOwnerBotTasks();
      setBotScheduleNowMs(serverNowMs);

      const prevMap = prevScheduledStatusRef.current;
      let shouldRefreshWorkspace = false;
      let shouldRefreshBoost = false;
      let shouldRefreshDashboard = false;
      for (const task of tasks) {
        const prevStatus = prevMap.get(task.id);
        if ((prevStatus === 'pending' || prevStatus === 'running') && task.status === 'completed') {
          if (task.didMutate?.workspaceConfig || task.didMutate?.abuse || task.didMutate?.earningsBoost) {
            shouldRefreshWorkspace = true;
          }
          if (task.didMutate?.earningsBoost) {
            shouldRefreshBoost = true;
          }
          if (task.didMutate?.dashboard) {
            shouldRefreshDashboard = true;
          }
          if (task.answer) {
            setBotAnswer(task.answer);
            setBotActions(task.executedActions || []);
          }
        }
      }
      const nextMap = new Map<string, ScheduledOwnerBotTask['status']>();
      for (const task of tasks) {
        nextMap.set(task.id, task.status);
      }
      prevScheduledStatusRef.current = nextMap;
      setBotScheduledTasks(tasks);

      const extraTasks: Array<Promise<unknown>> = [];
      if (shouldRefreshWorkspace && onRefreshAbuseStatus) {
        extraTasks.push(onRefreshAbuseStatus());
      }
      if (shouldRefreshBoost) {
        extraTasks.push(loadAdminEarningsBoost());
      }
      if (shouldRefreshDashboard) {
        extraTasks.push(loadDashboard());
      }
      if (extraTasks.length > 0) {
        void Promise.allSettled(extraTasks);
      }
    } catch {
      // non-fatal poll failure
    } finally {
      if (!silent) setLoadingBotSchedules(false);
    }
  }, [hasAccess, onRefreshAbuseStatus, loadAdminEarningsBoost, loadDashboard]);

  useEffect(() => {
    if (section === 'bot' && hasAccess) {
      void refreshScheduledBotTasks(false);
    }
  }, [section, hasAccess, refreshScheduledBotTasks]);

  const hasActiveScheduledTasks = botScheduledTasks.some(
    (t) => t.status === 'pending' || t.status === 'running'
  );

  useEffect(() => {
    if (!hasActiveScheduledTasks || section !== 'bot') return;
    const tick = setInterval(() => {
      setBotScheduleNowMs(Date.now());
    }, 1000);
    const poll = setInterval(() => {
      void refreshScheduledBotTasks(true);
    }, 3000);
    return () => {
      clearInterval(tick);
      clearInterval(poll);
    };
  }, [hasActiveScheduledTasks, section, refreshScheduledBotTasks]);

  const computeBotSchedulePayload = (): {
    isScheduled: boolean;
    scheduledForMs?: number;
    delaySeconds?: number;
    previewLabel?: string;
    error?: string;
  } => {
    const rawDelay = botDelayAmountDraft.trim();
    if (rawDelay) {
      const n = Number(rawDelay);
      if (!Number.isFinite(n) || n <= 0) {
        return { isScheduled: true, error: 'Enter a valid positive delay time.' };
      }
      const multiplier =
        botDelayUnitDraft === 'hours' ? 3600 : botDelayUnitDraft === 'minutes' ? 60 : 1;
      const delaySeconds = Math.round(n * multiplier);
      if (delaySeconds < 1 || delaySeconds > 365 * 24 * 60 * 60) {
        return { isScheduled: true, error: 'Delay must be between 1 second and 365 days.' };
      }
      return {
        isScheduled: true,
        delaySeconds,
        previewLabel: `in ${rawDelay} ${botDelayUnitDraft}`,
      };
    }
    const rawAt = botScheduleAtDraft.trim();
    if (rawAt) {
      const ms = new Date(rawAt).getTime();
      if (!Number.isFinite(ms)) {
        return { isScheduled: true, error: 'Enter a valid date and time.' };
      }
      if (ms < Date.now() - 5000) {
        return { isScheduled: true, error: 'Pick a future date and time.' };
      }
      return {
        isScheduled: true,
        scheduledForMs: Math.max(Date.now() + 1000, ms),
        previewLabel: `at ${new Date(ms).toLocaleString()}`,
      };
    }
    return { isScheduled: false };
  };

  const formatScheduleCountdown = (targetMs: number, nowMs: number) => {
    const diffSec = Math.max(0, Math.ceil((targetMs - nowMs) / 1000));
    if (diffSec === 0) return 'starting now';
    const d = Math.floor(diffSec / 86400);
    const h = Math.floor((diffSec % 86400) / 3600);
    const m = Math.floor((diffSec % 3600) / 60);
    const s = diffSec % 60;
    if (d > 0) return `${d}d ${h}h ${m}m`;
    if (h > 0) return `${h}h ${m}m ${s}s`;
    if (m > 0) return `${m}m ${String(s).padStart(2, '0')}s`;
    return `${s}s`;
  };

  const handleRunScheduledTaskNow = async (taskId: string) => {
    if (!hasAccess || botScheduleBusyId) return;
    setBotScheduleBusyId(taskId);
    setBotError(null);
    try {
      const updated = await runScheduledOwnerBotTaskNow(taskId);
      setBotScheduledTasks((prev) => prev.map((t) => (t.id === taskId ? updated : t)));
      if (updated.answer) {
        setBotAnswer(updated.answer);
        setBotActions(updated.executedActions || []);
      }
      const refreshTasks: Array<Promise<unknown>> = [];
      if (updated.didMutate?.workspaceConfig || updated.didMutate?.abuse || updated.didMutate?.earningsBoost) {
        if (onRefreshAbuseStatus) refreshTasks.push(onRefreshAbuseStatus());
      }
      if (updated.didMutate?.earningsBoost) refreshTasks.push(loadAdminEarningsBoost());
      if (updated.didMutate?.dashboard) refreshTasks.push(loadDashboard());
      if (refreshTasks.length > 0) await Promise.allSettled(refreshTasks);
    } catch (err) {
      setBotError(err instanceof Error ? err.message : 'Unable to run scheduled task.');
    } finally {
      setBotScheduleBusyId(null);
    }
  };

  const handleCancelScheduledTask = async (taskId: string) => {
    if (!hasAccess || botScheduleBusyId) return;
    setBotScheduleBusyId(taskId);
    setBotError(null);
    try {
      await cancelScheduledOwnerBotTask(taskId);
      setBotScheduledTasks((prev) => prev.filter((t) => t.id !== taskId));
    } catch (err) {
      setBotError(err instanceof Error ? err.message : 'Unable to remove scheduled task.');
    } finally {
      setBotScheduleBusyId(null);
    }
  };

  const handleAskOwnerBot = async (overrideCommand?: string) => {
    const commandText = (overrideCommand ?? botQuestionDraft).trim();
    if (!hasAccess || botAsking || commandText.length < 2) return;
    const scheduleSpec = overrideCommand ? { isScheduled: false } : computeBotSchedulePayload();
    if (scheduleSpec.error) {
      setBotError(scheduleSpec.error);
      return;
    }
    setBotAsking(true);
    setBotError(null);
    try {
      if (scheduleSpec.isScheduled) {
        const created = await createScheduledOwnerBotTask({
          question: commandText,
          context: botContextDraft.trim() || undefined,
          scheduledForMs: scheduleSpec.scheduledForMs,
          delaySeconds: scheduleSpec.delaySeconds,
        });
        prevScheduledStatusRef.current.set(created.id, created.status);
        setBotScheduledTasks((prev) => [created, ...prev.filter((t) => t.id !== created.id)]);
        setBotAnswer(
          `Scheduled task saved! It will start automatically ${new Date(created.scheduledForMs).toLocaleString()}.`
        );
        setBotActions([]);
        setBotQuestionDraft('');
        setBotScheduleAtDraft('');
        setBotDelayAmountDraft('');
        return;
      }

      const result = await runQuoraOwnerBotCommand({
        question: commandText,
        context: botContextDraft,
        history: botHistory.slice(-8),
      });
      setBotAnswer(result.answer);
      setBotActions(result.executedActions);
      setBotHistory((prev) => [
        ...prev.slice(-10),
        { role: 'user', text: commandText },
        { role: 'model', text: result.answer },
      ]);
      if (!overrideCommand) {
        setBotQuestionDraft('');
      }
      const refreshTasks: Array<Promise<unknown>> = [];
      if (
        result.didMutate.workspaceConfig ||
        result.didMutate.abuse ||
        result.didMutate.earningsBoost
      ) {
        if (onRefreshAbuseStatus) {
          refreshTasks.push(onRefreshAbuseStatus());
        }
      }
      if (result.didMutate.earningsBoost) {
        refreshTasks.push(loadAdminEarningsBoost());
      }
      if (result.didMutate.dashboard) {
        refreshTasks.push(loadDashboard());
      }
      if (refreshTasks.length > 0) {
        await Promise.allSettled(refreshTasks);
      }
    } catch (err) {
      setBotError(
        err instanceof Error ? err.message : 'Quora AI Owner Bot could not respond.'
      );
    } finally {
      setBotAsking(false);
    }
  };

  const resetSkinForm = () => {
    setEditingSkinId(null);
    setSkinNameDraft('');
    setSkinImageDraft('');
    setSkinMultiplierDraft('2');
    setSkinTokenPriceDraft('50');
    setSkinUnlimitedBuyers(false);
    setSkinMaxPurchasesDraft('10');
  };

  const handleSkinPhotoFileSelected = async (file: File | undefined) => {
    if (!file) return;
    setSkinError(null);
    if (!file.type.startsWith('image/')) {
      setSkinError('Please select a valid image file (PNG, JPG, WebP, GIF).');
      return;
    }
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read image file.'));
        reader.readAsDataURL(file);
      });

      const compressed = await new Promise<string>((resolve) => {
        const img = new window.Image();
        img.onload = () => {
          const maxDim = 1440;
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(dataUrl);
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          const out = canvas.toDataURL('image/jpeg', 0.84);
          resolve(out.length < dataUrl.length ? out : dataUrl);
        };
        img.onerror = () => resolve(dataUrl);
        img.src = dataUrl;
      });

      setSkinImageDraft(compressed);
    } catch (err) {
      setSkinError(
        err instanceof Error ? err.message : 'Unable to load background photo.'
      );
    }
  };

  const handleSaveSkin = async () => {
    if (!canUseAllFeatures || savingSkin) return;
    setSkinError(null);
    setSkinSuccess(null);

    const mult = Number(skinMultiplierDraft);
    const price = Number(skinTokenPriceDraft);
    const maxCap = skinUnlimitedBuyers ? 0 : Number(skinMaxPurchasesDraft);

    if (!skinNameDraft.trim()) {
      setSkinError('Enter a name for this background skin.');
      return;
    }
    if (!skinImageDraft.trim()) {
      setSkinError('Upload a background photo or paste an image URL.');
      return;
    }
    if (!Number.isFinite(mult) || mult < 1 || mult > 1000) {
      setSkinError('Token earning multiplier must be between 1 and 1000.');
      return;
    }
    if (!Number.isFinite(price) || price < 0 || price > 200000) {
      setSkinError('Tokens needed must be between 0 and 200,000.');
      return;
    }
    if (!skinUnlimitedBuyers && (!Number.isFinite(maxCap) || maxCap < 1 || maxCap > 100000)) {
      setSkinError('Enter how many users can buy (1–100,000) or choose Unlimited.');
      return;
    }

    setSavingSkin(true);
    try {
      const saved = await saveAdminBackgroundSkin({
        id: editingSkinId || undefined,
        name: skinNameDraft.trim(),
        imageUrl: skinImageDraft.trim(),
        multiplier: Math.round(mult * 100) / 100,
        tokenPrice: Math.round(price),
        maxPurchases: skinUnlimitedBuyers ? 0 : Math.round(maxCap),
        active: true,
      });
      setAdminSkins((prev) => {
        const idx = prev.findIndex((s) => s.id === saved.id);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = saved;
          return copy;
        }
        return [saved, ...prev];
      });
      setSkinSuccess(
        `${editingSkinId ? 'Updated' : 'Created'} "${saved.name}" (${saved.multiplier}x Token Multiplier, ${saved.tokenPrice.toLocaleString()} Tokens, ${saved.maxPurchases === 0 ? 'Unlimited buyers' : `${saved.maxPurchases} max buyers`}).`
      );
      resetSkinForm();
      await onSkinsUpdated?.();
    } catch (err) {
      setSkinError(
        err instanceof Error ? err.message : 'Unable to save background skin.'
      );
    } finally {
      setSavingSkin(false);
    }
  };

  const handleToggleSkinActive = async (skin: BackgroundSkin) => {
    if (!isOwner || skinBusyId) return;
    setSkinBusyId(skin.id);
    setSkinError(null);
    try {
      const updated = await saveAdminBackgroundSkin({
        id: skin.id,
        name: skin.name,
        imageUrl: skin.imageUrl,
        multiplier: skin.multiplier,
        tokenPrice: skin.tokenPrice,
        maxPurchases: skin.maxPurchases,
        active: !skin.active,
      });
      setAdminSkins((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      await onSkinsUpdated?.();
    } catch (err) {
      setSkinError(
        err instanceof Error ? err.message : 'Unable to update background skin.'
      );
    } finally {
      setSkinBusyId(null);
    }
  };

  const handleDeleteSkin = async (skin: BackgroundSkin) => {
    if (!isOwner || skinBusyId) return;
    setSkinBusyId(skin.id);
    setSkinError(null);
    setSkinSuccess(null);
    try {
      await deleteAdminBackgroundSkin(skin.id);
      if (skin.purchasesCount > 0) {
        setAdminSkins((prev) =>
          prev.map((s) =>
            s.id === skin.id ? { ...s, active: false, archived: true } : s
          )
        );
        setSkinSuccess(
          `Archived "${skin.name}" from store. All ${skin.purchasesCount} buyer(s) keep it permanently.`
        );
      } else {
        setAdminSkins((prev) => prev.filter((s) => s.id !== skin.id));
        if (editingSkinId === skin.id) resetSkinForm();
        setSkinSuccess(`Deleted background skin "${skin.name}".`);
      }
      await onSkinsUpdated?.();
    } catch (err) {
      setSkinError(
        err instanceof Error ? err.message : 'Unable to delete background skin.'
      );
    } finally {
      setSkinBusyId(null);
    }
  };

  const userById = useMemo(() => {
    const map = new Map<string, AdminUserRecord>();
    for (const u of data?.users ?? []) {
      map.set(u.uid, u);
    }
    return map;
  }, [data?.users]);

  const userLimitById = useMemo(() => {
    const map = new Map<string, UserCustomLimit>();
    for (const lim of data?.userLimits ?? []) {
      map.set(lim.uid, lim);
    }
    return map;
  }, [data?.userLimits]);

  const userActivityCounts = useMemo(() => {
    const counts = new Map<
      string,
      { threads: number; apps: number; tasks: number }
    >();
    const ensure = (uid: string) => {
      let cur = counts.get(uid);
      if (!cur) {
        cur = { threads: 0, apps: 0, tasks: 0 };
        counts.set(uid, cur);
      }
      return cur;
    };
    for (const t of data?.threads ?? []) ensure(t.ownerId).threads++;
    for (const a of data?.apps ?? []) ensure(a.ownerId).apps++;
    for (const k of data?.tasks ?? []) ensure(k.ownerId).tasks++;
    return counts;
  }, [data?.threads, data?.apps, data?.tasks]);

  const formatOwnerLabel = (uid: string): string => {
    const u = userById.get(uid);
    if (!u) return `${uid.slice(0, 8)}…`;
    return u.username ? `@${u.username}` : u.displayName;
  };

  const filteredUsers = useMemo(() => {
    const list = data?.users ?? [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (u) =>
        u.displayName.toLowerCase().includes(q) ||
        (u.username || '').toLowerCase().includes(q) ||
        u.provider.toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q)
    );
  }, [data?.users, searchQuery]);

  const filteredApps = useMemo(() => {
    const list = data?.apps ?? [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (a) =>
        a.title.toLowerCase().includes(q) ||
        a.prompt.toLowerCase().includes(q) ||
        a.ownerId.toLowerCase().includes(q)
    );
  }, [data?.apps, searchQuery]);

  const filteredThreads = useMemo(() => {
    const list = data?.threads ?? [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.ownerId.toLowerCase().includes(q)
    );
  }, [data?.threads, searchQuery]);

  const filteredTasks = useMemo(() => {
    const list = data?.tasks ?? [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.ownerId.toLowerCase().includes(q)
    );
  }, [data?.tasks, searchQuery]);

  const giftedUidSet = useMemo(
    () => new Set((data?.gifts ?? []).map((g) => g.recipientUid)),
    [data?.gifts]
  );

  const abuseLiveState = useMemo(
    () => isAdminAbuseActiveClient(workspaceConfig, serverAdminAbuse),
    [workspaceConfig, serverAdminAbuse]
  );

  if (!hasAccess) {
    return (
      <main className="flex min-h-0 flex-1 items-center justify-center bg-white px-4 py-10 dark:bg-slate-950">
        <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 text-center dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300">
            <Lock className="h-4 w-4" />
          </div>
          <h1 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Owner or gifted admin access required
          </h1>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            This admin panel is restricted to the workspace owner and users who have been gifted admin access.
          </p>
          <button
            type="button"
            onClick={onOpenAuth}
            className="mt-4 inline-flex items-center justify-center rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white whitespace-nowrap"
          >
            Sign in with Account
          </button>
        </div>
      </main>
    );
  }

  const renderSketchSquareIcon = (id: ConsoleSection, locked: boolean) => {
    if (locked) return <Lock className="h-4 w-4" />;
    switch (id) {
      case 'moderation':
        return <ShieldCheck className="h-4 w-4" />;
      case 'gift':
        return <Gift className="h-4 w-4" />;
      case 'abuse':
        return <Zap className="h-4 w-4" />;
      case 'broadcasts':
        return <Megaphone className="h-4 w-4" />;
      case 'tokens':
        return (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-4 w-4"
            aria-hidden="true"
          >
            <polygon points="12 2.5 20 7.2 20 16.8 12 21.5 4 16.8 4 7.2" />
            <circle cx="12" cy="12" r="3" />
          </svg>
        );
      case 'mails':
        return <Mail className="h-4 w-4" />;
      case 'bot':
        return (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            className="h-4 w-4"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="8.5" />
            <circle cx="9.2" cy="11.5" r="1.3" fill="currentColor" />
            <circle cx="14.8" cy="11.5" r="1.3" fill="currentColor" />
          </svg>
        );
      case 'redeem':
        return (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            className="h-4 w-4"
            aria-hidden="true"
          >
            <rect x="3" y="8" width="18" height="8" rx="4" />
            <line x1="7.5" y1="12" x2="12" y2="12" />
          </svg>
        );
      case 'badges':
        return (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinejoin="round"
            className="h-4 w-4"
            aria-hidden="true"
          >
            <path d="M12 2.5l2.2 3.1 3.7-.7.9 3.7 3.5 1.5-1.5 3.4 1.5 3.4-3.5 1.5-.9 3.7-3.7-.7L12 21.5l-2.2-3.1-3.7.7-.9-3.7L1.7 14l1.5-3.4-1.5-3.4 3.5-1.5.9-3.7 3.7.7Z" />
          </svg>
        );
      case 'offline':
        return <WifiOff className="h-4 w-4" />;
      case 'skins':
        return <ImageIcon className="h-4 w-4" />;
      case 'multiplier':
        return <TrendingUp className="h-4 w-4" />;
    }
  };

  const adminGridItems: Array<{
    id: ConsoleSection;
    labelLine1: string;
    labelLine2?: string;
    ownerOnly?: boolean;
  }> = [
    { id: 'moderation', labelLine1: 'Moderate', labelLine2: 'content' },
    { id: 'gift', labelLine1: 'Gift Admin', labelLine2: 'Panel', ownerOnly: true },
    { id: 'abuse', labelLine1: 'Start Admin', labelLine2: 'Abuse' },
    { id: 'multiplier', labelLine1: 'Earnings', labelLine2: 'Multiplier (2x / .5x)', ownerOnly: true },
    { id: 'broadcasts', labelLine1: 'Announcement', labelLine2: 'to Chat' },
    { id: 'tokens', labelLine1: 'Token and', labelLine2: 'Points', ownerOnly: true },
    { id: 'mails', labelLine1: 'Send Mails', labelLine2: 'to User' },
    { id: 'bot', labelLine1: 'Quora AI', labelLine2: 'Owner Bot' },
    { id: 'redeem', labelLine1: 'Codes for Redeem-', labelLine2: 'ing tokens', ownerOnly: true },
    { id: 'badges', labelLine1: 'Verification', labelLine2: 'Badge', ownerOnly: true },
    { id: 'offline', labelLine1: 'Offline mode', labelLine2: 'use', ownerOnly: true },
    { id: 'skins', labelLine1: 'Background', labelLine2: 'Skins & Multipliers', ownerOnly: true },
  ];

  const previewBroadcastText =
    chatAnnouncementDraft.trim() || workspaceConfig?.chatAnnouncementText || '';

  const filteredBadgeUsers = (data?.users ?? []).filter((u) => {
    const q = badgeSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      u.displayName.toLowerCase().includes(q) ||
      (u.username || '').toLowerCase().includes(q) ||
      u.uid.toLowerCase().includes(q)
    );
  });

  const filteredOfflineUsers = (data?.users ?? []).filter((u) => {
    const q = offlineUserFilter.trim().toLowerCase();
    if (!q) return true;
    return (
      u.displayName.toLowerCase().includes(q) ||
      (u.username || '').toLowerCase().includes(q) ||
      u.uid.toLowerCase().includes(q)
    );
  });

  const activeGridMeta = section
    ? adminGridItems.find((g) => g.id === section) ?? null
    : null;

  return (
    <main className="min-h-0 flex-1 overflow-y-auto bg-white px-4 py-6 sm:px-8 dark:bg-slate-950">
      <div className="mx-auto max-w-3xl space-y-5">
        {/* Filled Emblem Header: [Shield] Admin Panel */}
        <div className="flex items-center justify-center gap-3 border-b border-slate-400/80 pb-4 dark:border-slate-700">
          <span
            aria-hidden="true"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-none border-2 border-slate-900 bg-slate-900 text-white dark:border-slate-200 dark:bg-slate-100 dark:text-slate-950"
          >
            <ShieldCheck className="h-4 w-4" />
          </span>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Admin Panel
          </h1>
        </div>

        {loadError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
            {loadError}
          </div>
        )}

        {!isOwner && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {canUseAllFeatures ? (
                    <Unlock className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Lock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                  )}
                  <span>
                    {canUseAllFeatures
                      ? 'All Admin Panel features unlocked'
                      : 'Unlock all Admin Panel features'}
                  </span>
                  {adminPassExpiresAtMs && adminPassExpiresAtMs > Date.now() && (
                    <span className="rounded bg-blue-600/10 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 dark:text-blue-300">
                      Pass until {formatDateTime(adminPassExpiresAtMs)}
                    </span>
                  )}
                </div>
                {!canUseAllFeatures && (
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {featureUnlockConfigured
                      ? 'Enter the Owner unlock password to enable every locked Admin Panel tool.'
                      : 'The Owner has not configured a feature unlock password yet.'}
                  </p>
                )}
              </div>

              {onBuyAdminPass && adminPassExpiresAtMs && adminPassExpiresAtMs > Date.now() && (
                <button
                  type="button"
                  disabled={extendingPass || tokensBalance < adminPassCostTokens}
                  onClick={async () => {
                    setExtendingPass(true);
                    setUnlockError(null);
                    try {
                      await onBuyAdminPass();
                      setUnlockNotice(`Extended Admin Pass by +1 day (-${adminPassCostTokens.toLocaleString()} tokens).`);
                    } catch (err) {
                      setUnlockError(err instanceof Error ? err.message : 'Unable to extend Admin Pass.');
                    } finally {
                      setExtendingPass(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-45 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  {extendingPass ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Clock className="h-3.5 w-3.5" />
                  )}
                  <span>Extend +1 Day ({adminPassCostTokens.toLocaleString()}T)</span>
                </button>
              )}
            </div>

            {!canUseAllFeatures && featureUnlockConfigured && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!unlockPwInput.trim() || unlockBusy) return;
                  setUnlockBusy(true);
                  setUnlockError(null);
                  setUnlockNotice(null);
                  try {
                    await unlockAllAdminFeatures(unlockPwInput);
                    setUnlockPwInput('');
                    setUnlockNotice('All Admin Panel features unlocked!');
                    await onFeaturesUnlocked?.();
                    await loadDashboard();
                    await loadAdminSkins();
                  } catch (err) {
                    setUnlockError(
                      err instanceof Error ? err.message : 'Incorrect unlock password.'
                    );
                  } finally {
                    setUnlockBusy(false);
                  }
                }}
                className="mt-3 flex flex-wrap items-center gap-2"
              >
                <div className="relative min-w-[200px] flex-1">
                  <input
                    type={showUnlockPw ? 'text' : 'password'}
                    value={unlockPwInput}
                    onChange={(e) => setUnlockPwInput(e.target.value)}
                    placeholder="Enter feature unlock password"
                    autoComplete="off"
                    className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-3 pr-9 text-xs text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => setShowUnlockPw((v) => !v)}
                    aria-label={showUnlockPw ? 'Hide password' : 'Show password'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    {showUnlockPw ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
                <button
                  type="submit"
                  disabled={unlockBusy || !unlockPwInput.trim()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-45 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white whitespace-nowrap"
                >
                  {unlockBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Unlock className="h-3.5 w-3.5" />}
                  <span>Unlock All</span>
                </button>
              </form>
            )}

            {unlockError && (
              <p className="mt-2 text-[11px] font-medium text-red-600 dark:text-red-400">
                {unlockError}
              </p>
            )}
            {unlockNotice && (
              <p className="mt-2 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                {unlockNotice}
              </p>
            )}
          </div>
        )}

        {isOwner && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                  <KeyRound className="h-3.5 w-3.5 text-slate-700 dark:text-slate-300" />
                  <span>Feature Unlock Password (for other admins)</span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  Stored securely as a server hash. Rotate anytime; users with a 1-day pass ({adminPassCostTokens.toLocaleString()} tokens) or Gifted Admin enter it to unlock all features.
                </p>
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const next = ownerNewPwInput.trim();
                  if (next.length < 6 || savingOwnerPw) return;
                  setSavingOwnerPw(true);
                  setOwnerPwError(null);
                  setOwnerPwMessage(null);
                  try {
                    await setAdminFeatureUnlockPassword(next);
                    setOwnerNewPwInput('');
                    setOwnerPwMessage(
                      'Password updated and takes effect immediately. Previous unlocks were cleared.'
                    );
                    await onRefreshAbuseStatus?.();
                  } catch (err) {
                    setOwnerPwError(
                      err instanceof Error ? err.message : 'Unable to update password.'
                    );
                  } finally {
                    setSavingOwnerPw(false);
                  }
                }}
                className="flex flex-wrap items-center gap-2"
              >
                <div className="relative">
                  <input
                    type={showOwnerNewPw ? 'text' : 'password'}
                    value={ownerNewPwInput}
                    onChange={(e) => setOwnerNewPwInput(e.target.value)}
                    placeholder="New password (min 6 chars)"
                    autoComplete="new-password"
                    className="w-48 rounded-lg border border-slate-300 bg-white py-1.5 pl-2.5 pr-8 text-xs text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => setShowOwnerNewPw((v) => !v)}
                    aria-label={showOwnerNewPw ? 'Hide password' : 'Show password'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    {showOwnerNewPw ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
                <button
                  type="submit"
                  disabled={savingOwnerPw || ownerNewPwInput.trim().length < 6}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-45 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white whitespace-nowrap"
                >
                  {savingOwnerPw ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                  <span>Save</span>
                </button>
              </form>
            </div>
            {ownerPwError && (
              <p className="mt-1.5 text-[11px] font-medium text-red-600 dark:text-red-400">
                {ownerPwError}
              </p>
            )}
            {ownerPwMessage && (
              <p className="mt-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                {ownerPwMessage}
              </p>
            )}
          </div>
        )}

        {/* Exact Sketch Ruled 2-Column × 5-Row Grid of Square Box + Rounded Label Button */}
        <div
          role="tablist"
          aria-label="Admin Panel Sections"
          className="relative grid grid-cols-1 border-y border-slate-300 sm:grid-cols-2 dark:border-slate-700"
        >
          {adminGridItems.map((item, idx) => {
            const active = section === item.id;
            const locked = Boolean(item.ownerOnly && !canUseAllFeatures);
            const isOddSpanRow =
              idx === adminGridItems.length - 1 && adminGridItems.length % 2 === 1;
            const isLeftCol = idx % 2 === 0 && !isOddSpanRow;
            const isLastRow =
              isOddSpanRow ||
              idx >= adminGridItems.length - (adminGridItems.length % 2 === 0 ? 2 : 1);
            return (
              <div
                key={item.id}
                className={`flex items-center px-3 py-3 sm:px-5 ${
                  isOddSpanRow ? 'sm:col-span-2' : ''
                } ${
                  !isLastRow ? 'border-b border-slate-300 dark:border-slate-700' : ''
                } ${isLeftCol ? 'sm:border-r sm:border-slate-300 sm:dark:border-slate-700' : ''}`}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={active}
                  disabled={locked}
                  onClick={() => {
                    if (locked) return;
                    setSection((prev) => (prev === item.id ? null : item.id));
                  }}
                  title={
                    locked
                      ? 'Enter the unlock password above to enable'
                      : `${item.labelLine1}${item.labelLine2 ? ` ${item.labelLine2}` : ''}`
                  }
                  className={`group flex w-full items-center gap-3 text-left transition-opacity ${
                    locked ? 'cursor-not-allowed opacity-40' : 'cursor-pointer'
                  }`}
                >
                  <span
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-none border-2 transition-colors ${
                      active
                        ? 'border-slate-950 bg-slate-950 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-950'
                        : 'border-slate-800 bg-white text-slate-900 group-hover:bg-slate-100 dark:border-slate-400 dark:bg-slate-900 dark:text-slate-100 dark:group-hover:bg-slate-800'
                    }`}
                  >
                    {renderSketchSquareIcon(item.id, locked)}
                  </span>
                  <span
                    className={`flex min-h-[46px] flex-1 flex-col justify-center rounded-xl border-2 px-3.5 py-1.5 text-[13px] font-medium leading-tight transition-colors ${
                      active
                        ? 'border-slate-950 bg-slate-950 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-950'
                        : 'border-slate-800 bg-white text-slate-900 group-hover:bg-slate-50 dark:border-slate-400 dark:bg-slate-900 dark:text-slate-100 dark:group-hover:bg-slate-800'
                    }`}
                  >
                    <span>{item.labelLine1}</span>
                    {item.labelLine2 && <span>{item.labelLine2}</span>}
                  </span>
                </button>
              </div>
            );
          })}
        </div>

        {/* Active Section Controls (opens only when user clicks one of the 10 options) */}
        {section !== null && (
          <div className="space-y-4 pt-2">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                <span>
                  {activeGridMeta
                    ? `${activeGridMeta.labelLine1}${activeGridMeta.labelLine2 ? ` ${activeGridMeta.labelLine2}` : ''}`
                    : 'Tool Details'}
                </span>
                <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                  ·
                </span>
                <span className="min-w-0 break-all font-display text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  {displayActorName}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void loadDashboard()}
                  disabled={loading}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSection(null)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <X className="h-3 w-3" />
                  <span>Close</span>
                </button>
              </div>
            </div>

            {section === 'moderation' && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>Registered Users</span>
                    <Users className="h-3.5 w-3.5 text-slate-400" />
                  </div>
                  <div className="mt-1 font-display text-xl font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                    {data ? data.users.length : '—'}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>Built Apps</span>
                    <Hammer className="h-3.5 w-3.5 text-slate-400" />
                  </div>
                  <div className="mt-1 font-display text-xl font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                    {data ? data.apps.length : '—'}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>Chat Threads</span>
                    <MessageSquare className="h-3.5 w-3.5 text-slate-400" />
                  </div>
                  <div className="mt-1 font-display text-xl font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                    {data ? data.threads.length : '—'}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>Redeem Codes</span>
                    <Ticket className="h-3.5 w-3.5 text-slate-400" />
                  </div>
                  <div className="mt-1 font-display text-xl font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                    {data ? data.redeemCodes.length : '—'}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* SECTION: Start Admin Abuse */}
        {section === 'abuse' && (
          <div className="space-y-5">
            <section
              className={`rounded-xl border bg-white p-5 dark:bg-slate-900 ${
                abuseLiveState.active
                  ? 'border-indigo-500/70 dark:border-indigo-600/70'
                  : 'border-amber-300/80 dark:border-amber-800/70'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800">
                <div className="flex items-start gap-2.5">
                  <div
                    className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                      abuseLiveState.active
                        ? 'bg-gradient-to-br from-[#1d4ed8] via-[#4338ca] to-[#7e22ce] text-white'
                        : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    <Zap className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Start Admin Abuse
                      </h2>
                      <span
                        className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                          abuseLiveState.active
                            ? 'bg-gradient-to-r from-[#1d4ed8] via-[#4338ca] to-[#7e22ce] text-white'
                            : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {abuseLiveState.active
                          ? abuseLiveState.scheduledActive && !abuseLiveState.manualActive
                            ? 'AUTO-ACTIVE (Saturday 5–6 PM PT)'
                            : 'LIVE NOW'
                          : 'Standby'}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Automatically starts a 5.0-second countdown in Chat every{' '}
                      <strong>Saturday at 4:59:55 PM PT</strong> (holds <strong>0.0</strong> for 1s,
                      then turns galaxy blue-purple for <strong>5:00–6:00 PM PT</strong>), or launch
                      manually to trigger the Chat countdown right away.
                    </p>
                  </div>
                </div>

                {abuseLiveState.untilMs > 0 && abuseLiveState.manualActive && (
                  <div className="rounded-md bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                    Ends {formatDateTime(abuseLiveState.untilMs)}
                  </div>
                )}
              </div>

              {abuseError && (
                <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                  {abuseError}
                </div>
              )}

              {abuseSuccess && (
                <div className="mt-3 flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                  <Check className="h-3.5 w-3.5" />
                  <span>{abuseSuccess}</span>
                </div>
              )}

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-12">
                <div className="sm:col-span-3">
                  <label
                    htmlFor="admin-abuse-duration"
                    className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                  >
                    Manual Event Duration
                  </label>
                  <select
                    id="admin-abuse-duration"
                    value={abuseDurationDraft}
                    onChange={(e) =>
                      setAbuseDurationDraft(e.target.value as '15' | '30' | '60' | '0')
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    <option value="15">15 minutes</option>
                    <option value="30">30 minutes</option>
                    <option value="60">60 minutes (1 hour)</option>
                    <option value="0">Until stopped manually</option>
                  </select>
                </div>

                <div className="sm:col-span-5">
                  <label
                    htmlFor="admin-abuse-note"
                    className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                  >
                    Event Message (optional)
                  </label>
                  <input
                    id="admin-abuse-note"
                    type="text"
                    maxLength={160}
                    value={abuseNoteDraft}
                    onChange={(e) => setAbuseNoteDraft(e.target.value)}
                    placeholder="e.g. Weekend Drop! Claim 2 Points during Admin Abuse!"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
                  />
                </div>

                <div className="flex items-end gap-2 sm:col-span-4">
                  <button
                    type="button"
                    disabled={savingAbuse}
                    onClick={() => void handleToggleAdminAbuse(true)}
                    className="inline-flex h-[34px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-amber-600 px-3 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50 whitespace-nowrap"
                  >
                    {savingAbuse ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Zap className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {abuseLiveState.manualActive ? 'Restart Event (+2 pts)' : 'Start Admin Abuse'}
                    </span>
                  </button>
                  {abuseLiveState.manualActive && (
                    <button
                      type="button"
                      disabled={savingAbuse}
                      onClick={() => void handleToggleAdminAbuse(false)}
                      className="inline-flex h-[34px] items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      <Pause className="h-3.5 w-3.5" />
                      <span>Stop</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950">
                <div className="text-slate-700 dark:text-slate-300">
                  Every Admin Abuse grants <strong className="font-mono text-slate-950 dark:text-white">2 pts</strong> base
                  {earningsBoostState?.active ? (
                    <>
                      {' '}
                      · Active Boost:{' '}
                      <strong className="font-mono text-blue-600 dark:text-blue-400">
                        {earningsBoostState.multiplier}x
                      </strong>{' '}
                      ({'='}{' '}
                      <strong className="font-mono text-slate-950 dark:text-white">
                        {Math.max(1, Math.round(2 * earningsBoostState.multiplier))} pt
                        {Math.max(1, Math.round(2 * earningsBoostState.multiplier)) === 1 ? '' : 's'}
                      </strong>
                      )
                    </>
                  ) : null}
                </div>
                {canUseAllFeatures && (
                  <button
                    type="button"
                    onClick={() => setSection('multiplier')}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    <TrendingUp className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                    <span>Set 2x / 0.5x Earnings</span>
                  </button>
                )}
              </div>
            </section>
          </div>
        )}

        {/* SECTION: Global Earnings Multiplier (0.5x, 2x, Custom · Limited Time or Unlimited) */}
        {section === 'multiplier' && canUseAllFeatures && (
          <div className="space-y-5">
            <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800">
                <div className="flex items-start gap-2.5">
                  <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600/15 text-blue-600 dark:text-blue-400">
                    <TrendingUp className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Global Earnings Multiplier (x2, 0.5x, Custom)
                      </h2>
                      <span
                        className={`rounded px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
                          earningsBoostState?.active
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {earningsBoostState?.active
                          ? `${earningsBoostState.multiplier}x ACTIVE`
                          : '1x Default'}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Multiply all user Earnings (Admin Abuse 2 pts, activity points, and redeem drops) by{' '}
                      <strong className="font-mono">0.5x</strong>, <strong className="font-mono">2x</strong>,{' '}
                      <strong className="font-mono">5x</strong>, or any custom factor for a{' '}
                      <strong>Limited Time</strong> or <strong>Unlimited</strong>.
                    </p>
                  </div>
                </div>

                {earningsBoostState?.active && (
                  <div className="flex items-center gap-1.5 rounded-md bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-blue-800 dark:bg-blue-950/50 dark:text-blue-200">
                    <Clock className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      {earningsBoostState.unlimited
                        ? 'Unlimited until stopped'
                        : `Ends ${formatDateTime(earningsBoostState.expiresAtMs)}`}
                    </span>
                  </div>
                )}
              </div>

              {boostError && (
                <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                  {boostError}
                </div>
              )}

              {boostSuccess && (
                <div className="mt-3 flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                  <Check className="h-3.5 w-3.5" />
                  <span>{boostSuccess}</span>
                </div>
              )}

              <div className="mt-4 space-y-4">
                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label
                      htmlFor="global-boost-multiplier"
                      className="text-[11px] font-medium text-slate-600 dark:text-slate-400"
                    >
                      Multiplier Factor (0.1x – 1000x)
                    </label>
                    <span className="font-mono text-xs font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                      2 base pts &times; {Number(boostMultiplierDraft) || 1}x ={' '}
                      {Math.max(1, Math.round(2 * (Number(boostMultiplierDraft) || 1)))} pts per Admin Abuse
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      id="global-boost-multiplier"
                      type="number"
                      min={0.1}
                      max={1000}
                      step="0.1"
                      value={boostMultiplierDraft}
                      onChange={(e) => setBoostMultiplierDraft(e.target.value)}
                      className="w-36 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 tabular-nums focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {['0.25', '0.5', '1', '1.5', '2', '2.5', '5', '10'].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setBoostMultiplierDraft(preset)}
                          className={`rounded-md border px-2.5 py-1.5 font-mono text-xs font-semibold transition-colors tabular-nums ${
                            boostMultiplierDraft === preset
                              ? 'border-blue-600 bg-blue-600 text-white'
                              : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800'
                          }`}
                        >
                          {preset}x
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                  <div className="sm:col-span-5">
                    <span className="mb-1.5 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      Duration Mode
                    </span>
                    <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-950">
                      <button
                        type="button"
                        onClick={() => setBoostUnlimitedDraft(false)}
                        className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                          !boostUnlimitedDraft
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                        }`}
                      >
                        Limited Time
                      </button>
                      <button
                        type="button"
                        onClick={() => setBoostUnlimitedDraft(true)}
                        className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                          boostUnlimitedDraft
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                        }`}
                      >
                        Unlimited
                      </button>
                    </div>
                  </div>

                  <div className="sm:col-span-4">
                    <label
                      htmlFor="global-boost-minutes"
                      className="mb-1.5 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                    >
                      {boostUnlimitedDraft ? 'Duration' : 'Minutes (Limited Time)'}
                    </label>
                    {boostUnlimitedDraft ? (
                      <div className="flex h-[34px] items-center rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                        Runs until stopped
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <input
                          id="global-boost-minutes"
                          type="number"
                          min={1}
                          max={43200}
                          value={boostDurationDraft}
                          onChange={(e) => setBoostDurationDraft(e.target.value)}
                          className="w-24 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 tabular-nums focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        />
                        {['5', '15', '30', '60'].map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setBoostDurationDraft(m)}
                            className={`rounded border px-2 py-1 font-mono text-[11px] font-medium ${
                              boostDurationDraft === m
                                ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                            }`}
                          >
                            {m}m
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="sm:col-span-3">
                    <label
                      htmlFor="global-boost-note"
                      className="mb-1.5 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                    >
                      Label (optional)
                    </label>
                    <input
                      id="global-boost-note"
                      type="text"
                      maxLength={120}
                      value={boostNoteDraft}
                      onChange={(e) => setBoostNoteDraft(e.target.value)}
                      placeholder="e.g. Happy Hour"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={savingBoost}
                    onClick={() => void handleSaveEarningsBoost(true)}
                    className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
                  >
                    {savingBoost ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <TrendingUp className="h-3.5 w-3.5" />
                    )}
                    <span>
                      Activate {Number(boostMultiplierDraft) || 1}x Earnings (
                      {boostUnlimitedDraft ? 'Unlimited' : `${Number(boostDurationDraft) || 15}m`})
                    </span>
                  </button>

                  {earningsBoostState?.active && (
                    <button
                      type="button"
                      disabled={savingBoost}
                      onClick={() => void handleSaveEarningsBoost(false)}
                      className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      <Pause className="h-3.5 w-3.5" />
                      <span>Reset to 1x</span>
                    </button>
                  )}
                </div>
              </div>
            </section>
          </div>
        )}

        {/* SECTION: Quora AI Owner Bot + Usage Limits */}
        {section === 'bot' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setBotSubView('bot')}
                className={`inline-flex items-center gap-1.5 rounded-none border-2 px-3.5 py-2 text-xs font-semibold transition-colors ${
                  botSubView === 'bot'
                    ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                }`}
              >
                <Bot className="h-3.5 w-3.5" />
                <span>Quora AI Owner Bot</span>
              </button>
              <button
                type="button"
                onClick={() => setBotSubView('limits')}
                className={`inline-flex items-center gap-1.5 rounded-none border-2 px-3.5 py-2 text-xs font-semibold transition-colors ${
                  botSubView === 'limits'
                    ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                }`}
              >
                <Gauge className="h-3.5 w-3.5" />
                <span>Usage Limits (Owner &amp; Users)</span>
              </button>
            </div>

            {botSubView === 'bot' && (
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-6 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex items-start gap-2.5 border-b border-slate-200 pb-3 dark:border-slate-800">
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300">
                      <Bot className="h-4 w-4" />
                    </div>
                    <div>
                      <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Quora AI Owner Bot
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        Executes exact Admin Panel and Admin Abuse tasks from natural commands — start/stop Admin Abuse, set multipliers, announce at the top with your badge, grant tokens/points, manage limits, redeem codes, media tokens, badges, offline mode, and mail.
                      </p>
                    </div>
                  </div>

                  {botError && (
                    <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                      {botError}
                    </div>
                  )}

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {[
                      'Show live workspace status',
                      'Start Admin Abuse for 30 minutes',
                      'Stop Admin Abuse',
                      'Reset earnings multiplier to 1x',
                    ].map((quickCmd) => (
                      <button
                        key={quickCmd}
                        type="button"
                        disabled={botAsking}
                        onClick={() => void handleAskOwnerBot(quickCmd)}
                        className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        {quickCmd}
                      </button>
                    ))}
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleAskOwnerBot();
                    }}
                    className="mt-3 space-y-3"
                  >
                    <div>
                      <label
                        htmlFor="owner-bot-question"
                        className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                      >
                        Command or Question for Quora AI Owner Bot
                      </label>
                      <textarea
                        id="owner-bot-question"
                        rows={4}
                        maxLength={2000}
                        value={botQuestionDraft}
                        onChange={(e) => setBotQuestionDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                            e.preventDefault();
                            void handleAskOwnerBot();
                          }
                        }}
                        placeholder="e.g. Start Admin Abuse for 30 min, set 5x multiplier, and announce hello"
                        className="w-full resize-y rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="owner-bot-context"
                        className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                      >
                        Optional Context / Tone
                      </label>
                      <input
                        id="owner-bot-context"
                        type="text"
                        maxLength={400}
                        value={botContextDraft}
                        onChange={(e) => setBotContextDraft(e.target.value)}
                        placeholder="e.g. Confirm exact values briefly"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-950/60">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <label
                          htmlFor="owner-bot-schedule-at"
                          className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
                        >
                          <Clock className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                          <span>Schedule Time (Optional — start after this time)</span>
                        </label>
                        {(botScheduleAtDraft || botDelayAmountDraft) && (
                          <button
                            type="button"
                            onClick={() => {
                              setBotScheduleAtDraft('');
                              setBotDelayAmountDraft('');
                            }}
                            className="text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                          >
                            Run now
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <div>
                          <span className="mb-1 block text-[10px] font-medium text-slate-500 dark:text-slate-400">
                            Exact date &amp; time
                          </span>
                          <input
                            id="owner-bot-schedule-at"
                            type="datetime-local"
                            value={botScheduleAtDraft}
                            onChange={(e) => {
                              setBotScheduleAtDraft(e.target.value);
                              if (e.target.value) setBotDelayAmountDraft('');
                            }}
                            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                          />
                        </div>
                        <div>
                          <span className="mb-1 block text-[10px] font-medium text-slate-500 dark:text-slate-400">
                            Or start after
                          </span>
                          <div className="flex gap-1.5">
                            <input
                              type="number"
                              min={1}
                              max={365}
                              placeholder="e.g. 5"
                              value={botDelayAmountDraft}
                              onChange={(e) => {
                                setBotDelayAmountDraft(e.target.value);
                                if (e.target.value) setBotScheduleAtDraft('');
                              }}
                              className="w-full min-w-0 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                            />
                            <select
                              value={botDelayUnitDraft}
                              onChange={(e) =>
                                setBotDelayUnitDraft(
                                  e.target.value as 'seconds' | 'minutes' | 'hours'
                                )
                              }
                              className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                            >
                              <option value="seconds">sec</option>
                              <option value="minutes">min</option>
                              <option value="hours">hr</option>
                            </select>
                          </div>
                        </div>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {[
                          { label: '+1m', amount: '1', unit: 'minutes' as const },
                          { label: '+5m', amount: '5', unit: 'minutes' as const },
                          { label: '+15m', amount: '15', unit: 'minutes' as const },
                          { label: '+30m', amount: '30', unit: 'minutes' as const },
                          { label: '+1h', amount: '1', unit: 'hours' as const },
                        ].map((preset) => (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => {
                              setBotScheduleAtDraft('');
                              setBotDelayAmountDraft(preset.amount);
                              setBotDelayUnitDraft(preset.unit);
                            }}
                            className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={botAsking || botQuestionDraft.trim().length < 2}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                      {botAsking ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          <span>
                            {botScheduleAtDraft || botDelayAmountDraft
                              ? 'Scheduling Task...'
                              : 'Running Owner Task...'}
                          </span>
                        </>
                      ) : botScheduleAtDraft || botDelayAmountDraft ? (
                        <>
                          <Clock className="h-3.5 w-3.5" />
                          <span>
                            Schedule Task{' '}
                            {computeBotSchedulePayload().previewLabel
                              ? `(${computeBotSchedulePayload().previewLabel})`
                              : ''}
                          </span>
                        </>
                      ) : (
                        <>
                          <Bot className="h-3.5 w-3.5" />
                          <span>Run with AI Owner Bot</span>
                        </>
                      )}
                    </button>
                  </form>
                </section>

                <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-6 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
                    <div>
                      <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Result &amp; Executed Tasks
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        Every exact action performed appears below and updates live.
                      </p>
                    </div>
                    {(botAnswer || botHistory.length > 0) && (
                      <div className="flex items-center gap-1.5">
                        {botAnswer && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard.writeText(botAnswer).then(() => {
                                  setBotCopied(true);
                                  setTimeout(() => setBotCopied(false), 1600);
                                }).catch(() => {});
                              }}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                            >
                              {botCopied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                              <span>{botCopied ? 'Copied' : 'Copy'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={sendingChatAnnouncement}
                              onClick={() => void handleSendChatAnnouncement(botAnswer)}
                              className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                            >
                              <Megaphone className="h-3 w-3" />
                              <span>Announce</span>
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setBotAnswer('');
                            setBotActions([]);
                            setBotHistory([]);
                            setBotError(null);
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>Clear</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {botActions.length > 0 && (
                    <ul className="mt-3 space-y-1.5">
                      {botActions.map((act, i) => (
                        <li
                          key={`${act.tool}-${i}`}
                          className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
                            act.ok
                              ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/35 dark:text-emerald-200'
                              : 'border-red-200 bg-red-50/70 text-red-900 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-200'
                          }`}
                        >
                          {act.ok ? (
                            <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <X className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600 dark:text-red-400" />
                          )}
                          <div className="min-w-0 flex-1">
                            <span className="font-semibold">{act.label}:</span>{' '}
                            <span className="break-words">{act.summary}</span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}

                  {botAnswer ? (
                    <div className="mt-3 max-h-[340px] overflow-y-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
                      {botAnswer}
                    </div>
                  ) : (
                    <div className="py-16 text-center text-xs text-slate-400 dark:text-slate-500">
                      Tell the Owner Bot any Admin Panel or Admin Abuse command to run it right away.
                    </div>
                  )}
                </section>

                <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-12 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
                    <div>
                      <h2 className="inline-flex items-center gap-1.5 font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                        <Clock className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                        <span>Scheduled Tasks</span>
                        {botScheduledTasks.filter((t) => t.status === 'pending').length > 0 && (
                          <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-semibold text-blue-800 dark:bg-blue-950 dark:text-blue-300">
                            {botScheduledTasks.filter((t) => t.status === 'pending').length} queued
                          </span>
                        )}
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        Tasks run automatically on the server when their scheduled time arrives, even if you close this tab.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={loadingBotSchedules}
                      onClick={() => void refreshScheduledBotTasks(false)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                    >
                      <RefreshCw className={`h-3 w-3 ${loadingBotSchedules ? 'animate-spin' : ''}`} />
                      <span>Refresh</span>
                    </button>
                  </div>

                  {botScheduledTasks.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-400 dark:text-slate-500">
                      No scheduled tasks yet. Set a time or delay above and click Schedule Task.
                    </div>
                  ) : (
                    <ul className="mt-3 space-y-2">
                      {botScheduledTasks.map((task) => {
                        const busy = botScheduleBusyId === task.id;
                        const statusColor =
                          task.status === 'completed'
                            ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/35 dark:text-emerald-300'
                            : task.status === 'running'
                              ? 'border-amber-200 bg-amber-50/70 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/35 dark:text-amber-300'
                              : task.status === 'failed'
                                ? 'border-red-200 bg-red-50/70 text-red-800 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-300'
                                : 'border-blue-200 bg-blue-50/70 text-blue-800 dark:border-blue-900/60 dark:bg-blue-950/35 dark:text-blue-300';
                        return (
                          <li
                            key={task.id}
                            className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/60"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span
                                    className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${statusColor}`}
                                  >
                                    {task.status === 'running' && (
                                      <Loader2 className="h-2.5 w-2.5 animate-spin" />
                                    )}
                                    <span>{task.status}</span>
                                  </span>
                                  <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                                    {new Date(task.scheduledForMs).toLocaleString()}
                                  </span>
                                  {task.status === 'pending' && (
                                    <span className="text-[11px] font-medium text-blue-600 dark:text-blue-400">
                                      ({formatScheduleCountdown(task.scheduledForMs, botScheduleNowMs)})
                                    </span>
                                  )}
                                  <span className="text-[11px] text-slate-400">
                                    by {isEmailLike(task.createdByName) ? 'Sm5nix' : task.createdByName}
                                  </span>
                                </div>
                                <p className="whitespace-pre-wrap font-medium text-slate-900 dark:text-slate-100">
                                  {task.question}
                                </p>
                                {task.context && (
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                    Context: {task.context}
                                  </p>
                                )}
                                {task.error && (
                                  <p className="text-[11px] text-red-600 dark:text-red-400">
                                    Error: {task.error}
                                  </p>
                                )}
                                {task.answer && (
                                  <p className="whitespace-pre-wrap rounded border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                                    {task.answer}
                                  </p>
                                )}
                              </div>
                              <div className="flex shrink-0 items-center gap-1.5">
                                {task.status === 'pending' && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleRunScheduledTaskNow(task.id)}
                                    className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-100 disabled:opacity-50 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300"
                                  >
                                    <Play className="h-3 w-3" />
                                    <span>Run Now</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={busy || task.status === 'running'}
                                  onClick={() => void handleCancelScheduledTask(task.id)}
                                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-red-50 hover:text-red-700 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-red-950/40 dark:hover:text-red-300"
                                >
                                  <Trash2 className="h-3 w-3" />
                                  <span>{task.status === 'pending' ? 'Cancel' : 'Delete'}</span>
                                </button>
                              </div>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              </div>
            )}
          </div>
        )}

        {/* Usage Limits subview inside Quora AI Owner Bot tab */}
        {section === 'bot' && botSubView === 'limits' && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Owner's Own Limit Card (Verified Owner Only) */}
            {isOwner && (
              <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-6 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
                  <div>
                    <h2 className="inline-flex items-center gap-1.5 font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                      <span>Owner&apos;s Own Limits</span>
                      <VerifiedBadge className="h-3.5 w-3.5 shrink-0" />
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Control your own daily AI quota or keep your account unlimited.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleSaveOwnerLimits()}
                    disabled={savingOwnerLimits}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white whitespace-nowrap shrink-0"
                  >
                    {savingOwnerLimits ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Saving...</span>
                      </>
                    ) : ownerLimitsSaved ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400 dark:text-emerald-600" />
                        <span>Saved</span>
                      </>
                    ) : (
                      <span>Save Owner Limit</span>
                    )}
                  </button>
                </div>

                {ownerLimitsError && (
                  <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                    {ownerLimitsError}
                  </div>
                )}

                <div className="mt-4 space-y-4">
                  <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3 dark:border-slate-800 dark:bg-slate-950">
                    <div>
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        Unlimited Owner Access
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        Bypass all daily photo, video, and chat caps for your Owner account.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={ownerUnlimitedDraft}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setOwnerUnlimitedDraft(checked);
                        if (!checked) {
                          if (ownerPhotoDraft === '-1') setOwnerPhotoDraft('50');
                          if (ownerVideoDraft === '-1') setOwnerVideoDraft('15');
                          if (ownerChatDraft === '-1') setOwnerChatDraft('500');
                        }
                      }}
                      className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                  </label>

                  <div className="grid grid-cols-3 gap-2.5">
                    <div>
                      <label
                        htmlFor="owner-photo-limit"
                        className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                      >
                        Photos / day
                      </label>
                      <input
                        id="owner-photo-limit"
                        type="number"
                        min={-1}
                        max={10000}
                        disabled={ownerUnlimitedDraft}
                        value={ownerUnlimitedDraft ? '-1' : ownerPhotoDraft}
                        onChange={(e) => setOwnerPhotoDraft(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs text-slate-900 tabular-nums disabled:bg-slate-100 disabled:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:disabled:bg-slate-900"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="owner-video-limit"
                        className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                      >
                        Videos / day
                      </label>
                      <input
                        id="owner-video-limit"
                        type="number"
                        min={-1}
                        max={10000}
                        disabled={ownerUnlimitedDraft}
                        value={ownerUnlimitedDraft ? '-1' : ownerVideoDraft}
                        onChange={(e) => setOwnerVideoDraft(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs text-slate-900 tabular-nums disabled:bg-slate-100 disabled:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:disabled:bg-slate-900"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="owner-chat-limit"
                        className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                      >
                        Chats / day
                      </label>
                      <input
                        id="owner-chat-limit"
                        type="number"
                        min={-1}
                        max={10000}
                        disabled={ownerUnlimitedDraft}
                        value={ownerUnlimitedDraft ? '-1' : ownerChatDraft}
                        onChange={(e) => setOwnerChatDraft(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs text-slate-900 tabular-nums disabled:bg-slate-100 disabled:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:disabled:bg-slate-900"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 px-3.5 py-2.5 text-xs dark:border-slate-800">
                    <div className="font-mono text-slate-600 tabular-nums dark:text-slate-300">
                      <span className="mr-2 font-sans text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        Your Usage Today:
                      </span>
                      {myDailyUsage.photosUsed}P · {myDailyUsage.videosUsed}V ·{' '}
                      {myDailyUsage.chatsUsed}C
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleResetOwnUsage()}
                      disabled={resettingMyUsage}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>{resettingMyUsage ? 'Resetting...' : 'Reset My Today'}</span>
                    </button>
                  </div>
                </div>
              </section>
            )}

            {/* Global Default Daily Limits Card */}
            <section
              className={`rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 ${
                isOwner ? 'lg:col-span-6' : 'lg:col-span-12'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
                <div>
                  <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Global Default Daily Limits
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Applied to all signed-in members without a custom override and guests.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleSaveDefaultLimits()}
                  disabled={savingDefaultLimits}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white whitespace-nowrap shrink-0"
                >
                  {savingDefaultLimits ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : defaultLimitsSaved ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400 dark:text-emerald-600" />
                      <span>Saved</span>
                    </>
                  ) : (
                    <span>Save Defaults</span>
                  )}
                </button>
              </div>

              {defaultLimitsError && (
                <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                  {defaultLimitsError}
                </div>
              )}

              <div className="mt-4 space-y-4">
                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label
                      htmlFor="default-photo-limit"
                      className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                    >
                      Photos / day
                    </label>
                    <input
                      id="default-photo-limit"
                      type="number"
                      min={-1}
                      max={10000}
                      value={defPhotoDraft}
                      onChange={(e) => setDefPhotoDraft(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs text-slate-900 tabular-nums focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="default-video-limit"
                      className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                    >
                      Videos / day
                    </label>
                    <input
                      id="default-video-limit"
                      type="number"
                      min={-1}
                      max={10000}
                      value={defVideoDraft}
                      onChange={(e) => setDefVideoDraft(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs text-slate-900 tabular-nums focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="default-chat-limit"
                      className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                    >
                      Chats / day
                    </label>
                    <input
                      id="default-chat-limit"
                      type="number"
                      min={-1}
                      max={10000}
                      value={defChatDraft}
                      onChange={(e) => setDefChatDraft(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs text-slate-900 tabular-nums focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                  <span>Value guide: -1 = Unlimited · 0 = Paused · 1–10000 = Daily cap</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setDefPhotoDraft('-1');
                        setDefVideoDraft('-1');
                        setDefChatDraft('-1');
                      }}
                      className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      Set All Unlimited
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDefPhotoDraft('10');
                        setDefVideoDraft('3');
                        setDefChatDraft('50');
                      }}
                      className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      Standard (10/3/50)
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* Customize Anyone's Limit & Active Overrides */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-12 dark:border-slate-800 dark:bg-slate-900">
              <div className="border-b border-slate-200 pb-3 dark:border-slate-800">
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Customize Anyone&apos;s Daily Limit
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Override daily photo, video, and chat quotas for any registered @username or User ID, grant Unlimited access, or reset their daily usage.
                </p>
              </div>

              {customLimitError && (
                <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                  {customLimitError}
                </div>
              )}

              {customLimitSuccess && (
                <div className="mt-3 flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                  <Check className="h-3.5 w-3.5" />
                  <span>{customLimitSuccess}</span>
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSaveCustomLimit();
                }}
                className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-12"
              >
                <div className="sm:col-span-4">
                  <label
                    htmlFor="custom-limit-user"
                    className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                  >
                    User (@username or User ID)
                  </label>
                  <input
                    id="custom-limit-user"
                    type="text"
                    list="spark-admin-user-list"
                    value={customTargetIdentifier}
                    onChange={(e) => setCustomTargetIdentifier(e.target.value)}
                    placeholder="@username or User ID"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
                  />
                  <datalist id="spark-admin-user-list">
                    {(data?.users ?? []).map((u) => (
                      <option
                        key={u.uid}
                        value={u.username ? `@${u.username}` : u.uid}
                      >
                        {u.displayName}
                      </option>
                    ))}
                  </datalist>
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="custom-photo-limit"
                    className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                  >
                    Photos / day
                  </label>
                  <input
                    id="custom-photo-limit"
                    type="number"
                    min={-1}
                    max={10000}
                    disabled={customUnlimitedDraft}
                    value={customUnlimitedDraft ? '-1' : customPhotoDraft}
                    onChange={(e) => setCustomPhotoDraft(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs text-slate-900 tabular-nums disabled:bg-slate-100 disabled:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:disabled:bg-slate-900"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="custom-video-limit"
                    className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                  >
                    Videos / day
                  </label>
                  <input
                    id="custom-video-limit"
                    type="number"
                    min={-1}
                    max={10000}
                    disabled={customUnlimitedDraft}
                    value={customUnlimitedDraft ? '-1' : customVideoDraft}
                    onChange={(e) => setCustomVideoDraft(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs text-slate-900 tabular-nums disabled:bg-slate-100 disabled:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:disabled:bg-slate-900"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="custom-chat-limit"
                    className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                  >
                    Chats / day
                  </label>
                  <input
                    id="custom-chat-limit"
                    type="number"
                    min={-1}
                    max={10000}
                    disabled={customUnlimitedDraft}
                    value={customUnlimitedDraft ? '-1' : customChatDraft}
                    onChange={(e) => setCustomChatDraft(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs text-slate-900 tabular-nums disabled:bg-slate-100 disabled:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:disabled:bg-slate-900"
                  />
                </div>

                <div className="flex items-end sm:col-span-2">
                  <label className="flex h-[34px] w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200">
                    <span>Unlimited</span>
                    <input
                      type="checkbox"
                      checked={customUnlimitedDraft}
                      onChange={(e) => setCustomUnlimitedDraft(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                  </label>
                </div>

                <div className="sm:col-span-9">
                  <input
                    type="text"
                    maxLength={160}
                    value={customNoteDraft}
                    onChange={(e) => setCustomNoteDraft(e.target.value)}
                    placeholder="Optional note (e.g. VIP creator, Team member, Temporarily paused)"
                    aria-label="Custom limit note"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
                  />
                </div>

                <div className="sm:col-span-3">
                  <button
                    type="submit"
                    disabled={savingCustomLimit || !customTargetIdentifier.trim()}
                    className="inline-flex h-[34px] w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
                  >
                    {savingCustomLimit ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Gauge className="h-3.5 w-3.5" />
                    )}
                    <span>Save User Limit</span>
                  </button>
                </div>
              </form>

              {/* Custom User Overrides List */}
              <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-800">
                <div className="mb-2.5 flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Custom User Overrides ({data?.userLimits.length ?? 0})
                  </h3>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Click &ldquo;Limit&rdquo; on any user in Moderation to prefill
                  </span>
                </div>

                {!data || data.userLimits.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    No per-user custom limits set yet. All members currently use Global Defaults.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                          <th className="py-2 pr-3 font-medium">User</th>
                          <th className="px-3 py-2 font-medium">Daily Limit</th>
                          <th className="px-3 py-2 font-medium">Today&apos;s Usage</th>
                          <th className="px-3 py-2 font-medium">Note</th>
                          <th className="py-2 pl-3 text-right font-medium">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {data.userLimits.map((lim) => {
                          const userRec = userById.get(lim.uid);
                          const usageRec = data.todayUsageByUid[lim.uid];
                          const busy = limitBusyUid === lim.uid;

                          return (
                            <tr
                              key={lim.uid}
                              className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                            >
                              <td className="py-2.5 pr-3">
                                <div className="font-medium text-slate-900 dark:text-slate-100">
                                  {userRec?.displayName || formatOwnerLabel(lim.uid)}
                                </div>
                                <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                  {userRec?.username
                                    ? `@${userRec.username}`
                                    : `${lim.uid.slice(0, 10)}…`}
                                </div>
                              </td>
                              <td className="px-3 py-2.5 font-mono text-[11px] text-slate-700 tabular-nums dark:text-slate-200">
                                {lim.unlimited ? (
                                  <span className="font-sans font-semibold text-emerald-600 dark:text-emerald-400">
                                    Unlimited
                                  </span>
                                ) : (
                                  <span>
                                    {formatLimitShort(lim.photoDailyLimit)} P ·{' '}
                                    {formatLimitShort(lim.videoDailyLimit)} V ·{' '}
                                    {formatLimitShort(lim.chatDailyLimit)} C
                                  </span>
                                )}
                              </td>
                              <td className="px-3 py-2.5 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                                {usageRec
                                  ? `${usageRec.photosUsed}P · ${usageRec.videosUsed}V · ${usageRec.chatsUsed}C`
                                  : '0P · 0V · 0C'}
                              </td>
                              <td className="max-w-[200px] truncate px-3 py-2.5 text-[11px] text-slate-500 dark:text-slate-400">
                                {lim.note || '—'}
                              </td>
                              <td className="py-2.5 pl-3 text-right">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => {
                                      setCustomTargetIdentifier(
                                        userRec?.username
                                          ? `@${userRec.username}`
                                          : lim.uid
                                      );
                                      setCustomUnlimitedDraft(lim.unlimited);
                                      setCustomPhotoDraft(String(lim.photoDailyLimit));
                                      setCustomVideoDraft(String(lim.videoDailyLimit));
                                      setCustomChatDraft(String(lim.chatDailyLimit));
                                      setCustomNoteDraft(lim.note ?? '');
                                    }}
                                    className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                                  >
                                    Edit
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleResetTargetUsage(lim.uid)}
                                    title="Reset today's usage counters to 0"
                                    className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                                  >
                                    Reset Usage
                                  </button>
                                  {isOwner ? (
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => void handleDeleteCustomLimit(lim.uid)}
                                      aria-label={`Remove custom limit for ${lim.uid}`}
                                      className="rounded-md p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  ) : (
                                    <span className="text-[10px] font-medium text-slate-400 px-1">
                                      Owner only
                                    </span>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>
          </div>
        )}

        {/* SECTION 2: Chat Broadcasts */}
        {section === 'broadcasts' && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
                <div>
                  <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Announce in Chat
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Deliver an instant verified Owner broadcast into users&apos; active chat threads.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleSendChatAnnouncement()}
                  disabled={sendingChatAnnouncement || !chatAnnouncementDraft.trim()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {sendingChatAnnouncement ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Sending...</span>
                    </>
                  ) : chatAnnouncementSent ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      <span>Sent to Chat</span>
                    </>
                  ) : (
                    <>
                      <Send className="h-3.5 w-3.5" />
                      <span>Send to Chat</span>
                    </>
                  )}
                </button>
              </div>

              {chatAnnouncementError && (
                <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                  {chatAnnouncementError}
                </div>
              )}

              <div className="mt-4 space-y-2">
                <textarea
                  rows={4}
                  maxLength={2000}
                  value={chatAnnouncementDraft}
                  onChange={(e) => setChatAnnouncementDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                      e.preventDefault();
                      void handleSendChatAnnouncement();
                    }
                  }}
                  placeholder="Write your announcement message..."
                  aria-label="Announcement message to send in chat"
                  className="w-full resize-y rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
                />
                <div className="flex items-center justify-between text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                  <span>Press Ctrl/Cmd + Enter to broadcast</span>
                  <span>{chatAnnouncementDraft.length} / 2000</span>
                </div>
              </div>

              {/* Live Chat Appearance Preview */}
              <div className="mt-5 space-y-2 border-t border-slate-200 pt-4 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {chatAnnouncementDraft.trim()
                      ? 'Live Chat Preview'
                      : 'Active Broadcast in Chat'}
                  </span>
                  {workspaceConfig?.chatAnnouncementText && (
                    <button
                      type="button"
                      onClick={() => void handleClearActiveChatAnnouncement()}
                      disabled={sendingChatAnnouncement}
                      className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 whitespace-nowrap"
                    >
                      Clear Active
                    </button>
                  )}
                </div>

                {previewBroadcastText ? (
                  <div className="rounded-xl border border-blue-200 bg-blue-50/60 px-4 py-3 text-sm leading-relaxed text-slate-900 dark:border-blue-900/60 dark:bg-blue-950/25 dark:text-slate-100">
                    <div className="flex items-start gap-2.5">
                      <Megaphone className="mt-1 h-4 w-4 shrink-0 text-[#1877F2]" />
                      <div className="min-w-0 flex-1">
                        <span className="inline-flex items-center gap-1 align-baseline font-display font-semibold text-slate-950 dark:text-white">
                          <span>
                            {chatAnnouncementDraft.trim()
                              ? displayActorName
                              : workspaceConfig?.chatAnnouncementBy &&
                                  !isEmailLike(workspaceConfig.chatAnnouncementBy)
                                ? workspaceConfig.chatAnnouncementBy
                                : displayActorName}
                          </span>
                          <VerifiedBadge className="h-4 w-4 translate-y-[1px]" />
                          <span>:</span>
                        </span>{' '}
                        <span className="whitespace-pre-wrap text-slate-800 dark:text-slate-100">
                          {previewBroadcastText}
                        </span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-lg border border-dashed border-slate-200 px-4 py-4 text-center text-xs text-slate-400 dark:border-slate-800">
                    Type above to preview how your Owner announcement appears in user chats.
                  </div>
                )}
              </div>
            </section>

            {/* Right: Broadcast History */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="border-b border-slate-200 pb-3 dark:border-slate-800">
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Broadcast History ({data?.announcements.length ?? 0})
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Re-send previous announcements or remove old entries.
                </p>
              </div>

              {!data || data.announcements.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                  No chat announcements sent yet.
                </div>
              ) : (
                <ul className="mt-3 max-h-[420px] space-y-2 overflow-y-auto pr-1">
                  {data.announcements.map((ann) => (
                    <li
                      key={ann.id}
                      className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950"
                    >
                      <p className="whitespace-pre-wrap leading-relaxed text-slate-800 dark:text-slate-200">
                        <span className="inline-flex items-center gap-1 align-baseline font-display font-semibold text-slate-950 dark:text-white">
                          <span>{ann.sentBy || 'Owner'}</span>
                          {ann.sentByVerified !== false && (
                            <VerifiedBadge
                              className="h-3.5 w-3.5 translate-y-[0.5px]"
                              label={ann.sentByBadgeLabel || 'Verified Owner'}
                            />
                          )}
                          <span>:</span>
                        </span>{' '}
                        <span>{ann.message}</span>
                      </p>
                      <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-200/70 pt-2 dark:border-slate-800">
                        <span className="text-[11px] text-slate-400 tabular-nums">
                          {formatDateTime(ann.clientCreatedAt)}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={sendingChatAnnouncement}
                            onClick={() => void handleSendChatAnnouncement(ann.message)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                          >
                            <RotateCw className="h-3 w-3" />
                            <span>Re-send</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteAnnouncement(ann.id)}
                            aria-label="Delete announcement"
                            className="rounded-md p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}

        {/* SECTION 2B: Token and Points (Wallet Grants + AI Media Access Tokens) */}
        {section === 'tokens' && canUseAllFeatures && (
          <div className="space-y-5">
            {/* Top Card: Direct Tokens & Admin Abuse Points Grant */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800">
                <div className="flex items-start gap-2.5">
                  <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                    <Coins className="h-4 w-4" />
                  </div>
                  <div>
                    <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Grant Wallet Tokens &amp; Points
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Send any amount of AI Tokens and Admin Abuse Points (1,000 points = 1 token) straight into any user&apos;s balance.
                    </p>
                  </div>
                </div>
              </div>

              {walletGrantError && (
                <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                  {walletGrantError}
                </div>
              )}

              {quickGrantSuccess && (
                <div className="mt-3 flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                  <Check className="h-3.5 w-3.5 shrink-0" />
                  <span>{quickGrantSuccess}</span>
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleQuickGrantWallet();
                }}
                className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-12"
              >
                <div className="sm:col-span-5">
                  <label
                    htmlFor="quick-grant-user"
                    className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                  >
                    User (@username or User ID)
                  </label>
                  <input
                    id="quick-grant-user"
                    type="text"
                    list="spark-admin-wallet-user-list"
                    value={quickGrantIdentifier}
                    onChange={(e) => setQuickGrantIdentifier(e.target.value)}
                    placeholder="@username or User ID"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  <datalist id="spark-admin-wallet-user-list">
                    {(data?.users ?? []).map((u) => (
                      <option
                        key={u.uid}
                        value={u.username ? `@${u.username}` : u.uid}
                      >
                        {u.displayName}
                      </option>
                    ))}
                  </datalist>
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="quick-grant-tokens"
                    className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                  >
                    Add Tokens
                  </label>
                  <input
                    id="quick-grant-tokens"
                    type="number"
                    min={0}
                    value={quickGrantTokens}
                    onChange={(e) => setQuickGrantTokens(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 tabular-nums focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="quick-grant-points"
                    className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                  >
                    Add Points
                  </label>
                  <input
                    id="quick-grant-points"
                    type="number"
                    min={0}
                    value={quickGrantPoints}
                    onChange={(e) => setQuickGrantPoints(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 tabular-nums focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                <div className="flex items-end sm:col-span-3">
                  <button
                    type="submit"
                    disabled={walletGrantBusy || !quickGrantIdentifier.trim()}
                    className="inline-flex h-[34px] w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 whitespace-nowrap"
                  >
                    {walletGrantBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Coins className="h-3.5 w-3.5" />
                    )}
                    <span>Grant Balance</span>
                  </button>
                </div>
              </form>
            </section>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Left: Issue New AI Media Access Token */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-start gap-2.5 border-b border-slate-200 pb-3 dark:border-slate-800">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300">
                  <KeyRound className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Issue AI Media Access Token
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Only you (Owner) can mint, give, pause, or adjust tokens required for AI Photo and AI Video generation.
                  </p>
                </div>
              </div>

              {tokenError && (
                <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                  {tokenError}
                </div>
              )}

              {tokenSuccess && (
                <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                  <span className="inline-flex items-center gap-1.5">
                    <Check className="h-3.5 w-3.5 shrink-0" />
                    <span>{tokenSuccess}</span>
                  </span>
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleCreateMediaToken();
                }}
                className="mt-4 space-y-3"
              >
                <div>
                  <label
                    htmlFor="token-code-input"
                    className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                  >
                    Access Code (4–40 uppercase letters/numbers)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="token-code-input"
                      type="text"
                      value={tokenCodeDraft}
                      onChange={(e) => setTokenCodeDraft(normalizeMediaTokenCode(e.target.value))}
                      placeholder="SPK-XXXX-XXXX"
                      className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs font-semibold tracking-wider text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => setTokenCodeDraft(generateMediaTokenCode())}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                    >
                      <RotateCw className="h-3.5 w-3.5" />
                      <span>New</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="token-label-input"
                      className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                    >
                      Token Name
                    </label>
                    <input
                      id="token-label-input"
                      type="text"
                      maxLength={80}
                      value={tokenLabelDraft}
                      onChange={(e) => setTokenLabelDraft(e.target.value)}
                      placeholder="Creator Pass"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="token-target-input"
                      className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                    >
                      Assign User (optional)
                    </label>
                    <input
                      id="token-target-input"
                      type="text"
                      list="spark-admin-token-user-list"
                      value={tokenTargetDraft}
                      onChange={(e) => setTokenTargetDraft(e.target.value)}
                      placeholder="@username or blank = open code"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
                    />
                    <datalist id="spark-admin-token-user-list">
                      {(data?.users ?? []).map((u) => (
                        <option
                          key={u.uid}
                          value={u.username ? `@${u.username}` : u.uid}
                        >
                          {u.displayName}
                        </option>
                      ))}
                    </datalist>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div>
                    <label
                      htmlFor="token-photo-allowance"
                      className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                    >
                      Photos (-1=∞)
                    </label>
                    <input
                      id="token-photo-allowance"
                      type="number"
                      min={-1}
                      max={10000}
                      value={tokenPhotoDraft}
                      onChange={(e) => setTokenPhotoDraft(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs text-slate-900 tabular-nums focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="token-video-allowance"
                      className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                    >
                      Videos (-1=∞)
                    </label>
                    <input
                      id="token-video-allowance"
                      type="number"
                      min={-1}
                      max={10000}
                      value={tokenVideoDraft}
                      onChange={(e) => setTokenVideoDraft(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs text-slate-900 tabular-nums focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="token-max-users"
                      className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                    >
                      Max Users
                    </label>
                    <input
                      id="token-max-users"
                      type="number"
                      min={1}
                      max={50}
                      disabled={Boolean(tokenTargetDraft.trim())}
                      value={tokenTargetDraft.trim() ? '1' : tokenMaxUsersDraft}
                      onChange={(e) => setTokenMaxUsersDraft(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs text-slate-900 tabular-nums disabled:bg-slate-100 disabled:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:disabled:bg-slate-900"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="token-expiry"
                      className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                    >
                      Expires
                    </label>
                    <select
                      id="token-expiry"
                      value="0"
                      onChange={() => setTokenExpiryDraft('0')}
                      disabled
                      className="w-full rounded-lg border border-slate-300 bg-slate-50 px-2 py-2 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                    >
                      <option value="0">Never (until used)</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setTokenPhotoDraft('10');
                      setTokenVideoDraft('3');
                    }}
                    className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                  >
                    Starter (10P / 3V)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTokenPhotoDraft('50');
                      setTokenVideoDraft('15');
                    }}
                    className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                  >
                    Creator (50P / 15V)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTokenPhotoDraft('-1');
                      setTokenVideoDraft('-1');
                    }}
                    className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                  >
                    Unlimited VIP
                  </button>
                </div>

                <div>
                  <input
                    type="text"
                    maxLength={160}
                    value={tokenNoteDraft}
                    onChange={(e) => setTokenNoteDraft(e.target.value)}
                    placeholder="Optional note (e.g. Demo pass for friend)"
                    aria-label="Token note"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
                  />
                </div>

                <button
                  type="submit"
                  disabled={creatingToken || !tokenCodeDraft.trim()}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
                >
                  {creatingToken ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" />
                  )}
                  <span>Create &amp; Issue Token</span>
                </button>
              </form>
            </section>

            {/* Right: Manage Issued Access Tokens */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
                <div>
                  <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Issued AI Media Tokens ({data?.mediaTokens.length ?? 0})
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Copy codes to share, edit photo/video credits, pause access, or revoke anytime.
                  </p>
                </div>
              </div>

              {!data || data.mediaTokens.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                  No AI media access tokens issued yet. Create one on the left or click &ldquo;Token&rdquo; on any user row.
                </div>
              ) : (
                <ul className="mt-3 max-h-[560px] space-y-2.5 overflow-y-auto pr-1">
                  {data.mediaTokens.map((tok) => {
                    const isExpired = tok.expiresAtMs > 0 && Date.now() > tok.expiresAtMs;
                    const busy = tokenBusyId === tok.id;
                    const isEditing = editingTokenId === tok.id;
                    const recipientLabel = tok.assignedUid
                      ? tok.assignedUsername
                        ? `@${tok.assignedUsername}`
                        : formatOwnerLabel(tok.assignedUid)
                      : `Open code · ${tok.redemptionsCount}/${tok.maxRedemptions} users`;

                    return (
                      <li
                        key={tok.id}
                        className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-950"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <code className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-xs font-semibold tracking-wider text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
                                {tok.id}
                              </code>
                              <button
                                type="button"
                                onClick={() => void handleCopyTokenCode(tok.id)}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap"
                              >
                                {copiedTokenId === tok.id ? (
                                  <>
                                    <Check className="h-3 w-3 text-emerald-600" />
                                    <span>Copied</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3 w-3" />
                                    <span>Copy</span>
                                  </>
                                )}
                              </button>
                              <span
                                className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                                  !tok.active
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : isExpired
                                      ? 'text-red-600 dark:text-red-400'
                                      : 'text-emerald-600 dark:text-emerald-400'
                                }`}
                              >
                                {!tok.active ? 'Paused' : isExpired ? 'Expired' : 'Active'}
                              </span>
                            </div>
                            <div className="mt-1 font-medium text-slate-900 dark:text-slate-100">
                              {tok.label} ·{' '}
                              <span className="font-normal text-slate-600 dark:text-slate-300">
                                {recipientLabel}
                              </span>
                            </div>
                            <div className="mt-1 font-mono text-[11px] text-slate-600 tabular-nums dark:text-slate-400">
                              Photos: {tok.photosUsed}/
                              {tok.photoAllowance === -1 ? '∞' : tok.photoAllowance} · Videos:{' '}
                              {tok.videosUsed}/
                              {tok.videoAllowance === -1 ? '∞' : tok.videoAllowance}
                              {tok.expiresAtMs > 0
                                ? ` · Exp ${formatDate(tok.expiresAtMs)}`
                                : ' · No expiry'}
                            </div>
                            {tok.note && (
                              <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                                Note: {tok.note}
                              </div>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                if (isEditing) {
                                  setEditingTokenId(null);
                                } else {
                                  setEditingTokenId(tok.id);
                                  setEditTokenPhotoDraft(String(tok.photoAllowance));
                                  setEditTokenVideoDraft(String(tok.videoAllowance));
                                }
                              }}
                              className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 whitespace-nowrap"
                            >
                              {isEditing ? 'Cancel' : 'Edit Credits'}
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleResetMediaTokenUsage(tok)}
                              title="Reset used photo & video counts to 0"
                              className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 whitespace-nowrap"
                            >
                              Reset Used
                            </button>
                            {isOwner ? (
                              <>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleToggleMediaTokenActive(tok)}
                                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium disabled:opacity-50 whitespace-nowrap ${
                                    tok.active
                                      ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300'
                                      : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300'
                                  }`}
                                >
                                  {tok.active ? (
                                    <>
                                      <Pause className="h-3 w-3" />
                                      <span>Pause</span>
                                    </>
                                  ) : (
                                    <>
                                      <Play className="h-3 w-3" />
                                      <span>Activate</span>
                                    </>
                                  )}
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleDeleteMediaToken(tok.id)}
                                  aria-label={`Delete token ${tok.id}`}
                                  className="rounded-md p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </>
                            ) : (
                              <span className="text-[10px] font-medium text-slate-400 px-1 whitespace-nowrap">
                                Owner only
                              </span>
                            )}
                          </div>
                        </div>

                        {isEditing && (
                          <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                            <div>
                              <label className="mb-1 block text-[11px] text-slate-500 dark:text-slate-400">
                                Photo Limit (-1 = ∞)
                              </label>
                              <input
                                type="number"
                                min={-1}
                                max={10000}
                                value={editTokenPhotoDraft}
                                onChange={(e) => setEditTokenPhotoDraft(e.target.value)}
                                className="w-28 rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                              />
                            </div>
                            <div>
                              <label className="mb-1 block text-[11px] text-slate-500 dark:text-slate-400">
                                Video Limit (-1 = ∞)
                              </label>
                              <input
                                type="number"
                                min={-1}
                                max={10000}
                                value={editTokenVideoDraft}
                                onChange={(e) => setEditTokenVideoDraft(e.target.value)}
                                className="w-28 rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                              />
                            </div>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleSaveMediaTokenAllowances(tok)}
                              className="rounded-md bg-blue-600 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
                            >
                              Save Credits
                            </button>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
          </div>
        )}

        {/* SECTION 3: Gift Access (Owner Only) */}
        {section === 'gift' && canUseAllFeatures && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-start gap-2.5 border-b border-slate-200 pb-3 dark:border-slate-800">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
                  <Gift className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Gift Admin Panel Access
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Grant Admin Panel access to another Spark user by @username or User ID. Gifted admins cannot gift access to others.
                  </p>
                </div>
              </div>

              {giftError && (
                <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                  {giftError}
                </div>
              )}

              {giftSuccess && (
                <div className="mt-3 flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                  <Check className="h-3.5 w-3.5" />
                  <span>{giftSuccess}</span>
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleGiftAdmin();
                }}
                className="mt-4 space-y-3"
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <input
                    type="text"
                    value={giftIdentifier}
                    onChange={(e) => setGiftIdentifier(e.target.value)}
                    placeholder="@username or User ID"
                    aria-label="Recipient username or User ID"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
                  />
                  <input
                    type="text"
                    maxLength={160}
                    value={giftNote}
                    onChange={(e) => setGiftNote(e.target.value)}
                    placeholder="Optional gift note (e.g. Co-moderator)"
                    aria-label="Gift note"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={giftingBusy || !giftIdentifier.trim()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-amber-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
                >
                  {giftingBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Gift className="h-3.5 w-3.5" />
                  )}
                  <span>Gift Admin Access</span>
                </button>
              </form>

              <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-800">
                <div className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Permission Comparison
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                    <div className="inline-flex items-center gap-1 font-semibold text-slate-900 dark:text-slate-100">
                      <span>Owner</span>
                      <VerifiedBadge className="h-3.5 w-3.5" />
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      Full controls, broadcasts, user moderation, AI Media Access Tokens, and ability to gift or revoke admin access.
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                    <div className="inline-flex items-center gap-1 font-semibold text-slate-900 dark:text-slate-100">
                      <Gift className="h-3.5 w-3.5 text-amber-500" />
                      <span>Gifted Admin</span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      Can send broadcasts, manage workspace controls, and moderate content. Cannot mint media tokens or gift access.
                    </p>
                  </div>
                </div>
              </div>
            </section>

            {/* Right: Active Gifted Admins List */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="border-b border-slate-200 pb-3 dark:border-slate-800">
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Gifted Admins ({data?.gifts.length ?? 0})
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Users currently holding gifted Admin Panel access.
                </p>
              </div>

              {!data || data.gifts.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                  No gifted admins yet. Gift access using the form or from the Users table.
                </div>
              ) : (
                <ul className="mt-3 space-y-2">
                  {data.gifts.map((g) => (
                    <li
                      key={g.recipientUid}
                      className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950"
                    >
                      <div className="flex min-w-0 items-start gap-2.5">
                        <Gift className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 font-medium text-slate-900 dark:text-slate-100">
                            <span>{g.recipientName}</span>
                            {g.recipientUsername && (
                              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                @{g.recipientUsername}
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            Granted {formatDate(g.clientCreatedAt)} · Cannot gift others
                          </div>
                          {g.note && (
                            <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
                              Note: {g.note}
                            </p>
                          )}
                        </div>
                      </div>
                      {isOwner ? (
                        <button
                          type="button"
                          disabled={giftingBusy}
                          onClick={() => void handleRevokeGift(g.recipientUid)}
                          className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-red-600 transition-colors hover:bg-red-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-red-400 dark:hover:bg-red-950/40 whitespace-nowrap shrink-0"
                        >
                          Revoke
                        </button>
                      ) : (
                        <span className="text-[11px] font-medium text-slate-400 whitespace-nowrap shrink-0">
                          Owner only
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}

        {/* SECTION: Send Mails to User */}
        {section === 'mails' && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-6 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-start gap-2.5 border-b border-slate-200 pb-3 dark:border-slate-800">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300">
                  <Mail className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Send Mails to User
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Deliver direct inbox mail to any user (@username or UID) or choose All Users.
                  </p>
                </div>
              </div>

              {mailError && (
                <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                  {mailError}
                </div>
              )}

              {mailSuccess && (
                <div className="mt-3 flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                  <Check className="h-3.5 w-3.5" />
                  <span>{mailSuccess}</span>
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSendMailSubmit();
                }}
                className="mt-4 space-y-3"
              >
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label
                      htmlFor="mail-recipient-input"
                      className="text-[11px] font-medium text-slate-600 dark:text-slate-400"
                    >
                      Recipient (@username, UID, or ALL)
                    </label>
                    <button
                      type="button"
                      onClick={() => setMailRecipientDraft('ALL')}
                      className="text-[11px] font-medium text-blue-600 hover:underline dark:text-blue-400"
                    >
                      Broadcast to ALL
                    </button>
                  </div>
                  <input
                    id="mail-recipient-input"
                    type="text"
                    list="spark-admin-mail-user-list"
                    value={mailRecipientDraft}
                    onChange={(e) => setMailRecipientDraft(e.target.value)}
                    placeholder="ALL or @username or UID"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  <datalist id="spark-admin-mail-user-list">
                    <option value="ALL">All Users Broadcast</option>
                    {(data?.users ?? []).map((u) => (
                      <option
                        key={u.uid}
                        value={u.username ? `@${u.username}` : u.uid}
                      >
                        {u.displayName}
                      </option>
                    ))}
                  </datalist>
                </div>

                <div>
                  <label
                    htmlFor="mail-subject-input"
                    className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                  >
                    Subject
                  </label>
                  <input
                    id="mail-subject-input"
                    type="text"
                    required
                    maxLength={140}
                    value={mailSubjectDraft}
                    onChange={(e) => setMailSubjectDraft(e.target.value)}
                    placeholder="e.g. Secret Token Clue / Account Reward"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="mail-body-input"
                    className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                  >
                    Mail Message
                  </label>
                  <textarea
                    id="mail-body-input"
                    rows={5}
                    required
                    maxLength={2000}
                    value={mailBodyDraft}
                    onChange={(e) => setMailBodyDraft(e.target.value)}
                    placeholder="Write your message for the user's Inbox..."
                    className="w-full resize-y rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                <button
                  type="submit"
                  disabled={
                    sendingMail || !mailSubjectDraft.trim() || !mailBodyDraft.trim()
                  }
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {sendingMail ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  <span>Send Mail</span>
                </button>
              </form>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-6 dark:border-slate-800 dark:bg-slate-900">
              <div className="border-b border-slate-200 pb-3 dark:border-slate-800">
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Sent Mails ({data?.sentMails.length ?? 0})
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Recent direct and broadcast mails delivered to user inboxes.
                </p>
              </div>

              {!data || data.sentMails.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                  No mails sent yet.
                </div>
              ) : (
                <ul className="mt-3 max-h-[460px] space-y-2 overflow-y-auto pr-1">
                  {data.sentMails.map((m) => (
                    <li
                      key={m.id}
                      className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {m.subject}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            To: <span className="font-medium text-slate-700 dark:text-slate-300">{m.recipientLabel}</span> · {formatDateTime(m.clientCreatedAt)}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={mailBusyId === m.id}
                          onClick={() => void handleDeleteMail(m.id)}
                          aria-label={`Delete mail ${m.subject}`}
                          className="rounded-md p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <p className="mt-2 whitespace-pre-wrap text-slate-700 dark:text-slate-300">
                        {m.body}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}

        {/* SECTION: Codes for Redeeming Tokens (Owner Only — Guess-to-Redeem) */}
        {section === 'redeem' && canUseAllFeatures && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-start gap-2.5 border-b border-slate-200 pb-3 dark:border-slate-800">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300">
                  <Ticket className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Create Secret Redeem Code
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Make secret token codes that users try to guess by themselves (from Settings or Media Studio) to claim Tokens &amp; Points.
                  </p>
                </div>
              </div>

              {redeemError && (
                <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                  {redeemError}
                </div>
              )}

              {redeemSuccess && (
                <div className="mt-3 flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                  <Check className="h-3.5 w-3.5 shrink-0" />
                  <span>{redeemSuccess}</span>
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleCreateRedeemCode();
                }}
                className="mt-4 space-y-3"
              >
                <div>
                  <label
                    htmlFor="redeem-code-input"
                    className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                  >
                    Secret Guessable Code (3–40 chars)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="redeem-code-input"
                      type="text"
                      value={redeemCodeDraft}
                      onChange={(e) => setRedeemCodeDraft(normalizeRedeemCode(e.target.value))}
                      placeholder="SPARK50"
                      className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs font-semibold tracking-wider text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => setRedeemCodeDraft(generateSecretRedeemCode())}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 whitespace-nowrap"
                    >
                      <RotateCw className="h-3.5 w-3.5" />
                      <span>Random</span>
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="redeem-label-input"
                    className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                  >
                    Reward Title
                  </label>
                  <input
                    id="redeem-label-input"
                    type="text"
                    maxLength={80}
                    value={redeemLabelDraft}
                    onChange={(e) => setRedeemLabelDraft(e.target.value)}
                    placeholder="Weekend Mystery Code"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="redeem-hint-input"
                    className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                  >
                    Puzzle Clue / Hint (shown publicly without leaking code)
                  </label>
                  <input
                    id="redeem-hint-input"
                    type="text"
                    maxLength={200}
                    value={redeemHintDraft}
                    onChange={(e) => setRedeemHintDraft(e.target.value)}
                    placeholder="e.g. App name + token reward number in ALL CAPS"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="redeem-tokens-reward"
                      className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                    >
                      Tokens Reward
                    </label>
                    <input
                      id="redeem-tokens-reward"
                      type="number"
                      min={0}
                      value={redeemTokensDraft}
                      onChange={(e) => setRedeemTokensDraft(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs text-slate-900 tabular-nums focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="redeem-points-reward"
                      className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                    >
                      Points Reward
                    </label>
                    <input
                      id="redeem-points-reward"
                      type="number"
                      min={0}
                      value={redeemPointsDraft}
                      onChange={(e) => setRedeemPointsDraft(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs text-slate-900 tabular-nums focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="redeem-max-claims"
                      className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                    >
                      Max Claims
                    </label>
                    <input
                      id="redeem-max-claims"
                      type="number"
                      min={1}
                      max={500}
                      value={redeemMaxClaimsDraft}
                      onChange={(e) => setRedeemMaxClaimsDraft(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs text-slate-900 tabular-nums focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="redeem-expiry"
                      className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                    >
                      Expires
                    </label>
                    <select
                      id="redeem-expiry"
                      value={redeemExpiryDraft}
                      onChange={(e) =>
                        setRedeemExpiryDraft(e.target.value as '0' | '24h' | '7d' | '30d')
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      <option value="0">Never</option>
                      <option value="24h">24 Hours</option>
                      <option value="7d">7 Days</option>
                      <option value="30d">30 Days</option>
                    </select>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={creatingRedeem || redeemCodeDraft.trim().length < 3}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {creatingRedeem ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" />
                  )}
                  <span>Create Secret Redeem Code</span>
                </button>
              </form>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
              <div className="border-b border-slate-200 pb-3 dark:border-slate-800">
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Active Secret Redeem Codes ({data?.redeemCodes.length ?? 0})
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Secret code values stay hidden from non-owners; users only see puzzle hints and enter guesses.
                </p>
              </div>

              {!data || data.redeemCodes.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                  No secret redeem codes created yet.
                </div>
              ) : (
                <ul className="mt-3 max-h-[520px] space-y-2.5 overflow-y-auto pr-1">
                  {data.redeemCodes.map((rc) => {
                    const busy = redeemBusyId === rc.id;
                    const expired = rc.expiresAtMs > 0 && Date.now() > rc.expiresAtMs;
                    return (
                      <li
                        key={rc.id}
                        className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-950"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <code className="rounded border border-slate-200 bg-white px-2 py-0.5 font-mono text-xs font-semibold tracking-wider text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
                                {rc.id}
                              </code>
                              <button
                                type="button"
                                onClick={() => void handleCopyRedeemCode(rc.id)}
                                className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                              >
                                {copiedRedeemId === rc.id ? (
                                  <Check className="h-3 w-3 text-emerald-600" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                                <span>{copiedRedeemId === rc.id ? 'Copied' : 'Copy'}</span>
                              </button>
                              <span
                                className={`text-[11px] font-semibold ${
                                  !rc.active
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : expired
                                      ? 'text-red-600 dark:text-red-400'
                                      : 'text-emerald-600 dark:text-emerald-400'
                                }`}
                              >
                                {!rc.active ? 'Paused' : expired ? 'Expired' : 'Active'}
                              </span>
                            </div>
                            <div className="mt-1 font-medium text-slate-900 dark:text-slate-100">
                              {rc.label} · +{rc.tokenReward}T{rc.pointsReward > 0 ? ` · +${rc.pointsReward.toLocaleString()} pts` : ''} · Claimed {rc.claimsCount}/{rc.maxClaims}
                            </div>
                            {rc.hint && (
                              <div className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
                                Clue: {rc.hint}
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleToggleRedeemActive(rc)}
                              className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                            >
                              {rc.active ? 'Pause' : 'Activate'}
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleDeleteRedeemCode(rc)}
                              aria-label={`Delete redeem code ${rc.id}`}
                              className="rounded-md p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        )}

        {/* SECTION: Verification Badge (Owner Only) */}
        {section === 'badges' && canUseAllFeatures && (
          <div className="space-y-5">
            <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-start gap-2.5 border-b border-slate-200 pb-3 dark:border-slate-800">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-blue-200 bg-blue-50 text-[#1877F2] dark:border-blue-900/60 dark:bg-blue-950/40">
                  <BadgeCheck className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Grant or Revoke Verification Badge
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Give users a verified blue badge next to their name across Spark, or remove it anytime.
                  </p>
                </div>
              </div>

              {badgeError && (
                <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                  {badgeError}
                </div>
              )}

              {badgeSuccess && (
                <div className="mt-3 flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                  <Check className="h-3.5 w-3.5 shrink-0" />
                  <span>{badgeSuccess}</span>
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleGrantBadgeFromForm();
                }}
                className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-12"
              >
                <div className="sm:col-span-5">
                  <input
                    type="text"
                    list="spark-admin-badge-user-list"
                    value={badgeTargetIdentifier}
                    onChange={(e) => setBadgeTargetIdentifier(e.target.value)}
                    placeholder="@username or User ID"
                    aria-label="User for verification badge"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  <datalist id="spark-admin-badge-user-list">
                    {(data?.users ?? []).map((u) => (
                      <option
                        key={u.uid}
                        value={u.username ? `@${u.username}` : u.uid}
                      >
                        {u.displayName}
                      </option>
                    ))}
                  </datalist>
                </div>
                <div className="sm:col-span-4">
                  <input
                    type="text"
                    maxLength={40}
                    value={badgeLabelDraft}
                    onChange={(e) => setBadgeLabelDraft(e.target.value)}
                    placeholder="Badge label (e.g. Verified Creator)"
                    aria-label="Badge label"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
                <div className="sm:col-span-3">
                  <button
                    type="submit"
                    disabled={Boolean(badgeBusyUid) || !badgeTargetIdentifier.trim()}
                    className="inline-flex h-[34px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#1877F2] px-3 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    <BadgeCheck className="h-3.5 w-3.5" />
                    <span>Grant Badge</span>
                  </button>
                </div>
              </form>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  User Badges ({Object.keys(data?.verifiedBadgesByUid ?? {}).length} verified)
                </h3>
                <input
                  type="search"
                  value={badgeSearch}
                  onChange={(e) => setBadgeSearch(e.target.value)}
                  placeholder="Filter users..."
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 sm:w-64 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredBadgeUsers.map((u) => {
                  const badge = data?.verifiedBadgesByUid?.[u.uid] || u.verifiedBadge;
                  const isSelfOwner =
                    currentUserUid === u.uid ||
                    u.uid === 'local_a455ef383ec70523cdfe' ||
                    u.uid === 'DPCj4CWvA1R7D9wx5L0gvQIgXxy2' ||
                    u.username?.toLowerCase() === 'quora';
                  const busy = badgeBusyUid === u.uid;
                  return (
                    <div
                      key={u.uid}
                      className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 font-medium text-slate-900 dark:text-slate-100">
                          <span>{u.displayName}</span>
                          {(isSelfOwner || badge) && (
                            <VerifiedBadge
                              className="h-3.5 w-3.5"
                              label={isSelfOwner ? 'Verified Owner' : badge?.label || 'Verified'}
                            />
                          )}
                          {u.username && (
                            <span className="font-mono text-[11px] text-slate-500">
                              @{u.username}
                            </span>
                          )}
                        </div>
                        {badge && !isSelfOwner && (
                          <div className="text-[11px] text-[#1877F2]">
                            Label: {badge.label}
                          </div>
                        )}
                      </div>
                      {isSelfOwner ? (
                        <span className="text-[11px] font-medium text-slate-400">
                          Permanent Owner Badge
                        </span>
                      ) : badge ? (
                        isOwner ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleGrantOrRevokeBadge(u, false)}
                            className="rounded-md border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-medium text-red-700 hover:bg-red-100 disabled:opacity-50 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                          >
                            Revoke Badge
                          </button>
                        ) : (
                          <span className="text-[11px] font-medium text-slate-400">
                            Owner only
                          </span>
                        )
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleGrantOrRevokeBadge(u, true, badgeLabelDraft)}
                          className="rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-100 disabled:opacity-50 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300"
                        >
                          Grant Blue Badge
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {/* SECTION: Offline mode use (Owner Only) */}
        {section === 'offline' && canUseAllFeatures && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Left: Per-User Offline / Online Toggle List */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
                <div>
                  <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Offline mode use — Per-User Access Control
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Force any user account offline immediately with an optional reason or bring them back online.
                  </p>
                </div>
                <input
                  type="search"
                  value={offlineUserFilter}
                  onChange={(e) => setOfflineUserFilter(e.target.value)}
                  placeholder="Search user..."
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 sm:w-48 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              {offlineError && (
                <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                  {offlineError}
                </div>
              )}

              <div className="mt-3 max-h-[480px] divide-y divide-slate-200 overflow-y-auto dark:divide-slate-800">
                {filteredOfflineUsers.map((u) => {
                  const isSelfOwner = currentUserUid === u.uid;
                  const accessCtrl = data?.userAccessControls?.[u.uid];
                  const isForcedOffline = accessCtrl?.forceOffline === true;
                  const busy = offlineBusyUid === u.uid;
                  return (
                    <div
                      key={u.uid}
                      className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 font-medium text-slate-900 dark:text-slate-100">
                          <span>{u.displayName}</span>
                          {u.username && (
                            <span className="font-mono text-[11px] text-slate-500">
                              @{u.username}
                            </span>
                          )}
                        </div>
                        {isForcedOffline && (
                          <div className="text-[11px] text-red-600 dark:text-red-400">
                            Offline{accessCtrl?.reason ? `: ${accessCtrl.reason}` : ''}
                          </div>
                        )}
                      </div>

                      {isSelfOwner ? (
                        <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                          Always Online
                        </span>
                      ) : isForcedOffline ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleSetUserOffline(u, false, '')}
                          className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300"
                        >
                          <Power className="h-3 w-3" />
                          <span>Bring Online</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setOfflineTargetUser(u);
                            setOfflineReasonDraft('');
                            setOfflineError(null);
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-red-300 hover:bg-red-50 hover:text-red-700 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-red-950/30 dark:hover:text-red-300"
                        >
                          <PowerOff className="h-3 w-3" />
                          <span>Force Offline</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Right: Workspace Maintenance & Signup Controls */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
                <div>
                  <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Global Offline &amp; Signup Controls
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Maintenance banner, new signup lock, and notice bar.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleSaveConfig()}
                  disabled={savingConfig}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900"
                >
                  {savingConfig ? 'Saving...' : configSaved ? 'Saved' : 'Save Settings'}
                </button>
              </div>

              {configError && (
                <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                  {configError}
                </div>
              )}

              <div className="mt-4 space-y-3">
                <label className="flex cursor-pointer items-start justify-between gap-3 rounded-lg border border-slate-200 px-3.5 py-3 dark:border-slate-800">
                  <div>
                    <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                      Maintenance Mode
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      Show a maintenance banner to visitors while admins stay active.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={maintenanceMode}
                    onChange={(e) => setMaintenanceMode(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-500"
                  />
                </label>

                <label className="flex cursor-pointer items-start justify-between gap-3 rounded-lg border border-slate-200 px-3.5 py-3 dark:border-slate-800">
                  <div>
                    <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                      Allow New Accounts
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      Permit new account registrations in the sign-in modal.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={allowNewSignups}
                    onChange={(e) => setAllowNewSignups(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-500"
                  />
                </label>

                <div>
                  <label
                    htmlFor="admin-announcement-input"
                    className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Global Top Notice Banner (max 240 chars)
                  </label>
                  <input
                    id="admin-announcement-input"
                    type="text"
                    maxLength={240}
                    value={announcementBanner}
                    onChange={(e) => setAnnouncementBanner(e.target.value)}
                    placeholder="e.g. Offline mode active for maintenance tonight."
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
              </div>
            </section>
          </div>
        )}

        {/* SECTION: Background Skins & Token Multipliers (Owner Only) */}
        {section === 'skins' && canUseAllFeatures && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-start justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
                <div>
                  <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {editingSkinId ? 'Edit Background Skin' : 'Create Background Skin'}
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Set background photo, token earning multiplier, token price, and buyer limit.
                  </p>
                </div>
                {editingSkinId && (
                  <button
                    type="button"
                    onClick={resetSkinForm}
                    className="rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    New Skin
                  </button>
                )}
              </div>

              {skinError && (
                <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                  {skinError}
                </div>
              )}

              {skinSuccess && (
                <div className="mt-3 flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                  <Check className="h-3.5 w-3.5 shrink-0" />
                  <span>{skinSuccess}</span>
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSaveSkin();
                }}
                className="mt-4 space-y-3.5"
              >
                <div>
                  <label
                    htmlFor="skin-name-input"
                    className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                  >
                    Skin Name
                  </label>
                  <input
                    id="skin-name-input"
                    type="text"
                    maxLength={80}
                    value={skinNameDraft}
                    onChange={(e) => setSkinNameDraft(e.target.value)}
                    placeholder="e.g. Royal Gold Eclipse"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="skin-photo-url-input"
                      className="text-[11px] font-medium text-slate-600 dark:text-slate-400"
                    >
                      Photo of Background
                    </label>
                    <input
                      ref={skinFileInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        void handleSkinPhotoFileSelected(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => skinFileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      <Upload className="h-3 w-3" />
                      <span>Upload Photo</span>
                    </button>
                  </div>

                  <input
                    id="skin-photo-url-input"
                    type="text"
                    value={skinImageDraft.startsWith('data:') ? '' : skinImageDraft}
                    onChange={(e) => setSkinImageDraft(e.target.value)}
                    placeholder={
                      skinImageDraft.startsWith('data:')
                        ? 'Uploaded photo ready (or paste URL to replace)'
                        : 'Paste https:// image URL or click Upload Photo'
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />

                  {skinImageDraft && (
                    <div className="relative aspect-video w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-950">
                      <img
                        src={skinImageDraft}
                        alt={skinNameDraft || 'Background skin preview'}
                        className="h-full w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => setSkinImageDraft('')}
                        aria-label="Clear photo"
                        className="absolute top-2 right-2 inline-flex h-6 w-6 items-center justify-center rounded-md bg-black/70 text-white hover:bg-black"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <label
                      htmlFor="skin-multiplier-input"
                      className="text-[11px] font-medium text-slate-600 dark:text-slate-400"
                    >
                      Token Earning Multiplier (1x – 1000x)
                    </label>
                    <span className="font-mono text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                      {Math.max(1, Number(skinMultiplierDraft) || 1)}x Tokens &amp; Pts
                    </span>
                  </div>
                  <input
                    id="skin-multiplier-input"
                    type="number"
                    min={1}
                    max={1000}
                    step="0.5"
                    value={skinMultiplierDraft}
                    onChange={(e) => setSkinMultiplierDraft(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 tabular-nums focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {['1.5', '2', '3', '5', '10', '25'].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setSkinMultiplierDraft(preset)}
                        className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium transition-colors ${
                          skinMultiplierDraft === preset
                            ? 'border-blue-600 bg-blue-600 text-white'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800'
                        }`}
                      >
                        {preset}x
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="skin-price-input"
                      className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                    >
                      Tokens Needed to Buy
                    </label>
                    <input
                      id="skin-price-input"
                      type="number"
                      min={0}
                      max={200000}
                      value={skinTokenPriceDraft}
                      onChange={(e) => setSkinTokenPriceDraft(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 tabular-nums focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>

                  <div>
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <label
                        htmlFor="skin-max-buyers-input"
                        className="text-[11px] font-medium text-slate-600 dark:text-slate-400"
                      >
                        How Many Users Can Buy
                      </label>
                      <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300">
                        <input
                          type="checkbox"
                          checked={skinUnlimitedBuyers}
                          onChange={(e) => setSkinUnlimitedBuyers(e.target.checked)}
                          className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                        />
                        <span>Unlimited</span>
                      </label>
                    </div>
                    <input
                      id="skin-max-buyers-input"
                      type="number"
                      min={1}
                      max={100000}
                      disabled={skinUnlimitedBuyers}
                      value={skinUnlimitedBuyers ? '' : skinMaxPurchasesDraft}
                      placeholder={skinUnlimitedBuyers ? 'Unlimited' : '10'}
                      onChange={(e) => setSkinMaxPurchasesDraft(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 tabular-nums focus:border-blue-500 focus:outline-none disabled:bg-slate-100 disabled:text-slate-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:disabled:bg-slate-900"
                    />
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
                  When equipped, Admin Abuse claims grant{' '}
                  <strong className="font-mono text-slate-900 dark:text-white">
                    +
                    {Math.max(
                      1,
                      Math.round(2 * Math.max(1, Number(skinMultiplierDraft) || 1))
                    ).toLocaleString()}{' '}
                    Points
                  </strong>{' '}
                  ({Math.max(1, Number(skinMultiplierDraft) || 1)}x &times; 2 pts base), plus multiplied
                  Redeem Codes &amp; activity points. Quora gets it free.
                </div>

                <button
                  type="submit"
                  disabled={savingSkin}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
                >
                  {savingSkin ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {editingSkinId ? 'Save Skin Changes' : 'Create Background Skin'}
                  </span>
                </button>
              </form>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
                <div>
                  <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Background Skins Catalog ({adminSkins.length})
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Users can buy and equip these skins in Settings &rarr; Skins.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={loadingAdminSkins}
                  onClick={() => void loadAdminSkins()}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                >
                  <RefreshCw
                    className={`h-3 w-3 ${loadingAdminSkins ? 'animate-spin' : ''}`}
                  />
                  <span>Refresh</span>
                </button>
              </div>

              {adminSkins.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                  No background skins created yet. Create one on the left!
                </div>
              ) : (
                <div className="mt-4 grid max-h-[580px] grid-cols-1 gap-3.5 overflow-y-auto pr-1 sm:grid-cols-2">
                  {adminSkins.map((skin) => {
                    const busy = skinBusyId === skin.id;
                    const soldOut =
                      skin.maxPurchases > 0 && skin.purchasesCount >= skin.maxPurchases;
                    return (
                      <div
                        key={skin.id}
                        className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950"
                      >
                        <div className="relative aspect-video w-full overflow-hidden bg-slate-900">
                          <img
                            src={skin.imageUrl}
                            alt={skin.name}
                            className="h-full w-full object-cover"
                          />
                          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent px-3 py-2 text-white">
                            <div className="truncate text-xs font-semibold">
                              {skin.name}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-1 flex-col justify-between gap-3 p-3 text-xs">
                          <div className="grid grid-cols-3 gap-2 text-[11px]">
                            <div>
                              <div className="text-slate-500 dark:text-slate-400">
                                Multiplier
                              </div>
                              <div className="font-mono font-semibold text-blue-600 dark:text-blue-400">
                                {skin.multiplier}x
                              </div>
                            </div>
                            <div>
                              <div className="text-slate-500 dark:text-slate-400">Price</div>
                              <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                                {skin.tokenPrice.toLocaleString()}T
                              </div>
                            </div>
                            <div>
                              <div className="text-slate-500 dark:text-slate-400">
                                Bought
                              </div>
                              <div
                                className={`font-mono font-semibold ${
                                  soldOut
                                    ? 'text-red-600 dark:text-red-400'
                                    : 'text-slate-900 dark:text-slate-100'
                                }`}
                              >
                                {skin.purchasesCount}/
                                {skin.maxPurchases === 0 ? '∞' : skin.maxPurchases}
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-slate-200 pt-2.5 dark:border-slate-800">
                            <span
                              className={`text-[11px] font-semibold ${
                                skin.archived
                                  ? 'text-slate-500 dark:text-slate-400'
                                  : !skin.active
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : soldOut
                                      ? 'text-red-600 dark:text-red-400'
                                      : 'text-emerald-600 dark:text-emerald-400'
                              }`}
                            >
                              {skin.archived
                                ? 'Archived (buyers keep)'
                                : !skin.active
                                  ? 'Paused'
                                  : soldOut
                                    ? 'Finished (Sold Out)'
                                    : 'Active'}
                            </span>

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  setEditingSkinId(skin.id);
                                  setSkinNameDraft(skin.name);
                                  setSkinImageDraft(skin.imageUrl);
                                  setSkinMultiplierDraft(String(skin.multiplier));
                                  setSkinTokenPriceDraft(String(skin.tokenPrice));
                                  setSkinUnlimitedBuyers(skin.maxPurchases === 0);
                                  setSkinMaxPurchasesDraft(
                                    skin.maxPurchases > 0 ? String(skin.maxPurchases) : '10'
                                  );
                                  setSkinError(null);
                                  setSkinSuccess(null);
                                }}
                                className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                              >
                                Edit
                              </button>
                              {isOwner ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleToggleSkinActive(skin)}
                                    className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                                  >
                                    {skin.active ? 'Pause' : 'Activate'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleDeleteSkin(skin)}
                                    aria-label={
                                      skin.purchasesCount > 0
                                        ? `Archive skin ${skin.name} (buyers keep permanently)`
                                        : `Delete skin ${skin.name}`
                                    }
                                    title={
                                      skin.purchasesCount > 0
                                        ? 'Remove from store (existing buyers keep it permanently)'
                                        : 'Delete background skin'
                                    }
                                    className="rounded-md p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </>
                              ) : (
                                <span className="text-[10px] font-medium text-slate-400 px-1">
                                  Owner only
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}

        {/* SECTION 4: Users & Content Moderation */}
        {section === 'moderation' && (
          <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <div
                role="tablist"
                aria-label="Moderation directory view"
                className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-950"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={directoryTab === 'users'}
                  onClick={() => setDirectoryTab('users')}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    directoryTab === 'users'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  Users ({data?.users.length ?? 0})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={directoryTab === 'apps'}
                  onClick={() => setDirectoryTab('apps')}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    directoryTab === 'apps'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  Built Apps ({data?.apps.length ?? 0})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={directoryTab === 'threads'}
                  onClick={() => setDirectoryTab('threads')}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    directoryTab === 'threads'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  Threads ({data?.threads.length ?? 0})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={directoryTab === 'tasks'}
                  onClick={() => setDirectoryTab('tasks')}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    directoryTab === 'tasks'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  Tasks ({data?.tasks.length ?? 0})
                </button>
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search users, apps, threads, tasks..."
                  aria-label="Filter admin records"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              {offlineError && (
                <div className="mx-4 mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                  {offlineError}
                </div>
              )}
              {loading && !data ? (
                <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-500 dark:text-slate-400">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Loading directory records...</span>
                </div>
              ) : directoryTab === 'users' ? (
                filteredUsers.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                    No users match your filter.
                  </div>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                        <th className="px-4 py-2.5 font-medium">Name &amp; Role</th>
                        <th className="px-4 py-2.5 font-medium">Handle</th>
                        <th className="px-4 py-2.5 font-medium">Provider</th>
                        <th className="px-4 py-2.5 font-medium">Wallet (Tokens / Pts)</th>
                        <th className="px-4 py-2.5 font-medium">Daily Limit &amp; Today</th>
                        <th className="px-4 py-2.5 font-medium">Activity</th>
                        <th className="px-4 py-2.5 font-medium">Joined</th>
                        <th className="px-4 py-2.5 text-right font-medium">User ID</th>
                        <th className="px-4 py-2.5 text-right font-medium">Quota</th>
                        {canUseAllFeatures && (
                          <th className="px-4 py-2.5 text-right font-medium">Access</th>
                        )}
                        {canUseAllFeatures && (
                          <th className="px-4 py-2.5 text-right font-medium">Admin Gift</th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {filteredUsers.map((u: AdminUserRecord) => {
                        const isSelfOwner =
                          (isOwner && currentUserUid === u.uid) ||
                          u.uid === 'local_a455ef383ec70523cdfe' ||
                          u.uid === 'DPCj4CWvA1R7D9wx5L0gvQIgXxy2' ||
                          u.username?.toLowerCase() === 'owner' ||
                          u.username?.toLowerCase() === 'quora';
                        const alreadyGifted = giftedUidSet.has(u.uid);
                        const counts = userActivityCounts.get(u.uid) ?? {
                          threads: 0,
                          apps: 0,
                          tasks: 0,
                        };
                        const customLim = userLimitById.get(u.uid);
                        const usageRec = isSelfOwner
                          ? myDailyUsage
                          : data?.todayUsageByUid[u.uid];
                        const accessCtrl = data?.userAccessControls?.[u.uid];
                        const isForcedOffline = accessCtrl?.forceOffline === true;
                        const isAccessBusy = offlineBusyUid === u.uid;

                        return (
                          <tr
                            key={u.uid}
                            className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                          >
                            <td className="px-4 py-2.5">
                              <div className="font-medium text-slate-900 dark:text-slate-100">
                                {u.displayName}
                              </div>
                              <div className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                                {isSelfOwner ? (
                                  <>
                                    <span className="font-medium text-[#1877F2]">
                                      Owner
                                    </span>
                                    <VerifiedBadge className="h-3 w-3" />
                                  </>
                                ) : alreadyGifted ? (
                                  <span className="font-medium text-amber-600 dark:text-amber-400">
                                    Gifted Admin
                                  </span>
                                ) : (
                                  <span>Member</span>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-2.5 font-mono text-slate-600 dark:text-slate-300">
                              {u.username ? `@${u.username}` : '—'}
                            </td>
                            <td className="px-4 py-2.5 capitalize text-slate-600 dark:text-slate-300">
                              {u.provider}
                            </td>
                            <td className="px-4 py-2.5 text-[11px] tabular-nums">
                              {(() => {
                                const w = data?.abuseWalletsByUid?.[u.uid];
                                const tBal = w?.tokensBalance ?? u.tokensBalance ?? 0;
                                const pBal = w?.pointsBalance ?? u.pointsBalance ?? 0;
                                return (
                                  <div className="flex items-center gap-2">
                                    <span className="font-mono text-slate-700 dark:text-slate-200">
                                      {tBal.toLocaleString()}T · {pBal.toLocaleString()} pts
                                    </span>
                                    {canUseAllFeatures && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setWalletGrantTarget(u);
                                          setWalletGrantTokensDraft('50');
                                          setWalletGrantPointsDraft('5000');
                                          setWalletGrantError(null);
                                        }}
                                        className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-blue-700 hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-900 dark:text-blue-300 dark:hover:bg-blue-950/40"
                                      >
                                        +Grant
                                      </button>
                                    )}
                                  </div>
                                );
                              })()}
                            </td>
                            <td className="px-4 py-2.5 text-[11px] tabular-nums">
                              <div className="font-medium text-slate-800 dark:text-slate-200">
                                {isSelfOwner
                                  ? ownerLimits.unlimited
                                    ? 'Owner Unlimited'
                                    : `Owner: ${formatLimitShort(ownerLimits.photoDailyLimit)} P · ${formatLimitShort(ownerLimits.videoDailyLimit)} V · ${formatLimitShort(ownerLimits.chatDailyLimit)} C`
                                  : customLim
                                    ? customLim.unlimited
                                      ? 'Custom Unlimited'
                                      : `Custom: ${formatLimitShort(customLim.photoDailyLimit)} P · ${formatLimitShort(customLim.videoDailyLimit)} V · ${formatLimitShort(customLim.chatDailyLimit)} C`
                                    : 'Default'}
                              </div>
                              <div className="font-mono text-slate-500 dark:text-slate-400">
                                Today:{' '}
                                {usageRec
                                  ? `${usageRec.photosUsed}P · ${usageRec.videosUsed}V · ${usageRec.chatsUsed}C`
                                  : '0P · 0V · 0C'}
                              </div>
                            </td>
                            <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                              {counts.threads}T · {counts.apps}A · {counts.tasks}K
                            </td>
                            <td className="px-4 py-2.5 text-slate-500 tabular-nums dark:text-slate-400">
                              {formatDate(u.createdAtMs)}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() => void handleCopyUid(u.uid)}
                                title={`Copy UID: ${u.uid}`}
                                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[11px] text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 tabular-nums"
                              >
                                <span>{u.uid.slice(0, 8)}…</span>
                                {copiedUid === u.uid ? (
                                  <Check className="h-3 w-3 text-emerald-600" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                              </button>
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleOpenLimitEditorForUser(u)}
                                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                                >
                                  <Gauge className="h-3 w-3 text-blue-600 dark:text-blue-400" />
                                  <span>Limit</span>
                                </button>
                                {canUseAllFeatures && !isSelfOwner && (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenTokenCreatorForUser(u)}
                                    title={`Issue AI Media Access Token to ${u.displayName}`}
                                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-blue-400 hover:bg-blue-50 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-blue-950/40 dark:hover:text-blue-300 whitespace-nowrap"
                                  >
                                    <KeyRound className="h-3 w-3 text-blue-600 dark:text-blue-400" />
                                    <span>Token</span>
                                  </button>
                                )}
                              </div>
                            </td>
                            {canUseAllFeatures && (
                              <td className="px-4 py-2.5 text-right">
                                {isSelfOwner ? (
                                  <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                                    Always Online
                                  </span>
                                ) : isForcedOffline ? (
                                  <button
                                    type="button"
                                    disabled={isAccessBusy}
                                    onClick={() => void handleSetUserOffline(u, false, '')}
                                    title={accessCtrl?.reason || 'Set user back online'}
                                    className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-medium text-red-700 hover:bg-red-100 disabled:opacity-50 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300 whitespace-nowrap"
                                  >
                                    <Power className="h-3 w-3" />
                                    <span>Offline · Bring Online</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={isAccessBusy}
                                    onClick={() => {
                                      setOfflineTargetUser(u);
                                      setOfflineReasonDraft('');
                                      setOfflineError(null);
                                    }}
                                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-red-300 hover:bg-red-50 hover:text-red-700 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-red-950/30 dark:hover:text-red-300 whitespace-nowrap"
                                  >
                                    <PowerOff className="h-3 w-3 text-slate-500" />
                                    <span>Set Offline</span>
                                  </button>
                                )}
                              </td>
                            )}
                            {canUseAllFeatures && (
                              <td className="px-4 py-2.5 text-right">
                                {isSelfOwner ? (
                                  <span className="text-[11px] text-slate-400">
                                    Primary Owner
                                  </span>
                                ) : alreadyGifted ? (
                                  isOwner ? (
                                    <button
                                      type="button"
                                      disabled={giftingBusy}
                                      onClick={() => void handleRevokeGift(u.uid)}
                                      title="Revoke gifted admin access"
                                      className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300 whitespace-nowrap"
                                    >
                                      <Gift className="h-3 w-3" />
                                      <span>Revoke</span>
                                    </button>
                                  ) : (
                                    <span className="text-[11px] font-medium text-slate-400 whitespace-nowrap">
                                      Owner only
                                    </span>
                                  )
                                ) : (
                                  <button
                                    type="button"
                                    disabled={giftingBusy}
                                    onClick={() => void handleGiftAdmin(u.uid)}
                                    title={`Gift Admin Panel access to ${u.displayName}`}
                                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-amber-400 hover:bg-amber-50 hover:text-amber-800 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-amber-950/40 dark:hover:text-amber-300 whitespace-nowrap"
                                  >
                                    <Gift className="h-3 w-3 text-amber-600 dark:text-amber-400" />
                                    <span>Gift</span>
                                  </button>
                                )}
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )
              ) : directoryTab === 'apps' ? (
                filteredApps.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                    No built apps found.
                  </div>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                        <th className="px-4 py-2.5 font-medium">App Title</th>
                        <th className="px-4 py-2.5 font-medium">Prompt</th>
                        <th className="px-4 py-2.5 font-medium">Owner</th>
                        <th className="px-4 py-2.5 font-medium">Updated</th>
                        <th className="px-4 py-2.5 text-right font-medium">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {filteredApps.map((appItem) => {
                        const key = `app:${appItem.ownerId}/${appItem.id}`;
                        const isConfirming = confirmDeleteKey === key;
                        const isDeleting = deletingKey === key;

                        return (
                          <tr
                            key={key}
                            className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                          >
                            <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                              {appItem.title}
                            </td>
                            <td className="max-w-xs truncate px-4 py-2.5 text-slate-600 dark:text-slate-300">
                              {appItem.prompt}
                            </td>
                            <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                              {formatOwnerLabel(appItem.ownerId)}
                            </td>
                            <td className="px-4 py-2.5 text-slate-500 tabular-nums dark:text-slate-400">
                              {formatDate(appItem.updatedAt)}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setPreviewApp(appItem)}
                                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                                >
                                  <Eye className="h-3 w-3" />
                                  <span>Preview</span>
                                </button>

                                {isConfirming ? (
                                  <>
                                    <button
                                      type="button"
                                      disabled={isDeleting}
                                      onClick={() => void handleDeleteApp(appItem)}
                                      className="rounded-md bg-red-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-red-700 disabled:opacity-50 whitespace-nowrap"
                                    >
                                      {isDeleting ? 'Deleting...' : 'Confirm'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteKey(null)}
                                      className="rounded-md px-2 py-1 text-[11px] text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                                    >
                                      Cancel
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteKey(key)}
                                    aria-label={`Delete ${appItem.title}`}
                                    className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )
              ) : directoryTab === 'threads' ? (
                filteredThreads.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                    No threads found.
                  </div>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                        <th className="px-4 py-2.5 font-medium">Thread</th>
                        <th className="px-4 py-2.5 text-right font-medium">Messages</th>
                        <th className="px-4 py-2.5 font-medium">Owner</th>
                        <th className="px-4 py-2.5 font-medium">Updated</th>
                        <th className="px-4 py-2.5 text-right font-medium">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {filteredThreads.map((t) => {
                        const key = `thread:${t.ownerId}/${t.id}`;
                        const isConfirming = confirmDeleteKey === key;
                        const isDeleting = deletingKey === key;

                        return (
                          <tr
                            key={key}
                            className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                          >
                            <td className="max-w-sm truncate px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                              {t.title}
                            </td>
                            <td className="px-4 py-2.5 text-right text-slate-600 tabular-nums dark:text-slate-300">
                              {t.messageCount}
                            </td>
                            <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                              {formatOwnerLabel(t.ownerId)}
                            </td>
                            <td className="px-4 py-2.5 text-slate-500 tabular-nums dark:text-slate-400">
                              {formatDate(t.updatedAt)}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setInspectThread(t)}
                                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                                >
                                  <Eye className="h-3 w-3" />
                                  <span>Inspect</span>
                                </button>

                                {isConfirming ? (
                                  <>
                                    <button
                                      type="button"
                                      disabled={isDeleting}
                                      onClick={() => void handleDeleteThread(t)}
                                      className="rounded-md bg-red-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-red-700 disabled:opacity-50 whitespace-nowrap"
                                    >
                                      {isDeleting ? 'Deleting...' : 'Confirm'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteKey(null)}
                                      className="rounded-md px-2 py-1 text-[11px] text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                                    >
                                      Cancel
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteKey(key)}
                                    aria-label={`Delete thread ${t.title}`}
                                    className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )
              ) : filteredTasks.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  No tasks found.
                </div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                      <th className="px-4 py-2.5 font-medium">Task Title</th>
                      <th className="px-4 py-2.5 font-medium">Category</th>
                      <th className="px-4 py-2.5 font-medium">Priority</th>
                      <th className="px-4 py-2.5 font-medium">Status</th>
                      <th className="px-4 py-2.5 font-medium">Owner</th>
                      <th className="px-4 py-2.5 font-medium">Created</th>
                      <th className="px-4 py-2.5 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {filteredTasks.map((taskItem) => {
                      const key = `task:${taskItem.ownerId}/${taskItem.id}`;
                      const isConfirming = confirmDeleteKey === key;
                      const isDeleting = deletingKey === key;

                      return (
                        <tr
                          key={key}
                          className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                        >
                          <td className="max-w-xs truncate px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                            {taskItem.title}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                            {taskItem.category}
                          </td>
                          <td
                            className={`px-4 py-2.5 font-medium capitalize ${
                              taskItem.priority === 'high'
                                ? 'text-red-600 dark:text-red-400'
                                : taskItem.priority === 'medium'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {taskItem.priority}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                            {taskItem.completed ? 'Done' : 'Open'}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            {formatOwnerLabel(taskItem.ownerId)}
                          </td>
                          <td className="px-4 py-2.5 text-slate-500 tabular-nums dark:text-slate-400">
                            {formatDate(taskItem.createdAt)}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            {isConfirming ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={isDeleting}
                                  onClick={() => void handleDeleteTask(taskItem)}
                                  className="rounded-md bg-red-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-red-700 disabled:opacity-50 whitespace-nowrap"
                                >
                                  {isDeleting ? 'Deleting...' : 'Confirm'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteKey(null)}
                                  className="rounded-md px-2 py-1 text-[11px] text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteKey(key)}
                                aria-label={`Delete task ${taskItem.title}`}
                                className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        )}
      </div>

      {/* App Preview Modal */}
      {previewApp && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Preview ${previewApp.title}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[1px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewApp(null);
          }}
        >
          <div className="flex h-[80vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <div className="min-w-0">
                <h3 className="truncate font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {previewApp.title}
                </h3>
                <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                  {previewApp.prompt}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewApp(null)}
                aria-label="Close app preview"
                className="ml-3 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <iframe
              title={previewApp.title}
              srcDoc={previewApp.code}
              sandbox="allow-scripts allow-forms allow-modals"
              className="min-h-0 w-full flex-1 border-0 bg-white"
            />
          </div>
        </div>
      )}

      {/* Thread Transcript Inspection Modal */}
      {inspectThread && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Inspect thread ${inspectThread.title}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[1px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) setInspectThread(null);
          }}
        >
          <div className="flex max-h-[82vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
              <div className="min-w-0">
                <h3 className="truncate font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {inspectThread.title}
                </h3>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {inspectThread.messageCount} messages · Owner:{' '}
                  <span className="font-mono">{formatOwnerLabel(inspectThread.ownerId)}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectThread(null)}
                aria-label="Close thread inspector"
                className="ml-3 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-5">
              {inspectThread.messagesPreview.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  No messages stored in this thread.
                </div>
              ) : (
                inspectThread.messagesPreview.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-lg border p-3 text-xs leading-relaxed ${
                      m.isAnnouncement
                        ? 'border-blue-200 bg-blue-50/70 dark:border-blue-900/60 dark:bg-blue-950/30'
                        : m.role === 'user'
                          ? 'border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950'
                          : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                    }`}
                  >
                    <div className="mb-1 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1 font-semibold text-slate-800 dark:text-slate-200">
                        {m.isAnnouncement ? (
                          <>
                            <span>{m.announcementSenderName || 'Owner'}</span>
                            {m.announcementSenderVerified !== false && (
                              <VerifiedBadge
                                className="h-3.5 w-3.5"
                                label={m.announcementSenderBadgeLabel || 'Verified Owner'}
                              />
                            )}
                          </>
                        ) : m.role === 'user' ? (
                          'User'
                        ) : (
                          'Quora'
                        )}
                      </span>
                      <span className="tabular-nums">{formatDateTime(m.createdAt)}</span>
                    </div>
                    <p className="whitespace-pre-wrap break-words text-slate-800 dark:text-slate-200">
                      {m.text}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Owner Set-User-Offline Modal */}
      {offlineTargetUser && canUseAllFeatures && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Set ${offlineTargetUser.displayName} offline`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[1px]"
          onClick={(e) => {
            if (e.target === e.currentTarget && !offlineBusyUid) {
              setOfflineTargetUser(null);
            }
          }}
        >
          <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Set User Offline
                </h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Take <strong>{offlineTargetUser.displayName}</strong> offline immediately across
                  Quora until you bring them back online.
                </p>
              </div>
              <button
                type="button"
                disabled={Boolean(offlineBusyUid)}
                onClick={() => setOfflineTargetUser(null)}
                aria-label="Cancel set offline"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSetUserOffline(offlineTargetUser, true, offlineReasonDraft);
              }}
              className="mt-4 space-y-3"
            >
              <div>
                <label
                  htmlFor="offline-reason-input"
                  className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                >
                  Reason shown to user (optional)
                </label>
                <input
                  id="offline-reason-input"
                  type="text"
                  maxLength={200}
                  value={offlineReasonDraft}
                  onChange={(e) => setOfflineReasonDraft(e.target.value)}
                  placeholder="e.g. Account temporarily paused by owner."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-red-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={Boolean(offlineBusyUid)}
                  onClick={() => setOfflineTargetUser(null)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={Boolean(offlineBusyUid)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                >
                  {offlineBusyUid ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <PowerOff className="h-3.5 w-3.5" />
                  )}
                  <span>Confirm Set Offline</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Owner Grant Tokens & Admin Abuse Points Modal */}
      {walletGrantTarget && canUseAllFeatures && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Grant balance to ${walletGrantTarget.displayName}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[1px]"
          onClick={(e) => {
            if (e.target === e.currentTarget && !walletGrantBusy) {
              setWalletGrantTarget(null);
            }
          }}
        >
          <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-1.5 font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <Coins className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  <span>Grant Tokens &amp; Admin Abuse Points</span>
                </h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Add tokens and/or Admin Abuse points directly to{' '}
                  <strong>{walletGrantTarget.displayName}</strong>.
                </p>
              </div>
              <button
                type="button"
                disabled={walletGrantBusy}
                onClick={() => setWalletGrantTarget(null)}
                aria-label="Cancel grant"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {walletGrantError && (
              <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                {walletGrantError}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleConfirmGrantWallet();
              }}
              className="mt-4 space-y-3"
            >
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="grant-tokens-input"
                    className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                  >
                    Add Tokens
                  </label>
                  <input
                    id="grant-tokens-input"
                    type="number"
                    min={0}
                    value={walletGrantTokensDraft}
                    onChange={(e) => setWalletGrantTokensDraft(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 tabular-nums focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor="grant-points-input"
                    className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                  >
                    Add Points
                  </label>
                  <input
                    id="grant-points-input"
                    type="number"
                    min={0}
                    value={walletGrantPointsDraft}
                    onChange={(e) => setWalletGrantPointsDraft(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 tabular-nums focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={walletGrantBusy}
                  onClick={() => setWalletGrantTarget(null)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={walletGrantBusy}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {walletGrantBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Coins className="h-3.5 w-3.5" />
                  )}
                  <span>Confirm Grant</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
