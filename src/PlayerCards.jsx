import React, { useEffect, useState } from 'react';
import { supabase } from './supabase';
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

export default function PlayerCards({ players, preferences = [], jerseys, periodId, periodName, session, isAdmin }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let cancelled = false;
    setData(null); setError('');
    if (!session?.user?.id) return;
    const params = { p_league_id: leagueId, p_season_id: periodId };
    Promise.all([
      supabase.rpc('get_initial_rating_groups', { p_league_id: leagueId }),
      supabase.rpc('get_card_category_averages_v2', { p_league_id: leagueId }),
      supabase.from('leagues').select('minimum_rating_votes').eq('id', leagueId).single(),
      ...(periodId ? [
        supabase.rpc('get_season_player_stats', params),
        supabase.rpc('get_season_consistency_rankings', params),
        supabase.rpc('get_season_performance_rankings', params),
        supabase.rpc('get_season_skill_progress', params)
      ] : [])
    ]).then(results => {
      if (cancelled) return;
      const failed = results.find(result => result.error);
      if (failed) throw failed.error;
      const [skills, categories, league, stats, consistency, performance, progress] = results.map(result => result.data);
      setData({ skills: skills || [], categories: categories || [], minimum: league.minimum_rating_votes, stats: stats || [], consistency: consistency || [], performance: performance || [], progress: progress || [] });
    }).catch(err => { if (!cancelled) setError(err.message || 'Kartlar yüklenemedi.'); });
    return () => { cancelled = true; };
  }, [session?.user?.id, periodId]);
  if (error) return <p role="alert">Kartlar yüklenemedi: {error}</p>;
  if (!data) return <p>Oyuncu kartları yükleniyor…</p>;
  const regular = players.filter(p => !p.is_guest);
  const find = (rows, id) => rows.find(r => r.player_id === id);
  return <section className="panel epp-cards">
    <h3>Oyuncu Profil Kartı</h3>
    <p className="muted">{periodName || 'Sezon seçilmedi'} · Sol üstteki dört mevki puanı güncel kriterler ve beyan edilen mevki katsayılarıyla hesaplanır (en fazla 100); en yüksek puan önerilen mevkiyi belirler. Beyan ile öneri farklı olabilir. Beyan tercihi, 12 ham kriteri ve genel yetenek puanını değiştirmez. Altın yıldızlar başlangıç yetenek seviyesini gösterir. Çubuklar güncel puanı gösterir; maç katkıları sezonun planlanan maç sayısına bölünür. Başarı ödülleri henüz etkin değil.</p>
    {!regular.length && <p>Henüz normal oyuncu kaydı bulunmuyor.</p>}
    <div className="epp-card-grid">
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
      return <article className="epp-card" key={player.id}>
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
          <img className="epp-emblem" src="/epp-logo.svg" alt="EPP" />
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
        <small className="epp-card-season">{periodName || 'EPP HALI SAHA LİGİ'}</small>
      </article>;
    })}
    </div>
  </section>;
}
