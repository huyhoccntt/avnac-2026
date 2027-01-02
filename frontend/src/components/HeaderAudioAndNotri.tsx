import { assetUrl } from '../utils/assetUrl';
import React from 'react';
import { useLanguage } from '../i18n/LanguageContext';

export const OPENING_BGM_SRC = assetUrl('/audio/anva_world_horizon.mp3');
export const BGM_MUTE_STORAGE_KEY = 'anva_world_bgm_muted_v1';
export const BGM_MUTE_USER_STORAGE_PREFIX = 'anva_world_bgm_muted_user_v1_';
export const BGM_VOLUME_STORAGE_KEY = 'anva_world_bgm_volume_v1';
export const BGM_VOLUME_USER_STORAGE_PREFIX = 'anva_world_bgm_volume_user_v1_';
export const DEFAULT_BGM_VOLUME = 0.4;

export function readSavedUserBgmMuted(userId: string | null | undefined): boolean {
  if (!userId) return false;
  try {
    return window.localStorage.getItem(`${BGM_MUTE_USER_STORAGE_PREFIX}${userId}`) === '1';
  } catch {
    return false;
  }
}

export function saveUserBgmMuted(userId: string | null | undefined, muted: boolean): void {
  if (!userId) return;
  try {
    window.localStorage.setItem(`${BGM_MUTE_USER_STORAGE_PREFIX}${userId}`, muted ? '1' : '0');
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export function readSavedUserBgmVolume(userId: string | null | undefined): number {
  if (!userId) return DEFAULT_BGM_VOLUME;
  try {
    const raw = window.localStorage.getItem(`${BGM_VOLUME_USER_STORAGE_PREFIX}${userId}`);
    if (raw === null) return DEFAULT_BGM_VOLUME;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return DEFAULT_BGM_VOLUME;
    return clampBgmVolume(parsed);
  } catch {
    return DEFAULT_BGM_VOLUME;
  }
}

export function saveUserBgmVolume(userId: string | null | undefined, volume: number): void {
  if (!userId) return;
  try {
    window.localStorage.setItem(
      `${BGM_VOLUME_USER_STORAGE_PREFIX}${userId}`,
      String(clampBgmVolume(volume))
    );
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export function readSavedBgmMuted(): boolean {
  try {
    return window.localStorage.getItem(BGM_MUTE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveBgmMuted(muted: boolean): void {
  try {
    window.localStorage.setItem(BGM_MUTE_STORAGE_KEY, muted ? '1' : '0');
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export function clampBgmVolume(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_BGM_VOLUME;
  return Math.max(0, Math.min(1, Math.round(value * 100) / 100));
}

export function readSavedBgmVolume(): number {
  try {
    const raw = window.localStorage.getItem(BGM_VOLUME_STORAGE_KEY);
    if (raw === null) return DEFAULT_BGM_VOLUME;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return DEFAULT_BGM_VOLUME;
    return clampBgmVolume(parsed);
  } catch {
    return DEFAULT_BGM_VOLUME;
  }
}

export function saveBgmVolume(volume: number): void {
  try {
    window.localStorage.setItem(BGM_VOLUME_STORAGE_KEY, String(clampBgmVolume(volume)));
  } catch {
    // Ignore storage quota / private mode errors
  }
}

interface EndfieldAudioToggleProps {
  muted: boolean;
  isPlaying?: boolean;
  onToggle: () => void;
  className?: string;
  testId?: string;
}

/**
 * Arknights: Endfield-inspired architectural audio toggle button:
 * Sharp geometric speaker cone paired with animated vertical soundwave bars when active,
 * or a crisp diagonal mute slash when muted.
 */
export const EndfieldAudioToggle: React.FC<EndfieldAudioToggleProps> = ({
  muted,
  isPlaying = false,
  onToggle,
  className = '',
  testId = 'header-audio-toggle-btn',
}) => {
  const { t } = useLanguage();
  const label = muted
    ? t('Bật nhạc nền Anva World', 'Unmute Anva World music')
    : t('Tắt nhạc nền Anva World', 'Mute Anva World music');

  return (
    <button
      type="button"
      data-testid={testId}
      data-audio-muted={muted ? 'true' : 'false'}
      aria-pressed={!muted}
      aria-label={label}
      title={label}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      className={`group relative inline-flex h-8 w-8 sm:h-8 sm:w-9 items-center justify-center border bg-white transition-colors cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] ${
        muted
          ? 'border-slate-200 text-slate-400 hover:border-slate-400 hover:text-[#111827]'
          : 'border-slate-300 text-[#111827] hover:border-[#2563EB] hover:bg-blue-50/40'
      } ${className}`}
    >
      {/* Endfield micro corner ticks */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute -top-[1px] -left-[1px] h-1.5 w-1.5 border-t border-l transition-colors ${
          muted ? 'border-slate-300' : 'border-[#2563EB]'
        }`}
      />
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute -bottom-[1px] -right-[1px] h-1.5 w-1.5 border-b border-r transition-colors ${
          muted ? 'border-slate-300' : 'border-[#111827]'
        }`}
      />

      {/* Endfield Geometric Speaker & Equalizer Wave SVG */}
      <svg
        viewBox="0 0 24 24"
        fill="none"
        className="h-[17px] w-[17px] shrink-0"
        aria-hidden="true"
      >
        {/* Sharp angular speaker chassis */}
        <path
          d="M3.5 9.2H7.2L12.2 5V19L7.2 14.8H3.5V9.2Z"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinejoin="miter"
          fill={muted ? 'none' : 'currentColor'}
          fillOpacity={muted ? 0 : 0.1}
        />

        {muted ? (
          /* Crisp Endfield muted X mark */
          <g stroke="currentColor" strokeWidth="1.8" strokeLinecap="square">
            <line x1="15.8" y1="9.2" x2="20.6" y2="14.8" />
            <line x1="20.6" y1="9.2" x2="15.8" y2="14.8" />
          </g>
        ) : (
          /* Animated Endfield vertical acoustic wave bars */
          <g>
            <rect
              x="15.2"
              y="8.5"
              width="1.7"
              height="7"
              fill="#2563EB"
              className={isPlaying ? 'animate-endfield-eq-a' : ''}
              style={{ transformOrigin: '16.05px 12px' }}
            />
            <rect
              x="18.1"
              y="6"
              width="1.7"
              height="12"
              fill="#2563EB"
              className={isPlaying ? 'animate-endfield-eq-b' : ''}
              style={{ transformOrigin: '18.95px 12px' }}
            />
            <rect
              x="21"
              y="9.2"
              width="1.7"
              height="5.6"
              fill="#111827"
              className={isPlaying ? 'animate-endfield-eq-c' : ''}
              style={{ transformOrigin: '21.85px 12px' }}
            />
          </g>
        )}
      </svg>
    </button>
  );
};

interface EndfieldMusicAddButtonProps {
  hasRoomTrack: boolean;
  isOpen: boolean;
  onClick: () => void;
  testId?: string;
}

/**
 * Sharp architectural '+' button placed right next to the Endfield audio speaker toggle
 * to open the YouTube/Spotify room music playlist drawer.
 */
export const EndfieldMusicAddButton: React.FC<EndfieldMusicAddButtonProps> = ({
  hasRoomTrack,
  isOpen,
  onClick,
  testId = 'header-music-add-btn',
}) => {
  const { t } = useLanguage();
  const label = t(
    'Thêm & quản lý nhạc phòng (YouTube / Spotify / SoundCloud)',
    'Room music playlist (YouTube / Spotify / SoundCloud)'
  );

  return (
    <button
      type="button"
      data-testid={testId}
      aria-expanded={isOpen}
      aria-label={label}
      title={label}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={`relative inline-flex h-8 w-8 items-center justify-center border border-l-0 transition-colors cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] ${
        isOpen
          ? 'bg-[#111827] border-[#111827] text-white'
          : hasRoomTrack
          ? 'bg-blue-50/70 border-slate-300 text-[#2563EB] hover:border-[#2563EB] hover:bg-blue-50'
          : 'bg-white border-slate-300 text-[#111827] hover:border-[#2563EB] hover:text-[#2563EB] hover:bg-blue-50/40'
      }`}
    >
      <svg
        viewBox="0 0 16 16"
        fill="none"
        className="h-3.5 w-3.5 shrink-0"
        aria-hidden="true"
      >
        <path
          d="M8 3V13M3 8H13"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="square"
        />
      </svg>
      {hasRoomTrack && (
        <span
          aria-hidden="true"
          className="absolute top-1 right-1 h-1.5 w-1.5 bg-[#2563EB]"
        />
      )}
    </button>
  );
};

interface GetNotriButtonProps {
  isNotriActive: boolean;
  onClick: () => void;
  testId?: string;
}

/**
 * Square Anva World "Get NOTRI" button:
 * - Clean static square border (no border animation).
 * - Gentle multi-tone Anva World blur behind the button at rest;
 *   expands outward and rotates continuously on hover.
 */
export const GetNotriButton: React.FC<GetNotriButtonProps> = ({
  isNotriActive,
  onClick,
  testId = 'header-notri-btn',
}) => {
  const { t } = useLanguage();
  const title = isNotriActive
    ? t('Xem quyền lợi & tùy biến NOTRI', 'View NOTRI Benefits & Customization')
    : t('Khám phá & nâng cấp gói NOTRI', 'Explore & upgrade to NOTRI');
  const label = isNotriActive
    ? t('QUYỀN LỢI NOTRI', 'NOTRI PERKS')
    : 'Get NOTRI';

  return (
    <button
      type="button"
      data-testid={testId}
      onClick={onClick}
      title={title}
      aria-label={title}
      className="anva-notri-btn group relative inline-flex items-center justify-center rounded-none cursor-pointer select-none transition-transform duration-200 hover:scale-[1.03] active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-1"
    >
      {/* Thin 3.5px outer Anva-palette blur glow at rest; expands 2x to ~7.5px & spins smoothly on hover */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -inset-[1px] overflow-hidden flex items-center justify-center opacity-55 scale-100 blur-[3.5px] group-hover:-inset-[3px] group-hover:opacity-90 group-hover:scale-[1.08] group-hover:blur-[7.5px] transition-all duration-300 ease-out"
      >
        <span className="anva-notri-conic-layer anva-notri-blur-rotor h-[220px] w-[220px] shrink-0" />
      </span>

      {/* Crisp Square Anva World white surface inner button with thin Endfield border matching speaker toggle */}
      <span
        data-testid="header-notri-badge"
        className="relative z-10 inline-flex h-8 items-center gap-1.5 sm:gap-2 rounded-none border border-slate-300 bg-white px-2.5 sm:px-3.5 text-[#111827] transition-colors duration-200 group-hover:border-[#2563EB] group-hover:bg-white"
      >
        {/* Matching Endfield micro corner ticks like the speaker icon button */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-[1px] -left-[1px] h-1.5 w-1.5 border-t border-l border-[#2563EB] transition-colors"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-[1px] -right-[1px] h-1.5 w-1.5 border-b border-r border-[#111827] transition-colors"
        />

        {/* Custom Swept Speed-Flame + Star Emblem */}
        <svg
          viewBox="0 0 26 20"
          fill="none"
          className="h-4 w-5 sm:h-[17px] sm:w-[22px] shrink-0"
          aria-hidden="true"
        >
          {/* Aerodynamic swept flame trails on the left */}
          <path d="M1.4 6.2H9.6L8.4 8.2H2.7L1.4 6.2Z" fill="#111827" />
          <path d="M3.1 9.8H9.2L8.5 11.7H4.3L3.1 9.8Z" fill="#2563EB" />
          <path d="M5.2 13.3H9.7L9.3 15H6.3L5.2 13.3Z" fill="#111827" />

          {/* Dynamic Flame Crest Silhouette with hollow inner 4-point star */}
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M16.2 1.6C17.4 3.5 19.8 5.2 21.1 7.6C22.4 10.0 22.1 13.4 20.1 15.8C18.3 17.9 15.2 18.8 12.6 17.6C10.0 16.4 8.8 13.6 9.5 10.7C10.0 8.5 11.5 6.8 13.0 5.5C12.7 7.0 13.4 7.8 14.2 7.2C15.4 6.2 15.9 4.0 16.2 1.6ZM15.5 8.1L16.5 10.8L19.1 11.8L16.5 12.8L15.5 15.5L14.5 12.8L11.9 11.8L14.5 10.8L15.5 8.1Z"
            fill="#111827"
          />

          {/* Signature Anva Electric-Blue & Signal-Yellow Star Sparkle */}
          <path
            d="M22.7 2.0L23.3 3.7L25.0 4.3L23.3 4.9L22.7 6.6L22.1 4.9L20.4 4.3L22.1 3.7L22.7 2.0Z"
            fill="#2563EB"
          />
          <circle cx="15.5" cy="11.8" r="1.15" fill="#FACC15" />
        </svg>

        <span className="font-display text-xs sm:text-[13px] font-bold tracking-tight leading-none text-[#111827] whitespace-nowrap">
          {label}
        </span>
      </span>
    </button>
  );
};
