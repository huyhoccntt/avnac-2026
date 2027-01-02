import React, { useState } from 'react';
import { Eye, EyeOff, FileCheck2, Radar, Shield, Sparkles } from 'lucide-react';
import {
  RIFT_EQUIPMENT_META,
  RIFT_FACTION_META,
  RIFT_ROLE_META,
  type EquipmentSlot,
  type ExpeditionPlayer,
} from '../../game/riftExpeditionTypes';

interface EmployeeLanyardBadgeProps {
  player: ExpeditionPlayer;
  isMyTurn: boolean;
  canUseSkill: boolean;
  onTriggerSkill?: () => void;
  forceRevealBack?: boolean;
  skillActive?: boolean;
}

const EQUIP_ICONS: Record<EquipmentSlot, React.ReactNode> = {
  permit: <FileCheck2 className="h-3.5 w-3.5" />,
  survey: <Radar className="h-3.5 w-3.5" />,
  tactical: <Shield className="h-3.5 w-3.5" />,
};

export const EmployeeLanyardBadge: React.FC<EmployeeLanyardBadgeProps> = ({
  player,
  isMyTurn,
  canUseSkill,
  onTriggerSkill,
  forceRevealBack = false,
  skillActive = false,
}) => {
  const [inspectingBack, setInspectingBack] = useState(false);
  const showBack = forceRevealBack || inspectingBack;
  const roleMeta = RIFT_ROLE_META[player.publicRole];
  const factionMeta = RIFT_FACTION_META[player.faction];

  return (
    <div className="flex flex-col items-center border border-slate-200 bg-white p-3">
      {/* Lanyard Strap + Endfield Metallic Clip */}
      <div className="relative flex flex-col items-center -mt-3 mb-2" aria-hidden="true">
        <div className="flex h-6 w-20 justify-center">
          <div className="h-full w-3 -skew-x-[18deg] bg-[#2563EB] border-x border-[#1D4ED8]" />
          <div className="h-full w-3 skew-x-[18deg] bg-[#111827] border-x border-slate-700" />
        </div>
        <div className="flex h-4 w-10 items-center justify-center border border-[#111827] bg-slate-200">
          <span className="h-1.5 w-5 rounded-full bg-[#111827]" />
        </div>
      </div>

      {/* Header label */}
      <div className="mb-2 flex w-full items-center justify-between border-b border-slate-200 pb-1.5">
        <div className="min-w-0">
          <div className="font-mono-tech text-[9px] font-bold tracking-[0.18em] text-[#2563EB] uppercase">
            ID // {player.id.toUpperCase()} · {showBack ? 'MẶT SAU (BÍ MẬT)' : 'MẶT TRƯỚC (CÔNG KHAI)'}
          </div>
          <div className="truncate font-display text-sm font-extrabold text-[#111827]">
            {player.name}
          </div>
        </div>
        <span
          className={`shrink-0 border px-1.5 py-0.5 font-mono-tech text-[9px] font-bold uppercase ${
            isMyTurn
              ? 'border-[#2563EB] bg-[#EFF6FF] text-[#2563EB]'
              : 'border-slate-200 bg-slate-50 text-slate-500'
          }`}
        >
          {isMyTurn ? 'LƯỢT NÀY' : 'CHỜ'}
        </span>
      </div>

      {/* 3D Flipping Employee Badge Card (3:4 Chamfered) */}
      <div className="w-full max-w-[210px]" style={{ perspective: '1000px' }}>
        <div
          className="relative aspect-[3/4] w-full transition-transform duration-500"
          style={{
            transformStyle: 'preserve-3d',
            transform: showBack ? 'rotateY(180deg)' : 'rotateY(0deg)',
          }}
        >
          {/* FRONT: Public Role Card */}
          <div
            className="absolute inset-0 overflow-hidden bg-[#111827] p-[2px]"
            style={{
              backfaceVisibility: 'hidden',
              clipPath: 'polygon(0 0, calc(100% - 14px) 0, 100% 14px, 100% 100%, 14px 100%, 0 calc(100% - 14px))',
            }}
          >
            <div
              className="relative h-full w-full overflow-hidden bg-white"
              style={{
                clipPath: 'polygon(0 0, calc(100% - 13px) 0, 100% 13px, 100% 100%, 13px 100%, 0 calc(100% - 13px))',
              }}
            >
              <img
                src={roleMeta.image}
                alt={roleMeta.nameVi}
                draggable={false}
                className="h-full w-full object-cover"
              />
              {/* Bottom Vietnamese overlay placed cleanly in the designed white lower panel */}
              <div className="pointer-events-none absolute inset-x-2.5 bottom-2 text-center">
                <div className="font-display text-[10px] font-bold text-[#111827] leading-tight">
                  {roleMeta.nameVi}
                </div>
                <div className="mt-0.5 text-[8.5px] font-medium text-slate-600 leading-tight line-clamp-2">
                  {roleMeta.skillTitleVi}
                </div>
              </div>
            </div>
          </div>

          {/* BACK: Secret Faction Card */}
          <div
            className={`absolute inset-0 overflow-hidden p-[2px] ${
              player.faction === 'saboteur' ? 'bg-[#DC2626]' : 'bg-[#2563EB]'
            }`}
            style={{
              backfaceVisibility: 'hidden',
              transform: 'rotateY(180deg)',
              clipPath: 'polygon(0 0, calc(100% - 14px) 0, 100% 14px, 100% 100%, 14px 100%, 0 calc(100% - 14px))',
            }}
          >
            <div
              className="relative h-full w-full overflow-hidden bg-white"
              style={{
                clipPath: 'polygon(0 0, calc(100% - 13px) 0, 100% 13px, 100% 100%, 13px 100%, 0 calc(100% - 13px))',
              }}
            >
              <img
                src={factionMeta.image}
                alt={factionMeta.nameVi}
                draggable={false}
                className="h-full w-full object-cover"
              />
              <div className="pointer-events-none absolute inset-x-2.5 bottom-2 text-center">
                <div
                  className={`font-display text-[10px] font-extrabold leading-tight ${
                    player.faction === 'saboteur' ? 'text-[#B91C1C]' : 'text-[#1D4ED8]'
                  }`}
                >
                  {factionMeta.nameVi}
                </div>
                <div className="mt-0.5 text-[8px] font-medium text-slate-600 leading-tight line-clamp-2">
                  {factionMeta.goalVi}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Flip Lanyard Control */}
      <button
        type="button"
        disabled={forceRevealBack}
        onClick={() => setInspectingBack((v) => !v)}
        className={`mt-2.5 flex h-9 w-full items-center justify-center gap-1.5 border text-xs font-bold transition-colors cursor-pointer disabled:cursor-default disabled:opacity-70 ${
          showBack
            ? 'border-[#111827] bg-[#111827] text-white hover:bg-slate-800'
            : 'border-[#2563EB] bg-[#EFF6FF] text-[#2563EB] hover:bg-[#DBEAFE]'
        }`}
      >
        {showBack ? (
          <>
            <EyeOff className="h-3.5 w-3.5" />
            <span>{forceRevealBack ? 'Đã công khai phe' : 'Đeo thẻ lại (ẩn phe)'}</span>
          </>
        ) : (
          <>
            <Eye className="h-3.5 w-3.5" />
            <span>Cầm thẻ xem mặt sau</span>
          </>
        )}
      </button>

      {/* Equipment Status Indicators */}
      <div className="mt-3 w-full space-y-1.5">
        <div className="flex items-center justify-between text-[10px] font-mono-tech font-bold uppercase text-slate-500">
          <span>THIẾT BỊ HẠ TẦNG</span>
          <span
            className={
              player.equipment.permit === 'ok' &&
              player.equipment.survey === 'ok' &&
              player.equipment.tactical === 'ok'
                ? 'text-emerald-600'
                : 'text-rose-600'
            }
          >
            {player.equipment.permit === 'ok' &&
            player.equipment.survey === 'ok' &&
            player.equipment.tactical === 'ok'
              ? 'ĐƯỢC XÂY'
              : 'BỊ KHÓA'}
          </span>
        </div>
        <div className="grid grid-cols-3 gap-1">
          {(['permit', 'survey', 'tactical'] as EquipmentSlot[]).map((slot) => {
            const st = player.equipment[slot];
            const meta = RIFT_EQUIPMENT_META[slot];
            return (
              <div
                key={slot}
                title={`${meta.nameVi}: ${st === 'ok' ? 'Hoạt động' : st === 'missing' ? 'Chưa trang bị' : 'Bị hỏng/Đình chỉ'}`}
                className={`flex flex-col items-center gap-0.5 border px-1 py-1.5 text-center ${
                  st === 'ok'
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                    : st === 'missing'
                      ? 'border-amber-300 bg-amber-50 text-amber-800'
                      : 'border-rose-300 bg-rose-50 text-rose-700'
                }`}
              >
                {EQUIP_ICONS[slot]}
                <span className="text-[9px] font-bold leading-tight">{meta.shortVi}</span>
                <span className="font-mono-tech text-[8px] font-bold uppercase leading-none">
                  {st === 'ok' ? 'OK' : st === 'missing' ? 'THIẾU' : 'HỎNG'}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Once-per-match Role Skill Trigger */}
      {roleMeta.hasActiveSkill && (
        <button
          type="button"
          disabled={!canUseSkill || player.skillUsed}
          onClick={onTriggerSkill}
          className={`mt-2.5 flex h-9 w-full items-center justify-center gap-1.5 border px-2 text-[11px] font-bold transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 ${
            skillActive
              ? 'border-[#111827] bg-[#FACC15] text-[#111827]'
              : player.skillUsed
                ? 'border-slate-200 bg-slate-100 text-slate-400'
                : 'border-[#111827] bg-white text-[#111827] hover:border-[#2563EB] hover:bg-[#EFF6FF] hover:text-[#2563EB]'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">
            {player.skillUsed
              ? 'Kỹ năng đã dùng (0/1)'
              : skillActive
                ? 'Đang chọn mục tiêu… (Hủy)'
                : `Kỹ năng (1/1): ${roleMeta.skillTitleVi}`}
          </span>
        </button>
      )}
      {!roleMeta.hasActiveSkill && (
        <div className="mt-2.5 w-full border border-slate-200 bg-slate-50 px-2.5 py-2 text-[10.5px] leading-snug text-slate-600">
          <strong className="font-display text-[#111827]">{roleMeta.skillTitleVi}:</strong>{' '}
          {roleMeta.skillDescVi}
        </div>
      )}
    </div>
  );
};
