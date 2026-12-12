
import React, { useEffect, useState } from 'react';
import { isSupabaseConfigured, supabase } from './supabase';

const sections = ['Ana Sayfa', 'Oyuncular', 'Maçlar', 'Sıralamalar'];

export default function App() {
  const [section, setSection] = useState('Ana Sayfa');
  const [session, setSession] = useState(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [players, setPlayers] = useState([]);
  const [periods, setPeriods] = useState([]);
  const [loading, setLoading] = useState(false);
  const [periodsLoading, setPeriodsLoading] = useState(false);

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
        .eq('league_id', '58864905-5ba1-4a6c-83fb-5204b7879718')
        .order('created_at', { ascending: true });

      if (cancelled) return;

      if (error) {
        setMessage(`Sezonlar yüklenemedi: ${error.message}`);
        setPeriods([]);
      } else {
        setPeriods(data || []);
        setMessage('');
      }

      setPeriodsLoading(false);
    }

    loadPeriods();

    return () => {
      cancelled = true;
    };
  }, [session]);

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
    setMessage(error ? error.message : 'Oturum kapatıldı.');
  }

  async function loadPlayers() {
    if (!supabase) return;

    setLoading(true);
    setMessage('');
    setPlayers([]);
    setLoading(false);

    setMessage(
      'Bağlantı hazır. Oyuncu tablosunun sütunlarını doğruladıktan sonra listeyi bağlayacağız.'
    );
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
            Supabase bağlantısı henüz yapılandırılmadı. Önce .env dosyasına
            proje URL'si ve Publishable Key eklenmeli.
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
              Bu giriş Supabase Auth e-posta/şifre yöntemini kullanır.
              Oyuncu PIN sistemi henüz etkin değildir.
            </p>
          </section>
        ) : section === 'Oyuncular' ? (
          <section className="panel">
            <div className="panelhead">
              <h2>Oyuncu havuzu</h2>
              <span className="count">0 oyuncu</span>
            </div>

            <p>
              Başlangıç tercihin doğrultusunda oyuncu havuzu boş
              oluşturulacak. Oyuncu ekleme formu henüz etkin değildir.
            </p>

            <button
              className="primary"
              onClick={loadPlayers}
              disabled={!isSupabaseConfigured || loading}
            >
              Bağlantıyı kontrol et
            </button>

            {players.length === 0 && (
              <div className="empty">Henüz oyuncu kaydı yok.</div>
            )}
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
                  <p>
                    Durum: <strong>{statusText(currentPeriod.status)}</strong>
                  </p>
                  <p>
                    Başlangıç tarihi:{' '}
                    {currentPeriod.start_date || 'Henüz belirlenmedi'}
                  </p>
                  <p>
                    Bitiş tarihi:{' '}
                    {currentPeriod.end_date || 'Henüz belirlenmedi'}
                  </p>
                </>
              ) : (
                <p>Henüz sezon kaydı bulunamadı.</p>
              )}
            </section>

            <section className="grid">
              <article className="tile">
                <span>Oyuncular</span>
                <b>0</b>
                <small>Boş oyuncu havuzu</small>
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
        ) : (
          <section className="grid">
            <article className="tile">
              <span>Oyuncular</span>
              <b>0</b>
              <small>Boş oyuncu havuzu</small>
            </article>

            <article className="tile">
              <span>Tamamlanan maç</span>
              <b>0</b>
              <small>Henüz maç kaydı yok</small>
            </article>

            <article className="tile">
              <span>Lig durumu</span>
              <b>Kurulum</b>
              <small>Yayın öncesi hazırlık</small>
            </article>
          </section>
        )}

        {message && <div className="notice">{message}</div>}
      </main>

      <footer>© EPP Halı Saha Ligi · İlk sürüm</footer>
    </div>
  );
}
