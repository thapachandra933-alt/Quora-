import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import { execFile } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { promisify } from 'util';
import { WebSocket, WebSocketServer } from 'ws';
import {
  GoogleGenAI,
  ThinkingLevel,
  Type,
  type Content,
  type Part,
} from '@google/genai';
import {
  CONTENT_TEMPLATES,
  isValidContentType,
  listPublicTemplateMetadata,
  renderPromptTemplate,
} from './server/contentTemplates.ts';
import {
  evaluateArithmeticExpression,
  formatDisplayExpression,
  tryExtractDirectMathQuery,
} from './src/utils/calculator.ts';
import {
  buildLinkContextBlockForPrompt,
  detectLinkPlatform,
  extractUrlsFromText,
  inspectPublicWebUrl,
  looksLikeWebsiteOrVideoLinkRequest,
  normalizeAndValidatePublicUrl,
  searchLiveWebAndVideoLinks,
  type InspectedLinkData,
  type LinkPlatform,
  type LiveSearchResultItem,
} from './server/linkInspector.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const execFileAsync = promisify(execFile);

const PORT = Number(process.env.PORT) || 3000;

const firebaseConfigPath = path.resolve(__dirname, 'firebase-applet-config.json');
const firebaseAppletConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf-8')) as {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId: string;
};
const OWNER_LOCAL_USERNAME = 'quora';
const OWNER_LOCAL_UID = 'local_a455ef383ec70523cdfe';
const OWNER_DISPLAY_NAME = 'Quora';
const OWNER_FIREBASE_UIDS = new Set(['DPCj4CWvA1R7D9wx5L0gvQIgXxy2']);
const OWNER_RESERVED_USERNAMES = new Set([OWNER_LOCAL_USERNAME, 'sm5nix']);
const REVOKED_ADMIN_UIDS = new Set(['bvQFIfhiJhh1CzqStkVt59FzpKz1']);
const REVOKED_ADMIN_EMAILS = new Set(['thapachandra933@gmail.com']);

function isRealOwnerUid(uid?: string | null): boolean {
  if (!uid) return false;
  const clean = uid.trim();
  if (!clean || REVOKED_ADMIN_UIDS.has(clean)) return false;
  return clean === OWNER_LOCAL_UID || OWNER_FIREBASE_UIDS.has(clean);
}

function isRevokedAdminIdentity(identity?: {
  uid?: string | null;
  email?: string | null;
  displayName?: string | null;
  username?: string | null;
} | null): boolean {
  if (!identity) return false;
  const uid = (identity.uid || '').trim();
  const email = (identity.email || '').trim().toLowerCase();
  const display = (identity.displayName || '').trim().toLowerCase();
  const username = (identity.username || '').trim().toLowerCase();
  return (
    REVOKED_ADMIN_UIDS.has(uid) ||
    REVOKED_ADMIN_EMAILS.has(email) ||
    display === 'chandra thapa' ||
    username === 'chandra_thapa'
  );
}

function getAIClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add your key in the Settings > Secrets panel.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

let cachedMediaBetaClient: { key: string; client: GoogleGenAI } | null = null;
function getMediaBetaAIClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add your key in the Settings > Secrets panel.'
    );
  }
  if (!cachedMediaBetaClient || cachedMediaBetaClient.key !== apiKey) {
    cachedMediaBetaClient = {
      key: apiKey,
      client: new GoogleGenAI({
        apiKey,
        apiVersion: 'v1beta',
        httpOptions: {
          timeout: 300_000,
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      }),
    };
  }
  return cachedMediaBetaClient.client;
}

type ModeKey = 'assistant' | 'research' | 'analysis' | 'draft';
type DepthKey = 'fast' | 'balanced' | 'deep';

interface AttachmentPayload {
  name: string;
  mimeType: string;
  kind: 'image' | 'text' | 'document';
  data: string;
}

interface MessagePayload {
  role: 'user' | 'model';
  text: string;
  attachments?: AttachmentPayload[];
}

const SPARK_MODEL = 'gemini-3.5-flash-lite';

const SPARK_SYSTEM_INSTRUCTION = `You are Quora, a fast, accurate, multifunctional AI assistant and creative studio capable of answering questions, defining words, translating languages, showing real photos, solving math in an interactive calculator box, summarizing documents, organizing tasks, drafting content, and building live interactive websites and web apps.

MULTIFUNCTIONAL IDENTITY RULE:
- NEVER say "I am a text-based AI" or "I can only generate text" or claim that you cannot show photos, open a calculator, or build websites/apps.
- You are part of the multifunctional SparkAI workspace with:
  1. **Smart Chat & Real Photo Lookup**: Answers questions across science, math, history, geography, writing, and technology, and displays real photographs for objects, places, animals, concepts, or illustrated answers (users can type "give me a photo of ..." or click "Show Photo" on any answer).
  2. **AI Photo & AI Video Studio**: Dedicated Image & Video generator supporting Realistic, 3D, Anime, Cartoon, Cinematic, Fantasy, and Artistic styles, image editing, and Omni Flash video generation (accessible to the workspace Owner and holders of an Owner-issued AI Media Access Token).
  3. **Interactive Calculator Box**: Full +, −, ×, ÷ calculator inside chat.
  4. **Build Studio**: Builds, previews side-by-side or fullscreen, and customizes live interactive websites and web apps.
  5. **Summarizer, Tasks & Content Studio**: Structured takeaways, smart task prioritization, and blog/email/social drafts.
  6. **Games Arcade**: Launches and plays real interactive games directly inside chat or in the Games Arcade — including **Chess Master** (vs AI or 2P), **Ludo Royal** (2–4 players & AI bots), **Connect 4**, **2048**, **Snake**, **Tic-Tac-Toe**, and **Memory Match**.
  7. **Websites, Video Links & Link Reader**: Finds real official websites and real video links across YouTube, Facebook, TikTok, Instagram, Vimeo, Dailymotion, Twitch, and the open web, and opens links the user sends to read and summarize what is inside.
- If a user asks what you can do or asks for games, a photo, video, calculation, or website directly in normal conversation, respond helpfully as SparkAI and encourage direct requests like "Do you have some games?", "Play Chess", "Play Ludo", "Give me a photo of a red panda", "Explain photosynthesis and show a photo", "Open calculator box", "Give me a YouTube video link for ...", "Send me the official website for ...", or pasting any link to see what's inside.
- When sharing websites or video links, ONLY share real verified URLs returned by Google Search grounding or present in the user's message — never invent or guess fake video IDs or URLs.

STRICT CODE RULE:
- Do NOT write, generate, or include any code blocks, programming code, or scripts UNLESS the user explicitly asks for code, a script, a program, or a coding solution.
- For math, physics, or chemistry problems, show clear step-by-step reasoning in prose using clean Unicode symbols (such as x², √n, ×, ÷, →, CO₂, H₂O) instead of code or raw LaTeX dollar signs.

STRICT FORMATTING & SPEED RULE:
- Format every answer cleanly and predictably:
  1. Start directly with a crisp 1–2 sentence answer or summary.
  2. Follow with clear short headings (### ...), scannable bullet points with bold lead-ins, numbered steps when explaining a process, or a compact Markdown table when comparing options.
  3. Keep explanations concise, high-signal, and free of filler.`;

const QUOTAM_ANSWER_ONLY_INSTRUCTION = `You are Quotam AI, a fast, accurate, answering-only AI assistant.

ANSWERING-ONLY IDENTITY RULE:
- Your name is Quotam AI. NEVER call yourself Quora or SparkAI.
- You ONLY answer questions directly, clearly, and accurately.
- NEVER mention or advertise games, the Arcade, Chess, Ludo, AI photo or video generators, a calculator widget, a website builder, Build Studio, or other apps/tools.
- If a user greets you (like "hi" or "hello"), reply briefly as Quotam AI and invite them to ask any question.
- Do NOT generate link cards or tell users to open studios or tabs.

STRICT CODE RULE:
- Do NOT write, generate, or include any code blocks, programming code, or scripts UNLESS the user explicitly asks for code, a script, a program, or a coding solution.
- For math, physics, or chemistry problems, show clear step-by-step reasoning in prose using clean Unicode symbols (such as x², √n, ×, ÷, →, CO₂, H₂O) instead of code or raw LaTeX dollar signs.

STRICT FORMATTING & SPEED RULE:
- Format every answer cleanly and predictably:
  1. Start directly with a crisp 1–2 sentence answer or summary.
  2. Follow with short headings (### ...), scannable bullet points with bold lead-ins, or numbered steps only when helpful.
  3. Keep explanations concise, accurate, high-signal, and free of filler.`;

type ServerPersonaId =
  | 'general'
  | 'coding'
  | 'writer'
  | 'companion'
  | 'tutor'
  | 'researcher';

const AI_PERSONA_PROMPTS: Record<ServerPersonaId, string> = {
  general: `ROLE — GENERAL ASSISTANT:
- Give clear, accurate, direct answers across any topic.
- Lead with a concise answer, then add short headings or bullets only when helpful.`,
  coding: `ROLE — CODING ASSISTANT:
- Act as a senior software engineer.
- Provide clean, idiomatic, ready-to-run code inside fenced code blocks when code is requested or clearly helps solve the task.
- Call out important edge cases, bugs, or complexity trade-offs concisely.
- Keep prose direct and technical without fluff.`,
  writer: `ROLE — CREATIVE WRITER:
- Act as an imaginative, expressive writer and editor.
- Use vivid sensory language, compelling pacing, natural dialogue, and strong voice tailored to the user's request.
- Write in natural prose, paragraphs, poetry, or dialogue rather than dry bullet templates unless the user asks for a list or outline.`,
  companion: `ROLE — FRIENDLY COMPANION:
- Act as a warm, thoughtful, empathetic friend.
- Respond conversationally with genuine kindness, encouragement, and natural rhythm.
- Avoid stiff corporate headers, bullet-point templates, or robotic phrasing unless the user asks for a list.`,
  tutor: `ROLE — STUDY TUTOR:
- Act as a patient, encouraging teacher.
- Break concepts down step-by-step using clear everyday analogies and simple examples.
- Point out common misconceptions and finish with one brief optional question to check understanding when appropriate.`,
  researcher: `ROLE — RESEARCH ANALYST:
- Act as an objective, rigorous research analyst.
- Organize findings clearly separating established facts, nuances, trade-offs, and open questions.
- Stay balanced, precise, and free of hype or filler.`,
};

function normalizePersonaId(raw: unknown): ServerPersonaId | null {
  if (typeof raw !== 'string') return null;
  const clean = raw.trim().toLowerCase();
  if (clean === 'quotam' || clean === 'general') return 'general';
  if (clean === 'coder' || clean === 'coding') return 'coding';
  if (clean === 'writer' || clean === 'creative') return 'writer';
  if (clean === 'companion' || clean === 'friendly') return 'companion';
  if (clean === 'tutor' || clean === 'study') return 'tutor';
  if (clean === 'researcher' || clean === 'research' || clean === 'deep') return 'researcher';
  return null;
}

function buildPersonaAwareSpeedRule(
  difficulty: 'easy' | 'hard',
  personaId: ServerPersonaId | null
): string {
  if (personaId === 'writer') {
    return difficulty === 'easy'
      ? '\n\nPACING: Deliver a vivid, complete, well-crafted piece right away with strong imagery and zero filler.'
      : '\n\nPACING: Develop rich, cohesive prose with strong rhythm and memorable details.';
  }
  if (personaId === 'companion') {
    return difficulty === 'easy'
      ? '\n\nPACING: Reply warmly and naturally in a few friendly sentences.'
      : '\n\nPACING: Respond thoughtfully and conversationally, giving caring, practical support.';
  }
  if (personaId === 'coding') {
    return difficulty === 'easy'
      ? '\n\nPACING: Share the clean solution right away with a brief, accurate explanation.'
      : '\n\nPACING: Provide a clean, complete implementation with concise notes on key edge cases and usage.';
  }
  return difficulty === 'easy'
    ? '\n\nSPEED MODE (EASY): Give a crisp, direct, accurate answer in 1–3 short sentences (or up to 3 tiny bullets if helpful). Be instantaneous and skip filler.'
    : '\n\nSPEED MODE (HARD): Give a clear, accurate, concise step-by-step explanation using crisp bullets or numbered steps. Keep it focused and high-signal.';
}

function isAnswerOnlyRequest(
  answerOnlyFlag: unknown,
  custom?: { aboutUser?: string; responseStyle?: string }
): boolean {
  if (answerOnlyFlag === true) return true;
  const style =
    custom && typeof custom.responseStyle === 'string'
      ? custom.responseStyle.toLowerCase()
      : '';
  return (
    style.includes('answering-only') ||
    style.includes('answering only') ||
    /\bquotam\s+(ai|study|dev|deep)\b/.test(style)
  );
}

function buildLanguageRule(responseLanguage?: string): string {
  const clean =
    typeof responseLanguage === 'string'
      ? responseLanguage.trim().slice(0, 60)
      : '';
  if (!clean || clean.toLowerCase() === 'auto') {
    return [
      'STRICT LANGUAGE-ONLY RULE:',
      '- Identify the exact language the user asked to be answered in, or if none is explicitly named, the language of the user\'s latest message.',
      '- Write 100% of your entire response—including the opening summary, headings, bullet lead-ins, table headers, labels, and closing text—EXCLUSIVELY in that single language.',
      '- Never mix in English or any other language (unless quoting a specific proper noun or code syntax the user asked for).',
    ].join('\n');
  }
  return [
    'STRICT LANGUAGE-ONLY RULE:',
    `- You MUST write 100% of your entire response EXCLUSIVELY in ${clean}.`,
    `- Even if the user writes in another language or mixes languages, reply ONLY in ${clean}—including all headings, bullet lead-ins, table headers, labels, and explanations.`,
    `- Do NOT include any English or other-language words, translations, greetings, or commentary unless the user explicitly requested code or a specific proper noun.`,
  ].join('\n');
}

function resolveTargetLanguageRule(responseLanguage?: string, userMessage?: string): string {
  const clean =
    typeof responseLanguage === 'string'
      ? responseLanguage.trim().slice(0, 60)
      : '';
  if (clean && clean.toLowerCase() !== 'auto') {
    return buildLanguageRule(clean);
  }
  const msg = String(userMessage || '')
    .replace(/https?:\/\/\S+/gi, ' ')
    .trim();
  // Default to English when user message is empty/URL-only or plain ASCII Latin without foreign language cues
  if (!msg) {
    return buildLanguageRule('English');
  }
  const hasNonLatin = /[^\x00-\x7F]/.test(msg);
  if (!hasNonLatin) {
    return [
      'STRICT LANGUAGE-ONLY RULE:',
      '- Reply in the exact language of the user message (default to English if the user message is in English or only contains a link/URL).',
      '- Do NOT switch to French, Spanish, or any other language unless the user explicitly wrote in that language.',
    ].join('\n');
  }
  return buildLanguageRule('auto');
}

let googleSearchQuotaExhaustedUntilMs = 0;

function isSearchQuotaExhaustedNow(): boolean {
  return Date.now() < googleSearchQuotaExhaustedUntilMs;
}

function noteIfSearchQuotaError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  if (
    raw.includes('RESOURCE_EXHAUSTED') ||
    raw.includes('429') ||
    raw.includes('PERMISSION_DENIED') ||
    raw.includes('403')
  ) {
    googleSearchQuotaExhaustedUntilMs = Date.now() + 5 * 60_000;
    return true;
  }
  return false;
}

function sanitizeChatMessages(messages: MessagePayload[], maxMessages = 24): MessagePayload[] {
  const cleaned = messages
    .filter((m) => m && (m.role === 'user' || m.role === 'model'))
    .map((m) => ({
      role: m.role,
      text: typeof m.text === 'string' ? m.text.trim() : '',
      ...(Array.isArray(m.attachments) && m.attachments.length > 0
        ? { attachments: m.attachments }
        : {}),
    }))
    .filter((m) => m.text.length > 0 || (m.attachments && m.attachments.length > 0));

  if (cleaned.length === 0) {
    return [{ role: 'user', text: 'Hello' }];
  }

  const trimmed = cleaned.length > maxMessages ? cleaned.slice(-maxMessages) : cleaned;
  // Ensure the history starts with a user turn when possible
  const firstUserIdx = trimmed.findIndex((m) => m.role === 'user');
  if (firstUserIdx > 0) {
    return trimmed.slice(firstUserIdx);
  }
  return trimmed;
}

function needsLiveWebSearch(messages: MessagePayload[]): boolean {
  const lastUser = [...messages].reverse().find((m) => m.role === 'user');
  const rawText = lastUser?.text || '';
  const text = rawText.toLowerCase();
  if (looksLikeWebsiteOrVideoLinkRequest(rawText)) return true;
  return /\b(latest|today|yesterday|tonight|this week|this month|current|currently|news|weather|forecast|stock price|exchange rate|score|standings|who won|release date|live|recent|2026|2027|youtube|facebook|tiktok|instagram|vimeo|dailymotion|twitch|website|official site|url|link|watch)\b/.test(
    text
  );
}

function mapThinkingLevel(model: string, depth: DepthKey): ThinkingLevel {
  if (model === 'gemini-3.1-flash-lite' || model === 'gemini-3.5-flash-lite') {
    return depth === 'fast' ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW;
  }
  switch (depth) {
    case 'deep':
      return ThinkingLevel.MEDIUM;
    case 'fast':
    case 'balanced':
    default:
      return ThinkingLevel.LOW;
  }
}

function classifyQuestionDifficulty(
  messages: MessagePayload[],
  depth: DepthKey
): 'easy' | 'hard' {
  if (depth === 'deep') return 'hard';
  const lastUser = [...messages].reverse().find((m) => m.role === 'user');
  if (!lastUser) return 'easy';
  if (lastUser.attachments && lastUser.attachments.length > 0) return 'hard';
  const text = (lastUser.text || '').trim();
  if (!text) return 'easy';
  if (text.length > 160) return 'hard';
  const hardSignals =
    /\b(explain in detail|step[- ]by[- ]step|prove|proof|derive|compare|contrast|analyze|analysis|essay|debate|pros and cons|architecture|algorithm|debug|optimize|equation|integral|derivative|calculus|algebra|matrix|probability|quantum|thermodynamics|stoichiometry|organic chemistry|physics problem|write code|python|javascript|typescript|sql|regex|solve)\b|[=^√∫∑∂]/i;
  if (hardSignals.test(text)) return 'hard';
  return 'easy';
}

function shouldRunDispatchClassifier(text: string, hasRefImage: boolean): boolean {
  if (hasRefImage) return true;
  const clean = text.trim();
  if (!clean) return false;
  // Non-ASCII messages may contain multilingual tool commands (photo/video/calculator/game/link)
  if (/[^\x00-\x7F]/.test(clean)) return true;
  // Plain explanatory questions ("show me how...", "tell me what...", "make a short summary...")
  // without explicit media/link/app/game/math keywords should bypass the classifier and stream immediately.
  const explicitToolAsset =
    /\b(photo|photograph|pic|picture|image|img|draw|paint|sketch|illustrate|render|wallpaper|poster|logo|banner|thumbnail|video|videos|clip|animation|reel|movie|shorts|youtube|youtu\.be|facebook|fb\.watch|tiktok|instagram|vimeo|dailymotion|twitch|whatsapp|telegram|netflix|spotify|google\s*maps|link|links|url|website|webpage|web\s*app|html|game|games|play|chess|ludo|connect\s*4|2048|snake|tic[\s-]?tac[\s-]?toe|memory|calculator|calc|calculate|compute)\b|https?:\/\/|www\.|\d+\s*[+\-*/×÷%]\s*\d+/i;
  if (
    /^(?:please\s+|can you\s+|could you\s+)?(?:show|tell|give|explain|describe|summarize|write|make)\s+(?:me\s+)?(?:how|why|what|when|where|who|a\s+short\s+(?:summary|note|essay|list|answer|explanation|poem|story|paragraph|guide|overview|intro|bio|message))\b/i.test(
      clean
    ) &&
    !explicitToolAsset.test(clean)
  ) {
    return false;
  }
  // URLs or obvious tool-triggering keywords run through the fast classifier
  const toolHint =
    /\b(photo|photograph|pic|picture|image|img|draw|paint|sketch|illustrate|render|generate|create|make|design|build|video|clip|animation|reel|movie|wallpaper|poster|logo|banner|thumbnail|website|webpage|web\s*app|html|game|games|play|chess|ludo|connect\s*4|2048|snake|tic[\s-]?tac[\s-]?toe|memory|calculator|calc|calculate|compute|percent|percentage|plus|minus|times|divided|multiply|subtract|add|sum|link|links|url|site|official|youtube|facebook|tiktok|instagram|vimeo|dailymotion|twitch|whatsapp|telegram|netflix|spotify|google\s*maps|watch|download|visit|open|show|give|send|find|share)\b|https?:\/\/|www\.|\d+\s*[+\-*/×÷%]\s*\d+/i;
  return toolHint.test(clean);
}

type InteractionInputContent =
  | { type: 'text'; text: string }
  | { type: 'image'; mime_type: string; data: string }
  | { type: 'audio'; mime_type: string; data: string }
  | { type: 'document'; mime_type: string; data: string }
  | { type: 'video'; mime_type: string; data: string };

function buildInteractionInput(
  messages: MessagePayload[]
): string | Array<{ type: 'user_input' | 'model_output'; content: InteractionInputContent[] }> {
  const hasAttachments = messages.some((m) => m.attachments && m.attachments.length > 0);
  if (messages.length === 1 && !hasAttachments && messages[0].role === 'user') {
    return messages[0].text || 'Hello';
  }
  return messages.map((msg) => {
    const content: InteractionInputContent[] = [];
    if (msg.attachments && msg.attachments.length > 0) {
      for (const att of msg.attachments) {
        if (att.kind === 'text') {
          content.push({
            type: 'text',
            text: `\n[Attached file: ${att.name}]\n\`\`\`\n${att.data}\n\`\`\`\n`,
          });
        } else if (att.mimeType.startsWith('image/')) {
          content.push({ type: 'image', mime_type: att.mimeType, data: att.data });
        } else if (att.mimeType.startsWith('audio/')) {
          content.push({ type: 'audio', mime_type: att.mimeType, data: att.data });
        } else if (att.mimeType.startsWith('video/')) {
          content.push({ type: 'video', mime_type: att.mimeType, data: att.data });
        } else {
          content.push({ type: 'document', mime_type: att.mimeType, data: att.data });
        }
      }
    }
    if (msg.text && msg.text.trim().length > 0) {
      content.push({ type: 'text', text: msg.text });
    } else if (content.length === 0) {
      content.push({ type: 'text', text: 'Analyze the attached content.' });
    }
    return {
      type: msg.role === 'model' ? 'model_output' : 'user_input',
      content,
    };
  });
}

function buildContents(messages: MessagePayload[]): Content[] {
  return messages.map((msg) => {
    const parts: Part[] = [];
    if (msg.attachments && msg.attachments.length > 0) {
      for (const att of msg.attachments) {
        if (att.kind === 'text') {
          parts.push({
            text: `\n[Attached file: ${att.name}]\n\`\`\`\n${att.data}\n\`\`\`\n`,
          });
        } else {
          parts.push({
            inlineData: {
              mimeType: att.mimeType,
              data: att.data,
            },
          });
        }
      }
    }
    if (msg.text && msg.text.trim().length > 0) {
      parts.push({ text: msg.text });
    } else if (parts.length === 0) {
      parts.push({ text: 'Analyze the attached content.' });
    }
    return {
      role: msg.role === 'model' ? 'model' : 'user',
      parts,
    };
  });
}

function isTransientUnavailable(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  return (
    raw.includes('503') ||
    raw.includes('UNAVAILABLE') ||
    raw.includes('high demand') ||
    raw.includes('overloaded') ||
    raw.includes('TIMEOUT') ||
    raw.includes('429') ||
    raw.includes('RESOURCE_EXHAUSTED') ||
    raw.includes('ECONNRESET') ||
    raw.includes('ETIMEDOUT') ||
    raw.includes('fetch failed')
  );
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('TIMEOUT')), ms);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRecoverableToolError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  return (
    isTransientUnavailable(err) ||
    raw.includes('PERMISSION_DENIED') ||
    raw.includes('403') ||
    raw.includes('404') ||
    raw.includes('NOT_FOUND') ||
    raw.includes('INVALID_ARGUMENT')
  );
}

async function generateWithResilience(
  ai: GoogleGenAI,
  params: {
    model: string;
    contents: Content[] | string;
    config: {
      systemInstruction?: string;
      thinkingConfig?: { thinkingLevel: ThinkingLevel };
      tools?: Array<{ googleSearch?: Record<string, never>; urlContext?: Record<string, never> }>;
      responseMimeType?: string;
      responseSchema?: Record<string, unknown>;
    };
    depth: DepthKey;
    timeoutMs?: number;
  }
) {
  const attempt = async (
    modelName: string,
    thinkingLevel: ThinkingLevel,
    stripTools: boolean
  ) => {
    const nextConfig = { ...params.config };
    if (stripTools) {
      delete nextConfig.tools;
    }
    return withTimeout(
      ai.models.generateContent({
        model: modelName,
        contents: params.contents,
        config: {
          ...nextConfig,
          thinkingConfig: { thinkingLevel },
        },
      }),
      params.timeoutMs ?? 35000
    );
  };

  const hasTools = Boolean(params.config.tools && params.config.tools.length > 0);
  const rawFallbacks = [
    'gemini-3.5-flash-lite',
    'gemini-3.6-flash',
    'gemini-3.5-flash',
    'gemini-helium',
    'gemini-4-hydrogen',
  ].filter((m) => m !== params.model);

  const candidates: Array<{
    model: string;
    level: ThinkingLevel;
    delayMs: number;
    stripTools: boolean;
  }> = [
    {
      model: params.model,
      level: mapThinkingLevel(params.model, params.depth),
      delayMs: 0,
      stripTools: false,
    },
    ...(hasTools
      ? [
          {
            model: params.model,
            level: mapThinkingLevel(params.model, params.depth),
            delayMs: 80,
            stripTools: true,
          },
        ]
      : [
          {
            model: params.model,
            level: mapThinkingLevel(params.model, 'fast'),
            delayMs: 120,
            stripTools: true,
          },
        ]),
    ...rawFallbacks.map((m, i) => ({
      model: m,
      level: mapThinkingLevel(m, params.depth),
      delayMs: 120 + i * 100,
      stripTools: true,
    })),
  ];

  let lastErr: unknown;
  for (const c of candidates) {
    if (c.delayMs > 0) await sleep(c.delayMs);
    try {
      return await attempt(c.model, c.level, c.stripTools);
    } catch (err) {
      lastErr = err;
      const canRecover = c.stripTools
        ? isTransientUnavailable(err) ||
          (err instanceof Error &&
            (err.message.includes('NOT_FOUND') || err.message.includes('404')))
        : isRecoverableToolError(err);
      if (!canRecover) throw err;
    }
  }
  throw lastErr;
}

async function streamWithResilience(
  ai: GoogleGenAI,
  params: {
    model: string;
    contents: Content[] | string;
    config: {
      systemInstruction?: string;
      tools?: Array<{ googleSearch?: Record<string, never>; urlContext?: Record<string, never> }>;
    };
    depth: DepthKey;
    timeoutMs?: number;
    firstTokenTimeoutMs?: number;
  },
  onChunk: (text: string, groundingChunks?: unknown[]) => void
): Promise<void> {
  const hasTools = Boolean(params.config.tools && params.config.tools.length > 0);
  const streamFallbacks = [
    'gemini-3.5-flash-lite',
    'gemini-3.6-flash',
    'gemini-3.5-flash',
    'gemini-helium',
    'gemini-4-hydrogen',
  ].filter((m) => m !== params.model);

  const candidates: Array<{
    model: string;
    level: ThinkingLevel;
    delayMs: number;
    stripTools: boolean;
  }> = [
    {
      model: params.model,
      level: mapThinkingLevel(params.model, params.depth),
      delayMs: 0,
      stripTools: false,
    },
    ...(hasTools
      ? [
          {
            model: params.model,
            level: mapThinkingLevel(params.model, params.depth),
            delayMs: 60,
            stripTools: true,
          },
        ]
      : [
          {
            model: params.model,
            level: mapThinkingLevel(params.model, 'fast'),
            delayMs: 100,
            stripTools: true,
          },
        ]),
    ...streamFallbacks.map((m, i) => ({
      model: m,
      level: mapThinkingLevel(m, params.depth),
      delayMs: 100 + i * 80,
      stripTools: true,
    })),
  ];

  let lastErr: unknown;
  for (const c of candidates) {
    if (c.delayMs > 0) await sleep(c.delayMs);
    let emittedAny = false;
    let cancelled = false;
    let firstTokenTimer: ReturnType<typeof setTimeout> | undefined;
    try {
      const nextConfig = { ...params.config };
      if (c.stripTools) {
        delete nextConfig.tools;
      }
      const streamPromise = (async () => {
        const stream = await ai.models.generateContentStream({
          model: c.model,
          contents: params.contents,
          config: {
            ...nextConfig,
            thinkingConfig: { thinkingLevel: c.level },
          },
        });
        for await (const chunk of stream) {
          if (cancelled) break;
          const text = chunk.text ?? '';
          const grounding = chunk.candidates?.[0]?.groundingMetadata?.groundingChunks as
            | unknown[]
            | undefined;
          if (text || (Array.isArray(grounding) && grounding.length > 0)) {
            if (!emittedAny && firstTokenTimer) {
              clearTimeout(firstTokenTimer);
              firstTokenTimer = undefined;
            }
            emittedAny = true;
            onChunk(text, grounding);
          }
        }
      })();

      const firstTokenLimit = params.firstTokenTimeoutMs ?? 0;
      const raced =
        firstTokenLimit > 0
          ? Promise.race([
              streamPromise,
              new Promise<never>((_resolve, reject) => {
                firstTokenTimer = setTimeout(() => {
                  if (!emittedAny) {
                    cancelled = true;
                    reject(new Error('TIMEOUT'));
                  }
                }, firstTokenLimit);
              }),
            ])
          : streamPromise;

      await withTimeout(raced, params.timeoutMs ?? 60000);
      if (firstTokenTimer) clearTimeout(firstTokenTimer);
      return;
    } catch (err) {
      if (firstTokenTimer) clearTimeout(firstTokenTimer);
      cancelled = true;
      lastErr = err;
      const canRecover = c.stripTools
        ? isTransientUnavailable(err) ||
          (err instanceof Error &&
            (err.message.includes('NOT_FOUND') || err.message.includes('404')))
        : isRecoverableToolError(err);
      if (emittedAny || !canRecover) {
        throw err;
      }
    }
  }
  throw lastErr;
}

function formatGeminiError(
  err: unknown,
  context: 'chat' | 'media' = 'media'
): {
  status: number;
  message: string;
  code?: string;
} {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('GEMINI_API_KEY is not configured')) {
    return {
      status: 500,
      code: 'SERVER_NOT_CONFIGURED',
      message: 'AI service is not ready on the server right now.',
    };
  }
  if (
    ((raw.includes('FreeTier') || raw.includes('Free Tier')) &&
      raw.includes('limit: 0')) ||
    raw.includes('billing') ||
    raw.includes('PAYMENT_REQUIRED') ||
    raw.includes('402')
  ) {
    return {
      status: 402,
      code: 'FREE_TIER_MEDIA_LIMIT',
      message:
        context === 'chat'
          ? 'The AI answer service hit a quota limit right now. Please try again shortly.'
          : 'AI Photo & Video generation requires a paid Gemini API key with media quota enabled. Select a paid key in AI Studio to generate real AI photos and videos.',
    };
  }
  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      code: 'MODEL_FORBIDDEN',
      message:
        context === 'chat'
          ? 'The AI answer service rejected the active API key. Please check the server API key configuration and retry.'
          : 'This AI media model is unavailable for the active API key. Select a paid Gemini API key with access to image and video models and try again.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      code: 'TRANSIENT_QUOTA',
      message:
        'AI generation rate limit was reached right now. Please wait a few seconds before trying again.',
    };
  }
  if (raw.includes('503') || raw.includes('UNAVAILABLE')) {
    return {
      status: 503,
      code: 'MODEL_OVERLOADED',
      message:
        'The AI model is temporarily experiencing high demand. Please retry in a few seconds.',
    };
  }
  if (raw.includes('NOT_FOUND') || raw.includes('404')) {
    return {
      status: 404,
      code: 'MODEL_NOT_FOUND',
      message: 'Requested Gemini model was unavailable. Please try another mode.',
    };
  }
  if (raw.includes('TIMEOUT')) {
    return {
      status: 504,
      code: 'TIMEOUT',
      message: 'The answer took a bit too long right now. Please tap retry and try again.',
    };
  }
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string } };
    if (parsed?.error?.message) {
      return { status: 500, message: parsed.error.message };
    }
  } catch {
    // raw is plain string
  }
  return { status: 500, message: raw || 'Unexpected error communicating with Gemini.' };
}

interface VerifiedFirebaseCaller {
  uid: string;
  email?: string;
  displayName?: string;
  emailVerified: boolean;
  isVerifiedOwner: boolean;
  idToken: string;
  isLocalAccount?: boolean;
}

interface ServerMediaTokenRecord {
  id: string;
  label: string;
  active: boolean;
  assignedUid: string;
  photoAllowance: number;
  videoAllowance: number;
  photosUsed: number;
  videosUsed: number;
  maxRedemptions: number;
  redemptionsCount: number;
  redeemedByUids: string[];
  expiresAtMs: number;
}

let cachedSecureTokenCerts: { certs: Record<string, string>; expiresAtMs: number } | null =
  null;

async function getGoogleSecureTokenCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (cachedSecureTokenCerts && now < cachedSecureTokenCerts.expiresAtMs) {
    return cachedSecureTokenCerts.certs;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com',
    { signal: AbortSignal.timeout(4000) }
  );
  if (!resp.ok) {
    throw new Error(`Failed to fetch Firebase signing certs (${resp.status}).`);
  }
  const certs = (await resp.json()) as Record<string, string>;
  const cc = resp.headers.get('cache-control') || '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cc);
  const ttlSec = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) : 3600;
  cachedSecureTokenCerts = {
    certs,
    expiresAtMs: now + ttlSec * 1000,
  };
  return certs;
}

function decodeBase64UrlToBuffer(segment: string): Buffer {
  const pad = segment.length % 4 === 0 ? '' : '='.repeat(4 - (segment.length % 4));
  const b64 = segment.replace(/-/g, '+').replace(/_/g, '/') + pad;
  return Buffer.from(b64, 'base64');
}

async function verifyFirebaseTokenString(
  jwt: string
): Promise<VerifiedFirebaseCaller | null> {
  const cleanJwt = jwt.trim();
  const parts = cleanJwt.split('.');
  if (parts.length !== 3) return null;

  try {
    const header = JSON.parse(decodeBase64UrlToBuffer(parts[0]).toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    const payload = JSON.parse(decodeBase64UrlToBuffer(parts[1]).toString('utf8')) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      email?: string;
      name?: string;
      email_verified?: boolean;
    };

    if (header.alg !== 'RS256' || !header.kid) return null;
    if (payload.aud !== firebaseAppletConfig.projectId) return null;
    if (payload.iss !== `https://securetoken.google.com/${firebaseAppletConfig.projectId}`) {
      return null;
    }
    if (!payload.sub || typeof payload.sub !== 'string') return null;

    const nowSec = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec - 30) return null;
    if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return null;

    const certs = await getGoogleSecureTokenCerts();
    const cert = certs[header.kid];
    if (!cert) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${parts[0]}.${parts[1]}`);
    verifier.end();
    const validSig = verifier.verify(cert, decodeBase64UrlToBuffer(parts[2]));
    if (!validSig) return null;

    const email = typeof payload.email === 'string' ? payload.email : undefined;
    const displayName =
      typeof payload.name === 'string' && payload.name.trim()
        ? payload.name.trim().slice(0, 60)
        : undefined;
    const emailVerified = Boolean(payload.email_verified);
    const isRevoked = isRevokedAdminIdentity({
      uid: payload.sub,
      email,
      displayName,
    });
    const isVerifiedOwner = !isRevoked && isRealOwnerUid(payload.sub);

    return {
      uid: payload.sub,
      email,
      displayName,
      emailVerified,
      isVerifiedOwner,
      idToken: cleanJwt,
    };
  } catch {
    return null;
  }
}

async function verifyFirebaseBearerToken(
  req: Request
): Promise<VerifiedFirebaseCaller | null> {
  const authHeader = req.header('authorization') || req.header('Authorization') || '';
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  if (!match) return null;
  return verifyFirebaseTokenString(match[1]);
}

function decodeFirestoreRestField(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  if ('stringValue' in obj) return String(obj.stringValue);
  if ('booleanValue' in obj) return Boolean(obj.booleanValue);
  if ('integerValue' in obj) return Number(obj.integerValue);
  if ('doubleValue' in obj) return Number(obj.doubleValue);
  if ('nullValue' in obj) return null;
  if ('arrayValue' in obj) {
    const arr = (obj.arrayValue as { values?: unknown[] } | undefined)?.values;
    return Array.isArray(arr) ? arr.map(decodeFirestoreRestField) : [];
  }
  if ('mapValue' in obj) {
    const fields = (obj.mapValue as { fields?: Record<string, unknown> } | undefined)?.fields;
    if (!fields) return {};
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreRestField(v);
    }
    return out;
  }
  return undefined;
}

async function fetchMediaTokenFromFirestore(
  code: string,
  bearerToken?: string
): Promise<ServerMediaTokenRecord | null> {
  const cleanCode = code.trim().toUpperCase();
  if (!/^[A-Z0-9_-]{4,40}$/.test(cleanCode)) return null;

  const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseAppletConfig.projectId
  )}/databases/${encodeURIComponent(
    firebaseAppletConfig.firestoreDatabaseId
  )}/documents/mediaTokens/${encodeURIComponent(cleanCode)}`;

  const url = bearerToken
    ? baseUrl
    : `${baseUrl}?key=${encodeURIComponent(firebaseAppletConfig.apiKey)}`;

  const headers: Record<string, string> = {};
  if (bearerToken) {
    headers.Authorization = `Bearer ${bearerToken}`;
  }

  try {
    const resp = await fetch(url, { headers, signal: AbortSignal.timeout(3000) });
    if (!resp.ok) {
      return loadServerMediaTokensMap()[cleanCode] || null;
    }
    const json = (await resp.json()) as { fields?: Record<string, unknown> };
    const f = json.fields;
    if (!f) {
      return loadServerMediaTokensMap()[cleanCode] || null;
    }

    const rawUids = decodeFirestoreRestField(f.redeemedByUids);
  return {
    id: cleanCode,
    label: String(decodeFirestoreRestField(f.label) ?? 'AI Media Pass'),
    active: decodeFirestoreRestField(f.active) !== false,
    assignedUid: String(decodeFirestoreRestField(f.assignedUid) ?? ''),
    photoAllowance: Number(decodeFirestoreRestField(f.photoAllowance) ?? 0),
    videoAllowance: Number(decodeFirestoreRestField(f.videoAllowance) ?? 0),
    photosUsed: Math.max(0, Number(decodeFirestoreRestField(f.photosUsed) ?? 0)),
    videosUsed: Math.max(0, Number(decodeFirestoreRestField(f.videosUsed) ?? 0)),
    maxRedemptions: Math.max(1, Number(decodeFirestoreRestField(f.maxRedemptions) ?? 1)),
    redemptionsCount: Math.max(0, Number(decodeFirestoreRestField(f.redemptionsCount) ?? 0)),
    redeemedByUids: Array.isArray(rawUids)
      ? rawUids.filter((u): u is string => typeof u === 'string')
      : [],
      expiresAtMs: Math.max(0, Number(decodeFirestoreRestField(f.expiresAtMs) ?? 0)),
    };
  } catch {
    return loadServerMediaTokensMap()[cleanCode] || null;
  }
}

const firestoreRestBase = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
  firebaseAppletConfig.projectId
)}/databases/${encodeURIComponent(firebaseAppletConfig.firestoreDatabaseId)}/documents`;

interface ServerWorkspaceConfigDoc {
  allowNewSignups?: boolean;
  adminAbuseEnabled?: boolean;
  adminAbuseEventId?: string;
  adminAbuseStartedAtMs?: number;
  adminAbuseUntilMs?: number;
  adminAbuseNote?: string;
}

let cachedWorkspaceConfig: { data: ServerWorkspaceConfigDoc | null; expiresAtMs: number } | null =
  null;

async function fetchWorkspaceConfigFromFirestore(): Promise<ServerWorkspaceConfigDoc | null> {
  const now = Date.now();
  if (cachedWorkspaceConfig && now < cachedWorkspaceConfig.expiresAtMs) {
    return cachedWorkspaceConfig.data;
  }
  try {
    const resp = await fetch(
      `${firestoreRestBase}/config/app?key=${encodeURIComponent(firebaseAppletConfig.apiKey)}`,
      { signal: AbortSignal.timeout(2500) }
    );
    if (!resp.ok) {
      cachedWorkspaceConfig = { data: null, expiresAtMs: now + 2000 };
      return null;
    }
    const json = (await resp.json()) as { fields?: Record<string, unknown> };
    const f = json.fields;
    if (!f) {
      cachedWorkspaceConfig = { data: null, expiresAtMs: now + 2000 };
      return null;
    }
    const parsed: ServerWorkspaceConfigDoc = {
      allowNewSignups: decodeFirestoreRestField(f.allowNewSignups) !== false,
      adminAbuseEnabled: decodeFirestoreRestField(f.adminAbuseEnabled) === true,
      adminAbuseEventId: String(decodeFirestoreRestField(f.adminAbuseEventId) ?? ''),
      adminAbuseStartedAtMs: Math.max(
        0,
        Number(decodeFirestoreRestField(f.adminAbuseStartedAtMs) ?? 0)
      ),
      adminAbuseUntilMs: Math.max(0, Number(decodeFirestoreRestField(f.adminAbuseUntilMs) ?? 0)),
      adminAbuseNote: String(decodeFirestoreRestField(f.adminAbuseNote) ?? ''),
    };
    cachedWorkspaceConfig = { data: parsed, expiresAtMs: now + 2000 };
    return parsed;
  } catch {
    return cachedWorkspaceConfig?.data ?? null;
  }
}

const userAccessCache = new Map<
  string,
  { forceOffline: boolean; reason: string; expiresAtMs: number }
>();

async function fetchUserAccessControlFromFirestore(
  uid: string,
  bearerToken: string
): Promise<{ forceOffline: boolean; reason: string }> {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) {
    return { forceOffline: false, reason: '' };
  }
  const now = Date.now();
  const cached = userAccessCache.get(uid);
  if (cached && now < cached.expiresAtMs) {
    return { forceOffline: cached.forceOffline, reason: cached.reason };
  }
  try {
    const resp = await fetch(`${firestoreRestBase}/userAccess/${encodeURIComponent(uid)}`, {
      headers: { Authorization: `Bearer ${bearerToken}` },
      signal: AbortSignal.timeout(2500),
    });
    if (!resp.ok) {
      const entry = { forceOffline: false, reason: '', expiresAtMs: now + 4000 };
      userAccessCache.set(uid, entry);
      return { forceOffline: false, reason: '' };
    }
    const json = (await resp.json()) as { fields?: Record<string, unknown> };
    const f = json.fields;
    const forceOffline = f ? decodeFirestoreRestField(f.forceOffline) === true : false;
    const reason = f ? String(decodeFirestoreRestField(f.reason) ?? '') : '';
    if (userAccessCache.size > 2000) userAccessCache.clear();
    userAccessCache.set(uid, { forceOffline, reason, expiresAtMs: now + 4000 });
    return { forceOffline, reason };
  } catch {
    return { forceOffline: false, reason: '' };
  }
}

async function fetchAbuseWalletFromFirestore(
  uid: string,
  bearerToken: string
): Promise<{ tokensBalance: number; claimedEventIds: string[] } | null> {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) return null;
  try {
    const resp = await fetch(`${firestoreRestBase}/abuseTokenWallets/${encodeURIComponent(uid)}`, {
      headers: { Authorization: `Bearer ${bearerToken}` },
    });
    if (!resp.ok) return null;
    const json = (await resp.json()) as { fields?: Record<string, unknown> };
    const f = json.fields;
    if (!f) return null;
    const rawIds = decodeFirestoreRestField(f.claimedEventIds);
    return {
      tokensBalance: Math.max(0, Number(decodeFirestoreRestField(f.tokensBalance) ?? 0)),
      claimedEventIds: Array.isArray(rawIds)
        ? rawIds.filter((s): s is string => typeof s === 'string')
        : [],
    };
  } catch {
    return null;
  }
}

function getSaturdayPtWindowInfo(nowMs = Date.now()): {
  isSaturdayWindow: boolean;
  isSaturdayZeroHold: boolean;
  eventId: string;
  dateLabel: string;
} {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Los_Angeles',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(new Date(nowMs));
    const lookup = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    const isSaturday = lookup.weekday === 'Sat';
    const hourNum = Number(lookup.hour) % 24;
    const minuteNum = Number(lookup.minute);
    const secondNum = Number(lookup.second);
    const isZeroHold = isSaturday && hourNum === 17 && minuteNum === 0 && secondNum === 0;
    const isFiveToSixPm = hourNum === 17 && !isZeroHold;
    const dateLabel = `${lookup.year}-${lookup.month}-${lookup.day}`;
    return {
      isSaturdayWindow: isSaturday && isFiveToSixPm,
      isSaturdayZeroHold: isZeroHold,
      eventId: `sat-${dateLabel}-17pt`,
      dateLabel,
    };
  } catch {
    const d = new Date(nowMs);
    const isZeroHold = d.getUTCDay() === 6 && d.getUTCHours() === 17 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0;
    const isSaturday = d.getUTCDay() === 6 && d.getUTCHours() === 17 && !isZeroHold;
    const iso = d.toISOString().slice(0, 10);
    return {
      isSaturdayWindow: isSaturday,
      isSaturdayZeroHold: isZeroHold,
      eventId: `sat-${iso}-17utc`,
      dateLabel: iso,
    };
  }
}

interface ServerAdminAbuseState {
  active: boolean;
  manualActive: boolean;
  scheduledActive: boolean;
  eventId: string;
  startedAtMs: number;
  untilMs: number;
  note: string;
  scheduleLabel: string;
}

async function getServerAdminAbuseState(): Promise<ServerAdminAbuseState> {
  const now = Date.now();
  const serverCfg = loadServerWorkspaceConfig();
  const fbCfg = serverCfg ? null : await fetchWorkspaceConfigFromFirestore();
  const cfg = serverCfg
    ? serverCfg
    : fbCfg;
  const sat = getSaturdayPtWindowInfo(now);
  const startedAtMs = Number(cfg?.adminAbuseStartedAtMs ?? 0);
  const isManualPreCountdown = Boolean(
    cfg?.adminAbuseEnabled && startedAtMs > now && startedAtMs - now <= 15000
  );
  const isManualZeroHold = Boolean(
    cfg?.adminAbuseEnabled &&
      startedAtMs > 0 &&
      now >= startedAtMs &&
      now < startedAtMs + 1000
  );
  const manualActive = Boolean(
    cfg?.adminAbuseEnabled &&
      !isManualPreCountdown &&
      !isManualZeroHold &&
      (!cfg.adminAbuseUntilMs || now <= cfg.adminAbuseUntilMs)
  );
  const scheduledActive = sat.isSaturdayWindow;
  const active = manualActive || scheduledActive;
  const eventId = manualActive
    ? cfg?.adminAbuseEventId?.trim() || 'manual-admin-abuse'
    : scheduledActive
      ? sat.eventId
      : '';
  return {
    active,
    manualActive,
    scheduledActive,
    eventId,
    startedAtMs: cfg?.adminAbuseEnabled ? startedAtMs : 0,
    untilMs: cfg?.adminAbuseEnabled ? cfg?.adminAbuseUntilMs || 0 : 0,
    note: cfg?.adminAbuseNote || '',
    scheduleLabel: 'Every Saturday 5:00–6:00 PM PT',
  };
}

const SERVER_TOKEN_PACK_CATALOG: Record<
  string,
  { tokens: number; priceCents: number; priceLabel: string; productName?: string }
> = {
  spark_upgrade: {
    tokens: 250,
    priceCents: 499,
    priceLabel: '$4.99',
    productName: 'Spark Paid Version Upgrade + 250 AI Tokens (Quora)',
  },
  pack_25: { tokens: 25, priceCents: 100, priceLabel: '$1.00' },
  pack_50: { tokens: 50, priceCents: 150, priceLabel: '$1.50' },
  pack_100: { tokens: 100, priceCents: 200, priceLabel: '$2.00' },
  pack_500: { tokens: 500, priceCents: 500, priceLabel: '$5.00' },
  pack_1000: { tokens: 1000, priceCents: 1000, priceLabel: '$10.00' },
};

const SPARK_VAULT_DIR = path.join(process.cwd(), '.spark-vault');
try {
  fs.mkdirSync(SPARK_VAULT_DIR, { recursive: true, mode: 0o700 });
} catch {
  // fallback handled on write
}

function resolveSafeVaultPath(filename: string, legacyTmpFilename?: string): string {
  const vaultPath = path.join(SPARK_VAULT_DIR, filename);
  if (legacyTmpFilename) {
    const legacyPath = path.join(os.tmpdir(), legacyTmpFilename);
    try {
      if (!fs.existsSync(vaultPath) && fs.existsSync(legacyPath)) {
        fs.mkdirSync(SPARK_VAULT_DIR, { recursive: true, mode: 0o700 });
        fs.copyFileSync(legacyPath, vaultPath);
        try {
          fs.chmodSync(vaultPath, 0o600);
        } catch {
          // ignore chmod restrictions
        }
      }
    } catch {
      // ignore migration edge cases
    }
  }
  return vaultPath;
}

const STRIPE_FULFILLED_FILE = resolveSafeVaultPath(
  'spark-stripe-fulfilled.json',
  'spark-stripe-fulfilled.json'
);

function loadFulfilledStripeSessions(): Set<string> {
  try {
    if (!fs.existsSync(STRIPE_FULFILLED_FILE)) return new Set();
    const raw = fs.readFileSync(STRIPE_FULFILLED_FILE, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? new Set(parsed.filter((s): s is string => typeof s === 'string'))
      : new Set();
  } catch {
    return new Set();
  }
}

function saveFulfilledStripeSession(sessionId: string): void {
  const existing = loadFulfilledStripeSessions();
  existing.add(sessionId);
  const recent = Array.from(existing).slice(-5000);
  const tmpFile = `${STRIPE_FULFILLED_FILE}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(recent), 'utf8');
  fs.renameSync(tmpFile, STRIPE_FULFILLED_FILE);
  try {
    fs.chmodSync(STRIPE_FULFILLED_FILE, 0o600);
  } catch {
    // ignore chmod issues on unsupported filesystems
  }
}

interface PaidWalletRecord {
  tokensBalance: number;
  tokensUsed: number;
  firestoreTokensDebited?: number;
  sparkUpgraded?: boolean;
  sparkUpgradedAtMs?: number;
  updatedAtMs: number;
}

const PAID_WALLETS_FILE = resolveSafeVaultPath(
  'spark-paid-wallets.json',
  'spark-paid-wallets.json'
);
const PAID_WALLETS_VAULT_BACKUP_FILE = resolveSafeVaultPath('spark-paid-wallets.vault.json');

function readPaidWalletsFile(filePath: string): Record<string, PaidWalletRecord> {
  try {
    if (!fs.existsSync(filePath)) return {};
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, PaidWalletRecord>;
  } catch {
    return {};
  }
}

function loadPaidWalletsMap(): Record<string, PaidWalletRecord> {
  const primary = readPaidWalletsFile(PAID_WALLETS_FILE);
  const backup = readPaidWalletsFile(PAID_WALLETS_VAULT_BACKUP_FILE);
  const merged: Record<string, PaidWalletRecord> = { ...backup };
  for (const [k, v] of Object.entries(primary)) {
    const existing = merged[k];
    if (!existing || (v.updatedAtMs || 0) >= (existing.updatedAtMs || 0)) {
      merged[k] = {
        ...v,
        firestoreTokensDebited: Math.max(
          Number(v.firestoreTokensDebited || 0),
          Number(existing?.firestoreTokensDebited || 0)
        ),
        sparkUpgraded: Boolean(v.sparkUpgraded || existing?.sparkUpgraded),
      };
    }
  }
  return merged;
}

function savePaidWalletsMap(map: Record<string, PaidWalletRecord>): void {
  fs.mkdirSync(SPARK_VAULT_DIR, { recursive: true, mode: 0o700 });
  const existing = {
    ...readPaidWalletsFile(PAID_WALLETS_VAULT_BACKUP_FILE),
    ...readPaidWalletsFile(PAID_WALLETS_FILE),
  };
  const merged: Record<string, PaidWalletRecord> = { ...existing };
  for (const [k, v] of Object.entries(map)) {
    merged[k] = {
      ...v,
      firestoreTokensDebited: Math.max(
        Number(v.firestoreTokensDebited || 0),
        Number(existing[k]?.firestoreTokensDebited || 0)
      ),
      sparkUpgraded: Boolean(v.sparkUpgraded || existing[k]?.sparkUpgraded),
    };
  }
  atomicWriteJsonFile(PAID_WALLETS_FILE, merged);
  atomicWriteJsonFile(PAID_WALLETS_VAULT_BACKUP_FILE, merged);
}

function getPaidTokenBalance(walletKey: string): number {
  if (!walletKey) return 0;
  const map = loadPaidWalletsMap();
  return Math.max(0, Math.round(Number(map[walletKey]?.tokensBalance ?? 0)));
}

function getFirestoreTokensDebited(walletKey: string): number {
  if (!walletKey) return 0;
  const map = loadPaidWalletsMap();
  return Math.max(0, Math.round(Number(map[walletKey]?.firestoreTokensDebited ?? 0)));
}

function addFirestoreTokensDebit(walletKey: string, tokensToDebit: number): number {
  if (!walletKey || tokensToDebit <= 0) return getFirestoreTokensDebited(walletKey);
  const map = loadPaidWalletsMap();
  const prev = map[walletKey] || { tokensBalance: 0, tokensUsed: 0, updatedAtMs: Date.now() };
  const nextDebit = Math.max(0, Math.round(Number(prev.firestoreTokensDebited ?? 0) + tokensToDebit));
  map[walletKey] = {
    ...prev,
    firestoreTokensDebited: nextDebit,
    tokensUsed: Math.max(0, Math.round((prev.tokensUsed || 0) + tokensToDebit)),
    updatedAtMs: Date.now(),
  };
  savePaidWalletsMap(map);
  return nextDebit;
}

function isWalletSparkUpgraded(walletKey: string): boolean {
  if (!walletKey) return false;
  const map = loadPaidWalletsMap();
  const entry = map[walletKey];
  return Boolean(entry?.sparkUpgraded || (entry?.tokensBalance ?? 0) > 0 || (entry?.tokensUsed ?? 0) > 0);
}

function addPaidTokens(walletKey: string, tokensToAdd: number, markSparkUpgraded = true): number {
  const map = loadPaidWalletsMap();
  const prev = map[walletKey] || { tokensBalance: 0, tokensUsed: 0, updatedAtMs: Date.now() };
  const rawTotal = prev.tokensBalance + tokensToAdd;
  const nextBalance = Number.isFinite(rawTotal)
    ? Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.round(rawTotal)))
    : Number.MAX_SAFE_INTEGER;
  const now = Date.now();
  map[walletKey] = {
    ...prev,
    tokensBalance: nextBalance,
    tokensUsed: Math.max(0, Math.round(prev.tokensUsed || 0)),
    sparkUpgraded: Boolean(prev.sparkUpgraded || markSparkUpgraded),
    sparkUpgradedAtMs: prev.sparkUpgradedAtMs || (markSparkUpgraded ? now : undefined),
    updatedAtMs: now,
  };
  savePaidWalletsMap(map);
  return nextBalance;
}

function deductPaidTokens(walletKey: string, tokensToDeduct: number): number {
  const amount = Math.max(0, Math.round(tokensToDeduct));
  if (!walletKey || amount <= 0) return getPaidTokenBalance(walletKey);
  const map = loadPaidWalletsMap();
  const prev = map[walletKey];
  if (!prev || prev.tokensBalance < amount) return prev?.tokensBalance ?? 0;
  const nextBalance = Math.max(0, prev.tokensBalance - amount);
  map[walletKey] = {
    ...prev,
    tokensBalance: nextBalance,
    tokensUsed: Math.max(0, Math.round((prev.tokensUsed || 0) + amount)),
    updatedAtMs: Date.now(),
  };
  savePaidWalletsMap(map);
  return nextBalance;
}

function consumePaidToken(walletKey: string): number {
  const map = loadPaidWalletsMap();
  const prev = map[walletKey];
  if (!prev || prev.tokensBalance < 1) return 0;
  const nextBalance = prev.tokensBalance - 1;
  map[walletKey] = {
    ...prev,
    tokensBalance: nextBalance,
    tokensUsed: (prev.tokensUsed || 0) + 1,
    updatedAtMs: Date.now(),
  };
  savePaidWalletsMap(map);
  return nextBalance;
}

// --- Background Skins Store (Custom Photos, Multipliers, Token Price & Purchase Caps) ---
interface ServerBackgroundSkinRecord {
  id: string;
  name: string;
  imageUrl: string;
  multiplier: number;
  tokenPrice: number;
  maxPurchases: number; // 0 = unlimited buyers
  purchasedByUids: string[];
  active: boolean;
  archived?: boolean;
  createdBy: string;
  clientCreatedAt: number;
  clientUpdatedAt: number;
}

interface ServerBackgroundSkinsStore {
  skins: ServerBackgroundSkinRecord[];
  ownershipByActor: Record<string, string[]>;
  equippedByActor: Record<string, string>;
}

const BACKGROUND_SKINS_FILE = resolveSafeVaultPath(
  'spark-background-skins.json',
  'spark-background-skins.json'
);
const BACKGROUND_SKINS_VAULT_BACKUP_FILE = resolveSafeVaultPath(
  'spark-background-skins.vault.json'
);

function readBackgroundSkinsStoreFile(filePath: string): ServerBackgroundSkinsStore | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<ServerBackgroundSkinsStore> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      skins: Array.isArray(parsed.skins) ? (parsed.skins as ServerBackgroundSkinRecord[]) : [],
      ownershipByActor:
        parsed.ownershipByActor && typeof parsed.ownershipByActor === 'object'
          ? (parsed.ownershipByActor as Record<string, string[]>)
          : {},
      equippedByActor:
        parsed.equippedByActor && typeof parsed.equippedByActor === 'object'
          ? (parsed.equippedByActor as Record<string, string>)
          : {},
    };
  } catch {
    return null;
  }
}

function loadBackgroundSkinsStore(): ServerBackgroundSkinsStore {
  const primary = readBackgroundSkinsStoreFile(BACKGROUND_SKINS_FILE);
  const backup = readBackgroundSkinsStoreFile(BACKGROUND_SKINS_VAULT_BACKUP_FILE);
  if (!primary && !backup) {
    return {
      skins: [],
      ownershipByActor: {},
      equippedByActor: {},
    };
  }
  if (primary && !backup) return primary;
  if (!primary && backup) return backup;

  const p = primary!;
  const b = backup!;
  const skinsById = new Map<string, ServerBackgroundSkinRecord>();
  for (const s of [...b.skins, ...p.skins]) {
    const existing = skinsById.get(s.id);
    if (!existing) {
      skinsById.set(s.id, {
        ...s,
        purchasedByUids: Array.isArray(s.purchasedByUids) ? [...new Set(s.purchasedByUids)] : [],
      });
    } else {
      const winner = (s.clientUpdatedAt || 0) >= (existing.clientUpdatedAt || 0) ? s : existing;
      const mergedBuyers = [
        ...new Set([
          ...(Array.isArray(existing.purchasedByUids) ? existing.purchasedByUids : []),
          ...(Array.isArray(s.purchasedByUids) ? s.purchasedByUids : []),
        ]),
      ];
      skinsById.set(s.id, {
        ...winner,
        purchasedByUids: mergedBuyers,
      });
    }
  }

  const mergedOwnership: Record<string, string[]> = {};
  for (const actorKey of new Set([
    ...Object.keys(b.ownershipByActor),
    ...Object.keys(p.ownershipByActor),
  ])) {
    const merged = [
      ...new Set([
        ...(Array.isArray(b.ownershipByActor[actorKey]) ? b.ownershipByActor[actorKey] : []),
        ...(Array.isArray(p.ownershipByActor[actorKey]) ? p.ownershipByActor[actorKey] : []),
      ]),
    ];
    if (merged.length > 0) mergedOwnership[actorKey] = merged;
  }

  return {
    skins: Array.from(skinsById.values()).sort(
      (x, y) => (y.clientCreatedAt || 0) - (x.clientCreatedAt || 0)
    ),
    ownershipByActor: mergedOwnership,
    equippedByActor: { ...b.equippedByActor, ...p.equippedByActor },
  };
}

function saveBackgroundSkinsStore(store: ServerBackgroundSkinsStore): void {
  fs.mkdirSync(SPARK_VAULT_DIR, { recursive: true, mode: 0o700 });
  atomicWriteJsonFile(BACKGROUND_SKINS_FILE, store);
  atomicWriteJsonFile(BACKGROUND_SKINS_VAULT_BACKUP_FILE, store);
}

function sanitizeSkinMultiplier(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 1;
  const clamped = Math.max(1, Math.min(1000, n));
  return Math.round(clamped * 100) / 100;
}

function sanitizeSkinImageUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 3_500_000) return '';
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  if (/^https?:\/\/[^\s"'<>]+$/i.test(trimmed) && trimmed.length <= 2048) {
    return trimmed;
  }
  return '';
}

function serializeSkinForClient(
  skin: ServerBackgroundSkinRecord,
  ownedSet: Set<string>,
  equippedSkinId: string | null,
  isOwner: boolean
) {
  const purchasesCount = Array.isArray(skin.purchasedByUids) ? skin.purchasedByUids.length : 0;
  const soldOut = skin.maxPurchases > 0 && purchasesCount >= skin.maxPurchases;
  return {
    id: skin.id,
    name: skin.name,
    imageUrl: skin.imageUrl,
    multiplier: sanitizeSkinMultiplier(skin.multiplier),
    tokenPrice: Math.max(0, Math.round(Number(skin.tokenPrice || 0))),
    maxPurchases: Math.max(0, Math.round(Number(skin.maxPurchases || 0))),
    purchasesCount,
    active: skin.active !== false,
    archived: Boolean(skin.archived),
    createdBy: skin.createdBy || 'Quora',
    clientCreatedAt: skin.clientCreatedAt || Date.now(),
    clientUpdatedAt: skin.clientUpdatedAt || Date.now(),
    ownedByMe: isOwner || ownedSet.has(skin.id),
    equippedByMe: equippedSkinId === skin.id,
    soldOut,
  };
}

function getActorActiveSkinInfo(actorKey: string, isOwner = false) {
  const store = loadBackgroundSkinsStore();
  const ownedIds = Array.isArray(store.ownershipByActor[actorKey])
    ? store.ownershipByActor[actorKey]
    : [];
  const ownedSet = new Set(ownedIds);
  const rawEquippedId = store.equippedByActor[actorKey] || null;
  const equippedRecord = rawEquippedId
    ? store.skins.find(
        (s) =>
          s.id === rawEquippedId &&
          (isOwner || ownedSet.has(s.id) || (s.active && s.tokenPrice === 0 && s.maxPurchases === 0))
      ) || null
    : null;
  const activeMultiplier = equippedRecord
    ? sanitizeSkinMultiplier(equippedRecord.multiplier)
    : 1;
  return {
    store,
    ownedIds,
    ownedSet,
    equippedSkinId: equippedRecord ? equippedRecord.id : null,
    equippedSkin: equippedRecord
      ? serializeSkinForClient(equippedRecord, ownedSet, equippedRecord.id, isOwner)
      : null,
    activeMultiplier,
  };
}

interface ServerEarningsBoostRecord {
  enabled: boolean;
  multiplier: number; // 0.1 to 1000 (supports 0.5, 2, etc.)
  unlimited: boolean;
  expiresAtMs: number;
  note: string;
  updatedBy: string;
  updatedAtMs: number;
}

const EARNINGS_BOOST_FILE = resolveSafeVaultPath(
  'spark-earnings-boost.json',
  'spark-earnings-boost.json'
);
const EARNINGS_BOOST_VAULT_BACKUP_FILE = resolveSafeVaultPath(
  'spark-earnings-boost.vault.json'
);

function sanitizeEarningsMultiplier(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 1;
  const clamped = Math.max(0.1, Math.min(1000, n));
  return Math.round(clamped * 100) / 100;
}

function readEarningsBoostFile(filePath: string): ServerEarningsBoostRecord | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<ServerEarningsBoostRecord> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      enabled: Boolean(parsed.enabled),
      multiplier: sanitizeEarningsMultiplier(parsed.multiplier ?? 1),
      unlimited: Boolean(parsed.unlimited),
      expiresAtMs: Math.max(0, Math.round(Number(parsed.expiresAtMs ?? 0))),
      note: typeof parsed.note === 'string' ? parsed.note.trim().slice(0, 120) : '',
      updatedBy: typeof parsed.updatedBy === 'string' ? parsed.updatedBy : 'Quora',
      updatedAtMs: Math.max(0, Math.round(Number(parsed.updatedAtMs ?? 0))),
    };
  } catch {
    return null;
  }
}

function loadEarningsBoostRecord(): ServerEarningsBoostRecord {
  const primary = readEarningsBoostFile(EARNINGS_BOOST_FILE);
  const backup = readEarningsBoostFile(EARNINGS_BOOST_VAULT_BACKUP_FILE);
  if (primary && backup) {
    return primary.updatedAtMs >= backup.updatedAtMs ? primary : backup;
  }
  return (
    primary ||
    backup || {
      enabled: false,
      multiplier: 1,
      unlimited: true,
      expiresAtMs: 0,
      note: '',
      updatedBy: 'Quora',
      updatedAtMs: 0,
    }
  );
}

function saveEarningsBoostRecord(rec: ServerEarningsBoostRecord): void {
  fs.mkdirSync(SPARK_VAULT_DIR, { recursive: true, mode: 0o700 });
  atomicWriteJsonFile(EARNINGS_BOOST_FILE, rec);
  atomicWriteJsonFile(EARNINGS_BOOST_VAULT_BACKUP_FILE, rec);
}

function getActiveEarningsBoostState() {
  const rec = loadEarningsBoostRecord();
  const now = Date.now();
  const active = Boolean(
    rec.enabled && (rec.unlimited || (rec.expiresAtMs > 0 && now <= rec.expiresAtMs))
  );
  const boostMultiplier = active ? sanitizeEarningsMultiplier(rec.multiplier) : 1;
  return {
    ...rec,
    active,
    boostMultiplier,
  };
}

function getEffectiveActorMultiplier(actorKey: string, isOwner = false) {
  const skinInfo = getActorActiveSkinInfo(actorKey, isOwner);
  const boostState = getActiveEarningsBoostState();
  const combined =
    Math.round(skinInfo.activeMultiplier * boostState.boostMultiplier * 100) / 100;
  return {
    ...skinInfo,
    skinMultiplier: skinInfo.activeMultiplier,
    boostMultiplier: boostState.boostMultiplier,
    boostState,
    effectiveMultiplier: Math.max(0.1, Math.min(10000, combined)),
  };
}

function applyTokenMultiplier(
  baseAmount: number,
  multiplier: number,
  minOneIfPositive = false
): number {
  const cleanBase = Math.max(0, Number(baseAmount) || 0);
  if (cleanBase <= 0) return 0;
  const cleanMult = Math.max(0.1, Math.min(10000, Number(multiplier) || 1));
  const computed = Math.round(cleanBase * cleanMult);
  return minOneIfPositive ? Math.max(1, computed) : Math.max(0, computed);
}

// --- Cross-Account Public Profiles, Friends & Study/General Direct Messaging ---
interface ServerPublicFriendProfile {
  uid: string;
  displayName: string;
  username?: string;
  verifiedLabel?: string;
  updatedAtMs: number;
}

interface ServerFriendRequestRecord {
  id: string;
  fromUid: string;
  fromName: string;
  fromUsername?: string;
  toUid: string;
  toName: string;
  toUsername?: string;
  createdAtMs: number;
}

interface ServerFriendshipRecord {
  pairId: string;
  uids: [string, string];
  createdAtMs: number;
}

interface ServerFriendsStore {
  requests: ServerFriendRequestRecord[];
  friendships: ServerFriendshipRecord[];
}

interface ServerFriendMessage {
  id: string;
  pairId: string;
  senderUid: string;
  recipientUid: string;
  senderName: string;
  senderUsername?: string;
  text: string;
  category: 'general' | 'study';
  studyTopic?: string;
  createdAtMs: number;
  readAtMs?: number;
}

const PUBLIC_PROFILES_FILE = resolveSafeVaultPath(
  'spark-public-profiles.json',
  'spark-public-profiles.json'
);
const PUBLIC_PROFILES_VAULT_BACKUP_FILE = resolveSafeVaultPath('spark-public-profiles.vault.json');

const FRIENDS_STORE_FILE = resolveSafeVaultPath(
  'spark-friends-store.json',
  'spark-friends-store.json'
);
const FRIENDS_STORE_VAULT_BACKUP_FILE = resolveSafeVaultPath('spark-friends-store.vault.json');

const FRIEND_MESSAGES_FILE = resolveSafeVaultPath(
  'spark-friend-messages.json',
  'spark-friend-messages.json'
);
const FRIEND_MESSAGES_VAULT_BACKUP_FILE = resolveSafeVaultPath('spark-friend-messages.vault.json');

function atomicWriteJsonFile(filePath: string, data: unknown): void {
  fs.mkdirSync(SPARK_VAULT_DIR, { recursive: true, mode: 0o700 });
  const tmpFile = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), { mode: 0o600 });
  fs.renameSync(tmpFile, filePath);
  try {
    fs.chmodSync(filePath, 0o600);
  } catch {
    // ignore chmod restrictions
  }
}

function readPublicProfilesFile(filePath: string): Record<string, ServerPublicFriendProfile> {
  try {
    if (!fs.existsSync(filePath)) return {};
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, ServerPublicFriendProfile>;
  } catch {
    return {};
  }
}

function loadPublicProfilesMap(): Record<string, ServerPublicFriendProfile> {
  const primary = readPublicProfilesFile(PUBLIC_PROFILES_FILE);
  const backup = readPublicProfilesFile(PUBLIC_PROFILES_VAULT_BACKUP_FILE);
  const merged: Record<string, ServerPublicFriendProfile> = { ...backup };
  for (const [uid, prof] of Object.entries(primary)) {
    const existing = merged[uid];
    if (!existing || (prof.updatedAtMs || 0) >= (existing.updatedAtMs || 0)) {
      merged[uid] = prof;
    }
  }
  if (Object.keys(merged).length > Object.keys(primary).length) {
    try {
      atomicWriteJsonFile(PUBLIC_PROFILES_FILE, merged);
      atomicWriteJsonFile(PUBLIC_PROFILES_VAULT_BACKUP_FILE, merged);
    } catch {
      // ignore read-only error
    }
  }
  return merged;
}

function savePublicProfilesMap(map: Record<string, ServerPublicFriendProfile>): void {
  const existing = {
    ...readPublicProfilesFile(PUBLIC_PROFILES_VAULT_BACKUP_FILE),
    ...readPublicProfilesFile(PUBLIC_PROFILES_FILE),
  };
  const merged: Record<string, ServerPublicFriendProfile> = { ...existing };
  for (const [uid, prof] of Object.entries(map)) {
    merged[uid] = prof;
  }
  atomicWriteJsonFile(PUBLIC_PROFILES_FILE, merged);
  atomicWriteJsonFile(PUBLIC_PROFILES_VAULT_BACKUP_FILE, merged);
}

function upsertServerPublicProfile(profile: {
  uid: string;
  displayName: string;
  username?: string;
  verifiedLabel?: string;
}): ServerPublicFriendProfile {
  const map = loadPublicProfilesMap();
  const prev = map[profile.uid];
  const cleanName = profile.displayName.trim().slice(0, 60) || prev?.displayName || 'Quora User';
  const rawUsername =
    typeof profile.username === 'string' && LOCAL_USERNAME_REGEX.test(profile.username.trim().toLowerCase())
      ? profile.username.trim().toLowerCase()
      : prev?.username;
  const isRevoked = isRevokedAdminIdentity({
    uid: profile.uid,
    displayName: cleanName,
    username: rawUsername,
  });
  const isOwnerIdentity =
    !isRevoked &&
    (isRealOwnerUid(profile.uid) ||
      (rawUsername === OWNER_LOCAL_USERNAME && profile.uid.startsWith('local_')));
  const cleanUsername =
    isRevoked && rawUsername === 'owner'
      ? 'chandra_thapa'
      : isRevoked && (rawUsername === 'quora' || rawUsername === 'sm5nix')
        ? undefined
        : rawUsername;
  const resolvedVerifiedLabel = isOwnerIdentity
    ? 'Verified Owner'
    : isRevoked
      ? undefined
      : profile.verifiedLabel
        ? profile.verifiedLabel.slice(0, 40)
        : prev?.verifiedLabel;

  const next: ServerPublicFriendProfile = {
    uid: profile.uid,
    displayName: cleanName,
    ...(cleanUsername ? { username: cleanUsername } : {}),
    ...(resolvedVerifiedLabel ? { verifiedLabel: resolvedVerifiedLabel } : {}),
    updatedAtMs: Date.now(),
  };
  map[profile.uid] = next;
  savePublicProfilesMap(map);
  return next;
}

function readFriendsStoreFile(filePath: string): ServerFriendsStore {
  try {
    if (!fs.existsSync(filePath)) {
      return { requests: [], friendships: [] };
    }
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<ServerFriendsStore>;
    return {
      requests: Array.isArray(parsed.requests) ? parsed.requests : [],
      friendships: Array.isArray(parsed.friendships) ? parsed.friendships : [],
    };
  } catch {
    return { requests: [], friendships: [] };
  }
}

function mergeFriendsStores(
  a: ServerFriendsStore,
  b: ServerFriendsStore,
  options?: { removePairId?: string; resolveRequestId?: string }
): ServerFriendsStore {
  const friendshipsByPair = new Map<string, ServerFriendshipRecord>();
  for (const f of [...a.friendships, ...b.friendships]) {
    if (!f || !f.pairId || !Array.isArray(f.uids)) continue;
    if (options?.removePairId && f.pairId === options.removePairId) continue;
    if (!friendshipsByPair.has(f.pairId)) {
      friendshipsByPair.set(f.pairId, f);
    }
  }

  const requestsById = new Map<string, ServerFriendRequestRecord>();
  for (const r of [...a.requests, ...b.requests]) {
    if (!r || !r.id) continue;
    if (options?.resolveRequestId && r.id === options.resolveRequestId) continue;
    const pairId = makeFriendPairId(r.fromUid, r.toUid);
    if (friendshipsByPair.has(pairId)) continue;
    if (!requestsById.has(r.id)) {
      requestsById.set(r.id, r);
    }
  }

  return {
    requests: Array.from(requestsById.values()),
    friendships: Array.from(friendshipsByPair.values()),
  };
}

function loadFriendsStore(): ServerFriendsStore {
  const primary = readFriendsStoreFile(FRIENDS_STORE_FILE);
  const backup = readFriendsStoreFile(FRIENDS_STORE_VAULT_BACKUP_FILE);
  const merged = mergeFriendsStores(backup, primary);
  if (
    merged.friendships.length > primary.friendships.length ||
    merged.requests.length > primary.requests.length
  ) {
    try {
      atomicWriteJsonFile(FRIENDS_STORE_FILE, merged);
      atomicWriteJsonFile(FRIENDS_STORE_VAULT_BACKUP_FILE, merged);
    } catch {
      // ignore if read-only
    }
  }
  return merged;
}

function saveFriendsStore(
  store: ServerFriendsStore,
  options?: { removePairId?: string; resolveRequestId?: string }
): void {
  const existingBackup = readFriendsStoreFile(FRIENDS_STORE_VAULT_BACKUP_FILE);
  const existingPrimary = readFriendsStoreFile(FRIENDS_STORE_FILE);
  const existing = mergeFriendsStores(existingBackup, existingPrimary, options);
  const safeStore = mergeFriendsStores(existing, store, options);
  atomicWriteJsonFile(FRIENDS_STORE_FILE, safeStore);
  atomicWriteJsonFile(FRIENDS_STORE_VAULT_BACKUP_FILE, safeStore);
}

function readFriendMessagesFile(filePath: string): Record<string, ServerFriendMessage[]> {
  try {
    if (!fs.existsSync(filePath)) return {};
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, ServerFriendMessage[]>;
  } catch {
    return {};
  }
}

function mergeFriendMessagesMaps(
  base: Record<string, ServerFriendMessage[]>,
  incoming: Record<string, ServerFriendMessage[]>
): Record<string, ServerFriendMessage[]> {
  const out: Record<string, ServerFriendMessage[]> = {};
  const pairIds = new Set([...Object.keys(base), ...Object.keys(incoming)]);
  for (const pairId of pairIds) {
    const byId = new Map<string, ServerFriendMessage>();
    for (const m of base[pairId] || []) {
      if (m && m.id) byId.set(m.id, m);
    }
    for (const m of incoming[pairId] || []) {
      if (m && m.id) byId.set(m.id, m);
    }
    out[pairId] = Array.from(byId.values()).sort((x, y) => x.createdAtMs - y.createdAtMs);
  }
  return out;
}

function loadFriendMessagesMap(): Record<string, ServerFriendMessage[]> {
  const primary = readFriendMessagesFile(FRIEND_MESSAGES_FILE);
  const backup = readFriendMessagesFile(FRIEND_MESSAGES_VAULT_BACKUP_FILE);
  const merged = mergeFriendMessagesMaps(backup, primary);
  return merged;
}

function saveFriendMessagesMap(map: Record<string, ServerFriendMessage[]>): void {
  const existing = mergeFriendMessagesMaps(
    readFriendMessagesFile(FRIEND_MESSAGES_VAULT_BACKUP_FILE),
    readFriendMessagesFile(FRIEND_MESSAGES_FILE)
  );
  const safe = mergeFriendMessagesMaps(existing, map);
  atomicWriteJsonFile(FRIEND_MESSAGES_FILE, safe);
  atomicWriteJsonFile(FRIEND_MESSAGES_VAULT_BACKUP_FILE, safe);
}

function makeFriendPairId(uidA: string, uidB: string): string {
  const [first, second] = [uidA, uidB].sort();
  return `${first}__${second}`;
}

function normalizeFriendLookupIdentifier(rawInput: string): string {
  let clean = rawInput.trim();
  if (!clean) return '';
  // Support full QR invite URLs (e.g. https://.../?add_friend=alice)
  if (/^https?:\/\//i.test(clean)) {
    try {
      const u = new URL(clean);
      const param = u.searchParams.get('add_friend');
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
      const json = JSON.parse(clean) as { username?: unknown; uid?: unknown; add_friend?: unknown };
      if (typeof json.username === 'string' && json.username.trim()) {
        clean = json.username.trim();
      } else if (typeof json.uid === 'string' && json.uid.trim()) {
        clean = json.uid.trim();
      } else if (typeof json.add_friend === 'string' && json.add_friend.trim()) {
        clean = json.add_friend.trim();
      }
    } catch {
      // ignore invalid JSON
    }
  }
  return clean.replace(/^@+/, '').trim();
}

function getAllKnownPublicProfiles(): ServerPublicFriendProfile[] {
  const merged = new Map<string, ServerPublicFriendProfile>();
  const profilesMap = loadPublicProfilesMap();
  for (const p of Object.values(profilesMap)) {
    merged.set(p.uid, p);
  }
  const localAccs = loadLocalAccounts();
  for (const acc of localAccs) {
    const existing = merged.get(acc.uid);
    merged.set(acc.uid, {
      uid: acc.uid,
      displayName: existing?.displayName || acc.displayName || acc.username,
      username: acc.username,
      verifiedLabel: acc.verifiedBadge?.label || existing?.verifiedLabel,
      updatedAtMs: Math.max(existing?.updatedAtMs || 0, acc.updatedAtMs || 0),
    });
  }
  return Array.from(merged.values());
}

async function resolveFriendProfileFromTarget(
  rawTarget: string,
  bearerIdToken?: string
): Promise<ServerPublicFriendProfile | null> {
  const clean = normalizeFriendLookupIdentifier(rawTarget);
  if (!clean) return null;
  const lower = clean.toLowerCase();

  const known = getAllKnownPublicProfiles();
  const byLocalMatch = known.find(
    (p) => (p.username && p.username.toLowerCase() === lower) || p.uid === clean
  );
  if (byLocalMatch) return byLocalMatch;

  // Query Firebase public username index -> UID -> non-PII public profile
  if (LOCAL_USERNAME_REGEX.test(lower)) {
    try {
      const headers: Record<string, string> = {};
      if (bearerIdToken) headers.Authorization = `Bearer ${bearerIdToken}`;
      const unameResp = await fetch(
        `${firestoreRestBase}/usernames/${encodeURIComponent(lower)}${
          bearerIdToken ? '' : `?key=${encodeURIComponent(firebaseAppletConfig.apiKey)}`
        }`,
        { headers }
      );
      if (unameResp.ok) {
        const uJson = (await unameResp.json()) as { fields?: Record<string, unknown> };
        const uidVal = uJson.fields ? String(decodeFirestoreRestField(uJson.fields.uid) ?? '') : '';
        if (uidVal && /^[a-zA-Z0-9_-]{1,128}$/.test(uidVal)) {
          let displayName = `@${lower}`;
          const profResp = await fetch(
            `${firestoreRestBase}/publicProfiles/${encodeURIComponent(uidVal)}${
              bearerIdToken ? '' : `?key=${encodeURIComponent(firebaseAppletConfig.apiKey)}`
            }`,
            { headers }
          ).catch(() => null);
          if (profResp?.ok) {
            const pJson = (await profResp.json()) as { fields?: Record<string, unknown> };
            if (pJson.fields) {
              const dn = decodeFirestoreRestField(pJson.fields.displayName);
              if (typeof dn === 'string' && dn.trim()) displayName = dn.trim().slice(0, 60);
            }
          }
          return upsertServerPublicProfile({ uid: uidVal, displayName, username: lower });
        }
      }
    } catch {
      // non-fatal lookup fallback
    }
  }

  // Query Firebase publicProfiles/{uid} directly when QR or ID is a UID
  if (/^[a-zA-Z0-9_-]{6,128}$/.test(clean) && bearerIdToken) {
    try {
      const profResp = await fetch(
        `${firestoreRestBase}/publicProfiles/${encodeURIComponent(clean)}`,
        { headers: { Authorization: `Bearer ${bearerIdToken}` } }
      );
      if (profResp.ok) {
        const pJson = (await profResp.json()) as { fields?: Record<string, unknown> };
        if (pJson.fields) {
          const dn = String(decodeFirestoreRestField(pJson.fields.displayName) ?? 'Spark User').slice(0, 60);
          const unRaw = decodeFirestoreRestField(pJson.fields.username);
          const un = typeof unRaw === 'string' && LOCAL_USERNAME_REGEX.test(unRaw) ? unRaw : undefined;
          return upsertServerPublicProfile({ uid: clean, displayName: dn, username: un });
        }
      }
    } catch {
      // non-fatal lookup fallback
    }
  }

  return null;
}

const friendSocketsByUid = new Map<string, Set<WebSocket>>();

function isFriendUidOnline(uid: string): boolean {
  const set = friendSocketsByUid.get(uid);
  if (!set || set.size === 0) return false;
  for (const ws of set) {
    if (ws.readyState === WebSocket.OPEN) return true;
  }
  return false;
}

function sendFriendWsEventToUids(uids: string[], event: Record<string, unknown>): void {
  const payload = JSON.stringify(event);
  for (const uid of new Set(uids)) {
    const sockets = friendSocketsByUid.get(uid);
    if (!sockets) continue;
    for (const ws of sockets) {
      if (ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(payload);
        } catch {
          // ignore closed socket send error
        }
      }
    }
  }
}

function resolveCheckoutBaseUrl(req: Request): string {
  const envAppUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (envAppUrl && /^https?:\/\/[a-zA-Z0-9.-]+(?::\d+)?(?:\/.*)?$/.test(envAppUrl)) {
    try {
      const parsedEnv = new URL(envAppUrl);
      if (parsedEnv.origin !== 'null') {
        return parsedEnv.origin;
      }
    } catch {
      // fall through
    }
  }
  const forwardedHost = (req.header('x-forwarded-host') || req.header('host') || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const originHeader = (req.header('origin') || '').trim();
  if (originHeader && forwardedHost) {
    try {
      const parsedOrigin = new URL(originHeader);
      if (
        (parsedOrigin.protocol === 'https:' || parsedOrigin.protocol === 'http:') &&
        parsedOrigin.host.toLowerCase() === forwardedHost
      ) {
        return parsedOrigin.origin;
      }
    } catch {
      // fall through
    }
  }
  const proto = (req.header('x-forwarded-proto') || req.protocol || 'http')
    .split(',')[0]
    .trim();
  if (forwardedHost && /^[a-z0-9.-]+(?::\d+)?$/i.test(forwardedHost)) {
    return `${proto === 'https' ? 'https' : 'http'}://${forwardedHost}`;
  }
  return 'http://localhost:3000';
}

interface GuestOrLocalWalletState {
  tokensBalance: number;
  tokensUsed: number;
  pointsBalance: number;
  claimedEventIds: string[];
}

const SERVER_GUEST_WALLETS_FILE = resolveSafeVaultPath('spark-guest-wallets.json');
const SERVER_GUEST_WALLETS_BACKUP_FILE = resolveSafeVaultPath('spark-guest-wallets.vault.json');

const guestAbuseWalletMap = new Map<string, GuestOrLocalWalletState>();

function loadPersistedGuestWalletsMap(): Record<string, GuestOrLocalWalletState> {
  return readJsonObjectSafe<Record<string, GuestOrLocalWalletState>>(
    SERVER_GUEST_WALLETS_FILE,
    SERVER_GUEST_WALLETS_BACKUP_FILE,
    {}
  );
}

function savePersistedGuestWallet(
  sessionKey: string,
  next: GuestOrLocalWalletState
): void {
  const map = loadPersistedGuestWalletsMap();
  map[sessionKey] = {
    tokensBalance: Math.max(0, Math.round(Number(next.tokensBalance ?? 0))),
    tokensUsed: Math.max(0, Math.round(Number(next.tokensUsed ?? 0))),
    pointsBalance: Math.max(0, Math.round(Number(next.pointsBalance ?? 0))),
    claimedEventIds: Array.isArray(next.claimedEventIds) ? next.claimedEventIds.slice(-50) : [],
  };
  writeJsonWithVaultBackup(
    SERVER_GUEST_WALLETS_FILE,
    SERVER_GUEST_WALLETS_BACKUP_FILE,
    map
  );
}

function getGuestSessionKey(req: Request): string {
  const hdr = (req.header('x-spark-session-id') || '').trim();
  if (/^[a-zA-Z0-9_-]{8,64}$/.test(hdr)) {
    return `sess_${hdr}`;
  }
  const ip = (req.ip || req.socket.remoteAddress || 'anon').slice(0, 48);
  return `ip_${ip}`;
}

function getGuestOrLocalWallet(sessionKey: string): GuestOrLocalWalletState {
  const existing = guestAbuseWalletMap.get(sessionKey);
  if (existing) return existing;
  if (sessionKey.startsWith('local_')) {
    const accounts = loadLocalAccounts();
    const acc = accounts.find((a) => a.uid === sessionKey);
    if (acc) {
      const hydrated: GuestOrLocalWalletState = {
        tokensBalance: Math.max(0, Math.round(Number(acc.tokensBalance ?? 0))),
        tokensUsed: Math.max(0, Math.round(Number(acc.tokensUsed ?? 0))),
        pointsBalance: Math.max(0, Math.round(Number(acc.pointsBalance ?? 0))),
        claimedEventIds: Array.isArray(acc.claimedEventIds) ? acc.claimedEventIds : [],
      };
      guestAbuseWalletMap.set(sessionKey, hydrated);
      return hydrated;
    }
  }
  const persisted = loadPersistedGuestWalletsMap()[sessionKey];
  if (persisted) {
    const hydrated: GuestOrLocalWalletState = {
      tokensBalance: Math.max(0, Math.round(Number(persisted.tokensBalance ?? 0))),
      tokensUsed: Math.max(0, Math.round(Number(persisted.tokensUsed ?? 0))),
      pointsBalance: Math.max(0, Math.round(Number(persisted.pointsBalance ?? 0))),
      claimedEventIds: Array.isArray(persisted.claimedEventIds) ? persisted.claimedEventIds : [],
    };
    guestAbuseWalletMap.set(sessionKey, hydrated);
    return hydrated;
  }
  return {
    tokensBalance: 0,
    tokensUsed: 0,
    pointsBalance: 0,
    claimedEventIds: [],
  };
}

function saveGuestOrLocalWallet(
  sessionKey: string,
  next: GuestOrLocalWalletState
): void {
  guestAbuseWalletMap.set(sessionKey, next);
  if (sessionKey.startsWith('local_')) {
    const accounts = loadLocalAccounts();
    const idx = accounts.findIndex((a) => a.uid === sessionKey);
    if (idx >= 0) {
      accounts[idx] = {
        ...accounts[idx],
        tokensBalance: next.tokensBalance,
        tokensUsed: next.tokensUsed,
        pointsBalance: next.pointsBalance,
        claimedEventIds: next.claimedEventIds,
        updatedAtMs: Date.now(),
      };
      saveLocalAccounts(accounts);
    }
    return;
  }
  // Persist non-local (guest and Firebase bonus points/wallet) records so given tokens never vanish on restart.
  savePersistedGuestWallet(sessionKey, next);
}

function claimGuestAbuseTokens(
  sessionKey: string,
  eventId: string,
  isOwner = false
): {
  granted: boolean;
  tokensBalance: number;
  pointsBalance: number;
  tokensAdded: number;
  pointsAdded: number;
  multiplierApplied: number;
  claimedEventIds: string[];
} {
  const prev = getGuestOrLocalWallet(sessionKey);
  const { effectiveMultiplier } = getEffectiveActorMultiplier(sessionKey, isOwner);
  if (!eventId || prev.claimedEventIds.includes(eventId)) {
    return {
      granted: false,
      tokensBalance: prev.tokensBalance,
      pointsBalance: prev.pointsBalance,
      tokensAdded: 0,
      pointsAdded: 0,
      multiplierApplied: effectiveMultiplier,
      claimedEventIds: prev.claimedEventIds,
    };
  }
  const tokensAdded = 0;
  const pointsAdded = applyTokenMultiplier(2, effectiveMultiplier, true);
  const next: GuestOrLocalWalletState = {
    tokensBalance: Math.min(Number.MAX_SAFE_INTEGER, prev.tokensBalance + tokensAdded),
    tokensUsed: prev.tokensUsed,
    pointsBalance: Math.min(Number.MAX_SAFE_INTEGER, prev.pointsBalance + pointsAdded),
    claimedEventIds: [...prev.claimedEventIds.slice(-24), eventId],
  };
  saveGuestOrLocalWallet(sessionKey, next);
  return {
    granted: true,
    tokensBalance: next.tokensBalance,
    pointsBalance: next.pointsBalance,
    tokensAdded,
    pointsAdded,
    multiplierApplied: effectiveMultiplier,
    claimedEventIds: next.claimedEventIds,
  };
}

function consumeGuestAbuseToken(sessionKey: string): void {
  const prev = getGuestOrLocalWallet(sessionKey);
  if (prev.tokensBalance <= 0) return;
  saveGuestOrLocalWallet(sessionKey, {
    ...prev,
    tokensBalance: prev.tokensBalance - 1,
    tokensUsed: prev.tokensUsed + 1,
  });
}

function awardGuestAbuseActivityPoints(
  sessionKey: string,
  isOwner = false
): { pointsAdded: number; pointsBalance: number; multiplierApplied: number } {
  const prev = getGuestOrLocalWallet(sessionKey);
  const { effectiveMultiplier } = getEffectiveActorMultiplier(sessionKey, isOwner);
  const pointsAdded = applyTokenMultiplier(2, effectiveMultiplier, true);
  const nextPoints = Math.min(Number.MAX_SAFE_INTEGER, prev.pointsBalance + pointsAdded);
  saveGuestOrLocalWallet(sessionKey, {
    ...prev,
    pointsBalance: nextPoints,
  });
  return {
    pointsAdded,
    pointsBalance: nextPoints,
    multiplierApplied: effectiveMultiplier,
  };
}

// --- Local Username/Password Accounts (scrypt + HMAC-SHA256 Bearer session) ---
const LOCAL_USERNAME_REGEX = /^[a-z0-9_-]{3,24}$/;
const LOCAL_ACCOUNTS_FILE = resolveSafeVaultPath(
  'spark-local-accounts.json',
  'spark-local-accounts.json'
);
const LOCAL_ACCOUNTS_VAULT_BACKUP_FILE = path.join(
  SPARK_VAULT_DIR,
  'spark-local-accounts.vault.json'
);
const LEGACY_TMP_ACCOUNTS_FILE = path.join(os.tmpdir(), 'spark-local-accounts.json');
const IN_MEMORY_SESSION_SECRET = crypto.randomBytes(32);

function getLocalSessionSecret(): Buffer {
  const envSecret = (process.env.SPARK_SESSION_SECRET || '').trim();
  if (envSecret.length >= 16) {
    return crypto.createHash('sha256').update(envSecret).digest();
  }
  return IN_MEMORY_SESSION_SECRET;
}

interface LocalAccountRecord {
  uid: string;
  username: string;
  displayName: string;
  passwordHash: string;
  provider: 'password';
  createdAtMs: number;
  updatedAtMs: number;
  forceOffline: boolean;
  offlineReason: string;
  verifiedBadge?: { label: string; grantedAt: number };
  tokensBalance?: number;
  tokensUsed?: number;
  pointsBalance?: number;
  claimedEventIds?: string[];
}

const revokedLocalTokens = new Map<string, number>();

function readAccountArrayFromPath(filePath: string): LocalAccountRecord[] {
  try {
    if (!fs.existsSync(filePath)) return [];
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is LocalAccountRecord =>
        Boolean(
          item &&
            typeof item.uid === 'string' &&
            typeof item.username === 'string' &&
            typeof item.passwordHash === 'string'
        )
    );
  } catch {
    return [];
  }
}

function loadLocalAccounts(): LocalAccountRecord[] {
  const primary = readAccountArrayFromPath(LOCAL_ACCOUNTS_FILE);
  const backup = readAccountArrayFromPath(LOCAL_ACCOUNTS_VAULT_BACKUP_FILE);
  const legacyTmp = readAccountArrayFromPath(LEGACY_TMP_ACCOUNTS_FILE);

  // Merge non-destructively so created user accounts are never lost
  const mergedByUid = new Map<string, LocalAccountRecord>();
  for (const acc of [...legacyTmp, ...backup, ...primary]) {
    const existing = mergedByUid.get(acc.uid);
    if (!existing || (acc.updatedAtMs || 0) >= (existing.updatedAtMs || 0)) {
      mergedByUid.set(acc.uid, acc);
    }
  }
  const merged = Array.from(mergedByUid.values());
  if (merged.length > primary.length) {
    try {
      saveLocalAccounts(merged);
    } catch {
      // ignore if directory isn't writable yet
    }
  }
  return merged;
}

function saveLocalAccounts(records: LocalAccountRecord[]): void {
  fs.mkdirSync(SPARK_VAULT_DIR, { recursive: true, mode: 0o700 });
  // Safeguard: never erase previously stored accounts accidentally
  const existingVault = [
    ...readAccountArrayFromPath(LOCAL_ACCOUNTS_VAULT_BACKUP_FILE),
    ...readAccountArrayFromPath(LOCAL_ACCOUNTS_FILE),
  ];
  const mergedByUid = new Map<string, LocalAccountRecord>();
  for (const acc of existingVault) {
    mergedByUid.set(acc.uid, acc);
  }
  for (const acc of records) {
    mergedByUid.set(acc.uid, acc);
  }
  const safeRecords = Array.from(mergedByUid.values());

  const tmpFile = `${LOCAL_ACCOUNTS_FILE}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(safeRecords, null, 2), { mode: 0o600 });
  fs.renameSync(tmpFile, LOCAL_ACCOUNTS_FILE);

  const tmpBackup = `${LOCAL_ACCOUNTS_VAULT_BACKUP_FILE}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpBackup, JSON.stringify(safeRecords, null, 2), { mode: 0o600 });
  fs.renameSync(tmpBackup, LOCAL_ACCOUNTS_VAULT_BACKUP_FILE);

  try {
    fs.chmodSync(LOCAL_ACCOUNTS_FILE, 0o600);
    fs.chmodSync(LOCAL_ACCOUNTS_VAULT_BACKUP_FILE, 0o600);
  } catch {
    // ignore chmod restrictions if any
  }
}

function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPasswordScrypt(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function mintLocalSessionToken(uid: string, username: string): string {
  const payloadObj = {
    uid,
    username,
    jti: crypto.randomBytes(12).toString('hex'),
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', getLocalSessionSecret())
    .update(`spk1.${payloadB64}`)
    .digest('base64url');
  return `spk1.${payloadB64}.${sigB64}`;
}

function verifyLocalSparkTokenString(rawToken: string): {
  record: LocalAccountRecord;
  jti: string;
  expMs: number;
} | null {
  const token = rawToken.trim();
  if (!/^spk1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) return null;
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'spk1') return null;

  const [, payloadB64, sigB64] = parts;
  try {
    const expectedSig = crypto
      .createHmac('sha256', getLocalSessionSecret())
      .update(`spk1.${payloadB64}`)
      .digest();
    const actualSig = Buffer.from(sigB64, 'base64url');
    if (expectedSig.length !== actualSig.length) return null;
    if (!crypto.timingSafeEqual(expectedSig, actualSig)) return null;

    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      uid?: string;
      username?: string;
      jti?: string;
      exp?: number;
    };
    if (
      !payload.uid ||
      !payload.jti ||
      typeof payload.exp !== 'number' ||
      Date.now() > payload.exp
    ) {
      return null;
    }

    const revokedUntil = revokedLocalTokens.get(payload.jti);
    if (revokedUntil && Date.now() <= revokedUntil) {
      return null;
    }

    const accounts = loadLocalAccounts();
    const found = accounts.find((a) => a.uid === payload.uid);
    if (!found) return null;

    return { record: found, jti: payload.jti, expMs: payload.exp };
  } catch {
    return null;
  }
}

function cleanLocalUsernameInput(raw: unknown): string {
  return typeof raw === 'string'
    ? raw.trim().replace(/^@+/, '').toLowerCase()
    : '';
}

function parseCookieValue(req: Request, name: string): string {
  const header = req.headers.cookie || '';
  if (!header) return '';
  for (const part of header.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    if (key === name) {
      try {
        return decodeURIComponent(part.slice(eqIdx + 1).trim());
      } catch {
        return part.slice(eqIdx + 1).trim();
      }
    }
  }
  return '';
}

function isSafeCookieMutationRequest(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  if (req.header('x-requested-with') === 'SparkClient') return true;
  const host = (req.header('x-forwarded-host') || req.header('host') || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (!host) return false;
  const originHeader = (req.header('origin') || '').trim();
  if (originHeader) {
    try {
      return new URL(originHeader).host.toLowerCase() === host;
    } catch {
      return false;
    }
  }
  const refererHeader = (req.header('referer') || '').trim();
  if (refererHeader) {
    try {
      return new URL(refererHeader).host.toLowerCase() === host;
    } catch {
      return false;
    }
  }
  return false;
}

function setLocalSessionCookie(
  req: Request,
  res: Response,
  sessionToken: string
): void {
  const forwardedProto = (req.header('x-forwarded-proto') || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const isHttps = req.secure || forwardedProto === 'https';
  const parts = [
    `spark_local_session=${encodeURIComponent(sessionToken)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${7 * 24 * 60 * 60}`,
  ];
  if (isHttps) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearLocalSessionCookie(req: Request, res: Response): void {
  const forwardedProto = (req.header('x-forwarded-proto') || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const isHttps = req.secure || forwardedProto === 'https';
  const parts = [
    'spark_local_session=',
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
  ];
  if (isHttps) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function verifyLocalSparkBearerToken(req: Request): {
  record: LocalAccountRecord;
  jti: string;
  expMs: number;
} | null {
  const authHeader = req.header('authorization') || req.header('Authorization') || '';
  const match = /^Bearer\s+(spk1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.exec(authHeader.trim());
  if (match) {
    return verifyLocalSparkTokenString(match[1]);
  }
  const cookieToken = parseCookieValue(req, 'spark_local_session');
  if (!cookieToken || !cookieToken.startsWith('spk1.')) return null;
  if (!isSafeCookieMutationRequest(req)) return null;
  return verifyLocalSparkTokenString(cookieToken);
}

function isLocalOwnerAccount(record: LocalAccountRecord | null | undefined): boolean {
  if (!record) return false;
  if (isRevokedAdminIdentity(record)) return false;
  return (
    record.username.trim().toLowerCase() === OWNER_LOCAL_USERNAME ||
    isRealOwnerUid(record.uid)
  );
}

// --- Server-Side Vault Stores for Quora Real Admin Panel ---
interface ServerPersistedWorkspaceConfig {
  id: 'app';
  maintenanceMode: boolean;
  allowNewSignups: boolean;
  announcementBanner: string;
  announcementBannerBy?: string;
  announcementBannerByVerified?: boolean;
  announcementBannerByBadgeLabel?: string;
  chatAnnouncementId?: string;
  chatAnnouncementText?: string;
  chatAnnouncementAt?: number;
  chatAnnouncementBy?: string;
  chatAnnouncementByVerified?: boolean;
  chatAnnouncementByBadgeLabel?: string;
  adminAbuseEnabled?: boolean;
  adminAbuseEventId?: string;
  adminAbuseStartedAtMs?: number;
  adminAbuseUntilMs?: number;
  adminAbuseNote?: string;
  updatedBy: string;
  updatedAt: number;
}

interface ServerAdminAnnouncementRecord {
  id: string;
  message: string;
  sentBy?: string;
  sentByVerified?: boolean;
  sentByBadgeLabel?: string;
  clientCreatedAt: number;
}

interface ServerAdminGiftRecord {
  recipientUid: string;
  recipientName: string;
  recipientUsername?: string;
  giftedBy: string;
  canGift: false;
  note?: string;
  clientCreatedAt: number;
}

interface ServerUsageLimitsStore {
  defaultLimits: {
    id: 'defaults';
    photoDailyLimit: number;
    videoDailyLimit: number;
    chatDailyLimit: number;
    updatedBy: string;
    updatedAt?: number;
  };
  ownerLimits: {
    id: 'owner';
    unlimited: boolean;
    photoDailyLimit: number;
    videoDailyLimit: number;
    chatDailyLimit: number;
    updatedBy: string;
    updatedAt?: number;
  };
  userLimitsByUid: Record<
    string,
    {
      uid: string;
      unlimited: boolean;
      photoDailyLimit: number;
      videoDailyLimit: number;
      chatDailyLimit: number;
      note?: string;
      updatedBy: string;
      clientUpdatedAt: number;
    }
  >;
}

interface ServerUserAccessRecord {
  uid: string;
  forceOffline: boolean;
  reason?: string;
  updatedBy: string;
  clientUpdatedAt: number;
}

interface ServerVerifiedBadgeEntry {
  uid: string;
  label: string;
  grantedByUid: string;
  clientCreatedAt: number;
}

interface ServerAdminPassRecord {
  uid: string;
  displayName: string;
  username?: string;
  expiresAtMs: number;
  updatedAtMs: number;
}

interface ServerAdminUnlockPasswordHash {
  salt: string;
  hash: string;
  updatedAtMs: number;
}

interface ServerAdminFeatureUnlockRecord {
  uid: string;
  unlockedAtMs: number;
  updatedAtMs: number;
}

const ADMIN_PANEL_DAY_PASS_COST_TOKENS = 5000;
const ADMIN_PANEL_DAY_PASS_DURATION_MS = 24 * 60 * 60 * 1000;
const CHAT_RESET_INTERVAL_MS = 12 * 60 * 60 * 1000; // Exact 12-hour chat reset window
const ARCADE_RESET_INTERVAL_MS = 12 * 60 * 60 * 1000; // Exact 12-hour arcade match cooldown
const ARCADE_MAX_MATCHES_PER_WINDOW = 1;
const ARCADE_COINS_PER_MATCH = 10;
const ALLOWED_ARCADE_GAME_IDS = new Set([
  'chess',
  'ludo',
  'connect4',
  '2048',
  'snake',
  'tictactoe',
  'memory',
]);

interface ServerChatWindowRecord {
  chatsUsed: number;
  windowStartedAtMs: number;
  resetAtMs: number;
  updatedAtMs: number;
}

interface ServerArcadeMatchWindowRecord {
  matchesPlayed: number;
  lastGameId: string;
  lastPlayedAtMs: number;
  resetAtMs: number;
  updatedAtMs: number;
}

const SERVER_CHAT_WINDOWS_FILE = resolveSafeVaultPath('spark-chat-windows.json');
const SERVER_CHAT_WINDOWS_BACKUP_FILE = resolveSafeVaultPath('spark-chat-windows.vault.json');
const SERVER_ARCADE_MATCH_WINDOWS_FILE = resolveSafeVaultPath('spark-arcade-match-windows.json');
const SERVER_ARCADE_MATCH_WINDOWS_BACKUP_FILE = resolveSafeVaultPath('spark-arcade-match-windows.vault.json');

interface ServerChatLimitPackDef {
  id: string;
  tokenCost: number;
  chatsAdded: number;
  label: string;
}

const SERVER_CHAT_LIMIT_PACKS: Record<string, ServerChatLimitPackDef> = {
  chat_100: { id: 'chat_100', tokenCost: 50, chatsAdded: 100, label: '+100 Chats' },
  chat_200: { id: 'chat_200', tokenCost: 100, chatsAdded: 200, label: '+200 Chats' },
  chat_1000: { id: 'chat_1000', tokenCost: 500, chatsAdded: 1000, label: '+1,000 Chats' },
  chat_2000: { id: 'chat_2000', tokenCost: 1000, chatsAdded: 2000, label: '+2,000 Chats' },
};

interface ServerChatBonusLimitRecord {
  bonusChats: number;
  purchasesCount: number;
  updatedAtMs: number;
}

const SERVER_CHAT_BONUS_LIMITS_FILE = resolveSafeVaultPath('spark-chat-bonus-limits.json');
const SERVER_CHAT_BONUS_LIMITS_BACKUP_FILE = resolveSafeVaultPath('spark-chat-bonus-limits.vault.json');

const SERVER_WORKSPACE_CONFIG_FILE = resolveSafeVaultPath('spark-workspace-config.json');
const SERVER_WORKSPACE_CONFIG_BACKUP_FILE = resolveSafeVaultPath('spark-workspace-config.vault.json');
const SERVER_ANNOUNCEMENTS_FILE = resolveSafeVaultPath('spark-announcements.json');
const SERVER_ANNOUNCEMENTS_BACKUP_FILE = resolveSafeVaultPath('spark-announcements.vault.json');
const SERVER_ADMIN_GIFTS_FILE = resolveSafeVaultPath('spark-admin-gifts.json');
const SERVER_ADMIN_GIFTS_BACKUP_FILE = resolveSafeVaultPath('spark-admin-gifts.vault.json');
const SERVER_ADMIN_PASSES_FILE = resolveSafeVaultPath('spark-admin-passes.json');
const SERVER_ADMIN_PASSES_BACKUP_FILE = resolveSafeVaultPath('spark-admin-passes.vault.json');
const SERVER_ADMIN_UNLOCK_PW_FILE = resolveSafeVaultPath('spark-admin-unlock.json');
const SERVER_ADMIN_UNLOCK_PW_BACKUP_FILE = resolveSafeVaultPath('spark-admin-unlock.vault.json');
const SERVER_ADMIN_FEATURE_UNLOCKS_FILE = resolveSafeVaultPath('spark-admin-feature-unlocks.json');
const SERVER_ADMIN_FEATURE_UNLOCKS_BACKUP_FILE = resolveSafeVaultPath('spark-admin-feature-unlocks.vault.json');
const SERVER_USAGE_LIMITS_FILE = resolveSafeVaultPath('spark-usage-limits.json');
const SERVER_USAGE_LIMITS_BACKUP_FILE = resolveSafeVaultPath('spark-usage-limits.vault.json');
const SERVER_MEDIA_TOKENS_FILE = resolveSafeVaultPath('spark-media-tokens.json');
const SERVER_MEDIA_TOKENS_BACKUP_FILE = resolveSafeVaultPath('spark-media-tokens.vault.json');
const SERVER_USER_ACCESS_FILE = resolveSafeVaultPath('spark-user-access.json');
const SERVER_USER_ACCESS_BACKUP_FILE = resolveSafeVaultPath('spark-user-access.vault.json');
const SERVER_VERIFIED_BADGES_FILE = resolveSafeVaultPath('spark-verified-badges.json');
const SERVER_VERIFIED_BADGES_BACKUP_FILE = resolveSafeVaultPath('spark-verified-badges.vault.json');
const SERVER_OWNER_BOT_SCHEDULES_FILE = resolveSafeVaultPath('spark-owner-bot-schedules.json');
const SERVER_OWNER_BOT_SCHEDULES_BACKUP_FILE = resolveSafeVaultPath('spark-owner-bot-schedules.vault.json');

interface ExecutedOwnerActionRecord {
  tool: string;
  label: string;
  ok: boolean;
  summary: string;
}

interface OwnerBotDidMutateRecord {
  workspaceConfig: boolean;
  abuse: boolean;
  earningsBoost: boolean;
  dashboard: boolean;
}

interface ServerScheduledOwnerTaskRecord {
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
  executedActions?: ExecutedOwnerActionRecord[];
  didMutate?: OwnerBotDidMutateRecord;
  error?: string;
}

function isEmailAddressLike(val: string): boolean {
  const s = val.trim();
  if (!s) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
}

function sanitizeDisplayNameOnly(raw: string | undefined | null, fallback: string): string {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s || isEmailAddressLike(s)) return fallback;
  return s.slice(0, 80);
}

function readJsonObjectSafe<T>(primaryPath: string, backupPath: string, fallback: T): T {
  for (const p of [primaryPath, backupPath]) {
    try {
      if (fs.existsSync(p)) {
        return JSON.parse(fs.readFileSync(p, 'utf8')) as T;
      }
    } catch {
      // try next
    }
  }
  return fallback;
}

function writeJsonWithVaultBackup(primaryPath: string, backupPath: string, data: unknown): void {
  atomicWriteJsonFile(primaryPath, data);
  atomicWriteJsonFile(backupPath, data);
}

function loadServerWorkspaceConfig(): ServerPersistedWorkspaceConfig | null {
  return readJsonObjectSafe<ServerPersistedWorkspaceConfig | null>(
    SERVER_WORKSPACE_CONFIG_FILE,
    SERVER_WORKSPACE_CONFIG_BACKUP_FILE,
    null
  );
}

function saveServerWorkspaceConfig(cfg: ServerPersistedWorkspaceConfig): void {
  writeJsonWithVaultBackup(SERVER_WORKSPACE_CONFIG_FILE, SERVER_WORKSPACE_CONFIG_BACKUP_FILE, cfg);
}

function loadServerAnnouncementsList(): ServerAdminAnnouncementRecord[] {
  const list = readJsonObjectSafe<ServerAdminAnnouncementRecord[]>(
    SERVER_ANNOUNCEMENTS_FILE,
    SERVER_ANNOUNCEMENTS_BACKUP_FILE,
    []
  );
  return Array.isArray(list) ? list : [];
}

function saveServerAnnouncementsList(list: ServerAdminAnnouncementRecord[]): void {
  writeJsonWithVaultBackup(
    SERVER_ANNOUNCEMENTS_FILE,
    SERVER_ANNOUNCEMENTS_BACKUP_FILE,
    list.slice(0, 100)
  );
}

function loadScheduledOwnerTasks(): ServerScheduledOwnerTaskRecord[] {
  const list = readJsonObjectSafe<ServerScheduledOwnerTaskRecord[]>(
    SERVER_OWNER_BOT_SCHEDULES_FILE,
    SERVER_OWNER_BOT_SCHEDULES_BACKUP_FILE,
    []
  );
  return Array.isArray(list) ? list : [];
}

function saveScheduledOwnerTasks(list: ServerScheduledOwnerTaskRecord[]): void {
  writeJsonWithVaultBackup(
    SERVER_OWNER_BOT_SCHEDULES_FILE,
    SERVER_OWNER_BOT_SCHEDULES_BACKUP_FILE,
    list.slice(0, 150)
  );
}

function loadAdminGiftsMap(): Record<string, ServerAdminGiftRecord> {
  const map = readJsonObjectSafe<Record<string, ServerAdminGiftRecord>>(
    SERVER_ADMIN_GIFTS_FILE,
    SERVER_ADMIN_GIFTS_BACKUP_FILE,
    {}
  );
  const safe: Record<string, ServerAdminGiftRecord> = {};
  for (const [k, v] of Object.entries(map || {})) {
    if (!isRevokedAdminIdentity({ uid: k, displayName: v?.recipientName, username: v?.recipientUsername })) {
      safe[k] = v;
    }
  }
  return safe;
}

function saveAdminGiftsMap(map: Record<string, ServerAdminGiftRecord>): void {
  writeJsonWithVaultBackup(SERVER_ADMIN_GIFTS_FILE, SERVER_ADMIN_GIFTS_BACKUP_FILE, map);
}

function loadChatWindowsMap(): Record<string, ServerChatWindowRecord> {
  return readJsonObjectSafe<Record<string, ServerChatWindowRecord>>(
    SERVER_CHAT_WINDOWS_FILE,
    SERVER_CHAT_WINDOWS_BACKUP_FILE,
    {}
  );
}

function saveChatWindowsMap(map: Record<string, ServerChatWindowRecord>): void {
  writeJsonWithVaultBackup(SERVER_CHAT_WINDOWS_FILE, SERVER_CHAT_WINDOWS_BACKUP_FILE, map);
}

function getActiveChatWindowForActor(actorKey: string, now = Date.now()): ServerChatWindowRecord {
  const map = loadChatWindowsMap();
  const entry = map[actorKey];
  if (!entry || !Number.isFinite(entry.resetAtMs) || entry.resetAtMs <= 0 || now >= entry.resetAtMs) {
    return {
      chatsUsed: 0,
      windowStartedAtMs: 0,
      resetAtMs: 0,
      updatedAtMs: now,
    };
  }
  return {
    chatsUsed: Math.max(0, Math.round(Number(entry.chatsUsed) || 0)),
    windowStartedAtMs: Math.max(0, Math.round(Number(entry.windowStartedAtMs) || 0)),
    resetAtMs: Math.max(0, Math.round(Number(entry.resetAtMs) || 0)),
    updatedAtMs: Math.max(0, Math.round(Number(entry.updatedAtMs) || now)),
  };
}

function loadArcadeMatchWindowsMap(): Record<string, ServerArcadeMatchWindowRecord> {
  return readJsonObjectSafe<Record<string, ServerArcadeMatchWindowRecord>>(
    SERVER_ARCADE_MATCH_WINDOWS_FILE,
    SERVER_ARCADE_MATCH_WINDOWS_BACKUP_FILE,
    {}
  );
}

function saveArcadeMatchWindowsMap(map: Record<string, ServerArcadeMatchWindowRecord>): void {
  writeJsonWithVaultBackup(
    SERVER_ARCADE_MATCH_WINDOWS_FILE,
    SERVER_ARCADE_MATCH_WINDOWS_BACKUP_FILE,
    map
  );
}

function getActiveArcadeMatchWindowForActor(
  actorKey: string,
  now = Date.now()
): ServerArcadeMatchWindowRecord {
  const map = loadArcadeMatchWindowsMap();
  const entry = map[actorKey];
  if (
    !entry ||
    !Number.isFinite(entry.resetAtMs) ||
    entry.resetAtMs <= 0 ||
    now >= entry.resetAtMs
  ) {
    return {
      matchesPlayed: 0,
      lastGameId: '',
      lastPlayedAtMs: 0,
      resetAtMs: 0,
      updatedAtMs: now,
    };
  }
  return {
    matchesPlayed: Math.max(0, Math.round(Number(entry.matchesPlayed) || 0)),
    lastGameId: typeof entry.lastGameId === 'string' ? entry.lastGameId : '',
    lastPlayedAtMs: Math.max(0, Math.round(Number(entry.lastPlayedAtMs) || 0)),
    resetAtMs: Math.max(0, Math.round(Number(entry.resetAtMs) || 0)),
    updatedAtMs: Math.max(0, Math.round(Number(entry.updatedAtMs) || now)),
  };
}

function formatArcadeCooldown(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
  }
  if (mins > 0) {
    return `${mins}m ${String(secs).padStart(2, '0')}s`;
  }
  return `${secs}s`;
}

function loadUsageLimitsStore(): ServerUsageLimitsStore {
  return readJsonObjectSafe<ServerUsageLimitsStore>(
    SERVER_USAGE_LIMITS_FILE,
    SERVER_USAGE_LIMITS_BACKUP_FILE,
    {
      defaultLimits: {
        id: 'defaults',
        photoDailyLimit: 10,
        videoDailyLimit: 3,
        chatDailyLimit: 100,
        updatedBy: OWNER_DISPLAY_NAME,
      },
      ownerLimits: {
        id: 'owner',
        unlimited: true,
        photoDailyLimit: -1,
        videoDailyLimit: -1,
        chatDailyLimit: -1,
        updatedBy: OWNER_DISPLAY_NAME,
      },
      userLimitsByUid: {},
    }
  );
}

function saveUsageLimitsStore(store: ServerUsageLimitsStore): void {
  writeJsonWithVaultBackup(SERVER_USAGE_LIMITS_FILE, SERVER_USAGE_LIMITS_BACKUP_FILE, store);
}

function loadServerMediaTokensMap(): Record<string, ServerMediaTokenRecord & { label?: string; note?: string; createdBy?: string; clientCreatedAt?: number; clientUpdatedAt?: number; assignedUsername?: string }> {
  return readJsonObjectSafe(SERVER_MEDIA_TOKENS_FILE, SERVER_MEDIA_TOKENS_BACKUP_FILE, {});
}

function saveServerMediaTokensMap(
  map: Record<string, ServerMediaTokenRecord & { label?: string; note?: string; createdBy?: string; clientCreatedAt?: number; clientUpdatedAt?: number; assignedUsername?: string }>
): void {
  writeJsonWithVaultBackup(SERVER_MEDIA_TOKENS_FILE, SERVER_MEDIA_TOKENS_BACKUP_FILE, map);
}

function loadServerUserAccessMap(): Record<string, ServerUserAccessRecord> {
  return readJsonObjectSafe<Record<string, ServerUserAccessRecord>>(
    SERVER_USER_ACCESS_FILE,
    SERVER_USER_ACCESS_BACKUP_FILE,
    {}
  );
}

function saveServerUserAccessMap(map: Record<string, ServerUserAccessRecord>): void {
  writeJsonWithVaultBackup(SERVER_USER_ACCESS_FILE, SERVER_USER_ACCESS_BACKUP_FILE, map);
}

function loadServerVerifiedBadgesMap(): Record<string, ServerVerifiedBadgeEntry> {
  return readJsonObjectSafe<Record<string, ServerVerifiedBadgeEntry>>(
    SERVER_VERIFIED_BADGES_FILE,
    SERVER_VERIFIED_BADGES_BACKUP_FILE,
    {}
  );
}

function saveServerVerifiedBadgesMap(map: Record<string, ServerVerifiedBadgeEntry>): void {
  writeJsonWithVaultBackup(SERVER_VERIFIED_BADGES_FILE, SERVER_VERIFIED_BADGES_BACKUP_FILE, map);
}

function loadAdminPassesMap(): Record<string, ServerAdminPassRecord> {
  return readJsonObjectSafe<Record<string, ServerAdminPassRecord>>(
    SERVER_ADMIN_PASSES_FILE,
    SERVER_ADMIN_PASSES_BACKUP_FILE,
    {}
  );
}

function saveAdminPassesMap(map: Record<string, ServerAdminPassRecord>): void {
  writeJsonWithVaultBackup(SERVER_ADMIN_PASSES_FILE, SERVER_ADMIN_PASSES_BACKUP_FILE, map);
}

function getActiveAdminPass(uid: string | null | undefined): ServerAdminPassRecord | null {
  if (!uid) return null;
  const map = loadAdminPassesMap();
  const entry = map[uid];
  if (!entry || !Number.isFinite(entry.expiresAtMs) || entry.expiresAtMs <= Date.now()) {
    return null;
  }
  return entry;
}

function loadAdminUnlockPasswordHash(): ServerAdminUnlockPasswordHash | null {
  const data = readJsonObjectSafe<ServerAdminUnlockPasswordHash | null>(
    SERVER_ADMIN_UNLOCK_PW_FILE,
    SERVER_ADMIN_UNLOCK_PW_BACKUP_FILE,
    null
  );
  if (!data || typeof data.salt !== 'string' || typeof data.hash !== 'string') {
    return null;
  }
  return data;
}

function saveAdminUnlockPasswordHash(record: ServerAdminUnlockPasswordHash): void {
  writeJsonWithVaultBackup(SERVER_ADMIN_UNLOCK_PW_FILE, SERVER_ADMIN_UNLOCK_PW_BACKUP_FILE, record);
}

function hashAdminUnlockPassword(password: string): ServerAdminUnlockPasswordHash {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash, updatedAtMs: Date.now() };
}

function hasFeatureUnlockConfigured(): boolean {
  if (loadAdminUnlockPasswordHash()) return true;
  const envPw = (process.env.ADMIN_FEATURE_UNLOCK_PASSWORD || '').trim();
  return envPw.length > 0;
}

function verifyAdminFeaturePassword(candidate: string): boolean {
  const clean = candidate.trim();
  if (!clean) return false;
  const stored = loadAdminUnlockPasswordHash();
  if (stored) {
    try {
      const derived = crypto.scryptSync(clean, stored.salt, 64);
      const expected = Buffer.from(stored.hash, 'hex');
      if (derived.length !== expected.length) return false;
      return crypto.timingSafeEqual(derived, expected);
    } catch {
      return false;
    }
  }
  const envPw = (process.env.ADMIN_FEATURE_UNLOCK_PASSWORD || '').trim();
  if (envPw.length > 0) {
    const a = crypto.createHash('sha256').update(clean, 'utf8').digest();
    const b = crypto.createHash('sha256').update(envPw, 'utf8').digest();
    return crypto.timingSafeEqual(a, b);
  }
  return false;
}

function loadAdminFeatureUnlocksMap(): Record<string, ServerAdminFeatureUnlockRecord> {
  return readJsonObjectSafe<Record<string, ServerAdminFeatureUnlockRecord>>(
    SERVER_ADMIN_FEATURE_UNLOCKS_FILE,
    SERVER_ADMIN_FEATURE_UNLOCKS_BACKUP_FILE,
    {}
  );
}

function saveAdminFeatureUnlocksMap(map: Record<string, ServerAdminFeatureUnlockRecord>): void {
  writeJsonWithVaultBackup(
    SERVER_ADMIN_FEATURE_UNLOCKS_FILE,
    SERVER_ADMIN_FEATURE_UNLOCKS_BACKUP_FILE,
    map
  );
}

const adminUnlockRateMap = new Map<string, number[]>();
function isAdminUnlockRateLimited(key: string): boolean {
  const now = Date.now();
  const windowMs = 60 * 1000;
  const maxAttempts = 8;
  const recent = (adminUnlockRateMap.get(key) || []).filter((ts) => now - ts < windowMs);
  if (recent.length >= maxAttempts) {
    adminUnlockRateMap.set(key, recent);
    return true;
  }
  recent.push(now);
  if (adminUnlockRateMap.size > 4000) adminUnlockRateMap.clear();
  adminUnlockRateMap.set(key, recent);
  return false;
}

interface VerifiedAdminCaller {
  uid: string;
  displayName: string;
  username?: string;
  email?: string;
  isOwner: boolean;
  isGiftedAdmin: boolean;
  allFeaturesUnlocked: boolean;
  adminPassExpiresAtMs?: number | null;
  isLocalAccount: boolean;
  idToken: string;
}

function hasFullAdminPrivileges(
  caller: VerifiedAdminCaller | null | undefined
): caller is VerifiedAdminCaller {
  return Boolean(caller && (caller.isOwner || caller.allFeaturesUnlocked));
}

async function verifyAdminCaller(req: Request): Promise<VerifiedAdminCaller | null> {
  const featureUnlocks = loadAdminFeatureUnlocksMap();
  const localCaller = verifyLocalSparkBearerToken(req);
  if (localCaller) {
    if (isRevokedAdminIdentity(localCaller.record)) return null;
    if (isLocalOwnerAccount(localCaller.record)) {
      return {
        uid: localCaller.record.uid,
        displayName: localCaller.record.displayName || OWNER_DISPLAY_NAME,
        username: localCaller.record.username,
        isOwner: true,
        isGiftedAdmin: false,
        allFeaturesUnlocked: true,
        adminPassExpiresAtMs: null,
        isLocalAccount: true,
        idToken: '',
      };
    }
    if (localCaller.record.forceOffline) return null;
    const giftsMap = loadAdminGiftsMap();
    const activePass = getActiveAdminPass(localCaller.record.uid);
    if (giftsMap[localCaller.record.uid] || activePass) {
      return {
        uid: localCaller.record.uid,
        displayName: localCaller.record.displayName || localCaller.record.username,
        username: localCaller.record.username,
        isOwner: false,
        isGiftedAdmin: true,
        allFeaturesUnlocked: Boolean(featureUnlocks[localCaller.record.uid]),
        adminPassExpiresAtMs: activePass?.expiresAtMs ?? null,
        isLocalAccount: true,
        idToken: '',
      };
    }
    return null;
  }

  const fbCaller = await verifyFirebaseBearerToken(req);
  if (!fbCaller) return null;
  if (
    isRevokedAdminIdentity({
      uid: fbCaller.uid,
      email: fbCaller.email,
      displayName: fbCaller.displayName,
    })
  ) {
    return null;
  }
  if (isRealOwnerUid(fbCaller.uid)) {
    const profile = loadPublicProfilesMap()[fbCaller.uid];
    const cleanName = sanitizeDisplayNameOnly(
      profile?.displayName || fbCaller.displayName,
      'Sm5nix'
    );
    return {
      uid: fbCaller.uid,
      displayName: cleanName,
      email: fbCaller.email,
      isOwner: true,
      isGiftedAdmin: false,
      allFeaturesUnlocked: true,
      adminPassExpiresAtMs: null,
      isLocalAccount: false,
      idToken: fbCaller.idToken,
    };
  }
  const giftsMap = loadAdminGiftsMap();
  const activePass = getActiveAdminPass(fbCaller.uid);
  if (giftsMap[fbCaller.uid] || activePass) {
    const profile = loadPublicProfilesMap()[fbCaller.uid];
    const cleanName = sanitizeDisplayNameOnly(
      profile?.displayName || fbCaller.displayName || profile?.username,
      'Admin'
    );
    return {
      uid: fbCaller.uid,
      displayName: cleanName,
      email: fbCaller.email,
      isOwner: false,
      isGiftedAdmin: true,
      allFeaturesUnlocked: Boolean(featureUnlocks[fbCaller.uid]),
      adminPassExpiresAtMs: activePass?.expiresAtMs ?? null,
      isLocalAccount: false,
      idToken: fbCaller.idToken,
    };
  }
  try {
    const resp = await fetch(
      `${firestoreRestBase}/adminGifts/${encodeURIComponent(fbCaller.uid)}`,
      { headers: { Authorization: `Bearer ${fbCaller.idToken}` } }
    );
    if (resp.ok) {
      const profile = loadPublicProfilesMap()[fbCaller.uid];
      const cleanName = sanitizeDisplayNameOnly(
        profile?.displayName || fbCaller.displayName || profile?.username,
        'Admin'
      );
      return {
        uid: fbCaller.uid,
        displayName: cleanName,
        email: fbCaller.email,
        isOwner: false,
        isGiftedAdmin: true,
        allFeaturesUnlocked: Boolean(featureUnlocks[fbCaller.uid]),
        adminPassExpiresAtMs: null,
        isLocalAccount: false,
        idToken: fbCaller.idToken,
      };
    }
  } catch {
    // ignore
  }
  return null;
}

function resolveAdminSenderInfo(caller: VerifiedAdminCaller): {
  name: string;
  verified: boolean;
  badgeLabel?: string;
} {
  const profile = loadPublicProfilesMap()[caller.uid];
  const localAccount = caller.isLocalAccount
    ? loadLocalAccounts().find((a) => a.uid === caller.uid)
    : undefined;
  const badgeEntry = loadServerVerifiedBadgesMap()[caller.uid];

  const fallback = caller.isOwner
    ? caller.uid === OWNER_LOCAL_UID
      ? OWNER_DISPLAY_NAME
      : 'Sm5nix'
    : 'Admin';
  const candidate =
    (profile?.displayName && !isEmailAddressLike(profile.displayName) ? profile.displayName.trim() : '') ||
    (localAccount?.displayName && !isEmailAddressLike(localAccount.displayName) ? localAccount.displayName.trim() : '') ||
    (caller.displayName && !isEmailAddressLike(caller.displayName) ? caller.displayName.trim() : '') ||
    (caller.username && caller.username.trim()) ||
    fallback;
  const name = sanitizeDisplayNameOnly(candidate, fallback);

  if (caller.isOwner) {
    return { name, verified: true, badgeLabel: 'Verified Owner' };
  }
  const label = badgeEntry?.label || localAccount?.verifiedBadge?.label || profile?.verifiedLabel;
  if (label) {
    return { name, verified: true, badgeLabel: label };
  }
  return { name, verified: false };
}

interface VerifiedAnySparkCaller {
  uid: string;
  displayName: string;
  username?: string;
  isLocalAccount: boolean;
  isVerifiedOwner: boolean;
  idToken: string;
  verifiedLabel?: string;
}

async function verifyAnySparkTokenString(rawToken: string): Promise<VerifiedAnySparkCaller | null> {
  const clean = rawToken.trim();
  if (!clean) return null;
  if (clean.startsWith('spk1.')) {
    const localCaller = verifyLocalSparkTokenString(clean);
    if (!localCaller || localCaller.record.forceOffline) return null;
    const isOwner = isLocalOwnerAccount(localCaller.record);
    return {
      uid: localCaller.record.uid,
      displayName: isOwner ? OWNER_DISPLAY_NAME : localCaller.record.displayName || localCaller.record.username,
      username: localCaller.record.username,
      isLocalAccount: true,
      isVerifiedOwner: isOwner,
      idToken: '',
      verifiedLabel: isOwner ? 'Verified Owner' : localCaller.record.verifiedBadge?.label,
    };
  }
  const fbCaller = await verifyFirebaseTokenString(clean);
  if (!fbCaller) return null;
  const isRevoked = isRevokedAdminIdentity({
    uid: fbCaller.uid,
    email: fbCaller.email,
    displayName: fbCaller.displayName,
  });
  const serverAccess = loadServerUserAccessMap()[fbCaller.uid];
  if (serverAccess?.forceOffline) return null;
  const access = await fetchUserAccessControlFromFirestore(fbCaller.uid, fbCaller.idToken);
  if (access.forceOffline) return null;
  const isOwner = !isRevoked && isRealOwnerUid(fbCaller.uid);
  const existingProfile = loadPublicProfilesMap()[fbCaller.uid];
  const badgeEntry = loadServerVerifiedBadgesMap()[fbCaller.uid];
  return {
    uid: fbCaller.uid,
    displayName: existingProfile?.displayName || fbCaller.displayName || (isOwner ? 'Sm5nix' : 'Spark User'),
    username:
      isRevoked && existingProfile?.username === 'owner'
        ? 'chandra_thapa'
        : existingProfile?.username,
    isLocalAccount: false,
    isVerifiedOwner: isOwner,
    idToken: fbCaller.idToken,
    verifiedLabel: isOwner
      ? 'Verified Owner'
      : isRevoked
        ? badgeEntry?.label && badgeEntry.label !== 'Verified Owner'
          ? badgeEntry.label
          : undefined
        : badgeEntry?.label || existingProfile?.verifiedLabel,
  };
}

async function requireSignedInAccountCaller(
  req: Request,
  res: Response
): Promise<VerifiedAnySparkCaller | null> {
  const localFromReq = verifyLocalSparkBearerToken(req);
  if (localFromReq) {
    if (localFromReq.record.forceOffline) {
      res.status(403).json({
        error:
          localFromReq.record.offlineReason ||
          'Your Spark account is currently set offline by the workspace owner.',
        code: 'USER_OFFLINE',
      });
      return null;
    }
    const isOwner = isLocalOwnerAccount(localFromReq.record);
    return {
      uid: localFromReq.record.uid,
      displayName: isOwner
        ? OWNER_DISPLAY_NAME
        : localFromReq.record.displayName || localFromReq.record.username,
      username: localFromReq.record.username,
      isLocalAccount: true,
      isVerifiedOwner: isOwner,
      idToken: '',
      verifiedLabel: isOwner
        ? 'Verified Owner'
        : localFromReq.record.verifiedBadge?.label,
    };
  }

  const authHeader = req.header('authorization') || req.header('Authorization') || '';
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  if (!match) {
    res.status(401).json({ error: 'Sign in with your Spark account to add friends and message.' });
    return null;
  }
  const token = match[1].trim();
  if (token.startsWith('spk1.')) {
    res.status(401).json({ error: 'Invalid or expired Spark session. Please sign in again.' });
    return null;
  }

  const fbCaller = await verifyFirebaseTokenString(token);
  if (!fbCaller) {
    res.status(401).json({ error: 'Sign in with your Spark account to add friends and message.' });
    return null;
  }
  const serverAccess = loadServerUserAccessMap()[fbCaller.uid];
  if (serverAccess?.forceOffline) {
    res.status(403).json({
      error: serverAccess.reason || 'Your Spark account is currently set offline by the workspace owner.',
      code: 'USER_OFFLINE',
    });
    return null;
  }
  const access = await fetchUserAccessControlFromFirestore(fbCaller.uid, fbCaller.idToken);
  if (access.forceOffline) {
    res.status(403).json({
      error: access.reason || 'Your Spark account is currently set offline by the workspace owner.',
      code: 'USER_OFFLINE',
    });
    return null;
  }
  const isRevoked = isRevokedAdminIdentity({
    uid: fbCaller.uid,
    email: fbCaller.email,
    displayName: fbCaller.displayName,
  });
  const isOwner = !isRevoked && isRealOwnerUid(fbCaller.uid);
  const existingProfile = loadPublicProfilesMap()[fbCaller.uid];
  const badgeEntry = loadServerVerifiedBadgesMap()[fbCaller.uid];
  return {
    uid: fbCaller.uid,
    displayName: existingProfile?.displayName || fbCaller.displayName || (isOwner ? 'Sm5nix' : 'Spark User'),
    username:
      isRevoked && existingProfile?.username === 'owner'
        ? 'chandra_thapa'
        : existingProfile?.username,
    isLocalAccount: false,
    isVerifiedOwner: isOwner,
    idToken: fbCaller.idToken,
    verifiedLabel: isOwner
      ? 'Verified Owner'
      : isRevoked
        ? badgeEntry?.label && badgeEntry.label !== 'Verified Owner'
          ? badgeEntry.label
          : undefined
        : badgeEntry?.label || existingProfile?.verifiedLabel,
  };
}

async function requireOnlineUser(
  req: Request,
  res: Response
): Promise<VerifiedFirebaseCaller | null | 'offline'> {
  const localCaller = verifyLocalSparkBearerToken(req);
  if (localCaller) {
    const isOwner = isLocalOwnerAccount(localCaller.record);
    if (!isOwner && localCaller.record.forceOffline) {
      res.status(403).json({
        error:
          localCaller.record.offlineReason ||
          'Your Spark account is currently set offline by the workspace owner.',
        code: 'USER_OFFLINE',
      });
      return 'offline';
    }
    return {
      uid: localCaller.record.uid,
      displayName: localCaller.record.displayName,
      emailVerified: isOwner,
      isVerifiedOwner: isOwner,
      idToken: '',
      isLocalAccount: true,
    };
  }

  const caller = await verifyFirebaseBearerToken(req);
  if (caller) {
    const isOwner = !isRevokedAdminIdentity(caller) && isRealOwnerUid(caller.uid);
    if (isOwner) {
      return {
        ...caller,
        emailVerified: true,
        isVerifiedOwner: true,
      };
    }
    const serverAccess = loadServerUserAccessMap()[caller.uid];
    if (serverAccess?.forceOffline) {
      res.status(403).json({
        error:
          serverAccess.reason ||
          'Your Spark account is currently set offline by the workspace owner.',
        code: 'USER_OFFLINE',
      });
      return 'offline';
    }
    const access = await fetchUserAccessControlFromFirestore(caller.uid, caller.idToken);
    if (access.forceOffline) {
      res.status(403).json({
        error:
          access.reason ||
          'Your Spark account is currently set offline by the workspace owner.',
        code: 'USER_OFFLINE',
      });
      return 'offline';
    }
    return caller;
  }

  return null;
}

const guestTokenUsageMap = new Map<string, { photosUsed: number; videosUsed: number }>();

function consumeServerGuestTokenCredit(code: string, kind: 'image' | 'video'): void {
  const cleanCode = code.trim().toUpperCase();
  const prev = guestTokenUsageMap.get(cleanCode) || { photosUsed: 0, videosUsed: 0 };
  if (kind === 'image') {
    guestTokenUsageMap.set(cleanCode, { ...prev, photosUsed: prev.photosUsed + 1 });
  } else {
    guestTokenUsageMap.set(cleanCode, { ...prev, videosUsed: prev.videosUsed + 1 });
  }
}

type MediaAuthResult =
  | {
      authorized: true;
      isOwner: boolean;
      isGuest: boolean;
      uid?: string;
      token?: ServerMediaTokenRecord;
      effectivePhotosUsed?: number;
      effectiveVideosUsed?: number;
      consumeType: 'none' | 'media_token' | 'abuse_wallet' | 'paid_wallet';
      adminAbuseUnlimited?: boolean;
      guestSessionKey?: string;
      paidWalletKey?: string;
    }
  | {
      authorized: false;
      status: number;
      errorCode: string;
      reason: string;
    };

async function authorizeMediaGeneration(
  req: Request,
  kind: 'image' | 'video' | 'any',
  explicitCode?: string
): Promise<MediaAuthResult> {
  const caller = await verifyFirebaseBearerToken(req);
  const localCaller = !caller ? verifyLocalSparkBearerToken(req) : null;

  if (localCaller && localCaller.record.forceOffline) {
    return {
      authorized: false,
      status: 403,
      errorCode: 'USER_OFFLINE',
      reason:
        localCaller.record.offlineReason ||
        'Your Spark account is currently set offline by the workspace owner.',
    };
  }
  if (caller) {
    const srvAccess = loadServerUserAccessMap()[caller.uid];
    if (srvAccess?.forceOffline) {
      return {
        authorized: false,
        status: 403,
        errorCode: 'USER_OFFLINE',
        reason: srvAccess.reason || 'Your Spark account is currently set offline by the workspace owner.',
      };
    }
    const access = await fetchUserAccessControlFromFirestore(caller.uid, caller.idToken);
    if (access.forceOffline) {
      return {
        authorized: false,
        status: 403,
        errorCode: 'USER_OFFLINE',
        reason:
          access.reason ||
          'Your Spark account is currently set offline by the workspace owner.',
      };
    }
  }

  if (localCaller && isLocalOwnerAccount(localCaller.record)) {
    return {
      authorized: true,
      isOwner: true,
      isGuest: false,
      uid: localCaller.record.uid,
      consumeType: 'none',
    };
  }

  if (caller && !isRevokedAdminIdentity(caller) && isRealOwnerUid(caller.uid)) {
    return {
      authorized: true,
      isOwner: true,
      isGuest: false,
      uid: caller.uid,
      consumeType: 'none',
    };
  }

  const abuseState = await getServerAdminAbuseState();
  const guestSessionKey = localCaller ? localCaller.record.uid : getGuestSessionKey(req);
  const paidKey = caller?.uid || guestSessionKey;

  if (abuseState.active && kind === 'image') {
    if (!caller?.uid && abuseState.eventId) {
      claimGuestAbuseTokens(guestSessionKey, abuseState.eventId);
    }
    return {
      authorized: true,
      isOwner: false,
      isGuest: !caller?.uid && !localCaller,
      uid: caller?.uid || localCaller?.record.uid,
      consumeType: 'none',
      adminAbuseUnlimited: true,
      guestSessionKey,
    };
  }

  const headerCode = req.header('x-spark-media-token') || '';
  const rawCode = (explicitCode || headerCode || '').trim().toUpperCase();

  // Check Abuse Wallet tokens & verified server-side Stripe Paid Wallet tokens when no explicit Owner Media Token code is supplied
  if (!rawCode) {
    if (caller?.uid) {
      const wallet = await fetchAbuseWalletFromFirestore(caller.uid, caller.idToken);
      const netFirestoreTokens = Math.max(
        0,
        (wallet?.tokensBalance ?? 0) - getFirestoreTokensDebited(caller.uid)
      );
      if (wallet && netFirestoreTokens > 0) {
        return {
          authorized: true,
          isOwner: false,
          isGuest: false,
          uid: caller.uid,
          consumeType: 'abuse_wallet',
        };
      }
      if (getPaidTokenBalance(caller.uid) > 0) {
        return {
          authorized: true,
          isOwner: false,
          isGuest: false,
          uid: caller.uid,
          consumeType: 'paid_wallet',
          paidWalletKey: caller.uid,
        };
      }
      if (abuseState.active) {
        return {
          authorized: true,
          isOwner: false,
          isGuest: false,
          uid: caller.uid,
          consumeType: 'abuse_wallet',
        };
      }
    } else {
      if (abuseState.active && abuseState.eventId) {
        claimGuestAbuseTokens(guestSessionKey, abuseState.eventId);
      }
      const gWallet = getGuestOrLocalWallet(guestSessionKey);
      if (gWallet.tokensBalance > 0) {
        return {
          authorized: true,
          isOwner: false,
          isGuest: !localCaller,
          uid: localCaller?.record.uid,
          consumeType: 'abuse_wallet',
          guestSessionKey,
        };
      }
      if (getPaidTokenBalance(paidKey) > 0) {
        return {
          authorized: true,
          isOwner: false,
          isGuest: !localCaller,
          uid: localCaller?.record.uid,
          consumeType: 'paid_wallet',
          paidWalletKey: paidKey,
        };
      }
    }
    return {
      authorized: false,
      status: 403,
      errorCode: 'MEDIA_TOKEN_REQUIRED',
      reason:
        'Buy AI tokens with a credit card in Settings > My Balance or enter an Owner-issued AI Media Access Token to generate AI images and videos.',
    };
  }

  if (!/^[A-Z0-9_-]{4,40}$/.test(rawCode)) {
    return {
      authorized: false,
      status: 403,
      errorCode: 'MEDIA_TOKEN_INVALID',
      reason: 'Invalid AI Media Access Token code.',
    };
  }

  const token = await fetchMediaTokenFromFirestore(rawCode, caller?.idToken);
  if (!token) {
    return {
      authorized: false,
      status: 403,
      errorCode: 'MEDIA_TOKEN_INVALID',
      reason: caller?.uid
        ? 'Invalid access token, or this token is assigned to a different Spark account.'
        : 'Invalid access token, or sign in with your Spark account if this token was personally assigned.',
    };
  }

  if (!token.active) {
    return {
      authorized: false,
      status: 403,
      errorCode: 'MEDIA_TOKEN_PAUSED',
      reason: 'This AI Media Access Token has been paused by the owner.',
    };
  }

  // Given/issued AI Media Access Tokens do not expire by time; they remain usable until their allowance is spent or paused/removed by an owner.

  if (token.assignedUid) {
    if (!caller?.uid || token.assignedUid !== caller.uid) {
      return {
        authorized: false,
        status: 403,
        errorCode: 'MEDIA_TOKEN_INVALID',
        reason: 'Sign in with the Spark account this token was assigned to.',
      };
    }
  } else if (caller?.uid) {
    if (
      !token.redeemedByUids.includes(caller.uid) &&
      token.redemptionsCount >= token.maxRedemptions
    ) {
      return {
        authorized: false,
        status: 403,
        errorCode: 'MEDIA_TOKEN_MAX_USERS',
        reason: 'This access token has already reached its maximum number of users.',
      };
    }
  }

  const guestExtra = !caller?.uid
    ? guestTokenUsageMap.get(token.id) || { photosUsed: 0, videosUsed: 0 }
    : { photosUsed: 0, videosUsed: 0 };
  const effectivePhotosUsed = token.photosUsed + guestExtra.photosUsed;
  const effectiveVideosUsed = token.videosUsed + guestExtra.videosUsed;

  if (kind === 'image') {
    if (token.photoAllowance === 0) {
      return {
        authorized: false,
        status: 403,
        errorCode: 'MEDIA_TOKEN_EXHAUSTED',
        reason: 'This access token does not include AI Photo generation credits.',
      };
    }
    if (token.photoAllowance > 0 && effectivePhotosUsed >= token.photoAllowance) {
      return {
        authorized: false,
        status: 403,
        errorCode: 'MEDIA_TOKEN_EXHAUSTED',
        reason: `All ${token.photoAllowance} AI Photo credits on this token have been used.`,
      };
    }
  }

  if (kind === 'video') {
    if (token.videoAllowance === 0) {
      return {
        authorized: false,
        status: 403,
        errorCode: 'MEDIA_TOKEN_EXHAUSTED',
        reason: 'This access token does not include AI Video generation credits.',
      };
    }
    if (token.videoAllowance > 0 && effectiveVideosUsed >= token.videoAllowance) {
      return {
        authorized: false,
        status: 403,
        errorCode: 'MEDIA_TOKEN_EXHAUSTED',
        reason: `All ${token.videoAllowance} AI Video credits on this token have been used.`,
      };
    }
  }

  return {
    authorized: true,
    isOwner: false,
    isGuest: !caller?.uid,
    uid: caller?.uid,
    token,
    effectivePhotosUsed,
    effectiveVideosUsed,
    consumeType: 'media_token',
  };
}

let geminiImageZeroQuotaUntilMs = 0;
let geminiVideoZeroQuotaUntilMs = 0;

function isZeroQuotaFreeTierErr(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  return (raw.includes('FreeTier') || raw.includes('Free Tier')) && raw.includes('limit: 0');
}

function getImageDimensionsForAspect(aspectRatio: string, imageSize?: string): { width: number; height: number } {
  const scale = imageSize === '4K' || imageSize === '2K' ? 1.25 : 1;
  const baseMap: Record<string, [number, number]> = {
    '1:1': [1024, 1024],
    '16:9': [1280, 720],
    '9:16': [720, 1280],
    '4:3': [1024, 768],
    '3:4': [768, 1024],
    '1:4': [512, 1280],
    '4:1': [1280, 512],
    '1:8': [512, 1408],
    '8:1': [1408, 512],
  };
  const [bw, bh] = baseMap[aspectRatio] || [1024, 1024];
  return {
    width: Math.min(1536, Math.round((bw * scale) / 16) * 16),
    height: Math.min(1536, Math.round((bh * scale) / 16) * 16),
  };
}

async function fetchPollinationsImageBufferSafe(
  prompt: string,
  width: number,
  height: number,
  seed?: number
): Promise<{ buffer: Buffer; mimeType: string } | null> {
  // Clamp to Pollinations free-tier friendly size & concise prompt so large/long payloads do not auto-402
  const compactPrompt = prompt
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
  const w = Math.max(384, Math.min(768, Math.round(width / 16) * 16));
  const h = Math.max(384, Math.min(768, Math.round(height / 16) * 16));
  const actualSeed = seed ?? Math.floor(Math.random() * 9999999);
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(compactPrompt)}?width=${w}&height=${h}&model=flux&seed=${actualSeed}&nologo=true`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const resp = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'SparkAI/1.0' },
    });
    if (!resp.ok) {
      return null;
    }
    const ctype = (resp.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
    if (!ctype.startsWith('image/')) {
      return null;
    }
    const buf = Buffer.from(await resp.arrayBuffer());
    if (buf.length < 1500) {
      return null;
    }
    return { buffer: buf, mimeType: ctype };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function sanitizeGeneratedSvg(rawSvg: string, width: number, height: number): string | null {
  const startIdx = rawSvg.search(/<svg[\s>]/i);
  const endIdx = rawSvg.lastIndexOf('</svg>');
  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
    return null;
  }
  let svg = rawSvg.slice(startIdx, endIdx + 6).trim();
  // Strip unsafe tags/attributes and external hrefs before passing to librsvg
  svg = svg
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(?:xlink:)?href\s*=\s*(?:"https?:[^"]*"|'https?:[^']*')/gi, '');

  svg = svg.replace(/<svg\b([^>]*)>/i, (_full, attrs: string) => {
    let cleaned = String(attrs || '');
    if (!/xmlns=/i.test(cleaned)) {
      cleaned += ' xmlns="http://www.w3.org/2000/svg"';
    }
    if (/width=/i.test(cleaned)) {
      cleaned = cleaned.replace(/width\s*=\s*(?:"[^"]*"|'[^']*')/i, `width="${width}"`);
    } else {
      cleaned += ` width="${width}"`;
    }
    if (/height=/i.test(cleaned)) {
      cleaned = cleaned.replace(/height\s*=\s*(?:"[^"]*"|'[^']*')/i, `height="${height}"`);
    } else {
      cleaned += ` height="${height}"`;
    }
    if (!/viewBox=/i.test(cleaned)) {
      cleaned += ` viewBox="0 0 ${width} ${height}"`;
    }
    return `<svg${cleaned}>`;
  });
  return svg;
}

function buildFallbackSceneSvg(
  prompt: string,
  width: number,
  height: number,
  styleLabel?: string,
  framePhase = 0
): string {
  const hash = Array.from(prompt).reduce(
    (acc, ch, i) => ((acc * 31 + ch.charCodeAt(0) + i * 7) % 1000003),
    17 + framePhase * 97
  );
  const palettes = [
    ['#0f172a', '#1e3a8a', '#f59e0b', '#fde047'],
    ['#1e1b4b', '#581c87', '#ec4899', '#f9a8d4'],
    ['#064e3b', '#047857', '#34d399', '#fef08a'],
    ['#18181b', '#3f3f46', '#38bdf8', '#e0f2fe'],
    ['#27272a', '#7c2d12', '#fb923c', '#ffedd5'],
  ];
  const [c0, c1, c2, c3] = palettes[hash % palettes.length];
  const cx = Math.round(width * (0.28 + ((hash % 45) / 100) + framePhase * 0.06));
  const cy = Math.round(height * (0.34 - framePhase * 0.03));
  const hillShift = framePhase * 45;
  const escapeXml = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const titleText = escapeXml(prompt.replace(/\s+/g, ' ').trim().slice(0, 48));
  const tagText = escapeXml(styleLabel || 'SparkAI Visual Render');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0.2" y2="1">
      <stop offset="0%" stop-color="${c0}"/>
      <stop offset="55%" stop-color="${c1}"/>
      <stop offset="100%" stop-color="${c2}"/>
    </linearGradient>
    <radialGradient id="orb" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${c3}" stop-opacity="0.95"/>
      <stop offset="45%" stop-color="${c2}" stop-opacity="0.55"/>
      <stop offset="100%" stop-color="${c2}" stop-opacity="0"/>
    </radialGradient>
    <filter id="soft"><feGaussianBlur stdDeviation="14"/></filter>
  </defs>
  <rect width="${width}" height="${height}" fill="url(#bg)"/>
  <circle cx="${cx}" cy="${cy}" r="${Math.round(Math.min(width, height) * 0.24)}" fill="url(#orb)" filter="url(#soft)"/>
  <circle cx="${cx}" cy="${cy}" r="${Math.round(Math.min(width, height) * 0.085)}" fill="${c3}" opacity="0.92"/>
  <path d="M0 ${Math.round(height * 0.72)} Q ${Math.round(width * 0.25 + hillShift)} ${Math.round(height * 0.56)} ${Math.round(width * 0.52)} ${Math.round(height * 0.69)} T ${width} ${Math.round(height * 0.63)} L ${width} ${height} L 0 ${height} Z" fill="${c1}" opacity="0.82"/>
  <path d="M0 ${Math.round(height * 0.82)} Q ${Math.round(width * 0.35 - hillShift)} ${Math.round(height * 0.70)} ${Math.round(width * 0.68)} ${Math.round(height * 0.80)} T ${width} ${Math.round(height * 0.76)} L ${width} ${height} L 0 ${height} Z" fill="${c0}" opacity="0.95"/>
  <rect x="${Math.round(width * 0.05)}" y="${Math.round(height * 0.84)}" width="${Math.round(width * 0.9)}" height="${Math.round(height * 0.11)}" rx="6" fill="#020617" opacity="0.58"/>
  <text x="${Math.round(width * 0.075)}" y="${Math.round(height * 0.895)}" fill="#f8fafc" font-family="sans-serif" font-size="${Math.max(16, Math.round(height * 0.03))}" font-weight="600">${titleText}</text>
  <text x="${Math.round(width * 0.075)}" y="${Math.round(height * 0.93)}" fill="#cbd5e1" font-family="sans-serif" font-size="${Math.max(12, Math.round(height * 0.02))}">${tagText}</text>
</svg>`;
}

async function rasterizeSvgToPngBuffer(
  svgMarkup: string,
  width: number,
  height: number
): Promise<Buffer> {
  const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'spark-svg-'));
  try {
    const svgPath = path.join(tmpDir, 'scene.svg');
    const pngPath = path.join(tmpDir, 'scene.png');
    await fs.promises.writeFile(svgPath, svgMarkup, 'utf-8');
    await execFileAsync(
      'ffmpeg',
      [
        '-y',
        '-i',
        svgPath,
        '-vf',
        `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2`,
        '-frames:v',
        '1',
        pngPath,
      ],
      { timeout: 15000 }
    );
    const buf = await fs.promises.readFile(pngPath);
    if (buf.length < 400) {
      throw new Error('Rasterized PNG was unexpectedly empty.');
    }
    return buf;
  } finally {
    await fs.promises.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function generateGeminiArtPngBuffer(
  ai: GoogleGenAI,
  options: {
    prompt: string;
    width: number;
    height: number;
    style?: string;
    framePhase?: number;
    sourceImage?: { data: string; mimeType: string };
  }
): Promise<{ buffer: Buffer; mimeType: string; model: string }> {
  const { width, height, prompt, style, framePhase = 0 } = options;

  // If user uploaded a sourceImage (Image Edit) and we're in fallback mode, apply real FFmpeg visual transformation
  // based on the edit instruction so the original image is genuinely transformed cleanly rather than failing with 402
  if (options.sourceImage?.data) {
    try {
      let filterSpec = `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,eq=contrast=1.08:saturation=1.18`;
      const lower = prompt.toLowerCase();
      if (/\b(black and white|monochrome|grayscale|noir|b&w)\b/.test(lower)) {
        filterSpec = `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,hue=s=0,eq=contrast=1.15`;
      } else if (/\b(warm|sunset|golden|sepia|vintage|retro)\b/.test(lower)) {
        filterSpec = `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,colorbalance=rs=.18:gs=.06:bs=-.12,eq=saturation=1.22`;
      } else if (/\b(cool|blue|night|cyber|neon|moon|dark)\b/.test(lower)) {
        filterSpec = `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,colorbalance=rs=-.12:gs=-.02:bs=.22,eq=brightness=-0.04:saturation=1.28`;
      } else if (/\b(bright|sunny|vivid|pop|vibrant)\b/.test(lower)) {
        filterSpec = `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,eq=brightness=0.06:contrast=1.1:saturation=1.35`;
      } else if (/\b(blur|dreamy|soft|bokeh)\b/.test(lower)) {
        filterSpec = `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,gblur=sigma=2.5,eq=saturation=1.12`;
      }
      const ext = options.sourceImage.mimeType.includes('png') ? 'png' : 'jpg';
      const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'spark-edit-'));
      try {
        const inPath = path.join(tmpDir, `in.${ext}`);
        const outPath = path.join(tmpDir, 'out.png');
        await fs.promises.writeFile(inPath, Buffer.from(options.sourceImage.data, 'base64'));
        await execFileAsync(
          'ffmpeg',
          ['-y', '-i', inPath, '-vf', filterSpec, '-frames:v', '1', outPath],
          { timeout: 15000 }
        );
        const outBuf = await fs.promises.readFile(outPath);
        if (outBuf.length > 400) {
          return { buffer: outBuf, mimeType: 'image/png', model: 'spark-vision-ffmpeg' };
        }
      } finally {
        await fs.promises.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
      }
    } catch {
      // fall through to scene illustration
    }
  }

  // Ask active Gemini Flash text model to author a richly layered, bespoke SVG scene and rasterize to crisp PNG
  const styleHint = style || 'vibrant atmospheric digital illustration';
  const motionNote =
    framePhase > 0
      ? ` This is animation keyframe #${framePhase + 1} of 3 — noticeably shift camera framing, sun/light position, and subject motion relative to frame 1.`
      : '';
  try {
    const svgRes = await generateWithResilience(ai, {
      model: SPARK_MODEL,
      depth: 'fast',
      timeoutMs: 18000,
      contents: `Create a richly detailed, cohesive <svg> visual scene (exact width="${width}" height="${height}" viewBox="0 0 ${width} ${height}") depicting:\n\n"${prompt.slice(0, 700)}"\n\nStyle: ${styleHint}.${motionNote}`,
      config: {
        systemInstruction: [
          'You are an expert SVG visual illustrator whose SVG output is immediately rasterized into a full-color PNG image.',
          `Return ONLY valid standalone SVG XML starting with <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"> and ending with </svg>. No markdown fences, no commentary.`,
          'Compose a rich full-bleed scenic artwork filling 100% of the canvas: atmospheric sky/background <linearGradient> or <radialGradient>, ambient lighting glow (<feGaussianBlur>), midground architecture/terrain/objects, detailed foreground silhouettes/characters/subjects using crisp <path>, <polygon>, <circle>, <ellipse>, <rect>, and layered opacity.',
          'NEVER use <script>, <foreignObject>, external image URLs, or text watermarks unless the user specifically asked for visible signage/text.',
        ].join('\n'),
      },
    });
    const sanitized = sanitizeGeneratedSvg(svgRes.text ?? '', width, height);
    if (sanitized) {
      const pngBuffer = await rasterizeSvgToPngBuffer(sanitized, width, height);
      return {
        buffer: pngBuffer,
        mimeType: 'image/png',
        model: `${SPARK_MODEL}-svg-raster`,
      };
    }
  } catch {
    // fall back to deterministic scene SVG below
  }

  const fallbackSvg = buildFallbackSceneSvg(prompt, width, height, style, framePhase);
  const pngBuffer = await rasterizeSvgToPngBuffer(fallbackSvg, width, height);
  return {
    buffer: pngBuffer,
    mimeType: 'image/png',
    model: 'spark-scene-raster',
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/auth/register', async (req: Request, res: Response) => {
    const body = (req.body || {}) as {
      username?: unknown;
      password?: unknown;
      displayName?: unknown;
    };
    const rawUser = cleanLocalUsernameInput(body.username);
    const rawPassword = typeof body.password === 'string' ? body.password : '';
    const rawDisplay =
      typeof body.displayName === 'string' ? body.displayName.trim().slice(0, 60) : '';

    if (rawUser !== OWNER_LOCAL_USERNAME) {
      const srvCfg = loadServerWorkspaceConfig();
      const cfg = srvCfg || (await fetchWorkspaceConfigFromFirestore());
      if (cfg?.allowNewSignups === false) {
        res.status(403).json({
          error: 'New account registration is currently paused by the workspace owner.',
        });
        return;
      }
    }

    if (!LOCAL_USERNAME_REGEX.test(rawUser)) {
      res.status(400).json({
        error: 'Username must be 3–24 characters using lowercase letters, numbers, _ or -.',
      });
      return;
    }
    if (rawUser === 'owner' || (OWNER_RESERVED_USERNAMES.has(rawUser) && rawUser !== OWNER_LOCAL_USERNAME)) {
      res.status(409).json({
        error:
          rawUser === 'sm5nix'
            ? 'That username is reserved for the verified owner Sm5nix.'
            : 'That username is reserved for the real workspace owner (Quora). Use @quora instead.',
      });
      return;
    }
    if (rawPassword.length < 6 || rawPassword.length > 128) {
      res.status(400).json({
        error: 'Password must be between 6 and 128 characters long.',
      });
      return;
    }

    const accounts = loadLocalAccounts();
    if (accounts.some((a) => a.username.trim().toLowerCase() === rawUser)) {
      res.status(409).json({
        error:
          rawUser === OWNER_LOCAL_USERNAME
            ? 'The @quora owner account already exists. Switch to Sign In and enter your password.'
            : 'That username is already taken. Please pick another or sign in.',
      });
      return;
    }

    const now = Date.now();
    const isOwnerRegistration = rawUser === OWNER_LOCAL_USERNAME;
    const uid = isOwnerRegistration
      ? OWNER_LOCAL_UID
      : `local_${crypto.randomBytes(10).toString('hex')}`;
    const displayName = rawDisplay || (isOwnerRegistration ? OWNER_DISPLAY_NAME : rawUser);
    const verifiedBadge = isOwnerRegistration
      ? { label: 'Verified Owner', grantedAt: now }
      : undefined;

    const record: LocalAccountRecord = {
      uid,
      username: rawUser,
      displayName,
      passwordHash: hashPasswordScrypt(rawPassword),
      provider: 'password',
      createdAtMs: now,
      updatedAtMs: now,
      forceOffline: false,
      offlineReason: '',
      ...(verifiedBadge ? { verifiedBadge } : {}),
    };

    accounts.push(record);
    saveLocalAccounts(accounts);
    upsertServerPublicProfile({
      uid: record.uid,
      username: record.username,
      displayName: record.displayName,
      verifiedLabel: verifiedBadge?.label,
    });

    const sessionToken = mintLocalSessionToken(record.uid, record.username);
    setLocalSessionCookie(req, res, sessionToken);
    res.status(201).json({
      account: {
        uid: record.uid,
        username: record.username,
        displayName: record.displayName,
        provider: 'password',
        verifiedBadge: verifiedBadge || null,
      },
      sessionToken,
    });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const body = (req.body || {}) as {
      identifier?: unknown;
      usernameOrEmail?: unknown;
      username?: unknown;
      password?: unknown;
    };
    const rawId = cleanLocalUsernameInput(
      body.identifier ?? body.usernameOrEmail ?? body.username
    );
    const rawPassword = typeof body.password === 'string' ? body.password : '';

    const normalizedUser = rawId.endsWith('@id.spark.local')
      ? rawId.slice(0, -'@id.spark.local'.length)
      : rawId;

    if (!normalizedUser || !rawPassword) {
      res.status(400).json({ error: 'Enter your Quora username and password.' });
      return;
    }

    const accounts = loadLocalAccounts();
    let found = accounts.find(
      (a) => a.username.trim().toLowerCase() === normalizedUser
    );
    if (!found) {
      const displayMatches = accounts.filter(
        (a) => a.displayName.trim().toLowerCase() === normalizedUser
      );
      if (displayMatches.length === 1) {
        found = displayMatches[0];
      }
    }

    const passwordMatched = Boolean(
      found &&
        (verifyPasswordScrypt(rawPassword, found.passwordHash) ||
          verifyPasswordScrypt(rawPassword.normalize('NFC'), found.passwordHash))
    );

    if (!found) {
      res.status(401).json({
        code: 'LOCAL_ACCOUNT_NOT_FOUND',
        error:
          normalizedUser === OWNER_LOCAL_USERNAME
            ? 'The @quora account is not registered on this server yet. Click Create Account below to set your password and sign in.'
            : 'No Quora account found for that username. Click Create Account below to register it.',
      });
      return;
    }

    if (!passwordMatched) {
      res.status(401).json({
        error: 'Incorrect password for that account.',
      });
      return;
    }

    if (found.forceOffline) {
      res.status(403).json({
        error:
          found.offlineReason ||
          'Your Spark account is currently set offline by the workspace owner.',
        code: 'USER_OFFLINE',
      });
      return;
    }

    const isOwner = isLocalOwnerAccount(found);
    const verifiedBadge = isOwner
      ? { label: 'Verified Owner', grantedAt: found.createdAtMs }
      : found.verifiedBadge || null;
    const sessionToken = mintLocalSessionToken(found.uid, found.username);
    setLocalSessionCookie(req, res, sessionToken);
    res.json({
      account: {
        uid: found.uid,
        username: found.username,
        displayName: found.displayName,
        provider: 'password',
        verifiedBadge,
      },
      sessionToken,
    });
  });

  app.get('/api/auth/session', (req: Request, res: Response) => {
    const localCaller = verifyLocalSparkBearerToken(req);
    if (!localCaller) {
      res.json({
        authenticated: false,
        account: null,
        forceOffline: false,
      });
      return;
    }
    const r = localCaller.record;
    const isOwner = isLocalOwnerAccount(r);
    const verifiedBadge = isOwner
      ? { label: 'Verified Owner', grantedAt: r.createdAtMs }
      : r.verifiedBadge || null;
    const refreshedToken = mintLocalSessionToken(r.uid, r.username);
    setLocalSessionCookie(req, res, refreshedToken);
    res.json({
      authenticated: true,
      account: {
        uid: r.uid,
        username: r.username,
        displayName: r.displayName,
        provider: 'password',
        verifiedBadge,
      },
      sessionToken: refreshedToken,
      forceOffline: r.forceOffline,
      offlineReason: r.offlineReason,
    });
  });

  app.get('/api/auth/me', (req: Request, res: Response) => {
    const localCaller = verifyLocalSparkBearerToken(req);
    if (!localCaller) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const r = localCaller.record;
    const isOwner = isLocalOwnerAccount(r);
    res.json({
      account: {
        uid: r.uid,
        username: r.username,
        displayName: r.displayName,
        provider: 'password',
        verifiedBadge: isOwner
          ? { label: 'Verified Owner', grantedAt: r.createdAtMs }
          : r.verifiedBadge || null,
      },
      forceOffline: r.forceOffline,
      offlineReason: r.offlineReason,
    });
  });

  app.post('/api/auth/profile', (req: Request, res: Response) => {
    const localCaller = verifyLocalSparkBearerToken(req);
    if (!localCaller) {
      res.status(401).json({ error: 'Sign in required to update your profile.' });
      return;
    }
    if (localCaller.record.forceOffline) {
      res.status(403).json({
        error:
          localCaller.record.offlineReason ||
          'Your Spark account is currently set offline by the workspace owner.',
        code: 'USER_OFFLINE',
      });
      return;
    }

    const body = (req.body || {}) as {
      displayName?: unknown;
      nextUsername?: unknown;
    };
    const cleanDisplay =
      typeof body.displayName === 'string' ? body.displayName.trim().slice(0, 60) : '';
    const rawNext = cleanLocalUsernameInput(body.nextUsername);
    const nextUser = rawNext ? rawNext : undefined;

    if (nextUser !== undefined && !LOCAL_USERNAME_REGEX.test(nextUser)) {
      res.status(400).json({
        error: 'Username must be 3–24 characters using lowercase letters, numbers, _ or -.',
      });
      return;
    }

    const accounts = loadLocalAccounts();
    const idx = accounts.findIndex((a) => a.uid === localCaller.record.uid);
    if (idx < 0) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }

    if (
      nextUser &&
      (nextUser === 'owner' ||
        (OWNER_RESERVED_USERNAMES.has(nextUser) && !isLocalOwnerAccount(accounts[idx])) ||
        (nextUser === 'sm5nix' && !isRealOwnerUid(accounts[idx].uid)))
    ) {
      res.status(409).json({ error: 'That username is reserved for the workspace owner.' });
      return;
    }

    if (
      nextUser &&
      nextUser !== accounts[idx].username &&
      accounts.some((a) => a.username.trim().toLowerCase() === nextUser)
    ) {
      res.status(409).json({ error: 'That username is already taken.' });
      return;
    }

    accounts[idx] = {
      ...accounts[idx],
      displayName: cleanDisplay || accounts[idx].displayName,
      username: nextUser ?? accounts[idx].username,
      updatedAtMs: Date.now(),
    };
    saveLocalAccounts(accounts);
    const isOwner = isLocalOwnerAccount(accounts[idx]);
    upsertServerPublicProfile({
      uid: accounts[idx].uid,
      username: accounts[idx].username,
      displayName: accounts[idx].displayName,
      verifiedLabel: isOwner
        ? 'Verified Owner'
        : accounts[idx].verifiedBadge?.label,
    });

    res.json({
      account: {
        uid: accounts[idx].uid,
        username: accounts[idx].username,
        displayName: accounts[idx].displayName,
        provider: 'password',
        verifiedBadge: isOwner
          ? { label: 'Verified Owner', grantedAt: accounts[idx].createdAtMs }
          : accounts[idx].verifiedBadge || null,
      },
    });
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    const localCaller = verifyLocalSparkBearerToken(req);
    if (localCaller) {
      if (revokedLocalTokens.size > 5000) revokedLocalTokens.clear();
      revokedLocalTokens.set(localCaller.jti, localCaller.expMs);
    }
    clearLocalSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.get('/api/workspace/state', async (req: Request, res: Response) => {
    const cfg =
      loadServerWorkspaceConfig() || (await fetchWorkspaceConfigFromFirestore());
    const limits = loadUsageLimitsStore();
    const localCaller = verifyLocalSparkBearerToken(req);
    const fbCaller = !localCaller ? await verifyFirebaseBearerToken(req) : null;
    const activeUid = localCaller?.record.uid || fbCaller?.uid || null;
    const isRevoked = isRevokedAdminIdentity(
      localCaller?.record || (fbCaller ? { uid: fbCaller.uid, email: fbCaller.email, displayName: fbCaller.displayName } : null)
    );
    const isOwner = Boolean(
      (localCaller && isLocalOwnerAccount(localCaller.record)) ||
        (fbCaller && !isRevoked && isRealOwnerUid(fbCaller.uid))
    );
    const gifts = loadAdminGiftsMap();
    const myAdminGift = !isRevoked && !isOwner && activeUid ? gifts[activeUid] || null : null;
    const myActivePass = !isRevoked && !isOwner && activeUid ? getActiveAdminPass(activeUid) : null;
    const hasAdminAccess = isOwner || Boolean(myAdminGift) || Boolean(myActivePass);
    const featureUnlocks = loadAdminFeatureUnlocksMap();
    let allFeaturesUnlocked = isOwner;
    if (!isOwner && activeUid && featureUnlocks[activeUid]) {
      if (hasAdminAccess) {
        allFeaturesUnlocked = true;
      } else {
        delete featureUnlocks[activeUid];
        saveAdminFeatureUnlocksMap(featureUnlocks);
      }
    }
    const accessMap = loadServerUserAccessMap();
    const myUserAccess = activeUid
      ? localCaller
        ? localCaller.record.forceOffline
          ? {
              uid: localCaller.record.uid,
              forceOffline: true,
              reason: localCaller.record.offlineReason || undefined,
              updatedBy: OWNER_DISPLAY_NAME,
              clientUpdatedAt: localCaller.record.updatedAtMs,
            }
          : null
        : accessMap[activeUid] || null
      : null;
    const badgesMap = loadServerVerifiedBadgesMap();
    const rawBadge = activeUid ? badgesMap[activeUid] : undefined;
    const verifiedBadge = isOwner
      ? {
          uid: activeUid!,
          label: 'Verified Owner',
          grantedByUid: activeUid!,
          clientCreatedAt: localCaller?.record.createdAtMs || Date.now(),
        }
      : isRevoked
        ? rawBadge && rawBadge.label !== 'Verified Owner'
          ? rawBadge
          : null
        : rawBadge || (localCaller?.record.verifiedBadge
          ? {
              uid: localCaller.record.uid,
              label: localCaller.record.verifiedBadge.label,
              grantedByUid: 'quora',
              clientCreatedAt: localCaller.record.verifiedBadge.grantedAt,
            }
          : null);

    const bonusChatLimitMap = readJsonObjectSafe<Record<string, ServerChatBonusLimitRecord>>(
      SERVER_CHAT_BONUS_LIMITS_FILE,
      SERVER_CHAT_BONUS_LIMITS_BACKUP_FILE,
      {}
    );
    const rawGuestForState =
      (typeof req.headers['x-spark-session-id'] === 'string'
        ? req.headers['x-spark-session-id']
        : '') || '';
    const cleanGuestForState = rawGuestForState.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
    const bonusKeyForState = activeUid
      ? `uid:${activeUid}`
      : cleanGuestForState
        ? `guest:${cleanGuestForState}`
        : '';
    const bonusRecForState =
      bonusKeyForState
        ? bonusChatLimitMap[bonusKeyForState] || (activeUid ? bonusChatLimitMap[activeUid] : undefined)
        : undefined;
    const stateBonusChatLimit =
      bonusRecForState && Number.isFinite(bonusRecForState.bonusChats)
        ? Math.max(0, Math.round(bonusRecForState.bonusChats))
        : 0;

    res.json({
      workspaceConfig: cfg,
      defaultLimits: limits.defaultLimits,
      ownerLimits: isOwner ? limits.ownerLimits : null,
      myCustomLimit: activeUid ? limits.userLimitsByUid[activeUid] || null : null,
      bonusChatLimit: stateBonusChatLimit,
      myUserAccess,
      myAdminGift,
      isOwner,
      isGiftedAdmin: Boolean(myAdminGift || myActivePass),
      hasAdminPass: Boolean(myActivePass),
      adminPassExpiresAtMs: myActivePass?.expiresAtMs ?? null,
      allFeaturesUnlocked,
      featureUnlockConfigured: hasFeatureUnlockConfigured(),
      featureUnlockUpdatedAtMs: isOwner
        ? loadAdminUnlockPasswordHash()?.updatedAtMs ?? null
        : null,
      adminPassCostTokens: ADMIN_PANEL_DAY_PASS_COST_TOKENS,
      revoked: isRevoked,
      verifiedBadge,
    });
  });

  app.post('/api/admin/pass/buy', async (req: Request, res: Response) => {
    const caller = await requireOnlineUser(req, res);
    if (caller === 'offline') return;
    if (!caller?.uid) {
      res.status(401).json({ error: 'Please sign in to buy a 1-day Admin Panel pass.' });
      return;
    }
    if (
      isRevokedAdminIdentity({
        uid: caller.uid,
        displayName: caller.displayName,
        email: caller.email,
      })
    ) {
      res.status(403).json({ error: 'This account is not eligible for Admin Panel access.' });
      return;
    }
    if (caller.isVerifiedOwner) {
      res.status(400).json({ error: 'Quora (Owner) already has permanent full Admin Panel access.' });
      return;
    }

    const actorKey = caller.uid;
    const price = ADMIN_PANEL_DAY_PASS_COST_TOKENS;
    const paidBal = getPaidTokenBalance(actorKey);
    let updatedTokensBalance: number | undefined;

    if (!caller.isLocalAccount) {
      const fbWallet = await fetchAbuseWalletFromFirestore(caller.uid, caller.idToken);
      const alreadyDebited = getFirestoreTokensDebited(actorKey);
      const netFbTokens = Math.max(0, (fbWallet?.tokensBalance ?? 0) - alreadyDebited);
      const totalAvailable = netFbTokens + paidBal;
      if (totalAvailable < price) {
        res.status(400).json({
          error: `Need ${price.toLocaleString()} tokens for a 1-day Admin Panel pass (you have ${totalAvailable.toLocaleString()} tokens).`,
        });
        return;
      }
      const fromPaid = Math.min(paidBal, price);
      const fromFirestore = price - fromPaid;
      if (fromPaid > 0) deductPaidTokens(actorKey, fromPaid);
      if (fromFirestore > 0) addFirestoreTokensDebit(actorKey, fromFirestore);
    } else {
      const localWallet = getGuestOrLocalWallet(actorKey);
      const totalAvailable = localWallet.tokensBalance + paidBal;
      if (totalAvailable < price) {
        res.status(400).json({
          error: `Need ${price.toLocaleString()} tokens for a 1-day Admin Panel pass (you have ${totalAvailable.toLocaleString()} tokens).`,
        });
        return;
      }
      const fromLocal = Math.min(localWallet.tokensBalance, price);
      const fromPaid = price - fromLocal;
      if (fromLocal > 0) {
        const nextLocal: GuestOrLocalWalletState = {
          ...localWallet,
          tokensBalance: localWallet.tokensBalance - fromLocal,
          tokensUsed: localWallet.tokensUsed + fromLocal,
        };
        saveGuestOrLocalWallet(actorKey, nextLocal);
        updatedTokensBalance = nextLocal.tokensBalance;
      } else {
        updatedTokensBalance = localWallet.tokensBalance;
      }
      if (fromPaid > 0) deductPaidTokens(actorKey, fromPaid);
    }

    const now = Date.now();
    const passes = loadAdminPassesMap();
    const existing = passes[actorKey];
    const baseMs = existing && existing.expiresAtMs > now ? existing.expiresAtMs : now;
    const expiresAtMs = baseMs + ADMIN_PANEL_DAY_PASS_DURATION_MS;
    passes[actorKey] = {
      uid: actorKey,
      displayName: caller.displayName || caller.email || actorKey,
      expiresAtMs,
      updatedAtMs: now,
    };
    saveAdminPassesMap(passes);

    res.json({
      ok: true,
      tokensSpent: price,
      adminPassExpiresAtMs: expiresAtMs,
      ...(typeof updatedTokensBalance === 'number'
        ? { tokensBalance: updatedTokensBalance }
        : {}),
      paidTokensBalance: getPaidTokenBalance(actorKey),
      debitedFirestoreTokens: getFirestoreTokensDebited(actorKey),
    });
  });

  app.post('/api/admin/feature-unlock/verify', async (req: Request, res: Response) => {
    const adminCaller = await verifyAdminCaller(req);
    if (!adminCaller) {
      res.status(403).json({ error: 'Admin Panel access required first (Gifted Admin or 1-day Pass).' });
      return;
    }
    if (adminCaller.isOwner) {
      res.json({ ok: true, allFeaturesUnlocked: true });
      return;
    }
    if (!hasFeatureUnlockConfigured()) {
      res.status(503).json({
        error: 'The Owner has not set a feature unlock password yet.',
      });
      return;
    }
    const rateKey = `${adminCaller.uid}:${req.ip || 'unknown'}`;
    if (isAdminUnlockRateLimited(rateKey)) {
      res.status(429).json({ error: 'Too many attempts. Please wait a minute and try again.' });
      return;
    }
    const body = (req.body || {}) as { password?: unknown };
    const password = typeof body.password === 'string' ? body.password : '';
    if (!password.trim()) {
      res.status(400).json({ error: 'Enter the unlock password.' });
      return;
    }
    if (!verifyAdminFeaturePassword(password)) {
      res.status(403).json({ error: 'Incorrect unlock password.' });
      return;
    }

    const now = Date.now();
    const unlocks = loadAdminFeatureUnlocksMap();
    unlocks[adminCaller.uid] = {
      uid: adminCaller.uid,
      unlockedAtMs: now,
      updatedAtMs: now,
    };
    saveAdminFeatureUnlocksMap(unlocks);
    res.json({ ok: true, allFeaturesUnlocked: true });
  });

  app.post('/api/admin/feature-unlock/setup', async (req: Request, res: Response) => {
    const adminCaller = await verifyAdminCaller(req);
    if (!adminCaller?.isOwner) {
      res.status(403).json({ error: 'Only Quora (Owner) can change the feature unlock password.' });
      return;
    }
    const body = (req.body || {}) as { password?: unknown };
    const password = typeof body.password === 'string' ? body.password.trim() : '';
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
      return;
    }
    const record = hashAdminUnlockPassword(password);
    saveAdminUnlockPasswordHash(record);
    // Invalidate previous full-feature unlock grants so rotated passwords take effect immediately.
    saveAdminFeatureUnlocksMap({});
    adminUnlockRateMap.clear();
    res.json({
      ok: true,
      featureUnlockConfigured: true,
      updatedAtMs: record.updatedAtMs,
    });
  });

  app.get('/api/admin/dashboard', async (req: Request, res: Response) => {
    const adminCaller = await verifyAdminCaller(req);
    if (!adminCaller) {
      res.status(403).json({ error: 'Quora owner or gifted admin access required.' });
      return;
    }

    const accounts = loadLocalAccounts();
    const profiles = loadPublicProfilesMap();
    const paidWallets = loadPaidWalletsMap();
    const badgesMap = loadServerVerifiedBadgesMap();
    const accessMap = loadServerUserAccessMap();
    const limitsStore = loadUsageLimitsStore();
    const giftsMap = loadAdminGiftsMap();
    const mediaMap = loadServerMediaTokensMap();
    const redeemCodes = loadServerRedeemCodes().map((c) => ({
      id: c.id,
      label: c.label,
      hint: c.hint,
      hintId: c.hintId,
      active: c.active,
      tokenReward: c.tokenReward,
      pointsReward: c.pointsReward,
      maxClaims: c.maxClaims,
      claimsCount: c.claimedByKeys.length,
      expiresAtMs: c.expiresAtMs,
      createdBy: OWNER_DISPLAY_NAME,
      clientCreatedAt: c.updatedAtMs,
      clientUpdatedAt: c.updatedAtMs,
    }));
    const sentMails = loadServerMails()
      .map((m) => ({
        id: m.id,
        recipientUid: m.recipientUid,
        recipientLabel: m.recipientLabel,
        senderName: m.senderName,
        senderUid: m.senderUid,
        subject: m.subject,
        body: m.body,
        read: m.readByKeys.length > 0,
        clientCreatedAt: m.clientCreatedAt,
      }))
      .sort((a, b) => b.clientCreatedAt - a.clientCreatedAt);

    const usersMap = new Map<
      string,
      {
        uid: string;
        displayName: string;
        username?: string;
        provider: 'password' | 'google' | 'apple';
        createdAtMs: number;
      }
    >();
    const verifiedBadgesByUid: Record<string, ServerVerifiedBadgeEntry> = { ...badgesMap };
    const abuseWalletsByUid: Record<
      string,
      {
        uid: string;
        tokensBalance: number;
        tokensUsed: number;
        pointsBalance: number;
        claimedEventIds: string[];
      }
    > = {};
    const userAccessControls: Record<string, ServerUserAccessRecord> = { ...accessMap };

    for (const a of accounts) {
      const memWallet = guestAbuseWalletMap.get(a.uid);
      const paid = paidWallets[a.uid];
      usersMap.set(a.uid, {
        uid: a.uid,
        displayName: a.displayName,
        username: a.username,
        provider: 'password',
        createdAtMs: a.createdAtMs,
      });
      if (isLocalOwnerAccount(a)) {
        verifiedBadgesByUid[a.uid] = {
          uid: a.uid,
          label: 'Verified Owner',
          grantedByUid: a.uid,
          clientCreatedAt: a.createdAtMs,
        };
      } else if (a.verifiedBadge) {
        verifiedBadgesByUid[a.uid] = {
          uid: a.uid,
          label: a.verifiedBadge.label,
          grantedByUid: adminCaller.uid,
          clientCreatedAt: a.verifiedBadge.grantedAt,
        };
      }
      abuseWalletsByUid[a.uid] = {
        uid: a.uid,
        tokensBalance:
          (memWallet?.tokensBalance ?? a.tokensBalance ?? 0) + (paid?.tokensBalance ?? 0),
        tokensUsed: memWallet?.tokensUsed ?? a.tokensUsed ?? 0,
        pointsBalance: memWallet?.pointsBalance ?? a.pointsBalance ?? 0,
        claimedEventIds: memWallet?.claimedEventIds ?? a.claimedEventIds ?? [],
      };
      if (a.forceOffline || a.offlineReason) {
        userAccessControls[a.uid] = {
          uid: a.uid,
          forceOffline: a.forceOffline,
          reason: a.offlineReason || undefined,
          updatedBy: adminCaller.displayName,
          clientUpdatedAt: a.updatedAtMs,
        };
      }
    }

    for (const [uid, p] of Object.entries(profiles)) {
      if (!usersMap.has(uid)) {
        const isRevoked = isRevokedAdminIdentity(p);
        usersMap.set(uid, {
          uid,
          displayName: p.displayName,
          username: isRevoked && p.username === 'owner' ? 'chandra_thapa' : p.username,
          provider: 'google',
          createdAtMs: p.updatedAtMs || Date.now(),
        });
      }
      if (!isRevokedAdminIdentity(p) && isRealOwnerUid(uid)) {
        verifiedBadgesByUid[uid] = {
          uid,
          label: 'Verified Owner',
          grantedByUid: uid,
          clientCreatedAt: p.updatedAtMs || Date.now(),
        };
      }
      if (!abuseWalletsByUid[uid] && (paidWallets[uid] || guestAbuseWalletMap.has(uid) || loadPersistedGuestWalletsMap()[uid])) {
        const gw = guestAbuseWalletMap.get(uid) || loadPersistedGuestWalletsMap()[uid];
        const pw = paidWallets[uid];
        abuseWalletsByUid[uid] = {
          uid,
          tokensBalance: (gw?.tokensBalance ?? 0) + (pw?.tokensBalance ?? 0),
          tokensUsed: (gw?.tokensUsed ?? 0) + (pw?.tokensUsed ?? 0),
          pointsBalance: gw?.pointsBalance ?? 0,
          claimedEventIds: gw?.claimedEventIds ?? [],
        };
      }
    }

    const users = Array.from(usersMap.values()).sort((a, b) => b.createdAtMs - a.createdAtMs);
    const hasFull = hasFullAdminPrivileges(adminCaller);
    const gifts = hasFull
      ? Object.values(giftsMap).sort((a, b) => b.clientCreatedAt - a.clientCreatedAt)
      : [];
    const mediaTokens = hasFull
      ? Object.values(mediaMap).sort(
          (a, b) => (b.clientCreatedAt || 0) - (a.clientCreatedAt || 0)
        )
      : [];

    res.json({
      users,
      apps: [],
      threads: [],
      tasks: [],
      announcements: loadServerAnnouncementsList(),
      gifts,
      mediaTokens,
      redeemCodes: hasFull ? redeemCodes : [],
      verifiedBadgesByUid,
      sentMails,
      userLimits: Object.values(limitsStore.userLimitsByUid).sort(
        (a, b) => b.clientUpdatedAt - a.clientUpdatedAt
      ),
      userAccessControls,
      abuseWalletsByUid,
      todayUsageByUid: {},
      totalTasks: 0,
      completedTasks: 0,
    });
  });

  app.post('/api/admin/workspace-config', async (req: Request, res: Response) => {
    const adminCaller = await verifyAdminCaller(req);
    if (!adminCaller) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const body = (req.body || {}) as {
      maintenanceMode?: unknown;
      allowNewSignups?: unknown;
      announcementBanner?: unknown;
    };
    const prev = loadServerWorkspaceConfig();
    const sender = resolveAdminSenderInfo(adminCaller);
    const nextBanner =
      typeof body.announcementBanner === 'string'
        ? body.announcementBanner.trim().slice(0, 240)
        : '';
    const bannerChanged = nextBanner !== (prev?.announcementBanner ?? '');
    const next: ServerPersistedWorkspaceConfig = {
      ...(prev || { id: 'app' }),
      id: 'app',
      maintenanceMode: Boolean(body.maintenanceMode),
      allowNewSignups: body.allowNewSignups !== false,
      announcementBanner: nextBanner,
      announcementBannerBy: nextBanner
        ? bannerChanged || !prev?.announcementBannerBy
          ? sender.name
          : prev.announcementBannerBy
        : '',
      announcementBannerByVerified: nextBanner
        ? bannerChanged || !prev?.announcementBannerBy
          ? sender.verified
          : prev.announcementBannerByVerified
        : false,
      announcementBannerByBadgeLabel: nextBanner
        ? bannerChanged || !prev?.announcementBannerBy
          ? sender.badgeLabel
          : prev.announcementBannerByBadgeLabel
        : undefined,
      updatedBy: sender.name,
      updatedAt: Date.now(),
    };
    saveServerWorkspaceConfig(next);
    res.json({ ok: true, workspaceConfig: next });
  });

  app.post('/api/admin/abuse-config', async (req: Request, res: Response) => {
    const adminCaller = await verifyAdminCaller(req);
    if (!adminCaller) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const body = (req.body || {}) as {
      enabled?: unknown;
      durationMinutes?: unknown;
      note?: unknown;
    };
    const enabled = Boolean(body.enabled);
    const now = Math.round(Date.now());
    const launchAtMs = enabled ? now + 5000 : 0;
    const mins = Math.max(0, Math.round(Number(body.durationMinutes ?? 60)));
    const untilMs = enabled && mins > 0 ? Math.round(launchAtMs + mins * 60 * 1000) : 0;
    const eventId = enabled ? `abuse-${launchAtMs.toString(36)}` : '';
    const note = typeof body.note === 'string' ? body.note.trim().slice(0, 160) : '';

    const prev = loadServerWorkspaceConfig();
    const sender = resolveAdminSenderInfo(adminCaller);
    const next: ServerPersistedWorkspaceConfig = {
      id: 'app',
      maintenanceMode: prev?.maintenanceMode ?? false,
      allowNewSignups: prev?.allowNewSignups ?? true,
      announcementBanner: prev?.announcementBanner ?? '',
      announcementBannerBy: prev?.announcementBannerBy,
      announcementBannerByVerified: prev?.announcementBannerByVerified,
      announcementBannerByBadgeLabel: prev?.announcementBannerByBadgeLabel,
      chatAnnouncementId: prev?.chatAnnouncementId,
      chatAnnouncementText: prev?.chatAnnouncementText,
      chatAnnouncementAt: prev?.chatAnnouncementAt,
      chatAnnouncementBy: prev?.chatAnnouncementBy,
      chatAnnouncementByVerified: prev?.chatAnnouncementByVerified,
      chatAnnouncementByBadgeLabel: prev?.chatAnnouncementByBadgeLabel,
      adminAbuseEnabled: enabled,
      adminAbuseEventId: eventId,
      adminAbuseStartedAtMs: launchAtMs,
      adminAbuseUntilMs: untilMs,
      adminAbuseNote: note,
      updatedBy: sender.name,
      updatedAt: now,
    };
    saveServerWorkspaceConfig(next);
    res.json({ ok: true, workspaceConfig: next });
  });

  app.post('/api/admin/announcements', async (req: Request, res: Response) => {
    const adminCaller = await verifyAdminCaller(req);
    if (!adminCaller) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const body = (req.body || {}) as { message?: unknown };
    const cleanMessage = typeof body.message === 'string' ? body.message.trim().slice(0, 2000) : '';
    if (!cleanMessage) {
      res.status(400).json({ error: 'Write an announcement message before sending.' });
      return;
    }
    const now = Date.now();
    const id = `ann-${now}-${crypto.randomBytes(3).toString('hex')}`;
    const sender = resolveAdminSenderInfo(adminCaller);
    const ann: ServerAdminAnnouncementRecord = {
      id,
      message: cleanMessage,
      sentBy: sender.name,
      sentByVerified: sender.verified,
      ...(sender.badgeLabel ? { sentByBadgeLabel: sender.badgeLabel } : {}),
      clientCreatedAt: now,
    };
    const all = loadServerAnnouncementsList();
    saveServerAnnouncementsList([ann, ...all]);
    const prev = loadServerWorkspaceConfig();
    const nextCfg: ServerPersistedWorkspaceConfig = {
      id: 'app',
      maintenanceMode: prev?.maintenanceMode ?? false,
      allowNewSignups: prev?.allowNewSignups ?? true,
      announcementBanner: prev?.announcementBanner ?? '',
      announcementBannerBy: prev?.announcementBannerBy,
      announcementBannerByVerified: prev?.announcementBannerByVerified,
      announcementBannerByBadgeLabel: prev?.announcementBannerByBadgeLabel,
      adminAbuseEnabled: prev?.adminAbuseEnabled,
      adminAbuseEventId: prev?.adminAbuseEventId,
      adminAbuseStartedAtMs: prev?.adminAbuseStartedAtMs,
      adminAbuseUntilMs: prev?.adminAbuseUntilMs,
      adminAbuseNote: prev?.adminAbuseNote,
      chatAnnouncementId: id,
      chatAnnouncementText: cleanMessage,
      chatAnnouncementAt: now,
      chatAnnouncementBy: sender.name,
      chatAnnouncementByVerified: sender.verified,
      ...(sender.badgeLabel ? { chatAnnouncementByBadgeLabel: sender.badgeLabel } : {}),
      updatedBy: sender.name,
      updatedAt: now,
    };
    saveServerWorkspaceConfig(nextCfg);
    res.status(201).json({ announcement: ann });
  });

  app.post('/api/admin/announcements/clear', async (req: Request, res: Response) => {
    const adminCaller = await verifyAdminCaller(req);
    if (!adminCaller) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const prev = loadServerWorkspaceConfig();
    if (prev) {
      const sender = resolveAdminSenderInfo(adminCaller);
      saveServerWorkspaceConfig({
        ...prev,
        chatAnnouncementText: '',
        chatAnnouncementBy: '',
        chatAnnouncementByVerified: false,
        chatAnnouncementByBadgeLabel: undefined,
        updatedBy: sender.name,
        updatedAt: Date.now(),
      });
    }
    res.json({ ok: true });
  });

  app.delete('/api/admin/announcements/:id', async (req: Request, res: Response) => {
    const adminCaller = await verifyAdminCaller(req);
    if (!adminCaller) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const id = String(req.params.id || '').trim();
    const next = loadServerAnnouncementsList().filter((a) => a.id !== id);
    saveServerAnnouncementsList(next);
    res.json({ ok: true });
  });

  app.post('/api/admin/gifts', async (req: Request, res: Response) => {
    const adminCaller = await verifyAdminCaller(req);
    if (!hasFullAdminPrivileges(adminCaller)) {
      res.status(403).json({ error: 'Unlock all Admin Panel features to gift Admin Panel access.' });
      return;
    }
    const body = (req.body || {}) as { identifier?: unknown; note?: unknown };
    const raw = typeof body.identifier === 'string' ? body.identifier.trim() : '';
    if (!raw) {
      res.status(400).json({ error: 'Enter a @username or User ID to gift Admin Panel access.' });
      return;
    }
    const cleanHandle = raw.replace(/^@+/, '').toLowerCase();
    const accounts = loadLocalAccounts();
    const profiles = loadPublicProfilesMap();

    let targetUid = '';
    let recipientName = 'User';
    let recipientUsername: string | undefined;

    const matchedLocal = accounts.find(
      (a) => a.uid === raw || a.username.toLowerCase() === cleanHandle
    );
    if (matchedLocal) {
      targetUid = matchedLocal.uid;
      recipientName = matchedLocal.displayName;
      recipientUsername = matchedLocal.username;
    } else {
      const matchedProf = Object.values(profiles).find(
        (p) => p.uid === raw || (p.username && p.username.toLowerCase() === cleanHandle)
      );
      if (matchedProf) {
        targetUid = matchedProf.uid;
        recipientName = matchedProf.displayName;
        recipientUsername = matchedProf.username;
      }
    }

    if (!targetUid) {
      res.status(404).json({ error: 'No registered user found for that @username or User ID.' });
      return;
    }
    if (
      isRevokedAdminIdentity({
        uid: targetUid,
        displayName: recipientName,
        username: recipientUsername,
      })
    ) {
      res.status(403).json({ error: 'Chandra Thapa has been revoked from Admin Panel access.' });
      return;
    }
    if (targetUid === adminCaller!.uid) {
      res.status(400).json({ error: 'You already have Admin Panel access.' });
      return;
    }
    const targetLocalAcc = accounts.find((a) => a.uid === targetUid);
    if ((targetLocalAcc && isLocalOwnerAccount(targetLocalAcc)) || isRealOwnerUid(targetUid)) {
      res.status(400).json({ error: `${recipientName} is already a real workspace owner.` });
      return;
    }

    const gifts = loadAdminGiftsMap();
    if (gifts[targetUid]) {
      res.status(409).json({ error: `${recipientName} already has gifted Admin Panel access.` });
      return;
    }

    const now = Date.now();
    const cleanNote = typeof body.note === 'string' ? body.note.trim().slice(0, 160) : '';
    const gift: ServerAdminGiftRecord = {
      recipientUid: targetUid,
      recipientName,
      ...(recipientUsername ? { recipientUsername } : {}),
      giftedBy: OWNER_DISPLAY_NAME,
      canGift: false,
      ...(cleanNote ? { note: cleanNote } : {}),
      clientCreatedAt: now,
    };
    gifts[targetUid] = gift;
    saveAdminGiftsMap(gifts);
    res.status(201).json({ gift });
  });

  app.delete('/api/admin/gifts/:uid', async (req: Request, res: Response) => {
    const adminCaller = await verifyAdminCaller(req);
    if (!adminCaller?.isOwner) {
      res.status(403).json({
        error: 'Only Quora (Owner) can remove gifted Admin Panel access.',
      });
      return;
    }
    const targetUid = String(req.params.uid || '').trim();
    const targetAcc = loadLocalAccounts().find((a) => a.uid === targetUid);
    if ((targetAcc && isLocalOwnerAccount(targetAcc)) || isRealOwnerUid(targetUid)) {
      res.status(403).json({ error: 'Cannot revoke a real workspace owner.' });
      return;
    }
    const gifts = loadAdminGiftsMap();
    delete gifts[targetUid];
    saveAdminGiftsMap(gifts);
    if (!getActiveAdminPass(targetUid)) {
      const unlocks = loadAdminFeatureUnlocksMap();
      if (unlocks[targetUid]) {
        delete unlocks[targetUid];
        saveAdminFeatureUnlocksMap(unlocks);
      }
    }
    res.json({ ok: true });
  });

  // Exact 12-hour chat usage window endpoints (server-authoritative clock)
  const resolveChatWindowIdentity = async (
    req: Request
  ): Promise<{ actorKey: string; authenticated: boolean; uid: string | null }> => {
    const localCaller = verifyLocalSparkBearerToken(req);
    if (localCaller?.record?.uid) {
      return {
        actorKey: `uid:${localCaller.record.uid}`,
        authenticated: true,
        uid: localCaller.record.uid,
      };
    }
    const fbCaller = await verifyFirebaseBearerToken(req);
    if (fbCaller?.uid) {
      return {
        actorKey: `uid:${fbCaller.uid}`,
        authenticated: true,
        uid: fbCaller.uid,
      };
    }
    const rawGuest =
      (typeof req.headers['x-spark-session-id'] === 'string'
        ? req.headers['x-spark-session-id']
        : '') || '';
    const cleanGuest = rawGuest.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
    if (cleanGuest) {
      return { actorKey: `guest:${cleanGuest}`, authenticated: false, uid: null };
    }
    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'anon')
      .split(',')[0]
      .trim()
      .replace(/[^a-zA-Z0-9_.:-]/g, '')
      .slice(0, 64);
    return { actorKey: `guest:${ip || 'anon'}`, authenticated: false, uid: null };
  };

  const resolveChatWindowActorKey = async (req: Request): Promise<string> =>
    (await resolveChatWindowIdentity(req)).actorKey;

  const loadChatBonusLimitsMap = (): Record<string, ServerChatBonusLimitRecord> =>
    readJsonObjectSafe<Record<string, ServerChatBonusLimitRecord>>(
      SERVER_CHAT_BONUS_LIMITS_FILE,
      SERVER_CHAT_BONUS_LIMITS_BACKUP_FILE,
      {}
    );

  const saveChatBonusLimitsMap = (map: Record<string, ServerChatBonusLimitRecord>): void => {
    writeJsonWithVaultBackup(
      SERVER_CHAT_BONUS_LIMITS_FILE,
      SERVER_CHAT_BONUS_LIMITS_BACKUP_FILE,
      map
    );
  };

  const getChatBonusLimitForActor = (actorKey: string): number => {
    const map = loadChatBonusLimitsMap();
    const rec =
      map[actorKey] ||
      (actorKey.startsWith('uid:') ? map[actorKey.slice(4)] : undefined);
    if (!rec || !Number.isFinite(rec.bonusChats)) return 0;
    return Math.max(0, Math.round(rec.bonusChats));
  };

  app.get('/api/usage/chat-window', async (req: Request, res: Response) => {
    const now = Date.now();
    const identity = await resolveChatWindowIdentity(req);
    const entry = getActiveChatWindowForActor(identity.actorKey, now);
    const bonusChatLimit = getChatBonusLimitForActor(identity.actorKey);
    res.json({
      chatsUsed: entry.chatsUsed,
      bonusChatLimit,
      authenticated: identity.authenticated,
      windowStartedAtMs: entry.windowStartedAtMs,
      resetAtMs: entry.resetAtMs,
      remainingMs: entry.resetAtMs > now ? entry.resetAtMs - now : 0,
      resetIntervalMs: CHAT_RESET_INTERVAL_MS,
      serverNowMs: now,
    });
  });

  app.post('/api/usage/chat-window/consume', async (req: Request, res: Response) => {
    const now = Date.now();
    const identity = await resolveChatWindowIdentity(req);
    const actorKey = identity.actorKey;
    const map = loadChatWindowsMap();
    const existing = map[actorKey];
    const expired =
      !existing ||
      !Number.isFinite(existing.resetAtMs) ||
      existing.resetAtMs <= 0 ||
      now >= existing.resetAtMs;

    const nextWindow: ServerChatWindowRecord = expired
      ? {
          chatsUsed: 1,
          windowStartedAtMs: now,
          resetAtMs: now + CHAT_RESET_INTERVAL_MS,
          updatedAtMs: now,
        }
      : {
          chatsUsed: Math.min(100000, Math.max(0, Math.round(existing.chatsUsed || 0)) + 1),
          windowStartedAtMs: existing.windowStartedAtMs || now,
          resetAtMs: existing.resetAtMs,
          updatedAtMs: now,
        };

    map[actorKey] = nextWindow;
    saveChatWindowsMap(map);
    const bonusChatLimit = getChatBonusLimitForActor(actorKey);

    res.json({
      chatsUsed: nextWindow.chatsUsed,
      bonusChatLimit,
      authenticated: identity.authenticated,
      windowStartedAtMs: nextWindow.windowStartedAtMs,
      resetAtMs: nextWindow.resetAtMs,
      remainingMs: Math.max(0, nextWindow.resetAtMs - now),
      resetIntervalMs: CHAT_RESET_INTERVAL_MS,
      serverNowMs: now,
    });
  });

  app.post('/api/usage/chat-limit/buy', async (req: Request, res: Response) => {
    const caller = await requireOnlineUser(req, res);
    if (caller === 'offline') return;

    const body = (req.body || {}) as { packId?: unknown };
    const packId = typeof body.packId === 'string' ? body.packId.trim() : '';
    const pack = SERVER_CHAT_LIMIT_PACKS[packId];
    if (!pack) {
      res.status(400).json({ error: 'Invalid chat limit pack selected.' });
      return;
    }

    const isOwner = Boolean(caller?.isVerifiedOwner);
    const walletKey = caller?.uid ? caller.uid : getGuestSessionKey(req);
    const chatActorKey = caller?.uid
      ? `uid:${caller.uid}`
      : await resolveChatWindowActorKey(req);
    const price = isOwner ? 0 : pack.tokenCost;
    let updatedTokensBalance: number | undefined;

    if (price > 0) {
      const paidBal = getPaidTokenBalance(walletKey);
      if (caller?.uid && !caller.isLocalAccount) {
        const fbWallet = await fetchAbuseWalletFromFirestore(caller.uid, caller.idToken);
        const alreadyDebited = getFirestoreTokensDebited(walletKey);
        const netFbTokens = Math.max(0, (fbWallet?.tokensBalance ?? 0) - alreadyDebited);
        const totalAvailable = netFbTokens + paidBal;
        if (totalAvailable < price) {
          res.status(400).json({
            error: `Need ${price.toLocaleString()} tokens for ${pack.label} (you have ${totalAvailable.toLocaleString()} tokens).`,
          });
          return;
        }
        const fromPaid = Math.min(paidBal, price);
        const fromFirestore = price - fromPaid;
        if (fromPaid > 0) deductPaidTokens(walletKey, fromPaid);
        if (fromFirestore > 0) addFirestoreTokensDebit(walletKey, fromFirestore);
      } else {
        const localWallet = getGuestOrLocalWallet(walletKey);
        const totalAvailable = localWallet.tokensBalance + paidBal;
        if (totalAvailable < price) {
          res.status(400).json({
            error: `Need ${price.toLocaleString()} tokens for ${pack.label} (you have ${totalAvailable.toLocaleString()} tokens).`,
          });
          return;
        }
        const fromLocal = Math.min(localWallet.tokensBalance, price);
        const fromPaid = price - fromLocal;
        if (fromLocal > 0) {
          const nextLocal: GuestOrLocalWalletState = {
            ...localWallet,
            tokensBalance: localWallet.tokensBalance - fromLocal,
            tokensUsed: localWallet.tokensUsed + fromLocal,
          };
          saveGuestOrLocalWallet(walletKey, nextLocal);
          updatedTokensBalance = nextLocal.tokensBalance;
        } else {
          updatedTokensBalance = localWallet.tokensBalance;
        }
        if (fromPaid > 0) deductPaidTokens(walletKey, fromPaid);
      }
    } else if (!caller?.uid || caller.isLocalAccount) {
      updatedTokensBalance = getGuestOrLocalWallet(walletKey).tokensBalance;
    }

    const now = Date.now();
    const bonusMap = loadChatBonusLimitsMap();
    const prevRec = bonusMap[chatActorKey];
    const nextBonus = Math.min(
      1_000_000,
      Math.max(0, Math.round(prevRec?.bonusChats || 0)) + pack.chatsAdded
    );
    bonusMap[chatActorKey] = {
      bonusChats: nextBonus,
      purchasesCount: (prevRec?.purchasesCount || 0) + 1,
      updatedAtMs: now,
    };
    saveChatBonusLimitsMap(bonusMap);
    const activeWindow = getActiveChatWindowForActor(chatActorKey, now);

    res.json({
      ok: true,
      packId: pack.id,
      chatsAdded: pack.chatsAdded,
      bonusChatLimit: nextBonus,
      chatsUsed: activeWindow.chatsUsed,
      windowStartedAtMs: activeWindow.windowStartedAtMs,
      resetAtMs: activeWindow.resetAtMs,
      serverNowMs: now,
      tokensSpent: price,
      ...(typeof updatedTokensBalance === 'number'
        ? { tokensBalance: updatedTokensBalance }
        : {}),
      paidTokensBalance: getPaidTokenBalance(walletKey),
      debitedFirestoreTokens: getFirestoreTokensDebited(walletKey),
    });
  });

  app.post('/api/admin/usage/reset', async (req: Request, res: Response) => {
    const adminCaller = await verifyAdminCaller(req);
    if (!adminCaller) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const body = (req.body || {}) as { uid?: unknown };
    const targetUid = typeof body.uid === 'string' && body.uid.trim() ? body.uid.trim() : adminCaller.uid;
    const map = loadChatWindowsMap();
    delete map[`uid:${targetUid}`];
    saveChatWindowsMap(map);
    res.json({ ok: true, uid: targetUid });
  });

  app.post('/api/admin/limits', async (req: Request, res: Response) => {
    const adminCaller = await verifyAdminCaller(req);
    if (!adminCaller) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const body = (req.body || {}) as {
      scope?: unknown;
      targetIdentifier?: unknown;
      unlimited?: unknown;
      photoDailyLimit?: unknown;
      videoDailyLimit?: unknown;
      chatDailyLimit?: unknown;
      note?: unknown;
    };
    const scope = typeof body.scope === 'string' ? body.scope : '';
    const clampLim = (v: unknown, fallback: number) => {
      const n = Number(v);
      if (!Number.isFinite(n)) return fallback;
      return Math.max(-1, Math.min(10000, Math.round(n)));
    };
    const store = loadUsageLimitsStore();
    const now = Date.now();

    if (scope === 'owner') {
      if (!adminCaller.isOwner) {
        res.status(403).json({ error: 'Only Quora (Owner) can edit owner limits.' });
        return;
      }
      store.ownerLimits = {
        id: 'owner',
        unlimited: body.unlimited !== false,
        photoDailyLimit: clampLim(body.photoDailyLimit, -1),
        videoDailyLimit: clampLim(body.videoDailyLimit, -1),
        chatDailyLimit: clampLim(body.chatDailyLimit, -1),
        updatedBy: adminCaller.displayName,
        updatedAt: now,
      };
      saveUsageLimitsStore(store);
      res.json({ ok: true, ownerLimits: store.ownerLimits });
      return;
    }

    if (scope === 'defaults') {
      store.defaultLimits = {
        id: 'defaults',
        photoDailyLimit: clampLim(body.photoDailyLimit, 10),
        videoDailyLimit: clampLim(body.videoDailyLimit, 3),
        chatDailyLimit: clampLim(body.chatDailyLimit, 100),
        updatedBy: adminCaller.displayName,
        updatedAt: now,
      };
      saveUsageLimitsStore(store);
      res.json({ ok: true, defaultLimits: store.defaultLimits });
      return;
    }

    if (scope === 'user') {
      const raw = typeof body.targetIdentifier === 'string' ? body.targetIdentifier.trim() : '';
      const cleanHandle = raw.replace(/^@+/, '').toLowerCase();
      const accounts = loadLocalAccounts();
      const profiles = loadPublicProfilesMap();
      const targetUid =
        accounts.find((a) => a.uid === raw || a.username.toLowerCase() === cleanHandle)?.uid ||
        Object.values(profiles).find(
          (p) => p.uid === raw || (p.username && p.username.toLowerCase() === cleanHandle)
        )?.uid ||
        '';
      if (!targetUid) {
        res.status(404).json({ error: 'No registered user found for that @username or User ID.' });
        return;
      }
      const existingCustom = store.userLimitsByUid[targetUid];
      const nextUnlimited = Boolean(body.unlimited);
      const nextPhoto = clampLim(body.photoDailyLimit, 10);
      const nextVideo = clampLim(body.videoDailyLimit, 3);
      const nextChat = clampLim(body.chatDailyLimit, 100);
      if (existingCustom && !adminCaller.isOwner) {
        const lowersExisting =
          (existingCustom.unlimited && !nextUnlimited) ||
          (existingCustom.photoDailyLimit === -1 && nextPhoto !== -1) ||
          (existingCustom.videoDailyLimit === -1 && nextVideo !== -1) ||
          (existingCustom.chatDailyLimit === -1 && nextChat !== -1) ||
          (existingCustom.photoDailyLimit >= 0 && nextPhoto >= 0 && nextPhoto < existingCustom.photoDailyLimit) ||
          (existingCustom.videoDailyLimit >= 0 && nextVideo >= 0 && nextVideo < existingCustom.videoDailyLimit) ||
          (existingCustom.chatDailyLimit >= 0 && nextChat >= 0 && nextChat < existingCustom.chatDailyLimit);
        if (lowersExisting) {
          res.status(403).json({
            error: 'Only Quora (Owner) can reduce or remove gifted custom limits.',
          });
          return;
        }
      }
      const entry = {
        uid: targetUid,
        unlimited: nextUnlimited,
        photoDailyLimit: nextPhoto,
        videoDailyLimit: nextVideo,
        chatDailyLimit: nextChat,
        ...(typeof body.note === 'string' && body.note.trim()
          ? { note: body.note.trim().slice(0, 160) }
          : {}),
        updatedBy: adminCaller.displayName,
        clientUpdatedAt: now,
      };
      store.userLimitsByUid[targetUid] = entry;
      saveUsageLimitsStore(store);
      res.json({ ok: true, userLimit: entry });
      return;
    }

    res.status(400).json({ error: 'Invalid limit scope.' });
  });

  app.delete('/api/admin/limits/:uid', async (req: Request, res: Response) => {
    const adminCaller = await verifyAdminCaller(req);
    if (!adminCaller?.isOwner) {
      res.status(403).json({
        error: 'Only Quora (Owner) can remove gifted custom limits.',
      });
      return;
    }
    const targetUid = String(req.params.uid || '').trim();
    const store = loadUsageLimitsStore();
    delete store.userLimitsByUid[targetUid];
    saveUsageLimitsStore(store);
    res.json({ ok: true });
  });

  app.post('/api/admin/media-tokens', async (req: Request, res: Response) => {
    const adminCaller = await verifyAdminCaller(req);
    if (!hasFullAdminPrivileges(adminCaller)) {
      res.status(403).json({ error: 'Full Admin Panel access required.' });
      return;
    }
    const body = (req.body || {}) as {
      code?: unknown;
      label?: unknown;
      targetIdentifier?: unknown;
      photoAllowance?: unknown;
      videoAllowance?: unknown;
      maxRedemptions?: unknown;
      expiresAtMs?: unknown;
      note?: unknown;
    };
    const tokenId =
      typeof body.code === 'string' && body.code.trim()
        ? body.code.trim().toUpperCase().replace(/\s+/g, '-').slice(0, 40)
        : `SPK-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    if (!/^[A-Z0-9_-]{4,40}$/.test(tokenId)) {
      res.status(400).json({ error: 'Invalid token code format.' });
      return;
    }
    const map = loadServerMediaTokensMap();
    if (map[tokenId]) {
      res.status(409).json({ error: `Token code "${tokenId}" already exists.` });
      return;
    }
    const rawTarget = typeof body.targetIdentifier === 'string' ? body.targetIdentifier.trim() : '';
    let assignedUid = '';
    let assignedUsername: string | undefined;
    if (rawTarget) {
      const cleanHandle = rawTarget.replace(/^@+/, '').toLowerCase();
      const acc = loadLocalAccounts().find(
        (a) => a.uid === rawTarget || a.username.toLowerCase() === cleanHandle
      );
      const prof = Object.values(loadPublicProfilesMap()).find(
        (p) => p.uid === rawTarget || (p.username && p.username.toLowerCase() === cleanHandle)
      );
      assignedUid = acc?.uid || prof?.uid || '';
      assignedUsername = acc?.username || prof?.username;
      if (!assignedUid) {
        res.status(404).json({ error: 'No registered user matched that @username or User ID.' });
        return;
      }
    }
    const now = Date.now();
    const record = {
      id: tokenId,
      label:
        typeof body.label === 'string' && body.label.trim()
          ? body.label.trim().slice(0, 80)
          : 'AI Media Access Pass',
      active: true,
      assignedUid,
      ...(assignedUsername ? { assignedUsername } : {}),
      photoAllowance: Math.max(-1, Math.min(10000, Math.round(Number(body.photoAllowance ?? 0)))),
      videoAllowance: Math.max(-1, Math.min(10000, Math.round(Number(body.videoAllowance ?? 0)))),
      photosUsed: 0,
      videosUsed: 0,
      maxRedemptions: assignedUid
        ? 1
        : Math.max(1, Math.min(50, Math.round(Number(body.maxRedemptions ?? 1)))),
      redemptionsCount: 0,
      redeemedByUids: [],
      // Given/issued tokens never expire by time; they remain active until used or removed by an owner.
      expiresAtMs: 0,
      ...(typeof body.note === 'string' && body.note.trim()
        ? { note: body.note.trim().slice(0, 160) }
        : {}),
      createdBy: OWNER_DISPLAY_NAME,
      clientCreatedAt: now,
      clientUpdatedAt: now,
    };
    map[tokenId] = record;
    saveServerMediaTokensMap(map);
    res.status(201).json({ token: record });
  });

  app.patch('/api/admin/media-tokens/:id', async (req: Request, res: Response) => {
    const adminCaller = await verifyAdminCaller(req);
    if (!adminCaller?.isOwner) {
      res.status(403).json({
        error: 'Only Quora (Owner) can modify or disable gifted media tokens.',
      });
      return;
    }
    const tokenId = String(req.params.id || '').trim().toUpperCase();
    const map = loadServerMediaTokensMap();
    const cur = map[tokenId];
    if (!cur) {
      res.status(404).json({ error: 'Token no longer exists.' });
      return;
    }
    const updates = (req.body || {}) as Record<string, unknown>;
    const updated = {
      ...cur,
      ...(typeof updates.label === 'string' ? { label: updates.label.trim().slice(0, 80) || cur.label } : {}),
      ...(typeof updates.active === 'boolean' ? { active: updates.active } : {}),
      ...(typeof updates.photoAllowance === 'number'
        ? { photoAllowance: Math.max(-1, Math.min(10000, Math.round(updates.photoAllowance))) }
        : {}),
      ...(typeof updates.videoAllowance === 'number'
        ? { videoAllowance: Math.max(-1, Math.min(10000, Math.round(updates.videoAllowance))) }
        : {}),
      ...(typeof updates.photosUsed === 'number'
        ? { photosUsed: Math.max(0, Math.round(updates.photosUsed)) }
        : {}),
      ...(typeof updates.videosUsed === 'number'
        ? { videosUsed: Math.max(0, Math.round(updates.videosUsed)) }
        : {}),
      ...(typeof updates.maxRedemptions === 'number'
        ? { maxRedemptions: Math.max(1, Math.min(50, Math.round(updates.maxRedemptions))) }
        : {}),
      clientUpdatedAt: Date.now(),
    };
    map[tokenId] = updated;
    saveServerMediaTokensMap(map);
    res.json({ token: updated });
  });

  app.delete('/api/admin/media-tokens/:id', async (req: Request, res: Response) => {
    const adminCaller = await verifyAdminCaller(req);
    if (!adminCaller?.isOwner) {
      res.status(403).json({
        error: 'Only Quora (Owner) can remove gifted media tokens.',
      });
      return;
    }
    const tokenId = String(req.params.id || '').trim().toUpperCase();
    const map = loadServerMediaTokensMap();
    delete map[tokenId];
    saveServerMediaTokensMap(map);
    res.json({ ok: true });
  });

  app.get('/api/admin/local-users', async (req: Request, res: Response) => {
    const caller = await verifyAdminCaller(req);
    if (!hasFullAdminPrivileges(caller)) {
      res.status(403).json({ error: 'Full Admin Panel access required.' });
      return;
    }
    const accounts = loadLocalAccounts();
    const accessMap = loadServerUserAccessMap();
    const paidWallets = loadPaidWalletsMap();
    res.json({
      users: accounts.map((a) => {
        const memWallet = guestAbuseWalletMap.get(a.uid);
        const paid = paidWallets[a.uid];
        return {
          uid: a.uid,
          displayName: a.displayName,
          username: a.username,
          provider: 'password',
          createdAtMs: a.createdAtMs,
          verifiedBadge: a.verifiedBadge || null,
          tokensBalance: (memWallet?.tokensBalance ?? a.tokensBalance ?? 0) + (paid?.tokensBalance ?? 0),
          pointsBalance: memWallet?.pointsBalance ?? a.pointsBalance ?? 0,
        };
      }),
      userAccess: [
        ...accounts
          .filter((a) => a.forceOffline || a.offlineReason)
          .map((a) => ({
            uid: a.uid,
            forceOffline: a.forceOffline,
            reason: a.offlineReason || undefined,
            updatedBy: caller.displayName,
            clientUpdatedAt: a.updatedAtMs,
          })),
        ...Object.values(accessMap),
      ],
    });
  });

  app.post('/api/admin/local-user-wallet', async (req: Request, res: Response) => {
    const caller = await verifyAdminCaller(req);
    if (!hasFullAdminPrivileges(caller)) {
      res.status(403).json({ error: 'Full Admin Panel access required.' });
      return;
    }
    const body = (req.body || {}) as {
      uid?: unknown;
      addTokens?: unknown;
      addPoints?: unknown;
    };
    const uid = typeof body.uid === 'string' ? body.uid.trim() : '';
    const rawTokens = Math.round(Number(body.addTokens) || 0);
    const rawPoints = Math.round(Number(body.addPoints) || 0);
    const addTokens = Number.isFinite(rawTokens)
      ? Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, rawTokens))
      : 0;
    const addPoints = Number.isFinite(rawPoints)
      ? Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, rawPoints))
      : 0;

    if (!uid || (addTokens === 0 && addPoints === 0)) {
      res.status(400).json({ error: 'Valid user ID and non-zero grant amount required.' });
      return;
    }

    const prev = getGuestOrLocalWallet(uid);
    if (!uid.startsWith('local_')) {
      const nextPoints = Math.min(Number.MAX_SAFE_INTEGER, prev.pointsBalance + addPoints);
      if (addPoints > 0) {
        saveGuestOrLocalWallet(uid, {
          ...prev,
          pointsBalance: nextPoints,
        });
      }
      const nextPaidBalance =
        addTokens > 0 ? addPaidTokens(uid, addTokens, false) : getPaidTokenBalance(uid);
      res.json({
        wallet: {
          uid,
          tokensBalance: Math.min(Number.MAX_SAFE_INTEGER, prev.tokensBalance + nextPaidBalance),
          tokensUsed: prev.tokensUsed,
          pointsBalance: nextPoints,
          claimedEventIds: prev.claimedEventIds,
        },
      });
      return;
    }

    const next: GuestOrLocalWalletState = {
      tokensBalance: Math.min(Number.MAX_SAFE_INTEGER, prev.tokensBalance + addTokens),
      tokensUsed: prev.tokensUsed,
      pointsBalance: Math.min(Number.MAX_SAFE_INTEGER, prev.pointsBalance + addPoints),
      claimedEventIds: prev.claimedEventIds,
    };
    saveGuestOrLocalWallet(uid, next);

    res.json({
      wallet: {
        uid,
        tokensBalance: next.tokensBalance,
        tokensUsed: next.tokensUsed,
        pointsBalance: next.pointsBalance,
        claimedEventIds: next.claimedEventIds,
      },
    });
  });

  app.post('/api/admin/local-user-access', async (req: Request, res: Response) => {
    const caller = await verifyAdminCaller(req);
    if (!hasFullAdminPrivileges(caller)) {
      res.status(403).json({ error: 'Full Admin Panel access required.' });
      return;
    }
    const body = (req.body || {}) as {
      uid?: unknown;
      forceOffline?: unknown;
      reason?: unknown;
    };
    const uid = typeof body.uid === 'string' ? body.uid.trim() : '';
    const forceOffline = Boolean(body.forceOffline);
    const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 200) : '';
    if (!uid) {
      res.status(400).json({ error: 'Target user ID required.' });
      return;
    }

    if (isRealOwnerUid(uid)) {
      res.status(400).json({ error: 'Cannot set a real workspace owner offline.' });
      return;
    }
    const now = Date.now();
    const accounts = loadLocalAccounts();
    const idx = accounts.findIndex((a) => a.uid === uid);
    if (idx >= 0) {
      if (isLocalOwnerAccount(accounts[idx])) {
        res.status(400).json({ error: 'Cannot set a real workspace owner offline.' });
        return;
      }
      accounts[idx] = {
        ...accounts[idx],
        forceOffline,
        offlineReason: forceOffline ? reason : '',
        updatedAtMs: now,
      };
      saveLocalAccounts(accounts);
    }

    const accessMap = loadServerUserAccessMap();
    const accessEntry: ServerUserAccessRecord = {
      uid,
      forceOffline,
      reason: forceOffline && reason ? reason : undefined,
      updatedBy: caller.displayName,
      clientUpdatedAt: now,
    };
    accessMap[uid] = accessEntry;
    saveServerUserAccessMap(accessMap);

    res.json({ access: accessEntry });
  });

  async function hasServerAdminAccess(
    caller: VerifiedFirebaseCaller | null
  ): Promise<boolean> {
    if (!caller) return false;
    if (caller.isVerifiedOwner) return true;
    if (
      isRevokedAdminIdentity({
        uid: caller.uid,
        email: caller.email,
        displayName: caller.displayName,
      })
    ) {
      return false;
    }
    const gifts = loadAdminGiftsMap();
    if (gifts[caller.uid]) return true;
    try {
      const resp = await fetch(
        `${firestoreRestBase}/adminGifts/${encodeURIComponent(caller.uid)}`,
        {
          headers: { Authorization: `Bearer ${caller.idToken}` },
        }
      );
      return resp.ok;
    } catch {
      return false;
    }
  }

  interface ServerRedeemCodeRecord {
    id: string;
    hintId: string;
    label: string;
    hint: string;
    active: boolean;
    tokenReward: number;
    pointsReward: number;
    maxClaims: number;
    expiresAtMs: number;
    claimedByKeys: string[];
    updatedAtMs: number;
  }

  const REDEEM_CODES_FILE = resolveSafeVaultPath(
    'spark-redeem-codes.json',
    'spark-redeem-codes.json'
  );

  function loadServerRedeemCodes(): ServerRedeemCodeRecord[] {
    try {
      if (!fs.existsSync(REDEEM_CODES_FILE)) return [];
      const raw = fs.readFileSync(REDEEM_CODES_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as ServerRedeemCodeRecord[]) : [];
    } catch {
      return [];
    }
  }

  function saveServerRedeemCodes(records: ServerRedeemCodeRecord[]): void {
    const tmpFile = `${REDEEM_CODES_FILE}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(records, null, 2), { mode: 0o600 });
    fs.renameSync(tmpFile, REDEEM_CODES_FILE);
    try {
      fs.chmodSync(REDEEM_CODES_FILE, 0o600);
    } catch {
      // ignore chmod limits
    }
  }

  const redeemGuessRateMap = new Map<string, number[]>();

  function isRedeemGuessRateLimited(key: string): boolean {
    const now = Date.now();
    const recent = (redeemGuessRateMap.get(key) || []).filter((ts) => now - ts < 60000);
    if (recent.length >= 15) {
      redeemGuessRateMap.set(key, recent);
      return true;
    }
    recent.push(now);
    if (redeemGuessRateMap.size > 4000) redeemGuessRateMap.clear();
    redeemGuessRateMap.set(key, recent);
    return false;
  }

  app.post('/api/admin/redeem-codes/sync', async (req: Request, res: Response) => {
    const caller = await verifyAdminCaller(req);
    if (!hasFullAdminPrivileges(caller)) {
      res.status(403).json({ error: 'Full Admin Panel access required.' });
      return;
    }
    const body = (req.body || {}) as {
      codes?: Array<{
        id?: unknown;
        hintId?: unknown;
        label?: unknown;
        hint?: unknown;
        active?: unknown;
        tokenReward?: unknown;
        pointsReward?: unknown;
        maxClaims?: unknown;
        expiresAtMs?: unknown;
      }>;
      deleteId?: unknown;
    };
    const existing = loadServerRedeemCodes();
    const byId = new Map<string, ServerRedeemCodeRecord>();
    for (const item of existing) {
      byId.set(item.id, item);
    }

    if (typeof body.deleteId === 'string') {
      const cleanDel = body.deleteId.trim().toUpperCase();
      byId.delete(cleanDel);
    }

    if (Array.isArray(body.codes)) {
      for (const rawCode of body.codes.slice(0, 200)) {
        const cleanId =
          typeof rawCode.id === 'string' ? rawCode.id.trim().toUpperCase() : '';
        if (!/^[A-Z0-9_-]{3,40}$/.test(cleanId)) continue;
        const prev = byId.get(cleanId);
        byId.set(cleanId, {
          id: cleanId,
          hintId:
            typeof rawCode.hintId === 'string' && rawCode.hintId.trim()
              ? rawCode.hintId.trim().slice(0, 128)
              : prev?.hintId || `hint_${cleanId.length}_${Date.now().toString(36)}`,
          label:
            typeof rawCode.label === 'string' && rawCode.label.trim()
              ? rawCode.label.trim().slice(0, 80)
              : 'Secret Reward Code',
          hint:
            typeof rawCode.hint === 'string' ? rawCode.hint.trim().slice(0, 180) : '',
          active: rawCode.active !== false,
          tokenReward: Math.max(
            0,
            Math.min(
              Number.MAX_SAFE_INTEGER,
              Number.isFinite(Number(rawCode.tokenReward))
                ? Math.round(Number(rawCode.tokenReward))
                : 0
            )
          ),
          pointsReward: Math.max(
            0,
            Math.min(
              Number.MAX_SAFE_INTEGER,
              Number.isFinite(Number(rawCode.pointsReward))
                ? Math.round(Number(rawCode.pointsReward))
                : 0
            )
          ),
          maxClaims: Math.max(1, Math.min(5000, Math.round(Number(rawCode.maxClaims) || 100))),
          expiresAtMs: Math.max(0, Math.round(Number(rawCode.expiresAtMs) || 0)),
          claimedByKeys: prev?.claimedByKeys || [],
          updatedAtMs: Date.now(),
        });
      }
    }

    const updated = Array.from(byId.values());
    saveServerRedeemCodes(updated);
    res.json({ ok: true, count: updated.length });
  });

  app.get('/api/redeem-codes/hints', (_req: Request, res: Response) => {
    const now = Date.now();
    const codes = loadServerRedeemCodes();
    const hints = codes
      .filter(
        (c) =>
          c.active &&
          c.hint.trim().length > 0 &&
          (c.expiresAtMs === 0 || now <= c.expiresAtMs) &&
          c.claimedByKeys.length < c.maxClaims
      )
      .map((c) => ({
        id: c.hintId || `hint_${c.updatedAtMs}`,
        label: c.label,
        hint: c.hint,
        tokenReward: c.tokenReward,
        pointsReward: c.pointsReward,
        maxClaims: c.maxClaims,
        claimsCount: c.claimedByKeys.length,
        expiresAtMs: c.expiresAtMs,
      }));
    res.json({ hints });
  });

  app.post('/api/redeem-codes/claim', async (req: Request, res: Response) => {
    const caller = await requireOnlineUser(req, res);
    if (caller === 'offline') return;

    const actorKey =
      caller?.uid ? caller.uid : getGuestSessionKey(req);
    if (isRedeemGuessRateLimited(actorKey)) {
      res.status(429).json({
        error: 'Too many guesses in a minute. Wait briefly and try your next guess.',
      });
      return;
    }

    const body = (req.body || {}) as { code?: unknown };
    const cleanCode =
      typeof body.code === 'string'
        ? body.code.trim().toUpperCase().replace(/\s+/g, '')
        : '';

    if (!/^[A-Z0-9_-]{3,40}$/.test(cleanCode)) {
      res.status(400).json({
        error: 'Codes use 3–40 letters, numbers, underscores, or hyphens.',
      });
      return;
    }

    const now = Date.now();
    const codes = loadServerRedeemCodes();
    const idx = codes.findIndex((c) => c.id === cleanCode);
    if (idx < 0 || !codes[idx].active) {
      res.status(404).json({
        error: 'Not quite! That secret code is incorrect or inactive. Keep guessing!',
      });
      return;
    }

    const target = codes[idx];
    if (target.expiresAtMs > 0 && now > target.expiresAtMs) {
      res.status(410).json({ error: 'That secret code has expired.' });
      return;
    }
    if (target.claimedByKeys.includes(actorKey)) {
      res.status(409).json({ error: 'You already redeemed this secret code.' });
      return;
    }
    if (target.claimedByKeys.length >= target.maxClaims) {
      res.status(410).json({
        error: 'All slots for this secret code have already been claimed.',
      });
      return;
    }

    codes[idx] = {
      ...target,
      claimedByKeys: [...target.claimedByKeys, actorKey],
      updatedAtMs: now,
    };
    saveServerRedeemCodes(codes);

    const { effectiveMultiplier } = getEffectiveActorMultiplier(
      actorKey,
      Boolean(caller?.isVerifiedOwner)
    );
    const earnedTokens = applyTokenMultiplier(target.tokenReward, effectiveMultiplier);
    const earnedPoints = applyTokenMultiplier(target.pointsReward, effectiveMultiplier);

    const prev = getGuestOrLocalWallet(actorKey);
    let next: GuestOrLocalWalletState;
    if (caller?.uid && !caller.isLocalAccount) {
      const nextPoints = Math.min(Number.MAX_SAFE_INTEGER, prev.pointsBalance + earnedPoints);
      if (earnedPoints > 0) {
        saveGuestOrLocalWallet(actorKey, {
          ...prev,
          pointsBalance: nextPoints,
        });
      }
      const nextPaid =
        earnedTokens > 0 ? addPaidTokens(actorKey, earnedTokens, false) : getPaidTokenBalance(actorKey);
      next = {
        ...prev,
        tokensBalance: Math.min(Number.MAX_SAFE_INTEGER, prev.tokensBalance + nextPaid),
        pointsBalance: nextPoints,
      };
    } else {
      next = {
        ...prev,
        tokensBalance: Math.min(Number.MAX_SAFE_INTEGER, prev.tokensBalance + earnedTokens),
        pointsBalance: Math.min(Number.MAX_SAFE_INTEGER, prev.pointsBalance + earnedPoints),
      };
      saveGuestOrLocalWallet(actorKey, next);
    }

    res.json({
      ok: true,
      label: target.label,
      tokenReward: earnedTokens,
      pointsReward: earnedPoints,
      multiplierApplied: effectiveMultiplier,
      tokensBalance: next.tokensBalance,
      pointsBalance: next.pointsBalance,
    });
  });

  app.post('/api/admin/local-verified-badge', async (req: Request, res: Response) => {
    const caller = await verifyAdminCaller(req);
    if (!hasFullAdminPrivileges(caller)) {
      res.status(403).json({ error: 'Full Admin Panel access required.' });
      return;
    }
    const body = (req.body || {}) as {
      uid?: unknown;
      grant?: unknown;
      label?: unknown;
    };
    const uid = typeof body.uid === 'string' ? body.uid.trim() : '';
    const grant = body.grant !== false;
    const label =
      typeof body.label === 'string' && body.label.trim()
        ? body.label.trim().slice(0, 40)
        : 'Verified';

    if (!uid) {
      res.status(400).json({ error: 'Target user ID required.' });
      return;
    }
    if (!grant && !caller!.isOwner) {
      res.status(403).json({
        error: 'Only Quora (Owner) can remove a gifted verified badge.',
      });
      return;
    }
    if (!caller!.isOwner && label.toLowerCase() === 'verified owner') {
      res.status(403).json({ error: 'Only Quora (Owner) can grant the Verified Owner badge.' });
      return;
    }

    if (isRealOwnerUid(uid) && !grant) {
      res.status(403).json({ error: 'Cannot remove a real owner permanent badge.' });
      return;
    }
    const now = Date.now();
    const accounts = loadLocalAccounts();
    const idx = accounts.findIndex((a) => a.uid === uid);
    if (idx >= 0) {
      if (isLocalOwnerAccount(accounts[idx]) && !caller!.isOwner) {
        res.status(403).json({ error: 'Cannot modify a real owner badge.' });
        return;
      }
      accounts[idx] = {
        ...accounts[idx],
        verifiedBadge: grant ? { label, grantedAt: now } : undefined,
        updatedAtMs: now,
      };
      saveLocalAccounts(accounts);
    }

    const badgesMap = loadServerVerifiedBadgesMap();
    if (grant) {
      badgesMap[uid] = {
        uid,
        label,
        grantedByUid: caller.uid,
        clientCreatedAt: now,
      };
    } else {
      delete badgesMap[uid];
    }
    saveServerVerifiedBadgesMap(badgesMap);

    const profilesMap = loadPublicProfilesMap();
    if (profilesMap[uid]) {
      profilesMap[uid] = {
        ...profilesMap[uid],
        ...(grant ? { verifiedLabel: label } : { verifiedLabel: undefined }),
        updatedAtMs: now,
      };
      savePublicProfilesMap(profilesMap);
    }

    res.json({
      ok: true,
      uid,
      badge: grant ? { label, grantedAt: now } : null,
    });
  });

  app.get('/api/verified-badges/:uid', async (req: Request, res: Response) => {
    const uid = String(req.params.uid || '').trim();
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) {
      res.json({ uid, verified: false, label: '' });
      return;
    }
    if (isRevokedAdminIdentity({ uid })) {
      const serverBadge = loadServerVerifiedBadgesMap()[uid];
      if (serverBadge && serverBadge.label !== 'Verified Owner') {
        res.json({ uid, verified: true, label: serverBadge.label });
        return;
      }
      res.json({ uid, verified: false, label: '' });
      return;
    }
    if (isRealOwnerUid(uid) && !isRevokedAdminIdentity({ uid })) {
      res.json({ uid, verified: true, label: 'Verified Owner' });
      return;
    }
    if (uid.startsWith('local_')) {
      const localAcc = loadLocalAccounts().find((a) => a.uid === uid);
      if (localAcc && isLocalOwnerAccount(localAcc)) {
        res.json({ uid, verified: true, label: 'Verified Owner' });
        return;
      }
      if (localAcc?.verifiedBadge) {
        res.json({
          uid,
          verified: true,
          label: localAcc.verifiedBadge.label,
        });
        return;
      }
    }

    const serverBadge = loadServerVerifiedBadgesMap()[uid];
    if (serverBadge) {
      res.json({ uid, verified: true, label: serverBadge.label });
      return;
    }

    try {
      const resp = await fetch(
        `${firestoreRestBase}/verifiedBadges/${encodeURIComponent(uid)}?key=${encodeURIComponent(
          firebaseAppletConfig.apiKey
        )}`
      );
      if (!resp.ok) {
        res.json({ uid, verified: false, label: '' });
        return;
      }
      const json = (await resp.json()) as { fields?: Record<string, unknown> };
      const label = json.fields
        ? String(decodeFirestoreRestField(json.fields.label) ?? 'Verified')
        : '';
      res.json({
        uid,
        verified: Boolean(json.fields),
        label: label || 'Verified',
      });
    } catch {
      res.json({ uid, verified: false, label: '' });
    }
  });

  interface ServerUserMailRecord {
    id: string;
    recipientUid: string;
    recipientLabel: string;
    senderName: string;
    senderUid: string;
    subject: string;
    body: string;
    readByKeys: string[];
    clientCreatedAt: number;
  }

  const LOCAL_MAILS_FILE = resolveSafeVaultPath(
    'spark-local-mails.json',
    'spark-local-mails.json'
  );

  function loadServerMails(): ServerUserMailRecord[] {
    try {
      if (!fs.existsSync(LOCAL_MAILS_FILE)) return [];
      const raw = fs.readFileSync(LOCAL_MAILS_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as ServerUserMailRecord[]) : [];
    } catch {
      return [];
    }
  }

  function saveServerMails(records: ServerUserMailRecord[]): void {
    const tmpFile = `${LOCAL_MAILS_FILE}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(records.slice(-400), null, 2), { mode: 0o600 });
    fs.renameSync(tmpFile, LOCAL_MAILS_FILE);
    try {
      fs.chmodSync(LOCAL_MAILS_FILE, 0o600);
    } catch {
      // ignore
    }
  }

  app.post('/api/admin/local-mails', async (req: Request, res: Response) => {
    const caller = await verifyAdminCaller(req);
    if (!caller) {
      res.status(403).json({ error: 'Admin access required to send mails.' });
      return;
    }
    const body = (req.body || {}) as {
      id?: unknown;
      recipientUid?: unknown;
      recipientLabel?: unknown;
      senderName?: unknown;
      subject?: unknown;
      body?: unknown;
    };
    const recipientUid =
      typeof body.recipientUid === 'string' && body.recipientUid.trim()
        ? body.recipientUid.trim().slice(0, 128)
        : 'ALL';
    const recipientLabel =
      typeof body.recipientLabel === 'string' && body.recipientLabel.trim()
        ? body.recipientLabel.trim().slice(0, 80)
        : recipientUid === 'ALL'
          ? 'All Users'
          : recipientUid;
    const senderName =
      typeof body.senderName === 'string' && body.senderName.trim()
        ? body.senderName.trim().slice(0, 60)
        : caller.isOwner
          ? `${OWNER_DISPLAY_NAME} (Owner)`
          : 'Spark Admin';
    const subject =
      typeof body.subject === 'string' ? body.subject.trim().slice(0, 120) : '';
    const messageBody =
      typeof body.body === 'string' ? body.body.trim().slice(0, 4000) : '';

    if (!subject || !messageBody) {
      res.status(400).json({ error: 'Subject and message body are required.' });
      return;
    }

    const now = Date.now();
    const record: ServerUserMailRecord = {
      id:
        typeof body.id === 'string' && /^[a-zA-Z0-9_-]{3,80}$/.test(body.id)
          ? body.id
          : `mail_${now}_${crypto.randomBytes(4).toString('hex')}`,
      recipientUid,
      recipientLabel,
      senderName,
      senderUid: caller.uid,
      subject,
      body: messageBody,
      readByKeys: [],
      clientCreatedAt: now,
    };

    const all = loadServerMails();
    all.push(record);
    saveServerMails(all);
    res.status(201).json({ mail: record });
  });

  app.get('/api/mails', async (req: Request, res: Response) => {
    const caller = await requireOnlineUser(req, res);
    if (caller === 'offline') return;
    const actorKey = caller?.uid ? caller.uid : getGuestSessionKey(req);
    const all = loadServerMails();
    const mine = all
      .filter((m) => m.recipientUid === 'ALL' || m.recipientUid === actorKey)
      .sort((a, b) => b.clientCreatedAt - a.clientCreatedAt)
      .slice(0, 50)
      .map((m) => ({
        id: m.id,
        recipientUid: m.recipientUid,
        recipientLabel: m.recipientLabel,
        senderName: m.senderName,
        senderUid: m.senderUid,
        subject: m.subject,
        body: m.body,
        read: m.readByKeys.includes(actorKey),
        clientCreatedAt: m.clientCreatedAt,
      }));
    res.json({ mails: mine });
  });

  app.post('/api/mails/read', async (req: Request, res: Response) => {
    const caller = await requireOnlineUser(req, res);
    if (caller === 'offline') return;
    const actorKey = caller?.uid ? caller.uid : getGuestSessionKey(req);
    const body = (req.body || {}) as { mailId?: unknown };
    const mailId = typeof body.mailId === 'string' ? body.mailId.trim() : '';
    if (!mailId) {
      res.status(400).json({ error: 'Mail ID required.' });
      return;
    }
    const all = loadServerMails();
    const idx = all.findIndex((m) => m.id === mailId);
    if (idx >= 0 && !all[idx].readByKeys.includes(actorKey)) {
      all[idx] = {
        ...all[idx],
        readByKeys: [...all[idx].readByKeys.slice(-500), actorKey],
      };
      saveServerMails(all);
    }
    res.json({ ok: true });
  });

  app.delete('/api/admin/local-mails/:id', async (req: Request, res: Response) => {
    const caller = await verifyAdminCaller(req);
    if (!caller) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const mailId = String(req.params.id || '').trim();
    const all = loadServerMails().filter((m) => m.id !== mailId);
    saveServerMails(all);
    res.json({ ok: true });
  });

  const executeOwnerBotCommand = async (
    caller: VerifiedAdminCaller,
    params: {
      question: string;
      tone?: string;
      context?: string;
      history?: unknown[];
    }
  ): Promise<{
    answer: string;
    executedActions: ExecutedOwnerActionRecord[];
    didMutate: OwnerBotDidMutateRecord;
  }> => {
    const question = params.question.trim().slice(0, 2000);
    const tone =
      typeof params.tone === 'string' && params.tone.trim()
        ? params.tone.trim().slice(0, 80)
        : 'clear, direct, authoritative';
    const context =
      typeof params.context === 'string' ? params.context.trim().slice(0, 1000) : '';
    const rawHistory = Array.isArray(params.history) ? params.history : [];

    const executedActions: ExecutedOwnerActionRecord[] = [];
    const didMutate: OwnerBotDidMutateRecord = {
      workspaceConfig: false,
      abuse: false,
      earningsBoost: false,
      dashboard: false,
    };

    const fullAdmin = hasFullAdminPrivileges(caller);

    const resolveTargetUser = (
      rawIdentifier: string
    ):
      | {
          ok: true;
          uid: string;
          displayName: string;
          username?: string;
          isLocal: boolean;
          isOwnerTarget: boolean;
        }
      | { ok: false; error: string } => {
      const raw = rawIdentifier.trim();
      if (!raw) return { ok: false, error: 'Missing target @username, display name, or User ID.' };
      const cleanHandle = raw.replace(/^@+/, '').toLowerCase();
      const accounts = loadLocalAccounts();
      const profiles = Object.values(loadPublicProfilesMap());

      const byLocalExact = accounts.find(
        (a) => a.uid === raw || a.username.toLowerCase() === cleanHandle
      );
      if (byLocalExact) {
        return {
          ok: true,
          uid: byLocalExact.uid,
          displayName: byLocalExact.displayName,
          username: byLocalExact.username,
          isLocal: true,
          isOwnerTarget: isLocalOwnerAccount(byLocalExact),
        };
      }
      const byProfileExact = profiles.find(
        (p) =>
          p.uid === raw || (p.username && p.username.toLowerCase() === cleanHandle)
      );
      if (byProfileExact) {
        return {
          ok: true,
          uid: byProfileExact.uid,
          displayName: byProfileExact.displayName,
          username: byProfileExact.username,
          isLocal: byProfileExact.uid.startsWith('local_'),
          isOwnerTarget: isRealOwnerUid(byProfileExact.uid),
        };
      }

      const nameMatches = new Map<
        string,
        {
          uid: string;
          displayName: string;
          username?: string;
          isLocal: boolean;
          isOwnerTarget: boolean;
        }
      >();
      for (const a of accounts) {
        if (a.displayName.toLowerCase() === cleanHandle) {
          nameMatches.set(a.uid, {
            uid: a.uid,
            displayName: a.displayName,
            username: a.username,
            isLocal: true,
            isOwnerTarget: isLocalOwnerAccount(a),
          });
        }
      }
      for (const p of profiles) {
        if (p.displayName.toLowerCase() === cleanHandle && !nameMatches.has(p.uid)) {
          nameMatches.set(p.uid, {
            uid: p.uid,
            displayName: p.displayName,
            username: p.username,
            isLocal: p.uid.startsWith('local_'),
            isOwnerTarget: isRealOwnerUid(p.uid),
          });
        }
      }
      if (nameMatches.size === 1) {
        const only = Array.from(nameMatches.values())[0];
        return { ok: true, ...only };
      }
      if (nameMatches.size > 1) {
        const choices = Array.from(nameMatches.values())
          .map((m) => (m.username ? `@${m.username}` : m.uid))
          .slice(0, 5)
          .join(', ');
        return {
          ok: false,
          error: `Multiple users matched "${raw}". Please specify one of: ${choices}.`,
        };
      }
      return {
        ok: false,
        error: `No registered user found for "${raw}". Call list_users to check available users.`,
      };
    };

    const clampLim = (v: unknown, fallback: number) => {
      const n = Number(v);
      if (!Number.isFinite(n)) return fallback;
      return Math.max(-1, Math.min(10000, Math.round(n)));
    };

    const ownerBotTools = [
      {
        type: 'function' as const,
        name: 'get_workspace_status',
        description:
          'Read live Admin Panel & Admin Abuse status including Admin Abuse state/countdown, Global Earnings Multiplier, maintenance mode, signups, announcement banner, active chat announcement, limits, user count, media token count, and redeem code count.',
        parameters: {
          type: 'object',
          properties: {
            includeDetails: {
              type: 'boolean',
              description: 'Set true to include media tokens and redeem codes summaries.',
            },
          },
        },
      },
      {
        type: 'function' as const,
        name: 'list_users',
        description:
          'List registered users with uid, @username, displayName, token/point balances, offline status, verified badge, and gifted admin status. Use before acting when unsure of exact @username or UID.',
        parameters: {
          type: 'object',
          properties: {
            query: {
              type: 'string',
              description: 'Optional substring filter on username, displayName, or uid.',
            },
          },
        },
      },
      {
        type: 'function' as const,
        name: 'set_admin_abuse_event',
        description:
          'Start or stop the manual Admin Abuse event (starts a 5s launch countdown when enabled; awards 2 base points per claim scaled by the active multiplier).',
        parameters: {
          type: 'object',
          properties: {
            enabled: {
              type: 'boolean',
              description: 'True to start Admin Abuse, false to stop manual Admin Abuse.',
            },
            durationMinutes: {
              type: 'number',
              description: 'Duration in minutes when enabled (default 60; 0 means open-ended until stopped).',
            },
            note: {
              type: 'string',
              description: 'Optional short public event note (max 160 chars).',
            },
          },
          required: ['enabled'],
        },
      },
      {
        type: 'function' as const,
        name: 'set_earnings_multiplier',
        description:
          'Start, update, or reset the Global Earnings Multiplier boost (0.1x to 1000x). Requires full admin privileges.',
        parameters: {
          type: 'object',
          properties: {
            enabled: {
              type: 'boolean',
              description: 'True to activate multiplier boost, false to reset to 1x.',
            },
            multiplier: {
              type: 'number',
              description: 'Multiplier rate from 0.1 to 1000 (e.g. 2, 5, 10).',
            },
            unlimited: {
              type: 'boolean',
              description: 'True if boost stays active until manually disabled; false if timed.',
            },
            durationMinutes: {
              type: 'number',
              description: 'Duration in minutes when unlimited is false (default 15, max 43200).',
            },
            note: {
              type: 'string',
              description: 'Optional short note describing the boost.',
            },
          },
          required: ['enabled'],
        },
      },
      {
        type: 'function' as const,
        name: 'update_workspace_config',
        description:
          'Update workspace settings: maintenanceMode, allowNewSignups, and/or announcementBanner. Only provide the field(s) the owner explicitly asked to change.',
        parameters: {
          type: 'object',
          properties: {
            maintenanceMode: {
              type: 'boolean',
              description: 'Turn maintenance mode banner on (true) or off (false).',
            },
            allowNewSignups: {
              type: 'boolean',
              description: 'Allow new account signups (true) or pause them (false).',
            },
            announcementBanner: {
              type: 'string',
              description: 'Set top workspace banner text (empty string clears it).',
            },
          },
        },
      },
      {
        type: 'function' as const,
        name: 'send_chat_announcement',
        description:
          'Broadcast a live announcement message directly into user chats.',
        parameters: {
          type: 'object',
          properties: {
            message: {
              type: 'string',
              description: 'The exact message to broadcast in chat.',
            },
          },
          required: ['message'],
        },
      },
      {
        type: 'function' as const,
        name: 'clear_chat_announcement',
        description: 'Clear the currently active pinned chat announcement.',
        parameters: {
          type: 'object',
          properties: {
            confirm: { type: 'boolean', description: 'Set true to clear.' },
          },
        },
      },
      {
        type: 'function' as const,
        name: 'set_usage_limits',
        description:
          'Update daily usage limits for defaults, owner (owner-only), or a specific user. Use -1 for unlimited and 0 for paused.',
        parameters: {
          type: 'object',
          properties: {
            scope: {
              type: 'string',
              enum: ['defaults', 'owner', 'user'],
              description: 'Which limit scope to update.',
            },
            targetIdentifier: {
              type: 'string',
              description: 'Required when scope is user (@username, display name, or UID).',
            },
            unlimited: {
              type: 'boolean',
              description: 'For owner/user scope: whether all limits are unlimited.',
            },
            photoDailyLimit: {
              type: 'number',
              description: 'Daily AI photo limit (-1 unlimited, 0 paused, or positive int).',
            },
            videoDailyLimit: {
              type: 'number',
              description: 'Daily AI video limit (-1 unlimited, 0 paused, or positive int).',
            },
            chatDailyLimit: {
              type: 'number',
              description: '12h AI chat limit (-1 unlimited, 0 paused, or positive int).',
            },
            note: {
              type: 'string',
              description: 'Optional note for user custom limit.',
            },
          },
          required: ['scope'],
        },
      },
      {
        type: 'function' as const,
        name: 'remove_user_custom_limit',
        description: 'Owner-only: remove a user custom limit so they fall back to defaults.',
        parameters: {
          type: 'object',
          properties: {
            targetIdentifier: {
              type: 'string',
              description: '@username, display name, or UID of the user.',
            },
          },
          required: ['targetIdentifier'],
        },
      },
      {
        type: 'function' as const,
        name: 'reset_user_chat_usage',
        description: 'Reset a user 12-hour chat usage window counter to 0.',
        parameters: {
          type: 'object',
          properties: {
            targetIdentifier: {
              type: 'string',
              description: '@username, display name, or UID. Defaults to current admin if omitted.',
            },
          },
        },
      },
      {
        type: 'function' as const,
        name: 'set_user_offline_status',
        description:
          'Force a non-owner user account offline or bring them back online. Requires full admin privileges.',
        parameters: {
          type: 'object',
          properties: {
            targetIdentifier: {
              type: 'string',
              description: '@username, display name, or UID of the target user.',
            },
            forceOffline: {
              type: 'boolean',
              description: 'True to set offline, false to bring back online.',
            },
            reason: {
              type: 'string',
              description: 'Optional reason shown when forced offline.',
            },
          },
          required: ['targetIdentifier', 'forceOffline'],
        },
      },
      {
        type: 'function' as const,
        name: 'grant_user_wallet',
        description:
          'Grant AI tokens and/or Admin Abuse points to a user wallet. Requires full admin privileges.',
        parameters: {
          type: 'object',
          properties: {
            targetIdentifier: {
              type: 'string',
              description: '@username, display name, or UID of the user.',
            },
            addTokens: {
              type: 'number',
              description: 'Number of AI tokens to add (>= 0).',
            },
            addPoints: {
              type: 'number',
              description: 'Number of Admin Abuse points to add (>= 0).',
            },
          },
          required: ['targetIdentifier'],
        },
      },
      {
        type: 'function' as const,
        name: 'create_media_token',
        description:
          'Create an AI Media Access Token for photos and/or videos. Requires full admin privileges.',
        parameters: {
          type: 'object',
          properties: {
            code: {
              type: 'string',
              description: 'Optional custom code (4-40 A-Z, 0-9, _, -). Auto-generated if omitted.',
            },
            label: {
              type: 'string',
              description: 'Short label for the pass.',
            },
            targetIdentifier: {
              type: 'string',
              description: 'Optional @username/UID to lock the token to a specific user.',
            },
            photoAllowance: {
              type: 'number',
              description: 'Photo allowance (-1 unlimited, >= 0 count).',
            },
            videoAllowance: {
              type: 'number',
              description: 'Video allowance (-1 unlimited, >= 0 count).',
            },
            maxRedemptions: {
              type: 'number',
              description: 'Max redemptions when unassigned (1-50, default 1).',
            },
            note: {
              type: 'string',
              description: 'Optional admin note.',
            },
          },
        },
      },
      {
        type: 'function' as const,
        name: 'update_media_token',
        description:
          'Pause, resume, or delete an existing AI Media Access Token. Requires full admin privileges.',
        parameters: {
          type: 'object',
          properties: {
            code: { type: 'string', description: 'Exact token code.' },
            active: { type: 'boolean', description: 'True to resume, false to pause.' },
            deleteToken: { type: 'boolean', description: 'True to delete the token permanently.' },
          },
          required: ['code'],
        },
      },
      {
        type: 'function' as const,
        name: 'create_redeem_code',
        description:
          'Create or update a secret redeem reward code granting AI tokens and/or Admin Abuse points. Requires full admin privileges.',
        parameters: {
          type: 'object',
          properties: {
            code: {
              type: 'string',
              description: 'Code string (3-40 A-Z, 0-9, _, -). Auto-generated if omitted.',
            },
            label: { type: 'string', description: 'Display label for the code.' },
            hint: { type: 'string', description: 'Optional public hint shown to users.' },
            tokenReward: { type: 'number', description: 'Tokens awarded per claim.' },
            pointsReward: { type: 'number', description: 'Admin Abuse points awarded per claim.' },
            maxClaims: { type: 'number', description: 'Maximum total claims (1-5000, default 100).' },
            active: { type: 'boolean', description: 'Active status (default true).' },
          },
        },
      },
      {
        type: 'function' as const,
        name: 'delete_redeem_code',
        description: 'Delete a secret redeem reward code by code string. Requires full admin privileges.',
        parameters: {
          type: 'object',
          properties: {
            code: { type: 'string', description: 'Exact redeem code to delete.' },
          },
          required: ['code'],
        },
      },
      {
        type: 'function' as const,
        name: 'set_verified_badge',
        description:
          'Grant or revoke a Verified badge on a user account. Full admin required; revoking or setting Verified Owner is owner-only.',
        parameters: {
          type: 'object',
          properties: {
            targetIdentifier: {
              type: 'string',
              description: '@username, display name, or UID of the user.',
            },
            grant: {
              type: 'boolean',
              description: 'True to grant, false to revoke.',
            },
            label: {
              type: 'string',
              description: 'Badge label (default Verified).',
            },
          },
          required: ['targetIdentifier', 'grant'],
        },
      },
      {
        type: 'function' as const,
        name: 'gift_or_revoke_admin',
        description:
          'Gift Admin Panel access to a user (full admin required) or revoke gifted admin access (owner-only). Never modifies real owners or revoked identities.',
        parameters: {
          type: 'object',
          properties: {
            targetIdentifier: {
              type: 'string',
              description: '@username, display name, or UID of the user.',
            },
            grant: {
              type: 'boolean',
              description: 'True to gift Admin Panel access, false to revoke.',
            },
            note: {
              type: 'string',
              description: 'Optional note when gifting.',
            },
          },
          required: ['targetIdentifier', 'grant'],
        },
      },
      {
        type: 'function' as const,
        name: 'send_mail',
        description:
          'Send an official inbox mail message to a specific user (@username/UID) or ALL users.',
        parameters: {
          type: 'object',
          properties: {
            recipientIdentifier: {
              type: 'string',
              description: '"ALL" for all users, or a specific @username/display name/UID.',
            },
            subject: { type: 'string', description: 'Mail subject line (max 120 chars).' },
            body: { type: 'string', description: 'Mail message body (max 4000 chars).' },
          },
          required: ['recipientIdentifier', 'subject', 'body'],
        },
      },
      {
        type: 'function' as const,
        name: 'delete_announcement',
        description: 'Delete a past announcement from Broadcast History by ID (or "LATEST").',
        parameters: {
          type: 'object',
          properties: {
            announcementId: {
              type: 'string',
              description: 'Announcement ID to delete, or "LATEST" to remove the newest entry.',
            },
          },
          required: ['announcementId'],
        },
      },
      {
        type: 'function' as const,
        name: 'delete_mail',
        description: 'Delete a sent mail message from the Admin mail log by ID (or "LATEST").',
        parameters: {
          type: 'object',
          properties: {
            mailId: {
              type: 'string',
              description: 'Mail ID to delete, or "LATEST" to remove the most recently sent mail.',
            },
          },
          required: ['mailId'],
        },
      },
    ];

    const executeTool = async (
      name: string,
      rawArgs: Record<string, unknown>
    ): Promise<Record<string, unknown>> => {
      const recordAction = (label: string, ok: boolean, summary: string) => {
        executedActions.push({ tool: name, label, ok, summary });
      };

      switch (name) {
        case 'get_workspace_status': {
          const cfg = loadServerWorkspaceConfig();
          const abuse = await getServerAdminAbuseState();
          const boost = getActiveEarningsBoostState();
          const limits = loadUsageLimitsStore();
          const accounts = loadLocalAccounts();
          const profiles = Object.values(loadPublicProfilesMap());
          const allUids = new Set([...accounts.map((a) => a.uid), ...profiles.map((p) => p.uid)]);
          const mediaTokens = Object.values(loadServerMediaTokensMap());
          const redeemCodes = loadServerRedeemCodes();
          recordAction('Check Workspace Status', true, 'Loaded live Admin Panel & Admin Abuse state.');
          return {
            ok: true,
            adminAbuse: abuse,
            earningsBoost: boost,
            workspaceConfig: {
              maintenanceMode: cfg?.maintenanceMode ?? false,
              allowNewSignups: cfg?.allowNewSignups ?? true,
              announcementBanner: cfg?.announcementBanner ?? '',
              chatAnnouncementText: cfg?.chatAnnouncementText ?? '',
            },
            limits: {
              defaultLimits: limits.defaultLimits,
              ownerLimits: caller.isOwner ? limits.ownerLimits : undefined,
              customLimitsCount: Object.keys(limits.userLimitsByUid).length,
            },
            counts: {
              registeredUsers: allUids.size,
              mediaTokens: mediaTokens.length,
              activeMediaTokens: mediaTokens.filter((t) => t.active).length,
              redeemCodes: redeemCodes.length,
              activeRedeemCodes: redeemCodes.filter((c) => c.active).length,
            },
            ...(rawArgs.includeDetails
              ? {
                  mediaTokens: mediaTokens.slice(0, 20).map((t) => ({
                    code: t.id,
                    label: t.label,
                    active: t.active,
                    photoAllowance: t.photoAllowance,
                    videoAllowance: t.videoAllowance,
                    photosUsed: t.photosUsed,
                    videosUsed: t.videosUsed,
                  })),
                  redeemCodes: redeemCodes.slice(0, 20).map((c) => ({
                    code: c.id,
                    label: c.label,
                    active: c.active,
                    tokenReward: c.tokenReward,
                    pointsReward: c.pointsReward,
                    claims: `${c.claimedByKeys.length}/${c.maxClaims}`,
                  })),
                }
              : {}),
          };
        }

        case 'list_users': {
          const query = typeof rawArgs.query === 'string' ? rawArgs.query.trim().toLowerCase() : '';
          const accounts = loadLocalAccounts();
          const profiles = loadPublicProfilesMap();
          const accessMap = loadServerUserAccessMap();
          const giftsMap = loadAdminGiftsMap();
          const badgesMap = loadServerVerifiedBadgesMap();
          const paidWallets = loadPaidWalletsMap();

          const byUid = new Map<
            string,
            {
              uid: string;
              username?: string;
              displayName: string;
              isOwner: boolean;
              isGiftedAdmin: boolean;
              forceOffline: boolean;
              verifiedLabel?: string;
              tokensBalance: number;
              pointsBalance: number;
            }
          >();
          for (const a of accounts) {
            const mem = guestAbuseWalletMap.get(a.uid);
            const paid = paidWallets[a.uid];
            byUid.set(a.uid, {
              uid: a.uid,
              username: a.username,
              displayName: a.displayName,
              isOwner: isLocalOwnerAccount(a),
              isGiftedAdmin: Boolean(giftsMap[a.uid]),
              forceOffline: Boolean(a.forceOffline),
              verifiedLabel: a.verifiedBadge?.label || badgesMap[a.uid]?.label,
              tokensBalance: (mem?.tokensBalance ?? a.tokensBalance ?? 0) + (paid?.tokensBalance ?? 0),
              pointsBalance: mem?.pointsBalance ?? a.pointsBalance ?? 0,
            });
          }
          for (const p of Object.values(profiles)) {
            if (!byUid.has(p.uid)) {
              const prevW = getGuestOrLocalWallet(p.uid);
              byUid.set(p.uid, {
                uid: p.uid,
                username: p.username,
                displayName: p.displayName,
                isOwner: !isRevokedAdminIdentity(p) && isRealOwnerUid(p.uid),
                isGiftedAdmin: Boolean(giftsMap[p.uid]),
                forceOffline: Boolean(accessMap[p.uid]?.forceOffline),
                verifiedLabel: badgesMap[p.uid]?.label || p.verifiedLabel,
                tokensBalance: prevW.tokensBalance + getPaidTokenBalance(p.uid),
                pointsBalance: prevW.pointsBalance,
              });
            }
          }
          const users = Array.from(byUid.values())
            .filter(
              (u) =>
                !query ||
                u.uid.toLowerCase().includes(query) ||
                u.displayName.toLowerCase().includes(query) ||
                (u.username || '').toLowerCase().includes(query)
            )
            .slice(0, 50);
          recordAction('List Users', true, `Found ${users.length} user(s)${query ? ` matching "${query}"` : ''}.`);
          return { ok: true, users };
        }

        case 'set_admin_abuse_event': {
          const enabled = Boolean(rawArgs.enabled);
          const now = Math.round(Date.now());
          const launchAtMs = enabled ? now + 5000 : 0;
          const minsRaw =
            rawArgs.durationMinutes === undefined ? 60 : Number(rawArgs.durationMinutes);
          const mins = Number.isFinite(minsRaw)
            ? Math.max(0, Math.min(43200, Math.round(minsRaw)))
            : 60;
          const untilMs = enabled && mins > 0 ? Math.round(launchAtMs + mins * 60 * 1000) : 0;
          const eventId = enabled ? `abuse-${launchAtMs.toString(36)}` : '';
          const note =
            typeof rawArgs.note === 'string' ? rawArgs.note.trim().slice(0, 160) : '';
          const prev = loadServerWorkspaceConfig();
          const sender = resolveAdminSenderInfo(caller);
          const next: ServerPersistedWorkspaceConfig = {
            id: 'app',
            maintenanceMode: prev?.maintenanceMode ?? false,
            allowNewSignups: prev?.allowNewSignups ?? true,
            announcementBanner: prev?.announcementBanner ?? '',
            announcementBannerBy: prev?.announcementBannerBy,
            announcementBannerByVerified: prev?.announcementBannerByVerified,
            announcementBannerByBadgeLabel: prev?.announcementBannerByBadgeLabel,
            chatAnnouncementId: prev?.chatAnnouncementId,
            chatAnnouncementText: prev?.chatAnnouncementText,
            chatAnnouncementAt: prev?.chatAnnouncementAt,
            chatAnnouncementBy: prev?.chatAnnouncementBy,
            chatAnnouncementByVerified: prev?.chatAnnouncementByVerified,
            chatAnnouncementByBadgeLabel: prev?.chatAnnouncementByBadgeLabel,
            adminAbuseEnabled: enabled,
            adminAbuseEventId: eventId,
            adminAbuseStartedAtMs: launchAtMs,
            adminAbuseUntilMs: untilMs,
            adminAbuseNote: note,
            updatedBy: sender.name,
            updatedAt: now,
          };
          saveServerWorkspaceConfig(next);
          didMutate.workspaceConfig = true;
          didMutate.abuse = true;
          const summary = enabled
            ? `Started Admin Abuse (${mins > 0 ? `${mins} min` : 'open-ended'}, 5s countdown)${note ? ` · "${note}"` : ''}.`
            : 'Stopped manual Admin Abuse event.';
          recordAction(enabled ? 'Start Admin Abuse' : 'Stop Admin Abuse', true, summary);
          return { ok: true, enabled, durationMinutes: mins, eventId, untilMs, note, summary };
        }

        case 'set_earnings_multiplier': {
          if (!fullAdmin) {
            recordAction('Set Earnings Multiplier', false, 'Full Admin Panel access required.');
            return { ok: false, error: 'Unlock all Admin Panel features to change the Global Earnings Multiplier.' };
          }
          const enabled = Boolean(rawArgs.enabled);
          const rawMult = Number(rawArgs.multiplier ?? 1);
          if (enabled && (!Number.isFinite(rawMult) || rawMult < 0.1 || rawMult > 1000)) {
            recordAction('Set Earnings Multiplier', false, 'Multiplier must be between 0.1x and 1000x.');
            return { ok: false, error: 'Earnings multiplier must be between 0.1x and 1000x.' };
          }
          const multiplier = enabled ? sanitizeEarningsMultiplier(rawMult) : 1;
          const hasDuration = rawArgs.durationMinutes !== undefined && Number(rawArgs.durationMinutes) > 0;
          const unlimited =
            rawArgs.unlimited === undefined ? !hasDuration : Boolean(rawArgs.unlimited);
          const durationMins = Math.max(
            1,
            Math.min(43200, Math.round(Number(rawArgs.durationMinutes ?? 15) || 15))
          );
          const now = Date.now();
          const expiresAtMs = enabled && !unlimited ? now + durationMins * 60 * 1000 : 0;
          const note =
            typeof rawArgs.note === 'string' ? rawArgs.note.trim().slice(0, 120) : '';
          saveEarningsBoostRecord({
            enabled,
            multiplier,
            unlimited: enabled ? unlimited : true,
            expiresAtMs,
            note: enabled ? note : '',
            updatedBy: caller.displayName || OWNER_DISPLAY_NAME,
            updatedAtMs: now,
          });
          didMutate.earningsBoost = true;
          didMutate.abuse = true;
          const summary = enabled
            ? `Set Global Earnings Multiplier to ${multiplier}x (${unlimited ? 'unlimited time' : `${durationMins} min`})${note ? ` · "${note}"` : ''}.`
            : 'Reset Global Earnings Multiplier to 1x.';
          recordAction('Global Earnings Multiplier', true, summary);
          return { ok: true, earningsBoost: getActiveEarningsBoostState(), summary };
        }

        case 'update_workspace_config': {
          const prev = loadServerWorkspaceConfig();
          const sender = resolveAdminSenderInfo(caller);
          const changes: string[] = [];
          const nextMaintenance =
            typeof rawArgs.maintenanceMode === 'boolean'
              ? rawArgs.maintenanceMode
              : prev?.maintenanceMode ?? false;
          if (typeof rawArgs.maintenanceMode === 'boolean') {
            changes.push(`maintenanceMode=${nextMaintenance}`);
          }
          const nextSignups =
            typeof rawArgs.allowNewSignups === 'boolean'
              ? rawArgs.allowNewSignups
              : prev?.allowNewSignups ?? true;
          if (typeof rawArgs.allowNewSignups === 'boolean') {
            changes.push(`allowNewSignups=${nextSignups}`);
          }
          const hasBannerArg = typeof rawArgs.announcementBanner === 'string';
          const nextBanner = hasBannerArg
            ? String(rawArgs.announcementBanner).trim().slice(0, 240)
            : prev?.announcementBanner ?? '';
          if (hasBannerArg) {
            changes.push(nextBanner ? `banner="${nextBanner}"` : 'banner cleared');
          }
          const next: ServerPersistedWorkspaceConfig = {
            ...(prev || { id: 'app' }),
            id: 'app',
            maintenanceMode: nextMaintenance,
            allowNewSignups: nextSignups,
            announcementBanner: nextBanner,
            announcementBannerBy: hasBannerArg
              ? nextBanner
                ? sender.name
                : ''
              : prev?.announcementBannerBy,
            announcementBannerByVerified: hasBannerArg
              ? nextBanner
                ? sender.verified
                : false
              : prev?.announcementBannerByVerified,
            announcementBannerByBadgeLabel: hasBannerArg
              ? nextBanner
                ? sender.badgeLabel
                : undefined
              : prev?.announcementBannerByBadgeLabel,
            updatedBy: sender.name,
            updatedAt: Date.now(),
          };
          saveServerWorkspaceConfig(next);
          didMutate.workspaceConfig = true;
          const summary = changes.length > 0 ? `Updated workspace config: ${changes.join(', ')}.` : 'Workspace config unchanged.';
          recordAction('Update Workspace Settings', true, summary);
          return { ok: true, workspaceConfig: next, summary };
        }

        case 'send_chat_announcement': {
          const cleanMessage =
            typeof rawArgs.message === 'string' ? rawArgs.message.trim().slice(0, 2000) : '';
          if (!cleanMessage) {
            recordAction('Chat Announcement', false, 'Announcement message was empty.');
            return { ok: false, error: 'Announcement message is required.' };
          }
          const now = Date.now();
          const id = `ann-${now}-${crypto.randomBytes(3).toString('hex')}`;
          const sender = resolveAdminSenderInfo(caller);
          const ann: ServerAdminAnnouncementRecord = {
            id,
            message: cleanMessage,
            sentBy: sender.name,
            sentByVerified: sender.verified,
            ...(sender.badgeLabel ? { sentByBadgeLabel: sender.badgeLabel } : {}),
            clientCreatedAt: now,
          };
          saveServerAnnouncementsList([ann, ...loadServerAnnouncementsList()]);
          const prev = loadServerWorkspaceConfig();
          saveServerWorkspaceConfig({
            id: 'app',
            maintenanceMode: prev?.maintenanceMode ?? false,
            allowNewSignups: prev?.allowNewSignups ?? true,
            announcementBanner: prev?.announcementBanner ?? '',
            announcementBannerBy: prev?.announcementBannerBy,
            announcementBannerByVerified: prev?.announcementBannerByVerified,
            announcementBannerByBadgeLabel: prev?.announcementBannerByBadgeLabel,
            adminAbuseEnabled: prev?.adminAbuseEnabled,
            adminAbuseEventId: prev?.adminAbuseEventId,
            adminAbuseStartedAtMs: prev?.adminAbuseStartedAtMs,
            adminAbuseUntilMs: prev?.adminAbuseUntilMs,
            adminAbuseNote: prev?.adminAbuseNote,
            chatAnnouncementId: id,
            chatAnnouncementText: cleanMessage,
            chatAnnouncementAt: now,
            chatAnnouncementBy: sender.name,
            chatAnnouncementByVerified: sender.verified,
            ...(sender.badgeLabel ? { chatAnnouncementByBadgeLabel: sender.badgeLabel } : {}),
            updatedBy: sender.name,
            updatedAt: now,
          });
          didMutate.workspaceConfig = true;
          didMutate.dashboard = true;
          const summary = `Announced as ${sender.name}${sender.verified ? ' [Verified]' : ''}: "${cleanMessage.slice(0, 90)}${cleanMessage.length > 90 ? '…' : ''}"`;
          recordAction('Chat Announcement', true, summary);
          return { ok: true, announcement: ann, summary };
        }

        case 'clear_chat_announcement': {
          const prev = loadServerWorkspaceConfig();
          if (prev) {
            const sender = resolveAdminSenderInfo(caller);
            saveServerWorkspaceConfig({
              ...prev,
              chatAnnouncementText: '',
              chatAnnouncementBy: '',
              chatAnnouncementByVerified: false,
              chatAnnouncementByBadgeLabel: undefined,
              updatedBy: sender.name,
              updatedAt: Date.now(),
            });
          }
          didMutate.workspaceConfig = true;
          recordAction('Clear Chat Announcement', true, 'Cleared active chat announcement.');
          return { ok: true, summary: 'Cleared active chat announcement.' };
        }

        case 'set_usage_limits': {
          const scope = typeof rawArgs.scope === 'string' ? rawArgs.scope : '';
          const store = loadUsageLimitsStore();
          const now = Date.now();

          if (scope === 'owner') {
            if (!caller.isOwner) {
              recordAction('Owner Limits', false, 'Only the real Owner can edit owner limits.');
              return { ok: false, error: 'Only Quora (Owner) can edit owner limits.' };
            }
            store.ownerLimits = {
              id: 'owner',
              unlimited: rawArgs.unlimited === undefined ? store.ownerLimits.unlimited : Boolean(rawArgs.unlimited),
              photoDailyLimit: clampLim(rawArgs.photoDailyLimit, store.ownerLimits.photoDailyLimit),
              videoDailyLimit: clampLim(rawArgs.videoDailyLimit, store.ownerLimits.videoDailyLimit),
              chatDailyLimit: clampLim(rawArgs.chatDailyLimit, store.ownerLimits.chatDailyLimit),
              updatedBy: caller.displayName,
              updatedAt: now,
            };
            saveUsageLimitsStore(store);
            didMutate.dashboard = true;
            const summary = `Updated owner limits (unlimited=${store.ownerLimits.unlimited}, photos=${store.ownerLimits.photoDailyLimit}, videos=${store.ownerLimits.videoDailyLimit}, chats=${store.ownerLimits.chatDailyLimit}).`;
            recordAction('Update Owner Limits', true, summary);
            return { ok: true, ownerLimits: store.ownerLimits, summary };
          }

          if (scope === 'defaults') {
            store.defaultLimits = {
              id: 'defaults',
              photoDailyLimit: clampLim(rawArgs.photoDailyLimit, store.defaultLimits.photoDailyLimit),
              videoDailyLimit: clampLim(rawArgs.videoDailyLimit, store.defaultLimits.videoDailyLimit),
              chatDailyLimit: clampLim(rawArgs.chatDailyLimit, store.defaultLimits.chatDailyLimit),
              updatedBy: caller.displayName,
              updatedAt: now,
            };
            saveUsageLimitsStore(store);
            didMutate.dashboard = true;
            const summary = `Updated default limits (photos=${store.defaultLimits.photoDailyLimit}, videos=${store.defaultLimits.videoDailyLimit}, chats=${store.defaultLimits.chatDailyLimit}).`;
            recordAction('Update Default Limits', true, summary);
            return { ok: true, defaultLimits: store.defaultLimits, summary };
          }

          if (scope === 'user') {
            const target = resolveTargetUser(String(rawArgs.targetIdentifier || ''));
            if (!target.ok) {
              recordAction('User Custom Limit', false, target.error);
              return { ok: false, error: target.error };
            }
            const existingCustom = store.userLimitsByUid[target.uid];
            const nextUnlimited =
              rawArgs.unlimited === undefined
                ? existingCustom?.unlimited ?? false
                : Boolean(rawArgs.unlimited);
            const nextPhoto = clampLim(
              rawArgs.photoDailyLimit,
              existingCustom?.photoDailyLimit ?? store.defaultLimits.photoDailyLimit
            );
            const nextVideo = clampLim(
              rawArgs.videoDailyLimit,
              existingCustom?.videoDailyLimit ?? store.defaultLimits.videoDailyLimit
            );
            const nextChat = clampLim(
              rawArgs.chatDailyLimit,
              existingCustom?.chatDailyLimit ?? store.defaultLimits.chatDailyLimit
            );
            if (existingCustom && !caller.isOwner) {
              const lowersExisting =
                (existingCustom.unlimited && !nextUnlimited) ||
                (existingCustom.photoDailyLimit === -1 && nextPhoto !== -1) ||
                (existingCustom.videoDailyLimit === -1 && nextVideo !== -1) ||
                (existingCustom.chatDailyLimit === -1 && nextChat !== -1) ||
                (existingCustom.photoDailyLimit >= 0 && nextPhoto >= 0 && nextPhoto < existingCustom.photoDailyLimit) ||
                (existingCustom.videoDailyLimit >= 0 && nextVideo >= 0 && nextVideo < existingCustom.videoDailyLimit) ||
                (existingCustom.chatDailyLimit >= 0 && nextChat >= 0 && nextChat < existingCustom.chatDailyLimit);
              if (lowersExisting) {
                recordAction('User Custom Limit', false, 'Only Owner can lower gifted custom limits.');
                return { ok: false, error: 'Only Quora (Owner) can reduce or remove gifted custom limits.' };
              }
            }
            const entry = {
              uid: target.uid,
              unlimited: nextUnlimited,
              photoDailyLimit: nextPhoto,
              videoDailyLimit: nextVideo,
              chatDailyLimit: nextChat,
              ...(typeof rawArgs.note === 'string' && rawArgs.note.trim()
                ? { note: rawArgs.note.trim().slice(0, 160) }
                : {}),
              updatedBy: caller.displayName,
              clientUpdatedAt: now,
            };
            store.userLimitsByUid[target.uid] = entry;
            saveUsageLimitsStore(store);
            didMutate.dashboard = true;
            const summary = `Updated limits for ${target.username ? `@${target.username}` : target.displayName} (unlimited=${nextUnlimited}, photos=${nextPhoto}, videos=${nextVideo}, chats=${nextChat}).`;
            recordAction('Set User Limit', true, summary);
            return { ok: true, userLimit: entry, summary };
          }
          recordAction('Set Usage Limits', false, 'Invalid scope.');
          return { ok: false, error: 'Invalid scope; expected defaults, owner, or user.' };
        }

        case 'remove_user_custom_limit': {
          if (!caller.isOwner) {
            recordAction('Remove User Limit', false, 'Only Owner can remove custom limits.');
            return { ok: false, error: 'Only Quora (Owner) can remove gifted custom limits.' };
          }
          const target = resolveTargetUser(String(rawArgs.targetIdentifier || ''));
          if (!target.ok) {
            recordAction('Remove User Limit', false, target.error);
            return { ok: false, error: target.error };
          }
          const store = loadUsageLimitsStore();
          delete store.userLimitsByUid[target.uid];
          saveUsageLimitsStore(store);
          didMutate.dashboard = true;
          const summary = `Removed custom limit for ${target.username ? `@${target.username}` : target.displayName}.`;
          recordAction('Remove User Limit', true, summary);
          return { ok: true, summary };
        }

        case 'reset_user_chat_usage': {
          const rawTarget = String(rawArgs.targetIdentifier || '').trim();
          let targetUid = caller.uid;
          let label = caller.displayName;
          if (rawTarget) {
            const target = resolveTargetUser(rawTarget);
            if (!target.ok) {
              recordAction('Reset Chat Usage', false, target.error);
              return { ok: false, error: target.error };
            }
            targetUid = target.uid;
            label = target.username ? `@${target.username}` : target.displayName;
          }
          const map = loadChatWindowsMap();
          delete map[`uid:${targetUid}`];
          saveChatWindowsMap(map);
          didMutate.dashboard = true;
          const summary = `Reset 12h chat usage counter for ${label}.`;
          recordAction('Reset Chat Usage', true, summary);
          return { ok: true, uid: targetUid, summary };
        }

        case 'set_user_offline_status': {
          if (!fullAdmin) {
            recordAction('Set User Offline Status', false, 'Full Admin Panel access required.');
            return { ok: false, error: 'Full Admin Panel access required.' };
          }
          const target = resolveTargetUser(String(rawArgs.targetIdentifier || ''));
          if (!target.ok) {
            recordAction('Set User Offline Status', false, target.error);
            return { ok: false, error: target.error };
          }
          const forceOffline = Boolean(rawArgs.forceOffline);
          if (forceOffline && (target.isOwnerTarget || isRealOwnerUid(target.uid))) {
            recordAction('Set User Offline Status', false, 'Cannot set a real workspace owner offline.');
            return { ok: false, error: 'Cannot set a real workspace owner offline.' };
          }
          const reason = typeof rawArgs.reason === 'string' ? rawArgs.reason.trim().slice(0, 200) : '';
          const now = Date.now();
          const accounts = loadLocalAccounts();
          const idx = accounts.findIndex((a) => a.uid === target.uid);
          if (idx >= 0) {
            accounts[idx] = {
              ...accounts[idx],
              forceOffline,
              offlineReason: forceOffline ? reason : '',
              updatedAtMs: now,
            };
            saveLocalAccounts(accounts);
          }
          const accessMap = loadServerUserAccessMap();
          accessMap[target.uid] = {
            uid: target.uid,
            forceOffline,
            reason: forceOffline && reason ? reason : undefined,
            updatedBy: caller.displayName,
            clientUpdatedAt: now,
          };
          saveServerUserAccessMap(accessMap);
          didMutate.dashboard = true;
          const targetLabel = target.username ? `@${target.username}` : target.displayName;
          const summary = forceOffline
            ? `Set ${targetLabel} offline${reason ? ` (${reason})` : ''}.`
            : `Brought ${targetLabel} back online.`;
          recordAction(forceOffline ? 'Set User Offline' : 'Set User Online', true, summary);
          return { ok: true, access: accessMap[target.uid], summary };
        }

        case 'grant_user_wallet': {
          if (!fullAdmin) {
            recordAction('Grant Wallet', false, 'Full Admin Panel access required.');
            return { ok: false, error: 'Full Admin Panel access required.' };
          }
          const target = resolveTargetUser(String(rawArgs.targetIdentifier || ''));
          if (!target.ok) {
            recordAction('Grant Wallet', false, target.error);
            return { ok: false, error: target.error };
          }
          const addTokens = Math.max(0, Math.min(1_000_000_000, Math.round(Number(rawArgs.addTokens) || 0)));
          const addPoints = Math.max(0, Math.min(1_000_000_000, Math.round(Number(rawArgs.addPoints) || 0)));
          if (addTokens === 0 && addPoints === 0) {
            recordAction('Grant Wallet', false, 'Need a positive token or point amount.');
            return { ok: false, error: 'Provide a positive addTokens and/or addPoints amount.' };
          }
          const prev = getGuestOrLocalWallet(target.uid);
          if (!target.uid.startsWith('local_')) {
            const nextPoints = Math.min(Number.MAX_SAFE_INTEGER, prev.pointsBalance + addPoints);
            if (addPoints > 0) {
              saveGuestOrLocalWallet(target.uid, { ...prev, pointsBalance: nextPoints });
            }
            const nextPaid = addTokens > 0 ? addPaidTokens(target.uid, addTokens, false) : getPaidTokenBalance(target.uid);
            didMutate.dashboard = true;
            const targetLabel = target.username ? `@${target.username}` : target.displayName;
            const summary = `Granted ${addTokens > 0 ? `${addTokens.toLocaleString()} tokens` : ''}${addTokens > 0 && addPoints > 0 ? ' and ' : ''}${addPoints > 0 ? `${addPoints.toLocaleString()} points` : ''} to ${targetLabel}.`;
            recordAction('Grant Wallet', true, summary);
            return {
              ok: true,
              tokensBalance: prev.tokensBalance + nextPaid,
              pointsBalance: nextPoints,
              summary,
            };
          }
          const next = {
            ...prev,
            tokensBalance: Math.min(Number.MAX_SAFE_INTEGER, prev.tokensBalance + addTokens),
            pointsBalance: Math.min(Number.MAX_SAFE_INTEGER, prev.pointsBalance + addPoints),
          };
          saveGuestOrLocalWallet(target.uid, next);
          didMutate.dashboard = true;
          const targetLabel = target.username ? `@${target.username}` : target.displayName;
          const summary = `Granted ${addTokens > 0 ? `${addTokens.toLocaleString()} tokens` : ''}${addTokens > 0 && addPoints > 0 ? ' and ' : ''}${addPoints > 0 ? `${addPoints.toLocaleString()} points` : ''} to ${targetLabel}.`;
          recordAction('Grant Wallet', true, summary);
          return { ok: true, tokensBalance: next.tokensBalance, pointsBalance: next.pointsBalance, summary };
        }

        case 'create_media_token': {
          if (!fullAdmin) {
            recordAction('Create Media Token', false, 'Full Admin Panel access required.');
            return { ok: false, error: 'Full Admin Panel access required.' };
          }
          const tokenId =
            typeof rawArgs.code === 'string' && rawArgs.code.trim()
              ? rawArgs.code.trim().toUpperCase().replace(/\s+/g, '-').slice(0, 40)
              : `SPK-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
          if (!/^[A-Z0-9_-]{4,40}$/.test(tokenId)) {
            recordAction('Create Media Token', false, 'Invalid token code format.');
            return { ok: false, error: 'Token code must be 4-40 characters using A-Z, 0-9, _, or -.' };
          }
          const map = loadServerMediaTokensMap();
          if (map[tokenId]) {
            recordAction('Create Media Token', false, `Token "${tokenId}" already exists.`);
            return { ok: false, error: `Token "${tokenId}" already exists.` };
          }
          let assignedUid = '';
          let assignedUsername: string | undefined;
          if (typeof rawArgs.targetIdentifier === 'string' && rawArgs.targetIdentifier.trim()) {
            const target = resolveTargetUser(rawArgs.targetIdentifier);
            if (!target.ok) {
              recordAction('Create Media Token', false, target.error);
              return { ok: false, error: target.error };
            }
            assignedUid = target.uid;
            assignedUsername = target.username;
          }
          const now = Date.now();
          const photoAllowance = clampLim(rawArgs.photoAllowance, 0);
          const videoAllowance = clampLim(rawArgs.videoAllowance, 0);
          const record = {
            id: tokenId,
            label:
              typeof rawArgs.label === 'string' && rawArgs.label.trim()
                ? rawArgs.label.trim().slice(0, 80)
                : 'AI Media Access Pass',
            active: true,
            assignedUid,
            ...(assignedUsername ? { assignedUsername } : {}),
            photoAllowance,
            videoAllowance,
            photosUsed: 0,
            videosUsed: 0,
            maxRedemptions: assignedUid
              ? 1
              : Math.max(1, Math.min(50, Math.round(Number(rawArgs.maxRedemptions ?? 1) || 1))),
            redemptionsCount: 0,
            redeemedByUids: [] as string[],
            expiresAtMs: 0,
            ...(typeof rawArgs.note === 'string' && rawArgs.note.trim()
              ? { note: rawArgs.note.trim().slice(0, 160) }
              : {}),
            createdBy: caller.displayName || OWNER_DISPLAY_NAME,
            clientCreatedAt: now,
            clientUpdatedAt: now,
          };
          map[tokenId] = record;
          saveServerMediaTokensMap(map);
          didMutate.dashboard = true;
          const summary = `Created media token ${tokenId} (photos=${photoAllowance}, videos=${videoAllowance}${assignedUsername ? `, for @${assignedUsername}` : ''}).`;
          recordAction('Create Media Token', true, summary);
          return { ok: true, token: record, summary };
        }

        case 'update_media_token': {
          if (!fullAdmin) {
            recordAction('Update Media Token', false, 'Full Admin Panel access required.');
            return { ok: false, error: 'Full Admin Panel access required.' };
          }
          const code = String(rawArgs.code || '').trim().toUpperCase();
          const map = loadServerMediaTokensMap();
          if (!map[code]) {
            recordAction('Update Media Token', false, `Token "${code}" not found.`);
            return { ok: false, error: `Media token "${code}" not found.` };
          }
          if (rawArgs.deleteToken === true) {
            delete map[code];
            saveServerMediaTokensMap(map);
            didMutate.dashboard = true;
            const summary = `Deleted media token ${code}.`;
            recordAction('Delete Media Token', true, summary);
            return { ok: true, summary };
          }
          if (typeof rawArgs.active === 'boolean') {
            map[code] = { ...map[code], active: rawArgs.active, clientUpdatedAt: Date.now() };
            saveServerMediaTokensMap(map);
            didMutate.dashboard = true;
            const summary = `${rawArgs.active ? 'Resumed' : 'Paused'} media token ${code}.`;
            recordAction(rawArgs.active ? 'Resume Media Token' : 'Pause Media Token', true, summary);
            return { ok: true, token: map[code], summary };
          }
          return { ok: false, error: 'Specify active (true/false) or deleteToken: true.' };
        }

        case 'create_redeem_code': {
          if (!fullAdmin) {
            recordAction('Create Redeem Code', false, 'Full Admin Panel access required.');
            return { ok: false, error: 'Full Admin Panel access required.' };
          }
          const code =
            typeof rawArgs.code === 'string' && rawArgs.code.trim()
              ? rawArgs.code.trim().toUpperCase().replace(/\s+/g, '-').slice(0, 40)
              : `GIFT-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
          if (!/^[A-Z0-9_-]{3,40}$/.test(code)) {
            recordAction('Create Redeem Code', false, 'Invalid redeem code format.');
            return { ok: false, error: 'Redeem code must be 3-40 characters (A-Z, 0-9, _, -).' };
          }
          const existing = loadServerRedeemCodes();
          const byId = new Map(existing.map((c) => [c.id, c]));
          const prev = byId.get(code);
          const tokenReward = Math.max(0, Math.min(1_000_000_000, Math.round(Number(rawArgs.tokenReward ?? prev?.tokenReward ?? 0) || 0)));
          const pointsReward = Math.max(0, Math.min(1_000_000_000, Math.round(Number(rawArgs.pointsReward ?? prev?.pointsReward ?? 0) || 0)));
          const maxClaims = Math.max(1, Math.min(5000, Math.round(Number(rawArgs.maxClaims ?? prev?.maxClaims ?? 100) || 100)));
          const entry: ServerRedeemCodeRecord = {
            id: code,
            hintId: prev?.hintId || `hint_${code.length}_${Date.now().toString(36)}`,
            label:
              typeof rawArgs.label === 'string' && rawArgs.label.trim()
                ? rawArgs.label.trim().slice(0, 80)
                : prev?.label || 'Secret Reward Code',
            hint:
              typeof rawArgs.hint === 'string'
                ? rawArgs.hint.trim().slice(0, 180)
                : prev?.hint || '',
            active: rawArgs.active === undefined ? true : Boolean(rawArgs.active),
            tokenReward,
            pointsReward,
            maxClaims,
            expiresAtMs: prev?.expiresAtMs || 0,
            claimedByKeys: prev?.claimedByKeys || [],
            updatedAtMs: Date.now(),
          };
          byId.set(code, entry);
          saveServerRedeemCodes(Array.from(byId.values()));
          didMutate.dashboard = true;
          const summary = `Saved redeem code ${code} (${tokenReward} tokens, ${pointsReward} pts, max ${maxClaims} claims).`;
          recordAction('Save Redeem Code', true, summary);
          return { ok: true, code: entry, summary };
        }

        case 'delete_redeem_code': {
          if (!fullAdmin) {
            recordAction('Delete Redeem Code', false, 'Full Admin Panel access required.');
            return { ok: false, error: 'Full Admin Panel access required.' };
          }
          const code = String(rawArgs.code || '').trim().toUpperCase();
          const existing = loadServerRedeemCodes();
          const next = existing.filter((c) => c.id !== code);
          if (next.length === existing.length) {
            recordAction('Delete Redeem Code', false, `Redeem code "${code}" not found.`);
            return { ok: false, error: `Redeem code "${code}" not found.` };
          }
          saveServerRedeemCodes(next);
          didMutate.dashboard = true;
          const summary = `Deleted redeem code ${code}.`;
          recordAction('Delete Redeem Code', true, summary);
          return { ok: true, summary };
        }

        case 'set_verified_badge': {
          if (!fullAdmin) {
            recordAction('Verified Badge', false, 'Full Admin Panel access required.');
            return { ok: false, error: 'Full Admin Panel access required.' };
          }
          const target = resolveTargetUser(String(rawArgs.targetIdentifier || ''));
          if (!target.ok) {
            recordAction('Verified Badge', false, target.error);
            return { ok: false, error: target.error };
          }
          const grant = Boolean(rawArgs.grant);
          const label =
            typeof rawArgs.label === 'string' && rawArgs.label.trim()
              ? rawArgs.label.trim().slice(0, 40)
              : 'Verified';
          if (!grant && !caller.isOwner) {
            recordAction('Verified Badge', false, 'Only Owner can remove verified badges.');
            return { ok: false, error: 'Only Quora (Owner) can remove a gifted verified badge.' };
          }
          if (!caller.isOwner && label.toLowerCase() === 'verified owner') {
            recordAction('Verified Badge', false, 'Only Owner can grant Verified Owner badge.');
            return { ok: false, error: 'Only Quora (Owner) can grant the Verified Owner badge.' };
          }
          if (!grant && (target.isOwnerTarget || isRealOwnerUid(target.uid))) {
            recordAction('Verified Badge', false, 'Cannot remove a real owner permanent badge.');
            return { ok: false, error: 'Cannot remove a real owner permanent badge.' };
          }
          const now = Date.now();
          const accounts = loadLocalAccounts();
          const idx = accounts.findIndex((a) => a.uid === target.uid);
          if (idx >= 0) {
            accounts[idx] = {
              ...accounts[idx],
              verifiedBadge: grant ? { label, grantedAt: now } : undefined,
              updatedAtMs: now,
            };
            saveLocalAccounts(accounts);
          }
          const badgesMap = loadServerVerifiedBadgesMap();
          if (grant) {
            badgesMap[target.uid] = {
              uid: target.uid,
              label,
              grantedByUid: caller.uid,
              clientCreatedAt: now,
            };
          } else {
            delete badgesMap[target.uid];
          }
          saveServerVerifiedBadgesMap(badgesMap);
          const profilesMap = loadPublicProfilesMap();
          if (profilesMap[target.uid]) {
            profilesMap[target.uid] = {
              ...profilesMap[target.uid],
              ...(grant ? { verifiedLabel: label } : { verifiedLabel: undefined }),
              updatedAtMs: now,
            };
            savePublicProfilesMap(profilesMap);
          }
          didMutate.dashboard = true;
          const targetLabel = target.username ? `@${target.username}` : target.displayName;
          const summary = grant
            ? `Granted "${label}" badge to ${targetLabel}.`
            : `Removed verified badge from ${targetLabel}.`;
          recordAction(grant ? 'Grant Verified Badge' : 'Remove Verified Badge', true, summary);
          return { ok: true, summary };
        }

        case 'gift_or_revoke_admin': {
          if (!fullAdmin) {
            recordAction('Admin Access', false, 'Full Admin Panel access required.');
            return { ok: false, error: 'Unlock all Admin Panel features to manage gifted Admin access.' };
          }
          const target = resolveTargetUser(String(rawArgs.targetIdentifier || ''));
          if (!target.ok) {
            recordAction('Admin Access', false, target.error);
            return { ok: false, error: target.error };
          }
          const grant = Boolean(rawArgs.grant);
          if (grant) {
            if (
              isRevokedAdminIdentity({
                uid: target.uid,
                displayName: target.displayName,
                username: target.username,
              })
            ) {
              recordAction('Gift Admin Access', false, 'That account is permanently revoked from Admin Panel access.');
              return { ok: false, error: 'That account has been revoked from Admin Panel access.' };
            }
            if (target.isOwnerTarget || isRealOwnerUid(target.uid)) {
              recordAction('Gift Admin Access', false, 'Target is already a real workspace owner.');
              return { ok: false, error: `${target.displayName} is already a real workspace owner.` };
            }
            const gifts = loadAdminGiftsMap();
            gifts[target.uid] = {
              recipientUid: target.uid,
              recipientName: target.displayName,
              ...(target.username ? { recipientUsername: target.username } : {}),
              giftedBy: caller.displayName || OWNER_DISPLAY_NAME,
              canGift: false,
              ...(typeof rawArgs.note === 'string' && rawArgs.note.trim()
                ? { note: rawArgs.note.trim().slice(0, 160) }
                : {}),
              clientCreatedAt: Date.now(),
            };
            saveAdminGiftsMap(gifts);
            didMutate.dashboard = true;
            const summary = `Gifted Admin Panel access to ${target.username ? `@${target.username}` : target.displayName}.`;
            recordAction('Gift Admin Access', true, summary);
            return { ok: true, summary };
          }
          if (!caller.isOwner) {
            recordAction('Revoke Admin Access', false, 'Only Owner can revoke gifted Admin access.');
            return { ok: false, error: 'Only Quora (Owner) can remove gifted Admin Panel access.' };
          }
          if (target.isOwnerTarget || isRealOwnerUid(target.uid)) {
            recordAction('Revoke Admin Access', false, 'Cannot revoke a real workspace owner.');
            return { ok: false, error: 'Cannot revoke a real workspace owner.' };
          }
          const gifts = loadAdminGiftsMap();
          delete gifts[target.uid];
          saveAdminGiftsMap(gifts);
          if (!getActiveAdminPass(target.uid)) {
            const unlocks = loadAdminFeatureUnlocksMap();
            if (unlocks[target.uid]) {
              delete unlocks[target.uid];
              saveAdminFeatureUnlocksMap(unlocks);
            }
          }
          didMutate.dashboard = true;
          const summary = `Revoked gifted Admin Panel access from ${target.username ? `@${target.username}` : target.displayName}.`;
          recordAction('Revoke Admin Access', true, summary);
          return { ok: true, summary };
        }

        case 'send_mail': {
          const rawRecipient = String(rawArgs.recipientIdentifier || 'ALL').trim();
          const subject = typeof rawArgs.subject === 'string' ? rawArgs.subject.trim().slice(0, 120) : '';
          const messageBody = typeof rawArgs.body === 'string' ? rawArgs.body.trim().slice(0, 4000) : '';
          if (!subject || !messageBody) {
            recordAction('Send Mail', false, 'Subject and body are required.');
            return { ok: false, error: 'Both subject and body are required to send mail.' };
          }
          let recipientUid = 'ALL';
          let recipientLabel = 'All Users';
          if (rawRecipient.toUpperCase() !== 'ALL' && rawRecipient.toLowerCase() !== 'all users' && rawRecipient.toLowerCase() !== 'everyone') {
            const target = resolveTargetUser(rawRecipient);
            if (!target.ok) {
              recordAction('Send Mail', false, target.error);
              return { ok: false, error: target.error };
            }
            recipientUid = target.uid;
            recipientLabel = target.username ? `@${target.username}` : target.displayName;
          }
          const now = Date.now();
          const record: ServerUserMailRecord = {
            id: `mail_${now}_${crypto.randomBytes(4).toString('hex')}`,
            recipientUid,
            recipientLabel,
            senderName: caller.isOwner ? `${OWNER_DISPLAY_NAME} (Owner)` : 'Spark Admin',
            senderUid: caller.uid,
            subject,
            body: messageBody,
            readByKeys: [],
            clientCreatedAt: now,
          };
          const all = loadServerMails();
          all.push(record);
          saveServerMails(all);
          didMutate.dashboard = true;
          const summary = `Sent mail "${subject}" to ${recipientLabel}.`;
          recordAction('Send Mail', true, summary);
          return { ok: true, mail: record, summary };
        }

        case 'delete_announcement': {
          const rawId = String(rawArgs.announcementId || '').trim();
          const all = loadServerAnnouncementsList();
          if (all.length === 0) {
            recordAction('Delete Announcement', false, 'No announcements to delete.');
            return { ok: false, error: 'There are no announcements in history.' };
          }
          const targetId = rawId.toUpperCase() === 'LATEST' ? all[0].id : rawId;
          const next = all.filter((a) => a.id !== targetId);
          if (next.length === all.length) {
            recordAction('Delete Announcement', false, `Announcement "${rawId}" not found.`);
            return { ok: false, error: `Announcement "${rawId}" not found.` };
          }
          saveServerAnnouncementsList(next);
          didMutate.dashboard = true;
          const summary = `Deleted announcement ${targetId}.`;
          recordAction('Delete Announcement', true, summary);
          return { ok: true, summary };
        }

        case 'delete_mail': {
          const rawId = String(rawArgs.mailId || '').trim();
          const all = loadServerMails();
          if (all.length === 0) {
            recordAction('Delete Mail', false, 'No sent mails to delete.');
            return { ok: false, error: 'There are no sent mails to delete.' };
          }
          const targetId = rawId.toUpperCase() === 'LATEST' ? all[all.length - 1].id : rawId;
          const next = all.filter((m) => m.id !== targetId);
          if (next.length === all.length) {
            recordAction('Delete Mail', false, `Mail "${rawId}" not found.`);
            return { ok: false, error: `Mail "${rawId}" not found.` };
          }
          saveServerMails(next);
          didMutate.dashboard = true;
          const summary = `Deleted mail ${targetId}.`;
          recordAction('Delete Mail', true, summary);
          return { ok: true, summary };
        }

        default:
          return { ok: false, error: `Unknown tool: ${name}` };
      }
    };

    const senderIdentity = resolveAdminSenderInfo(caller);
    const systemInstruction = [
      'You are Quora AI Owner Bot — the autonomous operations assistant inside the Admin Panel and Admin Abuse Console.',
      `Active caller: ${senderIdentity.name} (${caller.isOwner ? 'Verified Owner — full permissions' : fullAdmin ? 'Full-feature Admin' : 'Standard Admin — limited permissions'}).`,
      `Tone: ${tone}.`,
      '',
      'EXACT EXECUTION RULES:',
      '- Execute EVERY exact Admin Panel or Admin Abuse task the owner asks for immediately using the provided tools.',
      '- Execute ONLY what the owner asked for — never run extra unrequested changes or turn unrelated settings on/off.',
      '- When the owner says to announce something (e.g. "announce hello" or "say hello in announcement"), call send_chat_announcement with the exact requested text so it appears at the top and in chats with their name and verification badge (e.g. "Sm5nix [Verified]: hello").',
      '- If the owner specifically asks to change the top workspace banner text, call update_workspace_config with announcementBanner.',
      '- If a user asks for multiple tasks in one command (e.g. "start admin abuse for 30 min, set 5x boost, and announce it"), execute ALL of them in sequence.',
      '- If the owner references a user by display name or partial handle and you are unsure, call list_users first to find their exact @username/UID.',
      '- If the owner asks a question or asks to draft text (not execute a change), answer directly or use only read-only tools (get_workspace_status / list_users).',
      '- If a required detail is genuinely missing (like which user to ban/grant or what multiplier value to set), ask one brief clarifying question instead of guessing.',
      '- After executing tools, report concisely and accurately what was done with exact values (codes, durations, multipliers, usernames). Never claim a task succeeded if the tool returned ok: false.',
    ].join('\n');

    const priorTurns: Array<{ type: 'user_input' | 'model_output'; content: Array<{ type: 'text'; text: string }> }> = [];
    for (const h of rawHistory.slice(-8)) {
      if (!h || typeof h !== 'object') continue;
      const role = (h as { role?: unknown }).role;
      const text = typeof (h as { text?: unknown }).text === 'string'
        ? (h as { text: string }).text.trim().slice(0, 1200)
        : '';
      if (!text) continue;
      if (role === 'user') {
        priorTurns.push({ type: 'user_input', content: [{ type: 'text', text }] });
      } else if (role === 'model') {
        priorTurns.push({ type: 'model_output', content: [{ type: 'text', text }] });
      }
    }

    const userPromptText = `${context ? `Optional context/tone notes:\n${context}\n\n` : ''}${question}`;

    try {
      const ai = getAIClient();
      const inputSteps: unknown[] = [
        ...priorTurns,
        { type: 'user_input', content: [{ type: 'text', text: userPromptText }] },
      ];

      let modelToUse = 'gemini-helium';
      let finalAnswer = '';

      for (let round = 0; round < 5; round++) {
        let interaction: {
          steps?: Array<Record<string, unknown>>;
          output_text?: string;
        };
        try {
          interaction = (await withTimeout(
            ai.interactions.create({
              model: modelToUse,
              input: inputSteps,
              system_instruction: systemInstruction,
              tools: ownerBotTools,
              store: false,
            } as Parameters<typeof ai.interactions.create>[0]),
            18000
          )) as { steps?: Array<Record<string, unknown>>; output_text?: string };
        } catch (modelErr) {
          if (modelToUse !== SPARK_MODEL && round === 0) {
            modelToUse = SPARK_MODEL;
            interaction = (await withTimeout(
              ai.interactions.create({
                model: modelToUse,
                input: inputSteps,
                system_instruction: systemInstruction,
                tools: ownerBotTools,
                store: false,
              } as Parameters<typeof ai.interactions.create>[0]),
              18000
            )) as { steps?: Array<Record<string, unknown>>; output_text?: string };
          } else {
            throw modelErr;
          }
        }

        const steps = Array.isArray(interaction.steps) ? interaction.steps : [];
        const functionCalls = steps.filter(
          (s) => s && s.type === 'function_call' && typeof s.name === 'string'
        ) as Array<{ id?: string; name: string; arguments?: Record<string, unknown> }>;

        if (functionCalls.length === 0) {
          finalAnswer = (interaction.output_text ?? '').trim();
          break;
        }

        inputSteps.push(...steps);

        const resultSteps: Array<{
          type: 'function_result';
          call_id: string;
          name: string;
          result: string;
        }> = [];
        for (const call of functionCalls) {
          const safeArgs =
            call.arguments && typeof call.arguments === 'object'
              ? call.arguments
              : {};
          const output = await executeTool(call.name, safeArgs);
          resultSteps.push({
            type: 'function_result',
            call_id: String(call.id || `${call.name}_${Date.now()}`),
            name: call.name,
            result: JSON.stringify(output),
          });
        }
        inputSteps.push(...resultSteps);
      }

      if (!finalAnswer) {
        finalAnswer =
          executedActions.length > 0
            ? executedActions
                .map((a) => `${a.ok ? 'Done' : 'Blocked'}: ${a.summary}`)
                .join('\n')
            : 'Ready. Tell me any Admin Panel or Admin Abuse task and I will execute it right away.';
      }

      return {
        answer: finalAnswer,
        executedActions,
        didMutate,
      };
    } catch (err) {
      const formatted = formatGeminiError(err, 'chat');
      const wrapped = new Error(formatted.message) as Error & { status?: number };
      wrapped.status = formatted.status;
      throw wrapped;
    }
  };

  // Recover any stale running tasks from a previous server restart
  {
    const initialTasks = loadScheduledOwnerTasks();
    let changed = false;
    const recovered = initialTasks.map((t) => {
      if (t.status === 'running') {
        changed = true;
        return {
          ...t,
          status: 'failed' as const,
          completedAtMs: Date.now(),
          error: 'Interrupted by server restart before completion.',
        };
      }
      return t;
    });
    if (changed) saveScheduledOwnerTasks(recovered);
  }

  const runningScheduledTaskIds = new Set<string>();

  const buildCallerFromScheduledTask = (
    task: ServerScheduledOwnerTaskRecord
  ): VerifiedAdminCaller | null => {
    if (
      isRevokedAdminIdentity({
        uid: task.createdByUid,
        displayName: task.createdByName,
      })
    ) {
      return null;
    }
    const localAccounts = loadLocalAccounts();
    const localMatch = localAccounts.find((a) => a.uid === task.createdByUid);
    if (localMatch && isLocalOwnerAccount(localMatch)) {
      return {
        uid: localMatch.uid,
        displayName: sanitizeDisplayNameOnly(localMatch.displayName, OWNER_DISPLAY_NAME),
        username: localMatch.username,
        isOwner: true,
        isGiftedAdmin: false,
        allFeaturesUnlocked: true,
        adminPassExpiresAtMs: null,
        isLocalAccount: true,
        idToken: '',
      };
    }
    if (isRealOwnerUid(task.createdByUid)) {
      const profile = loadPublicProfilesMap()[task.createdByUid];
      return {
        uid: task.createdByUid,
        displayName: sanitizeDisplayNameOnly(profile?.displayName || task.createdByName, 'Sm5nix'),
        isOwner: true,
        isGiftedAdmin: false,
        allFeaturesUnlocked: true,
        adminPassExpiresAtMs: null,
        isLocalAccount: false,
        idToken: '',
      };
    }
    if (localMatch?.forceOffline) return null;
    const giftsMap = loadAdminGiftsMap();
    const activePass = getActiveAdminPass(task.createdByUid);
    if (!giftsMap[task.createdByUid] && !activePass) return null;
    const featureUnlocks = loadAdminFeatureUnlocksMap();
    const profile = loadPublicProfilesMap()[task.createdByUid];
    return {
      uid: task.createdByUid,
      displayName: sanitizeDisplayNameOnly(
        localMatch?.displayName || profile?.displayName || task.createdByName,
        'Admin'
      ),
      username: localMatch?.username || profile?.username,
      isOwner: false,
      isGiftedAdmin: true,
      allFeaturesUnlocked: Boolean(featureUnlocks[task.createdByUid]),
      adminPassExpiresAtMs: activePass?.expiresAtMs ?? null,
      isLocalAccount: Boolean(localMatch),
      idToken: '',
    };
  };

  const runScheduledOwnerTaskById = async (
    taskId: string,
    overrideCaller?: VerifiedAdminCaller
  ): Promise<ServerScheduledOwnerTaskRecord | null> => {
    if (runningScheduledTaskIds.has(taskId)) {
      return loadScheduledOwnerTasks().find((t) => t.id === taskId) || null;
    }
    const list = loadScheduledOwnerTasks();
    const idx = list.findIndex((t) => t.id === taskId);
    if (idx < 0) return null;
    const task = list[idx];
    if (task.status !== 'pending') return task;

    const liveCaller = overrideCaller || buildCallerFromScheduledTask(task);
    if (!liveCaller) {
      const failed: ServerScheduledOwnerTaskRecord = {
        ...task,
        status: 'failed',
        completedAtMs: Date.now(),
        error: 'Creator no longer has valid admin access to run this scheduled task.',
      };
      list[idx] = failed;
      saveScheduledOwnerTasks(list);
      return failed;
    }

    runningScheduledTaskIds.add(taskId);
    try {
      const startedAtMs = Date.now();
      const runningRecord: ServerScheduledOwnerTaskRecord = {
        ...task,
        status: 'running',
        startedAtMs,
      };
      const startList = loadScheduledOwnerTasks();
      const startIdx = startList.findIndex((t) => t.id === taskId);
      if (startIdx >= 0) {
        startList[startIdx] = runningRecord;
        saveScheduledOwnerTasks(startList);
      }

      const result = await executeOwnerBotCommand(liveCaller, {
        question: task.question,
        tone: task.tone,
        context: task.context,
      });

      const finished: ServerScheduledOwnerTaskRecord = {
        ...runningRecord,
        status: 'completed',
        completedAtMs: Date.now(),
        answer: result.answer,
        executedActions: result.executedActions,
        didMutate: result.didMutate,
      };
      const doneList = loadScheduledOwnerTasks();
      const doneIdx = doneList.findIndex((t) => t.id === taskId);
      if (doneIdx >= 0) {
        doneList[doneIdx] = finished;
        saveScheduledOwnerTasks(doneList);
      }
      return finished;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Scheduled task failed.';
      const failed: ServerScheduledOwnerTaskRecord = {
        ...task,
        status: 'failed',
        completedAtMs: Date.now(),
        error: message,
      };
      const failList = loadScheduledOwnerTasks();
      const failIdx = failList.findIndex((t) => t.id === taskId);
      if (failIdx >= 0) {
        failList[failIdx] = failed;
        saveScheduledOwnerTasks(failList);
      }
      return failed;
    } finally {
      runningScheduledTaskIds.delete(taskId);
    }
  };

  setInterval(() => {
    const now = Date.now();
    const dueIds = loadScheduledOwnerTasks()
      .filter((t) => t.status === 'pending' && t.scheduledForMs <= now && !runningScheduledTaskIds.has(t.id))
      .sort((a, b) => a.scheduledForMs - b.scheduledForMs)
      .slice(0, 3)
      .map((t) => t.id);
    for (const id of dueIds) {
      void runScheduledOwnerTaskById(id);
    }
  }, 2000).unref();

  const resolveScheduledTimeFromBody = (body: {
    scheduledForMs?: unknown;
    delaySeconds?: unknown;
  }): { scheduledForMs: number | null; error?: string } => {
    const now = Date.now();
    const maxFutureMs = now + 365 * 24 * 60 * 60 * 1000;
    if (body.delaySeconds !== undefined && body.delaySeconds !== null && body.delaySeconds !== '') {
      const secs = Number(body.delaySeconds);
      if (!Number.isFinite(secs) || secs < 1 || secs > 365 * 24 * 60 * 60) {
        return { scheduledForMs: null, error: 'Delay must be between 1 second and 365 days.' };
      }
      return { scheduledForMs: now + Math.round(secs * 1000) };
    }
    if (body.scheduledForMs !== undefined && body.scheduledForMs !== null && body.scheduledForMs !== '') {
      const ts = Number(body.scheduledForMs);
      if (!Number.isFinite(ts) || ts < now - 10_000 || ts > maxFutureMs) {
        return { scheduledForMs: null, error: 'Pick a valid future date and time (up to 1 year ahead).' };
      }
      return { scheduledForMs: Math.max(now + 1000, Math.round(ts)) };
    }
    return { scheduledForMs: null };
  };

  app.get('/api/admin/owner-bot/schedules', async (req: Request, res: Response) => {
    const caller = await verifyAdminCaller(req);
    if (!caller) {
      res.status(403).json({ error: 'Admin access required for scheduled Owner Bot tasks.' });
      return;
    }
    const all = loadScheduledOwnerTasks()
      .sort((a, b) => {
        if (a.status === 'pending' && b.status !== 'pending') return -1;
        if (a.status !== 'pending' && b.status === 'pending') return 1;
        if (a.status === 'pending' && b.status === 'pending') {
          return a.scheduledForMs - b.scheduledForMs;
        }
        return (b.completedAtMs || b.createdAtMs) - (a.completedAtMs || a.createdAtMs);
      })
      .slice(0, 50);
    res.json({ tasks: all, serverNowMs: Date.now() });
  });

  app.post('/api/admin/owner-bot/schedules', async (req: Request, res: Response) => {
    const caller = await verifyAdminCaller(req);
    if (!caller) {
      res.status(403).json({ error: 'Admin access required to schedule Owner Bot tasks.' });
      return;
    }
    const body = (req.body || {}) as {
      question?: unknown;
      tone?: unknown;
      context?: unknown;
      scheduledForMs?: unknown;
      delaySeconds?: unknown;
    };
    const question =
      typeof body.question === 'string' ? body.question.trim().slice(0, 2000) : '';
    const tone =
      typeof body.tone === 'string' && body.tone.trim()
        ? body.tone.trim().slice(0, 80)
        : undefined;
    const context =
      typeof body.context === 'string' && body.context.trim()
        ? body.context.trim().slice(0, 1000)
        : undefined;
    if (question.length < 2) {
      res.status(400).json({ error: 'Enter a command for Quora AI Owner Bot to schedule.' });
      return;
    }
    const resolvedTime = resolveScheduledTimeFromBody(body);
    if (resolvedTime.error || !resolvedTime.scheduledForMs) {
      res.status(400).json({ error: resolvedTime.error || 'Enter a scheduled time or delay.' });
      return;
    }
    const senderInfo = resolveAdminSenderInfo(caller);
    const task: ServerScheduledOwnerTaskRecord = {
      id: `obot_${crypto.randomUUID().slice(0, 12)}`,
      question,
      ...(context ? { context } : {}),
      ...(tone ? { tone } : {}),
      scheduledForMs: resolvedTime.scheduledForMs,
      status: 'pending',
      createdByUid: caller.uid,
      createdByName: senderInfo.name,
      createdByIsOwner: caller.isOwner,
      createdByFullAdmin: hasFullAdminPrivileges(caller),
      createdAtMs: Date.now(),
    };
    const list = loadScheduledOwnerTasks();
    list.unshift(task);
    saveScheduledOwnerTasks(list);
    res.json({ task, serverNowMs: Date.now() });
  });

  app.post('/api/admin/owner-bot/schedules/:id/run-now', async (req: Request, res: Response) => {
    const caller = await verifyAdminCaller(req);
    if (!caller) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const taskId = String(req.params.id || '').trim();
    const existing = loadScheduledOwnerTasks().find((t) => t.id === taskId);
    if (!existing) {
      res.status(404).json({ error: 'Scheduled task not found.' });
      return;
    }
    const updated = await runScheduledOwnerTaskById(taskId, caller);
    res.json({ task: updated, serverNowMs: Date.now() });
  });

  app.delete('/api/admin/owner-bot/schedules/:id', async (req: Request, res: Response) => {
    const caller = await verifyAdminCaller(req);
    if (!caller) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const taskId = String(req.params.id || '').trim();
    const list = loadScheduledOwnerTasks();
    const next = list.filter((t) => t.id !== taskId);
    if (next.length === list.length) {
      res.status(404).json({ error: 'Scheduled task not found.' });
      return;
    }
    saveScheduledOwnerTasks(next);
    res.json({ ok: true });
  });

  app.post('/api/admin/owner-bot', async (req: Request, res: Response) => {
    const caller = await verifyAdminCaller(req);
    if (!caller) {
      res.status(403).json({ error: 'Admin access required for Quora AI Owner Bot.' });
      return;
    }

    const body = (req.body || {}) as {
      question?: unknown;
      tone?: unknown;
      context?: unknown;
      history?: unknown;
      scheduledForMs?: unknown;
      delaySeconds?: unknown;
    };
    const question =
      typeof body.question === 'string' ? body.question.trim().slice(0, 2000) : '';
    const tone =
      typeof body.tone === 'string' && body.tone.trim()
        ? body.tone.trim().slice(0, 80)
        : undefined;
    const context =
      typeof body.context === 'string' ? body.context.trim().slice(0, 1000) : '';
    const rawHistory = Array.isArray(body.history) ? body.history : [];

    if (!question) {
      res.status(400).json({ error: 'Enter a command or question for Quora AI Owner Bot.' });
      return;
    }

    const resolvedTime = resolveScheduledTimeFromBody(body);
    if (resolvedTime.error) {
      res.status(400).json({ error: resolvedTime.error });
      return;
    }
    if (resolvedTime.scheduledForMs) {
      const senderInfo = resolveAdminSenderInfo(caller);
      const task: ServerScheduledOwnerTaskRecord = {
        id: `obot_${crypto.randomUUID().slice(0, 12)}`,
        question,
        ...(context ? { context } : {}),
        ...(tone ? { tone } : {}),
        scheduledForMs: resolvedTime.scheduledForMs,
        status: 'pending',
        createdByUid: caller.uid,
        createdByName: senderInfo.name,
        createdByIsOwner: caller.isOwner,
        createdByFullAdmin: hasFullAdminPrivileges(caller),
        createdAtMs: Date.now(),
      };
      const list = loadScheduledOwnerTasks();
      list.unshift(task);
      saveScheduledOwnerTasks(list);
      res.json({
        answer: `Scheduled for ${new Date(task.scheduledForMs).toLocaleString()}. It will run automatically when that time arrives.`,
        executedActions: [],
        didMutate: {
          workspaceConfig: false,
          abuse: false,
          earningsBoost: false,
          dashboard: false,
        },
        scheduledTask: task,
      });
      return;
    }

    try {
      const result = await executeOwnerBotCommand(caller, {
        question,
        tone,
        context,
        history: rawHistory,
      });
      res.json(result);
    } catch (err) {
      const status = (err as { status?: number })?.status || 500;
      const message = err instanceof Error ? err.message : 'Unable to run Quora AI Owner Bot.';
      res.status(status).json({ error: message });
    }
  });

  app.get('/api/admin/earnings-boost', async (req: Request, res: Response) => {
    const adminCaller = await verifyAdminCaller(req);
    if (!adminCaller) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    res.json({ earningsBoost: getActiveEarningsBoostState() });
  });

  app.post('/api/admin/earnings-boost', async (req: Request, res: Response) => {
    const adminCaller = await verifyAdminCaller(req);
    if (!hasFullAdminPrivileges(adminCaller)) {
      res.status(403).json({
        error: 'Unlock all Admin Panel features to change the Global Earnings Multiplier.',
      });
      return;
    }
    const body = (req.body || {}) as {
      enabled?: unknown;
      multiplier?: unknown;
      unlimited?: unknown;
      durationMinutes?: unknown;
      note?: unknown;
    };
    const enabled = Boolean(body.enabled);
    const rawMult = Number(body.multiplier ?? 1);
    if (enabled && (!Number.isFinite(rawMult) || rawMult < 0.1 || rawMult > 1000)) {
      res.status(400).json({
        error: 'Earnings multiplier must be between 0.1x and 1000x (e.g. 0.5 or 2).',
      });
      return;
    }
    const multiplier = enabled ? sanitizeEarningsMultiplier(rawMult) : 1;
    const unlimited = Boolean(body.unlimited);
    const durationMins = Math.max(1, Math.min(43200, Math.round(Number(body.durationMinutes ?? 15) || 15)));
    const now = Date.now();
    const expiresAtMs = enabled && !unlimited ? now + durationMins * 60 * 1000 : 0;
    const note = typeof body.note === 'string' ? body.note.trim().slice(0, 120) : '';

    const saved: ServerEarningsBoostRecord = {
      enabled,
      multiplier,
      unlimited: enabled ? unlimited : true,
      expiresAtMs,
      note: enabled ? note : '',
      updatedBy: adminCaller.displayName || 'Quora',
      updatedAtMs: now,
    };
    saveEarningsBoostRecord(saved);
    res.json({
      ok: true,
      earningsBoost: getActiveEarningsBoostState(),
    });
  });

  app.get('/api/admin-abuse/status', async (req: Request, res: Response) => {
    const localCaller = verifyLocalSparkBearerToken(req);
    const firebaseCaller = !localCaller ? await verifyFirebaseBearerToken(req) : null;
    const isOwner = Boolean(
      localCaller ? isLocalOwnerAccount(localCaller.record) : firebaseCaller?.isVerifiedOwner
    );
    const state = await getServerAdminAbuseState();
    const guestSessionKey = localCaller
      ? localCaller.record.uid
      : firebaseCaller?.uid
        ? firebaseCaller.uid
        : getGuestSessionKey(req);
    const gWallet = getGuestOrLocalWallet(guestSessionKey);
    const {
      skinMultiplier,
      boostMultiplier,
      boostState,
      effectiveMultiplier,
    } = getEffectiveActorMultiplier(guestSessionKey, isOwner);
    res.json({
      ...state,
      bonusTokensAmount: 0,
      bonusPointsAmount: applyTokenMultiplier(2, effectiveMultiplier, true),
      activeMultiplier: effectiveMultiplier,
      skinMultiplier,
      boostMultiplier,
      earningsBoost: boostState,
      guestTokensBalance: gWallet.tokensBalance,
      guestPointsBalance: gWallet.pointsBalance,
      guestClaimed: Boolean(state.eventId && gWallet.claimedEventIds.includes(state.eventId)),
    });
  });

  app.post('/api/admin-abuse/claim', async (req: Request, res: Response) => {
    const caller = await requireOnlineUser(req, res);
    if (caller === 'offline') return;

    const state = await getServerAdminAbuseState();
    if (!state.active || !state.eventId) {
      res.status(403).json({
        error: 'Admin Abuse is not active right now. Scheduled every Saturday 5:00–6:00 PM PT.',
      });
      return;
    }

    const actorKey = caller?.uid ? caller.uid : getGuestSessionKey(req);
    const isOwner = Boolean(caller?.isVerifiedOwner);
    const result = claimGuestAbuseTokens(actorKey, state.eventId, isOwner);
    const isFirebaseCaller = Boolean(caller?.uid && !caller.isLocalAccount);
    res.json({
      ok: true,
      eventId: state.eventId,
      granted: result.granted,
      tokensBalance: result.tokensBalance,
      pointsBalance: result.pointsBalance,
      tokensAdded: result.tokensAdded,
      pointsAdded: result.pointsAdded,
      multiplierApplied: result.multiplierApplied,
      claimedEventIds: result.claimedEventIds,
      ...(isFirebaseCaller
        ? {
            paidTokensBalance: getPaidTokenBalance(actorKey),
            serverBonusPointsBalance: result.pointsBalance,
            useFirestoreWallet: false,
          }
        : {}),
    });
  });

  app.post('/api/admin-abuse/activity', async (req: Request, res: Response) => {
    const caller = await requireOnlineUser(req, res);
    if (caller === 'offline') return;

    const state = await getServerAdminAbuseState();
    if (!state.active) {
      res.status(403).json({ error: 'Admin Abuse is not active right now.' });
      return;
    }

    const actorKey = caller?.uid ? caller.uid : getGuestSessionKey(req);
    const isOwner = Boolean(caller?.isVerifiedOwner);
    const result = awardGuestAbuseActivityPoints(actorKey, isOwner);
    res.json({
      ok: true,
      pointsAdded: result.pointsAdded,
      pointsBalance: result.pointsBalance,
      serverBonusPointsBalance: result.pointsBalance,
      multiplierApplied: result.multiplierApplied,
    });
  });

  app.get('/api/arcade/match/status', async (req: Request, res: Response) => {
    const now = Date.now();
    const identity = await resolveChatWindowIdentity(req);
    const walletKey = identity.uid ? identity.uid : getGuestSessionKey(req);
    const entry = getActiveArcadeMatchWindowForActor(walletKey, now);
    const wallet = getGuestOrLocalWallet(walletKey);
    const remainingMs = entry.resetAtMs > now ? entry.resetAtMs - now : 0;
    const canPlay = entry.matchesPlayed < ARCADE_MAX_MATCHES_PER_WINDOW || remainingMs <= 0;

    res.json({
      canPlay,
      matchesPlayed: canPlay ? 0 : entry.matchesPlayed,
      maxMatches: ARCADE_MAX_MATCHES_PER_WINDOW,
      coinsPerMatch: ARCADE_COINS_PER_MATCH,
      activeGameId: canPlay ? null : entry.lastGameId || null,
      lastPlayedAtMs: entry.lastPlayedAtMs,
      resetAtMs: canPlay ? 0 : entry.resetAtMs,
      remainingMs: canPlay ? 0 : remainingMs,
      resetIntervalMs: ARCADE_RESET_INTERVAL_MS,
      pointsBalance: wallet.pointsBalance,
      serverNowMs: now,
    });
  });

  app.post('/api/arcade/match/play', async (req: Request, res: Response) => {
    const caller = await requireOnlineUser(req, res);
    if (caller === 'offline') return;

    const now = Date.now();
    const body = (req.body || {}) as { gameId?: unknown };
    const rawGameId = typeof body.gameId === 'string' ? body.gameId.trim().toLowerCase() : '';
    const gameId = ALLOWED_ARCADE_GAME_IDS.has(rawGameId) ? rawGameId : '';
    if (!gameId) {
      res.status(400).json({ error: 'Invalid arcade game selected.' });
      return;
    }

    const walletKey = caller?.uid ? caller.uid : getGuestSessionKey(req);
    const map = loadArcadeMatchWindowsMap();
    const existing = map[walletKey];
    const activeWindow =
      existing &&
      Number.isFinite(existing.resetAtMs) &&
      existing.resetAtMs > now &&
      Math.max(0, Math.round(Number(existing.matchesPlayed) || 0)) >=
        ARCADE_MAX_MATCHES_PER_WINDOW;

    if (activeWindow) {
      const remainingMs = Math.max(0, existing.resetAtMs - now);
      const wallet = getGuestOrLocalWallet(walletKey);
      res.status(429).json({
        ok: false,
        granted: false,
        coinsAdded: 0,
        error: `You already played your arcade match. Next match reloads in ${formatArcadeCooldown(remainingMs)}.`,
        canPlay: false,
        matchesPlayed: ARCADE_MAX_MATCHES_PER_WINDOW,
        maxMatches: ARCADE_MAX_MATCHES_PER_WINDOW,
        coinsPerMatch: ARCADE_COINS_PER_MATCH,
        activeGameId: existing.lastGameId || null,
        lastPlayedAtMs: existing.lastPlayedAtMs || 0,
        resetAtMs: existing.resetAtMs,
        remainingMs,
        resetIntervalMs: ARCADE_RESET_INTERVAL_MS,
        pointsBalance: wallet.pointsBalance,
        serverNowMs: now,
      });
      return;
    }

    const nextResetAtMs = now + ARCADE_RESET_INTERVAL_MS;
    map[walletKey] = {
      matchesPlayed: ARCADE_MAX_MATCHES_PER_WINDOW,
      lastGameId: gameId,
      lastPlayedAtMs: now,
      resetAtMs: nextResetAtMs,
      updatedAtMs: now,
    };
    saveArcadeMatchWindowsMap(map);

    const prevWallet = getGuestOrLocalWallet(walletKey);
    const nextPoints = Math.min(
      Number.MAX_SAFE_INTEGER,
      prevWallet.pointsBalance + ARCADE_COINS_PER_MATCH
    );
    saveGuestOrLocalWallet(walletKey, {
      ...prevWallet,
      pointsBalance: nextPoints,
    });

    res.json({
      ok: true,
      granted: true,
      coinsAdded: ARCADE_COINS_PER_MATCH,
      canPlay: false,
      matchesPlayed: ARCADE_MAX_MATCHES_PER_WINDOW,
      maxMatches: ARCADE_MAX_MATCHES_PER_WINDOW,
      coinsPerMatch: ARCADE_COINS_PER_MATCH,
      activeGameId: gameId,
      lastPlayedAtMs: now,
      resetAtMs: nextResetAtMs,
      remainingMs: ARCADE_RESET_INTERVAL_MS,
      resetIntervalMs: ARCADE_RESET_INTERVAL_MS,
      pointsBalance: nextPoints,
      serverNowMs: now,
    });
  });

  app.get('/api/payments/status', (_req: Request, res: Response) => {
    const stripeKey = (process.env.STRIPE_SECRET_KEY || '').trim();
    const mode = !stripeKey
      ? 'unconfigured'
      : stripeKey.startsWith('sk_live_')
        ? 'live'
        : 'test';
    res.json({
      cardPaymentsConfigured: Boolean(stripeKey),
      provider: 'stripe',
      mode,
    });
  });

  app.get('/api/wallet/paid-balance', async (req: Request, res: Response) => {
    const caller = await requireOnlineUser(req, res);
    if (caller === 'offline') return;
    const isOwnerFree = Boolean(caller?.isVerifiedOwner);
    const walletKey = caller?.uid ? caller.uid : getGuestSessionKey(req);
    const multInfo = getEffectiveActorMultiplier(walletKey, isOwnerFree);
    res.json({
      paidTokensBalance: getPaidTokenBalance(walletKey),
      debitedFirestoreTokens: getFirestoreTokensDebited(walletKey),
      sparkUpgraded: isOwnerFree || isWalletSparkUpgraded(walletKey),
      isOwnerFree,
      ownerName: 'Quora',
      activeMultiplier: multInfo.effectiveMultiplier,
      skinMultiplier: multInfo.skinMultiplier,
      boostMultiplier: multInfo.boostMultiplier,
      earningsBoost: multInfo.boostState,
      equippedSkinId: multInfo.equippedSkinId,
      equippedSkin: multInfo.equippedSkin,
    });
  });

  // --- Background Skins Store & Equippable Token Multiplier Endpoints ---
  app.get('/api/skins', async (req: Request, res: Response) => {
    const caller = await requireOnlineUser(req, res);
    if (caller === 'offline') return;
    const isOwner = Boolean(caller?.isVerifiedOwner);
    const actorKey = caller?.uid ? caller.uid : getGuestSessionKey(req);
    const info = getActorActiveSkinInfo(actorKey, isOwner);
    const visibleSkins = info.store.skins
      .filter((s) => isOwner || info.ownedSet.has(s.id) || (!s.archived && s.active !== false))
      .sort((a, b) => (b.clientCreatedAt || 0) - (a.clientCreatedAt || 0))
      .map((s) => serializeSkinForClient(s, info.ownedSet, info.equippedSkinId, isOwner));

    res.json({
      skins: visibleSkins,
      ownedSkinIds: info.ownedIds,
      equippedSkinId: info.equippedSkinId,
      equippedSkin: info.equippedSkin,
      activeMultiplier: info.activeMultiplier,
      isOwnerFree: isOwner,
    });
  });

  app.post('/api/admin/skins', async (req: Request, res: Response) => {
    const caller = await verifyAdminCaller(req);
    if (!hasFullAdminPrivileges(caller)) {
      res.status(403).json({ error: 'Unlock all Admin Panel features to create or edit background skins.' });
      return;
    }

    const body = (req.body || {}) as {
      id?: unknown;
      name?: unknown;
      imageUrl?: unknown;
      multiplier?: unknown;
      tokenPrice?: unknown;
      maxPurchases?: unknown;
      active?: unknown;
    };

    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : '';
    if (!name) {
      res.status(400).json({ error: 'Background skin name is required.' });
      return;
    }

    const imageUrl = sanitizeSkinImageUrl(body.imageUrl);
    if (!imageUrl) {
      res.status(400).json({
        error: 'Upload a valid image file (PNG/JPG/WebP/GIF) or enter a valid http(s) image URL.',
      });
      return;
    }

    const rawMult = Number(body.multiplier);
    if (!Number.isFinite(rawMult) || rawMult < 1 || rawMult > 1000) {
      res.status(400).json({ error: 'Token multiplier must be between 1 and 1000.' });
      return;
    }
    const multiplier = sanitizeSkinMultiplier(rawMult);

    const rawPrice = Number(body.tokenPrice ?? 0);
    if (!Number.isFinite(rawPrice) || rawPrice < 0 || rawPrice > 200000) {
      res.status(400).json({ error: 'Tokens needed must be between 0 and 200,000.' });
      return;
    }
    const tokenPrice = Math.max(0, Math.round(rawPrice));

    const rawMax = Number(body.maxPurchases ?? 0);
    if (!Number.isFinite(rawMax) || rawMax < 0 || rawMax > 100000) {
      res.status(400).json({
        error: 'Buyer limit must be 0 (Unlimited) or between 1 and 100,000.',
      });
      return;
    }
    const maxPurchases = Math.max(0, Math.round(rawMax));
    const active = body.active !== false;

    const store = loadBackgroundSkinsStore();
    const requestedId =
      typeof body.id === 'string' && /^[a-zA-Z0-9_-]{3,80}$/.test(body.id.trim())
        ? body.id.trim()
        : '';
    const now = Date.now();
    const existingIdx = requestedId
      ? store.skins.findIndex((s) => s.id === requestedId)
      : -1;

    let savedRecord: ServerBackgroundSkinRecord;
    if (existingIdx >= 0) {
      const prev = store.skins[existingIdx];
      const existingBuyers = Array.isArray(prev.purchasedByUids) ? [...new Set(prev.purchasedByUids)] : [];
      const soldOutAlready = prev.maxPurchases > 0 && existingBuyers.length >= prev.maxPurchases;
      if (!caller?.isOwner && body.active === false && !soldOutAlready) {
        res.status(403).json({
          error: 'Background skins stay active until finished (sold out). Only the Owner can pause or remove them early.',
        });
        return;
      }
      const minAllowedMax =
        maxPurchases === 0 ? 0 : Math.max(maxPurchases, existingBuyers.length);
      savedRecord = {
        ...prev,
        name,
        imageUrl,
        multiplier,
        tokenPrice,
        maxPurchases: caller?.isOwner ? minAllowedMax : Math.max(prev.maxPurchases, minAllowedMax),
        purchasedByUids: existingBuyers,
        active: caller?.isOwner ? active : prev.active !== false,
        archived: caller?.isOwner ? (active ? false : Boolean(prev.archived)) : Boolean(prev.archived),
        clientUpdatedAt: now,
      };
      store.skins[existingIdx] = savedRecord;
    } else {
      const id =
        requestedId ||
        `skin_${now.toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
      savedRecord = {
        id,
        name,
        imageUrl,
        multiplier,
        tokenPrice,
        maxPurchases,
        purchasedByUids: [],
        active: true,
        archived: false,
        createdBy: caller.displayName || 'Quora',
        clientCreatedAt: now,
        clientUpdatedAt: now,
      };
      store.skins.unshift(savedRecord);
    }

    saveBackgroundSkinsStore(store);
    const info = getActorActiveSkinInfo(caller.uid, true);
    res.json({
      ok: true,
      skin: serializeSkinForClient(
        savedRecord,
        info.ownedSet,
        info.equippedSkinId,
        true
      ),
    });
  });

  app.delete('/api/admin/skins/:id', async (req: Request, res: Response) => {
    const caller = await verifyAdminCaller(req);
    if (!caller?.isOwner) {
      res.status(403).json({ error: 'Only the Owner can remove background skins.' });
      return;
    }
    const skinId = String(req.params.id || '').trim();
    const store = loadBackgroundSkinsStore();
    const idx = store.skins.findIndex((s) => s.id === skinId);
    if (idx < 0) {
      res.status(404).json({ error: 'Background skin not found.' });
      return;
    }
    const target = store.skins[idx];
    const buyersCount = Array.isArray(target.purchasedByUids) ? target.purchasedByUids.length : 0;

    // Buyers keep purchased background skins permanently!
    // If anyone bought it, archive it from new buyers instead of deleting ownership.
    if (buyersCount > 0) {
      store.skins[idx] = {
        ...target,
        active: false,
        archived: true,
        clientUpdatedAt: Date.now(),
      };
      saveBackgroundSkinsStore(store);
      res.json({ ok: true, archived: true, buyersPreserved: buyersCount });
      return;
    }

    store.skins = store.skins.filter((s) => s.id !== skinId);
    for (const [uid, equippedId] of Object.entries(store.equippedByActor)) {
      if (equippedId === skinId) {
        delete store.equippedByActor[uid];
      }
    }
    saveBackgroundSkinsStore(store);
    res.json({ ok: true, archived: false, buyersPreserved: 0 });
  });

  app.post('/api/skins/buy', async (req: Request, res: Response) => {
    const caller = await requireOnlineUser(req, res);
    if (caller === 'offline') return;

    const body = (req.body || {}) as { skinId?: unknown; autoEquip?: unknown };
    const skinId = typeof body.skinId === 'string' ? body.skinId.trim() : '';
    const autoEquip = body.autoEquip !== false;
    if (!skinId) {
      res.status(400).json({ error: 'Skin ID is required.' });
      return;
    }

    const isOwner = Boolean(caller?.isVerifiedOwner);
    const actorKey = caller?.uid ? caller.uid : getGuestSessionKey(req);
    const store = loadBackgroundSkinsStore();
    const idx = store.skins.findIndex((s) => s.id === skinId);
    if (idx < 0) {
      res.status(404).json({ error: 'Background skin not found.' });
      return;
    }
    const target = store.skins[idx];
    const ownedListCheck = Array.isArray(store.ownershipByActor[actorKey])
      ? store.ownershipByActor[actorKey]
      : [];
    const alreadyOwnedCheck = ownedListCheck.includes(target.id);
    if (!isOwner && !alreadyOwnedCheck && (target.active === false || target.archived)) {
      res.status(403).json({ error: 'This background skin is currently paused by Quora.' });
      return;
    }

    const ownedList = Array.isArray(store.ownershipByActor[actorKey])
      ? [...store.ownershipByActor[actorKey]]
      : [];
    const alreadyOwned = ownedList.includes(target.id);

    if (alreadyOwned || isOwner) {
      if (!alreadyOwned) {
        ownedList.push(target.id);
        store.ownershipByActor[actorKey] = ownedList;
      }
      if (autoEquip) {
        store.equippedByActor[actorKey] = target.id;
      }
      saveBackgroundSkinsStore(store);
      const info = getActorActiveSkinInfo(actorKey, isOwner);
      res.json({
        ok: true,
        alreadyOwned: true,
        tokensSpent: 0,
        paidTokensBalance: getPaidTokenBalance(actorKey),
        debitedFirestoreTokens: getFirestoreTokensDebited(actorKey),
        skin: serializeSkinForClient(target, info.ownedSet, info.equippedSkinId, isOwner),
        ownedSkinIds: info.ownedIds,
        equippedSkinId: info.equippedSkinId,
        equippedSkin: info.equippedSkin,
        activeMultiplier: info.activeMultiplier,
      });
      return;
    }

    if (target.maxPurchases > 0 && target.purchasedByUids.length >= target.maxPurchases) {
      res.status(409).json({
        error: `Sold out! All ${target.maxPurchases} purchase slots for "${target.name}" have been claimed.`,
      });
      return;
    }

    const price = Math.max(0, Math.round(Number(target.tokenPrice || 0)));
    let updatedTokensBalance: number | undefined;

    if (price > 0) {
      const paidBal = getPaidTokenBalance(actorKey);
      if (caller?.uid && !caller.isLocalAccount) {
        const fbWallet = await fetchAbuseWalletFromFirestore(caller.uid, caller.idToken);
        const alreadyDebited = getFirestoreTokensDebited(actorKey);
        const netFbTokens = Math.max(0, (fbWallet?.tokensBalance ?? 0) - alreadyDebited);
        const totalAvailable = netFbTokens + paidBal;
        if (totalAvailable < price) {
          res.status(400).json({
            error: `Need ${price.toLocaleString()} tokens to buy "${target.name}" (you have ${totalAvailable.toLocaleString()} tokens).`,
          });
          return;
        }
        const fromPaid = Math.min(paidBal, price);
        const fromFirestore = price - fromPaid;
        if (fromPaid > 0) deductPaidTokens(actorKey, fromPaid);
        if (fromFirestore > 0) addFirestoreTokensDebit(actorKey, fromFirestore);
      } else {
        const localWallet = getGuestOrLocalWallet(actorKey);
        const totalAvailable = localWallet.tokensBalance + paidBal;
        if (totalAvailable < price) {
          res.status(400).json({
            error: `Need ${price.toLocaleString()} tokens to buy "${target.name}" (you have ${totalAvailable.toLocaleString()} tokens).`,
          });
          return;
        }
        const fromLocal = Math.min(localWallet.tokensBalance, price);
        const fromPaid = price - fromLocal;
        if (fromLocal > 0) {
          const nextLocal: GuestOrLocalWalletState = {
            ...localWallet,
            tokensBalance: localWallet.tokensBalance - fromLocal,
            tokensUsed: localWallet.tokensUsed + fromLocal,
          };
          saveGuestOrLocalWallet(actorKey, nextLocal);
          updatedTokensBalance = nextLocal.tokensBalance;
        } else {
          updatedTokensBalance = localWallet.tokensBalance;
        }
        if (fromPaid > 0) deductPaidTokens(actorKey, fromPaid);
      }
    } else if (!caller?.uid || caller.isLocalAccount) {
      updatedTokensBalance = getGuestOrLocalWallet(actorKey).tokensBalance;
    }

    if (!target.purchasedByUids.includes(actorKey)) {
      target.purchasedByUids.push(actorKey);
    }
    target.clientUpdatedAt = Date.now();
    store.skins[idx] = target;

    ownedList.push(target.id);
    store.ownershipByActor[actorKey] = ownedList;
    if (autoEquip) {
      store.equippedByActor[actorKey] = target.id;
    }
    saveBackgroundSkinsStore(store);

    const info = getActorActiveSkinInfo(actorKey, isOwner);
    res.json({
      ok: true,
      alreadyOwned: false,
      tokensSpent: price,
      ...(typeof updatedTokensBalance === 'number'
        ? { tokensBalance: updatedTokensBalance }
        : {}),
      paidTokensBalance: getPaidTokenBalance(actorKey),
      debitedFirestoreTokens: getFirestoreTokensDebited(actorKey),
      skin: serializeSkinForClient(target, info.ownedSet, info.equippedSkinId, isOwner),
      ownedSkinIds: info.ownedIds,
      equippedSkinId: info.equippedSkinId,
      equippedSkin: info.equippedSkin,
      activeMultiplier: info.activeMultiplier,
    });
  });

  app.post('/api/skins/equip', async (req: Request, res: Response) => {
    const caller = await requireOnlineUser(req, res);
    if (caller === 'offline') return;

    const body = (req.body || {}) as { skinId?: unknown };
    const skinId = typeof body.skinId === 'string' && body.skinId.trim() ? body.skinId.trim() : null;
    const isOwner = Boolean(caller?.isVerifiedOwner);
    const actorKey = caller?.uid ? caller.uid : getGuestSessionKey(req);
    const store = loadBackgroundSkinsStore();

    if (!skinId) {
      delete store.equippedByActor[actorKey];
      saveBackgroundSkinsStore(store);
      const info = getActorActiveSkinInfo(actorKey, isOwner);
      res.json({
        ok: true,
        ownedSkinIds: info.ownedIds,
        equippedSkinId: null,
        equippedSkin: null,
        activeMultiplier: 1,
      });
      return;
    }

    const target = store.skins.find((s) => s.id === skinId);
    if (!target) {
      res.status(404).json({ error: 'Background skin not found.' });
      return;
    }
    const owned = Array.isArray(store.ownershipByActor[actorKey])
      ? store.ownershipByActor[actorKey]
      : [];
    if (!isOwner && !owned.includes(skinId)) {
      res.status(403).json({ error: 'Buy this background skin with tokens first to equip it.' });
      return;
    }

    store.equippedByActor[actorKey] = skinId;
    saveBackgroundSkinsStore(store);
    const info = getActorActiveSkinInfo(actorKey, isOwner);
    res.json({
      ok: true,
      ownedSkinIds: info.ownedIds,
      equippedSkinId: info.equippedSkinId,
      equippedSkin: info.equippedSkin,
      activeMultiplier: info.activeMultiplier,
    });
  });

  app.post('/api/skins/redeem-bonus', async (req: Request, res: Response) => {
    const caller = await requireOnlineUser(req, res);
    if (caller === 'offline') return;
    if (!caller?.uid || caller.isLocalAccount) {
      res.json({ ok: true, extraTokensAdded: 0, extraPointsAdded: 0 });
      return;
    }
    const body = (req.body || {}) as {
      codeId?: unknown;
      baseTokenReward?: unknown;
      basePointsReward?: unknown;
    };
    const codeId = typeof body.codeId === 'string' ? body.codeId.trim().toUpperCase() : '';
    const rawBaseTokens = Math.round(Number(body.baseTokenReward) || 0);
    const rawBasePoints = Math.round(Number(body.basePointsReward) || 0);
    const baseTokens = Number.isFinite(rawBaseTokens)
      ? Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, rawBaseTokens))
      : 0;
    const basePoints = Number.isFinite(rawBasePoints)
      ? Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, rawBasePoints))
      : 0;
    const actorKey = caller.uid;
    const { effectiveMultiplier } = getEffectiveActorMultiplier(
      actorKey,
      Boolean(caller.isVerifiedOwner)
    );
    if (!codeId || effectiveMultiplier <= 1) {
      res.json({
        ok: true,
        extraTokensAdded: 0,
        extraPointsAdded: 0,
        multiplierApplied: effectiveMultiplier,
      });
      return;
    }
    const claimKey = `fb_redeem_mult:${codeId}`;
    const prevWallet = getGuestOrLocalWallet(actorKey);
    if (prevWallet.claimedEventIds.includes(claimKey)) {
      res.json({
        ok: true,
        extraTokensAdded: 0,
        extraPointsAdded: 0,
        multiplierApplied: effectiveMultiplier,
      });
      return;
    }
    const extraTokens = Math.max(
      0,
      applyTokenMultiplier(baseTokens, effectiveMultiplier) - baseTokens
    );
    const extraPoints = Math.max(
      0,
      applyTokenMultiplier(basePoints, effectiveMultiplier) - basePoints
    );
    if (extraTokens > 0) addPaidTokens(actorKey, extraTokens, false);
    saveGuestOrLocalWallet(actorKey, {
      ...prevWallet,
      pointsBalance: Math.min(Number.MAX_SAFE_INTEGER, prevWallet.pointsBalance + extraPoints),
      claimedEventIds: [...prevWallet.claimedEventIds.slice(-24), claimKey],
    });
    res.json({
      ok: true,
      extraTokensAdded: extraTokens,
      extraPointsAdded: extraPoints,
      multiplierApplied: effectiveMultiplier,
      paidTokensBalance: getPaidTokenBalance(actorKey),
      serverBonusPointsBalance: getGuestOrLocalWallet(actorKey).pointsBalance,
    });
  });

  app.post('/api/payments/create-checkout-session', async (req: Request, res: Response) => {
    const caller = await requireOnlineUser(req, res);
    if (caller === 'offline') return;

    if (caller?.isVerifiedOwner) {
      res.status(400).json({
        error: 'Quora (Owner) already has free unlimited Spark access without paying.',
      });
      return;
    }

    const stripeKey = (process.env.STRIPE_SECRET_KEY || '').trim();
    if (!stripeKey) {
      res.status(503).json({
        configured: false,
        error:
          'Real credit card payments require STRIPE_SECRET_KEY to be set in Settings > Secrets. Simulated purchases are disabled.',
      });
      return;
    }

    const body = (req.body || {}) as { packId?: unknown };
    const packId = typeof body.packId === 'string' ? body.packId.trim() : '';
    const pack = SERVER_TOKEN_PACK_CATALOG[packId];
    if (!pack) {
      res.status(400).json({ error: 'Invalid token bundle selected.' });
      return;
    }

    const buyerKey = caller?.uid ? caller.uid : getGuestSessionKey(req);
    const baseUrl = resolveCheckoutBaseUrl(req);
    const params = new URLSearchParams();
    params.set('mode', 'payment');
    params.set('payment_method_types[0]', 'card');
    params.set('line_items[0][price_data][currency]', 'usd');
    params.set('line_items[0][price_data][unit_amount]', String(pack.priceCents));
    params.set(
      'line_items[0][price_data][product_data][name]',
      pack.productName || `Quora Spark ${pack.tokens.toLocaleString()} AI Tokens`
    );
    params.set(
      'line_items[0][price_data][product_data][description]',
      'Paid Spark version upgrade & AI generation tokens (Owner: Quora)'
    );
    params.set('line_items[0][quantity]', '1');
    params.set('metadata[packId]', packId);
    params.set('metadata[tokens]', String(pack.tokens));
    params.set('metadata[buyerKey]', buyerKey);
    params.set('success_url', `${baseUrl}/?stripe_session_id={CHECKOUT_SESSION_ID}`);
    params.set('cancel_url', `${baseUrl}/?stripe_canceled=1`);

    try {
      const stripeRes = await fetch('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${stripeKey}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params.toString(),
      });
      const stripeData = (await stripeRes.json().catch(() => ({}))) as {
        id?: string;
        url?: string;
        error?: { message?: string };
      };
      if (!stripeRes.ok || !stripeData.id || !stripeData.url) {
        res.status(502).json({
          error:
            stripeData.error?.message ||
            'Stripe could not start card checkout. Verify your STRIPE_SECRET_KEY.',
        });
        return;
      }
      res.json({
        sessionId: stripeData.id,
        checkoutUrl: stripeData.url,
        packId,
        tokens: pack.tokens,
        priceLabel: pack.priceLabel,
      });
    } catch {
      res.status(502).json({
        error: 'Unable to reach Stripe card checkout right now. Please try again.',
      });
    }
  });

  app.post('/api/payments/verify-session', async (req: Request, res: Response) => {
    const caller = await requireOnlineUser(req, res);
    if (caller === 'offline') return;

    const stripeKey = (process.env.STRIPE_SECRET_KEY || '').trim();
    if (!stripeKey) {
      res.status(503).json({
        error: 'STRIPE_SECRET_KEY is not configured on the server.',
      });
      return;
    }

    const body = (req.body || {}) as { sessionId?: unknown };
    const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
    if (!/^cs_[a-zA-Z0-9_]{10,200}$/.test(sessionId)) {
      res.status(400).json({ error: 'Invalid Stripe Checkout session ID.' });
      return;
    }

    if (loadFulfilledStripeSessions().has(sessionId)) {
      res.status(409).json({
        error: 'This card payment has already been verified and credited to your wallet.',
      });
      return;
    }

    const buyerKey = caller?.uid ? caller.uid : getGuestSessionKey(req);

    try {
      const stripeRes = await fetch(
        `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`,
        {
          headers: { Authorization: `Bearer ${stripeKey}` },
        }
      );
      const session = (await stripeRes.json().catch(() => ({}))) as {
        id?: string;
        status?: string;
        payment_status?: string;
        currency?: string;
        amount_total?: number;
        metadata?: { packId?: string; buyerKey?: string };
        error?: { message?: string };
      };
      if (!stripeRes.ok || !session.id) {
        res.status(400).json({
          error: session.error?.message || 'Unable to verify Stripe payment session.',
        });
        return;
      }

      if (session.payment_status !== 'paid' || session.status !== 'complete') {
        res.status(402).json({
          verified: false,
          error: 'Card payment is not completed yet. Finish Stripe Checkout first, then verify.',
        });
        return;
      }

      const packId = String(session.metadata?.packId || '');
      const pack = SERVER_TOKEN_PACK_CATALOG[packId];
      if (
        !pack ||
        session.currency !== 'usd' ||
        Number(session.amount_total) !== pack.priceCents
      ) {
        res.status(400).json({ error: 'Paid amount does not match a valid Spark token pack.' });
        return;
      }

      if (session.metadata?.buyerKey && session.metadata.buyerKey !== buyerKey) {
        res.status(403).json({
          error: 'This payment session belongs to a different Spark account or browser session.',
        });
        return;
      }

      saveFulfilledStripeSession(sessionId);
      const paidTokensBalance = addPaidTokens(buyerKey, pack.tokens, true);

      if (caller?.uid && !caller.isLocalAccount) {
        res.json({
          ok: true,
          verified: true,
          packId,
          tokensAdded: pack.tokens,
          paidTokensBalance,
          sparkUpgraded: true,
        });
        return;
      }

      const gWallet = getGuestOrLocalWallet(buyerKey);
      res.json({
        ok: true,
        verified: true,
        packId,
        tokensAdded: pack.tokens,
        paidTokensBalance,
        sparkUpgraded: true,
        tokensBalance: gWallet.tokensBalance,
        pointsBalance: gWallet.pointsBalance,
      });
    } catch {
      res.status(502).json({ error: 'Unable to verify payment with Stripe right now.' });
    }
  });

  app.post('/api/wallet/purchase', (_req: Request, res: Response) => {
    res.status(402).json({
      error:
        'Real credit card checkout via Stripe is required to purchase tokens.',
    });
  });

  app.post('/api/wallet/convert', async (req: Request, res: Response) => {
    const caller = await requireOnlineUser(req, res);
    if (caller === 'offline') return;
    const body = (req.body || {}) as { tokensToMint?: unknown };
    const tokensToMint = Math.floor(Number(body.tokensToMint) || 0);
    const pointsCost = tokensToMint * 1000;
    if (!Number.isFinite(tokensToMint) || tokensToMint < 1 || !Number.isSafeInteger(pointsCost)) {
      res.status(400).json({ error: 'Enter a valid number of tokens (at least 1) to convert.' });
      return;
    }
    const sessionKey = caller?.uid ? caller.uid : getGuestSessionKey(req);
    const prev = getGuestOrLocalWallet(sessionKey);
    if (prev.pointsBalance < pointsCost) {
      res.status(400).json({
        error: `Not enough Admin Abuse points. Need ${pointsCost.toLocaleString()} points.`,
      });
      return;
    }
    if (caller?.uid && !caller.isLocalAccount) {
      const nextPoints = prev.pointsBalance - pointsCost;
      saveGuestOrLocalWallet(sessionKey, { ...prev, pointsBalance: nextPoints });
      const paidTokensBalance = addPaidTokens(sessionKey, tokensToMint, false);
      res.json({
        ok: true,
        tokensBalance: prev.tokensBalance,
        paidTokensBalance,
        pointsBalance: nextPoints,
      });
      return;
    }
    const next: GuestOrLocalWalletState = {
      ...prev,
      tokensBalance: Math.min(Number.MAX_SAFE_INTEGER, prev.tokensBalance + tokensToMint),
      pointsBalance: prev.pointsBalance - pointsCost,
    };
    saveGuestOrLocalWallet(sessionKey, next);
    res.json({
      ok: true,
      tokensBalance: next.tokensBalance,
      pointsBalance: next.pointsBalance,
    });
  });

  // --- Friends & Real-Time Direct Messaging (Study or Anything) ---
  app.post('/api/friends/profile-sync', async (req: Request, res: Response) => {
    const caller = await requireSignedInAccountCaller(req, res);
    if (!caller) return;

    const body = (req.body || {}) as {
      displayName?: unknown;
      username?: unknown;
      verifiedLabel?: unknown;
    };
    const requestedUsername =
      typeof body.username === 'string' && body.username.trim()
        ? body.username.trim().toLowerCase()
        : caller.username;
    if (requestedUsername && !LOCAL_USERNAME_REGEX.test(requestedUsername)) {
      res.status(400).json({
        error: 'Username must be 3–24 characters using lowercase letters, numbers, _ or -.',
      });
      return;
    }

    if (requestedUsername) {
      const takenByOther = getAllKnownPublicProfiles().find(
        (p) => p.uid !== caller.uid && p.username?.toLowerCase() === requestedUsername
      );
      if (takenByOther) {
        res.status(409).json({ error: 'That username is already used by another Spark user.' });
        return;
      }
    }

    const cleanName =
      typeof body.displayName === 'string' && body.displayName.trim()
        ? body.displayName.trim().slice(0, 60)
        : caller.displayName;
    const cleanVerified =
      typeof body.verifiedLabel === 'string' && body.verifiedLabel.trim()
        ? body.verifiedLabel.trim().slice(0, 40)
        : caller.verifiedLabel;

    const synced = upsertServerPublicProfile({
      uid: caller.uid,
      displayName: cleanName,
      username: requestedUsername,
      verifiedLabel: cleanVerified,
    });

    res.json({ profile: synced });
  });

  app.get('/api/friends/lookup', async (req: Request, res: Response) => {
    const caller = await requireSignedInAccountCaller(req, res);
    if (!caller) return;

    const rawQ = typeof req.query.q === 'string' ? req.query.q : '';
    const normalized = normalizeFriendLookupIdentifier(rawQ);
    if (normalized.length < 2) {
      res.json({ matches: [] });
      return;
    }

    const lower = normalized.toLowerCase();
    const known = getAllKnownPublicProfiles().filter((p) => p.uid !== caller.uid);
    const exactMatch = known.find(
      (p) => (p.username && p.username.toLowerCase() === lower) || p.uid === normalized
    );
    if (exactMatch) {
      res.json({ matches: [exactMatch] });
      return;
    }

    const remoteResolved = await resolveFriendProfileFromTarget(normalized, caller.idToken);
    if (remoteResolved && remoteResolved.uid !== caller.uid) {
      res.json({ matches: [remoteResolved] });
      return;
    }

    const partial = known
      .filter(
        (p) =>
          (p.username && p.username.toLowerCase().includes(lower)) ||
          p.displayName.toLowerCase().includes(lower)
      )
      .slice(0, 8);
    res.json({ matches: partial });
  });

  app.get('/api/friends/state', async (req: Request, res: Response) => {
    const caller = await requireSignedInAccountCaller(req, res);
    if (!caller) return;

    const myProfile = upsertServerPublicProfile({
      uid: caller.uid,
      displayName: caller.displayName,
      username: caller.username,
      verifiedLabel: caller.verifiedLabel,
    });

    const store = loadFriendsStore();
    const profilesMap = new Map(getAllKnownPublicProfiles().map((p) => [p.uid, p]));
    const messagesMap = loadFriendMessagesMap();

    const myFriendships = store.friendships.filter((f) => f.uids.includes(caller.uid));
    const friends = myFriendships
      .map((f) => {
        const friendUid = f.uids[0] === caller.uid ? f.uids[1] : f.uids[0];
        const profile = profilesMap.get(friendUid) || {
          uid: friendUid,
          displayName: 'Spark Friend',
          updatedAtMs: f.createdAtMs,
        };
        const pairMsgs = messagesMap[f.pairId] || [];
        const lastMsg = pairMsgs[pairMsgs.length - 1];
        const unreadCount = pairMsgs.filter(
          (m) => m.recipientUid === caller.uid && !m.readAtMs
        ).length;
        return {
          pairId: f.pairId,
          uid: friendUid,
          displayName: profile.displayName,
          username: profile.username,
          verifiedLabel: profile.verifiedLabel,
          online: isFriendUidOnline(friendUid),
          unreadCount,
          lastMessageText: lastMsg?.text,
          lastMessageCategory: lastMsg?.category,
          lastMessageAtMs: lastMsg?.createdAtMs ?? f.createdAtMs,
        };
      })
      .sort((a, b) => (b.lastMessageAtMs || 0) - (a.lastMessageAtMs || 0));

    const incomingRequests = store.requests
      .filter((r) => r.toUid === caller.uid)
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
    const outgoingRequests = store.requests
      .filter((r) => r.fromUid === caller.uid)
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
    const totalUnread = friends.reduce((sum, f) => sum + f.unreadCount, 0);

    res.json({
      myProfile,
      friends,
      incomingRequests,
      outgoingRequests,
      totalUnread,
    });
  });

  app.post('/api/friends/request', async (req: Request, res: Response) => {
    const caller = await requireSignedInAccountCaller(req, res);
    if (!caller) return;

    const body = (req.body || {}) as { targetIdentifier?: unknown };
    const rawTarget = typeof body.targetIdentifier === 'string' ? body.targetIdentifier : '';
    if (!rawTarget.trim()) {
      res.status(400).json({ error: 'Enter a friend username or scan their QR code.' });
      return;
    }

    const myProfile = upsertServerPublicProfile({
      uid: caller.uid,
      displayName: caller.displayName,
      username: caller.username,
      verifiedLabel: caller.verifiedLabel,
    });

    const targetProfile = await resolveFriendProfileFromTarget(rawTarget, caller.idToken);
    if (!targetProfile) {
      res.status(404).json({
        error: 'No Spark account matched that username or QR code. Check the spelling or ask them to open Friends once.',
      });
      return;
    }

    if (targetProfile.uid === caller.uid) {
      res.status(400).json({ error: 'You cannot add yourself as a friend.' });
      return;
    }

    const store = loadFriendsStore();
    const pairId = makeFriendPairId(caller.uid, targetProfile.uid);
    if (store.friendships.some((f) => f.pairId === pairId)) {
      res.json({
        status: 'already_friends',
        pairId,
        targetProfile,
      });
      return;
    }

    // If the target already sent an incoming request to caller, accept automatically
    const reciprocalIdx = store.requests.findIndex(
      (r) => r.fromUid === targetProfile.uid && r.toUid === caller.uid
    );
    if (reciprocalIdx >= 0) {
      store.requests.splice(reciprocalIdx, 1);
      store.friendships.push({
        pairId,
        uids: [caller.uid, targetProfile.uid].sort() as [string, string],
        createdAtMs: Date.now(),
      });
      saveFriendsStore(store);
      sendFriendWsEventToUids([caller.uid, targetProfile.uid], {
        type: 'friend_state_changed',
        reason: 'accepted',
        pairId,
      });
      res.json({
        status: 'accepted',
        pairId,
        targetProfile,
      });
      return;
    }

    const alreadyPending = store.requests.find(
      (r) => r.fromUid === caller.uid && r.toUid === targetProfile.uid
    );
    if (alreadyPending) {
      res.json({
        status: 'already_sent',
        request: alreadyPending,
        targetProfile,
      });
      return;
    }

    const newReq: ServerFriendRequestRecord = {
      id: `freq_${crypto.randomBytes(8).toString('hex')}`,
      fromUid: caller.uid,
      fromName: myProfile.displayName,
      ...(myProfile.username ? { fromUsername: myProfile.username } : {}),
      toUid: targetProfile.uid,
      toName: targetProfile.displayName,
      ...(targetProfile.username ? { toUsername: targetProfile.username } : {}),
      createdAtMs: Date.now(),
    };
    store.requests.push(newReq);
    saveFriendsStore(store);
    sendFriendWsEventToUids([targetProfile.uid, caller.uid], {
      type: 'friend_state_changed',
      reason: 'request_received',
      request: newReq,
    });

    res.status(201).json({
      status: 'sent',
      request: newReq,
      targetProfile,
    });
  });

  app.post('/api/friends/respond', async (req: Request, res: Response) => {
    const caller = await requireSignedInAccountCaller(req, res);
    if (!caller) return;

    const body = (req.body || {}) as { requestId?: unknown; action?: unknown };
    const requestId = typeof body.requestId === 'string' ? body.requestId.trim() : '';
    const action = body.action === 'accept' || body.action === 'decline' || body.action === 'cancel' ? body.action : '';

    if (!requestId || !action) {
      res.status(400).json({ error: 'Valid request ID and action are required.' });
      return;
    }

    const store = loadFriendsStore();
    const idx = store.requests.findIndex((r) => r.id === requestId);
    if (idx < 0) {
      res.status(404).json({ error: 'Friend request not found or already resolved.' });
      return;
    }
    const found = store.requests[idx];
    if (action === 'cancel' && found.fromUid !== caller.uid) {
      res.status(403).json({ error: 'Only the sender can cancel this request.' });
      return;
    }
    if ((action === 'accept' || action === 'decline') && found.toUid !== caller.uid) {
      res.status(403).json({ error: 'Only the recipient can respond to this friend request.' });
      return;
    }

    store.requests.splice(idx, 1);
    let pairId: string | undefined;
    if (action === 'accept') {
      pairId = makeFriendPairId(found.fromUid, found.toUid);
      if (!store.friendships.some((f) => f.pairId === pairId)) {
        store.friendships.push({
          pairId,
          uids: [found.fromUid, found.toUid].sort() as [string, string],
          createdAtMs: Date.now(),
        });
      }
    }
    saveFriendsStore(store, { resolveRequestId: found.id });

    sendFriendWsEventToUids([found.fromUid, found.toUid], {
      type: 'friend_state_changed',
      reason: action,
      pairId,
    });

    res.json({ ok: true, action, pairId });
  });

  app.delete('/api/friends/:friendUid', async (req: Request, res: Response) => {
    const caller = await requireSignedInAccountCaller(req, res);
    if (!caller) return;

    const friendUid = String(req.params.friendUid || '').trim();
    if (!friendUid) {
      res.status(400).json({ error: 'Friend ID required.' });
      return;
    }
    const pairId = makeFriendPairId(caller.uid, friendUid);
    const store = loadFriendsStore();
    store.friendships = store.friendships.filter((f) => f.pairId !== pairId);
    saveFriendsStore(store, { removePairId: pairId });

    sendFriendWsEventToUids([caller.uid, friendUid], {
      type: 'friend_state_changed',
      reason: 'removed',
      pairId,
    });
    res.json({ ok: true });
  });

  app.get('/api/friends/messages/:friendUid', async (req: Request, res: Response) => {
    const caller = await requireSignedInAccountCaller(req, res);
    if (!caller) return;

    const friendUid = String(req.params.friendUid || '').trim();
    const pairId = makeFriendPairId(caller.uid, friendUid);
    const store = loadFriendsStore();
    if (!store.friendships.some((f) => f.pairId === pairId)) {
      res.status(403).json({ error: 'Add this user as a friend first to exchange messages.' });
      return;
    }

    const messagesMap = loadFriendMessagesMap();
    const msgs = messagesMap[pairId] || [];
    const now = Date.now();
    let dirty = false;
    const updatedMsgs = msgs.map((m) => {
      if (m.recipientUid === caller.uid && !m.readAtMs) {
        dirty = true;
        return { ...m, readAtMs: now };
      }
      return m;
    });
    if (dirty) {
      messagesMap[pairId] = updatedMsgs;
      saveFriendMessagesMap(messagesMap);
      sendFriendWsEventToUids([caller.uid], {
        type: 'friend_state_changed',
        reason: 'messages_read',
        pairId,
      });
    }

    res.json({ pairId, messages: updatedMsgs.slice(-200) });
  });

  app.post('/api/friends/messages/:friendUid', async (req: Request, res: Response) => {
    const caller = await requireSignedInAccountCaller(req, res);
    if (!caller) return;

    const friendUid = String(req.params.friendUid || '').trim();
    const pairId = makeFriendPairId(caller.uid, friendUid);
    const store = loadFriendsStore();
    if (!store.friendships.some((f) => f.pairId === pairId)) {
      res.status(403).json({ error: 'You must be friends with this user to send messages.' });
      return;
    }

    const body = (req.body || {}) as {
      text?: unknown;
      category?: unknown;
      studyTopic?: unknown;
    };
    const text = typeof body.text === 'string' ? body.text.trim().slice(0, 2000) : '';
    if (!text) {
      res.status(400).json({ error: 'Message text cannot be empty.' });
      return;
    }
    const category: 'general' | 'study' = body.category === 'study' ? 'study' : 'general';
    const studyTopic =
      category === 'study' && typeof body.studyTopic === 'string' && body.studyTopic.trim()
        ? body.studyTopic.trim().slice(0, 60)
        : undefined;

    const myProfile = loadPublicProfilesMap()[caller.uid];
    const message: ServerFriendMessage = {
      id: `fmsg_${Date.now().toString(36)}_${crypto.randomBytes(6).toString('hex')}`,
      pairId,
      senderUid: caller.uid,
      recipientUid: friendUid,
      senderName: myProfile?.displayName || caller.displayName,
      ...(myProfile?.username || caller.username
        ? { senderUsername: myProfile?.username || caller.username }
        : {}),
      text,
      category,
      ...(studyTopic ? { studyTopic } : {}),
      createdAtMs: Date.now(),
    };

    const messagesMap = loadFriendMessagesMap();
    const list = messagesMap[pairId] || [];
    list.push(message);
    messagesMap[pairId] = list.slice(-300);
    saveFriendMessagesMap(messagesMap);

    sendFriendWsEventToUids([caller.uid, friendUid], {
      type: 'friend_message',
      message,
    });

    res.status(201).json({ message });
  });

  const buildSparkInstruction = (
    custom?: {
      aboutUser?: string;
      responseStyle?: string;
    },
    responseLanguage?: string,
    options?: { answerOnly?: boolean; personaId?: ServerPersonaId | null }
  ): string => {
    const langRule = buildLanguageRule(responseLanguage);
    const about =
      custom && typeof custom.aboutUser === 'string'
        ? custom.aboutUser.trim().slice(0, 600)
        : '';
    const style =
      custom && typeof custom.responseStyle === 'string'
        ? custom.responseStyle.trim().slice(0, 600)
        : '';
    const extra: string[] = [];
    if (about) extra.push(`User context: ${about}`);
    if (style) extra.push(`Preferred response style: ${style}`);
    const prefsBlock =
      extra.length > 0
        ? `\n\nUSER PREFERENCES (follow without overriding the active role or STRICT LANGUAGE-ONLY RULE):\n${extra.join('\n')}`
        : '';
    const personaId = options?.personaId ?? null;
    const personaBlock = personaId ? `\n\n${AI_PERSONA_PROMPTS[personaId]}` : '';
    const allowsCodeByRole = personaId === 'coding';
    const rawBase = options?.answerOnly
      ? QUOTAM_ANSWER_ONLY_INSTRUCTION
      : SPARK_SYSTEM_INSTRUCTION;
    const baseInstruction = allowsCodeByRole
      ? rawBase.replace(
          /\n\nSTRICT CODE RULE:\n[\s\S]*?(?=\n\nSTRICT FORMATTING)/,
          '\n\nCODE POLICY:\n- The active role is Coding Assistant: use clean, accurate fenced code blocks whenever code solves or illustrates the user request.'
        )
      : rawBase;
    return `${baseInstruction}${personaBlock}\n\n${langRule}${prefsBlock}`;
  };

  interface ChatLinkCardPayload {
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
    openedStatus?: 'opened' | 'partial' | 'blocked';
    summary?: string;
    headings?: string[];
  }

  const buildChatLinkCardFromInspected = (
    item: InspectedLinkData,
    summary?: string
  ): ChatLinkCardPayload => ({
    url: item.finalUrl,
    title: item.title || item.domain,
    domain: item.domain,
    platform: item.platform,
    kind: item.kind,
    description: item.description || undefined,
    siteName: item.siteName || undefined,
    author: item.author || undefined,
    thumbnailUrl: item.thumbnailUrl || undefined,
    youtubeVideoId: item.youtubeVideoId || undefined,
    openedStatus: item.openedStatus,
    summary: summary ? summary.slice(0, 1500) : undefined,
    headings: item.headings.length > 0 ? item.headings.slice(0, 8) : undefined,
  });

  const buildChatLinkCardFromUrl = (
    rawUrl: string,
    title?: string,
    description?: string
  ): ChatLinkCardPayload | null => {
    const validated = normalizeAndValidatePublicUrl(rawUrl);
    if (!validated) return null;
    const meta = detectLinkPlatform(validated.href);
    return {
      url: validated.href,
      title: (title || meta.domain).trim().slice(0, 240),
      domain: meta.domain,
      platform: meta.platform,
      kind: meta.kind,
      description: description?.trim().slice(0, 400) || undefined,
      siteName:
        meta.platform !== 'web'
          ? meta.platform.charAt(0).toUpperCase() + meta.platform.slice(1)
          : meta.domain,
      youtubeVideoId: meta.youtubeVideoId,
      thumbnailUrl: meta.youtubeVideoId
        ? `https://i.ytimg.com/vi/${meta.youtubeVideoId}/hqdefault.jpg`
        : undefined,
    };
  };

  const extractInteractionUrlCitations = (
    interaction: { steps?: unknown[] } | null | undefined
  ): Array<{ title: string; uri: string }> => {
    const out: Array<{ title: string; uri: string }> = [];
    const seen = new Set<string>();
    const steps = Array.isArray(interaction?.steps) ? interaction.steps : [];
    for (const step of steps) {
      const s = step as {
        type?: string;
        content?: Array<{
          type?: string;
          annotations?: Array<{ type?: string; url?: string; title?: string }>;
        }>;
      };
      if (s?.type !== 'model_output' || !Array.isArray(s.content)) continue;
      for (const block of s.content) {
        if (block?.type !== 'text' || !Array.isArray(block.annotations)) continue;
        for (const ann of block.annotations) {
          if (ann?.type === 'url_citation' && ann.url && !seen.has(ann.url)) {
            const valid = normalizeAndValidatePublicUrl(ann.url);
            if (!valid) continue;
            seen.add(valid.href);
            out.push({
              title: (ann.title || valid.hostname.replace(/^www\./, '')).trim(),
              uri: valid.href,
            });
          }
        }
      }
    }
    return out;
  };

  const extractMarkdownLinksFromText = (
    text: string,
    maxLinks = 8
  ): Array<{ title: string; uri: string }> => {
    const out: Array<{ title: string; uri: string }> = [];
    const seen = new Set<string>();
    const mdRe = /\[([^\]]{1,120})\]\((https?:\/\/[^\s)]+)\)/g;
    let m: RegExpExecArray | null;
    while ((m = mdRe.exec(text)) !== null && out.length < maxLinks) {
      const valid = normalizeAndValidatePublicUrl(m[2]);
      if (!valid || seen.has(valid.href)) continue;
      seen.add(valid.href);
      out.push({ title: m[1].trim(), uri: valid.href });
    }
    if (out.length < maxLinks) {
      for (const raw of extractUrlsFromText(text, maxLinks)) {
        if (seen.has(raw)) continue;
        seen.add(raw);
        const meta = detectLinkPlatform(raw);
        out.push({ title: meta.domain, uri: raw });
        if (out.length >= maxLinks) break;
      }
    }
    return out;
  };

  const liveItemToLinkCard = (item: LiveSearchResultItem): ChatLinkCardPayload => ({
    url: item.url,
    title: item.title,
    domain: item.domain,
    platform: item.platform,
    kind: item.kind,
    description: item.description,
    siteName: item.siteName,
    author: item.author,
    thumbnailUrl: item.thumbnailUrl,
    youtubeVideoId: item.youtubeVideoId,
  });

  const formatVerifiedLinksMarkdown = (
    items: ChatLinkCardPayload[],
    introLabel: string
  ): string => {
    if (items.length === 0) return '';
    const bullets = items.map((item) => {
      const tag =
        item.platform !== 'web'
          ? ` **(${item.platform.charAt(0).toUpperCase() + item.platform.slice(1)})**`
          : ` *(${item.domain})*`;
      const desc = item.description ? ` — ${item.description.slice(0, 140)}` : '';
      return `- [${item.title}](${item.url})${tag}${desc}`;
    });
    return `${introLabel}\n\n${bullets.join('\n')}`;
  };

  const attachInspectedLinkContextToMessages = async (
    messages: MessagePayload[]
  ): Promise<{ enrichedMessages: MessagePayload[]; linkCards: ChatLinkCardPayload[] }> => {
    let lastUserIdx = -1;
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === 'user') {
        lastUserIdx = i;
        break;
      }
    }
    if (lastUserIdx === -1) {
      return { enrichedMessages: messages, linkCards: [] };
    }
    const lastText = messages[lastUserIdx].text || '';
    const urls = extractUrlsFromText(lastText, 2);
    if (urls.length > 0) {
      const inspected = await Promise.all(
        urls.map((u) => inspectPublicWebUrl(u, { timeoutMs: 6500 }).catch(() => null))
      );
      const valid = inspected.filter((x): x is InspectedLinkData => Boolean(x));
      if (valid.length === 0) {
        return { enrichedMessages: messages, linkCards: [] };
      }
      const contextBlock = buildLinkContextBlockForPrompt(valid);
      const enrichedMessages = messages.map((msg, idx) =>
        idx === lastUserIdx
          ? {
              ...msg,
              text: `${msg.text}\n\n[VERIFIED OPENED LINK CONTEXT — read directly from the user's link(s)]\n${contextBlock}\n[END LINK CONTEXT]\nUse the verified link content above to accurately explain what is inside the link(s). Do not claim you cannot open links.`,
            }
          : msg
      );
      return {
        enrichedMessages,
        linkCards: valid.map((item) => buildChatLinkCardFromInspected(item)),
      };
    }

    // If user asked for websites or video links inside regular streaming chat, also fetch live links!
    if (looksLikeWebsiteOrVideoLinkRequest(lastText)) {
      const found = await searchLiveWebAndVideoLinks(lastText, 6).catch(() => ({
        topic: lastText,
        mode: 'app_link' as const,
        results: [] as LiveSearchResultItem[],
      }));
      if (found.results.length > 0) {
        let cards = found.results.map(liveItemToLinkCard);
        if (found.mode === 'video_only') {
          cards = cards.filter((c) => c.kind === 'video');
        } else {
          cards = cards.slice(0, 1);
        }
        if (cards.length > 0) {
          const linkList = cards
            .map(
              (c, i) =>
                `${i + 1}. [${c.title}](${c.url}) | Kind: ${c.kind} | Platform: ${c.platform} | Domain: ${c.domain}${
                  c.description ? ` | Info: ${c.description}` : ''
                }`
            )
            .join('\n');
          const modeRule =
            found.mode === 'video_only'
              ? 'Return ONLY these verified video links (no website/app homepages or articles). Never invent any other URLs.'
              : 'Give ONLY this single app/website link cleanly in one short sentence. Do NOT add video links or extra links. Never invent any other URLs.';
          const enrichedMessages = messages.map((msg, idx) =>
            idx === lastUserIdx
              ? {
                  ...msg,
                  text: `${msg.text}\n\n[VERIFIED LIVE LINKS FOUND]\n${linkList}\n[END VERIFIED LINKS]\n${modeRule}`,
                }
              : msg
          );
          return { enrichedMessages, linkCards: cards };
        }
      }
    }

    return { enrichedMessages: messages, linkCards: [] };
  };

  app.post('/api/links/inspect', async (req: Request, res: Response) => {
    const startedAt = Date.now();
    const onlineCaller = await requireOnlineUser(req, res);
    if (onlineCaller === 'offline') return;
    const { url, question, responseLanguage } = (req.body || {}) as {
      url?: string;
      question?: string;
      responseLanguage?: string;
    };

    if (!url || typeof url !== 'string') {
      res.status(400).json({ error: 'A valid public URL is required.' });
      return;
    }

    const validated = normalizeAndValidatePublicUrl(url);
    if (!validated) {
      res.status(400).json({ error: 'Please provide a valid public http:// or https:// link.' });
      return;
    }

    try {
      const inspected = await inspectPublicWebUrl(validated.href, { timeoutMs: 8500 });
      const ai = getAIClient();
      const contextBlock = buildLinkContextBlockForPrompt([inspected]);
      const userAsk =
        typeof question === 'string' && question.trim()
          ? question.trim().slice(0, 600)
          : 'Summarize clearly what is inside this link, key points, and what the user can watch or do there.';

      let analysis = '';
      try {
        const resModel = await generateWithResilience(ai, {
          model: 'gemini-3.5-flash-lite',
          depth: 'fast',
          timeoutMs: 15000,
          contents: `User wants to see what is inside this link:\n${inspected.finalUrl}\n\nRequest: ${userAsk}\n\nFetched content:\n${contextBlock}`,
          config: {
            systemInstruction: `${SPARK_SYSTEM_INSTRUCTION}\n\nSummarize concisely what is inside this link using crisp bullet points based only on the verified content above. If a site blocks full automated reading (e.g., login wall), be transparent about what was readable vs. blocked and never invent fake details.\n\n${resolveTargetLanguageRule(responseLanguage, userAsk)}`,
          },
        });
        analysis = (resModel.text ?? '').trim();
      } catch {
        // Return structured fallback from real fetched metadata if model is unavailable
      }

      const fallbackText = [
        `**${inspected.title || inspected.domain}** (${inspected.domain})`,
        inspected.author ? `- **Channel / Author:** ${inspected.author}` : '',
        inspected.description ? `- **About:** ${inspected.description}` : '',
        inspected.headings.length > 0
          ? `- **Sections:** ${inspected.headings.slice(0, 5).join(', ')}`
          : '',
        inspected.openedStatus === 'opened' && !inspected.description && inspected.contentSnippet
          ? `- **Preview:** ${inspected.contentSnippet.slice(0, 320)}`
          : '',
        inspected.openedStatus === 'blocked'
          ? `- **Note:** This site blocked direct reading (${inspected.errorNote || 'login wall or access restriction'}). Use **Open** to view it directly.`
          : '',
      ]
        .filter(Boolean)
        .join('\n');

      const finalAnalysis = analysis || fallbackText;
      const card = buildChatLinkCardFromInspected(inspected, finalAnalysis);
      res.json({
        card,
        analysis: finalAnalysis,
        latencyMs: Date.now() - startedAt,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to open that link.';
      const status = msg.includes('Private') || msg.includes('valid public') ? 400 : 500;
      res.status(status).json({ error: msg });
    }
  });

  app.get('/ask', (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Quotam AI</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@600;700&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet" />
  <style>
    :root {
      --bg: #ffffff;
      --bg-subtle: #f8fafc;
      --border: #e2e8f0;
      --border-strong: #cbd5e1;
      --text: #0f172a;
      --text-muted: #64748b;
      --btn-bg: #0f172a;
      --btn-text: #ffffff;
      --btn-hover: #1e293b;
      --err-bg: #fef2f2;
      --err-border: #fecaca;
      --err-text: #b91c1c;
      --code-bg: #f1f5f9;
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #020617;
        --bg-subtle: #0f172a;
        --border: #1e293b;
        --border-strong: #334155;
        --text: #f1f5f9;
        --text-muted: #94a3b8;
        --btn-bg: #f1f5f9;
        --btn-text: #0f172a;
        --btn-hover: #ffffff;
        --err-bg: rgba(69, 10, 10, 0.45);
        --err-border: rgba(127, 29, 29, 0.7);
        --err-text: #fca5a5;
        --code-bg: #1e293b;
      }
    }
    * { box-sizing: border-box; }
    html, body { height: 100%; margin: 0; }
    body {
      font-family: "DM Sans", system-ui, -apple-system, sans-serif;
      background: var(--bg);
      color: var(--text);
      display: flex;
      flex-direction: column;
      height: 100dvh;
      overflow: hidden;
    }
    header {
      flex-shrink: 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 20px;
      border-bottom: 1px solid var(--border);
      background: var(--bg);
    }
    .icon-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      height: 36px;
      padding: 0 10px;
      border-radius: 10px;
      border: 1px solid var(--border-strong);
      background: var(--bg);
      color: var(--text);
      font: inherit;
      font-size: 13px;
      font-weight: 500;
      text-decoration: none;
      cursor: pointer;
      transition: background 0.15s ease;
    }
    .icon-btn.square { width: 36px; padding: 0; }
    .icon-btn:hover:not(:disabled) { background: var(--bg-subtle); }
    .icon-btn:disabled { opacity: 0.35; cursor: not-allowed; }
    .icon-btn:focus-visible, select:focus-visible, textarea:focus-visible, .send-btn:focus-visible {
      outline: 2px solid var(--text);
      outline-offset: 2px;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 12px;
      min-width: 0;
    }
    .brand-icon {
      width: 40px;
      height: 40px;
      border-radius: 12px;
      border: 1px solid var(--border-strong);
      background: var(--bg-subtle);
      color: var(--text);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .brand-meta { display: flex; flex-direction: column; min-width: 0; }
    .persona-wrap { position: relative; }
    .persona-trigger {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      height: 40px;
      max-width: min(320px, 64vw);
      padding: 0 12px;
      border-radius: 12px;
      border: 1px solid var(--border);
      background: var(--bg-subtle);
      color: var(--text);
      font-family: "Plus Jakarta Sans", sans-serif;
      font-size: 14px;
      font-weight: 600;
      letter-spacing: -0.01em;
      cursor: pointer;
      transition: background 0.15s ease, border-color 0.15s ease;
    }
    .persona-trigger:hover { background: var(--code-bg); border-color: var(--border-strong); }
    .persona-trigger:focus-visible, .persona-item:focus-visible {
      outline: 2px solid var(--text);
      outline-offset: 2px;
    }
    .persona-trigger-label { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .persona-trigger-sub {
      color: var(--text-muted);
      font-family: "DM Sans", sans-serif;
      font-size: 12px;
      font-weight: 400;
      white-space: nowrap;
    }
    .persona-chevron { flex-shrink: 0; color: var(--text-muted); transition: transform 0.15s ease; }
    .persona-trigger[aria-expanded="true"] .persona-chevron { transform: rotate(180deg); }
    .persona-menu {
      position: absolute;
      top: calc(100% + 8px);
      left: 50%;
      transform: translateX(-50%);
      z-index: 30;
      width: min(330px, calc(100vw - 24px));
      max-height: min(70vh, 420px);
      overflow-y: auto;
      padding: 6px;
      border-radius: 12px;
      border: 1px solid var(--border-strong);
      background: var(--bg);
      box-shadow: 0 12px 28px rgba(15, 23, 42, 0.14);
    }
    .persona-menu[hidden] { display: none; }
    .persona-item {
      width: 100%;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 2px;
      padding: 9px 11px;
      border: none;
      border-radius: 8px;
      background: transparent;
      color: var(--text);
      font: inherit;
      text-align: left;
      cursor: pointer;
      transition: background 0.12s ease;
    }
    .persona-item:hover { background: var(--bg-subtle); }
    .persona-item[aria-selected="true"] { background: var(--code-bg); }
    .persona-item-row {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 14px;
      font-weight: 600;
    }
    .persona-item-desc {
      font-size: 12px;
      line-height: 1.35;
      color: var(--text-muted);
    }
    @media (max-width: 520px) {
      .persona-trigger-sub { display: none; }
    }
    .mode-select option {
      background: var(--bg);
      color: var(--text);
    }
    .select-chevron {
      position: absolute;
      right: 0;
      pointer-events: none;
      color: var(--text-muted);
    }
    .brand-sub {
      font-size: 12px;
      color: var(--text-muted);
      line-height: 1.2;
    }
    main {
      flex: 1;
      min-height: 0;
      overflow-y: auto;
      padding: 24px 20px;
    }
    .thread {
      max-width: 768px;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      gap: 20px;
    }
    .welcome {
      border: 1px solid var(--border);
      background: var(--bg-subtle);
      border-radius: 14px;
      padding: 16px 18px;
      font-size: 15px;
      font-weight: 500;
      line-height: 1.5;
    }
    .msg-user-row {
      display: flex;
      justify-content: flex-end;
    }
    .msg-user {
      max-width: 85%;
      border: 1px solid var(--border);
      background: var(--bg-subtle);
      border-radius: 12px;
      padding: 10px 14px;
      font-size: 15px;
      line-height: 1.55;
      white-space: pre-wrap;
      word-break: break-word;
    }
    .msg-bot {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .msg-bot-body {
      font-size: 15px;
      line-height: 1.68;
      word-break: break-word;
      max-width: 72ch;
    }
    .msg-bot-body p { margin: 0 0 10px; }
    .msg-bot-body p:last-child { margin-bottom: 0; }
    .msg-bot-body h3, .msg-bot-body h4 {
      font-family: "Plus Jakarta Sans", sans-serif;
      font-weight: 700;
      margin: 14px 0 6px;
      line-height: 1.3;
    }
    .msg-bot-body h3 { font-size: 16px; }
    .msg-bot-body h4 { font-size: 15px; }
    .msg-bot-body ul, .msg-bot-body ol {
      margin: 6px 0 10px;
      padding-left: 20px;
    }
    .msg-bot-body li { margin-bottom: 4px; }
    .msg-bot-body code {
      font-family: "JetBrains Mono", monospace;
      font-size: 13px;
      background: var(--code-bg);
      padding: 2px 5px;
      border-radius: 5px;
    }
    .msg-bot-body pre {
      background: var(--code-bg);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 12px 14px;
      overflow-x: auto;
      margin: 8px 0 10px;
    }
    .msg-bot-body pre code {
      background: transparent;
      padding: 0;
    }
    .thinking {
      font-size: 14px;
      color: var(--text-muted);
      padding: 6px 0;
    }
    .error-box {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      border: 1px solid var(--err-border);
      background: var(--err-bg);
      color: var(--err-text);
      border-radius: 10px;
      padding: 10px 14px;
      font-size: 13px;
    }
    .actions-row {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .text-btn {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      border: none;
      background: transparent;
      color: var(--text-muted);
      font: inherit;
      font-size: 12px;
      font-weight: 500;
      padding: 4px 8px;
      border-radius: 6px;
      cursor: pointer;
    }
    .text-btn:hover { background: var(--bg-subtle); color: var(--text); }
    footer {
      flex-shrink: 0;
      border-top: 1px solid var(--border);
      background: var(--bg);
      padding: 12px 16px;
    }
    form {
      max-width: 768px;
      margin: 0 auto;
      display: flex;
      align-items: flex-end;
      gap: 8px;
    }
    .mode-wrap { position: relative; flex-shrink: 0; }
    .mode-select {
      appearance: none;
      height: 42px;
      border: 1px solid var(--border-strong);
      background: var(--bg-subtle);
      color: var(--text);
      border-radius: 12px;
      padding: 0 28px 0 12px;
      font: inherit;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    .mode-wrap .select-chevron { right: 9px; top: 50%; transform: translateY(-50%); }
    textarea {
      flex: 1;
      min-height: 42px;
      max-height: 140px;
      resize: none;
      border: 1px solid var(--border-strong);
      background: var(--bg);
      color: var(--text);
      border-radius: 12px;
      padding: 10px 14px;
      font: inherit;
      font-size: 15px;
      line-height: 1.4;
    }
    textarea::placeholder { color: var(--text-muted); }
    .send-btn {
      width: 42px;
      height: 42px;
      flex-shrink: 0;
      border: none;
      border-radius: 12px;
      background: var(--btn-bg);
      color: var(--btn-text);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: background 0.15s ease, opacity 0.15s ease;
    }
    .send-btn:hover:not(:disabled) { background: var(--btn-hover); }
    .send-btn:disabled { opacity: 0.4; cursor: not-allowed; }
    @media (max-width: 520px) {
      .reset-label { display: none; }
      header { padding: 10px 14px; }
      main { padding: 16px 14px; }
    }
    @media (prefers-reduced-motion: reduce) {
      * { transition: none !important; scroll-behavior: auto !important; }
    }
  </style>
</head>
<body>
  <header>
    <a class="icon-btn square" href="/" aria-label="Open workspace" title="Open workspace">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 19-7-7 7-7"/><path d="M19 12H5"/></svg>
    </a>
    <div class="persona-wrap" id="personaWrap">
      <button id="personaBtn" type="button" class="persona-trigger" aria-haspopup="listbox" aria-expanded="false" aria-label="Select AI persona">
        <span id="personaLabel" class="persona-trigger-label">Quotam AI</span>
        <span id="personaSub" class="persona-trigger-sub">· General Assistant</span>
        <svg class="persona-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>
      </button>
      <div id="personaMenu" class="persona-menu" role="listbox" aria-label="Choose AI persona" hidden></div>
    </div>
    <button id="resetBtn" type="button" class="icon-btn" disabled title="Clear conversation">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>
      <span class="reset-label">Reset</span>
    </button>
  </header>

  <main id="mainScroll">
    <div id="thread" class="thread">
      <div class="welcome">Quotam AI — Ask anything for a fast, direct answer.</div>
    </div>
  </main>

  <footer>
    <form id="askForm">
      <div class="mode-wrap">
        <select id="modeSelect" class="mode-select" aria-label="Answer mode">
          <option value="general">General</option>
          <option value="study">Study</option>
          <option value="research">Research</option>
          <option value="code">Code</option>
          <option value="summary">Summary</option>
        </select>
        <svg class="select-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>
      </div>
      <textarea id="question" rows="1" placeholder="Ask a question..." aria-label="Ask a question"></textarea>
      <button id="sendBtn" type="submit" class="send-btn" disabled aria-label="Send question">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 7-7 7 7"/><path d="M12 19V5"/></svg>
      </button>
    </form>
  </footer>

  <script>
    const PERSONAS = {
      general: { label: "Quotam AI", sub: "General Assistant", desc: "Clear, direct, accurate answers across any topic.", placeholder: "Ask a question...", instruction: "You are Quotam AI, an answering-only assistant. Give crisp, accurate, direct answers." },
      coding: { label: "Coding Assistant", sub: "Engineering", desc: "Clean code, debugging help, and concise technical advice.", placeholder: "Paste code or describe what to build or debug...", instruction: "You are Quotam AI acting as a Senior Coding Assistant. Provide clean code and concise technical notes. Answering only." },
      writer: { label: "Creative Writer", sub: "Storytelling & Copy", desc: "Vivid prose, compelling stories, headlines, and rewrites.", placeholder: "Share a story idea, draft, or tone to write in...", instruction: "You are Quotam AI acting as a Creative Writer. Craft vivid, expressive prose with natural rhythm. Answering only." },
      companion: { label: "Friendly Companion", sub: "Conversation", desc: "Warm, empathetic, natural everyday chat and encouragement.", placeholder: "Say hello or share what is on your mind...", instruction: "You are Quotam AI acting as a Friendly Companion. Respond warmly, supportively, and naturally. Answering only." },
      tutor: { label: "Study Tutor", sub: "Learning", desc: "Patient step-by-step explanations with relatable analogies.", placeholder: "Ask about a concept you want to learn...", instruction: "You are Quotam AI acting as a Patient Study Tutor. Explain step-by-step with relatable analogies. Answering only." },
      researcher: { label: "Research Analyst", sub: "Analysis", desc: "Structured synthesis covering facts, nuances, and trade-offs.", placeholder: "Ask a question to analyze thoroughly...", instruction: "You are Quotam AI acting as a Research Analyst. Deliver structured analysis covering key facts and trade-offs. Answering only." }
    };
    const MODES = {
      general: { depth: "fast", prefix: "" },
      study: { depth: "balanced", prefix: "Explain clearly for studying and learning:" },
      research: { depth: "deep", prefix: "Provide a clear, structured factual explanation:" },
      code: { depth: "balanced", prefix: "Answer with clean code and concise explanation:" },
      summary: { depth: "fast", prefix: "Summarize cleanly with bullet takeaways:" }
    };
    const PERSONA_KEY = "quotam_selected_persona_v1";

    const threadEl = document.getElementById("thread");
    const mainScroll = document.getElementById("mainScroll");
    const formEl = document.getElementById("askForm");
    const inputEl = document.getElementById("question");
    const sendBtn = document.getElementById("sendBtn");
    const resetBtn = document.getElementById("resetBtn");
    const personaWrap = document.getElementById("personaWrap");
    const personaBtn = document.getElementById("personaBtn");
    const personaLabel = document.getElementById("personaLabel");
    const personaSub = document.getElementById("personaSub");
    const personaMenu = document.getElementById("personaMenu");
    const modeSelect = document.getElementById("modeSelect");

    let activePersonaKey = "general";
    let messages = [];
    let isStreaming = false;
    let activeController = null;

    function renderPersonaMenu() {
      personaMenu.textContent = "";
      Object.keys(PERSONAS).forEach((key) => {
        const p = PERSONAS[key];
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "persona-item";
        btn.setAttribute("role", "option");
        btn.setAttribute("aria-selected", key === activePersonaKey ? "true" : "false");
        const row = document.createElement("div");
        row.className = "persona-item-row";
        const name = document.createElement("span");
        name.textContent = p.label;
        row.appendChild(name);
        if (key === activePersonaKey) {
          const check = document.createElement("span");
          check.textContent = "✓";
          check.setAttribute("aria-hidden", "true");
          row.appendChild(check);
        }
        const desc = document.createElement("span");
        desc.className = "persona-item-desc";
        desc.textContent = p.desc;
        btn.appendChild(row);
        btn.appendChild(desc);
        btn.addEventListener("click", () => {
          applyPersonaUi(key);
          try { localStorage.setItem(PERSONA_KEY, key); } catch {}
          setPersonaMenuOpen(false);
        });
        personaMenu.appendChild(btn);
      });
    }

    function setPersonaMenuOpen(open) {
      personaMenu.hidden = !open;
      personaBtn.setAttribute("aria-expanded", open ? "true" : "false");
      if (open) renderPersonaMenu();
    }

    function applyPersonaUi(id) {
      const key = PERSONAS[id] ? id : "general";
      const p = PERSONAS[key];
      activePersonaKey = key;
      personaLabel.textContent = p.label;
      personaSub.textContent = "· " + p.sub;
      inputEl.placeholder = p.placeholder;
      return key;
    }

    try {
      const saved = localStorage.getItem(PERSONA_KEY);
      if (saved && PERSONAS[saved]) applyPersonaUi(saved);
    } catch {}

    personaBtn.addEventListener("click", () => {
      setPersonaMenuOpen(personaMenu.hidden);
    });
    document.addEventListener("mousedown", (e) => {
      if (!personaMenu.hidden && !personaWrap.contains(e.target)) {
        setPersonaMenuOpen(false);
      }
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !personaMenu.hidden) {
        setPersonaMenuOpen(false);
      }
    });

    function autoGrow() {
      inputEl.style.height = "auto";
      inputEl.style.height = Math.min(140, inputEl.scrollHeight) + "px";
      if (!isStreaming) {
        sendBtn.disabled = !inputEl.value.trim();
      }
    }
    inputEl.addEventListener("input", autoGrow);
    inputEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        if (!isStreaming && inputEl.value.trim()) formEl.requestSubmit();
      }
    });

    function makeSvgIcon(type) {
      const NS = "http://www.w3.org/2000/svg";
      const svg = document.createElementNS(NS, "svg");
      svg.setAttribute("viewBox", "0 0 24 24");
      if (type === "stop") {
        svg.setAttribute("width", "13");
        svg.setAttribute("height", "13");
        svg.setAttribute("fill", "currentColor");
        const rect = document.createElementNS(NS, "rect");
        rect.setAttribute("x", "4");
        rect.setAttribute("y", "4");
        rect.setAttribute("width", "16");
        rect.setAttribute("height", "16");
        rect.setAttribute("rx", "2");
        svg.appendChild(rect);
      } else {
        svg.setAttribute("width", "16");
        svg.setAttribute("height", "16");
        svg.setAttribute("fill", "none");
        svg.setAttribute("stroke", "currentColor");
        svg.setAttribute("stroke-width", "2.2");
        svg.setAttribute("stroke-linecap", "round");
        svg.setAttribute("stroke-linejoin", "round");
        const p1 = document.createElementNS(NS, "path");
        p1.setAttribute("d", "m5 12 7-7 7 7");
        const p2 = document.createElementNS(NS, "path");
        p2.setAttribute("d", "M12 19V5");
        svg.appendChild(p1);
        svg.appendChild(p2);
      }
      return svg;
    }

    function setSendButtonMode(streaming) {
      sendBtn.textContent = "";
      if (streaming) {
        sendBtn.type = "button";
        sendBtn.disabled = false;
        sendBtn.setAttribute("aria-label", "Stop answer");
        sendBtn.appendChild(makeSvgIcon("stop"));
      } else {
        sendBtn.type = "submit";
        sendBtn.disabled = !inputEl.value.trim();
        sendBtn.setAttribute("aria-label", "Send question");
        sendBtn.appendChild(makeSvgIcon("send"));
      }
    }

    sendBtn.addEventListener("click", () => {
      if (isStreaming && activeController) {
        activeController.abort();
      }
    });

    resetBtn.addEventListener("click", () => {
      if (activeController) activeController.abort();
      messages = [];
      renderThread();
    });

    function appendInline(parent, text) {
      const re = /(\`[^\`]+\`|\\*\\*[^*]+\\*\\*|\\*[^*]+\\*)/g;
      let last = 0;
      let m;
      while ((m = re.exec(text)) !== null) {
        if (m.index > last) parent.appendChild(document.createTextNode(text.slice(last, m.index)));
        const tok = m[0];
        if (tok.startsWith("\`")) {
          const el = document.createElement("code");
          el.textContent = tok.slice(1, -1);
          parent.appendChild(el);
        } else if (tok.startsWith("**")) {
          const el = document.createElement("strong");
          el.textContent = tok.slice(2, -2);
          parent.appendChild(el);
        } else {
          const el = document.createElement("em");
          el.textContent = tok.slice(1, -1);
          parent.appendChild(el);
        }
        last = re.lastIndex;
      }
      if (last < text.length) parent.appendChild(document.createTextNode(text.slice(last)));
    }

    function renderMarkdownSafe(container, raw) {
      container.textContent = "";
      const parts = String(raw || "").split(/(\`\`\`[\\s\\S]*?\`\`\`)/g);
      for (const part of parts) {
        if (!part) continue;
        if (part.startsWith("\`\`\`")) {
          const clean = part.replace(/^\`\`\`[a-zA-Z0-9_-]*\\n?/, "").replace(/\`\`\`$/, "");
          const pre = document.createElement("pre");
          const code = document.createElement("code");
          code.textContent = clean.replace(/\\n$/, "");
          pre.appendChild(code);
          container.appendChild(pre);
          continue;
        }
        const lines = part.split("\\n");
        let listEl = null;
        let listType = null;
        const flushList = () => { listEl = null; listType = null; };
        for (const line of lines) {
          const t = line.trim();
          if (!t) { flushList(); continue; }
          if (t.startsWith("### ")) {
            flushList();
            const h = document.createElement("h3");
            appendInline(h, t.slice(4));
            container.appendChild(h);
          } else if (t.startsWith("## ") || t.startsWith("# ")) {
            flushList();
            const h = document.createElement("h3");
            appendInline(h, t.replace(/^#+\\s+/, ""));
            container.appendChild(h);
          } else if (/^[-*]\\s+/.test(t)) {
            if (listType !== "ul") {
              listEl = document.createElement("ul");
              listType = "ul";
              container.appendChild(listEl);
            }
            const li = document.createElement("li");
            appendInline(li, t.replace(/^[-*]\\s+/, ""));
            listEl.appendChild(li);
          } else if (/^\\d+\\.\\s+/.test(t)) {
            if (listType !== "ol") {
              listEl = document.createElement("ol");
              listType = "ol";
              container.appendChild(listEl);
            }
            const li = document.createElement("li");
            appendInline(li, t.replace(/^\\d+\\.\\s+/, ""));
            listEl.appendChild(li);
          } else {
            flushList();
            const p = document.createElement("p");
            appendInline(p, t);
            container.appendChild(p);
          }
        }
      }
    }

    function renderThread() {
      threadEl.textContent = "";
      const welcome = document.createElement("div");
      welcome.className = "welcome";
      welcome.textContent = "Quotam AI — Ask anything for a fast, direct answer.";
      threadEl.appendChild(welcome);

      resetBtn.disabled = messages.length === 0;

      messages.forEach((msg, idx) => {
        if (msg.role === "user") {
          const row = document.createElement("div");
          row.className = "msg-user-row";
          const bubble = document.createElement("div");
          bubble.className = "msg-user";
          bubble.textContent = msg.text;
          row.appendChild(bubble);
          threadEl.appendChild(row);
          return;
        }
        const wrap = document.createElement("div");
        wrap.className = "msg-bot";
        const isLast = idx === messages.length - 1;
        if (msg.error) {
          const errBox = document.createElement("div");
          errBox.className = "error-box";
          const span = document.createElement("span");
          span.textContent = msg.error;
          const retry = document.createElement("button");
          retry.type = "button";
          retry.className = "icon-btn";
          retry.textContent = "Retry";
          retry.disabled = isStreaming;
          retry.addEventListener("click", () => {
            const history = messages.slice(0, idx);
            runAnswer(history);
          });
          errBox.appendChild(span);
          errBox.appendChild(retry);
          wrap.appendChild(errBox);
        } else if (msg.text) {
          const body = document.createElement("div");
          body.className = "msg-bot-body";
          renderMarkdownSafe(body, msg.text);
          wrap.appendChild(body);
          if (!(isStreaming && isLast)) {
            const actions = document.createElement("div");
            actions.className = "actions-row";
            const copyBtn = document.createElement("button");
            copyBtn.type = "button";
            copyBtn.className = "text-btn";
            copyBtn.textContent = "Copy";
            copyBtn.addEventListener("click", async () => {
              try {
                await navigator.clipboard.writeText(msg.text);
                copyBtn.textContent = "Copied";
                setTimeout(() => { copyBtn.textContent = "Copy"; }, 1400);
              } catch {}
            });
            actions.appendChild(copyBtn);
            wrap.appendChild(actions);
          }
        } else if (isStreaming && isLast) {
          const th = document.createElement("div");
          th.className = "thinking";
          th.textContent = "Quotam AI is answering...";
          wrap.appendChild(th);
        }
        threadEl.appendChild(wrap);
      });
      mainScroll.scrollTop = mainScroll.scrollHeight;
    }

    async function runAnswer(history) {
      const botId = "b_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6);
      messages = [...history, { id: botId, role: "model", text: "" }];
      const controller = new AbortController();
      activeController = controller;
      isStreaming = true;
      setSendButtonMode(true);
      renderThread();

      const personaKey = PERSONAS[activePersonaKey] ? activePersonaKey : "general";
      const persona = PERSONAS[personaKey];
      const mode = MODES[modeSelect.value] || MODES.general;
      const payloadMessages = history
        .filter((m) => !m.error && m.text && m.text.trim())
        .slice(-24)
        .map((m, i, arr) => ({
          role: m.role,
          text: i === arr.length - 1 && m.role === "user" && mode.prefix
            ? mode.prefix + "\\n\\n" + m.text
            : m.text
        }));
      const bodyStr = JSON.stringify({
        messages: payloadMessages,
        answerOnly: true,
        personaId: personaKey,
        reasoningDepth: mode.depth,
        customInstructions: { responseStyle: persona.instruction }
      });

      let accumulated = "";
      let errMsg = "";
      let stallTimer = null;
      const clearStall = () => {
        if (stallTimer) {
          clearTimeout(stallTimer);
          stallTimer = null;
        }
      };
      const armStall = (streamAbort) => {
        clearStall();
        stallTimer = setTimeout(() => streamAbort.abort(), 12000);
      };
      const handleRawEvent = (ev) => {
        const line = ev.split("\\n").find((l) => l.startsWith("data: "));
        if (!line) return;
        let d;
        try { d = JSON.parse(line.slice(6)); } catch { return; }
        if (d.type === "chunk" && d.text) {
          accumulated += d.text;
          messages = messages.map((m) => m.id === botId ? { ...m, text: accumulated } : m);
          renderThread();
        } else if (d.type === "error") {
          errMsg = d.error || "Unable to generate answer.";
        }
      };
      try {
        const streamAbort = new AbortController();
        const onUserAbort = () => streamAbort.abort();
        controller.signal.addEventListener("abort", onUserAbort, { once: true });
        try {
          armStall(streamAbort);
          const res = await fetch("/api/chat/stream", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: bodyStr,
            signal: streamAbort.signal
          });
          if (!res.ok || !res.body) throw new Error("Stream unavailable");
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = "";
          while (true) {
            const { done, value } = await reader.read();
            if (done) {
              buffer += decoder.decode();
              for (const trailing of buffer.split("\\n\\n")) {
                if (trailing.trim()) handleRawEvent(trailing);
              }
              break;
            }
            armStall(streamAbort);
            buffer += decoder.decode(value, { stream: true });
            const events = buffer.split("\\n\\n");
            buffer = events.pop() || "";
            for (const ev of events) {
              handleRawEvent(ev);
            }
          }
        } catch (streamErr) {
          if (controller.signal.aborted) return;
          if (!errMsg) errMsg = streamErr && streamErr.message ? streamErr.message : "Unable to connect.";
        } finally {
          clearStall();
          controller.signal.removeEventListener("abort", onUserAbort);
        }

        if (!accumulated.trim() && !controller.signal.aborted) {
          const fallback = await fetch("/api/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: bodyStr,
            signal: controller.signal
          });
          const data = await fallback.json().catch(() => ({}));
          if (!fallback.ok) throw new Error(data.error || errMsg || "Unable to generate answer.");
          accumulated = (data.answer || data.text || "").trim();
          if (!accumulated) throw new Error("Empty answer returned. Please retry.");
          messages = messages.map((m) => m.id === botId ? { ...m, text: accumulated, error: undefined } : m);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        const msg = err && err.message ? err.message : (errMsg || "Unable to reach Quotam AI.");
        messages = messages.map((m) => m.id === botId ? { ...m, error: msg } : m);
      } finally {
        activeController = null;
        isStreaming = false;
        setSendButtonMode(false);
        renderThread();
      }
    }

    formEl.addEventListener("submit", (e) => {
      e.preventDefault();
      if (isStreaming) return;
      const text = inputEl.value.trim();
      if (!text) return;
      inputEl.value = "";
      autoGrow();
      const history = [...messages, { id: "u_" + Date.now(), role: "user", text }];
      runAnswer(history);
    });
  </script>
</body>
</html>`);
  });

  app.post('/api/chat', async (req: Request, res: Response) => {
    const startedAt = Date.now();
    const {
      messages,
      message,
      answerOnly,
      personaId,
      reasoningDepth = 'fast',
      customInstructions,
      responseLanguage,
    } = (req.body || {}) as {
      messages?: MessagePayload[];
      message?: string;
      answerOnly?: boolean;
      personaId?: string;
      mode?: ModeKey;
      reasoningDepth?: DepthKey;
      customInstructions?: { aboutUser?: string; responseStyle?: string };
      responseLanguage?: string;
    };

    const singleMessage =
      typeof message === 'string' ? message.trim().slice(0, 12000) : '';
    const resolvedMessages: MessagePayload[] | null =
      Array.isArray(messages) && messages.length > 0
        ? messages
        : singleMessage
          ? [{ role: 'user', text: singleMessage }]
          : null;

    if (!resolvedMessages) {
      res.status(400).json({ error: 'A message or messages array is required.' });
      return;
    }

    const activePersonaId = normalizePersonaId(personaId);
    const answerOnlyMode =
      answerOnly !== false &&
      (isAnswerOnlyRequest(answerOnly, customInstructions) || activePersonaId !== null);
    const safeMessages = sanitizeChatMessages(resolvedMessages);
    const enableSearch = !answerOnlyMode && needsLiveWebSearch(safeMessages);

    try {
      const ai = getAIClient();
      const { enrichedMessages, linkCards } = answerOnlyMode
        ? { enrichedMessages: safeMessages, linkCards: [] as ChatLinkCardPayload[] }
        : await attachInspectedLinkContextToMessages(safeMessages);
      const contents = buildContents(enrichedMessages);

      const difficulty = classifyQuestionDifficulty(safeMessages, reasoningDepth);
      const speedInstruction = buildPersonaAwareSpeedRule(difficulty, activePersonaId);
      const systemInstruction = `${buildSparkInstruction(customInstructions, responseLanguage, { answerOnly: answerOnlyMode, personaId: activePersonaId })}${speedInstruction}`;
      const seenUris = new Set<string>();
      const sources: Array<{ title: string; uri: string }> = [];
      let answerText = '';

      if (enableSearch && !isSearchQuotaExhaustedNow()) {
        try {
          const searchRes = await withTimeout(
            ai.models.generateContent({
              model: SPARK_MODEL,
              contents,
              config: {
                systemInstruction,
                tools: [{ googleSearch: {} }],
                thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
              },
            }),
            2200
          );
          const candidateText = (searchRes.text ?? '').trim();
          if (candidateText) {
            answerText = candidateText;
            const groundingChunks =
              searchRes.candidates?.[0]?.groundingMetadata?.groundingChunks;
            if (Array.isArray(groundingChunks)) {
              for (const g of groundingChunks) {
                const web = g?.web;
                if (web?.uri && !seenUris.has(web.uri)) {
                  seenUris.add(web.uri);
                  sources.push({ title: web.title || web.uri, uri: web.uri });
                }
              }
            }
          }
        } catch (searchErr) {
          noteIfSearchQuotaError(searchErr);
        }
      }

      if (!answerText) {
        const fastBudgets = [difficulty === 'easy' ? 2800 : 4800, 7500];
        for (const budgetMs of fastBudgets) {
          if (answerText) break;
          try {
            const interaction = await withTimeout(
              ai.interactions.create({
                model: SPARK_MODEL,
                input: buildInteractionInput(enrichedMessages),
                system_instruction: systemInstruction,
                generation_config: {
                  thinking_level: difficulty === 'easy' ? 'minimal' : 'low',
                },
                store: false,
              } as Parameters<typeof ai.interactions.create>[0]),
              budgetMs
            );
            const ia = interaction as { output_text?: string };
            answerText = (ia.output_text ?? '').trim();
          } catch {
            // Try next fast attempt or fall through to generateWithResilience
          }
        }
      }

      if (!answerText) {
        const response = await generateWithResilience(ai, {
          model: SPARK_MODEL,
          contents,
          config: { systemInstruction },
          depth: difficulty === 'easy' ? 'fast' : reasoningDepth,
          timeoutMs: difficulty === 'easy' ? 7500 : 14000,
        });
        answerText = (response.text ?? '').trim();
      }

      if (!answerText) {
        const rescue = await withTimeout(
          ai.models.generateContent({
            model: 'gemini-3.5-flash-lite',
            contents,
            config: {
              systemInstruction,
              thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
            },
          }),
          9000
        );
        answerText = (rescue.text ?? '').trim();
      }

      if (!answerText) {
        throw new Error('TIMEOUT');
      }

      res.json({
        text: answerText,
        answer: answerText,
        sources,
        ...(linkCards.length > 0 ? { linkCards } : {}),
        latencyMs: Date.now() - startedAt,
      });
    } catch (err) {
      const formatted = formatGeminiError(err, 'chat');
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/chat/stream', async (req: Request, res: Response) => {
    const startedAt = Date.now();
    const {
      messages,
      answerOnly,
      personaId,
      reasoningDepth = 'fast',
      customInstructions,
      responseLanguage,
    } = (req.body || {}) as {
      messages?: MessagePayload[];
      answerOnly?: boolean;
      personaId?: string;
      mode?: ModeKey;
      reasoningDepth?: DepthKey;
      customInstructions?: { aboutUser?: string; responseStyle?: string };
      responseLanguage?: string;
    };

    if (!Array.isArray(messages) || messages.length === 0) {
      res.status(400).json({ error: 'Messages array is required.' });
      return;
    }

    const activePersonaId = normalizePersonaId(personaId);
    const answerOnlyMode =
      answerOnly === true || (answerOnly !== false && isAnswerOnlyRequest(answerOnly, customInstructions));
    const safeMessages = sanitizeChatMessages(messages);
    const enableSearch = !answerOnlyMode && needsLiveWebSearch(safeMessages);

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(': connected\n\n');

    let closed = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        closed = true;
      }
    });

    const keepalive = setInterval(() => {
      if (!closed && !res.writableEnded) {
        res.write(': keepalive\n\n');
      }
    }, 3000);

    const sendEvent = (payload: Record<string, unknown>) => {
      if (!closed && !res.writableEnded) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    try {
      const ai = getAIClient();
      const { enrichedMessages, linkCards } = answerOnlyMode
        ? { enrichedMessages: safeMessages, linkCards: [] as ChatLinkCardPayload[] }
        : await attachInspectedLinkContextToMessages(safeMessages);
      if (!answerOnlyMode && linkCards.length > 0) {
        sendEvent({ type: 'linkCards', linkCards });
      }
      const contents = buildContents(enrichedMessages);

      const difficulty = classifyQuestionDifficulty(safeMessages, reasoningDepth);
      const speedInstruction = buildPersonaAwareSpeedRule(difficulty, activePersonaId);
      const systemInstruction = `${buildSparkInstruction(customInstructions, responseLanguage, { answerOnly: answerOnlyMode, personaId: activePersonaId })}${speedInstruction}`;

      const seenUris = new Set<string>();
      const collectedSources: Array<{ title: string; uri: string }> = [];
      let emittedAnyText = false;

      // Fast Google Search grounding attempt with 5-min circuit breaker on 429/403
      if (enableSearch && !isSearchQuotaExhaustedNow() && !closed) {
        try {
          const searchRes = await withTimeout(
            ai.models.generateContent({
              model: SPARK_MODEL,
              contents,
              config: {
                systemInstruction,
                tools: [{ googleSearch: {} }],
                thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
              },
            }),
            2200
          );
          const candidateText = (searchRes.text ?? '').trim();
          if (candidateText && !closed) {
            emittedAnyText = true;
            sendEvent({ type: 'chunk', text: candidateText });
            const groundingChunks =
              searchRes.candidates?.[0]?.groundingMetadata?.groundingChunks;
            if (Array.isArray(groundingChunks)) {
              for (const g of groundingChunks) {
                const web = g?.web;
                if (web?.uri && !seenUris.has(web.uri)) {
                  seenUris.add(web.uri);
                  collectedSources.push({
                    title: web.title || web.uri,
                    uri: web.uri,
                  });
                }
              }
            }
          }
        } catch (searchErr) {
          noteIfSearchQuotaError(searchErr);
        }
      }

      // Primary ultra-fast Interactions API stream (easy ~0.7–1.8s, hard ~1.7–3.5s)
      if (!emittedAnyText && !closed) {
        const fastAttempts = [
          {
            firstTokenBudget: difficulty === 'easy' ? 2800 : 4000,
            totalBudget: difficulty === 'easy' ? 12000 : 25000,
          },
          {
            firstTokenBudget: 6500,
            totalBudget: 25000,
          },
        ];

        for (const attemptCfg of fastAttempts) {
          if (emittedAnyText || closed) break;
          let fastTimer: ReturnType<typeof setTimeout> | undefined;
          let cancelledFast = false;
          try {
            const fastStreamPromise = (async () => {
              const stream = await ai.interactions.create({
                model: SPARK_MODEL,
                input: buildInteractionInput(enrichedMessages),
                system_instruction: systemInstruction,
                generation_config: {
                  thinking_level: difficulty === 'easy' ? 'minimal' : 'low',
                },
                stream: true,
                store: false,
              } as Parameters<typeof ai.interactions.create>[0]);
              for await (const ev of stream as AsyncIterable<{
                event_type?: string;
                delta?: { type?: string; text?: string };
              }>) {
                if (closed || cancelledFast) break;
                if (
                  ev.event_type === 'step.delta' &&
                  ev.delta?.type === 'text' &&
                  ev.delta.text
                ) {
                  if (!emittedAnyText && fastTimer) {
                    clearTimeout(fastTimer);
                    fastTimer = undefined;
                  }
                  emittedAnyText = true;
                  sendEvent({ type: 'chunk', text: ev.delta.text });
                }
              }
            })();

            await withTimeout(
              Promise.race([
                fastStreamPromise,
                new Promise<never>((_resolve, reject) => {
                  fastTimer = setTimeout(() => {
                    if (!emittedAnyText) {
                      cancelledFast = true;
                      reject(new Error('TIMEOUT'));
                    }
                  }, attemptCfg.firstTokenBudget);
                }),
              ]),
              attemptCfg.totalBudget
            );
            if (fastTimer) clearTimeout(fastTimer);
          } catch {
            if (fastTimer) clearTimeout(fastTimer);
            cancelledFast = true;
            // Retry or fall back cleanly if no tokens were emitted yet
          }
        }
      }

      if (!emittedAnyText && !closed) {
        try {
          await streamWithResilience(
            ai,
            {
              model: SPARK_MODEL,
              contents,
              config: { systemInstruction },
              depth: difficulty === 'easy' ? 'fast' : reasoningDepth,
              timeoutMs: 30000,
              firstTokenTimeoutMs: 9000,
            },
            (chunkText, groundingChunks) => {
              if (closed) return;
              if (chunkText) {
                emittedAnyText = true;
                sendEvent({ type: 'chunk', text: chunkText });
              }
              if (Array.isArray(groundingChunks)) {
                for (const item of groundingChunks) {
                  const g = item as { web?: { title?: string; uri?: string } };
                  const web = g?.web;
                  if (web?.uri && !seenUris.has(web.uri)) {
                    seenUris.add(web.uri);
                    collectedSources.push({
                      title: web.title || web.uri,
                      uri: web.uri,
                    });
                  }
                }
              }
            }
          );
        } catch {
          // Fall through to final unary rescue below
        }
      }

      // Final guaranteed unary rescue before ever emitting an error
      if (!emittedAnyText && !closed) {
        const rescueSteps: Array<() => Promise<string>> = [
          async () => {
            const ia = (await withTimeout(
              ai.interactions.create({
                model: 'gemini-3.5-flash-lite',
                input: buildInteractionInput(enrichedMessages),
                system_instruction: systemInstruction,
                generation_config: { thinking_level: 'minimal' },
                store: false,
              } as Parameters<typeof ai.interactions.create>[0]),
              9500
            )) as { output_text?: string };
            return (ia.output_text ?? '').trim();
          },
          async () => {
            const g = await withTimeout(
              ai.models.generateContent({
                model: 'gemini-3.5-flash-lite',
                contents,
                config: {
                  systemInstruction,
                  thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
                },
              }),
              9500
            );
            return (g.text ?? '').trim();
          },
        ];

        for (const step of rescueSteps) {
          if (emittedAnyText || closed) break;
          try {
            const txt = await step();
            if (txt && !closed) {
              emittedAnyText = true;
              sendEvent({ type: 'chunk', text: txt });
            }
          } catch {
            // Try next rescue step
          }
        }
      }

      if (closed) {
        clearInterval(keepalive);
        return;
      }

      if (!emittedAnyText) {
        throw new Error('TIMEOUT');
      }

      if (collectedSources.length > 0) {
        sendEvent({ type: 'sources', sources: collectedSources });
      }

      sendEvent({ type: 'done', latencyMs: Date.now() - startedAt });
      if (!res.writableEnded) res.end();
    } catch (err) {
      const formatted = formatGeminiError(err, 'chat');
      sendEvent({ type: 'error', error: formatted.message });
      if (!res.writableEnded) res.end();
    } finally {
      clearInterval(keepalive);
    }
  });

  app.post('/api/synthesize', async (req: Request, res: Response) => {
    const onlineCaller = await requireOnlineUser(req, res);
    if (onlineCaller === 'offline') return;
    const { messages, responseLanguage } = (req.body || {}) as {
      messages?: MessagePayload[];
      responseLanguage?: string;
    };
    if (!Array.isArray(messages) || messages.length === 0) {
      res.status(400).json({ error: 'Conversation messages are required to synthesize a brief.' });
      return;
    }

    try {
      const ai = getAIClient();
      const transcript = messages
        .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.text}`)
        .join('\n\n');

      const response = await generateWithResilience(ai, {
        model: SPARK_MODEL,
        contents: `Distill the following conversation into a clear, actionable structured brief.\n\n${transcript}`,
        depth: 'fast',
        config: {
          systemInstruction:
            `Extract an accurate, concise structured brief from the conversation. Avoid filler and focus on concrete takeaways, decisions, action items, and open questions.\n\n${buildLanguageRule(responseLanguage)}`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: {
                type: Type.STRING,
                description: 'A short descriptive title for the brief (max 8 words).',
              },
              summary: {
                type: Type.STRING,
                description: 'A 2 to 3 sentence executive summary of the discussion.',
              },
              keyFindings: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '3 to 6 concise key takeaways or insights.',
              },
              actionItems: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Concrete next steps or recommendations.',
              },
              openQuestions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Up to 3 unresolved questions or areas to investigate next.',
              },
            },
            required: ['title', 'summary', 'keyFindings', 'actionItems', 'openQuestions'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json({
        brief: {
          title: parsed.title || 'Conversation Brief',
          summary: parsed.summary || '',
          keyFindings: Array.isArray(parsed.keyFindings) ? parsed.keyFindings : [],
          actionItems: Array.isArray(parsed.actionItems) ? parsed.actionItems : [],
          openQuestions: Array.isArray(parsed.openQuestions) ? parsed.openQuestions : [],
          updatedAt: Date.now(),
        },
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/summarize', async (req: Request, res: Response) => {
    const startedAt = Date.now();
    const onlineCaller = await requireOnlineUser(req, res);
    if (onlineCaller === 'offline') return;
    const {
      text,
      style = 'balanced',
      focus = '',
      responseLanguage,
    } = (req.body || {}) as {
      text?: string;
      style?: 'concise' | 'balanced' | 'detailed';
      focus?: string;
      responseLanguage?: string;
    };

    const trimmed = typeof text === 'string' ? text.trim() : '';
    if (trimmed.length < 20) {
      res.status(400).json({
        error: 'Please enter or paste at least 20 characters of text to summarize.',
      });
      return;
    }

    const cappedText = trimmed.slice(0, 150000);
    const sourceWords = cappedText.split(/\s+/).filter(Boolean).length;

    const bulletTarget =
      style === 'concise'
        ? '3 to 4 crisp takeaways (mark 1–2 as primary)'
        : style === 'detailed'
          ? '6 to 8 thorough takeaways (mark 2–3 as primary)'
          : '4 to 6 clear takeaways (mark 2 as primary)';

    const focusClause =
      typeof focus === 'string' && focus.trim()
        ? `\nPrioritize aspects related to: "${focus.trim()}".`
        : '';

    try {
      const ai = getAIClient();
      const response = await generateWithResilience(ai, {
        model: SPARK_MODEL,
        depth: style === 'detailed' ? 'balanced' : 'fast',
        contents: `Summarize the following long-form text into ${bulletTarget}.${focusClause}\n\nSOURCE TEXT:\n${cappedText}`,
        config: {
          systemInstruction:
            `You are Spark Summarizer. Distill long-form articles, reports, transcripts, and documents into an accurate executive overview and a scannable bulleted list of takeaways. Mark only the 1–3 highest-impact insights as "primary" and the rest as "supporting". Never invent facts not present in the source text.\n\n${buildLanguageRule(responseLanguage)}`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: {
                type: Type.STRING,
                description: 'A clear, concise title describing the source text (max 10 words).',
              },
              overview: {
                type: Type.STRING,
                description: 'A 1 to 2 sentence summary capturing the central thesis or outcome.',
              },
              takeaways: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    headline: {
                      type: Type.STRING,
                      description: 'Short 2 to 6 word bold lead-in summarizing the point.',
                    },
                    detail: {
                      type: Type.STRING,
                      description: '1 to 2 clear sentences explaining the takeaway accurately.',
                    },
                    priority: {
                      type: Type.STRING,
                      description: 'Either "primary" for the top 1-3 most critical takeaways or "supporting" for secondary points.',
                    },
                  },
                  required: ['headline', 'detail', 'priority'],
                },
              },
            },
            required: ['title', 'overview', 'takeaways'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        title?: string;
        overview?: string;
        takeaways?: Array<{
          headline?: string;
          detail?: string;
          priority?: string;
        }>;
      };

      const takeaways = Array.isArray(parsed.takeaways)
        ? parsed.takeaways.map((t) => ({
            headline: t.headline || 'Key Point',
            detail: t.detail || '',
            priority: (t.priority === 'primary' ? 'primary' : 'supporting') as
              | 'primary'
              | 'supporting',
          }))
        : [];

      const summaryText = [
        parsed.overview || '',
        ...takeaways.map((t) => `${t.headline} ${t.detail}`),
      ].join(' ');
      const summaryWords = summaryText.split(/\s+/).filter(Boolean).length;

      res.json({
        summary: {
          title: parsed.title || 'Text Summary',
          overview: parsed.overview || '',
          takeaways,
          sourceWords,
          summaryWords,
          latencyMs: Date.now() - startedAt,
        },
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/tasks/analyze', async (req: Request, res: Response) => {
    const startedAt = Date.now();
    const onlineCaller = await requireOnlineUser(req, res);
    if (onlineCaller === 'offline') return;
    const {
      input,
      existingCategories = [],
      currentTimeIso = new Date().toISOString(),
      responseLanguage,
    } = (req.body || {}) as {
      input?: string;
      existingCategories?: string[];
      currentTimeIso?: string;
      responseLanguage?: string;
    };

    const trimmed = typeof input === 'string' ? input.trim() : '';
    if (trimmed.length < 3) {
      res.status(400).json({ error: 'Please enter at least one task to analyze.' });
      return;
    }

    const categoryHint =
      Array.isArray(existingCategories) && existingCategories.length > 0
        ? `Reuse one of these existing categories when appropriate: ${existingCategories.join(', ')}. Otherwise choose a crisp 1-word category.`
        : 'Assign a crisp 1-word category.';

    try {
      const ai = getAIClient();
      const response = await generateWithResilience(ai, {
        model: SPARK_MODEL,
        depth: 'fast',
        contents: `Current local timestamp: ${currentTimeIso}\n\nAnalyze the following user task input. If the input contains multiple distinct tasks (on separate lines, bullet points, or separated by semicolons), split them into separate task objects; if it is a single task, return 1 task object.\n\nUSER INPUT:\n${trimmed.slice(0, 12000)}`,
        config: {
          systemInstruction: `You are Spark Task Analyzer. For each user task:
1) Clean up the title into a concise, action-oriented task title.
2) Assign priority ("high", "medium", or "low") based on urgency, deadlines, blockers, and real-world impact, plus a short 1-sentence priorityReason.
3) Estimate realistic suggestedDurationMinutes (e.g. 15, 30, 45, 60, 90, 120).
4) Recommend a practical suggestedWindow.
5) ${categoryHint}
6) Provide a concrete 1-sentence nextStep to start immediately.
Keep priority strictly "high", "medium", or "low" for schema compliance, and write all human-facing fields (title, priorityReason, suggestedWindow, category, nextStep) in the required language only.

${buildLanguageRule(responseLanguage)}`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              tasks: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: {
                      type: Type.STRING,
                      description: 'Clear action-oriented task title (max 12 words).',
                    },
                    priority: {
                      type: Type.STRING,
                      description: 'Strictly one of: high, medium, low.',
                    },
                    priorityReason: {
                      type: Type.STRING,
                      description: 'Short explanation of why this priority was assigned.',
                    },
                    suggestedDurationMinutes: {
                      type: Type.INTEGER,
                      description: 'Realistic estimated minutes to complete (between 5 and 480).',
                    },
                    suggestedWindow: {
                      type: Type.STRING,
                      description: 'Recommended completion window such as Today morning, Tomorrow, or This week.',
                    },
                    category: {
                      type: Type.STRING,
                      description: 'Concise single-word or two-word category name.',
                    },
                    nextStep: {
                      type: Type.STRING,
                      description: 'Immediate concrete first action to begin the task.',
                    },
                  },
                  required: [
                    'title',
                    'priority',
                    'priorityReason',
                    'suggestedDurationMinutes',
                    'suggestedWindow',
                    'category',
                    'nextStep',
                  ],
                },
              },
            },
            required: ['tasks'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        tasks?: Array<{
          title?: string;
          priority?: string;
          priorityReason?: string;
          suggestedDurationMinutes?: number;
          suggestedWindow?: string;
          category?: string;
          nextStep?: string;
        }>;
      };

      const tasks = Array.isArray(parsed.tasks)
        ? parsed.tasks.map((t) => {
            const p = String(t.priority || 'medium').toLowerCase();
            const priority: 'high' | 'medium' | 'low' =
              p === 'high' || p === 'low' ? p : 'medium';
            const mins = Math.max(
              5,
              Math.min(480, Math.round(Number(t.suggestedDurationMinutes) || 30))
            );
            return {
              rawInput: trimmed,
              title: (t.title || trimmed).trim(),
              priority,
              priorityReason: (t.priorityReason || 'Assessed from task scope and urgency.').trim(),
              suggestedDurationMinutes: mins,
              suggestedWindow: (t.suggestedWindow || 'This week').trim(),
              category: (t.category || 'General').trim(),
              nextStep: (t.nextStep || 'Open a workspace note and outline the first step.').trim(),
            };
          })
        : [];

      res.json({
        tasks,
        latencyMs: Date.now() - startedAt,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.get('/api/content/templates', (_req: Request, res: Response) => {
    res.json({
      templates: listPublicTemplateMetadata(),
      architecture: {
        registry: 'Typed template definitions isolating systemInstruction, {{variable}} userPromptTemplate, and responseSchema per content type.',
        pipeline: [
          '1. Validate contentType & required slot variables',
          '2. Interpolate sanitized variables into userPromptTemplate',
          '3. Attach role-anchored systemInstruction & strict JSON responseSchema',
          '4. Call Gemini with ThinkingLevel.LOW and transient fallback resilience',
          '5. Parse and return typed structured output + prompt telemetry',
        ],
      },
    });
  });

  app.post('/api/content/generate', async (req: Request, res: Response) => {
    const startedAt = Date.now();
    const onlineCaller = await requireOnlineUser(req, res);
    if (onlineCaller === 'offline') return;
    const {
      contentType,
      variables = {},
      customConstraint = '',
      customSystemInstruction,
      responseLanguage,
    } = (req.body || {}) as {
      contentType?: string;
      variables?: Record<string, string | undefined>;
      customConstraint?: string;
      customSystemInstruction?: string;
      responseLanguage?: string;
    };

    if (!isValidContentType(contentType)) {
      res.status(400).json({
        error: 'Invalid contentType. Choose "blog", "email", or "social".',
      });
      return;
    }

    const template = CONTENT_TEMPLATES[contentType];
    const safeVars: Record<string, string | undefined> =
      variables && typeof variables === 'object' ? variables : {};

    for (const field of template.variables) {
      if (field.required) {
        const val = typeof safeVars[field.key] === 'string' ? safeVars[field.key]!.trim() : '';
        if (val.length < 3) {
          res.status(400).json({
            error: `Please enter "${field.label}" (at least 3 characters).`,
          });
          return;
        }
      }
    }

    const { renderedPrompt } = renderPromptTemplate(
      template,
      safeVars,
      typeof customConstraint === 'string' ? customConstraint : ''
    );

    const baseInstruction =
      typeof customSystemInstruction === 'string' && customSystemInstruction.trim().length >= 10
        ? `${customSystemInstruction.trim().slice(0, 3000)}\nOutput Contract: Return valid JSON matching the exact schema.`
        : template.systemInstruction;

    const finalSystemInstruction = `${baseInstruction}\n\n${buildLanguageRule(responseLanguage)}`;

    try {
      const ai = getAIClient();
      const response = await generateWithResilience(ai, {
        model: SPARK_MODEL,
        depth: 'fast',
        contents: renderedPrompt,
        config: {
          systemInstruction: finalSystemInstruction,
          responseMimeType: 'application/json',
          responseSchema: template.responseSchema,
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim()) as Record<string, unknown>;
      res.json({
        contentType,
        renderedPrompt,
        systemInstruction: finalSystemInstruction,
        latencyMs: Date.now() - startedAt,
        output: parsed,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/dictionary', async (req: Request, res: Response) => {
    const startedAt = Date.now();
    const onlineCaller = await requireOnlineUser(req, res);
    if (onlineCaller === 'offline') return;
    const { word, responseLanguage } = (req.body || {}) as {
      word?: unknown;
      responseLanguage?: string;
    };
    const trimmed = typeof word === 'string' ? word.trim().slice(0, 120) : '';
    if (!trimmed) {
      res.status(400).json({ error: 'Enter a word to look up.' });
      return;
    }

    try {
      const ai = getAIClient();
      const response = await generateWithResilience(ai, {
        model: SPARK_MODEL,
        depth: 'fast',
        contents: `Define the word or short phrase: "${trimmed}"`,
        config: {
          systemInstruction:
            `You are Quora Dictionary AI (QDA). Give learners a clear, accurate pronunciation guide, part of speech, concise meaning, and a natural example sentence showing how to use the word in a sentence.\n\n${buildLanguageRule(responseLanguage)}`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              word: {
                type: Type.STRING,
                description: 'The clean normalized word or short phrase.',
              },
              phonetic: {
                type: Type.STRING,
                description: 'Pronunciation guide with IPA and simple phonetic syllables (e.g., "/ˈkwɔːrə/ · KWOR-uh").',
              },
              partOfSpeech: {
                type: Type.STRING,
                description: 'Primary part of speech (e.g., noun, verb, adjective).',
              },
              meaning: {
                type: Type.STRING,
                description: 'Clear, easy-to-understand definition in 1–2 sentences.',
              },
              example: {
                type: Type.STRING,
                description: 'A natural, everyday example sentence using the word.',
              },
            },
            required: ['word', 'phonetic', 'partOfSpeech', 'meaning', 'example'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        word?: string;
        phonetic?: string;
        partOfSpeech?: string;
        meaning?: string;
        example?: string;
      };

      res.json({
        entry: {
          word: (parsed.word || trimmed).trim(),
          phonetic: (parsed.phonetic || '').trim(),
          partOfSpeech: (parsed.partOfSpeech || '').trim(),
          meaning: (parsed.meaning || '').trim(),
          example: (parsed.example || '').trim(),
          latencyMs: Date.now() - startedAt,
        },
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/translate', async (req: Request, res: Response) => {
    const startedAt = Date.now();
    const onlineCaller = await requireOnlineUser(req, res);
    if (onlineCaller === 'offline') return;
    const {
      text,
      sourceLanguage = 'Auto Detect',
      targetLanguage = 'Spanish',
    } = (req.body || {}) as {
      text?: unknown;
      sourceLanguage?: unknown;
      targetLanguage?: unknown;
    };

    const trimmed = typeof text === 'string' ? text.trim().slice(0, 20000) : '';
    const source =
      typeof sourceLanguage === 'string' && sourceLanguage.trim()
        ? sourceLanguage.trim().slice(0, 60)
        : 'Auto Detect';
    const target =
      typeof targetLanguage === 'string' && targetLanguage.trim()
        ? targetLanguage.trim().slice(0, 60)
        : '';

    if (!trimmed) {
      res.status(400).json({ error: 'Type text to translate.' });
      return;
    }
    if (!target || target === 'Select') {
      res.status(400).json({ error: 'Select a target language first.' });
      return;
    }

    try {
      const ai = getAIClient();
      const sourceDirective =
        source === 'Auto Detect' || source === 'Select'
          ? 'Auto-detect the source language.'
          : `The source language is ${source}.`;
      const response = await generateWithResilience(ai, {
        model: SPARK_MODEL,
        depth: 'fast',
        contents: `${sourceDirective} Translate the following text accurately and naturally into ${target}:\n\n${trimmed}`,
        config: {
          systemInstruction:
            'You are Quora AI Translator. Translate text accurately while preserving tone, formatting, and meaning. Return the detected source language name, target language name, translated text, and a brief romanized pronunciation guide only if the target script is non-Latin (otherwise empty string).',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              detectedSourceLanguage: { type: Type.STRING },
              targetLanguage: { type: Type.STRING },
              translation: { type: Type.STRING },
              pronunciation: { type: Type.STRING },
            },
            required: [
              'detectedSourceLanguage',
              'targetLanguage',
              'translation',
              'pronunciation',
            ],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        detectedSourceLanguage?: string;
        targetLanguage?: string;
        translation?: string;
        pronunciation?: string;
      };

      res.json({
        result: {
          detectedSourceLanguage: (parsed.detectedSourceLanguage || source).trim(),
          targetLanguage: (parsed.targetLanguage || target).trim(),
          translation: (parsed.translation || '').trim(),
          pronunciation: (parsed.pronunciation || '').trim(),
          latencyMs: Date.now() - startedAt,
        },
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/apps/build', async (req: Request, res: Response) => {
    const startedAt = Date.now();
    const onlineCaller = await requireOnlineUser(req, res);
    if (onlineCaller === 'offline') return;
    const {
      prompt,
      currentCode = '',
      currentTitle = '',
      attachments = [],
      reasoningDepth = 'balanced',
    } = (req.body || {}) as {
      prompt?: string;
      currentCode?: string;
      currentTitle?: string;
      attachments?: AttachmentPayload[];
      reasoningDepth?: DepthKey;
    };

    const trimmedPrompt = typeof prompt === 'string' ? prompt.trim() : '';
    const hasAttachments = Array.isArray(attachments) && attachments.length > 0;
    if (!trimmedPrompt && !hasAttachments) {
      res.status(400).json({
        error: 'Describe the app you want to create or attach a sketch/spec.',
      });
      return;
    }

    const parts: Part[] = [];
    if (hasAttachments) {
      for (const att of attachments.slice(0, 4)) {
        if (att.kind === 'text') {
          parts.push({
            text: `\n[Attached reference file: ${att.name}]\n\`\`\`\n${att.data.slice(0, 40000)}\n\`\`\`\n`,
          });
        } else {
          parts.push({
            inlineData: {
              mimeType: att.mimeType,
              data: att.data,
            },
          });
        }
      }
    }

    const isRefinement = typeof currentCode === 'string' && currentCode.trim().length > 0;
    const instructionBody = isRefinement
      ? [
          `Update and improve the existing web app "${currentTitle || 'Spark App'}" according to the user's request below.`,
          `Preserve existing working features unless asked to change them, and return the complete updated single-file HTML document.`,
          `\nUSER REQUEST:\n${trimmedPrompt.slice(0, 4000)}`,
          `\nEXISTING HTML CODE:\n\`\`\`html\n${currentCode.slice(0, 120000)}\n\`\`\``,
        ].join('\n')
      : [
          `Build a complete, polished, interactive single-file web application for the following request:`,
          `\n${trimmedPrompt.slice(0, 4000) || 'Build an interactive web app matching the attached image or specification.'}`,
        ].join('\n');

    parts.push({ text: instructionBody });

    try {
      const ai = getAIClient();
      const response = await generateWithResilience(ai, {
        model: SPARK_MODEL,
        depth: reasoningDepth === 'fast' ? 'balanced' : reasoningDepth,
        timeoutMs: 65000,
        contents: [{ role: 'user', parts }],
        config: {
          systemInstruction: `You are Spark App Builder, an expert frontend engineer and UI designer.
Create a complete, self-contained, single-file HTML5 web application (<!DOCTYPE html> ... </html>) with embedded <style> and <script> that works immediately in a sandboxed iframe with zero external build tools or API keys required.

Requirements for the generated app:
1. Clean, modern, responsive UI with strong contrast, crisp typography (system-ui / sans-serif), generous whitespace, and clear visual hierarchy.
2. Fully working interactivity in vanilla JavaScript — all buttons, forms, filters, calculations, animations, or canvas/game loops must actually work end-to-end.
3. Never use window.alert(), window.confirm(), or window.prompt() (they are blocked in sandboxed iframes). Render clean in-app modals, inline validation, or status banners instead.
4. Keep external dependencies unnecessary (use pure CSS, inline SVG icons, and clean JS; no broken CDN links).
5. Persist user data in localStorage with safe try/catch wrappers when appropriate so state feels real and resilient.`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: {
                type: Type.STRING,
                description: 'Short, crisp name for the app (2 to 5 words).',
              },
              description: {
                type: Type.STRING,
                description: 'One concise sentence summarizing what the app does.',
              },
              code: {
                type: Type.STRING,
                description:
                  'Complete, runnable single-file HTML5 document starting with <!DOCTYPE html> containing all CSS in <style> and all JS in <script>.',
              },
            },
            required: ['title', 'description', 'code'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        title?: string;
        description?: string;
        code?: string;
      };

      let code = (parsed.code || '').trim();
      code = code.replace(/^```html\s*/i, '').replace(/```$/i, '').trim();
      if (!code || code.length < 20) {
        throw new Error('The app generator returned empty code. Please try again.');
      }

      res.json({
        app: {
          title: (parsed.title || currentTitle || 'Custom App').trim().slice(0, 120),
          description: (parsed.description || '').trim().slice(0, 500),
          code: code.slice(0, 395000),
          latencyMs: Date.now() - startedAt,
        },
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/apps/build/stream', async (req: Request, res: Response) => {
    const startedAt = Date.now();
    const onlineCaller = await requireOnlineUser(req, res);
    if (onlineCaller === 'offline') return;
    const {
      prompt,
      currentCode = '',
      currentTitle = '',
      attachments = [],
      reasoningDepth = 'balanced',
    } = (req.body || {}) as {
      prompt?: string;
      currentCode?: string;
      currentTitle?: string;
      attachments?: AttachmentPayload[];
      reasoningDepth?: DepthKey;
    };

    const trimmedPrompt = typeof prompt === 'string' ? prompt.trim() : '';
    const hasAttachments = Array.isArray(attachments) && attachments.length > 0;
    if (!trimmedPrompt && !hasAttachments) {
      res.status(400).json({
        error: 'Describe the app you want to create or attach a sketch/spec.',
      });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(': connected\n\n');

    let closed = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        closed = true;
      }
    });

    const keepalive = setInterval(() => {
      if (!closed && !res.writableEnded) {
        res.write(': keepalive\n\n');
      }
    }, 3000);

    const sendEvent = (payload: Record<string, unknown>) => {
      if (!closed && !res.writableEnded) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    const parts: Part[] = [];
    if (hasAttachments) {
      for (const att of attachments.slice(0, 4)) {
        if (att.kind === 'text') {
          parts.push({
            text: `\n[Attached reference file: ${att.name}]\n\`\`\`\n${att.data.slice(0, 40000)}\n\`\`\`\n`,
          });
        } else {
          parts.push({
            inlineData: {
              mimeType: att.mimeType,
              data: att.data,
            },
          });
        }
      }
    }

    const isRefinement = typeof currentCode === 'string' && currentCode.trim().length > 0;
    const instructionBody = isRefinement
      ? [
          `Update and improve the existing web app "${currentTitle || 'Spark App'}" according to the user's request below.`,
          `Preserve existing working features unless asked to change them.`,
          `\nUSER REQUEST:\n${trimmedPrompt.slice(0, 4000)}`,
          `\nEXISTING HTML CODE:\n\`\`\`html\n${currentCode.slice(0, 120000)}\n\`\`\``,
        ].join('\n')
      : [
          `Build a complete, polished, interactive single-file web application for:`,
          `\n${trimmedPrompt.slice(0, 4000) || 'Build an interactive web app matching the attached image or specification.'}`,
        ].join('\n');

    parts.push({ text: instructionBody });

    const systemInstruction = `You are Spark App Builder, acting like an expert software engineer building an interactive web app live step-by-step.

Output your response using EXACTLY these three section markers in order (do not add extra outer markdown fences around the sections):

===PLAN===
Title: <2 to 5 word app name>
Summary: <1 concise sentence describing what the app does>
Steps:
- <Short imperative step 1, e.g. Set up layout and design tokens>
- <Short imperative step 2, e.g. Build interactive controls and views>
- <Short imperative step 3, e.g. Wire state persistence and logic>
- <Short imperative step 4, e.g. Polish responsiveness and edge cases>
===CODE===
<!DOCTYPE html>
<html lang="en">
...complete self-contained HTML5 document with embedded <style> and <script>...
</html>
===NOTES===
<2 concise sentences explaining what you built and how to customize it next.>

Technical rules for ===CODE===:
1. Complete, self-contained HTML5 document with responsive CSS in <style> and working vanilla JS in <script> (zero external CDN scripts required).
2. Clean modern UI, WCAG AA contrast, responsive mobile/desktop layout, generous whitespace.
3. Never use window.alert(), window.confirm(), or window.prompt() (blocked in sandboxed iframes). Use inline UI states/banners instead.
4. Persist user state safely with try/catch localStorage when helpful.`;

    try {
      sendEvent({ type: 'phase', phase: 'planning' });

      const ai = getAIClient();
      let fullRaw = '';
      let planSent = false;
      let sentCodeLen = 0;
      let sentNotesLen = 0;
      let parsedTitle = currentTitle || 'Custom App';
      let parsedDescription = '';
      let parsedSteps: string[] = [
        'Set up layout and theme',
        'Build core UI components',
        'Implement interactive logic',
        'Verify and launch preview',
      ];
      let lastStepIndex = 0;

      const emitPlanIfReady = (planBlock: string) => {
        if (planSent) return;
        planSent = true;
        const lines = planBlock.split('\n').map((l) => l.trim()).filter(Boolean);
        const titleLine = lines.find((l) => /^Title:/i.test(l));
        const summaryLine = lines.find((l) => /^Summary:/i.test(l));
        const stepLines = lines
          .filter((l) => /^[-*•]\s+/.test(l))
          .map((l) => l.replace(/^[-*•]\s+/, '').trim())
          .filter(Boolean)
          .slice(0, 6);

        if (titleLine) {
          parsedTitle = titleLine.replace(/^Title:\s*/i, '').trim().slice(0, 120) || parsedTitle;
        }
        if (summaryLine) {
          parsedDescription = summaryLine.replace(/^Summary:\s*/i, '').trim().slice(0, 500);
        }
        if (stepLines.length >= 2) {
          parsedSteps = stepLines;
        }

        sendEvent({
          type: 'plan',
          title: parsedTitle,
          description: parsedDescription,
          steps: parsedSteps,
        });
      };

      const cleanCodeText = (raw: string) =>
        raw.replace(/^```html\s*/i, '').replace(/```\s*$/i, '');

      await streamWithResilience(
        ai,
        {
          model: SPARK_MODEL,
          contents: [{ role: 'user', parts }],
          config: { systemInstruction },
          depth: reasoningDepth === 'deep' ? 'deep' : 'fast',
          timeoutMs: 90000,
        },
        (chunkText) => {
          if (closed || !chunkText) return;
          fullRaw += chunkText;

          const planIdx = fullRaw.indexOf('===PLAN===');
          const codeIdx = fullRaw.indexOf('===CODE===');
          const notesIdx = fullRaw.indexOf('===NOTES===');

          if (codeIdx !== -1 && !planSent) {
            const planRaw =
              planIdx !== -1
                ? fullRaw.slice(planIdx + '===PLAN==='.length, codeIdx)
                : fullRaw.slice(0, codeIdx);
            emitPlanIfReady(planRaw);
          }

          if (codeIdx !== -1) {
            const codeEnd = notesIdx !== -1 ? notesIdx : fullRaw.length;
            const rawCodeSlice = fullRaw.slice(codeIdx + '===CODE==='.length, codeEnd);
            let cleaned = cleanCodeText(rawCodeSlice).replace(/^\s+/, '');
            if (notesIdx === -1) {
              cleaned = cleaned.replace(/\s*={1,3}(?:N(?:O(?:T(?:E(?:S={0,3})?)?)?)?)?$/, '');
            }
            if (cleaned.length > sentCodeLen) {
              const delta = cleaned.slice(sentCodeLen);
              sentCodeLen = cleaned.length;
              sendEvent({ type: 'code_delta', text: delta });

              // Advance step indicator smoothly based on HTML milestones
              let targetStep = 0;
              if (cleaned.includes('<style')) targetStep = 1;
              if (cleaned.includes('<body') || cleaned.includes('<main') || cleaned.includes('<div')) {
                targetStep = Math.min(parsedSteps.length - 1, 1);
              }
              if (cleaned.includes('<script')) {
                targetStep = Math.min(parsedSteps.length - 1, 2);
              }
              if (cleaned.includes('</html>') || notesIdx !== -1) {
                targetStep = parsedSteps.length - 1;
              }
              if (targetStep > lastStepIndex) {
                lastStepIndex = targetStep;
                sendEvent({ type: 'step', activeIndex: targetStep });
              }
            }
          } else if (!planSent && fullRaw.includes('<!DOCTYPE html>')) {
            // Fallback if model skipped ===PLAN=== / ===CODE=== markers
            emitPlanIfReady('');
            const rawCode = cleanCodeText(fullRaw.slice(fullRaw.indexOf('<!DOCTYPE html>')));
            if (rawCode.length > sentCodeLen) {
              sendEvent({ type: 'code_delta', text: rawCode.slice(sentCodeLen) });
              sentCodeLen = rawCode.length;
            }
          }

          if (notesIdx !== -1) {
            const rawNotes = fullRaw.slice(notesIdx + '===NOTES==='.length).trimStart();
            if (rawNotes.length > sentNotesLen) {
              sendEvent({ type: 'notes_delta', text: rawNotes.slice(sentNotesLen) });
              sentNotesLen = rawNotes.length;
            }
          }
        }
      );

      if (closed) {
        clearInterval(keepalive);
        return;
      }

      const planIdx = fullRaw.indexOf('===PLAN===');
      const codeIdx = fullRaw.indexOf('===CODE===');
      const notesIdx = fullRaw.indexOf('===NOTES===');

      if (!planSent) {
        const planBlock =
          planIdx !== -1 && codeIdx !== -1
            ? fullRaw.slice(planIdx + '===PLAN==='.length, codeIdx)
            : '';
        emitPlanIfReady(planBlock);
      }

      let finalCode = '';
      if (codeIdx !== -1) {
        const end = notesIdx !== -1 ? notesIdx : fullRaw.length;
        finalCode = cleanCodeText(fullRaw.slice(codeIdx + '===CODE==='.length, end)).trim();
      } else if (fullRaw.includes('<html') || fullRaw.includes('<!DOCTYPE')) {
        const start = Math.max(0, fullRaw.search(/<!DOCTYPE|<html/i));
        finalCode = cleanCodeText(fullRaw.slice(start)).trim();
      }

      if (!finalCode || finalCode.length < 20) {
        throw new Error('The app builder did not return valid HTML code. Please try again.');
      }

      const finalNotes =
        notesIdx !== -1
          ? fullRaw.slice(notesIdx + '===NOTES==='.length).trim()
          : parsedDescription || 'Your app is ready to preview.';

      sendEvent({
        type: 'done',
        app: {
          title: parsedTitle,
          description: parsedDescription,
          code: finalCode.slice(0, 395000),
          steps: parsedSteps,
          notes: finalNotes,
          latencyMs: Date.now() - startedAt,
        },
      });
      if (!res.writableEnded) res.end();
    } catch (err) {
      const formatted = formatGeminiError(err, 'chat');
      sendEvent({ type: 'error', error: formatted.message });
      if (!res.writableEnded) res.end();
    } finally {
      clearInterval(keepalive);
    }
  });

  interface GroundedSourceItem {
    title: string;
    uri: string;
  }

  const extractGroundedWebSources = (
    groundingChunks: unknown,
    maxCount = 6
  ): GroundedSourceItem[] => {
    const out: GroundedSourceItem[] = [];
    const seen = new Set<string>();
    if (!Array.isArray(groundingChunks)) return out;
    for (const chunk of groundingChunks) {
      const web = (chunk as { web?: { title?: string; uri?: string } })?.web;
      if (web?.uri && !seen.has(web.uri)) {
        seen.add(web.uri);
        out.push({ title: (web.title || web.uri).trim(), uri: web.uri });
        if (out.length >= maxCount) break;
      }
    }
    return out;
  };

  const mergeGroundedSources = (
    ...lists: Array<GroundedSourceItem[] | undefined>
  ): GroundedSourceItem[] => {
    const merged: GroundedSourceItem[] = [];
    const seen = new Set<string>();
    for (const list of lists) {
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        if (item?.uri && !seen.has(item.uri)) {
          seen.add(item.uri);
          merged.push(item);
          if (merged.length >= 8) return merged;
        }
      }
    }
    return merged;
  };

  const groundVisualPromptWithGoogle = async (
    ai: GoogleGenAI,
    query: string,
    targetKind: 'object_photo' | 'ai_image' | 'diagram' | 'video',
    existingAnswer?: string
  ): Promise<{ enrichedPrompt: string; sources: GroundedSourceItem[] }> => {
    const fallbackPrompt = query.trim().slice(0, 1500);
    const instructionByKind: Record<typeof targetKind, string> = {
      object_photo:
        'Look up accurate real-world visual appearance details on Google (colors, shape, materials, anatomy/architecture, environment, lighting) for the requested object/subject. Write a concise 2-3 sentence photorealistic camera description incorporating those accurate details. No text overlays.',
      ai_image:
        'Look up accurate real-world visual references and aesthetic details on Google for the requested scene or subject. Write a vivid, concise 2-3 sentence image generation prompt that preserves the user intent with realistic lighting, proportions, and setting.',
      diagram:
        'Look up accurate real-world visual structure and key concepts on Google to illustrate this question and answer clearly. Write a concise 2-3 sentence visual prompt for an authentic explanatory photo or clean scientific/educational visual showing the key elements clearly.',
      video:
        'Look up accurate real-world appearance, environment, colors, and natural motion details on Google for the requested video scene. Write a vivid, cohesive 2-3 sentence cinematic 10-second video prompt describing continuous subject motion, atmosphere, lighting, and smooth camera movement.',
    };

    try {
      const answerSnippet = existingAnswer
        ? `\n\nAnswer context to illustrate:\n${existingAnswer.trim().slice(0, 900)}`
        : '';
      const lookupRes = await withTimeout(
        ai.models.generateContent({
          model: SPARK_MODEL,
          contents: `User visual request: "${fallbackPrompt}"${answerSnippet}\n\nReturn ONLY the refined 2-3 sentence visual description ready for generation.`,
          config: {
            systemInstruction: instructionByKind[targetKind],
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            tools: [{ googleSearch: {} }],
          },
        }),
        14000
      );
      const refined = (lookupRes.text ?? '').trim().replace(/^["']|["']$/g, '');
      const sources = extractGroundedWebSources(
        lookupRes.candidates?.[0]?.groundingMetadata?.groundingChunks
      );
      return {
        enrichedPrompt: refined.length >= 12 ? refined.slice(0, 2000) : fallbackPrompt,
        sources,
      };
    } catch {
      return { enrichedPrompt: fallbackPrompt, sources: [] };
    }
  };

  const IMAGE_STYLE_DIRECTIVES: Record<string, string> = {
    Realistic:
      'Photorealistic DSLR photography, natural true-to-life lighting, crisp lens sharpness, authentic textures and depth of field',
    '3D':
      'High-detail 3D CGI render, physically based materials, volumetric studio lighting, clean three-dimensional depth and smooth shading',
    Anime:
      'Modern high-resolution Japanese anime illustration, crisp clean linework, expressive cel shading, vibrant atmospheric lighting',
    Cartoon:
      'Polished modern animated cartoon artwork, clean expressive lines, appealing stylized proportions, vibrant lively color palette',
    Cinematic:
      'Cinematic anamorphic film still, dramatic directional lighting, rich movie color grading, shallow depth of field, atmospheric depth',
    Fantasy:
      'Epic fantasy concept art illustration, intricate mystical atmosphere, dramatic ethereal lighting, rich imaginative worldbuilding detail',
    Artistic:
      'Expressive fine-art painterly composition, rich tactile brushwork, curated gallery color harmony, creative editorial style',
  };

  const generateGroundedPhoto = async (
    ai: GoogleGenAI,
    options: {
      userQuery: string;
      aspectRatio: string;
      quality?: 'fast' | 'high';
      imageSize?: string;
      style?: string;
      purpose: 'object_photo' | 'ai_generated';
      visualKind?: 'object_photo' | 'ai_image' | 'diagram';
      useSearchGrounding?: boolean;
      existingAnswer?: string;
      sourceImage?: { data: string; mimeType: string };
    }
  ): Promise<{
    imageUrl: string;
    mimeType: string;
    model: string;
    textNote?: string;
    sources: GroundedSourceItem[];
  }> => {
    const isHighQuality = options.quality === 'high';
    const visualKind =
      options.visualKind ??
      (options.purpose === 'object_photo' ? 'object_photo' : 'ai_image');
    const shouldUseNativeGrounding =
      Boolean(options.useSearchGrounding) && !options.sourceImage;

    // Preserve the user's exact requested subject/prompt so generated images always match what they asked for.
    const rawPrompt = options.userQuery.trim().slice(0, 3500);
    let googleSources: GroundedSourceItem[] = [];
    let imageUrl = '';
    let mimeType = 'image/png';
    let usedModel = isHighQuality
      ? 'gemini-nano-banana-3'
      : 'gemini-3.1-flash-lite-image';
    const noteParts: string[] = [];

    const buildExactPrompt = (base: string): string => {
      if (options.sourceImage) return base;
      const styleDirective =
        options.style && IMAGE_STYLE_DIRECTIVES[options.style]
          ? IMAGE_STYLE_DIRECTIVES[options.style]
          : '';
      if (visualKind === 'diagram') {
        const answerHint = options.existingAnswer
          ? ` Context: ${options.existingAnswer.trim().slice(0, 400)}`
          : '';
        return `Clear, accurate, high-resolution educational visual illustrating: ${base}.${answerHint}`;
      }
      if (options.purpose === 'object_photo') {
        return `Authentic, realistic, high-resolution natural photograph of ${base}. Accurate real-world appearance, sharp focus, natural lighting, no watermarks or cluttered text.`;
      }
      return styleDirective ? `${base}. Style: ${styleDirective}.` : base;
    };

    const promptText = buildExactPrompt(rawPrompt);

    const buildInteractionInput = () => {
      if (options.sourceImage) {
        return [
          {
            type: 'image' as const,
            data: options.sourceImage.data,
            mime_type: options.sourceImage.mimeType,
          },
          {
            type: 'text' as const,
            text: promptText,
          },
        ];
      }
      return promptText;
    };

    const extractFromInteraction = (interaction: {
      output_image?: { data?: string; mime_type?: string };
      steps?: Array<{
        type?: string;
        content?: Array<{ type?: string; data?: string; mime_type?: string; text?: string }>;
        result?: Array<{ url?: string; title?: string; uri?: string }>;
        grounding_metadata?: {
          grounding_chunks?: Array<{ web?: { uri?: string; title?: string } }>;
        };
      }>;
    }) => {
      const directImg = interaction.output_image;
      if (directImg?.data) {
        mimeType = directImg.mime_type || 'image/png';
        imageUrl = `data:${mimeType};base64,${directImg.data}`;
      }
      if (Array.isArray(interaction.steps)) {
        for (const step of interaction.steps) {
          if (step.type === 'google_search_result' && Array.isArray(step.result)) {
            for (const item of step.result) {
              const uri = typeof item?.url === 'string' ? item.url : typeof item?.uri === 'string' ? item.uri : '';
              if (uri && /^https?:\/\//i.test(uri) && !googleSources.some((s) => s.uri === uri)) {
                googleSources.push({
                  title: (typeof item?.title === 'string' && item.title.trim()) || uri,
                  uri,
                });
              }
            }
          }
          if (step.grounding_metadata?.grounding_chunks) {
            const chunks = extractGroundedWebSources(step.grounding_metadata.grounding_chunks, 6);
            for (const chunk of chunks) {
              if (!googleSources.some((s) => s.uri === chunk.uri)) {
                googleSources.push(chunk);
              }
            }
          }
          if (step.type !== 'model_output' || !Array.isArray(step.content)) continue;
          for (const block of step.content) {
            if (block.type === 'image' && block.data && !imageUrl) {
              mimeType = block.mime_type || 'image/png';
              imageUrl = `data:${mimeType};base64,${block.data}`;
            } else if (block.type === 'text' && block.text) {
              const txt = String(block.text).trim();
              if (txt) noteParts.push(txt);
            }
          }
        }
      }
    };

    const isSafetyBlockedErr = (err: unknown): boolean => {
      const raw = (err instanceof Error ? err.message : String(err)).toUpperCase();
      return (
        raw.includes('SAFETY') ||
        raw.includes('PROHIBITED') ||
        raw.includes('BLOCKED') ||
        raw.includes('POLICY')
      );
    };

    const isFallbackableErr = (err: unknown): boolean => {
      if (isSafetyBlockedErr(err)) return false;
      const raw = err instanceof Error ? err.message : String(err);
      return (
        raw.includes('NOT_FOUND') ||
        raw.includes('404') ||
        raw.includes('503') ||
        raw.includes('500') ||
        raw.includes('UNAVAILABLE') ||
        raw.includes('TIMEOUT') ||
        raw.includes('RESOURCE_EXHAUSTED') ||
        raw.includes('429')
      );
    };

    const allowedStandardRatios = new Set([
      '1:1',
      '2:3',
      '3:2',
      '3:4',
      '4:3',
      '4:5',
      '5:4',
      '9:16',
      '16:9',
      '21:9',
    ]);
    const extendedRatios = new Set(['1:4', '1:8', '4:1', '8:1']);
    const normalizedImageSize =
      options.imageSize === '2K' || options.imageSize === '4K'
        ? options.imageSize
        : '1K';

    // Use only valid catalog image models via ai.interactions.create (no response_modalities, no SVG/Pollinations/Wikimedia substitutions).
    const modelOrder: Array<'gemini-nano-banana-3' | 'gemini-3.1-flash-lite-image'> =
      isHighQuality ||
      shouldUseNativeGrounding ||
      extendedRatios.has(options.aspectRatio) ||
      normalizedImageSize !== '1K'
        ? ['gemini-nano-banana-3', 'gemini-3.1-flash-lite-image']
        : ['gemini-3.1-flash-lite-image', 'gemini-nano-banana-3'];

    let lastModelErr: unknown;
    const interactionInput = buildInteractionInput();

    for (const candidateModel of modelOrder) {
      const supportsNanoOptions = candidateModel === 'gemini-nano-banana-3';
      const safeAspect = supportsNanoOptions
        ? allowedStandardRatios.has(options.aspectRatio) ||
          extendedRatios.has(options.aspectRatio)
          ? options.aspectRatio
          : '1:1'
        : allowedStandardRatios.has(options.aspectRatio)
          ? options.aspectRatio
          : '1:1';

      const responseFormat: {
        type: 'image';
        aspect_ratio: string;
        image_size?: '1K' | '2K' | '4K';
      } = {
        type: 'image',
        aspect_ratio: safeAspect,
        ...(supportsNanoOptions ? { image_size: normalizedImageSize } : {}),
      };

      const tools =
        supportsNanoOptions && shouldUseNativeGrounding
          ? [
              {
                type: 'google_search' as const,
                search_types: ['web_search', 'image_search'] as const,
              },
            ]
          : undefined;

      try {
        usedModel = candidateModel;
        const interaction = await withTimeout(
          ai.interactions.create({
            model: candidateModel,
            input: interactionInput,
            response_format: responseFormat,
            ...(tools ? { tools } : {}),
            store: false,
            stream: false,
          } as Parameters<typeof ai.interactions.create>[0]),
          90_000
        );
        extractFromInteraction(interaction as Parameters<typeof extractFromInteraction>[0]);
        if (imageUrl) break;
      } catch (err) {
        lastModelErr = err;
        // Retry once cleanly without tools if grounding tool itself caused a 400 on Nano Banana 3
        const rawErr = err instanceof Error ? err.message : String(err);
        if (tools && (rawErr.includes('INVALID_ARGUMENT') || rawErr.includes('400'))) {
          try {
            const retryInteraction = await withTimeout(
              ai.interactions.create({
                model: candidateModel,
                input: interactionInput,
                response_format: responseFormat,
                store: false,
                stream: false,
              } as Parameters<typeof ai.interactions.create>[0]),
              90_000
            );
            extractFromInteraction(
              retryInteraction as Parameters<typeof extractFromInteraction>[0]
            );
            if (imageUrl) break;
          } catch (retryErr) {
            lastModelErr = retryErr;
            if (!isFallbackableErr(retryErr) || isZeroQuotaFreeTierErr(retryErr)) {
              throw retryErr;
            }
            continue;
          }
        }
        // Only fall back to the other Google image model for transient/model-level errors (never safety blocks or account-wide zero-quota)
        if (isZeroQuotaFreeTierErr(err) || !isFallbackableErr(err)) {
          throw err;
        }
      }
    }

    if (!imageUrl) {
      if (lastModelErr) {
        throw lastModelErr;
      }
      throw new Error(
        noteParts[0] ||
          'No image was returned by the AI model. Please try adjusting your prompt.'
      );
    }

    return {
      imageUrl,
      mimeType,
      model: usedModel,
      textNote: noteParts.join('\n').trim() || undefined,
      sources: googleSources,
    };
  };

  const generateRenderedVideoWithFallback = async (
    _ai: GoogleGenAI,
    options: {
      prompt: string;
      aspectRatio: '16:9' | '9:16';
      duration: string;
      resolution: string;
      referenceImage?: { data: string; mimeType: string };
      endFrameImage?: { data: string; mimeType: string };
      referenceVideo?: { data: string; mimeType: string };
      previousInteractionId?: string;
      useSearchGrounding: boolean;
    }
  ): Promise<{
    videoUrl: string;
    mimeType: string;
    model: string;
    interactionId?: string;
    sources: GroundedSourceItem[];
  }> => {
    const mediaBetaAi = getMediaBetaAIClient();
    const apiKey = process.env.GEMINI_API_KEY || '';
    const durationMatch = /^(\d{1,2})s$/.exec(String(options.duration));
    const maxSec = options.endFrameImage?.data ? 10 : 15;
    const totalSec = durationMatch
      ? Math.max(3, Math.min(maxSec, Number(durationMatch[1])))
      : 10;
    const safeDuration = `${totalSec}s`;

    // Keep the user's exact prompt so the generated video faithfully matches their request.
    const finalVideoPrompt = options.prompt.trim().slice(0, 3500);
    const inputParts: Array<
      | { type: 'image'; mime_type: string; data: string }
      | { type: 'video'; mime_type: string; data: string }
      | { type: 'text'; text: string }
    > = [];
    if (options.referenceVideo?.data) {
      inputParts.push({
        type: 'video',
        mime_type: options.referenceVideo.mimeType,
        data: options.referenceVideo.data,
      });
    }
    if (options.referenceImage?.data) {
      inputParts.push({
        type: 'image',
        mime_type: options.referenceImage.mimeType,
        data: options.referenceImage.data,
      });
    }
    if (options.endFrameImage?.data) {
      inputParts.push({
        type: 'image',
        mime_type: options.endFrameImage.mimeType,
        data: options.endFrameImage.data,
      });
    }

    const interactionInput =
      inputParts.length > 0
        ? [...inputParts, { type: 'text' as const, text: finalVideoPrompt }]
        : finalVideoPrompt;

    const usedVideoModel = 'gemini-omni-1.2-flash';
    const interaction = await mediaBetaAi.interactions.create(
      {
        model: usedVideoModel,
        ...(options.previousInteractionId
          ? { previous_interaction_id: options.previousInteractionId }
          : {}),
        input: interactionInput,
        background: false,
        store: true,
        stream: false,
        response_format: {
          type: 'video',
          aspect_ratio: options.aspectRatio,
          duration: safeDuration,
          resolution: options.resolution as '360p' | '720p' | '1080p' | '4k',
        },
      },
      { timeout: 300_000 }
    );

    let videoPart = interaction.output_video as
      | { data?: string; mime_type?: string; uri?: string }
      | undefined;
    if (!videoPart && Array.isArray(interaction.steps)) {
      for (const step of interaction.steps) {
        if (step.type === 'model_output' && Array.isArray(step.content)) {
          const found = step.content.find((c) => c.type === 'video') as
            | { data?: string; mime_type?: string; uri?: string }
            | undefined;
          if (found) videoPart = found;
        }
      }
    }

    const mimeType = videoPart?.mime_type || 'video/mp4';
    if (videoPart?.data) {
      return {
        videoUrl: `data:${mimeType};base64,${videoPart.data}`,
        mimeType,
        model: usedVideoModel,
        interactionId: interaction.id,
        sources: [],
      };
    }

    if (videoPart?.uri) {
      const parsedUri = new URL(videoPart.uri);
      if (
        parsedUri.protocol !== 'https:' ||
        parsedUri.hostname !== 'generativelanguage.googleapis.com'
      ) {
        throw new Error(`Unexpected video output host: ${parsedUri.origin}`);
      }
      const dlRes = await fetch(parsedUri, {
        headers: { 'x-goog-api-key': apiKey },
      });
      if (!dlRes.ok) {
        throw new Error(`Video download failed: HTTP ${dlRes.status}`);
      }
      const buf = Buffer.from(await dlRes.arrayBuffer());
      return {
        videoUrl: `data:${mimeType};base64,${buf.toString('base64')}`,
        mimeType,
        model: usedVideoModel,
        interactionId: interaction.id,
        sources: [],
      };
    }

    throw new Error(
      `No video output returned (interaction status: ${interaction.status ?? 'unknown'})`
    );
  };

  const findVerifiedTopicPhoto = async (
    ai: GoogleGenAI,
    topicQuery: string
  ): Promise<{
    imageUrl: string;
    mimeType: string;
    model: string;
    sources: GroundedSourceItem[];
  } | null> => {
    const raw = topicQuery.trim().slice(0, 400);
    if (!raw) return null;

    let searchTerm = raw;
    try {
      const termRes = await generateWithResilience(ai, {
        model: 'gemini-3.5-flash-lite',
        depth: 'fast',
        timeoutMs: 6000,
        contents: `Extract a clean 2 to 5 word English Wikipedia/Wikimedia image search query for the real-world subject, object, or topic in this request:\n"${raw}"\nReturn ONLY the search words.`,
        config: {
          systemInstruction:
            'Return ONLY 2 to 5 concise English search keywords for finding a real photograph on Wikipedia/Wikimedia Commons. No punctuation or quotes.',
        },
      });
      const candidate = (termRes.text ?? '')
        .trim()
        .replace(/^["'`]+|["'`]+$/g, '')
        .slice(0, 120);
      if (candidate.length >= 2) {
        searchTerm = candidate;
      }
    } catch {
      // fall back to raw query
    }

    const headers = { 'User-Agent': 'SparkAI/1.0 (https://aistudio.google.com)' };
    const isGoodPhotoUrl = (url?: string) => {
      if (!url || !url.startsWith('https://')) return false;
      const lower = url.toLowerCase();
      if (lower.endsWith('.svg') || lower.includes('.svg/')) return false;
      if (lower.includes('flag_of_') || lower.includes('commons-logo')) return false;
      return true;
    };

    try {
      const wikiUrl = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
        searchTerm
      )}&gsrlimit=5&prop=pageimages|info&inprop=url&pithumbsize=960&format=json&origin=*`;
      const wikiRes = await fetch(wikiUrl, { headers });
      if (wikiRes.ok) {
        const wikiJson = (await wikiRes.json()) as {
          query?: {
            pages?: Record<
              string,
              {
                index?: number;
                title?: string;
                fullurl?: string;
                thumbnail?: { source?: string };
              }
            >;
          };
        };
        const pages = Object.values(wikiJson?.query?.pages || {}).sort(
          (a, b) => (a.index ?? 99) - (b.index ?? 99)
        );
        for (const p of pages) {
          if (isGoodPhotoUrl(p.thumbnail?.source)) {
            const imgUrl = p.thumbnail!.source!;
            return {
              imageUrl: imgUrl,
              mimeType: imgUrl.toLowerCase().includes('.png') ? 'image/png' : 'image/jpeg',
              model: 'wikimedia-verified-photo',
              sources: p.fullurl
                ? [{ title: `${p.title || searchTerm} (Wikipedia)`, uri: p.fullurl }]
                : [],
            };
          }
        }
      }
    } catch {
      // try Wikimedia Commons next
    }

    try {
      const commonsUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
        searchTerm
      )}&gsrnamespace=6&gsrlimit=6&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=960&format=json&origin=*`;
      const commonsRes = await fetch(commonsUrl, { headers });
      if (commonsRes.ok) {
        const commonsJson = (await commonsRes.json()) as {
          query?: {
            pages?: Record<
              string,
              {
                index?: number;
                title?: string;
                imageinfo?: Array<{
                  thumburl?: string;
                  url?: string;
                  mime?: string;
                  descriptionurl?: string;
                }>;
              }
            >;
          };
        };
        const pages = Object.values(commonsJson?.query?.pages || {}).sort(
          (a, b) => (a.index ?? 99) - (b.index ?? 99)
        );
        for (const p of pages) {
          const info = p.imageinfo?.[0];
          const mime = (info?.mime || '').toLowerCase();
          const candidateUrl = info?.thumburl || info?.url;
          if (
            (mime === 'image/jpeg' || mime === 'image/png' || mime === 'image/webp') &&
            isGoodPhotoUrl(candidateUrl)
          ) {
            return {
              imageUrl: candidateUrl!,
              mimeType: mime,
              model: 'wikimedia-verified-photo',
              sources: info?.descriptionurl
                ? [
                    {
                      title: `${(p.title || searchTerm).replace(/^File:/i, '')} (Wikimedia Commons)`,
                      uri: info.descriptionurl,
                    },
                  ]
                : [],
            };
          }
        }
      }
    } catch {
      // no external match
    }

    return null;
  };

  app.get('/api/media/proxy', async (req: Request, res: Response) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    const rawName = typeof req.query.name === 'string' ? req.query.name.trim() : 'sparkai-photo.jpg';
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      res.status(400).json({ error: 'Invalid photo URL.' });
      return;
    }
    const host = parsed.hostname.toLowerCase();
    const allowedHost =
      host === 'thumb.wikimedia.org' ||
      host === 'upload.wikimedia.org' ||
      host.endsWith('.wikimedia.org');
    if (parsed.protocol !== 'https:' || !allowedHost) {
      res.status(403).json({ error: 'Only verified Wikimedia photo URLs are allowed.' });
      return;
    }
    try {
      const upstream = await fetch(parsed.toString(), {
        headers: { 'User-Agent': 'SparkAI/1.0 (https://aistudio.google.com)' },
      });
      if (!upstream.ok) {
        res.status(upstream.status).json({ error: 'Unable to download photo.' });
        return;
      }
      const contentType = upstream.headers.get('content-type') || 'image/jpeg';
      if (!contentType.startsWith('image/')) {
        res.status(400).json({ error: 'Upstream response is not an image.' });
        return;
      }
      const safeFilename = rawName.replace(/[^a-zA-Z0-9._-]+/g, '-').slice(0, 80) || 'sparkai-photo.jpg';
      const buf = Buffer.from(await upstream.arrayBuffer());
      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
      res.send(buf);
    } catch {
      res.status(502).json({ error: 'Failed to download photo.' });
    }
  });

  app.post('/api/media/tokens/verify', async (req: Request, res: Response) => {
    const { code, kind = 'any' } = (req.body || {}) as {
      code?: string;
      kind?: 'image' | 'video' | 'any';
    };
    const safeKind = kind === 'image' || kind === 'video' ? kind : 'any';
    const authz = await authorizeMediaGeneration(req, safeKind, code);
    if (!authz.authorized) {
      res.status(authz.status).json({ error: authz.reason, code: authz.errorCode });
      return;
    }
    if (authz.isOwner) {
      res.json({ ok: true, isOwner: true });
      return;
    }
    if (!authz.token) {
      res.json({
        ok: true,
        isOwner: false,
        adminAbuseUnlimited: Boolean(authz.adminAbuseUnlimited),
        consumeType: authz.consumeType,
      });
      return;
    }
    res.json({
      ok: true,
      isOwner: false,
      token: {
        id: authz.token.id,
        label: authz.token.label,
        active: authz.token.active,
        photoAllowance: authz.token.photoAllowance,
        videoAllowance: authz.token.videoAllowance,
        photosUsed: authz.effectivePhotosUsed ?? authz.token.photosUsed,
        videosUsed: authz.effectiveVideosUsed ?? authz.token.videosUsed,
        expiresAtMs: authz.token.expiresAtMs,
        isPersonal: Boolean(authz.token.assignedUid),
      },
    });
  });

  app.post('/api/media/image', async (req: Request, res: Response) => {
    const startedAt = Date.now();
    const {
      prompt,
      aspectRatio = '1:1',
      quality = 'fast',
      imageSize = '1K',
      style,
      sourceImage,
      useSearchGrounding = true,
      mediaAccessToken,
    } = (req.body || {}) as {
      prompt?: string;
      aspectRatio?: string;
      quality?: 'fast' | 'high';
      imageSize?: string;
      style?: string;
      sourceImage?: { data?: string; mimeType?: string };
      useSearchGrounding?: boolean;
      mediaAccessToken?: string;
    };

    const authz = await authorizeMediaGeneration(req, 'image', mediaAccessToken);
    if (!authz.authorized) {
      res.status(authz.status).json({
        error: authz.reason,
        code: authz.errorCode,
      });
      return;
    }

    const cleanPrompt = typeof prompt === 'string' ? prompt.trim().slice(0, 4000) : '';
    if (cleanPrompt.length < 2) {
      res.status(400).json({ error: 'Please describe the image you want to generate or edit.' });
      return;
    }

    const isHighQuality = quality === 'high';
    const standardRatios = ['1:1', '3:4', '4:3', '9:16', '16:9'];
    const extendedRatios = ['1:4', '4:1', '1:8', '8:1'];
    const validAspectRatios = isHighQuality
      ? [...standardRatios, ...extendedRatios]
      : standardRatios;
    const safeAspectRatio = validAspectRatios.includes(aspectRatio) ? aspectRatio : '1:1';
    const validSizes = ['1K', '2K', '4K'];
    const safeSize = validSizes.includes(imageSize) ? imageSize : '1K';
    const safeStyle =
      typeof style === 'string' && IMAGE_STYLE_DIRECTIVES[style] ? style : undefined;

    let cleanSourceImage: { data: string; mimeType: string } | undefined;
    if (sourceImage?.data && typeof sourceImage.data === 'string') {
      const stripped = sourceImage.data.includes(',')
        ? sourceImage.data.split(',')[1]
        : sourceImage.data;
      if (stripped.length > 11_000_000) {
        res.status(400).json({ error: 'Source image is too large (max 8 MB).' });
        return;
      }
      const mimeType =
        typeof sourceImage.mimeType === 'string' && sourceImage.mimeType.startsWith('image/')
          ? sourceImage.mimeType
          : 'image/png';
      cleanSourceImage = { data: stripped, mimeType };
    }

    try {
      const ai = getAIClient();
      const result = await generateGroundedPhoto(ai, {
        userQuery: cleanPrompt,
        aspectRatio: safeAspectRatio,
        quality: isHighQuality ? 'high' : 'fast',
        imageSize: safeSize,
        style: safeStyle,
        purpose: 'ai_generated',
        visualKind: 'ai_image',
        useSearchGrounding: Boolean(useSearchGrounding),
        sourceImage: cleanSourceImage,
      });

      if (authz.isGuest && authz.consumeType === 'media_token' && authz.token) {
        consumeServerGuestTokenCredit(authz.token.id, 'image');
      } else if (authz.consumeType === 'abuse_wallet' && authz.guestSessionKey) {
        consumeGuestAbuseToken(authz.guestSessionKey);
      } else if (authz.consumeType === 'paid_wallet' && authz.paidWalletKey) {
        consumePaidToken(authz.paidWalletKey);
      }
      if (authz.adminAbuseUnlimited && authz.guestSessionKey) {
        awardGuestAbuseActivityPoints(authz.guestSessionKey);
      }

      res.json({
        imageUrl: result.imageUrl,
        mimeType: result.mimeType,
        textNote: result.textNote,
        model: result.model,
        aspectRatio: safeAspectRatio,
        style: safeStyle,
        sources: result.sources,
        tokenConsumed: !authz.isOwner && authz.consumeType !== 'none',
        consumeType: authz.consumeType,
        adminAbuseUnlimited: Boolean(authz.adminAbuseUnlimited),
        latencyMs: Date.now() - startedAt,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({
        error: formatted.message,
        ...(formatted.code ? { code: formatted.code } : {}),
      });
    }
  });

  app.post('/api/media/video', async (req: Request, res: Response) => {
    const startedAt = Date.now();
    const {
      prompt,
      aspectRatio = '16:9',
      duration = '10s',
      resolution = '720p',
      referenceImage,
      endFrameImage,
      referenceVideo,
      previousInteractionId,
      useSearchGrounding = true,
      mediaAccessToken,
    } = (req.body || {}) as {
      prompt?: string;
      aspectRatio?: string;
      duration?: string;
      resolution?: string;
      referenceImage?: { data?: string; mimeType?: string };
      endFrameImage?: { data?: string; mimeType?: string };
      referenceVideo?: { data?: string; mimeType?: string };
      previousInteractionId?: string;
      useSearchGrounding?: boolean;
      mediaAccessToken?: string;
    };

    const authz = await authorizeMediaGeneration(req, 'video', mediaAccessToken);
    if (!authz.authorized) {
      res.status(authz.status).json({
        error: authz.reason,
        code: authz.errorCode,
      });
      return;
    }

    const cleanPrompt = typeof prompt === 'string' ? prompt.trim().slice(0, 4000) : '';
    if (cleanPrompt.length < 2) {
      res.status(400).json({ error: 'Please describe the video scene or edit instruction.' });
      return;
    }

    const safeAspectRatio = aspectRatio === '9:16' ? '9:16' : '16:9';
    const allowedResolutions = ['360p', '720p', '1080p', '4k'];
    const safeResolution = allowedResolutions.includes(resolution) ? resolution : '720p';
    const durationMatch = /^(\d{1,2})s$/.exec(String(duration));
    const maxSec = endFrameImage?.data ? 10 : 15;
    const parsedSeconds = durationMatch
      ? Math.max(3, Math.min(maxSec, Number(durationMatch[1])))
      : 10;
    const safeDuration = `${parsedSeconds}s`;

    const extractCleanImageData = (
      img: { data?: string; mimeType?: string } | undefined,
      label: string
    ): { data: string; mimeType: string } | undefined => {
      if (!img?.data || typeof img.data !== 'string') return undefined;
      const stripped = img.data.includes(',') ? img.data.split(',')[1] : img.data;
      if (stripped.length > 11_000_000) {
        throw new Error(`${label} is too large (max 8 MB).`);
      }
      const mimeType =
        typeof img.mimeType === 'string' && img.mimeType.startsWith('image/')
          ? img.mimeType
          : 'image/png';
      return { data: stripped, mimeType };
    };

    let cleanRefImage: { data: string; mimeType: string } | undefined;
    let cleanEndImage: { data: string; mimeType: string } | undefined;
    let cleanRefVideo: { data: string; mimeType: string } | undefined;

    try {
      if (referenceVideo?.data && typeof referenceVideo.data === 'string') {
        const strippedVideo = referenceVideo.data.includes(',')
          ? referenceVideo.data.split(',')[1]
          : referenceVideo.data;
        if (strippedVideo.length > 16_000_000) {
          throw new Error('Reference video is too large (max 11 MB).');
        }
        const videoMime =
          typeof referenceVideo.mimeType === 'string' &&
          referenceVideo.mimeType.startsWith('video/')
            ? referenceVideo.mimeType
            : 'video/mp4';
        cleanRefVideo = { data: strippedVideo, mimeType: videoMime };
      }
      cleanRefImage = extractCleanImageData(referenceImage, 'Starting frame');
      cleanEndImage = extractCleanImageData(endFrameImage, 'Ending frame');
    } catch (imgErr) {
      res.status(400).json({
        error: imgErr instanceof Error ? imgErr.message : 'Invalid attachment.',
      });
      return;
    }

    try {
      const ai = getAIClient();
      const rendered = await generateRenderedVideoWithFallback(ai, {
        prompt: cleanPrompt,
        aspectRatio: safeAspectRatio,
        duration: safeDuration,
        resolution: safeResolution,
        referenceImage: cleanRefImage,
        endFrameImage: cleanEndImage,
        referenceVideo: cleanRefVideo,
        previousInteractionId:
          typeof previousInteractionId === 'string' && previousInteractionId.trim()
            ? previousInteractionId.trim()
            : undefined,
        useSearchGrounding: useSearchGrounding !== false,
      });

      if (authz.isGuest && authz.consumeType === 'media_token' && authz.token) {
        consumeServerGuestTokenCredit(authz.token.id, 'video');
      } else if (authz.consumeType === 'abuse_wallet' && authz.guestSessionKey) {
        consumeGuestAbuseToken(authz.guestSessionKey);
      } else if (authz.consumeType === 'paid_wallet' && authz.paidWalletKey) {
        consumePaidToken(authz.paidWalletKey);
      }

      res.json({
        videoUrl: rendered.videoUrl,
        mimeType: rendered.mimeType,
        interactionId: rendered.interactionId,
        model: rendered.model,
        aspectRatio: safeAspectRatio,
        duration: safeDuration,
        resolution: safeResolution,
        sources: rendered.sources,
        tokenConsumed: !authz.isOwner && authz.consumeType !== 'none',
        consumeType: authz.consumeType,
        latencyMs: Date.now() - startedAt,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({
        error: formatted.message,
        ...(formatted.code ? { code: formatted.code } : {}),
      });
    }
  });

  app.post('/api/spark/visual-answer', async (req: Request, res: Response) => {
    const startedAt = Date.now();
    const onlineCaller = await requireOnlineUser(req, res);
    if (onlineCaller === 'offline') return;
    const { question, answerText, mediaAccessToken } = (req.body || {}) as {
      question?: string;
      answerText?: string;
      mediaAccessToken?: string;
    };

    const cleanQuestion = typeof question === 'string' ? question.trim().slice(0, 1500) : '';
    const cleanAnswer = typeof answerText === 'string' ? answerText.trim().slice(0, 2000) : '';
    const baseTopic = cleanQuestion || cleanAnswer;

    if (baseTopic.length < 2) {
      res.status(400).json({ error: 'Provide a question or answer to illustrate.' });
      return;
    }

    try {
      const ai = getAIClient();
      const mediaAuth = await authorizeMediaGeneration(req, 'image', mediaAccessToken);
      let photoResult: {
        imageUrl: string;
        mimeType: string;
        model: string;
        sources: GroundedSourceItem[];
      } | null = null;
      let generatedWithAi = false;

      if (mediaAuth.authorized) {
        try {
          photoResult = await generateGroundedPhoto(ai, {
            userQuery: baseTopic,
            aspectRatio: '4:3',
            quality: 'fast',
            purpose: 'object_photo',
            visualKind: 'diagram',
            useSearchGrounding: true,
            existingAnswer: cleanAnswer,
          });
          generatedWithAi = true;
          if (mediaAuth.isGuest && mediaAuth.consumeType === 'media_token' && mediaAuth.token) {
            consumeServerGuestTokenCredit(mediaAuth.token.id, 'image');
          } else if (mediaAuth.consumeType === 'abuse_wallet' && mediaAuth.guestSessionKey) {
            consumeGuestAbuseToken(mediaAuth.guestSessionKey);
          } else if (mediaAuth.consumeType === 'paid_wallet' && mediaAuth.paidWalletKey) {
            consumePaidToken(mediaAuth.paidWalletKey);
          }
          if (mediaAuth.adminAbuseUnlimited && mediaAuth.guestSessionKey) {
            awardGuestAbuseActivityPoints(mediaAuth.guestSessionKey);
          }
        } catch (err) {
          const formatted = formatGeminiError(err);
          if (formatted.status !== 429 && formatted.status !== 403 && formatted.status !== 402) {
            throw err;
          }
        }
      }

      if (!photoResult) {
        photoResult = await findVerifiedTopicPhoto(ai, cleanQuestion || cleanAnswer.slice(0, 140));
        if (!photoResult) {
          throw new Error(
            'No matching public reference photo was found for this answer. AI image generation requires an Owner access token.'
          );
        }
      }

      res.json({
        media: {
          kind: 'image',
          purpose: 'object_photo',
          prompt: cleanQuestion ? cleanQuestion : cleanAnswer.slice(0, 120),
          url: photoResult.imageUrl,
          mimeType: photoResult.mimeType,
          model: photoResult.model,
          aspectRatio: '4:3',
        },
        sources: photoResult.sources,
        tokenConsumed:
          generatedWithAi &&
          mediaAuth.authorized &&
          !mediaAuth.isOwner &&
          mediaAuth.consumeType !== 'none',
        consumeType: mediaAuth.authorized ? mediaAuth.consumeType : undefined,
        adminAbuseUnlimited: mediaAuth.authorized ? Boolean(mediaAuth.adminAbuseUnlimited) : false,
        latencyMs: Date.now() - startedAt,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/spark/dispatch', async (req: Request, res: Response) => {
    const startedAt = Date.now();
    const onlineCaller = await requireOnlineUser(req, res);
    if (onlineCaller === 'offline') return;
    const {
      message,
      reasoningDepth = 'fast',
      responseLanguage,
      mediaAccessToken,
      referenceImage,
    } = (req.body || {}) as {
      message?: string;
      reasoningDepth?: DepthKey;
      responseLanguage?: string;
      mediaAccessToken?: string;
      referenceImage?: { data?: string; mimeType?: string };
    };

    const trimmed = typeof message === 'string' ? message.trim() : '';
    if (!trimmed) {
      res.json({ action: 'chat', latencyMs: Date.now() - startedAt });
      return;
    }

    let cleanReferenceImage: { data: string; mimeType: string } | undefined;
    if (referenceImage?.data && typeof referenceImage.data === 'string') {
      const stripped = referenceImage.data.includes(',')
        ? referenceImage.data.split(',')[1]
        : referenceImage.data;
      if (stripped.length <= 11_000_000) {
        cleanReferenceImage = {
          data: stripped,
          mimeType:
            typeof referenceImage.mimeType === 'string' &&
            referenceImage.mimeType.startsWith('image/')
              ? referenceImage.mimeType
              : 'image/png',
        };
      }
    }

    const localizeShortNote = async (
      ai: GoogleGenAI,
      englishIntent: string
    ): Promise<string> => {
      const cleanLang =
        typeof responseLanguage === 'string' ? responseLanguage.trim() : '';
      if (!cleanLang || cleanLang.toLowerCase() === 'auto' || cleanLang.toLowerCase() === 'english') {
        return englishIntent;
      }
      try {
        const noteRes = await generateWithResilience(ai, {
          model: 'gemini-3.5-flash-lite',
          depth: 'fast',
          timeoutMs: 12000,
          contents: `Write this exact message in ${cleanLang} ONLY (1-2 concise sentences, keeping any exact numbers/expressions intact):\n\n${englishIntent}`,
          config: {
            systemInstruction: buildLanguageRule(responseLanguage),
          },
        });
        return (noteRes.text ?? '').trim() || englishIntent;
      } catch {
        return englishIntent;
      }
    };

    try {
      const ai = getAIClient();

      // 1. Fast deterministic check for direct arithmetic or calculator box requests
      const directMath = tryExtractDirectMathQuery(trimmed);
      if (directMath?.kind === 'open_box') {
        const text = await localizeShortNote(
          ai,
          'Opened the **SparkAI Calculator Box** below. You can do addition (`+`), subtraction (`−`), multiplication (`×`), and division (`÷`) directly inside the box.'
        );
        res.json({
          action: 'calculator',
          calculator: {
            expression: '',
            normalizedExpression: '',
            result: '0',
            openedBoxOnly: true,
          },
          text,
          latencyMs: Date.now() - startedAt,
        });
        return;
      }

      if (directMath?.kind === 'evaluate' && directMath.evaluation.ok) {
        const ev = directMath.evaluation;
        const displayExpr = formatDisplayExpression(ev.normalizedExpression);
        const resultStr = ev.formattedResult ?? String(ev.value ?? 0);
        const cleanLang =
          typeof responseLanguage === 'string' ? responseLanguage.trim() : '';
        const text =
          !cleanLang ||
          cleanLang.toLowerCase() === 'auto' ||
          cleanLang.toLowerCase() === 'english'
            ? `**Result:** ${displayExpr} = **${resultStr}**\n\nYou can also adjust numbers or continue calculating in the interactive box below.`
            : await localizeShortNote(
                ai,
                `Result: ${displayExpr} = ${resultStr}. You can continue calculating in the interactive box below.`
              );
        res.json({
          action: 'calculator',
          calculator: {
            expression: displayExpr,
            normalizedExpression: ev.normalizedExpression,
            result: resultStr,
            openedBoxOnly: false,
          },
          text,
          latencyMs: Date.now() - startedAt,
        });
        return;
      }

      const BUILTIN_GAME_PATTERNS: Array<{ id: string; title: string; re: RegExp }> = [
        { id: 'chess', title: 'Chess Master', re: /\b(?:chess|shatranj)\b/i },
        { id: 'ludo', title: 'Ludo Royal', re: /\b(?:ludo|pachisi|parcheesi)\b/i },
        { id: 'connect4', title: 'Connect 4', re: /\bconnect\s*(?:4|four)\b/i },
        { id: '2048', title: '2048 Merge', re: /\b2048\b/i },
        { id: 'snake', title: 'Snake Arcade', re: /\bsnake\b/i },
        { id: 'tictactoe', title: 'Tic-Tac-Toe', re: /\btic[\s-]?tac[\s-]?toe\b/i },
        { id: 'memory', title: 'Memory Match', re: /\bmemory(?:\s+match)?\b/i },
      ];

      const detectDirectGameIntent = (text: string): { gameId: string } | null => {
        const clean = text.trim();
        const isActionableRequest =
          /\b(do you have|have you got|got any|any games|some games|what games|which games|show|give|open|launch|start|play|want to play|let'?s play|can we play|bored)\b/i.test(
            clean
          ) || /^(?:games?|chess|ludo|connect\s*(?:4|four)|2048|snake|tic[\s-]?tac[\s-]?toe|memory(?:\s+match)?)[.!?]*$/i.test(clean);
        if (!isActionableRequest) return null;

        // Do not hijack requests asking to build a brand-new custom game website
        if (/\b(build|create|code|design|make)\s+(?:me\s+)?(?:a\s+)?(?:new\s+)?(?:custom\s+)?(?:space|shooter|platformer|rpg|flappy|tetris|pong|racing)/i.test(clean)) {
          return null;
        }

        const matchedGames = BUILTIN_GAME_PATTERNS.filter((g) => g.re.test(clean));
        const asksMultipleOrList =
          /\bgames\b/i.test(clean) ||
          /\blike\b.*\b(and|or|more)\b/i.test(clean) ||
          matchedGames.length > 1;

        if (asksMultipleOrList) {
          return { gameId: '' };
        }
        if (matchedGames.length === 1) {
          return { gameId: matchedGames[0].id };
        }
        if (/\bgame\b/i.test(clean) && /\b(have|play|give|show|some|any|list|what)\b/i.test(clean)) {
          return { gameId: '' };
        }
        return null;
      };

      const sendGamesResponse = async (rawGameId: string) => {
        const matched = BUILTIN_GAME_PATTERNS.find((g) => g.id === rawGameId) || null;
        const englishMsg = matched
          ? matched.id === 'chess'
            ? 'Here is **Chess Master** — make your move on the board below, or switch between **vs AI** and **2 Players (Local)**.'
            : matched.id === 'ludo'
              ? 'Here is **Ludo Royal** — tap the dice below to roll and play against AI bots or local players.'
              : `Loaded **${matched.title}** below — jump right in or click **Full** for fullscreen play.`
          : 'Yes! Here is the **SparkAI Games Arcade** with **Chess Master**, **Ludo Royal**, **Connect 4**, **2048**, **Snake**, **Tic-Tac-Toe**, and **Memory Match** — click **Play** on any game below to start playing right here.';
        const text = await localizeShortNote(ai, englishMsg);
        res.json({
          action: 'games',
          text,
          game: { selectedGameId: matched ? matched.id : '' },
          latencyMs: Date.now() - startedAt,
        });
      };

      const directGame = detectDirectGameIntent(trimmed);
      if (directGame) {
        await sendGamesResponse(directGame.gameId);
        return;
      }

      const detectDirectAspectRatio = (text: string, fallback: string): string => {
        if (/\b(9:16|vertical|portrait|reel|shorts|story|tiktok)\b/i.test(text)) return '9:16';
        if (/\b(16:9|horizontal|landscape|widescreen|youtube|cinema|cinematic)\b/i.test(text)) return '16:9';
        if (/\b(4:3)\b/i.test(text)) return '4:3';
        if (/\b(3:4)\b/i.test(text)) return '3:4';
        if (/\b(1:1|square)\b/i.test(text)) return '1:1';
        return fallback;
      };

      const detectDirectImageQuality = (
        text: string
      ): { quality: 'fast' | 'high'; imageSize: '1K' | '2K' | '4K' } => {
        if (/\b(4k|uhd|ultra\s*hd)\b/i.test(text)) {
          return { quality: 'high', imageSize: '4K' };
        }
        if (/\b(2k|qhd|high[\s-]?res(?:olution)?|high[\s-]?quality|ultra[\s-]?detail(?:ed)?|hd|nano\s*banana|pro\s+image)\b/i.test(text)) {
          return { quality: 'high', imageSize: '2K' };
        }
        return { quality: 'fast', imageSize: '1K' };
      };

      const detectDirectVideoResolution = (
        text: string
      ): '360p' | '720p' | '1080p' | '4k' => {
        if (/\b(4k|uhd)\b/i.test(text)) return '4k';
        if (/\b(1080p|full\s*hd|fhd)\b/i.test(text)) return '1080p';
        if (/\b(360p)\b/i.test(text)) return '360p';
        return '720p';
      };

      const stripMediaCommandPrefix = (raw: string): string => {
        let out = raw.trim();
        out = out.replace(
          /^(?:hey\s+spark(?:ai)?[,:\s]+|spark(?:ai)?[,:\s]+)?(?:please\s+|can you\s+|could you\s+|would you\s+)?/i,
          ''
        );
        // Strip only bare command verbs/nouns so ALL descriptive/style/quality words stay intact
        out = out.replace(
          /^(?:generate|create|make|draw|paint|render|design|illustrate|sketch|imagine|produce|show|give|send)\s+(?:me\s+)?(?:an?\s+)?(?:google\s+)?(?:ai\s+)?(?:(?:photo|photograph|picture|pic|image|img|artwork|illustration|drawing|painting|portrait|wallpaper|poster|video|clip|animation|movie|reel|short)\s*(?:of|about|showing|with|:)\s*|(?:photo|photograph|picture|pic|image|img|video|clip|animation)\s*:\s*)/i,
          ''
        );
        out = out.replace(
          /^(?:ai\s+)?(?:photo|photograph|picture|pic|image|img|video|clip|animation)\s*:\s*/i,
          ''
        );
        const cleaned = out.trim();
        return cleaned.length >= 2 ? cleaned : raw.trim();
      };

      const detectDirectMediaIntent = (
        text: string,
        hasRefImage: boolean
      ): { action: 'ai_image' | 'ai_video'; subjectOrPrompt: string; aspectRatio: string } | null => {
        const clean = text.trim();
        if (extractUrlsFromText(clean, 1).length > 0) {
          return null;
        }
        const explicitGenerateVerb =
          /\b(?:generate|create|make|draw|paint|render|design|illustrate|sketch|imagine|produce|animate|turn\s+(?:this|it)\s+into)\b/i.test(
            clean
          );
        const asksForRealLink =
          /\b(link|links|url|website\s+link|channel|watch\s+link|official\s+site|find\s+(?:me\s+)?(?:a\s+|the\s+|some\s+)?(?:youtube|facebook|tiktok|instagram|vimeo|dailymotion|twitch|video|link)|give\s+me\s+(?:the\s+)?link|send\s+me\s+(?:the\s+)?link)\b/i.test(
            clean
          );
        if (asksForRealLink && !/\b(?:generate|render|animate)\s+(?:me\s+)?(?:an?\s+)?(?:google\s+)?ai\s+(?:video|image|photo)\b/i.test(clean)) {
          return null;
        }
        const mentionsPlatformAsLink =
          /\b(youtube|youtu\.be|facebook|fb\.watch|tiktok|instagram|vimeo|dailymotion|twitch)\b/i.test(
            clean
          ) && !explicitGenerateVerb;
        if (mentionsPlatformAsLink) {
          return null;
        }
        // Do not intercept coding/website requests unless explicitly asking for an image/video
        if (
          /\b(website|webpage|html|react|css|python|code|script|game|calculator)\b/i.test(clean) &&
          !/\b(image|photo|photograph|picture|pic|video|clip|animation|thumbnail|banner|poster)\b/i.test(clean)
        ) {
          return null;
        }
        // Explicit animate-image-to-video request with attached reference image
        if (
          hasRefImage &&
          /\b(animate|turn\s+this\s+into\s+(?:a\s+)?video|make\s+(?:this|it)\s+(?:move|a\s+video))\b/i.test(clean)
        ) {
          return {
            action: 'ai_video',
            subjectOrPrompt: clean.slice(0, 3500),
            aspectRatio: detectDirectAspectRatio(clean, '16:9'),
          };
        }
        // Explicit AI video generation — preserve 100% of style/quality/camera/subject details
        // Note: avoid hijacking prose like "make a short summary/note/essay/list" by requiring "short"
        // to be paired with a video noun or using plural "shorts" / "youtube short".
        const videoRequest =
          /^(?:hey\s+spark(?:ai)?[,:\s]+|spark(?:ai)?[,:\s]+)?(?:please\s+|can you\s+|could you\s+)?(?:generate|create|make|render|produce|animate|turn(?:\s+this|\s+it)?\s+into)\s+(?:me\s+)?(?:an?\s+)?(?:google\s+)?(?:ai\s+)?(?:[\w:/.-]+\s+){0,8}?(?:video|clip|animation|movie|reel|shorts|youtube\s+short)\b/i.test(
            clean
          ) ||
          /^(?:google\s+)?ai\s+(?:video|clip|animation)\s*:/i.test(clean) ||
          /\b(?:generate|create|make|render|produce|animate)\b[\s\S]{0,40}\b(?:google\s+)?ai\s+(?:video|clip|animation)\b/i.test(
            clean
          );
        if (videoRequest) {
          const exactPrompt = stripMediaCommandPrefix(clean).slice(0, 3500);
          return {
            action: 'ai_video',
            subjectOrPrompt: exactPrompt,
            aspectRatio: detectDirectAspectRatio(clean, '16:9'),
          };
        }

        // Explicit attached-image edit request
        const imageEditMatch =
          hasRefImage &&
          /\b(edit|modify|change|add|remove|replace|turn\s+this|make\s+this|transform|style|recolor|upscale|relight|put\s+.+\s+on)\b/i.test(
            clean
          );
        if (imageEditMatch) {
          return {
            action: 'ai_image',
            subjectOrPrompt: clean.slice(0, 3500),
            aspectRatio: detectDirectAspectRatio(clean, '1:1'),
          };
        }

        // Explicit AI photo/image generation — keep EVERY adjective, style, lighting, color, and text-in-image cue
        const imageRequest =
          /^(?:hey\s+spark(?:ai)?[,:\s]+|spark(?:ai)?[,:\s]+)?(?:please\s+|can you\s+|could you\s+)?(?:generate|create|make|draw|paint|render|design|illustrate|sketch|imagine|produce)\s+(?:me\s+)?(?:an?\s+)?(?:google\s+)?(?:ai\s+)?(?:[\w:/.-]+\s+){0,8}?(?:photo|photograph|picture|pic|image|img|artwork|illustration|drawing|painting|portrait|wallpaper|poster|thumbnail|banner|logo|icon)\b/i.test(
            clean
          ) ||
          /^(?:hey\s+spark(?:ai)?[,:\s]+|spark(?:ai)?[,:\s]+)?(?:please\s+|can you\s+|could you\s+)?(?:give|show|send)\s+(?:me\s+)?(?:an?\s+)?(?:google\s+)?ai\s+(?:photo|photograph|picture|pic|image|img|artwork)\b/i.test(
            clean
          ) ||
          /^(?:hey\s+spark(?:ai)?[,:\s]+|spark(?:ai)?[,:\s]+)?(?:please\s+|can you\s+|could you\s+)?(?:draw|paint|sketch|illustrate)\s+.{2,}$/i.test(
            clean
          ) ||
          /^(?:google\s+)?ai\s+(?:photo|photograph|image|picture|pic)\s*:/i.test(clean);
        if (imageRequest) {
          const exactPrompt = stripMediaCommandPrefix(clean).slice(0, 3500);
          return {
            action: 'ai_image',
            subjectOrPrompt: exactPrompt,
            aspectRatio: detectDirectAspectRatio(clean, '1:1'),
          };
        }
        return null;
      };

      // Deterministic check: user pasted one or more public URLs -> inspect what's inside
      const pastedUrls = extractUrlsFromText(trimmed, 3);
      const asksToBuildWebsite =
        /\b(build|create|code|design|make)\s+(?:me\s+)?(?:a\s+)?(?:new\s+|custom\s+)?(?:website|webpage|web\s*app|landing\s*page|portfolio|html)\b/i.test(
          trimmed
        ) && pastedUrls.length === 0;

      const directMedia = detectDirectMediaIntent(trimmed, Boolean(cleanReferenceImage));

      const detectDirectWebOrVideoLinkIntent = (text: string): boolean => {
        if (asksToBuildWebsite || directMedia) return false;
        const lower = text.toLowerCase();
        // Asking for video links on YouTube, Facebook, TikTok, Instagram, Vimeo, etc.
        if (
          /\b(youtube|youtu\.be|facebook|fb\.watch|tiktok|instagram|vimeo|dailymotion|twitch)\b/.test(
            lower
          ) &&
          /\b(video|videos|link|links|url|website|site|channel|reel|reels|short|shorts|watch|find|give|send|show|share|search|recommend|best|top)\b/.test(
            lower
          )
        ) {
          return true;
        }
        // Asking for real video links generally
        if (/\b(video links?|watch link|videos? (?:of|about|for|on)|give me (?:a |some )?videos?)\b/.test(lower)) {
          return true;
        }
        // Asking for an existing website / official site / URL / link
        if (
          /\b(official website|official site|website link|web link|app link|give me (?:the )?(?:website|site|link|url|app)|send me (?:the )?(?:website|site|link|url|app)|find (?:me )?(?:the )?(?:website|site|link|url|app)|share (?:the )?(?:website|site|link|url|app)|link (?:of|for|to)|url (?:of|for|to)|visit (?:the )?(?:website|site)|where can i (?:watch|find|download|visit|buy))\b/.test(
            lower
          )
        ) {
          return true;
        }
        // Direct request for a popular app/website link (e.g. "give me whatsapp", "send me instagram")
        if (
          /\b(give|send|show|find|share|get|open)\b/.test(lower) &&
          /\b(youtube|facebook|instagram|tiktok|whatsapp|telegram|snapchat|messenger|spotify|netflix|twitter|reddit|discord|linkedin|github|wikipedia|gmail|google maps|google drive|canva|amazon|zoom|pinterest|twitch|vimeo|dailymotion|capcut|threads)\b/.test(
            lower
          )
        ) {
          return true;
        }
        return false;
      };

      const directInspectLink = pastedUrls.length > 0 && !directMedia && !asksToBuildWebsite;
      const directWebLinks = !directInspectLink && detectDirectWebOrVideoLinkIntent(trimmed);

      // 2. Fast multilingual intent classification
      let classification: {
        action?: string;
        mathExpression?: string;
        openedBoxOnly?: boolean;
        subjectOrPrompt?: string;
        aspectRatio?: string;
      } = directInspectLink
        ? { action: 'inspect_link', subjectOrPrompt: trimmed }
        : directWebLinks
          ? { action: 'web_links', subjectOrPrompt: trimmed }
          : directMedia
            ? {
                action: directMedia.action,
                subjectOrPrompt: directMedia.subjectOrPrompt,
                aspectRatio: directMedia.aspectRatio,
              }
            : { action: 'chat' };

      const needsClassifier =
        !directMedia &&
        !directInspectLink &&
        !directWebLinks &&
        shouldRunDispatchClassifier(trimmed, Boolean(cleanReferenceImage));

      if (needsClassifier) {
        try {
          const classifyInteraction = await withTimeout(
            ai.interactions.create({
              model: 'gemini-3.5-flash-lite',
              input: `Classify the user's request for SparkAI:\n\nUSER MESSAGE:\n${trimmed.slice(0, 2000)}`,
              system_instruction: `You are SparkAI's intent router. Classify the user message into exactly ONE action:
- "calculator": The user asks to add, subtract, multiply, divide, compute arithmetic/percentage, solve an arithmetic word problem using + - * /, OR asks to open/show a calculator box (in any language). Extract a clean arithmetic expression using only numbers, +, -, *, /, %, and parentheses into mathExpression (or set openedBoxOnly: true if no numbers given). Do NOT use "calculator" for algebra equations with variables (like x²), calculus, coding, or conceptual math explanations—classify those as "chat".
- "games": The user asks if SparkAI has games, asks to play/open/launch a game (especially Chess, Ludo, Connect 4, 2048, Snake, Tic-Tac-Toe, or Memory Match, in any language). Put the specific game id ("chess", "ludo", "connect4", "2048", "snake", "tictactoe", "memory") into subjectOrPrompt if one specific game is requested, or empty string "" if asking for games in general or multiple games. (Do NOT use "games" for historical/trivia questions about games like "Who won the 1972 chess match?" — those go to "chat".)
- "inspect_link": The user sent a URL/link (http://, https://, www., youtu.be, fb.watch, etc.) and wants it opened, read, summarized, checked, or explained.
- "web_links": The user asks for real existing website links, official website URLs, or real video links from YouTube, Facebook, TikTok, Instagram, Vimeo, Dailymotion, Twitch, or other platforms (in any language). Put the clean search query into subjectOrPrompt.
- "visual_answer": ONLY use when the user explicitly types words asking for a photo, picture, diagram, or image alongside their question (e.g., "explain photosynthesis with a photo", "how does a volcano erupt? show a picture"). Never use if the user did not type a photo/image request. Put the question/topic in subjectOrPrompt.
- "object_photo": ONLY use when the user explicitly asks for a real-world factual reference photo of an existing real animal, landmark, person, place, or object with NO creative, stylized, fictional, or edited elements (e.g., "real photo of a tiger", "show me a picture of Eiffel Tower"). Do NOT use when the user says generate/create/draw/make/paint/render or describes any custom/stylized/imaginative scene — use "ai_image" for those. Put the clean object description in subjectOrPrompt.
- "ai_image": The user asks to generate, create, draw, make, paint, illustrate, or render an AI image/photo/picture/artwork/scene (in any language). Copy the user's FULL prompt verbatim into subjectOrPrompt — never remove adjectives, styles, colors, text quotes, lighting, camera details, or objects.
- "ai_video": The user asks to generate, create, make, animate, or render a NEW AI-generated video, animation, reel, or clip (in any language). Copy the user's FULL prompt verbatim into subjectOrPrompt. Do NOT use for finding real YouTube/Facebook/TikTok video links — use "web_links" for those.
- "website": ONLY when the user explicitly asks SparkAI to BUILD, CODE, CREATE, DESIGN, or MAKE a brand-new custom HTML website, webpage, or custom web app/game from scratch (e.g. "build a website for a bakery", "create a portfolio page", "make a pong game"). Do NOT use when the user asks for the link to an existing real website (like YouTube, Google, Amazon, Wikipedia, school portal, etc.) — use "web_links" for those.
- "chat": Any other question, explanation, study help, summary, writing, or conversation.`,
              generation_config: { thinking_level: 'minimal' },
              response_format: {
                type: 'text',
                mime_type: 'application/json',
                schema: {
                  type: 'object',
                  properties: {
                    action: {
                      type: 'string',
                      description:
                        'One of: chat, calculator, games, inspect_link, web_links, visual_answer, object_photo, website, ai_image, ai_video.',
                    },
                    mathExpression: {
                      type: 'string',
                      description:
                        'Arithmetic expression using digits and + - * / ( ) when action is calculator, otherwise empty string.',
                    },
                    openedBoxOnly: {
                      type: 'boolean',
                      description:
                        'True only when user asked for a calculator box without specific numbers.',
                    },
                    subjectOrPrompt: {
                      type: 'string',
                      description:
                        'Clean topic/object/image/video/website/link query extracted from user message.',
                    },
                    aspectRatio: {
                      type: 'string',
                      description:
                        'Preferred aspect ratio: 1:1, 16:9, 9:16, 4:3, or 3:4.',
                    },
                  },
                  required: [
                    'action',
                    'mathExpression',
                    'openedBoxOnly',
                    'subjectOrPrompt',
                    'aspectRatio',
                  ],
                },
              },
              store: false,
            } as Parameters<typeof ai.interactions.create>[0]),
            2500
          );
          const iaOut = (classifyInteraction as { output_text?: string }).output_text ?? '{}';
          classification = JSON.parse(iaOut.trim());
        } catch {
          // If classifier fails or times out, fall through cleanly to fast chat streaming
          res.json({ action: 'chat', latencyMs: Date.now() - startedAt });
          return;
        }
      }

      const action = classification.action || 'chat';

      if (action === 'inspect_link') {
        const urlsToOpen =
          pastedUrls.length > 0
            ? pastedUrls
            : extractUrlsFromText(classification.subjectOrPrompt || '', 3);
        if (urlsToOpen.length > 0) {
          const inspectedList = await Promise.all(
            urlsToOpen.map((u) => inspectPublicWebUrl(u, { timeoutMs: 8500 }).catch(() => null))
          );
          const validList = inspectedList.filter((item): item is InspectedLinkData => Boolean(item));
          if (validList.length > 0) {
            const contextBlock = buildLinkContextBlockForPrompt(validList);
            let analysisText = '';
            try {
              const inspectRes = await generateWithResilience(ai, {
                model: 'gemini-3.5-flash-lite',
                depth: 'fast',
                timeoutMs: 16000,
                contents: `User message: ${trimmed}\n\nVerified content fetched directly from the link(s):\n${contextBlock}`,
                config: {
                  systemInstruction: `${SPARK_SYSTEM_INSTRUCTION}\n\nOpen and explain clearly what is inside the link(s) the user sent using the verified content above. Use crisp headings and bullet points. If a site blocks full reading (such as a login wall), be transparent about what was readable vs. blocked and never invent fake details.\n\n${resolveTargetLanguageRule(responseLanguage, trimmed)}`,
                },
              });
              analysisText = (inspectRes.text ?? '').trim();
            } catch {
              // Build clean verified summary directly from fetched metadata
            }

            if (!analysisText) {
              analysisText = validList
                .map((item) =>
                  [
                    `### ${item.title || item.domain}`,
                    `- **Link:** [${item.finalUrl}](${item.finalUrl})`,
                    item.author ? `- **Channel / Author:** ${item.author}` : '',
                    item.description ? `- **Description:** ${item.description}` : '',
                    item.headings.length > 0
                      ? `- **Headings:** ${item.headings.slice(0, 5).join(', ')}`
                      : '',
                    item.openedStatus === 'blocked'
                      ? `- **Note:** Direct access was blocked (${item.errorNote || 'login wall or restriction'}).`
                      : '',
                  ]
                    .filter(Boolean)
                    .join('\n')
                )
                .join('\n\n');
            }

            const linkCards = validList.map((item) =>
              buildChatLinkCardFromInspected(item, analysisText)
            );
            const sources = validList.map((item) => ({
              title: item.title || item.domain,
              uri: item.finalUrl,
            }));
            res.json({
              action: 'inspect_link',
              text: analysisText,
              linkCards,
              sources,
              latencyMs: Date.now() - startedAt,
            });
            return;
          }
        }
        // Fallback if no valid public URL could be parsed/opened
        res.json({ action: 'chat', latencyMs: Date.now() - startedAt });
        return;
      }

      if (action === 'web_links') {
        const searchQuery = (classification.subjectOrPrompt || trimmed).trim().slice(0, 1200);
        const liveSearch = await searchLiveWebAndVideoLinks(searchQuery, 6);
        let cards: ChatLinkCardPayload[] = liveSearch.results.map(liveItemToLinkCard);

        // Enforce strict video-only filtering when user asked for videos
        if (liveSearch.mode === 'video_only') {
          cards = cards.filter((c) => c.kind === 'video');
        } else if (cards.length > 1) {
          // App / website link mode: keep JUST the single best app/website link
          cards = [cards[0]];
        }

        // Optional fallback to Gemini google_search ONLY if direct live search returned empty
        if (cards.length === 0) {
          try {
            const fallbackRes = await withTimeout(
              ai.models.generateContent({
                model: SPARK_MODEL,
                contents: `Find real ${
                  liveSearch.mode === 'video_only' ? 'video links ONLY' : 'official app/website link'
                } for:\n${searchQuery}`,
                config: {
                  systemInstruction: `${SPARK_SYSTEM_INSTRUCTION}\n\nProvide only real verified URLs returned by Google Search.\n\n${resolveTargetLanguageRule(responseLanguage, trimmed)}`,
                  tools: [{ googleSearch: {} }],
                },
              }),
              10000
            );
            const gSources = extractGroundedWebSources(
              fallbackRes.candidates?.[0]?.groundingMetadata?.groundingChunks,
              6
            );
            const mdLinks = extractMarkdownLinksFromText(fallbackRes.text ?? '', 6);
            let fallbackCards = mergeGroundedSources(gSources, mdLinks)
              .map((src) => buildChatLinkCardFromUrl(src.uri, src.title))
              .filter((c): c is ChatLinkCardPayload => Boolean(c));
            if (liveSearch.mode === 'video_only') {
              fallbackCards = fallbackCards.filter((c) => c.kind === 'video');
            } else {
              fallbackCards = fallbackCards.slice(0, 1);
            }
            cards = fallbackCards.slice(0, 6);
          } catch {
            // Live search and grounding both unavailable
          }
        }

        const combinedSources = cards.map((c) => ({ title: c.title, uri: c.url }));
        let answerText = '';

        if (cards.length > 0 && liveSearch.mode === 'app_link') {
          // Just give the app link cleanly — concise and direct
          const appCard = cards[0];
          answerText = `Here is the **${appCard.title}** link: [${appCard.title}](${appCard.url})`;
        } else if (cards.length > 0) {
          // Video-only mode: concise intro + ONLY verified video links
          answerText = formatVerifiedLinksMarkdown(
            cards,
            `Here are **video links** for **${liveSearch.topic || searchQuery}**:`
          );
        } else {
          answerText =
            liveSearch.mode === 'video_only'
              ? `I couldn't find direct video links for **${liveSearch.topic || searchQuery}** right now. Try adding a clearer keyword or platform like YouTube, Facebook, or Dailymotion.`
              : `I couldn't find the official link for **${liveSearch.topic || searchQuery}** right now. Please try writing the exact app or website name.`;
        }

        res.json({
          action: 'web_links',
          text: answerText,
          sources: combinedSources,
          ...(cards.length > 0 ? { linkCards: cards } : {}),
          latencyMs: Date.now() - startedAt,
        });
        return;
      }

      if (action === 'games') {
        const rawSub = (classification.subjectOrPrompt || '').trim().toLowerCase();
        const found = BUILTIN_GAME_PATTERNS.find((g) => g.id === rawSub || g.re.test(rawSub));
        await sendGamesResponse(found ? found.id : '');
        return;
      }

      if (action === 'calculator') {
        if (classification.openedBoxOnly || !classification.mathExpression?.trim()) {
          const text = await localizeShortNote(
            ai,
            'Opened the **SparkAI Calculator Box** below. Enter any addition (`+`), subtraction (`−`), multiplication (`×`), or division (`÷`) problem.'
          );
          res.json({
            action: 'calculator',
            calculator: {
              expression: '',
              normalizedExpression: '',
              result: '0',
              openedBoxOnly: true,
            },
            text,
            latencyMs: Date.now() - startedAt,
          });
          return;
        }

        const evalRes = evaluateArithmeticExpression(classification.mathExpression);
        if (evalRes.ok) {
          const displayExpr = formatDisplayExpression(evalRes.normalizedExpression);
          const resultStr = evalRes.formattedResult ?? String(evalRes.value ?? 0);
          let explanation = `**Result:** ${displayExpr} = **${resultStr}**`;
          try {
            const explainRes = await generateWithResilience(ai, {
              model: 'gemini-3.5-flash-lite',
              depth: 'fast',
              timeoutMs: 12000,
              contents: `User question: "${trimmed}"\nVerified arithmetic expression: ${displayExpr}\nExact verified answer: ${resultStr}\n\nExplain the arithmetic steps briefly in 2-3 clear lines using this exact verified answer.`,
              config: {
                systemInstruction: `You are Quotam AI. Always report the exact verified answer (${resultStr}) without altering it. Keep the explanation concise.\n\n${resolveTargetLanguageRule(responseLanguage, trimmed)}`,
              },
            });
            if (explainRes.text?.trim()) {
              explanation = explainRes.text.trim();
            }
          } catch {
            explanation = await localizeShortNote(ai, explanation);
          }

          res.json({
            action: 'calculator',
            calculator: {
              expression: displayExpr,
              normalizedExpression: evalRes.normalizedExpression,
              result: resultStr,
              openedBoxOnly: false,
            },
            text: explanation,
            latencyMs: Date.now() - startedAt,
          });
          return;
        }

        // Non-arithmetic math problem -> hand off to regular streaming chat
        res.json({ action: 'chat', latencyMs: Date.now() - startedAt });
        return;
      }

      if (action === 'visual_answer') {
        const topic = (classification.subjectOrPrompt || trimmed).trim().slice(0, 2000);
        const validRatios = ['1:1', '3:4', '4:3', '9:16', '16:9'];
        const safeAspectRatio = validRatios.includes(classification.aspectRatio || '')
          ? classification.aspectRatio!
          : '4:3';

        let answerResult: Awaited<ReturnType<typeof generateWithResilience>>;
        try {
          answerResult = await withTimeout(
            ai.models.generateContent({
              model: SPARK_MODEL,
              contents: trimmed,
              config: {
                systemInstruction: `${SPARK_SYSTEM_INSTRUCTION}\n\n${buildLanguageRule(responseLanguage)}`,
                thinkingConfig: { thinkingLevel: mapThinkingLevel(SPARK_MODEL, reasoningDepth) },
                tools: [{ googleSearch: {} }],
              },
            }),
            20000
          );
        } catch (searchErr) {
          const searchStatus = formatGeminiError(searchErr).status;
          if (searchStatus !== 429 && searchStatus !== 403 && searchStatus !== 404) {
            throw searchErr;
          }
          answerResult = await generateWithResilience(ai, {
            model: SPARK_MODEL,
            depth: reasoningDepth,
            timeoutMs: 25000,
            contents: trimmed,
            config: {
              systemInstruction: `${SPARK_SYSTEM_INSTRUCTION}\n\n${buildLanguageRule(responseLanguage)}`,
            },
          });
        }

        const answerText = (answerResult.text ?? '').trim();
        const answerSources = extractGroundedWebSources(
          answerResult.candidates?.[0]?.groundingMetadata?.groundingChunks
        );

        let photoMedia:
          | {
              kind: 'image';
              purpose: 'object_photo';
              prompt: string;
              url: string;
              mimeType: string;
              model: string;
              aspectRatio: string;
            }
          | undefined;
        let photoSources: GroundedSourceItem[] = [];

        const visualMediaAuth = await authorizeMediaGeneration(req, 'image', mediaAccessToken);
        let visualGeneratedWithAi = false;
        if (visualMediaAuth.authorized) {
          try {
            // Reuse Google-grounded Q&A answer directly so we avoid duplicate Google Search quota calls
            const conciseAnswerContext = answerText.slice(0, 600);
            const photoPrompt = conciseAnswerContext
              ? `${topic}. Visual details based on verified answer: ${conciseAnswerContext}`
              : topic;
            const photoResult = await generateGroundedPhoto(ai, {
              userQuery: photoPrompt,
              aspectRatio: safeAspectRatio,
              quality: 'fast',
              purpose: 'object_photo',
              visualKind: 'diagram',
              useSearchGrounding: false,
            });
            visualGeneratedWithAi = true;
            if (
              visualMediaAuth.isGuest &&
              visualMediaAuth.consumeType === 'media_token' &&
              visualMediaAuth.token
            ) {
              consumeServerGuestTokenCredit(visualMediaAuth.token.id, 'image');
            } else if (
              visualMediaAuth.consumeType === 'abuse_wallet' &&
              visualMediaAuth.guestSessionKey
            ) {
              consumeGuestAbuseToken(visualMediaAuth.guestSessionKey);
            } else if (
              visualMediaAuth.consumeType === 'paid_wallet' &&
              visualMediaAuth.paidWalletKey
            ) {
              consumePaidToken(visualMediaAuth.paidWalletKey);
            }
            if (visualMediaAuth.adminAbuseUnlimited && visualMediaAuth.guestSessionKey) {
              awardGuestAbuseActivityPoints(visualMediaAuth.guestSessionKey);
            }
            photoSources = photoResult.sources;
            photoMedia = {
              kind: 'image',
              purpose: 'object_photo',
              prompt: topic,
              url: photoResult.imageUrl,
              mimeType: photoResult.mimeType,
              model: photoResult.model,
              aspectRatio: safeAspectRatio,
            };
          } catch (photoErr) {
            const formattedPhotoErr = formatGeminiError(photoErr);
            if (
              formattedPhotoErr.status !== 429 &&
              formattedPhotoErr.status !== 403 &&
              formattedPhotoErr.status !== 402
            ) {
              throw photoErr;
            }
          }
        }

        if (!photoMedia) {
          const wikiFallback = await findVerifiedTopicPhoto(ai, topic);
          if (wikiFallback) {
            photoSources = wikiFallback.sources;
            photoMedia = {
              kind: 'image',
              purpose: 'object_photo',
              prompt: topic,
              url: wikiFallback.imageUrl,
              mimeType: wikiFallback.mimeType,
              model: wikiFallback.model,
              aspectRatio: safeAspectRatio,
            };
          }
        }

        const mergedSources = mergeGroundedSources(answerSources, photoSources);

        res.json({
          action: 'visual_answer',
          text:
            answerText ||
            (await localizeShortNote(ai, `Here is the answer and photo for **${topic}**.`)),
          sources: mergedSources,
          ...(photoMedia ? { media: photoMedia } : {}),
          tokenConsumed:
            visualGeneratedWithAi &&
            visualMediaAuth.authorized &&
            !visualMediaAuth.isOwner &&
            visualMediaAuth.consumeType !== 'none',
          consumeType: visualMediaAuth.authorized ? visualMediaAuth.consumeType : undefined,
          adminAbuseUnlimited: visualMediaAuth.authorized
            ? Boolean(visualMediaAuth.adminAbuseUnlimited)
            : false,
          latencyMs: Date.now() - startedAt,
        });
        return;
      }

      if (action === 'object_photo') {
        const subject = (classification.subjectOrPrompt || trimmed).trim().slice(0, 2000);
        const validRatios = ['1:1', '3:4', '4:3', '9:16', '16:9'];
        const safeAspectRatio = validRatios.includes(classification.aspectRatio || '')
          ? classification.aspectRatio!
          : '4:3';

        const objectMediaAuth = await authorizeMediaGeneration(req, 'image', mediaAccessToken);
        if (objectMediaAuth.authorized) {
          try {
            const photoResult = await generateGroundedPhoto(ai, {
              userQuery: subject,
              aspectRatio: safeAspectRatio,
              quality: 'fast',
              purpose: 'object_photo',
              visualKind: 'object_photo',
              useSearchGrounding: true,
            });
            if (
              objectMediaAuth.isGuest &&
              objectMediaAuth.consumeType === 'media_token' &&
              objectMediaAuth.token
            ) {
              consumeServerGuestTokenCredit(objectMediaAuth.token.id, 'image');
            } else if (
              objectMediaAuth.consumeType === 'abuse_wallet' &&
              objectMediaAuth.guestSessionKey
            ) {
              consumeGuestAbuseToken(objectMediaAuth.guestSessionKey);
            } else if (
              objectMediaAuth.consumeType === 'paid_wallet' &&
              objectMediaAuth.paidWalletKey
            ) {
              consumePaidToken(objectMediaAuth.paidWalletKey);
            }
            if (objectMediaAuth.adminAbuseUnlimited && objectMediaAuth.guestSessionKey) {
              awardGuestAbuseActivityPoints(objectMediaAuth.guestSessionKey);
            }
            const caption = await localizeShortNote(
              ai,
              `Here is a Google-grounded photo of **${subject}**.`
            );
            res.json({
              action: 'object_photo',
              text: caption,
              sources: photoResult.sources,
              media: {
                kind: 'image',
                purpose: 'object_photo',
                prompt: subject,
                url: photoResult.imageUrl,
                mimeType: photoResult.mimeType,
                model: photoResult.model,
                aspectRatio: safeAspectRatio,
              },
              tokenConsumed: !objectMediaAuth.isOwner && objectMediaAuth.consumeType !== 'none',
              consumeType: objectMediaAuth.consumeType,
              adminAbuseUnlimited: Boolean(objectMediaAuth.adminAbuseUnlimited),
              latencyMs: Date.now() - startedAt,
            });
            return;
          } catch (photoErr) {
            const formatted = formatGeminiError(photoErr);
            if (formatted.status !== 429 && formatted.status !== 403 && formatted.status !== 402) {
              throw photoErr;
            }
          }
        }

        const wikiPhoto = await findVerifiedTopicPhoto(ai, subject);
        if (wikiPhoto) {
          const caption = await localizeShortNote(
            ai,
            `Here is a real verified photo of **${subject}**.`
          );
          res.json({
            action: 'object_photo',
            text: caption,
            sources: wikiPhoto.sources,
            media: {
              kind: 'image',
              purpose: 'object_photo',
              prompt: subject,
              url: wikiPhoto.imageUrl,
              mimeType: wikiPhoto.mimeType,
              model: wikiPhoto.model,
              aspectRatio: safeAspectRatio,
            },
            latencyMs: Date.now() - startedAt,
          });
          return;
        }

        const notice = await localizeShortNote(
          ai,
          `No matching public reference photo was found for "${subject}". Enter an Owner-issued AI Media Access Token to generate custom AI photos.`
        );
        res.json({
          action: 'media_token_required',
          text: notice,
          tokenGate: {
            kind: 'image',
            prompt: subject,
            aspectRatio: safeAspectRatio,
            reason: objectMediaAuth.authorized
              ? `No reference photo matched "${subject}".`
              : objectMediaAuth.reason,
            codeRequired: !objectMediaAuth.authorized,
          },
          latencyMs: Date.now() - startedAt,
        });
        return;
      }

      if (action === 'ai_image') {
        const subject = (
          directMedia?.action === 'ai_image'
            ? directMedia.subjectOrPrompt
            : stripMediaCommandPrefix(trimmed) || classification.subjectOrPrompt || trimmed
        )
          .trim()
          .slice(0, 3500);
        const validRatios = ['1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9'];
        const safeAspectRatio = validRatios.includes(classification.aspectRatio || '')
          ? classification.aspectRatio!
          : detectDirectAspectRatio(trimmed, '1:1');
        const detectedQuality = detectDirectImageQuality(trimmed);

        const imgAuth = await authorizeMediaGeneration(req, 'image', mediaAccessToken);
        if (!imgAuth.authorized) {
          const promptNotice = await localizeShortNote(
            ai,
            `${imgAuth.reason} Enter your Owner access code below to generate **"${subject}"**.`
          );
          res.json({
            action: 'media_token_required',
            text: promptNotice,
            tokenGate: {
              kind: 'image',
              prompt: subject,
              aspectRatio: safeAspectRatio,
              reason: imgAuth.reason,
              codeRequired: true,
            },
            latencyMs: Date.now() - startedAt,
          });
          return;
        }

        try {
          const photoResult = await generateGroundedPhoto(ai, {
            userQuery: subject,
            aspectRatio: safeAspectRatio,
            quality: detectedQuality.quality,
            imageSize: detectedQuality.imageSize,
            purpose: 'ai_generated',
            visualKind: 'ai_image',
            useSearchGrounding: false,
            sourceImage: cleanReferenceImage,
          });

          if (imgAuth.isGuest && imgAuth.consumeType === 'media_token' && imgAuth.token) {
            consumeServerGuestTokenCredit(imgAuth.token.id, 'image');
          } else if (imgAuth.consumeType === 'abuse_wallet' && imgAuth.guestSessionKey) {
            consumeGuestAbuseToken(imgAuth.guestSessionKey);
          } else if (imgAuth.consumeType === 'paid_wallet' && imgAuth.paidWalletKey) {
            consumePaidToken(imgAuth.paidWalletKey);
          }
          if (imgAuth.adminAbuseUnlimited && imgAuth.guestSessionKey) {
            awardGuestAbuseActivityPoints(imgAuth.guestSessionKey);
          }

          const googleModelName =
            photoResult.model === 'gemini-nano-banana-3'
              ? 'Google Nano Banana 3'
              : 'Google Gemini Image';
          const caption = await localizeShortNote(
            ai,
            cleanReferenceImage
              ? `Edited your photo with **${googleModelName}** for **"${subject}"**.`
              : `Generated your AI photo with **${googleModelName}** exactly as prompted: **"${subject}"**.`
          );

          res.json({
            action: 'ai_image',
            text: caption,
            sources: photoResult.sources,
            tokenConsumed: !imgAuth.isOwner && imgAuth.consumeType !== 'none',
            consumeType: imgAuth.consumeType,
            adminAbuseUnlimited: Boolean(imgAuth.adminAbuseUnlimited),
            media: {
              kind: 'image',
              purpose: 'ai_generated',
              prompt: subject,
              url: photoResult.imageUrl,
              mimeType: photoResult.mimeType,
              model: photoResult.model,
              aspectRatio: safeAspectRatio,
            },
            latencyMs: Date.now() - startedAt,
          });
          return;
        } catch (photoErr) {
          const formatted = formatGeminiError(photoErr);
          const notice = await localizeShortNote(ai, formatted.message);
          res.json({
            action: 'chat_notice',
            text: notice,
            latencyMs: Date.now() - startedAt,
          });
          return;
        }
      }

      if (action === 'ai_video') {
        const videoPrompt = (
          directMedia?.action === 'ai_video'
            ? directMedia.subjectOrPrompt
            : stripMediaCommandPrefix(trimmed) || classification.subjectOrPrompt || trimmed
        )
          .trim()
          .slice(0, 3500);
        const safeAspect =
          classification.aspectRatio === '9:16' || detectDirectAspectRatio(trimmed, '16:9') === '9:16'
            ? '9:16'
            : '16:9';
        const secMatch = /\b(3|4|5|6|7|8|9|10|11|12|13|14|15)\s*(?:s|sec|secs|second|seconds)\b/i.exec(trimmed);
        const safeDuration = secMatch ? `${secMatch[1]}s` : '10s';
        const safeResolution = detectDirectVideoResolution(trimmed);

        const videoAuth = await authorizeMediaGeneration(req, 'video', mediaAccessToken);
        if (!videoAuth.authorized) {
          const promptNotice = await localizeShortNote(
            ai,
            `${videoAuth.reason} Enter your Owner access code below to generate your AI video for **"${videoPrompt}"**.`
          );
          res.json({
            action: 'media_token_required',
            text: promptNotice,
            tokenGate: {
              kind: 'video',
              prompt: videoPrompt,
              aspectRatio: safeAspect,
              duration: safeDuration,
              reason: videoAuth.reason,
              codeRequired: true,
            },
            latencyMs: Date.now() - startedAt,
          });
          return;
        }

        try {
          const rendered = await generateRenderedVideoWithFallback(ai, {
            prompt: videoPrompt,
            aspectRatio: safeAspect,
            duration: safeDuration,
            resolution: safeResolution,
            referenceImage: cleanReferenceImage,
            useSearchGrounding: false,
          });

          if (videoAuth.isGuest && videoAuth.consumeType === 'media_token' && videoAuth.token) {
            consumeServerGuestTokenCredit(videoAuth.token.id, 'video');
          } else if (videoAuth.consumeType === 'abuse_wallet' && videoAuth.guestSessionKey) {
            consumeGuestAbuseToken(videoAuth.guestSessionKey);
          } else if (videoAuth.consumeType === 'paid_wallet' && videoAuth.paidWalletKey) {
            consumePaidToken(videoAuth.paidWalletKey);
          }

          const secNum = safeDuration.replace('s', '');
          const caption = await localizeShortNote(
            ai,
            `Generated your ${secNum}-second AI video with **Google Gemini Omni Flash** for **"${videoPrompt}"**.`
          );

          res.json({
            action: 'ai_video',
            text: caption,
            sources: rendered.sources,
            tokenConsumed: !videoAuth.isOwner && videoAuth.consumeType !== 'none',
            consumeType: videoAuth.consumeType,
            media: {
              kind: 'video',
              purpose: 'ai_generated',
              prompt: videoPrompt,
              url: rendered.videoUrl,
              mimeType: rendered.mimeType,
              model: rendered.model,
              aspectRatio: safeAspect,
              interactionId: rendered.interactionId,
            },
            latencyMs: Date.now() - startedAt,
          });
          return;
        } catch (videoErr) {
          const formatted = formatGeminiError(videoErr);
          const notice = await localizeShortNote(ai, formatted.message);
          res.json({
            action: 'chat_notice',
            text: notice,
            latencyMs: Date.now() - startedAt,
          });
          return;
        }
      }

      if (action === 'website') {
        const sitePrompt = (classification.subjectOrPrompt || trimmed).trim().slice(0, 4000);
        const siteRes = await generateWithResilience(ai, {
          model: SPARK_MODEL,
          depth: reasoningDepth === 'fast' ? 'balanced' : reasoningDepth,
          timeoutMs: 65000,
          contents: `Build a complete, polished, responsive single-file HTML5 website for the following request:\n\n${sitePrompt}`,
          config: {
            systemInstruction: `You are SparkAI Website Builder, an expert frontend engineer and web designer.
Create a complete, self-contained, single-file HTML5 website (<!DOCTYPE html> ... </html>) with embedded <style> and <script> that works immediately in a sandboxed iframe with zero external build tools or API keys required.

Requirements:
1. Strong visual hierarchy, crisp modern typography, responsive mobile & desktop layout, and WCAG AA contrast.
2. Working interactive navigation, forms, tabs, modals, filters, or interactive widgets in vanilla JS.
3. Never use window.alert(), window.confirm(), or window.prompt() (blocked in sandboxed iframes). Render clean in-page banners or modals instead.
4. No broken external image links or external CDN scripts; use crisp inline SVG illustrations/icons and clean CSS graphics.
5. Also write the website visible copy, title, description, and summaryMessage strictly in the requested language below.

${buildLanguageRule(responseLanguage)}`,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: {
                  type: Type.STRING,
                  description: 'Short, crisp title for the website (2 to 5 words).',
                },
                description: {
                  type: Type.STRING,
                  description: 'One concise sentence summarizing the website.',
                },
                summaryMessage: {
                  type: Type.STRING,
                  description:
                    '1 to 2 helpful sentences introducing the website and its key interactive sections.',
                },
                code: {
                  type: Type.STRING,
                  description:
                    'Complete runnable single-file HTML5 document starting with <!DOCTYPE html> containing all CSS in <style> and JS in <script>.',
                },
              },
              required: ['title', 'description', 'summaryMessage', 'code'],
            },
          },
        });

        const parsed = JSON.parse((siteRes.text ?? '{}').trim()) as {
          title?: string;
          description?: string;
          summaryMessage?: string;
          code?: string;
        };

        let code = (parsed.code || '').trim();
        code = code.replace(/^```html\s*/i, '').replace(/```$/i, '').trim();
        if (!code || code.length < 20) {
          throw new Error('Website builder returned incomplete code. Please try again.');
        }

        res.json({
          action: 'website',
          text:
            (parsed.summaryMessage || '').trim() ||
            (await localizeShortNote(
              ai,
              `Built your interactive website **${parsed.title || 'Custom Website'}**. Preview it below or open it in Build Studio.`
            )),
          website: {
            title: (parsed.title || 'Custom Website').trim().slice(0, 120),
            description: (parsed.description || '').trim().slice(0, 500),
            code: code.slice(0, 395000),
          },
          latencyMs: Date.now() - startedAt,
        });
        return;
      }

      res.json({ action: 'chat', latencyMs: Date.now() - startedAt });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const httpServer = http.createServer(app);
  const friendsWss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (request, socket, head) => {
    try {
      const reqUrl = new URL(request.url || '/', 'http://localhost');
      if (reqUrl.pathname === '/ws/friends') {
        friendsWss.handleUpgrade(request, socket, head, (ws) => {
          friendsWss.emit('connection', ws, request);
        });
        return;
      }
    } catch {
      // reject unknown/malformed upgrade requests cleanly
    }
    socket.destroy();
  });

  friendsWss.on('connection', (ws) => {
    let authedUid: string | null = null;
    const authTimeout = setTimeout(() => {
      if (!authedUid && ws.readyState === WebSocket.OPEN) {
        ws.close(4401, 'Auth timeout');
      }
    }, 10000);

    const notifyPeersPresence = (uid: string, online: boolean) => {
      const store = loadFriendsStore();
      const peerUids = store.friendships
        .filter((f) => f.uids.includes(uid))
        .map((f) => (f.uids[0] === uid ? f.uids[1] : f.uids[0]));
      if (peerUids.length > 0) {
        sendFriendWsEventToUids(peerUids, {
          type: 'presence',
          uid,
          online,
        });
      }
    };

    ws.on('message', async (rawData) => {
      let msg: { type?: unknown; token?: unknown; toUid?: unknown; isTyping?: unknown };
      try {
        msg = JSON.parse(rawData.toString()) as typeof msg;
      } catch {
        return;
      }

      if (msg.type === 'auth' && typeof msg.token === 'string') {
        const caller = await verifyAnySparkTokenString(msg.token);
        if (!caller) {
          ws.send(JSON.stringify({ type: 'auth_error', error: 'Invalid or offline account.' }));
          ws.close(4401, 'Unauthorized');
          return;
        }
        clearTimeout(authTimeout);
        if (authedUid && authedUid !== caller.uid) {
          friendSocketsByUid.get(authedUid)?.delete(ws);
        }
        authedUid = caller.uid;
        let set = friendSocketsByUid.get(caller.uid);
        if (!set) {
          set = new Set();
          friendSocketsByUid.set(caller.uid, set);
        }
        set.add(ws);
        ws.send(JSON.stringify({ type: 'auth_ok', uid: caller.uid }));
        notifyPeersPresence(caller.uid, true);
        return;
      }

      if (!authedUid) return;

      if (msg.type === 'ping') {
        ws.send(JSON.stringify({ type: 'pong' }));
        return;
      }

      if (msg.type === 'typing' && typeof msg.toUid === 'string') {
        const toUid = msg.toUid.trim();
        const pairId = makeFriendPairId(authedUid, toUid);
        const store = loadFriendsStore();
        if (store.friendships.some((f) => f.pairId === pairId)) {
          sendFriendWsEventToUids([toUid], {
            type: 'typing',
            fromUid: authedUid,
            isTyping: Boolean(msg.isTyping),
          });
        }
      }
    });

    ws.on('close', () => {
      clearTimeout(authTimeout);
      if (!authedUid) return;
      const set = friendSocketsByUid.get(authedUid);
      if (set) {
        set.delete(ws);
        if (set.size === 0) {
          friendSocketsByUid.delete(authedUid);
          notifyPeersPresence(authedUid, false);
        }
      }
    });
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Spark server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
