import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Check,
  Download,
  Eraser,
  ExternalLink,
  Eye,
  Film,
  Globe,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  Lock,
  Maximize2,
  MessageSquarePlus,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { ThinkingAnimation } from './ThinkingAnimation';
import type {
  EffectiveUsageLimits,
  GeneratedMediaItem,
  GroundedSource,
  MediaAccessToken,
  MediaImageAspectRatio,
  MediaImageQuality,
  MediaImageSize,
  MediaImageStyle,
  MediaVideoAspectRatio,
  MediaVideoResolution,
  UserDailyUsage,
} from '../types';

interface MediaStudioViewProps {
  items: GeneratedMediaItem[];
  limits?: EffectiveUsageLimits;
  dailyUsage?: UserDailyUsage;
  isOwnerAdmin?: boolean;
  adminAbuseActive?: boolean;
  adminAbuseUntilMs?: number;
  adminAbuseNote?: string;
  abuseWalletTokens?: number;
  abuseWalletPoints?: number;
  activeMultiplier?: number;
  abuseCanClaim?: boolean;
  onClaimAbuseTokens?: () => Promise<void>;
  onAbuseCreditConsumed?: () => Promise<void>;
  onAbuseActivityPointsEarned?: () => Promise<void>;
  onOpenBalanceSettings?: () => void;
  onRedeemCodeGuess?: (code: string) => Promise<{
    label: string;
    tokenReward: number;
    pointsReward: number;
  }>;
  activeTokenCode?: string;
  activeToken?: MediaAccessToken | null;
  onUnlockToken?: (code: string, kind?: 'image' | 'video') => Promise<MediaAccessToken>;
  onClearToken?: () => void;
  getRequestHeaders?: (explicitMediaToken?: string) => Promise<Record<string, string>>;
  onTokenCreditConsumed?: (kind: 'image' | 'video') => Promise<void>;
  onConsumePhotoQuota?: () => void;
  onConsumeVideoQuota?: () => void;
  onAddItem: (item: GeneratedMediaItem) => void;
  onRemoveItem?: (id: string) => void;
  onClearGallery?: () => void;
  onSendImageToChat?: (item: GeneratedMediaItem) => void;
}

type ImageStyleOption = 'Auto' | MediaImageStyle;
type GalleryFilter = 'all' | 'image' | 'video';

const IMAGE_STYLES: ImageStyleOption[] = [
  'Auto',
  'Realistic',
  '3D',
  'Anime',
  'Cartoon',
  'Cinematic',
  'Fantasy',
  'Artistic',
];

const PRIMARY_IMAGE_RATIOS: MediaImageAspectRatio[] = [
  '1:1',
  '16:9',
  '9:16',
  '4:3',
];

const HIGH_QUALITY_EXTRA_RATIOS: MediaImageAspectRatio[] = [
  '3:4',
  '1:4',
  '4:1',
  '1:8',
  '8:1',
];

const IMAGE_SIZES: MediaImageSize[] = ['1K', '2K', '4K'];

const VIDEO_ASPECT_RATIOS: MediaVideoAspectRatio[] = ['16:9', '9:16'];
const VIDEO_DURATIONS = ['3s', '5s', '8s', '10s', '15s'] as const;
const VIDEO_RESOLUTIONS: MediaVideoResolution[] = ['360p', '720p', '1080p', '4k'];

const IMAGE_PRESETS = [
  {
    label: 'Product Shoot',
    style: 'Realistic' as ImageStyleOption,
    prompt:
      'Minimalist studio product photography of a matte ceramic coffee pour-over kettle on warm travertine stone, soft natural morning window light, crisp architectural shadows.',
  },
  {
    label: 'Cyber Skyline',
    style: 'Cinematic' as ImageStyleOption,
    prompt:
      'Rainy futuristic metropolis skyline at twilight from a glass rooftop terrace, warm neon reflections on wet slate, atmospheric fog and moody anamorphic light.',
  },
  {
    label: 'Enchanted Grove',
    style: 'Fantasy' as ImageStyleOption,
    prompt:
      'Ancient glowing moss temple beside a tranquil forest waterfall, shafts of golden sunlight breaking through towering pines, ethereal botanical details.',
  },
];

const VIDEO_PRESETS = [
  {
    label: 'Ocean Lighthouse',
    prompt:
      'Slow aerial drone shot orbiting a coastal stone lighthouse at twilight as ocean waves crash below and warm beam light sweeps across the mist.',
  },
  {
    label: 'Rainy Tokyo Cafe',
    prompt:
      'Cozy cinematic close-up through a rain-streaked cafe window at night, warm amber interior glow reflecting neon street lights on wet pavement.',
  },
];

interface LoadedMediaFile {
  dataUrl: string;
  data: string;
  mimeType: string;
  name: string;
}

interface ImageOverrideParams {
  prompt?: string;
  style?: ImageStyleOption;
  aspectRatio?: MediaImageAspectRatio;
  quality?: MediaImageQuality;
  imageSize?: MediaImageSize;
}

interface VideoOverrideParams {
  prompt?: string;
  aspectRatio?: MediaVideoAspectRatio;
  duration?: (typeof VIDEO_DURATIONS)[number];
  resolution?: MediaVideoResolution;
}

function createMediaId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `media-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

async function readImageFile(file: File): Promise<LoadedMediaFile> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please upload an image file (PNG, JPEG, or WebP).');
  }
  if (file.size > 8 * 1024 * 1024) {
    throw new Error('Reference image must be 8 MB or smaller.');
  }
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    reader.readAsDataURL(file);
  });
  const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
  return {
    dataUrl,
    data: base64,
    mimeType: file.type || 'image/png',
    name: file.name,
  };
}

async function readVideoFile(file: File): Promise<LoadedMediaFile> {
  if (!file.type.startsWith('video/')) {
    throw new Error('Please upload a video file (MP4 or WebM).');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('Reference video must be 10 MB or smaller.');
  }
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    reader.readAsDataURL(file);
  });
  const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
  return {
    dataUrl,
    data: base64,
    mimeType: file.type || 'video/mp4',
    name: file.name,
  };
}

function getGenerationProgress(kind: 'image' | 'video', elapsedMs: number) {
  const sec = elapsedMs / 1000;
  if (kind === 'image') {
    if (sec < 1.5) {
      return {
        percent: 28,
        stepIndex: 0,
        steps: [
          'Composing style & visual prompt',
          'Generating high-detail image',
          'Preparing gallery output',
        ],
        statusText: 'Preparing visual composition and style direction...',
      };
    }
    if (sec < 6) {
      return {
        percent: Math.min(82, 35 + (sec - 1.5) * 10),
        stepIndex: 1,
        steps: [
          'Composing style & visual prompt',
          'Generating high-detail image',
          'Preparing gallery output',
        ],
        statusText: 'Rendering pixels and lighting with Google AI image model...',
      };
    }
    return {
      percent: 92,
      stepIndex: 2,
      steps: [
        'Composing style & visual prompt',
        'Generating high-detail image',
        'Preparing gallery output',
      ],
      statusText: 'Finalizing high-resolution image output...',
    };
  }

  // Video progress stages
  if (sec < 3) {
    return {
      percent: 16,
      stepIndex: 0,
      steps: [
        'Preparing prompt & keyframes',
        'Submitting to Omni Flash video model',
        'Synthesizing motion frames',
        'Encoding MP4 clip',
      ],
      statusText: 'Preparing prompt, duration, and keyframe instructions...',
    };
  }
  if (sec < 10) {
    return {
      percent: 38,
      stepIndex: 1,
      steps: [
        'Preparing prompt & keyframes',
        'Submitting to Omni Flash video model',
        'Synthesizing motion frames',
        'Encoding MP4 clip',
      ],
      statusText: 'Video model is initializing camera motion and scene layout...',
    };
  }
  if (sec < 45) {
    return {
      percent: Math.min(84, 42 + ((sec - 10) / 35) * 42),
      stepIndex: 2,
      steps: [
        'Preparing prompt & keyframes',
        'Submitting to Omni Flash video model',
        'Synthesizing motion frames',
        'Encoding MP4 clip',
      ],
      statusText: 'Synthesizing temporal frames and lighting consistency...',
    };
  }
  return {
    percent: 93,
    stepIndex: 3,
    steps: [
      'Preparing prompt & keyframes',
      'Submitting to Omni Flash video model',
      'Synthesizing motion frames',
      'Encoding MP4 clip',
    ],
    statusText: 'Finalizing MP4 video clip for preview and download...',
  };
}

export function MediaStudioView({
  items,
  limits,
  dailyUsage,
  isOwnerAdmin = false,
  adminAbuseActive = false,
  adminAbuseUntilMs = 0,
  adminAbuseNote = '',
  abuseWalletTokens = 0,
  abuseWalletPoints = 0,
  activeMultiplier = 1,
  abuseCanClaim = false,
  onClaimAbuseTokens,
  onAbuseCreditConsumed,
  onAbuseActivityPointsEarned,
  onOpenBalanceSettings,
  onRedeemCodeGuess,
  activeTokenCode = '',
  activeToken = null,
  onUnlockToken,
  onClearToken,
  getRequestHeaders,
  onTokenCreditConsumed,
  onConsumePhotoQuota,
  onConsumeVideoQuota,
  onAddItem,
  onRemoveItem,
  onClearGallery,
  onSendImageToChat,
}: MediaStudioViewProps) {
  const [studioMode, setStudioMode] = useState<'image' | 'video'>('image');
  const [galleryFilter, setGalleryFilter] = useState<GalleryFilter>('all');
  const [claimingAbuse, setClaimingAbuse] = useState(false);

  // Owner-issued token unlock controls
  const [tokenInput, setTokenInput] = useState(activeTokenCode || '');
  const [tokenSubmitting, setTokenSubmitting] = useState(false);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [redeemGuessInput, setRedeemGuessInput] = useState('');
  const [redeemGuessBusy, setRedeemGuessBusy] = useState(false);
  const [redeemGuessError, setRedeemGuessError] = useState<string | null>(null);
  const [redeemGuessSuccess, setRedeemGuessSuccess] = useState<string | null>(null);
  const [editingTokenCode, setEditingTokenCode] = useState(false);
  const tokenInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (activeTokenCode && !tokenInput) {
      setTokenInput(activeTokenCode);
    }
  }, [activeTokenCode, tokenInput]);

  // Image controls
  const [imagePrompt, setImagePrompt] = useState('');
  const [imageStyle, setImageStyle] = useState<ImageStyleOption>('Realistic');
  const [imageQuality, setImageQuality] = useState<MediaImageQuality>('fast');
  const [imageAspect, setImageAspect] = useState<MediaImageAspectRatio>('1:1');
  const [imageSize, setImageSize] = useState<MediaImageSize>('1K');
  const [useSearchGrounding, setUseSearchGrounding] = useState(false);
  const [sourceImage, setSourceImage] = useState<LoadedMediaFile | null>(null);

  // Video controls
  const [videoPrompt, setVideoPrompt] = useState('');
  const [videoAspect, setVideoAspect] = useState<MediaVideoAspectRatio>('16:9');
  const [videoDuration, setVideoDuration] =
    useState<(typeof VIDEO_DURATIONS)[number]>('10s');
  const [videoResolution, setVideoResolution] =
    useState<MediaVideoResolution>('720p');
  const [videoReferenceImage, setVideoReferenceImage] =
    useState<LoadedMediaFile | null>(null);
  const [videoEndFrameImage, setVideoEndFrameImage] =
    useState<LoadedMediaFile | null>(null);
  const [referenceVideoFile, setReferenceVideoFile] =
    useState<LoadedMediaFile | null>(null);
  const [followUpVideoItem, setFollowUpVideoItem] =
    useState<GeneratedMediaItem | null>(null);

  // Generation, preview & selection state
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [previewModalItem, setPreviewModalItem] =
    useState<GeneratedMediaItem | null>(null);
  const [generatingKind, setGeneratingKind] = useState<'image' | 'video' | null>(null);
  const [generationElapsedMs, setGenerationElapsedMs] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [errorRetryable, setErrorRetryable] = useState(true);

  const imageUploadRef = useRef<HTMLInputElement | null>(null);
  const videoStartUploadRef = useRef<HTMLInputElement | null>(null);
  const videoEndUploadRef = useRef<HTMLInputElement | null>(null);
  const videoClipUploadRef = useRef<HTMLInputElement | null>(null);

  const isGenerating = generatingKind !== null;

  const tokenExpired = Boolean(
    activeToken && activeToken.expiresAtMs > 0 && Date.now() > activeToken.expiresAtMs
  );
  const tokenIsActive = Boolean(activeToken && activeToken.active && !tokenExpired);
  const photoTokenReady = Boolean(
    isOwnerAdmin ||
      (tokenIsActive &&
        activeToken &&
        (activeToken.photoAllowance === -1 ||
          activeToken.photosUsed < activeToken.photoAllowance))
  );
  const videoTokenReady = Boolean(
    isOwnerAdmin ||
      (tokenIsActive &&
        activeToken &&
        (activeToken.videoAllowance === -1 ||
          activeToken.videosUsed < activeToken.videoAllowance))
  );
  const photoUnlocked = Boolean(
    isOwnerAdmin || adminAbuseActive || photoTokenReady || abuseWalletTokens > 0
  );
  const videoUnlocked = Boolean(
    isOwnerAdmin || videoTokenReady || abuseWalletTokens > 0
  );
  const currentModeTokenReady =
    studioMode === 'image' ? photoTokenReady : videoTokenReady;
  const currentModeUnlocked =
    studioMode === 'image' ? photoUnlocked : videoUnlocked;

  const tokenLockReason = useMemo(() => {
    if (isOwnerAdmin) return null;
    if (studioMode === 'image' && adminAbuseActive) return null;
    if (abuseWalletTokens > 0) return null;
    if (!activeTokenCode || !activeToken) {
      return 'An Owner-issued AI Media Access Token (or Admin Abuse bonus token) is required to generate AI images and videos.';
    }
    if (!activeToken.active) {
      return 'Your active AI Media Access Token has been paused by the owner.';
    }
    if (tokenExpired) {
      return 'Your active AI Media Access Token has expired. Enter a new code from the owner.';
    }
    if (studioMode === 'image' && !photoTokenReady) {
      return activeToken.photoAllowance === 0
        ? 'This token does not include AI Photo credits. Enter another Owner token or switch to AI Video.'
        : `All ${activeToken.photoAllowance} AI Photo credits on this token have been used.`;
    }
    if (studioMode === 'video' && !videoTokenReady) {
      return activeToken.videoAllowance === 0
        ? 'This token does not include AI Video credits. Enter another Owner token or switch to AI Photo.'
        : `All ${activeToken.videoAllowance} AI Video credits on this token have been used.`;
    }
    return null;
  }, [
    isOwnerAdmin,
    adminAbuseActive,
    abuseWalletTokens,
    activeTokenCode,
    activeToken,
    tokenExpired,
    studioMode,
    photoTokenReady,
    videoTokenReady,
  ]);

  const handleSubmitStudioToken = async (e: FormEvent) => {
    e.preventDefault();
    if (!onUnlockToken || tokenSubmitting) return;
    const cleaned = tokenInput.trim().toUpperCase();
    if (!cleaned) return;
    setTokenSubmitting(true);
    setTokenError(null);
    setError(null);
    try {
      const unlocked = await onUnlockToken(cleaned, studioMode);
      setTokenInput(unlocked.id);
      setEditingTokenCode(false);
    } catch (err) {
      setTokenError(
        err instanceof Error ? err.message : 'Unable to verify that Owner access code.'
      );
    } finally {
      setTokenSubmitting(false);
    }
  };

  const activeItem = useMemo(() => {
    if (selectedId) {
      const exact = items.find((item) => item.id === selectedId);
      if (exact) return exact;
    }
    return items[0] ?? null;
  }, [items, selectedId]);

  const filteredGalleryItems = useMemo(() => {
    if (galleryFilter === 'all') return items;
    return items.filter((item) => item.kind === galleryFilter);
  }, [items, galleryFilter]);

  const photoCount = useMemo(
    () => items.filter((i) => i.kind === 'image').length,
    [items]
  );
  const videoCount = useMemo(
    () => items.filter((i) => i.kind === 'video').length,
    [items]
  );

  // Elapsed timer while generating
  useEffect(() => {
    if (!generatingKind) {
      setGenerationElapsedMs(0);
      return;
    }
    const start = Date.now();
    setGenerationElapsedMs(0);
    const interval = window.setInterval(() => {
      setGenerationElapsedMs(Date.now() - start);
    }, 150);
    return () => window.clearInterval(interval);
  }, [generatingKind]);

  // Close preview modal with Escape key
  useEffect(() => {
    if (!previewModalItem) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPreviewModalItem(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewModalItem]);

  const handleSelectImageQuality = (nextQuality: MediaImageQuality) => {
    setImageQuality(nextQuality);
    if (
      nextQuality === 'fast' &&
      HIGH_QUALITY_EXTRA_RATIOS.includes(imageAspect)
    ) {
      setImageAspect('1:1');
    }
  };

  const handleImageFileSelect = async (file: File) => {
    setError(null);
    try {
      const loaded = await readImageFile(file);
      setSourceImage(loaded);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to read image.');
    }
  };

  const handleVideoStartSelect = async (file: File) => {
    setError(null);
    try {
      const loaded = await readImageFile(file);
      setVideoReferenceImage(loaded);
      setFollowUpVideoItem(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to read starting frame.');
    }
  };

  const handleVideoEndSelect = async (file: File) => {
    setError(null);
    try {
      const loaded = await readImageFile(file);
      setVideoEndFrameImage(loaded);
      setFollowUpVideoItem(null);
      if (videoDuration === '15s') {
        setVideoDuration('10s');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to read ending frame.');
    }
  };

  const handleReferenceVideoSelect = async (file: File) => {
    setError(null);
    try {
      const loaded = await readVideoFile(file);
      setReferenceVideoFile(loaded);
      setFollowUpVideoItem(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to read video clip.');
    }
  };

  const handleGenerateImage = async (override?: ImageOverrideParams) => {
    const cleanPrompt = (override?.prompt ?? imagePrompt).trim();
    const targetStyle = override?.style ?? imageStyle;
    const targetAspect = override?.aspectRatio ?? imageAspect;
    const targetQuality = override?.quality ?? imageQuality;
    const targetSize = override?.imageSize ?? imageSize;

    if (cleanPrompt.length < 2 || isGenerating) {
      if (cleanPrompt.length < 2) {
        setErrorRetryable(true);
        setError('Describe the photo you want to create or edit.');
      }
      return;
    }

    if (!photoUnlocked) {
      setErrorRetryable(false);
      setEditingTokenCode(true);
      setError(
        tokenLockReason ||
          'Enter an Owner-issued AI Media Access Token above to generate AI photos.'
      );
      setTimeout(() => tokenInputRef.current?.focus(), 40);
      return;
    }

    if (!adminAbuseActive && limits && !limits.unlimited && limits.photoDailyLimit !== -1) {
      const photosUsed = dailyUsage?.photosUsed ?? 0;
      if (limits.photoDailyLimit === 0) {
        setErrorRetryable(false);
        setError('AI photo generation is currently paused by your workspace limit.');
        return;
      }
      if (photosUsed >= limits.photoDailyLimit) {
        setErrorRetryable(false);
        setError(
          `Daily AI photo limit reached (${photosUsed} / ${limits.photoDailyLimit} used today). An admin can raise or reset your limit in the Admin Panel.`
        );
        return;
      }
    }

    setStudioMode('image');
    setGeneratingKind('image');
    setError(null);
    setErrorRetryable(true);

    try {
      const tokenForRequest = photoTokenReady ? activeTokenCode || undefined : undefined;
      const extraHeaders = getRequestHeaders
        ? await getRequestHeaders(tokenForRequest)
        : {};
      const res = await fetch('/api/media/image', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...extraHeaders,
        },
        body: JSON.stringify({
          prompt: cleanPrompt,
          style: targetStyle === 'Auto' ? undefined : targetStyle,
          aspectRatio: targetAspect,
          quality: targetQuality,
          imageSize: targetSize,
          useSearchGrounding,
          mediaAccessToken: tokenForRequest,
          sourceImage: sourceImage
            ? { data: sourceImage.data, mimeType: sourceImage.mimeType }
            : undefined,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        imageUrl?: string;
        mimeType?: string;
        textNote?: string;
        model?: string;
        style?: string;
        aspectRatio?: string;
        sources?: GroundedSource[];
        latencyMs?: number;
        tokenConsumed?: boolean;
        consumeType?: 'media_token' | 'abuse_wallet' | 'paid_wallet' | 'none';
        adminAbuseUnlimited?: boolean;
        error?: string;
        code?: string;
      };

      if (!res.ok || !data.imageUrl) {
        if (
          data.code === 'USER_OFFLINE' ||
          data.code?.startsWith('MEDIA_TOKEN_')
        ) {
          setErrorRetryable(false);
          if (data.code?.startsWith('MEDIA_TOKEN_')) {
            setEditingTokenCode(true);
            setTimeout(() => tokenInputRef.current?.focus(), 40);
          }
        }
        throw new Error(data.error || 'Image generation failed.');
      }

      const item: GeneratedMediaItem = {
        id: createMediaId(),
        kind: 'image',
        prompt: cleanPrompt,
        url: data.imageUrl,
        mimeType: data.mimeType || 'image/png',
        model: data.model || 'gemini-3.1-flash-lite-image',
        aspectRatio: data.aspectRatio || targetAspect,
        style:
          targetStyle !== 'Auto'
            ? targetStyle
            : undefined,
        quality: targetQuality,
        note: data.textNote,
        sources:
          Array.isArray(data.sources) && data.sources.length > 0
            ? data.sources
            : undefined,
        latencyMs: data.latencyMs ?? 0,
        createdAt: Date.now(),
      };

      onAddItem(item);
      if (data.adminAbuseUnlimited) {
        void onAbuseActivityPointsEarned?.();
      } else {
        onConsumePhotoQuota?.();
      }
      if (data.consumeType === 'media_token' || (!data.consumeType && data.tokenConsumed)) {
        void onTokenCreditConsumed?.('image');
      } else if (
        data.consumeType === 'abuse_wallet' ||
        data.consumeType === 'paid_wallet'
      ) {
        void onAbuseCreditConsumed?.();
      }
      setSelectedId(item.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate image.');
    } finally {
      setGeneratingKind(null);
    }
  };

  const handleGenerateVideo = async (override?: VideoOverrideParams) => {
    const cleanPrompt = (override?.prompt ?? videoPrompt).trim();
    const targetAspect = override?.aspectRatio ?? videoAspect;
    const rawDuration = override?.duration ?? videoDuration;
    const targetResolution = override?.resolution ?? videoResolution;

    if (cleanPrompt.length < 2 || isGenerating) {
      if (cleanPrompt.length < 2) {
        setErrorRetryable(true);
        setError('Describe the video scene or motion you want to create.');
      }
      return;
    }

    if (!videoUnlocked) {
      setErrorRetryable(false);
      setEditingTokenCode(true);
      setError(
        tokenLockReason ||
          'Enter an Owner-issued AI Media Access Token above to generate AI videos.'
      );
      setTimeout(() => tokenInputRef.current?.focus(), 40);
      return;
    }

    if (limits && !limits.unlimited && limits.videoDailyLimit !== -1) {
      const videosUsed = dailyUsage?.videosUsed ?? 0;
      if (limits.videoDailyLimit === 0) {
        setErrorRetryable(false);
        setError('AI video generation is currently paused by your workspace limit.');
        return;
      }
      if (videosUsed >= limits.videoDailyLimit) {
        setErrorRetryable(false);
        setError(
          `Daily AI video limit reached (${videosUsed} / ${limits.videoDailyLimit} used today). An admin can raise or reset your limit in the Admin Panel.`
        );
        return;
      }
    }

    setStudioMode('video');
    setGeneratingKind('video');
    setError(null);
    setErrorRetryable(true);

    const effectiveDuration =
      videoEndFrameImage && rawDuration === '15s' ? '10s' : rawDuration;

    try {
      const tokenForRequest = videoTokenReady ? activeTokenCode || undefined : undefined;
      const extraHeaders = getRequestHeaders
        ? await getRequestHeaders(tokenForRequest)
        : {};
      const res = await fetch('/api/media/video', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...extraHeaders,
        },
        body: JSON.stringify({
          prompt: cleanPrompt,
          aspectRatio: targetAspect,
          duration: effectiveDuration,
          resolution: targetResolution,
          useSearchGrounding,
          mediaAccessToken: tokenForRequest,
          referenceImage: videoReferenceImage
            ? {
                data: videoReferenceImage.data,
                mimeType: videoReferenceImage.mimeType,
              }
            : undefined,
          endFrameImage: videoEndFrameImage
            ? {
                data: videoEndFrameImage.data,
                mimeType: videoEndFrameImage.mimeType,
              }
            : undefined,
          referenceVideo: referenceVideoFile
            ? {
                data: referenceVideoFile.data,
                mimeType: referenceVideoFile.mimeType,
              }
            : undefined,
          previousInteractionId: followUpVideoItem?.interactionId,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        videoUrl?: string;
        mimeType?: string;
        interactionId?: string;
        model?: string;
        aspectRatio?: string;
        duration?: string;
        resolution?: string;
        sources?: GroundedSource[];
        latencyMs?: number;
        tokenConsumed?: boolean;
        consumeType?: 'media_token' | 'abuse_wallet' | 'paid_wallet' | 'none';
        error?: string;
        code?: string;
      };

      if (!res.ok || !data.videoUrl) {
        if (
          data.code === 'USER_OFFLINE' ||
          data.code?.startsWith('MEDIA_TOKEN_')
        ) {
          setErrorRetryable(false);
          if (data.code?.startsWith('MEDIA_TOKEN_')) {
            setEditingTokenCode(true);
            setTimeout(() => tokenInputRef.current?.focus(), 40);
          }
        }
        throw new Error(data.error || 'Video generation failed.');
      }

      const item: GeneratedMediaItem = {
        id: createMediaId(),
        kind: 'video',
        prompt: cleanPrompt,
        url: data.videoUrl,
        mimeType: data.mimeType || 'video/mp4',
        model: data.model || 'gemini-omni-1.2-flash',
        aspectRatio: data.aspectRatio || targetAspect,
        duration: data.duration || effectiveDuration,
        resolution: data.resolution || targetResolution,
        interactionId: data.interactionId,
        sources:
          Array.isArray(data.sources) && data.sources.length > 0
            ? data.sources
            : undefined,
        latencyMs: data.latencyMs ?? 0,
        createdAt: Date.now(),
      };

      onAddItem(item);
      onConsumeVideoQuota?.();
      if (data.consumeType === 'media_token' || (!data.consumeType && data.tokenConsumed)) {
        void onTokenCreditConsumed?.('video');
      } else if (
        data.consumeType === 'abuse_wallet' ||
        data.consumeType === 'paid_wallet'
      ) {
        void onAbuseCreditConsumed?.();
      }
      setSelectedId(item.id);
      setFollowUpVideoItem(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate video.');
    } finally {
      setGeneratingKind(null);
    }
  };

  const handleRegenerateImage = (target?: GeneratedMediaItem) => {
    const ref = target?.kind === 'image' ? target : activeItem?.kind === 'image' ? activeItem : null;
    if (ref) {
      const nextStyle: ImageStyleOption = ref.style ?? imageStyle;
      const nextAspect = (PRIMARY_IMAGE_RATIOS.includes(ref.aspectRatio as MediaImageAspectRatio) ||
      HIGH_QUALITY_EXTRA_RATIOS.includes(ref.aspectRatio as MediaImageAspectRatio)
        ? ref.aspectRatio
        : imageAspect) as MediaImageAspectRatio;
      const nextQuality = ref.quality ?? imageQuality;
      setImagePrompt(ref.prompt);
      setImageStyle(nextStyle);
      setImageAspect(nextAspect);
      setImageQuality(nextQuality);
      void handleGenerateImage({
        prompt: ref.prompt,
        style: nextStyle,
        aspectRatio: nextAspect,
        quality: nextQuality,
      });
      return;
    }
    void handleGenerateImage();
  };

  const handleRegenerateVideo = (target?: GeneratedMediaItem) => {
    const ref = target?.kind === 'video' ? target : activeItem?.kind === 'video' ? activeItem : null;
    if (ref) {
      const nextAspect = (ref.aspectRatio === '9:16' ? '9:16' : '16:9') as MediaVideoAspectRatio;
      const nextDuration = (VIDEO_DURATIONS.includes(ref.duration as (typeof VIDEO_DURATIONS)[number])
        ? ref.duration
        : videoDuration) as (typeof VIDEO_DURATIONS)[number];
      const nextResolution = (VIDEO_RESOLUTIONS.includes(ref.resolution as MediaVideoResolution)
        ? ref.resolution
        : videoResolution) as MediaVideoResolution;
      setVideoPrompt(ref.prompt);
      setVideoAspect(nextAspect);
      setVideoDuration(nextDuration);
      setVideoResolution(nextResolution);
      void handleGenerateVideo({
        prompt: ref.prompt,
        aspectRatio: nextAspect,
        duration: nextDuration,
        resolution: nextResolution,
      });
      return;
    }
    void handleGenerateVideo();
  };

  const handleClearImageControls = () => {
    setImagePrompt('');
    setSourceImage(null);
    setError(null);
  };

  const handleClearVideoControls = () => {
    setVideoPrompt('');
    setVideoReferenceImage(null);
    setVideoEndFrameImage(null);
    setReferenceVideoFile(null);
    setFollowUpVideoItem(null);
    setError(null);
  };

  const handleAnimateImageAsVideo = (item: GeneratedMediaItem) => {
    if (item.kind !== 'image') return;
    const base64 = item.url.includes(',') ? item.url.split(',')[1] : item.url;
    setVideoReferenceImage({
      dataUrl: item.url,
      data: base64,
      mimeType: item.mimeType || 'image/png',
      name: 'Generated frame',
    });
    setFollowUpVideoItem(null);
    setReferenceVideoFile(null);
    setVideoPrompt(
      `Subtle cinematic camera motion bringing this scene to life: ${item.prompt}`
    );
    setStudioMode('video');
    setError(null);
    setPreviewModalItem(null);
  };

  const handleLoadImageForEditing = (item: GeneratedMediaItem) => {
    if (item.kind !== 'image') return;
    const base64 = item.url.includes(',') ? item.url.split(',')[1] : item.url;
    setSourceImage({
      dataUrl: item.url,
      data: base64,
      mimeType: item.mimeType || 'image/png',
      name: 'Generated image',
    });
    setImagePrompt('');
    setStudioMode('image');
    setError(null);
    setPreviewModalItem(null);
  };

  const handleExtendOrEditVideo = (item: GeneratedMediaItem) => {
    if (item.kind !== 'video' || !item.interactionId) return;
    setFollowUpVideoItem(item);
    setVideoReferenceImage(null);
    setVideoEndFrameImage(null);
    setReferenceVideoFile(null);
    setVideoPrompt('Extend this scene smoothly as the camera pulls back slightly.');
    setStudioMode('video');
    setError(null);
    setPreviewModalItem(null);
  };

  const handleDownloadItem = (item: GeneratedMediaItem) => {
    const ext =
      item.kind === 'video' ? 'mp4' : item.mimeType.includes('jpeg') ? 'jpg' : 'png';
    const filename = `spark-${item.kind}-${item.createdAt}.${ext}`;
    const downloadHref = item.url.startsWith('https://')
      ? `/api/media/proxy?url=${encodeURIComponent(item.url)}&name=${encodeURIComponent(filename)}`
      : item.url;
    const a = document.createElement('a');
    a.href = downloadHref;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const progressInfo = generatingKind
    ? getGenerationProgress(generatingKind, generationElapsedMs)
    : null;

  const canRegenerateImage =
    !isGenerating &&
    (imagePrompt.trim().length >= 2 || activeItem?.kind === 'image');
  const canRegenerateVideo =
    !isGenerating &&
    (videoPrompt.trim().length >= 2 || activeItem?.kind === 'video');

  return (
    <main className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6 sm:py-6">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Studio Header & Mode Switch */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div>
            <h1 className="font-display text-lg font-semibold tracking-tight text-slate-900 sm:text-xl dark:text-slate-100">
              AI Photo &amp; Video Studio
            </h1>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Generate styled AI photography, animate images into video, and save results directly to your gallery.
            </p>
            {limits && (
              <div className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                {limits.unlimited
                  ? 'Daily Quota: Unlimited'
                  : `Daily Quota · Photos: ${dailyUsage?.photosUsed ?? 0}/${limits.photoDailyLimit === -1 ? '∞' : limits.photoDailyLimit} · Videos: ${dailyUsage?.videosUsed ?? 0}/${limits.videoDailyLimit === -1 ? '∞' : limits.videoDailyLimit}`}
              </div>
            )}
          </div>

          <div
            role="tablist"
            aria-label="Media studio mode"
            className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-900"
          >
            <button
              type="button"
              role="tab"
              aria-selected={studioMode === 'image'}
              onClick={() => {
                setStudioMode('image');
                setError(null);
              }}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                studioMode === 'image'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              <ImageIcon className="h-3.5 w-3.5 shrink-0" />
              <span>AI Photo</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={studioMode === 'video'}
              onClick={() => {
                setStudioMode('video');
                setError(null);
              }}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                studioMode === 'video'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              <Film className="h-3.5 w-3.5 shrink-0" />
              <span>AI Video</span>
            </button>
          </div>
        </div>

        {/* Admin Abuse Active Banner / 2 Base Points */}
        {adminAbuseActive && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-400/40 bg-gradient-to-r from-[#1d4ed8] via-[#4338ca] to-[#7e22ce] px-4 py-3 text-xs text-white">
            <div className="flex min-w-0 items-start gap-2.5">
              <Zap className="mt-0.5 h-4 w-4 shrink-0 text-indigo-100" />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 font-semibold text-white">
                  <span>Admin Abuse Active — Unlimited AI Photos Live!</span>
                  <span className="rounded bg-white/20 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    +{Math.max(1, Math.round(2 * Math.max(0.1, activeMultiplier))).toLocaleString()} PTS
                    {activeMultiplier !== 1 ? ` (${activeMultiplier}x)` : ''}
                  </span>
                </div>
                <p className="mt-0.5 text-indigo-100">
                  {adminAbuseNote
                    ? adminAbuseNote
                    : 'Unlimited AI photos right now · Every Admin Abuse awards 2 base pts (1,000 pts = 1 token).'}
                  {adminAbuseUntilMs > 0
                    ? ` Ends ${new Date(adminAbuseUntilMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`
                    : ''}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {abuseCanClaim && onClaimAbuseTokens ? (
                <button
                  type="button"
                  disabled={claimingAbuse}
                  onClick={async () => {
                    setClaimingAbuse(true);
                    try {
                      await onClaimAbuseTokens();
                    } finally {
                      setClaimingAbuse(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-indigo-950 hover:bg-indigo-50 disabled:opacity-50 whitespace-nowrap"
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
              ) : (
                <span className="rounded-lg border border-white/25 bg-white/15 px-2.5 py-1 font-mono text-[11px] font-semibold text-white tabular-nums">
                  {abuseWalletTokens.toLocaleString()} Tokens · {abuseWalletPoints.toLocaleString()} Pts
                </span>
              )}
              {onOpenBalanceSettings && (
                <button
                  type="button"
                  onClick={onOpenBalanceSettings}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/30 bg-white/15 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-white/25 whitespace-nowrap"
                >
                  <Wallet className="h-3.5 w-3.5" />
                  <span>My Balance</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Owner-Issued AI Media Access Token Bar / Ask-Code Gate */}
        {isOwnerAdmin ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-xs dark:border-emerald-900/50 dark:bg-emerald-950/30">
            <div className="flex items-center gap-2 font-medium text-emerald-900 dark:text-emerald-200">
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>Quora (Real Owner) · Free Unlimited Spark Access enabled with zero token cost.</span>
            </div>
          </div>
        ) : currentModeUnlocked && !(activeToken && currentModeTokenReady && !editingTokenCode) && !editingTokenCode ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-xs dark:border-emerald-900/50 dark:bg-emerald-950/30">
            <div className="flex items-center gap-2 font-medium text-emerald-900 dark:text-emerald-200">
              <Zap className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>
                {studioMode === 'image' && adminAbuseActive
                  ? `Unlimited AI Photos active during Admin Abuse · ${abuseWalletTokens.toLocaleString()} Tokens & ${abuseWalletPoints.toLocaleString()} Pts.`
                  : `${abuseWalletTokens.toLocaleString()} Token${abuseWalletTokens === 1 ? '' : 's'} & ${abuseWalletPoints.toLocaleString()} Pts ready for AI Photo & Video generation.`}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {onOpenBalanceSettings && (
                <button
                  type="button"
                  onClick={onOpenBalanceSettings}
                  className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-50 dark:border-blue-800 dark:bg-slate-900 dark:text-blue-300 whitespace-nowrap"
                >
                  <Wallet className="h-3 w-3" />
                  <span>Buy Tokens / Balance</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setEditingTokenCode(true);
                  setTimeout(() => tokenInputRef.current?.focus(), 30);
                }}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 whitespace-nowrap"
              >
                Use Owner Token Code
              </button>
            </div>
          </div>
        ) : activeToken && currentModeTokenReady && !editingTokenCode ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 dark:border-emerald-900/50 dark:bg-emerald-950/30">
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                <KeyRound className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>{activeToken.label}</span>
                <span className="rounded bg-white px-2 py-0.5 font-mono text-[11px] font-medium text-slate-700 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-200 dark:ring-slate-700">
                  {activeToken.id}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                <span>
                  Photos:{' '}
                  {activeToken.photoAllowance === -1
                    ? 'Unlimited'
                    : `${Math.max(0, activeToken.photoAllowance - activeToken.photosUsed)} left (${activeToken.photosUsed}/${activeToken.photoAllowance})`}
                </span>
                <span>·</span>
                <span>
                  Videos:{' '}
                  {activeToken.videoAllowance === -1
                    ? 'Unlimited'
                    : `${Math.max(0, activeToken.videoAllowance - activeToken.videosUsed)} left (${activeToken.videosUsed}/${activeToken.videoAllowance})`}
                </span>
                {activeToken.expiresAtMs > 0 && (
                  <>
                    <span>·</span>
                    <span>
                      Expires {new Date(activeToken.expiresAtMs).toLocaleDateString()}
                    </span>
                  </>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setTokenInput(activeToken.id);
                  setTokenError(null);
                  setEditingTokenCode(true);
                  setTimeout(() => tokenInputRef.current?.focus(), 30);
                }}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                Change Code
              </button>
              {onClearToken && (
                <button
                  type="button"
                  onClick={() => {
                    onClearToken();
                    setTokenInput('');
                    setTokenError(null);
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-red-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-red-400 whitespace-nowrap"
                >
                  Lock
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <form
              onSubmit={(e) => void handleSubmitStudioToken(e)}
              className="space-y-2.5 rounded-xl border border-amber-200 bg-amber-50/70 p-4 dark:border-amber-900/50 dark:bg-amber-950/30"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  <div>
                    <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Owner Access Token Required for AI Image &amp; Video Generation
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                      {tokenLockReason ||
                        'Enter an Owner-issued access code from the workspace owner to unlock AI photo and video generation.'}
                    </p>
                  </div>
                </div>
                {editingTokenCode && activeToken && currentModeTokenReady && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingTokenCode(false);
                      setTokenError(null);
                    }}
                    className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                  >
                    Cancel
                  </button>
                )}
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                <div className="relative flex-1">
                  <KeyRound className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    ref={tokenInputRef}
                    type="text"
                    value={tokenInput}
                    onChange={(e) => {
                      setTokenInput(e.target.value.toUpperCase());
                      if (tokenError) setTokenError(null);
                    }}
                    placeholder="Enter Owner token code (e.g. SPK-XXXX-XXXX)"
                    autoComplete="off"
                    spellCheck={false}
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white pr-3 pl-9 font-mono text-xs uppercase tracking-wider text-slate-900 placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
                <button
                  type="submit"
                  disabled={!onUnlockToken || tokenSubmitting || tokenInput.trim().length < 4}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {tokenSubmitting ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Verifying...</span>
                    </>
                  ) : (
                    <>
                      <KeyRound className="h-3.5 w-3.5" />
                      <span>Unlock Studio</span>
                    </>
                  )}
                </button>
                {onOpenBalanceSettings && (
                  <button
                    type="button"
                    onClick={onOpenBalanceSettings}
                    className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    <Wallet className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                    <span>Buy / Guess Codes</span>
                  </button>
                )}
              </div>

              {tokenError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300"
                >
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{tokenError}</span>
                </div>
              )}
            </form>

            {onRedeemCodeGuess && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/90 px-4 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200">
                  <Sparkles className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                  <span>Guess Secret Redeem Code:</span>
                </div>
                <input
                  type="text"
                  value={redeemGuessInput}
                  onChange={(e) => {
                    setRedeemGuessInput(e.target.value.toUpperCase());
                    if (redeemGuessError) setRedeemGuessError(null);
                    if (redeemGuessSuccess) setRedeemGuessSuccess(null);
                  }}
                  placeholder="Type your guess (e.g. SPARK-LUCKY)"
                  className="h-8 min-w-[180px] flex-1 rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs uppercase text-slate-900 placeholder:normal-case placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
                <button
                  type="button"
                  disabled={redeemGuessBusy || redeemGuessInput.trim().length < 3}
                  onClick={async () => {
                    if (!onRedeemCodeGuess || redeemGuessBusy) return;
                    setRedeemGuessBusy(true);
                    setRedeemGuessError(null);
                    setRedeemGuessSuccess(null);
                    try {
                      const reward = await onRedeemCodeGuess(redeemGuessInput);
                      setRedeemGuessInput('');
                      setRedeemGuessSuccess(
                        `Unlocked "${reward.label}": +${reward.tokenReward} Tokens & +${reward.pointsReward.toLocaleString()} Pts!`
                      );
                    } catch (err) {
                      setRedeemGuessError(
                        err instanceof Error ? err.message : 'Not quite right — try another guess!'
                      );
                    } finally {
                      setRedeemGuessBusy(false);
                    }
                  }}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-45 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white whitespace-nowrap"
                >
                  {redeemGuessBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                  <span>Claim Code</span>
                </button>
                {onOpenBalanceSettings && (
                  <button
                    type="button"
                    onClick={onOpenBalanceSettings}
                    className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400 whitespace-nowrap"
                  >
                    See Puzzle Hints
                  </button>
                )}
                {redeemGuessError && (
                  <div className="w-full text-[11px] font-medium text-red-600 dark:text-red-400">
                    {redeemGuessError}
                  </div>
                )}
                {redeemGuessSuccess && (
                  <div className="w-full text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                    {redeemGuessSuccess}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Main Two-Column Studio Workspace */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Generation Controls */}
          <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
            {studioMode === 'image' ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Photo Prompt
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {IMAGE_PRESETS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setImagePrompt(preset.prompt);
                          setImageStyle(preset.style);
                        }}
                        className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 transition-colors hover:border-slate-300 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:text-white whitespace-nowrap shrink-0"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                <textarea
                  rows={4}
                  value={imagePrompt}
                  onChange={(e) => setImagePrompt(e.target.value)}
                  placeholder={
                    sourceImage
                      ? 'Describe how to edit or transform the uploaded photo...'
                      : 'Describe the subject, lighting, camera angle, and visual details...'
                  }
                  className="w-full resize-none rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:bg-slate-900"
                />

                {/* Style Selector */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      Image Style
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {imageStyle === 'Auto' ? 'Model decides' : imageStyle}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                    {IMAGE_STYLES.map((styleOpt) => (
                      <button
                        key={styleOpt}
                        type="button"
                        onClick={() => setImageStyle(styleOpt)}
                        className={`min-h-9 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                          imageStyle === styleOpt
                            ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                        }`}
                      >
                        {styleOpt}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Aspect Ratio */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      Aspect Ratio
                    </span>
                    {imageQuality === 'high' && (
                      <span className="text-[11px] text-slate-400">
                        Includes portrait &amp; wide banners
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {PRIMARY_IMAGE_RATIOS.map((ratio) => (
                      <button
                        key={ratio}
                        type="button"
                        onClick={() => setImageAspect(ratio)}
                        className={`min-h-9 rounded-md py-1.5 font-mono text-xs font-medium transition-colors ${
                          imageAspect === ratio
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                        }`}
                      >
                        {ratio}
                      </button>
                    ))}
                  </div>

                  {imageQuality === 'high' && (
                    <div className="mt-1.5 grid grid-cols-5 gap-1.5">
                      {HIGH_QUALITY_EXTRA_RATIOS.map((ratio) => (
                        <button
                          key={ratio}
                          type="button"
                          onClick={() => setImageAspect(ratio)}
                          className={`min-h-8 rounded-md py-1 font-mono text-xs font-medium transition-colors ${
                            imageAspect === ratio
                              ? 'bg-blue-600 text-white'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                          }`}
                        >
                          {ratio}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Reference / Edit Upload */}
                <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      Reference / Edit Photo (Optional)
                    </span>
                    <input
                      ref={imageUploadRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleImageFileSelect(file);
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => imageUploadRef.current?.click()}
                      className="inline-flex min-h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                    >
                      <Upload className="h-3 w-3" />
                      <span>Upload Photo</span>
                    </button>
                  </div>

                  {sourceImage && (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2 dark:border-slate-800 dark:bg-slate-950">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <img
                          src={sourceImage.dataUrl}
                          alt={sourceImage.name}
                          referrerPolicy="no-referrer"
                          className="h-10 w-10 shrink-0 rounded object-cover"
                        />
                        <span className="truncate text-xs font-medium text-slate-700 dark:text-slate-200">
                          {sourceImage.name}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSourceImage(null)}
                        aria-label="Remove reference photo"
                        className="rounded p-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Model Quality & Resolution */}
                <div className="space-y-3 border-t border-slate-200 pt-3 dark:border-slate-800">
                  <div>
                    <div className="mb-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                      Model Quality
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleSelectImageQuality('fast')}
                        className={`rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                          imageQuality === 'fast'
                            ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800'
                        }`}
                      >
                        <div className="font-medium">Fast Draft</div>
                        <div className="text-[11px] opacity-75">Flash Lite Image</div>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSelectImageQuality('high')}
                        className={`rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                          imageQuality === 'high'
                            ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800'
                        }`}
                      >
                        <div className="font-medium">High Quality</div>
                        <div className="text-[11px] opacity-75">Nano Banana 3</div>
                      </button>
                    </div>
                  </div>

                  {imageQuality === 'high' && (
                    <div>
                      <div className="mb-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                        Output Resolution
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {IMAGE_SIZES.map((size) => (
                          <button
                            key={size}
                            type="button"
                            onClick={() => setImageSize(size)}
                            className={`min-h-8 rounded-md py-1.5 font-mono text-xs font-medium transition-colors ${
                              imageSize === size
                                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                                : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                            }`}
                          >
                            {size}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-950">
                    <span className="inline-flex items-center gap-2 font-medium text-slate-700 dark:text-slate-300">
                      <Globe className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                      <span>Ground with Google Search</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={useSearchGrounding}
                      onChange={(e) => setUseSearchGrounding(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                  </label>
                </div>

                {/* Primary Photo Actions: Generate, Regenerate, Clear */}
                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleGenerateImage()}
                    disabled={isGenerating || imagePrompt.trim().length < 2}
                    className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {generatingKind === 'image' ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Sparkles className="h-4 w-4" />
                    )}
                    <span>
                      {generatingKind === 'image'
                        ? 'Generating AI Photo...'
                        : sourceImage
                          ? 'Edit Photo'
                          : 'Generate'}
                    </span>
                  </button>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleRegenerateImage()}
                      disabled={!canRegenerateImage}
                      className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Regenerate</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleClearImageControls}
                      disabled={isGenerating || (!imagePrompt && !sourceImage && !error)}
                      className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      <Eraser className="h-3.5 w-3.5" />
                      <span>Clear</span>
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Video Prompt
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {VIDEO_PRESETS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => setVideoPrompt(preset.prompt)}
                        className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 transition-colors hover:border-slate-300 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:text-white whitespace-nowrap shrink-0"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                {followUpVideoItem && (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800 dark:border-blue-900/60 dark:bg-blue-950/35 dark:text-blue-200">
                    <span className="truncate font-medium">
                      Continuing / editing previous video clip
                    </span>
                    <button
                      type="button"
                      onClick={() => setFollowUpVideoItem(null)}
                      className="rounded p-0.5 hover:bg-blue-100 dark:hover:bg-blue-900/40"
                      aria-label="Clear follow-up video link"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                <textarea
                  rows={4}
                  value={videoPrompt}
                  onChange={(e) => setVideoPrompt(e.target.value)}
                  placeholder={
                    followUpVideoItem
                      ? 'Describe how to continue or restyle the previous video...'
                      : referenceVideoFile
                        ? 'Describe how to transform or edit the uploaded video...'
                        : videoReferenceImage
                          ? 'Describe the motion and camera movement from this starting image...'
                          : 'Describe the scene, subject motion, lighting, and camera movement...'
                  }
                  className="w-full resize-none rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:bg-slate-900"
                />

                {/* Image-to-Video & Keyframes */}
                {!followUpVideoItem && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        Image-to-Video &amp; Keyframes (Optional)
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <input
                          ref={videoStartUploadRef}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) void handleVideoStartSelect(file);
                            e.target.value = '';
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => videoStartUploadRef.current?.click()}
                          className="flex min-h-9 w-full items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                        >
                          <Upload className="h-3 w-3 shrink-0" />
                          <span>Start Frame</span>
                        </button>
                      </div>

                      <div>
                        <input
                          ref={videoEndUploadRef}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) void handleVideoEndSelect(file);
                            e.target.value = '';
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => videoEndUploadRef.current?.click()}
                          className="flex min-h-9 w-full items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                        >
                          <Upload className="h-3 w-3 shrink-0" />
                          <span>End Frame</span>
                        </button>
                      </div>

                      <div>
                        <input
                          ref={videoClipUploadRef}
                          type="file"
                          accept="video/mp4,video/webm,video/*"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) void handleReferenceVideoSelect(file);
                            e.target.value = '';
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => videoClipUploadRef.current?.click()}
                          className="flex min-h-9 w-full items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                        >
                          <Film className="h-3 w-3 shrink-0" />
                          <span>Ref Video</span>
                        </button>
                      </div>
                    </div>

                    {videoReferenceImage && (
                      <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2 dark:border-slate-800 dark:bg-slate-950">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <img
                            src={videoReferenceImage.dataUrl}
                            alt={videoReferenceImage.name}
                            referrerPolicy="no-referrer"
                            className="h-9 w-9 shrink-0 rounded object-cover"
                          />
                          <div className="min-w-0">
                            <div className="text-[10px] font-medium text-slate-400">
                              Start Frame (Image-to-Video)
                            </div>
                            <div className="truncate text-xs font-medium text-slate-700 dark:text-slate-200">
                              {videoReferenceImage.name}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setVideoReferenceImage(null)}
                          aria-label="Remove starting frame"
                          className="rounded p-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}

                    {videoEndFrameImage && (
                      <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2 dark:border-slate-800 dark:bg-slate-950">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <img
                            src={videoEndFrameImage.dataUrl}
                            alt={videoEndFrameImage.name}
                            referrerPolicy="no-referrer"
                            className="h-9 w-9 shrink-0 rounded object-cover"
                          />
                          <div className="min-w-0">
                            <div className="text-[10px] font-medium text-slate-400">
                              End Frame (2-frame interpolation, max 10s)
                            </div>
                            <div className="truncate text-xs font-medium text-slate-700 dark:text-slate-200">
                              {videoEndFrameImage.name}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setVideoEndFrameImage(null)}
                          aria-label="Remove ending frame"
                          className="rounded p-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}

                    {referenceVideoFile && (
                      <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2 dark:border-slate-800 dark:bg-slate-950">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            <Film className="h-4 w-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-[10px] font-medium text-slate-400">
                              Reference Video (Video-to-Video)
                            </div>
                            <div className="truncate text-xs font-medium text-slate-700 dark:text-slate-200">
                              {referenceVideoFile.name}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setReferenceVideoFile(null)}
                          aria-label="Remove reference video"
                          className="rounded p-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <div className="space-y-3 border-t border-slate-200 pt-3 dark:border-slate-800">
                  <div>
                    <div className="mb-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                      Aspect Ratio
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {VIDEO_ASPECT_RATIOS.map((ratio) => (
                        <button
                          key={ratio}
                          type="button"
                          onClick={() => setVideoAspect(ratio)}
                          className={`min-h-9 rounded-md py-1.5 font-mono text-xs font-medium transition-colors ${
                            videoAspect === ratio
                              ? 'bg-blue-600 text-white'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                          }`}
                        >
                          {ratio === '16:9' ? '16:9 Landscape' : '9:16 Portrait'}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="mb-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                      Resolution
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {VIDEO_RESOLUTIONS.map((resOpt) => (
                        <button
                          key={resOpt}
                          type="button"
                          onClick={() => setVideoResolution(resOpt)}
                          className={`min-h-9 rounded-md py-1.5 font-mono text-xs font-medium transition-colors ${
                            videoResolution === resOpt
                              ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                          }`}
                        >
                          {resOpt}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        Duration
                      </span>
                      {videoEndFrameImage && (
                        <span className="text-[11px] text-slate-400">
                          3s–10s with end frame
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-5 gap-1.5">
                      {VIDEO_DURATIONS.map((dur) => {
                        const disabled = Boolean(videoEndFrameImage && dur === '15s');
                        return (
                          <button
                            key={dur}
                            type="button"
                            disabled={disabled}
                            onClick={() => setVideoDuration(dur)}
                            className={`min-h-9 rounded-md py-1.5 font-mono text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                              videoDuration === dur
                                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                                : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                            }`}
                          >
                            {dur}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-950">
                    <span className="inline-flex items-center gap-2 font-medium text-slate-700 dark:text-slate-300">
                      <Globe className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                      <span>Ground with Google Search</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={useSearchGrounding}
                      onChange={(e) => setUseSearchGrounding(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                  </label>
                </div>

                {/* Primary Video Actions: Generate Video, Regenerate, Clear */}
                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleGenerateVideo()}
                    disabled={isGenerating || videoPrompt.trim().length < 2}
                    className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {generatingKind === 'video' ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Play className="h-4 w-4" />
                    )}
                    <span>
                      {generatingKind === 'video'
                        ? `Generating Video (${(generationElapsedMs / 1000).toFixed(1)}s)...`
                        : followUpVideoItem
                          ? 'Extend / Edit Video'
                          : referenceVideoFile
                            ? 'Transform Video'
                            : videoReferenceImage
                              ? `Generate Video from Image (${videoEndFrameImage && videoDuration === '15s' ? '10s' : videoDuration})`
                              : `Generate Video (${videoDuration})`}
                    </span>
                  </button>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleRegenerateVideo()}
                      disabled={!canRegenerateVideo}
                      className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Regenerate</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleClearVideoControls}
                      disabled={
                        isGenerating ||
                        (!videoPrompt &&
                          !videoReferenceImage &&
                          !videoEndFrameImage &&
                          !referenceVideoFile &&
                          !followUpVideoItem &&
                          !error)
                      }
                      className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      <Eraser className="h-3.5 w-3.5" />
                      <span>Clear</span>
                    </button>
                  </div>
                </div>
              </>
            )}

            {error && (
              <div
                role="alert"
                className="space-y-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs leading-relaxed text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span className="flex-1">{error}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setErrorRetryable(true);
                    }}
                    aria-label="Dismiss error"
                    className="rounded p-0.5 hover:bg-red-100 dark:hover:bg-red-900/50"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                {errorRetryable && (
                  <div className="flex items-center gap-2 pl-6">
                    <button
                      type="button"
                      onClick={() =>
                        studioMode === 'image'
                          ? void handleGenerateImage()
                          : void handleGenerateVideo()
                      }
                      className="inline-flex items-center gap-1 rounded border border-red-300 bg-white px-2.5 py-1 text-[11px] font-medium text-red-700 hover:bg-red-50 dark:border-red-800 dark:bg-red-950 dark:text-red-200"
                    >
                      <RefreshCw className="h-3 w-3" />
                      <span>Retry</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Right Output Stage & Active Preview */}
          <section className="space-y-4 lg:col-span-7">
            <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
              {isGenerating && progressInfo ? (
                <div className="flex min-h-[360px] flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 px-6 py-10 dark:border-slate-800 dark:bg-slate-950">
                  <div className="w-full max-w-md space-y-5">
                    <div className="flex items-center justify-between gap-3">
                      <ThinkingAnimation
                        stage={progressInfo.stepIndex === 0 ? 'working' : 'generating'}
                        labelOverride={
                          progressInfo.stepIndex === 0
                            ? 'Working'
                            : generatingKind === 'video'
                              ? 'Generating AI Video'
                              : 'Generating AI Photo'
                        }
                      />
                      <span className="font-mono text-xs font-medium tabular-nums text-slate-500 dark:text-slate-400">
                        {(generationElapsedMs / 1000).toFixed(1)}s
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                        <div
                          className="h-full rounded-full bg-blue-600 transition-all duration-300"
                          style={{ width: `${Math.round(progressInfo.percent)}%` }}
                        />
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        {progressInfo.statusText}
                      </p>
                    </div>

                    <ul className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                      {progressInfo.steps.map((stepLabel, idx) => {
                        const completed = idx < progressInfo.stepIndex;
                        const current = idx === progressInfo.stepIndex;
                        return (
                          <li
                            key={stepLabel}
                            className={`flex items-center gap-2.5 text-xs ${
                              completed
                                ? 'text-slate-700 dark:text-slate-300'
                                : current
                                  ? 'font-medium text-blue-600 dark:text-blue-400'
                                  : 'text-slate-400 dark:text-slate-600'
                            }`}
                          >
                            {completed ? (
                              <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                            ) : current ? (
                              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                            ) : (
                              <span className="h-3.5 w-3.5 shrink-0 rounded-full border border-current opacity-40" />
                            )}
                            <span>{stepLabel}</span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </div>
              ) : activeItem ? (
                <div className="space-y-4">
                  <div className="group relative overflow-hidden rounded-lg border border-slate-200 bg-slate-950 dark:border-slate-800">
                    {activeItem.kind === 'video' ? (
                      <video
                        key={activeItem.id}
                        src={activeItem.url}
                        controls
                        playsInline
                        loop
                        className="max-h-[460px] w-full bg-black object-contain"
                      />
                    ) : (
                      <img
                        src={activeItem.url}
                        alt={activeItem.prompt}
                        referrerPolicy="no-referrer"
                        onClick={() => setPreviewModalItem(activeItem)}
                        className="max-h-[460px] w-full cursor-zoom-in object-contain"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => setPreviewModalItem(activeItem)}
                      aria-label="Open full preview"
                      className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 rounded-md bg-slate-950/75 px-2.5 py-1.5 text-[11px] font-medium text-white backdrop-blur-xs transition-colors hover:bg-slate-900"
                    >
                      <Maximize2 className="h-3 w-3" />
                      <span>Preview</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <div className="flex flex-wrap items-center gap-1.5 font-mono tabular-nums">
                      <span className="font-sans font-semibold text-slate-900 dark:text-slate-100">
                        {activeItem.kind === 'video' ? 'Generated Video' : 'Generated Photo'}
                      </span>
                      {activeItem.style && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-sans">{activeItem.style}</span>
                        </>
                      )}
                      {activeItem.duration && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{activeItem.duration}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>{activeItem.aspectRatio}</span>
                      {activeItem.resolution && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{activeItem.resolution}</span>
                        </>
                      )}
                      {activeItem.latencyMs > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{(activeItem.latencyMs / 1000).toFixed(1)}s</span>
                        </>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPreviewModalItem(activeItem)}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Preview</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          activeItem.kind === 'video'
                            ? handleRegenerateVideo(activeItem)
                            : handleRegenerateImage(activeItem)
                        }
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>Regenerate</span>
                      </button>

                      {activeItem.kind === 'image' && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleLoadImageForEditing(activeItem)}
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                          >
                            <Wand2 className="h-3.5 w-3.5" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAnimateImageAsVideo(activeItem)}
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                          >
                            <Film className="h-3.5 w-3.5" />
                            <span>Animate</span>
                          </button>
                          {onSendImageToChat && (
                            <button
                              type="button"
                              onClick={() => onSendImageToChat(activeItem)}
                              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                            >
                              <MessageSquarePlus className="h-3.5 w-3.5" />
                              <span>Chat</span>
                            </button>
                          )}
                        </>
                      )}

                      {activeItem.kind === 'video' && activeItem.interactionId && (
                        <button
                          type="button"
                          onClick={() => handleExtendOrEditVideo(activeItem)}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                        >
                          <Wand2 className="h-3.5 w-3.5" />
                          <span>Extend</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleDownloadItem(activeItem)}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white whitespace-nowrap shrink-0"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Download</span>
                      </button>
                    </div>
                  </div>

                  <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-700 dark:bg-slate-950 dark:text-slate-300">
                    {activeItem.prompt}
                  </p>
                  {activeItem.note && (
                    <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                      {activeItem.note}
                    </p>
                  )}
                  {activeItem.sources && activeItem.sources.length > 0 && (
                    <div className="pt-1">
                      <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                        <Globe className="h-3.5 w-3.5" />
                        <span>Grounded Sources</span>
                      </div>
                      <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        {activeItem.sources.map((src, sIdx) => (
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
                  )}
                </div>
              ) : (
                <div className="flex min-h-[360px] flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-slate-200 bg-slate-50 px-6 py-12 text-center dark:border-slate-800 dark:bg-slate-950">
                  <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                    {studioMode === 'video' ? (
                      <Film className="h-5 w-5" />
                    ) : (
                      <ImageIcon className="h-5 w-5" />
                    )}
                  </div>
                  <p className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {studioMode === 'video'
                      ? 'Ready to generate AI video'
                      : 'Ready to generate AI photos'}
                  </p>
                  <p className="max-w-sm text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    {studioMode === 'video'
                      ? 'Enter a scene description, upload start and end frames for image-to-video, or choose duration and resolution.'
                      : 'Choose a style and aspect ratio, describe your scene, and generate a photo — or animate any creation into video.'}
                  </p>
                </div>
              )}
            </div>

            {/* Persistent Gallery */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    AI Gallery
                  </h2>
                  <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                    {items.length}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-md border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-slate-950">
                    <button
                      type="button"
                      onClick={() => setGalleryFilter('all')}
                      className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                        galleryFilter === 'all'
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                      }`}
                    >
                      All ({items.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setGalleryFilter('image')}
                      className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                        galleryFilter === 'image'
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                      }`}
                    >
                      Photos ({photoCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setGalleryFilter('video')}
                      className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                        galleryFilter === 'video'
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                      }`}
                    >
                      Videos ({videoCount})
                    </button>
                  </div>

                  {onClearGallery && items.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        onClearGallery();
                        setSelectedId(null);
                        setPreviewModalItem(null);
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 hover:text-red-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:text-red-400 whitespace-nowrap shrink-0"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>Clear Gallery</span>
                    </button>
                  )}
                </div>
              </div>

              {filteredGalleryItems.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                  {items.length === 0
                    ? 'Your generated photos and videos will appear here automatically and remain saved.'
                    : `No ${galleryFilter === 'image' ? 'photos' : 'videos'} saved yet.`}
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {filteredGalleryItems.map((item) => {
                    const isSelected = activeItem?.id === item.id;
                    return (
                      <div
                        key={item.id}
                        className={`flex flex-col overflow-hidden rounded-lg border bg-slate-50 transition-colors dark:bg-slate-950 ${
                          isSelected
                            ? 'border-blue-600 ring-2 ring-blue-600/20'
                            : 'border-slate-200 hover:border-slate-400 dark:border-slate-800 dark:hover:border-slate-600'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedId(item.id);
                          }}
                          className="group relative aspect-video w-full overflow-hidden bg-slate-950 text-left"
                        >
                          {item.kind === 'video' ? (
                            <>
                              <video
                                src={item.url}
                                muted
                                playsInline
                                className="h-full w-full object-cover"
                              />
                              <span className="absolute inset-0 flex items-center justify-center bg-black/25 opacity-90 transition-opacity group-hover:bg-black/40">
                                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-slate-900 shadow-sm">
                                  <Play className="ml-0.5 h-4 w-4" />
                                </span>
                              </span>
                            </>
                          ) : (
                            <img
                              src={item.url}
                              alt={item.prompt}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                            />
                          )}
                        </button>

                        <div className="flex flex-1 flex-col justify-between gap-2 p-2.5">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-1 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                              <span className="font-sans font-semibold text-slate-700 dark:text-slate-300">
                                {item.kind === 'video' ? 'Video' : 'Photo'}
                              </span>
                              {item.style && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-sans">{item.style}</span>
                                </>
                              )}
                              {item.duration && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{item.duration}</span>
                                </>
                              )}
                              <span aria-hidden="true">·</span>
                              <span>{item.aspectRatio}</span>
                            </div>
                            <p className="line-clamp-2 text-xs leading-snug text-slate-700 dark:text-slate-300">
                              {item.prompt}
                            </p>
                          </div>

                          <div className="flex items-center justify-between gap-1 border-t border-slate-200/80 pt-2 dark:border-slate-800">
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedId(item.id);
                                  setPreviewModalItem(item);
                                }}
                                title="Preview"
                                className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800"
                              >
                                <Eye className="h-3 w-3" />
                                <span>Preview</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  item.kind === 'video'
                                    ? handleRegenerateVideo(item)
                                    : handleRegenerateImage(item)
                                }
                                disabled={isGenerating}
                                title="Regenerate"
                                className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-200/70 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800"
                              >
                                <RefreshCw className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDownloadItem(item)}
                                title="Download"
                                className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800"
                              >
                                <Download className="h-3 w-3" />
                              </button>
                            </div>

                            {onRemoveItem && (
                              <button
                                type="button"
                                onClick={() => {
                                  onRemoveItem(item.id);
                                  if (previewModalItem?.id === item.id) {
                                    setPreviewModalItem(null);
                                  }
                                }}
                                title="Remove from gallery"
                                aria-label="Remove item from gallery"
                                className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </div>
      </div>

      {/* Fullscreen Preview Lightbox Modal */}
      {previewModalItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Media Preview"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-xs"
          onClick={() => setPreviewModalItem(null)}
        >
          <div
            className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {previewModalItem.kind === 'video' ? 'Video Preview' : 'Photo Preview'}
                </span>
                {previewModalItem.style && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{previewModalItem.style}</span>
                  </>
                )}
                {previewModalItem.duration && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{previewModalItem.duration}</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span className="font-mono">{previewModalItem.aspectRatio}</span>
              </div>

              <button
                type="button"
                onClick={() => setPreviewModalItem(null)}
                aria-label="Close preview"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-slate-950 p-3">
              {previewModalItem.kind === 'video' ? (
                <video
                  key={previewModalItem.id}
                  src={previewModalItem.url}
                  controls
                  autoPlay
                  playsInline
                  loop
                  className="max-h-[68vh] w-full rounded bg-black object-contain"
                />
              ) : (
                <img
                  src={previewModalItem.url}
                  alt={previewModalItem.prompt}
                  referrerPolicy="no-referrer"
                  className="max-h-[68vh] w-auto max-w-full rounded object-contain"
                />
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 dark:border-slate-800">
              <p className="min-w-0 flex-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {previewModalItem.prompt}
              </p>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const target = previewModalItem;
                    setPreviewModalItem(null);
                    if (target.kind === 'video') {
                      handleRegenerateVideo(target);
                    } else {
                      handleRegenerateImage(target);
                    }
                  }}
                  disabled={isGenerating}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Regenerate</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadItem(previewModalItem)}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
