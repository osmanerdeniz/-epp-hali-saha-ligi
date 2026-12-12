
import React, { useEffect, useState } from 'react';
import { isSupabaseConfigured, supabase } from './supabase';

const LEAGUE_ID = '58864905-5ba1-4a6c-83fb-5204b7879718';
const sections = ['Ana Sayfa', 'Oyuncular', 'Maçlar', 'Sıralamalar'];

export default function App() {
  const [section, setSection] = useState('Ana Sayfa');
  const [session, setSession] = useState(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [players, setPlayers] = useState([]);
  const [periods, setPeriods] = useState([]);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [isGuest, setIsGuest] = useState(false);
  const [loading, setLoading] = useState(false);
  const [periodsLoading, setPeriodsLoading] = useState(false);

  const [editingPlayer, setEditingPlayer] = useState(null);
  const [editFirstName, setEditFirstName] = useState('');
  const [editLastName, setEditLastName] = useState('');

  useEffect(() => {
    if (!supabase) return;

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
    });

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, next) => setSession(next)
    );

    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!supabase || !session) {
      setPeriods([]);
      return;
    }

    let cancelled = false;

    async function loadPeriods() {
      setPeriodsLoading(true);

      const { data, error } = await supabase
        .from('league_periods')
        .select('id, name, start_date, end_date, status')
        .eq('league_id', LEAGUE_ID)
        .order('created_at', { ascending: true });

      if (cancelled) return;

      if (error) {
        setMessage(`Sezonlar yüklenemedi: ${error.message}`);
      } else {
        setPeriods(data || []);
      }

      setPeriodsLoading(false);
    }

    loadPeriods();

    return () => {
      cancelled = true;
    };
  }, [session]);

  async function loadPlayers() {
    if (!supabase || !session) return;

    setLoading(true);
    setMessage('');

    const { data, error } = await supabase
      .from('players')
      .select('id, first_name, last_name, is_active, is_guest')
      .eq('league_id', LEAGUE_ID)
      .order('created_at', { ascending: true });

    if (error) {
      setMessage(`Oyuncular yüklenemedi: ${error.message}`);
    } else {
      setPlayers(data || []);
    }

    setLoading(false);
  }

  useEffect(() => {
    if (section === 'Oyuncular' && session) {
      loadPlayers();
    }
  }, [section, session]);

  async function addPlayer(event) {
    event.preventDefault();

    if (!supabase || !session) return;

    if (!firstName.trim() || !lastName.trim()) {
      setMessage('Ad ve soyad zorunludur.');
      return;
    }

    setLoading(true);
    setMessage('');

    const { error } = await supabase.from('players').insert({
      league_id: LEAGUE_ID,
      first_name: firstName.trim(),
      last_name: lastName.trim(),
      is_guest: isGuest,
      created_by: session.user.id
    });

    if (error) {
      setMessage(`Oyuncu eklenemedi: ${error.message}`);
      setLoading(false);
      return;
    }

    setFirstName('');
    setLastName('');
    setIsGuest(false);
    setMessage('Oyuncu başarıyla eklendi.');

    await loadPlayers();
  }

  function startEditing(player) {
    setEditingPlayer(player);
    setEditFirstName(player.first_name);
    setEditLastName(player.last_name);
    setMessage('');
  }

  async function savePlayerEdits(event) {
    event.preventDefault();

    if (!supabase || !session || !editingPlayer) return;

    if (!editFirstName.trim() || !editLastName.trim()) {
      setMessage('Ad ve soyad boş bırakılamaz.');
      return;
    }

    setLoading(true);
    setMessage('');

    const { error } = await supabase
      .from('players')
      .update({
        first_name: editFirstName.trim(),
        last_name: editLastName.trim(),
        updated_at: new Date().toISOString()
      })
      .eq('id', editingPlayer.id)
      .eq('league_id', LEAGUE_ID);

    if (error) {
      setMessage(`Oyuncu düzenlenemedi: ${error.message}`);
    } else {
      setMessage('Oyuncu bilgileri güncellendi.');
      setEditingPlayer(null);
      await loadPlayers();
    }

    setLoading(false);
  }

  async function togglePlayer(player) {
    if (!supabase || !session) return;

    setLoading(true);
    setMessage('');

    const { error } = await supabase
      .from('players')
      .update({
        is_active: !player.is_active,
        updated_at: new Date().toISOString()
      })
      .eq('id', player.id)
      .eq('league_id', LEAGUE_ID);

    if (error) {
      setMessage(`Oyuncu güncellenemedi: ${error.message}`);
    } else {
      setMessage('Oyuncu durumu güncellendi.');
      await loadPlayers();
    }

    setLoading(false);
  }

  async function signIn(event) {
    event.preventDefault();

    if (!supabase) return;

    setLoading(true);
    setMessage('');

    const { error } = await supabase.auth.signInWithPassword({
      email,
      password
    });

    setLoading(false);
    setMessage(error ? `Giriş yapılamadı: ${error.message}` : 'Giriş başarılı.');
  }

  async function signOut() {
    const { error } = await supabase.auth.signOut();
    setPlayers([]);
    setPeriods([]);
    setEditingPlayer(null);
    setMessage(error ? error.message : 'Oturum kapatıldı.');
  }

  const currentPeriod =
    periods.find(period => period.status === 'active') ||
    periods.find(period => period.status === 'planned') ||
    periods[0];

  function statusText(status) {
    if (status === 'active') return 'Devam ediyor';
    if (status === 'planned') return 'Planlandı';
    if (status === 'completed') return 'Tamamlandı';
    return status || 'Belirtilmedi';
  }

  return (
    <div className="shell">
      <header className="top">
        <div className="brandmark">EPP</div>
        <div>
          <strong>EPP HALI SAHA LİGİ</strong>
          <small>Birlikte mücadele, birlikte rekabet!</small>
        </div>
        <span className="status">İLK KURULUM</span>
      </header>

      <nav className="nav">
        {sections.map(item => (
          <button
            className={section === item ? 'active' : ''}
            key={item}
            onClick={() => setSection(item)}
          >
            {item}
          </button>
        ))}
        <button onClick={() => setSection('Yönetici Girişi')}>
          Yönetici Girişi
        </button>
      </nav>

      <main>
        {!isSupabaseConfigured && (
          <div className="notice warning">
            Supabase bağlantısı yapılandırılmadı.
          </div>
        )}

        <section className="hero">
          <p className="eyebrow">EPP • HALI SAHA LİGİ</p>
          <h1>{section}</h1>
          <p>Lig yönetimi için ilk web arayüzü hazır.</p>
        </section>

        {section === 'Yönetici Girişi' ? (
          <section className="panel">
            <h2>Yönetici girişi</h2>

            {!session ? (
              <form onSubmit={signIn}>
                <label>
                  E-posta
                  <input
                    type="email"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    required
                  />
                </label>

                <label>
                  Şifre
                  <input
                    type="password"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    required
                  />
                </label>

                <button
                  className="primary"
                  disabled={!isSupabaseConfigured || loading}
                >
                  {loading ? 'Kontrol ediliyor…' : 'Giriş yap'}
                </button>
              </form>
            ) : (
              <>
                <p>Oturum açık: {session.user.email}</p>
                <button onClick={signOut}>Çıkış yap</button>
              </>
            )}

            <p className="muted">
              Supabase Auth e-posta/şifre girişi.
            </p>
          </section>
        ) : section === 'Ana Sayfa' ? (
          <>
            <section className="panel">
              <h2>Lig sezonu</h2>

              {!session ? (
                <p>Sezon bilgilerini görmek için yönetici girişi yapmalısın.</p>
              ) : periodsLoading ? (
                <p>Sezon bilgileri yükleniyor...</p>
              ) : currentPeriod ? (
                <>
                  <h3>{currentPeriod.name}</h3>
                  <p>Durum: {statusText(currentPeriod.status)}</p>
                  <p>Başlangıç: {currentPeriod.start_date || 'Henüz belirlenmedi'}</p>
                  <p>Bitiş: {currentPeriod.end_date || 'Henüz belirlenmedi'}</p>
                </>
              ) : (
                <p>Henüz sezon kaydı bulunamadı.</p>
              )}
            </section>

            <section className="grid">
              <article className="tile">
                <span>Oyuncular</span>
                <b>{players.length}</b>
                <small>Oyuncu havuzu</small>
              </article>

              <article className="tile">
                <span>Tamamlanan maç</span>
                <b>0</b>
                <small>Henüz maç kaydı yok</small>
              </article>

              <article className="tile">
                <span>Lig durumu</span>
                <b>{currentPeriod ? statusText(currentPeriod.status) : 'Kurulum'}</b>
                <small>Sezon bilgisi</small>
              </article>
            </section>
          </>
        ) : section === 'Oyuncular' ? (
          <section className="panel">
            <div className="panelhead">
              <h2>Oyuncu havuzu</h2>
              <span className="count">{players.length} oyuncu</span>
            </div>

            {!session ? (
              <p>Oyuncuları yönetmek için yönetici girişi yapmalısın.</p>
            ) : (
              <>
                <form onSubmit={addPlayer}>
                  <label>
                    Oyuncu adı
                    <input
                      value={firstName}
                      onChange={e => setFirstName(e.target.value)}
                      placeholder="Ad"
                      required
                    />
                  </label>

                  <label>
                    Oyuncu soyadı
                    <input
                      value={lastName}
                      onChange={e => setLastName(e.target.value)}
                      placeholder="Soyad"
                      required
                    />
                  </label>

                  <label>
                    <input
                      type="checkbox"
                      checked={isGuest}
                      onChange={e => setIsGuest(e.target.checked)}
                    />
                    Misafir oyuncu
                  </label>

                  <button className="primary" disabled={loading}>
                    {loading ? 'İşleniyor…' : 'Oyuncu ekle'}
                  </button>
                </form>

                {editingPlayer && (
                  <form onSubmit={savePlayerEdits} className="panel">
                    <h3>Oyuncuyu düzenle</h3>

                    <label>
                      Oyuncu adı
                      <input
                        value={editFirstName}
                        onChange={e => setEditFirstName(e.target.value)}
                        required
                      />
                    </label>

                    <label>
                      Oyuncu soyadı
                      <input
                        value={editLastName}
                        onChange={e => setEditLastName(e.target.value)}
                        required
                      />
                    </label>

                    <button className="primary" disabled={loading}>
                      {loading ? 'Kaydediliyor…' : 'Değişiklikleri kaydet'}
                    </button>

                    <button
                      type="button"
                      onClick={() => setEditingPlayer(null)}
                      disabled={loading}
                    >
                      İptal
                    </button>
                  </form>
                )}

                <div className="player-list">
                  <h3>Kayıtlı oyuncular</h3>

                  {loading && <p>Yükleniyor...</p>}

                  {!loading && players.length === 0 && (
                    <p>Henüz oyuncu kaydı yok.</p>
                  )}

                  {players.map(player => (
                    <article className="tile" key={player.id}>
                      <strong>
                        {player.first_name} {player.last_name}
                      </strong>

                      <p>
                        {player.is_guest ? 'Misafir oyuncu' : 'Normal oyuncu'}
                      </p>

                      <p>{player.is_active ? 'Aktif' : 'Pasif'}</p>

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
                        {player.is_active ? 'Pasif yap' : 'Aktif yap'}
                      </button>
                    </article>
                  ))}
                </div>
              </>
            )}
          </section>
        ) : (
          <section className="panel">
            <h2>{section}</h2>
            <p>Bu bölüm sonraki geliştirme aşamasında hazırlanacak.</p>
          </section>
        )}

        {message && <div className="notice">{message}</div>}
      </main>

      <footer>© EPP Halı Saha Ligi · İlk sürüm</footer>
    </div>
  );
}
