import React from 'react';
import { FileCheck2, Radar, Shield } from 'lucide-react';
import {
  RIFT_ACTION_META,
  RIFT_FIXED_PATH_IMAGES,
  RIFT_PATH_TEMPLATES,
  type ActionCardKind,
  type ExpeditionCard,
  type PathTemplateId,
} from '../../game/riftExpeditionTypes';

interface ChamferFrameProps {
  children: React.ReactNode;
  chamferPx?: number;
  selected?: boolean;
  accent?: 'default' | 'blue' | 'yellow' | 'red' | 'emerald';
  className?: string;
}

/**
 * Endfield 2-corner diagonal chamfer wrapper (top-right + bottom-left) for 3:4 portrait cards.
 * Automatically clips rectangular card artwork cleanly without mutating the source image.
 */
export const EndfieldChamferCard: React.FC<ChamferFrameProps> = ({
  children,
  chamferPx = 12,
  selected = false,
  accent = 'default',
  className = '',
}) => {
  const borderColor = selected
    ? '#2563EB'
    : accent === 'blue'
      ? '#2563EB'
      : accent === 'yellow'
        ? '#EAB308'
        : accent === 'red'
          ? '#DC2626'
          : accent === 'emerald'
            ? '#059669'
            : '#334155';

  const clipPath = `polygon(0 0, calc(100% - ${chamferPx}px) 0, 100% ${chamferPx}px, 100% 100%, ${chamferPx}px 100%, 0 calc(100% - ${chamferPx}px))`;
  const innerClip = `polygon(0 0, calc(100% - ${Math.max(4, chamferPx - 1)}px) 0, 100% ${Math.max(4, chamferPx - 1)}px, 100% 100%, ${Math.max(4, chamferPx - 1)}px 100%, 0 calc(100% - ${Math.max(4, chamferPx - 1)}px))`;

  return (
    <div
      className={`relative aspect-[3/4] select-none transition-transform duration-150 ${className}`}
      style={{
        clipPath,
        backgroundColor: borderColor,
        padding: selected ? '2px' : '1.5px',
      }}
    >
      <div
        className="relative h-full w-full overflow-hidden bg-white"
        style={{ clipPath: innerClip }}
      >
        {children}
      </div>
    </div>
  );
};

export const FlexRepairFallbackFace: React.FC<{ kind: 'flex_permit_survey' | 'flex_permit_tactical' }> = ({ kind }) => {
  const isSurvey = kind === 'flex_permit_survey';
  return (
    <div className="flex h-full w-full flex-col justify-between bg-[#F4F6F9] p-2.5 text-[#111827]">
      <div className="flex items-center justify-between border-b border-slate-300 pb-1">
        <span className="font-mono-tech text-[7px] font-bold tracking-[0.16em] text-slate-600">
          RIFT / EXPEDITION
        </span>
        <span className="inline-flex h-4 w-4 items-center justify-center bg-[#2563EB] text-white text-[9px] font-bold">
          ✓
        </span>
      </div>
      <div className="pt-1">
        <div className="flex items-center gap-1">
          <span className="inline-block h-5 w-1 bg-[#2563EB] -skew-x-12" />
          <div className="font-display text-[11px] font-extrabold leading-none tracking-tight">
            FLEX<br />REPAIR
          </div>
        </div>
      </div>
      <div className="relative my-1 flex flex-1 items-center justify-center gap-1.5">
        <div className="flex flex-1 flex-col items-center gap-1 border border-slate-300 bg-white py-2.5">
          <FileCheck2 className="h-6 w-6 text-[#111827]" strokeWidth={1.8} />
          <span className="font-mono-tech text-[7px] font-bold">PERMIT</span>
        </div>
        <span className="z-10 border border-[#111827] bg-[#FACC15] px-1 py-0.5 font-mono-tech text-[7px] font-extrabold text-[#111827]">
          OR
        </span>
        <div className="flex flex-1 flex-col items-center gap-1 border border-slate-300 bg-white py-2.5">
          {isSurvey ? (
            <Radar className="h-6 w-6 text-[#2563EB]" strokeWidth={1.8} />
          ) : (
            <Shield className="h-6 w-6 text-[#2563EB]" strokeWidth={1.8} />
          )}
          <span className="font-mono-tech text-[7px] font-bold">
            {isSurvey ? 'SURVEY' : 'TACTICAL'}
          </span>
        </div>
      </div>
      <div className="flex items-center justify-between border-t border-slate-300 pt-1">
        <span className="font-mono-tech text-[6.5px] text-slate-500 uppercase">SVG TEMP</span>
        <div className="flex gap-0.5">
          <span className="h-1 w-2.5 bg-[#111827] -skew-x-12" />
          <span className="h-1 w-2.5 bg-[#2563EB] -skew-x-12" />
          <span className="h-1 w-2.5 bg-[#FACC15] -skew-x-12" />
        </div>
      </div>
    </div>
  );
};

export const DeckBackFace: React.FC<{ remaining?: number }> = ({ remaining }) => (
  <div className="relative h-full w-full overflow-hidden bg-[#111827]">
    <img
      src={RIFT_FIXED_PATH_IMAGES.deckBack}
      alt="Mặt lưng bộ bài rút"
      draggable={false}
      className="h-full w-full object-cover"
    />
    {typeof remaining === 'number' && (
      <span className="pointer-events-none absolute inset-x-1 bottom-1 border border-[#FACC15] bg-[#111827]/90 py-0.5 text-center font-mono-tech text-[9px] font-bold tabular-nums text-white">
        {remaining} LÁ
      </span>
    )}
  </div>
);

export const RiftCardFace: React.FC<{
  card: ExpeditionCard;
  rotated180?: boolean;
  selected?: boolean;
  chamferPx?: number;
  className?: string;
}> = ({ card, rotated180 = false, selected = false, chamferPx = 10, className = '' }) => {
  if (card.category === 'path') {
    const tpl = RIFT_PATH_TEMPLATES.find((t) => t.id === card.templateId)!;
    return (
      <EndfieldChamferCard
        chamferPx={chamferPx}
        selected={selected}
        accent={card.connected ? 'blue' : 'yellow'}
        className={className}
      >
        <img
          src={tpl.image}
          alt={`${tpl.id} ${tpl.nameVi}`}
          draggable={false}
          className="h-full w-full object-cover transition-transform duration-200"
          style={{ transform: rotated180 ? 'rotate(180deg)' : undefined }}
        />
        <span
          className={`pointer-events-none absolute top-1 left-1 px-1 py-0.5 font-mono-tech text-[8px] font-bold leading-none ${
            card.connected
              ? 'bg-[#111827]/85 text-white'
              : 'bg-[#FACC15] text-[#111827]'
          }`}
        >
          {card.templateId}
        </span>
      </EndfieldChamferCard>
    );
  }

  const meta = RIFT_ACTION_META[card.kind];
  const accent =
    meta.kind === 'break'
      ? 'red'
      : meta.kind === 'demolition'
        ? 'yellow'
        : meta.kind === 'repair'
          ? 'blue'
          : 'emerald';

  return (
    <EndfieldChamferCard chamferPx={chamferPx} selected={selected} accent={accent} className={className}>
      {meta.image ? (
        <img
          src={meta.image}
          alt={meta.nameVi}
          draggable={false}
          className="h-full w-full object-cover"
        />
      ) : (
        <FlexRepairFallbackFace
          kind={card.kind === 'flex_permit_survey' ? 'flex_permit_survey' : 'flex_permit_tactical'}
        />
      )}
    </EndfieldChamferCard>
  );
};

export const RiftImageCard: React.FC<{
  src: string;
  alt: string;
  badge?: string;
  rotated180?: boolean;
  chamferPx?: number;
  accent?: ChamferFrameProps['accent'];
  className?: string;
}> = ({ src, alt, badge, rotated180 = false, chamferPx = 10, accent = 'default', className = '' }) => (
  <EndfieldChamferCard chamferPx={chamferPx} accent={accent} className={className}>
    <img
      src={src}
      alt={alt}
      draggable={false}
      className="h-full w-full object-cover"
      style={{ transform: rotated180 ? 'rotate(180deg)' : undefined }}
    />
    {badge && (
      <span className="pointer-events-none absolute top-1 left-1 bg-[#111827]/85 px-1 py-0.5 font-mono-tech text-[8px] font-bold leading-none text-white">
        {badge}
      </span>
    )}
  </EndfieldChamferCard>
);

export const getPathImage = (templateId: string): string => {
  if (templateId === 'S01') return RIFT_FIXED_PATH_IMAGES.start;
  if (templateId === 'G01') return RIFT_FIXED_PATH_IMAGES.exit;
  if (templateId === 'G02') return RIFT_FIXED_PATH_IMAGES.void;
  if (templateId === 'G03') return RIFT_FIXED_PATH_IMAGES.sealed;
  const tpl = RIFT_PATH_TEMPLATES.find((t) => t.id === (templateId as PathTemplateId));
  return tpl?.image ?? RIFT_FIXED_PATH_IMAGES.start;
};

export const getActionImage = (kind: ActionCardKind): string | null => RIFT_ACTION_META[kind].image;
