import React, { useEffect, useRef, useState } from 'react';
import { getApiBaseUrl } from '../services/accountAuth';
import {
  drawDecodedMediaOntoCanvas,
  resolveProtectedMediaToBitmap,
} from '../utils/protectedImageCodec';

interface ProtectedImageCanvasProps {
  src: string;
  alt: string;
  widthHint?: number;
  heightHint?: number;
  borderRadius?: number;
  className?: string;
  testId?: string;
}

const hardenedCanvases = new WeakSet<HTMLCanvasElement>();

function hardenCanvasInstance(canvas: HTMLCanvasElement): void {
  if (hardenedCanvases.has(canvas)) return;
  hardenedCanvases.add(canvas);
  const blankDataUrl = 'data:,';
  try {
    Object.defineProperty(canvas, 'toDataURL', {
      configurable: true,
      writable: false,
      value: () => blankDataUrl,
    });
    Object.defineProperty(canvas, 'toBlob', {
      configurable: true,
      writable: false,
      value: (cb: BlobCallback) => {
        cb(null);
      },
    });
    Object.defineProperty(canvas, 'captureStream', {
      configurable: true,
      writable: false,
      value: () => null,
    });
  } catch {
    // Ignore if environment disallows property redefinition
  }

  const ctx = canvas.getContext('2d');
  if (ctx) {
    try {
      Object.defineProperty(ctx, 'getImageData', {
        configurable: true,
        writable: false,
        value: (_sx: number, _sy: number, sw: number, sh: number) =>
          new ImageData(Math.max(1, Math.min(4, sw || 1)), Math.max(1, Math.min(4, sh || 1))),
      });
    } catch {
      // Ignore if environment disallows property redefinition
    }
  }
}

export const ProtectedImageCanvas: React.FC<ProtectedImageCanvasProps> = ({
  src,
  alt,
  widthHint,
  heightHint,
  borderRadius,
  className = '',
  testId,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [failed, setFailed] = useState(false);
  const [containerSize, setContainerSize] = useState<{ w: number; h: number }>({
    w: Math.max(1, Math.round(widthHint || 240)),
    h: Math.max(1, Math.round(heightHint || 180)),
  });

  useEffect(() => {
    if (widthHint && heightHint) {
      setContainerSize({
        w: Math.max(1, Math.round(widthHint)),
        h: Math.max(1, Math.round(heightHint)),
      });
      return;
    }
    const el = containerRef.current;
    if (!el) return;

    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 1 && rect.height > 1) {
        setContainerSize({
          w: Math.round(rect.width),
          h: Math.round(rect.height),
        });
      }
    };
    update();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(update);
      ro.observe(el);
      return () => ro.disconnect();
    }
    return undefined;
  }, [widthHint, heightHint]);

  useEffect(() => {
    let cancelled = false;
    let retryTimer: number | null = null;
    setFailed(false);
    const canvas = canvasRef.current;
    if (!canvas || !src) return undefined;

    const paint = async (attempt: number) => {
      try {
        const decoded = await resolveProtectedMediaToBitmap(src, getApiBaseUrl());
        if (cancelled) {
          decoded?.bitmap.close();
          return;
        }
        const retryDelays = [350, 950, 2200];
        if (!decoded) {
          if (attempt < retryDelays.length) {
            retryTimer = window.setTimeout(() => {
              if (!cancelled) void paint(attempt + 1);
            }, retryDelays[attempt]);
            return;
          }
          setFailed(true);
          return;
        }

        try {
          const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
          const targetW = widthHint ? Math.max(1, containerSize.w) : Math.min(containerSize.w, decoded.width);
          const targetH = heightHint ? Math.max(1, containerSize.h) : Math.min(containerSize.h, decoded.height);
          drawDecodedMediaOntoCanvas(
            canvas,
            decoded,
            Math.max(1, targetW),
            Math.max(1, targetH),
            dpr
          );
          hardenCanvasInstance(canvas);
        } finally {
          decoded.bitmap.close();
        }
      } catch {
        if (!cancelled) {
          const retryDelays = [350, 950, 2200];
          if (attempt < retryDelays.length) {
            retryTimer = window.setTimeout(() => {
              if (!cancelled) void paint(attempt + 1);
            }, retryDelays[attempt]);
          } else {
            setFailed(true);
          }
        }
      }
    };

    void paint(0);
    return () => {
      cancelled = true;
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
      }
    };
  }, [src, containerSize.w, containerSize.h, widthHint, heightHint]);

  return (
    <div
      ref={containerRef}
      role="img"
      aria-label={alt}
      data-testid={testId}
      data-protected-media="true"
      onContextMenu={(e) => e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
      onCopy={(e) => e.preventDefault()}
      style={{
        borderRadius: borderRadius ? `${borderRadius}px` : undefined,
      }}
      className={`relative w-full h-full flex items-center justify-center overflow-hidden select-none ${className}`}
    >
      <canvas
        ref={canvasRef}
        draggable={false}
        onContextMenu={(e) => e.preventDefault()}
        onDragStart={(e) => e.preventDefault()}
        style={{
          borderRadius: borderRadius ? `${borderRadius}px` : undefined,
        }}
        className="w-full h-full block pointer-events-none select-none"
      />
      <div
        aria-hidden="true"
        onContextMenu={(e) => e.preventDefault()}
        onDragStart={(e) => e.preventDefault()}
        className="absolute inset-0 pointer-events-none select-none bg-transparent"
      />
      {failed && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-50 text-[11px] text-slate-400">
          {alt || 'Image'}
        </div>
      )}
    </div>
  );
};
