/**
 * Tabs of one browser share the session cookie. When one tab signs in or out, the others must drop
 * what they show, or they would keep one business on screen while answering for another.
 */
const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('sb-session');
export const announceSession = () => channel?.postMessage('changed');
export function onSessionChange(run: () => void) {
  channel?.addEventListener('message', run);
  return () => channel?.removeEventListener('message', run);
}
