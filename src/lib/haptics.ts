export type HapticStyle = 'light' | 'medium' | 'success';

export function triggerHaptic(style: HapticStyle = 'light'): void {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
      return;
    }
    if (style === 'light') {
      navigator.vibrate(10);
    } else if (style === 'medium') {
      navigator.vibrate(18);
    } else {
      navigator.vibrate([12, 30, 14]);
    }
  } catch {
    // Gracefully ignore when blocked or unsupported
  }
}
