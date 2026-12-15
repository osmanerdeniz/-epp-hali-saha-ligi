import React, { useEffect, useRef, useState } from 'react';
import { supabase } from './supabase';

function checked(result) {
  if (result.error) throw result.error;
  return result.data;
}

const teamKeys = ['A','B'];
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
function rowSizes(n) {
  if (n===0) return [];
  if (n===1) return [1];
  if (n===2) return [1,1];
  if (n===3) return [1,1,1];
  if (n===4) return [1,1,1,1];
  if (n===5) return [1,2,1,1];
  if (n===6) return [1,2,2,1];
  if (n===7) return [1,3,2,1];
  if (n===8) return [1,3,3,1];
  const left=n-1;
  const attack=Math.max(1,Math.floor(left/4));
  const defense=Math.ceil((left-attack)/2);
  return [1,defense,left-attack-defense,attack].filter(Boolean);
}
function Shirt({team}) {
  return <svg viewBox="0 0 48 42" className="epp-formation-shirt" aria-hidden="true">
    <path d="M15 4 5 9 1 21 11 25 13 19 13 40 35 40 35 19 37 25 47 21 43 9 33 4 29 8 19 8Z" fill={team==='A'?'#a61428':'#164caa'} stroke="#fff" strokeWidth="1.6" strokeLinejoin="round"/>
    <path d="M19 7Q24 16 29 7M15 4 13 19M33 4 35 19" fill="none" stroke="#e9eef5" strokeWidth="1.4"/>
    <path d="M18 16V38M30 16V38" stroke="#ffffff" strokeOpacity=".12" strokeWidth="5"/>
  </svg>;
}
function PitchLines() {
  return <svg className="epp-formation-lines" viewBox="0 0 100 150" preserveAspectRatio="none" aria-hidden="true">
    <g fill="none" stroke="#eefbe6" strokeOpacity=".9" strokeWidth=".65">
      <rect x="3" y="3" width="94" height="144" rx=".3"/>
      <path d="M3 75H97M26 3V25H74V3M38 3V12H62V3M26 147V125H74V147M38 147V138H62V147"/>
      <ellipse cx="50" cy="75" rx="15" ry="12"/>
      <path d="M37 25Q50 40 63 25M37 125Q50 110 63 125M42 3V0H58V3M42 147V150H58V147"/>
      <circle cx="50" cy="75" r=".9" fill="#eefbe6"/>
    </g>
  </svg>;
}
export default function MatchFormation({match,session,players=[],editable=false,refreshToken=0}) {
  const [roster,setRoster]=useState(emptyLineup);
  const [saved,setSaved]=useState(null);
  const [draft,setDraft]=useState(null);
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
    if(!session?.user?.id || !supabase) {setBusy(false);return;}
    Promise.all([
      supabase.from('match_players').select('player_id,team').eq('match_id',match.id).order('created_at'),
      supabase.from('match_formations').select('team_a,team_b,revision').eq('match_id',match.id).maybeSingle()
    ]).then(results=>{
      if(!active)return;
      const [members,formation]=results.map(checked);
      const next=emptyLineup();
      (members||[]).forEach(m=>{if(teamKeys.includes(m.team))next[m.team].push(m.player_id);});
      setRoster(next);
      if(formation){
        setSaved({A:formation.team_a||[],B:formation.team_b||[]});
        setRevision(formation.revision);
      }
    }).catch(error=>{if(active)setNotice('Diziliş yüklenemedi: '+error.message);})
    .finally(()=>{if(active)setBusy(false);});
    return()=>{active=false;pointer.current=null;};
  },[match.id,match.status,session?.user?.id,refreshToken,reload]);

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
    if(!editable || match.status!=='planned' || !draft || saving || !validLineup(draft,roster))return;
    setSaving(true);setNotice('');
    try{
      const fields={team_a:draft.A,team_b:draft.B};
      const query=revision===null
        ? supabase.from('match_formations').insert({match_id:match.id,...fields})
        : supabase.from('match_formations').update(fields).eq('match_id',match.id).eq('revision',revision);
      const row=checked(await query.select('team_a,team_b,revision').maybeSingle());
      if(!row)throw new Error('Diziliş başka bir işlemle değişti. Yenile ve tekrar düzenle.');
      setSaved({A:row.team_a,B:row.team_b});setRevision(row.revision);
      setDraft(null);setSelected(null);setNotice('Diziliş kaydedildi.');
    }catch(error){setNotice('Kaydedilemedi: '+error.message);}
    finally{setSaving(false);}
  }
  const canEdit=editable && match.status==='planned';
  const valid=saved && validLineup(saved,roster);
  const lineup=draft || (valid?saved:null);
  const total=roster.A.length+roster.B.length;
  if(busy && !canEdit)return null;
  if(!canEdit && !lineup && !saved && !notice)return null;
  if(match.status==='cancelled')return null;
  function renderTeam(team){
    const ids=lineup[team],sizes=rowSizes(ids.length);
    let offset=0;
    const rows=sizes.map((count,index)=>{
      const row=ids.slice(offset,offset+count).map((id,i)=>({id,index:offset+i}));
      offset+=count;
      return {row,label:index===0?'Kaleci':index===sizes.length-1?'Forvet':index===1?'Savunma':'Orta saha'};
    }).reverse();
    return <div className={'epp-formation-team team-'+team.toLowerCase()} key={team}>
      <h4>{(team==='A'?match.team_a_name:match.team_b_name)||(team+' Takımı')}</h4>
      <div className="epp-formation-pitch">
        <PitchLines/>
        <div className="epp-formation-rows">
          {rows.length?rows.map((row,i)=><div className="epp-formation-line" key={i} aria-label={row.label}>
            {row.row.map(({id,index})=>{
              const cls='epp-formation-slot'+(selected?.team===team && selected.index===index?' is-selected':'');
              const inner=<><Shirt team={team}/><span>{name(id)}</span></>;
              return draft?<button type="button" className={cls} key={index}
                data-formation-slot="" data-team={team} data-index={index} aria-label={row.label+': '+name(id)}
                onPointerDown={e=>pointerDown(e,team,index,id)} onPointerMove={pointerMove}
                onPointerUp={pointerEnd} onPointerCancel={pointerCancel}
                onClick={e=>{if(e.detail===0)tap(team,index);}} disabled={saving}>{inner}</button>
                :<div className={cls} key={index}>{inner}</div>;
            })}
          </div>):<p>Henüz oyuncu yok.</p>}
        </div>
      </div>
      <p className="epp-formation-system">Diziliş: {sizes.join(' - ')||'—'}</p>
    </div>;
  }
  return <section ref={root} className="panel epp-match-formation" aria-label="Takım dizilişleri">
    <div className="panelhead"><h3>Takım dizilişleri</h3>
      {canEdit && !draft && <button type="button" className="primary" disabled={busy||saving||!total} onClick={()=>{setDraft(arrange(roster,saved));setNotice('');}}>{valid?'Dizilişi düzenle':'Dizilişi oluştur'}</button>}
    </div>
    {busy?<p role="status">Diziliş yükleniyor…</p>:null}
    {!busy && !total && canEdit?<p className="muted">Önce maç kadrosuna oyuncu ekleyip kaydet.</p>:null}
    {!busy && !lineup && saved && <p className="muted">Kadro değişti. Diziliş yeniden düzenlenmeli.</p>}
    {!busy && !lineup && !saved && total>0 && canEdit && <p className="muted">Kayıtlı diziliş yok. Oyuncuları sahaya yerleştirip kaydet.</p>}
    {draft && <p className="muted">İsmi aynı takımda başka bir mevkiye sürükle ve bırak. İstersen iki oyuncuya sırayla dokunarak yerlerini değiştir.</p>}
    {lineup && <div className="epp-formation-grid">{teamKeys.map(renderTeam)}</div>}
    {draft && <div className="actions"><button type="button" className="primary" disabled={saving} onClick={save}>Dizilişi kaydet</button>
      <button type="button" disabled={saving} onClick={()=>{setDraft(null);setSelected(null);setNotice('');}}>Vazgeç</button>
      <button type="button" disabled={saving} onClick={()=>setReload(v=>v+1)}>Kadroyu yenile</button></div>}
    {notice && <p className="notice" role="status">{notice}</p>}
    {drag && <div className={'epp-formation-ghost team-'+drag.team.toLowerCase()} style={{left:drag.x,top:drag.y}} aria-hidden="true">{name(drag.id)}</div>}
  </section>;
}
