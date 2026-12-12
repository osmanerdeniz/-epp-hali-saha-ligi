
import React, { useEffect, useState } from 'react';
import { isSupabaseConfigured, supabase } from './supabase';
import AuthPanel from './AuthPanel';
const LEAGUE_ID = '58864905-5ba1-4a6c-83fb-5204b7879718';
const sections = ['Ana Sayfa', 'Oyuncular', 'Sahalar', 'Maçlar', 'Sıralamalar'];

export default function App() {
  const [section, setSection] = useState('Ana Sayfa');
  const [session, setSession] = useState(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');

  const [players, setPlayers] = useState([]);
  const [periods, setPeriods] = useState([]);
  const [venues, setVenues] = useState([]);
  const [matches, setMatches] = useState([]);

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [isGuest, setIsGuest] = useState(false);

  const [editingPlayer, setEditingPlayer] = useState(null);
  const [editFirstName, setEditFirstName] = useState('');
  const [editLastName, setEditLastName] = useState('');

  const [venueName, setVenueName] = useState('');
  const [venueAddress, setVenueAddress] = useState('');
  const [mapsUrl, setMapsUrl] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [editingVenue, setEditingVenue] = useState(null);

  const [matchDate, setMatchDate] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [selectedVenue, setSelectedVenue] = useState('');
  const [selectedPeriod, setSelectedPeriod] = useState('');
  const [description, setDescription] = useState('');
  const [selectedPlayers, setSelectedPlayers] = useState([]);

  const [weatherByMatch, setWeatherByMatch] = useState({});
  const [weatherLoading, setWeatherLoading] = useState({});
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
  }

  async function loadVenues() {
    if (!supabase || !session) return;

    const { data, error } = await supabase
      .from('venues')
      .select('*')
      .eq('league_id', LEAGUE_ID)
      .order('created_at', { ascending: true });

    if (error) {
      setMessage(`Sahalar yüklenemedi: ${error.message}`);
    } else {
      setVenues(data || []);
    }
  }

  async function loadMatches() {
    if (!supabase || !session) return;

    const { data, error } = await supabase
      .from('matches')
      .select(`
        id, match_date, start_time, end_time,
        description, status, venue_id, season_id,
        venues (name, address, maps_url, latitude, longitude)
      `)
      .eq('league_id', LEAGUE_ID)
      .order('match_date', { ascending: true });

    if (error) {
      setMessage(`Maçlar yüklenemedi: ${error.message}`);
    } else {
      setMatches(data || []);
    }
  }

  useEffect(() => {
    if (!session) return;

    if (section === 'Oyuncular' || section === 'Maçlar') {
      loadPlayers();
    }

    if (section === 'Sahalar' || section === 'Maçlar') {
      loadVenues();
    }

    if (section === 'Maçlar') {
      loadMatches();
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
    } else {
      setFirstName('');
      setLastName('');
      setIsGuest(false);
      setMessage('Oyuncu başarıyla eklendi.');
      await loadPlayers();
    }

    setLoading(false);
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

  function resetVenueForm() {
    setVenueName('');
    setVenueAddress('');
    setMapsUrl('');
    setLatitude('');
    setLongitude('');
    setEditingVenue(null);
  }

  function startEditingVenue(venue) {
    setEditingVenue(venue);
    setVenueName(venue.name || '');
    setVenueAddress(venue.address || '');
    setMapsUrl(venue.maps_url || '');
    setLatitude(
      venue.latitude != null ? String(venue.latitude) : ''
    );
    setLongitude(
      venue.longitude != null ? String(venue.longitude) : ''
    );
    setMessage('');
  }

  async function addVenue(event) {
    event.preventDefault();

    if (!supabase || !session) return;

    if (!venueName.trim()) {
      setMessage('Saha adı zorunludur.');
      return;
    }

    if (
      (latitude.trim() && !longitude.trim()) ||
      (!latitude.trim() && longitude.trim())
    ) {
      setMessage('Enlem ve boylam birlikte girilmelidir.');
      return;
    }

    if (
      (latitude.trim() && !Number.isFinite(Number(latitude))) ||
      (longitude.trim() && !Number.isFinite(Number(longitude)))
    ) {
      setMessage('Koordinat bilgileri geçerli sayı olmalıdır.');
      return;
    }

    setLoading(true);
    setMessage('');

    const { error } = await supabase.from('venues').insert({
      league_id: LEAGUE_ID,
      name: venueName.trim(),
      address: venueAddress.trim() || null,
      maps_url: mapsUrl.trim() || null,
      latitude: latitude.trim() ? Number(latitude) : null,
      longitude: longitude.trim() ? Number(longitude) : null
    });

    if (error) {
      setMessage(`Saha eklenemedi: ${error.message}`);
    } else {
      resetVenueForm();
      setMessage('Saha başarıyla eklendi.');
      await loadVenues();
    }

    setLoading(false);
  }

  async function saveVenueEdits(event) {
    event.preventDefault();

    if (!supabase || !session || !editingVenue) return;

    if (!venueName.trim()) {
      setMessage('Saha adı zorunludur.');
      return;
    }

    if (
      (latitude.trim() && !longitude.trim()) ||
      (!latitude.trim() && longitude.trim())
    ) {
      setMessage('Enlem ve boylam birlikte girilmelidir.');
      return;
    }

    if (
      (latitude.trim() && !Number.isFinite(Number(latitude))) ||
      (longitude.trim() && !Number.isFinite(Number(longitude)))
    ) {
      setMessage('Koordinat bilgileri geçerli sayı olmalıdır.');
      return;
    }

    setLoading(true);
    setMessage('');

    const { error } = await supabase
      .from('venues')
      .update({
        name: venueName.trim(),
        address: venueAddress.trim() || null,
        maps_url: mapsUrl.trim() || null,
        latitude: latitude.trim() ? Number(latitude) : null,
        longitude: longitude.trim() ? Number(longitude) : null
      })
      .eq('id', editingVenue.id)
      .eq('league_id', LEAGUE_ID);

    if (error) {
      setMessage(`Saha güncellenemedi: ${error.message}`);
    } else {
      resetVenueForm();
      setMessage('Saha bilgileri başarıyla güncellendi.');
      await loadVenues();
      await loadMatches();
    }

    setLoading(false);
  }

  async function deleteVenue(venue) {
    if (!supabase || !session) return;

    setLoading(true);
    setMessage('');

    // Önce bu sahaya bağlı maç olup olmadığını kontrol et.
    const { count, error: checkError } = await supabase
      .from('matches')
      .select('id', { count: 'exact', head: true })
      .eq('venue_id', venue.id);

    if (checkError) {
      setMessage(`Maç kontrolü yapılamadı: ${checkError.message}`);
      setLoading(false);
      return;
    }

    if (count > 0) {
      setMessage(
        `Bu sahaya bağlı ${count} maç kaydı bulundu. Maç kayıtları korunması için saha silinmedi.`
      );
      setLoading(false);
      return;
    }

    const confirmed = window.confirm(
      `"${venue.name}" sahasını silmek istediğine emin misin? Bu işlem geri alınamaz.`
    );

    if (!confirmed) {
      setLoading(false);
      return;
    }

    const { error } = await supabase
      .from('venues')
      .delete()
      .eq('id', venue.id)
      .eq('league_id', LEAGUE_ID);

    if (error) {
      setMessage(`Saha silinemedi: ${error.message}`);
    } else {
      if (selectedVenue === venue.id) {
        setSelectedVenue('');
      }

      if (editingVenue?.id === venue.id) {
        resetVenueForm();
      }

      setMessage('Saha başarıyla silindi.');
      await loadVenues();
    }

    setLoading(false);
  }

  function toggleSelectedPlayer(playerId) {
    setSelectedPlayers(previous =>
      previous.includes(playerId)
        ? previous.filter(id => id !== playerId)
        : [...previous, playerId]
    );
  }

  async function addMatch(event) {
    event.preventDefault();

    if (!supabase || !session) return;

    if (!matchDate || !startTime || !selectedVenue) {
      setMessage('Maç tarihi, saati ve sahası zorunludur.');
      return;
    }

    if (endTime && endTime <= startTime) {
      setMessage('Bitiş saati başlangıç saatinden sonra olmalıdır.');
      return;
    }

    setLoading(true);
    setMessage('');

    const { data: newMatch, error } = await supabase
      .from('matches')
      .insert({
        league_id: LEAGUE_ID,
        season_id: selectedPeriod || null,
        venue_id: selectedVenue,
        match_date: matchDate,
        start_time: startTime,
        end_time: endTime || null,
        description: description.trim() || null,
        status: 'planned'
      })
      .select('id')
      .single();

    if (error) {
      setMessage(`Maç oluşturulamadı: ${error.message}`);
      setLoading(false);
      return;
    }

    if (selectedPlayers.length > 0) {
      const rows = selectedPlayers.map(playerId => ({
        match_id: newMatch.id,
        player_id: playerId
      }));

      const { error: playerError } = await supabase
        .from('match_players')
        .insert(rows);

      if (playerError) {
        setMessage(
          `Maç oluşturuldu ancak oyuncular eklenemedi: ${playerError.message}`
        );
      } else {
        setMessage('Maç ve oyuncu katılımları başarıyla kaydedildi.');
      }
    } else {
      setMessage('Maç başarıyla oluşturuldu.');
    }

    setMatchDate('');
    setStartTime('');
    setEndTime('');
    setDescription('');
    setSelectedPlayers([]);
    await loadMatches();

    setLoading(false);
  }

  async function loadWeather(match) {
    const venue = match.venues;

    if (
      venue?.latitude == null ||
      venue?.longitude == null
    ) {
      setMessage('Hava durumu için sahanın enlem ve boylam bilgileri gerekli.');
      return;
    }

    setWeatherLoading(previous => ({
      ...previous,
      [match.id]: true
    }));

    try {
      const params = new URLSearchParams({
        latitude: venue.latitude,
        longitude: venue.longitude,
        hourly: 'temperature_2m,precipitation_probability,precipitation,wind_speed_10m,weather_code',
        timezone: 'auto',
        forecast_days: '16'
      });

      const response = await fetch(
        `https://api.open-meteo.com/v1/forecast?${params.toString()}`
      );

      if (!response.ok) {
        throw new Error('Hava durumu servisine ulaşılamadı.');
      }

      const result = await response.json();
      const target = `${match.match_date}T${match.start_time.slice(0, 5)}`;
      const index = result.hourly.time.indexOf(target);

      if (index === -1) {
        setWeatherByMatch(previous => ({
          ...previous,
          [match.id]: {
            unavailable: true,
            text: 'Bu tarih için saatlik tahmin henüz mevcut değil.'
          }
        }));
      } else {
        const code = result.hourly.weather_code[index];

        const descriptions = {
          0: 'Açık',
          1: 'Az bulutlu',
          2: 'Parçalı bulutlu',
          3: 'Kapalı',
          45: 'Sisli',
          48: 'Yoğun sis',
          51: 'Hafif çisenti',
          53: 'Çisenti',
          55: 'Yoğun çisenti',
          61: 'Hafif yağmur',
          63: 'Yağmur',
          65: 'Kuvvetli yağmur',
          71: 'Hafif kar',
          73: 'Kar',
          75: 'Kuvvetli kar',
          80: 'Sağanak',
          81: 'Sağanak yağış',
          82: 'Kuvvetli sağanak',
          95: 'Gök gürültülü fırtına',
          96: 'Dolu ihtimali',
          99: 'Kuvvetli fırtına'
        };

        setWeatherByMatch(previous => ({
          ...previous,
          [match.id]: {
            unavailable: false,
            description: descriptions[code] || 'Değişken hava',
            temperature: result.hourly.temperature_2m[index],
            rainChance: result.hourly.precipitation_probability[index],
            precipitation: result.hourly.precipitation[index],
            wind: result.hourly.wind_speed_10m[index]
          }
        }));
      }
    } catch (error) {
      setWeatherByMatch(previous => ({
        ...previous,
        [match.id]: {
          unavailable: true,
          text: error.message
        }
      }));
    }

    setWeatherLoading(previous => ({
      ...previous,
      [match.id]: false
    }));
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
    setVenues([]);
    setMatches([]);
    setEditingPlayer(null);
    setEditingVenue(null);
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
            onClick={() => {
              setSection(item);
              setMessage('');
            }}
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

            <p className="muted">Supabase Auth e-posta/şifre girişi.</p>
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
                <span>Maçlar</span>
                <b>{matches.length}</b>
                <small>Maç kayıtları</small>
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
                      <p>{player.is_guest ? 'Misafir oyuncu' : 'Normal oyuncu'}</p>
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
        ) : section === 'Sahalar' ? (
          <section className="panel">
            <h2>Saha yönetimi</h2>

            {!session ? (
              <p>Saha yönetimi için giriş yapmalısın.</p>
            ) : (
              <>
                <form onSubmit={editingVenue ? saveVenueEdits : addVenue}>
                  <h3>{editingVenue ? 'Sahayı düzenle' : 'Yeni saha ekle'}</h3>

                  <label>
                    Saha adı
                    <input
                      value={venueName}
                      onChange={e => setVenueName(e.target.value)}
                      placeholder="Örn. EPP Halı Saha"
                      required
                    />
                  </label>

                  <label>
                    Adres
                    <input
                      value={venueAddress}
                      onChange={e => setVenueAddress(e.target.value)}
                      placeholder="Sahanın açık adresi"
                    />
                  </label>

                  <label>
                    Google Maps bağlantısı
                    <input
                      type="url"
                      value={mapsUrl}
                      onChange={e => setMapsUrl(e.target.value)}
                      placeholder="https://maps.google.com/..."
                    />
                  </label>

                  <label>
                    Enlem (latitude)
                    <input
                      type="number"
                      step="any"
                      value={latitude}
                      onChange={e => setLatitude(e.target.value)}
                      placeholder="Örn. 40.98"
                    />
                  </label>

                  <label>
                    Boylam (longitude)
                    <input
                      type="number"
                      step="any"
                      value={longitude}
                      onChange={e => setLongitude(e.target.value)}
                      placeholder="Örn. 29.12"
                    />
                  </label>

                  <p className="muted">
                    Hava durumu için enlem ve boylam bilgileri gereklidir.
                  </p>

                  <button className="primary" disabled={loading}>
                    {loading
                      ? 'Kaydediliyor…'
                      : editingVenue
                        ? 'Saha değişikliklerini kaydet'
                        : 'Sahayı kaydet'}
                  </button>

                  {editingVenue && (
                    <button
                      type="button"
                      onClick={resetVenueForm}
                      disabled={loading}
                    >
                      Düzenlemeyi iptal et
                    </button>
                  )}
                </form>

                <div className="player-list">
                  <h3>Kayıtlı sahalar</h3>

                  {venues.length === 0 ? (
                    <p>Henüz saha kaydı yok.</p>
                  ) : (
                    venues.map(venue => (
                      <article className="tile" key={venue.id}>
                        <strong>{venue.name}</strong>
                        <p>{venue.address || 'Adres belirtilmedi'}</p>

                        {venue.maps_url && (
                          <p>
                            <a
                              href={venue.maps_url}
                              target="_blank"
                              rel="noreferrer"
                            >
                              Haritada aç
                            </a>
                          </p>
                        )}

                        <small>
                          {venue.latitude != null && venue.longitude != null
                            ? 'Konum bilgisi kayıtlı'
                            : 'Hava durumu için koordinat bekleniyor'}
                        </small>

                        <div>
                          <button
                            type="button"
                            onClick={() => startEditingVenue(venue)}
                            disabled={loading}
                          >
                            Düzenle
                          </button>

                          <button
                            type="button"
                            onClick={() => deleteVenue(venue)}
                            disabled={loading}
                          >
                            Sil
                          </button>
                        </div>
                      </article>
                    ))
                  )}
                </div>
              </>
            )}
          </section>
        ) : section === 'Maçlar' ? (
          <section className="panel">
            <h2>Maç yönetimi</h2>

            {!session ? (
              <p>Maç yönetimi için giriş yapmalısın.</p>
            ) : (
              <>
                <form onSubmit={addMatch}>
                  <h3>Yeni maç oluştur</h3>

                  <label>
                    Maç tarihi
                    <input
                      type="date"
                      value={matchDate}
                      onChange={e => setMatchDate(e.target.value)}
                      required
                    />
                  </label>

                  <label>
                    Başlangıç saati
                    <input
                      type="time"
                      value={startTime}
                      onChange={e => setStartTime(e.target.value)}
                      required
                    />
                  </label>

                  <label>
                    Bitiş saati
                    <input
                      type="time"
                      value={endTime}
                      onChange={e => setEndTime(e.target.value)}
                    />
                  </label>

                  <label>
                    Saha
                    <select
                      value={selectedVenue}
                      onChange={e => setSelectedVenue(e.target.value)}
                      required
                    >
                      <option value="">Saha seç</option>
                      {venues.map(venue => (
                        <option key={venue.id} value={venue.id}>
                          {venue.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label>
                    Sezon
                    <select
                      value={selectedPeriod}
                      onChange={e => setSelectedPeriod(e.target.value)}
                    >
                      <option value="">Sezon seçilmedi</option>
                      {periods.map(period => (
                        <option key={period.id} value={period.id}>
                          {period.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label>
                    Açıklama
                    <textarea
                      value={description}
                      onChange={e => setDescription(e.target.value)}
                      placeholder="Maçla ilgili notlar..."
                    />
                  </label>

                  <h3>Maça katılacak oyuncular</h3>

                  {players.filter(player => player.is_active).length === 0 ? (
                    <p>Önce aktif oyuncu eklemelisin.</p>
                  ) : (
                    players
                      .filter(player => player.is_active)
                      .map(player => (
                        <label key={player.id}>
                          <input
                            type="checkbox"
                            checked={selectedPlayers.includes(player.id)}
                            onChange={() => toggleSelectedPlayer(player.id)}
                          />
                          {player.first_name} {player.last_name}
                        </label>
                      ))
                  )}

                  <p className="muted">
                    Seçilen oyuncu sayısı: {selectedPlayers.length}
                  </p>

                  <button
                    className="primary"
                    disabled={loading || venues.length === 0}
                  >
                    {loading ? 'Kaydediliyor…' : 'Maçı oluştur'}
                  </button>

                  {venues.length === 0 && (
                    <p className="muted">
                      Maç oluşturmak için önce Saha Yönetimi bölümünden saha eklemelisin.
                    </p>
                  )}
                </form>

                <div className="player-list">
                  <h3>Maç takvimi</h3>

                  {matches.length === 0 ? (
                    <p>Henüz maç kaydı yok.</p>
                  ) : (
                    matches.map(match => (
                      <article className="tile" key={match.id}>
                        <strong>{match.venues?.name || 'Saha bilgisi yok'}</strong>
                        <p>Tarih: {match.match_date}</p>
                        <p>
                          Saat: {match.start_time?.slice(0, 5)}
                          {match.end_time
                            ? ` - ${match.end_time.slice(0, 5)}`
                            : ''}
                        </p>
                        <p>Durum: {statusText(match.status)}</p>

                        {match.description && <p>{match.description}</p>}

                        {match.venues?.maps_url && (
                          <p>
                            <a
                              href={match.venues.maps_url}
                              target="_blank"
                              rel="noreferrer"
                            >
                              Saha konumunu haritada aç
                            </a>
                          </p>
                        )}

                        <button
                          type="button"
                          onClick={() => loadWeather(match)}
                          disabled={weatherLoading[match.id]}
                        >
                          {weatherLoading[match.id]
                            ? 'Hava durumu alınıyor…'
                            : 'Maç saati hava durumunu göster'}
                        </button>

                        {weatherByMatch[match.id] && (
                          <div className="notice">
                            {weatherByMatch[match.id].unavailable ? (
                              <p>{weatherByMatch[match.id].text}</p>
                            ) : (
                              <>
                                <strong>
                                  {weatherByMatch[match.id].description}
                                </strong>
                                <p>
                                  Sıcaklık: {weatherByMatch[match.id].temperature} °C
                                </p>
                                <p>
                                  Yağış ihtimali: {weatherByMatch[match.id].rainChance ?? 'Bilinmiyor'}%
                                </p>
                                <p>
                                  Yağış miktarı: {weatherByMatch[match.id].precipitation} mm
                                </p>
                                <p>
                                  Rüzgâr: {weatherByMatch[match.id].wind} km/sa
                                </p>
                                <small>
                                  Saatlik tahmin; maç saati için gösterilir.
                                </small>
                              </>
                            )}
                          </div>
                        )}
                      </article>
                    ))
                  )}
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
