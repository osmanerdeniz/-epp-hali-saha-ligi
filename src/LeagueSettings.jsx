import React, { useEffect, useState } from 'react';
import { supabase } from './supabase';

const LEAGUE_ID = '58864905-5ba1-4a6c-83fb-5204b7879718';

const emptySeason = {
  name: '',
  start_date: '',
  end_date: '',
  status: 'planned'
};

const days = [
  'Pazartesi',
  'Salı',
  'Çarşamba',
  'Perşembe',
  'Cuma',
  'Cumartesi',
  'Pazar'
];

const statusLabels = {
  planned: 'Planlandı',
  active: 'Devam ediyor',
  completed: 'Tamamlandı'
};

function checkResult(result) {
  if (result.error) throw result.error;
  return result.data;
}

export default function LeagueSettings({
  session,
  isAdmin = false,
  isMainAdmin = false
}) {
  const [league, setLeague] = useState(null);
  const [periods, setPeriods] = useState([]);
  const [seasonForm, setSeasonForm] = useState({
    ...emptySeason
  });

  const [editingSeason, setEditingSeason] = useState(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  async function fetchData() {
    const results = await Promise.all([
      supabase
        .from('leagues')
        .select('*')
        .eq('id', LEAGUE_ID)
        .single(),

      supabase
        .from('league_periods')
        .select('*')
        .eq('league_id', LEAGUE_ID)
        .order('created_at', { ascending: false })
    ]);

    const [leagueData, periodData] =
      results.map(checkResult);

    return {
      league: leagueData,
      periods: periodData || []
    };
  }

  async function refresh() {
    const data = await fetchData();

    setLeague(data.league);
    setPeriods(data.periods);
  }

  useEffect(() => {
    let cancelled = false;

    setLeague(null);
    setPeriods([]);
    setEditingSeason(null);
    setSeasonForm({ ...emptySeason });
    setMessage('');
    setLoading(false);

    if (!supabase || !session) return;

    async function initialize() {
      setLoading(true);

      try {
        const data = await fetchData();

        if (!cancelled) {
          setLeague(data.league);
          setPeriods(data.periods);
        }
      } catch (error) {
        if (!cancelled) {
          setMessage(
            `Lig bilgileri yüklenemedi: ${error.message}`
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    initialize();

    return () => {
      cancelled = true;
    };
  }, [session?.user?.id]);

  function changeLeagueField(field, value) {
    setLeague(previous => ({
      ...previous,
      [field]: value
    }));
  }

  function changeSeasonField(field, value) {
    setSeasonForm(previous => ({
      ...previous,
      [field]: value
    }));
  }

  function changeThreshold(index, value) {
    setLeague(previous => {
      const thresholds = [
        ...(previous.rating_group_thresholds || [2, 4, 6, 8])
      ];

      thresholds[index] = value;

      return {
        ...previous,
        rating_group_thresholds: thresholds
      };
    });
  }

  function resetSeasonForm() {
    setEditingSeason(null);
    setSeasonForm({ ...emptySeason });
  }

  function startEditingSeason(period) {
    setEditingSeason(period);

    setSeasonForm({
      name: period.name || '',
      start_date: period.start_date || '',
      end_date: period.end_date || '',
      status: period.status || 'planned'
    });

    setMessage('');

    window.scrollTo({
      top: 0,
      behavior: 'smooth'
    });
  }

  async function saveLeagueSettings(event) {
    event.preventDefault();

    if (
      !session ||
      !isMainAdmin ||
      !league ||
      loading
    ) return;

    setLoading(true);
    setMessage('');

    try {
      const thresholds = (
        league.rating_group_thresholds || []
      ).map(Number);

      const minimumVotes = Number(
        league.minimum_rating_votes
      );

      const playerLimit = Number(
        league.weekly_player_limit
      );

      const pollDay = Number(
        league.weekly_poll_day
      );

      const bonusPoints = Number(
        league.attendance_bonus_points
      );

      if (!league.name.trim()) {
        throw new Error('Lig adı zorunludur.');
      }

      if (![10, 15, 20].includes(minimumVotes)) {
        throw new Error(
          'Minimum değerlendirme sayısı geçersiz.'
        );
      }

      if (
        !Number.isInteger(playerLimit) ||
        playerLimit < 1
      ) {
        throw new Error(
          'Katılımcı sınırı pozitif tam sayı olmalıdır.'
        );
      }

      if (
        !Number.isInteger(pollDay) ||
        pollDay < 1 ||
        pollDay > 7
      ) {
        throw new Error('Anket günü geçersiz.');
      }

      if (!league.weekly_poll_time) {
        throw new Error('Anket açılış saati zorunludur.');
      }

      if (
        !Number.isFinite(bonusPoints) ||
        bonusPoints < 0
      ) {
        throw new Error('Bonus puanı geçersiz.');
      }

      if (
        thresholds.length !== 4 ||
        thresholds.some(value => !Number.isFinite(value)) ||
        thresholds[0] < 1 ||
        thresholds[3] >= 10 ||
        thresholds.some(
          (value, index) =>
            index > 0 &&
            value <= thresholds[index - 1]
        )
      ) {
        throw new Error(
          'Grup sınırları 1 ile 10 arasında artan sırada olmalıdır.'
        );
      }

      checkResult(
        await supabase
          .from('leagues')
          .update({
            name: league.name.trim(),
            minimum_rating_votes: minimumVotes,
            weekly_player_limit: playerLimit,
            weekly_poll_day: pollDay,
            weekly_poll_time: league.weekly_poll_time,
            rating_group_thresholds: thresholds,
            attendance_bonus_points: bonusPoints
          })
          .eq('id', LEAGUE_ID)
          .select('id')
          .single()
      );

      await refresh();

      setMessage('Lig ayarları başarıyla kaydedildi.');
    } catch (error) {
      setMessage(
        `Ayarlar kaydedilemedi: ${error.message}`
      );
    } finally {
      setLoading(false);
    }
  }

  async function saveSeason(event) {
    event.preventDefault();

    if (!session || !isAdmin || loading) return;

    setLoading(true);
    setMessage('');

    try {
      if (!seasonForm.name.trim()) {
        throw new Error('Sezon adı zorunludur.');
      }

      if (
        seasonForm.start_date &&
        seasonForm.end_date &&
        seasonForm.end_date < seasonForm.start_date
      ) {
        throw new Error(
          'Bitiş tarihi başlangıç tarihinden önce olamaz.'
        );
      }

      if (
        seasonForm.status === 'active' &&
        (
          !seasonForm.start_date ||
          !seasonForm.end_date
        )
      ) {
        throw new Error(
          'Sezonu başlatmak için başlangıç ve bitiş tarihlerini belirleyin.'
        );
      }

      if (seasonForm.status === 'active') {
        const existingActive = checkResult(
          await supabase
            .from('league_periods')
            .select('id')
            .eq('league_id', LEAGUE_ID)
            .eq('status', 'active')
        ) || [];

        const anotherActive = existingActive.some(
          period => period.id !== editingSeason?.id
        );

        if (anotherActive) {
          throw new Error(
            'Başka bir aktif sezon bulunuyor. Önce mevcut sezonu tamamlayın.'
          );
        }
      }

      const payload = {
        name: seasonForm.name.trim(),
        start_date: seasonForm.start_date || null,
        end_date: seasonForm.end_date || null,
        status: seasonForm.status
      };

      if (editingSeason) {
        checkResult(
          await supabase
            .from('league_periods')
            .update(payload)
            .eq('id', editingSeason.id)
            .eq('league_id', LEAGUE_ID)
            .select('id')
            .single()
        );
      } else {
        checkResult(
          await supabase
            .from('league_periods')
            .insert({
              ...payload,
              league_id: LEAGUE_ID
            })
            .select('id')
            .single()
        );
      }

      resetSeasonForm();
      await refresh();

      setMessage('Sezon başarıyla kaydedildi.');
    } catch (error) {
      setMessage(
        `Sezon kaydedilemedi: ${error.message}`
      );
    } finally {
      setLoading(false);
    }
  }

  if (!session) {
    return (
      <section className="panel">
        <h2>Lig ve sezon bilgileri</h2>
        <p>Bilgileri görmek için giriş yapmalısın.</p>
      </section>
    );
  }

  const thresholds =
    league?.rating_group_thresholds || [2, 4, 6, 8];

  const activePeriod = periods.find(
    period => period.status === 'active'
  );

  return (
    <section className="panel">
      <div className="panelhead">
        <h2>Lig ve sezon yönetimi</h2>
      </div>

      {message && (
        <div className="notice" role="status">
          {message}
        </div>
      )}

      {loading && !league && (
        <p>Lig bilgileri yükleniyor…</p>
      )}

      {league && (
        <>
          <div className="grid">
            <article className="tile">
              <span>Lig adı</span>
              <h3>{league.name}</h3>
            </article>

            <article className="tile">
              <span>Aktif sezon</span>
              <h3>
                {activePeriod?.name || 'Henüz başlamadı'}
              </h3>
            </article>

            <article className="tile">
              <span>Katılımcı sınırı</span>
              <b>{league.weekly_player_limit}</b>
            </article>

            <article className="tile">
              <span>Minimum değerlendirme</span>
              <b>{league.minimum_rating_votes}</b>
            </article>
          </div>

          <section className="panel">
            <h3>Lig ayarları</h3>

            {!isMainAdmin && (
              <p className="muted">
                Lig ayarlarını yalnızca ana yönetici
                değiştirebilir.
              </p>
            )}

            <form onSubmit={saveLeagueSettings}>
              <fieldset disabled={!isMainAdmin || loading}>
                <label>
                  Lig adı
                  <input
                    value={league.name || ''}
                    onChange={e =>
                      changeLeagueField(
                        'name',
                        e.target.value
                      )
                    }
                    required
                  />
                </label>

                <label>
                  Minimum değerlendirme sayısı
                  <select
                    value={league.minimum_rating_votes}
                    onChange={e =>
                      changeLeagueField(
                        'minimum_rating_votes',
                        Number(e.target.value)
                      )
                    }
                  >
                    <option value={10}>10</option>
                    <option value={15}>15</option>
                    <option value={20}>20</option>
                  </select>
                </label>

                <label>
                  Haftalık oyuncu sınırı
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={league.weekly_player_limit}
                    onChange={e =>
                      changeLeagueField(
                        'weekly_player_limit',
                        e.target.value
                      )
                    }
                    required
                  />
                </label>

                <label>
                  Haftalık anket açılış günü
                  <select
                    value={league.weekly_poll_day}
                    onChange={e =>
                      changeLeagueField(
                        'weekly_poll_day',
                        Number(e.target.value)
                      )
                    }
                  >
                    {days.map((day, index) => (
                      <option
                        key={day}
                        value={index + 1}
                      >
                        {day}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  Anket açılış saati
                  <input
                    type="time"
                    value={
                      league.weekly_poll_time?.slice(0, 5)
                      || ''
                    }
                    onChange={e =>
                      changeLeagueField(
                        'weekly_poll_time',
                        e.target.value
                      )
                    }
                    required
                  />
                </label>

                <p className="muted">
                  Türkiye saat dilimi kullanılır.
                  Yeni ayarlar sonraki otomatik anketler
                  için geçerlidir.
                </p>

                <label>
                  Ek katılım bonusu
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={league.attendance_bonus_points}
                    onChange={e =>
                      changeLeagueField(
                        'attendance_bonus_points',
                        e.target.value
                      )
                    }
                    required
                  />
                </label>

                <p className="muted">
                  Bu bonus, istikrar sıralamasındaki
                  sabit +1 ve −1 puan kurallarından
                  bağımsızdır.
                </p>

                <h3>Yetenek grup sınırları</h3>

                {thresholds.map((value, index) => (
                  <label key={index}>
                    {5 - index}. grup üst sınırı
                    <input
                      type="number"
                      min="1"
                      max="9.99"
                      step="0.01"
                      value={value}
                      onChange={e =>
                        changeThreshold(
                          index,
                          e.target.value
                        )
                      }
                      required
                    />
                  </label>
                ))}

                <div className="notice">
                  <p>
                    1. Grup: {thresholds[3]} üzeri – 10
                  </p>

                  <p>
                    2. Grup: {thresholds[2]} üzeri –
                    {' '}{thresholds[3]}
                  </p>

                  <p>
                    3. Grup: {thresholds[1]} üzeri –
                    {' '}{thresholds[2]}
                  </p>

                  <p>
                    4. Grup: {thresholds[0]} üzeri –
                    {' '}{thresholds[1]}
                  </p>

                  <p>
                    5. Grup: 1 – {thresholds[0]}
                  </p>
                </div>

                {isMainAdmin && (
                  <button
                    type="submit"
                    className="primary"
                    disabled={loading}
                  >
                    {loading
                      ? 'Kaydediliyor…'
                      : 'Lig ayarlarını kaydet'}
                  </button>
                )}
              </fieldset>
            </form>
          </section>
        </>
      )}

      {isAdmin && (
        <section className="panel">
          <h3>
            {editingSeason
              ? 'Sezonu düzenle'
              : 'Yeni sezon oluştur'}
          </h3>

          <form onSubmit={saveSeason}>
            <label>
              Sezon adı
              <input
                value={seasonForm.name}
                onChange={e =>
                  changeSeasonField(
                    'name',
                    e.target.value
                  )
                }
                placeholder="EPP Halı Saha Ligi - 2. Sezon"
                required
              />
            </label>

            <label>
              Başlangıç tarihi
              <input
                type="date"
                value={seasonForm.start_date}
                onChange={e =>
                  changeSeasonField(
                    'start_date',
                    e.target.value
                  )
                }
              />
            </label>

            <label>
              Bitiş tarihi
              <input
                type="date"
                value={seasonForm.end_date}
                min={seasonForm.start_date || undefined}
                onChange={e =>
                  changeSeasonField(
                    'end_date',
                    e.target.value
                  )
                }
              />
            </label>

            <label>
              Sezon durumu
              <select
                value={seasonForm.status}
                onChange={e =>
                  changeSeasonField(
                    'status',
                    e.target.value
                  )
                }
              >
                <option value="planned">
                  Planlandı
                </option>

                <option value="active">
                  Devam ediyor
                </option>

                <option value="completed">
                  Tamamlandı
                </option>
              </select>
            </label>

            <button
              type="submit"
              className="primary"
              disabled={loading}
            >
              {loading
                ? 'Kaydediliyor…'
                : editingSeason
                  ? 'Değişiklikleri kaydet'
                  : 'Sezon oluştur'}
            </button>

            {editingSeason && (
              <button
                type="button"
                onClick={resetSeasonForm}
                disabled={loading}
              >
                İptal
              </button>
            )}
          </form>
        </section>
      )}

      <section className="panel">
        <h3>Sezon geçmişi</h3>

        {periods.length === 0 ? (
          <div className="empty">
            Henüz sezon kaydı bulunmuyor.
          </div>
        ) : (
          periods.map(period => (
            <article
              className="tile"
              key={period.id}
            >
              <h3>{period.name}</h3>

              <p>
                Durum: {
                  statusLabels[period.status] ||
                  period.status
                }
              </p>

              <p>
                Başlangıç: {
                  period.start_date ||
                  'Belirlenmedi'
                }
              </p>

              <p>
                Bitiş: {
                  period.end_date ||
                  'Belirlenmedi'
                }
              </p>

              {isAdmin && (
                <button
                  type="button"
                  onClick={() =>
                    startEditingSeason(period)
                  }
                  disabled={loading}
                >
                  Sezonu düzenle
                </button>
              )}
            </article>
          ))
        )}
      </section>
    </section>
  );
}
