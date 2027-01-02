import React, { useRef } from 'react';
import type { ProRulerState } from '../../utils/ibisStudioTools';

interface StudioRulerOverlayProps {
  ruler: ProRulerState;
  canvasWidth: number;
  canvasHeight: number;
  zoom: number;
  onChangeRuler: (updater: (prev: ProRulerState) => ProRulerState) => void;
  clientToCanvasPoint: (ev: { clientX: number; clientY: number }) => { x: number; y: number } | null;
}

type DragHandle = 'move' | 'rotate' | 'radiusX' | 'radiusY';

export const StudioRulerOverlay: React.FC<StudioRulerOverlayProps> = ({
  ruler,
  canvasWidth,
  canvasHeight,
  zoom,
  onChangeRuler,
  clientToCanvasPoint,
}) => {
  const dragRef = useRef<{
    handle: DragHandle;
    pointerId: number;
  } | null>(null);

  if (ruler.kind === 'none') return null;

  const invZoom = 1 / Math.max(0.2, zoom);
  const handleR = Math.max(6, Math.min(18, 9 * invZoom));
  const strokeW = Math.max(1, 1.5 * invZoom);
  const rad = (ruler.angleDeg * Math.PI) / 180;
  const lineLen = Math.hypot(canvasWidth, canvasHeight) * 1.4;
  const rotHandleDist = Math.max(70, Math.min(220, 120 * invZoom));
  const rotHandleX = ruler.cx + Math.cos(rad) * rotHandleDist;
  const rotHandleY = ruler.cy + Math.sin(rad) * rotHandleDist;

  const startHandleDrag = (handle: DragHandle) => (e: React.PointerEvent<SVGGElement>) => {
    if (ruler.locked) return;
    e.stopPropagation();
    e.preventDefault();
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    dragRef.current = { handle, pointerId: e.pointerId };
  };

  const moveHandleDrag = (e: React.PointerEvent<SVGGElement>) => {
    const active = dragRef.current;
    if (!active || active.pointerId !== e.pointerId) return;
    e.stopPropagation();
    const pt = clientToCanvasPoint(e);
    if (!pt) return;

    onChangeRuler((prev) => {
      if (active.handle === 'move') {
        return {
          ...prev,
          cx: Math.max(0, Math.min(canvasWidth, pt.x)),
          cy: Math.max(0, Math.min(canvasHeight, pt.y)),
        };
      }
      if (active.handle === 'rotate') {
        const dx = pt.x - prev.cx;
        const dy = pt.y - prev.cy;
        if (Math.hypot(dx, dy) < 8) return prev;
        let deg = (Math.atan2(dy, dx) * 180) / Math.PI;
        deg = ((deg % 360) + 360) % 360;
        const snapped = Math.round(deg / 15) * 15;
        if (Math.abs(deg - snapped) <= 2.5) deg = snapped % 360;
        return { ...prev, angleDeg: deg };
      }
      if (active.handle === 'radiusX') {
        return { ...prev, radiusX: Math.max(20, Math.min(canvasWidth, Math.abs(pt.x - prev.cx))) };
      }
      return { ...prev, radiusY: Math.max(20, Math.min(canvasHeight, Math.abs(pt.y - prev.cy))) };
    });
  };

  const endHandleDrag = (e: React.PointerEvent<SVGGElement>) => {
    if (!dragRef.current || dragRef.current.pointerId !== e.pointerId) return;
    e.stopPropagation();
    dragRef.current = null;
  };

  return (
    <svg
      data-testid="studio-ruler-overlay"
      viewBox={`0 0 ${canvasWidth} ${canvasHeight}`}
      className="pointer-events-none absolute inset-0 w-full h-full z-20 overflow-visible"
    >
      {ruler.kind === 'straight' && (
        <g>
          <line
            x1={ruler.cx - Math.cos(rad) * lineLen}
            y1={ruler.cy - Math.sin(rad) * lineLen}
            x2={ruler.cx + Math.cos(rad) * lineLen}
            y2={ruler.cy + Math.sin(rad) * lineLen}
            stroke="#2563EB"
            strokeWidth={strokeW}
            strokeDasharray={`${8 * invZoom} ${5 * invZoom}`}
            opacity={0.85}
          />
          {!ruler.locked && (
            <>
              <line
                x1={ruler.cx}
                y1={ruler.cy}
                x2={rotHandleX}
                y2={rotHandleY}
                stroke="#0EA5E9"
                strokeWidth={strokeW}
                opacity={0.9}
              />
              <g
                data-studio-ui="true"
                className="pointer-events-auto cursor-grab active:cursor-grabbing"
                onPointerDown={startHandleDrag('rotate')}
                onPointerMove={moveHandleDrag}
                onPointerUp={endHandleDrag}
                onPointerCancel={endHandleDrag}
              >
                <circle
                  cx={rotHandleX}
                  cy={rotHandleY}
                  r={handleR * 1.15}
                  fill="#0EA5E9"
                  stroke="#FFFFFF"
                  strokeWidth={strokeW * 1.1}
                />
                <circle
                  cx={rotHandleX}
                  cy={rotHandleY}
                  r={handleR * 0.4}
                  fill="#FFFFFF"
                />
              </g>
            </>
          )}
        </g>
      )}

      {ruler.kind === 'circle' && (
        <g>
          <ellipse
            cx={ruler.cx}
            cy={ruler.cy}
            rx={ruler.radiusX}
            ry={ruler.radiusY}
            fill="none"
            stroke="#2563EB"
            strokeWidth={strokeW}
            strokeDasharray={`${8 * invZoom} ${5 * invZoom}`}
            opacity={0.85}
          />
          {!ruler.locked && (
            <>
              <g
                data-studio-ui="true"
                className="pointer-events-auto cursor-ew-resize"
                onPointerDown={startHandleDrag('radiusX')}
                onPointerMove={moveHandleDrag}
                onPointerUp={endHandleDrag}
                onPointerCancel={endHandleDrag}
              >
                <circle
                  cx={ruler.cx + ruler.radiusX}
                  cy={ruler.cy}
                  r={handleR}
                  fill="#2563EB"
                  stroke="#FFFFFF"
                  strokeWidth={strokeW * 1.1}
                />
              </g>
              <g
                data-studio-ui="true"
                className="pointer-events-auto cursor-ns-resize"
                onPointerDown={startHandleDrag('radiusY')}
                onPointerMove={moveHandleDrag}
                onPointerUp={endHandleDrag}
                onPointerCancel={endHandleDrag}
              >
                <circle
                  cx={ruler.cx}
                  cy={ruler.cy + ruler.radiusY}
                  r={handleR}
                  fill="#2563EB"
                  stroke="#FFFFFF"
                  strokeWidth={strokeW * 1.1}
                />
              </g>
            </>
          )}
        </g>
      )}

      {ruler.kind === 'radial' && (
        <g>
          {Array.from({ length: 12 }, (_, idx) => {
            const a = (idx * Math.PI) / 6;
            return (
              <line
                key={idx}
                x1={ruler.cx}
                y1={ruler.cy}
                x2={ruler.cx + Math.cos(a) * lineLen}
                y2={ruler.cy + Math.sin(a) * lineLen}
                stroke="#0EA5E9"
                strokeWidth={strokeW * 0.85}
                strokeDasharray={`${6 * invZoom} ${8 * invZoom}`}
                opacity={0.45}
              />
            );
          })}
        </g>
      )}

      {/* Center Move Handle */}
      {!ruler.locked && (
        <g
          data-studio-ui="true"
          className="pointer-events-auto cursor-move"
          onPointerDown={startHandleDrag('move')}
          onPointerMove={moveHandleDrag}
          onPointerUp={endHandleDrag}
          onPointerCancel={endHandleDrag}
        >
          <circle
            cx={ruler.cx}
            cy={ruler.cy}
            r={handleR * 1.25}
            fill="#FFFFFF"
            stroke="#2563EB"
            strokeWidth={strokeW * 1.3}
          />
          <circle cx={ruler.cx} cy={ruler.cy} r={handleR * 0.42} fill="#2563EB" />
        </g>
      )}
    </svg>
  );
};
