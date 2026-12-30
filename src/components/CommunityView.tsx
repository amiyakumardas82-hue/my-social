import { ChangeEvent, FormEvent, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  BarChart3,
  Calendar,
  Flag,
  Globe,
  ImagePlus,
  Loader2,
  MapPin,
  MessageCircle,
  Plus,
  ShoppingBag,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  createEvent,
  createGroup,
  createListing,
  createPage,
  createPoll,
  deleteListing,
  removeFriendRequest,
  respondFriendRequest,
  sendFriendRequest,
  toggleEventRsvp,
  toggleGroupMembership,
  toggleListingStatus,
  togglePageFollow,
  voteOnPoll,
} from '../lib/communityApi';
import { triggerHaptic } from '../lib/haptics';
import { uploadMediaFile } from '../lib/socialApi';
import {
  EventItem,
  FriendRequestItem,
  GroupItem,
  MarketplaceItem,
  PageItem,
  PollItem,
  UserProfile,
} from '../types/social';
import { Avatar } from './Avatar';
import { ResolvedImage } from './ResolvedImage';

type CommunitySubTab = 'friends' | 'groups' | 'pages' | 'events' | 'polls' | 'marketplace';

interface CommunityViewProps {
  currentUser: UserProfile;
  users: UserProfile[];
  friendRequests: FriendRequestItem[];
  groups: GroupItem[];
  pages: PageItem[];
  events: EventItem[];
  polls: PollItem[];
  listings: MarketplaceItem[];
  onOpenProfile: (uid: string) => void;
  onOpenMessage: (uid: string) => void;
  onReportListing?: (item: MarketplaceItem) => void;
}

const SUB_TABS: Array<{ id: CommunitySubTab; label: string; icon: typeof Users }> = [
  { id: 'friends', label: 'Friends', icon: UserCheck },
  { id: 'groups', label: 'Groups', icon: Users },
  { id: 'pages', label: 'Pages', icon: Globe },
  { id: 'events', label: 'Events', icon: Calendar },
  { id: 'polls', label: 'Polls', icon: BarChart3 },
  { id: 'marketplace', label: 'Market', icon: ShoppingBag },
];

const CURRENCY_SYMBOL: Record<MarketplaceItem['currency'], string> = {
  USD: '$',
  INR: '₹',
  EUR: '€',
  GBP: '£',
};

export function CommunityView({
  currentUser,
  users,
  friendRequests,
  groups,
  pages,
  events,
  polls,
  listings,
  onOpenProfile,
  onOpenMessage,
  onReportListing,
}: CommunityViewProps) {
  const [tab, setTab] = useState<CommunitySubTab>('friends');
  const [showCreate, setShowCreate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Form states
  const [grpName, setGrpName] = useState('');
  const [grpDesc, setGrpDesc] = useState('');
  const [grpCat, setGrpCat] = useState('General');
  const [grpPrivacy, setGrpPrivacy] = useState<'public' | 'private'>('public');

  const [pgName, setPgName] = useState('');
  const [pgCat, setPgCat] = useState('Creator');
  const [pgBio, setPgBio] = useState('');
  const [pgWeb, setPgWeb] = useState('');

  const [evtTitle, setEvtTitle] = useState('');
  const [evtDesc, setEvtDesc] = useState('');
  const [evtLoc, setEvtLoc] = useState('');
  const [evtDate, setEvtDate] = useState('');

  const [pollQ, setPollQ] = useState('');
  const [pollOpts, setPollOpts] = useState<string[]>(['', '']);

  const [mktTitle, setMktTitle] = useState('');
  const [mktPrice, setMktPrice] = useState('');
  const [mktCurrency, setMktCurrency] = useState<MarketplaceItem['currency']>('USD');
  const [mktCondition, setMktCondition] = useState<MarketplaceItem['condition']>('Like New');
  const [mktCat, setMktCat] = useState('Electronics');
  const [mktLoc, setMktLoc] = useState('');
  const [mktDesc, setMktDesc] = useState('');
  const [mktImg, setMktImg] = useState('');
  const [uploadingImg, setUploadingImg] = useState(false);
  const imgFileRef = useRef<HTMLInputElement>(null);

  const userMap = useMemo(() => {
    const map = new Map<string, UserProfile>();
    for (const u of users) map.set(u.uid, u);
    return map;
  }, [users]);

  const incomingRequests = friendRequests.filter(
    (r) => r.toId === currentUser.uid && r.status === 'pending',
  );
  const acceptedFriends = friendRequests
    .filter((r) => r.status === 'accepted')
    .map((r) => (r.fromId === currentUser.uid ? r.toId : r.fromId))
    .map((uid) => userMap.get(uid))
    .filter(Boolean) as UserProfile[];
  const relatedUids = new Set(
    friendRequests.map((r) => (r.fromId === currentUser.uid ? r.toId : r.fromId)),
  );
  const suggestions = users.filter(
    (u) => u.uid !== currentUser.uid && !relatedUids.has(u.uid),
  );

  async function handleUploadListingImg(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    setUploadingImg(true);
    setError('');
    try {
      const url = await uploadMediaFile(currentUser.uid, file, 'posts');
      setMktImg(url);
    } catch {
      setError('Image upload failed. Paste an image URL instead.');
    } finally {
      setUploadingImg(false);
      if (imgFileRef.current) imgFileRef.current.value = '';
    }
  }

  async function handleCreateSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (tab === 'groups') {
        if (!grpName.trim()) throw new Error('Group name is required.');
        await createGroup(currentUser, {
          name: grpName,
          description: grpDesc,
          category: grpCat,
          privacy: grpPrivacy,
        });
        setGrpName('');
        setGrpDesc('');
      } else if (tab === 'pages') {
        if (!pgName.trim()) throw new Error('Page name is required.');
        await createPage(currentUser, {
          name: pgName,
          category: pgCat,
          bio: pgBio,
          website: pgWeb,
        });
        setPgName('');
        setPgBio('');
        setPgWeb('');
      } else if (tab === 'events') {
        if (!evtTitle.trim() || !evtDate.trim()) {
          throw new Error('Title and date are required.');
        }
        await createEvent(currentUser, {
          title: evtTitle,
          description: evtDesc,
          location: evtLoc,
          eventDate: evtDate,
        });
        setEvtTitle('');
        setEvtDesc('');
        setEvtLoc('');
        setEvtDate('');
      } else if (tab === 'polls') {
        if (!pollQ.trim()) throw new Error('Poll question is required.');
        await createPoll(currentUser, pollQ, pollOpts);
        setPollQ('');
        setPollOpts(['', '']);
      } else if (tab === 'marketplace') {
        if (!mktTitle.trim()) throw new Error('Item title is required.');
        await createListing(currentUser, {
          title: mktTitle,
          price: Number(mktPrice) || 0,
          currency: mktCurrency,
          category: mktCat,
          condition: mktCondition,
          location: mktLoc,
          description: mktDesc,
          imageUrl: mktImg,
        });
        setMktTitle('');
        setMktPrice('');
        setMktLoc('');
        setMktDesc('');
        setMktImg('');
      }
      setShowCreate(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      className="space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#111113] dark:text-white">
            Community
          </h2>
          <p className="mt-0.5 text-sm text-[#6E6E73] dark:text-[#98989F]">
            Friends, Groups, Pages, Events, Polls, and Marketplace.
          </p>
        </div>
        {tab !== 'friends' && (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              setError('');
              setShowCreate((v) => !v);
            }}
            className="flex min-h-[38px] items-center gap-1.5 rounded-full accent-surface px-4 text-xs font-semibold text-white cursor-pointer"
          >
            {showCreate ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            {showCreate ? 'Close' : `New ${tab === 'marketplace' ? 'listing' : tab.slice(0, -1)}`}
          </button>
        )}
      </div>

      {/* Scrollable sub-tabs */}
      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1">
        {SUB_TABS.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setTab(t.id);
                setShowCreate(false);
                setError('');
              }}
              className={`flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-[#111113] dark:bg-white text-white dark:text-black shadow-sm'
                  : 'ios-glass text-[#3A3A3C] dark:text-[#D1D1D6]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
              {t.id === 'friends' && incomingRequests.length > 0 && (
                <span className="ml-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                  {incomingRequests.length}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Inline Create Forms */}
      {showCreate && tab !== 'friends' && (
        <form onSubmit={handleCreateSubmit} className="rounded-[28px] ios-glass p-5 space-y-3">
          {tab === 'groups' && (
            <>
              <input
                type="text"
                value={grpName}
                onChange={(e) => setGrpName(e.target.value)}
                placeholder="Group name"
                maxLength={60}
                className="ios-input h-11 w-full rounded-2xl px-4 text-sm outline-none"
              />
              <textarea
                rows={2}
                value={grpDesc}
                onChange={(e) => setGrpDesc(e.target.value)}
                placeholder="What is this group about?"
                maxLength={300}
                className="ios-input w-full rounded-2xl p-3 text-sm outline-none resize-none"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={grpCat}
                  onChange={(e) => setGrpCat(e.target.value)}
                  placeholder="Category"
                  className="ios-input h-10 rounded-xl px-3 text-xs outline-none"
                />
                <select
                  value={grpPrivacy}
                  onChange={(e) => setGrpPrivacy(e.target.value as 'public' | 'private')}
                  className="ios-input h-10 rounded-xl px-3 text-xs outline-none"
                >
                  <option value="public">Public</option>
                  <option value="private">Private</option>
                </select>
              </div>
            </>
          )}

          {tab === 'pages' && (
            <>
              <input
                type="text"
                value={pgName}
                onChange={(e) => setPgName(e.target.value)}
                placeholder="Page name"
                maxLength={60}
                className="ios-input h-11 w-full rounded-2xl px-4 text-sm outline-none"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={pgCat}
                  onChange={(e) => setPgCat(e.target.value)}
                  placeholder="Category"
                  className="ios-input h-10 rounded-xl px-3 text-xs outline-none"
                />
                <input
                  type="text"
                  inputMode="url"
                  value={pgWeb}
                  onChange={(e) => setPgWeb(e.target.value)}
                  placeholder="Website (optional)"
                  className="ios-input h-10 rounded-xl px-3 text-xs outline-none"
                />
              </div>
              <textarea
                rows={2}
                value={pgBio}
                onChange={(e) => setPgBio(e.target.value)}
                placeholder="About this page"
                maxLength={240}
                className="ios-input w-full rounded-2xl p-3 text-sm outline-none resize-none"
              />
            </>
          )}

          {tab === 'events' && (
            <>
              <input
                type="text"
                value={evtTitle}
                onChange={(e) => setEvtTitle(e.target.value)}
                placeholder="Event title"
                maxLength={80}
                className="ios-input h-11 w-full rounded-2xl px-4 text-sm outline-none"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={evtDate}
                  onChange={(e) => setEvtDate(e.target.value)}
                  placeholder="Date & time (e.g. Jan 15, 7 PM)"
                  maxLength={40}
                  className="ios-input h-10 rounded-xl px-3 text-xs outline-none"
                />
                <input
                  type="text"
                  value={evtLoc}
                  onChange={(e) => setEvtLoc(e.target.value)}
                  placeholder="Location or Online"
                  maxLength={120}
                  className="ios-input h-10 rounded-xl px-3 text-xs outline-none"
                />
              </div>
              <textarea
                rows={2}
                value={evtDesc}
                onChange={(e) => setEvtDesc(e.target.value)}
                placeholder="Event details"
                maxLength={400}
                className="ios-input w-full rounded-2xl p-3 text-sm outline-none resize-none"
              />
            </>
          )}

          {tab === 'polls' && (
            <>
              <input
                type="text"
                value={pollQ}
                onChange={(e) => setPollQ(e.target.value)}
                placeholder="Ask a question..."
                maxLength={180}
                className="ios-input h-11 w-full rounded-2xl px-4 text-sm outline-none"
              />
              <div className="space-y-2">
                {pollOpts.map((opt, idx) => (
                  <input
                    key={idx}
                    type="text"
                    value={opt}
                    onChange={(e) =>
                      setPollOpts((prev) => prev.map((o, i) => (i === idx ? e.target.value : o)))
                    }
                    placeholder={`Option ${idx + 1}`}
                    maxLength={60}
                    className="ios-input h-10 w-full rounded-xl px-3 text-xs outline-none"
                  />
                ))}
                {pollOpts.length < 4 && (
                  <button
                    type="button"
                    onClick={() => setPollOpts((prev) => [...prev, ''])}
                    className="text-xs font-semibold text-[#7C3AED] dark:text-[#A78BFA] cursor-pointer"
                  >
                    + Add option
                  </button>
                )}
              </div>
            </>
          )}

          {tab === 'marketplace' && (
            <>
              <input
                type="text"
                value={mktTitle}
                onChange={(e) => setMktTitle(e.target.value)}
                placeholder="Item title"
                maxLength={80}
                className="ios-input h-11 w-full rounded-2xl px-4 text-sm outline-none"
              />
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={mktPrice}
                  onChange={(e) => setMktPrice(e.target.value)}
                  placeholder="Price"
                  className="ios-input h-10 rounded-xl px-3 text-xs outline-none"
                />
                <select
                  value={mktCurrency}
                  onChange={(e) => setMktCurrency(e.target.value as MarketplaceItem['currency'])}
                  className="ios-input h-10 rounded-xl px-2 text-xs outline-none"
                >
                  <option value="USD">USD ($)</option>
                  <option value="INR">INR (₹)</option>
                  <option value="EUR">EUR (€)</option>
                  <option value="GBP">GBP (£)</option>
                </select>
                <select
                  value={mktCondition}
                  onChange={(e) => setMktCondition(e.target.value as MarketplaceItem['condition'])}
                  className="ios-input h-10 rounded-xl px-2 text-xs outline-none"
                >
                  <option value="New">New</option>
                  <option value="Like New">Like New</option>
                  <option value="Good">Good</option>
                  <option value="Used">Used</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={mktCat}
                  onChange={(e) => setMktCat(e.target.value)}
                  placeholder="Category"
                  className="ios-input h-10 rounded-xl px-3 text-xs outline-none"
                />
                <input
                  type="text"
                  value={mktLoc}
                  onChange={(e) => setMktLoc(e.target.value)}
                  placeholder="City / location"
                  className="ios-input h-10 rounded-xl px-3 text-xs outline-none"
                />
              </div>
              <textarea
                rows={2}
                value={mktDesc}
                onChange={(e) => setMktDesc(e.target.value)}
                placeholder="Description"
                maxLength={500}
                className="ios-input w-full rounded-2xl p-3 text-sm outline-none resize-none"
              />
              <div className="flex items-center gap-2">
                <input
                  ref={imgFileRef}
                  type="file"
                  accept="image/*"
                  onChange={handleUploadListingImg}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingImg}
                  onClick={() => imgFileRef.current?.click()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-black/6 dark:bg-white/10 px-4 text-xs font-semibold text-[#111113] dark:text-white cursor-pointer"
                >
                  {uploadingImg ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ImagePlus className="h-3.5 w-3.5" />
                  )}
                  {mktImg ? 'Photo added' : 'Upload photo'}
                </button>
                <input
                  type="text"
                  inputMode="url"
                  value={mktImg.startsWith('media://') ? '' : mktImg}
                  onChange={(e) => setMktImg(e.target.value)}
                  placeholder="Or image URL"
                  className="ios-input h-9 flex-1 rounded-xl px-3 text-xs outline-none"
                />
              </div>
            </>
          )}

          {error && (
            <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-200">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy || uploadingImg}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full accent-surface text-sm font-semibold text-white disabled:opacity-50 cursor-pointer"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Publish
          </button>
        </form>
      )}

      {/* Friends Tab */}
      {tab === 'friends' && (
        <div className="space-y-5">
          {incomingRequests.length > 0 && (
            <section className="space-y-2.5">
              <h3 className="px-1 text-sm font-semibold text-[#111113] dark:text-white">
                Friend requests ({incomingRequests.length})
              </h3>
              <div className="grid gap-3 sm:grid-cols-2">
                {incomingRequests.map((req) => {
                  const sender = userMap.get(req.fromId);
                  return (
                    <div key={req.id} className="flex items-center justify-between gap-3 rounded-[24px] ios-glass p-4">
                      <button
                        type="button"
                        onClick={() => onOpenProfile(req.fromId)}
                        className="flex min-w-0 items-center gap-3 text-left cursor-pointer"
                      >
                        <Avatar name={sender?.displayName || 'Member'} src={sender?.avatarUrl} size="md" />
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold text-[#111113] dark:text-white">
                            {sender?.displayName || 'Member'}
                          </div>
                          <div className="truncate text-xs text-[#6E6E73] dark:text-[#98989F]">
                            @{sender?.username || 'member'}
                          </div>
                        </div>
                      </button>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void respondFriendRequest(req.id, 'accepted')}
                          className="rounded-full accent-surface px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          onClick={() => void respondFriendRequest(req.id, 'declined')}
                          className="rounded-full bg-black/6 dark:bg-white/10 px-3 py-1.5 text-xs font-semibold text-[#3A3A3C] dark:text-[#E5E5EA] cursor-pointer"
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          <section className="space-y-2.5">
            <h3 className="px-1 text-sm font-semibold text-[#111113] dark:text-white">
              Your friends ({acceptedFriends.length})
            </h3>
            {acceptedFriends.length === 0 ? (
              <div className="rounded-[24px] ios-glass p-6 text-center text-xs text-[#6E6E73] dark:text-[#98989F]">
                No friends yet. Send a friend request below.
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {acceptedFriends.map((friend) => {
                  const req = friendRequests.find(
                    (r) =>
                      r.status === 'accepted' &&
                      (r.fromId === friend.uid || r.toId === friend.uid),
                  );
                  return (
                    <div key={friend.uid} className="flex items-center justify-between gap-3 rounded-[24px] ios-glass p-4">
                      <button
                        type="button"
                        onClick={() => onOpenProfile(friend.uid)}
                        className="flex min-w-0 items-center gap-3 text-left cursor-pointer"
                      >
                        <Avatar name={friend.displayName} src={friend.avatarUrl} size="md" />
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold text-[#111113] dark:text-white">
                            {friend.displayName}
                          </div>
                          <div className="truncate text-xs text-[#6E6E73] dark:text-[#98989F]">
                            @{friend.username}
                          </div>
                        </div>
                      </button>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenMessage(friend.uid)}
                          className="flex h-8 w-8 items-center justify-center rounded-full bg-black/5 dark:bg-white/10 text-[#111113] dark:text-white cursor-pointer"
                        >
                          <MessageCircle className="h-4 w-4" />
                        </button>
                        {req && (
                          <button
                            type="button"
                            onClick={() => void removeFriendRequest(req.id)}
                            className="rounded-full bg-black/5 dark:bg-white/10 px-2.5 py-1 text-[11px] font-medium text-[#6E6E73] dark:text-[#98989F] cursor-pointer"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {suggestions.length > 0 && (
            <section className="space-y-2.5">
              <h3 className="px-1 text-sm font-semibold text-[#111113] dark:text-white">
                People you may know
              </h3>
              <div className="grid gap-3 sm:grid-cols-2">
                {suggestions.map((person) => (
                  <div key={person.uid} className="flex items-center justify-between gap-3 rounded-[24px] ios-glass p-4">
                    <button
                      type="button"
                      onClick={() => onOpenProfile(person.uid)}
                      className="flex min-w-0 items-center gap-3 text-left cursor-pointer"
                    >
                      <Avatar name={person.displayName} src={person.avatarUrl} size="md" />
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-[#111113] dark:text-white">
                          {person.displayName}
                        </div>
                        <div className="truncate text-xs text-[#6E6E73] dark:text-[#98989F]">
                          @{person.username}
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => void sendFriendRequest(currentUser, person.uid)}
                      className="flex shrink-0 items-center gap-1 rounded-full bg-[#111113] dark:bg-white px-3 py-1.5 text-xs font-semibold text-white dark:text-black cursor-pointer"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      Add
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Groups Tab */}
      {tab === 'groups' && (
        <div className="grid gap-3 sm:grid-cols-2">
          {groups.length === 0 ? (
            <div className="sm:col-span-2 rounded-[26px] ios-glass p-10 text-center text-sm text-[#6E6E73] dark:text-[#98989F]">
              No groups yet. Create the first community!
            </div>
          ) : (
            groups.map((grp) => {
              const joined = grp.memberIds.includes(currentUser.uid);
              return (
                <div key={grp.id} className="rounded-[26px] ios-glass p-5 flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[#7C3AED] dark:text-[#A78BFA]">
                        {grp.category} · {grp.privacy}
                      </span>
                      <span className="text-xs text-[#6E6E73] dark:text-[#98989F] tabular-nums">
                        {grp.memberCount} {grp.memberCount === 1 ? 'member' : 'members'}
                      </span>
                    </div>
                    <h3 className="mt-1.5 text-base font-bold text-[#111113] dark:text-white">
                      {grp.name}
                    </h3>
                    {grp.description && (
                      <p className="mt-1 text-xs leading-relaxed text-[#6E6E73] dark:text-[#98989F]">
                        {grp.description}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => void toggleGroupMembership(grp, currentUser.uid)}
                    className={`min-h-[38px] w-full rounded-full text-xs font-semibold cursor-pointer ${
                      joined
                        ? 'bg-black/6 dark:bg-white/10 text-[#111113] dark:text-white'
                        : 'accent-surface text-white'
                    }`}
                  >
                    {joined ? 'Joined' : 'Join group'}
                  </button>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Pages Tab */}
      {tab === 'pages' && (
        <div className="grid gap-3 sm:grid-cols-2">
          {pages.length === 0 ? (
            <div className="sm:col-span-2 rounded-[26px] ios-glass p-10 text-center text-sm text-[#6E6E73] dark:text-[#98989F]">
              No pages yet. Create a brand or creator page!
            </div>
          ) : (
            pages.map((pg) => {
              const following = pg.followerIds.includes(currentUser.uid);
              return (
                <div key={pg.id} className="rounded-[26px] ios-glass p-5 flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[#7C3AED] dark:text-[#A78BFA]">
                        {pg.category}
                      </span>
                      <span className="text-xs text-[#6E6E73] dark:text-[#98989F] tabular-nums">
                        {pg.followerCount} followers
                      </span>
                    </div>
                    <h3 className="mt-1.5 text-base font-bold text-[#111113] dark:text-white">
                      {pg.name}
                    </h3>
                    {pg.bio && (
                      <p className="mt-1 text-xs leading-relaxed text-[#6E6E73] dark:text-[#98989F]">
                        {pg.bio}
                      </p>
                    )}
                    {pg.website && (
                      <a
                        href={/^https?:\/\//i.test(pg.website) ? pg.website : `https://${pg.website}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1.5 inline-flex items-center gap-1 text-xs text-[#7C3AED] dark:text-[#A78BFA] hover:underline"
                      >
                        <Globe className="h-3 w-3" />
                        {pg.website.replace(/^https?:\/\//i, '')}
                      </a>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => void togglePageFollow(pg.id, currentUser.uid, pg.followerIds)}
                    className={`min-h-[38px] w-full rounded-full text-xs font-semibold cursor-pointer ${
                      following
                        ? 'bg-black/6 dark:bg-white/10 text-[#111113] dark:text-white'
                        : 'bg-[#111113] dark:bg-white text-white dark:text-black'
                    }`}
                  >
                    {following ? 'Following' : 'Follow page'}
                  </button>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Events Tab */}
      {tab === 'events' && (
        <div className="grid gap-3 sm:grid-cols-2">
          {events.length === 0 ? (
            <div className="sm:col-span-2 rounded-[26px] ios-glass p-10 text-center text-sm text-[#6E6E73] dark:text-[#98989F]">
              No upcoming events yet.
            </div>
          ) : (
            events.map((evt) => {
              const going = evt.goingIds.includes(currentUser.uid);
              const interested = evt.interestedIds.includes(currentUser.uid);
              return (
                <div key={evt.id} className="rounded-[26px] ios-glass p-5 space-y-3">
                  <div className="space-y-1">
                    <div className="text-xs font-semibold text-[#7C3AED] dark:text-[#A78BFA]">
                      {evt.eventDate}
                    </div>
                    <h3 className="text-base font-bold text-[#111113] dark:text-white">
                      {evt.title}
                    </h3>
                    {evt.location && (
                      <div className="flex items-center gap-1 text-xs text-[#6E6E73] dark:text-[#98989F]">
                        <MapPin className="h-3.5 w-3.5 shrink-0" />
                        <span>{evt.location}</span>
                      </div>
                    )}
                    {evt.description && (
                      <p className="pt-1 text-xs leading-relaxed text-[#3A3A3C] dark:text-[#D1D1D6]">
                        {evt.description}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-[#6E6E73] dark:text-[#98989F] tabular-nums">
                    <span>{evt.goingIds.length} going</span>
                    <span>·</span>
                    <span>{evt.interestedIds.length} interested</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void toggleEventRsvp(
                          evt.id,
                          currentUser.uid,
                          'going',
                          evt.goingIds,
                          evt.interestedIds,
                        )
                      }
                      className={`min-h-[38px] rounded-full text-xs font-semibold cursor-pointer ${
                        going
                          ? 'accent-surface text-white'
                          : 'bg-black/6 dark:bg-white/10 text-[#111113] dark:text-white'
                      }`}
                    >
                      {going ? 'Going ✓' : 'Going'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void toggleEventRsvp(
                          evt.id,
                          currentUser.uid,
                          'interested',
                          evt.goingIds,
                          evt.interestedIds,
                        )
                      }
                      className={`min-h-[38px] rounded-full text-xs font-semibold cursor-pointer ${
                        interested
                          ? 'bg-[#111113] dark:bg-white text-white dark:text-black'
                          : 'bg-black/6 dark:bg-white/10 text-[#111113] dark:text-white'
                      }`}
                    >
                      {interested ? 'Interested ★' : 'Interested'}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Polls Tab */}
      {tab === 'polls' && (
        <div className="space-y-3">
          {polls.length === 0 ? (
            <div className="rounded-[26px] ios-glass p-10 text-center text-sm text-[#6E6E73] dark:text-[#98989F]">
              No polls yet. Ask the community a question!
            </div>
          ) : (
            polls.map((poll) => {
              const voteEntries = Object.values(poll.votes || {});
              const totalVotes = voteEntries.length;
              const myVote = poll.votes?.[currentUser.uid];
              return (
                <div key={poll.id} className="rounded-[26px] ios-glass p-5 space-y-3">
                  <div>
                    <p className="text-[11px] text-[#6E6E73] dark:text-[#98989F]">
                      {poll.creatorName} · {totalVotes} {totalVotes === 1 ? 'vote' : 'votes'}
                    </p>
                    <h3 className="mt-1 text-base font-bold text-[#111113] dark:text-white">
                      {poll.question}
                    </h3>
                  </div>
                  <div className="space-y-2">
                    {poll.options.map((opt, idx) => {
                      const count = voteEntries.filter((v) => v === idx).length;
                      const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                      const selected = myVote === idx;
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            triggerHaptic('light');
                            void voteOnPoll(poll.id, currentUser.uid, idx);
                          }}
                          className={`relative w-full overflow-hidden rounded-2xl border px-4 py-3 text-left text-sm cursor-pointer ${
                            selected
                              ? 'border-[#7C3AED] font-semibold'
                              : 'border-black/8 dark:border-white/10'
                          }`}
                        >
                          <div
                            className={`absolute inset-y-0 left-0 transition-all duration-500 ${
                              selected
                                ? 'bg-[#7C3AED]/20 dark:bg-[#7C3AED]/30'
                                : 'bg-black/5 dark:bg-white/8'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                          <div className="relative z-10 flex items-center justify-between gap-2">
                            <span className="text-[#111113] dark:text-white">{opt}</span>
                            <span className="font-mono text-xs text-[#6E6E73] dark:text-[#D1D1D6] tabular-nums">
                              {pct}%
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Marketplace Tab */}
      {tab === 'marketplace' && (
        <div className="grid gap-3 sm:grid-cols-2">
          {listings.length === 0 ? (
            <div className="sm:col-span-2 rounded-[26px] ios-glass p-10 text-center text-sm text-[#6E6E73] dark:text-[#98989F]">
              No marketplace listings yet.
            </div>
          ) : (
            listings.map((item) => {
              const isSeller = item.sellerId === currentUser.uid;
              return (
                <div key={item.id} className="overflow-hidden rounded-[26px] ios-glass flex flex-col">
                  <div className="relative aspect-[4/3] w-full bg-black/5 dark:bg-white/5">
                    {item.imageUrl ? (
                      <ResolvedImage
                        src={item.imageUrl}
                        alt={item.title}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[#8E8E93]">
                        <ShoppingBag className="h-8 w-8" />
                      </div>
                    )}
                    <span
                      className={`absolute left-3 top-3 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white ${
                        item.status === 'sold' ? 'bg-rose-600' : 'bg-black/60 backdrop-blur-md'
                      }`}
                    >
                      {item.status === 'sold' ? 'Sold' : item.condition}
                    </span>
                  </div>

                  <div className="flex flex-1 flex-col justify-between p-4 space-y-3">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-base font-bold text-[#111113] dark:text-white leading-tight">
                          {item.title}
                        </h3>
                        <span className="shrink-0 font-mono text-sm font-bold text-[#7C3AED] dark:text-[#A78BFA] tabular-nums">
                          {CURRENCY_SYMBOL[item.currency] || '$'}
                          {item.price}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#6E6E73] dark:text-[#98989F]">
                        {item.sellerName}
                        {item.location ? ` · ${item.location}` : ''}
                      </p>
                      {item.description && (
                        <p className="mt-2 line-clamp-2 text-xs text-[#3A3A3C] dark:text-[#D1D1D6]">
                          {item.description}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {isSeller ? (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              void toggleListingStatus(
                                item.id,
                                item.status === 'available' ? 'sold' : 'available',
                              )
                            }
                            className="flex-1 min-h-[36px] rounded-full bg-black/6 dark:bg-white/10 text-xs font-semibold text-[#111113] dark:text-white cursor-pointer"
                          >
                            Mark {item.status === 'available' ? 'Sold' : 'Available'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void deleteListing(item.id)}
                            aria-label="Delete listing"
                            className="flex h-9 w-9 items-center justify-center rounded-full bg-rose-500/12 text-rose-600 dark:text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => onOpenMessage(item.sellerId)}
                            className="flex flex-1 min-h-[36px] items-center justify-center gap-1.5 rounded-full accent-surface text-xs font-semibold text-white cursor-pointer"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            Message seller
                          </button>
                          {onReportListing && (
                            <button
                              type="button"
                              onClick={() => onReportListing(item)}
                              aria-label="Report listing"
                              className="flex h-9 w-9 items-center justify-center rounded-full bg-black/6 dark:bg-white/10 text-[#6E6E73] dark:text-[#98989F] hover:text-rose-500 cursor-pointer"
                            >
                              <Flag className="h-4 w-4" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </motion.div>
  );
}
