import React, { useEffect, useState } from 'react';
import { supabase, readViewSnapshot, writeViewSnapshot, viewSnapshotGeneration, clearViewSnapshots } from './supabase';
import PlayerCards from './PlayerCards';
import PreferredPosition from './PreferredPosition';

const LEAGUE_ID = '58864905-5ba1-4a6c-83fb-5204b7879718';
function checked(result) {
  if (result.error) throw result.error;
  return result.data || [];
}

export default function PlayerProfiles({ session, isAdmin = false }) {
  const [players, setPlayers] = useState([]);
  const [preferences, setPreferences] = useState([]);
  const [periods, setPeriods] = useState([]);
  const [periodId, setPeriodId] = useState('');
  const [jerseys, setJerseys] = useState([]);
  const [ready, setReady] = useState(false);
  const [fresh, setFresh] = useState(false);
  const [jerseyReady, setJerseyReady] = useState(false);
  const [error, setError] = useState('');
  const [jerseyError, setJerseyError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setReady(false);
    setFresh(false);
    setJerseyReady(false);
    setPlayers([]);
    setPreferences([]);
    setPeriods([]);
    setPeriodId('');
    setJerseys([]);
    setError('');
    if (!supabase || !session?.user?.id) return;
    const userId = session.user.id;
    const generation = viewSnapshotGeneration();
    const cached = !isAdmin ? readViewSnapshot(userId, 'profile-players') : null;
    const apply = ({list,seasons,positions}) => {
      setPreferences(positions);
      setPlayers(list);
      setPeriods(seasons);
      setPeriodId(previous => seasons.some(p => p.id === previous) ? previous : (seasons.find(p => p.status === 'active') || seasons.find(p => p.status === 'planned') || seasons[0])?.id || '');
      setReady(true);
    };
    if (cached) apply(cached);
    Promise.all([
      supabase.from('players').select('id,first_name,last_name,is_active,is_guest,auth_user_id').is('rented_keeper_slot',null).eq('league_id', LEAGUE_ID).order('first_name').order('last_name'),
      supabase.from('league_periods').select('id,name,status').eq('league_id', LEAGUE_ID).order('created_at'),
      supabase.from('player_preferred_positions').select('player_id,position')
    ]).then(results => {
      if (cancelled) return;
      const [list, seasons, positions] = results.map(checked);
      const value = {list,seasons,positions};
      apply(value);
      setFresh(true);
      if (!isAdmin) writeViewSnapshot(userId, 'profile-players', value, generation);
    }).catch(err => { if (!cancelled) setError(err.message || 'Oyuncu profilleri yüklenemedi.'); });
    return () => { cancelled = true; };
  }, [session?.user?.id]);

  useEffect(() => {
    let cancelled = false;
    setJerseys([]);
    setJerseyError('');
    setJerseyReady(false);
    if (!ready) return;
    if (!periodId) { setJerseyReady(true); return; }
    supabase.from('player_period_jerseys').select('player_id,jersey_number').eq('period_id', periodId)
      .then(result => {
        if (cancelled) return;
        setJerseys(checked(result));
        setJerseyReady(true);
      }).catch(err => { if (!cancelled) setJerseyError(err.message || 'Forma bilgileri yüklenemedi.'); });
    return () => { cancelled = true; };
  }, [ready, periodId, session?.user?.id]);

  if (error) return <section className="panel"><p role="alert">{error}</p></section>;
  if (!ready) return <section className="panel"><p>Oyuncu profil kartları hazırlanıyor…</p></section>;

  const ownPlayer = players.find(player=>player.auth_user_id===session?.user?.id && player.is_active && !player.is_guest);
  return <>
    {ownPlayer && fresh && <PreferredPosition key={ownPlayer.id} playerId={ownPlayer.id} value={preferences.find(p=>p.player_id===ownPlayer.id)?.position || ''} onSaved={position=>{clearViewSnapshots();setPreferences(previous=>[...previous.filter(p=>p.player_id!==ownPlayer.id),...(position?[{player_id:ownPlayer.id,position}]:[])]);}}/>}
    <section className="panel epp-profile-season">
      <label>Sezon
        <select value={periodId} onChange={e => { setJerseyReady(false); setPeriodId(e.target.value); }}>
          {!periods.length && <option value="">Sezon bulunamadı</option>}
          {periods.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
    </section>
    {jerseyError ? <p role="alert">{jerseyError}</p> : !jerseyReady && <small className="muted">Forma bilgileri yükleniyor…</small>}
    <PlayerCards key={periodId} players={players} preferences={preferences} jerseys={jerseyReady ? jerseys : []} periodId={periodId} periodName={periods.find(p => p.id === periodId)?.name} session={session} isAdmin={isAdmin} />
  </>;
}
