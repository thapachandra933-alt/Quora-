import {
  createUserWithEmailAndPassword,
  deleteUser,
  GoogleAuthProvider,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  appleProvider,
  auth,
  db,
  FIREBASE_CONSOLE_AUTH_URL,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import type {
  AbuseTokenWallet,
  AdminGift,
  AuthProviderType,
  BackgroundSkin,
  BackgroundSkinsStatePayload,
  BuiltApp,
  ChessProfile,
  ChessRoom,
  ChessRoomStatus,
  DefaultUsageLimits,
  EarningsBoostConfig,
  FriendMessage,
  FriendMessageCategory,
  FriendRequestRecord,
  FriendStatePayload,
  MediaAccessToken,
  OwnerAnnouncement,
  OwnerUsageLimits,
  PublicFriendProfile,
  RedeemCodeHint,
  RedeemTokenCode,
  ServerAdminAbuseStatus,
  SmartTask,
  TaskPriority,
  Thread,
  TokenPack,
  TokenPackId,
  UserAccessControl,
  UserAccountProfile,
  UserCustomLimit,
  UserDailyUsage,
  UserMailMessage,
  VerifiedBadgeRecord,
  WorkspaceConfig,
} from '../types';

export const CHAT_RESET_INTERVAL_MS = 12 * 60 * 60 * 1000; // 12 hours exactly

export const DEFAULT_USAGE_LIMITS: DefaultUsageLimits = {
  id: 'defaults',
  photoDailyLimit: 10,
  videoDailyLimit: 3,
  chatDailyLimit: 100,
  updatedBy: '',
};

export const DEFAULT_OWNER_USAGE_LIMITS: OwnerUsageLimits = {
  id: 'owner',
  unlimited: true,
  photoDailyLimit: -1,
  videoDailyLimit: -1,
  chatDailyLimit: -1,
  updatedBy: '',
};

export function formatResetCountdown(remainingMs: number): string {
  const clamped = Math.max(0, Math.floor(remainingMs / 1000));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
  }
  if (mins > 0) {
    return `${mins}m ${String(secs).padStart(2, '0')}s`;
  }
  return `${secs}s`;
}

export interface ChatLimitPack {
  id: 'chat_100' | 'chat_200' | 'chat_1000' | 'chat_2000';
  tokenCost: number;
  chatsAdded: number;
  label: string;
}

export const CHAT_LIMIT_PACKS: ChatLimitPack[] = [
  { id: 'chat_100', tokenCost: 50, chatsAdded: 100, label: '+100 Chats' },
  { id: 'chat_200', tokenCost: 100, chatsAdded: 200, label: '+200 Chats' },
  { id: 'chat_1000', tokenCost: 500, chatsAdded: 1000, label: '+1,000 Chats' },
  { id: 'chat_2000', tokenCost: 1000, chatsAdded: 2000, label: '+2,000 Chats' },
];

export interface ChatWindowStatus {
  chatsUsed: number;
  bonusChatLimit: number;
  authenticated?: boolean;
  windowStartedAtMs: number;
  resetAtMs: number;
  remainingMs: number;
  serverNowMs: number;
}

export async function fetchChatWindowStatus(): Promise<ChatWindowStatus | null> {
  try {
    const headers = await buildSparkApiHeaders();
    const res = await fetch('/api/usage/chat-window', { headers });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<ChatWindowStatus>;
    return {
      chatsUsed: Math.max(0, Math.round(Number(data.chatsUsed ?? 0))),
      bonusChatLimit: Math.max(0, Math.round(Number(data.bonusChatLimit ?? 0))),
      authenticated: typeof data.authenticated === 'boolean' ? data.authenticated : undefined,
      windowStartedAtMs: Math.max(0, Math.round(Number(data.windowStartedAtMs ?? 0))),
      resetAtMs: Math.max(0, Math.round(Number(data.resetAtMs ?? 0))),
      remainingMs: Math.max(0, Math.round(Number(data.remainingMs ?? 0))),
      serverNowMs: Math.max(0, Math.round(Number(data.serverNowMs ?? Date.now()))),
    };
  } catch {
    return null;
  }
}

export async function consumeChatWindowSlot(): Promise<ChatWindowStatus | null> {
  try {
    const headers = await buildSparkApiHeaders();
    const res = await fetch('/api/usage/chat-window/consume', {
      method: 'POST',
      headers,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<ChatWindowStatus>;
    return {
      chatsUsed: Math.max(0, Math.round(Number(data.chatsUsed ?? 0))),
      bonusChatLimit: Math.max(0, Math.round(Number(data.bonusChatLimit ?? 0))),
      authenticated: typeof data.authenticated === 'boolean' ? data.authenticated : undefined,
      windowStartedAtMs: Math.max(0, Math.round(Number(data.windowStartedAtMs ?? 0))),
      resetAtMs: Math.max(0, Math.round(Number(data.resetAtMs ?? 0))),
      remainingMs: Math.max(0, Math.round(Number(data.remainingMs ?? 0))),
      serverNowMs: Math.max(0, Math.round(Number(data.serverNowMs ?? Date.now()))),
    };
  } catch {
    return null;
  }
}

export const ARCADE_RESET_INTERVAL_MS = 12 * 60 * 60 * 1000;
export const ARCADE_COINS_PER_MATCH = 10;

export async function fetchArcadeMatchStatus(): Promise<import('../types').ArcadeMatchStatus | null> {
  try {
    const headers = await buildSparkApiHeaders();
    const res = await fetch('/api/arcade/match/status', { headers });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<import('../types').ArcadeMatchStatus>;
    return {
      canPlay: Boolean(data.canPlay),
      matchesPlayed: Math.max(0, Math.round(Number(data.matchesPlayed ?? 0))),
      maxMatches: Math.max(1, Math.round(Number(data.maxMatches ?? 1))),
      coinsPerMatch: Math.max(1, Math.round(Number(data.coinsPerMatch ?? ARCADE_COINS_PER_MATCH))),
      activeGameId: typeof data.activeGameId === 'string' && data.activeGameId ? data.activeGameId : null,
      lastPlayedAtMs: Math.max(0, Math.round(Number(data.lastPlayedAtMs ?? 0))),
      resetAtMs: Math.max(0, Math.round(Number(data.resetAtMs ?? 0))),
      remainingMs: Math.max(0, Math.round(Number(data.remainingMs ?? 0))),
      resetIntervalMs: Math.max(1000, Math.round(Number(data.resetIntervalMs ?? ARCADE_RESET_INTERVAL_MS))),
      pointsBalance: Math.max(0, Math.round(Number(data.pointsBalance ?? 0))),
      serverNowMs: Math.max(0, Math.round(Number(data.serverNowMs ?? Date.now()))),
    };
  } catch {
    return null;
  }
}

export async function startArcadeMatchAndClaimCoins(gameId: string): Promise<{
  ok: boolean;
  granted: boolean;
  coinsAdded: number;
  error?: string;
  status: import('../types').ArcadeMatchStatus | null;
}> {
  try {
    const headers = await buildSparkApiHeaders();
    const res = await fetch('/api/arcade/match/play', {
      method: 'POST',
      headers: {
        ...headers,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ gameId }),
    });
    const data = (await res.json().catch(() => ({}))) as Partial<
      import('../types').ArcadeMatchStatus & {
        ok?: boolean;
        granted?: boolean;
        coinsAdded?: number;
        error?: string;
      }
    >;
    const hasStatus = typeof data.canPlay === 'boolean';
    const status: import('../types').ArcadeMatchStatus | null = hasStatus
      ? {
          canPlay: Boolean(data.canPlay),
          matchesPlayed: Math.max(0, Math.round(Number(data.matchesPlayed ?? 0))),
          maxMatches: Math.max(1, Math.round(Number(data.maxMatches ?? 1))),
          coinsPerMatch: Math.max(
            1,
            Math.round(Number(data.coinsPerMatch ?? ARCADE_COINS_PER_MATCH))
          ),
          activeGameId:
            typeof data.activeGameId === 'string' && data.activeGameId
              ? data.activeGameId
              : null,
          lastPlayedAtMs: Math.max(0, Math.round(Number(data.lastPlayedAtMs ?? 0))),
          resetAtMs: Math.max(0, Math.round(Number(data.resetAtMs ?? 0))),
          remainingMs: Math.max(0, Math.round(Number(data.remainingMs ?? 0))),
          resetIntervalMs: Math.max(
            1000,
            Math.round(Number(data.resetIntervalMs ?? ARCADE_RESET_INTERVAL_MS))
          ),
          pointsBalance: Math.max(0, Math.round(Number(data.pointsBalance ?? 0))),
          serverNowMs: Math.max(0, Math.round(Number(data.serverNowMs ?? Date.now()))),
        }
      : null;
    if (!res.ok) {
      return {
        ok: false,
        granted: false,
        coinsAdded: 0,
        error:
          typeof data.error === 'string' && data.error.trim()
            ? data.error
            : 'Unable to start arcade match right now.',
        status,
      };
    }
    return {
      ok: true,
      granted: Boolean(data.granted),
      coinsAdded: Math.max(0, Math.round(Number(data.coinsAdded ?? 0))),
      status,
    };
  } catch {
    return {
      ok: false,
      granted: false,
      coinsAdded: 0,
      error: 'Network error while starting arcade match. Please try again.',
      status: null,
    };
  }
}

export async function buyChatLimitPack(packId: ChatLimitPack['id']): Promise<{
  packId: string;
  chatsAdded: number;
  bonusChatLimit: number;
  tokensSpent: number;
  tokensBalance?: number;
  paidTokensBalance: number;
  debitedFirestoreTokens: number;
}> {
  const headers = await buildSparkApiHeaders();
  const res = await fetch('/api/usage/chat-limit/buy', {
    method: 'POST',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ packId }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    packId?: string;
    chatsAdded?: number;
    bonusChatLimit?: number;
    tokensSpent?: number;
    tokensBalance?: number;
    paidTokensBalance?: number;
    debitedFirestoreTokens?: number;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Unable to buy chat limit pack.');
  }
  return {
    packId: String(data.packId || packId),
    chatsAdded: Math.max(0, Math.round(Number(data.chatsAdded ?? 0))),
    bonusChatLimit: Math.max(0, Math.round(Number(data.bonusChatLimit ?? 0))),
    tokensSpent: Math.max(0, Math.round(Number(data.tokensSpent ?? 0))),
    ...(typeof data.tokensBalance === 'number'
      ? { tokensBalance: Math.max(0, Math.round(data.tokensBalance)) }
      : {}),
    paidTokensBalance: Math.max(0, Math.round(Number(data.paidTokensBalance ?? 0))),
    debitedFirestoreTokens: Math.max(
      0,
      Math.round(Number(data.debitedFirestoreTokens ?? 0))
    ),
  };
}

export async function resetServerUserChatWindow(targetUid?: string): Promise<void> {
  try {
    const bearer = await getPrimaryAuthBearerToken();
    if (!bearer) return;
    await fetch('/api/admin/usage/reset', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bearer}`,
      },
      body: JSON.stringify(targetUid ? { uid: targetUid } : {}),
    });
  } catch {
    // non-fatal
  }
}

export function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function sanitizeLimitNumber(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const rounded = Math.round(value);
  return Math.max(-1, Math.min(10000, rounded));
}

export const OWNER_LOCAL_USERNAME = 'quora';
export const OWNER_LOCAL_UID = 'local_a455ef383ec70523cdfe';
export const OWNER_EMAIL = 'quora@id.spark.local';
export const OWNER_DISPLAY_NAME = 'Quora';
export const OWNER_FIREBASE_UIDS = new Set(['DPCj4CWvA1R7D9wx5L0gvQIgXxy2']);
export const REVOKED_ADMIN_UID = 'bvQFIfhiJhh1CzqStkVt59FzpKz1';
export const REVOKED_ADMIN_EMAIL = 'thapachandra933@gmail.com';

export function isRealOwnerUid(uid?: string | null): boolean {
  if (!uid) return false;
  const clean = uid.trim();
  if (!clean || clean === REVOKED_ADMIN_UID) return false;
  return clean === OWNER_LOCAL_UID || OWNER_FIREBASE_UIDS.has(clean);
}

export function isRevokedAdminUid(uid?: string | null): boolean {
  return Boolean(uid && uid.trim() === REVOKED_ADMIN_UID);
}

export function isRevokedAdminUser(
  user?: User | null,
  localAccount?: UserAccountProfile | null
): boolean {
  if (user) {
    const email = (user.email || '').trim().toLowerCase();
    const displayName = (user.displayName || '').trim().toLowerCase();
    if (
      user.uid === REVOKED_ADMIN_UID ||
      email === REVOKED_ADMIN_EMAIL ||
      displayName === 'chandra thapa'
    ) {
      return true;
    }
  }
  if (localAccount) {
    const email = (localAccount.email || '').trim().toLowerCase();
    const uname = (localAccount.username || '').trim().toLowerCase();
    const displayName = (localAccount.displayName || '').trim().toLowerCase();
    if (
      localAccount.uid === REVOKED_ADMIN_UID ||
      email === REVOKED_ADMIN_EMAIL ||
      uname === 'chandra_thapa' ||
      displayName === 'chandra thapa'
    ) {
      return true;
    }
  }
  return false;
}

export function isOwnerAdminUser(
  user?: User | null,
  localAccount?: UserAccountProfile | null
): boolean {
  if (isRevokedAdminUser(user, localAccount)) {
    return false;
  }
  const activeLocal = localAccount ?? localAccountSnapshot;
  if (activeLocal) {
    const uname = (activeLocal.username || '').trim().toLowerCase();
    if (uname === OWNER_LOCAL_USERNAME || isRealOwnerUid(activeLocal.uid)) {
      return true;
    }
  }
  if (user && isRealOwnerUid(user.uid)) {
    return true;
  }
  return false;
}

export const USERNAME_REGEX = /^[a-z0-9_-]{3,24}$/;

export function normalizeUsername(raw: string): string {
  return raw.trim().replace(/^@+/, '').toLowerCase();
}

export function isValidUsernameFormat(raw: string): boolean {
  return USERNAME_REGEX.test(normalizeUsername(raw));
}

function toInternalAuthEmail(username: string): string {
  return `${normalizeUsername(username)}@id.spark.local`;
}

function deriveProviderType(user: User): AuthProviderType {
  const providerId = user.providerData[0]?.providerId;
  if (providerId === 'google.com') return 'google';
  if (providerId === 'apple.com') return 'apple';
  return 'password';
}

function sanitizeDisplayName(raw: string | null | undefined, fallback = 'Spark User'): string {
  const cleaned = (raw ?? '').trim().slice(0, 60);
  return cleaned.length >= 1 ? cleaned : fallback;
}

const REMEMBERED_ACCOUNTS_KEY = 'spark_remembered_accounts_v1';

export interface RememberedAccountEntry {
  uid: string;
  displayName: string;
  email?: string;
  username?: string;
  provider: AuthProviderType;
  lastSignedInAt: number;
}

export function getRememberedAccounts(): RememberedAccountEntry[] {
  try {
    const raw = window.localStorage.getItem(REMEMBERED_ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is RememberedAccountEntry =>
          Boolean(
            item &&
              typeof item === 'object' &&
              typeof (item as RememberedAccountEntry).uid === 'string' &&
              typeof (item as RememberedAccountEntry).displayName === 'string'
          )
      )
      .slice(0, 6);
  } catch {
    return [];
  }
}

export function rememberAccountProfile(profile: UserAccountProfile): void {
  try {
    const existing = getRememberedAccounts().filter((a) => a.uid !== profile.uid);
    const entry: RememberedAccountEntry = {
      uid: profile.uid,
      displayName: sanitizeDisplayName(profile.displayName),
      email: profile.email?.slice(0, 254),
      username: profile.username,
      provider: profile.provider,
      lastSignedInAt: Date.now(),
    };
    window.localStorage.setItem(
      REMEMBERED_ACCOUNTS_KEY,
      JSON.stringify([entry, ...existing].slice(0, 6))
    );
  } catch {
    // ignore storage errors
  }
}

export function forgetRememberedAccount(uid: string): void {
  try {
    const next = getRememberedAccounts().filter((a) => a.uid !== uid);
    window.localStorage.setItem(REMEMBERED_ACCOUNTS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

// In-memory session state for non-Google username/password accounts when Firebase Email/Password is not yet enabled
let localSessionToken: string | null = null;
let localAccountSnapshot: UserAccountProfile | null = null;
const localAccountListeners = new Set<(profile: UserAccountProfile | null) => void>();

function notifyLocalAccount(profile: UserAccountProfile | null): void {
  localAccountSnapshot = profile;
  for (const listener of localAccountListeners) {
    listener(profile);
  }
}

export function subscribeLocalAccount(
  listener: (profile: UserAccountProfile | null) => void
): () => void {
  localAccountListeners.add(listener);
  listener(localAccountSnapshot);
  return () => {
    localAccountListeners.delete(listener);
  };
}

export function getLocalSessionToken(): string | null {
  return localSessionToken;
}

export async function restoreLocalSessionOnBoot(): Promise<{
  account: UserAccountProfile;
  forceOffline: boolean;
  offlineReason?: string;
} | null> {
  try {
    const res = await fetch('/api/auth/session', {
      credentials: 'same-origin',
      headers: {
        ...(localSessionToken
          ? { Authorization: `Bearer ${localSessionToken}` }
          : {}),
      },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      authenticated?: boolean;
      account?: UserAccountProfile | null;
      sessionToken?: string;
      forceOffline?: boolean;
      offlineReason?: string;
    };
    if (data.authenticated && data.account && data.sessionToken) {
      localSessionToken = data.sessionToken;
      notifyLocalAccount(data.account);
      rememberAccountProfile(data.account);
      return {
        account: data.account,
        forceOffline: Boolean(data.forceOffline),
        offlineReason: data.offlineReason || undefined,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function refreshLocalAccountStatus(): Promise<{
  account: UserAccountProfile | null;
  forceOffline: boolean;
  offlineReason?: string;
} | null> {
  try {
    const res = await fetch('/api/auth/session', {
      credentials: 'same-origin',
      headers: localSessionToken
        ? { Authorization: `Bearer ${localSessionToken}` }
        : undefined,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      authenticated?: boolean;
      account?: UserAccountProfile | null;
      sessionToken?: string;
      forceOffline?: boolean;
      offlineReason?: string;
    };
    if (!data.authenticated || !data.account) {
      localSessionToken = null;
      notifyLocalAccount(null);
      return null;
    }
    if (data.sessionToken) {
      localSessionToken = data.sessionToken;
    }
    notifyLocalAccount(data.account);
    return {
      account: data.account,
      forceOffline: Boolean(data.forceOffline),
      offlineReason: data.offlineReason || undefined,
    };
  } catch {
    return null;
  }
}

function isOperationNotAllowedError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    String((err as { code?: string }).code) === 'auth/operation-not-allowed'
  );
}

export interface AuthErrorDetail {
  message: string;
  needsConsoleProvider?: 'password' | 'apple' | 'google';
  consoleUrl?: string;
  canQuickCreate?: boolean;
}

export function formatAuthError(err: unknown): AuthErrorDetail {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: string }).code)
      : '';
  const msg = err instanceof Error ? err.message : String(err);

  if (code === 'LOCAL_ACCOUNT_NOT_FOUND') {
    return {
      message: msg || 'No Quora account found for that username yet.',
      canQuickCreate: true,
    };
  }

  switch (code) {
    case 'auth/operation-not-allowed':
      return {
        message:
          'This sign-in provider is not enabled in your Firebase project yet. Enable it under Authentication -> Sign-in method in the Firebase Console.',
        needsConsoleProvider: msg.toLowerCase().includes('apple') ? 'apple' : 'password',
        consoleUrl: FIREBASE_CONSOLE_AUTH_URL,
      };
    case 'auth/email-already-in-use':
      return { message: 'An ID with that username or email already exists.' };
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return { message: 'Invalid username/email or password.' };
    case 'auth/weak-password':
      return { message: 'Password must be at least 6 characters.' };
    case 'auth/popup-closed-by-user':
      return { message: 'Sign-in popup was closed before completing.' };
    case 'auth/popup-blocked':
      return { message: 'Popup was blocked by your browser. Please allow popups for this site.' };
    case 'auth/unauthorized-domain':
      return {
        message:
          'This domain is not authorized in Firebase Authentication settings yet.',
        consoleUrl: FIREBASE_CONSOLE_AUTH_URL,
      };
    case 'auth/account-exists-with-different-credential':
      return {
        message:
          'An account already exists with this email under another sign-in provider.',
      };
    default:
      return { message: msg || 'Authentication failed. Please try again.' };
  }
}

const ensureProfileInFlight = new Map<string, Promise<UserAccountProfile>>();

function isPermissionDeniedError(err: unknown): boolean {
  const e = err as { code?: string; message?: string } | null | undefined;
  const code = typeof e?.code === 'string' ? e.code : '';
  const msg = typeof e?.message === 'string' ? e.message : '';
  return (
    code === 'permission-denied' ||
    code.includes('permission-denied') ||
    msg.includes('Missing or insufficient permissions')
  );
}

export async function ensureUserProfileExists(
  user: User,
  explicitProvider?: AuthProviderType,
  explicitUsername?: string,
  explicitDisplayName?: string,
  options?: { forceServerCheck?: boolean }
): Promise<UserAccountProfile> {
  const existingFlight = ensureProfileInFlight.get(user.uid);
  if (existingFlight) {
    return existingFlight;
  }

  const run = async (): Promise<UserAccountProfile> => {
    const userPath = `users/${user.uid}`;
    const userRef = doc(db, 'users', user.uid);
    const provider = explicitProvider ?? deriveProviderType(user);
    const displayName = sanitizeDisplayName(
      explicitDisplayName ?? user.displayName,
      explicitUsername ? explicitUsername : 'Quora User'
    );

    let existingSnap;
    try {
      existingSnap = options?.forceServerCheck
        ? await getDocFromServer(userRef).catch(() => getDoc(userRef))
        : await getDoc(userRef);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, userPath);
    }

    if (!existingSnap.exists()) {
      const profilePayload: {
        uid: string;
        displayName: string;
        provider: AuthProviderType;
        username?: string;
        createdAt: ReturnType<typeof serverTimestamp>;
        updatedAt: ReturnType<typeof serverTimestamp>;
      } = {
        uid: user.uid,
        displayName,
        provider,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (explicitUsername && isValidUsernameFormat(explicitUsername)) {
        profilePayload.username = normalizeUsername(explicitUsername);
      }

      try {
        await setDoc(userRef, profilePayload);
      } catch (err) {
        if (isPermissionDeniedError(err)) {
          const retrySnap = await getDoc(userRef).catch(() => null);
          if (retrySnap && retrySnap.exists()) {
            existingSnap = retrySnap;
          } else {
            handleFirestoreError(err, OperationType.CREATE, userPath);
          }
        } else {
          handleFirestoreError(err, OperationType.CREATE, userPath);
        }
      }

      if (!existingSnap.exists()) {
        if (user.email && !user.email.endsWith('@id.spark.local')) {
          try {
            await setDoc(doc(db, 'users', user.uid, 'private', 'info'), {
              uid: user.uid,
              email: user.email.slice(0, 254),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } catch (err) {
            console.warn('Optional private profile info sync skipped:', err);
          }
        }

        const createdProfile: UserAccountProfile = {
          uid: user.uid,
          username: profilePayload.username,
          displayName,
          provider,
          email:
            user.email && !user.email.endsWith('@id.spark.local')
              ? user.email
              : undefined,
        };
        rememberAccountProfile(createdProfile);
        return createdProfile;
      }
    }

  const data = existingSnap.data() as {
    uid: string;
    username?: string;
    displayName: string;
    provider: AuthProviderType;
  };
  if (user.email && !user.email.endsWith('@id.spark.local')) {
    try {
      const privateRef = doc(db, 'users', user.uid, 'private', 'info');
      const privateSnap = await getDoc(privateRef);
      if (!privateSnap.exists()) {
        await setDoc(privateRef, {
          uid: user.uid,
          email: user.email.slice(0, 254),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // ignore if private info read is unavailable
    }
  }
  const existingProfile: UserAccountProfile = {
    uid: data.uid,
    username: data.username,
    displayName: data.displayName,
    provider: data.provider,
    email:
      user.email && !user.email.endsWith('@id.spark.local')
        ? user.email
        : undefined,
  };
    rememberAccountProfile(existingProfile);
    return existingProfile;
  };

  const promise = run().finally(() => {
    if (ensureProfileInFlight.get(user.uid) === promise) {
      ensureProfileInFlight.delete(user.uid);
    }
  });
  ensureProfileInFlight.set(user.uid, promise);
  return promise;
}

export async function createAccountWithUsernamePassword(params: {
  username: string;
  password: string;
  displayName?: string;
}): Promise<UserAccountProfile> {
  const normalized = normalizeUsername(params.username);
  if (!USERNAME_REGEX.test(normalized)) {
    throw new Error(
      'Username must be 3–24 characters using lowercase letters, numbers, _ or -.'
    );
  }
  if (params.password.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }

  const displayName = sanitizeDisplayName(
    params.displayName,
    normalized
  );

  let cred;
  try {
    cred = await createUserWithEmailAndPassword(
      auth,
      toInternalAuthEmail(normalized),
      params.password
    );
  } catch (err) {
    if (isOperationNotAllowedError(err)) {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'SparkClient',
        },
        body: JSON.stringify({
          username: normalized,
          password: params.password,
          displayName,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        account?: UserAccountProfile;
        sessionToken?: string;
        error?: string;
      };
      if (!res.ok || !data.account || !data.sessionToken) {
        throw new Error(data.error || 'Unable to create Spark account right now.');
      }
      await signOut(auth).catch(() => undefined);
      localSessionToken = data.sessionToken;
      notifyLocalAccount(data.account);
      rememberAccountProfile(data.account);
      return data.account;
    }
    throw err;
  }

  const usernamePath = `usernames/${normalized}`;
  const usernameRef = doc(db, 'usernames', normalized);

  try {
    const existingUsernameSnap = await getDoc(usernameRef);
    if (existingUsernameSnap.exists()) {
      await deleteUser(cred.user).catch(() => undefined);
      throw new Error('That username is already taken. Please pick another.');
    }

    await updateProfile(cred.user, { displayName });

    const profile = await ensureUserProfileExists(
      cred.user,
      'password',
      normalized,
      displayName
    );

    await setDoc(usernameRef, {
      uid: cred.user.uid,
      username: normalized,
      createdAt: serverTimestamp(),
    });

    return profile;
  } catch (err) {
    // If anything failed before reserving the username, clean up the orphan auth user if still empty
    if (err instanceof Error && err.message.includes('already taken')) {
      throw err;
    }
    if (
      err instanceof Error &&
      err.message.includes('Missing or insufficient permissions')
    ) {
      handleFirestoreError(err, OperationType.WRITE, usernamePath);
    }
    throw err;
  }
}

export async function signInWithUsernameOrEmail(params: {
  identifier: string;
  password: string;
}): Promise<UserAccountProfile> {
  const raw = params.identifier.trim();
  if (!raw || !params.password) {
    throw new Error('Enter your username (or email) and password.');
  }

  const strippedAt =
    raw.startsWith('@') && !raw.slice(1).includes('@')
      ? raw.slice(1).trim()
      : raw;
  const isSparkEmail = strippedAt.toLowerCase().endsWith('@id.spark.local');
  const isExternalEmail = strippedAt.includes('@') && !isSparkEmail;

  const loginLocalSparkAccount = async (): Promise<UserAccountProfile> => {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'SparkClient',
      },
      body: JSON.stringify({
        identifier: strippedAt,
        password: params.password,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      account?: UserAccountProfile;
      sessionToken?: string;
      code?: string;
      error?: string;
    };
    if (!res.ok || !data.account || !data.sessionToken) {
      const loginErr = new Error(data.error || 'Invalid username or password.') as Error & {
        code?: string;
      };
      if (data.code) {
        loginErr.code = data.code;
      }
      throw loginErr;
    }
    await signOut(auth).catch(() => undefined);
    localSessionToken = data.sessionToken;
    notifyLocalAccount(data.account);
    rememberAccountProfile(data.account);
    return data.account;
  };

  // If the user typed a display name (e.g. contains spaces) without '@domain', try local lookup directly
  const normalizedHandle = normalizeUsername(
    isSparkEmail
      ? strippedAt.slice(0, -'@id.spark.local'.length)
      : strippedAt
  );
  if (!isExternalEmail && !USERNAME_REGEX.test(normalizedHandle)) {
    return loginLocalSparkAccount();
  }

  const emailToUse = isExternalEmail
    ? strippedAt
    : toInternalAuthEmail(normalizedHandle);

  try {
    const cred = await signInWithEmailAndPassword(auth, emailToUse, params.password);
    const inferredUsername = isExternalEmail ? undefined : normalizedHandle;
    return ensureUserProfileExists(cred.user, 'password', inferredUsername);
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: string }).code)
        : '';
    const allowLocalFallback =
      !isExternalEmail &&
      (isOperationNotAllowedError(err) || code.startsWith('auth/'));
    if (allowLocalFallback) {
      return loginLocalSparkAccount();
    }
    throw err;
  }
}

export async function signInWithGoogleAccount(
  loginHint?: string
): Promise<UserAccountProfile> {
  const provider = loginHint
    ? (() => {
        const custom = new GoogleAuthProvider();
        custom.setCustomParameters({
          prompt: 'select_account',
          login_hint: loginHint,
        });
        return custom;
      })()
    : googleProvider;
  const cred = await signInWithPopup(auth, provider);
  localSessionToken = null;
  notifyLocalAccount(null);
  return ensureUserProfileExists(cred.user, 'google');
}

export async function signInWithAppleAccount(): Promise<UserAccountProfile> {
  const cred = await signInWithPopup(auth, appleProvider);
  return ensureUserProfileExists(cred.user, 'apple');
}

export async function updateAccountProfile(params: {
  uid: string;
  displayName: string;
  nextUsername?: string;
  currentUsername?: string;
}): Promise<void> {
  const cleanDisplayName = sanitizeDisplayName(params.displayName);

  if (params.uid.startsWith('local_')) {
    const res = await fetch('/api/auth/profile', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'SparkClient',
        ...(localSessionToken
          ? { Authorization: `Bearer ${localSessionToken}` }
          : {}),
      },
      body: JSON.stringify({
        displayName: cleanDisplayName,
        nextUsername: params.nextUsername
          ? normalizeUsername(params.nextUsername)
          : undefined,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      account?: UserAccountProfile;
      error?: string;
    };
    if (!res.ok || !data.account) {
      throw new Error(data.error || 'Unable to update Spark ID.');
    }
    notifyLocalAccount(data.account);
    rememberAccountProfile(data.account);
    return;
  }

  const userPath = `users/${params.uid}`;
  const userRef = doc(db, 'users', params.uid);

  const normalizedNext = params.nextUsername
    ? normalizeUsername(params.nextUsername)
    : undefined;

  if (normalizedNext !== undefined && !USERNAME_REGEX.test(normalizedNext)) {
    throw new Error(
      'Username must be 3–24 characters using letters, numbers, _ or -.'
    );
  }

  if (normalizedNext && normalizedNext !== params.currentUsername) {
    const nextRef = doc(db, 'usernames', normalizedNext);
    let snap;
    try {
      snap = await getDoc(nextRef);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `usernames/${normalizedNext}`);
    }
    if (snap.exists() && snap.data()?.uid !== params.uid) {
      throw new Error('That username is already taken.');
    }

    try {
      if (!snap.exists()) {
        await setDoc(nextRef, {
          uid: params.uid,
          username: normalizedNext,
          createdAt: serverTimestamp(),
        });
      }
      if (params.currentUsername) {
        await deleteDoc(doc(db, 'usernames', params.currentUsername)).catch(
          () => undefined
        );
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `usernames/${normalizedNext}`);
    }
  }

  const updateFields: {
    displayName: string;
    username?: string;
    updatedAt: ReturnType<typeof serverTimestamp>;
  } = {
    displayName: cleanDisplayName,
    updatedAt: serverTimestamp(),
  };
  if (normalizedNext) {
    updateFields.username = normalizedNext;
  }

  try {
    await updateDoc(userRef, updateFields);
    if (auth.currentUser) {
      await updateProfile(auth.currentUser, { displayName: cleanDisplayName }).catch(
        () => undefined
      );
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, userPath);
  }
}

export async function signOutAccount(): Promise<void> {
  const token = localSessionToken;
  localSessionToken = null;
  notifyLocalAccount(null);
  await fetch('/api/auth/logout', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'X-Requested-With': 'SparkClient',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  }).catch(() => undefined);
  await signOut(auth).catch(() => undefined);
}

// --- Firestore Sync Helpers for Threads & Tasks ---

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

const VALID_THREAD_MODES = new Set(['assistant', 'research', 'analysis', 'draft']);
const VALID_REASONING_DEPTHS = new Set(['fast', 'balanced', 'deep']);
const VALID_FIRESTORE_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function sanitizeThreadPayload(thread: Thread) {
  const safeMessages = Array.isArray(thread.messages)
    ? thread.messages.filter((m) => isPlainObject(m))
    : [];
  const compactMessages = safeMessages.slice(-200).map((m) =>
    stripUndefined({
      id: m.id,
      role: m.role,
      text: typeof m.text === 'string' ? m.text.slice(0, 60000) : '',
      createdAt: m.createdAt,
      mode: m.mode,
      latencyMs: m.latencyMs,
      error: m.error,
      isAnnouncement: m.isAnnouncement,
      announcementSenderName: m.announcementSenderName,
      announcementSenderVerified: m.announcementSenderVerified,
      announcementSenderBadgeLabel: m.announcementSenderBadgeLabel,
      sources: Array.isArray(m.sources) ? m.sources.slice(0, 20) : undefined,
      linkCards: Array.isArray(m.linkCards)
        ? m.linkCards.slice(0, 10).map((card) =>
            stripUndefined({
              url: typeof card.url === 'string' ? card.url.slice(0, 2000) : '',
              title: typeof card.title === 'string' ? card.title.slice(0, 240) : '',
              domain: typeof card.domain === 'string' ? card.domain.slice(0, 160) : '',
              platform: card.platform,
              kind: card.kind,
              description:
                typeof card.description === 'string'
                  ? card.description.slice(0, 500)
                  : undefined,
              siteName:
                typeof card.siteName === 'string'
                  ? card.siteName.slice(0, 120)
                  : undefined,
              author:
                typeof card.author === 'string'
                  ? card.author.slice(0, 120)
                  : undefined,
              thumbnailUrl:
                typeof card.thumbnailUrl === 'string'
                  ? card.thumbnailUrl.slice(0, 1500)
                  : undefined,
              youtubeVideoId:
                typeof card.youtubeVideoId === 'string'
                  ? card.youtubeVideoId.slice(0, 20)
                  : undefined,
              openedStatus: card.openedStatus,
              summary:
                typeof card.summary === 'string'
                  ? card.summary.slice(0, 1500)
                  : undefined,
              headings: Array.isArray(card.headings)
                ? card.headings
                    .slice(0, 8)
                    .map((h) => (typeof h === 'string' ? h.slice(0, 160) : ''))
                : undefined,
            })
          )
        : undefined,
      calculatorArtifact: m.calculatorArtifact
        ? {
            expression: m.calculatorArtifact.expression.slice(0, 500),
            normalizedExpression: m.calculatorArtifact.normalizedExpression.slice(0, 500),
            result: m.calculatorArtifact.result.slice(0, 120),
            openedBoxOnly: Boolean(m.calculatorArtifact.openedBoxOnly),
          }
        : undefined,
      mediaArtifact: m.mediaArtifact
        ? {
            kind: m.mediaArtifact.kind,
            purpose: m.mediaArtifact.purpose,
            prompt: m.mediaArtifact.prompt.slice(0, 1000),
            url: m.mediaArtifact.url.startsWith('data:')
              ? ''
              : m.mediaArtifact.url.slice(0, 2000),
            mimeType: m.mediaArtifact.mimeType,
            model: m.mediaArtifact.model,
            aspectRatio: m.mediaArtifact.aspectRatio,
            interactionId: m.mediaArtifact.interactionId,
            omittedFromCloudSync: m.mediaArtifact.url.startsWith('data:')
              ? true
              : m.mediaArtifact.omittedFromCloudSync,
          }
        : undefined,
      websiteArtifact: m.websiteArtifact
        ? {
            appId: m.websiteArtifact.appId,
            title: m.websiteArtifact.title.slice(0, 120),
            description: m.websiteArtifact.description.slice(0, 500),
            code: m.websiteArtifact.code.slice(0, 40000),
          }
        : undefined,
      gameArtifact: m.gameArtifact
        ? {
            selectedGameId: m.gameArtifact.selectedGameId
              ? m.gameArtifact.selectedGameId.slice(0, 60)
              : '',
          }
        : undefined,
      tokenGateArtifact: m.tokenGateArtifact
        ? {
            kind: m.tokenGateArtifact.kind,
            prompt: m.tokenGateArtifact.prompt.slice(0, 1000),
            aspectRatio: m.tokenGateArtifact.aspectRatio,
            duration: m.tokenGateArtifact.duration,
            reason: m.tokenGateArtifact.reason.slice(0, 300),
            codeRequired: Boolean(m.tokenGateArtifact.codeRequired),
          }
        : undefined,
      attachments: Array.isArray(m.attachments)
        ? m.attachments.slice(0, 4).map((a) => ({
            id: a.id,
            name: a.name,
            mimeType: a.mimeType,
            size: a.size,
            kind: a.kind,
            data: a.kind === 'text' ? a.data.slice(0, 4000) : '',
          }))
        : undefined,
    })
  );

  const safePinned = Array.isArray(thread.pinnedExcerpts)
    ? thread.pinnedExcerpts.filter((p) => isPlainObject(p))
    : [];
  const compactPinned = safePinned.slice(0, 50).map((p) => ({
    id: p.id,
    text: typeof p.text === 'string' ? p.text.slice(0, 4000) : '',
    createdAt: p.createdAt,
  }));

  const safeMode =
    typeof thread.mode === 'string' && VALID_THREAD_MODES.has(thread.mode)
      ? thread.mode
      : 'assistant';
  const safeReasoningDepth =
    typeof thread.reasoningDepth === 'string' &&
    VALID_REASONING_DEPTHS.has(thread.reasoningDepth)
      ? thread.reasoningDepth
      : 'fast';
  const safeUpdatedAt =
    typeof thread.updatedAt === 'number' && Number.isFinite(thread.updatedAt)
      ? thread.updatedAt
      : Date.now();

  return {
    title: (thread.title || 'Untitled Thread').trim().slice(0, 120) || 'Untitled Thread',
    mode: safeMode,
    reasoningDepth: safeReasoningDepth,
    messages: compactMessages,
    pinnedExcerpts: compactPinned,
    ...(isPlainObject(thread.brief) ? { brief: stripUndefined(thread.brief) } : {}),
    clientUpdatedAt: safeUpdatedAt,
  };
}

const threadWriteQueue = new Map<string, Promise<void>>();

export async function upsertThreadInFirestore(
  uid: string,
  thread: Thread,
  knownExists: boolean
): Promise<void> {
  if (!VALID_FIRESTORE_ID_RE.test(uid) || !VALID_FIRESTORE_ID_RE.test(thread.id)) {
    console.warn('Skipping thread cloud sync due to invalid identifier.');
    return;
  }

  const queueKey = `${uid}/${thread.id}`;
  const prevWrite = threadWriteQueue.get(queueKey) ?? Promise.resolve();

  const runWrite = async (): Promise<void> => {
    const inFlightProfile = ensureProfileInFlight.get(uid);
    if (inFlightProfile) {
      await inFlightProfile.catch(() => undefined);
    }

    const path = `users/${uid}/threads/${thread.id}`;
    const ref = doc(db, 'users', uid, 'threads', thread.id);
    const payload = sanitizeThreadPayload(thread);
    const canEnsureProfile =
      Boolean(auth.currentUser) && auth.currentUser?.uid === uid;

    const tryEnsureServerProfile = async () => {
      if (canEnsureProfile && auth.currentUser) {
        await ensureUserProfileExists(
          auth.currentUser,
          undefined,
          undefined,
          undefined,
          { forceServerCheck: true }
        ).catch(() => undefined);
      }
    };

    const doUpdate = async () => {
      await updateDoc(ref, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    };

    const doCreate = async () => {
      await setDoc(ref, {
        id: thread.id,
        ownerId: uid,
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    };

    if (knownExists) {
      try {
        await doUpdate();
        return;
      } catch (err) {
        if (isPermissionDeniedError(err)) {
          await tryEnsureServerProfile();
          try {
            await doUpdate();
            return;
          } catch (retryErr) {
            const serverSnap = await getDocFromServer(ref).catch(() => null);
            if (serverSnap && !serverSnap.exists()) {
              try {
                await doCreate();
                return;
              } catch (createErr) {
                handleFirestoreError(createErr, OperationType.CREATE, path);
              }
            }
            handleFirestoreError(retryErr, OperationType.UPDATE, path);
          }
        }
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    }

    let snap;
    try {
      snap = await getDoc(ref);
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        await tryEnsureServerProfile();
        try {
          snap = await getDocFromServer(ref);
        } catch (retryErr) {
          handleFirestoreError(retryErr, OperationType.GET, path);
        }
      } else {
        handleFirestoreError(err, OperationType.GET, path);
      }
    }

    if (snap.exists()) {
      try {
        await doUpdate();
      } catch (err) {
        if (isPermissionDeniedError(err)) {
          await tryEnsureServerProfile();
          try {
            await doUpdate();
            return;
          } catch (retryErr) {
            handleFirestoreError(retryErr, OperationType.UPDATE, path);
          }
        }
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
      return;
    }

    try {
      await doCreate();
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        await tryEnsureServerProfile();
        // If another tab or overlapping request created the thread first,
        // updateDoc preserves immutable createdAt instead of tripping allow update.
        const serverSnap = await getDocFromServer(ref).catch(() => null);
        if (serverSnap && serverSnap.exists()) {
          try {
            await doUpdate();
            return;
          } catch (updateErr) {
            handleFirestoreError(updateErr, OperationType.UPDATE, path);
          }
        }
        try {
          await doCreate();
          return;
        } catch (retryErr) {
          handleFirestoreError(retryErr, OperationType.CREATE, path);
        }
      }
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  const nextWrite = prevWrite.catch(() => undefined).then(runWrite);
  threadWriteQueue.set(queueKey, nextWrite);
  try {
    await nextWrite;
  } finally {
    if (threadWriteQueue.get(queueKey) === nextWrite) {
      threadWriteQueue.delete(queueKey);
    }
  }
}

export async function deleteThreadFromFirestore(
  uid: string,
  threadId: string
): Promise<void> {
  const path = `users/${uid}/threads/${threadId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'threads', threadId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function createTaskInFirestore(
  uid: string,
  task: SmartTask
): Promise<void> {
  const path = `users/${uid}/tasks/${task.id}`;
  const ref = doc(db, 'users', uid, 'tasks', task.id);
  try {
    await setDoc(ref, {
      id: task.id,
      ownerId: uid,
      rawInput: (task.rawInput || task.title).slice(0, 2000),
      title: task.title.slice(0, 160),
      priority: task.priority,
      priorityReason: (task.priorityReason || '').slice(0, 300),
      suggestedDurationMinutes: Math.max(
        1,
        Math.min(1440, Math.round(task.suggestedDurationMinutes || 30))
      ),
      suggestedWindow: (task.suggestedWindow || 'This week').slice(0, 80),
      category: (task.category || 'General').slice(0, 40),
      nextStep: (task.nextStep || task.title).slice(0, 300),
      completed: Boolean(task.completed),
      clientCreatedAt: task.createdAt,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateTaskInFirestore(
  uid: string,
  taskId: string,
  changes: { completed?: boolean; priority?: TaskPriority }
): Promise<void> {
  const path = `users/${uid}/tasks/${taskId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'tasks', taskId), {
      ...changes,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteTaskFromFirestore(
  uid: string,
  taskId: string
): Promise<void> {
  const path = `users/${uid}/tasks/${taskId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'tasks', taskId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function upsertAppInFirestore(
  uid: string,
  builtApp: BuiltApp,
  knownExists: boolean
): Promise<void> {
  if (!VALID_FIRESTORE_ID_RE.test(uid) || !VALID_FIRESTORE_ID_RE.test(builtApp.id)) {
    console.warn('Skipping app cloud sync due to invalid identifier.');
    return;
  }
  const safeCode = (builtApp.code || '').slice(0, 400000);
  if (!safeCode.trim()) {
    console.warn('Skipping app cloud sync because app code is empty.');
    return;
  }
  const inFlightProfile = ensureProfileInFlight.get(uid);
  if (inFlightProfile) {
    await inFlightProfile.catch(() => undefined);
  }

  const path = `users/${uid}/apps/${builtApp.id}`;
  const ref = doc(db, 'users', uid, 'apps', builtApp.id);

  const sharedPayload = {
    title: (builtApp.title || 'Untitled App').trim().slice(0, 120) || 'Untitled App',
    prompt: (builtApp.prompt || builtApp.title || 'Custom app').trim().slice(0, 4000) || 'Custom app',
    description: (builtApp.description || '').trim().slice(0, 500),
    code: safeCode,
    clientUpdatedAt: builtApp.updatedAt,
  };

  if (knownExists) {
    try {
      await updateDoc(ref, {
        ...sharedPayload,
        updatedAt: serverTimestamp(),
      });
      return;
    } catch (err) {
      if (!isPermissionDeniedError(err)) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
      const serverSnap = await getDocFromServer(ref).catch(() => null);
      if (serverSnap && !serverSnap.exists()) {
        try {
          await setDoc(ref, {
            id: builtApp.id,
            ownerId: uid,
            ...sharedPayload,
            clientCreatedAt: builtApp.createdAt,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          return;
        } catch (createErr) {
          handleFirestoreError(createErr, OperationType.CREATE, path);
        }
      }
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  let snap;
  try {
    snap = await getDoc(ref);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }

  if (snap.exists()) {
    try {
      await updateDoc(ref, {
        ...sharedPayload,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  } else {
    try {
      await setDoc(ref, {
        id: builtApp.id,
        ownerId: uid,
        ...sharedPayload,
        clientCreatedAt: builtApp.createdAt,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  }
}

export async function deleteAppFromFirestore(
  uid: string,
  appId: string
): Promise<void> {
  const path = `users/${uid}/apps/${appId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'apps', appId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function subscribeUserAccountData(
  uid: string,
  callbacks: {
    onProfile: (profile: UserAccountProfile | null) => void;
    onThreads: (threads: Thread[]) => void;
    onTasks: (tasks: SmartTask[]) => void;
    onApps?: (apps: BuiltApp[]) => void;
    onError: (error: Error) => void;
  }
): Unsubscribe {
  const profilePath = `users/${uid}`;
  const threadsPath = `users/${uid}/threads`;
  const tasksPath = `users/${uid}/tasks`;
  const appsPath = `users/${uid}/apps`;

  const unsubProfile = onSnapshot(
    doc(db, 'users', uid),
    (snapshot) => {
      if (!snapshot.exists()) {
        callbacks.onProfile(null);
        return;
      }
      const d = snapshot.data() as {
        uid: string;
        username?: string;
        displayName: string;
        provider: AuthProviderType;
      };
      callbacks.onProfile({
        uid: d.uid,
        username: d.username,
        displayName: d.displayName,
        provider: d.provider,
        email:
          auth.currentUser?.email &&
          !auth.currentUser.email.endsWith('@id.spark.local')
            ? auth.currentUser.email
            : undefined,
      });
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, profilePath);
      } catch (wrapped) {
        callbacks.onError(wrapped as Error);
      }
    }
  );

  const threadsQuery = query(
    collection(db, 'users', uid, 'threads'),
    where('ownerId', '==', uid)
  );
  const unsubThreads = onSnapshot(
    threadsQuery,
    (snapshot) => {
      const list: Thread[] = snapshot.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        const clientUpdatedAt =
          typeof data.clientUpdatedAt === 'number'
            ? data.clientUpdatedAt
            : Date.now();
        return {
          id: String(data.id ?? d.id),
          title: String(data.title ?? 'Untitled Thread'),
          mode: (data.mode as Thread['mode']) ?? 'assistant',
          reasoningDepth:
            (data.reasoningDepth as Thread['reasoningDepth']) ?? 'balanced',
          messages: Array.isArray(data.messages)
            ? (data.messages as Thread['messages'])
            : [],
          pinnedExcerpts: Array.isArray(data.pinnedExcerpts)
            ? (data.pinnedExcerpts as Thread['pinnedExcerpts'])
            : [],
          brief: data.brief as Thread['brief'] | undefined,
          updatedAt: clientUpdatedAt,
          createdAt: clientUpdatedAt,
        };
      });
      list.sort((a, b) => b.updatedAt - a.updatedAt);
      callbacks.onThreads(list);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, threadsPath);
      } catch (wrapped) {
        callbacks.onError(wrapped as Error);
      }
    }
  );

  const tasksQuery = query(
    collection(db, 'users', uid, 'tasks'),
    where('ownerId', '==', uid)
  );
  const unsubTasks = onSnapshot(
    tasksQuery,
    (snapshot) => {
      const list: SmartTask[] = snapshot.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          id: String(data.id ?? d.id),
          rawInput: String(data.rawInput ?? ''),
          title: String(data.title ?? ''),
          priority: (data.priority as TaskPriority) ?? 'medium',
          priorityReason: String(data.priorityReason ?? ''),
          suggestedDurationMinutes: Number(data.suggestedDurationMinutes ?? 30),
          suggestedWindow: String(data.suggestedWindow ?? 'This week'),
          category: String(data.category ?? 'General'),
          nextStep: String(data.nextStep ?? ''),
          completed: Boolean(data.completed),
          createdAt:
            typeof data.clientCreatedAt === 'number'
              ? data.clientCreatedAt
              : Date.now(),
        };
      });
      list.sort((a, b) => b.createdAt - a.createdAt);
      callbacks.onTasks(list);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, tasksPath);
      } catch (wrapped) {
        callbacks.onError(wrapped as Error);
      }
    }
  );

  const appsQuery = query(
    collection(db, 'users', uid, 'apps'),
    where('ownerId', '==', uid)
  );
  const unsubApps = onSnapshot(
    appsQuery,
    (snapshot) => {
      const list: BuiltApp[] = snapshot.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        const createdAt =
          typeof data.clientCreatedAt === 'number'
            ? data.clientCreatedAt
            : Date.now();
        const updatedAt =
          typeof data.clientUpdatedAt === 'number'
            ? data.clientUpdatedAt
            : createdAt;
        return {
          id: String(data.id ?? d.id),
          title: String(data.title ?? 'Untitled App'),
          prompt: String(data.prompt ?? ''),
          description: String(data.description ?? ''),
          code: String(data.code ?? ''),
          createdAt,
          updatedAt,
        };
      });
      list.sort((a, b) => b.updatedAt - a.updatedAt);
      callbacks.onApps?.(list);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, appsPath);
      } catch (wrapped) {
        callbacks.onError(wrapped as Error);
      }
    }
  );

  return () => {
    unsubProfile();
    unsubThreads();
    unsubTasks();
    unsubApps();
  };
}

// --- Global Workspace Config & Owner-Only Admin Queries ---

export function subscribeWorkspaceConfig(
  onConfig: (config: WorkspaceConfig | null) => void
): Unsubscribe {
  const configRef = doc(db, 'config', 'app');
  return onSnapshot(
    configRef,
    (snap) => {
      if (!snap.exists()) {
        onConfig(null);
        return;
      }
      const d = snap.data() as Record<string, unknown>;
      const updatedAtRaw = d.updatedAt as { toMillis?: () => number } | undefined;
      onConfig({
        id: 'app',
        maintenanceMode: Boolean(d.maintenanceMode),
        allowNewSignups: d.allowNewSignups !== false,
        announcementBanner: String(d.announcementBanner ?? ''),
        announcementBannerBy:
          typeof d.announcementBannerBy === 'string' && !isEmailLikeLabel(d.announcementBannerBy)
            ? d.announcementBannerBy
            : undefined,
        announcementBannerByVerified:
          typeof d.announcementBannerByVerified === 'boolean'
            ? d.announcementBannerByVerified
            : undefined,
        announcementBannerByBadgeLabel:
          typeof d.announcementBannerByBadgeLabel === 'string'
            ? d.announcementBannerByBadgeLabel
            : undefined,
        chatAnnouncementId:
          typeof d.chatAnnouncementId === 'string'
            ? d.chatAnnouncementId
            : undefined,
        chatAnnouncementText:
          typeof d.chatAnnouncementText === 'string'
            ? d.chatAnnouncementText
            : undefined,
        chatAnnouncementAt:
          typeof d.chatAnnouncementAt === 'number'
            ? d.chatAnnouncementAt
            : undefined,
        chatAnnouncementBy:
          typeof d.chatAnnouncementBy === 'string' && !isEmailLikeLabel(d.chatAnnouncementBy)
            ? d.chatAnnouncementBy
            : undefined,
        chatAnnouncementByVerified:
          typeof d.chatAnnouncementByVerified === 'boolean'
            ? d.chatAnnouncementByVerified
            : undefined,
        chatAnnouncementByBadgeLabel:
          typeof d.chatAnnouncementByBadgeLabel === 'string'
            ? d.chatAnnouncementByBadgeLabel
            : undefined,
        adminAbuseEnabled: d.adminAbuseEnabled === true,
        adminAbuseEventId:
          typeof d.adminAbuseEventId === 'string'
            ? d.adminAbuseEventId
            : undefined,
        adminAbuseStartedAtMs:
          typeof d.adminAbuseStartedAtMs === 'number'
            ? d.adminAbuseStartedAtMs
            : undefined,
        adminAbuseUntilMs:
          typeof d.adminAbuseUntilMs === 'number'
            ? d.adminAbuseUntilMs
            : undefined,
        adminAbuseNote:
          typeof d.adminAbuseNote === 'string'
            ? d.adminAbuseNote
            : undefined,
        updatedBy: String(d.updatedBy ?? ''),
        updatedAt:
          updatedAtRaw && typeof updatedAtRaw.toMillis === 'function'
            ? updatedAtRaw.toMillis()
            : undefined,
      });
    },
    (err) => {
      console.error('Config subscription error:', err);
      onConfig(null);
    }
  );
}

export interface ServerWorkspaceState {
  workspaceConfig: WorkspaceConfig | null;
  defaultLimits: DefaultUsageLimits | null;
  ownerLimits: OwnerUsageLimits | null;
  myCustomLimit: UserCustomLimit | null;
  bonusChatLimit?: number;
  myUserAccess: UserAccessControl | null;
  myAdminGift: AdminGift | null;
  isOwner: boolean;
  isGiftedAdmin: boolean;
  hasAdminPass?: boolean;
  adminPassExpiresAtMs?: number | null;
  allFeaturesUnlocked?: boolean;
  featureUnlockConfigured?: boolean;
  adminPassCostTokens?: number;
  revoked: boolean;
  verifiedBadge: VerifiedBadgeRecord | null;
}

export async function fetchServerWorkspaceState(): Promise<ServerWorkspaceState | null> {
  try {
    const headers = await buildSparkApiHeaders();
    const res = await fetch('/api/workspace/state', { headers });
    if (!res.ok) return null;
    return (await res.json()) as ServerWorkspaceState;
  } catch {
    return null;
  }
}

function isEmailLikeLabel(value: string | undefined | null): boolean {
  const s = typeof value === 'string' ? value.trim() : '';
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
}

function sanitizeSenderDisplayName(value: string | undefined | null, fallback = 'Owner'): string {
  const s = typeof value === 'string' ? value.trim() : '';
  if (!s || isEmailLikeLabel(s)) return fallback;
  return s.slice(0, 80);
}

export async function saveWorkspaceConfig(params: {
  maintenanceMode: boolean;
  allowNewSignups: boolean;
  announcementBanner: string;
  ownerEmail: string;
}): Promise<void> {
  const cleanBanner = params.announcementBanner.trim().slice(0, 240);
  const bearer = await getPrimaryAuthBearerToken();
  if (!bearer) {
    throw new Error('Admin sign-in required to save workspace settings.');
  }

  const res = await fetch('/api/admin/workspace-config', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${bearer}`,
    },
    body: JSON.stringify({
      maintenanceMode: Boolean(params.maintenanceMode),
      allowNewSignups: Boolean(params.allowNewSignups),
      announcementBanner: cleanBanner,
    }),
  });
  if (!res.ok) {
    const errData = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errData.error || 'Failed to update workspace settings.');
  }

  if (auth.currentUser && !localSessionToken && !isRevokedAdminUser(auth.currentUser)) {
    const cleanActorName = sanitizeSenderDisplayName(
      params.ownerEmail || auth.currentUser.displayName,
      isRealOwnerUid(auth.currentUser.uid) ? 'Sm5nix' : 'Admin'
    );
    const ref = doc(db, 'config', 'app');
    const snap = await getDoc(ref).catch(() => null);
    if (snap?.exists()) {
      await updateDoc(ref, {
        maintenanceMode: Boolean(params.maintenanceMode),
        allowNewSignups: Boolean(params.allowNewSignups),
        announcementBanner: cleanBanner,
        announcementBannerBy: cleanActorName,
        announcementBannerByVerified: true,
        announcementBannerByBadgeLabel: 'Verified Owner',
        updatedBy: cleanActorName,
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
    }
  }
}

export interface AdminUserRecord {
  uid: string;
  displayName: string;
  username?: string;
  provider: AuthProviderType;
  createdAtMs: number;
  verifiedBadge?: { label: string; grantedAt?: number } | null;
  tokensBalance?: number;
  pointsBalance?: number;
}

export interface AdminAppRecord {
  id: string;
  ownerId: string;
  title: string;
  prompt: string;
  description: string;
  code: string;
  updatedAt: number;
}

export interface AdminThreadMessagePreview {
  id: string;
  role: 'user' | 'model';
  text: string;
  createdAt: number;
  isAnnouncement?: boolean;
  announcementSenderName?: string;
  announcementSenderVerified?: boolean;
  announcementSenderBadgeLabel?: string;
}

export interface AdminThreadRecord {
  id: string;
  ownerId: string;
  title: string;
  messageCount: number;
  messagesPreview: AdminThreadMessagePreview[];
  updatedAt: number;
}

export interface AdminTaskRecord {
  id: string;
  ownerId: string;
  title: string;
  priority: TaskPriority;
  category: string;
  completed: boolean;
  createdAt: number;
}

export interface AdminDashboardData {
  users: AdminUserRecord[];
  apps: AdminAppRecord[];
  threads: AdminThreadRecord[];
  tasks: AdminTaskRecord[];
  announcements: OwnerAnnouncement[];
  gifts: AdminGift[];
  mediaTokens: MediaAccessToken[];
  redeemCodes: RedeemTokenCode[];
  verifiedBadgesByUid: Record<string, VerifiedBadgeRecord>;
  sentMails: UserMailMessage[];
  userLimits: UserCustomLimit[];
  userAccessControls: Record<string, UserAccessControl>;
  abuseWalletsByUid: Record<string, AbuseTokenWallet>;
  todayUsageByUid: Record<string, UserDailyUsage>;
  totalTasks: number;
  completedTasks: number;
}

export function subscribeMyAdminGift(
  uid: string,
  onGift: (gift: AdminGift | null) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'adminGifts', uid),
    (snap) => {
      if (!snap.exists()) {
        onGift(null);
        return;
      }
      const d = snap.data() as Record<string, unknown>;
      onGift({
        recipientUid: String(d.recipientUid ?? uid),
        recipientName: String(d.recipientName ?? 'Spark User'),
        recipientUsername:
          typeof d.recipientUsername === 'string' ? d.recipientUsername : undefined,
        giftedBy: String(d.giftedBy ?? ''),
        canGift: false,
        note: typeof d.note === 'string' ? d.note : undefined,
        clientCreatedAt:
          typeof d.clientCreatedAt === 'number' ? d.clientCreatedAt : Date.now(),
      });
    },
    () => {
      onGift(null);
    }
  );
}

export async function giftAdminAccessToUser(params: {
  identifier: string;
  ownerEmail: string;
  ownerUid: string;
  note?: string;
}): Promise<AdminGift> {
  const raw = params.identifier.trim();
  if (!raw) {
    throw new Error('Enter a Spark @username or User ID to gift Admin Panel access.');
  }

  const bearer = await getPrimaryAuthBearerToken();
  if (!bearer) {
    throw new Error('Only Quora (Owner) can gift Admin Panel access.');
  }

  const res = await fetch('/api/admin/gifts', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${bearer}`,
    },
    body: JSON.stringify({
      identifier: raw,
      note: (params.note ?? '').trim().slice(0, 160),
    }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    gift?: AdminGift;
    error?: string;
  };
  if (!res.ok || !data.gift) {
    throw new Error(data.error || 'Unable to gift Admin Panel access.');
  }
  return data.gift;
}

export async function revokeAdminGift(recipientUid: string): Promise<void> {
  const bearer = await getPrimaryAuthBearerToken();
  if (!bearer) {
    throw new Error('Only Quora (Owner) can revoke Admin Panel access.');
  }
  const res = await fetch(`/api/admin/gifts/${encodeURIComponent(recipientUid)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${bearer}` },
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || 'Unable to revoke admin gift.');
  }
  if (auth.currentUser && !localSessionToken && !isRevokedAdminUser(auth.currentUser)) {
    await deleteDoc(doc(db, 'adminGifts', recipientUid)).catch(() => undefined);
  }
}

async function hasCurrentFirestoreAdminAccess(): Promise<boolean> {
  if (localSessionToken || !auth.currentUser || isRevokedAdminUser(auth.currentUser)) {
    return false;
  }
  const uid = auth.currentUser.uid;
  try {
    const [adminSnap, giftSnap] = await Promise.all([
      getDoc(doc(db, 'admins', uid)).catch(() => null),
      getDoc(doc(db, 'adminGifts', uid)).catch(() => null),
    ]);
    return Boolean(
      (adminSnap?.exists() && auth.currentUser.emailVerified) ||
        giftSnap?.exists()
    );
  } catch {
    return false;
  }
}

export async function fetchAdminDashboardData(
  isPrimaryOwner = false
): Promise<AdminDashboardData> {
  const bearer = await getPrimaryAuthBearerToken();
  if (!bearer) {
    throw new Error('Admin sign-in required.');
  }

  const serverRes = await fetch('/api/admin/dashboard', {
    headers: { Authorization: `Bearer ${bearer}` },
  });
  if (!serverRes.ok) {
    const errBody = (await serverRes.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || 'Unable to load admin records.');
  }
  const serverData = (await serverRes.json()) as AdminDashboardData;

  if (localSessionToken || !auth.currentUser || isRevokedAdminUser(auth.currentUser)) {
    return serverData;
  }

  const hasFirestoreAdmin = await hasCurrentFirestoreAdminAccess();
  if (!hasFirestoreAdmin) {
    return serverData;
  }

  const users: AdminUserRecord[] = [...(serverData.users ?? [])];
  const apps: AdminAppRecord[] = [];
  const threads: AdminThreadRecord[] = [];
  const tasks: AdminTaskRecord[] = [];
  let totalTasks = 0;
  let completedTasks = 0;

  try {
    const usersSnap = await getDocs(query(collection(db, 'users'), limit(150)));
    for (const d of usersSnap.docs) {
      const data = d.data() as Record<string, unknown>;
      const uid = String(data.uid ?? d.id);
      if (users.some((u) => u.uid === uid)) continue;
      const ts = data.createdAt as { toMillis?: () => number } | undefined;
      users.push({
        uid,
        displayName: String(data.displayName ?? 'Spark User'),
        username:
          typeof data.username === 'string'
            ? isRevokedAdminUid(uid) && data.username === 'owner'
              ? 'chandra_thapa'
              : data.username
            : undefined,
        provider: (data.provider as AuthProviderType) ?? 'password',
        createdAtMs:
          ts && typeof ts.toMillis === 'function' ? ts.toMillis() : Date.now(),
      });
    }
    users.sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch {
    // keep server user records
  }


  try {
    const appsSnap = await getDocs(query(collectionGroup(db, 'apps'), limit(150)));
    for (const d of appsSnap.docs) {
      const data = d.data() as Record<string, unknown>;
      apps.push({
        id: String(data.id ?? d.id),
        ownerId: String(data.ownerId ?? ''),
        title: String(data.title ?? 'Untitled App'),
        prompt: String(data.prompt ?? ''),
        description: String(data.description ?? ''),
        code: String(data.code ?? ''),
        updatedAt:
          typeof data.clientUpdatedAt === 'number'
            ? data.clientUpdatedAt
            : Date.now(),
      });
    }
    apps.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'apps');
  }

  try {
    const threadsSnap = await getDocs(query(collectionGroup(db, 'threads'), limit(150)));
    for (const d of threadsSnap.docs) {
      const data = d.data() as Record<string, unknown>;
      const rawMessages = Array.isArray(data.messages) ? data.messages : [];
      const messagesPreview: AdminThreadMessagePreview[] = rawMessages
        .slice(-60)
        .map((m, idx) => {
          const msgObj = (m && typeof m === 'object' ? m : {}) as Record<string, unknown>;
          return {
            id: String(msgObj.id ?? `m-${idx}`),
            role: msgObj.role === 'user' ? 'user' : 'model',
            text: String(msgObj.text ?? '').slice(0, 4000),
            createdAt:
              typeof msgObj.createdAt === 'number' ? msgObj.createdAt : Date.now(),
            isAnnouncement: Boolean(msgObj.isAnnouncement),
            announcementSenderName:
              typeof msgObj.announcementSenderName === 'string'
                ? msgObj.announcementSenderName
                : undefined,
            announcementSenderVerified:
              typeof msgObj.announcementSenderVerified === 'boolean'
                ? msgObj.announcementSenderVerified
                : undefined,
            announcementSenderBadgeLabel:
              typeof msgObj.announcementSenderBadgeLabel === 'string'
                ? msgObj.announcementSenderBadgeLabel
                : undefined,
          };
        });
      threads.push({
        id: String(data.id ?? d.id),
        ownerId: String(data.ownerId ?? ''),
        title: String(data.title ?? 'Untitled Thread'),
        messageCount: rawMessages.length,
        messagesPreview,
        updatedAt:
          typeof data.clientUpdatedAt === 'number'
            ? data.clientUpdatedAt
            : Date.now(),
      });
    }
    threads.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'threads');
  }

  try {
    const tasksSnap = await getDocs(query(collectionGroup(db, 'tasks'), limit(150)));
    totalTasks = tasksSnap.size;
    for (const d of tasksSnap.docs) {
      const data = d.data() as Record<string, unknown>;
      const done = Boolean(data.completed);
      if (done) completedTasks++;
      const pRaw = String(data.priority ?? 'medium');
      const priority: TaskPriority =
        pRaw === 'high' || pRaw === 'low' ? pRaw : 'medium';
      tasks.push({
        id: String(data.id ?? d.id),
        ownerId: String(data.ownerId ?? ''),
        title: String(data.title ?? 'Untitled Task'),
        priority,
        category: String(data.category ?? 'General'),
        completed: done,
        createdAt:
          typeof data.clientCreatedAt === 'number'
            ? data.clientCreatedAt
            : Date.now(),
      });
    }
    tasks.sort((a, b) => b.createdAt - a.createdAt);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'tasks');
  }

  const announcements: OwnerAnnouncement[] = [];
  try {
    const annSnap = await getDocs(query(collection(db, 'announcements'), limit(100)));
    for (const d of annSnap.docs) {
      const data = d.data() as Record<string, unknown>;
      announcements.push({
        id: String(data.id ?? d.id),
        message: String(data.message ?? ''),
        sentBy: typeof data.sentBy === 'string' ? data.sentBy : undefined,
        sentByVerified:
          typeof data.sentByVerified === 'boolean'
            ? data.sentByVerified
            : undefined,
        sentByBadgeLabel:
          typeof data.sentByBadgeLabel === 'string'
            ? data.sentByBadgeLabel
            : undefined,
        clientCreatedAt:
          typeof data.clientCreatedAt === 'number'
            ? data.clientCreatedAt
            : Date.now(),
      });
    }
    announcements.sort((a, b) => b.clientCreatedAt - a.clientCreatedAt);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'announcements');
  }

  const gifts: AdminGift[] = [];
  if (isPrimaryOwner) {
    try {
      const giftsSnap = await getDocs(query(collection(db, 'adminGifts'), limit(150)));
      for (const d of giftsSnap.docs) {
        const data = d.data() as Record<string, unknown>;
        gifts.push({
          recipientUid: String(data.recipientUid ?? d.id),
          recipientName: String(data.recipientName ?? 'Spark User'),
          recipientUsername:
            typeof data.recipientUsername === 'string'
              ? data.recipientUsername
              : undefined,
          giftedBy: String(data.giftedBy ?? ''),
          canGift: false,
          note: typeof data.note === 'string' ? data.note : undefined,
          clientCreatedAt:
            typeof data.clientCreatedAt === 'number'
              ? data.clientCreatedAt
              : Date.now(),
        });
      }
      gifts.sort((a, b) => b.clientCreatedAt - a.clientCreatedAt);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'adminGifts');
    }
  }

  const userLimits: UserCustomLimit[] = [];
  try {
    const limitsSnap = await getDocs(query(collection(db, 'userLimits'), limit(150)));
    for (const d of limitsSnap.docs) {
      const data = d.data() as Record<string, unknown>;
      userLimits.push({
        uid: String(data.uid ?? d.id),
        unlimited: Boolean(data.unlimited),
        photoDailyLimit: sanitizeLimitNumber(Number(data.photoDailyLimit ?? 10)),
        videoDailyLimit: sanitizeLimitNumber(Number(data.videoDailyLimit ?? 3)),
        chatDailyLimit: sanitizeLimitNumber(Number(data.chatDailyLimit ?? 100)),
        note: typeof data.note === 'string' ? data.note : undefined,
        updatedBy: String(data.updatedBy ?? ''),
        clientUpdatedAt:
          typeof data.clientUpdatedAt === 'number' ? data.clientUpdatedAt : Date.now(),
      });
    }
    userLimits.sort((a, b) => b.clientUpdatedAt - a.clientUpdatedAt);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'userLimits');
  }

  const todayKey = getTodayDateKey();
  const todayUsageByUid: Record<string, UserDailyUsage> = {};
  try {
    const usageSnap = await getDocs(query(collectionGroup(db, 'usage'), limit(250)));
    for (const d of usageSnap.docs) {
      const data = d.data() as Record<string, unknown>;
      const dk = String(data.dateKey ?? d.id);
      if (dk !== todayKey) continue;
      const uid = String(data.ownerId ?? '');
      if (!uid) continue;
      todayUsageByUid[uid] = {
        dateKey: dk,
        ownerId: uid,
        photosUsed: Math.max(0, Math.round(Number(data.photosUsed ?? 0))),
        videosUsed: Math.max(0, Math.round(Number(data.videosUsed ?? 0))),
        chatsUsed: Math.max(0, Math.round(Number(data.chatsUsed ?? 0))),
      };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'usage');
  }

  const mediaTokens: MediaAccessToken[] = [];
  const redeemCodes: RedeemTokenCode[] = [];
  const verifiedBadgesByUid: Record<string, VerifiedBadgeRecord> = {};
  const sentMails: UserMailMessage[] = [];
  const userAccessControls: Record<string, UserAccessControl> = {};
  const abuseWalletsByUid: Record<string, AbuseTokenWallet> = {};

  try {
    const walletsSnap = await getDocs(query(collection(db, 'abuseTokenWallets'), limit(200)));
    for (const d of walletsSnap.docs) {
      const raw = d.data() as Record<string, unknown>;
      const walletUid = String(raw.uid ?? d.id);
      const ts = raw.updatedAt as { toMillis?: () => number } | undefined;
      abuseWalletsByUid[walletUid] = {
        uid: walletUid,
        tokensBalance: Math.max(0, Math.round(Number(raw.tokensBalance ?? 0))),
        tokensUsed: Math.max(0, Math.round(Number(raw.tokensUsed ?? 0))),
        pointsBalance: Math.max(0, Math.round(Number(raw.pointsBalance ?? 0))),
        claimedEventIds: Array.isArray(raw.claimedEventIds)
          ? raw.claimedEventIds.map((x) => String(x)).filter(Boolean)
          : [],
        updatedAt: ts && typeof ts.toMillis === 'function' ? ts.toMillis() : undefined,
      };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'abuseTokenWallets');
  }

  try {
    const badgesSnap = await getDocs(query(collection(db, 'verifiedBadges'), limit(200)));
    for (const d of badgesSnap.docs) {
      const raw = d.data() as Record<string, unknown>;
      const targetUid = String(raw.uid ?? d.id);
      verifiedBadgesByUid[targetUid] = {
        uid: targetUid,
        label: String(raw.label ?? 'Verified'),
        grantedByUid: String(raw.grantedByUid ?? ''),
        clientCreatedAt:
          typeof raw.clientCreatedAt === 'number' ? raw.clientCreatedAt : Date.now(),
      };
    }
  } catch {
    // non-fatal if empty
  }

  try {
    const mailsSnap = await getDocs(query(collection(db, 'userMails'), limit(120)));
    for (const d of mailsSnap.docs) {
      const raw = d.data() as Record<string, unknown>;
      sentMails.push({
        id: String(raw.id ?? d.id),
        recipientUid: String(raw.recipientUid ?? 'ALL'),
        recipientLabel: String(raw.recipientLabel ?? 'All Users'),
        senderName: String(raw.senderName ?? 'Spark Admin'),
        senderUid: String(raw.senderUid ?? ''),
        subject: String(raw.subject ?? ''),
        body: String(raw.body ?? ''),
        read: Boolean(raw.read),
        clientCreatedAt:
          typeof raw.clientCreatedAt === 'number' ? raw.clientCreatedAt : Date.now(),
      });
    }
    sentMails.sort((a, b) => b.clientCreatedAt - a.clientCreatedAt);
  } catch {
    // non-fatal if empty
  }

  if (isPrimaryOwner) {
    try {
      const tokensSnap = await getDocs(query(collection(db, 'mediaTokens'), limit(150)));
      for (const d of tokensSnap.docs) {
        mediaTokens.push(parseMediaAccessToken(d.id, d.data() as Record<string, unknown>));
      }
      mediaTokens.sort((a, b) => b.clientCreatedAt - a.clientCreatedAt);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'mediaTokens');
    }

    try {
      const redeemSnap = await getDocs(query(collection(db, 'redeemCodes'), limit(150)));
      for (const d of redeemSnap.docs) {
        redeemCodes.push(parseRedeemTokenCode(d.id, d.data() as Record<string, unknown>));
      }
      redeemCodes.sort((a, b) => b.clientCreatedAt - a.clientCreatedAt);
      void syncRedeemCodesToServer(redeemCodes);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'redeemCodes');
    }

    try {
      const accessSnap = await getDocs(query(collection(db, 'userAccess'), limit(200)));
      for (const d of accessSnap.docs) {
        const raw = d.data() as Record<string, unknown>;
        const targetUid = String(raw.uid ?? d.id);
        userAccessControls[targetUid] = {
          uid: targetUid,
          forceOffline: raw.forceOffline === true,
          reason: typeof raw.reason === 'string' && raw.reason ? raw.reason : undefined,
          updatedBy: String(raw.updatedBy ?? ''),
          clientUpdatedAt:
            typeof raw.clientUpdatedAt === 'number' ? raw.clientUpdatedAt : Date.now(),
        };
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'userAccess');
    }

    if (auth.currentUser) {
      try {
        const idToken = await auth.currentUser.getIdToken();
        const localRes = await fetch('/api/admin/local-users', {
          headers: { Authorization: `Bearer ${idToken}` },
        });
        if (localRes.ok) {
          const localData = (await localRes.json()) as {
            users?: AdminUserRecord[];
            userAccess?: UserAccessControl[];
          };
          for (const lu of localData.users ?? []) {
            if (!users.some((u) => u.uid === lu.uid)) {
              users.push(lu);
            }
            if (lu.verifiedBadge) {
              verifiedBadgesByUid[lu.uid] = {
                uid: lu.uid,
                label: lu.verifiedBadge.label,
                grantedByUid: auth.currentUser.uid,
                clientCreatedAt: lu.verifiedBadge.grantedAt ?? Date.now(),
              };
            }
            if (lu.tokensBalance !== undefined || lu.pointsBalance !== undefined) {
              abuseWalletsByUid[lu.uid] = {
                uid: lu.uid,
                tokensBalance: Math.max(0, Math.round(Number(lu.tokensBalance ?? 0))),
                tokensUsed: 0,
                pointsBalance: Math.max(0, Math.round(Number(lu.pointsBalance ?? 0))),
                claimedEventIds: [],
              };
            }
          }
          users.sort((a, b) => b.createdAtMs - a.createdAtMs);
          for (const acc of localData.userAccess ?? []) {
            userAccessControls[acc.uid] = acc;
          }
        }
      } catch {
        // ignore local-users sync failure
      }
    }
  }

  return {
    users,
    apps,
    threads,
    tasks,
    announcements:
      announcements.length > 0 ? announcements : (serverData.announcements ?? []),
    gifts: gifts.length > 0 ? gifts : (serverData.gifts ?? []),
    mediaTokens: mediaTokens.length > 0 ? mediaTokens : (serverData.mediaTokens ?? []),
    redeemCodes: redeemCodes.length > 0 ? redeemCodes : (serverData.redeemCodes ?? []),
    verifiedBadgesByUid: {
      ...(serverData.verifiedBadgesByUid ?? {}),
      ...verifiedBadgesByUid,
    },
    sentMails: sentMails.length > 0 ? sentMails : (serverData.sentMails ?? []),
    userLimits: userLimits.length > 0 ? userLimits : (serverData.userLimits ?? []),
    userAccessControls: {
      ...(serverData.userAccessControls ?? {}),
      ...userAccessControls,
    },
    abuseWalletsByUid: {
      ...(serverData.abuseWalletsByUid ?? {}),
      ...abuseWalletsByUid,
    },
    todayUsageByUid,
    totalTasks,
    completedTasks,
  };
}

export async function adminDeleteUserApp(
  ownerId: string,
  appId: string
): Promise<void> {
  const path = `users/${ownerId}/apps/${appId}`;
  try {
    await deleteDoc(doc(db, 'users', ownerId, 'apps', appId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function adminDeleteUserThread(
  ownerId: string,
  threadId: string
): Promise<void> {
  const path = `users/${ownerId}/threads/${threadId}`;
  try {
    await deleteDoc(doc(db, 'users', ownerId, 'threads', threadId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function adminDeleteUserTask(
  ownerId: string,
  taskId: string
): Promise<void> {
  const path = `users/${ownerId}/tasks/${taskId}`;
  try {
    await deleteDoc(doc(db, 'users', ownerId, 'tasks', taskId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function sendOwnerChatAnnouncement(params: {
  message: string;
  ownerEmail: string;
}): Promise<OwnerAnnouncement> {
  const cleanMessage = params.message.trim().slice(0, 2000);
  if (!cleanMessage) {
    throw new Error('Write an announcement message before sending.');
  }

  const bearer = await getPrimaryAuthBearerToken();
  if (!bearer) {
    throw new Error('Admin sign-in required.');
  }

  const res = await fetch('/api/admin/announcements', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${bearer}`,
    },
    body: JSON.stringify({ message: cleanMessage }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    announcement?: OwnerAnnouncement;
    error?: string;
  };
  if (!res.ok || !data.announcement) {
    throw new Error(data.error || 'Unable to send chat announcement.');
  }

  if (auth.currentUser && !localSessionToken && !isRevokedAdminUser(auth.currentUser)) {
    const id = data.announcement.id;
    const now = data.announcement.clientCreatedAt;
    const senderName = sanitizeSenderDisplayName(
      data.announcement.sentBy || params.ownerEmail || auth.currentUser.displayName,
      isRealOwnerUid(auth.currentUser.uid) ? 'Sm5nix' : 'Admin'
    );
    const senderVerified = Boolean(data.announcement.sentByVerified);
    const senderBadgeLabel = data.announcement.sentByBadgeLabel || (senderVerified ? 'Verified' : undefined);
    await setDoc(doc(db, 'announcements', id), {
      id,
      message: cleanMessage,
      sentBy: senderName,
      sentByVerified: senderVerified,
      ...(senderBadgeLabel ? { sentByBadgeLabel: senderBadgeLabel } : {}),
      clientCreatedAt: now,
      createdAt: serverTimestamp(),
    }).catch(() => undefined);
    await updateDoc(doc(db, 'config', 'app'), {
      chatAnnouncementId: id,
      chatAnnouncementText: cleanMessage,
      chatAnnouncementAt: now,
      chatAnnouncementBy: senderName,
      chatAnnouncementByVerified: senderVerified,
      ...(senderBadgeLabel ? { chatAnnouncementByBadgeLabel: senderBadgeLabel } : {}),
      updatedBy: senderName,
      updatedAt: serverTimestamp(),
    }).catch(() => undefined);
  }

  return data.announcement;
}

export async function clearActiveChatAnnouncement(ownerEmail: string): Promise<void> {
  const bearer = await getPrimaryAuthBearerToken();
  if (!bearer) {
    throw new Error('Admin sign-in required.');
  }
  const res = await fetch('/api/admin/announcements/clear', {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || 'Unable to clear active announcement.');
  }
  if (auth.currentUser && !localSessionToken && !isRevokedAdminUser(auth.currentUser)) {
    const cleanActorName = sanitizeSenderDisplayName(
      ownerEmail || auth.currentUser.displayName,
      isRealOwnerUid(auth.currentUser.uid) ? 'Sm5nix' : 'Admin'
    );
    await updateDoc(doc(db, 'config', 'app'), {
      chatAnnouncementText: '',
      chatAnnouncementBy: '',
      chatAnnouncementByVerified: false,
      updatedBy: cleanActorName,
      updatedAt: serverTimestamp(),
    }).catch(() => undefined);
  }
}

export async function deleteOwnerAnnouncement(announcementId: string): Promise<void> {
  const bearer = await getPrimaryAuthBearerToken();
  if (!bearer) {
    throw new Error('Admin sign-in required.');
  }
  const res = await fetch(`/api/admin/announcements/${encodeURIComponent(announcementId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${bearer}` },
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || 'Unable to delete announcement.');
  }
  if (auth.currentUser && !localSessionToken && !isRevokedAdminUser(auth.currentUser)) {
    await deleteDoc(doc(db, 'announcements', announcementId)).catch(() => undefined);
  }
}

// --- Global Default, Owner & Per-User Usage Limits ---

export function subscribeDefaultUsageLimits(
  onLimits: (limits: DefaultUsageLimits) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'appLimits', 'defaults'),
    (snap) => {
      if (!snap.exists()) {
        onLimits(DEFAULT_USAGE_LIMITS);
        return;
      }
      const d = snap.data() as Record<string, unknown>;
      const ts = d.updatedAt as { toMillis?: () => number } | undefined;
      onLimits({
        id: 'defaults',
        photoDailyLimit: sanitizeLimitNumber(Number(d.photoDailyLimit ?? 10)),
        videoDailyLimit: sanitizeLimitNumber(Number(d.videoDailyLimit ?? 3)),
        chatDailyLimit: sanitizeLimitNumber(Number(d.chatDailyLimit ?? 100)),
        updatedBy: String(d.updatedBy ?? ''),
        updatedAt: ts && typeof ts.toMillis === 'function' ? ts.toMillis() : undefined,
      });
    },
    () => {
      onLimits(DEFAULT_USAGE_LIMITS);
    }
  );
}

export async function saveDefaultUsageLimits(params: {
  photoDailyLimit: number;
  videoDailyLimit: number;
  chatDailyLimit: number;
  actorIdentity: string;
}): Promise<void> {
  const bearer = await getPrimaryAuthBearerToken();
  if (!bearer) {
    throw new Error('Admin sign-in required.');
  }
  const res = await fetch('/api/admin/limits', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${bearer}`,
    },
    body: JSON.stringify({
      scope: 'defaults',
      photoDailyLimit: sanitizeLimitNumber(params.photoDailyLimit),
      videoDailyLimit: sanitizeLimitNumber(params.videoDailyLimit),
      chatDailyLimit: sanitizeLimitNumber(params.chatDailyLimit),
    }),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Unable to save default limits.');
  }
}

export function subscribeOwnerUsageLimits(
  onLimits: (limits: OwnerUsageLimits) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'ownerLimits', 'owner'),
    (snap) => {
      if (!snap.exists()) {
        onLimits(DEFAULT_OWNER_USAGE_LIMITS);
        return;
      }
      const d = snap.data() as Record<string, unknown>;
      const ts = d.updatedAt as { toMillis?: () => number } | undefined;
      onLimits({
        id: 'owner',
        unlimited: d.unlimited !== false,
        photoDailyLimit: sanitizeLimitNumber(Number(d.photoDailyLimit ?? -1)),
        videoDailyLimit: sanitizeLimitNumber(Number(d.videoDailyLimit ?? -1)),
        chatDailyLimit: sanitizeLimitNumber(Number(d.chatDailyLimit ?? -1)),
        updatedBy: String(d.updatedBy ?? ''),
        updatedAt: ts && typeof ts.toMillis === 'function' ? ts.toMillis() : undefined,
      });
    },
    () => {
      onLimits(DEFAULT_OWNER_USAGE_LIMITS);
    }
  );
}

export async function saveOwnerUsageLimits(params: {
  unlimited: boolean;
  photoDailyLimit: number;
  videoDailyLimit: number;
  chatDailyLimit: number;
  actorIdentity: string;
}): Promise<void> {
  const bearer = await getPrimaryAuthBearerToken();
  if (!bearer) {
    throw new Error('Owner sign-in required.');
  }
  const res = await fetch('/api/admin/limits', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${bearer}`,
    },
    body: JSON.stringify({
      scope: 'owner',
      unlimited: Boolean(params.unlimited),
      photoDailyLimit: sanitizeLimitNumber(params.photoDailyLimit),
      videoDailyLimit: sanitizeLimitNumber(params.videoDailyLimit),
      chatDailyLimit: sanitizeLimitNumber(params.chatDailyLimit),
    }),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Unable to save owner limits.');
  }
}

export function subscribeMyUserCustomLimit(
  uid: string,
  onLimit: (limit: UserCustomLimit | null) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'userLimits', uid),
    (snap) => {
      if (!snap.exists()) {
        onLimit(null);
        return;
      }
      const d = snap.data() as Record<string, unknown>;
      onLimit({
        uid: String(d.uid ?? uid),
        unlimited: Boolean(d.unlimited),
        photoDailyLimit: sanitizeLimitNumber(Number(d.photoDailyLimit ?? 10)),
        videoDailyLimit: sanitizeLimitNumber(Number(d.videoDailyLimit ?? 3)),
        chatDailyLimit: sanitizeLimitNumber(Number(d.chatDailyLimit ?? 100)),
        note: typeof d.note === 'string' ? d.note : undefined,
        updatedBy: String(d.updatedBy ?? ''),
        clientUpdatedAt:
          typeof d.clientUpdatedAt === 'number' ? d.clientUpdatedAt : Date.now(),
      });
    },
    () => {
      onLimit(null);
    }
  );
}

export async function saveUserCustomLimit(params: {
  targetIdentifier: string;
  unlimited: boolean;
  photoDailyLimit: number;
  videoDailyLimit: number;
  chatDailyLimit: number;
  note?: string;
  actorIdentity: string;
}): Promise<UserCustomLimit> {
  const raw = params.targetIdentifier.trim();
  if (!raw) {
    throw new Error('Select a user or enter their @username or User ID.');
  }
  const bearer = await getPrimaryAuthBearerToken();
  if (!bearer) {
    throw new Error('Admin sign-in required.');
  }
  const res = await fetch('/api/admin/limits', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${bearer}`,
    },
    body: JSON.stringify({
      scope: 'user',
      targetIdentifier: raw,
      unlimited: Boolean(params.unlimited),
      photoDailyLimit: sanitizeLimitNumber(params.photoDailyLimit),
      videoDailyLimit: sanitizeLimitNumber(params.videoDailyLimit),
      chatDailyLimit: sanitizeLimitNumber(params.chatDailyLimit),
      note: (params.note ?? '').trim().slice(0, 160),
    }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    userLimit?: UserCustomLimit;
    error?: string;
  };
  if (!res.ok || !data.userLimit) {
    throw new Error(data.error || 'Unable to save custom user limit.');
  }
  return data.userLimit;
}

export async function deleteUserCustomLimit(targetUid: string): Promise<void> {
  const bearer = await getPrimaryAuthBearerToken();
  if (!bearer) {
    throw new Error('Admin sign-in required.');
  }
  const res = await fetch(`/api/admin/limits/${encodeURIComponent(targetUid)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${bearer}` },
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Unable to remove custom limit.');
  }
  if (auth.currentUser && !localSessionToken && !isRevokedAdminUser(auth.currentUser)) {
    await deleteDoc(doc(db, 'userLimits', targetUid)).catch(() => undefined);
  }
}

export function subscribeMyDailyUsage(
  uid: string,
  dateKey: string,
  onUsage: (usage: UserDailyUsage) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'users', uid, 'usage', dateKey),
    (snap) => {
      if (!snap.exists()) {
        onUsage({ dateKey, ownerId: uid, photosUsed: 0, videosUsed: 0, chatsUsed: 0 });
        return;
      }
      const d = snap.data() as Record<string, unknown>;
      onUsage({
        dateKey,
        ownerId: uid,
        photosUsed: Math.max(0, Math.round(Number(d.photosUsed ?? 0))),
        videosUsed: Math.max(0, Math.round(Number(d.videosUsed ?? 0))),
        chatsUsed: Math.max(0, Math.round(Number(d.chatsUsed ?? 0))),
      });
    },
    () => {
      onUsage({ dateKey, ownerId: uid, photosUsed: 0, videosUsed: 0, chatsUsed: 0 });
    }
  );
}

export async function incrementUserDailyUsage(
  uid: string,
  field: 'photosUsed' | 'videosUsed' | 'chatsUsed',
  dateKey = getTodayDateKey()
): Promise<UserDailyUsage> {
  const path = `users/${uid}/usage/${dateKey}`;
  const ref = doc(db, 'users', uid, 'usage', dateKey);

  let snap;
  try {
    snap = await getDoc(ref);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }

  if (snap.exists()) {
    const d = snap.data() as Record<string, unknown>;
    const current: UserDailyUsage = {
      dateKey,
      ownerId: uid,
      photosUsed: Math.max(0, Math.round(Number(d.photosUsed ?? 0))),
      videosUsed: Math.max(0, Math.round(Number(d.videosUsed ?? 0))),
      chatsUsed: Math.max(0, Math.round(Number(d.chatsUsed ?? 0))),
    };
    const next: UserDailyUsage = {
      ...current,
      [field]: Math.min(100000, current[field] + 1),
    };
    try {
      await updateDoc(ref, {
        photosUsed: next.photosUsed,
        videosUsed: next.videosUsed,
        chatsUsed: next.chatsUsed,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
    return next;
  }

  const fresh: UserDailyUsage = {
    dateKey,
    ownerId: uid,
    photosUsed: field === 'photosUsed' ? 1 : 0,
    videosUsed: field === 'videosUsed' ? 1 : 0,
    chatsUsed: field === 'chatsUsed' ? 1 : 0,
  };
  try {
    await setDoc(ref, {
      ...fresh,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
  return fresh;
}

export async function resetUserDailyUsage(
  targetUid: string,
  dateKey = getTodayDateKey()
): Promise<UserDailyUsage> {
  const path = `users/${targetUid}/usage/${dateKey}`;
  const ref = doc(db, 'users', targetUid, 'usage', dateKey);
  const resetObj: UserDailyUsage = {
    dateKey,
    ownerId: targetUid,
    photosUsed: 0,
    videosUsed: 0,
    chatsUsed: 0,
  };

  await resetServerUserChatWindow(targetUid);
  if (
    targetUid.startsWith('local_') ||
    !auth.currentUser ||
    isRevokedAdminUser(auth.currentUser) ||
    !(await hasCurrentFirestoreAdminAccess())
  ) {
    return resetObj;
  }

  let snap;
  try {
    snap = await getDoc(ref);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }

  if (snap.exists()) {
    try {
      await updateDoc(ref, {
        photosUsed: 0,
        videosUsed: 0,
        chatsUsed: 0,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  } else {
    try {
      await setDoc(ref, {
        ...resetObj,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  }
  return resetObj;
}

// --- Owner-Only AI Media Access Tokens ---

export const MEDIA_TOKEN_CODE_REGEX = /^[A-Z0-9_-]{4,40}$/;

export function normalizeMediaTokenCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '-').slice(0, 40);
}

export function isValidMediaTokenCodeFormat(raw: string): boolean {
  return MEDIA_TOKEN_CODE_REGEX.test(normalizeMediaTokenCode(raw));
}

export function generateMediaTokenCode(prefix = 'SPK'): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(8);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const chunk = (start: number, len: number) =>
    Array.from(bytes.slice(start, start + len))
      .map((b) => alphabet[b % alphabet.length])
      .join('');
  const cleanPrefix = prefix
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6) || 'SPK';
  return `${cleanPrefix}-${chunk(0, 4)}-${chunk(4, 4)}`;
}

function parseMediaAccessToken(id: string, d: Record<string, unknown>): MediaAccessToken {
  return {
    id: String(d.id ?? id),
    label: String(d.label ?? 'AI Media Pass'),
    active: d.active !== false,
    assignedUid: typeof d.assignedUid === 'string' ? d.assignedUid : '',
    assignedUsername:
      typeof d.assignedUsername === 'string' && d.assignedUsername
        ? d.assignedUsername
        : undefined,
    photoAllowance: sanitizeLimitNumber(Number(d.photoAllowance ?? 0)),
    videoAllowance: sanitizeLimitNumber(Number(d.videoAllowance ?? 0)),
    photosUsed: Math.max(0, Math.min(100000, Math.round(Number(d.photosUsed ?? 0)))),
    videosUsed: Math.max(0, Math.min(100000, Math.round(Number(d.videosUsed ?? 0)))),
    maxRedemptions: Math.max(1, Math.min(50, Math.round(Number(d.maxRedemptions ?? 1)))),
    redemptionsCount: Math.max(0, Math.min(50, Math.round(Number(d.redemptionsCount ?? 0)))),
    redeemedByUids: Array.isArray(d.redeemedByUids)
      ? d.redeemedByUids.filter((u): u is string => typeof u === 'string').slice(0, 50)
      : [],
    note: typeof d.note === 'string' && d.note ? d.note : undefined,
    expiresAtMs: Math.max(0, Math.round(Number(d.expiresAtMs ?? 0))),
    createdBy: String(d.createdBy ?? OWNER_EMAIL),
    clientCreatedAt:
      typeof d.clientCreatedAt === 'number' ? d.clientCreatedAt : Date.now(),
    clientUpdatedAt:
      typeof d.clientUpdatedAt === 'number' ? d.clientUpdatedAt : Date.now(),
  };
}

export async function createMediaAccessToken(params: {
  code?: string;
  label: string;
  targetIdentifier?: string;
  photoAllowance: number;
  videoAllowance: number;
  maxRedemptions: number;
  expiresAtMs?: number;
  note?: string;
  ownerEmail: string;
}): Promise<MediaAccessToken> {
  const bearer = await getPrimaryAuthBearerToken();
  if (!bearer) {
    throw new Error('Owner verification required.');
  }

  const res = await fetch('/api/admin/media-tokens', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${bearer}`,
    },
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => ({}))) as {
    token?: MediaAccessToken;
    error?: string;
  };
  if (!res.ok || !data.token) {
    throw new Error(data.error || 'Unable to create AI Media Access Token.');
  }
  return data.token;
}

export async function updateMediaAccessToken(
  tokenId: string,
  updates: {
    label?: string;
    active?: boolean;
    photoAllowance?: number;
    videoAllowance?: number;
    photosUsed?: number;
    videosUsed?: number;
    maxRedemptions?: number;
    expiresAtMs?: number;
    note?: string;
  }
): Promise<MediaAccessToken> {
  const cleanId = normalizeMediaTokenCode(tokenId);
  const bearer = await getPrimaryAuthBearerToken();
  if (!bearer) {
    throw new Error('Owner verification required.');
  }

  const res = await fetch(`/api/admin/media-tokens/${encodeURIComponent(cleanId)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${bearer}`,
    },
    body: JSON.stringify(updates),
  });
  const data = (await res.json().catch(() => ({}))) as {
    token?: MediaAccessToken;
    error?: string;
  };
  if (!res.ok || !data.token) {
    throw new Error(data.error || 'Unable to update access token.');
  }
  return data.token;
}

export async function deleteMediaAccessToken(tokenId: string): Promise<void> {
  const cleanId = normalizeMediaTokenCode(tokenId);
  const bearer = await getPrimaryAuthBearerToken();
  if (!bearer) {
    throw new Error('Owner verification required.');
  }

  const res = await fetch(`/api/admin/media-tokens/${encodeURIComponent(cleanId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${bearer}` },
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || 'Unable to delete access token.');
  }
  if (auth.currentUser && !localSessionToken && !isRevokedAdminUser(auth.currentUser)) {
    await deleteDoc(doc(db, 'mediaTokens', cleanId)).catch(() => undefined);
  }
}

export function subscribeMediaToken(
  tokenId: string,
  onToken: (token: MediaAccessToken | null) => void
): Unsubscribe {
  const cleanId = normalizeMediaTokenCode(tokenId);
  if (!MEDIA_TOKEN_CODE_REGEX.test(cleanId)) {
    onToken(null);
    return () => {};
  }
  return onSnapshot(
    doc(db, 'mediaTokens', cleanId),
    (snap) => {
      if (!snap.exists()) {
        onToken(null);
        return;
      }
      onToken(parseMediaAccessToken(cleanId, snap.data() as Record<string, unknown>));
    },
    () => {
      onToken(null);
    }
  );
}

export async function verifyAndRedeemMediaToken(params: {
  code: string;
  uid?: string | null;
  kind?: 'image' | 'video';
  idToken?: string | null;
}): Promise<MediaAccessToken> {
  const cleanCode = normalizeMediaTokenCode(params.code);
  if (!MEDIA_TOKEN_CODE_REGEX.test(cleanCode)) {
    throw new Error('Enter a valid Owner access code (e.g. SPK-XXXX-XXXX).');
  }

  const snap =
    auth.currentUser && !localSessionToken
      ? await getDoc(doc(db, 'mediaTokens', cleanCode)).catch(() => null)
      : null;

  if (!snap?.exists()) {
    const headers = await buildSparkApiHeaders();
    const res = await fetch('/api/media/tokens/verify', {
      method: 'POST',
      headers: {
        ...headers,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ code: cleanCode, kind: params.kind || 'any' }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      token?: {
        id: string;
        label: string;
        active: boolean;
        photoAllowance: number;
        videoAllowance: number;
        photosUsed: number;
        videosUsed: number;
        expiresAtMs: number;
      };
    };
    if (!res.ok || !data.token) {
      throw new Error(data.error || 'That AI media access code was not found.');
    }
    return {
      id: data.token.id,
      label: data.token.label,
      active: data.token.active,
      assignedUid: '',
      photoAllowance: data.token.photoAllowance,
      videoAllowance: data.token.videoAllowance,
      photosUsed: data.token.photosUsed,
      videosUsed: data.token.videosUsed,
      maxRedemptions: 1,
      redemptionsCount: 0,
      redeemedByUids: [],
      expiresAtMs: data.token.expiresAtMs,
      createdBy: OWNER_DISPLAY_NAME,
      clientCreatedAt: Date.now(),
      clientUpdatedAt: Date.now(),
    };
  }

  let token = parseMediaAccessToken(cleanCode, snap.data() as Record<string, unknown>);

  if (!token.active) {
    throw new Error('This access code has been paused by the owner.');
  }
  // Given tokens remain valid until their photo/video allowance is used up or paused/removed by an owner.
  if (token.assignedUid) {
    if (!params.uid || token.assignedUid !== params.uid) {
      throw new Error('Sign in with the Spark account this token was assigned to.');
    }
  }

  if (params.uid) {
    if (!token.redeemedByUids.includes(params.uid)) {
      if (token.redemptionsCount >= token.maxRedemptions) {
        throw new Error('This access code has already reached its maximum user limit.');
      }
      const nextUids = [...token.redeemedByUids, params.uid];
      const nextCount = token.redemptionsCount + 1;
      const now = Date.now();
      await updateDoc(doc(db, 'mediaTokens', cleanCode), {
        redeemedByUids: nextUids,
        redemptionsCount: nextCount,
        clientUpdatedAt: now,
        updatedAt: serverTimestamp(),
      });
      token = {
        ...token,
        redeemedByUids: nextUids,
        redemptionsCount: nextCount,
        clientUpdatedAt: now,
      };
    }
  } else {
    // Verify server-side guest credits as well so guest usage count is accurate
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (params.idToken) headers.Authorization = `Bearer ${params.idToken}`;
    const res = await fetch('/api/media/tokens/verify', {
      method: 'POST',
      headers,
      body: JSON.stringify({ code: cleanCode, kind: params.kind || 'any' }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      error?: string;
      token?: { photosUsed?: number; videosUsed?: number };
    };
    if (!res.ok) {
      throw new Error(data.error || 'Unable to verify this access code.');
    }
    if (data.token) {
      token = {
        ...token,
        photosUsed:
          typeof data.token.photosUsed === 'number' ? data.token.photosUsed : token.photosUsed,
        videosUsed:
          typeof data.token.videosUsed === 'number' ? data.token.videosUsed : token.videosUsed,
      };
    }
  }

  if (params.kind === 'image') {
    if (token.photoAllowance === 0) {
      throw new Error('This token does not include AI Photo generation.');
    }
    if (token.photoAllowance > 0 && token.photosUsed >= token.photoAllowance) {
      throw new Error(`All ${token.photoAllowance} AI Photo credits on this token are used up.`);
    }
  }
  if (params.kind === 'video') {
    if (token.videoAllowance === 0) {
      throw new Error('This token does not include AI Video generation.');
    }
    if (token.videoAllowance > 0 && token.videosUsed >= token.videoAllowance) {
      throw new Error(`All ${token.videoAllowance} AI Video credits on this token are used up.`);
    }
  }

  return token;
}

export async function consumeMediaTokenCredit(
  code: string,
  kind: 'image' | 'video',
  uid: string
): Promise<MediaAccessToken | null> {
  const cleanCode = normalizeMediaTokenCode(code);
  if (!uid || !MEDIA_TOKEN_CODE_REGEX.test(cleanCode)) return null;

  const ref = doc(db, 'mediaTokens', cleanCode);
  const snap = await getDoc(ref).catch(() => null);
  if (!snap?.exists()) return null;

  const token = parseMediaAccessToken(cleanCode, snap.data() as Record<string, unknown>);
  if (!token.active) return token;
  if (token.assignedUid && token.assignedUid !== uid) return token;

  // Ensure UID is redeemed before consuming if unassigned
  let working = token;
  if (!working.redeemedByUids.includes(uid) && working.redemptionsCount < working.maxRedemptions) {
    const nextUids = [...working.redeemedByUids, uid];
    const nextCount = working.redemptionsCount + 1;
    const now = Date.now();
    await updateDoc(ref, {
      redeemedByUids: nextUids,
      redemptionsCount: nextCount,
      clientUpdatedAt: now,
      updatedAt: serverTimestamp(),
    });
    working = {
      ...working,
      redeemedByUids: nextUids,
      redemptionsCount: nextCount,
      clientUpdatedAt: now,
    };
  }

  const now = Date.now();
  if (kind === 'image') {
    if (working.photoAllowance !== -1 && working.photosUsed >= working.photoAllowance) {
      return working;
    }
    const nextPhotosUsed = working.photosUsed + 1;
    await updateDoc(ref, {
      photosUsed: nextPhotosUsed,
      clientUpdatedAt: now,
      updatedAt: serverTimestamp(),
    });
    return { ...working, photosUsed: nextPhotosUsed, clientUpdatedAt: now };
  }

  if (working.videoAllowance !== -1 && working.videosUsed >= working.videoAllowance) {
    return working;
  }
  const nextVideosUsed = working.videosUsed + 1;
  await updateDoc(ref, {
    videosUsed: nextVideosUsed,
    clientUpdatedAt: now,
    updatedAt: serverTimestamp(),
  });
  return { ...working, videosUsed: nextVideosUsed, clientUpdatedAt: now };
}

// --- Session Identity & API Header Helpers ---

const STORAGE_SPARK_SESSION_KEY = 'spark_session_id_v1';

export function getOrCreateSparkSessionId(): string {
  try {
    const existing = (localStorage.getItem(STORAGE_SPARK_SESSION_KEY) || '').trim();
    if (/^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
      return existing;
    }
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/[^a-zA-Z0-9_-]/g, '')
        : `spk${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(STORAGE_SPARK_SESSION_KEY, generated);
    return generated;
  } catch {
    return `spk${Date.now().toString(36)}`;
  }
}

export async function buildSparkApiHeaders(
  explicitMediaToken?: string
): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'x-spark-session-id': getOrCreateSparkSessionId(),
  };
  if (localSessionToken) {
    headers.Authorization = `Bearer ${localSessionToken}`;
  } else if (auth.currentUser) {
    try {
      const idToken = await auth.currentUser.getIdToken();
      if (idToken) {
        headers.Authorization = `Bearer ${idToken}`;
      }
    } catch {
      // ignore token error
    }
  }
  const cleanCode = explicitMediaToken
    ? normalizeMediaTokenCode(explicitMediaToken)
    : '';
  if (cleanCode) {
    headers['x-spark-media-token'] = cleanCode;
  }
  return headers;
}

// --- Owner Force-Offline User Access Control ---

export function subscribeMyUserAccess(
  uid: string,
  onAccess: (access: UserAccessControl | null) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'userAccess', uid),
    (snap) => {
      if (!snap.exists()) {
        onAccess(null);
        return;
      }
      const d = snap.data() as Record<string, unknown>;
      onAccess({
        uid: String(d.uid ?? uid),
        forceOffline: d.forceOffline === true,
        reason: typeof d.reason === 'string' && d.reason ? d.reason : undefined,
        updatedBy: String(d.updatedBy ?? ''),
        clientUpdatedAt:
          typeof d.clientUpdatedAt === 'number' ? d.clientUpdatedAt : Date.now(),
      });
    },
    () => {
      onAccess(null);
    }
  );
}

export async function setUserOfflineStatus(params: {
  targetUid: string;
  forceOffline: boolean;
  reason?: string;
  updatedBy: string;
}): Promise<UserAccessControl> {
  const targetUid = params.targetUid.trim();
  if (!targetUid) {
    throw new Error('Target user ID is required.');
  }

  const bearer = await getPrimaryAuthBearerToken();
  if (!bearer) {
    throw new Error('Verified owner sign-in required.');
  }

  const res = await fetch('/api/admin/local-user-access', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${bearer}`,
    },
    body: JSON.stringify({
      uid: targetUid,
      forceOffline: Boolean(params.forceOffline),
      reason: (params.reason ?? '').trim().slice(0, 200),
    }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    access?: UserAccessControl;
    error?: string;
  };
  if (!res.ok || !data.access) {
    throw new Error(data.error || 'Unable to update user offline status.');
  }

  if (
    !targetUid.startsWith('local_') &&
    auth.currentUser &&
    !localSessionToken &&
    !isRevokedAdminUser(auth.currentUser)
  ) {
    const ref = doc(db, 'userAccess', targetUid);
    const snap = await getDoc(ref).catch(() => null);
    if (snap?.exists()) {
      await updateDoc(ref, {
        forceOffline: Boolean(params.forceOffline),
        reason: (params.reason ?? '').trim().slice(0, 200),
        updatedBy: params.updatedBy.trim().slice(0, 254),
        clientUpdatedAt: data.access.clientUpdatedAt,
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
    }
  }

  return data.access;
}

// --- Admin Abuse Event (Scheduled Saturday 5–6 PM PT + Manual Admin Toggle) & 50-Token Wallets ---

export function getSaturdayPtWindowInfo(nowMs = Date.now()): {
  isSaturdayWindow: boolean;
  isSaturdayPreCountdown: boolean;
  isSaturdayZeroHold: boolean;
  isSaturdayNearLaunch: boolean;
  saturdayCountdownRemainingMs: number;
  eventId: string;
} {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Los_Angeles',
      weekday: 'short',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(new Date(nowMs));
    const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    const isSaturday = map.weekday === 'Sat';
    const hourNum = Number(map.hour ?? -1) % 24;
    const minuteNum = Number(map.minute ?? -1);
    const secondNum = Number(map.second ?? -1);
    const isSatZeroHold = isSaturday && hourNum === 17 && minuteNum === 0 && secondNum === 0;
    const isSatWindow = isSaturday && hourNum === 17 && !isSatZeroHold;
    const isSatPre = isSaturday && hourNum === 16 && minuteNum === 59 && secondNum >= 55;
    const isSatNear = isSaturday && hourNum === 16 && minuteNum === 59 && secondNum >= 45;
    const subSecondMs = ((nowMs % 1000) + 1000) % 1000;
    const satCountdownMs = isSatPre
      ? Math.max(0, Math.min(5000, (60 - secondNum) * 1000 - subSecondMs))
      : 0;
    const dateSlug = `${map.year ?? '0000'}-${map.month ?? '00'}-${map.day ?? '00'}`;
    return {
      isSaturdayWindow: isSatWindow,
      isSaturdayPreCountdown: isSatPre,
      isSaturdayZeroHold: isSatZeroHold,
      isSaturdayNearLaunch: isSatNear,
      saturdayCountdownRemainingMs: satCountdownMs,
      eventId: `sat-${dateSlug}-17pt`,
    };
  } catch {
    const d = new Date(nowMs);
    const isSaturday = d.getUTCDay() === 6;
    const h = d.getUTCHours();
    const m = d.getUTCMinutes();
    const s = d.getUTCSeconds();
    const isSatZeroHold = isSaturday && h === 17 && m === 0 && s === 0;
    const isSatWindow = isSaturday && h === 17 && !isSatZeroHold;
    const isSatPre = isSaturday && h === 16 && m === 59 && s >= 55;
    const isSatNear = isSaturday && h === 16 && m === 59 && s >= 45;
    const satCountdownMs = isSatPre
      ? Math.max(0, Math.min(5000, (60 - s) * 1000 - d.getUTCMilliseconds()))
      : 0;
    return {
      isSaturdayWindow: isSatWindow,
      isSaturdayPreCountdown: isSatPre,
      isSaturdayZeroHold: isSatZeroHold,
      isSaturdayNearLaunch: isSatNear,
      saturdayCountdownRemainingMs: satCountdownMs,
      eventId: `sat-${d.toISOString().slice(0, 10)}-17utc`,
    };
  }
}

export function isAdminAbuseActiveClient(
  config: WorkspaceConfig | null,
  serverStatus?: ServerAdminAbuseStatus | null,
  nowMs = Date.now()
): {
  active: boolean;
  manualActive: boolean;
  scheduledActive: boolean;
  countdownRemainingMs: number;
  isZeroHold: boolean;
  countdownSource: 'manual' | 'saturday' | null;
  isSaturdayNearLaunch: boolean;
  eventId: string;
  untilMs: number;
  note: string;
} {
  const sat = getSaturdayPtWindowInfo(nowMs);
  const cfgStartedAtMs =
    config?.adminAbuseEnabled &&
    typeof config?.adminAbuseStartedAtMs === 'number' &&
    Number.isFinite(config.adminAbuseStartedAtMs)
      ? config.adminAbuseStartedAtMs
      : 0;
  const serverStartedAtMs =
    typeof serverStatus?.startedAtMs === 'number' &&
    Number.isFinite(serverStatus.startedAtMs)
      ? serverStatus.startedAtMs
      : 0;
  const startedAtMs = Math.max(cfgStartedAtMs, serverStartedAtMs);

  const rawManualDiffMs = startedAtMs > nowMs ? startedAtMs - nowMs : 0;
  const isManualPreCountdown = rawManualDiffMs > 0 && rawManualDiffMs <= 15000;
  const isManualZeroHold = Boolean(
    startedAtMs > 0 &&
      nowMs >= startedAtMs &&
      nowMs < startedAtMs + 1000
  );
  const manualCountdownMs = isManualPreCountdown
    ? Math.min(5000, rawManualDiffMs)
    : 0;

  const manualActive = Boolean(
    config?.adminAbuseEnabled &&
      !isManualPreCountdown &&
      !isManualZeroHold &&
      (!config.adminAbuseUntilMs || nowMs <= config.adminAbuseUntilMs)
  );
  const scheduledActive =
    sat.isSaturdayWindow || (!sat.isSaturdayZeroHold && Boolean(serverStatus?.scheduledActive));
  const serverManual = Boolean(
    !isManualPreCountdown &&
      !isManualZeroHold &&
      serverStatus?.manualActive &&
      (!serverStatus.untilMs || nowMs <= serverStatus.untilMs)
  );
  const active = manualActive || scheduledActive || serverManual;

  const countdownRemainingMs =
    manualCountdownMs > 0
      ? manualCountdownMs
      : !scheduledActive && !sat.isSaturdayZeroHold && sat.saturdayCountdownRemainingMs > 0
        ? sat.saturdayCountdownRemainingMs
        : 0;
  const isZeroHold =
    !active &&
    (isManualZeroHold || (!isManualPreCountdown && sat.isSaturdayZeroHold));

  const countdownSource: 'manual' | 'saturday' | null =
    manualCountdownMs > 0 || isManualZeroHold
      ? 'manual'
      : (!scheduledActive && sat.saturdayCountdownRemainingMs > 0) || sat.isSaturdayZeroHold
        ? 'saturday'
        : null;

  const eventId = manualActive
    ? config?.adminAbuseEventId?.trim() || 'manual-admin-abuse'
    : serverManual
      ? serverStatus?.eventId || 'manual-admin-abuse'
      : scheduledActive
        ? sat.isSaturdayWindow
          ? sat.eventId
          : serverStatus?.eventId || sat.eventId
        : '';

  return {
    active,
    manualActive: manualActive || serverManual,
    scheduledActive,
    countdownRemainingMs,
    isZeroHold,
    countdownSource,
    isSaturdayNearLaunch: sat.isSaturdayNearLaunch || sat.isSaturdayZeroHold,
    eventId,
    untilMs: manualActive
      ? config?.adminAbuseUntilMs ?? 0
      : serverManual
        ? serverStatus?.untilMs ?? 0
        : 0,
    note: config?.adminAbuseNote || serverStatus?.note || '',
  };
}

export async function saveAdminAbuseConfig(params: {
  enabled: boolean;
  durationMinutes?: number; // 0 = until manually stopped
  note?: string;
  actorIdentity: string;
}): Promise<void> {
  const bearer = await getPrimaryAuthBearerToken();
  if (!bearer) {
    throw new Error('Admin sign-in required.');
  }

  const res = await fetch('/api/admin/abuse-config', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${bearer}`,
    },
    body: JSON.stringify({
      enabled: Boolean(params.enabled),
      durationMinutes: params.enabled ? Math.max(0, Math.round(params.durationMinutes ?? 60)) : 0,
      note: params.enabled ? (params.note ?? '').trim().slice(0, 160) : '',
    }),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || 'Failed to update Admin Abuse status.');
  }

  if (auth.currentUser && !localSessionToken && !isRevokedAdminUser(auth.currentUser)) {
    const ref = doc(db, 'config', 'app');
    const now = Math.round(Date.now());
    const launchAtMs = params.enabled ? now + 5000 : 0;
    const mins = Math.max(0, Math.round(params.durationMinutes ?? 60));
    const untilMs =
      params.enabled && mins > 0 ? Math.round(launchAtMs + mins * 60 * 1000) : 0;
    const eventId = params.enabled ? `abuse-${launchAtMs.toString(36)}` : '';
    await updateDoc(ref, {
      adminAbuseEnabled: Boolean(params.enabled),
      adminAbuseEventId: eventId,
      adminAbuseStartedAtMs: launchAtMs,
      adminAbuseUntilMs: untilMs,
      adminAbuseNote: (params.note ?? '').trim().slice(0, 160),
      updatedBy: params.actorIdentity.trim().slice(0, 254),
      updatedAt: serverTimestamp(),
    }).catch(() => undefined);
  }
}

export async function fetchServerAdminAbuseStatus(): Promise<ServerAdminAbuseStatus | null> {
  try {
    const headers = await buildSparkApiHeaders();
    const res = await fetch('/api/admin-abuse/status', { headers });
    if (!res.ok) return null;
    return (await res.json()) as ServerAdminAbuseStatus;
  } catch {
    return null;
  }
}

export async function fetchAdminEarningsBoost(): Promise<EarningsBoostConfig | null> {
  try {
    const bearer = await getPrimaryAuthBearerToken();
    if (!bearer) return null;
    const res = await fetch('/api/admin/earnings-boost', {
      headers: { Authorization: `Bearer ${bearer}` },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { earningsBoost?: EarningsBoostConfig };
    return data.earningsBoost ?? null;
  } catch {
    return null;
  }
}

export async function saveAdminEarningsBoost(params: {
  enabled: boolean;
  multiplier: number;
  unlimited: boolean;
  durationMinutes?: number;
  note?: string;
}): Promise<EarningsBoostConfig> {
  const bearer = await getPrimaryAuthBearerToken();
  if (!bearer) {
    throw new Error('Owner sign-in required.');
  }
  const res = await fetch('/api/admin/earnings-boost', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${bearer}`,
    },
    body: JSON.stringify({
      enabled: Boolean(params.enabled),
      multiplier: Number(params.multiplier ?? 1),
      unlimited: Boolean(params.unlimited),
      durationMinutes: params.unlimited
        ? 0
        : Math.max(1, Math.round(Number(params.durationMinutes ?? 15))),
      note: (params.note ?? '').trim().slice(0, 120),
    }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    earningsBoost?: EarningsBoostConfig;
    error?: string;
  };
  if (!res.ok || !data.earningsBoost) {
    throw new Error(data.error || 'Failed to update Earnings Multiplier.');
  }
  return data.earningsBoost;
}

export const POINTS_PER_TOKEN = 1000;
export const ADMIN_ABUSE_BONUS_TOKENS = 0;
export const ADMIN_ABUSE_BONUS_POINTS = 2;
export const ADMIN_ABUSE_ACTIVITY_POINTS = 2;

export const TOKEN_PACKS: TokenPack[] = [
  {
    id: 'spark_upgrade',
    title: 'Spark Paid Version',
    tokens: 250,
    priceUsd: 4.99,
    priceLabel: '$4.99',
    badge: 'Spark Upgrade',
  },
  { id: 'pack_25', tokens: 25, priceUsd: 1, priceLabel: '$1' },
  { id: 'pack_50', tokens: 50, priceUsd: 1.5, priceLabel: '$1.50' },
  { id: 'pack_100', tokens: 100, priceUsd: 2, priceLabel: '$2', badge: 'Popular' },
  { id: 'pack_500', tokens: 500, priceUsd: 5, priceLabel: '$5', badge: 'Best Value' },
  { id: 'pack_1000', tokens: 1000, priceUsd: 10, priceLabel: '$10', badge: 'Pro Pack' },
];

export async function claimServerGuestAbuseTokens(): Promise<{
  granted: boolean;
  tokensBalance: number;
  pointsBalance: number;
  tokensAdded: number;
  pointsAdded: number;
  multiplierApplied: number;
  extraPaidTokensAdded?: number;
  paidTokensBalance?: number;
  serverBonusPointsBalance?: number;
  useFirestoreWallet?: boolean;
  eventId: string;
} | null> {
  try {
    const headers = await buildSparkApiHeaders();
    const res = await fetch('/api/admin-abuse/claim', {
      method: 'POST',
      headers,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      granted?: boolean;
      tokensBalance?: number;
      pointsBalance?: number;
      tokensAdded?: number;
      pointsAdded?: number;
      multiplierApplied?: number;
      extraPaidTokensAdded?: number;
      paidTokensBalance?: number;
      serverBonusPointsBalance?: number;
      useFirestoreWallet?: boolean;
      eventId?: string;
    };
    return {
      granted: Boolean(data.granted),
      tokensBalance: Math.max(0, Math.round(Number(data.tokensBalance ?? 0))),
      pointsBalance: Math.max(0, Math.round(Number(data.pointsBalance ?? 0))),
      tokensAdded: Math.max(0, Math.round(Number(data.tokensAdded ?? 0))),
      pointsAdded: Math.max(0, Math.round(Number(data.pointsAdded ?? 2))),
      multiplierApplied: Math.max(0.1, Number(data.multiplierApplied ?? 1)),
      extraPaidTokensAdded: Math.max(0, Math.round(Number(data.extraPaidTokensAdded ?? 0))),
      paidTokensBalance:
        typeof data.paidTokensBalance === 'number'
          ? Math.max(0, Math.round(data.paidTokensBalance))
          : undefined,
      serverBonusPointsBalance:
        typeof data.serverBonusPointsBalance === 'number'
          ? Math.max(0, Math.round(data.serverBonusPointsBalance))
          : undefined,
      useFirestoreWallet: Boolean(data.useFirestoreWallet),
      eventId: String(data.eventId ?? ''),
    };
  } catch {
    return null;
  }
}

export async function claimServerAbuseActivityPoints(): Promise<{
  pointsAdded: number;
  pointsBalance?: number;
  serverBonusPointsBalance?: number;
  multiplierApplied: number;
} | null> {
  try {
    const headers = await buildSparkApiHeaders();
    const res = await fetch('/api/admin-abuse/activity', {
      method: 'POST',
      headers,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      pointsAdded?: number;
      pointsBalance?: number;
      serverBonusPointsBalance?: number;
      multiplierApplied?: number;
    };
    return {
      pointsAdded: Math.max(0, Math.round(Number(data.pointsAdded ?? 2))),
      pointsBalance:
        typeof data.pointsBalance === 'number'
          ? Math.max(0, Math.round(data.pointsBalance))
          : undefined,
      serverBonusPointsBalance:
        typeof data.serverBonusPointsBalance === 'number'
          ? Math.max(0, Math.round(data.serverBonusPointsBalance))
          : undefined,
      multiplierApplied: Math.max(0.1, Number(data.multiplierApplied ?? 1)),
    };
  } catch {
    return null;
  }
}

export function subscribeMyAbuseWallet(
  uid: string,
  onWallet: (wallet: AbuseTokenWallet | null) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'abuseTokenWallets', uid),
    (snap) => {
      if (!snap.exists()) {
        onWallet(null);
        return;
      }
      const d = snap.data() as Record<string, unknown>;
      const ts = d.updatedAt as { toMillis?: () => number } | undefined;
      onWallet({
        uid: String(d.uid ?? uid),
        tokensBalance: Math.max(0, Math.round(Number(d.tokensBalance ?? 0))),
        tokensUsed: Math.max(0, Math.round(Number(d.tokensUsed ?? 0))),
        pointsBalance: Math.max(0, Math.round(Number(d.pointsBalance ?? 0))),
        claimedEventIds: Array.isArray(d.claimedEventIds)
          ? d.claimedEventIds.map((x) => String(x)).filter(Boolean)
          : [],
        updatedAt: ts && typeof ts.toMillis === 'function' ? ts.toMillis() : undefined,
      });
    },
    () => {
      onWallet(null);
    }
  );
}

export async function claimAbuseTokens(
  uid: string,
  eventId: string
): Promise<AbuseTokenWallet> {
  const cleanEventId = eventId.trim().slice(0, 64);
  if (!uid || cleanEventId.length < 3) {
    throw new Error('Active Admin Abuse event is required to claim tokens.');
  }
  const path = `abuseTokenWallets/${uid}`;
  const ref = doc(db, 'abuseTokenWallets', uid);
  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        const created: AbuseTokenWallet = {
          uid,
          tokensBalance: ADMIN_ABUSE_BONUS_TOKENS,
          tokensUsed: 0,
          pointsBalance: ADMIN_ABUSE_BONUS_POINTS,
          claimedEventIds: [cleanEventId],
        };
        tx.set(ref, {
          ...created,
          updatedAt: serverTimestamp(),
        });
        return created;
      }

      const d = snap.data() as Record<string, unknown>;
      const existingBalance = Math.max(0, Math.round(Number(d.tokensBalance ?? 0)));
      const existingUsed = Math.max(0, Math.round(Number(d.tokensUsed ?? 0)));
      const existingPoints = Math.max(0, Math.round(Number(d.pointsBalance ?? 0)));
      const existingClaimed = Array.isArray(d.claimedEventIds)
        ? d.claimedEventIds.map((x) => String(x)).filter(Boolean)
        : [];

      if (existingClaimed.includes(cleanEventId)) {
        return {
          uid,
          tokensBalance: existingBalance,
          tokensUsed: existingUsed,
          pointsBalance: existingPoints,
          claimedEventIds: existingClaimed,
        };
      }

      if (
        existingClaimed.length >= 50 ||
        existingBalance + ADMIN_ABUSE_BONUS_TOKENS > Number.MAX_SAFE_INTEGER
      ) {
        return {
          uid,
          tokensBalance: existingBalance,
          tokensUsed: existingUsed,
          pointsBalance: existingPoints,
          claimedEventIds: existingClaimed,
        };
      }

      const nextBalance = Math.min(
        Number.MAX_SAFE_INTEGER,
        existingBalance + ADMIN_ABUSE_BONUS_TOKENS
      );
      const nextPoints = Math.min(
        Number.MAX_SAFE_INTEGER,
        existingPoints + ADMIN_ABUSE_BONUS_POINTS
      );
      const nextClaimed = [...existingClaimed, cleanEventId];
      tx.update(ref, {
        tokensBalance: nextBalance,
        pointsBalance: nextPoints,
        claimedEventIds: nextClaimed,
        updatedAt: serverTimestamp(),
      });
      return {
        uid,
        tokensBalance: nextBalance,
        tokensUsed: existingUsed,
        pointsBalance: nextPoints,
        claimedEventIds: nextClaimed,
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function consumeAbuseWalletCredit(
  uid: string
): Promise<AbuseTokenWallet | null> {
  if (!uid) return null;
  const ref = doc(db, 'abuseTokenWallets', uid);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return null;
    const d = snap.data() as Record<string, unknown>;
    const existingBalance = Math.max(0, Math.round(Number(d.tokensBalance ?? 0)));
    const existingUsed = Math.max(0, Math.round(Number(d.tokensUsed ?? 0)));
    const existingPoints = Math.max(0, Math.round(Number(d.pointsBalance ?? 0)));
    const claimedEventIds = Array.isArray(d.claimedEventIds)
      ? d.claimedEventIds.map((x) => String(x)).filter(Boolean)
      : [];
    if (existingBalance < 1) {
      return {
        uid,
        tokensBalance: 0,
        tokensUsed: existingUsed,
        pointsBalance: existingPoints,
        claimedEventIds,
      };
    }
    const nextBalance = existingBalance - 1;
    const nextUsed = existingUsed + 1;
    tx.update(ref, {
      tokensBalance: nextBalance,
      tokensUsed: nextUsed,
      pointsBalance: existingPoints,
      updatedAt: serverTimestamp(),
    });
    return {
      uid,
      tokensBalance: nextBalance,
      tokensUsed: nextUsed,
      pointsBalance: existingPoints,
      claimedEventIds,
    };
  }).catch(() => null);
}

export async function awardAdminAbuseActivityPoints(
  uid: string
): Promise<AbuseTokenWallet | null> {
  if (!uid) return null;
  const path = `abuseTokenWallets/${uid}`;
  const ref = doc(db, 'abuseTokenWallets', uid);
  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        const created: AbuseTokenWallet = {
          uid,
          tokensBalance: 0,
          tokensUsed: 0,
          pointsBalance: ADMIN_ABUSE_ACTIVITY_POINTS,
          claimedEventIds: [],
        };
        tx.set(ref, {
          ...created,
          updatedAt: serverTimestamp(),
        });
        return created;
      }

      const d = snap.data() as Record<string, unknown>;
      const existingBalance = Math.max(0, Math.round(Number(d.tokensBalance ?? 0)));
      const existingUsed = Math.max(0, Math.round(Number(d.tokensUsed ?? 0)));
      const existingPoints = Math.max(0, Math.round(Number(d.pointsBalance ?? 0)));
      const claimedEventIds = Array.isArray(d.claimedEventIds)
        ? d.claimedEventIds.map((x) => String(x)).filter(Boolean)
        : [];
      const nextPoints = Math.min(
        Number.MAX_SAFE_INTEGER,
        existingPoints + ADMIN_ABUSE_ACTIVITY_POINTS
      );

      tx.update(ref, {
        pointsBalance: nextPoints,
        updatedAt: serverTimestamp(),
      });
      return {
        uid,
        tokensBalance: existingBalance,
        tokensUsed: existingUsed,
        pointsBalance: nextPoints,
        claimedEventIds,
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchCardPaymentStatus(): Promise<{
  cardPaymentsConfigured: boolean;
  mode: 'live' | 'test' | 'unconfigured';
}> {
  try {
    const res = await fetch('/api/payments/status');
    if (!res.ok) return { cardPaymentsConfigured: false, mode: 'unconfigured' };
    const data = (await res.json()) as {
      cardPaymentsConfigured?: boolean;
      mode?: 'live' | 'test' | 'unconfigured';
    };
    return {
      cardPaymentsConfigured: Boolean(data.cardPaymentsConfigured),
      mode: data.mode || (data.cardPaymentsConfigured ? 'test' : 'unconfigured'),
    };
  } catch {
    return { cardPaymentsConfigured: false, mode: 'unconfigured' };
  }
}

export async function fetchServerWalletStatus(): Promise<{
  paidTokensBalance: number;
  debitedFirestoreTokens: number;
  sparkUpgraded: boolean;
  isOwnerFree: boolean;
  activeMultiplier: number;
  equippedSkin: BackgroundSkin | null;
}> {
  try {
    const headers = await buildSparkApiHeaders();
    const res = await fetch('/api/wallet/paid-balance', { headers });
    if (!res.ok) {
      return {
        paidTokensBalance: 0,
        debitedFirestoreTokens: 0,
        sparkUpgraded: false,
        isOwnerFree: false,
        activeMultiplier: 1,
        equippedSkin: null,
      };
    }
    const data = (await res.json()) as {
      paidTokensBalance?: number;
      debitedFirestoreTokens?: number;
      sparkUpgraded?: boolean;
      isOwnerFree?: boolean;
      activeMultiplier?: number;
      equippedSkin?: BackgroundSkin | null;
    };
    return {
      paidTokensBalance: Math.max(0, Math.round(Number(data.paidTokensBalance ?? 0))),
      debitedFirestoreTokens: Math.max(0, Math.round(Number(data.debitedFirestoreTokens ?? 0))),
      sparkUpgraded: Boolean(data.sparkUpgraded),
      isOwnerFree: Boolean(data.isOwnerFree),
      activeMultiplier: Math.max(0.1, Number(data.activeMultiplier ?? 1)),
      equippedSkin: data.equippedSkin ?? null,
    };
  } catch {
    return {
      paidTokensBalance: 0,
      debitedFirestoreTokens: 0,
      sparkUpgraded: false,
      isOwnerFree: false,
      activeMultiplier: 1,
      equippedSkin: null,
    };
  }
}

export async function fetchServerPaidBalance(): Promise<number> {
  const st = await fetchServerWalletStatus();
  return st.paidTokensBalance;
}

export async function createCardCheckoutSession(params: {
  packId: TokenPackId;
}): Promise<{
  sessionId: string;
  checkoutUrl: string;
  packId: TokenPackId;
  tokens: number;
  priceLabel: string;
}> {
  const pack = TOKEN_PACKS.find((p) => p.id === params.packId);
  if (!pack) {
    throw new Error('Invalid token pack selected.');
  }
  const headers = await buildSparkApiHeaders();
  const res = await fetch('/api/payments/create-checkout-session', {
    method: 'POST',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ packId: pack.id }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    sessionId?: string;
    checkoutUrl?: string;
    packId?: TokenPackId;
    tokens?: number;
    priceLabel?: string;
    error?: string;
  };
  if (!res.ok || !data.sessionId || !data.checkoutUrl) {
    throw new Error(
      data.error ||
        'Real credit card checkout could not be started. Verify Stripe secret key configuration.'
    );
  }
  return {
    sessionId: data.sessionId,
    checkoutUrl: data.checkoutUrl,
    packId: data.packId ?? pack.id,
    tokens: Number(data.tokens ?? pack.tokens),
    priceLabel: data.priceLabel ?? pack.priceLabel,
  };
}

export async function verifyCardCheckoutPurchase(params: {
  uid: string | null;
  sessionId: string;
}): Promise<{
  paidTokensBalance: number;
  tokensBalance: number;
  packId: TokenPackId;
  tokensAdded: number;
}> {
  const headers = await buildSparkApiHeaders();
  const res = await fetch('/api/payments/verify-session', {
    method: 'POST',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ sessionId: params.sessionId }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    verified?: boolean;
    packId?: TokenPackId;
    tokensAdded?: number;
    paidTokensBalance?: number;
    tokensBalance?: number;
    error?: string;
  };
  if (!res.ok || !data.verified || !data.packId || !data.tokensAdded) {
    throw new Error(
      data.error || 'Credit card payment has not been confirmed yet.'
    );
  }

  const pack = TOKEN_PACKS.find((p) => p.id === data.packId);
  if (!pack || pack.tokens !== data.tokensAdded) {
    throw new Error('Verified payment did not match a valid token bundle.');
  }

  return {
    paidTokensBalance: Math.max(0, Math.round(Number(data.paidTokensBalance ?? pack.tokens))),
    tokensBalance: Math.max(0, Math.round(Number(data.tokensBalance ?? 0))),
    packId: pack.id,
    tokensAdded: pack.tokens,
  };
}

export async function convertPointsToTokens(params: {
  uid: string | null;
  tokensToMint: number;
}): Promise<{
  wallet?: AbuseTokenWallet;
  tokensBalance: number;
  pointsBalance: number;
  paidTokensBalance?: number;
}> {
  const cleanTokens = Math.floor(Number(params.tokensToMint) || 0);
  const pointsCost = cleanTokens * POINTS_PER_TOKEN;
  if (
    !Number.isFinite(cleanTokens) ||
    cleanTokens < 1 ||
    !Number.isSafeInteger(pointsCost)
  ) {
    throw new Error('Enter at least 1 valid token amount to convert.');
  }

  const headers = await buildSparkApiHeaders();
  const srvRes = await fetch('/api/wallet/convert', {
    method: 'POST',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ tokensToMint: cleanTokens }),
  });
  if (srvRes.ok) {
    const srvData = (await srvRes.json().catch(() => ({}))) as {
      tokensBalance?: number;
      paidTokensBalance?: number;
      pointsBalance?: number;
    };
    return {
      tokensBalance: Math.max(0, Math.round(Number(srvData.tokensBalance ?? 0))),
      pointsBalance: Math.max(0, Math.round(Number(srvData.pointsBalance ?? 0))),
      ...(typeof srvData.paidTokensBalance === 'number'
        ? { paidTokensBalance: Math.max(0, Math.round(srvData.paidTokensBalance)) }
        : {}),
    };
  }

  if (params.uid && auth.currentUser && !params.uid.startsWith('local_')) {
    const path = `abuseTokenWallets/${params.uid}`;
    const ref = doc(db, 'abuseTokenWallets', params.uid);
    let validationMessage: string | null = null;
    try {
      const wallet = await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) {
          validationMessage = `Not enough Admin Abuse points. You need ${pointsCost.toLocaleString()} points.`;
          throw new Error(validationMessage);
        }
        const d = snap.data() as Record<string, unknown>;
        const existingBalance = Math.max(0, Math.round(Number(d.tokensBalance ?? 0)));
        const existingUsed = Math.max(0, Math.round(Number(d.tokensUsed ?? 0)));
        const existingPoints = Math.max(0, Math.round(Number(d.pointsBalance ?? 0)));
        const claimedEventIds = Array.isArray(d.claimedEventIds)
          ? d.claimedEventIds.map((x) => String(x)).filter(Boolean)
          : [];
        if (existingPoints < pointsCost) {
          validationMessage = `Not enough Admin Abuse points. You need ${pointsCost.toLocaleString()} points.`;
          throw new Error(validationMessage);
        }
        const nextBalance = Math.min(
          Number.MAX_SAFE_INTEGER,
          existingBalance + cleanTokens
        );
        const nextPoints = existingPoints - pointsCost;
        tx.update(ref, {
          tokensBalance: nextBalance,
          pointsBalance: nextPoints,
          updatedAt: serverTimestamp(),
        });
        return {
          uid: params.uid!,
          tokensBalance: nextBalance,
          tokensUsed: existingUsed,
          pointsBalance: nextPoints,
          claimedEventIds,
        };
      });
      return {
        wallet,
        tokensBalance: wallet.tokensBalance,
        pointsBalance: wallet.pointsBalance,
      };
    } catch (err) {
      if (validationMessage) {
        throw new Error(validationMessage);
      }
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  }

  const errData = (await srvRes.json().catch(() => ({}))) as { error?: string };
  throw new Error(errData.error || 'Unable to convert Admin Abuse points.');
}

export async function grantAdminUserWallet(params: {
  targetUid: string;
  addTokens: number;
  addPoints: number;
}): Promise<AbuseTokenWallet> {
  const targetUid = params.targetUid.trim();
  const rawTokens = Math.round(Number(params.addTokens) || 0);
  const rawPoints = Math.round(Number(params.addPoints) || 0);
  const addTokens = Number.isFinite(rawTokens)
    ? Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, rawTokens))
    : 0;
  const addPoints = Number.isFinite(rawPoints)
    ? Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, rawPoints))
    : 0;
  if (!targetUid) {
    throw new Error('Target user ID is required.');
  }
  if (addTokens === 0 && addPoints === 0) {
    throw new Error('Enter tokens or points to grant.');
  }

  const canWriteFirestore =
    !targetUid.startsWith('local_') &&
    !localSessionToken &&
    Boolean(auth.currentUser) &&
    (await hasCurrentFirestoreAdminAccess());

  if (!canWriteFirestore) {
    const bearer = await getPrimaryAuthBearerToken();
    if (!bearer) {
      throw new Error('Full Admin Panel access required.');
    }
    const res = await fetch('/api/admin/local-user-wallet', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bearer}`,
      },
      body: JSON.stringify({
        uid: targetUid,
        addTokens,
        addPoints,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      wallet?: AbuseTokenWallet;
      error?: string;
    };
    if (!res.ok || !data.wallet) {
      throw new Error(data.error || 'Unable to grant wallet balance.');
    }
    return data.wallet;
  }

  const path = `abuseTokenWallets/${targetUid}`;
  const ref = doc(db, 'abuseTokenWallets', targetUid);
  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        const created: AbuseTokenWallet = {
          uid: targetUid,
          tokensBalance: addTokens,
          tokensUsed: 0,
          pointsBalance: addPoints,
          claimedEventIds: [],
        };
        tx.set(ref, {
          ...created,
          updatedAt: serverTimestamp(),
        });
        return created;
      }

      const d = snap.data() as Record<string, unknown>;
      const existingBalance = Math.max(0, Math.round(Number(d.tokensBalance ?? 0)));
      const existingUsed = Math.max(0, Math.round(Number(d.tokensUsed ?? 0)));
      const existingPoints = Math.max(0, Math.round(Number(d.pointsBalance ?? 0)));
      const claimedEventIds = Array.isArray(d.claimedEventIds)
        ? d.claimedEventIds.map((x) => String(x)).filter(Boolean)
        : [];
      const nextTokens = Math.min(Number.MAX_SAFE_INTEGER, existingBalance + addTokens);
      const nextPoints = Math.min(Number.MAX_SAFE_INTEGER, existingPoints + addPoints);

      tx.update(ref, {
        tokensBalance: nextTokens,
        pointsBalance: nextPoints,
        updatedAt: serverTimestamp(),
      });

      return {
        uid: targetUid,
        tokensBalance: nextTokens,
        tokensUsed: existingUsed,
        pointsBalance: nextPoints,
        claimedEventIds,
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// --- Chess ELO Profiles & Online Multiplayer Rooms ---

export const CHESS_INITIAL_FEN =
  'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export function subscribeMyChessProfile(
  uid: string,
  fallbackDisplayName: string,
  onProfile: (profile: ChessProfile) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'chessProfiles', uid),
    (snap) => {
      if (!snap.exists()) {
        onProfile({
          uid,
          displayName: sanitizeDisplayName(fallbackDisplayName, 'Player'),
          elo: 1200,
          wins: 0,
          losses: 0,
          draws: 0,
          gamesPlayed: 0,
        });
        return;
      }
      const d = snap.data() as Record<string, unknown>;
      onProfile({
        uid: String(d.uid ?? uid),
        displayName: sanitizeDisplayName(
          typeof d.displayName === 'string' ? d.displayName : fallbackDisplayName,
          'Player'
        ),
        elo: Math.max(100, Math.min(4000, Math.round(Number(d.elo ?? 1200)))),
        wins: Math.max(0, Math.round(Number(d.wins ?? 0))),
        losses: Math.max(0, Math.round(Number(d.losses ?? 0))),
        draws: Math.max(0, Math.round(Number(d.draws ?? 0))),
        gamesPlayed: Math.max(0, Math.round(Number(d.gamesPlayed ?? 0))),
      });
    },
    () => {
      onProfile({
        uid,
        displayName: sanitizeDisplayName(fallbackDisplayName, 'Player'),
        elo: 1200,
        wins: 0,
        losses: 0,
        draws: 0,
        gamesPlayed: 0,
      });
    }
  );
}

export async function recordChessGameResult(params: {
  uid: string;
  displayName: string;
  outcome: 'win' | 'loss' | 'draw';
  newElo: number;
}): Promise<ChessProfile> {
  const ref = doc(db, 'chessProfiles', params.uid);
  const cleanName = sanitizeDisplayName(params.displayName, 'Player');

  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      const clampedInitialElo = Math.max(
        1100,
        Math.min(1300, Math.round(params.newElo))
      );
      const profile: ChessProfile = {
        uid: params.uid,
        displayName: cleanName,
        elo: clampedInitialElo,
        wins: params.outcome === 'win' ? 1 : 0,
        losses: params.outcome === 'loss' ? 1 : 0,
        draws: params.outcome === 'draw' ? 1 : 0,
        gamesPlayed: 1,
      };
      tx.set(ref, {
        ...profile,
        updatedAt: serverTimestamp(),
      });
      return profile;
    }

    const d = snap.data() as Record<string, unknown>;
    const prevElo = Math.max(100, Math.min(4000, Math.round(Number(d.elo ?? 1200))));
    const prevWins = Math.max(0, Math.round(Number(d.wins ?? 0)));
    const prevLosses = Math.max(0, Math.round(Number(d.losses ?? 0)));
    const prevDraws = Math.max(0, Math.round(Number(d.draws ?? 0)));
    const prevPlayed = prevWins + prevLosses + prevDraws;

    const delta = Math.max(-64, Math.min(64, Math.round(params.newElo) - prevElo));
    const nextElo = Math.max(100, Math.min(4000, prevElo + delta));
    const nextWins = prevWins + (params.outcome === 'win' ? 1 : 0);
    const nextLosses = prevLosses + (params.outcome === 'loss' ? 1 : 0);
    const nextDraws = prevDraws + (params.outcome === 'draw' ? 1 : 0);
    const nextPlayed = prevPlayed + 1;

    tx.update(ref, {
      displayName: cleanName,
      elo: nextElo,
      wins: nextWins,
      losses: nextLosses,
      draws: nextDraws,
      gamesPlayed: nextPlayed,
      updatedAt: serverTimestamp(),
    });

    return {
      uid: params.uid,
      displayName: cleanName,
      elo: nextElo,
      wins: nextWins,
      losses: nextLosses,
      draws: nextDraws,
      gamesPlayed: nextPlayed,
    };
  });
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function parseChessRoom(id: string, d: Record<string, unknown>): ChessRoom {
  const rawStatus = String(d.status ?? 'waiting');
  const status: ChessRoomStatus =
    rawStatus === 'active' ||
    rawStatus === 'checkmate' ||
    rawStatus === 'stalemate' ||
    rawStatus === 'draw' ||
    rawStatus === 'resigned'
      ? rawStatus
      : 'waiting';
  const rawWinner = String(d.winner ?? '');
  const winner: ChessRoom['winner'] =
    rawWinner === 'w' || rawWinner === 'b' || rawWinner === 'draw'
      ? rawWinner
      : '';
  return {
    id: String(d.id ?? id),
    code: String(d.code ?? id.replace(/^ROOM_/, '')),
    isPublic: d.isPublic !== false,
    whiteUid: String(d.whiteUid ?? ''),
    whiteName: String(d.whiteName ?? 'White'),
    whiteElo: Math.max(100, Math.min(4000, Math.round(Number(d.whiteElo ?? 1200)))),
    blackUid: String(d.blackUid ?? ''),
    blackName: String(d.blackName ?? ''),
    blackElo: Math.max(0, Math.min(4000, Math.round(Number(d.blackElo ?? 0)))),
    fen: String(d.fen ?? CHESS_INITIAL_FEN),
    moves: Array.isArray(d.moves) ? d.moves.map((m) => String(m)) : [],
    turn: d.turn === 'b' ? 'b' : 'w',
    status,
    winner,
    lastMoveSan: String(d.lastMoveSan ?? ''),
    clientCreatedAt:
      typeof d.clientCreatedAt === 'number' ? d.clientCreatedAt : Date.now(),
    clientUpdatedAt:
      typeof d.clientUpdatedAt === 'number' ? d.clientUpdatedAt : Date.now(),
  };
}

export async function createOnlineChessRoom(params: {
  uid: string;
  displayName: string;
  elo: number;
  isPublic: boolean;
}): Promise<ChessRoom> {
  const code = generateRoomCode();
  const roomId = `ROOM_${code}`;
  const now = Date.now();
  const payload = {
    id: roomId,
    code,
    isPublic: Boolean(params.isPublic),
    whiteUid: params.uid,
    whiteName: sanitizeDisplayName(params.displayName, 'White'),
    whiteElo: Math.max(100, Math.min(4000, Math.round(params.elo || 1200))),
    blackUid: '',
    blackName: '',
    blackElo: 0,
    fen: CHESS_INITIAL_FEN,
    moves: [] as string[],
    turn: 'w' as const,
    status: 'waiting' as const,
    winner: '' as const,
    lastMoveSan: '',
    clientCreatedAt: now,
    clientUpdatedAt: now,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'chessRooms', roomId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `chessRooms/${roomId}`);
  }

  return parseChessRoom(roomId, payload);
}

export async function joinOnlineChessRoom(params: {
  roomCodeOrId: string;
  uid: string;
  displayName: string;
  elo: number;
}): Promise<ChessRoom> {
  const cleaned = params.roomCodeOrId
    .trim()
    .toUpperCase()
    .replace(/^ROOM_/, '')
    .replace(/[^A-Z0-9]/g, '');
  if (cleaned.length < 4 || cleaned.length > 10) {
    throw new Error('Enter a valid 6-character room code.');
  }
  const roomId = `ROOM_${cleaned}`;
  const ref = doc(db, 'chessRooms', roomId);

  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      throw new Error('Chess room not found. Check the room code and try again.');
    }
    const room = parseChessRoom(roomId, snap.data() as Record<string, unknown>);
    if (room.whiteUid === params.uid || room.blackUid === params.uid) {
      return room;
    }
    if (room.status !== 'waiting' || room.blackUid) {
      throw new Error('This chess match already has two players.');
    }
    const now = Date.now();
    const blackName = sanitizeDisplayName(params.displayName, 'Black');
    const blackElo = Math.max(100, Math.min(4000, Math.round(params.elo || 1200)));
    tx.update(ref, {
      blackUid: params.uid,
      blackName,
      blackElo,
      status: 'active',
      clientUpdatedAt: now,
      updatedAt: serverTimestamp(),
    });
    return {
      ...room,
      blackUid: params.uid,
      blackName,
      blackElo,
      status: 'active',
      clientUpdatedAt: now,
    };
  });
}

export function subscribeChessRoom(
  roomId: string,
  onRoom: (room: ChessRoom | null) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'chessRooms', roomId),
    (snap) => {
      if (!snap.exists()) {
        onRoom(null);
        return;
      }
      onRoom(parseChessRoom(roomId, snap.data() as Record<string, unknown>));
    },
    () => {
      onRoom(null);
    }
  );
}

export function subscribeOpenChessRooms(
  onRooms: (rooms: ChessRoom[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'chessRooms'),
    where('isPublic', '==', true),
    limit(40)
  );
  return onSnapshot(
    q,
    (snap) => {
      const rooms = snap.docs
        .map((d) => parseChessRoom(d.id, d.data() as Record<string, unknown>))
        .filter((r) => r.status === 'waiting' && !r.blackUid)
        .sort((a, b) => b.clientCreatedAt - a.clientCreatedAt);
      onRooms(rooms);
    },
    () => {
      onRooms([]);
    }
  );
}

export async function submitOnlineChessMove(
  roomId: string,
  patch: {
    fen: string;
    moves: string[];
    turn: 'w' | 'b';
    status: ChessRoomStatus;
    winner: '' | 'w' | 'b' | 'draw';
    lastMoveSan: string;
  }
): Promise<void> {
  const ref = doc(db, 'chessRooms', roomId);
  await updateDoc(ref, {
    fen: patch.fen.slice(0, 160),
    moves: patch.moves.slice(0, 400),
    turn: patch.turn,
    status: patch.status,
    winner: patch.winner,
    lastMoveSan: patch.lastMoveSan.slice(0, 24),
    clientUpdatedAt: Date.now(),
    updatedAt: serverTimestamp(),
  });
}

export async function cancelWaitingChessRoom(roomId: string): Promise<void> {
  await deleteDoc(doc(db, 'chessRooms', roomId)).catch(() => undefined);
}

// --- Guess-to-Redeem Secret Token Codes ---

export const REDEEM_CODE_REGEX = /^[A-Z0-9_-]{3,40}$/;

export function normalizeRedeemCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 40);
}

export function generateSecretRedeemCode(prefix = 'SPARK'): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const suffix = Array.from(bytes)
    .map((b) => alphabet[b % alphabet.length])
    .join('');
  const cleanPrefix =
    prefix
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 10) || 'SPARK';
  return `${cleanPrefix}-${suffix}`;
}

function parseRedeemTokenCode(id: string, d: Record<string, unknown>): RedeemTokenCode {
  return {
    id: String(d.id ?? id),
    label: String(d.label ?? 'Secret Code'),
    hint: String(d.hint ?? ''),
    hintId: typeof d.hintId === 'string' && d.hintId ? d.hintId : undefined,
    active: d.active !== false,
    tokenReward: Math.max(
      0,
      Math.min(
        Number.MAX_SAFE_INTEGER,
        Number.isFinite(Number(d.tokenReward ?? 0))
          ? Math.round(Number(d.tokenReward ?? 0))
          : 0
      )
    ),
    pointsReward: Math.max(
      0,
      Math.min(
        Number.MAX_SAFE_INTEGER,
        Number.isFinite(Number(d.pointsReward ?? 0))
          ? Math.round(Number(d.pointsReward ?? 0))
          : 0
      )
    ),
    maxClaims: Math.max(1, Math.min(5000, Math.round(Number(d.maxClaims ?? 100)))),
    claimsCount: Math.max(0, Math.min(5000, Math.round(Number(d.claimsCount ?? 0)))),
    expiresAtMs: Math.max(0, Math.round(Number(d.expiresAtMs ?? 0))),
    createdBy: String(d.createdBy ?? ''),
    clientCreatedAt:
      typeof d.clientCreatedAt === 'number' ? d.clientCreatedAt : Date.now(),
    clientUpdatedAt:
      typeof d.clientUpdatedAt === 'number' ? d.clientUpdatedAt : Date.now(),
  };
}

export async function syncRedeemCodesToServer(
  codes: RedeemTokenCode[],
  deleteId?: string
): Promise<boolean> {
  const bearer = await getPrimaryAuthBearerToken();
  if (!bearer) return false;
  try {
    const res = await fetch('/api/admin/redeem-codes/sync', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bearer}`,
      },
      body: JSON.stringify({
        codes: codes.map((c) => ({
          id: c.id,
          hintId: c.hintId,
          label: c.label,
          hint: c.hint,
          active: c.active,
          tokenReward: c.tokenReward,
          pointsReward: c.pointsReward,
          maxClaims: c.maxClaims,
          expiresAtMs: c.expiresAtMs,
        })),
        deleteId,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function createRedeemTokenCode(params: {
  code: string;
  label: string;
  hint?: string;
  tokenReward: number;
  pointsReward?: number;
  maxClaims: number;
  expiresAtMs?: number;
  ownerUid: string;
}): Promise<RedeemTokenCode> {
  const codeId = normalizeRedeemCode(params.code);
  if (!REDEEM_CODE_REGEX.test(codeId)) {
    throw new Error(
      'Secret code must be 3–40 characters using A–Z, 0–9, hyphens (-), or underscores (_).'
    );
  }
  const cleanLabel = params.label.trim().slice(0, 80) || 'Mystery Token Code';
  const cleanHint = (params.hint ?? '').trim().slice(0, 180);
  const rawTokens = Math.round(Number(params.tokenReward) || 0);
  const rawPoints = Math.round(Number(params.pointsReward) || 0);
  const tokenReward = Number.isFinite(rawTokens)
    ? Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, rawTokens))
    : 0;
  const pointsReward = Number.isFinite(rawPoints)
    ? Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, rawPoints))
    : 0;
  if (tokenReward === 0 && pointsReward === 0) {
    throw new Error('Set at least 1 token or points reward for this code.');
  }
  const maxClaims = Math.max(1, Math.min(5000, Math.round(params.maxClaims || 100)));
  const expiresAtMs =
    typeof params.expiresAtMs === 'number' && params.expiresAtMs > 0
      ? Math.round(params.expiresAtMs)
      : 0;

  const now = Date.now();
  const hintId = cleanHint
    ? `hint_${now}_${Math.random().toString(36).slice(2, 8)}`
    : '';

  const created: RedeemTokenCode = {
    id: codeId,
    label: cleanLabel,
    hint: cleanHint,
    ...(hintId ? { hintId } : {}),
    active: true,
    tokenReward,
    pointsReward,
    maxClaims,
    claimsCount: 0,
    expiresAtMs,
    createdBy: params.ownerUid,
    clientCreatedAt: now,
    clientUpdatedAt: now,
  };

  const synced = await syncRedeemCodesToServer([created]);
  if (!synced) {
    throw new Error('Unable to save secret redeem code.');
  }

  if (auth.currentUser && !localSessionToken && !isRevokedAdminUser(auth.currentUser)) {
    const codeRef = doc(db, 'redeemCodes', codeId);
    if (hintId && cleanHint) {
      await setDoc(doc(db, 'redeemHints', hintId), {
        id: hintId,
        label: cleanLabel,
        hint: cleanHint,
        tokenReward,
        pointsReward,
        active: true,
        maxClaims,
        expiresAtMs,
        clientCreatedAt: now,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
    }
    await setDoc(codeRef, {
      ...created,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }).catch(() => undefined);
  }

  return created;
}

export async function updateRedeemTokenCode(
  current: RedeemTokenCode,
  updates: {
    label?: string;
    hint?: string;
    active?: boolean;
    tokenReward?: number;
    pointsReward?: number;
    maxClaims?: number;
    expiresAtMs?: number;
  }
): Promise<RedeemTokenCode> {
  const cleanId = normalizeRedeemCode(current.id);
  const now = Date.now();
  const nextLabel =
    typeof updates.label === 'string'
      ? updates.label.trim().slice(0, 80) || current.label
      : current.label;
  const nextHint =
    typeof updates.hint === 'string'
      ? updates.hint.trim().slice(0, 180)
      : current.hint;
  const nextActive =
    typeof updates.active === 'boolean' ? updates.active : current.active;
  const nextTokenReward =
    typeof updates.tokenReward === 'number' && Number.isFinite(updates.tokenReward)
      ? Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, Math.round(updates.tokenReward)))
      : current.tokenReward;
  const nextPointsReward =
    typeof updates.pointsReward === 'number' && Number.isFinite(updates.pointsReward)
      ? Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, Math.round(updates.pointsReward)))
      : current.pointsReward;
  const nextMaxClaims =
    typeof updates.maxClaims === 'number'
      ? Math.max(Math.max(1, current.claimsCount), Math.min(5000, Math.round(updates.maxClaims)))
      : current.maxClaims;
  const nextExpiresAtMs =
    typeof updates.expiresAtMs === 'number'
      ? Math.max(0, Math.round(updates.expiresAtMs))
      : current.expiresAtMs;

  const nextHintId = nextHint
    ? current.hintId || `hint_${now}_${Math.random().toString(36).slice(2, 8)}`
    : '';

  const nextRecord: RedeemTokenCode = {
    ...current,
    id: cleanId,
    label: nextLabel,
    hint: nextHint,
    hintId: nextHintId || undefined,
    active: nextActive,
    tokenReward: nextTokenReward,
    pointsReward: nextPointsReward,
    maxClaims: nextMaxClaims,
    expiresAtMs: nextExpiresAtMs,
    clientUpdatedAt: now,
  };

  const synced = await syncRedeemCodesToServer([nextRecord]);
  if (!synced) {
    throw new Error('Unable to update secret redeem code.');
  }

  if (auth.currentUser && !localSessionToken && !isRevokedAdminUser(auth.currentUser)) {
    await updateDoc(doc(db, 'redeemCodes', cleanId), {
      label: nextLabel,
      hint: nextHint,
      hintId: nextHintId,
      active: nextActive,
      tokenReward: nextTokenReward,
      pointsReward: nextPointsReward,
      maxClaims: nextMaxClaims,
      expiresAtMs: nextExpiresAtMs,
      clientUpdatedAt: now,
      updatedAt: serverTimestamp(),
    }).catch(() => undefined);
  }

  return nextRecord;
}

export async function deleteRedeemTokenCode(code: RedeemTokenCode): Promise<void> {
  const cleanId = normalizeRedeemCode(code.id);
  const ok = await syncRedeemCodesToServer([], cleanId);
  if (!ok) {
    throw new Error('Unable to delete redeem code.');
  }
  if (auth.currentUser && !localSessionToken && !isRevokedAdminUser(auth.currentUser)) {
    if (code.hintId) {
      await deleteDoc(doc(db, 'redeemHints', code.hintId)).catch(() => undefined);
    }
    await deleteDoc(doc(db, 'redeemCodes', cleanId)).catch(() => undefined);
  }
}

export async function fetchPublicRedeemHints(): Promise<RedeemCodeHint[]> {
  const byId = new Map<string, RedeemCodeHint>();
  const now = Date.now();

  if (auth.currentUser) {
    try {
      const snap = await getDocs(query(collection(db, 'redeemHints'), limit(30)));
      for (const d of snap.docs) {
        const raw = d.data() as Record<string, unknown>;
        const active = raw.active !== false;
        const expiresAtMs = Math.max(0, Math.round(Number(raw.expiresAtMs ?? 0)));
        if (!active || (expiresAtMs > 0 && now > expiresAtMs)) continue;
        byId.set(d.id, {
          id: String(raw.id ?? d.id),
          label: String(raw.label ?? 'Mystery Code'),
          hint: String(raw.hint ?? ''),
          tokenReward: Math.max(0, Math.round(Number(raw.tokenReward ?? 0))),
          pointsReward: Math.max(0, Math.round(Number(raw.pointsReward ?? 0))),
          active,
          maxClaims: Math.max(1, Math.round(Number(raw.maxClaims ?? 100))),
          expiresAtMs,
          clientCreatedAt:
            typeof raw.clientCreatedAt === 'number' ? raw.clientCreatedAt : now,
        });
      }
    } catch {
      // fall through to API hints
    }
  }

  try {
    const headers = await buildSparkApiHeaders();
    const res = await fetch('/api/redeem-codes/hints', { headers });
    if (res.ok) {
      const data = (await res.json()) as { hints?: RedeemCodeHint[] };
      for (const h of data.hints ?? []) {
        if (!byId.has(h.id)) {
          byId.set(h.id, h);
        }
      }
    }
  } catch {
    // non-fatal
  }

  return Array.from(byId.values()).sort(
    (a, b) => (b.clientCreatedAt ?? 0) - (a.clientCreatedAt ?? 0)
  );
}

export async function claimRedeemTokenCodeGuess(params: {
  uid: string | null;
  code: string;
}): Promise<{
  label: string;
  tokenReward: number;
  pointsReward: number;
  tokensBalance: number;
  pointsBalance: number;
  wallet?: AbuseTokenWallet;
}> {
  const cleanCode = normalizeRedeemCode(params.code);
  if (!REDEEM_CODE_REGEX.test(cleanCode)) {
    throw new Error('Enter a valid guess (3–40 letters, numbers, - or _).');
  }

  if (params.uid && auth.currentUser && !params.uid.startsWith('local_') && !localSessionToken) {
    const uid = params.uid;
    const codeRef = doc(db, 'redeemCodes', cleanCode);
    const claimRef = doc(db, 'redeemCodes', cleanCode, 'claims', uid);
    const walletRef = doc(db, 'abuseTokenWallets', uid);
    let friendlyError: string | null = null;
    let fallthroughToServer = false;

    try {
      const result = await runTransaction(db, async (tx) => {
        const codeSnap = await tx.get(codeRef);
        if (!codeSnap.exists()) {
          fallthroughToServer = true;
          throw new Error('FALLTHROUGH_TO_SERVER');
        }
        const parsed = parseRedeemTokenCode(
          cleanCode,
          codeSnap.data() as Record<string, unknown>
        );
        if (!parsed.active) {
          friendlyError = 'That secret code is paused right now.';
          throw new Error(friendlyError);
        }
        if (parsed.expiresAtMs > 0 && Date.now() > parsed.expiresAtMs) {
          friendlyError = 'That secret code has expired.';
          throw new Error(friendlyError);
        }
        if (parsed.claimsCount >= parsed.maxClaims) {
          friendlyError = 'All reward slots for this code have already been claimed.';
          throw new Error(friendlyError);
        }

        const existingClaim = await tx.get(claimRef);
        if (existingClaim.exists()) {
          friendlyError = 'You already guessed and claimed this secret code!';
          throw new Error(friendlyError);
        }

        const walletSnap = await tx.get(walletRef);
        const now = Date.now();

        tx.set(claimRef, {
          uid,
          codeId: cleanCode,
          claimedAt: serverTimestamp(),
        });

        tx.update(codeRef, {
          claimsCount: parsed.claimsCount + 1,
          clientUpdatedAt: now,
          updatedAt: serverTimestamp(),
        });

        if (!walletSnap.exists()) {
          const newWallet: AbuseTokenWallet = {
            uid,
            tokensBalance: parsed.tokenReward,
            tokensUsed: 0,
            pointsBalance: parsed.pointsReward,
            claimedEventIds: [],
            lastRedeemCode: cleanCode,
          };
          tx.set(walletRef, {
            ...newWallet,
            updatedAt: serverTimestamp(),
          });
          return {
            label: parsed.label,
            tokenReward: parsed.tokenReward,
            pointsReward: parsed.pointsReward,
            tokensBalance: newWallet.tokensBalance,
            pointsBalance: newWallet.pointsBalance,
            wallet: newWallet,
          };
        }

        const w = walletSnap.data() as Record<string, unknown>;
        const prevTokens = Math.max(0, Math.round(Number(w.tokensBalance ?? 0)));
        const prevUsed = Math.max(0, Math.round(Number(w.tokensUsed ?? 0)));
        const prevPoints = Math.max(0, Math.round(Number(w.pointsBalance ?? 0)));
        const prevEvents = Array.isArray(w.claimedEventIds)
          ? w.claimedEventIds.map((x) => String(x)).filter(Boolean)
          : [];
        const nextTokens = Math.min(Number.MAX_SAFE_INTEGER, prevTokens + parsed.tokenReward);
        const nextPoints = Math.min(Number.MAX_SAFE_INTEGER, prevPoints + parsed.pointsReward);

        tx.update(walletRef, {
          tokensBalance: nextTokens,
          pointsBalance: nextPoints,
          lastRedeemCode: cleanCode,
          updatedAt: serverTimestamp(),
        });

        return {
          label: parsed.label,
          tokenReward: parsed.tokenReward,
          pointsReward: parsed.pointsReward,
          tokensBalance: nextTokens,
          pointsBalance: nextPoints,
          wallet: {
            uid,
            tokensBalance: nextTokens,
            tokensUsed: prevUsed,
            pointsBalance: nextPoints,
            claimedEventIds: prevEvents,
            lastRedeemCode: cleanCode,
          },
        };
      });
      if (result) {
        try {
          const headers = await buildSparkApiHeaders();
          const bonusRes = await fetch('/api/skins/redeem-bonus', {
            method: 'POST',
            headers: {
              ...headers,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              codeId: cleanCode,
              baseTokenReward: result.tokenReward,
              basePointsReward: result.pointsReward,
            }),
          });
          if (bonusRes.ok) {
            const bData = (await bonusRes.json()) as {
              extraTokensAdded?: number;
              extraPointsAdded?: number;
            };
            const exT = Math.max(0, Math.round(Number(bData.extraTokensAdded ?? 0)));
            const exP = Math.max(0, Math.round(Number(bData.extraPointsAdded ?? 0)));
            return {
              ...result,
              tokenReward: result.tokenReward + exT,
              pointsReward: result.pointsReward + exP,
            };
          }
        } catch {
          // non-fatal
        }
      }
      return result;
    } catch (err) {
      if (fallthroughToServer) {
        // Fall through to check server-vault redeem codes created by Quora
      } else if (friendlyError) {
        throw new Error(friendlyError);
      } else {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.toLowerCase().includes('permission')) {
          throw new Error(
            'Unable to verify this code right now. Double-check the code or try again.'
          );
        }
        throw new Error(msg || 'Could not redeem that code.');
      }
    }
  }

  const headers = await buildSparkApiHeaders();
  const res = await fetch('/api/redeem-codes/claim', {
    method: 'POST',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ code: cleanCode }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    label?: string;
    tokenReward?: number;
    pointsReward?: number;
    tokensBalance?: number;
    pointsBalance?: number;
    error?: string;
  };
  if (!res.ok || !data.ok) {
    throw new Error(
      data.error || 'Not quite! That secret code is incorrect or inactive. Keep guessing!'
    );
  }
  return {
    label: data.label || 'Secret Code',
    tokenReward: Math.max(0, Math.round(Number(data.tokenReward ?? 0))),
    pointsReward: Math.max(0, Math.round(Number(data.pointsReward ?? 0))),
    tokensBalance: Math.max(0, Math.round(Number(data.tokensBalance ?? 0))),
    pointsBalance: Math.max(0, Math.round(Number(data.pointsBalance ?? 0))),
  };
}

// --- Owner-Granted Blue Verification Badges ---

export function subscribeMyVerifiedBadge(
  uid: string | null | undefined,
  onBadge: (badge: VerifiedBadgeRecord | null) => void
): Unsubscribe {
  if (!uid) {
    onBadge(null);
    return () => {};
  }

  const checkServerBadge = async (): Promise<VerifiedBadgeRecord | null> => {
    try {
      const r = await fetch(`/api/verified-badges/${encodeURIComponent(uid)}`);
      if (!r.ok) return null;
      const data = (await r.json()) as { verified?: boolean; label?: string };
      if (!data.verified) return null;
      const label = data.label || 'Verified';
      if (isRevokedAdminUid(uid) && label === 'Verified Owner') return null;
      return {
        uid,
        label,
        grantedByUid: 'quora',
        clientCreatedAt: Date.now(),
      };
    } catch {
      return null;
    }
  };

  if (uid.startsWith('local_') || !auth.currentUser) {
    let cancelled = false;
    void checkServerBadge().then((badge) => {
      if (!cancelled) onBadge(badge);
    });
    return () => {
      cancelled = true;
    };
  }

  return onSnapshot(
    doc(db, 'verifiedBadges', uid),
    (snap) => {
      if (!snap.exists()) {
        void checkServerBadge().then((badge) => onBadge(badge));
        return;
      }
      const d = snap.data() as Record<string, unknown>;
      const label = String(d.label ?? 'Verified');
      if (isRevokedAdminUid(uid) && label === 'Verified Owner') {
        void checkServerBadge().then((badge) => onBadge(badge));
        return;
      }
      onBadge({
        uid: String(d.uid ?? uid),
        label,
        grantedByUid: String(d.grantedByUid ?? ''),
        clientCreatedAt:
          typeof d.clientCreatedAt === 'number' ? d.clientCreatedAt : Date.now(),
      });
    },
    () => {
      void checkServerBadge().then((badge) => onBadge(badge));
    }
  );
}

export async function setUserVerificationBadge(params: {
  targetUid: string;
  grant: boolean;
  label?: string;
  ownerUid: string;
}): Promise<VerifiedBadgeRecord | null> {
  const targetUid = params.targetUid.trim();
  const cleanLabel = (params.label ?? '').trim().slice(0, 40) || 'Verified';

  if (targetUid.startsWith('local_') || Boolean(localSessionToken) || !auth.currentUser) {
    const bearer = await getPrimaryAuthBearerToken();
    if (!bearer) {
      throw new Error('Verified owner sign-in required.');
    }
    const res = await fetch('/api/admin/local-verified-badge', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bearer}`,
      },
      body: JSON.stringify({
        uid: targetUid,
        grant: params.grant,
        label: cleanLabel,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      badge?: { label: string; grantedAt: number } | null;
      error?: string;
    };
    if (!res.ok) {
      throw new Error(data.error || 'Could not update verification badge.');
    }
    if (!params.grant || !data.badge) return null;
    return {
      uid: targetUid,
      label: data.badge.label,
      grantedByUid: params.ownerUid,
      clientCreatedAt: data.badge.grantedAt,
    };
  }

  const ref = doc(db, 'verifiedBadges', targetUid);
  const path = `verifiedBadges/${targetUid}`;
  if (!params.grant) {
    try {
      await deleteDoc(ref);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
    return null;
  }

  const now = Date.now();
  const existing = await getDoc(ref).catch(() => null);
  if (existing?.exists()) {
    try {
      await updateDoc(ref, {
        label: cleanLabel,
        grantedByUid: params.ownerUid,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  } else {
    try {
      await setDoc(ref, {
        uid: targetUid,
        label: cleanLabel,
        grantedByUid: params.ownerUid,
        clientCreatedAt: now,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  }

  return {
    uid: targetUid,
    label: cleanLabel,
    grantedByUid: params.ownerUid,
    clientCreatedAt: now,
  };
}

// --- Direct & Broadcast User Mails ---

const READ_BROADCAST_MAILS_KEY = 'spark_read_broadcast_mails_v1';

function getReadBroadcastMailIds(): Set<string> {
  try {
    const raw = window.localStorage.getItem(READ_BROADCAST_MAILS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? new Set(parsed.filter((s): s is string => typeof s === 'string'))
      : new Set();
  } catch {
    return new Set();
  }
}

function addReadBroadcastMailId(mailId: string): void {
  try {
    const set = getReadBroadcastMailIds();
    set.add(mailId);
    window.localStorage.setItem(
      READ_BROADCAST_MAILS_KEY,
      JSON.stringify(Array.from(set).slice(-300))
    );
  } catch {
    // ignore storage errors
  }
}

export async function sendUserMail(params: {
  recipientIdentifier: string;
  subject: string;
  body: string;
  senderUid: string;
  senderName: string;
  knownUsers?: AdminUserRecord[];
}): Promise<UserMailMessage> {
  const rawRecipient = params.recipientIdentifier.trim();
  const cleanSubject = params.subject.trim().slice(0, 120);
  const cleanBody = params.body.trim().slice(0, 4000);

  if (!cleanSubject || !cleanBody) {
    throw new Error('Enter both a subject and message before sending mail.');
  }

  let recipientUid = '';
  let recipientLabel = 'All Users';

  if (!rawRecipient || rawRecipient.toUpperCase() === 'ALL') {
    recipientUid = 'ALL';
    recipientLabel = 'All Users';
  } else {
    const normalizedHandle = rawRecipient.replace(/^@+/, '').toLowerCase();
    const matchedKnown = params.knownUsers?.find(
      (u) =>
        u.uid === rawRecipient ||
        (u.username && u.username.toLowerCase() === normalizedHandle)
    );
    if (matchedKnown) {
      recipientUid = matchedKnown.uid;
      recipientLabel = matchedKnown.username
        ? `@${matchedKnown.username}`
        : matchedKnown.displayName;
    } else if (
      rawRecipient.startsWith('@') ||
      (isValidUsernameFormat(rawRecipient) && rawRecipient.length <= 24)
    ) {
      const unameSnap = await getDoc(doc(db, 'usernames', normalizedHandle)).catch(
        () => null
      );
      if (unameSnap?.exists()) {
        recipientUid = String(unameSnap.data()?.uid ?? '');
        recipientLabel = `@${normalizedHandle}`;
      }
    } else if (/^[a-zA-Z0-9_-]{1,128}$/.test(rawRecipient)) {
      const userSnap = await getDoc(doc(db, 'users', rawRecipient)).catch(() => null);
      if (userSnap?.exists()) {
        recipientUid = rawRecipient;
        recipientLabel = sanitizeDisplayName(
          String(userSnap.data()?.displayName ?? rawRecipient)
        );
      }
    }
  }

  if (!recipientUid) {
    throw new Error(
      'No user matched that @username or User ID. Pick a user from the list or use ALL.'
    );
  }

  const now = Date.now();
  const mailId = `mail_${now}_${Math.random().toString(36).slice(2, 8)}`;
  const cleanSenderName = sanitizeDisplayName(params.senderName, 'Quora (Owner)');

  const bearer = await getPrimaryAuthBearerToken();
  if (!bearer) {
    throw new Error('Admin sign-in required to send mails.');
  }

  const mailRes = await fetch('/api/admin/local-mails', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${bearer}`,
    },
    body: JSON.stringify({
      id: mailId,
      recipientUid,
      recipientLabel,
      senderName: cleanSenderName,
      subject: cleanSubject,
      body: cleanBody,
    }),
  });
  if (!mailRes.ok) {
    const mailErr = (await mailRes.json().catch(() => ({}))) as { error?: string };
    throw new Error(mailErr.error || 'Unable to send mail.');
  }

  if (
    !recipientUid.startsWith('local_') &&
    auth.currentUser &&
    !localSessionToken &&
    !isRevokedAdminUser(auth.currentUser)
  ) {
    await setDoc(doc(db, 'userMails', mailId), {
      id: mailId,
      recipientUid,
      recipientLabel,
      senderName: cleanSenderName,
      senderUid: params.senderUid,
      subject: cleanSubject,
      body: cleanBody,
      read: false,
      clientCreatedAt: now,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }).catch(() => undefined);
  }

  return {
    id: mailId,
    recipientUid,
    recipientLabel,
    senderName: cleanSenderName,
    senderUid: params.senderUid,
    subject: cleanSubject,
    body: cleanBody,
    read: false,
    clientCreatedAt: now,
  };
}

export async function fetchLocalOrGuestMails(): Promise<UserMailMessage[]> {
  try {
    const headers = await buildSparkApiHeaders();
    const res = await fetch('/api/mails', { headers });
    if (!res.ok) return [];
    const data = (await res.json()) as { mails?: UserMailMessage[] };
    const localReadSet = getReadBroadcastMailIds();
    return (data.mails ?? []).map((m) => ({
      ...m,
      read: Boolean(m.read || (m.recipientUid === 'ALL' && localReadSet.has(m.id))),
    }));
  } catch {
    return [];
  }
}

export function subscribeMyUserMails(
  uid: string | null | undefined,
  onMails: (mails: UserMailMessage[]) => void
): Unsubscribe {
  if (!uid || uid.startsWith('local_') || !auth.currentUser) {
    let cancelled = false;
    const refresh = () => {
      void fetchLocalOrGuestMails().then((mails) => {
        if (!cancelled) onMails(mails);
      });
    };
    refresh();
    const timer = window.setInterval(refresh, 20000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }

  let cancelled = false;
  const directMap = new Map<string, UserMailMessage>();
  const broadcastMap = new Map<string, UserMailMessage>();
  const serverMap = new Map<string, UserMailMessage>();

  const emit = () => {
    if (cancelled) return;
    const readBroadcastIds = getReadBroadcastMailIds();
    const merged = new Map<string, UserMailMessage>();
    for (const [id, m] of serverMap.entries()) {
      merged.set(id, {
        ...m,
        read: Boolean(m.read || (m.recipientUid === 'ALL' && readBroadcastIds.has(id))),
      });
    }
    for (const [id, m] of broadcastMap.entries()) {
      merged.set(id, { ...m, read: readBroadcastIds.has(id) });
    }
    for (const [id, m] of directMap.entries()) {
      merged.set(id, m);
    }
    onMails(
      Array.from(merged.values()).sort((a, b) => b.clientCreatedAt - a.clientCreatedAt)
    );
  };

  const refreshServerMails = () => {
    void fetchLocalOrGuestMails().then((mails) => {
      if (cancelled) return;
      serverMap.clear();
      for (const m of mails) {
        serverMap.set(m.id, m);
      }
      emit();
    });
  };
  refreshServerMails();
  const serverTimer = window.setInterval(refreshServerMails, 20000);

  const toMail = (id: string, d: Record<string, unknown>): UserMailMessage => ({
    id: String(d.id ?? id),
    recipientUid: String(d.recipientUid ?? 'ALL'),
    recipientLabel: String(d.recipientLabel ?? 'All Users'),
    senderName: String(d.senderName ?? 'Spark Owner'),
    senderUid: String(d.senderUid ?? ''),
    subject: String(d.subject ?? ''),
    body: String(d.body ?? ''),
    read: Boolean(d.read),
    clientCreatedAt:
      typeof d.clientCreatedAt === 'number' ? d.clientCreatedAt : Date.now(),
  });

  const unsubDirect = onSnapshot(
    query(collection(db, 'userMails'), where('recipientUid', '==', uid), limit(40)),
    (snap) => {
      directMap.clear();
      for (const d of snap.docs) {
        directMap.set(d.id, toMail(d.id, d.data() as Record<string, unknown>));
      }
      emit();
    },
    () => emit()
  );

  const unsubAll = onSnapshot(
    query(collection(db, 'userMails'), where('recipientUid', '==', 'ALL'), limit(30)),
    (snap) => {
      broadcastMap.clear();
      for (const d of snap.docs) {
        broadcastMap.set(d.id, toMail(d.id, d.data() as Record<string, unknown>));
      }
      emit();
    },
    () => emit()
  );

  return () => {
    cancelled = true;
    window.clearInterval(serverTimer);
    unsubDirect();
    unsubAll();
  };
}

export async function markUserMailRead(
  mail: UserMailMessage,
  uid: string | null | undefined
): Promise<void> {
  if (mail.recipientUid === 'ALL') {
    addReadBroadcastMailId(mail.id);
    if (!uid || uid.startsWith('local_')) {
      const headers = await buildSparkApiHeaders();
      await fetch('/api/mails/read', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ mailId: mail.id }),
      }).catch(() => undefined);
    }
    return;
  }

  if (uid && auth.currentUser && !uid.startsWith('local_')) {
    await updateDoc(doc(db, 'userMails', mail.id), {
      read: true,
      updatedAt: serverTimestamp(),
    }).catch(() => undefined);
    return;
  }

  const headers = await buildSparkApiHeaders();
  await fetch('/api/mails/read', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ mailId: mail.id }),
  }).catch(() => undefined);
}

export async function deleteUserMailRecord(mailId: string): Promise<void> {
  const bearer = await getPrimaryAuthBearerToken();
  if (bearer) {
    await fetch(`/api/admin/local-mails/${encodeURIComponent(mailId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${bearer}` },
    }).catch(() => undefined);
  }
  if (auth.currentUser && !localSessionToken && !isRevokedAdminUser(auth.currentUser)) {
    await deleteDoc(doc(db, 'userMails', mailId)).catch(() => undefined);
  }
}

// --- Quora AI Owner Bot ---

export interface OwnerBotExecutedAction {
  tool: string;
  label: string;
  ok: boolean;
  summary: string;
}

export interface OwnerBotDidMutate {
  workspaceConfig: boolean;
  abuse: boolean;
  earningsBoost: boolean;
  dashboard: boolean;
}

export interface ScheduledOwnerBotTask {
  id: string;
  question: string;
  context?: string;
  tone?: string;
  scheduledForMs: number;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';
  createdByUid: string;
  createdByName: string;
  createdByIsOwner: boolean;
  createdByFullAdmin: boolean;
  createdAtMs: number;
  startedAtMs?: number;
  completedAtMs?: number;
  answer?: string;
  executedActions?: OwnerBotExecutedAction[];
  didMutate?: OwnerBotDidMutate;
  error?: string;
}

export interface OwnerBotCommandResponse {
  answer: string;
  executedActions: OwnerBotExecutedAction[];
  didMutate: OwnerBotDidMutate;
  scheduledTask?: ScheduledOwnerBotTask;
}

export async function runQuoraOwnerBotCommand(params: {
  question: string;
  tone?: string;
  context?: string;
  history?: Array<{ role: 'user' | 'model'; text: string }>;
  scheduledForMs?: number;
  delaySeconds?: number;
}): Promise<OwnerBotCommandResponse> {
  const bearer = await getPrimaryAuthBearerToken();
  if (!bearer) {
    throw new Error('Admin sign-in required for Quora AI Owner Bot.');
  }
  const res = await fetch('/api/admin/owner-bot', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${bearer}`,
    },
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => ({}))) as Partial<OwnerBotCommandResponse> & {
    error?: string;
  };
  if (!res.ok || !data.answer) {
    throw new Error(data.error || 'Quora AI Owner Bot could not respond right now.');
  }
  return {
    answer: data.answer,
    executedActions: Array.isArray(data.executedActions) ? data.executedActions : [],
    didMutate: {
      workspaceConfig: Boolean(data.didMutate?.workspaceConfig),
      abuse: Boolean(data.didMutate?.abuse),
      earningsBoost: Boolean(data.didMutate?.earningsBoost),
      dashboard: Boolean(data.didMutate?.dashboard),
    },
    ...(data.scheduledTask ? { scheduledTask: data.scheduledTask } : {}),
  };
}

export async function fetchScheduledOwnerBotTasks(): Promise<{
  tasks: ScheduledOwnerBotTask[];
  serverNowMs: number;
}> {
  const bearer = await getPrimaryAuthBearerToken();
  if (!bearer) {
    throw new Error('Admin sign-in required.');
  }
  const res = await fetch('/api/admin/owner-bot/schedules', {
    headers: { Authorization: `Bearer ${bearer}` },
  });
  const data = (await res.json().catch(() => ({}))) as {
    tasks?: ScheduledOwnerBotTask[];
    serverNowMs?: number;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Unable to load scheduled Owner Bot tasks.');
  }
  return {
    tasks: Array.isArray(data.tasks) ? data.tasks : [],
    serverNowMs: typeof data.serverNowMs === 'number' ? data.serverNowMs : Date.now(),
  };
}

export async function createScheduledOwnerBotTask(params: {
  question: string;
  context?: string;
  tone?: string;
  scheduledForMs?: number;
  delaySeconds?: number;
}): Promise<ScheduledOwnerBotTask> {
  const bearer = await getPrimaryAuthBearerToken();
  if (!bearer) {
    throw new Error('Admin sign-in required.');
  }
  const res = await fetch('/api/admin/owner-bot/schedules', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${bearer}`,
    },
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => ({}))) as {
    task?: ScheduledOwnerBotTask;
    error?: string;
  };
  if (!res.ok || !data.task) {
    throw new Error(data.error || 'Unable to schedule Owner Bot task.');
  }
  return data.task;
}

export async function runScheduledOwnerBotTaskNow(
  taskId: string
): Promise<ScheduledOwnerBotTask> {
  const bearer = await getPrimaryAuthBearerToken();
  if (!bearer) {
    throw new Error('Admin sign-in required.');
  }
  const res = await fetch(`/api/admin/owner-bot/schedules/${encodeURIComponent(taskId)}/run-now`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearer}` },
  });
  const data = (await res.json().catch(() => ({}))) as {
    task?: ScheduledOwnerBotTask;
    error?: string;
  };
  if (!res.ok || !data.task) {
    throw new Error(data.error || 'Unable to run scheduled task right now.');
  }
  return data.task;
}

export async function cancelScheduledOwnerBotTask(taskId: string): Promise<void> {
  const bearer = await getPrimaryAuthBearerToken();
  if (!bearer) {
    throw new Error('Admin sign-in required.');
  }
  const res = await fetch(`/api/admin/owner-bot/schedules/${encodeURIComponent(taskId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${bearer}` },
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || 'Unable to remove scheduled task.');
  }
}

export async function askQuoraOwnerBot(params: {
  question: string;
  tone?: string;
  context?: string;
}): Promise<string> {
  const result = await runQuoraOwnerBotCommand(params);
  return result.answer;
}

// --- Friends & Real-Time Direct Messaging (Username + QR Code) ---

export async function getPrimaryAuthBearerToken(): Promise<string | null> {
  if (localSessionToken) return localSessionToken;
  if (auth.currentUser) {
    return auth.currentUser.getIdToken().catch(() => null);
  }
  return null;
}

export function parseFriendQrPayload(rawText: string): string {
  let clean = rawText.trim();
  if (!clean) return '';
  if (/^https?:\/\//i.test(clean)) {
    try {
      const url = new URL(clean);
      const param = url.searchParams.get('add_friend');
      if (param) clean = param.trim();
    } catch {
      // keep raw
    }
  }
  if (clean.toLowerCase().startsWith('spark-friend:')) {
    clean = clean.slice('spark-friend:'.length).trim();
  }
  if (clean.startsWith('{') && clean.endsWith('}')) {
    try {
      const parsed = JSON.parse(clean) as { username?: unknown; uid?: unknown; add_friend?: unknown };
      if (typeof parsed.username === 'string' && parsed.username.trim()) {
        clean = parsed.username.trim();
      } else if (typeof parsed.uid === 'string' && parsed.uid.trim()) {
        clean = parsed.uid.trim();
      } else if (typeof parsed.add_friend === 'string' && parsed.add_friend.trim()) {
        clean = parsed.add_friend.trim();
      }
    } catch {
      // ignore invalid JSON
    }
  }
  return clean.replace(/^@+/, '').trim();
}

export async function syncMyPublicFriendProfile(profile: {
  uid: string;
  displayName: string;
  username?: string;
  verifiedLabel?: string;
}): Promise<PublicFriendProfile | null> {
  const token = await getPrimaryAuthBearerToken();
  if (!token) return null;

  const cleanName = sanitizeDisplayName(profile.displayName);
  const cleanUsername =
    profile.username && isValidUsernameFormat(profile.username)
      ? normalizeUsername(profile.username)
      : undefined;

  if (auth.currentUser && !profile.uid.startsWith('local_')) {
    const publicRef = doc(db, 'publicProfiles', profile.uid);
    const nowMs = Date.now();
    void getDoc(publicRef)
      .then((snap) => {
        if (!snap.exists()) {
          return setDoc(publicRef, {
            uid: profile.uid,
            displayName: cleanName,
            ...(cleanUsername ? { username: cleanUsername } : {}),
            updatedAtMs: nowMs,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        return updateDoc(publicRef, {
          displayName: cleanName,
          ...(cleanUsername ? { username: cleanUsername } : {}),
          updatedAtMs: nowMs,
          updatedAt: serverTimestamp(),
        });
      })
      .catch(() => undefined);
  }

  try {
    const headers = await buildSparkApiHeaders();
    const res = await fetch('/api/friends/profile-sync', {
      method: 'POST',
      headers: {
        ...headers,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        displayName: cleanName,
        username: cleanUsername,
        verifiedLabel: profile.verifiedLabel,
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { profile?: PublicFriendProfile };
    return data.profile ?? null;
  } catch {
    return null;
  }
}

export async function lookupFriendsByQuery(queryText: string): Promise<PublicFriendProfile[]> {
  const cleaned = parseFriendQrPayload(queryText);
  if (cleaned.length < 2) return [];
  const headers = await buildSparkApiHeaders();
  const res = await fetch(`/api/friends/lookup?q=${encodeURIComponent(cleaned)}`, { headers });
  const data = (await res.json().catch(() => ({}))) as {
    matches?: PublicFriendProfile[];
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Could not search friends right now.');
  }
  return Array.isArray(data.matches) ? data.matches : [];
}

export async function fetchFriendsState(): Promise<FriendStatePayload> {
  const headers = await buildSparkApiHeaders();
  const res = await fetch('/api/friends/state', { headers });
  const data = (await res.json().catch(() => ({}))) as Partial<FriendStatePayload> & {
    error?: string;
  };
  if (!res.ok || !data.myProfile) {
    throw new Error(data.error || 'Sign in with your Spark account to view friends.');
  }
  return {
    myProfile: data.myProfile,
    friends: Array.isArray(data.friends) ? data.friends : [],
    incomingRequests: Array.isArray(data.incomingRequests) ? data.incomingRequests : [],
    outgoingRequests: Array.isArray(data.outgoingRequests) ? data.outgoingRequests : [],
    totalUnread: Math.max(0, Number(data.totalUnread ?? 0)),
  };
}

export async function sendFriendRequest(targetIdentifier: string): Promise<{
  status: 'sent' | 'accepted' | 'already_friends' | 'already_sent';
  targetProfile: PublicFriendProfile;
  request?: FriendRequestRecord;
  pairId?: string;
}> {
  const headers = await buildSparkApiHeaders();
  const res = await fetch('/api/friends/request', {
    method: 'POST',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ targetIdentifier }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    status?: 'sent' | 'accepted' | 'already_friends' | 'already_sent';
    targetProfile?: PublicFriendProfile;
    request?: FriendRequestRecord;
    pairId?: string;
    error?: string;
  };
  if (!res.ok || !data.status || !data.targetProfile) {
    throw new Error(data.error || 'Unable to send friend request.');
  }
  return {
    status: data.status,
    targetProfile: data.targetProfile,
    request: data.request,
    pairId: data.pairId,
  };
}

export async function respondToFriendRequest(
  requestId: string,
  action: 'accept' | 'decline' | 'cancel'
): Promise<{ ok: boolean; action: string; pairId?: string }> {
  const headers = await buildSparkApiHeaders();
  const res = await fetch('/api/friends/respond', {
    method: 'POST',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ requestId, action }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    action?: string;
    pairId?: string;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Unable to respond to friend request.');
  }
  return {
    ok: Boolean(data.ok),
    action: data.action || action,
    pairId: data.pairId,
  };
}

export async function removeFriendConnection(friendUid: string): Promise<void> {
  const headers = await buildSparkApiHeaders();
  const res = await fetch(`/api/friends/${encodeURIComponent(friendUid)}`, {
    method: 'DELETE',
    headers,
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || 'Could not remove friend.');
  }
}

export async function fetchFriendMessages(friendUid: string): Promise<{
  pairId: string;
  messages: FriendMessage[];
}> {
  const headers = await buildSparkApiHeaders();
  const res = await fetch(`/api/friends/messages/${encodeURIComponent(friendUid)}`, { headers });
  const data = (await res.json().catch(() => ({}))) as {
    pairId?: string;
    messages?: FriendMessage[];
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Unable to load friend messages.');
  }
  return {
    pairId: data.pairId || '',
    messages: Array.isArray(data.messages) ? data.messages : [],
  };
}

export async function sendFriendMessage(
  friendUid: string,
  payload: {
    text: string;
    category: FriendMessageCategory;
    studyTopic?: string;
  }
): Promise<FriendMessage> {
  const headers = await buildSparkApiHeaders();
  const res = await fetch(`/api/friends/messages/${encodeURIComponent(friendUid)}`, {
    method: 'POST',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as {
    message?: FriendMessage;
    error?: string;
  };
  if (!res.ok || !data.message) {
    throw new Error(data.error || 'Unable to send message.');
  }
  return data.message;
}

// --- Background Skins Store & Token Multiplier Helpers ---

export async function fetchBackgroundSkins(): Promise<BackgroundSkinsStatePayload> {
  const headers = await buildSparkApiHeaders();
  const res = await fetch('/api/skins', { headers });
  const data = (await res.json().catch(() => ({}))) as Partial<BackgroundSkinsStatePayload> & {
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Unable to load background skins.');
  }
  return {
    skins: Array.isArray(data.skins) ? data.skins : [],
    ownedSkinIds: Array.isArray(data.ownedSkinIds) ? data.ownedSkinIds : [],
    equippedSkinId: data.equippedSkinId ?? null,
    equippedSkin: data.equippedSkin ?? null,
    activeMultiplier: Math.max(1, Number(data.activeMultiplier ?? 1)),
    isOwnerFree: Boolean(data.isOwnerFree),
  };
}

export async function saveAdminBackgroundSkin(params: {
  id?: string;
  name: string;
  imageUrl: string;
  multiplier: number;
  tokenPrice: number;
  maxPurchases: number;
  active?: boolean;
}): Promise<BackgroundSkin> {
  const headers = await buildSparkApiHeaders();
  const res = await fetch('/api/admin/skins', {
    method: 'POST',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => ({}))) as {
    skin?: BackgroundSkin;
    error?: string;
  };
  if (!res.ok || !data.skin) {
    throw new Error(data.error || 'Unable to save background skin.');
  }
  return data.skin;
}

export async function deleteAdminBackgroundSkin(skinId: string): Promise<void> {
  const headers = await buildSparkApiHeaders();
  const res = await fetch(`/api/admin/skins/${encodeURIComponent(skinId)}`, {
    method: 'DELETE',
    headers,
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Unable to delete background skin.');
  }
}

export async function buyBackgroundSkin(
  skinId: string,
  autoEquip = true
): Promise<{
  alreadyOwned: boolean;
  tokensSpent: number;
  tokensBalance?: number;
  paidTokensBalance: number;
  debitedFirestoreTokens: number;
  skin: BackgroundSkin;
  ownedSkinIds: string[];
  equippedSkinId: string | null;
  equippedSkin: BackgroundSkin | null;
  activeMultiplier: number;
}> {
  const headers = await buildSparkApiHeaders();
  const res = await fetch('/api/skins/buy', {
    method: 'POST',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ skinId, autoEquip }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    alreadyOwned?: boolean;
    tokensSpent?: number;
    tokensBalance?: number;
    paidTokensBalance?: number;
    debitedFirestoreTokens?: number;
    skin?: BackgroundSkin;
    ownedSkinIds?: string[];
    equippedSkinId?: string | null;
    equippedSkin?: BackgroundSkin | null;
    activeMultiplier?: number;
    error?: string;
  };
  if (!res.ok || !data.skin) {
    throw new Error(data.error || 'Unable to buy background skin.');
  }
  return {
    alreadyOwned: Boolean(data.alreadyOwned),
    tokensSpent: Math.max(0, Math.round(Number(data.tokensSpent ?? 0))),
    tokensBalance:
      typeof data.tokensBalance === 'number'
        ? Math.max(0, Math.round(data.tokensBalance))
        : undefined,
    paidTokensBalance: Math.max(0, Math.round(Number(data.paidTokensBalance ?? 0))),
    debitedFirestoreTokens: Math.max(0, Math.round(Number(data.debitedFirestoreTokens ?? 0))),
    skin: data.skin,
    ownedSkinIds: Array.isArray(data.ownedSkinIds) ? data.ownedSkinIds : [],
    equippedSkinId: data.equippedSkinId ?? null,
    equippedSkin: data.equippedSkin ?? null,
    activeMultiplier: Math.max(1, Number(data.activeMultiplier ?? 1)),
  };
}

export async function equipBackgroundSkin(
  skinId: string | null
): Promise<{
  ownedSkinIds: string[];
  equippedSkinId: string | null;
  equippedSkin: BackgroundSkin | null;
  activeMultiplier: number;
}> {
  const headers = await buildSparkApiHeaders();
  const res = await fetch('/api/skins/equip', {
    method: 'POST',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ skinId }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ownedSkinIds?: string[];
    equippedSkinId?: string | null;
    equippedSkin?: BackgroundSkin | null;
    activeMultiplier?: number;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Unable to update equipped background skin.');
  }
  return {
    ownedSkinIds: Array.isArray(data.ownedSkinIds) ? data.ownedSkinIds : [],
    equippedSkinId: data.equippedSkinId ?? null,
    equippedSkin: data.equippedSkin ?? null,
    activeMultiplier: Math.max(1, Number(data.activeMultiplier ?? 1)),
  };
}

export async function buyAdminDayPass(): Promise<{
  tokensSpent: number;
  adminPassExpiresAtMs: number;
  tokensBalance?: number;
  paidTokensBalance: number;
  debitedFirestoreTokens: number;
}> {
  const headers = await buildSparkApiHeaders();
  const res = await fetch('/api/admin/pass/buy', {
    method: 'POST',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    tokensSpent?: number;
    adminPassExpiresAtMs?: number;
    tokensBalance?: number;
    paidTokensBalance?: number;
    debitedFirestoreTokens?: number;
    error?: string;
  };
  if (!res.ok || !data.adminPassExpiresAtMs) {
    throw new Error(data.error || 'Unable to buy 1-day Admin Panel pass.');
  }
  return {
    tokensSpent: Math.max(0, Math.round(Number(data.tokensSpent ?? 5000))),
    adminPassExpiresAtMs: Number(data.adminPassExpiresAtMs),
    ...(typeof data.tokensBalance === 'number'
      ? { tokensBalance: Math.max(0, Math.round(data.tokensBalance)) }
      : {}),
    paidTokensBalance: Math.max(0, Math.round(Number(data.paidTokensBalance ?? 0))),
    debitedFirestoreTokens: Math.max(0, Math.round(Number(data.debitedFirestoreTokens ?? 0))),
  };
}

export async function unlockAllAdminFeatures(password: string): Promise<boolean> {
  const bearer = await getPrimaryAuthBearerToken();
  if (!bearer) {
    throw new Error('Sign in with Admin Panel access first.');
  }
  const res = await fetch('/api/admin/feature-unlock/verify', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${bearer}`,
    },
    body: JSON.stringify({ password }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    allFeaturesUnlocked?: boolean;
    error?: string;
  };
  if (!res.ok || !data.allFeaturesUnlocked) {
    throw new Error(data.error || 'Incorrect unlock password.');
  }
  return true;
}

export async function setAdminFeatureUnlockPassword(password: string): Promise<boolean> {
  const bearer = await getPrimaryAuthBearerToken();
  if (!bearer) {
    throw new Error('Owner sign-in required.');
  }
  const res = await fetch('/api/admin/feature-unlock/setup', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${bearer}`,
    },
    body: JSON.stringify({ password }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    featureUnlockConfigured?: boolean;
    error?: string;
  };
  if (!res.ok || !data.featureUnlockConfigured) {
    throw new Error(data.error || 'Unable to update feature unlock password.');
  }
  return true;
}

