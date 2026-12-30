export type WorkspaceMode = 'assistant' | 'research' | 'analysis' | 'draft';

export type ReasoningDepth = 'fast' | 'balanced' | 'deep';

export type WorkspaceView =
  | 'chat'
  | 'abuse'
  | 'quotam'
  | 'dictionary'
  | 'translator'
  | 'friends'
  | 'games'
  | 'build'
  | 'summarizer'
  | 'tasks'
  | 'content'
  | 'media'
  | 'admin';

export type MediaImageAspectRatio =
  | '1:1'
  | '3:4'
  | '4:3'
  | '9:16'
  | '16:9'
  | '1:4'
  | '4:1'
  | '1:8'
  | '8:1';
export type MediaImageQuality = 'fast' | 'high';
export type MediaImageSize = '1K' | '2K' | '4K';
export type MediaImageStyle =
  | 'Realistic'
  | '3D'
  | 'Anime'
  | 'Cartoon'
  | 'Cinematic'
  | 'Fantasy'
  | 'Artistic';
export type MediaVideoAspectRatio = '16:9' | '9:16';
export type MediaVideoResolution = '360p' | '720p' | '1080p' | '4k';

export interface GeneratedMediaItem {
  id: string;
  kind: 'image' | 'video';
  prompt: string;
  url: string;
  mimeType: string;
  model: string;
  aspectRatio: string;
  style?: MediaImageStyle;
  quality?: MediaImageQuality;
  duration?: string;
  resolution?: string;
  note?: string;
  sources?: GroundedSource[];
  interactionId?: string;
  latencyMs: number;
  createdAt: number;
}

export interface AdminGift {
  recipientUid: string;
  recipientName: string;
  recipientUsername?: string;
  giftedBy: string;
  canGift: false;
  note?: string;
  clientCreatedAt: number;
}

export interface DefaultUsageLimits {
  id: 'defaults';
  photoDailyLimit: number; // -1 = unlimited, 0 = paused/blocked, >0 = daily cap
  videoDailyLimit: number;
  chatDailyLimit: number;
  updatedBy: string;
  updatedAt?: number;
}

export interface OwnerUsageLimits {
  id: 'owner';
  unlimited: boolean;
  photoDailyLimit: number;
  videoDailyLimit: number;
  chatDailyLimit: number;
  updatedBy: string;
  updatedAt?: number;
}

export interface UserCustomLimit {
  uid: string;
  unlimited: boolean;
  photoDailyLimit: number;
  videoDailyLimit: number;
  chatDailyLimit: number;
  note?: string;
  updatedBy: string;
  clientUpdatedAt: number;
}

export interface UserDailyUsage {
  dateKey: string;
  ownerId: string;
  photosUsed: number;
  videosUsed: number;
  chatsUsed: number;
}

export interface EffectiveUsageLimits {
  source: 'owner' | 'custom' | 'default';
  unlimited: boolean;
  photoDailyLimit: number;
  videoDailyLimit: number;
  chatDailyLimit: number;
}

export interface MediaAccessToken {
  id: string;
  label: string;
  active: boolean;
  assignedUid: string;
  assignedUsername?: string;
  photoAllowance: number; // -1 = unlimited, 0 = disabled, >0 = total cap
  videoAllowance: number; // -1 = unlimited, 0 = disabled, >0 = total cap
  photosUsed: number;
  videosUsed: number;
  maxRedemptions: number;
  redemptionsCount: number;
  redeemedByUids: string[];
  note?: string;
  expiresAtMs: number; // 0 = never expires
  createdBy: string;
  clientCreatedAt: number;
  clientUpdatedAt: number;
}

export type ContentType = 'blog' | 'email' | 'social';

export interface ContentTemplateField {
  key: string;
  label: string;
  placeholder: string;
  required: boolean;
  defaultValue: string;
  guide: string;
}

export interface ContentTemplateMetadata {
  id: ContentType;
  label: string;
  description: string;
  systemInstruction: string;
  userPromptTemplate: string;
  variables: ContentTemplateField[];
  setupGuide: string[];
}

export interface GeneratedBlogContent {
  headline: string;
  metaDescription: string;
  outline: string[];
  bodyMarkdown: string;
  seoKeywords: string[];
}

export interface GeneratedEmailContent {
  subjectLines: string[];
  previewText: string;
  body: string;
  callToAction: string;
}

export interface GeneratedSocialContent {
  hook: string;
  caption: string;
  hashtags: string[];
  variations: string[];
  platformNotes: string;
}

export interface ContentGenerationResponse {
  contentType: ContentType;
  renderedPrompt: string;
  systemInstruction: string;
  latencyMs: number;
  output: GeneratedBlogContent | GeneratedEmailContent | GeneratedSocialContent;
}

export interface WorkspaceConfig {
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
  updatedAt?: number;
}

export interface UserAccessControl {
  uid: string;
  forceOffline: boolean;
  reason?: string;
  updatedBy: string;
  clientUpdatedAt: number;
}

export type TokenPackId =
  | 'spark_upgrade'
  | 'pack_25'
  | 'pack_50'
  | 'pack_100'
  | 'pack_500'
  | 'pack_1000';

export interface TokenPack {
  id: TokenPackId;
  tokens: number;
  priceUsd: number;
  priceLabel: string;
  badge?: string;
  title?: string;
}

export interface TokenWalletTransaction {
  id: string;
  kind:
    | 'admin_abuse_bonus'
    | 'admin_abuse_activity'
    | 'purchase'
    | 'convert'
    | 'admin_grant'
    | 'redeem_code'
    | 'skin_purchase'
    | 'admin_pass'
    | 'chat_limit_purchase'
    | 'arcade_match_reward';
  summary: string;
  tokensDelta: number;
  pointsDelta: number;
  priceLabel?: string;
  createdAt: number;
}

export interface ArcadeMatchStatus {
  canPlay: boolean;
  matchesPlayed: number;
  maxMatches: number;
  coinsPerMatch: number;
  activeGameId: string | null;
  lastPlayedAtMs: number;
  resetAtMs: number;
  remainingMs: number;
  resetIntervalMs: number;
  pointsBalance: number;
  serverNowMs: number;
}

export interface AbuseTokenWallet {
  uid: string;
  tokensBalance: number;
  tokensUsed: number;
  pointsBalance: number;
  claimedEventIds: string[];
  lastRedeemCode?: string;
  updatedAt?: number;
}

export interface RedeemTokenCode {
  id: string;
  label: string;
  hint: string;
  hintId?: string;
  active: boolean;
  tokenReward: number;
  pointsReward: number;
  maxClaims: number;
  claimsCount: number;
  expiresAtMs: number;
  createdBy: string;
  clientCreatedAt: number;
  clientUpdatedAt: number;
}

export interface RedeemCodeHint {
  id: string;
  label: string;
  hint: string;
  tokenReward: number;
  pointsReward: number;
  active: boolean;
  maxClaims: number;
  expiresAtMs: number;
  clientCreatedAt: number;
}

export interface VerifiedBadgeRecord {
  uid: string;
  label: string;
  grantedByUid: string;
  clientCreatedAt: number;
}

export interface UserMailMessage {
  id: string;
  recipientUid: string; // uid or 'ALL'
  recipientLabel: string;
  senderName: string;
  senderUid: string;
  subject: string;
  body: string;
  read: boolean;
  clientCreatedAt: number;
}

export interface EarningsBoostConfig {
  enabled: boolean;
  active?: boolean;
  multiplier: number; // e.g. 0.5, 1, 2, 2.5, 5, 10
  unlimited: boolean;
  expiresAtMs: number;
  note?: string;
  updatedBy?: string;
  updatedAtMs?: number;
}

export interface ServerAdminAbuseStatus {
  active: boolean;
  manualActive: boolean;
  scheduledActive: boolean;
  eventId: string;
  startedAtMs?: number;
  untilMs: number;
  note: string;
  scheduleLabel: string;
  bonusTokensAmount: number;
  bonusPointsAmount?: number;
  guestTokensBalance: number;
  guestPointsBalance?: number;
  guestClaimed: boolean;
  activeMultiplier?: number;
  skinMultiplier?: number;
  boostMultiplier?: number;
  earningsBoost?: EarningsBoostConfig | null;
}

export interface ChessProfile {
  uid: string;
  displayName: string;
  elo: number;
  wins: number;
  losses: number;
  draws: number;
  gamesPlayed: number;
}

export type ChessRoomStatus =
  | 'waiting'
  | 'active'
  | 'checkmate'
  | 'stalemate'
  | 'draw'
  | 'resigned';

export interface ChessRoom {
  id: string;
  code: string;
  isPublic: boolean;
  whiteUid: string;
  whiteName: string;
  whiteElo: number;
  blackUid: string;
  blackName: string;
  blackElo: number;
  fen: string;
  moves: string[];
  turn: 'w' | 'b';
  status: ChessRoomStatus;
  winner: '' | 'w' | 'b' | 'draw';
  lastMoveSan: string;
  clientCreatedAt: number;
  clientUpdatedAt: number;
}

export interface OwnerAnnouncement {
  id: string;
  message: string;
  sentBy?: string;
  sentByVerified?: boolean;
  sentByBadgeLabel?: string;
  clientCreatedAt: number;
}

export interface BuiltApp {
  id: string;
  title: string;
  prompt: string;
  description: string;
  code: string;
  createdAt: number;
  updatedAt: number;
  latencyMs?: number;
  buildSteps?: string[];
  buildNotes?: string;
}

export interface BuildStreamState {
  prompt: string;
  title: string;
  description: string;
  steps: string[];
  activeStepIndex: number;
  streamedCode: string;
  streamedNotes: string;
  phase: 'planning' | 'coding' | 'done';
}

export type SummaryStyle = 'concise' | 'balanced' | 'detailed';

export type TaskPriority = 'high' | 'medium' | 'low';

export interface SmartTask {
  id: string;
  rawInput: string;
  title: string;
  priority: TaskPriority;
  priorityReason: string;
  suggestedDurationMinutes: number;
  suggestedWindow: string;
  category: string;
  nextStep: string;
  completed: boolean;
  createdAt: number;
}

export interface Attachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  kind: 'image' | 'text' | 'document';
  data: string; // base64 for image/document, plain UTF-8 text for text files
  previewUrl?: string;
}

export interface GroundedSource {
  title: string;
  uri: string;
}

export interface ChatCalculatorArtifact {
  expression: string;
  normalizedExpression: string;
  result: string;
  openedBoxOnly?: boolean;
}

export interface ChatMediaArtifact {
  kind: 'image' | 'video';
  purpose: 'object_photo' | 'ai_generated';
  prompt: string;
  url: string;
  mimeType: string;
  model: string;
  aspectRatio: string;
  interactionId?: string;
  omittedFromCloudSync?: boolean;
}

export interface ChatWebsiteArtifact {
  appId?: string;
  title: string;
  description: string;
  code: string;
}

export interface ChatGameArtifact {
  selectedGameId?: string;
}

export interface ChatTokenGateArtifact {
  kind: 'image' | 'video';
  prompt: string;
  reason: string;
  aspectRatio?: string;
  duration?: string;
  codeRequired: boolean;
}

export type ChatLinkPlatform =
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

export interface ChatLinkCard {
  url: string;
  title: string;
  domain: string;
  platform: ChatLinkPlatform;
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

export interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  createdAt: number;
  attachments?: Attachment[];
  sources?: GroundedSource[];
  linkCards?: ChatLinkCard[];
  mode?: WorkspaceMode;
  latencyMs?: number;
  error?: string;
  isAnnouncement?: boolean;
  announcementSenderName?: string;
  announcementSenderVerified?: boolean;
  announcementSenderBadgeLabel?: string;
  calculatorArtifact?: ChatCalculatorArtifact;
  mediaArtifact?: ChatMediaArtifact;
  websiteArtifact?: ChatWebsiteArtifact;
  gameArtifact?: ChatGameArtifact;
  tokenGateArtifact?: ChatTokenGateArtifact;
}

export interface BriefArtifact {
  title: string;
  summary: string;
  keyFindings: string[];
  actionItems: string[];
  openQuestions: string[];
  updatedAt: number;
}

export interface PinnedExcerpt {
  id: string;
  text: string;
  createdAt: number;
}

export interface Thread {
  id: string;
  title: string;
  mode: WorkspaceMode;
  reasoningDepth: ReasoningDepth;
  messages: ChatMessage[];
  brief?: BriefArtifact;
  pinnedExcerpts: PinnedExcerpt[];
  updatedAt: number;
  createdAt: number;
}

export interface SummaryTakeaway {
  headline: string;
  detail: string;
  priority: 'primary' | 'supporting';
}

export interface TextSummaryResult {
  title: string;
  overview: string;
  takeaways: SummaryTakeaway[];
  sourceWords: number;
  summaryWords: number;
  latencyMs: number;
}

export type AuthProviderType = 'password' | 'google' | 'apple';

export interface UserAccountProfile {
  uid: string;
  username?: string;
  displayName: string;
  provider: AuthProviderType;
  email?: string;
}

export interface UserPreferences {
  defaultDepth: ReasoningDepth;
  autoScroll: boolean;
  customInstructionsEnabled: boolean;
  aboutUser: string;
  responseStyle: string;
  responseLanguage: string;
}

export type FriendMessageCategory = 'general' | 'study';

export interface PublicFriendProfile {
  uid: string;
  displayName: string;
  username?: string;
  verifiedLabel?: string;
  updatedAtMs: number;
}

export interface FriendRequestRecord {
  id: string;
  fromUid: string;
  fromName: string;
  fromUsername?: string;
  toUid: string;
  toName: string;
  toUsername?: string;
  createdAtMs: number;
}

export interface FriendSummary {
  pairId: string;
  uid: string;
  displayName: string;
  username?: string;
  verifiedLabel?: string;
  online: boolean;
  unreadCount: number;
  lastMessageText?: string;
  lastMessageCategory?: FriendMessageCategory;
  lastMessageAtMs?: number;
}

export interface FriendMessage {
  id: string;
  pairId: string;
  senderUid: string;
  recipientUid: string;
  senderName: string;
  senderUsername?: string;
  text: string;
  category: FriendMessageCategory;
  studyTopic?: string;
  createdAtMs: number;
  readAtMs?: number;
}

export interface FriendStatePayload {
  myProfile: PublicFriendProfile;
  friends: FriendSummary[];
  incomingRequests: FriendRequestRecord[];
  outgoingRequests: FriendRequestRecord[];
  totalUnread: number;
}

export interface DictionaryEntryResult {
  word: string;
  phonetic: string;
  partOfSpeech: string;
  meaning: string;
  example: string;
  latencyMs?: number;
}

export interface TranslationResult {
  detectedSourceLanguage: string;
  targetLanguage: string;
  translation: string;
  pronunciation?: string;
  latencyMs?: number;
}

export interface BackgroundSkin {
  id: string;
  name: string;
  imageUrl: string;
  multiplier: number;
  tokenPrice: number;
  maxPurchases: number; // 0 = unlimited buyers
  purchasesCount: number;
  active: boolean;
  archived?: boolean;
  createdBy: string;
  clientCreatedAt: number;
  clientUpdatedAt: number;
  ownedByMe?: boolean;
  equippedByMe?: boolean;
  soldOut?: boolean;
}

export interface BackgroundSkinsStatePayload {
  skins: BackgroundSkin[];
  ownedSkinIds: string[];
  equippedSkinId: string | null;
  equippedSkin: BackgroundSkin | null;
  activeMultiplier: number;
  isOwnerFree: boolean;
}
