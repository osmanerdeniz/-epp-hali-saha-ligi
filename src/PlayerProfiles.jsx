import React, { useEffect, useRef, useState } from 'react';
import { supabase, readViewSnapshot, writeViewSnapshot, viewSnapshotGeneration, clearViewSnapshots } from './supabase';
import PlayerCards from './PlayerCards';
import PreferredPosition from './PreferredPosition';

const LEAGUE_ID = '58864905-5ba1-4a6c-83fb-5204b7879718';
const CACHE_KEY = 'profile-page-v2';
const inFlight = new Map();

function checked(result) {
  if (result.error) throw result.error;
  return result.data;
}

function defaultSeason(seasons) {
  return (seasons.find(p => p.status === 'active') || seasons.find(p => p.status === 'planned') || seasons[0])?.id || '';
}

async function loadSeasonData(periodId) {
  if (!periodId) return { jerseys: [], stats: [], progress: [] };
  const params = { p_league_id: LEAGUE_ID, p_season_id: periodId };
  const [jerseys, stats, progress] = (await Promise.all([
    supabase.from('player_period_jerseys').select('player_id,jersey_number').eq('period_id', periodId),
    supabase.rpc('get_season_player_stats', params),
    supabase.rpc('get_season_skill_progress', params)
  ])).map(checked);
  return { jerseys: jerseys || [], stats: stats || [], progress: progress || [] };
}

// A single complete, session-scoped snapshot. No partial results are rendered.
function loadProfileSnapshot(userId, isAdmin, seasonHint) {
  const generation = viewSnapshotGeneration();
  const key = [userId, generation, isAdmin ? 'admin' : 'member'].join(':');
  if (inFlight.has(key)) return inFlight.get(key);
  const request = (async () => {
    // The home screen already knows the likely season; use it to overlap the
    // dependent requests, but validate it against the actual season list.
    const hinted = seasonHint ? loadSeasonData(seasonHint).then(value => ({ value }), error => ({ error })) : null;
    const [list, seasons, positions, skills, categories, league] = (await Promise.all([
      supabase.from('players').select('id,first_name,last_name,is_active,is_guest,auth_user_id').is('rented_keeper_slot', null).eq('league_id', LEAGUE_ID).order('first_name').order('last_name'),
      supabase.from('league_periods').select('id,name,status').eq('league_id', LEAGUE_ID).order('created_at'),
      supabase.from('player_preferred_positions').select('player_id,position'),
      supabase.rpc('get_initial_rating_groups', { p_league_id: LEAGUE_ID }),
      supabase.rpc('get_card_category_averages_v2', { p_league_id: LEAGUE_ID }),
      supabase.from('leagues').select('minimum_rating_votes').eq('id', LEAGUE_ID).single()
    ])).map(checked);
    const periodId = defaultSeason(seasons || []);
    let season;
    if (hinted && periodId === seasonHint) {
      const result = await hinted;
      if (result.error) throw result.error;
      season = result.value;
    } else {
      season = await loadSeasonData(periodId);
    }
    const snapshot = {
      list: list || [], seasons: seasons || [], positions: positions || [], periodId,
      jerseys: season.jerseys,
      data: { skills: skills || [], categories: categories || [], minimum: league.minimum_rating_votes, stats: season.stats, progress: season.progress }
    };
    if (!isAdmin) writeViewSnapshot(userId, CACHE_KEY, snapshot, generation);
    return snapshot;
  })();
  inFlight.set(key, request);
  const cleanup = () => { if (inFlight.get(key) === request) inFlight.delete(key); };
  request.then(cleanup, cleanup);
  return request;
}

// Idle prefetch is read-only, and never mounts cards or requests their photos.
export function warmProfilePage(userId, seasonHint) {
  if (!supabase || !userId || readViewSnapshot(userId, CACHE_KEY)) return Promise.resolve();
  return loadProfileSnapshot(userId, false, seasonHint);
}

export default function PlayerProfiles({ session, isAdmin = false, seasonHint }) {
  const userId = session?.user?.id;
  const [snapshot, setSnapshot] = useState(() => !isAdmin ? readViewSnapshot(userId, CACHE_KEY) : null);
  const [fresh, setFresh] = useState(false);
  const [seasonBusy, setSeasonBusy] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const seasonRequest = useRef(0);

  useEffect(() => {
    let cancelled = false;
    setFresh(false);
    setSeasonBusy(false);
    setError('');
    setSnapshot(!isAdmin ? readViewSnapshot(userId, CACHE_KEY) : null);
    if (!supabase || !userId) return;
    loadProfileSnapshot(userId, isAdmin, seasonHint).then(value => {
      if (cancelled) return;
      setSnapshot(value);
      setFresh(true);
    }).catch(err => {
      if (!cancelled) setError(err.message || 'Oyuncu profilleri yüklenemedi.');
    });
    return () => { cancelled = true; ++seasonRequest.current; };
  }, [userId, isAdmin, seasonHint, retry]);

  async function changeSeason(periodId) {
    if (!fresh || seasonBusy || periodId === snapshot?.periodId) return;
    const request = ++seasonRequest.current;
    setSeasonBusy(true);
    setError('');
    try {
      const season = await loadSeasonData(periodId);
      if (request !== seasonRequest.current) return;
      setSnapshot(previous => ({
        ...previous, periodId, jerseys: season.jerseys,
        data: { ...previous.data, stats: season.stats, progress: season.progress }
      }));
    } catch (err) {
      if (request === seasonRequest.current) setError(err.message || 'Sezon bilgileri yüklenemedi.');
    } finally {
      if (request === seasonRequest.current) setSeasonBusy(false);
    }
  }

  if (!snapshot) return <section className="panel" role={error ? 'alert' : 'status'} aria-busy={!error}>
    <p>{error || 'Oyuncu profil kartları hazırlanıyor…'}</p>
    {error && <button type="button" onClick={() => setRetry(v => v + 1)}>Tekrar dene</button>}
  </section>;

  const {list: players, positions: preferences, seasons: periods, periodId, jerseys, data} = snapshot;
  const ownPlayer = players.find(player => player.auth_user_id === userId && player.is_active && !player.is_guest);
  return <>
    {ownPlayer && <PreferredPosition key={ownPlayer.id} playerId={ownPlayer.id}
      disabled={!fresh || seasonBusy}
      value={preferences.find(p => p.player_id === ownPlayer.id)?.position || ''}
      onSaved={position => {
        clearViewSnapshots();
        setSnapshot(previous => ({
          ...previous,
          positions: [...previous.positions.filter(p => p.player_id !== ownPlayer.id), ...(position ? [{player_id: ownPlayer.id, position}] : [])]
        }));
      }} />}
    <section className="panel epp-profile-season" aria-busy={seasonBusy}>
      <label>Sezon
        <select value={periodId} disabled={!fresh || seasonBusy} onChange={e => void changeSeason(e.target.value)}>
          {!periods.length && <option value="">Sezon bulunamadı</option>}
          {periods.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
    </section>
    {error && <section className="panel" role="alert"><p>{error}</p><button type="button" onClick={() => setRetry(v => v + 1)}>Tekrar dene</button></section>}
    <PlayerCards key={periodId} data={data} players={players} preferences={preferences} jerseys={jerseys}
      periodId={periodId} periodName={periods.find(p => p.id === periodId)?.name} session={session} isAdmin={isAdmin} />
  </>;
}
