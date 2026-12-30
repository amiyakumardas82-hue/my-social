import { useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  CheckCircle2,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserX,
  XCircle,
} from 'lucide-react';
import { adminSetUserSuspended, updateReportStatus } from '../lib/communityApi';
import { triggerHaptic } from '../lib/haptics';
import { deletePost } from '../lib/socialApi';
import {
  formatRelativeTime,
  PostItem,
  ReportItem,
  UserProfile,
} from '../types/social';
import { Avatar } from './Avatar';

interface AdminPanelProps {
  users: UserProfile[];
  posts: PostItem[];
  storiesCount: number;
  groupsCount: number;
  eventsCount: number;
  listingsCount: number;
  reports: ReportItem[];
  currentAdminUid: string;
}

export function AdminPanel({
  users,
  posts,
  storiesCount,
  groupsCount,
  eventsCount,
  listingsCount,
  reports,
  currentAdminUid,
}: AdminPanelProps) {
  const [tab, setTab] = useState<'reports' | 'posts' | 'users'>('reports');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const openReports = reports.filter((r) => r.status === 'open');

  async function handleReportAction(
    report: ReportItem,
    action: 'resolved' | 'dismissed' | 'delete_post',
  ) {
    setBusyId(report.id);
    triggerHaptic('light');
    try {
      if (action === 'delete_post' && report.targetType === 'post') {
        await deletePost(report.targetAuthorId, report.targetId);
        await updateReportStatus(report.id, 'resolved');
      } else {
        await updateReportStatus(report.id, action === 'dismissed' ? 'dismissed' : 'resolved');
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeletePost(post: PostItem) {
    setBusyId(post.id);
    triggerHaptic('medium');
    try {
      await deletePost(post.authorId, post.id, post.mediaUrl);
      setConfirmDeleteId(null);
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleSuspend(person: UserProfile) {
    if (person.uid === currentAdminUid) return;
    setBusyId(person.uid);
    triggerHaptic('light');
    try {
      await adminSetUserSuspended(person.uid, !person.isSuspended);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      className="space-y-6"
    >
      <div className="flex items-center gap-3 px-1">
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl accent-surface text-white shadow-md">
          <ShieldCheck className="h-5 w-5" />
        </div>
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#111113] dark:text-white">
            Admin Panel
          </h2>
          <p className="text-xs text-[#6E6E73] dark:text-[#98989F]">
            Live Firestore analytics, moderation queue, and user management.
          </p>
        </div>
      </div>

      {/* Real Platform Analytics */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: 'Users', value: users.length },
          { label: 'Posts', value: posts.length },
          { label: 'Open reports', value: openReports.length },
          { label: 'Stories', value: storiesCount },
          { label: 'Groups', value: groupsCount },
          { label: 'Events', value: eventsCount },
          { label: 'Market items', value: listingsCount },
          { label: 'Total reports', value: reports.length },
        ].map((stat) => (
          <div key={stat.label} className="rounded-[22px] ios-glass p-4">
            <div className="font-mono text-2xl font-semibold text-[#111113] dark:text-white tabular-nums">
              {stat.value}
            </div>
            <div className="mt-0.5 text-xs text-[#6E6E73] dark:text-[#98989F]">{stat.label}</div>
          </div>
        ))}
      </div>

      {/* Segmented Tabs */}
      <div className="inline-flex rounded-2xl bg-black/[0.06] dark:bg-white/[0.08] p-1">
        {([
          { id: 'reports', label: `Reports (${openReports.length})` },
          { id: 'posts', label: `Posts (${posts.length})` },
          { id: 'users', label: `Users (${users.length})` },
        ] as const).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`min-h-[36px] rounded-xl px-4 text-xs font-semibold transition-all cursor-pointer ${
              tab === t.id
                ? 'bg-white text-[#111113] shadow-sm dark:bg-[#2C2C32] dark:text-white'
                : 'text-[#6E6E73] dark:text-[#98989F]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Reports Queue */}
      {tab === 'reports' && (
        <div className="space-y-3">
          {reports.length === 0 ? (
            <div className="rounded-[26px] ios-glass p-10 text-center text-sm text-[#6E6E73] dark:text-[#98989F]">
              No reports submitted yet.
            </div>
          ) : (
            reports.map((report) => (
              <div key={report.id} className="rounded-[26px] ios-glass p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-amber-500" />
                    <span className="text-sm font-semibold text-[#111113] dark:text-white">
                      {report.reason} · {report.targetType}
                    </span>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                      report.status === 'open'
                        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        : report.status === 'resolved'
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-black/10 dark:bg-white/10 text-[#6E6E73] dark:text-[#98989F]'
                    }`}
                  >
                    {report.status}
                  </span>
                </div>
                <p className="text-xs text-[#6E6E73] dark:text-[#98989F]">
                  Target ID: <span className="font-mono">{report.targetId}</span> ·{' '}
                  {formatRelativeTime(report.createdAt)}
                </p>
                {report.details && (
                  <p className="text-xs text-[#3A3A3C] dark:text-[#D1D1D6]">{report.details}</p>
                )}
                {report.status === 'open' && (
                  <div className="flex flex-wrap gap-2">
                    {report.targetType === 'post' && (
                      <button
                        type="button"
                        disabled={busyId === report.id}
                        onClick={() => void handleReportAction(report, 'delete_post')}
                        className="flex min-h-[34px] items-center gap-1.5 rounded-full bg-rose-500 px-3.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete post
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busyId === report.id}
                      onClick={() => void handleReportAction(report, 'resolved')}
                      className="flex min-h-[34px] items-center gap-1.5 rounded-full bg-emerald-600 px-3.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Resolve
                    </button>
                    <button
                      type="button"
                      disabled={busyId === report.id}
                      onClick={() => void handleReportAction(report, 'dismissed')}
                      className="flex min-h-[34px] items-center gap-1.5 rounded-full bg-black/6 dark:bg-white/10 px-3.5 text-xs font-semibold text-[#3A3A3C] dark:text-[#E5E5EA] cursor-pointer disabled:opacity-50"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Dismiss
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* Post Moderation */}
      {tab === 'posts' && (
        <div className="overflow-hidden rounded-[26px] ios-glass divide-y divide-black/6 dark:divide-white/8">
          {posts.map((post) => (
            <div key={post.id} className="flex items-center justify-between gap-3 px-4 py-3.5">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#111113] dark:text-white">
                  <span>{post.authorName}</span>
                  <span className="font-normal text-[#6E6E73] dark:text-[#98989F]">
                    @{post.authorUsername} · {formatRelativeTime(post.createdAt)}
                  </span>
                </div>
                <p className="mt-0.5 truncate text-xs text-[#6E6E73] dark:text-[#98989F]">
                  {post.caption || `[${post.mediaType}]`}
                </p>
              </div>
              {confirmDeleteId === post.id ? (
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busyId === post.id}
                    onClick={() => void handleDeletePost(post)}
                    className="rounded-full bg-rose-500 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    className="rounded-full bg-black/6 dark:bg-white/10 px-2.5 py-1.5 text-xs font-medium text-[#3A3A3C] dark:text-[#E5E5EA] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(post.id)}
                  aria-label="Remove post"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* User Management */}
      {tab === 'users' && (
        <div className="overflow-hidden rounded-[26px] ios-glass divide-y divide-black/6 dark:divide-white/8">
          {users.map((person) => {
            const isSelf = person.uid === currentAdminUid;
            return (
              <div key={person.uid} className="flex items-center justify-between gap-3 px-4 py-3.5">
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar name={person.displayName} src={person.avatarUrl} size="sm" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 truncate text-sm font-semibold text-[#111113] dark:text-white">
                      <span>{person.displayName}</span>
                      {person.isSuspended && (
                        <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-600 dark:text-rose-300">
                          Suspended
                        </span>
                      )}
                    </div>
                    <div className="truncate text-xs text-[#6E6E73] dark:text-[#98989F]">
                      @{person.username} · {person.postsCount} posts
                    </div>
                  </div>
                </div>
                {!isSelf && (
                  <button
                    type="button"
                    disabled={busyId === person.uid}
                    onClick={() => void handleToggleSuspend(person)}
                    className={`flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                      person.isSuspended
                        ? 'bg-emerald-600 text-white'
                        : 'bg-rose-500/12 text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {person.isSuspended ? (
                      <>
                        <UserCheck className="h-3.5 w-3.5" />
                        Restore
                      </>
                    ) : (
                      <>
                        <UserX className="h-3.5 w-3.5" />
                        Suspend
                      </>
                    )}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </motion.div>
  );
}
