import { useState } from 'react';
import { motion } from 'framer-motion';
import {
  Bell,
  CheckCheck,
  Heart,
  MessageCircle,
  MessageSquare,
  Phone,
  Sparkles,
  UserPlus,
  Users,
} from 'lucide-react';
import { triggerHaptic } from '../lib/haptics';
import { markAllNotificationsRead, markNotificationRead } from '../lib/socialApi';
import { formatRelativeTime, NotificationItem, NotificationType } from '../types/social';
import { Avatar } from './Avatar';

interface NotificationsViewProps {
  notifications: NotificationItem[];
  onOpenProfile: (uid: string) => void;
  onOpenPostById: (postId: string) => void;
  onOpenConversation: (actorUid: string) => void;
  onOpenCommunity?: () => void;
}

const TYPE_META: Record<NotificationType, { icon: typeof Heart; label: string; tint: string }> = {
  like: { icon: Heart, label: 'Like', tint: 'bg-[#7C3AED] text-white' },
  comment: { icon: MessageCircle, label: 'Comment', tint: 'bg-[#111113] dark:bg-white text-white dark:text-black' },
  reply: { icon: MessageCircle, label: 'Reply', tint: 'bg-[#8B5CF6] text-white' },
  follow: { icon: UserPlus, label: 'Follow', tint: 'bg-[#6366F1] text-white' },
  friend_request: { icon: Users, label: 'Friend', tint: 'bg-[#0EA5E9] text-white' },
  story_reaction: { icon: Sparkles, label: 'Story', tint: 'bg-[#EC4899] text-white' },
  call: { icon: Phone, label: 'Call', tint: 'bg-emerald-600 text-white' },
  message: { icon: MessageSquare, label: 'Message', tint: 'bg-[#52525B] text-white' },
};

export function NotificationsView({
  notifications,
  onOpenProfile,
  onOpenPostById,
  onOpenConversation,
  onOpenCommunity,
}: NotificationsViewProps) {
  const unreadIds = notifications.filter((n) => !n.read).map((n) => n.id);
  const [notifPerm, setNotifPerm] = useState<string>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
  );

  function handleTap(item: NotificationItem) {
    triggerHaptic('light');
    if (!item.read) {
      void markNotificationRead(item.id);
    }
    if (item.type === 'follow') {
      onOpenProfile(item.actorId);
    } else if (item.type === 'friend_request') {
      if (onOpenCommunity) onOpenCommunity();
      else onOpenProfile(item.actorId);
    } else if (item.type === 'message' || item.type === 'call') {
      onOpenConversation(item.actorId);
    } else if (item.type === 'story_reaction') {
      onOpenProfile(item.actorId);
    } else if (item.postId) {
      onOpenPostById(item.postId);
    }
  }

  async function requestPush() {
    if (typeof Notification === 'undefined') return;
    triggerHaptic('light');
    try {
      const res = await Notification.requestPermission();
      setNotifPerm(res);
    } catch {
      // ignore
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      className="mx-auto max-w-2xl space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#111113] dark:text-white">
            Notifications
          </h2>
          <p className="mt-0.5 text-sm text-[#6E6E73] dark:text-[#98989F] tabular-nums">
            {unreadIds.length > 0 ? `${unreadIds.length} unread` : 'All caught up'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {notifPerm === 'default' && (
            <button
              type="button"
              onClick={() => void requestPush()}
              className="flex min-h-[38px] items-center gap-1.5 rounded-full accent-surface px-4 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
            >
              <Bell className="h-3.5 w-3.5" />
              Enable alerts
            </button>
          )}
          {unreadIds.length > 0 && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                void markAllNotificationsRead(unreadIds);
              }}
              className="flex min-h-[38px] items-center gap-1.5 rounded-full ios-glass px-4 text-xs font-semibold text-[#111113] dark:text-white cursor-pointer whitespace-nowrap"
            >
              <CheckCheck className="h-4 w-4" />
              Mark all read
            </button>
          )}
        </div>
      </div>

      {notifPerm === 'granted' && (
        <div className="rounded-2xl border border-black/8 dark:border-white/10 bg-black/[0.025] dark:bg-white/[0.04] px-4 py-2.5 text-[11px] text-[#6E6E73] dark:text-[#98989F]">
          Live browser alerts are active while this tab is open. Background closed-app push requires an FCM VAPID key and server sender.
        </div>
      )}

      {notifications.length === 0 ? (
        <div className="rounded-[30px] ios-glass p-10 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-black/5 dark:bg-white/10 text-[#6E6E73] dark:text-[#98989F]">
            <Bell className="h-5 w-5" />
          </div>
          <p className="mt-4 text-sm font-semibold text-[#111113] dark:text-white">
            No notifications yet
          </p>
          <p className="mt-1 text-xs text-[#6E6E73] dark:text-[#98989F]">
            Activity from likes, comments, follows, and messages will appear here.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-[28px] ios-glass divide-y divide-black/6 dark:divide-white/8">
          {notifications.map((item) => {
            const meta = TYPE_META[item.type] ?? TYPE_META.like;
            const Icon = meta.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleTap(item)}
                className={`flex w-full items-center gap-3.5 px-4 py-4 text-left transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.04] cursor-pointer sm:px-5 ${
                  !item.read ? 'bg-[#7C3AED]/[0.05] dark:bg-[#7C3AED]/[0.1]' : ''
                }`}
              >
                <div className="relative shrink-0">
                  <Avatar name={item.actorName} src={item.actorAvatar} size="md" />
                  <span
                    className={`absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full border-2 border-white dark:border-[#18181C] ${meta.tint}`}
                  >
                    <Icon className="h-2.5 w-2.5" />
                  </span>
                </div>

                <div className="min-w-0 flex-1">
                  <p className="text-sm text-[#1C1C1E] dark:text-[#F5F5F7] leading-snug">
                    {item.message}
                  </p>
                  <div className="mt-1 flex items-center gap-1.5 text-xs text-[#6E6E73] dark:text-[#98989F]">
                    <span>{meta.label}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{formatRelativeTime(item.createdAt)}</span>
                    {!item.read && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-[#7C3AED] dark:text-[#A78BFA]">New</span>
                      </>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </motion.div>
  );
}
