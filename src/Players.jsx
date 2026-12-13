import React, { useEffect, useState } from 'react';
import { supabase } from './supabase';

const LEAGUE_ID = '58864905-5ba1-4a6c-83fb-5204b7879718';

export default function Players({ session, isAdmin = false }) {
  const [players, setPlayers] = useState([]);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [isGuest, setIsGuest] = useState(false);
  const [editingPlayer, setEditingPlayer] = useState(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  async function loadPlayers() {
    const { data, error } = await supabase
      .from('players')
      .select('id, first_name, last_name, is_active, is_guest')
      .eq('league_id', LEAGUE_ID)
      .order('first_name');

    if (error) throw error;
    setPlayers(data || []);
  }

  useEffect(() => {
    setPlayers([]);
    setMessage('');
    resetForm();

    if (!supabase || !session) return;

    let cancelled = false;

    async function initialize() {
      setLoading(true);

      try {
        const { data, error } = await supabase
          .from('players')
          .select('id, first_name, last_name, is_active, is_guest')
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
  }

  async function savePlayer(event) {
    event.preventDefault();

    if (!session || !isAdmin || loading) return;

    if (!firstName.trim() || !lastName.trim()) {
      setMessage('Ad ve soyad zorunludur.');
      return;
    }

    setLoading(true);
    setMessage('');

    try {
      const payload = {
        first_name: firstName.trim(),
        last_name: lastName.trim()
      };

      if (editingPlayer) {
        const { data, error } = await supabase
          .from('players')
          .update(payload)
          .eq('id', editingPlayer.id)
          .eq('league_id', LEAGUE_ID)
          .select('id')
          .single();

        if (error) throw error;
        if (!data) throw new Error('Oyuncu güncellenemedi.');

        setMessage('Oyuncu bilgileri güncellendi.');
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
        `${player.first_name} ${player.last_name} kalıcı olarak silinsin mi?`
      );

      if (!confirmed) return;

      const { data, error } = await supabase
        .from('players')
        .delete()
        .eq('id', player.id)
        .eq('league_id', LEAGUE_ID)
        .select('id')
        .single();

      if (error) throw error;
      if (!data) throw new Error('Oyuncu silinemedi.');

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

  const activeCount = players.filter(
    player => player.is_active
  ).length;

  const guestCount = players.filter(
    player => player.is_guest
  ).length;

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
          {players.length} oyuncu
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
        <form onSubmit={savePlayer}>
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
              required
            />
          </label>

          {!editingPlayer && (
            <label>
              <input
                type="checkbox"
                checked={isGuest}
                onChange={e => setIsGuest(e.target.checked)}
              />
              Misafir oyuncu
            </label>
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

      <div className="player-list">
        <h3>Kayıtlı oyuncular</h3>

        {loading && players.length === 0 ? (
          <p>Oyuncular yükleniyor…</p>
        ) : players.length === 0 ? (
          <p>Henüz oyuncu kaydı yok.</p>
        ) : (
          players.map(player => (
            <article className="tile" key={player.id}>
              <strong>
                {player.first_name} {player.last_name}
              </strong>

              <p>
                {player.is_guest
                  ? 'Misafir oyuncu'
                  : 'Normal oyuncu'}
              </p>

              <p>
                {player.is_active ? 'Aktif' : 'Pasif'}
              </p>

              {isAdmin && (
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

                  <button
                    type="button"
                    className="danger"
                    onClick={() => deletePlayer(player)}
                    disabled={loading}
                  >
                    Sil
                  </button>
                </div>
              )}
            </article>
          ))
        )}
      </div>
    </section>
  );
}
