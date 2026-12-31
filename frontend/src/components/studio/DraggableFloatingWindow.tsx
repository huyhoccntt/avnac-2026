import React, { useRef } from 'react';
import { GripVertical, Pin, X } from 'lucide-react';

export interface FloatingPos {
  x: number;
  y: number;
}

interface DraggableFloatingWindowProps {
  id: string;
  title: string;
  icon?: React.ReactNode;
  position: FloatingPos;
  zIndex: number;
  width?: number;
  maxHeight?: string;
  darkTheme?: boolean;
  onMove: (id: string, next: FloatingPos) => void;
  onFocus: (id: string) => void;
  onClose?: () => void;
  onDock?: () => void;
  dockLabel?: string;
  headerExtra?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Smooth pointer-capture draggable panel container (used for movable Color Wheel,
 * Brush Library, Brush Settings, Layers, Filters, Navigator, etc.).
 */
export const DraggableFloatingWindow: React.FC<DraggableFloatingWindowProps> = ({
  id,
  title,
  icon,
  position,
  zIndex,
  width = 278,
  maxHeight = 'min(540px, calc(100% - 86px))',
  darkTheme = false,
  onMove,
  onFocus,
  onClose,
  onDock,
  dockLabel = 'Gắn lại lề',
  headerExtra,
  children,
}) => {
  const dragRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const handleDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, input, select')) return;
    e.preventDefault();
    e.stopPropagation();
    onFocus(id);
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: position.x,
      origY: position.y,
    };
  };

  const handleDragMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const dx = e.clientX - d.startClientX;
    const dy = e.clientY - d.startClientY;
    const nextX = Math.max(8, Math.min(window.innerWidth - 120, d.origX + dx));
    const nextY = Math.max(8, Math.min(window.innerHeight - 100, d.origY + dy));
    onMove(id, { x: Math.round(nextX), y: Math.round(nextY) });
  };

  const handleDragEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === e.pointerId) {
      dragRef.current = null;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
  };

  return (
    <div
      data-testid={`studio-floating-${id}`}
      data-studio-ui="true"
      onPointerDown={(e) => {
        e.stopPropagation();
        onFocus(id);
      }}
      onPointerMove={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onPointerCancel={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      style={{
        left: `${position.x}px`,
        top: `${position.y}px`,
        width: `${width}px`,
        maxHeight,
        zIndex,
      }}
      className={`absolute flex flex-col rounded-xl border shadow-[0_18px_48px_rgba(15,23,42,0.22)] backdrop-blur-md overflow-hidden select-none cursor-default ${
        darkTheme
          ? 'bg-[#1e2128]/95 border-slate-700/90 text-slate-100'
          : 'bg-white/95 border-slate-300/90 text-slate-900'
      }`}
    >
      <div
        onPointerDown={handleDragStart}
        onPointerMove={handleDragMove}
        onPointerUp={handleDragEnd}
        onPointerCancel={handleDragEnd}
        className={`h-8 shrink-0 px-2 flex items-center justify-between gap-1.5 cursor-grab active:cursor-grabbing border-b ${
          darkTheme
            ? 'bg-slate-800/80 border-slate-700/80'
            : 'bg-slate-100/90 border-slate-200/90'
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <GripVertical className="h-3.5 w-3.5 text-slate-400 shrink-0" />
          {icon && <span className="text-[#2563EB] shrink-0">{icon}</span>}
          <span className="text-[11px] font-bold tracking-tight truncate">{title}</span>
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          {headerExtra}
          {onDock && (
            <button
              type="button"
              onClick={onDock}
              title={dockLabel}
              className={`h-6 w-6 rounded flex items-center justify-center transition-colors ${
                darkTheme
                  ? 'text-slate-300 hover:bg-slate-700'
                  : 'text-slate-500 hover:bg-slate-200/80'
              }`}
            >
              <Pin className="h-3 w-3" />
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label={`Đóng ${title}`}
              className={`h-6 w-6 rounded flex items-center justify-center transition-colors ${
                darkTheme
                  ? 'text-slate-300 hover:bg-slate-700'
                  : 'text-slate-500 hover:bg-slate-200/80'
              }`}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto">{children}</div>
    </div>
  );
};
