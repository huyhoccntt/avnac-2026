import React, { useId } from 'react';

export type DecorationId = 'lunar' | 'rose';
export const DECORATIONS: Array<{ id: DecorationId; name: string; description: string }> = [
  { id: 'lunar', name: 'Nguyệt Quang', description: 'Trăng tím và những vì sao xoay quanh avatar.' },
  { id: 'rose', name: 'Hồng Dạ', description: 'Hoa hồng cách điệu với cánh bướm màu hồng.' }
];

export function DecorationFrame({ id, size = 80 }: { id: DecorationId; size?: number }) {
  const uid = useId().replace(/:/g, '');
  const color = id === 'lunar' ? '#c4a4ff' : '#ff79aa';
  return <svg aria-hidden="true" viewBox="0 0 120 120" width={size} height={size}
    className="pointer-events-none absolute inset-0 overflow-visible">
    <defs><linearGradient id={uid} x1="0" y1="0" x2="1" y2="1">
      <stop stopColor="#fff3ff"/><stop offset=".45" stopColor={color}/><stop offset="1" stopColor={id === 'lunar' ? '#6440c9' : '#a51757'}/>
    </linearGradient></defs>
    <circle cx="60" cy="60" r="51" fill="none" stroke={'url(#' + uid + ')'} strokeWidth="4"/>
    <circle cx="60" cy="60" r="56" fill="none" stroke={color} strokeWidth="1.4" strokeDasharray="8 5" opacity=".85"/>
    {id === 'lunar' ? <>
      <path d="M24 12 A17 17 0 1 0 42 34 A15 15 0 0 1 24 12Z" fill={'url(#' + uid + ')'} stroke="#f4ddff" strokeWidth="1.5"/>
      {[ [94,18,8], [109,42,5], [19,88,6], [80,106,7] ].map(([x,y,r]) =>
        <path key={x} d={`M${x} ${y-r} Q${x+2} ${y-2} ${x+r} ${y} Q${x+2} ${y+2} ${x} ${y+r} Q${x-2} ${y+2} ${x-r} ${y} Q${x-2} ${y-2} ${x} ${y-r}Z`} fill="#f7eaff"/>)}
    </> : <>
      {[ [21,31], [14,43], [27,20] ].map(([x,y]) => <g key={x} transform={`translate(${x} ${y})`}>
        <circle r="9" fill="#9e2058" stroke="#ff9cc1" strokeWidth="1.5"/>
        <path d="M-6 1 Q-5 -7 3 -5 Q9 -1 3 5 Q-3 8 -5 1 Q-2 -4 3 -1 Q5 3 0 3" fill="none" stroke="#ff9cc1" strokeWidth="2"/>
      </g>)}
      <path d="M98 92 Q81 76 84 96 Q85 104 97 102 Q89 114 100 110 L103 102 Q116 114 116 102 Q117 96 106 97 Q121 85 112 85 Q104 85 101 97Z" fill={'url(#' + uid + ')'} stroke="#ffc3dc" strokeWidth="1.5"/>
    </>}
  </svg>;
}
