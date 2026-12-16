import React,{useEffect,useState} from 'react';
import {supabase} from './supabase';

export function Portrait({playerId,userId,name}){
 const [photo,setPhoto]=useState(null);
 useEffect(()=>{
   let active=true,url;
   setPhoto(null);
   if(!playerId||!userId)return;
   supabase.storage.from('epp-player-photos').download(playerId+'.jpg').then(({data,error})=>{
     if(active&&!error&&data){url=URL.createObjectURL(data);setPhoto({playerId,url});}
   }).catch(()=>{});
   return()=>{active=false;if(url)URL.revokeObjectURL(url);};
 },[playerId,userId]);
 return <div className="epp-podium-portrait">
   {photo && playerId && photo.playerId===playerId && photo.url?<img src={photo.url} alt={name+' profil fotoğrafı'} onError={()=>setPhoto(null)}/>:<svg viewBox="0 0 100 100" aria-label="Temsili oyuncu silüeti" role="img"><circle cx="50" cy="35" r="21" fill="#8295aa"/><path d="M8 100v-9c0-24 18-39 42-39s42 15 42 39v9z" fill="#61778f"/></svg>}
 </div>;
}
function Crown(){return <svg className="epp-podium-crown" viewBox="0 0 40 28" aria-hidden="true"><path fill="currentColor" d="m3 5 9 7 8-10 8 10 9-7-5 18H8zM8 25h24v3H8z"/><circle cx="3" cy="4" r="3" fill="currentColor"/><circle cx="20" cy="3" r="3" fill="currentColor"/><circle cx="37" cy="4" r="3" fill="currentColor"/></svg>}
export default function RankingPodium({rows,scoreKey,session}){
 if(!rows.length)return null;
 const goals=scoreKey==='goals',label=goals?'GOL':'ASİST';
 const podium=rows.slice(0,3);
 const rankOf=row=>rows.findIndex(item=>Number(item[scoreKey])===Number(row[scoreKey]))+1;
 return <section className="epp-ranking-podium" aria-label={goals?'Gol krallığı zirvesi':'Asist krallığı zirvesi'}>
   <h3 className="epp-podium-title"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M8 3h8v6a4 4 0 0 1-8 0V3ZM8 5H4v2a5 5 0 0 0 5 5M16 5h4v2a5 5 0 0 1-5 5M12 13v6M8 21h8M9 19h6"/></svg>{goals?'GOL KRALLIĞI ZİRVESİ':'ASİST KRALLIĞI ZİRVESİ'}</h3>
   <div className="epp-podium-grid">
     {[1,0,2].map(index=>{
       const row=podium[index];
       const rank=row?rankOf(row):index+1;
       const name=row?[row.first_name,row.last_name].filter(Boolean).join(' '):'';
       return <article className={'epp-podium-place epp-podium-slot-'+(index+1)+' epp-podium-medal-'+Math.min(rank,3)+(!row?' epp-podium-empty':'')} key={index}>
          {index===0&&row&&<Crown/>}
          <div className="epp-podium-photo-wrap">
            <Portrait key={row?.player_id||'empty'} playerId={row?.player_id} userId={session?.user?.id} name={name}/>
            <span className="epp-podium-rank" aria-label={row?rank+'. sıra':undefined}>{row?rank:'—'}</span>
          </div>
          <strong className="epp-podium-name">{row?name:'Henüz oyuncu yok'}</strong>
          <div className="epp-podium-stat"><b>{row?Number(row[scoreKey]).toLocaleString('tr-TR'):'—'}</b><small>{label}</small></div>
       </article>;
     })}
   </div>
   {rows.some((row,i)=>i>0&&Number(row[scoreKey])===Number(rows[i-1][scoreKey]))&&<p className="epp-podium-ties">Eşit istatistiğe sahip oyuncular aynı sırayı paylaşır; kürsüde ilk üç oyuncu gösterilir.</p>}
 </section>;
}
