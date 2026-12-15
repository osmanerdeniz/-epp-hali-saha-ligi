import React, { useEffect, useState } from 'react';
import { supabase } from './supabase';
import SkillStars from './SkillStars';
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
  const find = (rows, id) => rows.find(r => r.player_id === id);
  return <section className="panel epp-cards">
    <h3>Oyuncu Profil Kartı</h3>
    <p className="muted">{periodName || 'Sezon seçilmedi'} · Altın yıldızlar yetenek seviyesini gösterir. Başarı ödülleri henüz etkin değil.</p>
    {!regular.length && <p>Henüz normal oyuncu kaydı bulunmuyor.</p>}
    <div className="epp-card-grid">
    {regular.map(player => {
      const skill = find(data.skills, player.id);
      const categories = find(data.categories, player.id);
      const stats = find(data.stats, player.id);
      return <article className="epp-card" key={player.id}>
        <div className="epp-card-top">
          <div className="epp-score-block"><strong className="epp-score">{skill?.is_ready ? score(skill.average_rating) : '—'}</strong><small>Yetenek puanı</small><SkillStars group={skill?.is_ready ? skill.rating_group : null}/><b>#{jerseys.find(j => j.player_id === player.id)?.jersey_number ?? '—'}</b></div>
          <PlayerPhoto player={player} session={session} isAdmin={isAdmin}/>
          <img className="epp-emblem" src="/epp-logo.svg" alt="EPP" />
        </div>
        <h4 className="epp-name-banner">{player.first_name} {player.last_name}</h4>
        <div className="epp-awards epp-awards-pending" aria-label="Ödül alanı — henüz yıldız verilmedi"><span aria-hidden="true">☆</span><span aria-hidden="true">☆</span><span aria-hidden="true">☆</span><small>Yıldız ödülleri yakında</small></div>
        {!skill?.is_ready && <p className="epp-pending">{skill?.vote_count ?? 0}/{data.minimum} değerlendirme</p>}
        <div className="epp-category-list">{[['passing','Pas'],['shooting','Şut'],['effort','Mücadele'],['defending','Savunma'],['teamwork','Takım oyunu']].map(([key,label]) => <div key={key}><span>{label}</span><progress value={!skill?.is_ready || categories?.[key] == null ? 0 : Number(categories[key])*10} max="100" aria-label={label}/><b>{skill?.is_ready ? score(categories?.[key]) : '—'}</b></div>)}</div>
        <div className="epp-stat-grid">
          {[[stats?.matches_played,'Maç'],[stats?.goals,'Gol'],[stats?.assists,'Asist']].map(([value,label]) => <div key={label}><b>{value ?? (periodId ? 0 : '—')}</b><small>{label}</small></div>)}
        </div>
        <small className="epp-card-season">{periodName || 'EPP HALI SAHA LİGİ'}</small>
      </article>;
    })}
    </div>
  </section>;
}
