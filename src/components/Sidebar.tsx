import { useMemo, useState } from 'react';
import {
  BookOpen,
  Bot,
  Check,
  CheckSquare,
  Film,
  Gamepad2,
  Gift,
  Hammer,
  Languages,
  ListChecks,
  MessageSquare,
  Moon,
  Pencil,
  PenTool,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  User,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { VerifiedBadge } from './VerifiedBadge';
import type {
  Thread,
  UserAccountProfile,
  VerifiedBadgeRecord,
  WorkspaceView,
} from '../types';

interface SidebarProps {
  threads: Thread[];
  activeThreadId: string;
  activeView: WorkspaceView;
  onSelectView: (view: WorkspaceView) => void;
  onSelectThread: (id: string) => void;
  onNewThread: () => void;
  onRenameThread: (id: string, title: string) => void;
  onDeleteThread: (id: string) => void;
  theme: 'light' | 'dark' | 'galaxy';
  onSetTheme?: (theme: 'light' | 'dark' | 'galaxy') => void;
  onToggleTheme: () => void;
  purpleGalaxy?: boolean;
  account: UserAccountProfile | null;
  authReady: boolean;
  isOwnerAdmin?: boolean;
  isGiftedAdmin?: boolean;
  allFeaturesUnlocked?: boolean;
  adminPassExpiresAtMs?: number | null;
  sparkUpgraded?: boolean;
  verifiedBadge?: VerifiedBadgeRecord | null;
  onOpenAuth: () => void;
  onOpenSettings: () => void;
  onOpenBalance?: () => void;
  friendsUnreadCount?: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

function getDateBucket(timestamp: number): 'Today' | 'Previous 7 Days' | 'Earlier' {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const sevenDaysAgo = startOfToday - 7 * 24 * 60 * 60 * 1000;

  if (timestamp >= startOfToday) return 'Today';
  if (timestamp >= sevenDaysAgo) return 'Previous 7 Days';
  return 'Earlier';
}

export function Sidebar({
  threads,
  activeThreadId,
  activeView,
  onSelectView,
  onSelectThread,
  onNewThread,
  onRenameThread,
  onDeleteThread,
  theme,
  onSetTheme,
  onToggleTheme,
  purpleGalaxy = false,
  account,
  authReady,
  isOwnerAdmin = false,
  isGiftedAdmin = false,
  allFeaturesUnlocked = false,
  adminPassExpiresAtMs = null,
  sparkUpgraded = false,
  verifiedBadge = null,
  onOpenAuth: _onOpenAuth,
  onOpenSettings,
  onOpenBalance,
  friendsUnreadCount = 0,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');

  const filteredThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const sorted = [...threads].sort((a, b) => b.updatedAt - a.updatedAt);
    if (!q) return sorted;
    return sorted.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.messages.some((m) => m.text.toLowerCase().includes(q))
    );
  }, [threads, searchQuery]);

  const grouped = useMemo(() => {
    const buckets: Record<'Today' | 'Previous 7 Days' | 'Earlier', Thread[]> = {
      Today: [],
      'Previous 7 Days': [],
      Earlier: [],
    };
    for (const thread of filteredThreads) {
      buckets[getDateBucket(thread.updatedAt)].push(thread);
    }
    return buckets;
  }, [filteredThreads]);

  const startRename = (thread: Thread) => {
    setEditingId(thread.id);
    setEditValue(thread.title);
  };

  const commitRename = (id: string) => {
    const trimmed = editValue.trim();
    if (trimmed) {
      onRenameThread(id, trimmed);
    }
    setEditingId(null);
  };

  const primaryMenuItems: Array<{
    id: WorkspaceView;
    label: string;
    icon: typeof BookOpen;
  }> = [
    { id: 'chat', label: 'Quotam AI', icon: Bot },
    { id: 'dictionary', label: 'Dictionary', icon: BookOpen },
    { id: 'translator', label: 'Translator', icon: Languages },
    { id: 'media', label: 'AI photo & video', icon: Film },
    { id: 'games', label: 'Arcade', icon: Gamepad2 },
    { id: 'abuse', label: 'Admin Abuse', icon: Zap },
  ];

  const secondaryMenuItems: Array<{
    id: WorkspaceView;
    label: string;
    icon: typeof MessageSquare;
    badgeCount?: number;
  }> = [
    { id: 'build', label: 'Build Apps', icon: Hammer },
    { id: 'tasks', label: 'Tasks', icon: CheckSquare },
    { id: 'summarizer', label: 'Summary', icon: ListChecks },
    { id: 'content', label: 'Content', icon: PenTool },
    { id: 'friends', label: 'Friends', icon: Users, badgeCount: friendsUnreadCount },
  ];

  const sidebarContent = (
    <aside
      className={`flex h-full w-[min(276px,86vw)] shrink-0 flex-col border-r ${
        purpleGalaxy
          ? 'galaxy-sidebar border-purple-400/25 text-purple-50'
          : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
      }`}
    >
      {/* Brand header matching sketch */}
      <div
        className={`flex h-14 shrink-0 items-center justify-between border-b px-4 ${
          purpleGalaxy
            ? 'border-purple-400/20'
            : 'border-slate-200 dark:border-slate-800'
        }`}
      >
        <span
          className={`font-display text-xl font-bold tracking-tight whitespace-nowrap shrink-0 ${
            purpleGalaxy
              ? 'text-white'
              : 'text-slate-900 dark:text-slate-100'
          }`}
        >
          Quotam AI
        </span>
        <button
          type="button"
          onClick={onCloseMobile}
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          aria-label="Close navigation"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Scrollable Navigation + Admin Panel + New Thread CTA + Thread History */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="space-y-3 p-3">
          {/* Primary stacked rows matching Sketch 6 */}
          <nav
            aria-label="Primary Quora tools"
            className={`divide-y overflow-hidden rounded-xl border ${
              purpleGalaxy
                ? 'divide-purple-400/20 border-purple-400/25 bg-purple-950/35'
                : 'divide-slate-200 border-slate-200 bg-slate-50/70 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-950'
            }`}
          >
            {primaryMenuItems.map((item) => {
              const Icon = item.icon;
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectView(item.id);
                    onCloseMobile();
                  }}
                  className={`flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? purpleGalaxy
                        ? 'bg-purple-600/60 text-white'
                        : 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                      : purpleGalaxy
                        ? 'text-purple-100 hover:bg-purple-900/40'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Compact Workspace grid */}
          <div
            role="tablist"
            aria-label="Workspace views"
            className={`grid grid-cols-2 gap-1 rounded-lg p-1 ${
              purpleGalaxy
                ? 'bg-purple-950/50'
                : 'bg-slate-100 dark:bg-slate-950'
            }`}
          >
            {secondaryMenuItems.map((item) => {
              const Icon = item.icon;
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    onSelectView(item.id);
                    onCloseMobile();
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                      : purpleGalaxy
                        ? 'text-purple-200/80 hover:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{item.label}</span>
                  {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                    <span className="rounded bg-blue-600 px-1 py-0.5 text-[10px] font-bold leading-none text-white tabular-nums">
                      {item.badgeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Admin Panel button matching sketch */}
          {(isOwnerAdmin || isGiftedAdmin) && (
            <button
              type="button"
              onClick={() => {
                onSelectView('admin');
                onCloseMobile();
              }}
              className={`flex w-full items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeView === 'admin'
                  ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                  : purpleGalaxy
                    ? 'border-purple-400/35 bg-purple-950/50 text-purple-100 hover:bg-purple-900/50'
                    : 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              {isGiftedAdmin && !isOwnerAdmin ? (
                <>
                  <Gift className="h-3.5 w-3.5 shrink-0 text-amber-500 dark:text-amber-400" />
                  <span>
                    {allFeaturesUnlocked
                      ? 'Full Admin Panel'
                      : adminPassExpiresAtMs
                        ? 'Admin Pass Panel'
                        : 'Gifted Admin Panel'}
                  </span>
                </>
              ) : (
                <>
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                  <span>Admin Panel</span>
                </>
              )}
            </button>
          )}

          {/* + New thread button */}
          <button
            type="button"
            onClick={() => {
              onSelectView('chat');
              onNewThread();
              onCloseMobile();
            }}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4 shrink-0" />
            <span>New thread</span>
          </button>

          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search threads..."
              aria-label="Search threads"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500 dark:focus:bg-slate-900"
            />
          </div>
        </div>

        {/* Thread History */}
        <div className="px-2 pb-4">
          {filteredThreads.length === 0 ? (
            <div className="px-3 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              No matching threads found.
            </div>
          ) : (
            (['Today', 'Previous 7 Days', 'Earlier'] as const).map((bucket) => {
              const list = grouped[bucket];
              if (list.length === 0) return null;
              return (
                <div key={bucket} className="mt-3 first:mt-1">
                  <div className="px-2.5 pb-1 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                    {bucket}
                  </div>
                  <ul className="space-y-0.5">
                    {list.map((thread) => {
                      const isActive = thread.id === activeThreadId;
                      const isEditing = editingId === thread.id;
                      const msgCount = thread.messages.length;

                      return (
                        <li key={thread.id} className="group relative">
                          {isEditing ? (
                            <div className="flex items-center gap-1 rounded-lg border border-blue-500 bg-white px-2 py-1.5 dark:bg-slate-950">
                              <input
                                type="text"
                                value={editValue}
                                onChange={(e) => setEditValue(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') commitRename(thread.id);
                                  if (e.key === 'Escape') setEditingId(null);
                                }}
                                autoFocus
                                className="min-w-0 flex-1 bg-transparent text-xs font-medium text-slate-900 focus:outline-none dark:text-slate-100"
                              />
                              <button
                                type="button"
                                onClick={() => commitRename(thread.id)}
                                className="rounded p-1 text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-slate-800"
                                aria-label="Save thread title"
                              >
                                <Check className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ) : (
                            <div
                              className={`flex items-center justify-between rounded-lg px-2.5 py-2 transition-colors ${
                                isActive
                                  ? purpleGalaxy
                                    ? 'bg-purple-800/45 text-white'
                                    : 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-100'
                                  : purpleGalaxy
                                    ? 'text-purple-100/80 hover:bg-purple-900/35 hover:text-white'
                                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-100'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  onSelectThread(thread.id);
                                  onCloseMobile();
                                }}
                                className="min-w-0 flex-1 text-left focus-visible:outline-2 focus-visible:outline-blue-500"
                              >
                                <div className="truncate text-[13px] font-medium">
                                  {thread.title}
                                </div>
                                <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                                  <span className="shrink-0">
                                    {msgCount} {msgCount === 1 ? 'message' : 'messages'}
                                  </span>
                                </div>
                              </button>

                              <div className="ml-1 flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    startRename(thread);
                                  }}
                                  className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                                  aria-label="Rename thread"
                                >
                                  <Pencil className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onDeleteThread(thread.id);
                                  }}
                                  className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/60 dark:hover:text-red-400"
                                  aria-label="Delete thread"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Footer matching Sketch 6: [ Q ] square badge + check mark + account/upgrade/theme */}
      <div
        className={`shrink-0 space-y-2.5 border-t p-3 ${
          purpleGalaxy
            ? 'border-purple-400/20'
            : 'border-slate-200 dark:border-slate-800'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            onOpenSettings();
            onCloseMobile();
          }}
          disabled={!authReady}
          title="Open Settings"
          aria-label={account ? `${account.displayName} settings` : 'Open Settings'}
          className={`flex w-full items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition-colors disabled:opacity-60 ${
            purpleGalaxy
              ? 'border-purple-400/25 bg-purple-950/45 hover:bg-purple-900/50'
              : 'border-slate-200 bg-slate-50 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:hover:bg-slate-800'
          }`}
        >
          {/* Bordered Square Q mark matching Sketch 6 */}
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border-2 font-display text-base font-extrabold tracking-tight ${
              purpleGalaxy
                ? 'border-purple-300/70 bg-purple-700/40 text-white'
                : account
                  ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                  : 'border-slate-700 bg-white text-slate-900 dark:border-slate-300 dark:bg-slate-900 dark:text-white'
            }`}
          >
            {account ? (account.displayName || 'Q').slice(0, 1).toUpperCase() : 'Q'}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
              <span className="truncate">
                {account
                  ? isOwnerAdmin
                    ? `${account.displayName} · Owner`
                    : account.displayName
                  : 'Quora Workspace'}
              </span>
              {isOwnerAdmin || verifiedBadge ? (
                <VerifiedBadge
                  label={isOwnerAdmin ? 'Quora · Owner' : verifiedBadge?.label}
                  className="h-4 w-4 shrink-0"
                />
              ) : (
                <span
                  aria-label="Verified Quora badge"
                  className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-slate-400 text-slate-600 dark:border-slate-500 dark:text-slate-300"
                >
                  <Check className="h-2.5 w-2.5" />
                </span>
              )}
            </div>
            <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
              {isOwnerAdmin
                ? 'Real Owner (Quora) · Free'
                : sparkUpgraded
                  ? 'Quantum / Spark Active'
                  : account
                    ? account.username
                      ? `@${account.username}`
                      : account.email || 'Free Tier · Upgrade to Quantum'
                    : (
                      <span className="inline-flex items-center gap-1">
                        <User className="h-3 w-3" />
                        <span>Settings &amp; Quora ID</span>
                      </span>
                    )}
            </div>
          </div>
          <Settings className="h-4 w-4 shrink-0 text-slate-400" />
        </button>

        {!isOwnerAdmin && !sparkUpgraded && onOpenBalance && (
          <button
            type="button"
            onClick={() => {
              onOpenBalance();
              onCloseMobile();
            }}
            className="flex w-full items-center justify-between rounded-lg border border-indigo-200 bg-indigo-50/80 px-3 py-2 text-left text-xs font-semibold text-indigo-900 transition-colors hover:bg-indigo-100 dark:border-indigo-900/60 dark:bg-indigo-950/40 dark:text-indigo-200 dark:hover:bg-indigo-950/70"
          >
            <span>Upgrade to Quantum</span>
            <span className="font-mono text-[11px]">$4.99</span>
          </button>
        )}

        <div
          role="group"
          aria-label="Theme preference"
          className={`grid grid-cols-3 gap-1 rounded-lg p-1 ${
            purpleGalaxy
              ? 'bg-purple-950/60'
              : 'bg-slate-100 dark:bg-slate-950'
          }`}
        >
          <button
            type="button"
            onClick={() =>
              onSetTheme ? onSetTheme('light') : theme !== 'light' && onToggleTheme()
            }
            className={`inline-flex items-center justify-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              theme === 'light'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                : 'text-slate-500 hover:text-slate-900 dark:text-purple-200/75 dark:hover:text-white'
            }`}
          >
            <Sun className="h-3.5 w-3.5" />
            <span>Light</span>
          </button>
          <button
            type="button"
            onClick={() =>
              onSetTheme ? onSetTheme('dark') : theme !== 'dark' && onToggleTheme()
            }
            className={`inline-flex items-center justify-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              theme === 'dark'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                : 'text-slate-500 hover:text-slate-900 dark:text-purple-200/75 dark:hover:text-white'
            }`}
          >
            <Moon className="h-3.5 w-3.5" />
            <span>Dark</span>
          </button>
          <button
            type="button"
            onClick={() => (onSetTheme ? onSetTheme('galaxy') : onToggleTheme())}
            className={`inline-flex items-center justify-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              theme === 'galaxy'
                ? 'bg-purple-600 text-white shadow-xs'
                : 'text-slate-500 hover:text-slate-900 dark:text-purple-200/75 dark:hover:text-white'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Galaxy</span>
          </button>
        </div>
      </div>
    </aside>
  );

  if (!mobileOpen) return null;

  return (
    <div className="fixed inset-0 z-40 flex">
      <div
        className="fixed inset-0 bg-slate-950/35 backdrop-blur-[1px]"
        onClick={onCloseMobile}
        aria-hidden="true"
      />
      <div className="relative z-10 h-full shadow-xl">{sidebarContent}</div>
    </div>
  );
}
