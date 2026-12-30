import { FormEvent, useState } from 'react';
import { motion } from 'framer-motion';
import { CheckCircle2, Flag, Loader2, X } from 'lucide-react';
import { submitReport } from '../lib/communityApi';
import { triggerHaptic } from '../lib/haptics';
import { ReportReason, ReportTargetType } from '../types/social';

interface ReportModalProps {
  reporterId: string;
  targetType: ReportTargetType;
  targetId: string;
  targetAuthorId: string;
  targetLabel?: string;
  onClose: () => void;
}

const REASONS: ReportReason[] = [
  'Spam',
  'Harassment',
  'Nudity',
  'Misinformation',
  'Scam',
  'Other',
];

export function ReportModal({
  reporterId,
  targetType,
  targetId,
  targetAuthorId,
  targetLabel,
  onClose,
}: ReportModalProps) {
  const [reason, setReason] = useState<ReportReason>('Spam');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    triggerHaptic('light');
    setSubmitting(true);
    setError('');
    try {
      await submitReport(reporterId, {
        targetType,
        targetId,
        targetAuthorId,
        reason,
        details,
      });
      setSent(true);
      window.setTimeout(onClose, 900);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit report.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-sm sm:items-center sm:p-5"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 24 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-t-[30px] ios-glass p-6 sm:rounded-[30px]"
      >
        <div className="flex items-center justify-between pb-3 border-b border-black/8 dark:border-white/10">
          <div className="flex items-center gap-2">
            <Flag className="h-4 w-4 text-rose-500" />
            <h3 className="text-base font-semibold text-[#111113] dark:text-white">
              Report {targetLabel || targetType}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close report dialog"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-black/6 dark:bg-white/10 text-[#3A3A3C] dark:text-[#E5E5EA] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {sent ? (
          <div className="flex flex-col items-center py-8 text-center">
            <CheckCircle2 className="h-10 w-10 text-emerald-500" />
            <p className="mt-3 text-sm font-semibold text-[#111113] dark:text-white">
              Report submitted
            </p>
            <p className="mt-1 text-xs text-[#6E6E73] dark:text-[#98989F]">
              Our moderation team will review it.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div className="grid grid-cols-2 gap-2">
              {REASONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setReason(r)}
                  className={`min-h-[40px] rounded-2xl px-3 text-xs font-semibold transition-colors cursor-pointer ${
                    reason === r
                      ? 'bg-[#111113] text-white dark:bg-white dark:text-black'
                      : 'bg-black/[0.05] text-[#3A3A3C] dark:bg-white/[0.08] dark:text-[#D1D1D6]'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>

            <textarea
              rows={3}
              maxLength={300}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Optional context..."
              className="ios-input w-full resize-none rounded-2xl p-3 text-sm placeholder-[#8E8E93] outline-none"
            />

            {error && (
              <div className="rounded-xl bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-200">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-rose-600 text-sm font-semibold text-white disabled:opacity-50 cursor-pointer"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Submit report
            </button>
          </form>
        )}
      </motion.div>
    </div>
  );
}
