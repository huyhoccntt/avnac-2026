import type { IdleAnimationKind } from '../types/board.ts';

export interface ReactionOption {
  id: string;
  label: string;
  shortLabel: string;
  shortLabelEn?: string;
  color: string;
  linkedIdle: IdleAnimationKind;
  animationClass: string;
}

export const REACTION_OPTIONS = [
  {
    id: 'heart',
    label: 'Thích quá',
    shortLabel: 'Thích',
    shortLabelEn: 'Like',
    color: '#E11D48',
    linkedIdle: 'shyFidget',
    animationClass: 'animate-reaction-heart',
  },
  {
    id: 'idea',
    label: 'Hiểu rồi!',
    shortLabel: 'Hiểu rồi',
    shortLabelEn: 'Got it',
    color: '#2563EB',
    linkedIdle: 'smugNod',
    animationClass: 'animate-reaction-idea',
  },
  {
    id: 'question',
    label: 'Cho hỏi chút',
    shortLabel: 'Hỏi bài',
    shortLabelEn: 'Question',
    color: '#0F172A',
    linkedIdle: 'scratchHead',
    animationClass: 'animate-reaction-question',
  },
  {
    id: 'spark',
    label: 'Quá đỉnh',
    shortLabel: 'Tuyệt vời',
    shortLabelEn: 'Awesome',
    color: '#D97706',
    linkedIdle: 'handsOnHips',
    animationClass: 'animate-reaction-spark',
  },
  {
    id: 'wave',
    label: 'Chào cả lớp',
    shortLabel: 'Xin chào',
    shortLabelEn: 'Hello',
    color: '#0284C7',
    linkedIdle: 'stretchYawn',
    animationClass: 'animate-reaction-wave',
  },
  {
    id: 'angry',
    label: 'Tức giận quá!',
    shortLabel: 'Tức giận',
    shortLabelEn: 'Angry',
    color: '#DC2626',
    linkedIdle: 'angry',
    animationClass: 'animate-reaction-angry',
  },
] as const satisfies readonly ReactionOption[];

export type ReactionId = typeof REACTION_OPTIONS[number]['id'];

export function getReactionOptionById(id: string) {
  return REACTION_OPTIONS.find(option => option.id === id);
}
