import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Film, MessageCircle, Search, X } from 'lucide-react';
import { triggerHaptic } from '../lib/haptics';
import { formatCompactCount, PostItem, UserProfile } from '../types/social';
import { Avatar } from './Avatar';
import { ResolvedImage } from './ResolvedImage';

interface ExploreViewProps {
  users: UserProfile[];
  posts: PostItem[];
  currentUid: string;
  followingIds: Set<string>;
  initialQuery?: string;
  onClearInitialQuery?: () => void;
  onToggleFollow: (uid: string) => void;
  onOpenProfile: (uid: string) => void;
  onOpenMessage: (uid: string) => void;
  onOpenPostComments: (post: PostItem) => void;
}

export function ExploreView({
  users,
  posts,
  currentUid,
  followingIds,
  initialQuery,
  onClearInitialQuery,
  onToggleFollow,
  onOpenProfile,
  onOpenMessage,
  onOpenPostComments,
}: ExploreViewProps) {
  const [queryText, setQueryText] = useState(initialQuery || '');
  const [section, setSection] = useState<'all' | 'people' | 'posts'>(initialQuery ? 'posts' : 'all');

  useEffect(() => {
    if (initialQuery) {
      setQueryText(initialQuery);
      setSection('posts');
      onClearInitialQuery?.();
    }
  }, [initialQuery, onClearInitialQuery]);

  const needle = queryText.trim().toLowerCase();

  const filteredUsers = useMemo(() => {
    const others = users.filter((u) => u.uid !== currentUid);
    if (!needle) return others;
    return others.filter(
      (u) =>
        u.displayName.toLowerCase().includes(needle) ||
        u.username.toLowerCase().includes(needle) ||
        u.bio.toLowerCase().includes(needle),
    );
  }, [users, currentUid, needle]);

  const filteredPosts = useMemo(() => {
    if (!needle) return posts;
    return posts.filter(
      (p) =>
        p.caption.toLowerCase().includes(needle) ||
        p.moodTag.toLowerCase().includes(needle) ||
        p.authorName.toLowerCase().includes(needle) ||
        p.authorUsername.toLowerCase().includes(needle),
    );
  }, [posts, needle]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      className="space-y-6"
    >
      <div className="px-1">
        <h2 className="text-2xl font-bold tracking-tight text-[#111113] dark:text-white">
          Explore
        </h2>
        <p className="mt-0.5 text-sm text-[#6E6E73] dark:text-[#98989F]">
          Find creators and browse trending posts.
        </p>
      </div>

      {/* Spotlight-style Search Bar */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8E93]" />
        <input
          type="search"
          value={queryText}
          onChange={(e) => setQueryText(e.target.value)}
          placeholder="Search people, topics, or posts"
          className="ios-input h-11 w-full rounded-2xl pl-11 pr-10 text-sm placeholder-[#8E8E93] outline-none"
        />
        {queryText && (
          <button
            type="button"
            onClick={() => setQueryText('')}
            aria-label="Clear search"
            className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-[#8E8E93] hover:text-[#111113] dark:hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* iOS Segmented Filter */}
      <div className="inline-flex rounded-2xl bg-black/[0.06] dark:bg-white/[0.08] p-1">
        {(['all', 'people', 'posts'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => {
              triggerHaptic('light');
              setSection(tab);
            }}
            className={`min-h-[34px] rounded-xl px-4 text-xs font-semibold capitalize transition-all cursor-pointer whitespace-nowrap ${
              section === tab
                ? 'bg-white text-[#111113] shadow-sm dark:bg-[#2C2C32] dark:text-white'
                : 'text-[#6E6E73] dark:text-[#98989F]'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* People */}
      {(section === 'all' || section === 'people') && (
        <section className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-sm font-semibold text-[#111113] dark:text-[#F5F5F7]">People</h3>
            <span className="text-xs text-[#8E8E93] tabular-nums">{filteredUsers.length}</span>
          </div>

          {filteredUsers.length === 0 ? (
            <div className="rounded-[26px] ios-glass p-6 text-center text-sm text-[#6E6E73] dark:text-[#98989F]">
              {needle
                ? `No users match "${queryText}".`
                : 'No other members have joined yet.'}
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {filteredUsers.map((person) => {
                const isFollowing = followingIds.has(person.uid);
                return (
                  <div
                    key={person.uid}
                    className="flex items-center justify-between gap-3 rounded-[26px] ios-glass p-4"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenProfile(person.uid)}
                      className="flex min-w-0 items-center gap-3 text-left cursor-pointer"
                    >
                      <Avatar
                        name={person.displayName}
                        src={person.avatarUrl}
                        size="md"
                        accentTheme={person.accentTheme}
                      />
                      <div className="min-w-0">
                        <div className="truncate text-[15px] font-semibold text-[#111113] dark:text-white">
                          {person.displayName}
                        </div>
                        <div className="truncate text-xs text-[#6E6E73] dark:text-[#98989F]">
                          @{person.username} ·{' '}
                          <span className="tabular-nums">
                            {formatCompactCount(person.followersCount)}
                          </span>
                        </div>
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onOpenMessage(person.uid)}
                        aria-label={`Message ${person.displayName}`}
                        className="flex h-9 w-9 items-center justify-center rounded-full bg-black/5 dark:bg-white/10 text-[#3A3A3C] dark:text-[#E5E5EA] cursor-pointer"
                      >
                        <MessageCircle className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('light');
                          onToggleFollow(person.uid);
                        }}
                        className={`min-h-[34px] rounded-full px-3.5 text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                          isFollowing
                            ? 'bg-black/[0.06] dark:bg-white/[0.12] text-[#1C1C1E] dark:text-white'
                            : 'bg-[#111113] dark:bg-white text-white dark:text-black'
                        }`}
                      >
                        {isFollowing ? 'Following' : 'Follow'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Discovery Grid */}
      {(section === 'all' || section === 'posts') && (
        <section className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-sm font-semibold text-[#111113] dark:text-[#F5F5F7]">Discover</h3>
            <span className="text-xs text-[#8E8E93] tabular-nums">{filteredPosts.length}</span>
          </div>

          {filteredPosts.length === 0 ? (
            <div className="rounded-[26px] ios-glass p-6 text-center text-sm text-[#6E6E73] dark:text-[#98989F]">
              {needle ? `No posts match "${queryText}".` : 'No posts yet.'}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {filteredPosts.map((post) => {
                const isVideo = /\.(mp4|webm|mov|ogg)(\?|$)/i.test(post.mediaUrl);
                return (
                  <button
                    key={post.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      onOpenPostComments(post);
                    }}
                    className="group relative aspect-[4/5] overflow-hidden rounded-[22px] bg-black/5 dark:bg-white/5 text-left cursor-pointer border border-black/6 dark:border-white/8"
                  >
                    {post.mediaType === 'text' || !post.mediaUrl ? (
                      <div
                        className="flex h-full w-full flex-col justify-between p-4"
                        style={{
                          background:
                            'linear-gradient(150deg, rgba(124,58,237,0.16), rgba(161,161,170,0.12))',
                        }}
                      >
                        <p className="line-clamp-5 font-display text-sm font-semibold leading-snug text-[#111113] dark:text-white">
                          {post.caption}
                        </p>
                        <span className="text-[11px] text-[#6E6E73] dark:text-white/75 truncate">
                          @{post.authorUsername}
                        </span>
                      </div>
                    ) : isVideo ? (
                      <video
                        src={post.mediaUrl}
                        muted
                        playsInline
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                    ) : (
                      <ResolvedImage
                        src={post.mediaUrl}
                        alt={post.caption || 'Explore post'}
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                    )}

                    {post.mediaUrl && (
                      <div
                        aria-hidden="true"
                        className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent"
                      />
                    )}

                    {(post.mediaType === 'reel' || post.mediaType === 'video') && (
                      <div className="absolute right-2.5 top-2.5 flex h-7 w-7 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md">
                        <Film className="h-3.5 w-3.5" />
                      </div>
                    )}

                    {post.mediaUrl && (
                      <div className="absolute inset-x-3 bottom-3">
                        <div className="truncate text-xs font-semibold text-white">
                          {post.authorName}
                        </div>
                        <div className="text-[11px] text-white/80 tabular-nums">
                          {formatCompactCount(post.likesCount)} likes
                        </div>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}
    </motion.div>
  );
}
