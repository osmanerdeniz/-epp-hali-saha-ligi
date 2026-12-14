import React from 'react';
export function skillStarCount(group) {
  if (group == null || group === '') return null;
  const g = Number(group);
  return Number.isInteger(g) && g >= 1 && g <= 5 ? 6 - g : null;
}
export default function SkillStars({group}) {
  const count = skillStarCount(group);
  if (count == null) return <span className="epp-skill-stars pending">Henüz belirlenmedi</span>;
  return <span className="epp-skill-stars" role="img" aria-label={count + ' / 5 yetenek yıldızı'} title={count + ' / 5 yetenek yıldızı'}>{Array.from({length:5},(_,i)=><span key={i} aria-hidden="true" className={i<count?'filled':'unfilled'}>{i<count?'★':'☆'}</span>)}</span>;
}
