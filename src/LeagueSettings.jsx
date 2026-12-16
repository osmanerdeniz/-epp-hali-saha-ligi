import React, { useEffect, useRef, useState } from 'react';
import { supabase } from './supabase';
import PaymentSettings from './PaymentSettings';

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
  const seasonFormRef = useRef(null);
  const [admins, setAdmins] = useState([]);
  const [adminPlayers, setAdminPlayers] = useState([]);
  const [selectedAdmin, setSelectedAdmin] = useState('');
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminMessage, setAdminMessage] = useState('');
  const [adminDataReady, setAdminDataReady] = useState(false);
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

  async function fetchAdminData() {
    const results = await Promise.all([
      supabase.from('league_admins')
        .select('user_id, role')
        .eq('league_id', LEAGUE_ID),
      supabase.from('players')
        .select('id, auth_user_id, first_name, last_name, is_active, is_guest')
        .eq('league_id', LEAGUE_ID)
        .order('first_name')
        .order('last_name')
    ]);
    const [adminData, playerData] = results.map(checkResult);
    return { admins: adminData || [], players: playerData || [] };
  }

  function applyAdminData(data) {
    setAdmins(data.admins);
    setAdminPlayers(data.players);
    setAdminDataReady(true);
  }

  useEffect(() => {
    let cancelled = false;
    setAdmins([]);
    setAdminPlayers([]);
    setSelectedAdmin('');
    setAdminMessage('');
    setAdminLoading(false);
    setAdminDataReady(false);
    if (!supabase || !session?.user?.id || !isMainAdmin) return;
    setAdminLoading(true);
    fetchAdminData().then(data => {
      if (!cancelled) applyAdminData(data);
    }).catch(error => {
      if (!cancelled) setAdminMessage(`Yöneticiler yüklenemedi: ${error.message}`);
    }).finally(() => {
      if (!cancelled) setAdminLoading(false);
    });
    return () => { cancelled = true; };
  }, [session?.user?.id, isMainAdmin]);

  function adminName(userId) {
    const player = adminPlayers.find(item => item.auth_user_id === userId);
    return player ? `${player.first_name} ${player.last_name}` : 'Eşleştirilmiş oyuncusu bulunmayan yönetici';
  }

  async function reloadAdmins() {
    if (!isMainAdmin || adminLoading) return;
    setAdminLoading(true);
    setAdminMessage('');
    try {
      applyAdminData(await fetchAdminData());
    } catch (error) {
      setAdminDataReady(false);
      setAdminMessage(`Yönetici listesi yenilenemedi: ${error.message}`);
    } finally {
      setAdminLoading(false);
    }
  }

  async function changeAssistant(userId, enabled) {
    if (!session || !isMainAdmin || !adminDataReady || adminLoading || loading || !userId) return;
    const name = adminName(userId);
    if (!window.confirm(enabled
      ? `${name} yardımcı yönetici olarak atansın mı?`
      : `${name} adlı oyuncunun yardımcı yönetici yetkisi kaldırılsın mı?`)) return;
    setAdminLoading(true);
    setAdminMessage('');
    let saved = false;
    try {
      checkResult(await supabase.rpc('set_assistant_admin', {
        p_league_id: LEAGUE_ID, p_user_id: userId, p_enabled: enabled
      }));
      saved = true;
      setSelectedAdmin('');
      applyAdminData(await fetchAdminData());
      setAdminMessage(enabled ? 'Yardımcı yönetici atandı.' : 'Yardımcı yönetici yetkisi kaldırıldı.');
    } catch (error) {
      if (saved) setAdminDataReady(false);
      setAdminMessage(saved
        ? `Yetki güncellendi ancak liste yenilenemedi: ${error.message}`
        : `Yetki güncellenemedi: ${error.message}`);
    } finally {
      setAdminLoading(false);
    }
  }

  async function transferMainAdmin(userId) {
    if (!session || !isMainAdmin || !adminDataReady || adminLoading || loading) return;
    if (!admins.some(item => item.user_id === userId && item.role === 'assistant_admin')) return;
    const name = adminName(userId);
    if (!window.confirm(`Ana yönetici yetkisini ${name} adlı yardımcı yöneticiye devretmek istediğine emin misin? Bu işlemden sonra yardımcı yönetici olacaksın. Kaydedilmemiş form değişiklikleri kaybolacak ve ana sayfa yeniden yüklenecek.`)) return;
    setAdminLoading(true);
    setAdminMessage('');
    try {
      checkResult(await supabase.rpc('transfer_main_admin', {
        p_league_id: LEAGUE_ID, p_new_admin_user_id: userId
      }));
      window.alert('Ana yönetici yetkisi başarıyla devredildi. Hesap yetkilerin yenileniyor.');
      window.location.reload();
    } catch (error) {
      setAdminMessage(`Yetki devredilemedi: ${error.message}`);
      setAdminLoading(false);
    }
  }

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

    requestAnimationFrame(() => {
      seasonFormRef.current?.scrollIntoView({
        behavior: 'smooth', block: 'start'
      });
    });
  }

  async function saveLeagueSettings(event) {
    event.preventDefault();

    if (
      !session ||
      !isMainAdmin ||
      !league ||
      loading || adminLoading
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

      const minimumMatchPlayers = Number(league.minimum_match_players);
      if (!Number.isInteger(minimumMatchPlayers) || minimumMatchPlayers < 1 || minimumMatchPlayers > playerLimit) throw new Error('Minimum maç katılımı 1 ile hedef kontenjan arasında olmalıdır.');

      const pollDay = Number(
        league.weekly_poll_day
      );

      const bonusPoints = Number(
        league.attendance_bonus_points
      );

      if (!league.name.trim()) {
        throw new Error('Lig adı zorunludur.');
      }

      if (![1, 5, 7, 10, 15, 20].includes(minimumVotes)) {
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
          'Yetenek yıldızı sınırları 10 ile 100 arasında artan sırada olmalıdır.'
        );
      }

      checkResult(
        await supabase
          .from('leagues')
          .update({
            name: league.name.trim(),
            minimum_rating_votes: minimumVotes,
            weekly_player_limit: playerLimit,
            minimum_match_players: minimumMatchPlayers,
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

    if (!session || !isAdmin || loading || adminLoading) return;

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
  const assistantAdmins = admins.filter(item => item.role === 'assistant_admin');
  const eligibleAdmins = adminPlayers.filter(player =>
    player.is_active && !player.is_guest && player.auth_user_id &&
    !admins.some(admin => admin.user_id === player.auth_user_id)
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
              <fieldset disabled={!isMainAdmin || loading || adminLoading}>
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
                    disabled={Boolean(league.initial_ratings_locked_at)}
                    onChange={e =>
                      changeLeagueField(
                        'minimum_rating_votes',
                        Number(e.target.value)
                      )
                    }
                  >
                    <option value={1}>1</option>
                    <option value={5}>5</option>
                    <option value={7}>7</option>
                    <option value={10}>10</option>
                    <option value={15}>15</option>
                    <option value={20}>20</option>
                  </select>
                  {league.initial_ratings_locked_at && <small>Başlangıç oylaması kapatıldığı için eşik sabittir.</small>}
                </label>

                <label>
                  Hedef haftalık oyuncu sayısı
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
                  Minimum maç katılımı
                  <input type="number" min="1" max={league.weekly_player_limit} step="1" required value={league.minimum_match_players ?? 12} onChange={e => changeLeagueField('minimum_match_players', e.target.value)} />
                  <small>Hedef dolmadığında yönetici bu sınırdan itibaren alternatif maçı onaylayabilir.</small>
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

                <h3>Yetenek yıldızı sınırları (100 üzerinden)</h3>
                <p className="muted">Altın yıldızlar oyuncunun yetenek seviyesini gösterir; başarı ödüllerinden bağımsızdır.</p>

                {thresholds.map((value, index) => (
                  <label key={index}>
                    {index + 1} yıldız üst sınırı
                    <input
                      type="number"
                      min="10"
                      max="99.9"
                      step="0.1"
                      value={value === '' ? '' : Number((Number(value) * 10).toFixed(6))}
                      onChange={e =>
                        changeThreshold(
                          index,
                          e.target.value === '' ? '' : Number(e.target.value) / 10
                        )
                      }
                      required
                    />
                  </label>
                ))}

                <div className="notice">
                  {[5, 4, 3, 2, 1].map(stars => {
                    const display = value => value === '' ? '—' : (Number(value) * 10).toLocaleString('tr-TR', { maximumFractionDigits: 2 });
                    return <p key={stars}><span className="epp-skill-stars" aria-label={stars + ' yıldız'}>{'★'.repeat(stars)}{'☆'.repeat(5-stars)}</span>{' · '}{stars === 1 ? '10' : display(thresholds[stars - 2]) + ' üzeri'} – {stars === 5 ? '100' : display(thresholds[stars - 1])}</p>;
                  })}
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

      {isMainAdmin && <PaymentSettings session={session}/>}
      {isAdmin && (
        <section className="panel">
          <h3>
            {editingSeason
              ? 'Sezonu düzenle'
              : 'Yeni sezon oluştur'}
          </h3>

          <form ref={seasonFormRef} onSubmit={saveSeason}>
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
              disabled={loading || adminLoading}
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

      {isMainAdmin && (
        <section className="panel">
          <div className="panelhead">
            <h3>Yönetici yönetimi</h3>
            <button type="button" onClick={reloadAdmins} disabled={adminLoading || loading}>
              Yenile
            </button>
          </div>
          <p className="muted">Yardımcı yönetici sayısı sınırsızdır. Yalnızca aktif, misafir olmayan ve hesabı eşleştirilmiş oyuncular atanabilir. Ana yönetici yetkisi sadece mevcut bir yardımcı yöneticiye devredilebilir.</p>
          {adminMessage && <div className="notice" role="status">{adminMessage}</div>}
          {adminLoading && <p>Yönetici bilgileri işleniyor…</p>}
          {adminDataReady && (
            <>
              {admins.filter(item => item.role === 'main_admin').map(admin => (
                <article className="tile" key={admin.user_id}>
                  <strong>{adminName(admin.user_id)}</strong>
                  <p>Ana yönetici</p>
                </article>
              ))}
              <h3>Yardımcı yöneticiler ({assistantAdmins.length})</h3>
              {!assistantAdmins.length && <p className="muted">Henüz yardımcı yönetici yok.</p>}
              {assistantAdmins.map(admin => (
                <article className="tile" key={admin.user_id}>
                  <strong>{adminName(admin.user_id)}</strong>
                  <p>Yardımcı yönetici</p>
                  <div className="actions">
                    <button type="button" className="danger" disabled={adminLoading || loading}
                      onClick={() => changeAssistant(admin.user_id, false)}>Yetkiyi kaldır</button>
                    <button type="button" disabled={adminLoading || loading}
                      onClick={() => transferMainAdmin(admin.user_id)}>Ana yönetici yap</button>
                  </div>
                </article>
              ))}
              <h3>Yardımcı yönetici ata</h3>
              {eligibleAdmins.length ? (
                <form onSubmit={event => { event.preventDefault(); changeAssistant(selectedAdmin, true); }}>
                  <label>Oyuncu
                    <select required value={selectedAdmin} disabled={adminLoading || loading}
                      onChange={event => setSelectedAdmin(event.target.value)}>
                      <option value="">Oyuncu seç</option>
                      {eligibleAdmins.map(player => (
                        <option key={player.id} value={player.auth_user_id}>{player.first_name} {player.last_name}</option>
                      ))}
                    </select>
                  </label>
                  <button type="submit" className="primary" disabled={!selectedAdmin || adminLoading || loading}>Yardımcı yönetici ata</button>
                </form>
              ) : <p className="muted">Atamaya uygun başka oyuncu bulunmuyor.</p>}
            </>
          )}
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

              <p>Gelişim katsayısı: {period.planned_match_count ? period.planned_match_count + ' maç (sabit)' : 'Tarihler belirlenince hesaplanır'}</p>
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