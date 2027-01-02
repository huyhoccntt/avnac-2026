import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Angry,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Flame,
  Hand,
  Heart,
  HelpCircle,
  Lightbulb,
  Mic,
  MicOff,
  Navigation,
  RefreshCw,
  Sparkles,
  Shuffle,
  Users,
} from 'lucide-react';
import { getChibiById } from '../data/chibiRoster';
import { REACTION_OPTIONS } from '../data/reactions';
import { getCachedTransparentSpriteUrl, getTransparentSpriteUrl } from '../utils/spriteCutout';
import { useLanguage } from '../i18n/LanguageContext';
import {
  CameraState,
  ChibiUser,
  IdleAnimationKind,
  SummonRequestPayload,
} from '../types/board';
import { MAX_ZOOM, MIN_ZOOM } from '../utils/cameraMath';
import { getIdleMeta, getIdleVariantsForCharacter } from '../utils/chibiIdleMachine';

const EN_IDLE_LABELS: Record<IdleAnimationKind, string> = {
  calmBreathe: 'Gentle Sway',
  sit: 'Sit',
  kick: 'High Kick',
  vacuum: 'Vacuum',
  rage: 'Furious',
  handsOnHips: 'Hands on Hips',
  scratchHead: 'Scratch Head',
  stretchYawn: 'Stretch',
  daydream: 'Daydream',
  humMusic: 'Humming',
  inspectBoard: 'Inspect',
  shyFidget: 'Shy Blush',
  dozeOff: 'Doze Off',
  smugNod: 'Confident Nod',
  angry: 'Angry',
  sipDrink: 'Sip Wine',
  tipsySway: 'Tipsy Sway',
  drunkStagger: 'Dizzy Stagger',
  skullCoin: 'Flip Coin',
  waveHello: 'Wave Hello',
  joyHop: 'Joyful Hop',
  sadPout: 'Teary Pout',
  usagiYaha: 'Yaha! Cheer',
  usagiSquish: 'Mochi Melt',
  tomatoSleep: 'Sleepy Tomato',
  tomatoAngry: 'Grumpy Tomato',
  tomatoCry: 'Crying Tomato',
  tomatoThumbsUp: 'Thumbs-up Tomato',
  tomatoSassy: 'Sassy Tomato',
  tomatoFlex: 'Flexing Tomato',
  tomatoDrool: 'Hungry Tomato',
  owlFlop: 'Dramatic Flop',
  owlStare: 'Owl Stare',
  owlPaperBag: 'Paper Bag',
  owlFoodBowl: 'Food Bowl',
  owlBellyUp: 'Belly Up',
  owlLoveHeart: 'Love Heart',
  owlCryFlood: 'Flood Cry',
  larvaWiggle: 'Robot Mode',
  larvaGasp: 'Larva Shock',
  v1Robot: 'Robot Mode',
  v1Cry: 'Crying',
  herstamBow: 'Pink Bow Blep',
  herstamSaiyan: 'Super Saiyan',
  herstamFairy: 'Magic Fairy',
  herstamNerd: 'Nerd Glasses',
  herstamSip: 'Drink Slurp',
  rukiaSeductive: 'Allure Lounge',
  rukiaIceDance: 'First Dance Ice',
  rukiaChappy: 'Draw Chappy',
  tieuDatIris: 'Iris Petals',
  tieuDatSmirk: 'Warm Smirk',
  tieuDatJacket: 'Suave Collar',
  mainNuTwirl: 'Graceful Twirl',
  mainNuBloom: 'Radiant Smile',
  mainNuHeart: 'Sweet Heartbeat',
  mikuHeart: 'Hand Heart',
  mikuDonut: 'Glazed Donut',
  mikuExcited: 'Joy Hop ><',
  mikuTease: 'Playful Wink',
  hoshinoHeart: 'Hoshino Heart',
  hoshinoShield: 'Iron Horus Shield',
  hoshinoUhe: 'Uhe~ Nap',
  hoshinoWhale: 'Whale Plush',
  duoSuper: 'Super Aura',
  duoSuperFlex: 'Super Flex',
};

/**
 * Minimalist Lucide-style pose silhouette icons representing each character state cleanly without text clutter.
 */
const PoseGlyphIcon: React.FC<{ kind: IdleAnimationKind; className?: string }> = ({
  kind,
  className = 'h-5 w-5',
}) => {
  const shared = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.85,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className,
    'aria-hidden': true as const,
  };

  switch (kind) {
    case 'calmBreathe':
      return (
        <svg {...shared}>
          <circle cx="12" cy="6.5" r="2.5" />
          <path d="M12 9.5v6.5" />
          <path d="M9 12.5c1-1.2 2-1.5 3-1.5s2 .3 3 1.5" />
          <path d="M10 20.5l2-4.5 2 4.5" />
          <path d="M4.5 9.5c-.8 1.2-.8 2.8 0 4" />
          <path d="M19.5 9.5c.8 1.2.8 2.8 0 4" />
        </svg>
      );
    case 'handsOnHips':
      return (
        <svg {...shared}>
          <circle cx="12" cy="6" r="2.5" />
          <path d="M12 9v6.5" />
          <path d="M12 10.5L7.5 12.5 9.5 15" />
          <path d="M12 10.5l4.5 2-2 2.5" />
          <path d="M10 21l2-5.5 2 5.5" />
        </svg>
      );
    case 'scratchHead':
      return (
        <svg {...shared}>
          <circle cx="11.5" cy="7" r="2.5" />
          <path d="M11.5 9.5v6.5" />
          <path d="M11.5 11.5l3.5-1.5-1.2-3.2" />
          <path d="M11.5 11.5l-3 3" />
          <path d="M9.5 21l2-5 2 5" />
          <path d="M17.5 4.5c1-.3 1.8.3 1.5 1.3-.2.6-.9.9-1 1.4" />
          <circle cx="18" cy="9.4" r="0.4" fill="currentColor" />
        </svg>
      );
    case 'stretchYawn':
      return (
        <svg {...shared}>
          <circle cx="12" cy="7.5" r="2.4" />
          <path d="M12 10v6" />
          <path d="M6.5 4.5L10 10.5" />
          <path d="M17.5 4.5L14 10.5" />
          <path d="M10 21l2-5 2 5" />
        </svg>
      );
    case 'daydream':
      return (
        <svg {...shared}>
          <path d="M13 4.5a3 3 0 0 1 5.6 1.2 2.2 2.2 0 0 1 .4 4.3h-6a2.3 2.3 0 0 1 0-4.6z" />
          <circle cx="11.5" cy="12" r="0.9" />
          <circle cx="8.5" cy="14" r="2.3" />
          <path d="M5.5 21c.8-2.4 2-3.5 3-3.5s2.2 1.1 3 3.5" />
        </svg>
      );
    case 'humMusic':
      return (
        <svg {...shared}>
          <circle cx="8.5" cy="8" r="2.3" />
          <path d="M8.5 10.5v5.5" />
          <path d="M6 13.5c1.5-1 3.5-1 5 0" />
          <path d="M6.8 20.5l1.7-4.5 1.7 4.5" />
          <path d="M15.5 13V5.5l4.5-1v7.5" />
          <circle cx="14.2" cy="13.5" r="1.4" />
          <circle cx="18.7" cy="12.5" r="1.4" />
        </svg>
      );
    case 'inspectBoard':
      return (
        <svg {...shared}>
          <circle cx="9" cy="7.5" r="2.4" />
          <path d="M8.5 10l1.5 6" />
          <path d="M9.5 12l4-1" />
          <path d="M7.5 20.5l2.5-4.5 2 4.5" />
          <circle cx="16.5" cy="10.5" r="2.7" />
          <path d="M18.5 12.5l2 2" />
        </svg>
      );
    case 'shyFidget':
      return (
        <svg {...shared}>
          <circle cx="12" cy="7.5" r="2.6" />
          <path d="M12 10.5v5.5" />
          <path d="M9.2 13.5c1.2-1 2.1-1.2 2.8-.2.7-1 1.6-.8 2.8.2" />
          <path d="M10.5 20.5l1.5-4.5 1.5 4.5" />
          <path d="M6.2 7.2l-.7 1.3" />
          <path d="M17.8 7.2l.7 1.3" />
        </svg>
      );
    case 'dozeOff':
      return (
        <svg {...shared}>
          <circle cx="9.5" cy="12" r="2.6" />
          <path d="M6.2 20c.8-2.8 2-4.2 3.3-4.2s2.5 1.4 3.3 4.2" />
          <path d="M14.5 4.5h4l-4 4h4" />
          <path d="M15.5 11.5h3l-3 3h3" />
        </svg>
      );
    case 'smugNod':
      return (
        <svg {...shared}>
          <circle cx="11.5" cy="6.8" r="2.5" />
          <path d="M11.5 9.5v6.5" />
          <path d="M8.5 12.5h6" />
          <path d="M9.5 20.5l2-4.5 2 4.5" />
          <path d="M17.5 5l1 2 2 1-2 1-1 2-1-2-2-1 2-1z" />
        </svg>
      );
    case 'sipDrink':
      return (
        <svg {...shared}>
          <path d="M7.5 4.5h9l-1 5.5a3.5 3.5 0 0 1-7 0z" />
          <path d="M8.3 8h7.4" />
          <path d="M12 13.5V20" />
          <path d="M9 20h6" />
        </svg>
      );
    case 'tipsySway':
      return (
        <svg {...shared}>
          <circle cx="13.5" cy="6.2" r="2.4" />
          <path d="M13 8.8l-2 6.8" />
          <path d="M8 11.5l7.5.5" />
          <path d="M8.8 20.5l2.2-4.9 2.8 4.4" />
          <path d="M5 6.5c1-.8 2-.8 3 0" />
          <path d="M17.5 14c1-.8 2-.8 3 0" />
        </svg>
      );
    case 'drunkStagger':
      return (
        <svg {...shared}>
          <path d="M12 6.5c0-1.1.9-2 2-2s2 .9 2 2c0 1.4-1.3 2.5-2.8 2.5-1.8 0-3.2-1.4-3.2-3.2 0-1.5 1.1-2.8 2.6-3.1" />
          <circle cx="11" cy="12" r="2.2" />
          <path d="M11 14.3l-1.5 4.2" />
          <path d="M7.5 15.8l6.8-.8" />
          <path d="M7.5 21l2-2.5 3.2 2.5" />
        </svg>
      );
    case 'skullCoin':
      return (
        <svg {...shared}>
          <circle cx="12" cy="8.5" r="4.2" />
          <circle cx="10.6" cy="8" r="0.6" fill="currentColor" />
          <circle cx="13.4" cy="8" r="0.6" fill="currentColor" />
          <path d="M11 10.6h2" />
          <path d="M7.5 18.5c1.5-2 3-2.8 4.5-2.8s3 .8 4.5 2.8" />
          <path d="M12 13v2.5" />
        </svg>
      );
    case 'waveHello':
      return (
        <svg {...shared}>
          <circle cx="11" cy="7" r="2.4" />
          <path d="M11 9.5v6.5" />
          <path d="M11 11.5l5.5-4.5" />
          <path d="M11 12l-3.5 2.8" />
          <path d="M9 20.5l2-4.5 2 4.5" />
          <path d="M17.5 4.8c1 .7 1.4 1.8 1.2 3" />
        </svg>
      );
    case 'joyHop':
      return (
        <svg {...shared}>
          <circle cx="12" cy="5.5" r="2.3" />
          <path d="M12 8v5.5" />
          <path d="M6.8 6.8L12 10l5.2-3.2" />
          <path d="M9 17.5l3-4 3 4" />
          <path d="M8 20.5c1.3.7 2.7 1 4 1s2.7-.3 4-1" />
        </svg>
      );
    case 'sadPout':
      return (
        <svg {...shared}>
          <circle cx="12" cy="8" r="2.6" />
          <path d="M12 10.8v5.2" />
          <path d="M9.5 14.5l2.5-1.3 2.5 1.3" />
          <path d="M10.2 20.5l1.8-4.5 1.8 4.5" />
          <path d="M17.2 7.5c.8 1.3 1.2 2.2 1.2 2.8a1.2 1.2 0 0 1-2.4 0c0-.6.4-1.5 1.2-2.8z" />
        </svg>
      );
    case 'usagiYaha':
      return (
        <svg {...shared}>
          <path d="M9.5 9.2L8.2 4.2a1 1 0 0 1 1.9-.5L11.2 8.5" />
          <path d="M14.5 9.2l1.3-5a1 1 0 0 0-1.9-.5L12.8 8.5" />
          <ellipse cx="12" cy="14.2" rx="5.4" ry="5" />
          <path d="M6.6 13L4.2 11" />
          <path d="M17.4 13l2.4-2" />
          <path d="M10 13.5h.01M14 13.5h.01" />
          <path d="M10.8 15.6c.6.6 1.8.6 2.4 0" />
        </svg>
      );
    case 'usagiSquish':
      return (
        <svg {...shared}>
          <path d="M9.5 11.5L7.5 8.5" />
          <path d="M14.5 11.5l2-3" />
          <path d="M4.5 17.5c0-3.5 3.4-6 7.5-6s7.5 2.5 7.5 6c0 1.4-1.4 2-3.5 2H8c-2.1 0-3.5-.6-3.5-2z" />
          <path d="M9.2 15.8h1.5M13.3 15.8h1.5" />
        </svg>
      );
    case 'angry':
      return (
        <svg {...shared}>
          <circle cx="12" cy="12" r="7.5" />
          <path d="M8.5 9.5l2.5 1.5" />
          <path d="M15.5 9.5l-2.5 1.5" />
          <path d="M9.2 15.8c1-1.2 4.6-1.2 5.6 0" />
          <path d="M18 4.2l1.5 1.5M19.5 4.2L18 5.7" />
        </svg>
      );
    case 'owlFlop':
      return (
        <svg {...shared}>
          <ellipse cx="12" cy="14.5" rx="7" ry="4.8" />
          <circle cx="9.8" cy="14" r="1.4" />
          <circle cx="14.2" cy="14" r="1.4" />
          <path d="M6.5 10.5l-1.5-2.2M17.5 10.5l1.5-2.2" />
          <path d="M8 6.5h.01M11 6.5h.01M14 6.5h.01" />
        </svg>
      );
    case 'owlStare':
      return (
        <svg {...shared}>
          <path d="M5.5 9.5L7 5l3 2.5h4L17 5l1.5 4.5a6.8 6.8 0 0 1-13 0z" />
          <circle cx="9.2" cy="12.5" r="2.1" />
          <circle cx="14.8" cy="12.5" r="2.1" />
          <circle cx="9.2" cy="12.5" r="0.5" fill="currentColor" />
          <circle cx="14.8" cy="12.5" r="0.5" fill="currentColor" />
        </svg>
      );
    case 'owlPaperBag':
      return (
        <svg {...shared}>
          <path d="M7 5h10l1 9-2-1.5L14 14l-2-1.5L10 14l-2-1.5L6 14z" />
          <path d="M9.5 8.5h5" />
          <path d="M6.5 19.5c1.5-2.2 3.2-3 5.5-3s4 .8 5.5 3" />
        </svg>
      );
    case 'owlFoodBowl':
      return (
        <svg {...shared}>
          <path d="M5.5 14h13l1.5 5H4z" />
          <path d="M8.5 11.5c.8-2.8 2-4 3.5-4s2.7 1.2 3.5 4" />
          <circle cx="10.2" cy="10.2" r="0.8" />
          <circle cx="13.8" cy="10.2" r="0.8" />
        </svg>
      );
    case 'owlBellyUp':
      return (
        <svg {...shared}>
          <ellipse cx="12" cy="12" rx="6.5" ry="5.5" />
          <circle cx="9.8" cy="14.2" r="1.3" />
          <circle cx="14.2" cy="14.2" r="1.3" />
          <path d="M6.5 8.5L5 6.5M17.5 8.5L19 6.5" />
          <path d="M6.5 16L5 18M17.5 16L19 18" />
        </svg>
      );
    case 'owlLoveHeart':
      return (
        <svg {...shared}>
          <path d="M12 10.5s-3.5-2.2-3.5-4.3a2 2 0 0 1 3.5-1.3 2 2 0 0 1 3.5 1.3c0 2.1-3.5 4.3-3.5 4.3z" />
          <path d="M5.5 19.5c1-4 3.2-6 6.5-6s5.5 2 6.5 6" />
          <circle cx="9.5" cy="16.5" r="1.2" />
          <circle cx="14.5" cy="16.5" r="1.2" />
        </svg>
      );
    case 'owlCryFlood':
      return (
        <svg {...shared}>
          <circle cx="9" cy="8.5" r="1.8" />
          <circle cx="15" cy="8.5" r="1.8" />
          <path d="M8.5 10.5l-1.5 7.5M10 10.5l-.5 7.5" />
          <path d="M14 10.5l.5 7.5M15.5 10.5l1.5 7.5" />
          <path d="M3.5 19.5c2-1.2 4-1.2 6 0s4 1.2 6 0 3.5-1.2 5 0" />
        </svg>
      );
    case 'v1Robot':
    case 'larvaWiggle':
      return (
        <svg {...shared}>
          <rect x="7.5" y="4.5" width="9" height="6.5" rx="1.2" />
          <circle cx="12" cy="7.8" r="1.8" />
          <path d="M9 11v6.5h6V11" />
          <path d="M7.5 12.5H4.5v2h3M16.5 12.5h3v2h-3" />
          <path d="M10 17.5V21M14 17.5V21" />
        </svg>
      );
    case 'v1Cry':
      return (
        <svg {...shared}>
          <rect x="7.5" y="4.5" width="9" height="6.5" rx="1.2" />
          <circle cx="12" cy="7.8" r="1.8" />
          <path d="M10.4 9.5l-1.8 8.5M13.6 9.5l1.8 8.5" />
          <path d="M5 19.5c2.2-1 4.2-1 7 0s4.8 1 7 0" />
        </svg>
      );
    case 'larvaGasp':
      return (
        <svg {...shared}>
          <rect x="7.5" y="5" width="9" height="7" rx="1.5" />
          <circle cx="12" cy="8.5" r="2" />
          <path d="M6 19.5c0-3.5 2.5-6 6-6s6 2.5 6 6" />
          <path d="M4 6.5L5.8 8M20 6.5L18.2 8" />
        </svg>
      );
    case 'herstamBow':
      return (
        <svg {...shared}>
          <path d="M6 19.5c0-5 2.5-10 6-10s6 5 6 10" />
          <path d="M13 6.5l3-1.8 1 2.8-3 1.2z" />
          <path d="M10.5 14.5c.4 1.6 2.6 1.6 3 0" />
          <circle cx="9.8" cy="12" r="0.6" fill="currentColor" />
          <circle cx="14.2" cy="12" r="0.6" fill="currentColor" />
        </svg>
      );
    case 'herstamSaiyan':
      return (
        <svg {...shared}>
          <path d="M5 13l2-6 3 3 2-5.5 2 5.5 3-3 2 6" />
          <path d="M6 19.5c0-3.5 2.5-6 6-6s6 2.5 6 6" />
          <path d="M10 17.5a2 2 0 0 1 4 0" />
        </svg>
      );
    case 'herstamFairy':
      return (
        <svg {...shared}>
          <path d="M7 16c0-4 2-7.5 5-7.5s5 3.5 5 7.5" />
          <path d="M5 17.5c2 1.5 12 1.5 14 0" />
          <path d="M18 11l2.5-4.5" />
          <path d="M20.5 4.5l.6 1.3 1.4.4-1.2.8.1 1.4-1.2-.8-1.2.8.1-1.4-1.2-.8 1.4-.4z" />
        </svg>
      );
    case 'herstamNerd':
      return (
        <svg {...shared}>
          <rect x="6.5" y="9" width="4.5" height="3.8" rx="0.8" />
          <rect x="13" y="9" width="4.5" height="3.8" rx="0.8" />
          <path d="M11 10.8h2" />
          <path d="M6 19.5c0-3.5 2.5-6 6-6s6 2.5 6 6" />
          <path d="M11 16h2v1.6h-2z" />
        </svg>
      );
    case 'herstamSip':
      return (
        <svg {...shared}>
          <path d="M12 9V5.5l3-1.5" />
          <path d="M7.5 10.5c1.5-1.2 7.5-1.2 9 0" />
          <path d="M6 19.5c0-4.5 2.5-8.5 6-8.5s6 4 6 8.5" />
          <path d="M10 15.5c.8 1.3 3.2 1.3 4 0" />
        </svg>
      );
    case 'rukiaSeductive':
      return (
        <svg {...shared}>
          <circle cx="13" cy="6.8" r="2.5" />
          <path d="M12.5 9.5c-2 .8-3.5 2.8-3.5 5.2h6.5" />
          <path d="M6 18.5c2-1.8 5.2-2.2 9.5-1.4 1.5.3 2.5.9 3 1.6" />
          <path d="M18.2 7.2c.6-.8 1.8-.6 1.8.4 0 1-1.8 2-1.8 2s-1.8-1-1.8-2c0-1 1.2-1.2 1.8-.4z" />
        </svg>
      );
    case 'rukiaIceDance':
      return (
        <svg {...shared}>
          <path d="M12 3.5v17M4.5 7.8l15 8.4M19.5 7.8l-15 8.4" />
          <path d="M10 5.5l2 1.8 2-1.8M10 18.5l2-1.8 2 1.8" />
        </svg>
      );
    case 'rukiaChappy':
      return (
        <svg {...shared}>
          <path d="M9.5 10.5L8.5 4.8a1.1 1.1 0 0 1 2.1-.3l1 5.6" />
          <path d="M14.5 10.5l1-5.7a1.1 1.1 0 0 0-2.1-.3l-1 5.6" />
          <circle cx="12" cy="14.8" r="4.6" />
          <circle cx="10.4" cy="14" r="0.6" fill="currentColor" />
          <circle cx="13.6" cy="14" r="0.6" fill="currentColor" />
          <path d="M11 16.2h2" />
        </svg>
      );
    case 'tieuDatIris':
      return (
        <svg {...shared}>
          <path d="M12 4.5c2.2 2.2 2.2 5.2 0 7.5-2.2-2.3-2.2-5.3 0-7.5z" />
          <path d="M12 12c-3-1.5-6-.5-6.5 2 2.3 1.2 4.8.4 6.5-2z" />
          <path d="M12 12c3-1.5 6-.5 6.5 2-2.3 1.2-4.8.4-6.5-2z" />
          <path d="M12 12v8.5" />
        </svg>
      );
    case 'tieuDatSmirk':
      return (
        <svg {...shared}>
          <circle cx="12" cy="7.5" r="3" />
          <path d="M10.5 8.2c.8.7 2 .6 2.8-.2" />
          <path d="M7.5 19.5c1-4 2.5-5.8 4.5-5.8s3.5 1.8 4.5 5.8" />
          <path d="M18 5.2l.8 1.5 1.5.8-1.5.8-.8 1.5-.8-1.5-1.5-.8 1.5-.8z" />
        </svg>
      );
    case 'tieuDatJacket':
      return (
        <svg {...shared}>
          <path d="M8 5.5l4 3.5 4-3.5" />
          <path d="M7 6.5L5 12l2.5 1V20h9v-7l2.5-1-2-5.5" />
          <path d="M12 9v11" />
        </svg>
      );
    case 'mainNuTwirl':
      return (
        <svg {...shared}>
          <circle cx="12" cy="5.5" r="2.2" />
          <path d="M12 8l-5 8.5h10L12 8z" />
          <path d="M5.5 18.8c2 1.2 11 1.2 13 0" />
          <path d="M18.5 7l.7 1.4 1.4.7-1.4.7-.7 1.4-.7-1.4-1.4-.7 1.4-.7z" />
        </svg>
      );
    case 'mainNuBloom':
      return (
        <svg {...shared}>
          <circle cx="12" cy="12" r="2.3" />
          <path d="M12 4.5a2.3 2.3 0 0 1 2 3.5M12 19.5a2.3 2.3 0 0 1-2-3.5" />
          <path d="M4.5 12a2.3 2.3 0 0 1 3.5-2M19.5 12a2.3 2.3 0 0 1-3.5 2" />
          <path d="M6.8 6.8a2.2 2.2 0 0 1 3.1 0M17.2 17.2a2.2 2.2 0 0 1-3.1 0" />
          <path d="M17.2 6.8a2.2 2.2 0 0 1 0 3.1M6.8 17.2a2.2 2.2 0 0 1 0-3.1" />
        </svg>
      );
    case 'mainNuHeart':
      return (
        <svg {...shared}>
          <path d="M12 18.8s-6.5-4.1-6.5-8.5a3.7 3.7 0 0 1 6.5-2.4 3.7 3.7 0 0 1 6.5 2.4c0 4.4-6.5 8.5-6.5 8.5z" />
          <path d="M17.5 4.5l.6 1.2 1.2.6-1.2.6-.6 1.2-.6-1.2-1.2-.6 1.2-.6z" />
        </svg>
      );
    case 'mikuHeart':
      return (
        <svg {...shared}>
          <path d="M9 8.5L7.8 3.8a1.1 1.1 0 0 1 2.1-.4L11 8" />
          <path d="M15 8.5l1.2-4.7a1.1 1.1 0 0 0-2.1-.4L13 8" />
          <path d="M12 19.5s-5.8-3.7-5.8-7.6a3.3 3.3 0 0 1 5.8-2.1 3.3 3.3 0 0 1 5.8 2.1c0 3.9-5.8 7.6-5.8 7.6z" />
        </svg>
      );
    case 'mikuDonut':
      return (
        <svg {...shared}>
          <circle cx="12" cy="12" r="7.5" />
          <circle cx="12" cy="12" r="2.7" />
          <path d="M7.5 9.2c1.2.9 2.5-.6 3.8.3M14.2 8.2c.9.9 2 .4 2.7 1.3" />
        </svg>
      );
    case 'mikuExcited':
      return (
        <svg {...shared}>
          <path d="M5.5 9.5L9.5 11.5L5.5 13.5" />
          <path d="M18.5 9.5L14.5 11.5L18.5 13.5" />
          <path d="M9.5 15.5c.8 2 4.2 2 5 0h-5z" />
        </svg>
      );
    case 'mikuTease':
      return (
        <svg {...shared}>
          <circle cx="9" cy="10.5" r="1.4" fill="currentColor" />
          <path d="M14 10.5c1-.9 2.4-.9 3.4 0" />
          <path d="M8.8 14.5c1 1.3 2.2 1.3 3.2.2 1 1.1 2.2 1.1 3.2-.2" />
          <path d="M12.3 15.6c.2 1.5 1.7 1.5 1.8 0" />
        </svg>
      );
    default:
      return (
        <svg {...shared}>
          <circle cx="12" cy="7" r="2.5" />
          <path d="M12 9.5v6.5" />
          <path d="M9 12.5h6" />
          <path d="M10 20.5l2-4.5 2 4.5" />
        </svg>
      );
  }
};

// Reuse the actor's cutout cache so sheet crops and transparent sprites match the board.
function PosePreview({ src, kind }: { src?: string; kind: IdleAnimationKind }) {
  const [preview, setPreview] = useState(() => src && getCachedTransparentSpriteUrl(src));
  useEffect(() => {
    if (!src) return;
    let active = true;
    getTransparentSpriteUrl(src).then(url => { if (active) setPreview(url); });
    return () => { active = false; };
  }, [src]);
  if (kind === 'calmBreathe') return <Shuffle className="h-5 w-5" aria-hidden="true" />;
  return preview
    ? <img src={preview} alt="" draggable={false} className="h-10 w-10 object-contain" />
    : <PoseGlyphIcon kind={kind} className="h-5 w-5" />;
}

/**
 * Minimalist Lucide-style 6-Pointed Star (Hexagram) SVG icon for Summon / Teleport.
 */
const HexagramMagicIcon: React.FC<{ className?: string }> = ({ className = 'h-4 w-4' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <polygon points="12,3 19.8,16.5 4.2,16.5" />
    <polygon points="12,21 4.2,7.5 19.8,7.5" />
  </svg>
);

interface BottomControlDockProps {
  isPrivateRoom: boolean;
  isMicOn: boolean;
  localAudioLevel: number;
  micError: string | null;
  onToggleMic: () => void;
  onClearMicError: () => void;
  roomUsers: ChibiUser[];
  selfId: string;
  onCastSummonTarget: (targetUserId: string) => void;
  onCastTeleportTo: (targetUserId: string) => void;
  summonCooldownUntil: number;
  teleportCooldownUntil: number;
  isCastingSummon?: boolean;
  pendingSummon?: SummonRequestPayload | null;
  onAcceptSummon?: () => void;
  onDeclineSummon?: () => void;
  onOpenAvatarModal: () => void;
  selfAvatarId: string;
  idleVariant: IdleAnimationKind;
  onSelectIdle: (variant: IdleAnimationKind) => void;
  onCycleIdle: () => void;
  camera: CameraState;
  isCameraFollowSelf: boolean;
  onToggleCameraFollowSelf: () => void;
  onAdjustCamera: (patch: Partial<CameraState>) => void;
  onSendReaction: (reactionId: string, label: string) => void;
  spamCooldownSeconds?: number;
}

export function getReactionIcon(reactionId: string, className = 'h-4 w-4') {
  switch (reactionId) {
    case 'heart':
      return <Heart className={className} />;
    case 'idea':
      return <Lightbulb className={className} />;
    case 'question':
      return <HelpCircle className={className} />;
    case 'spark':
      return <Flame className={className} />;
    case 'angry':
      return <Angry className={className} />;
    default:
      return <Hand className={className} />;
  }
}

const DockTooltip: React.FC<{ label: string }> = ({ label }) => (
  <span
    role="tooltip"
    className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity duration-150 absolute -top-9 left-1/2 -translate-x-1/2 z-50 bg-[#111827] text-white text-[10.5px] font-medium px-2 py-1 whitespace-nowrap shadow-lg"
  >
    {label}
  </span>
);

export const BottomControlDock: React.FC<BottomControlDockProps> = ({
  isPrivateRoom,
  isMicOn,
  localAudioLevel,
  micError,
  onToggleMic,
  onClearMicError,
  roomUsers,
  selfId,
  onCastSummonTarget,
  onCastTeleportTo,
  summonCooldownUntil,
  teleportCooldownUntil,
  isCastingSummon = false,
  pendingSummon = null,
  onAcceptSummon,
  onDeclineSummon,
  onOpenAvatarModal,
  selfAvatarId,
  idleVariant,
  onSelectIdle,
  onCycleIdle,
  camera,
  isCameraFollowSelf,
  onToggleCameraFollowSelf,
  onAdjustCamera,
  onSendReaction,
  spamCooldownSeconds = 0,
}) => {
  const { t, isEn } = useLanguage();
  const [showIdleMenu, setShowIdleMenu] = useState(false);
  const [showMagicMenu, setShowMagicMenu] = useState(false);
  const [mobileDockExpanded, setMobileDockExpanded] = useState(false);
  const [magicMode, setMagicMode] = useState<'none' | 'summon' | 'teleport'>('none');
  const [nowTs, setNowTs] = useState(() => Date.now());
  const magicAnchorRef = useRef<HTMLDivElement | null>(null);

  const zoomPercent = Math.round(camera.zoom * 100);
  const [zoomText, setZoomText] = useState(`${zoomPercent}%`);
  const [isEditingZoom, setIsEditingZoom] = useState(false);

  // Live 1s countdown ticker whenever either cooldown is active
  const hasActiveCooldown = summonCooldownUntil > nowTs || teleportCooldownUntil > nowTs;
  useEffect(() => {
    if (!hasActiveCooldown && !showMagicMenu) return;
    const id = window.setInterval(() => setNowTs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [hasActiveCooldown, showMagicMenu]);

  useEffect(() => {
    setNowTs(Date.now());
  }, [summonCooldownUntil, teleportCooldownUntil]);

  // Close Magic Menu on outside click
  useEffect(() => {
    if (!showMagicMenu) return;
    const handleOutside = (e: MouseEvent) => {
      if (magicAnchorRef.current && !magicAnchorRef.current.contains(e.target as Node)) {
        setShowMagicMenu(false);
        setMagicMode('none');
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [showMagicMenu]);

  useEffect(() => {
    if (!isEditingZoom) {
      setZoomText(`${zoomPercent}%`);
    }
  }, [isEditingZoom, zoomPercent]);

  const commitZoomInput = (raw: string) => {
    const parsed = parseFloat(raw.replace(/[^0-9.]/g, ''));
    if (!Number.isNaN(parsed) && Number.isFinite(parsed)) {
      const clampedZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, parsed / 100));
      onAdjustCamera({ zoom: clampedZoom });
      setZoomText(`${Math.round(clampedZoom * 100)}%`);
    } else {
      setZoomText(`${zoomPercent}%`);
    }
    setIsEditingZoom(false);
  };

  const summonSecLeft = Math.max(0, Math.ceil((summonCooldownUntil - nowTs) / 1000));
  const teleportSecLeft = Math.max(0, Math.ceil((teleportCooldownUntil - nowTs) / 1000));
  const otherParticipants = roomUsers.filter((u) => u.id !== selfId);

  const poseLabelFor = (kind: IdleAnimationKind) => {
    if (selfAvatarId === 'shizuku') {
      if (kind === 'inspectBoard') return t('Chỉnh kính', 'Adjust glasses');
      if (kind === 'scratchHead') return t('Thắc mắc', 'Wonder');
      if (kind === 'angry') return t('Hứ!', 'Hmph!');
    }
    if (selfAvatarId === 'usagi_lady' && kind === 'usagiYaha') return t('Chó bóng bay', 'Balloon pup');
    if (kind === 'calmBreathe') return t('Tự động', 'Auto');
    return isEn ? EN_IDLE_LABELS[kind] : getIdleMeta(kind).shortLabel;
  };
  const idleLabel = poseLabelFor(idleVariant);
  const activeChar = getChibiById(selfAvatarId);
  const availableIdles = getIdleVariantsForCharacter(selfAvatarId);

  const minZoomPct = Math.round(MIN_ZOOM * 100);
  const maxZoomPct = Math.round(MAX_ZOOM * 100);

  return (
    <div className="fixed bottom-3 inset-x-0 z-30 flex flex-col items-center pointer-events-none px-3">
      {/* Mic Notice Toast (Private Room Only) */}
      {isPrivateRoom && micError && (
        <div
          role="alert"
          className="mb-2 pointer-events-auto flex items-center gap-3 bg-[#111827] text-white px-4 py-2 text-xs shadow-lg border border-slate-700"
        >
          <span>{micError}</span>
          <button
            type="button"
            onClick={onClearMicError}
            className="text-[#FACC15] font-semibold hover:underline"
          >
            {t('Đã hiểu', 'Got it')}
          </button>
        </div>
      )}

      {/* Compact Icon-Only Anime Pose Picker */}
      {showIdleMenu && (
        <div
          role="region"
          data-testid="pose-picker-menu"
          aria-label={t('Chọn trạng thái', 'Select pose')}
          className="mb-2 pointer-events-auto bg-white border border-slate-300 shadow-[2px_2px_0_#2563EB] p-2.5"
        >
          <div className="flex items-center justify-between gap-3 mb-2 px-0.5">
            <span className="font-display text-xs font-bold text-[#111827]">
              {activeChar.name}
            </span>
            <button
              type="button"
              data-testid="pose-cycle-btn"
              onClick={onCycleIdle}
              aria-label={t('Chuyển dáng tiếp', 'Next Pose')}
              title={t('Chuyển dáng tiếp', 'Next Pose')}
              className="group relative h-6 w-6 flex items-center justify-center bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <DockTooltip label={t('Chuyển dáng tiếp', 'Next Pose')} />
            </button>
          </div>

          <div className="grid grid-cols-5 gap-1.5">
            {availableIdles.map((variant) => {
              const isActive = idleVariant === variant.id;
              const poseLabel = poseLabelFor(variant.id);
              const preview = activeChar.poseThumbnails?.[variant.id] ?? activeChar.poseSprites?.[variant.id];
              return (
                <button
                  key={variant.id}
                  type="button"
                  data-testid={`pose-icon-btn-${variant.id}`}
                  onClick={() => onSelectIdle(variant.id)}
                  aria-label={poseLabel}
                  aria-pressed={isActive}
                  title={poseLabel}
                  className={`group relative h-11 w-11 border transition-colors flex items-center justify-center ${
                    isActive
                      ? 'bg-blue-50 text-blue-700 border-[#2563EB] ring-1 ring-inset ring-[#2563EB]'
                      : 'bg-slate-50/70 text-slate-700 border-slate-200 hover:bg-slate-100 hover:text-[#111827]'
                  }`}
                >
                  <PosePreview key={preview ?? variant.id} kind={variant.id} src={preview} />
                  <DockTooltip label={poseLabel} />
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Main Tactical Control Bar */}
      <div className="pointer-events-auto max-w-[calc(100vw-16px)] bg-white/95 backdrop-blur-xs border border-slate-200 shadow-xl px-2 py-1.5 flex flex-wrap md:flex-nowrap items-center justify-center gap-1.5">
        {/* Voice Mic Icon Button — Active ONLY in Private Rooms */}
        {isPrivateRoom && (
          <>
            <button
              type="button"
              data-testid="private-mic-btn"
              onClick={onToggleMic}
              aria-pressed={isMicOn}
              aria-label={isMicOn ? t('Tắt Micro', 'Mute Mic') : t('Bật Micro', 'Unmute Mic')}
              title={isMicOn ? t('Tắt Micro', 'Mute Mic') : t('Bật Micro', 'Unmute Mic')}
              className={`group relative h-9 w-9 flex items-center justify-center transition-colors shrink-0 ${
                isMicOn
                  ? 'bg-[#2563EB] text-white hover:bg-blue-700'
                  : 'bg-[#111827] text-white hover:bg-slate-800'
              }`}
            >
              {isMicOn ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4 text-slate-300" />}
              {isMicOn && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-1 right-1 h-1.5 w-1.5 rounded-full bg-[#FACC15]"
                  style={{
                    transform: `scale(${Math.max(0.7, Math.min(1.5, 0.8 + localAudioLevel * 1.4))})`,
                  }}
                />
              )}
              <DockTooltip label={isMicOn ? t('Tắt Micro', 'Mute Mic') : t('Bật Micro', 'Unmute Mic')} />
            </button>
            <div className="h-5 w-px bg-slate-200 shrink-0" />
          </>
        )}

        {/* Character Selector Button */}
        <button
          type="button"
          data-testid="dock-character-btn"
          onClick={onOpenAvatarModal}
          aria-label={t('Chọn nhân vật', 'Choose Character')}
          title={t('Chọn nhân vật', 'Choose Character')}
          className="group relative h-9 w-9 flex items-center justify-center text-[#2563EB] bg-slate-100 hover:bg-slate-200 transition-colors shrink-0"
        >
          <Users className="h-4 w-4" />
          <DockTooltip label={t('Chọn nhân vật', 'Choose Character')} />
        </button>

        {/* Character State / Idle Button */}
        <button
          type="button"
          data-testid="dock-idle-btn"
          onClick={() => {
            setShowIdleMenu((v) => !v);
            setShowMagicMenu(false);
          }}
          aria-expanded={showIdleMenu}
          aria-label={t(`Trạng thái nhân vật (${idleLabel})`, `Character State (${idleLabel})`)}
          title={t(`Trạng thái: ${idleLabel}`, `State: ${idleLabel}`)}
          className={`group relative h-9 w-9 flex items-center justify-center border transition-colors shrink-0 ${
            showIdleMenu
              ? 'bg-[#111827] text-[#FACC15] border-[#111827]'
              : 'text-slate-700 bg-slate-50 border-slate-200 hover:bg-slate-100'
          }`}
        >
          <Activity
            className="h-4 w-4 shrink-0"
            style={{ color: showIdleMenu ? '#FACC15' : activeChar.accentColor }}
          />
          <DockTooltip label={t(`Trạng thái: ${idleLabel}`, `State: ${idleLabel}`)} />
        </button>

        {/* 6-Pointed Star Magic Circle Summon & Teleport Anchor (Replaces "Đi theo") */}
        <div ref={magicAnchorRef} className="relative shrink-0">
          {/* Blinking Targeted Summon Prompt positioned DIRECTLY ABOVE the Summon button */}
          {pendingSummon && (
            <div
              role="alertdialog"
              data-testid="summon-consent-banner"
              aria-label={t('Thông báo triệu hồi', 'Summon notification')}
              className="animate-summon-alert-blink absolute bottom-full left-1/2 -translate-x-1/2 mb-3 z-50 w-max max-w-[300px] sm:max-w-sm bg-white border-2 border-[#2563EB] shadow-2xl px-3.5 py-2.5 text-xs text-[#111827]"
            >
              <div className="flex flex-col items-center gap-2 text-center">
                <span className="font-semibold leading-snug">
                  {isEn ? (
                    <>
                      You are summoned by{' '}
                      <strong className="font-bold text-[#2563EB]">{pendingSummon.summonerName}</strong>.
                    </>
                  ) : (
                    <>
                      Bạn được triệu hồi bởi{' '}
                      <strong className="font-bold text-[#2563EB]">{pendingSummon.summonerName}</strong>.
                    </>
                  )}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-testid="summon-yes-btn"
                    onClick={onAcceptSummon}
                    className="h-7 px-3.5 font-bold bg-[#2563EB] text-white hover:bg-blue-700 transition-colors"
                  >
                    {t('Có', 'Yes')}
                  </button>
                  <button
                    type="button"
                    data-testid="summon-no-btn"
                    onClick={onDeclineSummon}
                    className="h-7 px-3.5 font-bold bg-slate-100 text-[#111827] border border-slate-300 hover:bg-slate-200 transition-colors"
                  >
                    {t('Không', 'No')}
                  </button>
                </div>
              </div>
              <span
                aria-hidden="true"
                className="absolute left-1/2 -bottom-1.5 -translate-x-1/2 h-2.5 w-2.5 rotate-45 bg-white border-r-2 border-b-2 border-[#2563EB]"
              />
            </div>
          )}

          {/* Summon / Teleport Spell Selector + Room Participant List Popover */}
          {showMagicMenu && (
            <div
              role="dialog"
              data-testid="summon-magic-menu"
              aria-label={t('Vòng tròn phép thuật Triệu hồi & Dịch chuyển', 'Summon & Teleport Magic Circle')}
              className="absolute bottom-full left-1/2 -translate-x-1/2 mb-3 z-40 w-68 bg-white border border-slate-200 shadow-2xl p-3 text-[#111827]"
            >
              <div className="flex items-center justify-between mb-2">
                <span className="font-display text-xs font-bold flex items-center gap-1.5">
                  <HexagramMagicIcon className="h-4 w-4 text-[#2563EB]" />
                  <span>{t('Vòng tròn phép thuật', 'Magic Circle')}</span>
                </span>
                <span className="font-mono-tech text-[9.5px] text-slate-400 uppercase">
                  {otherParticipants.length} {t('người', 'online')}
                </span>
              </div>

              {/* 2 Primary Actions: Triệu hồi (30s CD) & Dịch chuyển (10s CD) */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  data-testid="magic-mode-summon"
                  disabled={summonSecLeft > 0}
                  onClick={() => setMagicMode('summon')}
                  aria-pressed={magicMode === 'summon'}
                  className={`py-2 px-2 border text-[11px] font-bold flex flex-col items-center justify-center gap-0.5 transition-colors disabled:opacity-50 ${
                    magicMode === 'summon'
                      ? 'bg-[#2563EB] text-white border-[#2563EB]'
                      : 'bg-slate-50 text-[#111827] border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <span className="flex items-center gap-1">
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>{t('Triệu hồi', 'Summon')}</span>
                  </span>
                  <span
                    className={`font-mono-tech text-[9.5px] ${
                      magicMode === 'summon' ? 'text-blue-100' : 'text-slate-400'
                    }`}
                  >
                    {summonSecLeft > 0 ? `${summonSecLeft}s` : 'CD 30s'}
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="magic-mode-teleport"
                  disabled={teleportSecLeft > 0}
                  onClick={() => setMagicMode('teleport')}
                  aria-pressed={magicMode === 'teleport'}
                  className={`py-2 px-2 border text-[11px] font-bold flex flex-col items-center justify-center gap-0.5 transition-colors disabled:opacity-50 ${
                    magicMode === 'teleport'
                      ? 'bg-[#111827] text-[#FACC15] border-[#111827]'
                      : 'bg-slate-50 text-[#111827] border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <span className="flex items-center gap-1">
                    <Navigation className="h-3.5 w-3.5" />
                    <span>{t('Dịch chuyển', 'Teleport')}</span>
                  </span>
                  <span
                    className={`font-mono-tech text-[9.5px] ${
                      magicMode === 'teleport' ? 'text-yellow-200' : 'text-slate-400'
                    }`}
                  >
                    {teleportSecLeft > 0 ? `${teleportSecLeft}s` : 'CD 10s'}
                  </span>
                </button>
              </div>

              {/* Participant List shown right after clicking Triệu hồi or Dịch chuyển */}
              {magicMode !== 'none' && (
                <div className="mt-2.5 pt-2.5 border-t border-slate-100">
                  <div className="text-[10.5px] font-semibold text-slate-500 mb-1.5">
                    {magicMode === 'summon'
                      ? t('Chọn người để Triệu hồi tới chỗ bạn:', 'Select participant to Summon:')
                      : t('Chọn người để Dịch chuyển tới:', 'Select participant to Teleport to:')}
                  </div>

                  {otherParticipants.length === 0 ? (
                    <div className="py-3 px-2 bg-slate-50 border border-slate-200 text-center text-[11px] text-slate-500">
                      {t('Chưa có thành viên khác trong phòng.', 'No other participants in this room.')}
                    </div>
                  ) : (
                    <div
                      data-testid="magic-participant-list"
                      className="max-h-44 overflow-y-auto flex flex-col gap-1"
                    >
                      {otherParticipants.map((member) => {
                        const memberChar = getChibiById(member.avatarId);
                        return (
                          <button
                            key={member.id}
                            type="button"
                            data-testid={`magic-target-${member.id}`}
                            onClick={() => {
                              if (magicMode === 'summon') {
                                onCastSummonTarget(member.id);
                              } else {
                                onCastTeleportTo(member.id);
                              }
                              setShowMagicMenu(false);
                              setMagicMode('none');
                            }}
                            className="w-full px-2.5 py-1.5 border border-slate-200 bg-slate-50 hover:bg-[#2563EB] hover:text-white hover:border-[#2563EB] text-left text-xs font-semibold flex items-center justify-between gap-2 transition-colors group/row"
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <span
                                className="h-2.5 w-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: memberChar.accentColor }}
                              />
                              <span className="truncate">{member.name}</span>
                            </span>
                            <span className="font-mono-tech text-[9.5px] uppercase opacity-70 group-hover/row:opacity-100 shrink-0">
                              {magicMode === 'summon' ? t('Gọi', 'Summon') : t('Tới', 'Warp')}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              <span
                aria-hidden="true"
                className="absolute left-1/2 -bottom-1.5 -translate-x-1/2 h-2.5 w-2.5 rotate-45 bg-white border-r border-b border-slate-200"
              />
            </div>
          )}

          {/* Minimalist 6-Pointed Star Summon / Teleport Icon Button */}
          <button
            type="button"
            data-testid="summon-magic-btn"
            onClick={() => {
              setShowIdleMenu(false);
              setShowMagicMenu((v) => {
                if (v) setMagicMode('none');
                return !v;
              });
            }}
            aria-expanded={showMagicMenu}
            aria-label="Summon / Teleport"
            title="Summon / Teleport"
            className={`group relative h-9 w-9 flex items-center justify-center border transition-colors ${
              showMagicMenu || isCastingSummon
                ? 'bg-[#2563EB] text-white border-[#2563EB]'
                : pendingSummon
                ? 'bg-blue-50 text-[#2563EB] border-[#2563EB] animate-pulse'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100 hover:text-[#2563EB]'
            }`}
          >
            <HexagramMagicIcon className={`h-4 w-4 ${isCastingSummon ? 'animate-spin' : ''}`} />
            {(summonSecLeft > 0 || teleportSecLeft > 0) && !showMagicMenu && (
              <span
                data-testid="magic-cooldown-badge"
                className="absolute -top-1.5 -right-1.5 px-1 bg-[#2563EB] text-white font-mono-tech text-[8.5px] font-bold leading-tight border border-white"
              >
                {summonSecLeft > 0 ? summonSecLeft : teleportSecLeft}
              </span>
            )}
            <DockTooltip label="Summon / Teleport" />
          </button>
        </div>

        <div className="h-5 w-px bg-slate-200 shrink-0 hidden md:block" />

        {/* Mobile Expand Toggle for Zoom & Reactions */}
        <button
          type="button"
          data-testid="mobile-dock-expand-btn"
          onClick={() => setMobileDockExpanded((prev) => !prev)}
          aria-expanded={mobileDockExpanded}
          aria-label={
            mobileDockExpanded
              ? t('Thu gọn điều khiển', 'Collapse dock controls')
              : t('Mở rộng thu phóng & cảm xúc', 'Expand zoom & reactions')
          }
          title={
            mobileDockExpanded
              ? t('Thu gọn', 'Collapse')
              : t('Mở rộng thêm nút', 'More controls')
          }
          className={`md:hidden h-9 px-2 flex items-center gap-1 border text-[11px] font-semibold transition-colors shrink-0 ${
            mobileDockExpanded
              ? 'bg-[#111827] text-white border-[#111827]'
              : 'bg-slate-50 text-[#2563EB] border-slate-200 hover:bg-blue-50'
          }`}
        >
          {mobileDockExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
          <span>{mobileDockExpanded ? t('Gọn', 'Less') : t('Thêm', 'More')}</span>
        </button>

        {/* Fixed 2D Camera: Target Camera Follow Toggle + Zoom Control */}
        <div
          className={`${
            mobileDockExpanded ? 'flex' : 'hidden md:flex'
          } items-center gap-1.5 shrink-0`}
        >
          <button
            type="button"
            data-testid="camera-follow-target-btn"
            onClick={onToggleCameraFollowSelf}
            aria-pressed={isCameraFollowSelf}
            aria-label={
              isCameraFollowSelf
                ? t('Khóa camera theo nhân vật (Đang bật)', 'Camera follow character (ON)')
                : t('Camera tự do (Bấm để camera theo nhân vật)', 'Free camera (Click to follow character)')
            }
            title={
              isCameraFollowSelf
                ? t(
                    'Camera đang theo nhân vật ở trung tâm (Bấm để chuyển camera tự do)',
                    'Camera locked on character (Click for free camera)'
                  )
                : t(
                    'Camera tự do (Bấm để khóa camera theo nhân vật)',
                    'Free camera (Click to follow character)'
                  )
            }
            className={`group relative h-9 w-9 flex items-center justify-center border transition-colors shrink-0 ${
              isCameraFollowSelf
                ? 'bg-[#2563EB] text-white border-[#2563EB] hover:bg-blue-700'
                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100 hover:text-[#111827]'
            }`}
          >
            <Crosshair className="h-4 w-4" />
            <DockTooltip
              label={
                isCameraFollowSelf
                  ? t('Camera theo nhân vật: BẬT', 'Follow Camera: ON')
                  : t('Camera tự do: Bấm để theo nhân vật', 'Free Camera: Click to lock')
              }
            />
          </button>

          <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 px-1 h-9">
            <button
              type="button"
              onClick={() => onAdjustCamera({ zoom: Math.max(MIN_ZOOM, camera.zoom - 0.15) })}
              aria-label={t('Thu nhỏ bảng', 'Zoom out')}
              title={t('Thu nhỏ', 'Zoom out')}
              className="h-7 w-7 flex items-center justify-center font-mono-tech text-base font-semibold text-slate-700 hover:bg-slate-200/80 transition-colors"
            >
              −
            </button>
            <input
              type="range"
              data-testid="zoom-slider"
              aria-label={t('Kéo điều chỉnh mức thu phóng', 'Zoom level slider')}
              min={minZoomPct}
              max={maxZoomPct}
              step={1}
              value={zoomPercent}
              onChange={(e) => onAdjustCamera({ zoom: Number(e.target.value) / 100 })}
              className="w-16 sm:w-20 h-1 accent-[#2563EB] cursor-pointer"
            />
            <input
              type="text"
              data-testid="zoom-text-input"
              aria-label={t('Nhập phần trăm thu phóng', 'Zoom percentage input')}
              value={zoomText}
              onFocus={(e) => {
                setIsEditingZoom(true);
                setZoomText(String(zoomPercent));
                e.currentTarget.select();
              }}
              onChange={(e) => setZoomText(e.target.value)}
              onBlur={() => commitZoomInput(zoomText)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  commitZoomInput(zoomText);
                  e.currentTarget.blur();
                } else if (e.key === 'Escape') {
                  setIsEditingZoom(false);
                  setZoomText(`${zoomPercent}%`);
                  e.currentTarget.blur();
                }
              }}
              className="w-11 h-7 text-center font-numeric text-xs font-bold text-[#111827] bg-white border border-slate-200 focus:border-[#2563EB] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => onAdjustCamera({ zoom: Math.min(MAX_ZOOM, camera.zoom + 0.15) })}
              aria-label={t('Phóng to bảng', 'Zoom in')}
              title={t('Phóng to', 'Zoom in')}
              className="h-7 w-7 flex items-center justify-center font-mono-tech text-base font-semibold text-slate-700 hover:bg-slate-200/80 transition-colors"
            >
              +
            </button>
          </div>
        </div>

        <div className={`${mobileDockExpanded ? 'block' : 'hidden md:block'} h-5 w-px bg-slate-200 shrink-0`} />

        {/* Reaction Buttons */}
        <div
          className={`${
            mobileDockExpanded ? 'flex' : 'hidden md:flex'
          } items-center gap-0.5 shrink-0`}
          role="group"
          aria-label={t('Nút nhấn cảm xúc', 'Reaction buttons')}
        >
          {spamCooldownSeconds > 0 && (
            <span
              data-testid="reaction-spam-cooldown"
              role="status"
              aria-live="polite"
              className="mr-1 px-2 py-1 text-[11px] font-mono-tech font-bold bg-amber-50 text-amber-800 border border-amber-300 whitespace-nowrap"
              title={t(
                `Chống spam: đợi ${spamCooldownSeconds} giây`,
                `Anti-spam: wait ${spamCooldownSeconds}s`
              )}
            >
              {spamCooldownSeconds}s
            </span>
          )}
          {REACTION_OPTIONS.map((rx) => {
            const rxLabel = isEn ? rx.shortLabelEn : rx.shortLabel;
            const isCoolingDown = spamCooldownSeconds > 0;
            return (
              <button
                key={rx.id}
                type="button"
                data-testid={`reaction-btn-${rx.id}`}
                disabled={isCoolingDown}
                onClick={() => onSendReaction(rx.id, rxLabel)}
                aria-label={t(`Gửi cảm xúc ${rxLabel}`, `Send reaction ${rxLabel}`)}
                title={
                  isCoolingDown
                    ? t(`Vui lòng đợi ${spamCooldownSeconds}s`, `Please wait ${spamCooldownSeconds}s`)
                    : rxLabel
                }
                className="group relative h-9 w-9 flex items-center justify-center text-slate-700 hover:bg-slate-100 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent transition-all"
              >
                <span style={{ color: rx.color }}>{getReactionIcon(rx.id, 'h-4 w-4')}</span>
                <DockTooltip
                  label={
                    isCoolingDown
                      ? t(`Đợi ${spamCooldownSeconds}s`, `Wait ${spamCooldownSeconds}s`)
                      : rxLabel
                  }
                />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
