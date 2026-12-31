import { useRef } from 'react';

/**
 * Radix returns focus only to its own Trigger, and our dialogs are opened from state.
 * This remembers what had focus, and falls back to the page content if that control is gone.
 */
export function useReturnFocus() {
  const opener = useRef<HTMLElement | null>(null);
  return {
    onOpenAutoFocus: () => { opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null; },
    onCloseAutoFocus: (event: Event) => {
      event.preventDefault();
      const target = opener.current?.isConnected && opener.current !== document.body ? opener.current : document.getElementById('content');
      target?.focus({ preventScroll: true });
    },
  };
}
