import React, { useEffect, useState } from 'react';
import { Pencil, RefreshCw } from 'lucide-react';
import {
  DID_YOU_KNOW_FACTS,
  MOTIVATION_PSYCHOLOGY_QUOTES,
  pickRandomQuoteIndex,
} from '../data/studyQuotes';
import { useLanguage } from '../i18n/LanguageContext';
import { WORLD_CENTER_X, WORLD_CENTER_Y, type InfoCenterNotice } from '../types/board';
import { hasCustomInfoCenterContent } from '../utils/infoCenter';
import { computeDepthZIndex, INFO_CENTER_OBSTACLES } from '../utils/worldCollision';
import { AnvaLogo } from './AnvaLogo';

export interface BoardSignageStructuresProps {
  infoCenter?: InfoCenterNotice | null;
  canEditInfoCenter?: boolean;
  onOpenEditInfoCenter?: () => void;
}

/**
 * 2.5D MMORPG Info Center Architectural Plaza (TS Online × Arknights Endfield × Wuling).
 *
 * Renders directly onto the world depth plane WITHOUT a single low-z wrapper so every 2.5D
 * structure participates in Painter's Algorithm Y-sorting (`computeDepthZIndex(footY)`):
 *  - Ground plaza courtyard, walkable corridor markings, blocked base pads, and cast shadows sit at zIndex 2.
 *  - Main 2.5D Info Center Billboard & 2.5D Today Tips Kiosk sit at `computeDepthZIndex(footY = 2452)`.
 *  - Flanking 2.5D Plaza Guide Pylons sit at `computeDepthZIndex(footY = 2522)`.
 * Characters walking behind a structure (`y < footY`) naturally pass behind its elevated 2.5D panel/roof;
 * characters walking in front (`y > footY`) render crisply in front of its stone terrace plinth.
 */
export const BoardSignageStructures: React.FC<BoardSignageStructuresProps> = React.memo(({
  infoCenter = null,
  canEditInfoCenter = false,
  onOpenEditInfoCenter,
}) => {
  const { t } = useLanguage();
  const [quoteIdx, setQuoteIdx] = useState<number>(() =>
    pickRandomQuoteIndex(Date.now() + Math.floor(Math.random() * 997))
  );
  const [factIdx, setFactIdx] = useState<number>(0);
  const [isFactPaused, setIsFactPaused] = useState(false);
  const [isSpinningTip, setIsSpinningTip] = useState(false);

  const hasCustomNotice = hasCustomInfoCenterContent(infoCenter);
  const tickerList =
    infoCenter?.tickerItems && infoCenter.tickerItems.length > 0
      ? infoCenter.tickerItems
      : DID_YOU_KNOW_FACTS;
  const tickerSignature = tickerList.join('\u0000');
  const safeFactIdx = tickerList.length > 0 ? factIdx % tickerList.length : 0;

  const activeQuote = MOTIVATION_PSYCHOLOGY_QUOTES[quoteIdx] ?? MOTIVATION_PSYCHOLOGY_QUOTES[0];
  const activeFact = tickerList[safeFactIdx] ?? DID_YOU_KNOW_FACTS[0];

  useEffect(() => {
    setFactIdx(0);
  }, [tickerSignature]);

  useEffect(() => {
    if (isFactPaused || tickerList.length <= 1) return;
    const timer = window.setInterval(() => {
      setFactIdx((prev) => (prev + 1) % tickerList.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [isFactPaused, safeFactIdx, tickerList.length]);

  const handleRefreshTip = (e: React.MouseEvent) => {
    e.stopPropagation();
    setQuoteIdx((prev) => pickRandomQuoteIndex(Date.now() + prev * 17, prev));
    setIsSpinningTip(true);
    window.setTimeout(() => setIsSpinningTip(false), 380);
  };

  const mainObs = INFO_CENTER_OBSTACLES[0];
  const tipsObs = INFO_CENTER_OBSTACLES[1];
  const westPylonObs = INFO_CENTER_OBSTACLES[2];
  const eastPylonObs = INFO_CENTER_OBSTACLES[3];

  const mainFootY = mainObs.footY ?? mainObs.y + mainObs.height;
  const tipsFootY = tipsObs.footY ?? tipsObs.y + tipsObs.height;
  const westFootY = westPylonObs.footY ?? westPylonObs.y + westPylonObs.height;
  const eastFootY = eastPylonObs.footY ?? eastPylonObs.y + eastPylonObs.height;

  const mainZ = computeDepthZIndex(mainFootY);
  const tipsZ = computeDepthZIndex(tipsFootY);
  const westZ = computeDepthZIndex(westFootY);
  const eastZ = computeDepthZIndex(eastFootY);

  return (
    <>
      {/* ========================================================================
          LAYER 0: ANVA INFO CENTER ZONE FRAME (LOWEST GROUND LAYER)
          Border-only translucent blue perimeter with subtle 4-corner animation.
          Zero interior fill and zero visible walkway markings — sits flat on the
          board surface beneath shadows, drawings, shapes, and all 2.5D entities.
         ======================================================================== */}
      <div
        data-testid="wuling-starting-station"
        className="absolute pointer-events-none select-none"
        style={{
          left: WORLD_CENTER_X - 590,
          top: WORLD_CENTER_Y - 190,
          width: 1180,
          height: 315,
          zIndex: 0,
        }}
      >
        <div className="absolute inset-x-4 top-8 bottom-4 bg-transparent border border-[#2563EB]/22">
          {/* Animated 4-Corner Blue Architectural Brackets (only the 4 corners animate gently) */}
          <span
            aria-hidden="true"
            className="animate-plaza-corner absolute -top-[1px] -left-[1px] h-5 w-5 border-t-2 border-l-2 border-[#2563EB]"
            style={
              {
                '--corner-dx': '-2px',
                '--corner-dy': '-2px',
              } as React.CSSProperties
            }
          />
          <span
            aria-hidden="true"
            className="animate-plaza-corner absolute -top-[1px] -right-[1px] h-5 w-5 border-t-2 border-r-2 border-[#2563EB]"
            style={
              {
                '--corner-dx': '2px',
                '--corner-dy': '-2px',
              } as React.CSSProperties
            }
          />
          <span
            aria-hidden="true"
            className="animate-plaza-corner absolute -bottom-[1px] -left-[1px] h-5 w-5 border-b-2 border-l-2 border-[#2563EB]"
            style={
              {
                '--corner-dx': '-2px',
                '--corner-dy': '2px',
              } as React.CSSProperties
            }
          />
          <span
            aria-hidden="true"
            className="animate-plaza-corner absolute -bottom-[1px] -right-[1px] h-5 w-5 border-b-2 border-r-2 border-[#2563EB]"
            style={
              {
                '--corner-dx': '2px',
                '--corner-dy': '2px',
              } as React.CSSProperties
            }
          />

          {/* Subtle Bottom Border Label */}
          <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 px-3 bg-[#FAFBFC] flex items-center gap-2">
            <span className="h-px w-6 bg-[#2563EB]/30" />
            <span className="font-mono-tech text-[8.5px] font-semibold tracking-[0.3em] text-[#2563EB]/55 uppercase whitespace-nowrap">
              ANCAV · INFO CENTER
            </span>
            <span className="h-px w-6 bg-[#2563EB]/30" />
          </div>
        </div>
      </div>

      {/* ========================================================================
          LAYER 0B: LIGHT STRUCTURE-ACCURATE 2.5D CAST SHADOWS
          Light comes from front-left (chính diện, chiếu từ trái qua phải),
          casting soft, light shadows toward the right and back-right (up-right)
          behind the 2.5D plinths, twin pillars, elevated cabinets, and guide pylons.
         ======================================================================== */}
      <svg
        data-testid="plaza-structure-shadows"
        aria-hidden="true"
        width={1420}
        height={460}
        viewBox="0 0 1420 460"
        className="absolute pointer-events-none select-none overflow-visible"
        style={{
          left: WORLD_CENTER_X - 620,
          top: WORLD_CENTER_Y - 250,
          zIndex: 0,
        }}
      >
        <defs>
          <filter id="anva-soft-cast" x="-10%" y="-10%" width="124%" height="128%">
            <feGaussianBlur stdDeviation="3.4" />
          </filter>
          <filter id="anva-contact-blur" x="-6%" y="-6%" width="114%" height="120%">
            <feGaussianBlur stdDeviation="1.4" />
          </filter>
        </defs>

        {(() => {
          const originX = WORLD_CENTER_X - 620;
          const originY = WORLD_CENTER_Y - 250;

          const mX = mainObs.x - originX;
          const mFoot = mainFootY - originY;
          const mW = mainObs.width;

          const tX = tipsObs.x - originX;
          const tFoot = tipsFootY - originY;
          const tW = tipsObs.width;

          const wX = westPylonObs.x - originX;
          const wFoot = westFootY - originY;
          const wW = westPylonObs.width;

          const eX = eastPylonObs.x - originX;
          const eFoot = eastFootY - originY;
          const eW = eastPylonObs.width;

          return (
            <>
              {/* 1. MAIN BILLBOARD SHADOW — Light from front-left -> casts softly RIGHT & BACK-RIGHT */}
              <g filter="url(#anva-contact-blur)">
                {/* Whisper-thin front & right-bottom grounding line */}
                <polygon
                  points={`${mX + 4},${mFoot + 1} ${mX + mW + 1},${mFoot + 1} ${mX + mW + 27},${mFoot - 25} ${mX + mW + 28},${mFoot - 21} ${mX + mW + 4},${mFoot + 4} ${mX + 6},${mFoot + 4}`}
                  fill="rgba(15, 23, 42, 0.042)"
                />
              </g>
              <g filter="url(#anva-soft-cast)">
                {/* Plinth Volume Cast Shadow sweeping right & back-right */}
                <polygon
                  points={`${mX + 26},${mFoot - 26} ${mX + mW + 26},${mFoot - 26} ${mX + mW},${mFoot} ${mX + mW + 42},${mFoot - 16} ${mX + mW + 68},${mFoot - 42} ${mX + 68},${mFoot - 42}`}
                  fill="rgba(15, 23, 42, 0.044)"
                />
                {/* Left Support Pillar Shadow sweeping right & back-right across open gap */}
                <polygon
                  points={`${mX + 58},${mFoot - 32} ${mX + 76},${mFoot - 32} ${mX + 128},${mFoot - 58} ${mX + 110},${mFoot - 58}`}
                  fill="rgba(15, 23, 42, 0.046)"
                />
                {/* Right Support Pillar Shadow sweeping right & back-right */}
                <polygon
                  points={`${mX + mW - 80},${mFoot - 32} ${mX + mW - 62},${mFoot - 32} ${mX + mW - 10},${mFoot - 58} ${mX + mW - 28},${mFoot - 58}`}
                  fill="rgba(15, 23, 42, 0.046)"
                />
                {/* Elevated Billboard Cabinet & Cantilevered Roof Cast Shadow emerging to the right & back-right */}
                <polygon
                  points={`${mX + 82},${mFoot - 56} ${mX + mW + 24},${mFoot - 56} ${mX + mW + 96},${mFoot - 92} ${mX + mW + 84},${mFoot - 134} ${mX + 148},${mFoot - 134}`}
                  fill="rgba(15, 23, 42, 0.038)"
                />
              </g>

              {/* 2. TODAY TIPS KIOSK SHADOW — Light from front-left -> casts softly RIGHT & BACK-RIGHT */}
              <g filter="url(#anva-contact-blur)">
                <polygon
                  points={`${tX + 4},${tFoot + 1} ${tX + tW + 1},${tFoot + 1} ${tX + tW + 27},${tFoot - 25} ${tX + tW + 28},${tFoot - 21} ${tX + tW + 4},${tFoot + 4} ${tX + 6},${tFoot + 4}`}
                  fill="rgba(15, 23, 42, 0.042)"
                />
              </g>
              <g filter="url(#anva-soft-cast)">
                {/* Plinth Volume Cast Shadow */}
                <polygon
                  points={`${tX + 26},${tFoot - 26} ${tX + tW + 26},${tFoot - 26} ${tX + tW},${tFoot} ${tX + tW + 40},${tFoot - 16} ${tX + tW + 66},${tFoot - 42} ${tX + 66},${tFoot - 42}`}
                  fill="rgba(15, 23, 42, 0.044)"
                />
                {/* Twin Support Columns Shadows */}
                <polygon
                  points={`${tX + 42},${tFoot - 32} ${tX + 58},${tFoot - 32} ${tX + 108},${tFoot - 58} ${tX + 92},${tFoot - 58}`}
                  fill="rgba(15, 23, 42, 0.046)"
                />
                <polygon
                  points={`${tX + tW - 62},${tFoot - 32} ${tX + tW - 46},${tFoot - 32} ${tX + tW + 4},${tFoot - 58} ${tX + tW - 12},${tFoot - 58}`}
                  fill="rgba(15, 23, 42, 0.046)"
                />
                {/* Elevated Kiosk Cabinet & Canopy Cast Shadow */}
                <polygon
                  points={`${tX + 74},${tFoot - 56} ${tX + tW + 22},${tFoot - 56} ${tX + tW + 90},${tFoot - 90} ${tX + tW + 80},${tFoot - 130} ${tX + 136},${tFoot - 130}`}
                  fill="rgba(15, 23, 42, 0.038)"
                />
              </g>

              {/* 3. WEST & EAST GUIDE PYLONS — Pedestal + Slender Vertical Shaft Shadow RIGHT & BACK-RIGHT */}
              {[
                { px: wX, pFoot: wFoot, pW: wW },
                { px: eX, pFoot: eFoot, pW: eW },
              ].map((p, idx) => (
                <g key={idx}>
                  {/* Whisper-thin pedestal base grounding line */}
                  <polygon
                    filter="url(#anva-contact-blur)"
                    points={`${p.px + 2},${p.pFoot + 1} ${p.px + p.pW + 1},${p.pFoot + 1} ${p.px + p.pW + 17},${p.pFoot - 15} ${p.px + p.pW + 18},${p.pFoot - 12} ${p.px + p.pW + 3},${p.pFoot + 3} ${p.px + 4},${p.pFoot + 3}`}
                    fill="rgba(15, 23, 42, 0.045)"
                  />
                  {/* Pedestal Side Shadow */}
                  <polygon
                    filter="url(#anva-soft-cast)"
                    points={`${p.px + p.pW},${p.pFoot} ${p.px + p.pW + 16},${p.pFoot - 16} ${p.px + p.pW + 42},${p.pFoot - 26} ${p.px + p.pW + 26},${p.pFoot - 10}`}
                    fill="rgba(15, 23, 42, 0.046)"
                  />
                  {/* Slender Projected Vertical Pylon Shaft Shadow extending right & back-right */}
                  <polygon
                    filter="url(#anva-soft-cast)"
                    points={`${p.px + p.pW + 4},${p.pFoot - 14} ${p.px + p.pW + 16},${p.pFoot - 26} ${p.px + p.pW + 70},${p.pFoot - 50} ${p.px + p.pW + 58},${p.pFoot - 38}`}
                    fill="rgba(15, 23, 42, 0.04)"
                  />
                </g>
              ))}
            </>
          );
        })()}
      </svg>

      {/* ========================================================================
          LAYER 2A: STRUCTURE 1 — 2.5D INFO CENTER MAIN BILLBOARD
          Depth-sorted at footY = 2452 so characters can pass behind its upper
          monolith or stand crisply in front of its stone terrace plinth.
         ======================================================================== */}
      <div
        data-testid="welcome-billboard"
        data-foot-y={mainFootY}
        data-depth-z={mainZ}
        className="absolute pointer-events-none select-none flex flex-col justify-end"
        style={{
          left: mainObs.x,
          top: mainFootY - 344,
          width: mainObs.width,
          height: 344,
          zIndex: mainZ,
        }}
      >
        {/* 2.5D Extruded Upper Roof & Cantilevered Pavilion Eave */}
        <div className="relative flex flex-col z-30">
          {/* Top Lit 2.5D Angled Roof Deck (exact 16px oblique bevel matching right return) */}
          <div className="relative h-4 w-full z-20">
            <div
              className="absolute inset-0 bg-gradient-to-b from-[#475569] to-[#334155] border-t border-slate-400/50"
              style={{
                clipPath: 'polygon(16px 0%, 100% 0%, calc(100% - 16px) 100%, 0% 100%)',
                width: 'calc(100% + 16px)',
              }}
            />
          </div>

          {/* Front Dark Roof Fascia + 2.5D Right Side Bevel (sits cleanly ABOVE recessed louver) */}
          <div className="relative flex z-20">
            <div className="w-full h-3 bg-[#111827] border-x border-slate-800 flex items-center justify-between px-4">
              <span className="h-0.5 w-14 bg-slate-600" />
              <div className="flex items-center gap-1.5">
                <span className="h-1 w-7 bg-[#2563EB]" />
                <span className="h-1 w-2.5 bg-[#FACC15]" />
              </div>
            </div>
            {/* Extruded 2.5D Roof Right Return */}
            <div
              aria-hidden="true"
              className="absolute top-0 left-full w-4 h-3 bg-[#090D16] origin-top-left"
              style={{ transform: 'skewY(-45deg)' }}
            />
          </div>

          {/* Vertical Louver Slats Fascia — INFO CENTER (sits beneath overhanging roof, flush on cabinet top shoulder) */}
          <div className="relative mx-2.5 z-10">
            <div
              className="h-7 bg-[#F1F5F9] border-x border-t border-slate-300 flex items-center justify-between px-4"
              style={{
                backgroundImage:
                  'repeating-linear-gradient(90deg, rgba(15,23,42,0.14) 0px, rgba(15,23,42,0.14) 3px, transparent 3px, transparent 10px)',
              }}
            >
              <span className="bg-[#111827] text-white font-mono-tech text-[10px] font-semibold tracking-[0.24em] px-2.5 py-0.5 uppercase">
                INFO CENTER
              </span>
              <span
                data-testid="info-center-station-label"
                className="bg-white/95 border border-slate-300 px-2 py-0.5 font-mono-tech text-[9px] font-semibold tracking-[0.18em] text-slate-600 uppercase max-w-[230px] truncate"
              >
                {infoCenter?.stationLabel || t('TRẠM KHỞI ĐẦU', 'START STATION')}
              </span>
            </div>
            {/* Extruded 2.5D Louver Right Side */}
            <div
              aria-hidden="true"
              className="absolute top-0 left-full w-4 h-7 bg-[#CBD5E1] border-y border-r border-slate-400 origin-top-left"
              style={{ transform: 'skewY(-45deg)' }}
            />
          </div>
        </div>

        {/* 2.5D Billboard Main Display Cabinet + Top Oblique Shoulder Ledge + Right Thickness Wall (z-20 -> cleanly IN FRONT of pillars below) */}
        <div className="relative z-20">
          {/* Oblique Top Shoulder Ledge closing the step between recessed louver and full-width cabinet */}
          <div
            aria-hidden="true"
            className="absolute bottom-full left-0 h-4 bg-gradient-to-b from-[#CBD5E1] to-[#E2E8F0] pointer-events-none"
            style={{
              width: 'calc(100% + 16px)',
              clipPath: 'polygon(16px 0%, 100% 0%, calc(100% - 16px) 100%, 0% 100%)',
            }}
          />
          <div className="relative z-10 bg-white border border-slate-300 border-t-2 border-t-[#111827] shadow-[0_8px_18px_rgba(15,23,42,0.06)] flex flex-col justify-between overflow-hidden">
            <div className="px-5 py-3.5">
              <div className="flex items-center justify-between gap-3">
                <AnvaLogo size="sm" />
                <div className="flex items-center gap-2 shrink-0">
                  {hasCustomNotice && (
                    <span
                      data-testid="info-center-custom-badge"
                      title={
                        infoCenter?.updatedByName
                          ? t(
                              `Cập nhật bởi ${infoCenter.updatedByName}`,
                              `Updated by ${infoCenter.updatedByName}`
                            )
                          : undefined
                      }
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#2563EB]/10 border border-[#2563EB]/25 text-[#2563EB] font-mono-tech text-[9px] font-semibold tracking-[0.14em] uppercase"
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-[#2563EB]" aria-hidden="true" />
                      {t('THÔNG BÁO', 'NOTICE')}
                    </span>
                  )}
                  <span className="font-mono-tech text-[10px] font-medium tracking-[0.16em] text-slate-400 uppercase">
                    INFO CENTER
                  </span>
                  {canEditInfoCenter && onOpenEditInfoCenter && (
                    <button
                      type="button"
                      data-testid="info-center-edit-btn"
                      data-board-interactive="true"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenEditInfoCenter();
                      }}
                      aria-label={t(
                        'Chỉnh sửa nội dung bảng INFO CENTER',
                        'Edit INFO CENTER billboard'
                      )}
                      title={t(
                        'Chỉnh sửa nội dung bảng INFO CENTER',
                        'Edit INFO CENTER billboard'
                      )}
                      className="pointer-events-auto inline-flex items-center gap-1 px-2 py-0.5 bg-[#111827] hover:bg-[#2563EB] text-white font-mono-tech text-[9.5px] font-semibold tracking-wider uppercase transition-colors cursor-pointer"
                    >
                      <Pencil className="h-2.5 w-2.5" />
                      {t('Sửa', 'Edit')}
                    </button>
                  )}
                </div>
              </div>

              {/* Unified Subtle Gray Divider Lines — supports default 2-col, custom 2-col, or full-width announcement banner */}
              {infoCenter?.layout === 'banner' && (infoCenter.leftTitle || infoCenter.leftBody) ? (
                <div
                  data-testid="info-center-banner-body"
                  className="mt-3 pt-3 border-t border-slate-200 flex items-start gap-2.5 min-h-[68px]"
                >
                  <span className="mt-0.5 h-12 w-1 bg-[#2563EB] shrink-0" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="font-display text-xs font-bold text-[#111827] line-clamp-1">
                      {infoCenter.leftTitle || t('Thông báo phòng', 'Room Announcement')}
                    </p>
                    {infoCenter.leftBody && (
                      <p className="mt-1 text-[11px] leading-snug text-slate-600 line-clamp-3 whitespace-pre-line break-words">
                        {infoCenter.leftBody}
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <div className="mt-3 pt-3 border-t border-slate-200 grid grid-cols-2 min-h-[68px]">
                  <div className="pr-4 border-r border-slate-200 min-w-0">
                    <p className="font-display text-xs font-bold text-[#111827] line-clamp-1">
                      {infoCenter?.leftTitle || t('Di chuyển tự do', 'Free Movement')}
                    </p>
                    {infoCenter?.leftBody ? (
                      <p className="mt-1 text-[11px] leading-relaxed text-slate-600 line-clamp-3 whitespace-pre-line break-words">
                        {infoCenter.leftBody}
                      </p>
                    ) : (
                      <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                        {t('Nhấn ', 'Press ')}
                        <span className="font-mono-tech font-semibold text-[#111827]">WASD</span>
                        {t(
                          ' hoặc chọn Bước chân rồi bấm lên bảng để đi lại.',
                          ' or choose Walk and click the board to move around.'
                        )}
                      </p>
                    )}
                  </div>

                  <div className="pl-4 min-w-0">
                    <p className="font-display text-xs font-bold text-[#111827] line-clamp-1">
                      {infoCenter?.rightTitle || t('Emoji cảm xúc', 'Emoji Reactions')}
                    </p>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-600 line-clamp-3 whitespace-pre-line break-words">
                      {infoCenter?.rightBody ||
                        t(
                          'Bấm nút cảm xúc ở thanh dưới để nhân vật tự làm biểu cảm và động tác tương ứng.',
                          'Tap reactions on the bottom bar so your character performs expressive poses.'
                        )}
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Info Ticker Strip (Auto-Cycling with Fixed Height — Zero Layout Jump) */}
            <div
              onMouseEnter={() => setIsFactPaused(true)}
              onMouseLeave={() => setIsFactPaused(false)}
              className="pointer-events-auto relative h-[48px] px-5 bg-[#111827] text-white flex items-center justify-between gap-3 border-t border-slate-800 overflow-hidden"
            >
              <div className="flex items-center gap-2.5 min-w-0 flex-1 overflow-hidden">
                <span className="h-3.5 w-1 bg-[#2563EB] shrink-0" aria-hidden="true" />
                <p
                  key={`${tickerSignature}-${safeFactIdx}`}
                  className="animate-fact-slide-in text-[11.5px] leading-snug font-medium text-slate-100 line-clamp-2"
                >
                  {activeFact}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="font-mono-tech text-[9.5px] text-slate-400">
                  {safeFactIdx + 1}/{tickerList.length}
                </span>
                {tickerList.length > 1 && (
                  <button
                    type="button"
                    data-board-interactive="true"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      setFactIdx((prev) => (prev + 1) % tickerList.length);
                    }}
                    aria-label={t('Đổi thông tin thú vị khác', 'Show next fun fact')}
                    title={t('Xem thêm điều thú vị', 'Next fact')}
                    className="pointer-events-auto rounded px-1.5 py-0.5 text-[10px] font-mono-tech font-semibold uppercase tracking-wider text-slate-300 hover:bg-white/10 hover:text-[#FACC15] transition-colors shrink-0 cursor-pointer"
                  >
                    {t('Tiếp', 'Next')}
                  </button>
                )}
              </div>

              {/* Live 5s Auto-Advance Progress Line */}
              {!isFactPaused && tickerList.length > 1 && (
                <span
                  key={`bar-${tickerSignature}-${safeFactIdx}`}
                  aria-hidden="true"
                  className="animate-fact-progress pointer-events-none absolute bottom-0 left-0 right-0 h-[2px] bg-gradient-to-r from-[#2563EB] via-[#38BDF8] to-[#FACC15]"
                />
              )}
            </div>
          </div>

          {/* 2.5D Extruded Right Cabinet Depth Wall */}
          <div
            aria-hidden="true"
            className="absolute top-0 left-full w-4 h-full bg-gradient-to-b from-[#CBD5E1] via-[#B8C4D4] to-[#1E293B] border-y border-r border-slate-500/80 origin-top-left flex flex-col justify-between py-4 px-1"
            style={{ transform: 'skewY(-45deg)' }}
          >
            <span className="h-1 w-full bg-slate-600/50" />
            <span className="h-8 w-full bg-[#2563EB]/35" />
            <span className="h-1 w-full bg-slate-800/70" />
          </div>
          {/* Subtle Underside Bevel Shadow */}
          <div aria-hidden="true" className="h-1.5 w-full bg-[#334155]/90" />
        </div>

        {/* 2.5D Twin Extruded Steel Support Pillars — tucked cleanly BEHIND cabinet underside (z-10) and bolted ON TOP of plinth (z-[5]) */}
        <div className="relative flex justify-between px-14 -mt-1 -mb-[19px] z-10">
          {[0, 1].map((idx) => (
            <div key={idx} className="relative flex">
              <div className="h-[62px] w-4 bg-gradient-to-r from-[#334155] to-[#1E293B] border-x border-slate-900" />
              <div
                aria-hidden="true"
                className="w-2 h-[62px] bg-[#0F172A] origin-top-left"
                style={{ transform: 'skewY(-45deg)' }}
              />
            </div>
          ))}
        </div>

        {/* 2.5D True Oblique Stepped Stone Plinth (exact shared axonometric vertices: W=540, H=24, D=26) */}
        <div className="relative w-full h-[50px] z-[5]">
          <svg
            width={mainObs.width + 26}
            height={50}
            viewBox={`0 0 ${mainObs.width + 26} 50`}
            className="block overflow-visible"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="main-plinth-top" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#E6EDF5" />
                <stop offset="100%" stopColor="#F4F7FB" />
              </linearGradient>
              <pattern
                id="main-plinth-hatch"
                width="14"
                height="14"
                patternUnits="userSpaceOnUse"
                patternTransform="rotate(-45)"
              >
                <rect width="6" height="14" fill="rgba(15, 23, 42, 0.032)" />
              </pattern>
            </defs>

            {/* Top Oblique Horizontal Deck Surface */}
            <polygon
              points={`26,0 ${mainObs.width + 26},0 ${mainObs.width},26 0,26`}
              fill="url(#main-plinth-top)"
              stroke="#CBD5E1"
              strokeWidth="1"
              strokeLinejoin="miter"
            />
            <polygon
              points={`26,0 ${mainObs.width + 26},0 ${mainObs.width},26 0,26`}
              fill="url(#main-plinth-hatch)"
            />

            {/* Left & Right 2.5D Oblique Steel Mounting Flanges directly under Twin Pillars */}
            {[50, mainObs.width - 86].map((fx, idx) => (
              <g key={idx}>
                {/* Subtle Pillar Base Ground Shadow on Stone Deck (casting right & back-right) */}
                <polygon
                  points={`${fx + 14},17 ${fx + 32},17 ${fx + 46},11 ${fx + 28},11`}
                  fill="rgba(15, 23, 42, 0.08)"
                />
                {/* Oblique Top Flange Pad */}
                <polygon
                  points={`${fx + 10},9 ${fx + 38},9 ${fx + 28},19 ${fx},19`}
                  fill="#CBD5E1"
                  stroke="#94A3B8"
                  strokeWidth="1"
                />
                {/* Front Flange Thickness Rim */}
                <rect x={fx} y={19} width={28} height={3} fill="#94A3B8" />
                {/* Right Flange Return */}
                <polygon
                  points={`${fx + 28},19 ${fx + 38},9 ${fx + 38},12 ${fx + 28},22`}
                  fill="#64748B"
                />
              </g>
            ))}

            {/* Front Vertical Plinth Riser Face */}
            <rect
              x={0}
              y={26}
              width={mainObs.width}
              height={24}
              fill="#CBD5E1"
              stroke="#94A3B8"
              strokeWidth="1"
            />
            {/* Front Trim Bars & Architectural Label */}
            <rect x={20} y={35} width={40} height={6} fill="#2563EB" />
            <rect x={66} y={35} width={12} height={6} fill="#111827" />
            <text
              x={mainObs.width / 2}
              y={41}
              textAnchor="middle"
              fill="#475569"
              fontSize="8.5"
              fontWeight="600"
              letterSpacing="2.2"
              className="font-mono-tech"
            >
              INFO CENTER
            </text>
            <rect x={mainObs.width - 68} y={35} width={48} height={6} fill="#1E293B" fillOpacity="0.8" />

            {/* Right Shaded Oblique Side Return (meets Top Deck & Front Face at exact vertices) */}
            <polygon
              points={`${mainObs.width},26 ${mainObs.width + 26},0 ${mainObs.width + 26},24 ${mainObs.width},50`}
              fill="#94A3B8"
              stroke="#64748B"
              strokeWidth="1"
              strokeLinejoin="miter"
            />
            {/* Subtle bottom chamfer bevel line on right return */}
            <polygon
              points={`${mainObs.width},45 ${mainObs.width + 26},19 ${mainObs.width + 26},24 ${mainObs.width},50`}
              fill="#64748B"
              fillOpacity="0.32"
            />
          </svg>
        </div>
      </div>

      {/* ========================================================================
          LAYER 2B: STRUCTURE 2 — 2.5D TODAY TIPS KIOSK
          Separate depth-sorted monolith across the walkable central corridor.
         ======================================================================== */}
      <div
        data-testid="motivation-signpost"
        data-foot-y={tipsFootY}
        data-depth-z={tipsZ}
        className="absolute pointer-events-none select-none flex flex-col"
        style={{
          left: tipsObs.x,
          top: tipsFootY - 344,
          width: tipsObs.width,
          height: 344,
          zIndex: tipsZ,
        }}
      >
        {/* 2.5D Kiosk Roof Canopy */}
        <div className="relative flex flex-col mt-1.5 z-30">
          <div className="relative h-3.5 w-full z-20">
            <div
              className="absolute inset-0 bg-gradient-to-b from-[#64748B] to-[#475569]"
              style={{
                clipPath: 'polygon(14px 0%, 100% 0%, calc(100% - 14px) 100%, 0% 100%)',
                width: 'calc(100% + 14px)',
              }}
            />
          </div>
          <div className="relative flex z-20">
            <div className="w-full h-2.5 bg-[#334155] border-x border-slate-700" />
            <div
              aria-hidden="true"
              className="absolute top-0 left-full w-3.5 h-2.5 bg-[#1E293B] origin-top-left"
              style={{ transform: 'skewY(-45deg)' }}
            />
          </div>
          <div className="relative mx-2 z-10">
            <div
              className="h-6 bg-[#E2E8F0] border-x border-t border-slate-300 flex items-center justify-between px-3"
              style={{
                backgroundImage:
                  'repeating-linear-gradient(90deg, rgba(15,23,42,0.12) 0px, rgba(15,23,42,0.12) 2px, transparent 2px, transparent 9px)',
              }}
            >
              <span className="bg-[#111827] text-white font-mono-tech text-[9px] font-semibold tracking-[0.22em] px-2.5 py-0.5 uppercase">
                TIPS
              </span>
            </div>
            <div
              aria-hidden="true"
              className="absolute top-0 left-full w-3.5 h-6 bg-[#CBD5E1] border-y border-r border-slate-400 origin-top-left"
              style={{ transform: 'skewY(-45deg)' }}
            />
          </div>
        </div>

        {/* 2.5D Today Tips Cabinet + Top Oblique Shoulder Ledge + Right Extruded Wall (z-20 -> IN FRONT of columns) */}
        <div className="relative flex-1 flex flex-col z-20">
          <div
            aria-hidden="true"
            className="absolute bottom-full left-0 h-3.5 bg-gradient-to-b from-[#CBD5E1] to-[#E2E8F0] pointer-events-none"
            style={{
              width: 'calc(100% + 14px)',
              clipPath: 'polygon(14px 0%, 100% 0%, calc(100% - 14px) 100%, 0% 100%)',
            }}
          />
          <div className="relative z-10 flex-1 bg-[#F8FAFC] border border-slate-300 border-t-2 border-t-[#111827] shadow-[0_8px_16px_rgba(15,23,42,0.05)] flex flex-col justify-between overflow-hidden">
            <div className="px-4 py-2.5 bg-white border-b border-slate-200 flex items-center justify-between gap-2">
              <span className="font-display text-xs font-bold tracking-wide text-[#2563EB]">
                Today Tips
              </span>
              <button
                type="button"
                data-board-interactive="true"
                onClick={handleRefreshTip}
                aria-label={t('Đổi mẹo hôm nay', 'Refresh today tip')}
                title={t('Đổi mẹo khác', 'Next tip')}
                className="pointer-events-auto h-6 w-6 flex items-center justify-center rounded-full text-slate-500 hover:text-[#2563EB] hover:bg-slate-100 transition-colors shrink-0"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 transition-transform duration-300 ${
                    isSpinningTip ? 'rotate-180' : ''
                  }`}
                />
              </button>
            </div>

            <div className="p-4 flex-1 flex items-center">
              <p className="text-xs leading-relaxed font-medium text-slate-700">
                “{activeQuote.text}”
              </p>
            </div>

            <div className="h-1.5 w-full bg-slate-200 flex">
              <div className="w-12 bg-[#111827]" />
              <div className="w-6 bg-[#2563EB]" />
              <div className="w-3 bg-[#FACC15]" />
            </div>
          </div>

          <div
            aria-hidden="true"
            className="absolute top-0 left-full w-3.5 h-full bg-gradient-to-b from-[#CBD5E1] to-[#94A3B8] border-y border-r border-slate-500/80 origin-top-left"
            style={{ transform: 'skewY(-45deg)' }}
          />
          <div aria-hidden="true" className="h-1.5 w-full bg-[#334155]/90" />
        </div>

        {/* 2.5D Twin Support Columns — tucked cleanly BEHIND cabinet underside (z-10) and bolted ON TOP of plinth (z-[5]) */}
        <div className="relative flex justify-between px-10 -mt-1 -mb-[19px] z-10">
          {[0, 1].map((idx) => (
            <div key={idx} className="relative flex">
              <div className="h-[62px] w-3.5 bg-gradient-to-r from-[#334155] to-[#1E293B] border-x border-slate-900" />
              <div
                aria-hidden="true"
                className="w-2 h-[62px] bg-[#0F172A] origin-top-left"
                style={{ transform: 'skewY(-45deg)' }}
              />
            </div>
          ))}
        </div>

        {/* 2.5D True Oblique Stepped Stone Plinth (exact shared axonometric vertices: W=276, H=24, D=26) */}
        <div className="relative w-full h-[50px] z-[5]">
          <svg
            width={tipsObs.width + 26}
            height={50}
            viewBox={`0 0 ${tipsObs.width + 26} 50`}
            className="block overflow-visible"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="tips-plinth-top" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#E6EDF5" />
                <stop offset="100%" stopColor="#F4F7FB" />
              </linearGradient>
              <pattern
                id="tips-plinth-hatch"
                width="14"
                height="14"
                patternUnits="userSpaceOnUse"
                patternTransform="rotate(-45)"
              >
                <rect width="6" height="14" fill="rgba(15, 23, 42, 0.032)" />
              </pattern>
            </defs>

            {/* Top Oblique Horizontal Deck Surface */}
            <polygon
              points={`26,0 ${tipsObs.width + 26},0 ${tipsObs.width},26 0,26`}
              fill="url(#tips-plinth-top)"
              stroke="#CBD5E1"
              strokeWidth="1"
              strokeLinejoin="miter"
            />
            <polygon
              points={`26,0 ${tipsObs.width + 26},0 ${tipsObs.width},26 0,26`}
              fill="url(#tips-plinth-hatch)"
            />

            {/* Left & Right 2.5D Oblique Mounting Flanges directly under Twin Columns */}
            {[34, tipsObs.width - 68].map((fx, idx) => (
              <g key={idx}>
                <polygon
                  points={`${fx + 13},17 ${fx + 29},17 ${fx + 42},11 ${fx + 26},11`}
                  fill="rgba(15, 23, 42, 0.08)"
                />
                <polygon
                  points={`${fx + 10},9 ${fx + 36},9 ${fx + 26},19 ${fx},19`}
                  fill="#CBD5E1"
                  stroke="#94A3B8"
                  strokeWidth="1"
                />
                <rect x={fx} y={19} width={26} height={3} fill="#94A3B8" />
                <polygon
                  points={`${fx + 26},19 ${fx + 36},9 ${fx + 36},12 ${fx + 26},22`}
                  fill="#64748B"
                />
              </g>
            ))}

            {/* Front Vertical Plinth Riser Face */}
            <rect
              x={0}
              y={26}
              width={tipsObs.width}
              height={24}
              fill="#CBD5E1"
              stroke="#94A3B8"
              strokeWidth="1"
            />
            <rect x={16} y={35} width={28} height={6} fill="#2563EB" />
            <text
              x={tipsObs.width / 2}
              y={41}
              textAnchor="middle"
              fill="#475569"
              fontSize="8"
              fontWeight="600"
              letterSpacing="1.8"
              className="font-mono-tech"
            >
              TIPS KIOSK
            </text>
            <rect x={tipsObs.width - 40} y={35} width={24} height={6} fill="#1E293B" fillOpacity="0.8" />

            {/* Right Shaded Oblique Side Return */}
            <polygon
              points={`${tipsObs.width},26 ${tipsObs.width + 26},0 ${tipsObs.width + 26},24 ${tipsObs.width},50`}
              fill="#94A3B8"
              stroke="#64748B"
              strokeWidth="1"
              strokeLinejoin="miter"
            />
            <polygon
              points={`${tipsObs.width},45 ${tipsObs.width + 26},19 ${tipsObs.width + 26},24 ${tipsObs.width},50`}
              fill="#64748B"
              fillOpacity="0.32"
            />
          </svg>
        </div>
      </div>

      {/* ========================================================================
          LAYER 2C: FLANKING 2.5D PLAZA GUIDE PYLONS (West & East Solid Colliders)
          True axonometric 2.5D stepped pedestal + centered vertical pylon shaft.
         ======================================================================== */}
      {[
        { obs: westPylonObs, footY: westFootY, z: westZ, tag: 'W-01', testId: 'plaza-pylon-west' },
        { obs: eastPylonObs, footY: eastFootY, z: eastZ, tag: 'E-02', testId: 'plaza-pylon-east' },
      ].map(({ obs, footY, z, tag, testId }) => (
        <div
          key={obs.id}
          data-testid={testId}
          data-foot-y={footY}
          data-depth-z={z}
          className="absolute pointer-events-none select-none"
          style={{
            left: obs.x,
            top: footY - 116,
            width: obs.width + 18,
            height: 116,
            zIndex: z,
          }}
        >
          <svg
            width={66}
            height={116}
            viewBox="0 0 66 116"
            className="block overflow-visible"
            role="img"
            aria-label={tag}
          >
            <defs>
              <linearGradient id={`pylon-face-${tag}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#FFFFFF" />
                <stop offset="100%" stopColor="#F1F5F9" />
              </linearGradient>
              <linearGradient id={`pylon-deck-${tag}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#E2E8F0" />
                <stop offset="100%" stopColor="#F8FAFC" />
              </linearGradient>
            </defs>

            {/* 1. 2.5D Stepped Base Pedestal (W=48, H=22, D=16 -> exact shared corners) */}
            {/* Top Oblique Stone Deck */}
            <polygon
              points="16,78 64,78 48,94 0,94"
              fill={`url(#pylon-deck-${tag})`}
              stroke="#94A3B8"
              strokeWidth="1"
              strokeLinejoin="miter"
            />
            {/* Front Pedestal Upper Stone Rim */}
            <rect x={0} y={94} width={48} height={8} fill="#CBD5E1" stroke="#94A3B8" strokeWidth="1" />
            {/* Front Pedestal Lower Dark Armored Base */}
            <rect x={0} y={102} width={48} height={14} fill="#1E293B" stroke="#0F172A" strokeWidth="1" />
            <rect x={13} y={108} width={22} height={2.5} fill="#FACC15" />

            {/* Right Oblique Side Return (Upper Stone + Lower Armored Base) */}
            <polygon
              points="48,94 64,78 64,86 48,102"
              fill="#94A3B8"
              stroke="#64748B"
              strokeWidth="1"
              strokeLinejoin="miter"
            />
            <polygon
              points="48,102 64,86 64,100 48,116"
              fill="#0F172A"
              stroke="#090D16"
              strokeWidth="1"
              strokeLinejoin="miter"
            />

            {/* Subtle Contact Shadow of Shaft on Top Deck (casting right & back-right) */}
            <polygon points="42,90 52,80 59,78 49,88" fill="rgba(15, 23, 42, 0.14)" />

            {/* 2. 2.5D Vertical Pylon Shaft (planted cleanly inside Pedestal Top Deck) */}
            {/* Front White Face */}
            <rect
              x={10}
              y={22}
              width={32}
              height={68}
              fill={`url(#pylon-face-${tag})`}
              stroke="#94A3B8"
              strokeWidth="1"
            />
            {/* Blue Top Indicator Bar */}
            <rect x={16} y={30} width={20} height={3.5} fill="#2563EB" />
            {/* Pylon Sector Tag */}
            <text
              x={26}
              y={56}
              textAnchor="middle"
              fill="#111827"
              fontSize="8.5"
              fontWeight="700"
              letterSpacing="0.8"
              className="font-mono-tech"
            >
              {tag}
            </text>
            {/* Dark Vertical Sensor Slit */}
            <rect x={24} y={67} width={4} height={13} fill="#111827" />

            {/* Shaft Right Shaded Return Wall (W=10, H=68, D=10) */}
            <polygon
              points="42,22 52,12 52,80 42,90"
              fill="#94A3B8"
              stroke="#64748B"
              strokeWidth="1"
              strokeLinejoin="miter"
            />

            {/* Shaft Top Oblique Beveled Cap */}
            <polygon
              points="20,12 52,12 42,22 10,22"
              fill="#475569"
              stroke="#334155"
              strokeWidth="1"
              strokeLinejoin="miter"
            />
          </svg>
        </div>
      ))}
    </>
  );
});

BoardSignageStructures.displayName = 'BoardSignageStructures';
