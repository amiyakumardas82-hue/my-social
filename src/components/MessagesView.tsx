import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  ArrowLeft,
  ArrowUp,
  CheckCheck,
  ImagePlus,
  Loader2,
  MessageCircle,
  Mic,
  Phone,
  Plus,
  Square,
  Users,
  Video,
  X,
} from 'lucide-react';
import {
  createGroupConversation,
  markConversationRead,
  sendConversationMessage,
  toggleMessageReaction,
} from '../lib/communityApi';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { triggerHaptic } from '../lib/haptics';
import { saveAudioToFirestore, useResolvedMediaUrl } from '../lib/mediaStore';
import { sendDirectMessage, uploadMediaFile } from '../lib/socialApi';
import {
  ConversationItem,
  formatRelativeTime,
  getConversationId,
  isUserOnline,
  LIMITS,
  MessageItem,
  UserProfile,
} from '../types/social';
import { Avatar } from './Avatar';
import { ResolvedImage } from './ResolvedImage';

const QUICK_REACTIONS = ['❤️', '👍', '😂', '😮'];

function VoiceBubble({ url }: { url: string }) {
  const resolved = useResolvedMediaUrl(url);
  if (!resolved) {
    return <span className="text-xs opacity-70">Loading voice note…</span>;
  }
  return (
    <audio
      controls
      src={resolved}
      className="h-9 w-52 max-w-full"
    />
  );
}

interface MessagesViewProps {
  currentUser: UserProfile;
  users: UserProfile[];
  conversations: ConversationItem[];
  initialPeerUid?: string | null;
  onClearInitialPeer?: () => void;
  onOpenProfile: (uid: string) => void;
  onStartCall?: (peer: UserProfile, mode: 'audio' | 'video') => void;
}

export function MessagesView({
  currentUser,
  users,
  conversations,
  initialPeerUid,
  onClearInitialPeer,
  onOpenProfile,
  onStartCall,
}: MessagesViewProps) {
  const [selectedConvId, setSelectedConvId] = useState<string | null>(null);
  const [selectedPeerUid, setSelectedPeerUid] = useState<string | null>(initialPeerUid || null);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [chatError, setChatError] = useState('');
  const [showNewPicker, setShowNewPicker] = useState(false);
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [groupTitle, setGroupTitle] = useState('');
  const [groupMembers, setGroupMembers] = useState<string[]>([]);
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [activeMsgMenu, setActiveMsgMenu] = useState<string | null>(null);

  // Voice recording state
  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);

  const fileRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (initialPeerUid) {
      setSelectedPeerUid(initialPeerUid);
      setSelectedConvId(getConversationId(currentUser.uid, initialPeerUid));
      onClearInitialPeer?.();
    }
  }, [initialPeerUid, currentUser.uid, onClearInitialPeer]);

  const userMap = useMemo(() => {
    const map = new Map<string, UserProfile>();
    for (const u of users) map.set(u.uid, u);
    map.set(currentUser.uid, currentUser);
    return map;
  }, [users, currentUser]);

  const otherUsers = useMemo(
    () => users.filter((u) => u.uid !== currentUser.uid),
    [users, currentUser.uid],
  );

  const activeConv = useMemo(
    () => (selectedConvId ? conversations.find((c) => c.id === selectedConvId) ?? null : null),
    [conversations, selectedConvId],
  );

  const isGroup = Boolean(activeConv?.isGroup);
  const selectedPeer = !isGroup && selectedPeerUid ? userMap.get(selectedPeerUid) ?? null : null;
  const activeParticipantIds = activeConv
    ? activeConv.participantIds
    : selectedPeerUid
      ? [currentUser.uid, selectedPeerUid]
      : [];

  useEffect(() => {
    if (!selectedConvId || !activeConv) {
      setMessages([]);
      setLoadingMsgs(false);
      return;
    }

    setLoadingMsgs(true);
    void markConversationRead(selectedConvId, currentUser.uid);

    const path = `conversations/${selectedConvId}/messages`;
    const q = query(
      collection(db, path),
      where('conversationId', '==', selectedConvId),
      limit(80),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<MessageItem, 'id'>) }))
          .sort((a, b) => (a.createdAt?.toMillis() ?? Date.now()) - (b.createdAt?.toMillis() ?? Date.now()));
        setMessages(list);
        setLoadingMsgs(false);
        void markConversationRead(selectedConvId, currentUser.uid);
        window.setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
      },
      (err) => {
        setLoadingMsgs(false);
        handleFirestoreError(err, OperationType.LIST, path);
      },
    );
    return unsub;
  }, [selectedConvId, Boolean(activeConv), currentUser.uid]);

  useEffect(() => {
    return () => {
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      mediaRecorderRef.current?.stream.getTracks().forEach((t) => t.stop());
    };
  }, []);

  async function ensureConvAndSend(payload: {
    text: string;
    mediaType?: 'text' | 'image' | 'video' | 'audio';
    mediaUrl?: string;
  }) {
    if (!selectedConvId) return;
    if (!activeConv && selectedPeerUid && (!payload.mediaType || payload.mediaType === 'text')) {
      await sendDirectMessage(currentUser, selectedPeerUid, payload.text);
      return;
    }
    if (!activeConv && selectedPeerUid) {
      // Create 1:1 thread cleanly before attaching media
      await sendDirectMessage(currentUser, selectedPeerUid, payload.text || 'Shared media');
    }
    await sendConversationMessage(currentUser, selectedConvId, activeParticipantIds, payload);
  }

  async function handleSend(e: FormEvent) {
    e.preventDefault();
    if (!selectedConvId || !draft.trim() || sending) return;
    triggerHaptic('light');
    const text = draft.trim();
    setDraft('');
    setChatError('');
    setSending(true);
    try {
      await ensureConvAndSend({ text, mediaType: 'text' });
    } catch (err) {
      setDraft(text);
      setChatError(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setSending(false);
    }
  }

  async function handleMediaPick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !selectedConvId) return;
    const isVideo = file.type.startsWith('video/');
    const isImage = file.type.startsWith('image/');
    if (!isVideo && !isImage) {
      setChatError('Choose an image or video file.');
      return;
    }
    setUploadingMedia(true);
    setChatError('');
    try {
      const url = await uploadMediaFile(currentUser.uid, file, 'posts');
      await ensureConvAndSend({
        text: '',
        mediaType: isVideo ? 'video' : 'image',
        mediaUrl: url,
      });
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Media upload failed.');
    } finally {
      setUploadingMedia(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function handleToggleRecording() {
    if (!selectedConvId) return;
    if (recording) {
      mediaRecorderRef.current?.stop();
      setRecording(false);
      if (recordTimerRef.current) {
        window.clearInterval(recordTimerRef.current);
        recordTimerRef.current = null;
      }
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setChatError('Voice recording is not supported in this browser.');
      return;
    }

    setChatError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 200) return;
        setUploadingMedia(true);
        void saveAudioToFirestore(currentUser.uid, blob)
          .then((audioUrl) =>
            ensureConvAndSend({ text: '', mediaType: 'audio', mediaUrl: audioUrl }),
          )
          .catch((err) => {
            setChatError(err instanceof Error ? err.message : 'Voice note upload failed.');
          })
          .finally(() => {
            setUploadingMedia(false);
            setRecordSec(0);
          });
      };

      recorder.start();
      setRecording(true);
      setRecordSec(0);
      triggerHaptic('medium');
      recordTimerRef.current = window.setInterval(() => {
        setRecordSec((prev) => {
          if (prev >= 18) {
            mediaRecorderRef.current?.stop();
            setRecording(false);
            if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
            recordTimerRef.current = null;
          }
          return prev + 1;
        });
      }, 1000);
    } catch {
      setChatError('Microphone permission denied.');
    }
  }

  async function handleCreateGroup(e: FormEvent) {
    e.preventDefault();
    if (!groupTitle.trim() || groupMembers.length === 0 || creatingGroup) return;
    setCreatingGroup(true);
    setChatError('');
    try {
      const convId = await createGroupConversation(currentUser, groupTitle.trim(), groupMembers);
      setShowGroupModal(false);
      setGroupTitle('');
      setGroupMembers([]);
      setSelectedPeerUid(null);
      setSelectedConvId(convId);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Could not create group.');
    } finally {
      setCreatingGroup(false);
    }
  }

  const peerReadMillis =
    selectedPeerUid && activeConv?.readBy?.[selectedPeerUid]
      ? activeConv.readBy[selectedPeerUid]!.toMillis()
      : 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      className="grid min-h-[72dvh] overflow-hidden rounded-[32px] ios-glass lg:grid-cols-12"
    >
      {/* Conversation List */}
      <div
        className={`flex flex-col border-black/8 dark:border-white/10 lg:col-span-5 lg:border-r ${
          selectedConvId ? 'hidden lg:flex' : 'flex'
        }`}
      >
        <div className="flex items-center justify-between border-b border-black/8 dark:border-white/10 px-5 py-4">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-[#111113] dark:text-white">
              Messages
            </h2>
            <p className="text-xs text-[#6E6E73] dark:text-[#98989F] tabular-nums">
              {conversations.length} {conversations.length === 1 ? 'thread' : 'threads'}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setShowGroupModal(true);
              }}
              aria-label="New group chat"
              title="New group chat"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-black/6 dark:bg-white/10 text-[#111113] dark:text-white cursor-pointer"
            >
              <Users className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setShowNewPicker((v) => !v);
              }}
              aria-label="New message"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-black/6 dark:bg-white/10 text-[#111113] dark:text-white cursor-pointer"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        </div>

        {showNewPicker && (
          <div className="border-b border-black/8 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.03] p-3 space-y-1 max-h-56 overflow-y-auto">
            <div className="px-2 pb-1 text-xs font-medium text-[#6E6E73] dark:text-[#98989F]">
              New message
            </div>
            {otherUsers.length === 0 ? (
              <div className="px-2 py-3 text-xs text-[#8E8E93]">No other members yet.</div>
            ) : (
              otherUsers.map((person) => (
                <button
                  key={person.uid}
                  type="button"
                  onClick={() => {
                    setSelectedPeerUid(person.uid);
                    setSelectedConvId(getConversationId(currentUser.uid, person.uid));
                    setShowNewPicker(false);
                  }}
                  className="flex w-full items-center gap-3 rounded-2xl px-2.5 py-2 text-left hover:bg-black/5 dark:hover:bg-white/8 cursor-pointer"
                >
                  <Avatar name={person.displayName} src={person.avatarUrl} size="sm" />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-[#111113] dark:text-white">
                      {person.displayName}
                    </div>
                    <div className="truncate text-xs text-[#6E6E73] dark:text-[#98989F]">
                      @{person.username}
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        )}

        <div className="flex-1 overflow-y-auto divide-y divide-black/6 dark:divide-white/8">
          {conversations.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-10 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-black/5 dark:bg-white/10 text-[#6E6E73] dark:text-[#98989F]">
                <MessageCircle className="h-5 w-5" />
              </div>
              <p className="mt-3 text-sm font-semibold text-[#111113] dark:text-white">
                No messages yet
              </p>
              <p className="mt-1 text-xs text-[#6E6E73] dark:text-[#98989F]">
                Tap + for a DM or the group icon to create a group chat.
              </p>
            </div>
          ) : (
            conversations.map((conv) => {
              const peerUid = conv.participantIds.find((id) => id !== currentUser.uid) ?? '';
              const peer = conv.isGroup ? null : userMap.get(peerUid);
              const active = selectedConvId === conv.id;
              const online = peer ? isUserOnline(peer.lastActiveAt) : false;
              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setSelectedConvId(conv.id);
                    setSelectedPeerUid(conv.isGroup ? null : peerUid);
                  }}
                  className={`flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#7C3AED]/10 dark:bg-[#7C3AED]/18'
                      : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="relative shrink-0">
                    {conv.isGroup ? (
                      <div className="flex h-11 w-11 items-center justify-center rounded-full accent-surface text-white">
                        <Users className="h-5 w-5" />
                      </div>
                    ) : (
                      <Avatar
                        name={peer?.displayName || 'Member'}
                        src={peer?.avatarUrl}
                        size="md"
                        accentTheme={peer?.accentTheme}
                      />
                    )}
                    {online && (
                      <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full bg-emerald-500 border-2 border-white dark:border-[#18181C]" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[15px] font-semibold text-[#111113] dark:text-white">
                        {conv.isGroup ? conv.title || 'Group chat' : peer?.displayName || 'Member'}
                      </span>
                      <span className="shrink-0 text-[11px] text-[#8E8E93] tabular-nums">
                        {formatRelativeTime(conv.updatedAt)}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-[#6E6E73] dark:text-[#98989F]">
                      {conv.lastSenderId === currentUser.uid ? 'You: ' : ''}
                      {conv.lastMessageText || 'Say hello'}
                    </p>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Chat Pane */}
      <div
        className={`flex flex-col lg:col-span-7 ${
          selectedConvId ? 'flex' : 'hidden lg:flex'
        }`}
      >
        {!selectedConvId ? (
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full accent-surface text-white shadow-md">
              <MessageCircle className="h-5 w-5" />
            </div>
            <h3 className="mt-4 text-base font-semibold text-[#111113] dark:text-white">
              Direct & Group Messages
            </h3>
            <p className="mt-1 max-w-xs text-xs leading-relaxed text-[#6E6E73] dark:text-[#98989F]">
              Send text, photos, videos, voice notes, reactions, or start a live WebRTC call.
            </p>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-3 border-b border-black/8 dark:border-white/10 px-4 py-3 ios-glass-bar">
              <div className="flex min-w-0 items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedConvId(null);
                    setSelectedPeerUid(null);
                  }}
                  aria-label="Back to conversations"
                  className="flex h-9 w-9 items-center justify-center rounded-full text-[#7C3AED] dark:text-[#A78BFA] hover:bg-black/5 dark:hover:bg-white/10 lg:hidden cursor-pointer"
                >
                  <ArrowLeft className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!isGroup && selectedPeerUid) onOpenProfile(selectedPeerUid);
                  }}
                  className="flex min-w-0 items-center gap-3 text-left cursor-pointer"
                >
                  {isGroup ? (
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full accent-surface text-white">
                      <Users className="h-4 w-4" />
                    </div>
                  ) : (
                    <div className="relative shrink-0">
                      <Avatar
                        name={selectedPeer?.displayName || 'Member'}
                        src={selectedPeer?.avatarUrl}
                        size="sm"
                        accentTheme={selectedPeer?.accentTheme}
                      />
                      {selectedPeer && isUserOnline(selectedPeer.lastActiveAt) && (
                        <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-500 border border-white dark:border-[#18181C]" />
                      )}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="truncate text-[15px] font-semibold text-[#111113] dark:text-white">
                      {isGroup
                        ? activeConv?.title || 'Group chat'
                        : selectedPeer?.displayName || 'Member'}
                    </div>
                    <div className="truncate text-xs text-[#6E6E73] dark:text-[#98989F]">
                      {isGroup
                        ? `${activeParticipantIds.length} members`
                        : selectedPeer && isUserOnline(selectedPeer.lastActiveAt)
                          ? 'Online'
                          : `@${selectedPeer?.username || 'member'}`}
                    </div>
                  </div>
                </button>
              </div>

              {!isGroup && selectedPeer && onStartCall && (
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onStartCall(selectedPeer, 'audio')}
                    aria-label="Start voice call"
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-black/5 dark:bg-white/10 text-[#111113] dark:text-white hover:bg-[#7C3AED]/15 cursor-pointer"
                  >
                    <Phone className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartCall(selectedPeer, 'video')}
                    aria-label="Start video call"
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-black/5 dark:bg-white/10 text-[#111113] dark:text-white hover:bg-[#7C3AED]/15 cursor-pointer"
                  >
                    <Video className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-5 space-y-3 max-h-[54dvh] lg:max-h-none">
              {loadingMsgs ? (
                <div className="flex justify-center py-10">
                  <Loader2 className="h-5 w-5 animate-spin text-[#7C3AED]" />
                </div>
              ) : messages.length === 0 ? (
                <div className="py-12 text-center text-xs text-[#8E8E93]">
                  Start the conversation below.
                </div>
              ) : (
                messages.map((msg, idx) => {
                  const mine = msg.senderId === currentUser.uid;
                  const reactionValues = Object.values(msg.reactions || {});
                  const isLastMine =
                    mine &&
                    idx === messages.length - 1 &&
                    !isGroup &&
                    peerReadMillis > 0 &&
                    (msg.createdAt?.toMillis() ?? 0) <= peerReadMillis;

                  return (
                    <div
                      key={msg.id}
                      className={`group flex flex-col ${mine ? 'items-end' : 'items-start'}`}
                    >
                      {isGroup && !mine && msg.senderName && (
                        <span className="mb-0.5 px-2 text-[10px] font-medium text-[#6E6E73] dark:text-[#98989F]">
                          {msg.senderName}
                        </span>
                      )}

                      <div className="relative max-w-[82%]">
                        <button
                          type="button"
                          onClick={() =>
                            setActiveMsgMenu((cur) => (cur === msg.id ? null : msg.id))
                          }
                          className={`block w-full text-left px-3.5 py-2.5 text-[15px] leading-snug break-words cursor-pointer ${
                            mine
                              ? 'accent-surface text-white rounded-[22px] rounded-br-[6px] shadow-sm'
                              : 'bg-[#E9E9EB] dark:bg-[#2C2C30] text-[#111113] dark:text-[#F5F5F7] rounded-[22px] rounded-bl-[6px]'
                          }`}
                        >
                          {msg.mediaType === 'image' && msg.mediaUrl && (
                            <ResolvedImage
                              src={msg.mediaUrl}
                              alt="Shared photo"
                              className="mb-1.5 max-h-60 w-full rounded-2xl object-cover"
                            />
                          )}
                          {msg.mediaType === 'video' && msg.mediaUrl && (
                            <video
                              src={msg.mediaUrl}
                              controls
                              playsInline
                              className="mb-1.5 max-h-60 w-full rounded-2xl bg-black"
                            />
                          )}
                          {msg.mediaType === 'audio' && msg.mediaUrl && (
                            <VoiceBubble url={msg.mediaUrl} />
                          )}
                          {msg.text && <span>{msg.text}</span>}
                        </button>

                        {activeMsgMenu === msg.id && (
                          <div
                            className={`absolute -top-10 z-20 flex items-center gap-1 rounded-full border border-black/10 dark:border-white/15 bg-white/95 dark:bg-[#1C1C22]/95 px-2 py-1 shadow-lg backdrop-blur-xl ${
                              mine ? 'right-0' : 'left-0'
                            }`}
                          >
                            {QUICK_REACTIONS.map((emoji) => (
                              <button
                                key={emoji}
                                type="button"
                                onClick={() => {
                                  setActiveMsgMenu(null);
                                  triggerHaptic('light');
                                  void toggleMessageReaction(
                                    selectedConvId,
                                    msg.id,
                                    currentUser.uid,
                                    emoji,
                                    msg.reactions,
                                  );
                                }}
                                className="flex h-7 w-7 items-center justify-center rounded-full text-sm hover:scale-125 transition-transform cursor-pointer"
                              >
                                {emoji}
                              </button>
                            ))}
                          </div>
                        )}

                        {reactionValues.length > 0 && (
                          <div
                            className={`mt-0.5 flex flex-wrap gap-1 ${
                              mine ? 'justify-end' : 'justify-start'
                            }`}
                          >
                            {Array.from(new Set(reactionValues)).map((emoji) => {
                              const count = reactionValues.filter((e) => e === emoji).length;
                              return (
                                <span
                                  key={emoji}
                                  className="inline-flex items-center gap-0.5 rounded-full bg-white dark:bg-[#23232A] border border-black/8 dark:border-white/10 px-1.5 py-0.5 text-[10px] shadow-xs"
                                >
                                  {emoji}
                                  {count > 1 && <span className="tabular-nums">{count}</span>}
                                </span>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      <span className="mt-1 flex items-center gap-1 px-1.5 text-[10px] text-[#8E8E93] tabular-nums">
                        {formatRelativeTime(msg.createdAt)}
                        {isLastMine && (
                          <>
                            <CheckCheck className="h-3 w-3 text-[#7C3AED] dark:text-[#A78BFA]" />
                            <span>Seen</span>
                          </>
                        )}
                      </span>
                    </div>
                  );
                })
              )}
              <div ref={bottomRef} />
            </div>

            {chatError && (
              <div className="mx-4 mb-2 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-600 dark:text-rose-200">
                {chatError}
              </div>
            )}

            <form
              onSubmit={handleSend}
              className="flex items-center gap-2 border-t border-black/8 dark:border-white/10 px-3 py-3 sm:px-4"
            >
              <input
                ref={fileRef}
                type="file"
                accept="image/*,video/*"
                onChange={handleMediaPick}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingMedia || recording}
                onClick={() => fileRef.current?.click()}
                aria-label="Attach photo or video"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-black/5 dark:bg-white/10 text-[#3A3A3C] dark:text-[#E5E5EA] cursor-pointer disabled:opacity-40"
              >
                <ImagePlus className="h-4 w-4" />
              </button>

              <button
                type="button"
                disabled={uploadingMedia}
                onClick={() => void handleToggleRecording()}
                aria-label={recording ? 'Stop voice note' : 'Record voice note'}
                className={`flex h-9 shrink-0 items-center justify-center gap-1 rounded-full px-2.5 text-xs font-semibold cursor-pointer ${
                  recording
                    ? 'bg-rose-500 text-white animate-pulse'
                    : 'bg-black/5 dark:bg-white/10 text-[#3A3A3C] dark:text-[#E5E5EA]'
                }`}
              >
                {recording ? (
                  <>
                    <Square className="h-3.5 w-3.5 fill-current" />
                    <span className="tabular-nums">{recordSec}s</span>
                  </>
                ) : (
                  <Mic className="h-4 w-4" />
                )}
              </button>

              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                maxLength={LIMITS.messageMax}
                placeholder={uploadingMedia ? 'Uploading…' : recording ? 'Recording voice…' : 'Message'}
                disabled={recording}
                className="ios-input h-10 flex-1 rounded-full px-4 text-sm placeholder-[#8E8E93] outline-none"
              />
              <button
                type="submit"
                disabled={!draft.trim() || sending || uploadingMedia || recording}
                aria-label="Send message"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full accent-surface text-white transition-transform active:scale-90 disabled:opacity-35 cursor-pointer"
              >
                {sending || uploadingMedia ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ArrowUp className="h-4 w-4" />
                )}
              </button>
            </form>
          </>
        )}
      </div>

      {/* Create Group Chat Modal */}
      {showGroupModal && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 backdrop-blur-sm sm:items-center sm:p-6"
          onClick={() => setShowGroupModal(false)}
        >
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-[32px] ios-glass p-6 sm:rounded-[32px] space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#111113] dark:text-white">
                New group chat
              </h3>
              <button
                type="button"
                onClick={() => setShowGroupModal(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-black/6 dark:bg-white/10 text-[#3A3A3C] dark:text-[#E5E5EA] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateGroup} className="space-y-4">
              <input
                type="text"
                value={groupTitle}
                onChange={(e) => setGroupTitle(e.target.value)}
                maxLength={60}
                placeholder="Group name"
                className="ios-input h-11 w-full rounded-2xl px-4 text-sm outline-none"
              />
              <div className="max-h-52 overflow-y-auto space-y-1">
                {otherUsers.map((person) => {
                  const picked = groupMembers.includes(person.uid);
                  return (
                    <button
                      key={person.uid}
                      type="button"
                      onClick={() =>
                        setGroupMembers((prev) =>
                          picked ? prev.filter((id) => id !== person.uid) : [...prev, person.uid],
                        )
                      }
                      className={`flex w-full items-center justify-between rounded-2xl px-3 py-2 text-left cursor-pointer ${
                        picked
                          ? 'bg-[#7C3AED]/15 text-[#111113] dark:text-white'
                          : 'hover:bg-black/5 dark:hover:bg-white/8'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <Avatar name={person.displayName} src={person.avatarUrl} size="sm" />
                        <span className="text-sm font-medium text-[#111113] dark:text-white">
                          {person.displayName}
                        </span>
                      </div>
                      <span
                        className={`h-5 w-5 rounded-full border-2 ${
                          picked
                            ? 'bg-[#7C3AED] border-[#7C3AED]'
                            : 'border-black/20 dark:border-white/25'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
              <button
                type="submit"
                disabled={!groupTitle.trim() || groupMembers.length === 0 || creatingGroup}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full accent-surface text-sm font-semibold text-white disabled:opacity-50 cursor-pointer"
              >
                {creatingGroup && <Loader2 className="h-4 w-4 animate-spin" />}
                Create group ({groupMembers.length})
              </button>
            </form>
          </motion.div>
        </div>
      )}
    </motion.div>
  );
}
