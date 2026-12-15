import React, {
  useEffect,
  useState,
  useCallback
} from 'react';

import {
  supabase,
  isSupabaseConfigured,
  clearViewSnapshots
} from './supabase';

import AuthPanel from './AuthPanel';
import Players from './Players';
import PlayerProfiles from './PlayerProfiles';
import Venues from './Venues';
import Matches from './Matches';
import Rankings from './Rankings';
import LeagueSettings from './LeagueSettings';
import WeeklyPolls from './WeeklyPolls';
import MatchFee from './MatchFee';
import Ratings from './Ratings';

const LEAGUE_ID =
  '58864905-5ba1-4a6c-83fb-5204b7879718';

const APP_VERSION = '2.11';

const sections = [
  'Ana Sayfa',
  'Oyuncu Profil Kartı',
  'Sahalar',
  'Maçlar',
  'Katılım',
  'Değerlendirme',
  'Sıralamalar',
  'Lig ve Sezon'
];

const managementSections = [
  { id: 'admin:players', title: 'Oyuncu Yönetimi', description: 'Oyuncu ekleme, düzenleme, forma numaraları' },
  { id: 'admin:profiles', title: 'Profil Kartı Yönetimi', description: 'Oyuncu profil fotoğrafları' },
  { id: 'admin:invites', title: 'Davet ve Üyelik', description: 'Oyuncu davetleri ve hesap eşleştirme' },
  { id: 'admin:venues', title: 'Saha Yönetimi', description: 'Saha ekleme, düzenleme ve silme' },
  { id: 'admin:matches', title: 'Maç ve Ücret Yönetimi', description: 'Maç planlama, kadro, skor, ödeme ve anket açma' },
  { id: 'admin:polls', title: 'Anket Yönetimi', description: 'Katılım cevapları, anket düzenleme ve iptal' },
  { id: 'admin:ratings', title: 'Puanlama Yönetimi', description: 'Değerlendirmeler ve başlangıç puanları' },
  { id: 'admin:league', title: 'Lig, Sezon ve Yetkiler', description: 'Lig kuralları, sezonlar, ücret ayarları ve yönetici yetkileri' }
];

const statusLabels = {
  planned: 'Planlandı',
  active: 'Devam ediyor',
  completed: 'Tamamlandı',
  cancelled: 'İptal edildi',
  open: 'Katılıma açık',
  closed: 'Kapandı'
};

function checkResult(result) {
  if (result.error) throw result.error;
  return result.data;
}

function initialSection() {
  const params = new URLSearchParams(
    window.location.search
  );

  const hash = new URLSearchParams(
    window.location.hash.slice(1)
  );

  if (
    params.has('invite') ||
    params.has('reset') ||
    hash.get('type') === 'recovery'
  ) {
    return 'Giriş';
  }

  return 'Ana Sayfa';
}

function formatDate(value) {
  if (!value) return 'Belirlenmedi';

  const date = new Date(
    `${value.slice(0, 10)}T12:00:00`
  );

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleDateString('tr-TR');
}

const emptyAccount = {
  isAdmin: false,
  isMainAdmin: false,
  isMember: false,
  player: null
};

export default function App() {
  const [section, setSection] =
    useState(initialSection);

  const [session, setSession] = useState(null);

  const [authLoading, setAuthLoading] =
    useState(Boolean(supabase));

  const [accountLoading, setAccountLoading] =
    useState(false);

  const [account, setAccount] =
    useState({ ...emptyAccount });

  const [league, setLeague] = useState(null);
  const [periods, setPeriods] = useState([]);
  const [players, setPlayers] = useState([]);
  const [matches, setMatches] = useState([]);
  const [polls, setPolls] = useState([]);

  const [homeLoading, setHomeLoading] =
    useState(false);

  const [message, setMessage] = useState('');
  const [onlineCount, setOnlineCount] = useState(null);

  useEffect(() => {
    if (!supabase) {
      setAuthLoading(false);
      return;
    }

    let cancelled = false;

    const { data: listener } =
      supabase.auth.onAuthStateChange(
        (event, nextSession) => {
          if (cancelled) return;

          setSession(nextSession);
          setAuthLoading(false);

          if (event === 'PASSWORD_RECOVERY') {
            setSection('Giriş');
          }

          if (event === 'SIGNED_OUT') {
            clearViewSnapshots();
            setSection('Ana Sayfa');
          }
        }
      );

    async function initializeSession() {
      try {
        const { data, error } =
          await supabase.auth.getSession();

        if (cancelled) return;

        if (error) throw error;

        setSession(data.session);
      } catch (error) {
        if (!cancelled) {
          setMessage(
            `Oturum kontrolü başarısız: ${error.message}`
          );
        }
      } finally {
        if (!cancelled) {
          setAuthLoading(false);
        }
      }
    }

    initializeSession();

    return () => {
      cancelled = true;
      listener.subscription.unsubscribe();
    };
  }, []);

  const fetchAccount = useCallback(
    async userId => {
      const results = await Promise.all([
        supabase.rpc('is_league_admin', {
          p_league_id: LEAGUE_ID
        }),

        supabase.rpc('is_main_admin', {
          p_league_id: LEAGUE_ID
        }),

        supabase.rpc('is_league_member', {
          p_league_id: LEAGUE_ID
        }),

        supabase
          .from('players')
          .select(
            'id, first_name, last_name, is_active, is_guest'
          )
          .eq('league_id', LEAGUE_ID)
          .eq('auth_user_id', userId)
          .maybeSingle()
      ]);

      const [
        admin,
        mainAdmin,
        member,
        player
      ] = results.map(checkResult);

      return {
        isAdmin: admin === true,
        isMainAdmin: mainAdmin === true,
        isMember: member === true,
        player
      };
    },
    []
  );

  useEffect(() => {
    let cancelled = false;

    clearViewSnapshots();
    setAccount({ ...emptyAccount });
    setAccountLoading(false);

    setLeague(null);
    setPeriods([]);
    setPlayers([]);
    setMatches([]);
    setPolls([]);

    if (!supabase || !session?.user?.id) {
      return;
    }

    async function initializeAccount() {
      setAccountLoading(true);

      try {
        const data = await fetchAccount(
          session.user.id
        );

        if (!cancelled) {
          setAccount(data);
        }
      } catch (error) {
        if (!cancelled) {
          setMessage(
            `Üyelik kontrolü başarısız: ${error.message}`
          );
        }
      } finally {
        if (!cancelled) {
          setAccountLoading(false);
        }
      }
    }

    initializeAccount();

    return () => {
      cancelled = true;
    };
  }, [session?.user?.id, fetchAccount]);

  useEffect(() => {
    setOnlineCount(null);
    if (!supabase || !session?.user?.id || accountLoading || !account.isMember) return;

    let cancelled = false;
    let inFlight = false;

    async function heartbeat() {
      if (cancelled || inFlight || document.visibilityState === 'hidden') return;
      inFlight = true;
      try {
        const { data, error } = await supabase.rpc('epp_online_heartbeat', {
          p_league_id: LEAGUE_ID
        });
        if (cancelled) return;
        if (error) throw error;
        setOnlineCount(account.isAdmin && typeof data === 'number' ? data : null);
      } catch {
        if (!cancelled) setOnlineCount(null);
      } finally {
        inFlight = false;
      }
    }

    heartbeat();
    const timer = window.setInterval(heartbeat, 45000);
    document.addEventListener('visibilitychange', heartbeat);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', heartbeat);
    };
  }, [session?.user?.id, account.isMember, account.isAdmin, accountLoading]);

  const fetchHomeData = useCallback(
    async () => {
      const results = await Promise.all([
        supabase
          .from('leagues')
          .select('*')
          .eq('id', LEAGUE_ID)
          .single(),

        supabase
          .from('league_periods')
          .select(
            'id, name, start_date, end_date, status'
          )
          .eq('league_id', LEAGUE_ID)
          .order('created_at', {
            ascending: false
          }),

        supabase
          .from('players')
          .select('id, is_active, is_guest')
          .eq('league_id', LEAGUE_ID),

        supabase
          .from('matches')
          .select(`
            id,
            match_date,
            start_time,
            end_time,
            status,
            team_a_name,
            team_b_name,
            score_a,
            score_b,
            season_id,
            venues (
              name
            )
          `)
          .eq('league_id', LEAGUE_ID)
          .order('match_date', {
            ascending: true
          }),

        supabase
          .from('weekly_polls')
          .select(
            'id, match_id, week_start, status, opens_at, closes_at, player_limit'
          )
          .eq('league_id', LEAGUE_ID)
          .order('week_start', {
            ascending: false
          })
      ]);

      const [
        leagueData,
        periodData,
        playerData,
        matchData,
        pollData
      ] = results.map(checkResult);

      return {
        league: leagueData,
        periods: periodData || [],
        players: playerData || [],
        matches: matchData || [],
        polls: pollData || []
      };
    },
    []
  );

  function applyHomeData(data) {
    setLeague(data.league);
    setPeriods(data.periods);
    setPlayers(data.players);
    setMatches(data.matches);
    setPolls(data.polls);
  }

  useEffect(() => {
    let cancelled = false;

    setHomeLoading(false);

    if (
      !supabase ||
      !session?.user?.id ||
      !account.isMember ||
      accountLoading ||
      section !== 'Ana Sayfa'
    ) {
      return;
    }

    async function initializeHome() {
      setHomeLoading(true);

      try {
        const data = await fetchHomeData();

        if (!cancelled) {
          applyHomeData(data);
        }
      } catch (error) {
        if (!cancelled) {
          setMessage(
            `Lig bilgileri yüklenemedi: ${error.message}`
          );
        }
      } finally {
        if (!cancelled) {
          setHomeLoading(false);
        }
      }
    }

    initializeHome();

    return () => {
      cancelled = true;
    };
  }, [
    session?.user?.id,
    account.isMember,
    accountLoading,
    section === 'Ana Sayfa',
    fetchHomeData
  ]);

  async function refreshAccount() {
    if (!supabase || !session?.user?.id) {
      return;
    }

    clearViewSnapshots();
    setAccountLoading(true);
    setMessage('');

    try {
      const data = await fetchAccount(
        session.user.id
      );

      setAccount(data);

      if (data.isMember) {
        applyHomeData(
          await fetchHomeData()
        );
      }
    } catch (error) {
      setMessage(
        `Hesap bilgileri yenilenemedi: ${error.message}`
      );

      throw error;
    } finally {
      setAccountLoading(false);
    }
  }

  async function refreshHome() {
    if (
      !supabase ||
      !session ||
      !account.isMember
    ) return;

    setHomeLoading(true);
    setMessage('');

    try {
      applyHomeData(
        await fetchHomeData()
      );
    } catch (error) {
      setMessage(
        `Bilgiler yenilenemedi: ${error.message}`
      );
    } finally {
      setHomeLoading(false);
    }
  }

  async function signOut() {
    if (!supabase) return;

    const { error } =
      await supabase.auth.signOut();

    if (error) throw error;

    setSession(null);
    setAccount({ ...emptyAccount });
    setLeague(null);
    setPeriods([]);
    setPlayers([]);
    setMatches([]);
    setPolls([]);

    setMessage('Oturum kapatıldı.');
    setSection('Ana Sayfa');
  }

  function navigate(nextSection) {
    if (nextSection !== section && (section.startsWith('admin:') || section === 'Değerlendirme' || section === 'Katılım' || section === 'Giriş')) clearViewSnapshots();
    setMessage('');
    setSection(nextSection);
  }

  const currentPeriod =
    periods.find(
      period => period.status === 'active'
    ) ||
    periods.find(
      period => period.status === 'planned'
    ) ||
    periods[0];

  const activePlayers = players.filter(
    player =>
      player.is_active &&
      !player.is_guest
  );

  const guestPlayers = players.filter(
    player =>
      player.is_active &&
      player.is_guest
  );

  const completedMatches = matches.filter(
    match => match.status === 'completed'
  );

  const today = new Intl.DateTimeFormat(
    'en-CA',
    {
      timeZone: 'Europe/Istanbul',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }
  ).format(new Date());

  const nextMatch = matches.find(
    match =>
      match.status === 'planned' &&
      match.match_date >= today
  );

  const openPolls = polls.filter(p=>p.status==='open' && Date.parse(p.opens_at)<=Date.now() && (!p.closes_at || Date.parse(p.closes_at)>Date.now()))
    .sort((a,b)=>a.week_start.localeCompare(b.week_start));
  const latestPoll = openPolls.find(p=>p.match_id===nextMatch?.id) || openPolls[0] || polls.find(p=>p.match_id===nextMatch?.id) || polls[0];

  const currentPollOpen =
    latestPoll?.status === 'open' &&
    new Date(latestPoll.opens_at).getTime()
      <= Date.now() &&
    (
      !latestPoll.closes_at ||
      new Date(latestPoll.closes_at).getTime()
        > Date.now()
    );

  const headerStatus = currentPeriod
    ? statusLabels[currentPeriod.status]
      || currentPeriod.status
    : 'Lig yönetimi';

  const sharedProps = {
    session,
    isAdmin: false,
    isMainAdmin: false
  };
  const managementProps = { session, isAdmin: account.isAdmin, isMainAdmin: account.isMainAdmin };
  const managementPage = managementSections.find(item => item.id === section);
  const inManagement = section === 'Yönetim Paneli' || Boolean(managementPage);

  function renderHome() {
    if (authLoading || accountLoading) {
      return (
        <section className="panel">
          <p>Lig bilgileri hazırlanıyor…</p>
        </section>
      );
    }

    if (!session) {
      return (
        <section className="panel">
          <h2>EPP Halı Saha Ligi</h2>

          <p>
            Birlikte mücadele,
            birlikte rekabet!
          </p>

          <p className="muted">
            Lig bilgilerini, maçları,
            katılım anketlerini ve
            oyuncu sıralamalarını görmek
            için giriş yap.
          </p>

          <button
            type="button"
            className="primary"
            onClick={() => navigate('Giriş')}
          >
            Giriş yap
          </button>
        </section>
      );
    }

    if (!account.isMember) {
      return (
        <section className="panel">
          <h2>Oyuncu üyeliği</h2>

          <p>
            Hesabın henüz aktif bir lig
            üyeliğiyle eşleştirilmemiş.
          </p>

          <p className="muted">
            Davet kodunla hesap
            eşleştirmesini tamamla veya
            lig yöneticisiyle iletişime geç.
          </p>

          <button
            type="button"
            className="primary"
            onClick={() => navigate('Giriş')}
          >
            Hesap bilgilerim
          </button>
        </section>
      );
    }

    return (
      <>
        <section className="panel">
          <div className="panelhead">
            <h2>
              {league?.name ||
                'EPP Halı Saha Ligi'}
            </h2>

            <button
              type="button"
              onClick={refreshHome}
              disabled={homeLoading}
            >
              {homeLoading
                ? 'Yenileniyor…'
                : 'Yenile'}
            </button>
          </div>

          {account.player && (
            <p>
              Hoş geldin,
              {' '}
              <strong>
                {account.player.first_name}
                {' '}
                {account.player.last_name}
              </strong>
            </p>
          )}

          <p className="muted">
            {account.isMainAdmin
              ? 'Ana yönetici'
              : account.isAdmin
                ? 'Yardımcı yönetici'
                : 'Lig oyuncusu'}
          </p>

          {currentPeriod ? (
            <>
              <h3>{currentPeriod.name}</h3>

              <p>
                Sezon durumu:
                {' '}
                {statusLabels[
                  currentPeriod.status
                ] || currentPeriod.status}
              </p>

              <p>
                Başlangıç:
                {' '}
                {formatDate(
                  currentPeriod.start_date
                )}
              </p>

              <p>
                Bitiş:
                {' '}
                {formatDate(
                  currentPeriod.end_date
                )}
              </p>
            </>
          ) : (
            <p>
              Henüz sezon oluşturulmadı.
            </p>
          )}

          <button
            type="button"
            onClick={() =>
              navigate(account.isAdmin ? 'admin:league' : 'Lig ve Sezon')
            }
          >
            {account.isAdmin
              ? 'Lig ve sezon ayarları'
              : 'Sezon bilgileri'}
          </button>
        </section>

        <section className="panel">
          <h2>Sıradaki maç</h2>

          {nextMatch ? (
            <>
              <h3>
                {nextMatch.venues?.name ||
                  'Saha bilgisi yok'}
              </h3>

              <p>
                Tarih:
                {' '}
                {formatDate(
                  nextMatch.match_date
                )}
              </p>

              <p>
                Saat:
                {' '}
                {nextMatch.start_time?.slice(
                  0,
                  5
                )}

                {nextMatch.end_time
                  ? ` - ${nextMatch.end_time.slice(0, 5)}`
                  : ''}
              </p>

              <p>
                {nextMatch.team_a_name}
                {' — '}
                {nextMatch.team_b_name}
              </p>

              <button
                type="button"
                onClick={() =>
                  navigate('Maçlar')
                }
              >
                Maç detayları
              </button>
            </>
          ) : (
            <p className="muted">
              Henüz planlanmış yeni maç yok.
            </p>
          )}
        </section>

        {nextMatch && <MatchFee key={nextMatch.id} matchId={nextMatch.id} session={session} isAdmin={false} compact/>}
        <div className="grid">
          <article className="tile">
            <span>Aktif oyuncular</span>
            <b>{activePlayers.length}</b>
            <small>Lig oyuncuları</small>

            <button
              type="button"
              onClick={() =>
                navigate('Oyuncu Profil Kartı')
              }
            >
              Oyuncu profillerini gör
            </button>
          </article>

          <article className="tile">
            <span>Misafir oyuncular</span>
            <b>{guestPlayers.length}</b>
            <small>Aktif misafirler</small>
          </article>

          <article className="tile">
            <span>Toplam maç</span>
            <b>{matches.length}</b>
            <small>Bütün maç kayıtları</small>
          </article>

          <article className="tile">
            <span>Oynanan maçlar</span>
            <b>{completedMatches.length}</b>
            <small>Tamamlanan maçlar</small>
          </article>
        </div>

        <section className="panel">
          <h2>Haftalık katılım</h2>

          {latestPoll ? (
            <>
              <p>
                Hafta:
                {' '}
                {formatDate(
                  latestPoll.week_start
                )}
              </p>

              <p>
                Anket durumu:
                {' '}
                {statusLabels[
                  latestPoll.status
                ] || latestPoll.status}
              </p>

              <p>
                Oyuncu kontenjanı:
                {' '}
                {latestPoll.player_limit}
              </p>

              <button
                type="button"
                className={
                  currentPollOpen
                    ? 'primary'
                    : ''
                }
                onClick={() =>
                  navigate('Katılım')
                }
              >
                {currentPollOpen
                  ? 'Katılım cevabını bildir'
                  : 'Katılım anketlerini gör'}
              </button>
            </>
          ) : (
            <>
              <p className="muted">
                Henüz haftalık katılım
                anketi oluşturulmadı.
              </p>

              <button
                type="button"
                onClick={() =>
                  navigate('Katılım')
                }
              >
                Katılım ekranı
              </button>
            </>
          )}
        </section>

        <section className="panel">
          <h2>Lig sıralamaları</h2>

          <p className="muted">
            Yetenek, performans, istikrar,
            gol krallığı ve asist krallığı.
          </p>

          <div className="actions">
            <button
              type="button"
              className="primary"
              onClick={() =>
                navigate('Sıralamalar')
              }
            >
              Sıralamaları gör
            </button>

            <button
              type="button"
              onClick={() =>
                navigate('Değerlendirme')
              }
            >
              Oyuncu değerlendir
            </button>
          </div>
        </section>
      </>
    );
  }

  function renderManagement() {
    if (!session || !account.isAdmin || accountLoading) {
      return <section className="panel"><p>Bu alan yalnızca lig yöneticilerine açıktır.</p></section>;
    }
    if (section === 'Yönetim Paneli') {
      return <section className="panel">
        <div className="panelhead"><h2>Yönetim işlemleri</h2></div>
        <p className="muted">{account.isMainAdmin ? 'Ana yönetici' : 'Yardımcı yönetici'} · Çevrimiçi: {onlineCount ?? '—'} · V{APP_VERSION}</p>
        <div className="grid">
          {managementSections.map(item => (
            <article className="tile" key={item.id}>
              <h3>{item.title}</h3>
              <p className="muted">{item.description}</p>
              <button type="button" onClick={() => navigate(item.id)}>Aç</button>
            </article>
          ))}
        </div>
      </section>;
    }
    let content;
    switch (section) {
      case 'admin:players': content = <Players {...managementProps} />; break;
      case 'admin:profiles': content = <PlayerProfiles {...managementProps} />; break;
      case 'admin:invites': content = <AuthPanel session={session} onSignOut={signOut} onProfileChanged={refreshAccount} showAdminTools />; break;
      case 'admin:venues': content = <Venues {...managementProps} />; break;
      case 'admin:matches': content = <Matches {...managementProps} />; break;
      case 'admin:polls': content = <WeeklyPolls {...managementProps} onManageMatches={() => navigate('admin:matches')} onManagePlayers={() => navigate('admin:players')} />; break;
      case 'admin:ratings': content = <Ratings {...managementProps} />; break;
      case 'admin:league': content = <LeagueSettings {...managementProps} />; break;
      default: content = null;
    }
    return <>
      <div className="actions" style={{ marginBottom: '12px' }}>
        <button type="button" onClick={() => navigate('Yönetim Paneli')}>← Yönetim Paneli</button>
      </div>
      {content}
    </>;
  }

  function renderSection() {
    if (section === 'Giriş') {
      return (
        <AuthPanel
          session={session}
          onSignOut={signOut}
          onProfileChanged={refreshAccount}
          showAdminTools={false}
        />
      );
    }

    if (section === 'Ana Sayfa') {
      return renderHome();
    }

    if (authLoading || accountLoading) {
      return (
        <section className="panel">
          <p>Hesap yetkileri kontrol ediliyor…</p>
        </section>
      );
    }

    if (!session || !account.isMember) {
      return (
        <section className="panel">
          <h2>Lig üyeliği gerekli</h2>

          <p>
            Bu bölüme erişmek için aktif
            lig üyeliğinle giriş yapmalısın.
          </p>

          <button
            type="button"
            className="primary"
            onClick={() => navigate('Giriş')}
          >
            {session
              ? 'Hesap bilgilerim'
              : 'Giriş yap'}
          </button>
        </section>
      );
    }

    if (inManagement) return renderManagement();

    switch (section) {
      case 'Oyuncu Profil Kartı':
        return <PlayerProfiles {...sharedProps} />;

      case 'Sahalar':
        return <Venues {...sharedProps} />;

      case 'Maçlar':
        return <Matches {...sharedProps} />;

      case 'Sıralamalar':
        return <Rankings {...sharedProps} />;

      case 'Lig ve Sezon':
        return (
          <LeagueSettings {...sharedProps} />
        );

      case 'Katılım':
        return (
          <WeeklyPolls {...sharedProps} />
        );

      case 'Değerlendirme':
        return <Ratings {...sharedProps} />;

      default:
        return renderHome();
    }
  }

  return (
    <div className="shell">
      <header className="top">
        <img className="brandmark" src="/epp-logo.svg" alt="EPP Halı Saha Ligi arması" />

        <div>
          <strong>
            {league?.name?.toLocaleUpperCase(
              'tr-TR'
            ) || 'EPP HALI SAHA LİGİ'}
          </strong>

          <small>
            Birlikte mücadele,
            birlikte rekabet!
          </small>
        </div>

        <button
          type="button"
          className="status"
          onClick={() =>
            navigate(
              account.isAdmin ? 'admin:league' : account.isMember
                ? 'Lig ve Sezon'
                : 'Giriş'
            )
          }
        >
          {headerStatus}
        </button>
      </header>

      <nav
        className="nav"
        aria-label="Ana menü"
      >
        {sections.map(item => (
          <button
            type="button"
            key={item}
            className={
              section === item
                ? 'active'
                : ''
            }
            aria-current={
              section === item
                ? 'page'
                : undefined
            }
            onClick={() => navigate(item)}
          >
            {item}
          </button>
        ))}

        {session && account.isAdmin && !accountLoading && (
          <button type="button" className={inManagement ? 'active' : ''} aria-current={inManagement ? 'page' : undefined} onClick={() => navigate('Yönetim Paneli')}>
            Yönetim Paneli
          </button>
        )}

        <button
          type="button"
          className={
            section === 'Giriş'
              ? 'active'
              : ''
          }
          onClick={() => navigate('Giriş')}
        >
          {session
            ? 'Hesabım'
            : 'Giriş'}
        </button>
      </nav>

      {session && account.isAdmin && !accountLoading && (
        <div style={{ textAlign: 'right', fontSize: '11px', opacity: 0.7, padding: '4px 2px' }}>
          <span title="Son iki dakikada aktif olan benzersiz lig üyeleri; yaklaşık 45 saniyede bir güncellenir">
            <span aria-hidden="true" style={{ color: onlineCount === null ? 'inherit' : '#16803c' }}>●</span>
            {' '}Çevrimiçi: {onlineCount === null ? '—' : onlineCount}
          </span>
          {'  ·  '}Sürüm V{APP_VERSION}
        </div>
      )}

      <main>
        {!isSupabaseConfigured && (
          <div className="notice warning">
            Supabase bağlantısı
            yapılandırılmadı.
          </div>
        )}

        <section className="hero">
          <p className="eyebrow">
            EPP • HALI SAHA LİGİ
          </p>

          <h1>
            {section === 'Giriş' && session
              ? 'Hesabım'
              : managementPage?.title || section}
          </h1>

          <p>Lig yönetim sistemi</p>
        </section>

        {message && (
          <div
            className="notice"
            role="status"
          >
            {message}
          </div>
        )}

        <div
          key={
            `${session?.user?.id || 'guest'}:${section}`
          }
        >
          {renderSection()}
        </div>
      </main>

      <footer>
        © EPP Halı Saha Ligi
        {' · '}
        Modüler yönetim sistemi
      </footer>
    </div>
  );
}
