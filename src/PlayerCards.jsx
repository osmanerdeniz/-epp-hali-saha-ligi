import React, { useEffect, useState } from 'react';
import { supabase } from './supabase';
import PlayerPhoto from './PlayerPhoto';

const leagueId = '58864905-5ba1-4a6c-83fb-5204b7879718';
const score = value => value == null ? '—' : (Number(value) * 10).toLocaleString('tr-TR', { maximumFractionDigits: 1 });

export default function PlayerCards({ players, jerseys, periodId, periodName, session, isAdmin }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let cancelled = false;
    setData(null); setError('');
    if (!session?.user?.id) return;
    const params = { p_league_id: leagueId, p_season_id: periodId };
    Promise.all([
      supabase.rpc('get_initial_rating_groups', { p_league_id: leagueId }),
      supabase.rpc('get_card_category_averages', { p_league_id: leagueId }),
      supabase.from('leagues').select('minimum_rating_votes').eq('id', leagueId).single(),
      ...(periodId ? [
        supabase.rpc('get_season_player_stats', params),
        supabase.rpc('get_season_consistency_rankings', params),
        supabase.rpc('get_season_performance_rankings', params)
      ] : [])
    ]).then(results => {
      if (cancelled) return;
      const failed = results.find(result => result.error);
      if (failed) throw failed.error;
      const [skills, categories, league, stats, consistency, performance] = results.map(result => result.data);
      setData({ skills: skills || [], categories: categories || [], minimum: league.minimum_rating_votes, stats: stats || [], consistency: consistency || [], performance: performance || [] });
    }).catch(err => { if (!cancelled) setError(err.message || 'Kartlar yüklenemedi.'); });
    return () => { cancelled = true; };
  }, [session?.user?.id, periodId]);
  if (error) return <p role="alert">Kartlar yüklenemedi: {error}</p>;
  if (!data) return <p>Oyuncu kartları yükleniyor…</p>;
  const regular = players.filter(p => !p.is_guest);
  const eligibleIds = new Set(regular.map(p => p.id));
  const find = (rows, id) => rows.find(r => r.player_id === id);
  const stat = (rows, id, key) => Number(find(rows, id)?.[key] || 0);
  const leader = (rows, id, key, eligible = () => true) => {
    const candidates = rows.filter(r => eligibleIds.has(r.player_id) && eligible(r));
    const value = stat(candidates, id, key);
    return value > 0 && value === Math.max(0, ...candidates.map(r => Number(r[key] || 0)));
  };
  return <section className="panel epp-cards">
    <h3>Oyuncu kartları</h3>
    <p className="muted">{periodName || 'Sezon seçilmedi'} · Sezon liderleri geçici yıldızla gösterilir. Eşitlikte tüm liderler yıldız alır. Pozitif sonuç yoksa yıldız verilmez. Performans için en az üç puanlanan maç gerekir.</p>
    {!regular.length && <p>Henüz normal oyuncu kaydı bulunmuyor.</p>}
    <div className="epp-card-grid">
    {regular.map(player => {
      const skill = find(data.skills, player.id);
      const categories = find(data.categories, player.id);
      const stats = find(data.stats, player.id);
      const performance = find(data.performance, player.id);
      const consistency = find(data.consistency, player.id);
      const awards = [];
      if (leader(data.stats, player.id, 'goals')) awards.push('Golcü');
      if (leader(data.stats, player.id, 'assists')) awards.push('Asist');
      if (leader(data.consistency, player.id, 'consistency_points', r => Number(r.attended_count) > 0)) awards.push('İstikrar');
      if (leader(data.performance, player.id, 'average_rating', r => Number(r.rated_match_count) >= 3)) awards.push('Performans');
      return <article className="epp-card" key={player.id}>
        <div className="epp-card-top">
          <div><strong className="epp-score">{skill?.is_ready ? score(skill.average_rating) : '—'}</strong><small>Yetenek / 100</small><b>#{jerseys.find(j => j.player_id === player.id)?.jersey_number ?? '—'}</b></div>
          <PlayerPhoto player={player} session={session} isAdmin={isAdmin}/>
          <img className="epp-emblem" src="/epp-logo.svg" alt="EPP" />
        </div>
        <h4>{player.first_name} {player.last_name}</h4>
        {!skill?.is_ready && <p className="epp-pending">{skill?.vote_count ?? 0}/{data.minimum} değerlendirme</p>}
        {skill?.is_ready && categories && <div className="epp-category-list">{[['passing','Pas'],['shooting','Şut'],['effort','Mücadele'],['defending','Savunma'],['teamwork','Takım oyunu']].map(([key,label]) => <div key={key}><span>{label}</span><progress value={categories[key] == null ? 0 : Number(categories[key])*10} max="100" aria-label={label}/><b>{score(categories[key])}</b></div>)}</div>}
        <div className="epp-stat-grid">
          {[[stats?.matches_played,'Maç'],[stats?.goals,'Gol'],[stats?.assists,'Asist']].map(([value,label]) => <div key={label}><b>{value ?? (periodId ? 0 : '—')}</b><small>{label}</small></div>)}
        </div>
        <div className="epp-card-detail"><span>Performans <b>{score(performance?.average_rating)}</b></span><span>İstikrar <b>{consistency?.consistency_points ?? (periodId ? 0 : '—')}</b></span></div>
        <div className="epp-awards" aria-label="Geçici sezon liderliği yıldızları">{awards.length ? awards.map(a => <span key={a}>★ {a}</span>) : <small>Henüz yıldız yok</small>}</div>
        <small>{periodName || 'EPP HALI SAHA LİGİ'}</small>
      </article>;
    })}
    </div>
  </section>;
}
