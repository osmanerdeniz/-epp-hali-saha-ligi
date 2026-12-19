import {useBrand} from './Brand';
import React, { useEffect, useRef, useState } from 'react';
import { supabase, readViewSnapshot, writeViewSnapshot, viewSnapshotGeneration } from './supabase';
import SkillStars from './SkillStars';
import PlayerPhoto from './PlayerPhoto';
import { preferredPositionLabels } from './PreferredPosition';
import { skillCategories } from './skillCategories';

const leagueId = '58864905-5ba1-4a6c-83fb-5204b7879718';
const score = value => value == null ? '—' : (Number(value) * 10).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });


const positions = [
  {
    "code": "KL",
    "name": "Kaleci",
    "weights": {
      "saves": 65,
      "positioning": 15,
      "ball_control": 10,
      "passing": 10
    }
  },
  {
    "code": "DF",
    "name": "Defans",
    "weights": {
      "defending": 40,
      "positioning": 20,
      "effort": 15,
      "teamwork": 10,
      "stamina": 10,
      "speed": 5
    }
  },
  {
    "code": "OS",
    "name": "Orta saha",
    "weights": {
      "passing": 25,
      "ball_control": 20,
      "teamwork": 20,
      "stamina": 10,
      "positioning": 10,
      "dribbling": 10,
      "effort": 5
    }
  },
  {
    "code": "FV",
    "name": "Forvet",
    "weights": {
      "shooting": 30,
      "attack": 30,
      "speed": 15,
      "dribbling": 10,
      "ball_control": 10,
      "positioning": 5
    }
  }
];

// Beyan edilen mevki yalnızca mevki uygunluğunu etkiler; ham yetenek puanları değişmez.
const positionFactors = {
  DF: { DF: 1.25, FV: 0.83, OS: 0.92, KL: 1 },
  FV: { DF: 0.83, FV: 1.25, OS: 0.92, KL: 1 },
  OS: { DF: 0.875, FV: 0.875, OS: 1.25, KL: 1 },
  KL: { DF: 11/12, FV: 11/12, OS: 11/12, KL: 1.25 }
};

function getPositions(scores, preferredCode){
  const factors = positionFactors[preferredCode];
  return positions.flatMap(p=>{
    const entries=Object.entries(p.weights);
    if(entries.some(([key])=>scores?.[key]==null||!Number.isFinite(Number(scores[key]))||Number(scores[key])<1||Number(scores[key])>10))return [];
    const rawFit=entries.reduce((sum,[key,weight])=>sum+Number(scores[key])*weight,0)/100;
    const weightedFit=rawFit*(factors?.[p.code]??1);
    return [{code:p.code,name:p.name,fit:Math.min(10,weightedFit),weightedFit}];
  }).sort((a,b)=>b.fit-a.fit || b.weightedFit-a.weightedFit);
}

const miniPositions = [['DF','DFS','Defans'],['FV','HÜC','Hücum'],['OS','ORT','Orta saha'],['KL','KLC','Kaleci']];

function MiniPhoto({ playerId, userId, revision }) {
  const element = useRef(null);
  const [visible, setVisible] = useState(false);
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (visible || !element.current) return;
    if (typeof IntersectionObserver === 'undefined') { setVisible(true); return; }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { setVisible(true); observer.disconnect(); }
    }, { rootMargin: '180px' });
    observer.observe(element.current);
    return () => observer.disconnect();
  }, [visible]);
  useEffect(() => {
    setUrl('');
    if (!visible || !userId) return;
    let active = true, objectUrl;
    supabase.storage.from('epp-player-photos').download(playerId + '.jpg').then(({data,error}) => {
      if (!error && data && active) { objectUrl = URL.createObjectURL(data); setUrl(objectUrl); }
    }).catch(() => {});
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [visible, playerId, userId, revision]);
  return <span className="epp-mini-photo" ref={element} aria-hidden="true">
    {url ? <img src={url} alt="" decoding="async" /> : <svg viewBox="0 0 100 110"><circle cx="50" cy="30" r="20" fill="#b6c9b4"/><path d="M31 55L9 67 1 90 18 99 25 86 25 110 75 110 75 86 82 99 99 90 91 67 69 55Q50 70 31 55Z" fill="#b32c3b"/><path d="M39 62V110M61 62V110" stroke="#193a29" strokeWidth="11"/></svg>}
  </span>;
}

export default function PlayerCards({ players, preferences = [], jerseys, periodId, periodName, session, isAdmin }) {
  const {brand}=useBrand();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [selectedPlayer, setSelectedPlayer] = useState(null);
  const [comparisonOpen, setComparisonOpen] = useState(false);
  const [compareA, setCompareA] = useState('');
  const [compareB, setCompareB] = useState('');
  const [photoRevisions, setPhotoRevisions] = useState({});
  const dialogRef = useRef(null);
  const rowRef = useRef(null);
  useEffect(() => { setSelectedPlayer(null); setPhotoRevisions({}); }, [session?.user?.id, periodId]);
  useEffect(() => { setComparisonOpen(false); setCompareA(''); setCompareB(''); }, [session?.user?.id]);
  useEffect(() => {
    if (selectedPlayer && data && dialogRef.current && !dialogRef.current.open) dialogRef.current.showModal();
  }, [selectedPlayer, data]);
  function closeCard(playerId) {
    setSelectedPlayer(null);
    setPhotoRevisions(previous => ({ ...previous, [playerId]: (previous[playerId] || 0) + 1 }));
    rowRef.current?.focus({preventScroll:true});
  }
  useEffect(() => {
    let cancelled = false;
    const userId = session?.user?.id;
    const cacheKey = 'profile-cards:' + (periodId || 'none');
    const generation = viewSnapshotGeneration();
    setData(!isAdmin ? readViewSnapshot(userId, cacheKey) : null); setError('');
    if (!userId) return;
    const params = { p_league_id: leagueId, p_season_id: periodId };
    Promise.all([
      supabase.rpc('get_initial_rating_groups', { p_league_id: leagueId }),
      supabase.rpc('get_card_category_averages_v2', { p_league_id: leagueId }),
      supabase.from('leagues').select('minimum_rating_votes').eq('id', leagueId).single(),
      ...(periodId ? [
        supabase.rpc('get_season_player_stats', params),
        supabase.rpc('get_season_skill_progress', params)
      ] : [])
    ]).then(results => {
      if (cancelled) return;
      const failed = results.find(result => result.error);
      if (failed) throw failed.error;
      const [skills, categories, league, stats, progress] = results.map(result => result.data);
      const value = { skills: skills || [], categories: categories || [], minimum: league.minimum_rating_votes, stats: stats || [], progress: progress || [] };
      setData(value);
      if (!isAdmin) writeViewSnapshot(userId, cacheKey, value, generation);
    }).catch(err => { if (!cancelled) { setData(null); setError(err.message || 'Kartlar yüklenemedi.'); } });
    return () => { cancelled = true; };
  }, [session?.user?.id, periodId]);
  if (error) return <p role="alert">Kartlar yüklenemedi: {error}</p>;
  if (!data) return <p>Oyuncu kartları yükleniyor…</p>;
  const regular = players.filter(p => !p.is_guest);
  const find = (rows, id) => rows.find(r => r.player_id === id);
  function comparisonData(id) {
    const player = regular.find(p => p.id === id);
    if (!player) return null;
    const skill = find(data.skills, id);
    const progress = find(data.progress, id);
    const initial = progress?.initial_scores || find(data.categories, id) || {};
    const current = progress?.current_scores || initial;
    const preferredCode = preferences.find(p => p.player_id === id)?.position;
    const ready = Boolean(skill?.is_ready);
    return {
      player, skill, ready, initial, current,
      initialOverall: ready ? (progress?.initial_scores?.overall ?? skill?.average_rating) : null,
      overall: ready ? (progress?.current_scores?.overall ?? progress?.initial_scores?.overall ?? skill?.average_rating) : null,
      positions: ready ? getPositions(current, preferredCode) : [],
      preferred: preferredPositionLabels[preferredCode] || '—',
      stats: find(data.stats, id)
    };
  }
  const a = comparisonOpen ? comparisonData(compareA) : null;
  const b = comparisonOpen ? comparisonData(compareB) : null;
  const name = player => player.first_name + ' ' + player.last_name;
  const comparisonRows = [
    ['Genel yetenek', v => v.overall, score],
    ['Başlangıç yeteneği', v => v.initialOverall, score],
    ...miniPositions.map(([code,,label]) => [label + ' gücü', v => v.positions.find(p => p.code === code)?.fit, score]),
    ['Beyan edilen mevki', v => v.preferred, v => v],
    ['Önerilen mevki', v => v.positions[0]?.name || '—', v => v],
    ...skillCategories.map(({key,label}) => [label, v => v.ready ? v.current?.[key] : null, score]),
    ...[['matches_played','Oynanan maç'],['goals','Gol'],['assists','Asist']].map(([key,label]) => [label, v => v.stats?.[key] ?? (periodId ? 0 : null), v => v ?? '—'])
  ];
  return <section className="panel epp-cards">
    <h3>Oyuncu Profil Kartı</h3>
    <p className="muted epp-profile-explanation">{periodName || 'Sezon seçilmedi'} · Küçük kart genel yetenek puanını ve dört mevki puanını gösterir. Dört mevki puanı güncel kriterler ve beyan edilen mevki katsayılarıyla hesaplanır (en fazla 100); en yüksek puan önerilen mevkiyi belirler. Beyan ile öneri farklı olabilir. Beyan tercihi, 12 ham kriteri ve genel yetenek puanını değiştirmez. Altın yıldızlar başlangıç yetenek seviyesini gösterir. Çubuklar güncel puanı gösterir; maç katkıları sezonun planlanan maç sayısına bölünür. Başarı ödülleri henüz etkin değil. Ayrıntılı kartı açmak için oyuncunun satırına dokun.</p>
    {!regular.length && <p>Henüz normal oyuncu kaydı bulunmuyor.</p>}
    {regular.length >= 2 && <div className="epp-profile-comparison">
      <button type="button" className="primary" aria-expanded={comparisonOpen} onClick={() => setComparisonOpen(v => !v)}>
        {comparisonOpen ? 'Karşılaştırmayı kapat' : 'İki oyuncuyu karşılaştır'}
      </button>
      {comparisonOpen && <section className="panel" aria-label="Oyuncu karşılaştırması">
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 8 }}>
          <label>1. Oyuncu<select style={{ width: '100%', minWidth: 0 }} value={compareA} onChange={e => setCompareA(e.target.value)}>
            <option value="">Oyuncu seç</option>
            {regular.map(p => <option key={p.id} value={p.id} disabled={p.id === compareB}>{name(p)}</option>)}
          </select></label>
          <label>2. Oyuncu<select style={{ width: '100%', minWidth: 0 }} value={compareB} onChange={e => setCompareB(e.target.value)}>
            <option value="">Oyuncu seç</option>
            {regular.map(p => <option key={p.id} value={p.id} disabled={p.id === compareA}>{name(p)}</option>)}
          </select></label>
        </div>
        {a && b && compareA !== compareB ? <>
          <p className="muted">{periodName || 'Sezon seçilmedi'} · Güncel yetenekler (100 üzerinden). Yeterli değerlendirme olmayan puanlar — olarak gösterilir.</p>
          <table style={{ width: '100%', tableLayout: 'fixed', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead><tr>
              <th scope="col" style={{ width: '40%', textAlign: 'left', padding: 5 }}>Ölçüt</th>
              {[a,b].map(v => <th key={v.player.id} scope="col" style={{ width: '30%', padding: 5, overflowWrap: 'anywhere' }}><span style={{display:'flex',justifyContent:'center',marginBottom:4}}><MiniPhoto playerId={v.player.id} userId={session?.user?.id} revision={photoRevisions[v.player.id] || 0}/></span>{name(v.player)}</th>)}
            </tr></thead>
            <tbody>{comparisonRows.map(([label,getValue,format]) => <tr key={label} style={{ borderTop: '1px solid #8a945644' }}>
              <th scope="row" style={{ textAlign: 'left', fontWeight: 500, padding: '6px 3px', overflowWrap: 'anywhere' }}>{label}</th>
              {[a,b].map(v => <td key={v.player.id} style={{ textAlign: 'center', padding: '6px 3px', overflowWrap: 'anywhere', fontVariantNumeric: 'tabular-nums', fontWeight: label === 'Genel yetenek' ? 700 : 400 }}>{format(getValue(v))}</td>)}
            </tr>)}</tbody>
          </table>
          <div className="actions" style={{ marginTop: 8 }}><button type="button" onClick={() => { setCompareA(compareB); setCompareB(compareA); }}>Yer değiştir</button><button type="button" onClick={() => { setCompareA(''); setCompareB(''); }}>Seçimi temizle</button></div>
        </> : <p className="muted">Karşılaştırmak için iki farklı oyuncu seç.</p>}
      </section>}
    </div>}
    <div className="epp-profile-list">
    {regular.map(player => {
      const skill = find(data.skills, player.id);
      const categories = find(data.categories, player.id);
      const stats = find(data.stats, player.id);
      const progress = find(data.progress, player.id);
      const initial = progress?.initial_scores || categories || {};
      const current = progress?.current_scores || initial;
      const initialOverall = progress?.initial_scores?.overall ?? skill?.average_rating;
      const currentOverall = progress?.current_scores?.overall ?? initialOverall;
      const preferredCode = preferences.find(p=>p.player_id===player.id)?.position;
      const positionScores = skill?.is_ready ? getPositions(current, preferredCode) : [];
      const primary = positionScores[0];
      const preferred = preferredPositionLabels[preferredCode];
      const primaryName = primary?.code === 'FV' ? 'Hücum' : primary?.name;
      const fullName = player.first_name + ' ' + player.last_name;
      const expanded = selectedPlayer === player.id;
      return <div key={player.id}>
        <button type="button" className="epp-profile-row" aria-haspopup="dialog" aria-expanded={expanded}
          aria-label={fullName + ' — ' + miniPositions.map(([code,,label]) => label + ': ' + score(positionScores.find(p => p.code === code)?.fit)).join(', ') + ' — Genel yetenek: ' + (skill?.is_ready ? score(currentOverall) : '—') + ' — ayrıntılı kartı aç'}
          onClick={event => { rowRef.current = event.currentTarget; setSelectedPlayer(player.id); }}>
          <strong className="epp-profile-name" title={fullName}>{fullName}</strong>
          <span className="epp-mini-card">
            <span className="epp-mini-score" style={{ textAlign: 'center', paddingRight: 5, borderRight: '1px solid #d4ae5966', minWidth: 36 }}>
              <small>GENEL</small><b style={{ color: '#ffdc82' }}>{skill?.is_ready ? score(currentOverall) : '—'}</b>
            </span>
            <span className="epp-mini-scores">
              {miniPositions.map(([code,label]) => <span key={code} className={'epp-mini-score' + (primary?.code === code ? ' epp-mini-best' : '')}>
                <small>{label}</small><b>{score(positionScores.find(p => p.code === code)?.fit)}</b>
              </span>)}
            </span>
            <MiniPhoto playerId={player.id} userId={session?.user?.id} revision={photoRevisions[player.id] || 0}/>
          </span>
          <span aria-hidden="true">›</span>
        </button>
        {expanded && <dialog className="epp-profile-dialog" ref={dialogRef} aria-label={fullName + ' profil kartı'} onClose={() => closeCard(player.id)}>
          <div className="epp-profile-dialog-close"><button type="button" autoFocus onClick={() => dialogRef.current?.close()}>Kapat ✕</button></div>
          <article className="epp-card">
        <div className="epp-card-top">
          <div className="epp-score-block epp-position-block epp-position-scores">
            <strong className="epp-position-title">MEVKİ/{primaryName ? primaryName.toLocaleUpperCase('tr-TR') : '—'}</strong>
            <dl className="epp-position-score-list">
              {[['DF','DFS'],['FV','HÜC'],['OS','ORT'],['KL','KLC']].map(([code,label]) => (
                <div key={code} className={primary?.code === code ? 'epp-position-best' : undefined}>
                  <dt>{label}</dt>
                  <dd>{score(positionScores.find(p => p.code === code)?.fit)}</dd>
                </div>
              ))}
            </dl>
            <b>#{jerseys.find(j => j.player_id === player.id)?.jersey_number ?? '—'}</b>
          </div>
          <PlayerPhoto player={player} session={session} isAdmin={isAdmin}/>
          <img className="epp-emblem" src={brand.logoUrl} alt={brand.mark} />
        </div>
        <h4 className="epp-name-banner">{player.first_name} {player.last_name}</h4>
        <small className="epp-preferred-position">Beyan edilen mevki: <strong>{preferred || "Belirtilmedi"}</strong></small>
        <div className="epp-overall-compare">
          <div><small>Güncel</small><b>{skill?.is_ready ? score(currentOverall) : '—'}</b></div>
          <div><small>Başlangıç</small><b>{skill?.is_ready ? score(initialOverall) : '—'}</b><SkillStars group={skill?.is_ready ? skill.rating_group : null}/></div>
        </div>
        <div className="epp-awards epp-awards-pending" aria-label="Ödül alanı — henüz yıldız verilmedi"><span aria-hidden="true">☆</span><span aria-hidden="true">☆</span><span aria-hidden="true">☆</span><small>Yıldız ödülleri yakında</small></div>
        {!skill?.is_ready && <p className="epp-pending">{skill?.vote_count ?? 0}/{data.minimum} değerlendirme</p>}
        <div className="epp-category-list epp-category-comparison">
          <div className="epp-category-heading"><span>Yetenek</span><span/><small>Güncel</small><small>Başlangıç</small></div>
          {skillCategories.map(({key,label}) => <div key={key}><span>{label}</span>
            <progress value={!skill?.is_ready || current?.[key] == null ? 0 : Number(current[key])*10} max="100" aria-label={label + ' güncel puan'}/>
            <b>{skill?.is_ready ? score(current?.[key]) : '—'}</b>
            <b className="epp-initial-value">{skill?.is_ready ? score(initial?.[key]) : '—'}</b>
          </div>)}
        </div>
        <div className="epp-stat-grid">
          {[[stats?.matches_played,'Maç'],[stats?.goals,'Gol'],[stats?.assists,'Asist']].map(([value,label]) => <div key={label}><b>{value ?? (periodId ? 0 : '—')}</b><small>{label}</small></div>)}
        </div>
        <small className="epp-card-season">{periodName || brand.league_name.toLocaleUpperCase('tr-TR')}</small>
      </article>
        </dialog>}
      </div>;
    })}
    </div>
  </section>;
}
