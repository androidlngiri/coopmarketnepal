import { useEffect } from 'react';

let activeLocks = 0;
let savedOverflow = '';

/**
 * Ref-counted body scroll lock so nested modals keep background scrolling disabled
 * until the last modal closes.
 */
export function useBodyScrollLock(locked: boolean): void {
  useEffect(() => {
    if (!locked || typeof document === 'undefined') return;
    if (activeLocks === 0) {
      savedOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    activeLocks += 1;
    return () => {
      activeLocks = Math.max(0, activeLocks - 1);
      if (activeLocks === 0) {
        document.body.style.overflow = savedOverflow;
      }
    };
  }, [locked]);
}
