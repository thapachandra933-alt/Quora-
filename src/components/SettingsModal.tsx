import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowRightLeft,
  Bell,
  Check,
  Coins,
  Copy,
  CreditCard,
  Database,
  ExternalLink,
  Gift,
  Image as ImageIcon,
  Loader2,
  LogIn,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  User as UserIcon,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import {
  CHAT_LIMIT_PACKS,
  createCardCheckoutSession,
  fetchCardPaymentStatus,
  fetchPublicRedeemHints,
  formatAuthError,
  normalizeUsername,
  POINTS_PER_TOKEN,
  signOutAccount,
  TOKEN_PACKS,
  updateAccountProfile,
  type AuthErrorDetail,
  type ChatLimitPack,
} from '../services/accountService';
import type {
  AuthProviderType,
  BackgroundSkin,
  ReasoningDepth,
  RedeemCodeHint,
  TokenPackId,
  TokenWalletTransaction,
  UserAccountProfile,
  UserMailMessage,
  UserPreferences,
  VerifiedBadgeRecord,
} from '../types';
import { VerifiedBadge } from './VerifiedBadge';

export type SettingsTab =
  | 'general'
  | 'skins'
  | 'balance'
  | 'inbox'
  | 'personalization'
  | 'data'
  | 'account';

interface SettingsModalProps {
  open: boolean;
  initialTab?: SettingsTab;
  onClose: () => void;
  theme: 'light' | 'dark' | 'galaxy';
  onSetTheme: (theme: 'light' | 'dark' | 'galaxy') => void;
  preferences: UserPreferences;
  onUpdatePreferences: (next: UserPreferences) => void;
  account: UserAccountProfile | null;
  isOwnerAdmin?: boolean;
  isGiftedAdmin?: boolean;
  allFeaturesUnlocked?: boolean;
  adminPassExpiresAtMs?: number | null;
  adminPassCostTokens?: number;
  onBuyAdminPass?: () => Promise<void>;
  sparkUpgraded?: boolean;
  verifiedBadge?: VerifiedBadgeRecord | null;
  onOpenAuth: () => void;
  onOpenAdmin?: () => void;
  onAccountUpdated?: (profile: UserAccountProfile) => void;
  threadCount: number;
  messageCount: number;
  onExportAllThreads: () => void;
  onClearAllThreads: () => void;
  tokensBalance?: number;
  pointsBalance?: number;
  adminAbuseActive?: boolean;
  adminAbuseCanClaim?: boolean;
  onClaimAdminAbuse?: () => Promise<void>;
  onVerifyCardSession?: (sessionId: string) => Promise<{
    packId: TokenPackId;
    tokensAdded: number;
  }>;
  onConvertPointsToTokens?: (tokensToMint: number) => Promise<void>;
  onRedeemCodeGuess?: (code: string) => Promise<{
    label: string;
    tokenReward: number;
    pointsReward: number;
  }>;
  userMails?: UserMailMessage[];
  onMarkMailRead?: (mail: UserMailMessage) => Promise<void>;
  walletTransactions?: TokenWalletTransaction[];
  backgroundSkins?: BackgroundSkin[];
  equippedSkin?: BackgroundSkin | null;
  activeMultiplier?: number;
  onBuySkin?: (skinId: string) => Promise<{
    alreadyOwned: boolean;
    tokensSpent: number;
    skin: BackgroundSkin;
  }>;
  onEquipSkin?: (skinId: string | null) => Promise<void>;
  onRefreshSkins?: () => Promise<void>;
  baseChatLimit?: number;
  bonusChatLimit?: number;
  chatLimitUnlimited?: boolean;
  onBuyChatLimitPack?: (packId: ChatLimitPack['id']) => Promise<{
    chatsAdded: number;
    bonusChatLimit: number;
    tokensSpent: number;
  }>;
}

const PROVIDER_LABELS: Record<AuthProviderType, string> = {
  password: 'Username & Password',
  google: 'Google Account',
  apple: 'Apple Account',
};

const DEPTH_CHOICES: Array<{
  id: ReasoningDepth;
  label: string;
  hint: string;
}> = [
  { id: 'fast', label: 'Fast', hint: 'Quickest direct answers (6–10s)' },
  { id: 'balanced', label: 'Balanced', hint: 'Good mix of speed & depth' },
  { id: 'deep', label: 'Deep', hint: 'Thorough multi-step reasoning' },
];

const LANGUAGE_PRESETS: Array<{ value: string; label: string }> = [
  { value: 'auto', label: "Auto (Match user's message)" },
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

const PRESET_LANGUAGE_VALUES = new Set(LANGUAGE_PRESETS.map((l) => l.value));

export function SettingsModal({
  open,
  initialTab = 'general',
  onClose,
  theme,
  onSetTheme,
  preferences,
  onUpdatePreferences,
  account,
  isOwnerAdmin = false,
  isGiftedAdmin = false,
  allFeaturesUnlocked = false,
  adminPassExpiresAtMs = null,
  adminPassCostTokens = 5000,
  onBuyAdminPass,
  sparkUpgraded = false,
  verifiedBadge = null,
  onOpenAuth,
  onOpenAdmin,
  onAccountUpdated,
  threadCount,
  messageCount,
  onExportAllThreads,
  onClearAllThreads,
  tokensBalance = 0,
  pointsBalance = 0,
  adminAbuseActive = false,
  adminAbuseCanClaim = false,
  onClaimAdminAbuse,
  onVerifyCardSession,
  onConvertPointsToTokens,
  onRedeemCodeGuess,
  userMails = [],
  onMarkMailRead,
  walletTransactions = [],
  backgroundSkins = [],
  equippedSkin = null,
  activeMultiplier = 1,
  onBuySkin,
  onEquipSkin,
  onRefreshSkins,
  baseChatLimit = 100,
  bonusChatLimit = 0,
  chatLimitUnlimited = false,
  onBuyChatLimitPack,
}: SettingsModalProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);

  // Personalization draft state
  const [customEnabled, setCustomEnabled] = useState(
    preferences.customInstructionsEnabled
  );
  const [aboutUser, setAboutUser] = useState(preferences.aboutUser);
  const [responseStyle, setResponseStyle] = useState(preferences.responseStyle);
  const [languageChoice, setLanguageChoice] = useState<string>(() => {
    const cur = (preferences.responseLanguage || 'auto').trim();
    return PRESET_LANGUAGE_VALUES.has(cur) ? cur : '__custom__';
  });
  const [customLanguageInput, setCustomLanguageInput] = useState<string>(() => {
    const cur = (preferences.responseLanguage || 'auto').trim();
    return PRESET_LANGUAGE_VALUES.has(cur) ? '' : cur;
  });
  const [prefsSaved, setPrefsSaved] = useState(false);

  // Account profile draft state
  const [profileDisplayName, setProfileDisplayName] = useState('');
  const [profileUsername, setProfileUsername] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);
  const [profileError, setProfileError] = useState<AuthErrorDetail | null>(null);
  const [copiedUid, setCopiedUid] = useState(false);

  // Data controls state
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [clearedNotice, setClearedNotice] = useState(false);

  // My Balance / Real Credit Card Store / Points conversion state
  const [pendingPackId, setPendingPackId] = useState<TokenPackId | null>(null);
  const [cardPaymentsConfigured, setCardPaymentsConfigured] = useState<boolean | null>(null);
  const [stripeMode, setStripeMode] = useState<'live' | 'test' | 'unconfigured'>('unconfigured');
  const [pendingCheckout, setPendingCheckout] = useState<{
    sessionId: string;
    checkoutUrl: string;
    packId: TokenPackId;
    tokens: number;
    priceLabel: string;
  } | null>(null);
  const [buyingPack, setBuyingPack] = useState(false);
  const [verifyingCheckout, setVerifyingCheckout] = useState(false);
  const verifyingCheckoutRef = useRef(false);
  const [convertTokensInput, setConvertTokensInput] = useState('1');
  const [convertingPoints, setConvertingPoints] = useState(false);
  const [claimingAbuse, setClaimingAbuse] = useState(false);
  const [buyingAdminPass, setBuyingAdminPass] = useState(false);
  const [buyingChatPackId, setBuyingChatPackId] = useState<ChatLimitPack['id'] | null>(null);
  const [chatPackSuccess, setChatPackSuccess] = useState<string | null>(null);
  const [chatPackError, setChatPackError] = useState<string | null>(null);
  const [walletError, setWalletError] = useState<string | null>(null);
  const [walletSuccess, setWalletSuccess] = useState<string | null>(null);
  const [redeemHints, setRedeemHints] = useState<RedeemCodeHint[]>([]);
  const [loadingHints, setLoadingHints] = useState(false);
  const [redeemGuessCode, setRedeemGuessCode] = useState('');
  const [redeemingCode, setRedeemingCode] = useState(false);
  const [markingMailId, setMarkingMailId] = useState<string | null>(null);

  // Background skins shop & equip state (kept strictly above early return)
  const [skinActionId, setSkinActionId] = useState<string | null>(null);
  const [refreshingSkins, setRefreshingSkins] = useState(false);
  const [skinError, setSkinError] = useState<string | null>(null);
  const [skinSuccess, setSkinSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    setCustomEnabled(preferences.customInstructionsEnabled);
    setAboutUser(preferences.aboutUser);
    setResponseStyle(preferences.responseStyle);
    const curLang = (preferences.responseLanguage || 'auto').trim() || 'auto';
    if (PRESET_LANGUAGE_VALUES.has(curLang)) {
      setLanguageChoice(curLang);
      setCustomLanguageInput('');
    } else {
      setLanguageChoice('__custom__');
      setCustomLanguageInput(curLang);
    }
    setPrefsSaved(false);
    setProfileSaved(false);
    setProfileError(null);
    setConfirmClearAll(false);
    setClearedNotice(false);
    setPendingPackId(null);
    setPendingCheckout(null);
    setWalletError(null);
    setWalletSuccess(null);
    setChatPackError(null);
    setChatPackSuccess(null);
    setSkinError(null);
    setSkinSuccess(null);
    setSkinActionId(null);
    setConvertTokensInput('1');
    setRedeemGuessCode('');
    if (account) {
      setProfileDisplayName(account.displayName);
      setProfileUsername(account.username ?? '');
    }
    void fetchCardPaymentStatus().then((st) => {
      setCardPaymentsConfigured(st.cardPaymentsConfigured);
      setStripeMode(st.mode);
    });
    setLoadingHints(true);
    void fetchPublicRedeemHints()
      .then((hints) => setRedeemHints(hints))
      .finally(() => setLoadingHints(false));
    if (onRefreshSkins) {
      void onRefreshSkins().catch(() => undefined);
    }
  }, [open, account, preferences, onRefreshSkins]);

  useEffect(() => {
    if (!open) return;
    const handleEsc = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [open, onClose]);

  const unreadMailCount = userMails.filter((m) => !m.read).length;

  const navItems: Array<{
    id: SettingsTab;
    label: string;
    icon: typeof SlidersHorizontal;
    badgeCount?: number;
  }> = [
    { id: 'general', label: 'General', icon: SlidersHorizontal },
    { id: 'skins', label: 'Background Skins', icon: ImageIcon },
    { id: 'inbox', label: 'Notifications', icon: Bell, badgeCount: unreadMailCount },
    { id: 'personalization', label: 'Personalization', icon: Sparkles },
    { id: 'balance', label: 'Balance', icon: Wallet },
    { id: 'data', label: 'Data controls', icon: Database },
    { id: 'account', label: 'Account', icon: UserIcon },
  ];

  const maxConvertibleTokens = Math.floor(
    Math.max(0, pointsBalance) / POINTS_PER_TOKEN
  );
  const parsedTokensToMint = Math.max(
    0,
    Math.floor(Number(convertTokensInput) || 0)
  );
  const convertPointsCost = parsedTokensToMint * POINTS_PER_TOKEN;
  const selectedPack = pendingPackId
    ? TOKEN_PACKS.find((p) => p.id === pendingPackId) ?? null
    : null;

  const handleStartCardCheckout = async () => {
    if (!selectedPack || buyingPack) return;
    setBuyingPack(true);
    setWalletError(null);
    setWalletSuccess(null);
    setPendingCheckout(null);
    try {
      const session = await createCardCheckoutSession({ packId: selectedPack.id });
      setPendingCheckout(session);
    } catch (err) {
      setWalletError(
        err instanceof Error
          ? err.message
          : 'Unable to start credit card checkout.'
      );
    } finally {
      setBuyingPack(false);
    }
  };

  const handleVerifyPendingCardPayment = useCallback(
    async (silentIfUnpaid = false) => {
      if (!pendingCheckout || !onVerifyCardSession || verifyingCheckoutRef.current) return;
      verifyingCheckoutRef.current = true;
      setVerifyingCheckout(true);
      if (!silentIfUnpaid) {
        setWalletError(null);
        setWalletSuccess(null);
      }
      try {
        const verified = await onVerifyCardSession(pendingCheckout.sessionId);
        setWalletSuccess(
          `Card payment verified! Added +${verified.tokensAdded.toLocaleString()} tokens (${pendingCheckout.priceLabel}) to your balance.`
        );
        setPendingCheckout(null);
        setPendingPackId(null);
      } catch (err) {
        if (!silentIfUnpaid) {
          setWalletError(
            err instanceof Error
              ? err.message
              : 'Card payment verification failed.'
          );
        }
      } finally {
        verifyingCheckoutRef.current = false;
        setVerifyingCheckout(false);
      }
    },
    [pendingCheckout, onVerifyCardSession]
  );

  useEffect(() => {
    if (!open || !pendingCheckout) return;
    const onReturnFocus = () => {
      if (document.hidden) return;
      void handleVerifyPendingCardPayment(true);
    };
    window.addEventListener('focus', onReturnFocus);
    document.addEventListener('visibilitychange', onReturnFocus);
    return () => {
      window.removeEventListener('focus', onReturnFocus);
      document.removeEventListener('visibilitychange', onReturnFocus);
    };
  }, [open, pendingCheckout, handleVerifyPendingCardPayment]);

  if (!open) return null;

  const handleConvertPointsSubmit = async (tokensAmount: number) => {
    if (!onConvertPointsToTokens || convertingPoints) return;
    const clean = Math.floor(tokensAmount);
    if (clean < 1) {
      setWalletError('Enter at least 1 token to convert.');
      return;
    }
    if (clean * POINTS_PER_TOKEN > pointsBalance) {
      setWalletError(
        `Not enough Admin Abuse points. You need ${(clean * POINTS_PER_TOKEN).toLocaleString()} points for ${clean} token${clean === 1 ? '' : 's'}.`
      );
      return;
    }
    setConvertingPoints(true);
    setWalletError(null);
    setWalletSuccess(null);
    try {
      await onConvertPointsToTokens(clean);
      setWalletSuccess(
        `Converted ${(clean * POINTS_PER_TOKEN).toLocaleString()} points into +${clean.toLocaleString()} token${clean === 1 ? '' : 's'}!`
      );
      setConvertTokensInput('1');
    } catch (err) {
      setWalletError(
        err instanceof Error ? err.message : 'Unable to convert points right now.'
      );
    } finally {
      setConvertingPoints(false);
    }
  };

  const handleClaimAbuseFromSettings = async () => {
    if (!onClaimAdminAbuse || claimingAbuse) return;
    setClaimingAbuse(true);
    setWalletError(null);
    setWalletSuccess(null);
    try {
      await onClaimAdminAbuse();
      const mult = Math.max(0.1, activeMultiplier);
      const pts = Math.max(1, Math.round(2 * mult));
      setWalletSuccess(
        `Claimed +${pts.toLocaleString()} Admin Abuse ${pts === 1 ? 'pt' : 'pts'}${mult !== 1 ? ` (${mult}x boost)` : ''}!`
      );
    } catch (err) {
      setWalletError(
        err instanceof Error ? err.message : 'Unable to claim Admin Abuse bonus.'
      );
    } finally {
      setClaimingAbuse(false);
    }
  };

  const handleBuySkinClick = async (skin: BackgroundSkin) => {
    if (!onBuySkin || skinActionId) return;
    setSkinActionId(skin.id);
    setSkinError(null);
    setSkinSuccess(null);
    try {
      const result = await onBuySkin(skin.id);
      if (result.alreadyOwned) {
        setSkinSuccess(`Equipped "${result.skin.name}" (${result.skin.multiplier}x Token Multiplier).`);
      } else {
        setSkinSuccess(
          result.tokensSpent > 0
            ? `Purchased & equipped "${result.skin.name}" for ${result.tokensSpent.toLocaleString()} tokens (${result.skin.multiplier}x earnings active)!`
            : `Unlocked & equipped "${result.skin.name}" (${result.skin.multiplier}x earnings active)!`
        );
      }
    } catch (err) {
      setSkinError(
        err instanceof Error ? err.message : 'Unable to purchase background skin.'
      );
    } finally {
      setSkinActionId(null);
    }
  };

  const handleEquipSkinClick = async (skinId: string | null, skinName?: string) => {
    if (!onEquipSkin || skinActionId) return;
    setSkinActionId(skinId || '__unequip__');
    setSkinError(null);
    setSkinSuccess(null);
    try {
      await onEquipSkin(skinId);
      setSkinSuccess(
        skinId
          ? `Equipped "${skinName || 'Background Skin'}" full-screen.`
          : 'Restored default workspace background.'
      );
    } catch (err) {
      setSkinError(
        err instanceof Error ? err.message : 'Unable to update equipped background skin.'
      );
    } finally {
      setSkinActionId(null);
    }
  };

  const handleRefreshSkinsClick = async () => {
    if (!onRefreshSkins || refreshingSkins) return;
    setRefreshingSkins(true);
    setSkinError(null);
    try {
      await onRefreshSkins();
    } catch (err) {
      setSkinError(
        err instanceof Error ? err.message : 'Unable to refresh background skins.'
      );
    } finally {
      setRefreshingSkins(false);
    }
  };

  const handleGuessRedeemSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!onRedeemCodeGuess || redeemingCode || !redeemGuessCode.trim()) return;
    setRedeemingCode(true);
    setWalletError(null);
    setWalletSuccess(null);
    try {
      const reward = await onRedeemCodeGuess(redeemGuessCode);
      setRedeemGuessCode('');
      setWalletSuccess(
        `Unlocked "${reward.label}"! +${reward.tokenReward.toLocaleString()} Tokens & +${reward.pointsReward.toLocaleString()} Points added.`
      );
    } catch (err) {
      setWalletError(
        err instanceof Error
          ? err.message
          : 'Not quite! Keep guessing the secret code.'
      );
    } finally {
      setRedeemingCode(false);
    }
  };

  const handleSavePersonalization = (e: FormEvent) => {
    e.preventDefault();
    const resolvedLanguage =
      languageChoice === '__custom__'
        ? customLanguageInput.trim().slice(0, 60) || 'auto'
        : languageChoice;
    onUpdatePreferences({
      ...preferences,
      customInstructionsEnabled: customEnabled,
      aboutUser: aboutUser.trim().slice(0, 600),
      responseStyle: responseStyle.trim().slice(0, 600),
      responseLanguage: resolvedLanguage,
    });
    setPrefsSaved(true);
    setTimeout(() => setPrefsSaved(false), 1800);
  };

  const handleSaveAccountProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!account || savingProfile) return;
    setProfileError(null);
    setProfileSaved(false);
    setSavingProfile(true);
    try {
      const cleanName = profileDisplayName.trim() || account.displayName;
      const cleanUser = profileUsername.trim()
        ? normalizeUsername(profileUsername)
        : undefined;
      await updateAccountProfile({
        uid: account.uid,
        displayName: cleanName,
        nextUsername: cleanUser,
        currentUsername: account.username,
      });
      onAccountUpdated?.({
        ...account,
        displayName: cleanName,
        username: cleanUser ?? account.username,
      });
      setProfileSaved(true);
    } catch (err) {
      setProfileError(formatAuthError(err));
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    setProfileError(null);
    try {
      await signOutAccount();
      onClose();
    } catch (err) {
      setProfileError(formatAuthError(err));
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-[2px] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="spark-settings-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-[min(590px,90dvh)] w-full max-w-[740px] flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-white text-neutral-900 shadow-2xl dark:border-white/10 dark:bg-[#212121] dark:text-neutral-100">
        {/* ChatGPT-style Clean Header */}
        <div className="flex items-center justify-between border-b border-neutral-200/80 px-5 py-4 dark:border-white/10">
          <div className="flex items-center gap-2.5">
            <h2
              id="spark-settings-title"
              className="text-base font-semibold tracking-tight text-neutral-900 dark:text-neutral-100"
            >
              Settings
            </h2>
            {account && (
              <span className="inline-flex items-center gap-1 text-xs text-neutral-500 dark:text-neutral-400">
                <span aria-hidden="true">·</span>
                <span className="max-w-[160px] truncate font-medium text-neutral-700 dark:text-neutral-300">
                  {account.username ? `@${account.username}` : account.displayName}
                </span>
                {(isOwnerAdmin || verifiedBadge) && (
                  <VerifiedBadge
                    label={isOwnerAdmin ? 'Verified Owner' : verifiedBadge?.label}
                    className="h-3.5 w-3.5"
                  />
                )}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Two-Pane ChatGPT Body */}
        <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
          {/* Left Settings Category Rail */}
          <nav
            aria-label="Settings sections"
            className="flex shrink-0 gap-1 overflow-x-auto border-b border-neutral-200/80 bg-neutral-50/80 p-2 sm:w-[205px] sm:flex-col sm:border-r sm:border-b-0 sm:p-2.5 dark:border-white/10 dark:bg-[#171717]"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-neutral-200/80 text-neutral-950 dark:bg-[#2f2f2f] dark:text-white'
                      : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-300 dark:hover:bg-[#262626] dark:hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.badgeCount && item.badgeCount > 0 ? (
                    <span className="rounded-full bg-neutral-900 px-1.5 py-0.5 text-[10px] font-semibold text-white tabular-nums dark:bg-white dark:text-neutral-900">
                      {item.badgeCount}
                    </span>
                  ) : null}
                </button>
              );
            })}

            {(isOwnerAdmin || isGiftedAdmin) && onOpenAdmin && (
              <div className="hidden pt-2 sm:mt-auto sm:block sm:border-t sm:border-neutral-200 sm:dark:border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAdmin();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-medium text-neutral-700 transition-colors hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-[#262626] whitespace-nowrap"
                >
                  {isGiftedAdmin && !isOwnerAdmin ? (
                    <>
                      <Gift className="h-4 w-4 shrink-0 text-amber-500 dark:text-amber-400" />
                      <span>Admin Panel</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="h-4 w-4 shrink-0" />
                      <span>Admin Panel</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </nav>

          {/* Right Settings Content Pane */}
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-6">
            {activeTab === 'general' && (
              <div className="divide-y divide-neutral-200/80 dark:divide-white/10">
                {/* Theme row */}
                <div className="flex items-center justify-between gap-4 py-3.5 first:pt-1">
                  <div>
                    <label
                      htmlFor="chatgpt-settings-theme"
                      className="text-sm font-medium text-neutral-900 dark:text-neutral-100"
                    >
                      Theme
                    </label>
                    <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                      Switch appearance between Light, Dark, and Purple Galaxy.
                    </p>
                  </div>
                  <select
                    id="chatgpt-settings-theme"
                    value={theme}
                    onChange={(e) => {
                      const val = e.target.value;
                      onSetTheme(
                        val === 'galaxy' ? 'galaxy' : val === 'dark' ? 'dark' : 'light'
                      );
                    }}
                    className="rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-900 focus:border-neutral-400 focus:outline-none dark:border-white/15 dark:bg-[#2f2f2f] dark:text-neutral-100"
                  >
                    <option value="light">Light</option>
                    <option value="dark">Dark</option>
                    <option value="galaxy">Purple Galaxy</option>
                  </select>
                </div>

                {/* Background Skin shortcut row */}
                <div className="flex items-center justify-between gap-4 py-3.5">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                      Background skin
                    </div>
                    <p className="mt-0.5 truncate text-xs text-neutral-500 dark:text-neutral-400">
                      {equippedSkin
                        ? `${equippedSkin.name} (${equippedSkin.multiplier}x Token & Point Multiplier)`
                        : 'Default theme — equip a skin for custom full-screen wallpaper & token multipliers.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('skins')}
                    className="rounded-full border border-neutral-200 bg-white px-3.5 py-1.5 text-xs font-medium text-neutral-800 transition-colors hover:bg-neutral-50 dark:border-white/15 dark:bg-[#2f2f2f] dark:text-neutral-100 dark:hover:bg-[#3a3a3a] whitespace-nowrap shrink-0"
                  >
                    Browse Skins
                  </button>
                </div>

                {/* Language row */}
                <div className="space-y-2.5 py-3.5">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <label
                        htmlFor="settings-response-language"
                        className="text-sm font-medium text-neutral-900 dark:text-neutral-100"
                      >
                        Language
                      </label>
                      <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                        Match your message or lock Quora replies to one language.
                      </p>
                    </div>
                    <select
                      id="settings-response-language"
                      value={languageChoice}
                      onChange={(e) => {
                        const val = e.target.value;
                        setLanguageChoice(val);
                        if (val !== '__custom__') {
                          onUpdatePreferences({
                            ...preferences,
                            responseLanguage: val,
                          });
                        }
                      }}
                      className="max-w-[190px] rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-900 focus:border-neutral-400 focus:outline-none dark:border-white/15 dark:bg-[#2f2f2f] dark:text-neutral-100"
                    >
                      {LANGUAGE_PRESETS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                      <option value="__custom__">Custom...</option>
                    </select>
                  </div>

                  {languageChoice === '__custom__' && (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        maxLength={60}
                        value={customLanguageInput}
                        onChange={(e) => setCustomLanguageInput(e.target.value)}
                        placeholder="Type language name (e.g. Nepali, Italian)"
                        aria-label="Custom answer language"
                        className="flex-1 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-1.5 text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-400 focus:outline-none dark:border-white/15 dark:bg-[#2f2f2f] dark:text-neutral-100"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          onUpdatePreferences({
                            ...preferences,
                            responseLanguage:
                              customLanguageInput.trim().slice(0, 60) || 'auto',
                          })
                        }
                        className="rounded-full bg-neutral-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200"
                      >
                        Apply
                      </button>
                    </div>
                  )}
                </div>

                {/* Default thinking depth row */}
                <div className="flex items-center justify-between gap-4 py-3.5">
                  <div>
                    <label
                      htmlFor="chatgpt-settings-depth"
                      className="text-sm font-medium text-neutral-900 dark:text-neutral-100"
                    >
                      Thinking depth
                    </label>
                    <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                      {
                        DEPTH_CHOICES.find((d) => d.id === preferences.defaultDepth)
                          ?.hint
                      }
                    </p>
                  </div>
                  <select
                    id="chatgpt-settings-depth"
                    value={preferences.defaultDepth}
                    onChange={(e) =>
                      onUpdatePreferences({
                        ...preferences,
                        defaultDepth: e.target.value as ReasoningDepth,
                      })
                    }
                    className="rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-900 focus:border-neutral-400 focus:outline-none dark:border-white/15 dark:bg-[#2f2f2f] dark:text-neutral-100"
                  >
                    {DEPTH_CHOICES.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Auto-scroll toggle switch */}
                <div className="flex items-center justify-between gap-4 py-3.5">
                  <div>
                    <div className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                      Auto-scroll responses
                    </div>
                    <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                      Follow new text automatically while answers stream in.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={preferences.autoScroll}
                    aria-label="Auto-scroll responses"
                    onClick={() =>
                      onUpdatePreferences({
                        ...preferences,
                        autoScroll: !preferences.autoScroll,
                      })
                    }
                    className={`relative inline-flex h-6 w-10 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                      preferences.autoScroll
                        ? 'bg-emerald-600'
                        : 'bg-neutral-300 dark:bg-neutral-600'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                        preferences.autoScroll ? 'translate-x-5' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
              </div>
            )}

            {activeTab === 'skins' && (
              <div className="space-y-4">
                <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 dark:border-white/10 dark:bg-[#2a2a2a]">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-neutral-950 dark:text-white">
                        {equippedSkin
                          ? `Equipped: ${equippedSkin.name}`
                          : 'Background Skins & Token Multipliers'}
                      </div>
                      <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                        {equippedSkin
                          ? `Active boost: ${activeMultiplier}x Token & Admin Abuse Point earnings while equipped.`
                          : 'Buy background skins with tokens to customize your full-screen backdrop and multiply token rewards.'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {equippedSkin && (
                        <button
                          type="button"
                          disabled={Boolean(skinActionId)}
                          onClick={() => void handleEquipSkinClick(null)}
                          className="rounded-full border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100 disabled:opacity-50 dark:border-white/15 dark:bg-[#212121] dark:text-neutral-200 dark:hover:bg-[#323232] whitespace-nowrap"
                        >
                          Unequip
                        </button>
                      )}
                      {onRefreshSkins && (
                        <button
                          type="button"
                          disabled={refreshingSkins}
                          onClick={() => void handleRefreshSkinsClick()}
                          className="inline-flex items-center gap-1 rounded-full border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100 disabled:opacity-50 dark:border-white/15 dark:bg-[#212121] dark:text-neutral-200 dark:hover:bg-[#323232] whitespace-nowrap"
                        >
                          <RefreshCw className={`h-3.5 w-3.5 ${refreshingSkins ? 'animate-spin' : ''}`} />
                          <span>Refresh</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-neutral-200/80 pt-2.5 text-xs dark:border-white/10">
                    <span className="text-neutral-500 dark:text-neutral-400">
                      Available Balance:{' '}
                      <strong className="font-mono text-neutral-900 dark:text-white">
                        {isOwnerAdmin ? 'Unlimited' : `${tokensBalance.toLocaleString()} Tokens`}
                      </strong>
                    </span>
                    <span className="font-mono text-xs font-semibold text-neutral-900 dark:text-white">
                      Current Multiplier: {activeMultiplier}x
                    </span>
                  </div>
                </div>

                {skinError && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                    {skinError}
                  </div>
                )}

                {skinSuccess && (
                  <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                    <Check className="h-4 w-4 shrink-0" />
                    <span>{skinSuccess}</span>
                  </div>
                )}

                {backgroundSkins.length === 0 ? (
                  <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-6 text-center text-xs text-neutral-500 dark:border-white/10 dark:bg-[#2a2a2a] dark:text-neutral-400">
                    No background skins have been published by Quora yet.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {backgroundSkins.map((skin) => {
                      const isOwned = Boolean(skin.ownedByMe || isOwnerAdmin);
                      const isEquipped = Boolean(skin.equippedByMe);
                      const isBusy = skinActionId === skin.id;
                      const remainingLabel =
                        skin.maxPurchases === 0
                          ? 'Unlimited stock'
                          : skin.soldOut
                            ? `Sold Out (${skin.purchasesCount}/${skin.maxPurchases})`
                            : `${Math.max(0, skin.maxPurchases - skin.purchasesCount)} of ${skin.maxPurchases} left`;

                      return (
                        <div
                          key={skin.id}
                          className={`flex flex-col overflow-hidden rounded-xl border transition-colors ${
                            isEquipped
                              ? 'border-neutral-900 bg-neutral-50 ring-1 ring-neutral-900 dark:border-white dark:bg-[#2c2c2c] dark:ring-white'
                              : 'border-neutral-200 bg-white dark:border-white/10 dark:bg-[#262626]'
                          }`}
                        >
                          <div className="relative aspect-video w-full overflow-hidden bg-neutral-900">
                            <img
                              src={skin.imageUrl}
                              alt={skin.name}
                              className="h-full w-full object-cover"
                            />
                            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent px-3 pt-6 pb-2.5">
                              <div className="truncate text-sm font-semibold text-white">
                                {skin.name}
                              </div>
                              <div className="text-[11px] font-medium text-neutral-200">
                                {skin.multiplier}x Token &amp; Point Multiplier
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-1 flex-col justify-between gap-3 p-3.5">
                            <div className="space-y-1 text-xs">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-neutral-500 dark:text-neutral-400">
                                  Price
                                </span>
                                <span className="font-mono font-semibold text-neutral-900 dark:text-white">
                                  {isOwnerAdmin
                                    ? 'Free (Owner)'
                                    : skin.tokenPrice === 0
                                      ? 'Free'
                                      : `${skin.tokenPrice.toLocaleString()} Tokens`}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-neutral-500 dark:text-neutral-400">
                                  Availability
                                </span>
                                <span
                                  className={`font-mono text-[11px] ${
                                    isOwned
                                      ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                                      : skin.soldOut
                                        ? 'font-semibold text-red-600 dark:text-red-400'
                                        : 'text-neutral-700 dark:text-neutral-300'
                                  }`}
                                >
                                  {isOwned
                                    ? 'Owned Permanently'
                                    : remainingLabel}
                                </span>
                              </div>
                            </div>

                            {isEquipped ? (
                              <button
                                type="button"
                                disabled={Boolean(skinActionId)}
                                onClick={() => void handleEquipSkinClick(null)}
                                className="inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-neutral-300 bg-neutral-100 px-3 py-1.5 text-xs font-semibold text-neutral-900 hover:bg-neutral-200 disabled:opacity-50 dark:border-white/20 dark:bg-white/10 dark:text-white dark:hover:bg-white/15 whitespace-nowrap"
                              >
                                <Check className="h-3.5 w-3.5" />
                                <span>Equipped · Unequip</span>
                              </button>
                            ) : isOwned ? (
                              <button
                                type="button"
                                disabled={Boolean(skinActionId)}
                                onClick={() => void handleEquipSkinClick(skin.id, skin.name)}
                                className="inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-neutral-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-neutral-800 disabled:opacity-50 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200 whitespace-nowrap"
                              >
                                {isBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                                <span>Equip Background</span>
                              </button>
                            ) : skin.soldOut ? (
                              <button
                                type="button"
                                disabled
                                className="inline-flex w-full cursor-not-allowed items-center justify-center rounded-full border border-neutral-200 bg-neutral-100 px-3 py-1.5 text-xs font-semibold text-neutral-400 dark:border-white/10 dark:bg-white/5 dark:text-neutral-500 whitespace-nowrap"
                              >
                                Sold Out
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={Boolean(skinActionId)}
                                onClick={() => void handleBuySkinClick(skin)}
                                className="inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-neutral-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-neutral-800 disabled:opacity-50 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200 whitespace-nowrap"
                              >
                                {isBusy ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Coins className="h-3.5 w-3.5" />
                                )}
                                <span>
                                  {skin.tokenPrice === 0
                                    ? 'Unlock & Equip Free'
                                    : `Buy (${skin.tokenPrice.toLocaleString()} Tokens)`}
                                </span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'balance' && (
              <div className="space-y-5">
                {/* Real Owner: Quora · Paid Version: Spark */}
                <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 dark:border-white/10 dark:bg-[#2a2a2a]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold text-neutral-950 dark:text-white">
                        {isOwnerAdmin
                          ? 'Quora (Real Owner) — Free Unlimited Quantum'
                          : sparkUpgraded
                            ? 'Quantum / Spark Paid Version Active'
                            : 'Upgrade to Quantum / Spark (Paid Version)'}
                      </div>
                      <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                        {isOwnerAdmin
                          ? 'Quora is the real owner and uses every Quora feature and AI generation completely free ($0.00).'
                          : sparkUpgraded
                            ? 'Real Owner: Quora · Your Quantum / Spark upgrade is active.'
                            : 'Real Owner: Quora · Upgrade to Quantum / Spark with real money via credit card checkout.'}
                      </p>
                    </div>
                    <span className="font-mono text-xs font-semibold text-neutral-900 dark:text-white">
                      {isOwnerAdmin ? '$0.00 · Owner Free' : sparkUpgraded ? 'Quantum Active' : 'Free Tier'}
                    </span>
                  </div>
                </div>

                {/* Summary Balances: Tokens + Admin Abuse Points */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 dark:border-white/10 dark:bg-[#2a2a2a]">
                    <div className="flex items-center justify-between text-xs font-medium text-neutral-500 dark:text-neutral-400">
                      <span>AI Token Balance</span>
                      <Coins className="h-4 w-4 text-neutral-700 dark:text-neutral-300" />
                    </div>
                    <div className="mt-1.5 text-2xl font-bold text-neutral-950 tabular-nums dark:text-white">
                      {isOwnerAdmin ? 'Unlimited' : tokensBalance.toLocaleString()}
                    </div>
                    <p className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                      {isOwnerAdmin
                        ? 'Owner (Quora) uses every tool free with unlimited tokens.'
                        : '1 token unlocks 1 AI photo or AI video generation anytime.'}
                    </p>
                    {activeMultiplier !== 1 && (
                      <p className="mt-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                        Active Earnings Multiplier: {activeMultiplier}x
                      </p>
                    )}
                  </div>

                  <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 dark:border-white/10 dark:bg-[#2a2a2a]">
                    <div className="flex items-center justify-between text-xs font-medium text-neutral-500 dark:text-neutral-400">
                      <span>Admin Abuse Points</span>
                      <Zap className="h-4 w-4 text-amber-500" />
                    </div>
                    <div className="mt-1.5 text-2xl font-bold text-neutral-950 tabular-nums dark:text-white">
                      {pointsBalance.toLocaleString()}
                    </div>
                    <p className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                      1,000 points = 1 token · Every Admin Abuse awards 2 base pts.
                    </p>
                    {adminAbuseActive && adminAbuseCanClaim && onClaimAdminAbuse && (
                      <button
                        type="button"
                        disabled={claimingAbuse}
                        onClick={() => void handleClaimAbuseFromSettings()}
                        className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-neutral-900 px-3 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-neutral-800 disabled:opacity-50 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200 whitespace-nowrap"
                      >
                        {claimingAbuse ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Zap className="h-3.5 w-3.5" />
                        )}
                        <span>
                          Claim +{Math.max(1, Math.round(2 * Math.max(0.1, activeMultiplier))).toLocaleString()}{' '}
                          {Math.max(1, Math.round(2 * Math.max(0.1, activeMultiplier))) === 1 ? 'pt' : 'pts'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                {walletError && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                    {walletError}
                  </div>
                )}

                {walletSuccess && (
                  <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                    <Check className="h-4 w-4 shrink-0" />
                    <span>{walletSuccess}</span>
                  </div>
                )}

                {/* 1-Day Admin Panel Pass (5,000 tokens = 24 hours) */}
                {!isOwnerAdmin && (
                  <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 dark:border-white/10 dark:bg-[#2a2a2a]">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <ShieldCheck className="h-4 w-4 shrink-0 text-neutral-700 dark:text-neutral-200" />
                          <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                            1-Day Admin Panel Pass
                          </h3>
                          {adminPassExpiresAtMs && adminPassExpiresAtMs > Date.now() ? (
                            <span className="rounded bg-emerald-600/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                              Active
                            </span>
                          ) : isGiftedAdmin ? (
                            <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                              Gifted
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                          {adminPassExpiresAtMs && adminPassExpiresAtMs > Date.now()
                            ? `Active until ${new Date(adminPassExpiresAtMs).toLocaleString()}. Extend anytime for +24h.`
                            : isGiftedAdmin
                              ? 'You already have Admin Panel access. Enter the Owner password inside Admin Panel to unlock all features.'
                              : `${adminPassCostTokens.toLocaleString()} tokens unlocks the Admin Panel for 1 day (24 hours). Use the Owner unlock password inside to enable all features.`}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {(isGiftedAdmin ||
                          (adminPassExpiresAtMs && adminPassExpiresAtMs > Date.now())) &&
                          onOpenAdmin && (
                            <button
                              type="button"
                              onClick={() => {
                                onOpenAdmin();
                                onClose();
                              }}
                              className="inline-flex items-center gap-1.5 rounded-full border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 dark:border-white/15 dark:bg-[#1f1f1f] dark:text-neutral-100 dark:hover:bg-[#353535] whitespace-nowrap"
                            >
                              <ShieldCheck className="h-3.5 w-3.5" />
                              <span>{allFeaturesUnlocked ? 'Open Full Admin' : 'Open Admin Panel'}</span>
                            </button>
                          )}
                        {onBuyAdminPass && (
                          <button
                            type="button"
                            disabled={
                              buyingAdminPass ||
                              !account ||
                              tokensBalance < adminPassCostTokens
                            }
                            onClick={async () => {
                              if (!account || buyingAdminPass) return;
                              setBuyingAdminPass(true);
                              setWalletError(null);
                              setWalletSuccess(null);
                              try {
                                await onBuyAdminPass();
                                setWalletSuccess(
                                  `1-Day Admin Panel Pass activated! (-${adminPassCostTokens.toLocaleString()} tokens)`
                                );
                              } catch (err) {
                                setWalletError(
                                  err instanceof Error
                                    ? err.message
                                    : 'Unable to buy 1-day Admin Panel pass.'
                                );
                              } finally {
                                setBuyingAdminPass(false);
                              }
                            }}
                            className="inline-flex items-center gap-1.5 rounded-full bg-neutral-900 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-neutral-800 disabled:opacity-45 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200 whitespace-nowrap"
                          >
                            {buyingAdminPass ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Coins className="h-3.5 w-3.5" />
                            )}
                            <span>
                              {adminPassExpiresAtMs && adminPassExpiresAtMs > Date.now()
                                ? `Extend +1 Day (${adminPassCostTokens.toLocaleString()}T)`
                                : `Buy 1 Day (${adminPassCostTokens.toLocaleString()}T)`}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Buy Extra Chat Limits (Permanent boost per 12h cycle) */}
                {onBuyChatLimitPack && (
                  <div className="border-t border-neutral-200/80 pt-4 dark:border-white/10">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                            Buy extra chat limits
                          </h3>
                          {bonusChatLimit > 0 && (
                            <span className="rounded bg-emerald-600/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                              +{bonusChatLimit.toLocaleString()} Bought
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                          {chatLimitUnlimited || baseChatLimit === -1
                            ? `Unlimited chats active.${bonusChatLimit > 0 ? ` (+${bonusChatLimit.toLocaleString()} extra limit saved on your account.)` : ''}`
                            : `Base ${baseChatLimit.toLocaleString()} + ${bonusChatLimit.toLocaleString()} bought = ${(baseChatLimit + bonusChatLimit).toLocaleString()} chats every 12h.`}
                        </p>
                      </div>
                      <span className="font-mono text-[11px] font-semibold text-neutral-700 dark:text-neutral-200">
                        Balance: {tokensBalance.toLocaleString()}T
                      </span>
                    </div>

                    {chatPackError && (
                      <div className="mt-2.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                        {chatPackError}
                      </div>
                    )}

                    {chatPackSuccess && (
                      <div className="mt-2.5 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                        <Check className="h-4 w-4 shrink-0" />
                        <span>{chatPackSuccess}</span>
                      </div>
                    )}

                    <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      {CHAT_LIMIT_PACKS.map((pack) => {
                        const isBuyingThis = buyingChatPackId === pack.id;
                        const isUnlimited = chatLimitUnlimited || baseChatLimit === -1;
                        const canAfford = isOwnerAdmin || tokensBalance >= pack.tokenCost;
                        return (
                          <button
                            key={pack.id}
                            type="button"
                            disabled={Boolean(buyingChatPackId) || !canAfford || isUnlimited}
                            onClick={async () => {
                              setBuyingChatPackId(pack.id);
                              setChatPackError(null);
                              setChatPackSuccess(null);
                              setWalletError(null);
                              setWalletSuccess(null);
                              try {
                                const res = await onBuyChatLimitPack(pack.id);
                                const msg = `Added +${res.chatsAdded.toLocaleString()} chats! New total bonus: +${res.bonusChatLimit.toLocaleString()} chats every 12h.${res.tokensSpent > 0 ? ` (-${res.tokensSpent.toLocaleString()} tokens)` : ' (Free for Owner)'}`;
                                setChatPackSuccess(msg);
                                setWalletSuccess(msg);
                              } catch (err) {
                                const msg =
                                  err instanceof Error
                                    ? err.message
                                    : 'Unable to buy chat limit pack.';
                                setChatPackError(msg);
                                setWalletError(msg);
                              } finally {
                                setBuyingChatPackId(null);
                              }
                            }}
                            className="flex flex-col items-start justify-between rounded-xl border border-neutral-200 bg-white p-3 text-left transition-colors hover:border-neutral-400 hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:bg-[#2a2a2a] dark:hover:border-white/25 dark:hover:bg-[#323232]"
                          >
                            <div className="text-sm font-semibold text-neutral-950 tabular-nums dark:text-white">
                              {pack.label}
                            </div>
                            <div className="mt-1.5 flex w-full items-center justify-between gap-1 text-[11px]">
                              <span className="font-mono font-semibold text-blue-700 dark:text-blue-400">
                                {isUnlimited
                                  ? 'Unlimited'
                                  : isOwnerAdmin
                                    ? 'Free'
                                    : `${pack.tokenCost.toLocaleString()}T`}
                              </span>
                              {isBuyingThis && (
                                <Loader2 className="h-3 w-3 animate-spin text-neutral-500" />
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Points to Tokens Converter (1,000 points = 1 token) */}
                <div className="border-t border-neutral-200/80 pt-4 dark:border-white/10">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                        Convert points to tokens
                      </h3>
                      <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                        1,000 points = 1 token · {maxConvertibleTokens.toLocaleString()} available
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={convertingPoints || maxConvertibleTokens < 1}
                        onClick={() => void handleConvertPointsSubmit(1)}
                        className="rounded-full border border-neutral-200 bg-white px-3 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-40 dark:border-white/15 dark:bg-[#2f2f2f] dark:text-neutral-200 dark:hover:bg-[#3a3a3a] whitespace-nowrap"
                      >
                        +1 Token
                      </button>
                      {maxConvertibleTokens > 1 && (
                        <button
                          type="button"
                          disabled={convertingPoints}
                          onClick={() =>
                            setConvertTokensInput(String(maxConvertibleTokens))
                          }
                          className="rounded-full border border-neutral-200 bg-white px-3 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-40 dark:border-white/15 dark:bg-[#2f2f2f] dark:text-neutral-200 dark:hover:bg-[#3a3a3a] whitespace-nowrap"
                        >
                          Max
                        </button>
                      )}
                    </div>
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleConvertPointsSubmit(parsedTokensToMint);
                    }}
                    className="mt-3 flex flex-wrap items-center gap-2.5"
                  >
                    <input
                      id="settings-convert-tokens"
                      type="number"
                      min={1}
                      max={Math.max(1, maxConvertibleTokens)}
                      disabled={convertingPoints || maxConvertibleTokens < 1}
                      value={convertTokensInput}
                      onChange={(e) => setConvertTokensInput(e.target.value)}
                      aria-label="Tokens to convert"
                      className="w-24 rounded-lg border border-neutral-200 bg-white px-2.5 py-1.5 font-mono text-xs text-neutral-900 tabular-nums focus:border-neutral-400 focus:outline-none disabled:opacity-50 dark:border-white/15 dark:bg-[#2f2f2f] dark:text-neutral-100"
                    />
                    <span className="text-xs text-neutral-500 tabular-nums dark:text-neutral-400">
                      tokens = <strong>{convertPointsCost.toLocaleString()}</strong> pts
                    </span>

                    <button
                      type="submit"
                      disabled={
                        convertingPoints ||
                        !onConvertPointsToTokens ||
                        maxConvertibleTokens < 1 ||
                        parsedTokensToMint < 1 ||
                        convertPointsCost > pointsBalance
                      }
                      className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-neutral-900 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-neutral-800 disabled:opacity-40 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200 whitespace-nowrap"
                    >
                      {convertingPoints ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <ArrowRightLeft className="h-3.5 w-3.5" />
                      )}
                      <span>Convert</span>
                    </button>
                  </form>
                </div>

                {/* Secret Redeem Codes */}
                <div className="border-t border-neutral-200/80 pt-4 dark:border-white/10">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                        Redeem secret codes
                      </h3>
                      <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                        Guess secret codes using active clues to unlock tokens &amp; points.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={loadingHints}
                      onClick={() => {
                        setLoadingHints(true);
                        void fetchPublicRedeemHints()
                          .then((hints) => setRedeemHints(hints))
                          .finally(() => setLoadingHints(false));
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-neutral-200 bg-white px-2.5 py-1 text-[11px] font-medium text-neutral-700 hover:bg-neutral-50 dark:border-white/15 dark:bg-[#2f2f2f] dark:text-neutral-200"
                    >
                      <RefreshCw className={`h-3 w-3 ${loadingHints ? 'animate-spin' : ''}`} />
                      <span>Refresh</span>
                    </button>
                  </div>

                  {redeemHints.length > 0 && (
                    <div className="mt-2.5 space-y-1.5">
                      {redeemHints.map((h) => (
                        <div
                          key={h.id}
                          className="rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs dark:border-white/10 dark:bg-[#2a2a2a]"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 font-medium text-neutral-900 dark:text-neutral-100">
                            <span>{h.label}</span>
                            <span className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                              +{h.tokenReward}T{h.pointsReward > 0 ? ` · +${h.pointsReward.toLocaleString()} pts` : ''}
                            </span>
                          </div>
                          {h.hint && (
                            <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                              Clue: {h.hint}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  <form
                    onSubmit={(e) => void handleGuessRedeemSubmit(e)}
                    className="mt-3 flex flex-wrap items-center gap-2"
                  >
                    <input
                      type="text"
                      value={redeemGuessCode}
                      onChange={(e) => setRedeemGuessCode(e.target.value.toUpperCase())}
                      placeholder="Enter secret code..."
                      disabled={redeemingCode || !onRedeemCodeGuess}
                      className="min-w-[180px] flex-1 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 font-mono text-xs uppercase text-neutral-900 placeholder:normal-case focus:border-neutral-400 focus:outline-none disabled:opacity-50 dark:border-white/15 dark:bg-[#2f2f2f] dark:text-neutral-100"
                    />
                    <button
                      type="submit"
                      disabled={redeemingCode || !onRedeemCodeGuess || redeemGuessCode.trim().length < 3}
                      className="inline-flex items-center gap-1.5 rounded-full bg-neutral-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-45 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200 whitespace-nowrap"
                    >
                      {redeemingCode ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                      <span>Redeem</span>
                    </button>
                  </form>
                </div>

                {/* Buy Tokens & Upgrade to Spark (Real Credit Card Checkout via Stripe) */}
                <div className="space-y-3 border-t border-neutral-200/80 pt-4 dark:border-white/10">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                        Upgrade to Quantum / Spark &amp; buy tokens
                      </h3>
                      <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                        {isOwnerAdmin
                          ? 'You are signed in as Quora (Real Owner) — every upgrade and token feature is free for you.'
                          : 'Real-money Quantum / Spark upgrade and token packs via Stripe Checkout.'}
                      </p>
                    </div>
                    {cardPaymentsConfigured && !isOwnerAdmin && (
                      <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
                        {stripeMode === 'live' ? 'Stripe Live' : 'Stripe Test Mode'}
                      </span>
                    )}
                  </div>

                  {!isOwnerAdmin && cardPaymentsConfigured === false && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                      Real credit card billing is locked until <strong>STRIPE_SECRET_KEY</strong> is added in Settings &rarr; Secrets.
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    {TOKEN_PACKS.map((pack) => {
                      const isSelected = pendingPackId === pack.id;
                      return (
                        <button
                          key={pack.id}
                          type="button"
                          disabled={isOwnerAdmin || buyingPack || verifyingCheckout}
                          onClick={() => {
                            setPendingPackId(pack.id);
                            setPendingCheckout(null);
                            setWalletError(null);
                            setWalletSuccess(null);
                          }}
                          className={`flex flex-col justify-between rounded-xl border p-3.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                            isSelected
                              ? 'border-neutral-900 bg-neutral-100 ring-1 ring-neutral-900 dark:border-white dark:bg-[#2f2f2f] dark:ring-white'
                              : 'border-neutral-200 bg-white hover:bg-neutral-50 dark:border-white/10 dark:bg-[#2a2a2a] dark:hover:bg-[#323232]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-sm font-semibold text-neutral-950 tabular-nums dark:text-white">
                              {pack.title || `${pack.tokens.toLocaleString()} Tokens`}
                            </span>
                            {pack.badge && (
                              <span className="rounded-full bg-neutral-900/10 px-1.5 py-0.5 text-[10px] font-medium text-neutral-800 dark:bg-white/15 dark:text-neutral-200">
                                {pack.badge}
                              </span>
                            )}
                          </div>
                          <div className="mt-2 flex items-baseline justify-between">
                            <span className="font-mono text-sm font-semibold text-neutral-900 tabular-nums dark:text-neutral-100">
                              {isOwnerAdmin ? 'Free (Owner)' : pack.priceLabel}
                            </span>
                            <span className="text-[11px] text-neutral-400 tabular-nums">
                              {pack.title
                                ? `+${pack.tokens} tok`
                                : `$${(pack.priceUsd / pack.tokens).toFixed(3)}/tok`}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {selectedPack && !pendingCheckout && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-neutral-50 p-3.5 dark:border-white/10 dark:bg-[#2a2a2a]">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                          {selectedPack.tokens.toLocaleString()} Tokens · {selectedPack.priceLabel}
                        </div>
                        <div className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                          Pay {selectedPack.priceLabel} USD via Stripe Checkout.
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={buyingPack}
                          onClick={() => setPendingPackId(null)}
                          className="rounded-full border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50 dark:border-white/15 dark:bg-[#2f2f2f] dark:text-neutral-200"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={buyingPack}
                          onClick={() => void handleStartCardCheckout()}
                          className="inline-flex items-center gap-1.5 rounded-full bg-neutral-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-neutral-800 disabled:opacity-50 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200 whitespace-nowrap"
                        >
                          {buyingPack ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <CreditCard className="h-3.5 w-3.5" />
                          )}
                          <span>Pay {selectedPack.priceLabel}</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {pendingCheckout && (
                    <div className="space-y-3 rounded-xl border border-neutral-300 bg-neutral-50 p-4 dark:border-white/20 dark:bg-[#2a2a2a]">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                          Complete Stripe Payment ({pendingCheckout.priceLabel})
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setPendingCheckout(null);
                            setPendingPackId(null);
                          }}
                          className="text-[11px] font-medium text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white"
                        >
                          Cancel
                        </button>
                      </div>
                      <p className="text-[11px] leading-relaxed text-neutral-600 dark:text-neutral-300">
                        Open Stripe Checkout to pay by card, then return here to confirm your tokens.
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <a
                          href={pendingCheckout.checkoutUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-full bg-neutral-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200"
                        >
                          <CreditCard className="h-3.5 w-3.5" />
                          <span>Open Checkout</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                        <button
                          type="button"
                          disabled={verifyingCheckout || !onVerifyCardSession}
                          onClick={() => void handleVerifyPendingCardPayment(false)}
                          className="inline-flex items-center gap-1.5 rounded-full border border-neutral-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-neutral-900 hover:bg-neutral-50 disabled:opacity-50 dark:border-white/20 dark:bg-[#171717] dark:text-white"
                        >
                          {verifyingCheckout ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Check className="h-3.5 w-3.5" />
                          )}
                          <span>Verify Payment</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {walletTransactions.length > 0 && (
                  <div className="border-t border-neutral-200/80 pt-4 dark:border-white/10">
                    <h4 className="mb-2 text-xs font-medium text-neutral-500 dark:text-neutral-400">
                      Recent Activity
                    </h4>
                    <ul className="space-y-1.5">
                      {walletTransactions.slice(0, 6).map((tx) => (
                        <li
                          key={tx.id}
                          className="flex items-center justify-between gap-3 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-[11px] dark:border-white/10 dark:bg-[#2a2a2a]"
                        >
                          <span className="min-w-0 truncate font-medium text-neutral-800 dark:text-neutral-200">
                            {tx.summary}
                          </span>
                          <span className="flex shrink-0 items-center gap-2 font-mono tabular-nums">
                            {tx.tokensDelta !== 0 && (
                              <span
                                className={
                                  tx.tokensDelta > 0
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-neutral-500'
                                }
                              >
                                {tx.tokensDelta > 0 ? `+${tx.tokensDelta}` : tx.tokensDelta}T
                              </span>
                            )}
                            {tx.pointsDelta !== 0 && (
                              <span
                                className={
                                  tx.pointsDelta > 0
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-neutral-500'
                                }
                              >
                                {tx.pointsDelta > 0
                                  ? `+${tx.pointsDelta.toLocaleString()}`
                                  : tx.pointsDelta.toLocaleString()}{' '}
                                pts
                              </span>
                            )}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'inbox' && (
              <div className="space-y-4">
                <div className="border-b border-neutral-200/80 pb-3 dark:border-white/10">
                  <h3 className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                    Notifications &amp; Owner Messages
                  </h3>
                  <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                    Updates and direct mail sent to your Quora account.
                  </p>
                </div>

                {userMails.length === 0 ? (
                  <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-6 text-center text-xs text-neutral-500 dark:border-white/10 dark:bg-[#2a2a2a] dark:text-neutral-400">
                    No notifications yet.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {userMails.map((mail) => (
                      <div
                        key={mail.id}
                        className={`rounded-xl border p-4 transition-colors ${
                          mail.read
                            ? 'border-neutral-200 bg-white dark:border-white/10 dark:bg-[#2a2a2a]'
                            : 'border-neutral-400 bg-neutral-50 dark:border-white/30 dark:bg-[#2f2f2f]'
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              {!mail.read && (
                                <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" />
                              )}
                              <h4 className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                                {mail.subject}
                              </h4>
                              <span className="rounded-full bg-neutral-200/80 px-2 py-0.5 text-[10px] font-medium text-neutral-700 dark:bg-white/10 dark:text-neutral-300">
                                {mail.recipientUid === 'ALL' ? 'Broadcast' : 'Direct'}
                              </span>
                            </div>
                            <div className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                              From {mail.senderName} ·{' '}
                              {new Date(mail.clientCreatedAt).toLocaleString()}
                            </div>
                          </div>

                          {!mail.read && onMarkMailRead && (
                            <button
                              type="button"
                              disabled={markingMailId === mail.id}
                              onClick={async () => {
                                setMarkingMailId(mail.id);
                                try {
                                  await onMarkMailRead(mail);
                                } finally {
                                  setMarkingMailId(null);
                                }
                              }}
                              className="inline-flex items-center gap-1 rounded-full border border-neutral-200 bg-white px-2.5 py-1 text-[11px] font-medium text-neutral-700 hover:bg-neutral-100 disabled:opacity-50 dark:border-white/15 dark:bg-[#212121] dark:text-neutral-200 whitespace-nowrap"
                            >
                              <Check className="h-3 w-3" />
                              <span>Mark read</span>
                            </button>
                          )}
                        </div>
                        <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-neutral-700 dark:text-neutral-300">
                          {mail.body}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'personalization' && (
              <form onSubmit={handleSavePersonalization} className="space-y-4">
                <div className="flex items-center justify-between gap-4 border-b border-neutral-200/80 pb-3.5 dark:border-white/10">
                  <div>
                    <h3 className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                      Custom instructions
                    </h3>
                    <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                      Customize how Quora responds across your conversations.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={customEnabled}
                    aria-label="Enable custom instructions"
                    onClick={() => setCustomEnabled((prev) => !prev)}
                    className={`relative inline-flex h-6 w-10 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                      customEnabled
                        ? 'bg-emerald-600'
                        : 'bg-neutral-300 dark:bg-neutral-600'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                        customEnabled ? 'translate-x-5' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                <div>
                  <label
                    htmlFor="settings-about-user"
                    className="block text-xs font-medium text-neutral-700 dark:text-neutral-300"
                  >
                    More about you
                  </label>
                  <textarea
                    id="settings-about-user"
                    rows={3}
                    maxLength={600}
                    value={aboutUser}
                    onChange={(e) => setAboutUser(e.target.value)}
                    placeholder="Your background, subjects you study, or interests..."
                    className="mt-1.5 w-full resize-none rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs leading-relaxed text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-400 focus:bg-white focus:outline-none dark:border-white/10 dark:bg-[#2a2a2a] dark:text-neutral-100 dark:placeholder:text-neutral-500 dark:focus:bg-[#2f2f2f]"
                  />
                  <div className="mt-1 text-right text-[11px] text-neutral-400 tabular-nums">
                    {aboutUser.length} / 600
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="settings-response-style"
                    className="block text-xs font-medium text-neutral-700 dark:text-neutral-300"
                  >
                    Custom behavior &amp; tone
                  </label>
                  <textarea
                    id="settings-response-style"
                    rows={3}
                    maxLength={600}
                    value={responseStyle}
                    onChange={(e) => setResponseStyle(e.target.value)}
                    placeholder="e.g. Concise bullet points, step-by-step explanations..."
                    className="mt-1.5 w-full resize-none rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs leading-relaxed text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-400 focus:bg-white focus:outline-none dark:border-white/10 dark:bg-[#2a2a2a] dark:text-neutral-100 dark:placeholder:text-neutral-500 dark:focus:bg-[#2f2f2f]"
                  />
                  <div className="mt-1 text-right text-[11px] text-neutral-400 tabular-nums">
                    {responseStyle.length} / 600
                  </div>
                </div>

                {prefsSaved && (
                  <div className="flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                    <Check className="h-3.5 w-3.5" />
                    <span>Saved</span>
                  </div>
                )}

                <div className="flex justify-end pt-1">
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 rounded-full bg-neutral-900 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-neutral-800 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200 whitespace-nowrap shrink-0"
                  >
                    <span>Save</span>
                  </button>
                </div>
              </form>
            )}

            {activeTab === 'data' && (
              <div className="divide-y divide-neutral-200/80 dark:divide-white/10">
                <div className="flex items-center justify-between gap-4 py-3.5 first:pt-1">
                  <div>
                    <div className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                      Export data
                    </div>
                    <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                      Download {threadCount}{' '}
                      {threadCount === 1 ? 'thread' : 'threads'} ({messageCount}{' '}
                      {messageCount === 1 ? 'message' : 'messages'}) as Markdown.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={messageCount === 0}
                    onClick={onExportAllThreads}
                    className="rounded-full border border-neutral-200 bg-white px-4 py-1.5 text-xs font-medium text-neutral-800 transition-colors hover:bg-neutral-50 disabled:opacity-40 dark:border-white/15 dark:bg-[#2f2f2f] dark:text-neutral-100 dark:hover:bg-[#3a3a3a] whitespace-nowrap shrink-0"
                  >
                    Export
                  </button>
                </div>

                <div className="flex items-center justify-between gap-4 py-3.5">
                  <div>
                    <div className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                      Delete all chats
                    </div>
                    <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                      Clear your local thread history and start fresh.
                    </p>
                  </div>

                  {confirmClearAll ? (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          onClearAllThreads();
                          setConfirmClearAll(false);
                          setClearedNotice(true);
                          setTimeout(() => setClearedNotice(false), 2000);
                        }}
                        className="rounded-full bg-red-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-red-700 whitespace-nowrap"
                      >
                        Confirm delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClearAll(false)}
                        className="rounded-full border border-neutral-200 px-3 py-1.5 text-xs text-neutral-600 hover:bg-neutral-100 dark:border-white/15 dark:text-neutral-300 dark:hover:bg-white/10"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmClearAll(true)}
                      className="rounded-full border border-red-300 px-4 py-1.5 text-xs font-medium text-red-600 transition-colors hover:bg-red-600 hover:text-white dark:border-red-500/40 dark:text-red-400 dark:hover:bg-red-600 dark:hover:text-white whitespace-nowrap shrink-0"
                    >
                      Delete all
                    </button>
                  )}
                </div>

                {clearedNotice && (
                  <div className="pt-3">
                    <div className="flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                      <Check className="h-3.5 w-3.5" />
                      <span>All chats deleted</span>
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'account' && (
              <div className="divide-y divide-neutral-200/80 dark:divide-white/10">
                {account ? (
                  <>
                    <div className="flex items-center gap-3 pb-4">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-neutral-900 text-sm font-semibold text-white dark:bg-white dark:text-neutral-900">
                        {(account.displayName || 'S').slice(0, 1).toUpperCase()}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 truncate text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                          <span className="truncate">{account.displayName}</span>
                          {(isOwnerAdmin || verifiedBadge) && (
                            <VerifiedBadge
                              label={isOwnerAdmin ? 'Verified Owner' : verifiedBadge?.label}
                              className="h-4 w-4 shrink-0"
                            />
                          )}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400">
                          <span>{PROVIDER_LABELS[account.provider]}</span>
                          {account.username && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono text-neutral-700 dark:text-neutral-300">
                                @{account.username}
                              </span>
                            </>
                          )}
                          {account.email && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate">{account.email}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-3 py-3.5">
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
                          User ID
                        </div>
                        <div className="truncate font-mono text-xs text-neutral-500 dark:text-neutral-400">
                          {account.uid}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard
                            .writeText(account.uid)
                            .then(() => {
                              setCopiedUid(true);
                              setTimeout(() => setCopiedUid(false), 1600);
                            })
                            .catch(() => {});
                        }}
                        className="inline-flex items-center gap-1 rounded-full border border-neutral-200 bg-white px-3 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-50 dark:border-white/15 dark:bg-[#2f2f2f] dark:text-neutral-200 whitespace-nowrap shrink-0"
                      >
                        {copiedUid ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-500" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>

                    <form onSubmit={handleSaveAccountProfile} className="space-y-3 py-4">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="settings-display-name"
                            className="block text-xs font-medium text-neutral-700 dark:text-neutral-300"
                          >
                            Name
                          </label>
                          <input
                            id="settings-display-name"
                            type="text"
                            required
                            maxLength={60}
                            value={profileDisplayName}
                            onChange={(e) => setProfileDisplayName(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-1.5 text-xs text-neutral-900 focus:border-neutral-400 focus:bg-white focus:outline-none dark:border-white/15 dark:bg-[#2a2a2a] dark:text-neutral-100"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="settings-username"
                            className="block text-xs font-medium text-neutral-700 dark:text-neutral-300"
                          >
                            Username
                          </label>
                          <div className="relative mt-1">
                            <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 font-mono text-xs text-neutral-400">
                              @
                            </span>
                            <input
                              id="settings-username"
                              type="text"
                              maxLength={24}
                              value={profileUsername}
                              onChange={(e) => setProfileUsername(e.target.value)}
                              placeholder="username"
                              className="w-full rounded-lg border border-neutral-200 bg-neutral-50 py-1.5 pr-3 pl-7 font-mono text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-400 focus:bg-white focus:outline-none dark:border-white/15 dark:bg-[#2a2a2a] dark:text-neutral-100"
                            />
                          </div>
                        </div>
                      </div>

                      {profileError && (
                        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                          {profileError.message}
                        </div>
                      )}

                      {profileSaved && (
                        <div className="flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                          <Check className="h-3.5 w-3.5" />
                          <span>Account updated</span>
                        </div>
                      )}

                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={savingProfile || signingOut}
                          className="inline-flex items-center gap-1.5 rounded-full bg-neutral-900 px-4 py-1.5 text-xs font-medium text-white transition-colors hover:bg-neutral-800 disabled:opacity-50 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200 whitespace-nowrap shrink-0"
                        >
                          {savingProfile && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                          <span>Save profile</span>
                        </button>
                      </div>
                    </form>

                    <div className="flex items-center justify-between gap-4 py-3.5">
                      <div>
                        <div className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                          Log out on this device
                        </div>
                        <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                          Your created account remains safely saved for your next sign-in.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleSignOut()}
                        disabled={signingOut || savingProfile}
                        className="rounded-full border border-neutral-200 bg-white px-4 py-1.5 text-xs font-medium text-neutral-800 transition-colors hover:bg-neutral-50 disabled:opacity-50 dark:border-white/15 dark:bg-[#2f2f2f] dark:text-neutral-100 dark:hover:bg-[#3a3a3a] whitespace-nowrap shrink-0"
                      >
                        {signingOut ? 'Logging out...' : 'Log out'}
                      </button>
                    </div>

                    {(isOwnerAdmin || isGiftedAdmin) && onOpenAdmin && (
                      <div className="pt-3 sm:hidden">
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenAdmin();
                          }}
                          className="flex w-full items-center justify-center gap-2 rounded-full border border-neutral-200 bg-neutral-50 px-4 py-2 text-xs font-semibold text-neutral-800 dark:border-white/15 dark:bg-[#2a2a2a] dark:text-neutral-100"
                        >
                          <ShieldCheck className="h-4 w-4" />
                          <span>Open Admin Panel</span>
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="space-y-4 rounded-xl border border-neutral-200 bg-neutral-50 p-5 text-center dark:border-white/10 dark:bg-[#2a2a2a]">
                    <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-neutral-900 text-white dark:bg-white dark:text-neutral-900">
                      <UserIcon className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                        Sign in to sync your account
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
                        Create an account or sign in with Google to save chats, friends, and your token balance safely.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenAuth();
                      }}
                      className="inline-flex items-center justify-center gap-1.5 rounded-full bg-neutral-900 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-neutral-800 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200 whitespace-nowrap"
                    >
                      <LogIn className="h-3.5 w-3.5" />
                      <span>Sign in or Create Account</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
