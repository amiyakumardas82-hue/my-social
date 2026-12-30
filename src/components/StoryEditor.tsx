import {
  ChangeEvent,
  PointerEvent as ReactPointerEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
  WheelEvent,
} from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bookmark,
  Check,
  CheckCircle2,
  Copy,
  Crop,
  Eraser,
  Eye,
  Film,
  FolderOpen,
  Highlighter,
  ImagePlus,
  Layers,
  Loader2,
  Music2,
  Palette,
  PenTool,
  Play,
  RotateCcw,
  Save,
  Sliders,
  Smile,
  Sparkles,
  Trash2,
  Type,
  Undo2,
  X,
} from 'lucide-react';
import { triggerHaptic } from '../lib/haptics';
import { createStory, describeStorageError, uploadMediaFile } from '../lib/socialApi';
import {
  LIMITS,
  StoryBgVariant,
  StoryItem,
  StoryMusic,
  UserProfile,
} from '../types/social';
import { MusicPickerSheet } from './MusicPickerSheet';
import { MusicSticker } from './MusicSticker';

type ToolTab = 'media' | 'layout' | 'filters' | 'text' | 'stickers' | 'draw' | 'bg' | 'music';
type PhotoCrop = 'none' | 'rounded' | 'circle' | 'polaroid';
type CollageLayout = 'free' | 'splitV' | 'splitH' | 'grid3' | 'grid4';
type TextFontId = 'sans' | 'display' | 'serif' | 'mono' | 'script';
type TextBgMode = 'none' | 'solid' | 'glass' | 'outline';
type TextAnim = 'none' | 'pop' | 'fade' | 'slide' | 'pulse';
type DrawBrush = 'pen' | 'neon' | 'highlighter' | 'eraser';

interface StoryLayer {
  id: string;
  kind: 'photo' | 'text' | 'sticker' | 'gif';
  x: number; // % center (0..100)
  y: number; // % center (0..100)
  scale: number;
  rotation: number; // deg
  // Photo / GIF
  src?: string;
  crop?: PhotoCrop;
  // Text
  text?: string;
  font?: TextFontId;
  color?: string;
  bgMode?: TextBgMode;
  align?: 'left' | 'center' | 'right';
  fontSize?: number; // px relative to 360px base canvas
  anim?: TextAnim;
  // Sticker / Emoji
  stickerType?: 'emoji' | 'badge' | 'location' | 'time';
  badgeLabel?: string;
}

interface FilterPreset {
  id: string;
  label: string;
  css: string;
}

interface BgPreset {
  id: string;
  label: string;
  css: string;
  variant: StoryBgVariant;
  stops: [string, string, ...string[]];
}

interface StoryDraft {
  id: string;
  savedAt: number;
  label: string;
  layers: StoryLayer[];
  bgId: string;
  customBgColor: string;
  filterId: string;
  brightness: number;
  contrast: number;
  saturation: number;
  collage: CollageLayout;
  caption: string;
  drawingDataUrl: string;
  music: StoryMusic | null;
  musicPos: { x: number; y: number; scale: number; rotation: number };
}

interface StoryEditorProps {
  currentUser: UserProfile;
  onPublished: () => void;
  onStoryCreated?: (story: StoryItem) => void;
}

const CANVAS_BASE_W = 360;
const CANVAS_BASE_H = 640;

const FILTER_PRESETS: FilterPreset[] = [
  { id: 'normal', label: 'Normal', css: 'none' },
  { id: 'vivid', label: 'Vivid', css: 'saturate(1.45) contrast(1.08)' },
  { id: 'warm', label: 'Warm', css: 'sepia(0.28) saturate(1.22) brightness(1.04)' },
  { id: 'cool', label: 'Cool', css: 'hue-rotate(14deg) saturate(1.1) contrast(1.05)' },
  { id: 'noir', label: 'Noir', css: 'grayscale(1) contrast(1.22)' },
  { id: 'fade', label: 'Fade', css: 'contrast(0.86) brightness(1.09) saturate(0.8)' },
  { id: 'golden', label: 'Golden', css: 'sepia(0.38) contrast(1.1) brightness(1.06)' },
  { id: 'dramatic', label: 'Drama', css: 'contrast(1.32) saturate(0.9) brightness(0.94)' },
  { id: 'retro', label: 'Retro', css: 'sepia(0.45) hue-rotate(-10deg) contrast(1.06)' },
];

const BG_PRESETS: BgPreset[] = [
  {
    id: 'aurora',
    label: 'Aurora',
    css: 'linear-gradient(155deg, #7C3AED 0%, #3B82F6 52%, #0F172A 100%)',
    variant: 'aurora',
    stops: ['#7C3AED', '#3B82F6', '#0F172A'],
  },
  {
    id: 'sunset',
    label: 'Sunset',
    css: 'linear-gradient(155deg, #F59E0B 0%, #EC4899 50%, #6D28D9 100%)',
    variant: 'violet',
    stops: ['#F59E0B', '#EC4899', '#6D28D9'],
  },
  {
    id: 'violet',
    label: 'Violet',
    css: 'linear-gradient(155deg, #6D28D9 0%, #1E1B4B 100%)',
    variant: 'violet',
    stops: ['#6D28D9', '#1E1B4B'],
  },
  {
    id: 'ocean',
    label: 'Ocean',
    css: 'linear-gradient(155deg, #06B6D4 0%, #2563EB 55%, #0F172A 100%)',
    variant: 'electric',
    stops: ['#06B6D4', '#2563EB', '#0F172A'],
  },
  {
    id: 'emerald',
    label: 'Mint',
    css: 'linear-gradient(155deg, #10B981 0%, #0D9488 55%, #111827 100%)',
    variant: 'electric',
    stops: ['#10B981', '#0D9488', '#111827'],
  },
  {
    id: 'peach',
    label: 'Peach',
    css: 'linear-gradient(155deg, #FB7185 0%, #FDBA74 100%)',
    variant: 'aurora',
    stops: ['#FB7185', '#FDBA74'],
  },
  {
    id: 'graphite',
    label: 'Noir',
    css: 'linear-gradient(155deg, #27272A 0%, #09090B 100%)',
    variant: 'obsidian',
    stops: ['#27272A', '#09090B'],
  },
  {
    id: 'custom',
    label: 'Solid',
    css: '#18181B',
    variant: 'obsidian',
    stops: ['#18181B', '#18181B'],
  },
];

const FONT_OPTIONS: Array<{ id: TextFontId; label: string; family: string; weight: string }> = [
  { id: 'sans', label: 'Modern', family: '-apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif', weight: '600' },
  { id: 'display', label: 'Bold', family: '"Plus Jakarta Sans", -apple-system, sans-serif', weight: '800' },
  { id: 'serif', label: 'Classic', family: 'Georgia, "Times New Roman", serif', weight: '600' },
  { id: 'mono', label: 'Typewriter', family: '"JetBrains Mono", ui-monospace, monospace', weight: '600' },
  { id: 'script', label: 'Script', family: '"Brush Script MT", "Segoe Script", cursive', weight: '400' },
];

const SWATCH_COLORS = [
  '#FFFFFF',
  '#111113',
  '#7C3AED',
  '#EC4899',
  '#3B82F6',
  '#10B981',
  '#F59E0B',
  '#EF4444',
  '#06B6D4',
  '#FDE047',
];

const EMOJI_GROUPS: Array<{ label: string; items: string[] }> = [
  { label: 'Popular', items: ['❤️', '🔥', '😂', '😍', '✨', '🎉', '🙌', '💯', '🥹', '😎', '🫶', '🤩'] },
  { label: 'Vibes', items: ['🌙', '☀️', '🌈', '🌊', '🌸', '🍃', '⚡️', '💫', '🎧', '🎶', '📸', '🎬'] },
  { label: 'Fun', items: ['🥳', '🍕', '☕️', '✈️', '🚀', '🏆', '💎', '🦋', '👑', '🎯', '💌', '🍿'] },
];

const CUSTOM_BADGES = [
  { label: '✨ VIBE CHECK', color: '#7C3AED' },
  { label: '🔥 NEW DROP', color: '#EF4444' },
  { label: '📍 RIGHT NOW', color: '#2563EB' },
  { label: '🎧 ON REPEAT', color: '#059669' },
];

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function safeRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r);
    return;
  }
  const rad = Math.min(r, w / 2, h / 2);
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function getFilterCss(filterId: string, brightness: number, contrast: number, saturation: number): string {
  const preset = FILTER_PRESETS.find((f) => f.id === filterId)?.css ?? 'none';
  const base = preset === 'none' ? '' : `${preset} `;
  return `${base}brightness(${brightness}) contrast(${contrast}) saturate(${saturation})`.trim();
}

function getAnimMotion(anim?: TextAnim) {
  switch (anim) {
    case 'pop':
      return { initial: { scale: 0.5, opacity: 0 }, animate: { scale: 1, opacity: 1 } };
    case 'fade':
      return { initial: { opacity: 0 }, animate: { opacity: 1 } };
    case 'slide':
      return { initial: { y: 26, opacity: 0 }, animate: { y: 0, opacity: 1 } };
    case 'pulse':
      return { initial: { scale: 0.96 }, animate: { scale: [0.96, 1.05, 0.96] } };
    default:
      return {};
  }
}

export function StoryEditor({ currentUser, onPublished, onStoryCreated }: StoryEditorProps) {
  const [activeTool, setActiveTool] = useState<ToolTab>('media');
  const [layers, setLayers] = useState<StoryLayer[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [collage, setCollage] = useState<CollageLayout>('free');

  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState('');

  const [bgId, setBgId] = useState('aurora');
  const [customBgColor, setCustomBgColor] = useState('#1E1B4B');
  const [filterId, setFilterId] = useState('normal');
  const [brightness, setBrightness] = useState(1);
  const [contrast, setContrast] = useState(1);
  const [saturation, setSaturation] = useState(1);

  const [caption, setCaption] = useState('');
  const [music, setMusic] = useState<StoryMusic | null>(null);
  const [musicPos, setMusicPos] = useState({ x: 50, y: 74, scale: 1, rotation: 0 });
  const [showMusicPicker, setShowMusicPicker] = useState(false);

  // Text creator inputs
  const [newText, setNewText] = useState('');
  const [newFont, setNewFont] = useState<TextFontId>('display');
  const [newColor, setNewColor] = useState('#FFFFFF');
  const [newBgMode, setNewBgMode] = useState<TextBgMode>('glass');
  const [newAlign, setNewAlign] = useState<'left' | 'center' | 'right'>('center');
  const [newFontSize, setNewFontSize] = useState(26);
  const [newAnim, setNewAnim] = useState<TextAnim>('pop');

  // Stickers / GIF URL input
  const [locationBadgeText, setLocationBadgeText] = useState('');
  const [gifUrlInput, setGifUrlInput] = useState('');

  // Drawing canvas state
  const [drawBrush, setDrawBrush] = useState<DrawBrush>('pen');
  const [drawColor, setDrawColor] = useState('#FFFFFF');
  const [drawSize, setDrawSize] = useState(6);
  const [drawingHistory, setDrawingHistory] = useState<string[]>([]);
  const drawCanvasRef = useRef<HTMLCanvasElement>(null);
  const isDrawingRef = useRef(false);
  const lastDrawPtRef = useRef<{ x: number; y: number } | null>(null);

  // Preview, Drafts & Publishing
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewDrawingUrl, setPreviewDrawingUrl] = useState('');
  const [showDrafts, setShowDrafts] = useState(false);
  const [drafts, setDrafts] = useState<StoryDraft[]>(() => {
    try {
      const raw = window.localStorage.getItem(`mysocial_story_drafts_${currentUser.uid}`);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as StoryDraft[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [publishing, setPublishing] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  // Audio preview inside Preview modal
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  // Pointer gesture tracking (drag + 2-finger pinch zoom + 2-finger rotate)
  const stageRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const gestureRef = useRef<{
    target: 'layer' | 'music';
    layerId?: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origScale: number;
    origRot: number;
    startDist?: number;
    startAngle?: number;
  } | null>(null);

  const selectedLayer = useMemo(
    () => layers.find((l) => l.id === selectedId) ?? null,
    [layers, selectedId],
  );
  const photoLayers = useMemo(() => layers.filter((l) => l.kind === 'photo'), [layers]);
  const filterCss = useMemo(
    () => getFilterCss(filterId, brightness, contrast, saturation),
    [filterId, brightness, contrast, saturation],
  );
  const activeBg = useMemo(() => {
    const found = BG_PRESETS.find((b) => b.id === bgId) ?? BG_PRESETS[0];
    if (found.id === 'custom') {
      return { ...found, css: customBgColor, stops: [customBgColor, customBgColor] as [string, string] };
    }
    return found;
  }, [bgId, customBgColor]);

  // Sync preview toast auto-clear
  function flashToast(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 2000);
  }

  // Cleanup object URLs & preview audio
  useEffect(() => {
    return () => {
      if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        previewAudioRef.current.src = '';
      }
    };
  }, [videoPreviewUrl]);

  // Play real song preview when Story Preview modal is open
  useEffect(() => {
    if (!previewOpen || !music?.previewUrl) {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        previewAudioRef.current.src = '';
      }
      return;
    }
    const el = new Audio(music.previewUrl);
    el.crossOrigin = 'anonymous';
    el.volume = Math.min(1, Math.max(0, music.volume));
    el.currentTime = music.clipStartSec;
    const onTime = () => {
      if (el.currentTime >= music.clipStartSec + music.clipDurationSec) {
        el.currentTime = music.clipStartSec;
      }
    };
    el.addEventListener('timeupdate', onTime);
    void el.play().catch(() => {});
    previewAudioRef.current = el;
    return () => {
      el.removeEventListener('timeupdate', onTime);
      el.pause();
      el.src = '';
    };
  }, [previewOpen, music]);

  // Synchronize text editor panel when selecting an existing text layer
  useEffect(() => {
    if (selectedLayer && selectedLayer.kind === 'text') {
      setNewText(selectedLayer.text || '');
      setNewFont(selectedLayer.font || 'display');
      setNewColor(selectedLayer.color || '#FFFFFF');
      setNewBgMode(selectedLayer.bgMode || 'glass');
      setNewAlign(selectedLayer.align || 'center');
      setNewFontSize(selectedLayer.fontSize || 26);
      setNewAnim(selectedLayer.anim || 'none');
    }
  }, [selectedLayer?.id]);

  // --- Media upload (multiple photos OR video) ---
  function handleMediaPick(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (files.length === 0) return;

    setError('');
    const videoPicked = files.find((f) => f.type.startsWith('video/'));
    if (videoPicked) {
      if (videoPicked.size > 40 * 1024 * 1024) {
        setError('Please pick a video smaller than 40 MB.');
        return;
      }
      if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
      setVideoFile(videoPicked);
      setVideoPreviewUrl(URL.createObjectURL(videoPicked));
      flashToast('Video added');
      return;
    }

    const imageFiles = files.filter((f) => f.type.startsWith('image/'));
    if (imageFiles.length === 0) {
      setError('Select photo or video files from your device.');
      return;
    }

    void Promise.all(
      imageFiles.slice(0, 6).map(
        (file) =>
          new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
            reader.onerror = () => reject(new Error('Could not read image'));
            reader.readAsDataURL(file);
          }),
      ),
    )
      .then((urls) => {
        const added: StoryLayer[] = urls.filter(Boolean).map((src, i) => {
          const offset = (photoLayers.length + i) * 5;
          return {
            id: makeId('img'),
            kind: 'photo',
            src,
            x: 50 + (offset % 16) - 6,
            y: 48 + (offset % 14) - 5,
            scale: photoLayers.length + urls.length > 1 ? 0.8 : 1,
            rotation: photoLayers.length + urls.length > 1 ? (i % 2 === 0 ? -3 : 3) : 0,
            crop: photoLayers.length + urls.length > 1 ? 'rounded' : 'none',
          };
        });
        setLayers((prev) => [...prev, ...added]);
        if (added.length > 0) setSelectedId(added[added.length - 1].id);
        if (photoLayers.length + added.length === 2 && collage === 'free') {
          setCollage('splitV');
        } else if (photoLayers.length + added.length >= 3 && collage === 'free') {
          setCollage('grid4');
        }
        flashToast(added.length > 1 ? `${added.length} photos added` : 'Photo added');
      })
      .catch(() => {
        setError('Could not load selected photo.');
      });
  }

  // --- Layer CRUD ---
  function updateLayer(id: string, patch: Partial<StoryLayer>) {
    setLayers((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  }

  function removeLayer(id: string) {
    setLayers((prev) => prev.filter((l) => l.id !== id));
    if (selectedId === id) setSelectedId(null);
  }

  function duplicateLayer(id: string) {
    const src = layers.find((l) => l.id === id);
    if (!src) return;
    const copy: StoryLayer = {
      ...src,
      id: makeId(src.kind),
      x: Math.min(88, src.x + 6),
      y: Math.min(88, src.y + 6),
    };
    setLayers((prev) => [...prev, copy]);
    setSelectedId(copy.id);
  }

  function addOrUpdateTextLayer() {
    const trimmed = newText.trim();
    if (!trimmed) return;
    triggerHaptic('light');
    if (selectedLayer && selectedLayer.kind === 'text') {
      updateLayer(selectedLayer.id, {
        text: trimmed,
        font: newFont,
        color: newColor,
        bgMode: newBgMode,
        align: newAlign,
        fontSize: newFontSize,
        anim: newAnim,
      });
      flashToast('Text updated');
    } else {
      const layer: StoryLayer = {
        id: makeId('txt'),
        kind: 'text',
        text: trimmed,
        font: newFont,
        color: newColor,
        bgMode: newBgMode,
        align: newAlign,
        fontSize: newFontSize,
        anim: newAnim,
        x: 50,
        y: 42,
        scale: 1,
        rotation: 0,
      };
      setLayers((prev) => [...prev, layer]);
      setSelectedId(layer.id);
      flashToast('Text added');
    }
  }

  function addEmojiSticker(emoji: string) {
    triggerHaptic('light');
    const layer: StoryLayer = {
      id: makeId('stk'),
      kind: 'sticker',
      stickerType: 'emoji',
      text: emoji,
      x: 50,
      y: 46,
      scale: 1,
      rotation: 0,
    };
    setLayers((prev) => [...prev, layer]);
    setSelectedId(layer.id);
  }

  function addCustomBadge(label: string, color: string, stickerType: StoryLayer['stickerType'] = 'badge') {
    triggerHaptic('light');
    const layer: StoryLayer = {
      id: makeId('bdg'),
      kind: 'sticker',
      stickerType,
      badgeLabel: label,
      color,
      x: 50,
      y: 34,
      scale: 1,
      rotation: -2,
    };
    setLayers((prev) => [...prev, layer]);
    setSelectedId(layer.id);
  }

  function addGifUrlLayer() {
    const url = gifUrlInput.trim();
    if (!url || !/^https?:\/\//i.test(url)) {
      setError('Enter a valid https:// GIF or image URL.');
      return;
    }
    const layer: StoryLayer = {
      id: makeId('gif'),
      kind: 'gif',
      src: url,
      crop: 'rounded',
      x: 50,
      y: 50,
      scale: 0.9,
      rotation: 0,
    };
    setLayers((prev) => [...prev, layer]);
    setSelectedId(layer.id);
    setGifUrlInput('');
    flashToast('GIF sticker added');
  }

  // --- Touch & Mouse Gestures (Drag + Pinch Zoom + Rotate) ---
  function startGesture(
    e: ReactPointerEvent,
    target: 'layer' | 'music',
    layer?: StoryLayer,
  ) {
    if (activeTool === 'draw') return;
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (target === 'layer' && layer) {
      setSelectedId(layer.id);
    } else if (target === 'music') {
      setSelectedId('__music__');
    }

    const pts = Array.from(activePointersRef.current.values());
    const baseOrig =
      target === 'music'
        ? musicPos
        : { x: layer!.x, y: layer!.y, scale: layer!.scale, rotation: layer!.rotation };

    if (pts.length === 2) {
      const dx = pts[1].x - pts[0].x;
      const dy = pts[1].y - pts[0].y;
      gestureRef.current = {
        target,
        layerId: layer?.id,
        startX: (pts[0].x + pts[1].x) / 2,
        startY: (pts[0].y + pts[1].y) / 2,
        origX: baseOrig.x,
        origY: baseOrig.y,
        origScale: baseOrig.scale,
        origRot: baseOrig.rotation,
        startDist: Math.hypot(dx, dy) || 1,
        startAngle: (Math.atan2(dy, dx) * 180) / Math.PI,
      };
    } else {
      gestureRef.current = {
        target,
        layerId: layer?.id,
        startX: e.clientX,
        startY: e.clientY,
        origX: baseOrig.x,
        origY: baseOrig.y,
        origScale: baseOrig.scale,
        origRot: baseOrig.rotation,
      };
    }
  }

  function moveGesture(e: ReactPointerEvent) {
    const g = gestureRef.current;
    if (!g || !stageRef.current) return;
    if (!activePointersRef.current.has(e.pointerId)) return;
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    const rect = stageRef.current.getBoundingClientRect();
    const pts = Array.from(activePointersRef.current.values());

    if (pts.length === 2 && g.startDist && g.startAngle !== undefined) {
      const dx = pts[1].x - pts[0].x;
      const dy = pts[1].y - pts[0].y;
      const dist = Math.hypot(dx, dy);
      const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
      const nextScale = Math.min(2.6, Math.max(0.45, g.origScale * (dist / g.startDist)));
      const nextRot = g.origRot + (angle - g.startAngle);
      if (g.target === 'music') {
        setMusicPos((prev) => ({
          ...prev,
          scale: Math.min(1.55, Math.max(0.65, nextScale)),
          rotation: nextRot,
        }));
      } else if (g.layerId) {
        updateLayer(g.layerId, { scale: nextScale, rotation: nextRot });
      }
      return;
    }

    const dxPct = ((e.clientX - g.startX) / (rect.width || 1)) * 100;
    const dyPct = ((e.clientY - g.startY) / (rect.height || 1)) * 100;
    const nextX = Math.min(96, Math.max(4, g.origX + dxPct));
    const nextY = Math.min(96, Math.max(4, g.origY + dyPct));

    if (g.target === 'music') {
      setMusicPos((prev) => ({ ...prev, x: nextX, y: Math.min(82, Math.max(12, nextY)) }));
    } else if (g.layerId) {
      updateLayer(g.layerId, { x: nextX, y: nextY });
    }
  }

  function endGesture(e: ReactPointerEvent) {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size === 0) {
      gestureRef.current = null;
    }
  }

  function handleWheelScale(e: WheelEvent, target: 'layer' | 'music', layer?: StoryLayer) {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.07 : 0.93;
    if (target === 'music') {
      setMusicPos((prev) => ({
        ...prev,
        scale: Math.min(1.55, Math.max(0.65, prev.scale * factor)),
      }));
    } else if (layer) {
      updateLayer(layer.id, {
        scale: Math.min(2.6, Math.max(0.45, layer.scale * factor)),
      });
    }
  }

  // --- Freehand Drawing ---
  function getDrawCoords(e: ReactPointerEvent<HTMLCanvasElement>) {
    const canvas = drawCanvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / (rect.width || 1)) * canvas.width,
      y: ((e.clientY - rect.top) / (rect.height || 1)) * canvas.height,
    };
  }

  function beginDraw(e: ReactPointerEvent<HTMLCanvasElement>) {
    if (activeTool !== 'draw' || !drawCanvasRef.current) return;
    e.stopPropagation();
    const canvas = drawCanvasRef.current;
    canvas.setPointerCapture(e.pointerId);
    setDrawingHistory((h) => [...h.slice(-14), canvas.toDataURL('image/png')]);
    isDrawingRef.current = true;
    lastDrawPtRef.current = getDrawCoords(e);
  }

  function continueDraw(e: ReactPointerEvent<HTMLCanvasElement>) {
    if (!isDrawingRef.current || !drawCanvasRef.current || !lastDrawPtRef.current) return;
    const canvas = drawCanvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const pt = getDrawCoords(e);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (drawBrush === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.lineWidth = drawSize * 2.8;
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = drawColor;
      ctx.lineWidth = drawBrush === 'highlighter' ? drawSize * 2.5 : drawSize;
      ctx.globalAlpha = drawBrush === 'highlighter' ? 0.36 : 1;
      if (drawBrush === 'neon') {
        ctx.shadowColor = drawColor;
        ctx.shadowBlur = 16;
      }
    }
    ctx.beginPath();
    ctx.moveTo(lastDrawPtRef.current.x, lastDrawPtRef.current.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    ctx.restore();
    lastDrawPtRef.current = pt;
  }

  function finishDraw() {
    isDrawingRef.current = false;
    lastDrawPtRef.current = null;
  }

  function undoDraw() {
    const canvas = drawCanvasRef.current;
    const last = drawingHistory[drawingHistory.length - 1];
    if (!canvas || !last) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);
    };
    img.src = last;
    setDrawingHistory((h) => h.slice(0, -1));
  }

  function clearDrawing() {
    const canvas = drawCanvasRef.current;
    if (!canvas) return;
    setDrawingHistory((h) => [...h.slice(-14), canvas.toDataURL('image/png')]);
    const ctx = canvas.getContext('2d');
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
  }

  // --- Drafts (Real localStorage persistence) ---
  function handleSaveDraft() {
    triggerHaptic('light');
    const draft: StoryDraft = {
      id: makeId('draft'),
      savedAt: Date.now(),
      label: caption.trim() || layers.find((l) => l.kind === 'text')?.text?.slice(0, 24) || `Story Draft ${drafts.length + 1}`,
      layers,
      bgId,
      customBgColor,
      filterId,
      brightness,
      contrast,
      saturation,
      collage,
      caption,
      drawingDataUrl: drawCanvasRef.current?.toDataURL('image/png') ?? '',
      music,
      musicPos,
    };
    const next = [draft, ...drafts].slice(0, 8);
    setDrafts(next);
    try {
      window.localStorage.setItem(`mysocial_story_drafts_${currentUser.uid}`, JSON.stringify(next));
      flashToast('Draft saved');
    } catch {
      setError('Storage full — delete an older draft to save a new one.');
    }
  }

  function handleLoadDraft(draft: StoryDraft) {
    setLayers(draft.layers || []);
    setBgId(draft.bgId || 'aurora');
    setCustomBgColor(draft.customBgColor || '#1E1B4B');
    setFilterId(draft.filterId || 'normal');
    setBrightness(draft.brightness ?? 1);
    setContrast(draft.contrast ?? 1);
    setSaturation(draft.saturation ?? 1);
    setCollage(draft.collage || 'free');
    setCaption(draft.caption || '');
    setMusic(draft.music || null);
    setMusicPos(draft.musicPos || { x: 50, y: 74, scale: 1, rotation: 0 });
    if (draft.drawingDataUrl && drawCanvasRef.current) {
      const ctx = drawCanvasRef.current.getContext('2d');
      const img = new Image();
      img.onload = () => {
        ctx?.clearRect(0, 0, drawCanvasRef.current!.width, drawCanvasRef.current!.height);
        ctx?.drawImage(img, 0, 0);
      };
      img.src = draft.drawingDataUrl;
    }
    setShowDrafts(false);
    flashToast('Draft loaded');
  }

  function handleDeleteDraft(id: string) {
    const next = drafts.filter((d) => d.id !== id);
    setDrafts(next);
    try {
      window.localStorage.setItem(`mysocial_story_drafts_${currentUser.uid}`, JSON.stringify(next));
    } catch {
      // ignore
    }
  }

  // --- Bake Story Composition to Real JPEG File for Publishing ---
  async function exportCompositionToFile(): Promise<File> {
    const W = 720;
    const H = 1280;
    const scaleFactor = W / CANVAS_BASE_W;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas export is not supported in this browser.');

    // 1. Background gradient or solid color
    if (activeBg.id === 'custom') {
      ctx.fillStyle = customBgColor;
    } else {
      const grad = ctx.createLinearGradient(0, 0, W, H);
      activeBg.stops.forEach((stop, i) => {
        grad.addColorStop(i / Math.max(1, activeBg.stops.length - 1), stop);
      });
      ctx.fillStyle = grad;
    }
    ctx.fillRect(0, 0, W, H);

    const loadImg = (src: string): Promise<HTMLImageElement | null> =>
      new Promise((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = src;
      });

    // 2. Collage photo slots OR freeform photo layers
    const photos = layers.filter((l) => l.kind === 'photo');
    if (photos.length > 0 && collage !== 'free') {
      const gap = 10;
      const slots: Array<{ x: number; y: number; w: number; h: number }> = [];
      if (collage === 'splitV') {
        slots.push({ x: gap, y: gap, w: W - gap * 2, h: H / 2 - gap * 1.5 });
        slots.push({ x: gap, y: H / 2 + gap * 0.5, w: W - gap * 2, h: H / 2 - gap * 1.5 });
      } else if (collage === 'splitH') {
        slots.push({ x: gap, y: gap, w: W / 2 - gap * 1.5, h: H - gap * 2 });
        slots.push({ x: W / 2 + gap * 0.5, y: gap, w: W / 2 - gap * 1.5, h: H - gap * 2 });
      } else if (collage === 'grid3') {
        slots.push({ x: gap, y: gap, w: W - gap * 2, h: H / 2 - gap * 1.5 });
        slots.push({ x: gap, y: H / 2 + gap * 0.5, w: W / 2 - gap * 1.5, h: H / 2 - gap * 1.5 });
        slots.push({ x: W / 2 + gap * 0.5, y: H / 2 + gap * 0.5, w: W / 2 - gap * 1.5, h: H / 2 - gap * 1.5 });
      } else {
        const hw = W / 2 - gap * 1.5;
        const hh = H / 2 - gap * 1.5;
        slots.push(
          { x: gap, y: gap, w: hw, h: hh },
          { x: W / 2 + gap * 0.5, y: gap, w: hw, h: hh },
          { x: gap, y: H / 2 + gap * 0.5, w: hw, h: hh },
          { x: W / 2 + gap * 0.5, y: H / 2 + gap * 0.5, w: hw, h: hh },
        );
      }
      ctx.save();
      ctx.filter = filterCss;
      for (let i = 0; i < Math.min(photos.length, slots.length); i++) {
        const slot = slots[i];
        const img = await loadImg(photos[i].src || '');
        if (!img) continue;
        const coverScale = Math.max(slot.w / img.naturalWidth, slot.h / img.naturalHeight);
        const dw = img.naturalWidth * coverScale;
        const dh = img.naturalHeight * coverScale;
        ctx.save();
        ctx.beginPath();
        safeRoundRect(ctx, slot.x, slot.y, slot.w, slot.h, 24);
        ctx.clip();
        ctx.drawImage(img, slot.x + (slot.w - dw) / 2, slot.y + (slot.h - dh) / 2, dw, dh);
        ctx.restore();
      }
      ctx.restore();
    } else {
      for (const layer of photos) {
        const img = await loadImg(layer.src || '');
        if (!img) continue;
        const cx = (layer.x / 100) * W;
        const cy = (layer.y / 100) * H;
        const baseW = Math.min(W * 0.92, (img.naturalWidth / img.naturalHeight) * H * 0.62);
        const drawW = Math.max(260, baseW);
        const drawH = drawW * (img.naturalHeight / img.naturalWidth);
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate((layer.rotation * Math.PI) / 180);
        ctx.scale(layer.scale, layer.scale);
        ctx.filter = filterCss;
        if (layer.crop === 'polaroid') {
          ctx.filter = 'none';
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(-drawW / 2 - 18, -drawH / 2 - 18, drawW + 36, drawH + 86);
          ctx.filter = filterCss;
        }
        ctx.beginPath();
        if (layer.crop === 'circle') {
          const r = Math.min(drawW, drawH) / 2;
          ctx.arc(0, 0, r, 0, Math.PI * 2);
        } else if (layer.crop === 'rounded') {
          safeRoundRect(ctx, -drawW / 2, -drawH / 2, drawW, drawH, 32);
        } else {
          ctx.rect(-drawW / 2, -drawH / 2, drawW, drawH);
        }
        ctx.clip();
        ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
        ctx.restore();
      }
    }

    // 3. Freehand Drawing Layer
    if (drawCanvasRef.current) {
      ctx.drawImage(drawCanvasRef.current, 0, 0, W, H);
    }

    // 4. GIF / Text / Sticker Overlays
    for (const layer of layers) {
      if (layer.kind === 'photo') continue;
      const cx = (layer.x / 100) * W;
      const cy = (layer.y / 100) * H;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((layer.rotation * Math.PI) / 180);
      ctx.scale(layer.scale, layer.scale);

      if (layer.kind === 'gif' && layer.src) {
        const img = await loadImg(layer.src);
        if (img) {
          const w = 260;
          const h = w * (img.naturalHeight / img.naturalWidth);
          ctx.beginPath();
          safeRoundRect(ctx, -w / 2, -h / 2, w, h, 24);
          ctx.clip();
          ctx.drawImage(img, -w / 2, -h / 2, w, h);
        }
      } else if (layer.kind === 'sticker') {
        if (layer.stickerType === 'emoji') {
          ctx.font = '88px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(layer.text || '✨', 0, 0);
        } else {
          const label = layer.badgeLabel || '✨ VIBE';
          ctx.font = '700 28px -apple-system, BlinkMacSystemFont, sans-serif';
          const tw = ctx.measureText(label).width;
          ctx.fillStyle = layer.color || '#7C3AED';
          ctx.beginPath();
          safeRoundRect(ctx, -tw / 2 - 26, -32, tw + 52, 64, 32);
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(label, 0, 1);
        }
      } else if (layer.kind === 'text' && layer.text) {
        const fontDef = FONT_OPTIONS.find((f) => f.id === layer.font) ?? FONT_OPTIONS[0];
        const px = Math.round((layer.fontSize || 26) * scaleFactor);
        ctx.font = `${fontDef.weight} ${px}px ${fontDef.family}`;
        ctx.textAlign = layer.align || 'center';
        ctx.textBaseline = 'middle';
        const lines = layer.text.split('\n');
        const lineH = px * 1.24;
        const maxW = Math.max(...lines.map((l) => ctx.measureText(l).width), 60);
        const totalH = lines.length * lineH;
        const xOff = layer.align === 'left' ? -maxW / 2 : layer.align === 'right' ? maxW / 2 : 0;

        if (layer.bgMode === 'solid' || layer.bgMode === 'glass') {
          ctx.fillStyle = layer.bgMode === 'solid' ? '#111113' : 'rgba(0,0,0,0.48)';
          ctx.beginPath();
          safeRoundRect(ctx, -maxW / 2 - 24, -totalH / 2 - 14, maxW + 48, totalH + 28, 24);
          ctx.fill();
        }
        lines.forEach((line, i) => {
          const ly = -totalH / 2 + lineH * (i + 0.5);
          if (layer.bgMode === 'outline') {
            ctx.strokeStyle = '#000000';
            ctx.lineWidth = 6;
            ctx.strokeText(line, xOff, ly);
          }
          ctx.fillStyle = layer.color || '#FFFFFF';
          ctx.fillText(line, xOff, ly);
        });
      }
      ctx.restore();
    }

    let blob: Blob | null = null;
    try {
      blob = await new Promise<Blob | null>((resolve, reject) => {
        try {
          canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.88);
        } catch (e) {
          reject(e);
        }
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'SecurityError') {
        throw new Error(
          'An external GIF or image URL blocked export (missing CORS headers). Remove that external layer or use a CORS-enabled URL.',
        );
      }
      throw new Error('Could not export your Story image.');
    }
    if (!blob) throw new Error('Could not export your Story image.');
    return new File([blob], `story_${Date.now()}.jpg`, { type: 'image/jpeg' });
  }

  async function handlePublish() {
    if (publishing) return;
    if (layers.length === 0 && !videoFile && !caption.trim() && !music) {
      setError('Add a photo, video, text, sticker, or music before publishing.');
      return;
    }

    setPublishing(true);
    setProgress(10);
    setError('');
    triggerHaptic('medium');

    try {
      let mediaUrl = '';
      let mediaType: 'image' | 'video' | 'text' = 'image';

      if (videoFile) {
        mediaType = 'video';
        mediaUrl = await uploadMediaFile(currentUser.uid, videoFile, 'stories', (p) =>
          setProgress(Math.max(15, p)),
        );
      } else {
        const exported = await exportCompositionToFile();
        setProgress(45);
        mediaUrl = await uploadMediaFile(currentUser.uid, exported, 'stories', (p) =>
          setProgress(45 + Math.round(p * 0.5)),
        );
      }

      const finalMusic = music
        ? {
            ...music,
            stickerY: Math.min(82, Math.max(12, Math.round(musicPos.y))),
          }
        : undefined;

      const created = await createStory(currentUser, {
        mediaUrl,
        mediaType,
        caption: caption.trim(),
        bgVariant: activeBg.variant,
        music: finalMusic,
      });

      onStoryCreated?.(created);
      triggerHaptic('success');
      flashToast('Story published!');
      setProgress(100);
      window.setTimeout(() => onPublished(), 450);
    } catch (err) {
      setError(describeStorageError(err));
    } finally {
      setPublishing(false);
    }
  }

  const TOOL_TABS: Array<{ id: ToolTab; label: string; icon: typeof ImagePlus }> = [
    { id: 'media', label: 'Media', icon: ImagePlus },
    { id: 'layout', label: 'Collage', icon: Layers },
    { id: 'filters', label: 'Filter', icon: Sliders },
    { id: 'text', label: 'Text', icon: Type },
    { id: 'stickers', label: 'Stickers', icon: Smile },
    { id: 'draw', label: 'Draw', icon: PenTool },
    { id: 'bg', label: 'Backdrop', icon: Palette },
    { id: 'music', label: 'Music', icon: Music2 },
  ];

  // Shared canvas renderer for both Editor & Preview
  function renderCanvasContent(isPreview: boolean) {
    return (
      <div
        ref={!isPreview ? stageRef : undefined}
        onClick={() => {
          if (!isPreview) setSelectedId(null);
        }}
        className="relative mx-auto aspect-[9/16] w-full max-w-[360px] overflow-hidden rounded-[30px] shadow-2xl select-none border border-black/10 dark:border-white/15"
        style={{ background: activeBg.css, touchAction: 'none' }}
      >
        {/* Background Video if picked */}
        {videoPreviewUrl && (
          <video
            src={videoPreviewUrl}
            autoPlay
            loop
            muted={!isPreview}
            playsInline
            style={{ filter: filterCss }}
            className="absolute inset-0 h-full w-full object-cover"
          />
        )}

        {/* Collage Mode photo slots */}
        {photoLayers.length > 0 && collage !== 'free' && (
          <div
            className={`absolute inset-1.5 grid gap-1.5 ${
              collage === 'splitV'
                ? 'grid-rows-2 grid-cols-1'
                : collage === 'splitH'
                  ? 'grid-cols-2 grid-rows-1'
                  : collage === 'grid3'
                    ? 'grid-cols-2 grid-rows-2'
                    : 'grid-cols-2 grid-rows-2'
            }`}
          >
            {photoLayers.slice(0, collage === 'grid3' ? 3 : collage === 'grid4' ? 4 : 2).map((p, idx) => (
              <div
                key={p.id}
                onClick={(e) => {
                  if (isPreview) return;
                  e.stopPropagation();
                  setSelectedId(p.id);
                }}
                className={`relative overflow-hidden rounded-2xl ${
                  collage === 'grid3' && idx === 0 ? 'col-span-2' : ''
                } ${!isPreview && selectedId === p.id ? 'ring-2 ring-white' : ''}`}
              >
                <img
                  src={p.src}
                  alt="Collage item"
                  draggable={false}
                  style={{ filter: filterCss }}
                  className="h-full w-full object-cover"
                />
              </div>
            ))}
          </div>
        )}

        {/* Freeform Draggable Layers */}
        {layers.map((layer) => {
          if (layer.kind === 'photo' && collage !== 'free') return null;
          const isSelected = !isPreview && selectedId === layer.id;
          const anim = isPreview && layer.kind === 'text' ? getAnimMotion(layer.anim) : {};

          return (
            <motion.div
              key={layer.id}
              {...anim}
              transition={layer.anim === 'pulse' ? { repeat: Infinity, duration: 1.5 } : { duration: 0.4 }}
              onPointerDown={(e) => {
                if (!isPreview) startGesture(e, 'layer', layer);
              }}
              onPointerMove={(e) => {
                if (!isPreview) moveGesture(e);
              }}
              onPointerUp={(e) => {
                if (!isPreview) endGesture(e);
              }}
              onPointerCancel={(e) => {
                if (!isPreview) endGesture(e);
              }}
              onWheel={(e) => {
                if (!isPreview) handleWheelScale(e, 'layer', layer);
              }}
              style={{
                left: `${layer.x}%`,
                top: `${layer.y}%`,
                transform: `translate(-50%, -50%) rotate(${layer.rotation}deg) scale(${layer.scale})`,
              }}
              className={`absolute ${isPreview ? 'pointer-events-none' : 'cursor-grab active:cursor-grabbing'} ${
                isSelected ? 'ring-2 ring-white/90 rounded-2xl' : ''
              }`}
            >
              {layer.kind === 'photo' && layer.src && (
                <div
                  className={
                    layer.crop === 'polaroid'
                      ? 'bg-white p-2 pb-7 shadow-xl'
                      : ''
                  }
                >
                  <img
                    src={layer.src}
                    alt="Story layer"
                    draggable={false}
                    style={{ filter: filterCss }}
                    className={`max-h-[380px] w-[260px] object-cover ${
                      layer.crop === 'circle'
                        ? 'aspect-square rounded-full'
                        : layer.crop === 'rounded'
                          ? 'rounded-2xl'
                          : ''
                    }`}
                  />
                </div>
              )}

              {layer.kind === 'gif' && layer.src && (
                <img
                  src={layer.src}
                  alt="GIF sticker"
                  draggable={false}
                  referrerPolicy="no-referrer"
                  className="max-h-44 w-40 rounded-2xl object-cover shadow-xl"
                />
              )}

              {layer.kind === 'sticker' && layer.stickerType === 'emoji' && (
                <span className="block text-[54px] leading-none drop-shadow-lg">{layer.text}</span>
              )}

              {layer.kind === 'sticker' && layer.stickerType !== 'emoji' && (
                <div
                  className="rounded-full px-4 py-2 text-sm font-bold text-white shadow-xl whitespace-nowrap"
                  style={{ background: layer.color || '#7C3AED' }}
                >
                  {layer.badgeLabel}
                </div>
              )}

              {layer.kind === 'text' && (
                <div
                  style={{
                    fontFamily: (FONT_OPTIONS.find((f) => f.id === layer.font) ?? FONT_OPTIONS[0]).family,
                    fontWeight: (FONT_OPTIONS.find((f) => f.id === layer.font) ?? FONT_OPTIONS[0]).weight,
                    fontSize: `${layer.fontSize || 26}px`,
                    color: layer.color || '#FFFFFF',
                    textAlign: layer.align || 'center',
                    WebkitTextStroke: layer.bgMode === 'outline' ? '1.5px #000' : undefined,
                  }}
                  className={`max-w-[300px] whitespace-pre-wrap break-words leading-tight px-3 py-1.5 rounded-2xl ${
                    layer.bgMode === 'solid'
                      ? 'bg-[#111113]'
                      : layer.bgMode === 'glass'
                        ? 'bg-black/45 backdrop-blur-md'
                        : ''
                  }`}
                >
                  {layer.text}
                </div>
              )}
            </motion.div>
          );
        })}

        {/* Freehand Drawing Layer */}
        <canvas
          ref={!isPreview ? drawCanvasRef : undefined}
          width={720}
          height={1280}
          onPointerDown={!isPreview ? beginDraw : undefined}
          onPointerMove={!isPreview ? continueDraw : undefined}
          onPointerUp={!isPreview ? finishDraw : undefined}
          onPointerLeave={!isPreview ? finishDraw : undefined}
          className={`absolute inset-0 h-full w-full ${
            !isPreview && activeTool === 'draw' ? 'z-30 cursor-crosshair' : 'pointer-events-none z-20'
          }`}
        />

        {/* Preview duplicate of drawing canvas */}
        {isPreview && previewDrawingUrl && (
          <img
            src={previewDrawingUrl}
            alt=""
            className="pointer-events-none absolute inset-0 z-20 h-full w-full"
          />
        )}

        {/* Draggable, Resizable, Rotatable Music Sticker */}
        {music && (
          <div
            onPointerDown={(e) => {
              if (!isPreview) startGesture(e, 'music');
            }}
            onPointerMove={(e) => {
              if (!isPreview) moveGesture(e);
            }}
            onPointerUp={(e) => {
              if (!isPreview) endGesture(e);
            }}
            onPointerCancel={(e) => {
              if (!isPreview) endGesture(e);
            }}
            onWheel={(e) => {
              if (!isPreview) handleWheelScale(e, 'music');
            }}
            style={{
              left: `${musicPos.x}%`,
              top: `${musicPos.y}%`,
              transform: `translate(-50%, -50%) rotate(${musicPos.rotation}deg) scale(${musicPos.scale})`,
            }}
            className={`absolute z-30 ${isPreview ? 'pointer-events-none' : 'cursor-grab active:cursor-grabbing'} ${
              !isPreview && selectedId === '__music__' ? 'ring-2 ring-white/80 rounded-full' : ''
            }`}
          >
            <MusicSticker music={music} playing={isPreview} interactive={false} />
          </div>
        )}

        {/* Empty helper prompt */}
        {layers.length === 0 && !videoPreviewUrl && !music && !isPreview && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center p-6 text-center text-white/80">
            <Sparkles className="h-8 w-8 mb-2 opacity-80" />
            <p className="text-sm font-semibold">Tap Media, Text, or Music below</p>
            <p className="mt-1 text-xs opacity-70">Drag, pinch-zoom & rotate directly on canvas</p>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleSaveDraft}
            className="flex min-h-[36px] items-center gap-1.5 rounded-full bg-black/6 dark:bg-white/10 px-3.5 text-xs font-semibold text-[#111113] dark:text-white cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" />
            Save draft
          </button>
          <button
            type="button"
            onClick={() => setShowDrafts((v) => !v)}
            className="flex min-h-[36px] items-center gap-1.5 rounded-full bg-black/6 dark:bg-white/10 px-3.5 text-xs font-semibold text-[#111113] dark:text-white cursor-pointer"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            Drafts ({drafts.length})
          </button>
        </div>
        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            setPreviewDrawingUrl(drawCanvasRef.current?.toDataURL('image/png') ?? '');
            setPreviewOpen(true);
          }}
          className="flex min-h-[36px] items-center gap-1.5 rounded-full bg-[#111113] dark:bg-white px-4 text-xs font-semibold text-white dark:text-black cursor-pointer"
        >
          <Eye className="h-3.5 w-3.5" />
          Preview
        </button>
      </div>

      {/* Drafts Drawer */}
      {showDrafts && (
        <div className="rounded-2xl border border-black/8 dark:border-white/10 bg-black/[0.03] dark:bg-white/[0.04] p-3 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-[#111113] dark:text-white">
            <span>Saved Story Drafts</span>
            <button type="button" onClick={() => setShowDrafts(false)} className="cursor-pointer">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          {drafts.length === 0 ? (
            <p className="text-xs text-[#6E6E73] dark:text-[#98989F]">No drafts saved yet.</p>
          ) : (
            drafts.map((d) => (
              <div key={d.id} className="flex items-center justify-between gap-2 rounded-xl bg-white/80 dark:bg-white/8 px-3 py-2">
                <button
                  type="button"
                  onClick={() => handleLoadDraft(d)}
                  className="min-w-0 flex-1 text-left text-xs font-medium text-[#111113] dark:text-white truncate cursor-pointer"
                >
                  {d.label}
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteDraft(d.id)}
                  className="text-rose-500 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {/* Interactive 9:16 Story Stage */}
      {renderCanvasContent(false)}

      {/* Quick Selected Layer Transform Controls (Resize / Rotate / Crop / Duplicate / Delete) */}
      {(selectedLayer || selectedId === '__music__') && (
        <div className="rounded-2xl border border-[#7C3AED]/30 bg-[#7C3AED]/[0.07] p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#6D28D9] dark:text-[#C4B5FD]">
              {selectedId === '__music__' ? 'Music sticker' : `Selected ${selectedLayer?.kind}`}
            </span>
            <div className="flex items-center gap-1">
              {selectedLayer && (
                <>
                  {selectedLayer.kind === 'photo' && (
                    <button
                      type="button"
                      onClick={() => {
                        const order: PhotoCrop[] = ['none', 'rounded', 'circle', 'polaroid'];
                        const next = order[(order.indexOf(selectedLayer.crop || 'none') + 1) % order.length];
                        updateLayer(selectedLayer.id, { crop: next });
                      }}
                      className="flex items-center gap-1 rounded-full bg-white dark:bg-[#2C2C32] px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
                    >
                      <Crop className="h-3 w-3" />
                      {selectedLayer.crop || 'none'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => duplicateLayer(selectedLayer.id)}
                    aria-label="Duplicate layer"
                    className="flex h-7 w-7 items-center justify-center rounded-full bg-white dark:bg-[#2C2C32] cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeLayer(selectedLayer.id)}
                    aria-label="Delete layer"
                    className="flex h-7 w-7 items-center justify-center rounded-full bg-rose-500/15 text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
              {selectedId === '__music__' && (
                <button
                  type="button"
                  onClick={() => {
                    setMusic(null);
                    setSelectedId(null);
                  }}
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-rose-500/15 text-rose-600 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-[11px]">
            <label className="space-y-1">
              <span className="flex justify-between text-[#6E6E73] dark:text-[#98989F]">
                <span>Size</span>
                <span className="tabular-nums">
                  {Math.round((selectedId === '__music__' ? musicPos.scale : selectedLayer!.scale) * 100)}%
                </span>
              </span>
              <input
                type="range"
                min={selectedId === '__music__' ? 0.65 : 0.45}
                max={selectedId === '__music__' ? 1.55 : 2.6}
                step={0.05}
                value={selectedId === '__music__' ? musicPos.scale : selectedLayer!.scale}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (selectedId === '__music__') setMusicPos((p) => ({ ...p, scale: val }));
                  else updateLayer(selectedLayer!.id, { scale: val });
                }}
                className="w-full accent-[#7C3AED]"
              />
            </label>
            <label className="space-y-1">
              <span className="flex justify-between text-[#6E6E73] dark:text-[#98989F]">
                <span>Rotate</span>
                <span className="tabular-nums">
                  {Math.round(selectedId === '__music__' ? musicPos.rotation : selectedLayer!.rotation)}°
                </span>
              </span>
              <input
                type="range"
                min={-180}
                max={180}
                step={1}
                value={selectedId === '__music__' ? musicPos.rotation : selectedLayer!.rotation}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (selectedId === '__music__') setMusicPos((p) => ({ ...p, rotation: val }));
                  else updateLayer(selectedLayer!.id, { rotation: val });
                }}
                className="w-full accent-[#7C3AED]"
              />
            </label>
          </div>
        </div>
      )}

      {/* Editor Tool Switcher */}
      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1">
        {TOOL_TABS.map((t) => {
          const Icon = t.icon;
          const active = activeTool === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setActiveTool(t.id);
              }}
              className={`flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold cursor-pointer ${
                active
                  ? 'accent-surface text-white shadow-sm'
                  : 'bg-black/6 dark:bg-white/10 text-[#3A3A3C] dark:text-[#D1D1D6]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Tool Panel */}
      <div className="rounded-2xl border border-black/8 dark:border-white/10 bg-black/[0.025] dark:bg-white/[0.04] p-4 space-y-3">
        {activeTool === 'media' && (
          <div className="space-y-3">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,video/*"
              multiple
              onChange={handleMediaPick}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-[#7C3AED]/50 bg-[#7C3AED]/[0.08] text-sm font-semibold text-[#6D28D9] dark:text-[#C4B5FD] cursor-pointer"
            >
              <ImagePlus className="h-4 w-4" />
              Add photos (multi-select) or video
            </button>
            {videoPreviewUrl && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between rounded-xl bg-white/80 dark:bg-white/8 px-3 py-2 text-xs">
                  <span className="flex items-center gap-1.5 truncate">
                    <Film className="h-3.5 w-3.5 text-[#7C3AED]" />
                    {videoFile?.name || 'Video selected'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      URL.revokeObjectURL(videoPreviewUrl);
                      setVideoPreviewUrl('');
                      setVideoFile(null);
                    }}
                    className="text-rose-500 cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
                <p className="text-[11px] text-amber-700 dark:text-amber-300">
                  Video Stories publish your video with music & caption. Drawn/text overlays are baked into photo Stories (re-encoding video in browser is not enabled).
                </p>
              </div>
            )}
            <p className="text-[11px] text-[#6E6E73] dark:text-[#98989F]">
              Tip: Select multiple photos at once to build a collage. Use 1 finger to drag and 2 fingers (or scroll wheel) to zoom & rotate.
            </p>
          </div>
        )}

        {activeTool === 'layout' && (
          <div className="grid grid-cols-5 gap-2">
            {(
              [
                { id: 'free', label: 'Free' },
                { id: 'splitV', label: '2 Top/Btm' },
                { id: 'splitH', label: '2 Side' },
                { id: 'grid3', label: '3 Grid' },
                { id: 'grid4', label: '4 Grid' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setCollage(opt.id)}
                className={`min-h-[40px] rounded-xl text-[11px] font-semibold cursor-pointer ${
                  collage === opt.id
                    ? 'accent-surface text-white'
                    : 'bg-white dark:bg-[#2C2C32] text-[#111113] dark:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}

        {activeTool === 'filters' && (
          <div className="space-y-3">
            <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
              {FILTER_PRESETS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilterId(f.id)}
                  className={`shrink-0 rounded-xl px-3.5 py-2 text-xs font-semibold cursor-pointer ${
                    filterId === f.id
                      ? 'accent-surface text-white'
                      : 'bg-white dark:bg-[#2C2C32] text-[#111113] dark:text-white'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-2 text-[11px]">
              <label className="space-y-1">
                <span>Bright {Math.round(brightness * 100)}%</span>
                <input
                  type="range"
                  min={0.6}
                  max={1.5}
                  step={0.05}
                  value={brightness}
                  onChange={(e) => setBrightness(Number(e.target.value))}
                  className="w-full accent-[#7C3AED]"
                />
              </label>
              <label className="space-y-1">
                <span>Contrast {Math.round(contrast * 100)}%</span>
                <input
                  type="range"
                  min={0.6}
                  max={1.6}
                  step={0.05}
                  value={contrast}
                  onChange={(e) => setContrast(Number(e.target.value))}
                  className="w-full accent-[#7C3AED]"
                />
              </label>
              <label className="space-y-1">
                <span>Sat {Math.round(saturation * 100)}%</span>
                <input
                  type="range"
                  min={0}
                  max={2}
                  step={0.05}
                  value={saturation}
                  onChange={(e) => setSaturation(Number(e.target.value))}
                  className="w-full accent-[#7C3AED]"
                />
              </label>
            </div>
            <button
              type="button"
              onClick={() => {
                setFilterId('normal');
                setBrightness(1);
                setContrast(1);
                setSaturation(1);
              }}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#7C3AED] dark:text-[#A78BFA] cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" /> Reset filters
            </button>
          </div>
        )}

        {activeTool === 'text' && (
          <div className="space-y-3">
            <textarea
              rows={2}
              value={newText}
              onChange={(e) => setNewText(e.target.value)}
              placeholder="Type your story text…"
              maxLength={180}
              className="ios-input w-full rounded-xl p-3 text-sm outline-none resize-none"
            />
            <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
              {FONT_OPTIONS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setNewFont(f.id)}
                  style={{ fontFamily: f.family }}
                  className={`shrink-0 rounded-xl px-3 py-1.5 text-xs cursor-pointer ${
                    newFont === f.id
                      ? 'accent-surface text-white'
                      : 'bg-white dark:bg-[#2C2C32] text-[#111113] dark:text-white'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {SWATCH_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setNewColor(c)}
                  className={`h-6 w-6 rounded-full border-2 cursor-pointer ${
                    newColor === c ? 'border-[#7C3AED] scale-110' : 'border-black/15 dark:border-white/20'
                  }`}
                  style={{ background: c }}
                />
              ))}
              <input
                type="color"
                value={newColor}
                onChange={(e) => setNewColor(e.target.value)}
                aria-label="Custom text color"
                className="h-6 w-8 cursor-pointer rounded"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-1">
                {(['none', 'glass', 'solid', 'outline'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setNewBgMode(m)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold capitalize cursor-pointer ${
                      newBgMode === m ? 'bg-[#111113] text-white dark:bg-white dark:text-black' : 'bg-black/6 dark:bg-white/10'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
              <div className="flex gap-1">
                {([
                  { id: 'left', icon: AlignLeft },
                  { id: 'center', icon: AlignCenter },
                  { id: 'right', icon: AlignRight },
                ] as const).map((al) => {
                  const Icon = al.icon;
                  return (
                    <button
                      key={al.id}
                      type="button"
                      onClick={() => setNewAlign(al.id)}
                      className={`flex h-7 w-7 items-center justify-center rounded-lg cursor-pointer ${
                        newAlign === al.id ? 'accent-surface text-white' : 'bg-black/6 dark:bg-white/10'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 text-[11px]">
              <label className="space-y-1">
                <span>Size ({newFontSize}px)</span>
                <input
                  type="range"
                  min={16}
                  max={52}
                  value={newFontSize}
                  onChange={(e) => setNewFontSize(Number(e.target.value))}
                  className="w-full accent-[#7C3AED]"
                />
              </label>
              <label className="space-y-1">
                <span>Animation (Preview)</span>
                <select
                  value={newAnim}
                  onChange={(e) => setNewAnim(e.target.value as TextAnim)}
                  className="ios-input h-8 w-full rounded-lg px-2 text-xs outline-none"
                >
                  <option value="none">None</option>
                  <option value="pop">Pop</option>
                  <option value="fade">Fade</option>
                  <option value="slide">Slide Up</option>
                  <option value="pulse">Pulse</option>
                </select>
              </label>
            </div>
            <button
              type="button"
              onClick={addOrUpdateTextLayer}
              disabled={!newText.trim()}
              className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-full accent-surface text-xs font-semibold text-white disabled:opacity-45 cursor-pointer"
            >
              <Check className="h-3.5 w-3.5" />
              {selectedLayer?.kind === 'text' ? 'Update selected text' : 'Add text to Story'}
            </button>
          </div>
        )}

        {activeTool === 'stickers' && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {CUSTOM_BADGES.map((b) => (
                <button
                  key={b.label}
                  type="button"
                  onClick={() => addCustomBadge(b.label, b.color)}
                  className="rounded-full px-3 py-1.5 text-[11px] font-bold text-white cursor-pointer"
                  style={{ background: b.color }}
                >
                  {b.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() =>
                  addCustomBadge(
                    `🕒 ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
                    '#111113',
                    'time',
                  )
                }
                className="rounded-full bg-[#111113] dark:bg-white px-3 py-1.5 text-[11px] font-bold text-white dark:text-black cursor-pointer"
              >
                + Time sticker
              </button>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={locationBadgeText}
                onChange={(e) => setLocationBadgeText(e.target.value)}
                placeholder="City / location sticker"
                className="ios-input h-9 flex-1 rounded-xl px-3 text-xs outline-none"
              />
              <button
                type="button"
                disabled={!locationBadgeText.trim()}
                onClick={() => {
                  addCustomBadge(`📍 ${locationBadgeText.trim()}`, '#2563EB', 'location');
                  setLocationBadgeText('');
                }}
                className="rounded-xl bg-[#2563EB] px-3 text-xs font-semibold text-white disabled:opacity-40 cursor-pointer"
              >
                Add
              </button>
            </div>

            <div className="space-y-2">
              {EMOJI_GROUPS.map((g) => (
                <div key={g.label} className="space-y-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#6E6E73] dark:text-[#98989F]">
                    {g.label}
                  </span>
                  <div className="grid grid-cols-6 gap-1.5">
                    {g.items.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => addEmojiSticker(emoji)}
                        className="flex h-10 items-center justify-center rounded-xl bg-white/80 dark:bg-white/10 text-xl hover:scale-110 transition-transform cursor-pointer"
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="border-t border-black/8 dark:border-white/10 pt-3 space-y-2">
              <div className="flex gap-2">
                <input
                  type="text"
                  inputMode="url"
                  value={gifUrlInput}
                  onChange={(e) => setGifUrlInput(e.target.value)}
                  placeholder="Paste GIF URL (https://...)"
                  className="ios-input h-9 flex-1 rounded-xl px-3 text-xs outline-none"
                />
                <button
                  type="button"
                  onClick={addGifUrlLayer}
                  className="rounded-xl bg-[#111113] dark:bg-white px-3 text-xs font-semibold text-white dark:text-black cursor-pointer"
                >
                  Add GIF
                </button>
              </div>
              <p className="text-[10px] text-[#6E6E73] dark:text-[#98989F]">
                Live GIF catalog search requires a Giphy/Tenor API key; pasting any direct GIF URL works right now.
              </p>
            </div>
          </div>
        )}

        {activeTool === 'draw' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-1.5">
                {([
                  { id: 'pen', label: 'Pen', icon: PenTool },
                  { id: 'neon', label: 'Neon', icon: Sparkles },
                  { id: 'highlighter', label: 'Mark', icon: Highlighter },
                  { id: 'eraser', label: 'Erase', icon: Eraser },
                ] as const).map((b) => {
                  const Icon = b.icon;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setDrawBrush(b.id)}
                      className={`flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                        drawBrush === b.id ? 'accent-surface text-white' : 'bg-white dark:bg-[#2C2C32]'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {b.label}
                    </button>
                  );
                })}
              </div>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={undoDraw}
                  disabled={drawingHistory.length === 0}
                  className="flex items-center gap-1 rounded-full bg-black/6 dark:bg-white/10 px-2.5 py-1.5 text-xs font-medium disabled:opacity-40 cursor-pointer"
                >
                  <Undo2 className="h-3.5 w-3.5" /> Undo
                </button>
                <button
                  type="button"
                  onClick={clearDrawing}
                  className="rounded-full bg-rose-500/12 px-2.5 py-1.5 text-xs font-medium text-rose-600 cursor-pointer"
                >
                  Clear
                </button>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {SWATCH_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setDrawColor(c)}
                  className={`h-6 w-6 rounded-full border-2 cursor-pointer ${
                    drawColor === c ? 'border-[#7C3AED] scale-110' : 'border-black/15'
                  }`}
                  style={{ background: c }}
                />
              ))}
              <input
                type="color"
                value={drawColor}
                onChange={(e) => setDrawColor(e.target.value)}
                className="h-6 w-8 rounded cursor-pointer"
              />
              <label className="ml-auto flex items-center gap-2 text-[11px]">
                <span>Size</span>
                <input
                  type="range"
                  min={2}
                  max={22}
                  value={drawSize}
                  onChange={(e) => setDrawSize(Number(e.target.value))}
                  className="w-24 accent-[#7C3AED]"
                />
              </label>
            </div>
            <p className="text-[11px] text-[#6E6E73] dark:text-[#98989F]">
              Draw directly on the Story canvas above with your finger or mouse.
            </p>
          </div>
        )}

        {activeTool === 'bg' && (
          <div className="space-y-3">
            <div className="grid grid-cols-4 gap-2">
              {BG_PRESETS.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setBgId(b.id)}
                  className={`flex h-11 items-center justify-center rounded-xl text-xs font-semibold text-white border-2 cursor-pointer ${
                    bgId === b.id ? 'border-[#7C3AED] scale-[1.03]' : 'border-transparent'
                  }`}
                  style={{ background: b.id === 'custom' ? customBgColor : b.css }}
                >
                  {b.label}
                </button>
              ))}
            </div>
            {bgId === 'custom' && (
              <label className="flex items-center gap-3 text-xs">
                <span>Custom solid colour</span>
                <input
                  type="color"
                  value={customBgColor}
                  onChange={(e) => setCustomBgColor(e.target.value)}
                  className="h-8 w-12 cursor-pointer rounded"
                />
              </label>
            )}
          </div>
        )}

        {activeTool === 'music' && (
          <div className="space-y-2">
            {music ? (
              <div className="flex items-center justify-between gap-3 rounded-xl bg-[#7C3AED]/10 p-3">
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-[#111113] dark:text-white">
                    {music.title}
                  </div>
                  <div className="truncate text-xs text-[#6E6E73] dark:text-[#98989F]">
                    {music.artist} · {music.clipStartSec}s–{music.clipStartSec + music.clipDurationSec}s
                  </div>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowMusicPicker(true)}
                    className="rounded-full bg-white dark:bg-[#2C2C32] px-3 py-1.5 text-xs font-semibold cursor-pointer"
                  >
                    Edit / Trim
                  </button>
                  <button
                    type="button"
                    onClick={() => setMusic(null)}
                    className="flex h-8 w-8 items-center justify-center rounded-full text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setShowMusicPicker(true)}
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl accent-surface text-sm font-semibold text-white cursor-pointer"
              >
                <Music2 className="h-4 w-4" />
                Select song, trim clip & add lyrics
              </button>
            )}
            <p className="text-[11px] text-[#6E6E73] dark:text-[#98989F]">
              Drag, pinch-zoom, or rotate the music sticker directly on the canvas. Automatic synced lyrics require a licensed provider (Musixmatch/LyricFind); custom lyrics lines work right now.
            </p>
          </div>
        )}
      </div>

      {/* Caption input */}
      <div>
        <div className="mb-1 flex justify-between text-xs text-[#6E6E73] dark:text-[#98989F]">
          <label htmlFor="story-caption">Story caption (optional)</label>
          <span className="tabular-nums">
            {caption.length}/{LIMITS.storyCaptionMax}
          </span>
        </div>
        <input
          id="story-caption"
          type="text"
          maxLength={LIMITS.storyCaptionMax}
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          placeholder="Add a note for viewers…"
          className="ios-input h-11 w-full rounded-2xl px-4 text-sm outline-none"
        />
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-200">
          {error}
        </div>
      )}

      {toast && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-200">
          <CheckCircle2 className="h-4 w-4" />
          {toast}
        </div>
      )}

      {/* Publish Button */}
      <button
        type="button"
        disabled={publishing}
        onClick={() => void handlePublish()}
        className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-full accent-surface text-sm font-semibold text-white shadow-md disabled:opacity-55 cursor-pointer"
      >
        {publishing ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            <span className="tabular-nums">Publishing Story {progress ?? 0}%</span>
          </>
        ) : (
          <>
            <Bookmark className="h-4 w-4" />
            <span>Share Story</span>
          </>
        )}
      </button>

      {/* Fullscreen Story Preview Modal */}
      <AnimatePresence>
        {previewOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setPreviewOpen(false)}
            className="fixed inset-0 z-[70] flex flex-col items-center justify-center bg-black/92 p-4 backdrop-blur-md gap-4"
          >
            <div onClick={(e) => e.stopPropagation()} className="w-full max-w-[360px]">
              {renderCanvasContent(true)}
            </div>
            <div onClick={(e) => e.stopPropagation()} className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                className="flex min-h-[42px] items-center gap-1.5 rounded-full bg-white/15 px-5 text-xs font-semibold text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
                Back to edit
              </button>
              <button
                type="button"
                onClick={() => {
                  setPreviewOpen(false);
                  void handlePublish();
                }}
                className="flex min-h-[42px] items-center gap-1.5 rounded-full accent-surface px-6 text-xs font-semibold text-white cursor-pointer"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                Publish now
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Real Music Picker & Trimmer */}
      <AnimatePresence>
        {showMusicPicker && (
          <MusicPickerSheet
            initialMusic={music}
            onApply={(selected) => {
              setMusic(selected);
              setMusicPos((prev) => ({ ...prev, y: selected.stickerY }));
              setShowMusicPicker(false);
              flashToast('Music added');
            }}
            onRemove={() => {
              setMusic(null);
              setShowMusicPicker(false);
            }}
            onClose={() => setShowMusicPicker(false)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
