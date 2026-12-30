import dns from 'dns/promises';
import net from 'net';

export type LinkPlatform =
  | 'youtube'
  | 'facebook'
  | 'tiktok'
  | 'instagram'
  | 'vimeo'
  | 'dailymotion'
  | 'twitch'
  | 'x'
  | 'reddit'
  | 'github'
  | 'wikipedia'
  | 'web';

export interface InspectedLinkData {
  url: string;
  finalUrl: string;
  domain: string;
  platform: LinkPlatform;
  kind: 'video' | 'website';
  title: string;
  description: string;
  siteName: string;
  author?: string;
  thumbnailUrl?: string;
  youtubeVideoId?: string;
  contentSnippet: string;
  headings: string[];
  openedStatus: 'opened' | 'partial' | 'blocked';
  statusCode?: number;
  contentType?: string;
  errorNote?: string;
}

const MAX_BODY_BYTES = 512 * 1024;
const MAX_REDIRECTS = 4;
const FETCH_TIMEOUT_MS = 8500;
const MAX_TEXT_SNIPPET = 9000;

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
  '169.254.169.254',
]);

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && (parts[2] === 0 || parts[2] === 2)) return true;
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
  if (a === 198 && b === 51 && parts[2] === 100) return true;
  if (a === 203 && b === 0 && parts[2] === 113) return true;
  if (a >= 224) return true; // multicast & reserved
  return false;
}

function isPrivateOrReservedIp(address: string): boolean {
  const clean = address.trim().toLowerCase();
  const ipVersion = net.isIP(clean);
  if (ipVersion === 4) {
    return isPrivateOrReservedIpv4(clean);
  }
  if (ipVersion === 6) {
    if (clean === '::' || clean === '::1') return true;
    // IPv4-mapped IPv6 address (e.g. ::ffff:127.0.0.1)
    if (clean.startsWith('::ffff:')) {
      const mapped = clean.slice('::ffff:'.length);
      if (net.isIP(mapped) === 4) {
        return isPrivateOrReservedIpv4(mapped);
      }
      return true;
    }
    if (
      clean.startsWith('fc') ||
      clean.startsWith('fd') || // ULA fc00::/7
      clean.startsWith('fe8') ||
      clean.startsWith('fe9') ||
      clean.startsWith('fea') ||
      clean.startsWith('feb') || // link-local fe80::/10
      clean.startsWith('ff') // multicast
    ) {
      return true;
    }
    return false;
  }
  return true;
}

export function normalizeAndValidatePublicUrl(rawUrl: string): URL | null {
  let candidate = String(rawUrl || '').trim();
  if (!candidate || candidate.length > 2048) return null;

  // Strip surrounding angle brackets or trailing sentence punctuation
  candidate = candidate.replace(/^<+|>+$/g, '').replace(/[),.;!?]+$/, '');
  if (!/^https?:\/\//i.test(candidate)) {
    if (/^(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/.*)?$/i.test(candidate)) {
      candidate = `https://${candidate}`;
    } else {
      return null;
    }
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }
  if (parsed.username || parsed.password) {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || !host.includes('.') && net.isIP(host) === 0) {
    return null;
  }
  if (
    BLOCKED_HOSTNAMES.has(host) ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return null;
  }
  if (net.isIP(host) !== 0 && isPrivateOrReservedIp(host)) {
    return null;
  }

  return parsed;
}

async function verifyHostResolvesPublic(hostname: string): Promise<boolean> {
  const cleanHost = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (BLOCKED_HOSTNAMES.has(cleanHost)) return false;
  if (net.isIP(cleanHost) !== 0) {
    return !isPrivateOrReservedIp(cleanHost);
  }
  try {
    const records = await dns.lookup(cleanHost, { all: true, verbatim: true });
    if (!records || records.length === 0) return false;
    return records.every((rec) => !isPrivateOrReservedIp(rec.address));
  } catch {
    return false;
  }
}

export function extractYoutubeVideoId(rawUrl: string): string | undefined {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return undefined;
  }
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
  let id = '';
  if (host === 'youtu.be') {
    id = parsed.pathname.split('/').filter(Boolean)[0] || '';
  } else if (host === 'youtube.com' || host === 'youtube-nocookie.com' || host === 'music.youtube.com') {
    if (parsed.pathname === '/watch') {
      id = parsed.searchParams.get('v') || '';
    } else if (
      parsed.pathname.startsWith('/shorts/') ||
      parsed.pathname.startsWith('/embed/') ||
      parsed.pathname.startsWith('/live/')
    ) {
      id = parsed.pathname.split('/').filter(Boolean)[1] || '';
    }
  }
  return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : undefined;
}

export function detectLinkPlatform(rawUrl: string): {
  platform: LinkPlatform;
  kind: 'video' | 'website';
  domain: string;
  youtubeVideoId?: string;
} {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { platform: 'web', kind: 'website', domain: rawUrl };
  }
  const domain = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const pathLower = parsed.pathname.toLowerCase();
  const youtubeVideoId = extractYoutubeVideoId(rawUrl);

  if (
    domain === 'youtube.com' ||
    domain.endsWith('.youtube.com') ||
    domain === 'youtu.be' ||
    domain === 'youtube-nocookie.com'
  ) {
    const isVideo =
      Boolean(youtubeVideoId) ||
      pathLower.includes('/watch') ||
      pathLower.includes('/shorts/') ||
      pathLower.includes('/live/') ||
      pathLower.includes('/playlist');
    return { platform: 'youtube', kind: isVideo ? 'video' : 'website', domain, youtubeVideoId };
  }
  if (
    domain === 'facebook.com' ||
    domain.endsWith('.facebook.com') ||
    domain === 'fb.watch' ||
    domain === 'fb.com'
  ) {
    const isVideo =
      domain === 'fb.watch' ||
      pathLower.includes('/watch') ||
      pathLower.includes('/video') ||
      pathLower.includes('/reel') ||
      pathLower.includes('/share/v/') ||
      pathLower.includes('/share/r/') ||
      parsed.searchParams.has('v');
    return { platform: 'facebook', kind: isVideo ? 'video' : 'website', domain };
  }
  if (domain === 'tiktok.com' || domain.endsWith('.tiktok.com') || domain === 'vm.tiktok.com') {
    return { platform: 'tiktok', kind: 'video', domain };
  }
  if (domain === 'instagram.com' || domain.endsWith('.instagram.com')) {
    const isVideo = pathLower.includes('/reel') || pathLower.includes('/tv/') || pathLower.includes('/p/');
    return { platform: 'instagram', kind: isVideo ? 'video' : 'website', domain };
  }
  if (domain === 'vimeo.com' || domain.endsWith('.vimeo.com')) {
    return { platform: 'vimeo', kind: /\/\d+/.test(pathLower) ? 'video' : 'website', domain };
  }
  if (domain === 'dailymotion.com' || domain.endsWith('.dailymotion.com') || domain === 'dai.ly') {
    return { platform: 'dailymotion', kind: pathLower.includes('/video') || domain === 'dai.ly' ? 'video' : 'website', domain };
  }
  if (domain === 'twitch.tv' || domain.endsWith('.twitch.tv')) {
    return { platform: 'twitch', kind: 'video', domain };
  }
  if (domain === 'x.com' || domain === 'twitter.com' || domain.endsWith('.x.com') || domain.endsWith('.twitter.com')) {
    return { platform: 'x', kind: pathLower.includes('/video') ? 'video' : 'website', domain };
  }
  if (domain === 'reddit.com' || domain.endsWith('.reddit.com') || domain === 'redd.it') {
    return { platform: 'reddit', kind: 'website', domain };
  }
  if (domain === 'github.com' || domain.endsWith('.github.com')) {
    return { platform: 'github', kind: 'website', domain };
  }
  if (domain === 'wikipedia.org' || domain.endsWith('.wikipedia.org')) {
    return { platform: 'wikipedia', kind: 'website', domain };
  }
  return { platform: 'web', kind: 'website', domain };
}

export function extractUrlsFromText(text: string, maxUrls = 3): string[] {
  const input = String(text || '');
  const found: string[] = [];
  const seen = new Set<string>();

  const pushCandidate = (raw: string) => {
    const cleaned = raw.trim().replace(/^[<([{"'`]+|[>)\]}"'`,.;!?]+$/g, '');
    const validated = normalizeAndValidatePublicUrl(cleaned);
    if (!validated) return;
    const href = validated.href;
    if (seen.has(href)) return;
    seen.add(href);
    found.push(href);
  };

  // Explicit http(s) URLs first
  const explicitMatches = input.match(/https?:\/\/[^\s<>"'`]+/gi) || [];
  for (const m of explicitMatches) {
    pushCandidate(m);
    if (found.length >= maxUrls) return found;
  }

  // Common bare URLs like www.example.com, youtu.be/abc, youtube.com/watch?v=..., fb.watch/...
  const bareMatches =
    input.match(
      /\b(?:www\.[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/[^\s<>"'`]*)?|(?:youtu\.be|fb\.watch|vm\.tiktok\.com|dai\.ly)\/[^\s<>"'`]+|(?:youtube\.com|m\.youtube\.com|facebook\.com|m\.facebook\.com|instagram\.com|tiktok\.com|vimeo\.com|dailymotion\.com|twitch\.tv|github\.com|reddit\.com|x\.com|twitter\.com|wikipedia\.org)\/[^\s<>"'`]*)/gi
    ) || [];
  for (const m of bareMatches) {
    pushCandidate(m);
    if (found.length >= maxUrls) return found;
  }

  return found;
}

export function looksLikeWebsiteOrVideoLinkRequest(text: string): boolean {
  const clean = String(text || '').trim().toLowerCase();
  if (!clean) return false;
  if (extractUrlsFromText(clean, 1).length > 0) return true;
  if (
    /\b(youtube|youtu\.be|facebook|fb\.watch|tiktok|instagram|vimeo|dailymotion|twitch)\b/.test(clean) &&
    /\b(video|videos|link|links|url|website|site|channel|reel|reels|short|shorts|watch|find|give|send|show|share|search)\b/.test(clean)
  ) {
    return true;
  }
  if (
    /\b(video link|video links|official website|official site|website link|web link|send link|give me link|give link|share link|find link|find website|find site|link of|link for|link to|url of|url for|open link|check link|what(?:'s| is) inside|what is in this|read this link|summarize this link|open this url)\b/.test(
      clean
    )
  ) {
    return true;
  }
  if (
    /\b(website|site|webpage|portal)\b/.test(clean) &&
    /\b(official|real|existing|login|sign in|download|watch|where|url|link|address|visit|go to)\b/.test(clean)
  ) {
    return true;
  }
  return false;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex: string) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code < 0x110000
        ? String.fromCodePoint(code)
        : '';
    })
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000
        ? String.fromCodePoint(code)
        : '';
    });
}

function parseMetaContent(html: string, attrName: 'property' | 'name', attrValue: string): string {
  const escaped = attrValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re1 = new RegExp(
    `<meta[^>]*${attrName}\\s*=\\s*["']${escaped}["'][^>]*content\\s*=\\s*["']([^"']*)["'][^>]*>`,
    'i'
  );
  const m1 = re1.exec(html);
  if (m1?.[1]) return decodeHtmlEntities(m1[1]).trim();
  const re2 = new RegExp(
    `<meta[^>]*content\\s*=\\s*["']([^"']*)["'][^>]*${attrName}\\s*=\\s*["']${escaped}["'][^>]*>`,
    'i'
  );
  const m2 = re2.exec(html);
  if (m2?.[1]) return decodeHtmlEntities(m2[1]).trim();
  return '';
}

function extractSafeThumbnail(candidate: string | undefined, baseUrl: string): string | undefined {
  if (!candidate) return undefined;
  try {
    const resolved = new URL(candidate, baseUrl);
    if (resolved.protocol !== 'https:' && resolved.protocol !== 'http:') return undefined;
    const host = resolved.hostname.toLowerCase();
    if (BLOCKED_HOSTNAMES.has(host) || (net.isIP(host) !== 0 && isPrivateOrReservedIp(host))) {
      return undefined;
    }
    return resolved.href.slice(0, 1500);
  } catch {
    return undefined;
  }
}

function extractReadableTextFromHtml(html: string): {
  title: string;
  description: string;
  siteName: string;
  thumbnail?: string;
  headings: string[];
  snippet: string;
} {
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const rawTitle = titleMatch?.[1] ? decodeHtmlEntities(titleMatch[1].replace(/\s+/g, ' ')).trim() : '';

  const ogTitle = parseMetaContent(html, 'property', 'og:title');
  const twitterTitle = parseMetaContent(html, 'name', 'twitter:title');
  const ogDesc = parseMetaContent(html, 'property', 'og:description');
  const metaDesc = parseMetaContent(html, 'name', 'description');
  const twitterDesc = parseMetaContent(html, 'name', 'twitter:description');
  const ogSiteName = parseMetaContent(html, 'property', 'og:site_name');
  const ogImage =
    parseMetaContent(html, 'property', 'og:image') ||
    parseMetaContent(html, 'name', 'twitter:image');

  const headings: string[] = [];
  const headingRe = /<(h[1-3])\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let hm: RegExpExecArray | null;
  while ((hm = headingRe.exec(html)) !== null && headings.length < 10) {
    const clean = decodeHtmlEntities(hm[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')).trim();
    if (clean.length >= 3 && clean.length <= 160 && !headings.includes(clean)) {
      headings.push(clean);
    }
  }

  // Strip scripts, styles, SVGs, comments, and HTML tags
  const stripped = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|template|iframe)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(p|div|li|h[1-6]|tr|br|section|article|header|footer|main)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');

  const lines = decodeHtmlEntities(stripped)
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line.length >= 2);

  const uniqueLines: string[] = [];
  const seen = new Set<string>();
  for (const line of lines) {
    const key = line.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    uniqueLines.push(line);
    if (uniqueLines.join('\n').length >= MAX_TEXT_SNIPPET) break;
  }

  return {
    title: (ogTitle || rawTitle || twitterTitle).slice(0, 240),
    description: (ogDesc || metaDesc || twitterDesc).slice(0, 500),
    siteName: ogSiteName.slice(0, 120),
    thumbnail: ogImage || undefined,
    headings,
    snippet: uniqueLines.join('\n').slice(0, MAX_TEXT_SNIPPET),
  };
}

async function fetchPublicTextWithRedirects(
  startUrl: URL,
  timeoutMs = FETCH_TIMEOUT_MS
): Promise<{
  finalUrl: string;
  statusCode: number;
  contentType: string;
  bodyText: string;
}> {
  let currentUrl = startUrl;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const isPublic = await verifyHostResolvesPublic(currentUrl.hostname);
      if (!isPublic) {
        throw new Error('Blocked private or non-public network host.');
      }

      const res = await fetch(currentUrl.href, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (compatible; SparkAILinkReader/1.0; +https://example.com)',
          Accept:
            'text/html,application/xhtml+xml,text/plain,application/json;q=0.9,*/*;q=0.5',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      });

      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc || hop === MAX_REDIRECTS) {
          throw new Error('Too many redirects while opening link.');
        }
        const nextUrl = new URL(loc, currentUrl);
        const validatedNext = normalizeAndValidatePublicUrl(nextUrl.href);
        if (!validatedNext) {
          throw new Error('Redirect pointed to an unsupported or private address.');
        }
        currentUrl = validatedNext;
        continue;
      }

      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (
        contentType &&
        !contentType.includes('text/') &&
        !contentType.includes('html') &&
        !contentType.includes('json') &&
        !contentType.includes('xml')
      ) {
        return {
          finalUrl: currentUrl.href,
          statusCode: res.status,
          contentType,
          bodyText: '',
        };
      }

      const reader = res.body?.getReader();
      let received = 0;
      const chunks: Uint8Array[] = [];
      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value) continue;
          const remaining = MAX_BODY_BYTES - received;
          if (remaining <= 0) {
            await reader.cancel().catch(() => {});
            break;
          }
          chunks.push(value.byteLength > remaining ? value.slice(0, remaining) : value);
          received += Math.min(value.byteLength, remaining);
          if (received >= MAX_BODY_BYTES) {
            await reader.cancel().catch(() => {});
            break;
          }
        }
      }
      const total = new Uint8Array(received);
      let offset = 0;
      for (const c of chunks) {
        total.set(c, offset);
        offset += c.byteLength;
      }
      const bodyText = new TextDecoder('utf-8', { fatal: false }).decode(total);
      return {
        finalUrl: currentUrl.href,
        statusCode: res.status,
        contentType,
        bodyText,
      };
    }
    throw new Error('Unable to resolve URL.');
  } finally {
    clearTimeout(timer);
  }
}

async function fetchYoutubeOEmbed(
  youtubeUrl: string,
  timeoutMs = 5000
): Promise<{ title?: string; author?: string; thumbnailUrl?: string } | null> {
  const endpoint = `https://www.youtube.com/oembed?url=${encodeURIComponent(
    youtubeUrl
  )}&format=json`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(endpoint, {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      title?: string;
      author_name?: string;
      thumbnail_url?: string;
    };
    return {
      title: typeof data.title === 'string' ? data.title.trim().slice(0, 240) : undefined,
      author:
        typeof data.author_name === 'string'
          ? data.author_name.trim().slice(0, 120)
          : undefined,
      thumbnailUrl: extractSafeThumbnail(data.thumbnail_url, 'https://www.youtube.com'),
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function inspectPublicWebUrl(
  rawUrl: string,
  options?: { timeoutMs?: number }
): Promise<InspectedLinkData> {
  const parsed = normalizeAndValidatePublicUrl(rawUrl);
  if (!parsed) {
    throw new Error('Please provide a valid public http:// or https:// link.');
  }
  const isPublic = await verifyHostResolvesPublic(parsed.hostname);
  if (!isPublic) {
    throw new Error('Private, local, or internal network links cannot be opened.');
  }

  const metaInfo = detectLinkPlatform(parsed.href);
  const timeoutMs = options?.timeoutMs ?? FETCH_TIMEOUT_MS;

  const base: InspectedLinkData = {
    url: parsed.href,
    finalUrl: parsed.href,
    domain: metaInfo.domain,
    platform: metaInfo.platform,
    kind: metaInfo.kind,
    title: metaInfo.domain,
    description: '',
    siteName: metaInfo.platform !== 'web' ? metaInfo.platform.charAt(0).toUpperCase() + metaInfo.platform.slice(1) : metaInfo.domain,
    youtubeVideoId: metaInfo.youtubeVideoId,
    thumbnailUrl: metaInfo.youtubeVideoId
      ? `https://i.ytimg.com/vi/${metaInfo.youtubeVideoId}/hqdefault.jpg`
      : undefined,
    contentSnippet: '',
    headings: [],
    openedStatus: 'blocked',
  };

  // Run YouTube oEmbed in parallel when it's a YouTube video link
  const ytPromise = metaInfo.youtubeVideoId
    ? fetchYoutubeOEmbed(parsed.href, Math.min(5000, timeoutMs))
    : Promise.resolve(null);

  let fetchErrMsg = '';
  let fetched:
    | { finalUrl: string; statusCode: number; contentType: string; bodyText: string }
    | null = null;
  try {
    fetched = await fetchPublicTextWithRedirects(parsed, timeoutMs);
  } catch (err) {
    fetchErrMsg = err instanceof Error ? err.message : 'Unable to fetch link.';
  }

  const ytData = await ytPromise;
  if (ytData) {
    if (ytData.title) base.title = ytData.title;
    if (ytData.author) base.author = ytData.author;
    if (ytData.thumbnailUrl) base.thumbnailUrl = ytData.thumbnailUrl;
    base.siteName = 'YouTube';
    base.openedStatus = 'partial';
  }

  if (fetched) {
    base.finalUrl = fetched.finalUrl;
    base.statusCode = fetched.statusCode;
    base.contentType = fetched.contentType;
    const finalMeta = detectLinkPlatform(fetched.finalUrl);
    base.domain = finalMeta.domain;
    base.platform = finalMeta.platform;
    if (finalMeta.kind === 'video') base.kind = 'video';
    if (finalMeta.youtubeVideoId && !base.youtubeVideoId) {
      base.youtubeVideoId = finalMeta.youtubeVideoId;
      base.thumbnailUrl =
        base.thumbnailUrl || `https://i.ytimg.com/vi/${finalMeta.youtubeVideoId}/hqdefault.jpg`;
    }

    if (fetched.contentType.includes('html') || fetched.bodyText.trim().startsWith('<')) {
      const extracted = extractReadableTextFromHtml(fetched.bodyText);
      if (extracted.title && (!ytData?.title || base.title === base.domain)) {
        base.title = extracted.title;
      }
      if (extracted.description) base.description = extracted.description;
      if (extracted.siteName) base.siteName = extracted.siteName;
      if (extracted.thumbnail && !base.thumbnailUrl) {
        base.thumbnailUrl = extractSafeThumbnail(extracted.thumbnail, fetched.finalUrl);
      }
      base.headings = extracted.headings;
      base.contentSnippet = extracted.snippet;

      if (extracted.snippet.length >= 120) {
        base.openedStatus = 'opened';
      } else if (extracted.title || extracted.description || ytData?.title) {
        base.openedStatus = 'partial';
      }

      // Extract clean YouTube video description from embedded player JSON when present
      if (metaInfo.platform === 'youtube' && fetched.bodyText) {
        const descMatch = /"shortDescription":"((?:\\.|[^"\\]){10,1800})"/.exec(
          fetched.bodyText
        );
        if (descMatch?.[1]) {
          try {
            const parsedDesc = JSON.parse(`"${descMatch[1]}"`) as string;
            if (parsedDesc.trim()) {
              base.description = parsedDesc.trim().slice(0, 500);
              base.contentSnippet = `Video Title: ${base.title}\n${
                base.author ? `Channel: ${base.author}\n` : ''
              }Description:\n${parsedDesc.trim().slice(0, 4000)}`;
              base.openedStatus = 'opened';
            }
          } catch {
            // Keep existing snippet
          }
        }
      }
    } else if (fetched.bodyText.trim()) {
      base.contentSnippet = fetched.bodyText.trim().slice(0, MAX_TEXT_SNIPPET);
      if (fetched.statusCode >= 200 && fetched.statusCode < 400) {
        base.openedStatus = 'opened';
      }
    } else if (fetched.contentType) {
      base.description = `File type: ${fetched.contentType}`;
      if (fetched.statusCode >= 200 && fetched.statusCode < 400) {
        base.openedStatus = 'partial';
      }
    }
  } else if (fetchErrMsg && base.openedStatus === 'blocked') {
    base.errorNote = fetchErrMsg;
  }

  return base;
}

export interface LiveSearchResultItem {
  url: string;
  title: string;
  domain: string;
  platform: LinkPlatform;
  kind: 'video' | 'website';
  description?: string;
  siteName?: string;
  author?: string;
  thumbnailUrl?: string;
  youtubeVideoId?: string;
}

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

function decodeJsonEscapedText(raw: string): string {
  try {
    return JSON.parse(`"${raw}"`) as string;
  } catch {
    return raw
      .replace(/\\u0026/gi, '&')
      .replace(/\\u003d/gi, '=')
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, '\\');
  }
}

export function cleanLinkSearchQuery(raw: string): string {
  let q = String(raw || '').trim();
  // Strip polite/command prefixes repeatedly
  q = q
    .replace(
      /^(?:please\s+|can\s+you\s+|could\s+you\s+|would\s+you\s+|hey\s+|hi\s+|i\s+want\s+|i\s+need\s+)+/i,
      ''
    )
    .replace(
      /^(?:give|send|show|find|share|get|search(?:\s+for)?|fetch|look\s+up|recommend)\s+(?:me\s+)?(?:a|an|some|the|best|top|good|latest|popular|official)?\s*/i,
      ''
    )
    .replace(
      /\b(?:youtube|youtu\.be|facebook|fb\.watch|fb|tiktok|instagram|insta|vimeo|dailymotion|twitch)\b/gi,
      ' '
    )
    .replace(
      /\b(?:official\s+website|website\s+link|web\s+link|video\s+links?|watch\s+links?|websites?|sites?|webpage|links?|urls?|videos?|reels?|shorts?|clip|clips|official|homepage|home\s+page)\b/gi,
      ' '
    )
    .replace(/\s+/g, ' ')
    .trim();
  // Strip leading/trailing filler prepositions repeatedly after collapsing whitespace
  q = q
    .replace(/^(?:(?:of|for|about|on|to|in|from|at|the|a|an)\s+)+/i, '')
    .replace(/(?:\s+(?:on|in|from|for|of|about|link|links|website|site|url|video|videos|please))+$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  return q.slice(0, 180) || String(raw || '').trim().slice(0, 180);
}

async function fetchTextQuick(
  url: string,
  timeoutMs = 6500
): Promise<{ status: number; text: string } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        'User-Agent': BROWSER_UA,
        Accept: 'text/html,application/json;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    const text = await res.text();
    return { status: res.status, text };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function searchYouTubeVideos(
  query: string,
  limit = 4
): Promise<LiveSearchResultItem[]> {
  const clean = query.trim();
  if (!clean) return [];
  const res = await fetchTextQuick(
    `https://www.youtube.com/results?search_query=${encodeURIComponent(clean)}`,
    7000
  );
  if (!res || res.status !== 200 || !res.text) return [];

  const out: LiveSearchResultItem[] = [];
  const seen = new Set<string>();
  const re =
    /"videoRenderer":\{"videoId":"([A-Za-z0-9_-]{11})"[\s\S]{0,1600}?"title":\{"runs":\[\{"text":"((?:\\.|[^"\\]){2,200})"\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(res.text)) !== null && out.length < limit) {
    const videoId = m[1];
    if (seen.has(videoId)) continue;
    seen.add(videoId);
    const title = decodeJsonEscapedText(m[2]).trim();
    const after = res.text.slice(m.index, m.index + 3200);
    const authorMatch =
      /"ownerText":\{"runs":\[\{"text":"((?:\\.|[^"\\]){1,120})"/.exec(after) ||
      /"longBylineText":\{"runs":\[\{"text":"((?:\\.|[^"\\]){1,120})"/.exec(after);
    const lengthMatch =
      /"lengthText":\{[\s\S]{0,180}?"simpleText":"([^"]{2,20})"/.exec(after);
    const viewsMatch =
      /"shortViewCountText":\{[\s\S]{0,180}?"simpleText":"([^"]{2,32})"/.exec(after);
    const author = authorMatch?.[1] ? decodeJsonEscapedText(authorMatch[1]).trim() : undefined;
    const details = [lengthMatch?.[1], viewsMatch?.[1]].filter(Boolean).join(' · ');

    out.push({
      url: `https://www.youtube.com/watch?v=${videoId}`,
      title: title || 'YouTube Video',
      domain: 'youtube.com',
      platform: 'youtube',
      kind: 'video',
      siteName: 'YouTube',
      author,
      description: details ? `${details}${author ? ` — ${author}` : ''}` : undefined,
      youtubeVideoId: videoId,
      thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    });
  }
  return out;
}

export async function searchDailymotionVideos(
  query: string,
  limit = 3
): Promise<LiveSearchResultItem[]> {
  const clean = query.trim();
  if (!clean) return [];
  const res = await fetchTextQuick(
    `https://api.dailymotion.com/videos?fields=id,title,url,thumbnail_480_url,owner.screenname,duration&limit=${limit}&search=${encodeURIComponent(
      clean
    )}`,
    6000
  );
  if (!res || res.status !== 200) return [];
  try {
    const data = JSON.parse(res.text) as {
      list?: Array<{
        id?: string;
        title?: string;
        url?: string;
        thumbnail_480_url?: string;
        'owner.screenname'?: string;
        duration?: number;
      }>;
    };
    const list = Array.isArray(data.list) ? data.list : [];
    const out: LiveSearchResultItem[] = [];
    for (const item of list) {
      const valid = item.url ? normalizeAndValidatePublicUrl(item.url) : null;
      if (!valid) continue;
      const mins =
        typeof item.duration === 'number' && item.duration > 0
          ? `${Math.floor(item.duration / 60)}:${String(item.duration % 60).padStart(2, '0')}`
          : '';
      const author = item['owner.screenname']?.trim() || undefined;
      out.push({
        url: valid.href,
        title: (item.title || 'Dailymotion Video').trim().slice(0, 220),
        domain: 'dailymotion.com',
        platform: 'dailymotion',
        kind: 'video',
        siteName: 'Dailymotion',
        author,
        description: [mins, author].filter(Boolean).join(' · ') || undefined,
        thumbnailUrl: extractSafeThumbnail(item.thumbnail_480_url, 'https://www.dailymotion.com'),
      });
    }
    return out;
  } catch {
    return [];
  }
}

export async function searchDuckDuckGoWeb(
  query: string,
  limit = 6
): Promise<LiveSearchResultItem[]> {
  const clean = query.trim();
  if (!clean) return [];
  const res = await fetchTextQuick(
    `https://html.duckduckgo.com/html/?q=${encodeURIComponent(clean)}`,
    7000
  );
  if (!res || res.status !== 200 || !res.text) return [];

  const out: LiveSearchResultItem[] = [];
  const seen = new Set<string>();
  const blocks = res.text.split(/<div[^>]*class="[^"]*\bresult__body\b[^"]*"[^>]*>/i).slice(1);
  for (const block of blocks) {
    if (out.length >= limit) break;
    const aMatch = /<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(
      block
    );
    if (!aMatch) continue;
    let rawHref = decodeHtmlEntities(aMatch[1]).trim();
    if (rawHref.includes('uddg=')) {
      try {
        const parsedWrap = new URL(rawHref.startsWith('//') ? `https:${rawHref}` : rawHref);
        const unwrapped = parsedWrap.searchParams.get('uddg');
        if (unwrapped) rawHref = unwrapped;
      } catch {
        // Keep rawHref
      }
    }
    const valid = normalizeAndValidatePublicUrl(rawHref);
    if (!valid) continue;
    // Skip duckduckgo internal ad/redirect links
    if (valid.hostname.includes('duckduckgo.com')) continue;
    if (seen.has(valid.href)) continue;
    seen.add(valid.href);

    const title = decodeHtmlEntities(
      aMatch[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
    ).trim();
    const snipMatch = /class="result__snippet"[^>]*>([\s\S]*?)<\/a>/i.exec(block);
    const description = snipMatch?.[1]
      ? decodeHtmlEntities(snipMatch[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')).trim()
      : undefined;

    const meta = detectLinkPlatform(valid.href);
    out.push({
      url: valid.href,
      title: (title || meta.domain).slice(0, 220),
      domain: meta.domain,
      platform: meta.platform,
      kind: meta.kind,
      description: description?.slice(0, 320),
      siteName:
        meta.platform !== 'web'
          ? meta.platform.charAt(0).toUpperCase() + meta.platform.slice(1)
          : meta.domain,
      youtubeVideoId: meta.youtubeVideoId,
      thumbnailUrl: meta.youtubeVideoId
        ? `https://i.ytimg.com/vi/${meta.youtubeVideoId}/hqdefault.jpg`
        : undefined,
    });
  }
  return out;
}

export async function searchWikipediaPages(
  query: string,
  limit = 3
): Promise<LiveSearchResultItem[]> {
  const clean = query.trim();
  if (!clean) return [];
  const res = await fetchTextQuick(
    `https://en.wikipedia.org/w/api.php?action=opensearch&limit=${limit}&format=json&search=${encodeURIComponent(
      clean
    )}`,
    5000
  );
  if (!res || res.status !== 200) return [];
  try {
    const data = JSON.parse(res.text) as [string, string[], string[], string[]];
    const titles = Array.isArray(data[1]) ? data[1] : [];
    const descs = Array.isArray(data[2]) ? data[2] : [];
    const urls = Array.isArray(data[3]) ? data[3] : [];
    const out: LiveSearchResultItem[] = [];
    for (let i = 0; i < Math.min(titles.length, urls.length); i++) {
      const valid = normalizeAndValidatePublicUrl(urls[i]);
      if (!valid) continue;
      out.push({
        url: valid.href,
        title: (titles[i] || 'Wikipedia').trim(),
        domain: 'en.wikipedia.org',
        platform: 'wikipedia',
        kind: 'website',
        siteName: 'Wikipedia',
        description: descs[i]?.trim() || undefined,
      });
    }
    return out;
  } catch {
    return [];
  }
}

const KNOWN_APP_LINKS: Array<{
  patterns: RegExp;
  item: LiveSearchResultItem;
}> = [
  {
    patterns: /\b(youtube|yt)\b/i,
    item: {
      url: 'https://www.youtube.com/',
      title: 'YouTube',
      domain: 'youtube.com',
      platform: 'youtube',
      kind: 'website',
      siteName: 'YouTube',
      description: 'Official YouTube app and video platform.',
    },
  },
  {
    patterns: /\b(facebook|fb)\b/i,
    item: {
      url: 'https://www.facebook.com/',
      title: 'Facebook',
      domain: 'facebook.com',
      platform: 'facebook',
      kind: 'website',
      siteName: 'Facebook',
      description: 'Official Facebook web app.',
    },
  },
  {
    patterns: /\b(instagram|insta)\b/i,
    item: {
      url: 'https://www.instagram.com/',
      title: 'Instagram',
      domain: 'instagram.com',
      platform: 'instagram',
      kind: 'website',
      siteName: 'Instagram',
      description: 'Official Instagram web app.',
    },
  },
  {
    patterns: /\btiktok\b/i,
    item: {
      url: 'https://www.tiktok.com/',
      title: 'TikTok',
      domain: 'tiktok.com',
      platform: 'tiktok',
      kind: 'website',
      siteName: 'TikTok',
      description: 'Official TikTok web app.',
    },
  },
  {
    patterns: /\bwhatsapp\b/i,
    item: {
      url: 'https://web.whatsapp.com/',
      title: 'WhatsApp',
      domain: 'web.whatsapp.com',
      platform: 'web',
      kind: 'website',
      siteName: 'WhatsApp',
      description: 'Official WhatsApp Web & download hub.',
    },
  },
  {
    patterns: /\btelegram\b/i,
    item: {
      url: 'https://web.telegram.org/',
      title: 'Telegram',
      domain: 'web.telegram.org',
      platform: 'web',
      kind: 'website',
      siteName: 'Telegram',
      description: 'Official Telegram Web app.',
    },
  },
  {
    patterns: /\bsnapchat\b/i,
    item: {
      url: 'https://web.snapchat.com/',
      title: 'Snapchat',
      domain: 'web.snapchat.com',
      platform: 'web',
      kind: 'website',
      siteName: 'Snapchat',
      description: 'Official Snapchat Web app.',
    },
  },
  {
    patterns: /\bmessenger\b/i,
    item: {
      url: 'https://www.messenger.com/',
      title: 'Messenger',
      domain: 'messenger.com',
      platform: 'facebook',
      kind: 'website',
      siteName: 'Messenger',
      description: 'Official Meta Messenger app.',
    },
  },
  {
    patterns: /\bspotify\b/i,
    item: {
      url: 'https://open.spotify.com/',
      title: 'Spotify',
      domain: 'open.spotify.com',
      platform: 'web',
      kind: 'website',
      siteName: 'Spotify',
      description: 'Official Spotify Web Player.',
    },
  },
  {
    patterns: /\bnetflix\b/i,
    item: {
      url: 'https://www.netflix.com/',
      title: 'Netflix',
      domain: 'netflix.com',
      platform: 'web',
      kind: 'website',
      siteName: 'Netflix',
      description: 'Official Netflix streaming website.',
    },
  },
  {
    patterns: /\btwitter\b|\bx\.com\b|\b\bx\s+(?:app|link|site|website)\b/i,
    item: {
      url: 'https://x.com/',
      title: 'X (Twitter)',
      domain: 'x.com',
      platform: 'x',
      kind: 'website',
      siteName: 'X',
      description: 'Official X (Twitter) app.',
    },
  },
  {
    patterns: /\breddit\b/i,
    item: {
      url: 'https://www.reddit.com/',
      title: 'Reddit',
      domain: 'reddit.com',
      platform: 'reddit',
      kind: 'website',
      siteName: 'Reddit',
      description: 'Official Reddit web app.',
    },
  },
  {
    patterns: /\bdiscord\b/i,
    item: {
      url: 'https://discord.com/app',
      title: 'Discord',
      domain: 'discord.com',
      platform: 'web',
      kind: 'website',
      siteName: 'Discord',
      description: 'Official Discord web app.',
    },
  },
  {
    patterns: /\blinkedin\b/i,
    item: {
      url: 'https://www.linkedin.com/',
      title: 'LinkedIn',
      domain: 'linkedin.com',
      platform: 'web',
      kind: 'website',
      siteName: 'LinkedIn',
      description: 'Official LinkedIn app.',
    },
  },
  {
    patterns: /\bgithub\b/i,
    item: {
      url: 'https://github.com/',
      title: 'GitHub',
      domain: 'github.com',
      platform: 'github',
      kind: 'website',
      siteName: 'GitHub',
      description: 'Official GitHub platform.',
    },
  },
  {
    patterns: /\bwikipedia\b/i,
    item: {
      url: 'https://www.wikipedia.org/',
      title: 'Wikipedia',
      domain: 'wikipedia.org',
      platform: 'wikipedia',
      kind: 'website',
      siteName: 'Wikipedia',
      description: 'Official Wikipedia free encyclopedia.',
    },
  },
  {
    patterns: /\bgmail\b/i,
    item: {
      url: 'https://mail.google.com/',
      title: 'Gmail',
      domain: 'mail.google.com',
      platform: 'web',
      kind: 'website',
      siteName: 'Gmail',
      description: 'Official Gmail web app.',
    },
  },
  {
    patterns: /\bgoogle\s+maps\b/i,
    item: {
      url: 'https://maps.google.com/',
      title: 'Google Maps',
      domain: 'maps.google.com',
      platform: 'web',
      kind: 'website',
      siteName: 'Google Maps',
      description: 'Official Google Maps web app.',
    },
  },
  {
    patterns: /\bgoogle\s+drive\b/i,
    item: {
      url: 'https://drive.google.com/',
      title: 'Google Drive',
      domain: 'drive.google.com',
      platform: 'web',
      kind: 'website',
      siteName: 'Google Drive',
      description: 'Official Google Drive app.',
    },
  },
  {
    patterns: /\bcanva\b/i,
    item: {
      url: 'https://www.canva.com/',
      title: 'Canva',
      domain: 'canva.com',
      platform: 'web',
      kind: 'website',
      siteName: 'Canva',
      description: 'Official Canva design app.',
    },
  },
  {
    patterns: /\bamazon\b/i,
    item: {
      url: 'https://www.amazon.com/',
      title: 'Amazon',
      domain: 'amazon.com',
      platform: 'web',
      kind: 'website',
      siteName: 'Amazon',
      description: 'Official Amazon shopping app.',
    },
  },
  {
    patterns: /\bzoom\b/i,
    item: {
      url: 'https://zoom.us/',
      title: 'Zoom',
      domain: 'zoom.us',
      platform: 'web',
      kind: 'website',
      siteName: 'Zoom',
      description: 'Official Zoom meetings app.',
    },
  },
  {
    patterns: /\bpinterest\b/i,
    item: {
      url: 'https://www.pinterest.com/',
      title: 'Pinterest',
      domain: 'pinterest.com',
      platform: 'web',
      kind: 'website',
      siteName: 'Pinterest',
      description: 'Official Pinterest web app.',
    },
  },
  {
    patterns: /\btwitch\b/i,
    item: {
      url: 'https://www.twitch.tv/',
      title: 'Twitch',
      domain: 'twitch.tv',
      platform: 'twitch',
      kind: 'website',
      siteName: 'Twitch',
      description: 'Official Twitch live streaming app.',
    },
  },
  {
    patterns: /\bvimeo\b/i,
    item: {
      url: 'https://vimeo.com/',
      title: 'Vimeo',
      domain: 'vimeo.com',
      platform: 'vimeo',
      kind: 'website',
      siteName: 'Vimeo',
      description: 'Official Vimeo video platform.',
    },
  },
  {
    patterns: /\bdailymotion\b/i,
    item: {
      url: 'https://www.dailymotion.com/',
      title: 'Dailymotion',
      domain: 'dailymotion.com',
      platform: 'dailymotion',
      kind: 'website',
      siteName: 'Dailymotion',
      description: 'Official Dailymotion video platform.',
    },
  },
  {
    patterns: /\bcapcut\b/i,
    item: {
      url: 'https://www.capcut.com/',
      title: 'CapCut',
      domain: 'capcut.com',
      platform: 'web',
      kind: 'website',
      siteName: 'CapCut',
      description: 'Official CapCut video editing app.',
    },
  },
  {
    patterns: /\bthreads\b/i,
    item: {
      url: 'https://www.threads.net/',
      title: 'Threads',
      domain: 'threads.net',
      platform: 'web',
      kind: 'website',
      siteName: 'Threads',
      description: 'Official Threads web app.',
    },
  },
  {
    patterns: /\bgoogle\b/i,
    item: {
      url: 'https://www.google.com/',
      title: 'Google',
      domain: 'google.com',
      platform: 'web',
      kind: 'website',
      siteName: 'Google',
      description: 'Official Google Search homepage.',
    },
  },
];

function matchKnownAppLink(rawRequest: string): LiveSearchResultItem | null {
  const cleaned = rawRequest
    .toLowerCase()
    .replace(
      /\b(give|send|show|find|share|get|open|me|the|a|an|official|app|apps|website|site|webpage|homepage|home\s+page|link|links|url|please|of|for|to|can|you|could|want|need|i)\b/g,
      ' '
    )
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned || cleaned.split(' ').length > 3) return null;
  for (const entry of KNOWN_APP_LINKS) {
    if (entry.patterns.test(cleaned) || entry.patterns.test(rawRequest.trim())) {
      return entry.item;
    }
  }
  return null;
}

export async function searchLiveWebAndVideoLinks(
  rawUserRequest: string,
  maxResults = 6
): Promise<{
  topic: string;
  mode: 'app_link' | 'video_only';
  results: LiveSearchResultItem[];
}> {
  const lower = String(rawUserRequest || '').toLowerCase();
  const topic = cleanLinkSearchQuery(rawUserRequest);

  const wantsYoutube = /\b(youtube|youtu\.be)\b/.test(lower);
  const wantsFacebook = /\b(facebook|fb\.watch|\bfb\b)\b/.test(lower);
  const wantsTiktok = /\btiktok\b/.test(lower);
  const wantsInstagram = /\b(instagram|insta)\b/.test(lower);
  const wantsVimeo = /\bvimeo\b/.test(lower);
  const wantsDailymotion = /\bdailymotion\b/.test(lower);
  const wantsTwitch = /\btwitch\b/.test(lower);

  // Explicit video intent ONLY when user actually asks for video/watch/reel/short/clip
  const wantsVideo = /\b(video|videos|reel|reels|short|shorts|watch|clip|clips)\b/.test(lower);

  // APP / WEBSITE MODE: Just return 1 crisp official app/website link!
  if (!wantsVideo) {
    const known = matchKnownAppLink(rawUserRequest);
    if (known) {
      return { topic: known.title, mode: 'app_link', results: [known] };
    }
    const [ddg, wiki] = await Promise.all([
      searchDuckDuckGoWeb(topic || rawUserRequest, 3),
      searchWikipediaPages(topic, 1),
    ]);
    const topWebsite = ddg.find((r) => r.kind === 'website') || ddg[0] || wiki[0];
    return {
      topic: topic || rawUserRequest,
      mode: 'app_link',
      results: topWebsite ? [topWebsite] : [],
    };
  }

  // VIDEO-ONLY MODE: Return ONLY verified video items (never plain web pages/articles!)
  const merged: LiveSearchResultItem[] = [];
  const seen = new Set<string>();
  const addVideoOnly = (
    items: LiveSearchResultItem[],
    requiredPlatform?: LinkPlatform
  ) => {
    for (const item of items) {
      if (item.kind !== 'video') continue;
      if (requiredPlatform && item.platform !== requiredPlatform) continue;
      // Ensure YouTube entries are direct watchable videos (not bare channels/homepages)
      if (item.platform === 'youtube' && !item.youtubeVideoId) continue;
      const key = item.url.replace(/\/+$/, '').toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(item);
      if (merged.length >= maxResults) break;
    }
  };

  if (wantsYoutube && !wantsFacebook && !wantsTiktok && !wantsInstagram && !wantsDailymotion && !wantsVimeo && !wantsTwitch) {
    const yt = await searchYouTubeVideos(topic, maxResults);
    addVideoOnly(yt, 'youtube');
  } else if (wantsFacebook && !wantsYoutube) {
    const fbDdg = await searchDuckDuckGoWeb(`facebook watch ${topic} video`, maxResults + 4);
    addVideoOnly(fbDdg, 'facebook');
    if (merged.length === 0) {
      // Fall back to direct Facebook Watch videos query
      const fbDdg2 = await searchDuckDuckGoWeb(`site:facebook.com/watch ${topic}`, maxResults);
      addVideoOnly(fbDdg2, 'facebook');
    }
  } else if (wantsDailymotion && !wantsYoutube && !wantsFacebook) {
    const dm = await searchDailymotionVideos(topic, maxResults);
    addVideoOnly(dm, 'dailymotion');
  } else if ((wantsTiktok || wantsInstagram || wantsVimeo || wantsTwitch) && !wantsYoutube && !wantsFacebook) {
    const platName: LinkPlatform = wantsTiktok
      ? 'tiktok'
      : wantsInstagram
        ? 'instagram'
        : wantsVimeo
          ? 'vimeo'
          : 'twitch';
    const platDdg = await searchDuckDuckGoWeb(`${platName} ${topic} video`, maxResults + 4);
    addVideoOnly(platDdg, platName);
  } else {
    // Multi-platform video request: strictly video items across YouTube + Facebook + Dailymotion
    const [yt, dm, fb] = await Promise.all([
      searchYouTubeVideos(topic, 4),
      searchDailymotionVideos(topic, 2),
      searchDuckDuckGoWeb(`facebook watch ${topic} video`, 4),
    ]);
    addVideoOnly(yt.slice(0, 3));
    addVideoOnly(fb, 'facebook');
    addVideoOnly(dm, 'dailymotion');
    if (merged.length < maxResults) {
      addVideoOnly(yt.slice(3));
    }
  }

  // Final safety fallback ONLY if requested platform returned 0 videos: return YouTube videos (still strictly video-only!)
  if (merged.length === 0) {
    const ytFallback = await searchYouTubeVideos(topic, maxResults);
    addVideoOnly(ytFallback);
  }

  return { topic, mode: 'video_only', results: merged.slice(0, maxResults) };
}

export function buildLinkContextBlockForPrompt(inspectedList: InspectedLinkData[]): string {
  if (!inspectedList.length) return '';
  return inspectedList
    .map((item, idx) => {
      const parts: string[] = [
        `[OPENED LINK ${idx + 1}]`,
        `URL: ${item.finalUrl}`,
        `Platform: ${item.platform} (${item.kind})`,
        `Read status: ${item.openedStatus}${item.statusCode ? ` (HTTP ${item.statusCode})` : ''}`,
      ];
      if (item.title) parts.push(`Title: ${item.title}`);
      if (item.author) parts.push(`Author/Channel: ${item.author}`);
      if (item.siteName) parts.push(`Site: ${item.siteName}`);
      if (item.description) parts.push(`Description: ${item.description}`);
      if (item.headings.length > 0) parts.push(`Headings: ${item.headings.join(' | ')}`);
      if (item.contentSnippet) {
        parts.push(`Page Content Excerpt:\n${item.contentSnippet.slice(0, 5500)}`);
      } else if (item.errorNote) {
        parts.push(`Note: Direct fetch note — ${item.errorNote}`);
      }
      return parts.join('\n');
    })
    .join('\n\n---\n\n');
}
