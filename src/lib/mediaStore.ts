import { useEffect, useState } from 'react';
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';

const MEDIA_PREFIX = 'media://';
const MAX_DATA_URL_LENGTH = 700_000;
const mediaCache = new Map<string, string>();
const inflightFetches = new Map<string, Promise<string>>();

export function isMediaStoreUrl(url?: string | null): boolean {
  return Boolean(url && url.startsWith(MEDIA_PREFIX));
}

export function extractMediaId(url?: string | null): string | null {
  if (!url || !url.startsWith(MEDIA_PREFIX)) return null;
  const id = url.slice(MEDIA_PREFIX.length).trim();
  return /^[a-zA-Z0-9_-]+$/.test(id) ? id : null;
}

function makeMediaId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `med_${Date.now().toString(36)}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not decode the selected image.'));
    };
    img.src = objectUrl;
  });
}

export async function compressImageToDataUrl(
  file: File,
): Promise<{ dataUrl: string; mimeType: 'image/jpeg' }> {
  const img = await loadImageElement(file);
  const attempts: Array<{ maxDim: number; quality: number }> = [
    { maxDim: 1080, quality: 0.8 },
    { maxDim: 920, quality: 0.72 },
    { maxDim: 760, quality: 0.62 },
    { maxDim: 600, quality: 0.5 },
    { maxDim: 480, quality: 0.42 },
  ];

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Image processing is not supported on this browser.');
  }

  for (const { maxDim, quality } of attempts) {
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
    canvas.width = width;
    canvas.height = height;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    if (
      dataUrl.length <= MAX_DATA_URL_LENGTH &&
      /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(dataUrl)
    ) {
      return { dataUrl, mimeType: 'image/jpeg' };
    }
  }

  throw new Error('This image is too complex to compress for upload. Try a smaller photo.');
}

export async function saveMediaToFirestore(
  ownerId: string,
  file: File,
  onProgress?: (percent: number) => void,
): Promise<string> {
  onProgress?.(20);
  const { dataUrl, mimeType } = await compressImageToDataUrl(file);
  onProgress?.(60);

  const mediaId = makeMediaId();
  const path = `media/${mediaId}`;
  try {
    await setDoc(doc(db, 'media', mediaId), {
      ownerId,
      mimeType,
      dataUrl,
      visibility: 'public',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  mediaCache.set(mediaId, dataUrl);
  onProgress?.(100);
  return `${MEDIA_PREFIX}${mediaId}`;
}

export async function saveAudioToFirestore(
  ownerId: string,
  blob: Blob,
): Promise<string> {
  const rawType = (blob.type || 'audio/webm').split(';')[0].trim().toLowerCase();
  const mimeType =
    rawType === 'audio/mp4' || rawType === 'audio/ogg' || rawType === 'audio/mpeg'
      ? rawType
      : 'audio/webm';

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not encode voice message.'));
    reader.readAsDataURL(blob);
  });

  if (dataUrl.length > MAX_DATA_URL_LENGTH) {
    throw new Error('Voice message is too long. Keep voice notes under 20 seconds.');
  }

  const normalized = dataUrl.replace(/^data:[^,]+,/, `data:${mimeType};base64,`);
  const mediaId = makeMediaId();
  try {
    await setDoc(doc(db, 'media', mediaId), {
      ownerId,
      mimeType,
      dataUrl: normalized,
      visibility: 'public',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `media/${mediaId}`);
  }

  mediaCache.set(mediaId, normalized);
  return `${MEDIA_PREFIX}${mediaId}`;
}

export async function deleteMediaAsset(mediaUrl?: string | null): Promise<void> {
  const mediaId = extractMediaId(mediaUrl);
  if (!mediaId) return;
  mediaCache.delete(mediaId);
  try {
    await deleteDoc(doc(db, 'media', mediaId));
  } catch {
    // Best-effort cleanup
  }
}

async function fetchMediaDataUrl(mediaId: string): Promise<string> {
  const cached = mediaCache.get(mediaId);
  if (cached) return cached;

  const existingPromise = inflightFetches.get(mediaId);
  if (existingPromise) return existingPromise;

  const promise = getDoc(doc(db, 'media', mediaId))
    .then((snap) => {
      if (!snap.exists()) return '';
      const dataUrl = String(snap.data().dataUrl || '');
      if (dataUrl) mediaCache.set(mediaId, dataUrl);
      return dataUrl;
    })
    .catch(() => '')
    .finally(() => {
      inflightFetches.delete(mediaId);
    });

  inflightFetches.set(mediaId, promise);
  return promise;
}

export function useResolvedMediaUrl(src?: string | null): string {
  const mediaId = extractMediaId(src);
  const [resolved, setResolved] = useState<string>(() => {
    if (!src) return '';
    if (!mediaId) return src;
    return mediaCache.get(mediaId) ?? '';
  });

  useEffect(() => {
    if (!src) {
      setResolved('');
      return;
    }
    if (!mediaId) {
      setResolved(src);
      return;
    }
    const cached = mediaCache.get(mediaId);
    if (cached) {
      setResolved(cached);
      return;
    }
    let cancelled = false;
    setResolved('');
    void fetchMediaDataUrl(mediaId).then((url) => {
      if (!cancelled) setResolved(url);
    });
    return () => {
      cancelled = true;
    };
  }, [src, mediaId]);

  return resolved;
}
