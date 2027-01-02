import React from 'react';
import { DRINK_CATALOG, type DrinkId } from '../game/drunkenRefluxTypes';

/**
 * Full-bleed atmospheric Hell-Bar backdrop evoking Pandemonium Bar in
 * Drunken Goddess Reflux: obsidian-mahogany wainscoting, twin overhead brass
 * pendant cones, glowing amber/crimson liquor bottle shelves, and vignette.
 */
export const PandemoniumBarBackdrop: React.FC = () => (
  <div
    aria-hidden="true"
    className="pointer-events-none absolute inset-0 overflow-hidden select-none"
    style={{
      background:
        'radial-gradient(ellipse 80% 52% at 50% 18%, rgba(168, 48, 36, 0.28) 0%, rgba(56, 18, 22, 0.35) 42%, rgba(9, 4, 6, 0.98) 100%), linear-gradient(180deg, #16090b 0%, #0d0507 58%, #070304 100%)',
    }}
  >
    {/* Overhead warm brass spotlight cones */}
    <div
      className="absolute left-1/2 top-0 h-[72%] w-[620px] max-w-[95vw] -translate-x-1/2 opacity-65"
      style={{
        background:
          'conic-gradient(from 180deg at 50% -8%, transparent 142deg, rgba(251, 191, 36, 0.16) 172deg, rgba(244, 63, 94, 0.14) 180deg, rgba(251, 191, 36, 0.16) 188deg, transparent 218deg)',
      }}
    />

    {/* Subtle gothic archway lines behind the bar */}
    <svg
      viewBox="0 0 1200 600"
      preserveAspectRatio="xMidYMin slice"
      className="absolute inset-0 h-full w-full opacity-35"
    >
      <defs>
        <linearGradient id="dgr-shelf-glow" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#F59E0B" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#9F1239" stopOpacity="0.06" />
        </linearGradient>
      </defs>
      {/* Left & Right gothic wall arches */}
      <path
        d="M80 600 L80 220 C80 120 140 60 220 60 C300 60 360 120 360 220 L360 600"
        fill="none"
        stroke="#D97706"
        strokeOpacity="0.22"
        strokeWidth="2"
      />
      <path
        d="M840 600 L840 220 C840 120 900 60 980 60 C1060 60 1120 120 1120 220 L1120 600"
        fill="none"
        stroke="#D97706"
        strokeOpacity="0.22"
        strokeWidth="2"
      />
      {/* Backlit shelf glow rectangles */}
      <rect x="60" y="138" width="1080" height="54" rx="4" fill="url(#dgr-shelf-glow)" />
      <rect x="60" y="236" width="1080" height="54" rx="4" fill="url(#dgr-shelf-glow)" />
      {/* Shelf wood ledges */}
      <rect x="44" y="190" width="1112" height="7" rx="2" fill="#2A120F" stroke="#B45309" strokeOpacity="0.45" />
      <rect x="44" y="288" width="1112" height="7" rx="2" fill="#2A120F" stroke="#B45309" strokeOpacity="0.45" />
      {/* Shelf silhouette bottles (row 1) */}
      {[96, 128, 166, 208, 250, 290, 326, 872, 912, 954, 996, 1036, 1076, 1106].map((bx, i) => (
        <g key={`r1-${bx}`} opacity="0.55">
          <rect x={bx} y={146 + (i % 3) * 6} width="18" height={44 - (i % 3) * 6} rx="3" fill={i % 2 === 0 ? '#7C2D12' : '#4C0519'} stroke="#F59E0B" strokeOpacity="0.25" />
          <rect x={bx + 5} y={136 + (i % 3) * 6} width="8" height="12" rx="1" fill="#291214" />
        </g>
      ))}
      {/* Shelf silhouette bottles (row 2) */}
      {[108, 148, 192, 232, 272, 314, 888, 932, 976, 1018, 1060, 1094].map((bx, i) => (
        <g key={`r2-${bx}`} opacity="0.48">
          <rect x={bx} y={244 + (i % 2) * 8} width="20" height={44 - (i % 2) * 8} rx="4" fill={i % 3 === 0 ? '#065F46' : i % 3 === 1 ? '#881337' : '#78350F'} stroke="#FDE68A" strokeOpacity="0.2" />
          <rect x={bx + 6} y={234 + (i % 2) * 8} width="8" height="12" rx="1" fill="#1C0D0E" />
        </g>
      ))}
      {/* Brass pendant lamps */}
      <line x1="360" y1="0" x2="360" y2="54" stroke="#B45309" strokeWidth="2.5" />
      <path d="M332 76 L348 52 L372 52 L388 76 Z" fill="#1C0F0B" stroke="#F59E0B" strokeOpacity="0.65" strokeWidth="1.5" />
      <ellipse cx="360" cy="76" rx="22" ry="4" fill="#FDE68A" opacity="0.65" />
      <line x1="840" y1="0" x2="840" y2="54" stroke="#B45309" strokeWidth="2.5" />
      <path d="M812 76 L828 52 L852 52 L868 76 Z" fill="#1C0F0B" stroke="#F59E0B" strokeOpacity="0.65" strokeWidth="1.5" />
      <ellipse cx="840" cy="76" rx="22" ry="4" fill="#FDE68A" opacity="0.65" />
    </svg>

    {/* Edge vignette */}
    <div
      className="absolute inset-0"
      style={{
        background:
          'radial-gradient(ellipse at center, transparent 48%, rgba(5, 2, 3, 0.72) 100%)',
      }}
    />
  </div>
);

export interface LiquorBottleSvgProps {
  drinkId: DrinkId;
  abv?: number;
  boosted?: boolean;
  blind?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

/**
 * Custom illustrated liquor bottle silhouettes matching Drunken Goddess Reflux's
 * 8 demonic bottles (Water, Belphemead, Mammotreau, Beelzebourbon, Hellquila,
 * Lucifabsinthe, Hellspirytus, Asmoretto).
 */
export const LiquorBottleSvg: React.FC<LiquorBottleSvgProps> = ({
  drinkId,
  abv,
  boosted = false,
  blind = false,
  size = 'md',
}) => {
  const def = DRINK_CATALOG[drinkId];
  const fillColor = blind ? '#1E293B' : def.color;
  const shownAbv = abv ?? def.abv;
  const dims =
    size === 'sm'
      ? 'h-14 w-10'
      : size === 'lg'
        ? 'h-24 w-16'
        : 'h-20 w-14';
  const uid = `btl_${drinkId}_${blind ? 'b' : 'o'}_${size}`;

  return (
    <svg
      viewBox="0 0 64 96"
      className={`${dims} drop-shadow-[0_6px_12px_rgba(0,0,0,0.65)] shrink-0`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={uid} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#000000" stopOpacity="0.45" />
          <stop offset="32%" stopColor={fillColor} stopOpacity="0.95" />
          <stop offset="68%" stopColor={fillColor} stopOpacity="0.82" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0.58" />
        </linearGradient>
      </defs>

      {/* Bottle cap / cork */}
      <rect
        x="24"
        y="4"
        width="16"
        height="8"
        rx="2"
        fill={blind ? '#334155' : boosted ? '#FBBF24' : '#7C2D12'}
        stroke="#FDE68A"
        strokeOpacity="0.65"
        strokeWidth="1"
      />
      {/* Neck */}
      <path
        d="M25 12 L39 12 L38 28 L26 28 Z"
        fill={blind ? '#0F172A' : '#1F1111'}
        stroke={blind ? '#38BDF8' : '#D97706'}
        strokeOpacity="0.6"
        strokeWidth="1.2"
      />

      {/* Distinct body silhouette per drink */}
      {drinkId === 'peach_fizz' || drinkId === 'soul_inferno' ? (
        /* Rounded ornate flask / amaretto bottle */
        <path
          d="M26 28 C12 34, 8 48, 10 72 C11 84, 18 90, 32 90 C46 90, 53 84, 54 72 C56 48, 52 34, 38 28 Z"
          fill={`url(#${uid})`}
          stroke={blind ? '#38BDF8' : boosted ? '#FDE047' : '#FDE68A'}
          strokeOpacity={blind ? '0.85' : '0.72'}
          strokeWidth={boosted ? '2' : '1.3'}
        />
      ) : drinkId === 'demon_beer' || drinkId === 'crimson_wine' ? (
        /* Square heavy bourbon / decanter bottle */
        <path
          d="M26 28 L12 36 L12 86 C12 88.5, 14 90, 17 90 L47 90 C50 90, 52 88.5, 52 86 L52 36 L38 28 Z"
          fill={`url(#${uid})`}
          stroke={blind ? '#38BDF8' : boosted ? '#FDE047' : '#FDE68A'}
          strokeOpacity={blind ? '0.85' : '0.72'}
          strokeWidth={boosted ? '2' : '1.3'}
        />
      ) : drinkId === 'lucifabsinthe' ? (
        /* Faceted emerald absinthe bottle */
        <path
          d="M26 28 L14 40 L10 66 L18 90 L46 90 L54 66 L50 40 L38 28 Z"
          fill={`url(#${uid})`}
          stroke={blind ? '#38BDF8' : boosted ? '#FDE047' : '#A7F3D0'}
          strokeOpacity="0.78"
          strokeWidth={boosted ? '2' : '1.3'}
        />
      ) : (
        /* Tall sleek Water / Hellquila / Hellspirytus bottle */
        <path
          d="M26 28 C18 32, 16 39, 16 48 L16 85 C16 88, 19 90, 22 90 L42 90 C45 90, 48 88, 48 85 L48 48 C48 39, 46 32, 38 28 Z"
          fill={`url(#${uid})`}
          stroke={blind ? '#38BDF8' : boosted ? '#FDE047' : '#FDE68A'}
          strokeOpacity={blind ? '0.85' : '0.72'}
          strokeWidth={boosted ? '2' : '1.3'}
        />
      )}

      {/* Subtle glass highlight streak */}
      <path
        d="M20 42 C19 56, 19 70, 21 82"
        fill="none"
        stroke="#FFFFFF"
        strokeOpacity="0.34"
        strokeWidth="2.4"
        strokeLinecap="round"
      />

      {/* Gothic front label */}
      <rect
        x="17"
        y="49"
        width="30"
        height="26"
        rx="3"
        fill={blind ? '#020617' : '#160B0C'}
        stroke={blind ? '#38BDF8' : '#D97706'}
        strokeWidth="1.2"
      />
      <text
        x="32"
        y="61"
        textAnchor="middle"
        fill={blind ? '#7DD3FC' : '#FDE68A'}
        fontSize={blind ? '14' : '11'}
        fontWeight="900"
        fontFamily="ui-sans-serif, system-ui, sans-serif"
      >
        {blind ? '?' : shownAbv}
      </text>
      <text
        x="32"
        y="71"
        textAnchor="middle"
        fill={blind ? '#38BDF8' : '#F59E0B'}
        fontSize="6.5"
        fontWeight="800"
        letterSpacing="0.8"
      >
        {blind ? 'BLIND' : 'ABV'}
      </text>

      {/* Wax seal */}
      {!blind && drinkId === 'soul_inferno' && (
        <circle cx="32" cy="36" r="5" fill="#E11D48" stroke="#FDE68A" strokeWidth="1" />
      )}
      {!blind && drinkId === 'hellspirytus' && (
        <polygon points="32,30 37,38 27,38" fill="#A855F7" stroke="#FDE68A" strokeWidth="0.9" />
      )}
    </svg>
  );
};

export interface ShotGlassSvgProps {
  color: string;
  abv: number;
  revealed: boolean;
  smashed?: boolean;
  multiplied?: boolean;
  picked?: boolean;
  label?: string;
}

/**
 * Heavy-base cut-crystal shot glass resting on an antique gold-trimmed coaster.
 */
export const ShotGlassSvg: React.FC<ShotGlassSvgProps> = ({
  color,
  abv,
  revealed,
  smashed = false,
  multiplied = false,
  picked = false,
  label,
}) => {
  const liquidColor = revealed ? color : '#3B1E1A';
  const uid = `gl_${color.replace('#', '')}_${revealed ? 'r' : 'h'}_${label ?? 'x'}`;

  return (
    <svg
      viewBox="0 0 84 82"
      className={`h-[78px] w-[80px] shrink-0 drop-shadow-[0_8px_14px_rgba(0,0,0,0.7)] ${
        multiplied && !smashed ? 'filter drop-shadow(0 0 12px rgba(249,115,22,0.75))' : ''
      }`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={uid} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#000000" stopOpacity="0.4" />
          <stop offset="35%" stopColor={liquidColor} stopOpacity="0.94" />
          <stop offset="72%" stopColor={liquidColor} stopOpacity="0.78" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0.5" />
        </linearGradient>
      </defs>

      {/* Gold-rimmed velvet coaster */}
      <ellipse
        cx="42"
        cy="70"
        rx="34"
        ry="9"
        fill={picked ? '#451A03' : '#1A0A0D'}
        stroke={picked ? '#FBBF24' : '#B45309'}
        strokeOpacity={picked ? '0.95' : '0.68'}
        strokeWidth="1.6"
      />

      {smashed ? (
        /* Smashed crystal shards */
        <g>
          <ellipse cx="42" cy="69" rx="22" ry="5" fill="#7F1D1D" opacity="0.55" />
          <polygon points="24,68 32,52 38,67" fill="#E2E8F0" opacity="0.7" stroke="#94A3B8" strokeWidth="1" />
          <polygon points="39,69 47,46 53,68" fill="#CBD5E1" opacity="0.75" stroke="#94A3B8" strokeWidth="1" />
          <polygon points="52,68 61,56 59,68" fill="#F8FAFC" opacity="0.65" stroke="#94A3B8" strokeWidth="1" />
          <text x="42" y="42" textAnchor="middle" fill="#FCD34D" fontSize="18" fontWeight="900">
            💥
          </text>
        </g>
      ) : (
        <g>
          {/* Liquid fill */}
          <path d="M22 28 L62 28 L57 62 L27 62 Z" fill={`url(#${uid})`} />
          {/* Top liquid meniscus */}
          <ellipse
            cx="42"
            cy="28"
            rx="20"
            ry="4.5"
            fill={revealed ? color : '#5C2C22'}
            opacity="0.88"
            stroke="#FFFFFF"
            strokeOpacity="0.32"
            strokeWidth="0.9"
          />
          {/* Crystal outer glass walls + heavy base */}
          <path
            d="M19 14 L65 14 L58 66 C57.5 68.5, 55 70, 42 70 C29 70, 26.5 68.5, 26 66 Z"
            fill="rgba(255,255,255,0.06)"
            stroke={multiplied ? '#FDE047' : revealed ? '#FDE68A' : '#CBD5E1'}
            strokeOpacity={multiplied ? '0.95' : '0.68'}
            strokeWidth={multiplied ? '2' : '1.4'}
          />
          {/* Thick bottom crystal block */}
          <path d="M26 60 L58 60 L57 66 C56 68, 50 69, 42 69 C34 69, 28 68, 27 66 Z" fill="#FFFFFF" opacity="0.16" />
          {/* Specular reflection */}
          <line x1="25" y1="20" x2="29" y2="57" stroke="#FFFFFF" strokeOpacity="0.42" strokeWidth="2.5" strokeLinecap="round" />

          {/* Revealed ABV / Hidden Question mark */}
          {revealed ? (
            <>
              <circle cx="51" cy="39" r="1.8" fill="#FFFFFF" opacity="0.45" />
              <circle cx="34" cy="49" r="1.4" fill="#FFFFFF" opacity="0.38" />
              <text
                x="42"
                y="49"
                textAnchor="middle"
                fill="#FFFFFF"
                fontSize="14"
                fontWeight="900"
                style={{ textShadow: '0 2px 5px rgba(0,0,0,0.9)' }}
              >
                {abv}
              </text>
            </>
          ) : (
            <text
              x="42"
              y="49"
              textAnchor="middle"
              fill="#FDE68A"
              opacity="0.78"
              fontSize="18"
              fontWeight="900"
            >
              ?
            </text>
          )}
        </g>
      )}
    </svg>
  );
};

/**
 * Flickering wax Soul Candles representing remaining revival lives in Solo mode.
 */
export const SoulCandleCluster: React.FC<{ count: number }> = ({ count }) => {
  const slots = Math.max(1, Math.min(3, Math.max(count, 1)));
  return (
    <div
      className="inline-flex items-end gap-1.5"
      title={count > 0 ? `${count} Lit Candle(s)` : 'No Candles Left'}
    >
      {Array.from({ length: slots }).map((_, idx) => {
        const lit = idx < count;
        return (
          <svg
            key={idx}
            viewBox="0 0 18 30"
            className="h-6 w-3.5 shrink-0"
            aria-hidden="true"
          >
            {lit && (
              <g className="reflux-candle-flicker">
                <ellipse cx="9" cy="6" rx="5.2" ry="6" fill="#F59E0B" opacity="0.35" />
                <path d="M9 1 C12.2 5.2, 12.2 9.4, 9 11 C5.8 9.4, 5.8 5.2, 9 1 Z" fill="#FDE047" />
                <path d="M9 4 C10.4 6.2, 10.4 8.5, 9 9.5 C7.6 8.5, 7.6 6.2, 9 4 Z" fill="#FFFBEB" />
              </g>
            )}
            <line x1="9" y1="10" x2="9" y2="13" stroke={lit ? '#1C1917' : '#64748B'} strokeWidth="1.2" />
            <rect
              x="4"
              y="13"
              width="10"
              height="14"
              rx="1.5"
              fill={lit ? '#FEF3C7' : '#334155'}
              stroke={lit ? '#D97706' : '#475569'}
              strokeWidth="1"
            />
            <rect x="2" y="26" width="14" height="3" rx="1" fill="#78350F" />
          </svg>
        );
      })}
      <span className="text-[10.5px] font-black text-amber-200 leading-none pb-0.5">
        ×{count}
      </span>
    </div>
  );
};
