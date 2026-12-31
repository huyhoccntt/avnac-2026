import { INBOX_LIMIT, type NoticeDelivery, type WorldNotice } from '../types/notification.ts';

export type InboxItem = WorldNotice & { read: boolean };

export function createInbox(accountId: string | null) {
  const storageKey = 'anva.notifications.read.v1.' + (accountId ?? 'guest');
  // Leave private messages on the server. Remember only opaque read IDs on this browser.
  let read = new Set<string>();
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
    if (Array.isArray(saved)) read = new Set(saved.filter(id => typeof id === 'string'));
  } catch { /* Storage is optional. */ }
  const listeners = new Set<() => void>();
  let items: InboxItem[] = [];
  function update(next: InboxItem[]) {
    items = next;
    listeners.forEach(listener => listener());
  }
  function receive(delivery: NoticeDelivery) {
    if (delivery.recipientId !== null && delivery.recipientId !== accountId) return;
    const existing = new Set(items.map(item => item.id));
    const incoming: InboxItem[] = [];
    for (const item of delivery.items) {
      if (existing.has(item.id)) continue;
      existing.add(item.id);
      incoming.push({ ...item, read: read.has(item.id) });
    }
    if (!incoming.length) return;
    update([...incoming, ...items].sort((a, b) => b.createdAt - a.createdAt).slice(0, INBOX_LIMIT));
    if (delivery.live) return incoming.find(item => !item.read)?.message;
  }
  function markRead(id?: string) {
    for (const item of items) {
      if ((!id || item.id === id) && !item.read) read.add(item.id);
    }
    update(items.map(item => read.has(item.id) ? { ...item, read: true } : item));
    read = new Set([...read].slice(-INBOX_LIMIT * 4));
    try { localStorage.setItem(storageKey, JSON.stringify([...read])); } catch { /* In-memory only. */ }
  }
  return {
    receive, markRead,
    snapshot: () => items,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

export type Inbox = ReturnType<typeof createInbox>;
