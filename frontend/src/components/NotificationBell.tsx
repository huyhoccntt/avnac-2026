import React, { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Bell, CheckCheck, ChevronRight, Megaphone, Users, X, Zap, DoorOpen } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import type { Inbox } from '../utils/notifications';

export function NotificationBell({ inbox, onFriends }: { inbox: Inbox; onFriends?: () => void }) {
  const { t, isEn } = useLanguage();
  const items = useSyncExternalStore(inbox.subscribe, inbox.snapshot);
  const unread = items.filter(item => !item.read).length;
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  const id = useId();
  const title = t('Thông báo', 'Notifications');
  const labels = {
    system: [Megaphone, t('Hệ thống', 'System')],
    room: [DoorOpen, t('Phòng', 'Room')],
    friends: [Users, t('Bạn bè', 'Friends')],
    notri: [Zap, 'NÔTRI'],
  } as const;
  const close = () => { setOpen(false); trigger.current?.focus(); };

  useLayoutEffect(() => {
    if (!open) return;
    const position = () => {
      const anchor = trigger.current!.getBoundingClientRect();
      const el = panel.current!;
      el.style.top = anchor.bottom + 10 + 'px';
      el.style.right = Math.max(8, Math.min(window.innerWidth - anchor.right, window.innerWidth - el.offsetWidth - 8)) + 'px';
      el.style.maxHeight = 'min(440px, calc(100dvh - ' + (anchor.bottom + 20) + 'px))';
    };
    position();
    window.addEventListener('resize', position);
    return () => window.removeEventListener('resize', position);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.stopPropagation(); close(); }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    window.addEventListener('keydown', escape, true);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
      window.removeEventListener('keydown', escape, true);
    };
  }, [open]);

  return <div ref={root} className="relative shrink-0">
    <button type="button" ref={trigger} data-testid="header-notifications-btn" title={title}
      aria-label={unread ? t(`Thông báo, ${unread} chưa đọc`, `Notifications, ${unread} unread`) : title}
      aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(v => !v)}
      className={'relative grid h-9 w-9 cursor-pointer place-items-center rounded-lg hover:bg-blue-50 hover:text-[#2563EB] ' +
        (open ? 'bg-blue-50 text-[#2563EB]' : 'text-[#111827]')}>
      <Bell size={19} />
      {unread > 0 && <span aria-hidden="true" data-testid="notification-count"
        className="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-red-600 px-1 text-center text-[10px] font-bold leading-4 text-white ring-2 ring-white">
        {unread > 9 ? '9+' : unread}
      </span>}
    </button>
    {open && <section id={id} ref={panel} aria-label={title} data-testid="notification-panel"
      className="notification-panel fixed z-50 flex w-[min(360px,calc(100vw-16px))] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-left text-[#111827] shadow-xl">
      <div className="flex shrink-0 items-center gap-2 border-b border-slate-100 py-2 pl-4 pr-2">
        <h2 className="flex-1 text-base font-bold">{title}</h2>
        {unread > 0 && <button type="button" onClick={() => inbox.markRead()}
          className="flex min-h-8 cursor-pointer items-center gap-1 rounded-md px-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50">
          <CheckCheck size={15} /> {t('Đọc tất cả', 'Mark all read')}
        </button>}
        <button type="button" onClick={close} className="grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-slate-500 hover:bg-slate-100"
          aria-label={t('Đóng thông báo', 'Close notifications')}><X size={17} /></button>
      </div>
      <div className="overflow-y-auto overscroll-contain">
        {!items.length && <div className="flex flex-col items-center gap-3 px-5 py-10 text-sm text-slate-500">
          <Bell size={24} className="text-slate-400" />{t('Chưa có thông báo', 'No notifications yet')}
        </div>}
        {items.map(item => {
          const [Icon, label] = labels[item.kind];
          const friends = item.kind === 'friends' && onFriends;
          return <button key={item.id} type="button"
            onClick={() => { inbox.markRead(item.id); if (friends) { setOpen(false); friends(); } }}
            className={'flex w-full cursor-pointer items-start gap-3 border-b border-slate-100 px-4 py-3 text-left last:border-0 hover:bg-slate-100 ' +
              (item.read ? '' : 'bg-blue-50/60')}>
            <span className={'grid h-8 w-8 shrink-0 place-items-center rounded-full ' + (item.read ? 'bg-slate-100 text-slate-500' : 'bg-blue-100 text-blue-700')}>
              <Icon size={16} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2 text-xs font-bold">
                {label}
                {!item.read && <span className="h-1.5 w-1.5 rounded-full bg-[#2563EB]"><span className="sr-only">{t('Chưa đọc', 'Unread')}</span></span>}
                <time className="ml-auto text-[11px] font-normal text-slate-500">
                  {new Date(item.createdAt).toLocaleString(isEn ? 'en-GB' : 'vi-VN', {day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})}
                </time>
              </span>
              <span className="mt-1 block whitespace-pre-line text-[13px] leading-5 text-slate-700 [overflow-wrap:anywhere]">{item.message}</span>
            </span>
            {friends && <ChevronRight size={14} className="self-center text-slate-400" />}
          </button>;
        })}
      </div>
    </section>}
  </div>;
}
