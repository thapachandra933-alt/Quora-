import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import {
  BookOpen,
  Camera,
  Check,
  Copy,
  Download,
  Loader2,
  LogIn,
  MessageSquare,
  QrCode,
  Search,
  Send,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  fetchFriendMessages,
  fetchFriendsState,
  isValidUsernameFormat,
  lookupFriendsByQuery,
  normalizeUsername,
  parseFriendQrPayload,
  removeFriendConnection,
  respondToFriendRequest,
  sendFriendMessage,
  sendFriendRequest,
  syncMyPublicFriendProfile,
  updateAccountProfile,
} from '../services/accountService';
import type {
  FriendMessage,
  FriendMessageCategory,
  FriendRequestRecord,
  FriendSummary,
  PublicFriendProfile,
  UserAccountProfile,
} from '../types';
import { VerifiedBadge } from './VerifiedBadge';

type FriendsPaneTab = 'chats' | 'add' | 'qr';

const STUDY_TOPICS = ['Math', 'Science', 'Coding', 'History', 'Essay', 'Exam Prep'];

export interface FriendsSocketSignal {
  type: 'friend_message' | 'friend_state_changed' | 'presence' | 'typing';
  message?: FriendMessage;
  uid?: string;
  fromUid?: string;
  online?: boolean;
  isTyping?: boolean;
}

interface FriendsViewProps {
  account: UserAccountProfile | null;
  verifiedLabel?: string;
  initialFriendTarget?: string | null;
  onConsumeInitialTarget?: () => void;
  onAccountUpdated?: (profile: UserAccountProfile) => void;
  onOpenAuth: () => void;
  onUnreadCountChange?: (count: number) => void;
  onAskSparkInStudy?: (prompt: string) => void;
  onSendTypingSignal?: (toUid: string, isTyping: boolean) => void;
  lastSocketSignal?: FriendsSocketSignal | null;
  wsConnected?: boolean;
}

export function FriendsView({
  account,
  verifiedLabel,
  initialFriendTarget,
  onConsumeInitialTarget,
  onAccountUpdated,
  onOpenAuth,
  onUnreadCountChange,
  onAskSparkInStudy,
  onSendTypingSignal,
  lastSocketSignal,
  wsConnected = false,
}: FriendsViewProps) {
  const [paneTab, setPaneTab] = useState<FriendsPaneTab>('chats');
  const [loadingState, setLoadingState] = useState(false);
  const [stateError, setStateError] = useState<string | null>(null);
  const [myProfile, setMyProfile] = useState<PublicFriendProfile | null>(null);
  const [friends, setFriends] = useState<FriendSummary[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<FriendRequestRecord[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<FriendRequestRecord[]>([]);
  const [selectedFriendUid, setSelectedFriendUid] = useState<string | null>(null);

  // Active Chat Thread
  const [messages, setMessages] = useState<FriendMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [draftText, setDraftText] = useState('');
  const [draftCategory, setDraftCategory] = useState<FriendMessageCategory>('general');
  const [draftStudyTopic, setDraftStudyTopic] = useState<string>('Math');
  const [sendingMessage, setSendingMessage] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [confirmRemoveUid, setConfirmRemoveUid] = useState<string | null>(null);
  const [typingByUid, setTypingByUid] = useState<Record<string, boolean>>({});

  // Add Friend by Username / QR Scan
  const [searchInput, setSearchInput] = useState('');
  const [searching, setSearching] = useState(false);
  const [lookupMatches, setLookupMatches] = useState<PublicFriendProfile[]>([]);
  const [lookupAttempted, setLookupAttempted] = useState(false);
  const [requestNotice, setRequestNotice] = useState<string | null>(null);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [sendingToKey, setSendingToKey] = useState<string | null>(null);
  const [respondingId, setRespondingId] = useState<string | null>(null);

  // Camera & File QR Scanning
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerError, setScannerError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const scanCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const scanRafRef = useRef<number | null>(null);
  const qrUploadInputRef = useRef<HTMLInputElement | null>(null);

  // My QR & Handle setup
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [usernameDraft, setUsernameDraft] = useState(account?.username || '');
  const [savingUsername, setSavingUsername] = useState(false);
  const [usernameMsg, setUsernameMsg] = useState<string | null>(null);
  const [usernameErr, setUsernameErr] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);

  const selectedFriend = useMemo(
    () => friends.find((f) => f.uid === selectedFriendUid) ?? null,
    [friends, selectedFriendUid]
  );

  const stopCameraScanner = useCallback(() => {
    if (scanRafRef.current !== null) {
      window.cancelAnimationFrame(scanRafRef.current);
      scanRafRef.current = null;
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setScannerOpen(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCameraScanner();
    };
  }, [stopCameraScanner]);

  useEffect(() => {
    setUsernameDraft(account?.username || '');
  }, [account?.username]);

  const friendsCacheKey = account?.uid ? `spark_friends_cache_v1_${account.uid}` : null;

  useEffect(() => {
    if (!friendsCacheKey) return;
    try {
      const raw = localStorage.getItem(friendsCacheKey);
      if (!raw) return;
      const cached = JSON.parse(raw) as {
        myProfile?: PublicFriendProfile | null;
        friends?: FriendSummary[];
        incomingRequests?: FriendRequestRecord[];
        outgoingRequests?: FriendRequestRecord[];
      };
      if (cached.myProfile) setMyProfile(cached.myProfile);
      if (Array.isArray(cached.friends) && cached.friends.length > 0) {
        setFriends(cached.friends);
        setSelectedFriendUid((prev) => prev || cached.friends?.[0]?.uid || null);
      }
      if (Array.isArray(cached.incomingRequests)) {
        setIncomingRequests(cached.incomingRequests);
      }
      if (Array.isArray(cached.outgoingRequests)) {
        setOutgoingRequests(cached.outgoingRequests);
      }
    } catch {
      // ignore corrupted cache
    }
  }, [friendsCacheKey]);

  const refreshFriendsState = useCallback(async () => {
    if (!account) {
      setFriends([]);
      setIncomingRequests([]);
      setOutgoingRequests([]);
      setMyProfile(null);
      onUnreadCountChange?.(0);
      return;
    }
    setLoadingState(true);
    setStateError(null);
    try {
      const payload = await fetchFriendsState();
      setMyProfile(payload.myProfile);
      setFriends(payload.friends);
      setIncomingRequests(payload.incomingRequests);
      setOutgoingRequests(payload.outgoingRequests);
      onUnreadCountChange?.(payload.totalUnread);
      setSelectedFriendUid((prev) => {
        if (prev && payload.friends.some((f) => f.uid === prev)) return prev;
        return payload.friends[0]?.uid ?? null;
      });
      if (friendsCacheKey) {
        try {
          localStorage.setItem(
            friendsCacheKey,
            JSON.stringify({
              myProfile: payload.myProfile,
              friends: payload.friends,
              incomingRequests: payload.incomingRequests,
              outgoingRequests: payload.outgoingRequests,
            })
          );
        } catch {
          // ignore storage quota
        }
      }
    } catch (err) {
      setStateError(err instanceof Error ? err.message : 'Unable to load friends.');
    } finally {
      setLoadingState(false);
    }
  }, [account, friendsCacheKey, onUnreadCountChange]);

  useEffect(() => {
    if (!account) return;
    void syncMyPublicFriendProfile({
      uid: account.uid,
      displayName: account.displayName,
      username: account.username,
      verifiedLabel,
    })
      .catch(() => undefined)
      .finally(() => {
        void refreshFriendsState();
      });
  }, [account, verifiedLabel, refreshFriendsState]);

  // Handle incoming ?add_friend=... target
  useEffect(() => {
    if (!initialFriendTarget) return;
    const parsed = parseFriendQrPayload(initialFriendTarget);
    if (parsed) {
      setPaneTab('add');
      setSearchInput(parsed);
      setRequestNotice(null);
      setRequestError(null);
      if (account) {
        setSearching(true);
        void lookupFriendsByQuery(parsed)
          .then((matches) => {
            setLookupMatches(matches);
            setLookupAttempted(true);
          })
          .catch(() => undefined)
          .finally(() => setSearching(false));
      }
    }
    onConsumeInitialTarget?.();
  }, [initialFriendTarget, account, onConsumeInitialTarget]);

  // Load selected friend conversation
  const loadConversation = useCallback(
    async (friendUid: string) => {
      if (!account || !friendUid) return;
      setLoadingMessages(true);
      setChatError(null);
      try {
        const res = await fetchFriendMessages(friendUid);
        setMessages(res.messages);
        setFriends((prev) =>
          prev.map((f) => (f.uid === friendUid ? { ...f, unreadCount: 0 } : f))
        );
      } catch (err) {
        setChatError(err instanceof Error ? err.message : 'Unable to load messages.');
      } finally {
        setLoadingMessages(false);
      }
    },
    [account]
  );

  useEffect(() => {
    if (selectedFriendUid) {
      setConfirmRemoveUid(null);
      void loadConversation(selectedFriendUid);
    } else {
      setMessages([]);
    }
  }, [selectedFriendUid, loadConversation]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, selectedFriendUid]);

  // React to live WebSocket signals
  useEffect(() => {
    if (!lastSocketSignal || !account) return;

    if (lastSocketSignal.type === 'friend_state_changed') {
      void refreshFriendsState();
      return;
    }

    if (lastSocketSignal.type === 'presence' && lastSocketSignal.uid) {
      setFriends((prev) =>
        prev.map((f) =>
          f.uid === lastSocketSignal.uid ? { ...f, online: Boolean(lastSocketSignal.online) } : f
        )
      );
      return;
    }

    if (lastSocketSignal.type === 'typing' && lastSocketSignal.fromUid) {
      const uid = lastSocketSignal.fromUid;
      setTypingByUid((prev) => ({ ...prev, [uid]: Boolean(lastSocketSignal.isTyping) }));
      return;
    }

    if (lastSocketSignal.type === 'friend_message' && lastSocketSignal.message) {
      const msg = lastSocketSignal.message;
      const otherUid = msg.senderUid === account.uid ? msg.recipientUid : msg.senderUid;
      const isViewingThread = otherUid === selectedFriendUid && paneTab !== 'qr';
      if (otherUid === selectedFriendUid) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === msg.id)) return prev;
          return [...prev, msg];
        });
        setTypingByUid((prev) => ({ ...prev, [otherUid]: false }));
      }
      setFriends((prev) => {
        const next = prev.map((f) => {
          if (f.uid !== otherUid) return f;
          return {
            ...f,
            lastMessageText: msg.text,
            lastMessageCategory: msg.category,
            lastMessageAtMs: msg.createdAtMs,
            unreadCount:
              msg.recipientUid === account.uid && !isViewingThread ? f.unreadCount + 1 : 0,
          };
        });
        const totalUnread = next.reduce((sum, item) => sum + item.unreadCount, 0);
        onUnreadCountChange?.(totalUnread);
        return [...next].sort((a, b) => (b.lastMessageAtMs || 0) - (a.lastMessageAtMs || 0));
      });
    }
  }, [
    lastSocketSignal,
    account,
    selectedFriendUid,
    paneTab,
    refreshFriendsState,
    onUnreadCountChange,
  ]);

  // Generate QR code image whenever user profile updates
  const myQrIdentifier = useMemo(() => {
    const uname = myProfile?.username || account?.username;
    if (uname) return `@${uname}`;
    return account?.uid || '';
  }, [myProfile?.username, account?.username, account?.uid]);

  const myInviteUrl = useMemo(() => {
    const target = (myProfile?.username || account?.username || account?.uid || '').trim();
    if (!target) return '';
    return `${window.location.origin}/?add_friend=${encodeURIComponent(target)}`;
  }, [myProfile?.username, account?.username, account?.uid]);

  useEffect(() => {
    if (!myInviteUrl) {
      setQrDataUrl('');
      return;
    }
    let active = true;
    void QRCode.toDataURL(myInviteUrl, {
      width: 240,
      margin: 2,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then((url: string) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [myInviteUrl]);

  const handleLookupSubmit = async (e?: FormEvent) => {
    e?.preventDefault();
    const cleaned = parseFriendQrPayload(searchInput);
    if (cleaned.length < 2) {
      setRequestError('Enter at least 2 characters of a @username or paste a friend QR code.');
      return;
    }
    setSearching(true);
    setRequestError(null);
    setRequestNotice(null);
    try {
      const matches = await lookupFriendsByQuery(cleaned);
      setLookupMatches(matches);
      setLookupAttempted(true);
    } catch (err) {
      setRequestError(err instanceof Error ? err.message : 'Unable to search friends.');
    } finally {
      setSearching(false);
    }
  };

  const handleSendFriendRequest = async (targetIdentifier: string) => {
    const clean = parseFriendQrPayload(targetIdentifier);
    if (!clean || sendingToKey) return;
    setSendingToKey(clean);
    setRequestError(null);
    setRequestNotice(null);
    try {
      const res = await sendFriendRequest(clean);
      const label = res.targetProfile.username
        ? `@${res.targetProfile.username}`
        : res.targetProfile.displayName;
      if (res.status === 'accepted') {
        setRequestNotice(`You and ${label} are now friends! Start messaging.`);
        setSelectedFriendUid(res.targetProfile.uid);
        setPaneTab('chats');
      } else if (res.status === 'already_friends') {
        setRequestNotice(`You are already friends with ${label}.`);
        setSelectedFriendUid(res.targetProfile.uid);
        setPaneTab('chats');
      } else if (res.status === 'already_sent') {
        setRequestNotice(`Friend request to ${label} is already pending.`);
      } else {
        setRequestNotice(`Friend request sent to ${label}.`);
      }
      await refreshFriendsState();
    } catch (err) {
      setRequestError(err instanceof Error ? err.message : 'Could not add friend.');
    } finally {
      setSendingToKey(null);
    }
  };

  const handleRespondRequest = async (
    requestId: string,
    action: 'accept' | 'decline' | 'cancel'
  ) => {
    if (respondingId) return;
    setRespondingId(requestId);
    setStateError(null);
    try {
      await respondToFriendRequest(requestId, action);
      await refreshFriendsState();
    } catch (err) {
      setStateError(err instanceof Error ? err.message : 'Unable to update friend request.');
    } finally {
      setRespondingId(null);
    }
  };

  const handleRemoveFriend = async (friendUid: string) => {
    try {
      await removeFriendConnection(friendUid);
      setConfirmRemoveUid(null);
      if (selectedFriendUid === friendUid) {
        setSelectedFriendUid(null);
        setMessages([]);
      }
      await refreshFriendsState();
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to remove friend.');
    }
  };

  const processScannedQrText = useCallback(
    (rawDecoded: string) => {
      const parsed = parseFriendQrPayload(rawDecoded);
      if (!parsed) return;
      stopCameraScanner();
      setPaneTab('add');
      setSearchInput(parsed);
      setRequestError(null);
      setRequestNotice(`Scanned QR code (${parsed}). Sending friend lookup...`);
      void lookupFriendsByQuery(parsed)
        .then((matches) => {
          setLookupMatches(matches);
          setLookupAttempted(true);
          if (matches.length === 1) {
            void handleSendFriendRequest(matches[0].username || matches[0].uid);
          }
        })
        .catch(() => undefined);
    },
    [stopCameraScanner]
  );

  const startCameraScanner = async () => {
    setScannerError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setScannerError('Camera access is unavailable in this browser. Upload a QR image instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      mediaStreamRef.current = stream;
      setScannerOpen(true);

      const scanFrame = () => {
        const video = videoRef.current;
        const canvas = scanCanvasRef.current;
        if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const code = jsQR(imgData.data, imgData.width, imgData.height);
            if (code?.data) {
              processScannedQrText(code.data);
              return;
            }
          }
        }
        scanRafRef.current = window.requestAnimationFrame(scanFrame);
      };

      window.setTimeout(() => {
        if (videoRef.current && mediaStreamRef.current) {
          videoRef.current.srcObject = mediaStreamRef.current;
          void videoRef.current.play().catch(() => undefined);
          scanRafRef.current = window.requestAnimationFrame(scanFrame);
        }
      }, 60);
    } catch {
      setScannerError(
        'Camera permission was blocked. You can still upload a friend QR screenshot or paste their link below.'
      );
      stopCameraScanner();
    }
  };

  const handleQrImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setScannerError(null);
    try {
      const bitmapUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = img.naturalWidth;
          canvas.height = img.naturalHeight;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            setScannerError('Could not read uploaded QR image.');
            return;
          }
          ctx.drawImage(img, 0, 0);
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const decoded = jsQR(imageData.data, imageData.width, imageData.height);
          if (!decoded?.data) {
            setScannerError('No valid Spark friend QR code was found in that image.');
            return;
          }
          processScannedQrText(decoded.data);
        } finally {
          URL.revokeObjectURL(bitmapUrl);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(bitmapUrl);
        setScannerError('Unable to decode that image file.');
      };
      img.src = bitmapUrl;
    } catch {
      setScannerError('Could not scan QR image file.');
    }
  };

  const handleSaveUsernameInQrTab = async (e: FormEvent) => {
    e.preventDefault();
    if (!account || savingUsername) return;
    const clean = normalizeUsername(usernameDraft);
    if (!isValidUsernameFormat(clean)) {
      setUsernameErr('Username must be 3–24 characters using lowercase letters, numbers, _ or -.');
      return;
    }
    setSavingUsername(true);
    setUsernameErr(null);
    setUsernameMsg(null);
    try {
      await updateAccountProfile({
        uid: account.uid,
        displayName: account.displayName,
        nextUsername: clean,
        currentUsername: account.username,
      });
      const updated: UserAccountProfile = {
        ...account,
        username: clean,
      };
      onAccountUpdated?.(updated);
      await syncMyPublicFriendProfile({
        uid: account.uid,
        displayName: account.displayName,
        username: clean,
        verifiedLabel,
      });
      setUsernameMsg(`Saved your friend handle @${clean}! Your QR code is updated.`);
      await refreshFriendsState();
    } catch (err) {
      setUsernameErr(err instanceof Error ? err.message : 'Unable to save username right now.');
    } finally {
      setSavingUsername(false);
    }
  };

  const handleCopyInviteLink = async () => {
    if (!myInviteUrl) return;
    try {
      await navigator.clipboard.writeText(myInviteUrl);
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSendMessage = async () => {
    if (!selectedFriend || sendingMessage) return;
    const trimmed = draftText.trim();
    if (!trimmed) return;
    setSendingMessage(true);
    setChatError(null);
    onSendTypingSignal?.(selectedFriend.uid, false);
    try {
      const sent = await sendFriendMessage(selectedFriend.uid, {
        text: trimmed,
        category: draftCategory,
        studyTopic: draftCategory === 'study' ? draftStudyTopic.trim() || 'Study' : undefined,
      });
      setDraftText('');
      setMessages((prev) => (prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]));
      setFriends((prev) =>
        prev
          .map((f) =>
            f.uid === selectedFriend.uid
              ? {
                  ...f,
                  lastMessageText: sent.text,
                  lastMessageCategory: sent.category,
                  lastMessageAtMs: sent.createdAtMs,
                }
              : f
          )
          .sort((a, b) => (b.lastMessageAtMs || 0) - (a.lastMessageAtMs || 0))
      );
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Failed to send message.');
    } finally {
      setSendingMessage(false);
    }
  };

  const handleComposerChange = (value: string) => {
    setDraftText(value);
    if (!selectedFriend) return;
    onSendTypingSignal?.(selectedFriend.uid, Boolean(value.trim()));
    if (typingTimeoutRef.current !== null) {
      window.clearTimeout(typingTimeoutRef.current);
    }
    typingTimeoutRef.current = window.setTimeout(() => {
      onSendTypingSignal?.(selectedFriend.uid, false);
    }, 1800);
  };

  const handleComposerKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSendMessage();
    }
  };

  if (!account) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 text-center dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-blue-600 dark:border-slate-800 dark:bg-slate-950 dark:text-blue-400">
            <Users className="h-6 w-6" />
          </div>
          <h2 className="mt-4 font-display text-lg font-semibold text-slate-950 dark:text-white">
            Sign in to add friends &amp; message
          </h2>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
            Create or sign in to a Quora account to share your personal QR code, add classmates by @username, and message live about study or anything.
          </p>
          <button
            type="button"
            onClick={onOpenAuth}
            className="mt-5 inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700"
          >
            <LogIn className="h-4 w-4" />
            <span>Sign in or Create Account</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-slate-50/40 dark:bg-slate-950/30">
      <div className="mx-auto grid h-full min-h-0 w-full max-w-6xl flex-1 grid-cols-1 overflow-hidden md:grid-cols-[330px_1fr] md:border-x md:border-slate-200 dark:md:border-slate-800">
        {/* Left Navigation & Friends/Add/QR Pane */}
        <section
          className={`flex min-h-0 flex-col border-b border-slate-200 bg-white md:border-r md:border-b-0 dark:border-slate-800 dark:bg-slate-900 ${
            selectedFriend && paneTab === 'chats' ? 'hidden md:flex' : 'flex'
          }`}
        >
          {/* Mode Tabs */}
          <div className="border-b border-slate-200 p-3 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2 pb-2.5">
              <div>
                <h1 className="font-display text-sm font-semibold text-slate-950 dark:text-white">
                  Friends &amp; Messages
                </h1>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {wsConnected ? 'Live connection active' : 'Syncing messages'} ·{' '}
                  {account.username ? `@${account.username}` : account.displayName}
                </p>
              </div>
              {incomingRequests.length > 0 && (
                <span className="rounded bg-blue-600 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                  {incomingRequests.length} req
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-950">
              <button
                type="button"
                onClick={() => setPaneTab('chats')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
                  paneTab === 'chats'
                    ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-800 dark:text-white'
                    : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <MessageSquare className="h-3.5 w-3.5" />
                <span>Chats ({friends.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setPaneTab('add')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
                  paneTab === 'add'
                    ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-800 dark:text-white'
                    : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>Add</span>
              </button>
              <button
                type="button"
                onClick={() => setPaneTab('qr')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
                  paneTab === 'qr'
                    ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-800 dark:text-white'
                    : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <QrCode className="h-3.5 w-3.5" />
                <span>My QR</span>
              </button>
            </div>
          </div>

          {stateError && (
            <div className="border-b border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
              {stateError}
            </div>
          )}

          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            {paneTab === 'chats' && (
              <>
                {incomingRequests.length > 0 && (
                  <div className="space-y-2 rounded-xl border border-blue-200 bg-blue-50/60 p-3 dark:border-blue-900/60 dark:bg-blue-950/25">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-300">
                      Incoming Friend Requests ({incomingRequests.length})
                    </div>
                    {incomingRequests.map((req) => (
                      <div
                        key={req.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                            {req.fromName}
                          </div>
                          <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                            {req.fromUsername ? `@${req.fromUsername}` : req.fromUid}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            disabled={respondingId === req.id}
                            onClick={() => void handleRespondRequest(req.id, 'accept')}
                            className="inline-flex h-7 items-center gap-1 rounded-md bg-blue-600 px-2.5 text-[11px] font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                          >
                            <Check className="h-3 w-3" />
                            <span>Accept</span>
                          </button>
                          <button
                            type="button"
                            disabled={respondingId === req.id}
                            onClick={() => void handleRespondRequest(req.id, 'decline')}
                            aria-label="Decline request"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400 dark:hover:bg-slate-800"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {loadingState && friends.length === 0 ? (
                  <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-500 dark:text-slate-400">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Loading friends...</span>
                  </div>
                ) : friends.length === 0 ? (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5 text-center dark:border-slate-800 dark:bg-slate-950/60">
                    <Users className="mx-auto h-6 w-6 text-slate-400" />
                    <p className="mt-2 text-xs font-medium text-slate-800 dark:text-slate-200">
                      No friends added yet
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      Add a friend by their @username or scan their QR code to message about study or anything.
                    </p>
                    <div className="mt-3 flex justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPaneTab('add')}
                        className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                      >
                        Add Friend
                      </button>
                      <button
                        type="button"
                        onClick={() => setPaneTab('qr')}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                      >
                        My QR Code
                      </button>
                    </div>
                  </div>
                ) : (
                  <ul className="space-y-1.5">
                    {friends.map((friend) => {
                      const active = friend.uid === selectedFriendUid;
                      return (
                        <li key={friend.pairId}>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedFriendUid(friend.uid);
                              setPaneTab('chats');
                            }}
                            className={`flex w-full items-start gap-2.5 rounded-xl border p-2.5 text-left transition-colors ${
                              active
                                ? 'border-blue-600 bg-blue-50/60 dark:border-blue-500 dark:bg-blue-950/30'
                                : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950/60 dark:hover:bg-slate-800/60'
                            }`}
                          >
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-xs font-semibold text-white dark:bg-slate-100 dark:text-slate-900">
                              {(friend.displayName || friend.username || 'F').slice(0, 1).toUpperCase()}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-1.5">
                                <div className="flex min-w-0 items-center gap-1">
                                  <span className="truncate text-xs font-semibold text-slate-950 dark:text-white">
                                    {friend.displayName}
                                  </span>
                                  {friend.verifiedLabel && (
                                    <VerifiedBadge
                                      label={friend.verifiedLabel}
                                      className="h-3.5 w-3.5 shrink-0"
                                    />
                                  )}
                                </div>
                                {friend.unreadCount > 0 && (
                                  <span className="rounded bg-blue-600 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                                    {friend.unreadCount}
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                                <span className="truncate">
                                  {friend.username ? `@${friend.username}` : 'Friend'}
                                </span>
                                <span>·</span>
                                <span
                                  className={
                                    friend.online
                                      ? 'font-medium text-emerald-600 dark:text-emerald-400'
                                      : 'text-slate-400 dark:text-slate-500'
                                  }
                                >
                                  {friend.online ? 'Online' : 'Offline'}
                                </span>
                              </div>
                              {friend.lastMessageText && (
                                <p className="mt-1 truncate text-[11px] text-slate-600 dark:text-slate-300">
                                  {friend.lastMessageCategory === 'study' ? '[Study] ' : ''}
                                  {friend.lastMessageText}
                                </p>
                              )}
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </>
            )}

            {paneTab === 'add' && (
              <div className="space-y-4">
                <form onSubmit={handleLookupSubmit} className="space-y-2">
                  <label
                    htmlFor="friend-username-search"
                    className="block text-xs font-semibold text-slate-900 dark:text-white"
                  >
                    Add by Username or QR Link
                  </label>
                  <div className="flex gap-1.5">
                    <div className="relative flex-1">
                      <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                      <input
                        id="friend-username-search"
                        type="text"
                        value={searchInput}
                        onChange={(e) => setSearchInput(e.target.value)}
                        placeholder="@username or invite link"
                        className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-2.5 pl-8 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={searching}
                      className="inline-flex items-center justify-center rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
                    >
                      {searching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Find'}
                    </button>
                  </div>
                </form>

                {/* QR Scanner Controls */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5 dark:border-slate-800 dark:bg-slate-950/60">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    Scan Friend&apos;s QR Code
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        scannerOpen ? stopCameraScanner() : void startCameraScanner()
                      }
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Camera className="h-3.5 w-3.5" />
                      <span>{scannerOpen ? 'Stop Camera' : 'Scan Camera'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => qrUploadInputRef.current?.click()}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>Upload QR Image</span>
                    </button>
                    <input
                      ref={qrUploadInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleQrImageUpload}
                      className="hidden"
                    />
                  </div>

                  {scannerOpen && (
                    <div className="overflow-hidden rounded-lg border border-slate-300 bg-black dark:border-slate-700">
                      <video
                        ref={videoRef}
                        muted
                        playsInline
                        className="h-44 w-full object-cover"
                      />
                      <canvas ref={scanCanvasRef} className="hidden" />
                    </div>
                  )}

                  {scannerError && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
                      {scannerError}
                    </div>
                  )}
                </div>

                {requestError && (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                    {requestError}
                  </div>
                )}

                {requestNotice && (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                    {requestNotice}
                  </div>
                )}

                {lookupAttempted && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Matching Spark Accounts
                    </div>
                    {lookupMatches.length === 0 ? (
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                        No account matched &ldquo;{searchInput}&rdquo;. Make sure they set a username or shared their QR code.
                      </div>
                    ) : (
                      lookupMatches.map((match) => {
                        const alreadyFriend = friends.some((f) => f.uid === match.uid);
                        const pendingOut = outgoingRequests.some((r) => r.toUid === match.uid);
                        const key = match.username || match.uid;
                        return (
                          <div
                            key={match.uid}
                            className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-950"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1">
                                <span className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                                  {match.displayName}
                                </span>
                                {match.verifiedLabel && (
                                  <VerifiedBadge
                                    label={match.verifiedLabel}
                                    className="h-3.5 w-3.5 shrink-0"
                                  />
                                )}
                              </div>
                              <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                                {match.username ? `@${match.username}` : match.uid}
                              </div>
                            </div>
                            {alreadyFriend ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedFriendUid(match.uid);
                                  setPaneTab('chats');
                                }}
                                className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200"
                              >
                                Message
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={pendingOut || sendingToKey === key}
                                onClick={() => void handleSendFriendRequest(key)}
                                className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                              >
                                {sendingToKey === key ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <UserPlus className="h-3 w-3" />
                                )}
                                <span>{pendingOut ? 'Requested' : 'Add Friend'}</span>
                              </button>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                )}

                {outgoingRequests.length > 0 && (
                  <div className="space-y-1.5 border-t border-slate-200 pt-3 dark:border-slate-800">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Sent Requests ({outgoingRequests.length})
                    </div>
                    {outgoingRequests.map((req) => (
                      <div
                        key={req.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 dark:border-slate-800 dark:bg-slate-950"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-medium text-slate-800 dark:text-slate-200">
                            {req.toName}
                          </div>
                          <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                            {req.toUsername ? `@${req.toUsername}` : req.toUid}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={respondingId === req.id}
                          onClick={() => void handleRespondRequest(req.id, 'cancel')}
                          className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                        >
                          Cancel
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {paneTab === 'qr' && (
              <div className="space-y-4">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-center dark:border-slate-800 dark:bg-slate-950/60">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    My Friend QR Code
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Friends can scan this QR code or type{' '}
                    <strong className="text-slate-800 dark:text-slate-200">
                      {myQrIdentifier}
                    </strong>{' '}
                    to add you.
                  </p>

                  <div className="mx-auto mt-3 inline-flex rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700">
                    {qrDataUrl ? (
                      <img
                        src={qrDataUrl}
                        alt={`QR code for ${myQrIdentifier}`}
                        className="h-44 w-44"
                      />
                    ) : (
                      <div className="flex h-44 w-44 items-center justify-center text-xs text-slate-400">
                        Generating QR...
                      </div>
                    )}
                  </div>

                  <div className="mt-3 flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyInviteLink()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      {copiedInvite ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>{copiedInvite ? 'Copied Link' : 'Copy Invite Link'}</span>
                    </button>
                    {qrDataUrl && (
                      <a
                        href={qrDataUrl}
                        download={`spark-friend-${account.username || account.uid}.png`}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Save PNG</span>
                      </a>
                    )}
                  </div>
                </div>

                <form
                  onSubmit={handleSaveUsernameInQrTab}
                  className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5 dark:border-slate-800 dark:bg-slate-950/60"
                >
                  <label
                    htmlFor="my-qr-username-input"
                    className="block text-xs font-semibold text-slate-900 dark:text-white"
                  >
                    Your @Username Handle
                  </label>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {account.username
                      ? 'Update your @username anytime so friends find you easily.'
                      : 'Pick a @username so classmates can add you without scanning a QR.'}
                  </p>
                  <div className="flex gap-1.5">
                    <input
                      id="my-qr-username-input"
                      type="text"
                      value={usernameDraft}
                      onChange={(e) => setUsernameDraft(e.target.value)}
                      placeholder="e.g. alex_math"
                      className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                    <button
                      type="submit"
                      disabled={savingUsername}
                      className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                      {savingUsername ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Save'}
                    </button>
                  </div>
                  {usernameErr && (
                    <div className="text-[11px] text-red-600 dark:text-red-400">{usernameErr}</div>
                  )}
                  {usernameMsg && (
                    <div className="text-[11px] text-emerald-600 dark:text-emerald-400">
                      {usernameMsg}
                    </div>
                  )}
                </form>
              </div>
            )}
          </div>
        </section>

        {/* Right Pane: Real-Time Direct Chat (Study or Anything) */}
        <section
          className={`flex min-h-0 flex-1 flex-col bg-slate-50/50 dark:bg-slate-950/40 ${
            !selectedFriend && paneTab !== 'chats' ? 'hidden md:flex' : 'flex'
          }`}
        >
          {!selectedFriend ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                <MessageSquare className="h-6 w-6" />
              </div>
              <h2 className="mt-3 font-display text-base font-semibold text-slate-900 dark:text-white">
                Message friends about study or anything
              </h2>
              <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
                Select a friend on the left or add someone using their @username or QR code to start real-time messaging.
              </p>
            </div>
          ) : (
            <>
              {/* Friend Conversation Header */}
              <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex min-w-0 items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setSelectedFriendUid(null)}
                    className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 md:hidden dark:border-slate-700 dark:text-slate-300"
                  >
                    Back
                  </button>
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-xs font-semibold text-white">
                    {(selectedFriend.displayName || 'F').slice(0, 1).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1">
                      <span className="truncate font-display text-sm font-semibold text-slate-950 dark:text-white">
                        {selectedFriend.displayName}
                      </span>
                      {selectedFriend.verifiedLabel && (
                        <VerifiedBadge
                          label={selectedFriend.verifiedLabel}
                          className="h-3.5 w-3.5 shrink-0"
                        />
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {selectedFriend.username ? `@${selectedFriend.username} · ` : ''}
                      {typingByUid[selectedFriend.uid]
                        ? 'Typing...'
                        : selectedFriend.online
                          ? 'Online now'
                          : 'Offline'}
                    </div>
                  </div>
                </div>

                {confirmRemoveUid === selectedFriend.uid ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleRemoveFriend(selectedFriend.uid)}
                      className="rounded-lg bg-red-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-700"
                    >
                      Confirm Remove
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmRemoveUid(null)}
                      className="rounded-lg border border-slate-200 px-2 py-1 text-xs text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmRemoveUid(selectedFriend.uid)}
                    aria-label="Remove friend"
                    title="Remove friend"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>

              {/* Messages List */}
              <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
                {loadingMessages && messages.length === 0 ? (
                  <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-500 dark:text-slate-400">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Loading messages...</span>
                  </div>
                ) : messages.length === 0 ? (
                  <div className="mx-auto max-w-sm rounded-xl border border-slate-200 bg-white p-5 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                    Say hello or tag a message as <strong className="text-slate-800 dark:text-slate-200">Study</strong> to share homework questions, coding problems, or notes.
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isMine = msg.senderUid === account.uid;
                    const isStudy = msg.category === 'study';
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          className={`max-w-[82%] rounded-xl px-3.5 py-2.5 text-sm ${
                            isMine
                              ? 'bg-blue-600 text-white'
                              : 'border border-slate-200 bg-white text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {isStudy && (
                            <div
                              className={`mb-1.5 flex items-center justify-between gap-2 border-b pb-1 text-[11px] font-semibold ${
                                isMine
                                  ? 'border-blue-500/60 text-blue-100'
                                  : 'border-slate-200 text-blue-600 dark:border-slate-800 dark:text-blue-400'
                              }`}
                            >
                              <span className="inline-flex items-center gap-1">
                                <BookOpen className="h-3 w-3" />
                                <span>Study · {msg.studyTopic || 'Notes'}</span>
                              </span>
                              {onAskSparkInStudy && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onAskSparkInStudy(
                                      `Help us study this (${msg.studyTopic || 'Study'}): "${msg.text}"`
                                    )
                                  }
                                  className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                                    isMine
                                      ? 'bg-blue-700/70 text-white hover:bg-blue-800'
                                      : 'bg-blue-50 text-blue-700 hover:bg-blue-100 dark:bg-blue-950/60 dark:text-blue-300'
                                  }`}
                                >
                                  <Sparkles className="h-2.5 w-2.5" />
                                  <span>Ask SparkAI</span>
                                </button>
                              )}
                            </div>
                          )}
                          <p className="whitespace-pre-wrap break-words leading-relaxed">{msg.text}</p>
                        </div>
                        <span className="mt-1 px-1 text-[10px] text-slate-400 tabular-nums">
                          {new Date(msg.createdAtMs).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {chatError && (
                <div className="mx-4 mb-2 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                  {chatError}
                </div>
              )}

              {/* Message Composer (General Anything OR Study Topic) */}
              <div className="border-t border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-950">
                    <button
                      type="button"
                      onClick={() => setDraftCategory('general')}
                      className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        draftCategory === 'general'
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      General
                    </button>
                    <button
                      type="button"
                      onClick={() => setDraftCategory('study')}
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        draftCategory === 'study'
                          ? 'bg-blue-600 text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <BookOpen className="h-3 w-3" />
                      <span>Study</span>
                    </button>
                  </div>

                  {draftCategory === 'study' && (
                    <div className="flex flex-wrap items-center gap-1">
                      {STUDY_TOPICS.map((topic) => (
                        <button
                          key={topic}
                          type="button"
                          onClick={() => setDraftStudyTopic(topic)}
                          className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                            draftStudyTopic === topic
                              ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/40 dark:text-blue-300'
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                          }`}
                        >
                          {topic}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-end gap-2">
                  <textarea
                    rows={1}
                    value={draftText}
                    onChange={(e) => handleComposerChange(e.target.value)}
                    onKeyDown={handleComposerKeyDown}
                    placeholder={
                      draftCategory === 'study'
                        ? `Message @${selectedFriend.username || selectedFriend.displayName} about ${draftStudyTopic}...`
                        : `Message @${selectedFriend.username || selectedFriend.displayName} about anything...`
                    }
                    className="max-h-32 min-h-[38px] flex-1 resize-none rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:placeholder:text-slate-500"
                  />
                  <button
                    type="button"
                    disabled={sendingMessage || !draftText.trim()}
                    onClick={() => void handleSendMessage()}
                    aria-label="Send message"
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-600"
                  >
                    {sendingMessage ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
