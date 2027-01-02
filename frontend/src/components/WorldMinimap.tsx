import React, { useRef, useState } from 'react';
import { Camera, Compass, Download, Map as MapIcon, Minimize2, Upload } from 'lucide-react';
import { WORLD_NPCS } from '../data/worldNpcs';
import { PANDEMONIUM_PORTAL_X, PANDEMONIUM_PORTAL_Y } from '../game/drunkenRefluxTypes';
import { useLanguage } from '../i18n/LanguageContext';
import {
  BoardImageItem,
  CameraState,
  ChibiUser,
  ShapeItem,
  StrokeItem,
  TextItem,
  WORLD_CENTER_X,
  WORLD_CENTER_Y,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../types/board';

interface WorldMinimapProps {
  camera: CameraState;
  users: ChibiUser[];
  selfId: string;
  strokes: StrokeItem[];
  texts: TextItem[];
  shapes: ShapeItem[];
  images: BoardImageItem[];
  onPanToWorld: (x: number, y: number) => void;
  onTeleportHome: () => void;
  onExportJson: () => void;
  onImportJson: (file: File) => void;
  onExportPng: () => void;
}

export const WorldMinimap: React.FC<WorldMinimapProps> = React.memo(
  ({
    camera,
    users,
    selfId,
    strokes,
    texts,
    shapes,
    images,
    onPanToWorld,
    onTeleportHome,
    onExportJson,
    onImportJson,
    onExportPng,
  }) => {
    const { t } = useLanguage();
    const [expanded, setExpanded] = useState(false);
    const importRef = useRef<HTMLInputElement>(null);

    const selfUser = users.find((u) => u.id === selfId);
    const playerX = Math.round(selfUser?.x ?? WORLD_CENTER_X);
    const playerY = Math.round(selfUser?.y ?? WORLD_CENTER_Y);

    const handleMapClick = (e: React.MouseEvent<HTMLDivElement>) => {
      e.stopPropagation();
      const rect = e.currentTarget.getBoundingClientRect();
      const rx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const ry = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
      onPanToWorld(rx * WORLD_WIDTH, ry * WORLD_HEIGHT);
    };

    const pctX = (x: number) => `${(Math.max(0, Math.min(WORLD_WIDTH, x)) / WORLD_WIDTH) * 100}%`;
    const pctY = (y: number) => `${(Math.max(0, Math.min(WORLD_HEIGHT, y)) / WORLD_HEIGHT) * 100}%`;

    return (
      <div
        data-testid="world-minimap"
        data-board-interactive="true"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        className="pointer-events-auto absolute bottom-16 right-3 z-[35] select-none"
      >
        <input
          ref={importRef}
          type="file"
          accept=".json,application/json"
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) onImportJson(file);
          }}
        />

        {!expanded ? (
          <div className="flex items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white/95 px-2.5 py-1.5 shadow-md backdrop-blur">
            <button
              type="button"
              onClick={() => setExpanded(true)}
              className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-800 hover:text-[#2563EB] cursor-pointer"
              title={t('Mở bản đồ nhỏ 5000×5000', 'Open 5000×5000 Minimap')}
            >
              <MapIcon className="h-3.5 w-3.5 text-[#2563EB]" />
              <span className="font-mono-tech">
                {playerX}, {playerY}
              </span>
            </button>
            <span className="h-3.5 w-px bg-slate-200" />
            <button
              type="button"
              onClick={onTeleportHome}
              className="text-[11px] font-semibold text-slate-600 hover:text-[#2563EB] cursor-pointer"
              title={t('Về Trạm Khởi Đầu', 'Return to Info Center')}
            >
              <Compass className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <div className="w-[196px] overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 shadow-xl backdrop-blur-md">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2">
              <div className="flex items-center gap-1.5">
                <MapIcon className="h-3.5 w-3.5 text-[#2563EB]" />
                <span className="text-[11px] font-bold tracking-tight text-slate-900">
                  {t('Bản đồ 5000×5000', 'World Map')}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setExpanded(false)}
                className="flex h-5 w-5 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                aria-label={t('Thu gọn bản đồ', 'Collapse minimap')}
              >
                <Minimize2 className="h-3 w-3" />
              </button>
            </div>

            {/* Interactive Radar Plane */}
            <div
              onClick={handleMapClick}
              title={t('Bấm vào bất kỳ vị trí nào để di chuyển góc nhìn', 'Click anywhere to pan camera')}
              className="relative mx-2.5 mt-2.5 h-[142px] cursor-crosshair overflow-hidden rounded-xl border border-slate-200 bg-slate-50"
            >
              {/* Subtle sector grid */}
              <div
                className="pointer-events-none absolute inset-0 opacity-40"
                style={{
                  backgroundImage:
                    'linear-gradient(to right, #cbd5e1 1px, transparent 1px), linear-gradient(to bottom, #cbd5e1 1px, transparent 1px)',
                  backgroundSize: '25% 25%',
                }}
              />

              {/* Info Center Plaza zone */}
              <div
                className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-sm border border-[#2563EB]/60 bg-[#2563EB]/15"
                style={{
                  left: pctX(WORLD_CENTER_X),
                  top: pctY(WORLD_CENTER_Y),
                  width: '24%',
                  height: '9%',
                }}
              />

              {/* Drawn objects dots (sampled for fast render) */}
              {shapes.slice(0, 40).map((s) => (
                <span
                  key={s.id}
                  className="pointer-events-none absolute h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-slate-400"
                  style={{ left: pctX(s.x), top: pctY(s.y) }}
                />
              ))}
              {texts.slice(0, 40).map((txt) => (
                <span
                  key={txt.id}
                  className="pointer-events-none absolute h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber-500"
                  style={{ left: pctX(txt.x), top: pctY(txt.y) }}
                />
              ))}
              {images.slice(0, 30).map((img) => (
                <span
                  key={img.id}
                  className="pointer-events-none absolute h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-xs bg-emerald-500/80"
                  style={{ left: pctX(img.x), top: pctY(img.y) }}
                />
              ))}
              {strokes.slice(0, 40).map((st) => {
                const pt = st.points[0];
                if (!pt) return null;
                return (
                  <span
                    key={st.id}
                    className="pointer-events-none absolute h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-slate-500/70"
                    style={{ left: pctX(pt.x), top: pctY(pt.y) }}
                  />
                );
              })}

              {/* World NPCs */}
              {WORLD_NPCS.map((npc) => (
                <span
                  key={npc.id}
                  className="pointer-events-none absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full ring-1 ring-white"
                  style={{
                    left: pctX(WORLD_CENTER_X + npc.offsetX),
                    top: pctY(WORLD_CENTER_Y + npc.offsetY),
                    backgroundColor: npc.badgeColor,
                  }}
                />
              ))}

              {/* Pandemonium Bar · Reflux Portal */}
              <button
                type="button"
                data-testid="minimap-pandemonium-dot"
                title={t('🍷 Cổng Tửu Quán Pandemonium', '🍷 Pandemonium Bar Portal')}
                aria-label={t('Cổng Tửu Quán Pandemonium', 'Pandemonium Bar Portal')}
                onClick={(e) => {
                  e.stopPropagation();
                  onPanToWorld(PANDEMONIUM_PORTAL_X, PANDEMONIUM_PORTAL_Y);
                }}
                className="absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-rose-600 ring-2 ring-amber-300 shadow-[0_0_8px_#F43F5E] animate-pulse cursor-pointer"
                style={{
                  left: pctX(PANDEMONIUM_PORTAL_X),
                  top: pctY(PANDEMONIUM_PORTAL_Y),
                }}
              />

              {/* Camera center indicator */}
              <div
                className="pointer-events-none absolute h-5 w-7 -translate-x-1/2 -translate-y-1/2 rounded-xs border border-[#2563EB]/70 bg-[#2563EB]/10"
                style={{ left: pctX(camera.x), top: pctY(camera.y) }}
              />

              {/* Users */}
              {users.map((u) => {
                const isSelf = u.id === selfId;
                return (
                  <span
                    key={u.id}
                    className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white ${
                      isSelf ? 'h-2.5 w-2.5 bg-[#2563EB] shadow-sm' : 'h-2 w-2 bg-emerald-500'
                    }`}
                    style={{ left: pctX(u.x), top: pctY(u.y) }}
                  />
                );
              })}
            </div>

            {/* Coordinates + Quick Actions */}
            <div className="px-2.5 pt-2 pb-2.5">
              <div className="mb-2 flex items-center justify-between text-[10px] font-medium text-slate-500">
                <span className="font-mono-tech">
                  X:{playerX} · Y:{playerY}
                </span>
                <button
                  type="button"
                  onClick={onTeleportHome}
                  className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-0.5 font-semibold text-[#2563EB] hover:bg-blue-100 cursor-pointer"
                >
                  <Compass className="h-3 w-3" />
                  {t('Về Trạm', 'Center')}
                </button>
              </div>

              <div className="grid grid-cols-3 gap-1 border-t border-slate-100 pt-2">
                <button
                  type="button"
                  onClick={onExportJson}
                  title={t('Lưu toàn bộ bảng ra file JSON', 'Export board JSON')}
                  className="flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white py-1 text-[10px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <Download className="h-3 w-3" />
                  JSON
                </button>
                <button
                  type="button"
                  onClick={() => importRef.current?.click()}
                  title={t('Nhập lại file JSON đã lưu', 'Import board JSON')}
                  className="flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white py-1 text-[10px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <Upload className="h-3 w-3" />
                  {t('Nhập', 'Load')}
                </button>
                <button
                  type="button"
                  onClick={onExportPng}
                  title={t('Tải ảnh PNG của bảng vẽ', 'Export PNG snapshot')}
                  className="flex items-center justify-center gap-1 rounded-lg bg-slate-900 py-1 text-[10px] font-semibold text-white hover:bg-slate-800 cursor-pointer"
                >
                  <Camera className="h-3 w-3" />
                  PNG
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }
);

WorldMinimap.displayName = 'WorldMinimap';
