import {useLeagueId} from './LeagueScope';
import React,{useEffect,useState} from 'react';
import {supabase} from './supabase';
import MatchFee from './MatchFee';
export default function MatchFeeManagement({session,isAdmin=false}){
  const LEAGUE_ID = useLeagueId();
 const [matches,setMatches]=useState([]),[selected,setSelected]=useState(''),[loading,setLoading]=useState(true),[error,setError]=useState('');
 useEffect(()=>{let active=true;setLoading(true);setError('');setMatches([]);setSelected('');
 if(!session?.user?.id||!isAdmin){setLoading(false);return;}
 supabase.from('matches').select('id,match_date,start_time,status,venues(name)').eq('league_id',LEAGUE_ID).order('match_date',{ascending:false}).order('start_time',{ascending:false}).then(({data,error})=>{
 if(!active)return;
 if(error){setError(error.message);setLoading(false);return;}
 const rows=data||[],planned=rows.filter(m=>m.status==='planned').sort((a,b)=>(a.match_date+a.start_time).localeCompare(b.match_date+b.start_time));
 const now=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Istanbul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 setMatches(rows);setSelected(planned.find(m=>m.match_date>=now)?.id||rows[0]?.id||'');setLoading(false);
 });return()=>{active=false;};
 },[session?.user?.id,isAdmin]);
 if(!isAdmin)return null;
 const status={planned:'Planlandı',completed:'Tamamlandı',cancelled:'İptal edildi'};
 return <section className="panel"><h2>Maç Ücretlendirilmesi</h2><p className="muted">Maça özel giderler, ücret yayını ve ödeme takibi.</p>
 {loading?<p>Maçlar yükleniyor…</p>:error?<p role="alert">{error}</p>:matches.length===0?<p>Henüz maç kaydı yok.</p>:<>
 <label>Maç seçimi<select value={selected} onChange={e=>setSelected(e.target.value)}>{matches.map(m=><option key={m.id} value={m.id}>{m.match_date.split('-').reverse().join('.')} · {m.start_time?.slice(0,5)} · {m.venues?.name||'Saha'} · {status[m.status]||m.status}</option>)}</select></label>
 {selected&&<MatchFee key={selected} matchId={selected} session={session} isAdmin={true} manageCosts/>}</>}
 </section>;
}