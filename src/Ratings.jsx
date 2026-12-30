import {useLeagueId} from './LeagueScope';
import React, { useEffect, useRef, useState } from 'react';
import { supabase } from './supabase';
import SkillStars from './SkillStars';
import { Portrait } from './RankingPodium';
import { MvpVote } from './MatchMvp';
import AdminRatingDetails from './AdminRatingDetails';
import AdminPerformanceDetails from './AdminPerformanceDetails';
import {RatingQualityMatrix} from './RatingQuality';
import { skillCategories as categories } from './skillCategories';


const emptyRatings = Object.fromEntries(categories.map(category => [category.key, '']));

function checkResult(result) {
  if (result.error) throw result.error;
  return result.data;
}

function playerName(player) {
  return player
    ? `${player.first_name} ${player.last_name}`
    : 'Oyuncu';
}

function RatingSelect({ value, onChange, label, optional = false }) {
  return (
    <label>
      {label}

      <select
        value={value}
        onChange={e => onChange(e.target.value)}
        required
      >
        <option value="">Puan seç</option>
        {optional && <option value="skip">Değerlendiremiyorum</option>}

        {Array.from(
          { length: 10 },
          (_, index) => index + 1
        ).map(number => (
          <option key={number} value={number}>
            {number}
          </option>
        ))}
      </select>
    </label>
  );
}

function RatingPlayerPreview({player,session,children}) {
  return <div className="epp-rating-selection">
    <div className="epp-rating-selection-field">{children}</div>
    {player && <aside className="epp-rating-player-preview" aria-label={playerName(player)}>
      <Portrait key={player.id} playerId={player.id} userId={session?.user?.id} name={playerName(player)}/>
      <strong>{playerName(player)}</strong>
    </aside>}
  </div>;
}

function InitialPlayerPicker({ players, ratedIds, selected, onSelect, disabled }) {
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 3500);
    return () => clearTimeout(timer);
  }, [notice]);
  const chosen = players.find(player => player.id === selected && !ratedIds.has(player.id));
  return (
    <div className="rating-player-picker">
      <span className="rating-picker-label">Değerlendirilecek oyuncu</span>
      <button type="button" className="rating-picker-trigger" aria-expanded={open} disabled={disabled}
        onClick={() => { setOpen(value => !value); setNotice(''); }}>
        <span>{chosen ? playerName(chosen) : 'Oyuncu seç'}</span><span aria-hidden="true">{open ? '▴' : '▾'}</span>
      </button>
      {open && (
        <div className="rating-picker-menu">
          <div role="status" aria-live="polite" className="rating-picker-message">{notice}</div>
          <div className="rating-picker-options" role="group" aria-label="Oyuncular">
            {players.map(player => {
              const rated = ratedIds.has(player.id);
              return (
                <button key={player.id} type="button" className={rated ? 'rating-picker-rated' : 'rating-picker-option'}
                  aria-disabled={rated || disabled} disabled={disabled}
                  aria-pressed={!rated && player.id === selected}
                  onClick={() => {
                    if (disabled) return;
                    if (rated) { setNotice(playerName(player) + ' — Bu oyuncuyu zaten puanladınız.'); return; }
                    onSelect(player.id); setOpen(false); setNotice('');
                  }}>
                  <span>{playerName(player)}</span>{rated && <small>Puanlandı</small>}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export default function Ratings({ session, isAdmin = false, isMainAdmin = false, initialMode = 'performance' }) {
  const LEAGUE_ID = useLeagueId();
  const [mode, setMode] = useState(initialMode);
  useEffect(()=>setMode(initialMode),[initialMode]);
  const [players, setPlayers] = useState([]);
  const [matches, setMatches] = useState([]);
  const [initialVotes, setInitialVotes] = useState([]);
  const [summaries, setSummaries] = useState([]);
  const [matchMembers, setMatchMembers] = useState([]);
  const [matchVotes, setMatchVotes] = useState([]);

  const [selectedPlayer, setSelectedPlayer] = useState('');
  const [selectedMatch, setSelectedMatch] = useState('');
  const [selectedMatchPlayer, setSelectedMatchPlayer] =
    useState('');
  const performanceFormRef=useRef(null);

  const [ratings, setRatings] = useState({
    ...emptyRatings
  });

  const [performanceRating, setPerformanceRating] = useState({ ...emptyRatings });
  const [initialLocked, setInitialLocked] = useState(false);
  const [newInitial, setNewInitial] = useState({is_new:false,rows:[]});

  const [minimumVotes, setMinimumVotes] = useState(15);
  const [loading, setLoading] = useState(false);
  const [matchLoading, setMatchLoading] = useState(false);
  const [matchDataId,setMatchDataId]=useState('');
  const [matchError,setMatchError]=useState('');
  const [matchRetry,setMatchRetry]=useState(0);
  const [message, setMessage] = useState('');

  useEffect(() => {
    const raw = newInitial.extra_until;
    const until = Date.parse(raw || '');
    if (!newInitial.extra_open || !Number.isFinite(until)) return;
    const expire = () => setNewInitial(previous => previous.extra_until === raw ? {...previous,extra_open:false} : previous);
    const remaining = until - Date.now();
    if (remaining <= 0) { expire(); return; }
    const timer = setTimeout(expire, remaining + 100);
    const onVisible = () => { if (Date.now() >= until) expire(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', onVisible); window.removeEventListener('focus', onVisible); };
  }, [newInitial.extra_open,newInitial.extra_until]);

  async function fetchData() {
    const results = await Promise.all([
      supabase
        .from('players')
        .select(
          'id, first_name, last_name, auth_user_id, is_active, is_guest'
        )
        .eq('league_id', LEAGUE_ID)
        .order('first_name'),

      supabase
        .from('matches')
        .select(
          'id, match_date, start_time, status, team_a_name, team_b_name, score_a, score_b'
        )
        .eq('league_id', LEAGUE_ID)
        .order('match_date', { ascending: false })
        .order('start_time', { ascending: false }),

      isAdmin ? supabase.rpc('get_initial_rating_groups', {
        p_league_id: LEAGUE_ID
      }) : Promise.resolve({ data: [], error: null }),

      supabase
        .from('leagues')
        .select('minimum_rating_votes, initial_ratings_locked_at')
        .eq('id', LEAGUE_ID)
        .single()
    ]);

    const [
      playerData,
      matchData,
      summaryData,
      leagueData
    ] = results.map(checkResult);

    const currentRater = (playerData || []).find(player =>
      player.auth_user_id === session?.user?.id && player.is_active && !player.is_guest
    );
    const initialData = currentRater ? checkResult(await supabase
      .from('player_initial_ratings')
      .select('id, rater_player_id, rated_player_id')
      .eq('league_id', LEAGUE_ID)
      .eq('rater_player_id', currentRater.id)) : [];

    const onboarding = leagueData?.initial_ratings_locked_at ? checkResult(await supabase.rpc('epp_new_initial_view',{p_league:LEAGUE_ID})) : {is_new:false,rows:[]};
    const matchDateKey=match=>(match.match_date||'')+'T'+(match.start_time||'');
    const numberedMatches=[...(matchData||[])].sort((a,b)=>matchDateKey(a).localeCompare(matchDateKey(b))||a.id.localeCompare(b.id)).map((match,index)=>({...match,match_number:index+1}));
    return {
      onboarding,
      players: playerData || [],
      matches: numberedMatches.filter(match=>match.status==='completed').reverse(),
      initialVotes: initialData || [],
      summaries: summaryData || [],
      minimumVotes:
        leagueData?.minimum_rating_votes || 15,
      initialLocked: Boolean(leagueData?.initial_ratings_locked_at)
    };
  }

  function applyData(data) {
    setPlayers(data.players);
    setMatches(data.matches);
    setInitialVotes(data.initialVotes);
    setSummaries(data.summaries);
    setMinimumVotes(data.minimumVotes);
    setInitialLocked(data.initialLocked);
    setNewInitial(data.onboarding||{is_new:false,rows:[]});
  }

  async function refresh() {
    applyData(await fetchData());
  }

  useEffect(() => {
    let cancelled = false;

    setPlayers([]);
    setMatches([]);
    setInitialVotes([]);
    setInitialLocked(false);
    setNewInitial({is_new:false,rows:[]});
    setSummaries([]);
    setMatchMembers([]);
    setMatchVotes([]);
    setSelectedPlayer('');
    setSelectedMatch('');
    setSelectedMatchPlayer('');
    setRatings({ ...emptyRatings });
    setPerformanceRating({ ...emptyRatings });
    setMessage('');
    setLoading(false);

    if (!supabase || !session) return;

    async function initialize() {
      setLoading(true);

      try {
        const data = await fetchData();

        if (!cancelled) {
          applyData(data);
        }
      } catch (error) {
        if (!cancelled) {
          setMessage(
            `Değerlendirmeler yüklenemedi: ${error.message}`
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

  async function fetchMatchData(matchId) {
    const results = await Promise.all([
      supabase
        .from('match_players')
        .select(
          'player_id, team, attendance_status'
        )
        .eq('match_id', matchId),

      supabase
        .from('player_ratings')
        .select(
          'id, rater_player_id, rated_player_id, rating'
        )
        .eq('match_id', matchId)
    ]);

    const [members, votes] =
      results.map(checkResult);

    return {
      members: members || [],
      votes: votes || []
    };
  }

  useEffect(() => {
    let cancelled = false;

    setMatchMembers([]);
    setMatchVotes([]);
    setMatchDataId('');
    setMatchError('');
    setSelectedMatchPlayer('');
    setPerformanceRating({ ...emptyRatings });
    setMatchLoading(false);

    if (!supabase || !session || !selectedMatch) {
      return;
    }

    async function loadMatchData() {
      setMatchLoading(true);

      try {
        const data = await fetchMatchData(selectedMatch);

        if (!cancelled) {
          setMatchMembers(data.members);
          setMatchVotes(data.votes);
          setMatchDataId(selectedMatch);
        }
      } catch (error) {
        if (!cancelled) {
          setMatchError(error.message);
        }
      } finally {
        if (!cancelled) {
          setMatchLoading(false);
        }
      }
    }

    loadMatchData();

    return () => {
      cancelled = true;
    };
  }, [selectedMatch, session?.user?.id, matchRetry]);

  const myPlayer = players.find(
    player =>
      player.auth_user_id === session?.user?.id &&
      player.is_active &&
      !player.is_guest
  );

  const myInitialVotes = initialVotes.filter(
    vote => vote.rater_player_id === myPlayer?.id
  );

  const extraOpen=Boolean(newInitial.extra_open && Date.parse(newInitial.extra_until)>Date.now());
  const onboardingById=new Map((newInitial.rows||[]).map(row=>[row.player_id,row]));
  const ratedInitialIds = new Set([...myInitialVotes.map(vote => vote.rated_player_id),...(newInitial.rows||[]).filter(row=>row.rated).map(row=>row.player_id)]);

  const rowEligible = playerId => {
    const row = onboardingById.get(playerId);
    return Boolean(row?.eligible && (!row.extra || extraOpen));
  };
  const eligiblePlayers = players.filter(
    player =>
      player.id !== myPlayer?.id &&
      player.is_active &&
      !player.is_guest &&
      (!initialLocked || rowEligible(player.id) || (onboardingById.get(player.id)?.is_new && ratedInitialIds.has(player.id)))
  );

  const availablePlayers = eligiblePlayers.filter(
    player =>
      !ratedInitialIds.has(player.id) && (!initialLocked || rowEligible(player.id))
  );

  const myMatchAttendance = matchMembers.find(
    member => member.player_id === myPlayer?.id
  );

  const canRateMatch =
    myMatchAttendance?.attendance_status === 'attended';

  const eligibleMatchPlayers = matchMembers.filter(member=>
    member.player_id!==myPlayer?.id &&
    member.attendance_status==='attended' &&
    players.some(player=>player.id===member.player_id&&!player.is_guest)
  ).sort((a,b)=>String(a.team||'').localeCompare(String(b.team||''),'tr')||playerName(players.find(p=>p.id===a.player_id)).localeCompare(playerName(players.find(p=>p.id===b.player_id)),'tr'));
  const ratedMatchByPlayer=new Map(matchVotes.filter(vote=>vote.rater_player_id===myPlayer?.id).map(vote=>[vote.rated_player_id,vote]));
  const availableMatchPlayers=eligibleMatchPlayers.filter(member=>!ratedMatchByPlayer.has(member.player_id));
  useEffect(()=>{
    if(selectedMatchPlayer)performanceFormRef.current?.scrollIntoView({behavior:'smooth',block:'nearest'});
  },[selectedMatchPlayer]);

  function findPlayer(id) {
    return players.find(player => player.id === id);
  }

  function changeRating(key, value) {
    setRatings(previous => ({
      ...previous,
      [key]: value
    }));
  }

  const allCategoriesFilled = categories.every(category =>
    (category.optional && ratings[category.key] === 'skip') ||
    (ratings[category.key] !== '' && Number.isInteger(Number(ratings[category.key])) &&
      Number(ratings[category.key]) >= 1 && Number(ratings[category.key]) <= 10)
  );
  const scoredCategories = categories.filter(category => category.key !== 'saves');
  const average = allCategoriesFilled
    ? scoredCategories.reduce((sum, category) => sum + Number(ratings[category.key]), 0) / scoredCategories.length
    : null;

  const performanceFilled = categories.every(category =>
    (category.optional && performanceRating[category.key] === 'skip') ||
    (performanceRating[category.key] !== '' && Number.isInteger(Number(performanceRating[category.key])) &&
      Number(performanceRating[category.key]) >= 1 && Number(performanceRating[category.key]) <= 10)
  );
  const performanceScored = categories.filter(category => category.key !== 'saves');
  const performanceAverage = performanceFilled
    ? performanceScored.reduce((sum, category) => sum + Number(performanceRating[category.key]), 0) / performanceScored.length
    : null;
  const unreadyCount = summaries.filter(summary => !summary.is_ready).length;
  const summaryTarget=playerId=>onboardingById.get(playerId)?.is_new?15:minimumVotes;

  async function closeInitialPhase() {
    if (!session || !isMainAdmin || initialLocked || loading || !summaries.length) return;
    if (!window.confirm('Başlangıç oylaması kalıcı olarak kapanacak. Yeterli oyu olmayan ' + unreadyCount + ' oyuncunun başlangıç kartı boş kalacak. Bu işlem geri alınamaz. Onaylıyor musun?')) return;
    setLoading(true);
    setMessage('');
    try {
      checkResult(await supabase.from('leagues').update({ initial_ratings_locked_at: new Date().toISOString() }).eq('id', LEAGUE_ID).select('id').single());
      await refresh();
      setMessage('Başlangıç oylaması kapatıldı. Sabit başlangıç puanları korunacak.');
    } catch (error) {
      setMessage('Oylama kapatılamadı: ' + error.message);
    } finally {
      setLoading(false);
    }
  }

  async function saveInitialRating(event) {
    event.preventDefault();

    if (
      !session ||
      !myPlayer ||
      !selectedPlayer ||
      loading
    ) return;

    setLoading(true);
    setMessage('');

    try {
      if (!allCategoriesFilled) {
        throw new Error(
          '11 zorunlu kategoriyi puanla; kurtarış için puan veya Değerlendiremiyorum seç.'
        );
      }

      if (
        !availablePlayers.some(
          player => player.id === selectedPlayer
        )
      ) {
        throw new Error(
          'Bu oyuncu değerlendirmeye uygun değil.'
        );
      }

      if (!window.confirm(
        'Değerlendirme kaydedildikten sonra değiştirilemez. Onaylıyor musun?'
      )) return;

      const values=Object.fromEntries(categories.map(category=>[category.key,ratings[category.key]==='skip'?null:Number(ratings[category.key])]));
      let result=null;
      if (initialLocked) {
        result=checkResult(await supabase.rpc('epp_submit_new_initial',{p_league:LEAGUE_ID,p_target:selectedPlayer,p_scores:values}));
      } else {
        checkResult(await supabase.from('player_initial_ratings').insert({
          league_id:LEAGUE_ID,rater_player_id:myPlayer.id,rated_player_id:selectedPlayer,rating:Number(average.toFixed(2)),...values
        }));
      }

      setInitialVotes(previous => [...previous, {
        rater_player_id: myPlayer.id, rated_player_id: selectedPlayer
      }]);
      setSelectedPlayer('');
      setRatings({ ...emptyRatings });

      await refresh();

      setMessage(result?.extra?'Eksik değerlendirmen kaydedildi ve başlangıç puanına dahil edildi.':result?.counts===false?'Değerlendirme kaydedildi. Bu oyuncunun sabit başlangıç puanı değişmedi.':result?.locked?'Değerlendirme kaydedildi. 15 oy tamamlandı; yeni oyuncunun başlangıç puanı sabitlendi.':'Yetenek değerlendirmen başarıyla kaydedildi.');
    } catch (error) {
      if(initialLocked){try{await refresh();}catch{}}
      setMessage(
        `Değerlendirme kaydedilemedi: ${error.message}`
      );
    } finally {
      setLoading(false);
    }
  }

  async function savePerformanceRating(event) {
    event.preventDefault();

    if (
      !session ||
      !myPlayer ||
      !selectedMatch ||
      !selectedMatchPlayer ||
      !canRateMatch ||
      matchDataId!==selectedMatch ||
      !initialLocked ||
      loading ||
      matchLoading
    ) return;

    setLoading(true);
    setMessage('');

    try {
      if (!performanceFilled) {
        throw new Error('11 zorunlu kategoriyi puanla; kurtarış için puan veya Değerlendiremiyorum seç.');
      }

      if (
        !availableMatchPlayers.some(
          member =>
            member.player_id === selectedMatchPlayer
        )
      ) {
        throw new Error(
          'Bu oyuncu değerlendirmeye uygun değil.'
        );
      }

      checkResult(
        await supabase
          .from('player_ratings')
          .insert({
            match_id: selectedMatch,
            rater_player_id: myPlayer.id,
            rated_player_id: selectedMatchPlayer,
            rating: Number(performanceAverage.toFixed(2)),
            ...Object.fromEntries(categories.map(category => [
              category.key,
              performanceRating[category.key] === 'skip' ? null : Number(performanceRating[category.key])
            ]))
          })
      );

      setSelectedMatchPlayer('');
      setPerformanceRating({ ...emptyRatings });

      const data = await fetchMatchData(selectedMatch);

      setMatchMembers(data.members);
      setMatchVotes(data.votes);

      setMessage(
        'Performans değerlendirmen kaydedildi.'
      );
    } catch (error) {
      setMessage(
        `Puan kaydedilemedi: ${error.message}`
      );
    } finally {
      setLoading(false);
    }
  }

  function changeMode(nextMode) {
    setMode(nextMode);
    setMessage('');
  }

  if (!session) {
    return (
      <section className="panel">
        <h2>Oyuncu değerlendirmeleri</h2>
        <p>
          Değerlendirme yapmak için giriş yapmalısın.
        </p>
      </section>
    );
  }

  return (
    <section className="panel">
      <div className="panelhead">
        <h2>Oyuncu değerlendirmeleri</h2>
      </div>

      <div className="rating-mode-tabs" role="group" aria-label="Değerlendirme türü">
        <button type="button" disabled={loading} className={mode==='performance'?'primary':''} aria-pressed={mode==='performance'} onClick={()=>changeMode('performance')}>Maç Performansı</button>
        <button type="button" disabled={loading} className={mode==='initial'?'primary':''} aria-pressed={mode==='initial'} onClick={()=>changeMode('initial')}>Yetenek Puanı</button>
      </div>

      {message && (
        <div className="notice" role="status">
          {message}
        </div>
      )}

      {isMainAdmin && !initialLocked && summaries.length > 0 && (
        <section className="tile">
          <h3>Başlangıç oylamasını kapat</h3>
          <p>Hazır kart: {summaries.length - unreadyCount}/{summaries.length}. Tüm başlangıç değerlendirmeleri tamamlandığında kapat. Yeterli oyu olmayan kartlar boş kalır; kapatma geri alınamaz.</p>
          <button type="button" onClick={closeInitialPhase} disabled={loading || unreadyCount > 0}>Başlangıç puanlarını sabitle</button>
          {unreadyCount > 0 && <p className="muted">Kapatmak için tüm aktif oyuncular minimum değerlendirme sayısına ulaşmalıdır.</p>}
        </section>
      )}
      {initialLocked && mode==='initial' && (extraOpen ? <div className="notice" role="status"><strong>48 saatlik ek değerlendirme süresi</strong><p>Son tarih: {new Date(newInitial.extra_until).toLocaleString('tr-TR',{timeZone:'Europe/Istanbul',dateStyle:'medium',timeStyle:'short'})} (Türkiye saati)</p><p>Yalnızca eksik başlangıç değerlendirmelerini tamamlayabilirsin. Önceden verdiğin puanlar değiştirilemez; ek değerlendirmeler başlangıç puanına dahil edilir.</p></div> : <p className="notice">Genel başlangıç oylaması kapalı. Yeni oyuncuların bireysel oylaması 15 değerlendirmeye kadar açıktır. Sabitlenmiş başlangıç puanları değişmez.</p>)}
      {isAdmin && <RatingQualityMatrix key={LEAGUE_ID+'-'+session?.user?.id} leagueId={LEAGUE_ID} userId={session?.user?.id}/>}
      {isAdmin && mode === 'initial' && <AdminRatingDetails key={session?.user?.id} players={players} session={session}/>}
      {isAdmin && mode === 'performance' && <AdminPerformanceDetails key={session?.user?.id} players={players} matches={matches} session={session}/>}

      {loading && players.length === 0 ? (
        <p>Bilgiler yükleniyor…</p>
      ) : !myPlayer ? (
        <div className="notice">
          Değerlendirme yapabilmek için aktif ve
          kullanıcı hesabıyla eşleştirilmiş bir
          oyuncu profiline sahip olmalısın.
        </div>
      ) : (
        <>
          <p>
            Değerlendiren oyuncu:
            {' '}
            <strong>{playerName(myPlayer)}</strong>
          </p>

          {mode === 'initial' && (
            <>
              <div className="grid">
                <article className="tile">
                  <span>Değerlendirdiğin oyuncular</span>

                  <b>
                    {eligiblePlayers.length -
                      availablePlayers.length}
                  </b>
                </article>

                <article className="tile">
                  <span>Kalan oyuncular</span>
                  <b>{availablePlayers.length}</b>
                </article>

                <article className="tile">
                  <span>{extraOpen?'Eksik başlangıç oyu':'Minimum değerlendirme'}</span>
                  <b>{extraOpen?availablePlayers.filter(p=>onboardingById.get(p.id)?.extra).length:initialLocked?15:minimumVotes}</b>
                </article>
              </div>

              <section className="panel">
                <h3>{extraOpen?'Eksik başlangıç yetenek değerlendirmesi':initialLocked?'Yeni oyuncu yetenek değerlendirmesi':'Yetenek değerlendirmesi'}</h3>

                <p className="muted">
                  Genel yetenek puanı 11 saha oyuncusu kriterinin eşit ağırlıklı ortalamasıdır. Her başlığa 1–10 puan ver.
                  Kurtarış yalnızca kaleci gücüne etki eder, genel ortalamaya katılmaz. Oyuncuyu kalede görmediysen Değerlendiremiyorum seç.
                </p>

                {initialLocked&&newInitial.is_new&&<p className="muted">Mevcut oyunculara da değerlendirme verebilirsin. Sabit puanı olan oyunculara verdiğin oylar ayrı kayıt edilir ve puanlarını değiştirmez.</p>}
                {initialLocked&&availablePlayers.some(p=>onboardingById.get(p.id)?.counts)&&<div className="epp-ops-task-list" style={{marginBottom:12}}>{availablePlayers.filter(p=>onboardingById.get(p.id)?.counts).map(p=><button type="button" key={p.id} onClick={()=>{setSelectedPlayer(p.id);setRatings({...emptyRatings});}}><span>{playerName(p)}</span><span>{onboardingById.get(p.id).vote_count}/15 →</span></button>)}</div>}
                {eligiblePlayers.length === 0 ? (
                  <div className="empty">
                    {extraOpen?'Ek süre içinde değerlendirmeye uygun başka oyuncu bulunmuyor.':initialLocked?'Şu anda değerlendirmeye açık yeni oyuncu bulunmuyor.':'Değerlendirebileceğin başka oyuncu bulunmuyor.'}
                  </div>
                ) : (
                  <form onSubmit={saveInitialRating}>
                    <fieldset disabled={loading}>
                      <RatingPlayerPreview player={eligiblePlayers.find(player=>player.id===selectedPlayer&&!ratedInitialIds.has(player.id))} session={session}>
                      <InitialPlayerPicker players={eligiblePlayers} ratedIds={ratedInitialIds}
                        selected={selectedPlayer} disabled={loading}
                        onSelect={id => {
                          if (ratedInitialIds.has(id)) return;
                          setSelectedPlayer(id);
                          setRatings({ ...emptyRatings });
                        }}/>
                      </RatingPlayerPreview>

                      {availablePlayers.length === 0 ? (
                        <p className="notice">Tüm uygun oyuncuları değerlendirdin.</p>
                      ) : (
                        <>
                      {categories.map(category => (
                        <RatingSelect
                          key={category.key}
                          label={category.label}
                          optional={category.optional}
                          value={ratings[category.key]}
                          onChange={value =>
                            changeRating(
                              category.key,
                              value
                            )
                          }
                        />
                      ))}

                      {average !== null && (
                        <div className="notice">
                          Yetenek ortalaması:
                          {' '}
                          <strong>
                            {(average * 10).toLocaleString(
                              'tr-TR',
                              {
                                maximumFractionDigits: 1
                              }
                            )}
                            /100
                          </strong>
                        </div>
                      )}

                      <button
                        type="submit"
                        className="primary"
                        disabled={
                          loading ||
                          !selectedPlayer ||
                          !availablePlayers.some(p=>p.id===selectedPlayer) ||
                          !allCategoriesFilled
                        }
                      >
                        {loading
                          ? 'Kaydediliyor…'
                          : 'Değerlendirmeyi kaydet'}
                      </button>
                        </>
                      )}
                    </fieldset>
                  </form>
                )}
              </section>

              {isAdmin && <section className="panel">
                <h3>Değerlendirme durumu</h3>

                {summaries.length === 0 ? (
                  <p>Henüz değerlendirme bilgisi yok.</p>
                ) : (
                  summaries.map(summary => (
                    <article
                      key={summary.player_id}
                      className="tile"
                    >
                      <strong>
                        {playerName(
                          findPlayer(summary.player_id)
                        )}
                      </strong>

                      <p>
                        {summary.vote_count}
                        {' / '}
                        {summaryTarget(summary.player_id)}
                        {' değerlendirme'} {onboardingById.get(summary.player_id)?.is_new && (onboardingById.get(summary.player_id).locked?'· Sabitlendi':'· Ön değerlendirme')}
                      </p>

                      <progress
                        value={Math.min(
                          Number(summary.vote_count),
                          summaryTarget(summary.player_id)
                        )}
                        max={summaryTarget(summary.player_id)}
                      />

                      {summary.is_ready ? (
                        <>
                          <p>
                            Yetenek puanı:
                            {' '}
                            {Number(
                              summary.average_rating * 10
                            ).toLocaleString('tr-TR', {
                              maximumFractionDigits: 2
                            })}
                          </p>

                          <p>
                            Yetenek seviyesi: <SkillStars group={summary.rating_group}/>
                          </p>
                        </>
                      ) : (
                        <p className="muted">
                          Yeterli değerlendirme bekleniyor.
                        </p>
                      )}
                    </article>
                  ))
                )}
              </section>}
            </>
          )}

          {mode === 'performance' && (
            <section className="panel">
              <h3>Maç performansı değerlendirmesi</h3>

              <p className="muted">
                Katıldığın tamamlanmış maçlardaki
                diğer uygun oyuncuları
                12 kriter üzerinden değerlendirebilirsin. Performans ortalaması 11 kriterden hesaplanır; kurtarış yalnızca kaleci gücüne etki eder. Kurtarış için Değerlendiremiyorum seçilebilir.
              </p>
              {!initialLocked && <div className="notice">Performans puanlaması başlangıç oylaması kapatıldıktan sonra açılır. Maçın Oyuncusu seçimi bağımsızdır.</div>}

              <div className="panelhead"><h3>Maçlar</h3><strong className="rating-match-total">{matches.length} maç</strong></div>
              <div className="epp-match-list epp-rating-match-list" role="group" aria-label="Tamamlanan maçlar">
                {matches.length===0 ? <p className="muted">Henüz tamamlanmış maç bulunmuyor.</p> : matches.map(match=>{
                  const selected=selectedMatch===match.id;
                  const toggle=()=>{if(loading)return;setSelectedMatch(selected?'':match.id);setMessage('');};
                  return <article key={match.id} className={'epp-match-list-item'+(selected?' is-expanded':'')} onClick={event=>{if(event.target===event.currentTarget)toggle();}}>
                    <button type="button" className="epp-match-list-row" disabled={loading} aria-expanded={selected} onClick={toggle}>
                      <strong className="epp-match-list-number">{match.match_number}. Maç</strong>
                      <span className="epp-match-list-date">{match.match_date?.split('-').reverse().join('.')||'—'} <small>{match.start_time?.slice(0,5)}</small></span>
                      <span className="epp-match-list-status status-completed">Tamamlandı</span>
                      <span className="epp-match-list-score">{match.score_a!=null&&match.score_b!=null?match.score_a+' : '+match.score_b:'—'}</span>
                      <span className="epp-match-list-chevron" aria-hidden="true">{selected?'▴':'▾'}</span>
                    </button>
                    {selected&&<div className="epp-match-list-details rating-match-details">
                      <p className="rating-match-teams"><strong>{match.team_a_name||'A Takımı'}</strong> {match.score_a??'—'} : {match.score_b??'—'} <strong>{match.team_b_name||'B Takımı'}</strong></p>
                      <MvpVote key={match.id+':'+session.user.id} match={match} session={session}/>
                      {matchLoading||matchDataId!==match.id ? (
                        matchError&&!matchLoading?<div className="notice" role="alert">Maç bilgileri yüklenemedi: {matchError} <button type="button" onClick={()=>{setMatchError('');setMatchRetry(v=>v+1);}}>Tekrar dene</button></div>:<p>Maç bilgileri yükleniyor…</p>
                      ) : <>
                  {!canRateMatch ? (
                    <div className="notice">
                      Bu maça katıldığın
                      doğrulanmadığı için
                      değerlendirme yapamazsın.
                    </div>
                  ) : !initialLocked ? (
                    <p className="muted">Performans puanlaması henüz açık değil.</p>
                  ) : eligibleMatchPlayers.length===0 ? (
                    <div className="empty">Değerlendirebileceğin başka oyuncu bulunmuyor.</div>
                  ) : (
                    <>
                    <h3>Maç oyuncuları</h3>
                    <p className="muted">{eligibleMatchPlayers.length-availableMatchPlayers.length}/{eligibleMatchPlayers.length} oyuncu puanlandı</p>
                    <div className="rating-performance-list" role="group" aria-label="Maça katılan oyuncular">
                      {eligibleMatchPlayers.map((member,index)=>{
                        const rated=ratedMatchByPlayer.get(member.player_id);
                        const selected=selectedMatchPlayer===member.player_id&&!rated;
                        return <button type="button" key={member.player_id} disabled={Boolean(rated)||loading}
                          aria-pressed={selected} className={'rating-performance-player'+(rated?' rated':selected?' selected':'')}
                          onClick={()=>{if(!selected){setSelectedMatchPlayer(member.player_id);setPerformanceRating({...emptyRatings});setMessage('');}}}>
                          <span className="rating-performance-name"><strong>{index+1}. {playerName(findPlayer(member.player_id))}</strong><small>{member.team?member.team+' Takımı':''}</small></span>
                          <span className="rating-performance-status">{rated?'✓ Puanlandı · '+(Number(rated.rating)*10).toLocaleString('tr-TR',{maximumFractionDigits:2})+'/100':selected?'✓ Seçili':'Puanla →'}</span>
                        </button>;
                      })}
                    </div>
                    {availableMatchPlayers.length===0?<p className="notice">Tüm uygun oyuncuları değerlendirdin.</p>:!selectedMatchPlayer?<p className="muted">Puanlamak için listeden bir oyuncuya dokun.</p>:availableMatchPlayers.some(member=>member.player_id===selectedMatchPlayer)&&(
                    <form ref={performanceFormRef} onSubmit={savePerformanceRating} className="rating-performance-form">
                      <fieldset disabled={loading}>
                        <RatingPlayerPreview player={findPlayer(selectedMatchPlayer)} session={session}>
                          <h3>{playerName(findPlayer(selectedMatchPlayer))} — Maç performansı</h3>
                          <p className="muted">Kriterleri doldur ve değerlendirmeyi kaydet.</p>
                        </RatingPlayerPreview>
                        {categories.map(category => (
                          <RatingSelect key={category.key} label={category.label} optional={category.optional}
                            value={performanceRating[category.key]}
                            onChange={value => setPerformanceRating(previous => ({ ...previous, [category.key]: value }))}
                          />
                        ))}
                        {performanceAverage !== null && <p className="notice">Performans ortalaması: <strong>{(performanceAverage * 10).toLocaleString('tr-TR', { maximumFractionDigits: 2 })}/100</strong></p>}
                        <button type="submit" className="primary" disabled={loading||!selectedMatchPlayer||!performanceFilled}>
                          {loading?'Kaydediliyor…':'Performans puanını kaydet'}
                        </button>
                      </fieldset>
                    </form>
                    )}
                    </>
                  )}

                      </>}
                      <div className="rating-match-close-actions">
                        <button type="button" disabled={loading} onClick={event=>{
                          const row=event.currentTarget.closest('article')?.querySelector('.epp-match-list-row');
                          toggle();
                          requestAnimationFrame(()=>{if(row?.isConnected){row.focus({preventScroll:true});row.scrollIntoView({block:'nearest',behavior:'smooth'});}});
                        }}>Maç değerlendirmesini kapat ▲</button>
                      </div>
                    </div>}
                  </article>;
                })}
              </div>
            </section>
          )}
        </>
      )}
    </section>
  );
}
