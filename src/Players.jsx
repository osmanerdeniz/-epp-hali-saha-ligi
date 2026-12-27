import {useLeagueId} from './LeagueScope';
import React, { useEffect, useRef, useState } from 'react';
import { supabase } from './supabase';
import GuestStatusManager from './GuestStatusManager';
import {activePlayers} from './activeRoster.mjs';


export default function Players({ session, isAdmin = false }) {
  const LEAGUE_ID = useLeagueId();
  const formRef = useRef(null);
  const [periods, setPeriods] = useState([]);
  const [periodId, setPeriodId] = useState('');
  const [jerseys, setJerseys] = useState([]);
  const [jerseyPlayer, setJerseyPlayer] = useState('');
  const [jerseyNumber, setJerseyNumber] = useState('');
  const [jerseyLoading, setJerseyLoading] = useState(false);
  const [jerseyMessage, setJerseyMessage] = useState('');
  const [jerseyPickerOpen, setJerseyPickerOpen] = useState(false);
  const [jerseyLoadedPeriod, setJerseyLoadedPeriod] = useState('');
  const occupiedNumbers = new Map(jerseys.map(j => [Number(j.jersey_number), j.player_id]));
  const [players, setPlayers] = useState([]);
  const [showArchive,setShowArchive]=useState(false);
  const [deletablePlayers,setDeletablePlayers]=useState([]);
  const [eligibilityReady,setEligibilityReady]=useState(false);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [isGuest, setIsGuest] = useState(false);
  const [editingPlayer, setEditingPlayer] = useState(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(()=>{
    let live=true;
    setDeletablePlayers([]);setEligibilityReady(false);
    if(!session||!isAdmin||!supabase)return;
    supabase.rpc('epp_deletable_players',{p_league_id:LEAGUE_ID}).then(({data,error})=>{
      if(live&&!error&&Array.isArray(data)){setDeletablePlayers(data);setEligibilityReady(true);}
    }).catch(()=>{});
    return()=>{live=false;};
  },[session?.user?.id,isAdmin,players]);

  async function loadPlayers() {
    const { data, error } = await supabase
      .from('players')
      .select('id, first_name, last_name, is_active, is_guest, auth_user_id, account_deleted_at, invite_only').is('rented_keeper_slot',null)
      .eq('league_id', LEAGUE_ID)
      .order('first_name');

    if (error) throw error;
    setPlayers(data || []);
  }

  useEffect(() => {
    setPlayers([]);
    setShowArchive(false);
    setMessage('');
    resetForm();

    if (!supabase || !session) return;

    let cancelled = false;

    async function initialize() {
      setLoading(true);

      try {
        const { data, error } = await supabase
          .from('players')
          .select('id, first_name, last_name, is_active, is_guest, auth_user_id, account_deleted_at, invite_only').is('rented_keeper_slot',null)
          .eq('league_id', LEAGUE_ID)
          .order('first_name');

        if (error) throw error;
        if (!cancelled) setPlayers(data || []);
      } catch (error) {
        if (!cancelled) setMessage(error.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    initialize();

    return () => {
      cancelled = true;
    };
  }, [session?.user?.id]);

  useEffect(() => {
    let cancelled = false;
    setPeriods([]); setPeriodId(''); setJerseys([]);
    setJerseyPlayer(''); setJerseyNumber(''); setJerseyMessage('');
    if (!session || !supabase) return;
    (async () => {
      const { data, error } = await supabase.from('league_periods')
        .select('id,name,status').eq('league_id', LEAGUE_ID).order('created_at');
      if (cancelled) return;
      if (error) { setJerseyMessage(error.message); return; }
      const list = data || [];
      setPeriods(list);
      setPeriodId((list.find(p => p.status === 'active') || list.find(p => p.status === 'planned') || list[0])?.id || '');
    })();
    return () => { cancelled = true; };
  }, [session?.user?.id]);

  useEffect(() => {
    let cancelled = false;
    setJerseys([]); setJerseyPlayer(''); setJerseyNumber('');
    setJerseyPickerOpen(false); setJerseyLoadedPeriod('');
    if (!session || !periodId) return;
    setJerseyLoading(true);
    (async () => {
      try {
        const { data, error } = await supabase.from('player_period_jerseys')
          .select('player_id,jersey_number').eq('period_id', periodId);
        if (error) throw error;
        if (!cancelled) { setJerseys(data || []); setJerseyLoadedPeriod(periodId); }
      } catch (error) {
        if (!cancelled) setJerseyMessage(error.message);
      } finally {
        if (!cancelled) setJerseyLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [session?.user?.id, periodId]);

  async function saveJersey(event) {
    event.preventDefault();
    if (!session || !isAdmin || jerseyLoading || !periodId || !jerseyPlayer || jerseyLoadedPeriod !== periodId || !players.some(p=>p.id===jerseyPlayer&&p.is_active)) return;
    const number = Number(jerseyNumber);
    if (!Number.isInteger(number) || number < 1 || number > 99) {
      setJerseyMessage('Forma numarası 1–99 arasında olmalıdır.'); return;
    }
    if (occupiedNumbers.has(number) && occupiedNumbers.get(number) !== jerseyPlayer) {
      setJerseyMessage('Bu numara seçilen sezonda başka bir oyuncuya ait.'); return;
    }
    setJerseyLoading(true); setJerseyMessage('');
    try {
      const { error } = await supabase.from('player_period_jerseys').upsert({
        period_id: periodId, player_id: jerseyPlayer, jersey_number: number
      }, { onConflict: 'period_id,player_id' });
      if (error) throw error;
      const { data, error: readError } = await supabase.from('player_period_jerseys')
        .select('player_id,jersey_number').eq('period_id', periodId);
      if (readError) throw readError;
      setJerseys(data || []);
      setJerseyPickerOpen(false);
      setJerseyMessage('Forma numarası kaydedildi.');
    } catch (error) {
      setJerseyMessage(error.code === '23505' ? 'Bu forma numarası artık dolu. Başka bir numara seç.' : error.message);
      if (error.code === '23505') {
        const { data, error: refreshError } = await supabase.from('player_period_jerseys').select('player_id,jersey_number').eq('period_id', periodId);
        if (!refreshError) { setJerseys(data || []); setJerseyNumber(String(data?.find(j => j.player_id === jerseyPlayer)?.jersey_number ?? '')); }
        else setJerseyLoadedPeriod('');
      }
    } finally { setJerseyLoading(false); }
  }

  function resetForm() {
    setFirstName('');
    setLastName('');
    setIsGuest(false);
    setEditingPlayer(null);
  }

  function startEditing(player) {
    setEditingPlayer(player);
    setFirstName(player.first_name);
    setLastName(player.last_name);
    setIsGuest(player.is_guest);
    setMessage('');
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function savePlayer(event) {
    event.preventDefault();

    if (!session || !isAdmin || loading) return;

    if (!firstName.trim() || (!lastName.trim() && (!editingPlayer || editingPlayer.last_name?.trim()))) {
      setMessage('Ad ve soyad zorunludur.');
      return;
    }

    if (editingPlayer && isGuest && !editingPlayer.is_guest && editingPlayer.auth_user_id) {
      setMessage('Hesabı eşleştirilmiş oyuncu misafire dönüştürülemez.');
      return;
    }

    if (editingPlayer && isGuest !== editingPlayer.is_guest && !window.confirm(
      isGuest ? 'Oyuncu misafir olarak işaretlensin mi? Mevcut kayıtları korunur.' : 'Oyuncu normal oyuncu olarak işaretlensin mi?'
    )) return;

    setLoading(true);
    setMessage('');

    try {
      const payload = {
        first_name: firstName.trim(),
        last_name: lastName.trim()
      };

      if (editingPlayer) {
        let query = supabase
          .from('players')
          .update({ ...payload, is_guest: isGuest })
          .eq('id', editingPlayer.id)
          .eq('league_id', LEAGUE_ID);
        if (isGuest && !editingPlayer.is_guest) {
          query = query.is('auth_user_id', null);
        }
        const { data, error } = await query.select('id').maybeSingle();

        if (error) throw error;
        if (!data) throw new Error('Oyuncu güncellenemedi. Hesap bağlantısını ve yetkini kontrol et.');

        setMessage(isGuest !== editingPlayer.is_guest ? (isGuest ? 'Oyuncu misafire dönüştürüldü.' : 'Oyuncu normal oyuncuya dönüştürüldü.') : 'Oyuncu bilgileri güncellendi.');
      } else {
        const { error } = await supabase
          .from('players')
          .insert({
            ...payload,
            league_id: LEAGUE_ID,
            is_guest: isGuest,
            created_by: session.user.id
          });

        if (error) throw error;

        setMessage('Oyuncu başarıyla eklendi.');
      }

      resetForm();
      await loadPlayers();
    } catch (error) {
      setMessage(`İşlem başarısız: ${error.message}`);
    } finally {
      setLoading(false);
    }
  }

  async function togglePlayer(player) {
    if (!session || !isAdmin || loading) return;

    setLoading(true);
    setMessage('');

    try {
      const { data, error } = await supabase
        .from('players')
        .update({
          is_active: !player.is_active
        })
        .eq('id', player.id)
        .eq('league_id', LEAGUE_ID)
        .select('id')
        .single();

      if (error) throw error;
      if (!data) throw new Error('Oyuncu güncellenemedi.');

      setMessage(
        player.is_active
          ? 'Oyuncu pasife alındı.'
          : 'Oyuncu yeniden aktifleştirildi.'
      );

      await loadPlayers();
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  async function deletePlayer(player) {
    if (!session || !isAdmin || loading) return;

    setLoading(true);
    setMessage('');

    try {
      const { data: allowed, error: checkError } =
        await supabase.rpc('can_delete_player', {
          p_player_id: player.id
        });

      if (checkError) throw checkError;

      if (allowed !== true) {
        setMessage(
          'Bu oyuncu geçmiş kayıtları veya kullanıcı hesabı nedeniyle silinemez. Bunun yerine pasife alabilirsiniz.'
        );
        return;
      }

      const confirmed = window.confirm(
        `${player.first_name} ${player.last_name} kalıcı olarak silinsin mi? Kullanılmamış kayıt davetleri de iptal edilir. İşlem geri alınamaz.`
      );

      if (!confirmed) return;

      const { data, error } = await supabase.rpc('epp_delete_unused_player',{
        p_league_id:LEAGUE_ID,p_player_id:player.id
      });

      if (error) throw error;
      if (data!==true) throw new Error('Oyuncu silinemedi.');

      if (editingPlayer?.id === player.id) {
        resetForm();
      }

      setMessage('Oyuncu başarıyla silindi.');
      await loadPlayers();
    } catch (error) {
      setMessage(`Silme işlemi başarısız: ${error.message}`);
    } finally {
      setLoading(false);
    }
  }

  const activeRoster = activePlayers(players);
  const archivedRoster = players.filter(player=>!player.is_active);
  const visiblePlayers = isAdmin&&showArchive ? archivedRoster : activeRoster;
  const activeCount = activeRoster.length;
  const guestCount = activeRoster.filter(player=>player.is_guest).length;

  if (!session) {
    return (
      <section className="panel">
        <h2>Oyuncular</h2>
        <p>Oyuncu listesini görmek için giriş yapmalısın.</p>
      </section>
    );
  }

  return (
    <section className="panel">
      <div className="panelhead">
        <h2>Oyuncu havuzu</h2>
        <span className="count">
          {activeCount} aktif oyuncu
        </span>
      </div>

      <div className="grid">
        <article className="tile">
          <span>Aktif oyuncular</span>
          <b>{activeCount}</b>
        </article>

        <article className="tile">
          <span>Pasif oyuncular</span>
          <b>{players.length - activeCount}</b>
        </article>

        <article className="tile">
          <span>Misafir oyuncular</span>
          <b>{guestCount}</b>
        </article>
      </div>

      {isAdmin && (
        <form ref={formRef} onSubmit={savePlayer}>
          <h3>
            {editingPlayer
              ? 'Oyuncuyu düzenle'
              : 'Yeni oyuncu ekle'}
          </h3>

          <label>
            Oyuncu adı
            <input
              value={firstName}
              onChange={e => setFirstName(e.target.value)}
              required
            />
          </label>

          <label>
            Oyuncu soyadı
            <input
              value={lastName}
              onChange={e => setLastName(e.target.value)}
              required={!editingPlayer || Boolean(editingPlayer.last_name?.trim())}
            />
          </label>

          <label>
            <input
              type="checkbox"
              checked={isGuest}
              disabled={loading || Boolean(editingPlayer?.auth_user_id && !editingPlayer.is_guest)}
              onChange={e => setIsGuest(e.target.checked)}
            />
            Hesapsız misafir oyuncu
          </label>
          {editingPlayer?.auth_user_id && !editingPlayer.is_guest ? (
            <p className="muted">Hesabı eşleştirilmiş oyuncu misafire dönüştürülemez.</p>
          ) : editingPlayer && (
            <p className="muted">İşareti değiştirerek normal ve misafir oyuncu arasında geçiş yapabilirsin. Geçmiş kayıtlar silinmez.</p>
          )}

          <button
            type="submit"
            className="primary"
            disabled={loading}
          >
            {loading
              ? 'İşleniyor…'
              : editingPlayer
                ? 'Değişiklikleri kaydet'
                : 'Oyuncu ekle'}
          </button>

          {editingPlayer && (
            <button
              type="button"
              onClick={resetForm}
              disabled={loading}
            >
              İptal
            </button>
          )}
        </form>
      )}

      {message && (
        <div className="notice" role="status">
          {message}
        </div>
      )}

      {isAdmin && <GuestStatusManager key={session?.user?.id} leagueId={LEAGUE_ID} players={players} onSaved={loadPlayers}/>}

      <section className="panel">
        <h3>Sezona özel forma numaraları</h3>
        <label>Sezon
          <select value={periodId} disabled={jerseyLoading} onChange={e => { setJerseyMessage(''); setPeriodId(e.target.value); }}>
            <option value="">Sezon seç</option>
            {periods.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        {isAdmin && periodId && (
          <form onSubmit={saveJersey}>
            <label>Oyuncu
              <select required value={jerseyPlayer} disabled={jerseyLoading} onChange={e => {
                setJerseyPlayer(e.target.value);
                setJerseyPickerOpen(Boolean(e.target.value));
                setJerseyNumber(String(jerseys.find(j => j.player_id === e.target.value)?.jersey_number ?? ''));
              }}>
                <option value="">Oyuncu seç</option>
                {activeRoster.map(p => <option key={p.id} value={p.id}>{p.first_name} {p.last_name}</option>)}
              </select>
            </label>
            <fieldset className="jersey-picker">
              <legend>Forma numarası</legend>
              <button type="button" className="jersey-picker-trigger" aria-expanded={jerseyPickerOpen} disabled={jerseyLoading || !jerseyPlayer || jerseyLoadedPeriod !== periodId} onClick={() => setJerseyPickerOpen(open => !open)}>
                {jerseyNumber ? '#' + jerseyNumber + ' · Numara değiştir' : 'Boş numara seç'}
                <span aria-hidden="true">{jerseyPickerOpen ? '▴' : '▾'}</span>
              </button>
              {jerseyPickerOpen && jerseyPlayer && jerseyLoadedPeriod === periodId && (
                <>
                  <div className="jersey-picker-legend"><span>Boş</span><span>Dolu</span><span>Seçili</span></div>
                  <div className="jersey-number-grid" aria-label="1 ile 99 arasında forma numaraları">
                    {Array.from({length:99}, (_, i) => i + 1).map(number => {
                      const owner = occupiedNumbers.get(number);
                      const taken = Boolean(owner && owner !== jerseyPlayer);
                      const selected = String(number) === jerseyNumber;
                      const own = owner === jerseyPlayer;
                      return <button type="button" key={number}
                        className={'jersey-number' + (taken ? ' taken' : '') + (selected ? ' selected' : '')}
                        disabled={jerseyLoading || taken}
                        aria-pressed={selected}
                        aria-label={number + (taken ? ' — dolu' : own ? ' — mevcut forma numarası' : ' — boş')}
                        onClick={() => {setJerseyNumber(String(number)); setJerseyPickerOpen(false); setJerseyMessage('');}}>
                        {number}
                      </button>;
                    })}
                  </div>
                </>
              )}
            </fieldset>
            <button className="primary" type="submit" disabled={jerseyLoading || !jerseyPlayer || !jerseyNumber || jerseyLoadedPeriod !== periodId}>Forma numarasını kaydet</button>
          </form>
        )}
        {jerseyMessage && <div className="notice" role="status">{jerseyMessage}</div>}
      </section>


      <div className="player-list">
        <div className="panelhead">
          <h3>{isAdmin&&showArchive?'Pasif oyuncu arşivi':'Aktif oyuncular'}</h3>
          {isAdmin&&(archivedRoster.length>0||showArchive)&&<button type="button" aria-expanded={showArchive} onClick={()=>setShowArchive(v=>!v)}>{showArchive?'Aktif listeye dön':'Pasif arşiv ('+archivedRoster.length+')'}</button>}
        </div>

        {loading && players.length === 0 ? (
          <p>Oyuncular yükleniyor…</p>
        ) : visiblePlayers.length === 0 ? (
          <p>{showArchive?'Pasif oyuncu bulunmuyor.':'Aktif oyuncu bulunmuyor.'}</p>
        ) : (
          visiblePlayers.map(player => (
            <article className="tile" key={player.id}>
              <strong>
                {player.first_name} {player.last_name}
              </strong>

              <p>
                {player.is_guest
                  ? 'Hesapsız misafir oyuncu'
                  : player.invite_only ? 'Misafir (davetli)' : 'Asıl oyuncu'}
              </p>

              <p>
                {player.account_deleted_at ? 'Hesap silindi · Geçmiş kayıt' : player.is_active ? 'Aktif' : 'Pasif'}
              </p>
              {periodId && <p>Forma: {jerseys.find(j => j.player_id === player.id)?.jersey_number ?? 'Atanmadı'}</p>}
              {isAdmin && !player.is_guest && !player.account_deleted_at && <p>{player.auth_user_id ? 'Hesap eşleştirildi' : 'Hesap eşleştirilmedi'}</p>}

              {isAdmin && !player.account_deleted_at && (
                <div className="actions">
                  <button
                    type="button"
                    onClick={() => startEditing(player)}
                    disabled={loading}
                  >
                    Düzenle
                  </button>

                  <button
                    type="button"
                    onClick={() => togglePlayer(player)}
                    disabled={loading}
                  >
                    {player.is_active
                      ? 'Pasif yap'
                      : 'Aktif yap'}
                  </button>

                  {deletablePlayers.includes(player.id)&&<button
                    type="button"
                    className="danger"
                    onClick={() => deletePlayer(player)}
                    disabled={loading}
                  >
                    Sil
                  </button>}
                  {eligibilityReady&&!player.auth_user_id&&!deletablePlayers.includes(player.id)&&<small className="muted">Lig veya profil kaydı var; silinemez.</small>}
                </div>
              )}
            </article>
          ))
        )}
      </div>
    </section>
  );
}
