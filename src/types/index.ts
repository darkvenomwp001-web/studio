import type { Timestamp } from 'firebase/firestore';

export type WritingStatus = 
  | 'writing' 
  | 'break' 
  | 'hiatus' 
  | 'update' 
  | 'burnout' 
  | 'school' 
  | 'rewriting' 
  | 'brainstorming'
  | 'none';

export interface Achievement {
  id: string;
  name: string;
  description: string;
  unlockedAt: string;
}

export interface PushSubscriptionRecord {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  deviceId?: string;
  userAgent?: string;
  createdAt?: string;
}

export interface User {
  id: string; 
  username: string;
  email?: string;
  emailVerified?: boolean;
  bio?: string;
  authorBio?: string;
  avatarUrl?: string; 
  coverImageUrl?: string;
  displayName?: string;
  role?: 'reader' | 'writer' | 'moderator';
  writerStatus?: 'none' | 'pending' | 'approved' | 'declined';
  writerApprovedAt?: any;
  followersCount?: number;
  followingCount?: number;
  followingIds?: string[];
  closeFriendIds?: string[]; 
  blockedUserIds?: string[]; 
  fcmTokens?: string[]; 
  pushSubscriptions?: PushSubscriptionRecord[];
  readingList?: ReadingListItem[];
  archivedStoryIds?: string[];
  starredStoryIds?: string[];
  customReadingLists?: CustomReadingList[];
  shelfNotes?: ShelfNote[];
  customNoteStickers?: CustomNoteSticker[];
  level?: number;
  xp?: number;
  achievements?: Achievement[];
  writingStatus?: WritingStatus;
  profilePrivacy?: 'public' | 'private' | 'locked';
  commentingPreference?: 'everyone' | 'following' | 'none';
  taggingPreference?: 'everyone' | 'following' | 'none';
  presencePreference?: 'everyone' | 'following' | 'none';
  messagingPreference?: 'everyone' | 'following' | 'none';
  safetySettings?: {
    hideMatureResults?: boolean;
    aggressiveFiltering?: boolean;
    safeReaderMode?: boolean;
  };
  notificationSettings?: {
    emailOnNewFollower?: boolean;
    emailOnCommentReply?: boolean;
    emailOnNewLetter?: boolean;
    emailOnNews?: boolean;
  };
  privacySettings?: {
      lastSeen?: 'everyone' | 'following' | 'none';
      onlineStatus?: 'everyone' | 'following' | 'none';
      profilePhoto?: 'everyone' | 'following' | 'none';
      stories?: 'everyone' | 'following' | 'none';
      readReceipts?: boolean;
  };
  messagingSettings?: {
    typingIndicators?: boolean;
    filterMessageRequests?: boolean;
    showMessagePreview?: boolean;
    muteSounds?: boolean;
    autoDownloadMedia?: boolean;
    allowReactions?: boolean;
    archiveReadThreads?: boolean;
  };
  appearanceSettings?: {
    accentColor: string;
    fontFamily: 'sans' | 'serif';
    density: 'cozy' | 'compact';
    glassmorphism: boolean;
    oledMode: boolean;
    motionLevel: 'full' | 'reduced';
    autoDim: boolean;
    parchmentMode: boolean;
    cornerStyle: 'minimal' | 'rounded' | 'organic';
    ambientSound: 'none' | 'lofi' | 'rain';
    autoNightMode?: boolean;
    vignetteMode?: boolean;
    highContrast?: boolean;
    quickAudioBar?: boolean;
    immersiveFocus?: boolean;
    fontSizeMultiplier?: string;
    hapticFeedback?: boolean;
    toolbarStyle?: 'obsidian' | 'crystal' | 'clear-tint' | 'azure-frost' | 'aurora-glass' | 'classic';
    toolbarTintColor?: string;
    toolbarSurfaceColor?: string;
    toolbarIconStyle?: 'solid-glass' | 'outlined' | 'duotone-glass';
    toolbarLayout?: 'capsule' | 'split-search' | 'compact-pill';
    toolbarShowLabels?: boolean;
    toolbarGlassIntensity?: 'subtle' | 'balanced' | 'vivid';
  };
  readerSettings?: {
    swipeToNavigate: boolean;
    navigationStyle: 'horizontal' | 'vertical';
    autoNextChapter: boolean;
    lineFocus?: boolean;
    autoScroll?: boolean;
    hapticFeedback?: boolean;
    showReadingTime?: boolean;
  };
  dataAiHint?: string;
  createdAt?: any;
  updatedAt?: any;
  isAnonymous?: boolean;
  isBanned?: boolean; 
  isVerified?: boolean;
  supportSettings?: AuthorSupportSettings;
}

export interface UserSummary {
  id: string;
  username: string;
  avatarUrl?: string;
  displayName?: string;
  bio?: string;
}

export interface AuthorSpotlightConfig {
  enabled: boolean;
  applyToAll?: boolean;
  title?: string;
  message?: string;
  prompt?: string;
  ctaType?: 'comment' | 'vote' | 'follow' | 'none';
}

export interface Story {
  id: string;
  author: UserSummary;
  title: string;
  summary: string; 
  genre: string;
  chapters: Chapter[];
  status: 'Ongoing' | 'Completed' | 'Draft';
  visibility: 'Public' | 'Private' | 'Unlisted';
  lastUpdated: any; 
  coverImageUrl?: string;
  tags: string[];
  views?: number;
  collaboratorIds?: string[];
  notes?: string;
  disclaimer?: string;
  language?: string;
  isMature?: boolean;
  collaborators?: UserSummary[];
  protectCopying?: boolean;
  allowComments?: boolean;
  allowHighlights?: boolean;
  copyrightType?: 'all-rights-reserved' | 'creative-commons' | 'public-archive';
  authorSpotlight?: AuthorSpotlightConfig;
  chapterSpotlights?: Record<string, AuthorSpotlightConfig>;
  seriesName?: string;
  seriesOrder?: number;
  seriesLabel?: string;
  dataAiHint?: string;
  rating?: number;
  compendium?: StoryCompendiumData;
}

export interface Chapter {
  id: string;
  title: string;
  content: string;
  hasExternalContent?: boolean;
  order: number;
  status: 'Published' | 'Draft';
  wordCount?: number;
  votes?: number;
  voterIds?: string[];
  accessType: 'public' | 'premium' | 'exclusive';
  invitedUserIds?: string[];
  scheduledAt?: any;
  artworkUrl?: string;
  headerImage?: string | null;
  warningTags?: string[];
  tags?: string[];
  authorNote?: string;
  atmosphere?: string;
  featuredCast?: string;
  wordGoal?: number;
  editorFont?: string;
  editorFontSize?: string;
  views?: number;
  commentsCount?: number;
  publishedAt?: any;
  supportUnlockEnabled?: boolean;
  supportSuggestedAmount?: string;
  supportPerksNote?: string;
}

export interface Comment {
  id: string;
  user: UserSummary;
  storyId?: string;
  chapterId?: string;
  content: string; 
  timestamp: any; 
  parentId?: string | null;
  likes?: number;
  quote?: string;
  imageUrl?: string;
  gifUrl?: string;
  isSpoiler?: boolean;
}

export interface ReadingListItem {
  id: string;
  title: string;
  author: UserSummary;
  chapters: Chapter[];
  lastUpdated: any;
  coverImageUrl?: string;
  status?: 'Ongoing' | 'Completed' | 'Draft';
}

export interface Annotation {
    id: string;
    userId: string;
    authorInfo?: UserSummary;
    storyId: string;
    chapterId: string;
    storyTitle: string; 
    chapterTitle: string; 
    highlightedText: string;
    highlightColor: string;
    note?: string;
    timestamp: any;
    visibility?: 'public' | 'private';
    reactionsCount?: number;
    reactionCounts?: Record<string, number>;
    commentsCount?: number;
}

export interface NotificationType {
    id: string;
    userId: string;
    type: 'new_follower' | 'new_chapter' | 'story_update' | 'comment_reply' | 'mention' | 'announcement' | 'new_letter' | 'letter_response' | 'premium_access' | 'achievement_unlocked' | 'author_announcement' | 'app_update' | 'user_update' | 'notice_update' | 'reaction' | 'repost' | 'comment' | 'chapter_support';
    message: string;
    link: string;
    isRead: boolean;
    timestamp: any; 
    actor: UserSummary; 
}

export interface Letter {
    id: string;
    storyId: string;
    storyTitle: string;
    chapterId: string;
    chapterTitle: string;
    authorId: string;
    author: UserSummary;
    reader: UserSummary;
    content: string;
    visibility: 'public' | 'private';
    timestamp: Timestamp;
    isPinned: boolean;
    isReadByAuthor: boolean;
    authorResponse?: string;
    letterKind?: 'standard' | 'chapter_support';
    supportMeta?: {
      chapterOrder: number;
      requestKind: 'special_access' | 'in_kind_tip';
      provider: SupportChannelProvider;
      channelLabel: string;
      amountText: string;
      referenceCode: string;
      receiptImageUrl?: string;
      note?: string;
      status: 'pending' | 'approved' | 'declined';
      reviewedAt?: any;
    };
}

export interface Conversation {
    id: string;
    participantIds: string[];
    participantInfo: { [key: string]: UserSummary & { bio?: string } };
    updatedAt: any;
    lastMessage: {
        id: string;
        content: string;
        senderId: string;
        timestamp: any;
        isRead?: boolean;
    };
    isGroup: boolean;
    themeColor?: string;
    quickEmoji?: string;
    nicknames?: Record<string, string>;
    mutedBy?: string[];
    archivedBy?: string[];
    ignoredBy?: string[];
    pinnedBy?: string[];
    vanishMode?: {
        enabled: boolean;
        durationSeconds: number;
        toggledBy: string;
        toggledAt?: any;
    };
}

export interface MessagePollOption {
    id: string;
    text: string;
    voterIds: string[];
}

export interface MessagePoll {
    question: string;
    options: MessagePollOption[];
    allowMultiple?: boolean;
}

export interface Message {
    id: string;
    senderId: string;
    content: string;
    timestamp: any;
    updatedAt?: any;
    type: 'text' | 'image' | 'video' | 'audio' | 'file' | 'music' | 'poll';
    mediaUrl?: string | null;
    isDisappearing?: boolean;
    disappearDuration?: number;
    expiresAt?: any;
    replyTo?: {
        id: string;
        content: string;
        username: string;
    } | null;
    statusContext?: {
        id: string;
        thumbnail?: string;
        note?: string;
    };
    poll?: MessagePoll | null;
    songMeta?: SongMeta | null;
    revealMode?: 'none' | 'tap_reveal' | 'view_once';
    revealedBy?: string[];
    viewedBy?: string[];
    reactions?: Record<string, string>;
    readBy?: string[];
    isEdited?: boolean;
    deletedFor?: string[]; // Array of UIDs who deleted for themselves
    isPinned?: boolean;
    isUnsent?: boolean;
}

export interface ScheduledMessage {
    id: string;
    conversationId: string;
    senderId: string;
    content: string;
    type: Message['type'];
    mediaUrl?: string | null;
    songMeta?: SongMeta | null;
    scheduledFor: any;
    createdAt: any;
    status: 'pending' | 'sent' | 'cancelled';
    replyTo?: Message['replyTo'];
    revealMode?: 'none' | 'tap_reveal' | 'view_once';
}

export type ReactionType = 'like' | 'love' | 'haha' | 'wow' | 'sad' | 'angry' | 'happy';

export interface Reaction {
    id: string; 
    type: ReactionType;
    timestamp: any;
    user: UserSummary;
}

export interface ThreadPost {
    id: string;
    author: UserSummary;
    content: string;
    storyId?: string;
    storyTitle?: string;
    storyCoverUrl?: string;
    shelfNoteReview?: SharedShelfNoteSnapshot;
    reviewLinkPath?: string;
    reviewSlug?: string;
    imageUrl?: string;
    images?: { url: string; caption?: string }[];
    timestamp: any;
    reactionsCount?: number;
    reactionCounts?: Record<ReactionType, number>;
    commentsCount: number;
    repostCount?: number;
    bookmarksCount?: number;
    isPinned?: boolean;
    isHidden?: boolean;
    isArchived?: boolean;
    isDeleted?: boolean;
    archivedAt?: any;
    deletedAt?: any;
    visibility?: 'public' | 'private' | 'moots';
    photoFilter?: 'none' | 'warm' | 'noir' | 'fade' | 'vivid' | 'cool';
    fitMode?: 'full' | 'square' | 'portrait';
    locationLabel?: string;
    moodTag?: string;
    altText?: string;
    type: 'original' | 'repost' | 'studio_journal' | 'identity_visual';
    songUrl?: string | null;
    songMeta?: SongMeta | null;
    originalPost?: ThreadPost;
    updatedAt?: any;
}

export interface Broadcast {
  id: string;
  author: UserSummary;
  content: string;
  category: 'feature' | 'bugfix' | 'maintenance' | 'announcement';
  status: 'new' | 'progress' | 'live' | 'fixed';
  priority: 'low' | 'normal' | 'high';
  isPinned: boolean;
  imageUrl?: string;
  timestamp: any;
  reactionsCount: number;
  reactionCounts?: Record<ReactionType, number>;
  commentsCount: number;
}

export interface SongMeta {
    id?: string;
    title: string;
    artist: string;
    cover?: string | null;
    previewUrl?: string | null;
    durationSec?: number;
    youtubeVideoId?: string | null;
    clipStartSec?: number;
    lyricsOffsetSec?: number;
    isCustomLyrics?: boolean;
    lyricsVersion?: number;
    lyricsCalibrated?: boolean;
    lyrics?: { time: number; text: string }[];
}

export interface Song {
    id: string;
    title: string;
    artist: string;
    cover: string;
    previewUrl?: string;
    durationSec?: number;
    youtubeVideoId?: string | null;
    source?: 'spotify' | 'itunes';
    lyrics: { time: number, text: string }[];
}

export interface StatusUpdate {
    id: string;
    authorId: string;
    authorInfo: UserSummary;
    mediaUrl?: string;
    mediaType?: 'image' | 'video';
    images?: { url: string; mediaType: 'image' | 'video' }[];
    collageLayout?: 'single' | '2-v' | '2-h' | '3-t' | '4-g';
    note?: string;
    storyId?: string;
    shelfNoteReview?: SharedShelfNoteSnapshot;
    reviewLinkPath?: string;
    backgroundStyle?: string;
    textOverlay?: string;
    expiresAt: any | null;
    createdAt: any;
    updatedAt?: any;
    status: 'published' | 'draft';
    visibility: 'public' | 'close-friends';
    isHidden?: boolean;
    mediaTransform?: { scale: number; rotation: number; x: number; y: number };
    mediaFilter?: string;
    mediaFit?: 'cover' | 'contain';
    reactionsCount?: number;
    reactionCounts?: Record<string, number>;
    repostsCount?: number;
    mentions?: { userId: string; username: string; position: { x: number; y: number }; scale?: number; rotation?: number }[];
    stickers?: { emoji: string; position: { x: number; y: number }; scale?: number; rotation?: number }[];
    textOverlayStyle?: {
        font?: 'sans' | 'serif' | 'mono';
        alignment?: 'left' | 'center' | 'right';
        background?: 'none' | 'translucent' | 'solid';
        color?: string;
    };
    textOverlayPosition?: { x: number, y: number };
    textOverlayTransform?: { scale: number, rotation: number };
    songUrl?: string;
    spotifyUrl?: string;
    songMeta?: SongMeta | null;
    isProfileNote?: boolean;
    noteKind?: 'text' | 'music' | 'sticker' | 'gif';
    noteGifUrl?: string | null;
    noteSticker?: {
        id: string;
        emoji?: string;
        imageUrl?: string;
        label?: string;
        bgClass?: string;
    } | null;
}

export interface CustomNoteSticker {
    id: string;
    imageUrl: string;
    label?: string;
    createdAt?: string;
}

export type CarouselFocalPoint = 'center' | 'top' | 'bottom' | 'left' | 'right';
export type CarouselOverlayStrength = 'light' | 'balanced' | 'deep';

export interface CarouselSlide {
    id: string;
    title: string;
    subtitle?: string;
    kicker?: string;
    imageUrl: string;
    ctaLink: string;
    ctaText?: string;
    focalPoint?: CarouselFocalPoint;
    textAlign?: 'left' | 'center';
    overlayOpacity?: CarouselOverlayStrength;
    startAt?: string | null;
    endAt?: string | null;
    storyId?: string;
    order: number;
    isActive: boolean;
    createdAt: any;
    updatedAt?: any;
}

export interface Announcement {
    id: string;
    author: UserSummary;
    content: string;
    timestamp: any;
    updatedAt?: any;
    category?: 'update' | 'chapter' | 'teaser' | 'schedule' | 'qa' | 'personal';
    moodTag?: string;
    imageUrl?: string;
    storyId?: string;
    storyTitle?: string;
    storyCoverUrl?: string;
    isPinned?: boolean;
    isArchived?: boolean;
    archivedAt?: any;
    linkedFeedPostId?: string;
    likesCount?: number;
    likedBy?: string[];
    commentsCount?: number;
}

export interface Prompt {
    id: string;
    author: UserSummary;
    title: string;
    prompt?: string;
    description?: string;
    genre?: string;
    tags?: string[];
    isArchived?: boolean;
    responsesCount?: number;
    timestamp: any;
}

export interface TextOverlayStyle {
    font: 'sans' | 'serif' | 'mono';
    alignment: 'left' | 'center' | 'right';
    background: 'none' | 'translucent' | 'solid';
    color: string;
}

export type WriterApplicationQuestionType = 'short_text' | 'long_text';

export interface WriterApplicationQuestion {
  id: string;
  label: string;
  placeholder: string;
  type: WriterApplicationQuestionType;
  required: boolean;
}

export interface WriterApplicationConfig {
  isOpen: boolean;
  submissionMode?: 'google_form' | 'in_app';
  googleFormId?: string;
  googleFormUrl?: string;
  googleFormEditUrl?: string;
  googleFormTitle?: string;
  googleFormCreatedAt?: string;
  heading: string;
  description: string;
  guidelines: string;
  requireSample: boolean;
  samplePrompt: string;
  minSampleWords: number;
  questions: WriterApplicationQuestion[];
  updatedAt?: any;
  updatedBy?: string;
}

export interface WriterRequestAnswer {
  questionId: string;
  questionLabel: string;
  answer: string;
}

export interface WriterRequest {
  id: string;
  userId: string;
  username: string;
  displayName?: string;
  avatarUrl?: string;
  source?: 'google_form' | 'in_app';
  googleFormUrl?: string;
  penName: string;
  primaryGenres: string[];
  experienceLevel: string;
  storyPitch: string;
  sampleExcerpt?: string;
  answers: WriterRequestAnswer[];
  status: 'pending' | 'approved' | 'declined';
  adminNote?: string;
  reviewedBy?: string;
  reviewedByUsername?: string;
  reviewedAt?: any;
  createdAt?: any;
  updatedAt?: any;
}

export interface CustomReadingList {
  id: string;
  name: string;
  description?: string;
  storyIds: string[];
  isPublic: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ShelfNoteEntry {
  id: string;
  chapterLabel?: string;
  category: 'thought' | 'quote' | 'theory' | 'character';
  content: string;
  createdAt: string;
}

export interface SharedShelfNoteSnapshot {
  storyId: string;
  storyTitle: string;
  coverImageUrl?: string;
  authorUsername?: string;
  rating: number;
  readingState?: 'reading' | 'completed' | 'paused' | 'dnf' | 'rereading';
  startedAt?: string;
  finishedAt?: string;
  recommend?: 'yes' | 'maybe' | 'no';
  containsSpoilers?: boolean;
  headline?: string;
  note: string;
  moods?: string[];
  favoriteLine?: string;
  favoriteMoment?: string;
  lovedMost?: string[];
  critiqueNotes?: string;
  subRatings?: {
    plot?: number;
    characters?: number;
    writing?: number;
    pacing?: number;
  };
  extraNotesCount?: number;
  updatedAt: string;
}

export interface ShelfNote {
  storyId: string;
  storyTitle: string;
  coverImageUrl?: string;
  authorUsername?: string;
  rating: number; // 0.5 to 5
  readingState?: 'reading' | 'completed' | 'paused' | 'dnf' | 'rereading';
  startedAt?: string;
  finishedAt?: string;
  recommend?: 'yes' | 'maybe' | 'no';
  containsSpoilers?: boolean;
  headline?: string;
  note: string;
  mood?: string;
  moods?: string[];
  favoriteLine?: string;
  favoriteMoment?: string;
  lovedMost?: string[];
  critiqueNotes?: string;
  subRatings?: {
    plot?: number;
    characters?: number;
    writing?: number;
    pacing?: number;
  };
  extraNotes?: ShelfNoteEntry[];
  publicReviewPostId?: string;
  publicReviewSlug?: string;
  updatedAt: string;
}

export interface HomepageDisplayConfig {
  cardWidthMobile: number;
  cardWidthDesktop: number;
  cardAspectRatio: '5/8' | '2/3' | '3/4' | '4/5' | '1/1';
  cardRadius: number;
  cardGap: number;
  cardShadow: 'none' | 'soft' | 'elevated' | 'glow';
  cardBorder: boolean;
  showCardMeta: boolean;
  bannerRadius: number;
  bannerHeight: 'compact' | 'standard' | 'tall';
  carouselAutoplay?: boolean;
  carouselAutoplayMs?: number;
  showCarouselDots?: boolean;
  updatedAt?: any;
}

// ==========================================
// Story Compendium Overhaul Types
// ==========================================

export type CharacterVisibleFieldKey =
  | 'aliases'
  | 'basicStats'
  | 'role'
  | 'bio'
  | 'personality'
  | 'likesDislikes'
  | 'relationships'
  | 'trivia'
  | 'quotes'
  | 'customFields';

export interface CharacterCustomField {
  id: string;
  label: string;
  value: string;
}

export interface CharacterRelationshipEntry {
  id: string;
  targetCharacterId?: string;
  targetName: string;
  relationType: string;
  description: string;
}

export interface CompendiumCharacter {
  id: string;
  name: string;
  aliases: string;
  portraitUrl: string;
  age: string;
  gender: string;
  height: string;
  weight: string;
  birthday: string;
  occupation: string;
  status: string;
  customFields: CharacterCustomField[];
  shortBio: string;
  personality: string;
  background: string;
  quotes: string;
  trivia: string;
  likes: string;
  dislikes: string;
  fearsWeaknesses: string;
  signatureHabits: string;
  roles: string[];
  roleNotes: string;
  relationships: CharacterRelationshipEntry[];
  isPublishedToReaders: boolean;
  visibleFields: Record<CharacterVisibleFieldKey, boolean>;
  order: number;
  createdAt: string;
  updatedAt: string;
}

export interface CompendiumNoteFolder {
  id: string;
  name: string;
  isSystem?: boolean;
  isArchive?: boolean;
  order: number;
  createdAt: string;
}

export interface CompendiumNote {
  id: string;
  folderId: string;
  previousFolderId?: string;
  title: string;
  contentHtml: string;
  pinned?: boolean;
  isArchived?: boolean;
  archivedAt?: string;
  order: number;
  createdAt: string;
  updatedAt: string;
}

export interface StructureNodeImage {
  id: string;
  url: string;
  caption?: string;
}

export interface StructureNode {
  id: string;
  characterId?: string;
  name: string;
  subtitle?: string;
  roleBadge?: string;
  portraitUrl?: string;
  x: number;
  y: number;
  groupId?: string;
  notes?: string;
  images: StructureNodeImage[];
  color?: string;
}

export interface StructureConnection {
  id: string;
  sourceNodeId: string;
  targetNodeId: string;
  type: string;
  customLabel?: string;
  description?: string;
  color?: string;
  lineStyle?: 'solid' | 'dashed';
}

export interface StructureGroup {
  id: string;
  name: string;
  description?: string;
  color: string;
  isCollapsed?: boolean;
  isFamilyTree?: boolean;
  order: number;
}

export interface StructurePhotoNoteCard {
  id: string;
  targetNodeId?: string;
  title: string;
  imageUrl: string;
  note: string;
  x: number;
  y: number;
  createdAt: string;
}

export interface StoryStructureData {
  nodes: StructureNode[];
  connections: StructureConnection[];
  groups: StructureGroup[];
  photoNotes: StructurePhotoNoteCard[];
  zoom?: number;
  panX?: number;
  panY?: number;
}

export interface StoryCompendiumData {
  characters: CompendiumCharacter[];
  folders: CompendiumNoteFolder[];
  notes: CompendiumNote[];
  structure: StoryStructureData;
  legacyNotesImported?: boolean;
  updatedAt?: string;
}

export type SupportChannelProvider = 'gcash' | 'maya' | 'bank' | 'external' | 'other';

export interface AuthorSupportChannel {
  id: string;
  provider: SupportChannelProvider;
  label: string;
  bankName?: string;
  accountName?: string;
  accountNumber?: string;
  qrImageUrl?: string;
  externalUrl?: string;
  instructions?: string;
}

export interface AuthorSupportSettings {
  enabled: boolean;
  headline?: string;
  message?: string;
  externalSupportUrl?: string;
  externalPlatformName?: string;
  channels: AuthorSupportChannel[];
  defaultChapterSupportLabel?: string;
  updatedAt?: string;
}

export interface ChapterSupportRequest {
  id: string;
  storyId: string;
  storyTitle: string;
  chapterId: string;
  chapterOrder: number;
  chapterTitle: string;
  authorId: string;
  readerId: string;
  reader: UserSummary;
  requestKind: 'special_access' | 'in_kind_tip';
  provider: SupportChannelProvider;
  channelLabel: string;
  amountText: string;
  referenceCode: string;
  receiptImageUrl?: string;
  note?: string;
  status: 'pending' | 'approved' | 'declined';
  storageSource?: 'chapterSupportRequests' | 'letters';
  createdAt: any;
  reviewedAt?: any;
}

