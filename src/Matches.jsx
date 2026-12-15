import React, { useEffect, useRef, useState } from 'react';
import { supabase } from './supabase';

const LEAGUE_ID = '58864905-5ba1-4a6c-83fb-5204b7879718';

const emptyForm = {
  match_date: '',
  start_time: '',
  end_time: '',
  venue_id: '',
  season_id: '',
  description: '',
  team_a_name: 'A Takımı',
  team_b_name: 'B Takımı',
  score_a: '',
  score_b: '',
  status: 'planned'
};

const attendanceOptions = {
  pending: 'Belirlenmedi',
  attended: 'Katıldı',
  excused: 'Mazeretli',
  unexcused: 'Mazeretsiz'
};

const statusLabels = {
  planned: 'Planlandı',
  completed: 'Tamamlandı',
  cancelled: 'İptal edildi'
};

function checkResult(result) {
  if (result.error) throw result.error;
  return result.data;
}

function mapLink(venue) {
  if (!venue) return null;
  const search = query => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(query);
  const latitude = Number(venue.latitude);
  const longitude = Number(venue.longitude);
  if (venue.latitude != null && venue.longitude != null &&
      String(venue.latitude).trim() !== '' && String(venue.longitude).trim() !== '' &&
      Number.isFinite(latitude) && Number.isFinite(longitude) &&
      Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180) {
    return search(`${latitude},${longitude}`);
  }
  const address = [venue.name, venue.address].filter(value => typeof value === 'string' && value.trim()).join(', ');
  if (address) return search(address);
  try {
    const url = new URL(venue.maps_url);
    if (url.protocol === 'https:') return url.href;
  } catch {
    // Geçersiz bağlantı gösterilmez.
  }
  return null;
}

export default function Matches({
  session,
  isAdmin = false,
  isMainAdmin = false
}) {
  const formRef = useRef(null);
  const [matches, setMatches] = useState([]);
  const [players, setPlayers] = useState([]);
  const [venues, setVenues] = useState([]);
  const [periods, setPeriods] = useState([]);
  const [form, setForm] = useState({ ...emptyForm });
  const [roster, setRoster] = useState({});
  const [editingMatch, setEditingMatch] = useState(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [weather, setWeather] = useState({});
  const [weatherLoading, setWeatherLoading] = useState({});
  const [expandedMatch, setExpandedMatch] = useState(null);
  const [matchDetails, setMatchDetails] = useState(null);

  async function fetchAll() {
    const results = await Promise.all([
      supabase
        .from('matches')
        .select(`
          *,
          venues (
            name,
            address,
            maps_url,
            latitude,
            longitude
          )
        `)
        .eq('league_id', LEAGUE_ID)
        .order('match_date', { ascending: false }),

      supabase
        .from('players')
        .select('id, first_name, last_name, is_active, is_guest')
        .eq('league_id', LEAGUE_ID)
        .order('first_name'),

      supabase
        .from('venues')
        .select('*')
        .eq('league_id', LEAGUE_ID)
        .order('name'),

      supabase
        .from('league_periods')
        .select('id, name, status, start_date, end_date')
        .eq('league_id', LEAGUE_ID)
        .order('created_at', { ascending: false })
    ]);

    return results.map(checkResult);
  }

  function applyData(data) {
    const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const group = match => match.status === 'planned' ? (match.match_date >= today ? 0 : 1) : 2;
    const key = match => (match.match_date || '') + 'T' + (match.start_time || '');
    setMatches([...(data[0] || [])].sort((a,b) => group(a) - group(b) || (group(a) === 0 ? key(a).localeCompare(key(b)) : key(b).localeCompare(key(a)))));
    setPlayers(data[1] || []);
    setVenues(data[2] || []);
    setPeriods(data[3] || []);
  }

  async function refresh() {
    applyData(await fetchAll());
  }

  useEffect(() => {
    let cancelled = false;

    setMatches([]);
    setPlayers([]);
    setVenues([]);
    setPeriods([]);
    setWeather({});
    setWeatherLoading({});
    setExpandedMatch(null);
    setMatchDetails(null);
    setEditingMatch(null);
    setForm({ ...emptyForm });
    setRoster({});
    setMessage('');
    setLoading(false);

    if (!supabase || !session) return;

    async function initialize() {
      setLoading(true);

      try {
        const data = await fetchAll();
        if (!cancelled) applyData(data);
      } catch (error) {
        if (!cancelled) {
          setMessage(`Veriler yüklenemedi: ${error.message}`);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    initialize();

    return () => {
      cancelled = true;
    };
  }, [session?.user?.id]);

  function changeField(key, value) {
    if (key === 'status' && form.status === 'completed' && value !== 'completed') {
      if (!window.confirm('Skor, gol ve asist bilgileri sıfırlanacak. Devam edilsin mi?')) return;
      setRoster(previous => Object.fromEntries(Object.entries(previous).map(
        ([id, item]) => [id, { ...item, goals: 0, assists: 0, attendance_status: 'pending' }]
      )));
      setForm(previous => ({ ...previous, status: value, score_a: '', score_b: '' }));
      return;
    }
    setForm(previous => ({
      ...previous,
      [key]: value
    }));
  }

  function resetForm() {
    const activePeriod = periods.find(
      period => period.status === 'active'
    );

    setForm({
      ...emptyForm,
      season_id: activePeriod?.id || ''
    });

    setRoster({});
    setEditingMatch(null);
  }

  function togglePlayer(playerId) {
    const existing = roster[playerId];
    if (existing && (Number(existing.goals) > 0 || Number(existing.assists) > 0)) {
      setMessage('Gol veya asist kaydı olan oyuncuyu çıkarmadan önce istatistiklerini düzeltin.');
      return;
    }
    setRoster(previous => {
      const next = { ...previous };

      if (next[playerId]) {
        delete next[playerId];
      } else {
        const aCount = Object.values(next).filter(
          item => item.team === 'A'
        ).length;

        const bCount = Object.values(next).filter(
          item => item.team === 'B'
        ).length;

        next[playerId] = {
          team: aCount <= bCount ? 'A' : 'B',
          attendance_status: 'pending',
          goals: 0,
          assists: 0
        };
      }

      return next;
    });
  }

  function updateRoster(playerId, field, value) {
    const item = roster[playerId];
    if (!item) return;
    const clearStats = field === 'attendance_status' && value !== 'attended';
    if (clearStats && (Number(item.goals) > 0 || Number(item.assists) > 0) &&
        !window.confirm('Bu oyuncunun gol ve asist bilgileri sıfırlanacak. Devam edilsin mi?')) return;
    setRoster(previous => ({
      ...previous,
      [playerId]: {
        ...previous[playerId],
        [field]: value,
        ...(clearStats ? { goals: 0, assists: 0 } : {})
      }
    }));
  }

  async function fetchDetails(matchId) {
    const results = await Promise.all([
      supabase
        .from('match_players')
        .select('player_id, team, attendance_status')
        .eq('match_id', matchId),

      supabase
        .from('match_goals')
        .select('player_id, goal_count')
        .eq('match_id', matchId),

      supabase
        .from('match_assists')
        .select('player_id, assist_count')
        .eq('match_id', matchId),

      supabase
        .from('player_ratings')
        .select('id')
        .eq('match_id', matchId)
    ]);

    const [members, goals, assists, ratings] =
      results.map(checkResult);

    return {
      members: members || [],
      goals: goals || [],
      assists: assists || [],
      ratings: ratings || []
    };
  }

  async function startEditing(match) {
    if (!isAdmin || loading) return;

    setLoading(true);
    setMessage('');

    try {
      const details = await fetchDetails(match.id);
      const nextRoster = {};

      details.members.forEach(member => {
        nextRoster[member.player_id] = {
          team: member.team,
          attendance_status:
            member.attendance_status || 'pending',
          goals: details.goals.find(
            item => item.player_id === member.player_id
          )?.goal_count || 0,
          assists: details.assists.find(
            item => item.player_id === member.player_id
          )?.assist_count || 0
        };
      });

      setForm({
        match_date: match.match_date || '',
        start_time: match.start_time?.slice(0, 5) || '',
        end_time: match.end_time?.slice(0, 5) || '',
        venue_id: match.venue_id || '',
        season_id: match.season_id || '',
        description: match.description || '',
        team_a_name: match.team_a_name || 'A Takımı',
        team_b_name: match.team_b_name || 'B Takımı',
        score_a: match.score_a ?? '',
        score_b: match.score_b ?? '',
        status: match.status || 'planned'
      });

      setRoster(nextRoster);
      setEditingMatch(match);

      requestAnimationFrame(() => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  function validateForm() {
    if (
      !form.match_date ||
      !form.start_time ||
      !form.venue_id
    ) {
      throw new Error(
        'Maç tarihi, saati ve sahası zorunludur.'
      );
    }

    const entries = Object.entries(roster);

    for (const [, item] of entries) {
      if (
        !Number.isInteger(Number(item.goals)) ||
        Number(item.goals) < 0 ||
        !Number.isInteger(Number(item.assists)) ||
        Number(item.assists) < 0
      ) {
        throw new Error(
          'Gol ve asist sayıları negatif olmayan tam sayı olmalıdır.'
        );
      }

      if (
        (Number(item.goals) > 0 ||
          Number(item.assists) > 0) &&
        item.attendance_status !== 'attended'
      ) {
        throw new Error(
          'Gol veya asist girilen oyuncunun katılım durumu Katıldı olmalıdır.'
        );
      }
    }

    if (form.status !== 'completed') {
      if (
        entries.some(([, item]) =>
          Number(item.goals) > 0 ||
          Number(item.assists) > 0
        )
      ) {
        throw new Error(
          'Gol ve asistler tamamlanan maçlara kaydedilmelidir.'
        );
      }

      return;
    }

    if (!form.season_id) {
      throw new Error(
        'Tamamlanan maç için sezon seçilmelidir.'
      );
    }

    if (form.score_a === '' || form.score_b === '') {
      throw new Error('Maç skoru girilmelidir.');
    }

    const scoreA = Number(form.score_a);
    const scoreB = Number(form.score_b);

    if (
      !Number.isInteger(scoreA) ||
      !Number.isInteger(scoreB) ||
      scoreA < 0 ||
      scoreB < 0
    ) {
      throw new Error('Maç skoru geçersiz.');
    }

    if (!entries.length) {
      throw new Error('Maç kadrosu boş olamaz.');
    }

    if (
      entries.some(([, item]) =>
        item.attendance_status === 'pending'
      )
    ) {
      throw new Error(
        'Bütün oyuncuların katılım durumunu belirleyin.'
      );
    }

    const attendedA = entries.filter(
      ([, item]) =>
        item.team === 'A' &&
        item.attendance_status === 'attended'
    );

    const attendedB = entries.filter(
      ([, item]) =>
        item.team === 'B' &&
        item.attendance_status === 'attended'
    );

    if (!attendedA.length || !attendedB.length) {
      throw new Error(
        'Her iki takımda da maça katılan oyuncu bulunmalıdır.'
      );
    }

    const goalsA = attendedA.reduce(
      (sum, [, item]) => sum + Number(item.goals),
      0
    );

    const goalsB = attendedB.reduce(
      (sum, [, item]) => sum + Number(item.goals),
      0
    );

    if (goalsA > scoreA || goalsB > scoreB) {
      throw new Error(
        'Oyuncuların gol toplamı takım skorunu aşamaz.'
      );
    }
    const assistsA = attendedA.reduce((sum, [, item]) => sum + Number(item.assists), 0);
    const assistsB = attendedB.reduce((sum, [, item]) => sum + Number(item.assists), 0);
    if (assistsA > scoreA || assistsB > scoreB) {
      throw new Error('Oyuncuların asist toplamı takım skorunu aşamaz.');
    }
  }

  async function saveMatch(event) {
    event.preventDefault();
    if (!session || !isAdmin || loading) return;
    setLoading(true);
    setMessage('');
    let saved = false;
    try {
      validateForm();
      const payload = {
        match_date: form.match_date,
        start_time: form.start_time,
        end_time: form.end_time || null,
        venue_id: form.venue_id,
        season_id: form.season_id || null,
        description: form.description.trim() || null,
        team_a_name: form.team_a_name.trim() || 'A Takımı',
        team_b_name: form.team_b_name.trim() || 'B Takımı',
        score_a: form.status === 'completed' ? Number(form.score_a) : null,
        score_b: form.status === 'completed' ? Number(form.score_b) : null,
        status: form.status
      };
      const rosterPayload = Object.entries(roster).map(([playerId, item]) => ({
        player_id: playerId,
        team: item.team,
        attendance_status: item.attendance_status,
        goals: Number(item.goals),
        assists: Number(item.assists),
        goal_count: Number(item.goals),
        assist_count: Number(item.assists)
      }));
      checkResult(await supabase.rpc('save_match_atomic', {
        p_league_id: LEAGUE_ID,
        p_match_id: editingMatch?.id || null,
        p_match: payload,
        p_roster: rosterPayload
      }));
      saved = true;
      resetForm();
      setExpandedMatch(null);
      setMatchDetails(null);
      setWeather({});
      setMessage('Maç bilgileri başarıyla kaydedildi.');
      await refresh();
    } catch (error) {
      setMessage(saved
        ? `Maç kaydedildi ancak liste yenilenemedi: ${error.message}`
        : `Maç kaydedilemedi: ${error.message}`);
    } finally {
      setLoading(false);
    }
  }

  async function deleteMatch(match) {
    if (!session || !isAdmin || loading) return;
    if (match.status === 'completed' && !isMainAdmin) {
      setMessage('Tamamlanan maçları yalnızca ana yönetici silebilir.');
      return;
    }
    const warning = match.status === 'completed'
      ? 'Bu maçın kadrosu, gol, asist ve değerlendirme kayıtları da silinebilir. İşlem geri alınamaz. '
      : '';
    if (!window.confirm(`${warning}${match.match_date} tarihli maç silinsin mi?`)) return;
    setLoading(true);
    setMessage('');
    let deleted = false;
    try {
      checkResult(await supabase.rpc('delete_match_atomic', {
        p_league_id: LEAGUE_ID,
        p_match_id: match.id
      }));
      deleted = true;
      if (editingMatch?.id === match.id) resetForm();
      setExpandedMatch(null);
      setMatchDetails(null);
      setMessage('Maç başarıyla silindi.');
      await refresh();
    } catch (error) {
      setMessage(deleted
        ? `Maç silindi ancak liste yenilenemedi: ${error.message}`
        : `Maç silinemedi: ${error.message}`);
    } finally {
      setLoading(false);
    }
  }

  async function showDetails(match) {
    if (expandedMatch === match.id) {
      setExpandedMatch(null);
      setMatchDetails(null);
      return;
    }

    setLoading(true);
    setMessage('');

    try {
      setMatchDetails(await fetchDetails(match.id));
      setExpandedMatch(match.id);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  async function loadWeather(match) {
    const venue = match.venues;

    if (
      venue?.latitude == null ||
      venue?.longitude == null
    ) {
      setMessage(
        'Hava tahmini için sahanın koordinatları gerekli.'
      );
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
        hourly:
          'temperature_2m,precipitation_probability,' +
          'precipitation,wind_speed_10m,weather_code',
        timezone: 'Europe/Istanbul',
        forecast_days: '16'
      });

      const response = await fetch(
        `https://api.open-meteo.com/v1/forecast?${params}`
      );

      if (!response.ok) {
        throw new Error('Hava durumu servisine ulaşılamadı.');
      }

      const data = await response.json();

      const target =
        `${match.match_date}T${match.start_time.slice(0, 2)}:00`;

      const index = data.hourly?.time?.indexOf(target) ?? -1;

      if (index < 0) {
        throw new Error(
          'Bu maç tarihi için tahmin henüz mevcut değil.'
        );
      }

      const codes = {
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
        95: 'Gök gürültülü fırtına'
      };

      setWeather(previous => ({
        ...previous,
        [match.id]: {
          description:
            codes[data.hourly.weather_code[index]] ||
            'Değişken hava',
          temperature:
            data.hourly.temperature_2m[index],
          rain:
            data.hourly.precipitation_probability[index],
          precipitation:
            data.hourly.precipitation[index],
          wind:
            data.hourly.wind_speed_10m[index]
        }
      }));
    } catch (error) {
      setWeather(previous => ({
        ...previous,
        [match.id]: { error: error.message }
      }));
    } finally {
      setWeatherLoading(previous => ({
        ...previous,
        [match.id]: false
      }));
    }
  }

  function playerName(id) {
    const player = players.find(item => item.id === id);

    return player
      ? `${player.first_name} ${player.last_name}`
      : 'Oyuncu';
  }

  const teamACount = Object.values(roster).filter(
    item => item.team === 'A'
  ).length;

  const teamBCount = Object.values(roster).filter(
    item => item.team === 'B'
  ).length;

  if (!session) {
    return (
      <section className="panel">
        <h2>Maçlar</h2>
        <p>Maçları görmek için giriş yapmalısın.</p>
      </section>
    );
  }

  return (
    <section className="panel">
      <div className="panelhead">
        <h2>Maçlar</h2>
        <span className="count">
          {matches.length} maç
        </span>
      </div>

      {message && (
        <div className="notice" role="status">
          {message}
        </div>
      )}

      {isAdmin && (
        <form ref={formRef} onSubmit={saveMatch}>
          <h3>
            {editingMatch
              ? 'Maçı düzenle'
              : 'Yeni maç oluştur'}
          </h3>

          <label>
            Maç tarihi
            <input
              type="date"
              required
              value={form.match_date}
              onChange={e =>
                changeField('match_date', e.target.value)
              }
            />
          </label>

          <label>
            Başlangıç saati
            <input
              type="time"
              required
              value={form.start_time}
              onChange={e =>
                changeField('start_time', e.target.value)
              }
            />
          </label>

          <label>
            Bitiş saati
            <input
              type="time"
              value={form.end_time}
              onChange={e =>
                changeField('end_time', e.target.value)
              }
            />
          </label>

          <label>
            Saha
            <select
              required
              value={form.venue_id}
              onChange={e =>
                changeField('venue_id', e.target.value)
              }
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
              value={form.season_id}
              onChange={e =>
                changeField('season_id', e.target.value)
              }
            >
              <option value="">Sezon seç</option>
              {periods.map(period => (
                <option key={period.id} value={period.id}>
                  {period.name}
                </option>
              ))}
            </select>
          </label>

          <label>
            Maç durumu
            <select
              value={form.status}
              onChange={e =>
                changeField('status', e.target.value)
              }
            >
              <option value="planned">Planlandı</option>
              <option value="completed">Tamamlandı</option>
              <option value="cancelled">İptal edildi</option>
            </select>
          </label>

          <label>
            A takımının adı
            <input
              value={form.team_a_name}
              onChange={e =>
                changeField('team_a_name', e.target.value)
              }
            />
          </label>

          <label>
            B takımının adı
            <input
              value={form.team_b_name}
              onChange={e =>
                changeField('team_b_name', e.target.value)
              }
            />
          </label>

          {form.status === 'completed' && (
            <div className="grid">
              <label>
                {form.team_a_name} skoru
                <input
                  type="number"
                  min="0"
                  step="1"
                  required
                  value={form.score_a}
                  onChange={e =>
                    changeField('score_a', e.target.value)
                  }
                />
              </label>

              <label>
                {form.team_b_name} skoru
                <input
                  type="number"
                  min="0"
                  step="1"
                  required
                  value={form.score_b}
                  onChange={e =>
                    changeField('score_b', e.target.value)
                  }
                />
              </label>
            </div>
          )}

          <label>
            Açıklama
            <textarea
              value={form.description}
              onChange={e =>
                changeField('description', e.target.value)
              }
            />
          </label>

          <h3>Maç kadrosu</h3>

          <p>
            {form.team_a_name}: {teamACount} oyuncu
          </p>

          <p>
            {form.team_b_name}: {teamBCount} oyuncu
          </p>

          {players.filter(
            player => player.is_active || roster[player.id]
          ).map(player => {
            const item = roster[player.id];

            return (
              <article className="tile" key={player.id}>
                <label>
                  <input
                    type="checkbox"
                    checked={Boolean(item)}
                    onChange={() => togglePlayer(player.id)}
                  />
                  {player.first_name} {player.last_name}
                  {player.is_guest ? ' (Misafir)' : ''}
                </label>

                {item && (
                  <>
                    <label>
                      Takım
                      <select
                        value={item.team}
                        onChange={e =>
                          updateRoster(
                            player.id,
                            'team',
                            e.target.value
                          )
                        }
                      >
                        <option value="A">
                          {form.team_a_name}
                        </option>
                        <option value="B">
                          {form.team_b_name}
                        </option>
                      </select>
                    </label>

                    {form.status === 'completed' && (
                      <>
                        <label>
                          Katılım durumu
                          <select
                            value={item.attendance_status}
                            onChange={e =>
                              updateRoster(
                                player.id,
                                'attendance_status',
                                e.target.value
                              )
                            }
                          >
                            {Object.entries(
                              attendanceOptions
                            ).map(([value, text]) => (
                              <option
                                key={value}
                                value={value}
                              >
                                {text}
                              </option>
                            ))}
                          </select>
                        </label>

                        <label>
                          Gol
                          <input
                            type="number"
                            min="0"
                            step="1"
                            disabled={item.attendance_status !== 'attended' || loading}
                            value={item.goals}
                            onChange={e =>
                              updateRoster(
                                player.id,
                                'goals',
                                e.target.value
                              )
                            }
                          />
                        </label>

                        <label>
                          Asist
                          <input
                            type="number"
                            min="0"
                            step="1"
                            disabled={item.attendance_status !== 'attended' || loading}
                            value={item.assists}
                            onChange={e =>
                              updateRoster(
                                player.id,
                                'assists',
                                e.target.value
                              )
                            }
                          />
                        </label>
                      </>
                    )}
                  </>
                )}
              </article>
            );
          })}

          <button
            className="primary"
            type="submit"
            disabled={loading || venues.length === 0}
          >
            {loading
              ? 'İşleniyor…'
              : editingMatch
                ? 'Değişiklikleri kaydet'
                : 'Maçı oluştur'}
          </button>

          {editingMatch && (
            <button
              type="button"
              onClick={resetForm}
              disabled={loading}
            >
              Düzenlemeyi iptal et
            </button>
          )}
        </form>
      )}

      <div className="player-list">
        <h3>Maç takvimi</h3>

        {matches.length === 0 && (
          <p>
            {loading
              ? 'Maçlar yükleniyor…'
              : 'Henüz maç kaydı yok.'}
          </p>
        )}

        {matches.map((match, index) => (
          <article className="tile" key={match.id}>
            {index === 0 && match.status === 'planned' && match.match_date >= new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Istanbul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()) && <strong className="epp-current-match">Güncel maç</strong>}
            <h3>
              {match.venues?.name || 'Saha belirtilmedi'}
            </h3>

            <p>Tarih: {match.match_date}</p>

            <p>
              Saat: {match.start_time?.slice(0, 5)}
              {match.end_time
                ? ` - ${match.end_time.slice(0, 5)}`
                : ''}
            </p>

            <p>
              Durum: {
                statusLabels[match.status] || match.status
              }
            </p>

            <strong>
              {match.team_a_name}
              {' '}
              {match.score_a ?? '-'}
              {' : '}
              {match.score_b ?? '-'}
              {' '}
              {match.team_b_name}
            </strong>

            {match.description && (
              <p>{match.description}</p>
            )}

            {mapLink(match.venues) && (
              <p>
                <a
                  href={mapLink(match.venues)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Saha konumunu haritada aç
                </a>
              </p>
            )}

            <div className="actions">
              <button
                type="button"
                onClick={() => showDetails(match)}
                disabled={loading}
              >
                {expandedMatch === match.id
                  ? 'Detayları kapat'
                  : 'Maç detayları'}
              </button>

              {isAdmin && (
                <>
                  <button
                    type="button"
                    onClick={() => startEditing(match)}
                    disabled={loading}
                  >
                    Düzenle
                  </button>

                  {(match.status !== 'completed' || isMainAdmin) && (
                    <button
                      type="button"
                      className="danger"
                      onClick={() => deleteMatch(match)}
                      disabled={loading}
                    >
                      Sil
                    </button>
                  )}
                </>
              )}

              <button
                type="button"
                onClick={() => loadWeather(match)}
                disabled={weatherLoading[match.id]}
              >
                {weatherLoading[match.id]
                  ? 'Tahmin alınıyor…'
                  : 'Hava durumu'}
              </button>
            </div>

            {expandedMatch === match.id && matchDetails && (
              <div className="grid">
                {['A', 'B'].map(team => (
                  <section className="panel" key={team}>
                    <h3>
                      {team === 'A'
                        ? match.team_a_name
                        : match.team_b_name}
                    </h3>

                    {matchDetails.members
                      .filter(member => member.team === team)
                      .map(member => (
                        <div key={member.player_id}>
                          <strong>
                            {playerName(member.player_id)}
                          </strong>

                          <p>
                            {attendanceOptions[
                              member.attendance_status
                            ] || 'Belirlenmedi'}
                          </p>

                          {match.status === 'completed' && (
                            <p>
                              Gol: {
                                matchDetails.goals.find(
                                  item =>
                                    item.player_id ===
                                    member.player_id
                                )?.goal_count || 0
                              }
                              {' | Asist: '}
                              {
                                matchDetails.assists.find(
                                  item =>
                                    item.player_id ===
                                    member.player_id
                                )?.assist_count || 0
                              }
                            </p>
                          )}
                        </div>
                      ))}
                  </section>
                ))}
              </div>
            )}

            {weather[match.id] && (
              <div className="notice">
                {weather[match.id].error ? (
                  <p>{weather[match.id].error}</p>
                ) : (
                  <>
                    <strong>
                      {weather[match.id].description}
                    </strong>

                    <p>
                      Sıcaklık: {
                        weather[match.id].temperature
                      } °C
                    </p>

                    <p>
                      Yağış ihtimali: {
                        weather[match.id].rain ?? 'Bilinmiyor'
                      }%
                    </p>

                    <p>
                      Yağış miktarı: {
                        weather[match.id].precipitation
                      } mm
                    </p>

                    <p>
                      Rüzgâr: {
                        weather[match.id].wind
                      } km/sa
                    </p>
                  </>
                )}
              </div>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}