import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { WORLD_NPCS, type WorldNpcDefinition } from '../data/worldNpcs';
import { WORLD_CENTER_X, WORLD_CENTER_Y } from '../types/board';
import { getTransparentSpriteUrl } from '../utils/spriteCutout';
import { computeDepthZIndex } from '../utils/worldCollision';

export const HuyNpcStation: React.FC = React.memo(() => {
  const [sprites, setSprites] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    WORLD_NPCS.forEach((npc) => {
      map[npc.id] = npc.sprite;
    });
    return map;
  });
  const [activeNpc, setActiveNpc] = useState<WorldNpcDefinition | null>(null);
  const [tab, setTab] = useState<'talk' | 'guide'>('talk');
  const [dialogIdx, setDialogIdx] = useState(0);

  useEffect(() => {
    let cancelled = false;
    WORLD_NPCS.forEach((npc) => {
      void getTransparentSpriteUrl(npc.sprite).then((url) => {
        if (!cancelled) {
          setSprites((prev) => (prev[npc.id] === url ? prev : { ...prev, [npc.id]: url }));
        }
      });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!activeNpc) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setActiveNpc(null);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [activeNpc]);

  const openNpcDialog = (npc: WorldNpcDefinition, nextTab: 'talk' | 'guide') => {
    setActiveNpc(npc);
    setTab(nextTab);
    setDialogIdx(0);
  };

  return (
    <>
      {WORLD_NPCS.map((npc, idx) => {
        const left = WORLD_CENTER_X + npc.offsetX;
        const top = WORLD_CENTER_Y + npc.offsetY;
        const depthZ = computeDepthZIndex(top + 95);
        const spriteSrc = sprites[npc.id] ?? npc.sprite;
        const staggerDelay = `${idx * 0.65}s`;

        return (
          <div
            key={npc.id}
            data-testid={npc.id}
            data-board-interactive="true"
            className="absolute pointer-events-auto select-none flex flex-col items-center"
            style={{ left, top, zIndex: depthZ }}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Speech bubble */}
            <div
              className="animate-npc-bubble-float relative mb-1.5 max-w-[200px] rounded-2xl border border-slate-200/90 bg-white/95 px-3 py-1.5 text-center text-[11px] font-semibold text-slate-800 shadow-md backdrop-blur"
              style={{ animationDelay: staggerDelay }}
            >
              “{npc.bubbleText}”
              <span className="absolute -bottom-1.5 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rotate-45 border-b border-r border-slate-200/90 bg-white/95" />
            </div>

            {/* Clickable Chibi NPC */}
            <button
              type="button"
              onClick={() => openNpcDialog(npc, 'talk')}
              className="group flex flex-col items-center cursor-pointer focus:outline-none"
              title={`Nhấn để nói chuyện & xem hướng dẫn từ ${npc.name}`}
            >
              <span
                className="mb-0.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold text-white shadow-sm transition-transform duration-200 group-hover:-translate-y-0.5"
                style={{ backgroundColor: npc.badgeColor }}
              >
                {npc.name}
              </span>
              <img
                src={spriteSrc}
                alt={npc.name}
                draggable={false}
                style={{ animationDelay: staggerDelay }}
                className="animate-npc-breathe h-24 w-24 object-contain transition-transform duration-200 group-hover:scale-110 drop-shadow-[0_6px_12px_rgba(15,23,42,0.18)]"
              />
              <span className="-mt-1.5 block h-2.5 w-14 rounded-full bg-slate-900/18 blur-[2px]" />
            </button>

            {/* Quick action buttons */}
            <div className="mt-1.5 flex items-center gap-1">
              <button
                type="button"
                onClick={() => openNpcDialog(npc, 'talk')}
                className="rounded-full border border-slate-200 bg-white/95 px-2.5 py-0.5 text-[10px] font-semibold text-slate-700 shadow-xs transition-all hover:-translate-y-0.5 hover:bg-slate-50 cursor-pointer"
              >
                💬 Nói chuyện
              </button>
              <button
                type="button"
                onClick={() => openNpcDialog(npc, 'guide')}
                className="rounded-full bg-slate-900 px-2.5 py-0.5 text-[10px] font-semibold text-white shadow-xs transition-all hover:-translate-y-0.5 hover:bg-slate-800 cursor-pointer"
              >
                📖 Hướng dẫn
              </button>
            </div>
          </div>
        );
      })}

      {activeNpc &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            data-board-interactive="true"
            role="dialog"
            aria-modal="true"
            aria-label={`NPC ${activeNpc.name}`}
            className="animate-backdrop-fade fixed inset-0 z-[12000] flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm"
            onPointerDown={(e) => {
              e.stopPropagation();
              if (e.target === e.currentTarget) setActiveNpc(null);
            }}
            onClick={(e) => {
              e.stopPropagation();
              if (e.target === e.currentTarget) setActiveNpc(null);
            }}
          >
            <div
              className="animate-modal-pop-in w-full max-w-xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between bg-slate-900 px-5 py-4 text-white">
                <div className="flex items-center gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15 p-1">
                    <img
                      src={sprites[activeNpc.id] ?? activeNpc.sprite}
                      alt={activeNpc.name}
                      className="h-full w-full object-contain"
                      draggable={false}
                    />
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-300">
                      {activeNpc.subtitle}
                    </p>
                    <h3 className="text-base font-bold">NPC {activeNpc.name}</h3>
                  </div>
                </div>
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    setActiveNpc(null);
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveNpc(null);
                  }}
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-white/30 bg-white/15 text-base font-bold text-white hover:bg-white/30 cursor-pointer"
                  aria-label="Đóng"
                >
                  ✕
                </button>
              </div>

              <div className="border-b border-slate-100 bg-slate-50 px-5 py-2.5">
                <div className="inline-flex rounded-full border border-slate-200 bg-white p-1">
                  <button
                    type="button"
                    onClick={() => setTab('talk')}
                    className={`rounded-full px-4 py-1 text-xs font-semibold cursor-pointer transition-colors ${
                      tab === 'talk'
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    💬 Nói chuyện
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('guide')}
                    className={`rounded-full px-4 py-1 text-xs font-semibold cursor-pointer transition-colors ${
                      tab === 'guide'
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    📖 Hướng dẫn chi tiết
                  </button>
                </div>
              </div>

              <div className="max-h-[62vh] overflow-y-auto p-5">
                {tab === 'talk' ? (
                  <div className="flex flex-col items-center text-center">
                    <div className="relative mb-3 max-w-md rounded-2xl border border-slate-200 bg-slate-50 px-5 py-3 text-sm font-semibold text-slate-900 shadow-xs">
                      “{activeNpc.dialogs[dialogIdx % activeNpc.dialogs.length]}”
                      <span className="absolute -bottom-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 border-b border-r border-slate-200 bg-slate-50" />
                    </div>
                    <img
                      src={sprites[activeNpc.id] ?? activeNpc.sprite}
                      alt={activeNpc.name}
                      className="h-32 w-32 object-contain drop-shadow-md"
                      draggable={false}
                    />
                    <div className="mt-4 flex flex-wrap justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => setTab('guide')}
                        className="rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                      >
                        📖 Xem hướng dẫn chi tiết
                      </button>
                      <button
                        type="button"
                        onClick={() => setDialogIdx((i) => i + 1)}
                        className="rounded-full border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                      >
                        💬 Hỏi thêm ({(dialogIdx % activeNpc.dialogs.length) + 1}/{activeNpc.dialogs.length})
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {activeNpc.guideSections.map((item) => (
                      <div
                        key={item.title}
                        className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5"
                      >
                        <div className="text-xs font-bold text-slate-900">{item.title}</div>
                        <p className="mt-1 text-xs leading-relaxed text-slate-600">{item.desc}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
});

HuyNpcStation.displayName = 'HuyNpcStation';
