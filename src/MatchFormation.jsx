import {useBrand} from './Brand';
import React, { useEffect, useRef, useState } from 'react';
import { supabase } from './supabase';
import {useLeagueId} from './LeagueScope';
import {canEditMatchFormation, formationRoster} from './formationRules.mjs';
import {loadBalanceProfiles, teamBalanceSummary, formationRowRole, formationRoleLabels, positionPower, formatStrength, teamStrengthText} from './teamBalance.mjs';

function checked(result) {
  if (result.error) throw result.error;
  return result.data;
}

const teamKeys = ['A','B'];
const formationOptions = ['1-3-2-1','1-2-3-1','1-3-1-2','1-2-2-2','1-1-3-2'];
const defaultFormation = formationOptions[0];
function normalizeStyle(n, style) {
  return n===7 ? (formationOptions.includes(style)?style:defaultFormation) : null;
}
const emptyLineup = () => ({ A:[], B:[] });
function samePlayers(a,b) {
  return a.length === b.length && new Set(a).size === a.length && a.every(id=>b.includes(id));
}
function validLineup(lineup,roster) {
  return teamKeys.every(team=>samePlayers(lineup[team],roster[team]));
}
function arrange(roster,saved) {
  return Object.fromEntries(teamKeys.map(team=>{
    const kept=(saved?.[team]||[]).filter(id=>roster[team].includes(id));
    return [team,[...kept,...roster[team].filter(id=>!kept.includes(id))]];
  }));
}
// From goalkeeper towards attack. Seven-player matches use the approved 1-3-2-1.
export function rowSizes(n,style) {
  if (n===0) return [];
  if (n===1) return [1];
  if (n===2) return [1,1];
  if (n===3) return [1,1,1];
  if (n===4) return [1,1,1,1];
  if (n===5) return [1,2,1,1];
  if (n===6) return [1,2,2,1];
  if (n===7) return normalizeStyle(n,style).split('-').map(Number);
  if (n===8) return [1,3,3,1];
  const left=n-1;
  const attack=Math.max(1,Math.floor(left/4));
  const defense=Math.ceil((left-attack)/2);
  return [1,defense,left-attack-defense,attack].filter(Boolean);
}
function FormationPicker({team,style,onChange,disabled}) {
  return <fieldset className="epp-pro-formation-picker">
    <legend>Diziliş stili · {team} Takımı</legend>
    <div className="epp-pro-options">
      {formationOptions.map(option=><button key={option} type="button"
        className={'epp-pro-option'+(style===option?' is-active':'')}
        aria-pressed={style===option} disabled={disabled} onClick={()=>onChange(option)}>
        <svg viewBox="0 0 48 34" aria-hidden="true">
          <rect x="2" y="2" width="44" height="30" rx="2" fill="none" stroke="currentColor" opacity=".35"/>
          <path d="M2 17H46M16 2V7H32V2M16 32V27H32V32" stroke="currentColor" fill="none" opacity=".3"/>
          {option.split('-').map(Number).map((count,row)=>Array.from({length:count},(_,i)=>
            <circle key={row+'-'+i} cx={5+38*(i+1)/(count+1)} cy={28-row*7.2} r="2" fill="currentColor"/>
          ))}
        </svg>
        <span>{option}</span>
      </button>)}
    </div>
  </fieldset>;
}
export function Shirt({team,power}) {
  const uid=React.useId().replace(/:/g,'');
  const red=team==='A',body=uid+'body',sleeve=uid+'sleeve',shade=uid+'shade';
  const jersey=red?['#f04448','#a70e23','#45000b']:['#4275dc','#143b9c','#051440'];
  return <svg viewBox="0 0 90 72" className="epp-formation-shirt" aria-hidden={power===undefined?true:undefined} role={power===undefined?undefined:'img'} aria-label={power===undefined?undefined:'Mevki gücü: '+formatStrength(power)}>
    <defs>
      <linearGradient id={body} x1="0" x2="1" y1="0" y2=".2"><stop stopColor={jersey[2]}/><stop offset=".22" stopColor={jersey[0]}/><stop offset=".45" stopColor={jersey[1]}/><stop offset=".65" stopColor={jersey[2]}/><stop offset=".84" stopColor={jersey[1]}/><stop offset="1" stopColor={jersey[2]}/></linearGradient>
      <linearGradient id={sleeve} x1="0" x2=".5" y1="0" y2="1"><stop stopColor={jersey[0]}/><stop offset="1" stopColor={jersey[2]}/></linearGradient>
      <linearGradient id={shade} x2="0" y2="1"><stop stopColor="#fff" stopOpacity=".18"/><stop offset=".65" stopColor="#000" stopOpacity="0"/><stop offset="1" stopColor="#000" stopOpacity=".35"/></linearGradient>
    </defs>
    <path d="M31 5Q22 6 13 12L2 37 21 46 26 35 25 67Q45 73 65 67L64 35 69 46 88 37 77 12Q68 6 59 5L51 8H39Z" fill={'url(#'+body+')'} stroke="#f5f6ed" strokeWidth="2" strokeLinejoin="round"/>
    <path d="M31 6Q20 8 13 12L2 37 21 46 26 35 28 17M59 6Q70 8 77 12L88 37 69 46 64 35 62 17" fill={'url(#'+sleeve+')'} stroke="#e9ecec" strokeWidth="1.5"/>
    <path d="M33 5Q45 12 57 5L55 12Q45 25 35 12Z" fill="#f8f9ee"/>
    <path d="M38 7Q45 12 52 7L50 11Q45 17 40 11Z" fill={jersey[2]}/>
    <path d="M28 17Q35 30 33 65M62 17Q55 30 57 65M43 22L41 67M48 22L50 67" fill="none" stroke="#000" strokeOpacity=".22" strokeWidth="3"/>
    <path d="M31 5Q22 6 13 12L2 37 21 46 26 35 25 67Q45 73 65 67L64 35 69 46 88 37 77 12Q68 6 59 5L51 8H39Z" fill={'url(#'+shade+')'}/>
    <path d="M3 37L21 45M69 45L87 37" stroke="#fff" strokeWidth="2.3"/>
    {power!==undefined&&<text className="epp-jersey-power" x="45" y="47" textAnchor="middle" fontSize={formatStrength(power).length>4?16:18}>{formatStrength(power)}</text>}
  </svg>;
}
export function TeamCrest({team,name}) {
  const red=team==='A';
  const words=String(name||team+' Takımı').trim().split(/\s+/);
  const short=words.length>1?words.map(word=>word[0]).slice(0,4).join(''):words[0].slice(0,4);
  const uid=React.useId().replace(/:/g,'')+'crest';
  return <svg className="epp-formation-crest" viewBox="0 0 112 132" aria-hidden="true">
    <defs><linearGradient id={uid} x2="1" y2="1"><stop stopColor={red?'#ca2438':'#2653a4'}/><stop offset="1" stopColor={red?'#180006':'#04112c'}/></linearGradient></defs>
    {!red&&<path d="m37 12 5-8 8 8 6-12 6 12 8-8 5 8-5 10H42Z" fill="#eec15c" stroke="#fff0a2" strokeWidth="1"/>}
    <path d="M56 15 104 29 98 79Q93 111 56 128 19 111 14 79L8 29Z" fill={'url(#'+uid+')'} stroke="#f5f5f0" strokeWidth="3"/>
    <path d="M56 22 96 34 91 78Q86 104 56 119 26 104 21 78L16 34Z" fill="none" stroke={red?'#d2a84f':'#cddfff'} strokeWidth="1.5"/>
    {red&&[28,49,70].map(x=><path key={x} d={'M'+x+' 31v65'} stroke="#f13542" strokeOpacity=".4" strokeWidth="11"/>)}
    <circle cx="56" cy="42" r="14" fill="#f4f4ef" stroke="#060a12" strokeWidth="1.2"/><path d="m56 34 7 5-3 8h-8l-3-8Zm-12 2 5 3m14 0 5-3m-8 11 4 7m-12-7-4 7" fill="#111827" stroke="#111827" strokeWidth="1.5"/>
    <rect x="15" y="57" width="82" height="25" rx="2" fill="#09121b" fillOpacity=".9"/>
    <text x="56" y="74" fill="white" fontSize="16" fontWeight="900" textAnchor="middle">{short.toLocaleUpperCase('tr-TR')}</text>
    {[0,1].map(i=><g key={i} transform={i?'translate(112,0) scale(-1,1)':''} fill="#e8bc55"><path d="M31 84Q34 103 53 111" fill="none" stroke="#e8bc55" strokeWidth="2"/>{[0,1,2,3].map(j=><ellipse key={j} cx={29+j*5} cy={88+j*5} rx="2.8" ry="6" transform={'rotate(-40 '+(29+j*5)+' '+(88+j*5)+')'}/>)}</g>)}
    <path d="m56 99 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z" fill="#e9b94e"/>
  </svg>;
}
export function PitchLines() {
  const id=React.useId().replace(/:/g,'')+'net';
  return <svg className="epp-formation-lines" viewBox="0 0 100 150" preserveAspectRatio="none" aria-hidden="true">
    <defs><pattern id={id} width="1.8" height="1.8" patternUnits="userSpaceOnUse"><path d="M0 0H1.8V1.8" fill="none" stroke="#f7ffeb" strokeWidth=".14" strokeOpacity=".85"/></pattern></defs>
    <g fill="none" stroke="#f6ffe9" strokeWidth=".8" strokeLinejoin="round">
      <path d="M8 5H92L98 147H2Z" strokeWidth="1.15"/>
      <path d="M5 76H95M29 5L28 24H72L71 5M39 5V13H61V5M27 147L28 125H72L73 147M37 147V139H63V147"/>
      <ellipse cx="50" cy="76" rx="15" ry="13"/>
      <path d="M40 24Q50 37 60 24M40 125Q50 111 60 125"/>
      <path d="M8 10Q13 10 13 5M87 5Q87 10 92 10M2 141Q8 141 8 147M92 147Q92 141 98 141"/>
      <rect x="42" y="1" width="16" height="4" fill={'url(#'+id+')'}/>
      <rect x="40" y="137" width="20" height="10" fill={'url(#'+id+')'} strokeWidth=".55"/>
      <circle cx="50" cy="76" r=".8" fill="#f4ffeb"/>
    </g>
  </svg>;
}
export default function MatchFormation({match,session,players=[],editable=false,refreshToken=0}) {
  const {brand}=useBrand();
  const leagueId=useLeagueId();
  const [roster,setRoster]=useState(emptyLineup);
  const [powerProfiles,setPowerProfiles]=useState(null);
  const [powerError,setPowerError]=useState(false);
  const [saved,setSaved]=useState(null);
  const [draft,setDraft]=useState(null);
  const [savedStyles,setSavedStyles]=useState({A:null,B:null});
  const [draftStyles,setDraftStyles]=useState({A:null,B:null});
  const [revision,setRevision]=useState(null);
  const [busy,setBusy]=useState(true);
  const [saving,setSaving]=useState(false);
  const [notice,setNotice]=useState('');
  const [selected,setSelected]=useState(null);
  const [drag,setDrag]=useState(null);
  const [reload,setReload]=useState(0);
  const pointer=useRef(null);
  const root=useRef(null);

  useEffect(()=>{
    let active=true;
    setBusy(true);setNotice('');setDraft(null);setSelected(null);setDrag(null);pointer.current=null;
    setSaved(null);setRevision(null);setRoster(emptyLineup());
    setSavedStyles({A:null,B:null});setDraftStyles({A:null,B:null});
    if(!session?.user?.id || !supabase) {setBusy(false);return;}
    Promise.all([
      supabase.from('match_players').select('player_id,team,attendance_status').eq('match_id',match.id).order('created_at'),
      supabase.from('match_formations').select('team_a,team_b,formation_a,formation_b,revision').eq('match_id',match.id).maybeSingle()
    ]).then(results=>{
      if(!active)return;
      const [members,formation]=results.map(checked);
      setRoster(formationRoster(match.status,members));
      if(formation){
        setSaved({A:formation.team_a||[],B:formation.team_b||[]});
        setSavedStyles({A:formation.formation_a,B:formation.formation_b});
        setRevision(formation.revision);
      }
    }).catch(error=>{if(active)setNotice('Diziliş yüklenemedi: '+error.message);})
    .finally(()=>{if(active)setBusy(false);});
    return()=>{active=false;pointer.current=null;};
  },[match.id,match.status,session?.user?.id,refreshToken,reload]);

  useEffect(()=>{
    let active=true;
    setPowerProfiles(null);setPowerError(false);
    const ids=[...new Set([...roster.A,...roster.B])];
    if(match.status!=='planned'||!session?.user?.id||!ids.length||!supabase)return;
    const people=new Map(players.map(p=>[p.id,p]));
    loadBalanceProfiles(supabase,leagueId,match.season_id,ids.map(id=>people.get(id)||{id}))
      .then(profiles=>{if(active)setPowerProfiles(profiles);})
      .catch(()=>{if(active)setPowerError(true);});
    return()=>{active=false;};
  },[match.id,match.status,match.season_id,leagueId,session?.user?.id,roster,players]);

  const name=id=>{
    const p=players.find(p=>p.id===id);
    return p?[p.first_name,p.last_name].filter(Boolean).join(' '):'Oyuncu';
  };
  function swap(team,from,to) {
    if(!draft || from===to || saving)return;
    setDraft(old=>{
      if(!old || !old[team][from] || !old[team][to])return old;
      const list=[...old[team]];[list[from],list[to]]=[list[to],list[from]];
      return {...old,[team]:list};
    });
    setSelected(null);
  }
  function tap(team,index) {
    if(!draft || saving)return;
    if(selected?.team===team && selected.index!==index){swap(team,selected.index,index);return;}
    setSelected(selected?.team===team && selected.index===index?null:{team,index});
  }
  function pointerDown(e,team,index,id){
    if(!draft || saving || e.button!==0)return;
    pointer.current={team,index,id,x:e.clientX,y:e.clientY,pointerId:e.pointerId,moved:false};
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function pointerMove(e){
    const p=pointer.current;
    if(!p || p.pointerId!==e.pointerId)return;
    if(!p.moved && Math.hypot(e.clientX-p.x,e.clientY-p.y)<7)return;
    p.moved=true;
    setDrag({id:p.id,x:e.clientX,y:e.clientY,team:p.team});
    setSelected(null);
  }
  function pointerEnd(e){
    const p=pointer.current;
    if(!p || p.pointerId!==e.pointerId)return;
    pointer.current=null;setDrag(null);
    if(!p.moved){tap(p.team,p.index);return;}
    const target=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-formation-slot]');
    if(target && root.current?.contains(target) && target.dataset.team===p.team)
      swap(p.team,p.index,Number(target.dataset.index));
  }
  function pointerCancel(){pointer.current=null;setDrag(null);}
  async function save(){
    if(!canEditMatchFormation(match.status,editable) || !draft || saving || !validLineup(draft,roster))return;
    setSaving(true);setNotice('');
    try{
      const fields={team_a:draft.A,team_b:draft.B,
        formation_a:normalizeStyle(draft.A.length,draftStyles.A),
        formation_b:normalizeStyle(draft.B.length,draftStyles.B)};
      const query=revision===null
        ? supabase.from('match_formations').insert({match_id:match.id,...fields})
        : supabase.from('match_formations').update(fields).eq('match_id',match.id).eq('revision',revision);
      const row=checked(await query.select('team_a,team_b,formation_a,formation_b,revision').maybeSingle());
      if(!row)throw new Error('Diziliş başka bir işlemle değişti. Yenile ve tekrar düzenle.');
      setSaved({A:row.team_a,B:row.team_b});setSavedStyles({A:row.formation_a,B:row.formation_b});setRevision(row.revision);
      setDraft(null);setSelected(null);setNotice('Diziliş kaydedildi.');
    }catch(error){setNotice('Kaydedilemedi: '+error.message);}
    finally{setSaving(false);}
  }
  const canEdit=canEditMatchFormation(match.status,editable);
  const valid=saved && validLineup(saved,roster);
  const lineup=draft || (valid?saved:null);
  const total=roster.A.length+roster.B.length;
  const showPower=match.status==='planned';
  const strengthRoster=lineup||roster;
  const summary=showPower && powerProfiles ? teamBalanceSummary(Object.fromEntries(teamKeys.flatMap(team=>strengthRoster[team].map(id=>[id,team]))),powerProfiles) : null;
  if(busy && !canEdit)return null;
  if(!canEdit && !lineup && !saved && !notice && !(showPower&&total))return null;
  if(match.status==='cancelled')return null;
  function renderTeam(team){
    const ids=lineup[team],style=normalizeStyle(ids.length,(draft?draftStyles:savedStyles)[team]),sizes=rowSizes(ids.length,style);
    let offset=0;
    const rows=sizes.map((count,index)=>{
      const row=ids.slice(offset,offset+count).map((id,i)=>({id,index:offset+i}));
      offset+=count;
      const role=formationRowRole(index,sizes.length);
      return {row,role,label:formationRoleLabels[role]};
    }).reverse();
    return <div className={'epp-formation-team team-'+team.toLowerCase()} key={team}>
      <div className="epp-formation-banner">
        <TeamCrest team={team} name={team==='A'?match.team_a_name:match.team_b_name}/>
        <h4>{(team==='A'?match.team_a_name:match.team_b_name)||(team+' Takımı')}</h4>
      </div>
      {draft && ids.length===7 && <FormationPicker team={team} style={style} disabled={saving} onChange={value=>{
        if(formationOptions.includes(value)){
          setDraftStyles(old=>({...old,[team]:value}));
          setSelected(null);setDrag(null);pointer.current=null;
        }
      }}/>}
      <div className="epp-pro-team-meta"><span>{ids.length} oyuncu</span><span>{sizes.join(' - ')||'—'}</span></div>
      {showPower&&<div className="epp-formation-team-power"><span>Takım ortalama gücü</span><strong>{teamStrengthText(summary?.[team])}</strong></div>}
      <div className="epp-formation-pitch">
        <PitchLines/>
        <div className="epp-formation-rows">
          {rows.length?rows.map((row,i)=><div className="epp-formation-line" key={i} aria-label={row.label}>
            <span className="epp-formation-position" aria-hidden="true">{row.label}</span>
            {row.row.map(({id,index})=>{
              const cls='epp-formation-slot'+(selected?.team===team && selected.index===index?' is-selected':'');
              const player=players.find(p=>p.id===id);
              const power=showPower?positionPower(powerProfiles?.[id],row.role):undefined;
              const inner=<><Shirt team={team} power={power}/><span className="epp-formation-name">{player?<>{player.first_name}<b>{player.last_name}</b></>:name(id)}</span></>;
              return draft?<button type="button" className={cls} key={index}
                data-formation-slot="" data-team={team} data-index={index} aria-label={row.label+': '+name(id)+(showPower?' · Mevki gücü: '+formatStrength(power):'')}
                onPointerDown={e=>pointerDown(e,team,index,id)} onPointerMove={pointerMove}
                onPointerUp={pointerEnd} onPointerCancel={pointerCancel}
                onClick={e=>{if(e.detail===0)tap(team,index);}} disabled={saving}>{inner}</button>
                :<div className={cls} key={index}>{inner}</div>;
            })}
          </div>):<p>Henüz oyuncu yok.</p>}
        </div>
      </div>
      <p className="epp-formation-system"><span>DİZİLİŞ</span> <strong>{sizes.join(' - ')||'—'}</strong></p>
    </div>;
  }
  return <section ref={root} className="panel epp-match-formation" aria-label="Takım dizilişleri">
    <div className="panelhead"><h3>Takım dizilişleri</h3>
      {canEdit && !draft && <button type="button" className="primary" disabled={busy||saving||!total} onClick={()=>{const next=arrange(roster,saved);setDraft(next);
        setDraftStyles({A:normalizeStyle(next.A.length,savedStyles.A),B:normalizeStyle(next.B.length,savedStyles.B)});
        setNotice('');}}>{valid?'Dizilişi düzenle':'Dizilişi oluştur'}</button>}
    </div>
    {busy?<p role="status">Diziliş yükleniyor…</p>:null}
    {!busy && !total && canEdit?<p className="muted">{match.status==='completed'?'Bu maçta katıldı olarak kayıtlı oyuncu yok.':'Önce maç kadrosuna oyuncu ekleyip kaydet.'}</p>:null}
    {!busy && !lineup && saved && <p className="muted">Kadro değişti. Diziliş yeniden düzenlenmeli.</p>}
    {!busy && !lineup && !saved && total>0 && canEdit && <p className="muted">Kayıtlı diziliş yok. Oyuncuları sahaya yerleştirip kaydet.</p>}
    {!busy&&!lineup&&showPower&&total>0&&<div className="epp-formation-power-overview">
      {teamKeys.map(team=><div className="epp-formation-team-power" key={team}><span>{(team==='A'?match.team_a_name:match.team_b_name)||team+' Takımı'} · Ort. güç</span><strong>{teamStrengthText(summary?.[team])}</strong></div>)}
      {powerError&&<p className="muted" role="status">Güç puanları alınamadı.</p>}
    </div>}
    {draft && <p className="muted">{match.status==='completed'?'Tamamlanan maçta sadece oynanan diziliş düzenlenir; skor, oyuncuların takımları ve istatistikleri değişmez. ':''}İsmi aynı takımda başka bir mevkiye sürükle ve bırak. İstersen iki oyuncuya sırayla dokunarak yerlerini değiştir.</p>}
    {lineup && <div className="epp-formation-poster epp-formation-pro">
      <div className="epp-pro-masthead">
        <div className="epp-pro-brand"><img src={brand.logoUrl} alt="" width="36" height="36"/><span>{brand.mark}<span className="epp-pro-brand-secondary">{(brand.league_name.startsWith(brand.mark+" ")?brand.league_name.slice(brand.mark.length+1):brand.league_name).toLocaleUpperCase("tr-TR")}</span></span></div>
        <div className="epp-pro-match-meta">
          <span>{match.match_date?.split('-').reverse().join('.')}</span>
          {match.start_time && <span>{match.start_time.slice(0,5)}</span>}
          {match.venues?.name && <span>{match.venues.name}</span>}
        </div>
      </div>
      <div className="epp-formation-poster-title">
        <h4>MAÇ KADROLARI</h4>
        <p>{roster.A.length===roster.B.length?roster.A.length+"'e "+roster.B.length:roster.A.length+" - "+roster.B.length} · {draft?'Diziliş düzenleme':match.status==='completed'?'Maç dizilişi':'Planlanan diziliş'}</p>
      </div>
      <div className="epp-formation-grid">{teamKeys.map(renderTeam)}</div>
      {showPower&&<p className="epp-formation-power-note">{powerError?'Güç puanları alınamadı.':!powerProfiles?'Güç puanları yükleniyor…':'Forma: dizilişteki mevki gücü / 100. Takım: genel yetenek ortalaması.'}{!powerError&&summary&&teamKeys.some(team=>summary[team].average!=null&&summary[team].estimated>0)?' Tahmini ortalama, puanı olmayan oyuncular için mevcut oyuncuların ortalamasını kullanır.':''}</p>}
      <div className="epp-pro-footer"><span>{brand.league_name.toLocaleUpperCase("tr-TR")}</span><span>TAKTİK TAHTASI</span></div>
    </div>}
    {draft && <div className="actions"><button type="button" className="primary" disabled={saving} onClick={save}>Dizilişi kaydet</button>
      <button type="button" disabled={saving} onClick={()=>{setDraft(null);setSelected(null);setNotice('');}}>Vazgeç</button>
      <button type="button" disabled={saving} onClick={()=>setReload(v=>v+1)}>Kadroyu yenile</button></div>}
    {notice && <p className="notice" role="status">{notice}</p>}
    {drag && <div className={'epp-formation-ghost team-'+drag.team.toLowerCase()} style={{left:drag.x,top:drag.y}} aria-hidden="true">{name(drag.id)}</div>}
  </section>;
}
