const STORAGE_KEY = 'connectio:inbox:starred';
const EVENT_NAME = 'connectio:starred-changed';

export function readStarredIds(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? new Set(parsed.filter((v): v is string => typeof v === 'string'))
      : new Set();
  } catch {
    return new Set();
  }
}

export function toggleStarredId(conversationId: string): boolean {
  const next = readStarredIds();
  let starred: boolean;
  if (next.has(conversationId)) {
    next.delete(conversationId);
    starred = false;
  } else {
    next.add(conversationId);
    starred = true;
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...next]));
  } catch {
    // Ignore storage failures.
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(EVENT_NAME));
  }
  return starred;
}

export function subscribeStarred(cb: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(EVENT_NAME, cb);
  window.addEventListener('storage', cb);
  return () => {
    window.removeEventListener(EVENT_NAME, cb);
    window.removeEventListener('storage', cb);
  };
}
