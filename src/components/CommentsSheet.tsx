import { FormEvent, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { ArrowUp, CornerDownRight, Loader2, Trash2, X } from 'lucide-react';
import { addCommentReply } from '../lib/communityApi';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { triggerHaptic } from '../lib/haptics';
import { addPostComment, deletePostComment } from '../lib/socialApi';
import { CommentItem, formatRelativeTime, LIMITS, PostItem, UserProfile } from '../types/social';
import { Avatar } from './Avatar';

interface CommentsSheetProps {
  post: PostItem;
  currentUser: UserProfile;
  onClose: () => void;
  onOpenProfile: (uid: string) => void;
}

export function CommentsSheet({
  post,
  currentUser,
  onClose,
  onOpenProfile,
}: CommentsSheetProps) {
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [replyTarget, setReplyTarget] = useState<CommentItem | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const path = `posts/${post.id}/comments`;
    const q = query(collection(db, path), where('postId', '==', post.id), limit(80));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const items = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<CommentItem, 'id'>) }))
          .sort((a, b) => (a.createdAt?.toMillis() ?? Date.now()) - (b.createdAt?.toMillis() ?? Date.now()));
        setComments(items);
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        handleFirestoreError(err, OperationType.LIST, path);
      },
    );
    return unsub;
  }, [post.id]);

  const { topLevel, repliesByParent } = useMemo(() => {
    const parents: CommentItem[] = [];
    const replies = new Map<string, CommentItem[]>();
    for (const cmt of comments) {
      if (cmt.parentCommentId) {
        const arr = replies.get(cmt.parentCommentId) ?? [];
        arr.push(cmt);
        replies.set(cmt.parentCommentId, arr);
      } else {
        parents.push(cmt);
      }
    }
    return { topLevel: parents, repliesByParent: replies };
  }, [comments]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || submitting) return;
    triggerHaptic('light');
    setSubmitting(true);
    try {
      if (replyTarget) {
        await addCommentReply(
          currentUser,
          post.id,
          post.authorId,
          replyTarget.parentCommentId || replyTarget.id,
          replyTarget.authorId,
          replyTarget.authorName,
          trimmed,
        );
        setReplyTarget(null);
      } else {
        await addPostComment(currentUser, post.id, post.authorId, trimmed);
      }
      setText('');
    } finally {
      setSubmitting(false);
    }
  }

  function renderComment(cmt: CommentItem, isReply = false) {
    return (
      <div key={cmt.id} className={`flex items-start gap-2.5 ${isReply ? 'ml-9 mt-2.5' : ''}`}>
        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenProfile(cmt.authorId);
          }}
          className="shrink-0 cursor-pointer"
        >
          <Avatar name={cmt.authorName} src={cmt.authorAvatar} size={isReply ? 'xs' : 'sm'} />
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-xs">
            <span className="font-semibold text-[#111113] dark:text-white truncate">
              {cmt.authorName}
            </span>
            <span className="text-[#8E8E93]">·</span>
            <span className="text-[#8E8E93] shrink-0 tabular-nums">
              {formatRelativeTime(cmt.createdAt)}
            </span>
          </div>
          <p className="mt-0.5 text-sm leading-relaxed text-[#1C1C1E] dark:text-[#E5E5EA] break-words">
            {cmt.replyToName && (
              <span className="mr-1 font-medium text-[#7C3AED] dark:text-[#A78BFA]">
                @{cmt.replyToName.replace(/\s+/g, '')}
              </span>
            )}
            {cmt.text}
          </p>
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              setReplyTarget(cmt);
            }}
            className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-[#6E6E73] dark:text-[#98989F] hover:text-[#7C3AED] dark:hover:text-[#A78BFA] cursor-pointer"
          >
            <CornerDownRight className="h-3 w-3" />
            Reply
          </button>
        </div>
        {cmt.authorId === currentUser.uid && (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              void deletePostComment(post.id, cmt.id);
            }}
            aria-label="Delete comment"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#8E8E93] hover:bg-rose-500/12 hover:text-rose-500 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 backdrop-blur-sm sm:items-center sm:p-6"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 40 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 40 }}
        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[84dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-[32px] ios-glass sm:rounded-[32px]"
      >
        <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-black/15 dark:bg-white/20 sm:hidden" />

        <div className="flex items-center justify-between border-b border-black/8 dark:border-white/10 px-5 py-4">
          <div>
            <h3 className="text-base font-semibold text-[#111113] dark:text-white">Comments</h3>
            <p className="text-xs text-[#6E6E73] dark:text-[#98989F] tabular-nums">
              {comments.length} {comments.length === 1 ? 'comment' : 'comments'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close comments"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-black/6 dark:bg-white/10 text-[#3A3A3C] dark:text-[#E5E5EA] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {loading ? (
            <div className="flex justify-center py-10">
              <Loader2 className="h-5 w-5 animate-spin text-[#7C3AED]" />
            </div>
          ) : comments.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-sm font-medium text-[#111113] dark:text-white">No comments yet</p>
              <p className="mt-1 text-xs text-[#6E6E73] dark:text-[#98989F]">
                Start the conversation below.
              </p>
            </div>
          ) : (
            topLevel.map((cmt) => (
              <div key={cmt.id}>
                {renderComment(cmt)}
                {(repliesByParent.get(cmt.id) ?? []).map((reply) => renderComment(reply, true))}
              </div>
            ))
          )}
        </div>

        {replyTarget && (
          <div className="flex items-center justify-between border-t border-black/6 dark:border-white/8 bg-[#7C3AED]/[0.07] px-4 py-2 text-xs text-[#6D28D9] dark:text-[#C4B5FD]">
            <span className="truncate">Replying to {replyTarget.authorName}</span>
            <button
              type="button"
              onClick={() => setReplyTarget(null)}
              className="font-semibold hover:underline cursor-pointer"
            >
              Cancel
            </button>
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className="flex items-center gap-2.5 border-t border-black/8 dark:border-white/10 px-4 py-3 pb-safe"
        >
          <Avatar name={currentUser.displayName} src={currentUser.avatarUrl} size="xs" />
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={LIMITS.commentMax}
            placeholder={replyTarget ? `Reply to ${replyTarget.authorName}...` : 'Add a comment...'}
            className="ios-input h-10 flex-1 rounded-full px-4 text-sm placeholder-[#8E8E93] outline-none"
          />
          <button
            type="submit"
            disabled={!text.trim() || submitting}
            aria-label="Send comment"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full accent-surface text-white transition-transform active:scale-92 disabled:opacity-35 cursor-pointer"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-4 w-4" />}
          </button>
        </form>
      </motion.div>
    </div>
  );
}
