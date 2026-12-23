import React from 'react';
import {rankMovement,scoreMovement} from './rankingMovement.mjs';
import './rankingMovement.css';

export function RankMovement({previousRanks,playerId,rank}){
 const m=rankMovement(previousRanks,playerId,rank);
 if(!m)return null;
 const label=m.direction==='new'?'Sıralamaya yeni girdi':m.direction==='same'?'Sırası değişmedi':m.distance+' sıra '+(m.direction==='up'?'yükseldi':'geriledi');
 return <span className={'epp-rank-move epp-move-'+m.direction} title={label} aria-label={label}>{m.direction==='up'?'↑'+m.distance:m.direction==='down'?'↓'+m.distance:m.direction==='new'?'Yeni':'—'}</span>;
}

export function ScoreMovement({initial,current}){
 const m=scoreMovement(initial,current);
 if(!m||m.direction==='same')return null;
 const label=(m.direction==='up'?'Başlangıca göre arttı: +':'Başlangıca göre azaldı: −')+m.distance.toLocaleString('tr-TR',{minimumFractionDigits:2,maximumFractionDigits:2})+' puan';
 return <span className={'epp-score-move epp-move-'+m.direction} title={label} aria-label={label}>{m.direction==='up'?'↑':'↓'}</span>;
}
