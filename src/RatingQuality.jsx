import React,{useEffect,useState} from 'react';
import {supabase} from './supabase';
import './ratingQuality.css';
const percent=value=>value==null?'—':'%'+Number(value).toLocaleString('tr-TR',{minimumFractionDigits:1,maximumFractionDigits:1});
const columns=[
 {key:'reliability',name:'Güvenilirlik',detail:r=>r.comparison_count? r.comparison_count+' karşılaştırma'+(r.comparison_count<15?' · Geçici':''):'Yeterli karşılaştırma yok',hint:'Verdiğin puanların diğer değerlendiricilerle uyumu; genel puanlama eğilimin de hesaba katılır.'},
 {key:'appreciation',name:'Takdir Derecesi',detail:r=>r.appreciation_count?r.appreciation_count+' değerlendirme':'En az iki değerlendirme gerekli',hint:'Aldığın puanların birbirine yakınlığı; yetenek puanı değildir.'},
 {key:'initial_participation',name:'Yetenek Katılımı',detail:r=>r.initial_possible?r.initial_done+'/'+r.initial_possible+' oyuncu':'Değerlendirme imkânı yok',hint:'Yetenek değerlendirmesinde puanlanan / puanlanabilecek oyuncu sayısı.'},
 {key:'match_participation',name:'Maç Katılımı',detail:r=>r.match_possible?r.match_done+'/'+r.match_possible+' değerlendirme':'Değerlendirme imkânı yok',hint:'Katıldığın tamamlanmış maçlardaki performans değerlendirmelerini tamamlama oranı.'}
];
function useQuality(leagueId,userId,all,enabled){
 const [state,setState]=useState({rows:null,error:false}),[retry,setRetry]=useState(0);
 useEffect(()=>{
  if(!enabled||!leagueId||!userId||!supabase)return;
  let active=true;
  const controller=new AbortController();
  setState({rows:null,error:false});
  const load=async()=>{
   try{
    const {data,error}=await supabase.rpc('epp_rating_quality',{p_league_id:leagueId,p_all:all}).abortSignal(controller.signal);
    if(error)throw error;
    if(active)setState({rows:data||[],error:false});
   }catch{if(active)setState({rows:null,error:true});}
  };
  void load();
  return()=>{active=false;controller.abort();};
 },[leagueId,userId,all,enabled,retry]);
 return {...state,reload:()=>setRetry(v=>v+1)};
}
function Status({state}){
 if(state.error)return <p role="status">Değerlendirme bilgileri alınamadı. <button type="button" onClick={state.reload}>Tekrar dene</button></p>;
 if(!state.rows)return <p role="status">Değerlendirme bilgileri hesaplanıyor…</p>;
 if(!state.rows.length)return <p>Henüz değerlendirme bilgisi yok.</p>;
 return null;
}
export function RatingQualityCard({leagueId,userId}){
 const state=useQuality(leagueId,userId,false,true),row=state.rows?.[0];
 return <section className="panel epp-quality"><div className="panelhead"><h3>Değerlendirme Kartım</h3></div>
  <p className="muted">Kişisel değerlendirme istatistiklerin · Yalnızca sen ve yöneticiler görebilir.</p>
  <Status state={state}/>
  {row&&<div className="epp-quality-grid">{columns.map(c=><div key={c.key} className="epp-quality-stat">
    <span>{c.name}</span><strong>{percent(row[c.key])}</strong><small>{c.detail(row)}</small><small>{c.hint}</small>
  </div>)}</div>}
  <p className="muted epp-quality-note">Yüzdeler yeni değerlendirmelerle güncellenir. Güvenilirlik 15 karşılaştırmaya kadar geçicidir; sonrasında tutarlı sert veya cömert puanlama eğilimi en fazla 2 puan dengelenir (%75 düzeltilmiş, %25 ham sapma).</p>
 </section>;
}
export function RatingQualityMatrix({leagueId,userId}){
 const [open,setOpen]=useState(false),[sort,setSort]=useState({key:'player_name',direction:1});
 const state=useQuality(leagueId,userId,true,open);
 const rows=[...(state.rows||[])].sort((a,b)=>{
  const x=a[sort.key],y=b[sort.key];
  if(x==null||y==null)return x==null?(y==null?0:1):-1;
  return (sort.key==='player_name'?String(x).localeCompare(String(y),'tr'):Number(x)-Number(y))*sort.direction;
 });
 function order(key){setSort(s=>({key,direction:s.key===key?-s.direction:key==='player_name'?1:-1}));}
 const headers=[{key:'player_name',name:'Oyuncu'},...columns];
 return <section className="tile epp-quality">
  <button type="button" className="epp-quality-toggle" aria-expanded={open} onClick={()=>setOpen(v=>!v)}><strong>Değerlendirme Matrisi</strong><span aria-hidden="true">{open?'⌃':'⌄'}</span></button>
  {open&&<><p className="muted">Yöneticiye özel · Aktif asıl oyuncular · Sütun başlıklarıyla sıralayabilirsin.</p><Status state={state}/>
    {rows.length>0&&<div className="epp-quality-scroll" tabIndex={0} aria-label="Oyuncu değerlendirme matrisi"><table className="epp-quality-table"><thead><tr>{headers.map(c=><th key={c.key} scope="col" aria-sort={sort.key===c.key?(sort.direction===1?'ascending':'descending'):'none'}><button type="button" onClick={()=>order(c.key)}>{c.name}{sort.key===c.key&&(sort.direction===1?' ↑':' ↓')}</button></th>)}</tr></thead><tbody>{rows.map(r=><tr key={r.player_id}><th scope="row">{r.player_name}</th>{columns.map(c=><td key={c.key}><strong>{percent(r[c.key])}</strong><small>{c.detail(r)}</small></td>)}</tr>)}</tbody></table></div>}
    <p className="muted epp-quality-note">Güvenilirlik: verilen puanların diğer oylarla uyumu. En az 15 karşılaştırmada genel sert/cömert puanlama eğilimi en fazla 2 puan dengelenir; düzeltilmiş sapma %75, ham sapma %25 ağırlıklıdır. Takdir Derecesi: alınan puanların uyumu, performans seviyesi değil. Katılım: verilen / mümkün değerlendirmeler. — veri veya değerlendirme imkânı yok.</p>
    <button type="button" onClick={state.reload}>Yenile</button>
  </>}
 </section>;
}
