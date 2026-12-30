import { ChangeEvent, FormEvent, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  CheckCircle2,
  Film,
  Image as ImageIcon,
  Link2,
  Loader2,
  RotateCcw,
  Sparkles,
  Type,
  UploadCloud,
  X,
} from 'lucide-react';
import { triggerHaptic } from '../lib/haptics';
import { createPost, describeStorageError, uploadMediaFile } from '../lib/socialApi';
import {
  BRAND_ASSETS,
  LIMITS,
  PostAspectRatio,
  PostItem,
  PostMediaType,
  StoryItem,
  UserProfile,
} from '../types/social';
import { StoryEditor } from './StoryEditor';

interface CreateComposerProps {
  currentUser: UserProfile;
  initialMode?: 'post' | 'reel' | 'story';
  onPublished: (mode: 'post' | 'reel' | 'story') => void;
  onPostCreated?: (post: PostItem) => void;
  onStoryCreated?: (story: StoryItem) => void;
}

const STUDIO_COVERS = [
  { label: 'Architecture', url: BRAND_ASSETS.postArchitecture },
  { label: 'Nightwalk', url: BRAND_ASSETS.reelNeonCity },
  { label: 'Studio', url: BRAND_ASSETS.reelStudioAudio },
  { label: 'Aurora', url: BRAND_ASSETS.storyHorizon },
];

const MAX_MEDIA_BYTES = 40 * 1024 * 1024;

function isVideoFile(file: File): boolean {
  if (file.type && file.type.startsWith('video/')) return true;
  return /\.(mp4|webm|mov|m4v|ogg|3gp)$/i.test(file.name);
}

function isImageFile(file: File): boolean {
  if (file.type && file.type.startsWith('image/')) return true;
  return /\.(jpg|jpeg|png|webp|gif|heic|heif|avif)$/i.test(file.name);
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatFirestorePublishError(err: unknown, fallback: string): string {
  if (!(err instanceof Error) || !err.message) return fallback;
  try {
    const parsed = JSON.parse(err.message) as { error?: string };
    if (parsed?.error) {
      if (/permission|insufficient/i.test(parsed.error)) {
        return 'Permission denied while saving to Cloud Firestore. Please make sure you are signed in and Firestore rules are deployed.';
      }
      return parsed.error;
    }
  } catch {
    // Plain error message
  }
  return err.message;
}

export function CreateComposer({
  currentUser,
  initialMode = 'post',
  onPublished,
  onPostCreated,
  onStoryCreated,
}: CreateComposerProps) {
  const [target, setTarget] = useState<'post' | 'reel' | 'story'>(initialMode);
  const [mediaType, setMediaType] = useState<PostMediaType>(
    initialMode === 'reel' ? 'reel' : 'image',
  );
  const [caption, setCaption] = useState('');
  const [moodTag, setMoodTag] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [aspectRatio, setAspectRatio] = useState<PostAspectRatio>(
    initialMode === 'reel' ? 'portrait' : 'landscape',
  );

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState('');
  const [uploadFailed, setUploadFailed] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploading, setUploading] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const isSubmittingRef = useRef(false);
  const localPreviewRef = useRef('');
  const navTimerRef = useRef<number | null>(null);

  useEffect(() => {
    localPreviewRef.current = localPreviewUrl;
  }, [localPreviewUrl]);

  useEffect(() => {
    return () => {
      if (localPreviewRef.current) URL.revokeObjectURL(localPreviewRef.current);
      if (navTimerRef.current) window.clearTimeout(navTimerRef.current);
    };
  }, []);

  function clearLocalFile() {
    if (localPreviewRef.current) {
      URL.revokeObjectURL(localPreviewRef.current);
      localPreviewRef.current = '';
    }
    setLocalPreviewUrl('');
    setSelectedFile(null);
    setUploadFailed(false);
    setUploadProgress(null);
  }

  function clearMedia() {
    clearLocalFile();
    setMediaUrl('');
    setError('');
  }

  function switchTarget(next: 'post' | 'reel' | 'story') {
    triggerHaptic('light');
    setTarget(next);
    setError('');
    setSuccessMsg('');
    if (next === 'reel') {
      setMediaType('reel');
      setAspectRatio('portrait');
    } else if (next === 'post' && mediaType === 'reel') {
      setMediaType(selectedFile && isVideoFile(selectedFile) ? 'video' : 'image');
      setAspectRatio('landscape');
    }
  }

  async function startUpload(file: File, folder: 'posts' | 'stories'): Promise<string | null> {
    setUploading(true);
    setUploadFailed(false);
    setUploadProgress(0);
    setError('');

    try {
      const url = await uploadMediaFile(currentUser.uid, file, folder, (pct) => {
        setUploadProgress(pct);
      });
      setMediaUrl(url);
      setUploadProgress(100);
      setUploadFailed(false);
      return url;
    } catch (err) {
      setUploadFailed(true);
      setUploadProgress(null);
      setError(describeStorageError(err));
      return null;
    } finally {
      setUploading(false);
    }
  }

  async function handleFileSelect(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (!file) return;

    setError('');
    setSuccessMsg('');

    const isVideo = isVideoFile(file);
    const isImage = isImageFile(file);
    if (!isVideo && !isImage) {
      setError('Select a photo or video file from your gallery.');
      return;
    }
    if (file.size > MAX_MEDIA_BYTES) {
      setError('Choose a photo or video smaller than 40 MB.');
      return;
    }

    if (localPreviewRef.current) {
      URL.revokeObjectURL(localPreviewRef.current);
    }
    const preview = URL.createObjectURL(file);
    localPreviewRef.current = preview;
    setLocalPreviewUrl(preview);
    setSelectedFile(file);
    setMediaUrl('');

    if (target === 'post') {
      setMediaType(isVideo ? 'video' : 'image');
    }

    await startUpload(file, target === 'story' ? 'stories' : 'posts');
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (isSubmittingRef.current || publishing || uploading) return;

    triggerHaptic('light');
    setError('');
    setSuccessMsg('');

    const trimmedCaption = caption.trim();
    let finalMediaUrl = mediaUrl.trim();

    // If user picked a gallery file that hasn't finished uploading yet (e.g., retry), upload now
    if (selectedFile && !finalMediaUrl && (target !== 'post' || mediaType !== 'text')) {
      isSubmittingRef.current = true;
      setPublishing(true);
      const uploaded = await startUpload(selectedFile, 'posts');
      if (!uploaded) {
        isSubmittingRef.current = false;
        setPublishing(false);
        return;
      }
      finalMediaUrl = uploaded;
    }

    if (target === 'reel' && !finalMediaUrl) {
      setError('Select a video or photo, paste a URL, or choose a studio visual for your reel.');
      isSubmittingRef.current = false;
      setPublishing(false);
      return;
    }

    // Allow text-only posts effortlessly even when the user hasn't tapped the Text pill
    const effectiveMediaType: PostMediaType =
      target === 'reel'
        ? 'reel'
        : mediaType === 'text' || (!finalMediaUrl && trimmedCaption)
          ? 'text'
          : mediaType;

    if (effectiveMediaType === 'text' && !trimmedCaption) {
      setError('Write a caption or select a photo/video to publish.');
      isSubmittingRef.current = false;
      setPublishing(false);
      return;
    }

    isSubmittingRef.current = true;
    setPublishing(true);
    try {
      const created = await createPost(currentUser, {
        caption: trimmedCaption,
        mediaType: effectiveMediaType,
        mediaUrl: effectiveMediaType === 'text' ? '' : finalMediaUrl,
        moodTag: moodTag.trim(),
        aspectRatio: target === 'reel' ? 'portrait' : aspectRatio,
      });
      onPostCreated?.(created);
      triggerHaptic('success');
      setSuccessMsg(target === 'reel' ? 'Reel published!' : 'Post published!');
      setCaption('');
      setMoodTag('');
      clearMedia();
      navTimerRef.current = window.setTimeout(() => {
        onPublished(target);
      }, 450);
    } catch (err) {
      setError(formatFirestorePublishError(err, 'Unable to publish post. Please try again.'));
    } finally {
      isSubmittingRef.current = false;
      setPublishing(false);
    }
  }

  const maxCaption = target === 'story' ? LIMITS.storyCaptionMax : LIMITS.captionMax;
  const activePreviewUrl = localPreviewUrl || mediaUrl.trim();
  const isVideoPreview = selectedFile
    ? isVideoFile(selectedFile)
    : /\.(mp4|webm|mov|m4v|ogg)(\?|$)/i.test(mediaUrl.trim());
  const isUploaded = Boolean(selectedFile && mediaUrl.trim() && !uploading && !uploadFailed);

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      className="mx-auto w-full max-w-2xl"
    >
      <div className="mb-5 px-1">
        <h2 className="text-2xl font-bold tracking-tight text-[#111113] dark:text-white">Create</h2>
        <p className="mt-1 text-sm text-[#6E6E73] dark:text-[#98989F]">
          Share a post, vertical reel, or 24-hour story.
        </p>
      </div>

      {/* iOS Segmented Switcher */}
      <div className="mb-5 grid grid-cols-3 rounded-2xl bg-black/[0.06] dark:bg-white/[0.08] p-1">
        {([
          { id: 'post', label: 'Post' },
          { id: 'reel', label: 'Reel' },
          { id: 'story', label: 'Story' },
        ] as const).map((tab) => (
          <button
            key={tab.id}
            type="button"
            disabled={publishing || uploading}
            onClick={() => switchTarget(tab.id)}
            className={`min-h-[40px] rounded-xl text-sm font-semibold transition-all cursor-pointer disabled:opacity-60 ${
              target === tab.id
                ? 'bg-white text-[#111113] shadow-sm dark:bg-[#2C2C32] dark:text-white'
                : 'text-[#6E6E73] dark:text-[#98989F] hover:text-[#111113] dark:hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {target === 'story' ? (
        <div className="rounded-[30px] ios-glass p-4 sm:p-6">
          <StoryEditor
            currentUser={currentUser}
            onPublished={() => onPublished('story')}
            onStoryCreated={onStoryCreated}
          />
        </div>
      ) : (
      <form
        onSubmit={handleSubmit}
        noValidate
        className="space-y-5 rounded-[30px] ios-glass p-5 sm:p-7"
      >
        {target === 'post' && (
          <div className="flex flex-wrap gap-2">
            {([
              { id: 'image', label: 'Photo', icon: ImageIcon },
              { id: 'video', label: 'Video', icon: Film },
              { id: 'text', label: 'Text', icon: Type },
            ] as const).map((item) => {
              const Icon = item.icon;
              const active = mediaType === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setMediaType(item.id);
                    setError('');
                  }}
                  className={`flex min-h-[38px] items-center gap-2 rounded-full px-4 text-xs font-semibold transition-all cursor-pointer ${
                    active
                      ? 'bg-[#111113] text-white dark:bg-white dark:text-black'
                      : 'bg-black/[0.05] text-[#3A3A3C] dark:bg-white/[0.08] dark:text-[#D1D1D6]'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </button>
              );
            })}
          </div>
        )}

        {(target !== 'post' || mediaType !== 'text') && (
          <div className="space-y-3">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,video/*"
              onChange={handleFileSelect}
              className="hidden"
            />

            <div className="flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                disabled={uploading || publishing}
                onClick={() => fileInputRef.current?.click()}
                className="flex min-h-[44px] items-center justify-center gap-2 rounded-2xl border border-dashed border-[#7C3AED]/45 bg-[#7C3AED]/[0.07] px-4 text-sm font-medium text-[#6D28D9] dark:text-[#C4B5FD] transition-colors hover:bg-[#7C3AED]/[0.12] disabled:opacity-60 cursor-pointer shrink-0"
              >
                {uploading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span className="tabular-nums">Uploading {uploadProgress ?? 0}%</span>
                  </>
                ) : (
                  <>
                    <UploadCloud className="h-4 w-4" />
                    <span>{selectedFile ? 'Change media' : 'Choose photo / video'}</span>
                  </>
                )}
              </button>

              <div className="relative flex-1">
                <Link2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8E93]" />
                <input
                  type="text"
                  inputMode="url"
                  value={mediaUrl.startsWith('media://') ? '' : mediaUrl}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    if (selectedFile && nextVal !== mediaUrl) {
                      clearLocalFile();
                    }
                    setMediaUrl(nextVal);
                    setError('');
                  }}
                  maxLength={LIMITS.urlMax}
                  placeholder={
                    mediaUrl.startsWith('media://')
                      ? 'Photo uploaded (paste URL to replace)'
                      : 'Or paste an image / video URL'
                  }
                  className="ios-input h-[44px] w-full rounded-2xl pl-10 pr-4 text-sm placeholder-[#8E8E93] outline-none"
                />
              </div>
            </div>

            {/* Linear upload progress bar */}
            {uploading && (
              <div className="space-y-1.5 rounded-2xl bg-black/[0.04] dark:bg-white/[0.05] px-4 py-3">
                <div className="flex items-center justify-between text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                  <span className="truncate">
                    Uploading {selectedFile?.name || 'media'}...
                  </span>
                  <span className="ml-2 shrink-0 tabular-nums text-[#7C3AED] dark:text-[#C4B5FD]">
                    {uploadProgress ?? 0}%
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
                  <div
                    className="h-full rounded-full accent-surface transition-[width] duration-200"
                    style={{ width: `${Math.max(4, uploadProgress ?? 0)}%` }}
                  />
                </div>
              </div>
            )}

            {/* Instant local preview or remote preview */}
            {activePreviewUrl && (
              <div className="relative overflow-hidden rounded-2xl border border-black/8 dark:border-white/10 bg-black/5 dark:bg-black/40">
                {isVideoPreview ? (
                  <video
                    src={activePreviewUrl}
                    controls
                    muted
                    playsInline
                    className="max-h-72 w-full object-cover"
                  />
                ) : (
                  <img
                    src={activePreviewUrl}
                    alt="Selected media preview"
                    referrerPolicy="no-referrer"
                    className="max-h-72 w-full object-cover"
                  />
                )}

                <div className="flex items-center justify-between gap-2 border-t border-black/6 dark:border-white/8 bg-white/80 dark:bg-black/50 px-3.5 py-2 backdrop-blur-md">
                  <div className="flex min-w-0 items-center gap-2 text-xs">
                    {uploading ? (
                      <span className="flex items-center gap-1.5 text-[#6D28D9] dark:text-[#C4B5FD] font-medium">
                        <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                        <span className="tabular-nums">Uploading {uploadProgress ?? 0}%</span>
                      </span>
                    ) : isUploaded ? (
                      <span className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300 font-medium truncate">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">
                          Uploaded{selectedFile ? ` · ${formatBytes(selectedFile.size)}` : ''}
                        </span>
                      </span>
                    ) : uploadFailed && selectedFile ? (
                      <button
                        type="button"
                        onClick={() => void startUpload(selectedFile, 'posts')}
                        className="flex items-center gap-1.5 font-medium text-rose-700 dark:text-rose-300 hover:underline cursor-pointer"
                      >
                        <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                        <span>Retry upload</span>
                      </button>
                    ) : (
                      <span className="truncate text-[#6E6E73] dark:text-[#98989F]">
                        Ready to publish
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={uploading || publishing}
                    onClick={clearMedia}
                    className="flex items-center gap-1 rounded-full bg-black/8 dark:bg-white/12 px-2.5 py-1 text-[11px] font-semibold text-[#111113] dark:text-white disabled:opacity-50 cursor-pointer shrink-0"
                  >
                    <X className="h-3 w-3" />
                    <span>Remove</span>
                  </button>
                </div>
              </div>
            )}

            <div>
              <p className="mb-2 text-xs text-[#6E6E73] dark:text-[#98989F]">Studio visuals</p>
              <div className="grid grid-cols-4 gap-2">
                {STUDIO_COVERS.map((cover) => {
                  const selected = mediaUrl === cover.url && !selectedFile;
                  return (
                    <button
                      key={cover.label}
                      type="button"
                      disabled={uploading || publishing}
                      onClick={() => {
                        triggerHaptic('light');
                        clearLocalFile();
                        setMediaUrl(cover.url);
                        if (target === 'post') setMediaType('image');
                        setError('');
                      }}
                      className={`relative overflow-hidden rounded-2xl aspect-[4/3] border transition-all cursor-pointer disabled:opacity-60 ${
                        selected
                          ? 'border-[#7C3AED] ring-2 ring-[#7C3AED]/30'
                          : 'border-black/8 dark:border-white/10'
                      }`}
                    >
                      <img
                        src={cover.url}
                        alt={cover.label}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                      <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-1.5 py-1 text-[10px] font-medium text-white">
                        {cover.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        <div>
          <div className="mb-1.5 flex items-center justify-between text-xs text-[#6E6E73] dark:text-[#98989F]">
            <label htmlFor="create-caption">Caption</label>
            <span className="tabular-nums">
              {caption.length}/{maxCaption}
            </span>
          </div>
          <textarea
            id="create-caption"
            rows={4}
            maxLength={maxCaption}
            value={caption}
            onChange={(e) => {
              setCaption(e.target.value);
              if (error) setError('');
            }}
            placeholder="Write a caption..."
            className="ios-input w-full resize-none rounded-2xl p-4 text-sm leading-relaxed placeholder-[#8E8E93] outline-none"
          />
        </div>

        {target === 'post' && (
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="create-mood" className="mb-1.5 block text-xs text-[#6E6E73] dark:text-[#98989F]">
                Topic (optional)
              </label>
              <input
                id="create-mood"
                type="text"
                maxLength={LIMITS.moodTagMax}
                value={moodTag}
                onChange={(e) => setMoodTag(e.target.value)}
                placeholder="Design, Travel, Music"
                className="ios-input h-11 w-full rounded-2xl px-4 text-sm placeholder-[#8E8E93] outline-none"
              />
            </div>

            {mediaType !== 'text' && (
              <div>
                <span className="mb-1.5 block text-xs text-[#6E6E73] dark:text-[#98989F]">Frame</span>
                <div className="grid grid-cols-3 gap-1 rounded-2xl bg-black/[0.06] dark:bg-white/[0.08] p-1">
                  {(['landscape', 'square', 'portrait'] as const).map((ratio) => (
                    <button
                      key={ratio}
                      type="button"
                      onClick={() => setAspectRatio(ratio)}
                      className={`min-h-[34px] rounded-xl text-xs font-medium capitalize transition-colors cursor-pointer ${
                        aspectRatio === ratio
                          ? 'bg-white text-[#111113] shadow-sm dark:bg-[#2C2C32] dark:text-white'
                          : 'text-[#6E6E73] dark:text-[#98989F]'
                      }`}
                    >
                      {ratio}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-2xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-xs leading-relaxed text-rose-700 dark:text-rose-200"
          >
            {error}
          </div>
        )}

        {successMsg && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-2xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-800 dark:text-emerald-200"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={publishing || uploading}
          className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-full accent-surface text-sm font-semibold text-white shadow-md transition-transform hover:brightness-105 active:scale-[0.985] disabled:opacity-50 cursor-pointer"
        >
          {uploading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span className="tabular-nums">Uploading media {uploadProgress ?? 0}%</span>
            </>
          ) : publishing ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Publishing...</span>
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" />
              <span>
                {target === 'reel' ? 'Publish reel' : 'Publish post'}
              </span>
            </>
          )}
        </button>
      </form>
      )}
    </motion.div>
  );
}
