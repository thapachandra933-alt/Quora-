import type { ChatLinkPlatform } from '../types';

export function isSafeHttpUrl(rawUrl: string | undefined | null): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function safeDomainLabel(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    return parsed.hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return rawUrl;
  }
}

export function isValidYoutubeVideoId(id: string | undefined | null): id is string {
  return typeof id === 'string' && /^[A-Za-z0-9_-]{11}$/.test(id);
}

export function getPlatformDisplayMeta(platform?: ChatLinkPlatform): {
  label: string;
  badgeClass: string;
} {
  switch (platform) {
    case 'youtube':
      return {
        label: 'YouTube',
        badgeClass:
          'bg-red-500/10 text-red-600 border-red-500/20 dark:bg-red-500/15 dark:text-red-400 dark:border-red-500/30',
      };
    case 'facebook':
      return {
        label: 'Facebook',
        badgeClass:
          'bg-blue-600/10 text-blue-700 border-blue-600/20 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30',
      };
    case 'tiktok':
      return {
        label: 'TikTok',
        badgeClass:
          'bg-slate-900/10 text-slate-900 border-slate-900/20 dark:bg-white/10 dark:text-slate-100 dark:border-white/20',
      };
    case 'instagram':
      return {
        label: 'Instagram',
        badgeClass:
          'bg-pink-500/10 text-pink-600 border-pink-500/20 dark:bg-pink-500/15 dark:text-pink-400 dark:border-pink-500/30',
      };
    case 'vimeo':
      return {
        label: 'Vimeo',
        badgeClass:
          'bg-cyan-500/10 text-cyan-700 border-cyan-500/20 dark:bg-cyan-500/15 dark:text-cyan-300 dark:border-cyan-500/30',
      };
    case 'dailymotion':
      return {
        label: 'Dailymotion',
        badgeClass:
          'bg-sky-500/10 text-sky-700 border-sky-500/20 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/30',
      };
    case 'twitch':
      return {
        label: 'Twitch',
        badgeClass:
          'bg-purple-500/10 text-purple-700 border-purple-500/20 dark:bg-purple-500/15 dark:text-purple-300 dark:border-purple-500/30',
      };
    case 'x':
      return {
        label: 'X / Twitter',
        badgeClass:
          'bg-slate-700/10 text-slate-800 border-slate-700/20 dark:bg-slate-200/10 dark:text-slate-200 dark:border-slate-200/20',
      };
    case 'reddit':
      return {
        label: 'Reddit',
        badgeClass:
          'bg-orange-500/10 text-orange-700 border-orange-500/20 dark:bg-orange-500/15 dark:text-orange-400 dark:border-orange-500/30',
      };
    case 'github':
      return {
        label: 'GitHub',
        badgeClass:
          'bg-slate-800/10 text-slate-800 border-slate-800/20 dark:bg-slate-200/10 dark:text-slate-200 dark:border-slate-200/20',
      };
    case 'wikipedia':
      return {
        label: 'Wikipedia',
        badgeClass:
          'bg-slate-500/10 text-slate-700 border-slate-500/20 dark:bg-slate-400/15 dark:text-slate-300 dark:border-slate-400/30',
      };
    default:
      return {
        label: 'Website',
        badgeClass:
          'bg-emerald-500/10 text-emerald-700 border-emerald-500/20 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
      };
  }
}
