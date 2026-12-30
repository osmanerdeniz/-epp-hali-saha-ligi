import React,{useEffect,useRef,useState} from 'react';
import {supabase} from './supabase';
import {approvedNewsUrl,formatBoardTime,hasLiveMatch,isLiveMatch,isFreshMatch,officialNewsUrl,officialTableUrl,europeanTableUrl,standingsPanels,standingsPageIndex} from './dailyBoard.mjs';

const tabs=[['news','Haberler'],['standings','Puan Durumu'],['matches','Canlı Maçlar']];
const finals=new Set(['FT','AET','PEN']);
const trDate=new Intl.DateTimeFormat('tr-TR',{timeZone:'Europe/Istanbul',day:'numeric',month:'long'});
function Updated({row}){
  return row?.updated_at?<p className="epp-board-meta">Son güncelleme: {formatBoardTime(row.updated_at,{day:'2-digit',month:'2-digit'})}{row.status!=='ready'?' · Önceki kayıt':''}</p>:null;
}
function News({row}){
  const items=row?.payload?.items||[];
  return <><Updated row={row}/>{items.length?<ul className="epp-board-news">{items.map(n=>{
    const link=approvedNewsUrl(n.url);return link?<li key={link}><a href={link} target="_blank" rel="noopener noreferrer">{n.title}</a><small>TRT Haber{n.published_at?' · '+formatBoardTime(n.published_at,{day:'2-digit',month:'2-digit'}):''}</small></li>:null;
  })}</ul>:<p className="epp-board-meta">Haberler henüz alınamadı.</p>}<a href={officialNewsUrl} target="_blank" rel="noopener noreferrer" className="epp-board-link">TRT Haber – Spor</a></>;
}
function LeagueTable({panel}){
  const [expanded,setExpanded]=useState(false);
  const items=panel.items;
  return <section className="epp-board-league-panel" aria-label={panel.name+' puan durumu'}>
    <Updated row={panel}/>
    {items.length?<><div className={'epp-board-tablewrap epp-board-league-tablewrap'+(expanded?' is-expanded':'')}><table className="epp-board-table" aria-label={panel.name+' puan durumu'}><thead><tr><th>#</th><th>Takım</th><th>O</th><th>AV</th><th>P</th></tr></thead><tbody>{(expanded?items:items.slice(0,5)).map(t=><tr key={t.rank+':'+t.team}><td>{t.rank}</td><th scope="row">{t.team}</th><td>{t.played}</td><td>{t.gd}</td><td><strong>{t.points}</strong></td></tr>)}</tbody></table></div>{items.length>5&&<button type="button" className="epp-board-more" onClick={()=>setExpanded(x=>!x)} aria-expanded={expanded}>{expanded?'İlk 5 takımı göster':'Tüm takımları göster'}</button>}</>:<p className="epp-board-meta">Puan durumu henüz alınamadı.</p>}
    <a href={panel.id===203?officialTableUrl:europeanTableUrl} target="_blank" rel="noopener noreferrer" className="epp-board-link">{panel.id===203?'Kaynak: TFF resmî puan cetveli':'Football data provided by the Football-Data.org API'}</a>
  </section>;
}
function Standings({row,europe}){
  const panels=standingsPanels(row,europe),rail=useRef(null);
  const [current,setCurrent]=useState(0);
  function go(index){
    const el=rail.current;if(!el)return;
    const next=Math.max(0,Math.min(panels.length-1,index));
    el.scrollTo({left:next*el.clientWidth,behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
  }
  function sync(){const el=rail.current;if(el)setCurrent(standingsPageIndex(el.scrollLeft,el.clientWidth,panels.length));}
  return <div className="epp-board-standings" data-no-page-swipe>
    <div className="epp-board-league-navigation">
      <button type="button" onClick={()=>go(current-1)} disabled={current===0} aria-label="Önceki lig">‹</button>
      <div className="epp-board-league-title" aria-live="polite"><strong>{panels[current].name}</strong><small>{current+1} / {panels.length}</small></div>
      <button type="button" onClick={()=>go(current+1)} disabled={current===panels.length-1} aria-label="Sonraki lig">›</button>
    </div>
    <div ref={rail} className="epp-board-league-rail" onScroll={sync} tabIndex={0} aria-label="Ligler — sağa sola kaydır" onKeyDown={e=>{if(e.target!==rail.current)return;if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();go(current+(e.key==='ArrowRight'?1:-1));}}}>
      {panels.map(panel=><LeagueTable key={panel.id} panel={panel}/>)}
    </div>
    <div className="epp-board-league-dots" aria-label="Lig seçimi">{panels.map((panel,index)=><button type="button" key={panel.id} title={panel.name} aria-label={panel.name} aria-current={index===current?'true':undefined} onClick={()=>go(index)}><span/></button>)}</div>
  </div>;
}
function Matches({row}){
  const items=row?.payload?.items||[],fresh=isFreshMatch(row),configured=row?.payload?.configured===true;
  return <><Updated row={row}/>{configured&&row?.payload?.unfiltered_leagues?.length>0&&<p className="epp-board-meta">İlk 5 verisi olmayan liglerde ve Avrupa kupalarında tüm maçlar geçici olarak gösterilir.</p>}{configured&&row?.payload?.stale_rankings?.length>0&&<p className="epp-board-meta">Bazı liglerde son doğrulanan ilk 5 sıralaması kullanılıyor.</p>}{!configured?<p className="epp-board-meta">Canlı skor servisi henüz etkinleştirilmedi.</p>:!items.length?<p className="epp-board-meta">{row.status==='ready'?'Bugün seçili lig ve takımların maçı bulunmuyor.':'Maç verileri şu anda alınamadı.'}</p>:<div className="epp-board-matches">{items.map(m=>{
    let status=isLiveMatch(m)?(fresh?(m.status==='HT'?'Devre arası':m.minute!=null?m.minute+"′":'Canlı'):'Son kayıt'):finals.has(m.status)?'MS':m.status==='PST'?'Ertelendi':m.status==='CANC'?'İptal':formatBoardTime(m.kickoff);
    return <article key={m.id} className="epp-board-match"><div className="epp-board-matchmeta"><span>{m.league}</span><b className={fresh&&isLiveMatch(m)?'epp-board-live-text':''}>{status}</b></div><div className="epp-board-score"><span>{m.home}</span><strong>{m.home_score!=null&&m.away_score!=null?m.home_score+' – '+m.away_score:'–'}</strong><span>{m.away}</span></div><small>{m.channel?'Yayın: '+m.channel:'Yayın kanalı doğrulanmadı'}</small></article>;
  })}</div>}<p className="epp-board-meta">Türkiye saati · Kaynak: API-Football · Skorlar gecikmeli güncellenebilir.</p>{row?.payload?.europe_rankings&&<p className="epp-board-meta">Football data provided by the Football-Data.org API</p>}</>;
}
export default function DailyBoard(){
  const [data,setData]=useState({}),[active,setActive]=useState(null),[loading,setLoading]=useState(true),[failed,setFailed]=useState(false);
  const dialog=useRef(null),buttonRefs=useRef({});
  useEffect(()=>{
    if(!supabase){setLoading(false);return;}
    let alive=true,reading=false;
    async function read(){
      if(!alive||reading||document.hidden)return;
      reading=true;
      try{
        const {data:rows,error}=await supabase.from('epp_daily_board').select('kind,payload,updated_at,status');
        if(error)throw error;
        if(alive){setData(Object.fromEntries((rows||[]).map(r=>[r.kind,r])));setFailed(false);}
      }catch{if(alive)setFailed(true);}
      finally{reading=false;if(alive)setLoading(false);}
    }
    void read();const timer=window.setInterval(read,60000);const visible=()=>{if(!document.hidden)void read();};
    document.addEventListener('visibilitychange',visible);
    return()=>{alive=false;window.clearInterval(timer);document.removeEventListener('visibilitychange',visible);};
  },[]);
  function open(key){setActive(key);if(dialog.current&&!dialog.current.open)dialog.current.showModal();}
  function close(){dialog.current?.close();}
  function onClose(){const previous=active;setActive(null);buttonRefs.current[previous]?.focus({preventScroll:true});}
  const row=data[active],live=hasLiveMatch(data.matches);
  return <><div className="epp-daily-buttons" aria-label="Günün panosu">{tabs.map(([key,label])=><button ref={el=>buttonRefs.current[key]=el} type="button" key={key} onClick={()=>open(key)} aria-haspopup="dialog" aria-label={key==='matches'&&live?'Canlı Maçlar – devam eden maç var':label}>{label}{key==='matches'&&<span className={'epp-board-dot'+(live?' is-live':'')} aria-hidden="true"/>}</button>)}</div>
    <dialog className="epp-board-dialog" ref={dialog} onClose={onClose} onClick={e=>{if(e.target===dialog.current)close();}} aria-labelledby="epp-board-heading"><div className="epp-board-inner"><header className="epp-board-header"><div><h2 id="epp-board-heading">{tabs.find(([key])=>key===active)?.[1]||'Günün Panosu'}</h2><small>{trDate.format(new Date())}</small></div><button type="button" onClick={close} aria-label="Kapat">×</button></header>
      {loading&&!row?<p role="status" className="epp-board-meta">Veriler yükleniyor…</p>:<>{failed&&<p role="status" className="epp-board-meta">Güncel bağlantı sağlanamadı. Varsa son kayıt gösteriliyor.</p>}{active==='news'?<News row={row}/>:active==='standings'?<Standings row={row} europe={data.standings_europe}/>:active==='matches'?<Matches row={row}/>:null}</>}
    </div></dialog></>;
}
