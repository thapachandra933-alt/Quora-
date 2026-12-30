import { useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Gift,
  Loader2,
  LogOut,
  ShieldCheck,
  User as UserIcon,
  X,
} from 'lucide-react';
import {
  createAccountWithUsernamePassword,
  forgetRememberedAccount,
  formatAuthError,
  getRememberedAccounts,
  isValidUsernameFormat,
  normalizeUsername,
  signInWithAppleAccount,
  signInWithGoogleAccount,
  signInWithUsernameOrEmail,
  signOutAccount,
  updateAccountProfile,
  type AuthErrorDetail,
  type RememberedAccountEntry,
} from '../services/accountService';
import type {
  AuthProviderType,
  UserAccountProfile,
  VerifiedBadgeRecord,
} from '../types';
import { VerifiedBadge } from './VerifiedBadge';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  account: UserAccountProfile | null;
  allowNewSignups?: boolean;
  isOwnerAdmin?: boolean;
  isGiftedAdmin?: boolean;
  verifiedBadge?: VerifiedBadgeRecord | null;
  onOpenAdmin?: () => void;
  onAccountUpdated?: (profile: UserAccountProfile) => void;
}

const PROVIDER_LABELS: Record<AuthProviderType, string> = {
  password: 'Username & Password',
  google: 'Google Account',
  apple: 'Apple Account',
};

function GoogleMark() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

function AppleMark() {
  return (
    <svg
      className="h-4 w-4 shrink-0 fill-current"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43Zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45Z" />
    </svg>
  );
}

export function AuthModal({
  open,
  onClose,
  account,
  allowNewSignups = true,
  isOwnerAdmin = false,
  isGiftedAdmin = false,
  verifiedBadge = null,
  onOpenAdmin,
  onAccountUpdated,
}: AuthModalProps) {
  const [authTab, setAuthTab] = useState<'signup' | 'signin'>(() =>
    getRememberedAccounts().some((a) => a.provider === 'password')
      ? 'signin'
      : 'signup'
  );
  const [signupDisplayName, setSignupDisplayName] = useState('');
  const [usernameOrIdentifier, setUsernameOrIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [profileDisplayName, setProfileDisplayName] = useState('');
  const [profileUsername, setProfileUsername] = useState('');
  const [profileSaved, setProfileSaved] = useState(false);
  const [copiedUid, setCopiedUid] = useState(false);

  const [submitting, setSubmitting] = useState<'password' | 'google' | 'apple' | 'profile' | 'signout' | null>(null);
  const [errorDetail, setErrorDetail] = useState<AuthErrorDetail | null>(null);
  const [rememberedAccounts, setRememberedAccounts] = useState<RememberedAccountEntry[]>([]);

  useEffect(() => {
    if (!open) return;
    setErrorDetail(null);
    setProfileSaved(false);
    const savedList = getRememberedAccounts();
    setRememberedAccounts(savedList);
    if (!account) {
      if (savedList.some((a) => a.provider === 'password')) {
        setAuthTab('signin');
        const firstLocal = savedList.find((a) => a.provider === 'password');
        if (firstLocal?.username) {
          setUsernameOrIdentifier((prev) => prev || firstLocal.username || '');
        }
      }
    } else {
      setProfileDisplayName(account.displayName);
      setProfileUsername(account.username ?? '');
    }
  }, [open, account]);

  useEffect(() => {
    if (!open) return;
    const handleEsc = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [open, onClose]);

  if (!open) return null;

  const normalizedIdentifier = normalizeUsername(usernameOrIdentifier);
  const isOwnerQuoraAttempt = normalizedIdentifier === 'quora';

  const handlePasswordSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorDetail(null);

    if (authTab === 'signup') {
      if (!allowNewSignups && !isOwnerQuoraAttempt) {
        setErrorDetail({
          message:
            'New account registration is currently paused by the workspace owner.',
        });
        return;
      }
      const normalized = normalizeUsername(usernameOrIdentifier);
      if (!isValidUsernameFormat(normalized)) {
        setErrorDetail({
          message:
            'Username must be 3–24 characters using letters, numbers, _ or -.',
        });
        return;
      }
      if (password.length < 6) {
        setErrorDetail({
          message: 'Password must be at least 6 characters long.',
        });
        return;
      }

      setSubmitting('password');
      try {
        const cleanDisplay =
          signupDisplayName.trim().slice(0, 60) ||
          (normalized === 'quora' ? 'Quora' : normalized);
        const profile = await createAccountWithUsernamePassword({
          username: normalized,
          password,
          displayName: cleanDisplay,
        });
        onAccountUpdated?.(profile);
        setPassword('');
        setSignupDisplayName('');
        onClose();
      } catch (err) {
        setErrorDetail(formatAuthError(err));
      } finally {
        setSubmitting(null);
      }
      return;
    }

    // Sign in tab
    setSubmitting('password');
    try {
      const profile = await signInWithUsernameOrEmail({
        identifier: usernameOrIdentifier,
        password,
      });
      onAccountUpdated?.(profile);
      setPassword('');
      onClose();
    } catch (err) {
      setErrorDetail(formatAuthError(err));
    } finally {
      setSubmitting(null);
    }
  };

  const handleQuickCreateFromSignIn = async () => {
    if (submitting) return;
    const normalized = normalizeUsername(usernameOrIdentifier);
    if (isValidUsernameFormat(normalized) && password.length >= 6) {
      setSubmitting('password');
      setErrorDetail(null);
      try {
        const profile = await createAccountWithUsernamePassword({
          username: normalized,
          password,
          displayName: normalized === 'quora' ? 'Quora' : normalized,
        });
        onAccountUpdated?.(profile);
        setPassword('');
        onClose();
        return;
      } catch (err) {
        setErrorDetail(formatAuthError(err));
        return;
      } finally {
        setSubmitting(null);
      }
    }
    setAuthTab('signup');
    if (normalized === 'quora' && !signupDisplayName.trim()) {
      setSignupDisplayName('Quora');
    }
    setErrorDetail(null);
    document.getElementById('spark-auth-password')?.focus();
  };

  const handleGoogleSignIn = async (loginHint?: string) => {
    if (submitting) return;
    setErrorDetail(null);
    setSubmitting('google');
    try {
      const profile = await signInWithGoogleAccount(loginHint);
      onAccountUpdated?.(profile);
      onClose();
    } catch (err) {
      setErrorDetail(formatAuthError(err));
    } finally {
      setSubmitting(null);
    }
  };

  const handleAppleSignIn = async () => {
    if (submitting) return;
    setErrorDetail(null);
    setSubmitting('apple');
    try {
      const profile = await signInWithAppleAccount();
      onAccountUpdated?.(profile);
      onClose();
    } catch (err) {
      setErrorDetail(formatAuthError(err));
    } finally {
      setSubmitting(null);
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!account || submitting) return;
    setErrorDetail(null);
    setProfileSaved(false);
    setSubmitting('profile');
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
      setErrorDetail(formatAuthError(err));
    } finally {
      setSubmitting(null);
    }
  };

  const handleSignOut = async () => {
    if (submitting) return;
    setSubmitting('signout');
    setErrorDetail(null);
    try {
      await signOutAccount();
      onClose();
    } catch (err) {
      setErrorDetail(formatAuthError(err));
    } finally {
      setSubmitting(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="spark-account-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative max-h-[min(92dvh,740px)] w-full max-w-md overflow-y-auto rounded-3xl border border-slate-300 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close account modal"
          className="absolute top-4 right-4 z-10 inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
        >
          <X className="h-4 w-4" />
        </button>

        {account ? (
          <>
            {/* Signed-in Header */}
            <div className="border-b border-slate-200 px-5 py-4 pr-14 sm:px-6 sm:py-5 dark:border-slate-800">
              <h2
                id="spark-account-modal-title"
                className="font-display text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                Your Quora ID
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Synced across threads and AI tasks
              </p>
            </div>

            <div className="space-y-4 p-5 sm:space-y-5 sm:p-6">
              <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3 dark:border-slate-800 dark:bg-slate-950">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-sm font-semibold text-white">
                  {(account.displayName || 'Q').slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    <span className="truncate">{account.displayName}</span>
                    {(isOwnerAdmin || verifiedBadge) && (
                      <VerifiedBadge
                        label={isOwnerAdmin ? 'Verified Owner' : verifiedBadge?.label}
                        className="h-3.5 w-3.5 shrink-0"
                      />
                    )}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                    <span>{PROVIDER_LABELS[account.provider]}</span>
                    {account.username && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-slate-700 dark:text-slate-300">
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

              <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-950">
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Quora User ID
                  </div>
                  <div className="truncate font-mono text-xs text-slate-800 dark:text-slate-200">
                    {account.uid}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(account.uid).then(() => {
                      setCopiedUid(true);
                      setTimeout(() => setCopiedUid(false), 1600);
                    }).catch(() => {});
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  {copiedUid ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      <span>Copy ID</span>
                    </>
                  )}
                </button>
              </div>

              <form onSubmit={handleSaveProfile} className="space-y-3.5">
                <div>
                  <label
                    htmlFor="profile-display-name"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Display Name
                  </label>
                  <input
                    id="profile-display-name"
                    type="text"
                    required
                    maxLength={60}
                    value={profileDisplayName}
                    onChange={(e) => setProfileDisplayName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="profile-username"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Quora Username
                  </label>
                  <div className="relative mt-1">
                    <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 font-mono text-xs text-slate-400">
                      @
                    </span>
                    <input
                      id="profile-username"
                      type="text"
                      maxLength={24}
                      value={profileUsername}
                      onChange={(e) => setProfileUsername(e.target.value)}
                      placeholder="your_username"
                      className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-7 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
                    3–24 characters: lowercase letters, numbers, _ or -
                  </p>
                </div>

                {errorDetail && (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                    {errorDetail.message}
                  </div>
                )}

                {profileSaved && (
                  <div className="flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                    <Check className="h-3.5 w-3.5" />
                    <span>Quora ID updated</span>
                  </div>
                )}

                <div className="flex items-center justify-between gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    disabled={submitting !== null}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>{submitting === 'signout' ? 'Signing out...' : 'Sign Out'}</span>
                  </button>

                  <button
                    type="submit"
                    disabled={submitting !== null}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {submitting === 'profile' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <UserIcon className="h-3.5 w-3.5" />
                    )}
                    <span>Save Changes</span>
                  </button>
                </div>
              </form>

              {(isOwnerAdmin || isGiftedAdmin) && onOpenAdmin && (
                <button
                  type="button"
                  onClick={onOpenAdmin}
                  className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:hover:bg-slate-800"
                >
                  {isGiftedAdmin && !isOwnerAdmin ? (
                    <>
                      <Gift className="h-4 w-4 text-amber-500 dark:text-amber-400" />
                      <span>Open Gifted Admin Panel</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="h-4 w-4" />
                      <span>Open Owner Admin Panel</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </>
        ) : (
          /* Signed-out Welcome & Account Screen matching sketch */
          <div className="px-5 pt-8 pb-7 sm:px-9 sm:pt-10 sm:pb-9">
            <h2
              id="spark-account-modal-title"
              className="text-center font-display text-2xl leading-tight font-semibold tracking-tight text-slate-900 dark:text-slate-100"
            >
              Welcome to
              <br />
              Quora
            </h2>

            <div className="mt-6 grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-950">
              <button
                type="button"
                onClick={() => {
                  setAuthTab('signin');
                  setErrorDetail(null);
                }}
                className={`rounded-md py-1.5 text-xs font-semibold transition-colors ${
                  authTab === 'signin'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthTab('signup');
                  setErrorDetail(null);
                }}
                className={`rounded-md py-1.5 text-xs font-semibold transition-colors ${
                  authTab === 'signup'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Create Account
              </button>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {authTab === 'signup'
                  ? 'Pick a username & password — no Google required'
                  : 'Sign in with your Quora @username, display name, or email'}
              </p>
              {!isOwnerQuoraAttempt && (
                <button
                  type="button"
                  onClick={() => {
                    setUsernameOrIdentifier('quora');
                    if (authTab === 'signup' && !signupDisplayName.trim()) {
                      setSignupDisplayName('Quora');
                    }
                    setErrorDetail(null);
                    document.getElementById('spark-auth-password')?.focus();
                  }}
                  className="text-[11px] font-semibold text-blue-600 hover:underline dark:text-blue-400 whitespace-nowrap shrink-0"
                >
                  Use @quora
                </button>
              )}
            </div>

            <form onSubmit={handlePasswordSubmit} className="mt-3 space-y-3">
              {authTab === 'signup' && (
                <div>
                  <label htmlFor="spark-auth-displayname" className="sr-only">
                    Display Name (optional)
                  </label>
                  <input
                    id="spark-auth-displayname"
                    type="text"
                    maxLength={60}
                    autoComplete="name"
                    value={signupDisplayName}
                    onChange={(e) => setSignupDisplayName(e.target.value)}
                    placeholder="Display Name (optional)"
                    className="w-full rounded-none border border-slate-400 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-500 focus:border-slate-900 focus:outline-none dark:border-slate-600 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-slate-300"
                  />
                </div>
              )}

              <div>
                <label htmlFor="spark-auth-username" className="sr-only">
                  {authTab === 'signup' ? 'Username' : 'Username or Email'}
                </label>
                <input
                  id="spark-auth-username"
                  type="text"
                  required
                  autoComplete="username"
                  value={usernameOrIdentifier}
                  onChange={(e) => setUsernameOrIdentifier(e.target.value)}
                  placeholder={authTab === 'signup' ? 'Username (e.g. quora or study_1)' : 'Username (e.g. @quora) or Email'}
                  className="w-full rounded-none border border-slate-400 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-500 focus:border-slate-900 focus:outline-none dark:border-slate-600 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-slate-300"
                />
              </div>

              <div className="relative">
                <label htmlFor="spark-auth-password" className="sr-only">
                  Password
                </label>
                <input
                  id="spark-auth-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={authTab === 'signup' ? 6 : undefined}
                  autoComplete={
                    authTab === 'signup' ? 'new-password' : 'current-password'
                  }
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={authTab === 'signup' ? 'Password (min 6 chars)' : 'Password'}
                  className="w-full rounded-none border border-slate-400 bg-white py-2.5 pr-10 pl-3.5 text-sm text-slate-900 placeholder:text-slate-500 focus:border-slate-900 focus:outline-none dark:border-slate-600 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-slate-300"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  {showPassword ? (
                    <EyeOff className="h-3.5 w-3.5" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>

              {errorDetail && (
                <div className="space-y-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                  <p>{errorDetail.message}</p>
                  {errorDetail.canQuickCreate && (
                    <button
                      type="button"
                      disabled={submitting !== null}
                      onClick={() => void handleQuickCreateFromSignIn()}
                      className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
                    >
                      <span>Create this Quora account now</span>
                    </button>
                  )}
                  {authTab === 'signup' &&
                    (errorDetail.message.toLowerCase().includes('already') ||
                      errorDetail.message.toLowerCase().includes('sign in')) && (
                      <button
                        type="button"
                        onClick={() => {
                          setAuthTab('signin');
                          setErrorDetail(null);
                        }}
                        className="inline-flex items-center font-semibold text-red-800 underline hover:no-underline dark:text-red-200"
                      >
                        Switch to Sign In instead
                      </button>
                    )}
                  {errorDetail.consoleUrl && (
                    <a
                      href={errorDetail.consoleUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-red-800 underline hover:no-underline dark:text-red-200"
                    >
                      <span>Open Firebase Authentication Providers</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              )}

              {authTab === 'signup' && !allowNewSignups && !isOwnerQuoraAttempt && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
                  New account registration is currently paused by the workspace owner. Existing accounts can still sign in.
                </div>
              )}

              <button
                type="submit"
                disabled={
                  submitting !== null ||
                  (authTab === 'signup' && !allowNewSignups && !isOwnerQuoraAttempt)
                }
                className="flex w-full items-center justify-center gap-2 rounded-md bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
              >
                {submitting === 'password' && (
                  <Loader2 className="h-4 w-4 animate-spin" />
                )}
                <span>
                  {authTab === 'signup' ? 'Create Account' : 'Sign In'}
                </span>
              </button>
            </form>

            <div className="my-5 text-center text-xs font-medium text-slate-500 dark:text-slate-400">
              Or continue with Google / Apple
            </div>

            {rememberedAccounts.length > 0 && (
              <div className="mb-4 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                <div className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  Remembered Accounts
                </div>
                <div className="space-y-1.5">
                  {rememberedAccounts.map((saved) => (
                    <div key={saved.uid} className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={submitting !== null}
                        onClick={() => {
                          if (saved.provider === 'google') {
                            void handleGoogleSignIn(saved.email);
                          } else {
                            setAuthTab('signin');
                            setUsernameOrIdentifier(
                              saved.username || saved.email || saved.displayName
                            );
                            setErrorDetail(null);
                            document.getElementById('spark-auth-password')?.focus();
                          }
                        }}
                        className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-left text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          {saved.provider === 'google' ? (
                            <GoogleMark />
                          ) : (
                            <UserIcon className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />
                          )}
                          <span className="truncate font-semibold">{saved.displayName}</span>
                          {saved.username ? (
                            <span className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                              @{saved.username}
                            </span>
                          ) : saved.email ? (
                            <span className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                              {saved.email}
                            </span>
                          ) : null}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          forgetRememberedAccount(saved.uid);
                          setRememberedAccounts((prev) =>
                            prev.filter((item) => item.uid !== saved.uid)
                          );
                        }}
                        title={`Remove ${saved.displayName}`}
                        aria-label={`Remove remembered account ${saved.displayName}`}
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-3">
              <button
                type="button"
                onClick={() => void handleGoogleSignIn()}
                disabled={submitting !== null}
                className="flex w-full items-center justify-between rounded-full border border-slate-400 bg-white px-5 py-2.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-600 dark:bg-slate-950 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                <span>Continue / Sign Up with Google</span>
                {submitting === 'google' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <GoogleMark />
                )}
              </button>

              <button
                type="button"
                onClick={() => void handleAppleSignIn()}
                disabled={submitting !== null}
                className="flex w-full items-center justify-between rounded-full border border-slate-400 bg-white px-5 py-2.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-600 dark:bg-slate-950 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                <span>Continue with Apple Id</span>
                {submitting === 'apple' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <AppleMark />
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
