import React, { useEffect, useState } from 'react';
import { supabase } from './supabase';
import SkillStars from './SkillStars';
import { skillCategories as categories } from './skillCategories';

const LEAGUE_ID = '58864905-5ba1-4a6c-83fb-5204b7879718';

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

export default function Ratings({ session }) {
  const [mode, setMode] = useState('initial');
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

  const [ratings, setRatings] = useState({
    ...emptyRatings
  });

  const [performanceRating, setPerformanceRating] =
    useState('');

  const [minimumVotes, setMinimumVotes] = useState(15);
  const [loading, setLoading] = useState(false);
  const [matchLoading, setMatchLoading] = useState(false);
  const [message, setMessage] = useState('');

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
          'id, match_date, status, team_a_name, team_b_name, score_a, score_b'
        )
        .eq('league_id', LEAGUE_ID)
        .eq('status', 'completed')
        .order('match_date', { ascending: false }),

      supabase
        .from('player_initial_ratings')
        .select(
          'id, rater_player_id, rated_player_id'
        )
        .eq('league_id', LEAGUE_ID),

      supabase.rpc('get_initial_rating_groups', {
        p_league_id: LEAGUE_ID
      }),

      supabase
        .from('leagues')
        .select('minimum_rating_votes')
        .eq('id', LEAGUE_ID)
        .single()
    ]);

    const [
      playerData,
      matchData,
      initialData,
      summaryData,
      leagueData
    ] = results.map(checkResult);

    return {
      players: playerData || [],
      matches: matchData || [],
      initialVotes: initialData || [],
      summaries: summaryData || [],
      minimumVotes:
        leagueData?.minimum_rating_votes || 15
    };
  }

  function applyData(data) {
    setPlayers(data.players);
    setMatches(data.matches);
    setInitialVotes(data.initialVotes);
    setSummaries(data.summaries);
    setMinimumVotes(data.minimumVotes);
  }

  async function refresh() {
    applyData(await fetchData());
  }

  useEffect(() => {
    let cancelled = false;

    setPlayers([]);
    setMatches([]);
    setInitialVotes([]);
    setSummaries([]);
    setMatchMembers([]);
    setMatchVotes([]);
    setSelectedPlayer('');
    setSelectedMatch('');
    setSelectedMatchPlayer('');
    setRatings({ ...emptyRatings });
    setPerformanceRating('');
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
    setSelectedMatchPlayer('');
    setPerformanceRating('');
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
        }
      } catch (error) {
        if (!cancelled) {
          setMessage(error.message);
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
  }, [selectedMatch, session?.user?.id]);

  const myPlayer = players.find(
    player =>
      player.auth_user_id === session?.user?.id &&
      player.is_active &&
      !player.is_guest
  );

  const myInitialVotes = initialVotes.filter(
    vote => vote.rater_player_id === myPlayer?.id
  );

  const eligiblePlayers = players.filter(
    player =>
      player.id !== myPlayer?.id &&
      player.is_active &&
      !player.is_guest
  );

  const availablePlayers = eligiblePlayers.filter(
    player =>
      !myInitialVotes.some(
        vote => vote.rated_player_id === player.id
      )
  );

  const myMatchAttendance = matchMembers.find(
    member => member.player_id === myPlayer?.id
  );

  const canRateMatch =
    myMatchAttendance?.attendance_status === 'attended';

  const availableMatchPlayers = matchMembers.filter(
    member =>
      member.player_id !== myPlayer?.id &&
      member.attendance_status === 'attended' &&
      players.some(
        player =>
          player.id === member.player_id &&
          !player.is_guest
      ) &&
      !matchVotes.some(
        vote =>
          vote.rater_player_id === myPlayer?.id &&
          vote.rated_player_id === member.player_id
      )
  );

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
  const scoredCategories = categories.filter(category => ratings[category.key] !== 'skip');
  const average = allCategoriesFilled
    ? scoredCategories.reduce((sum, category) => sum + Number(ratings[category.key]), 0) / scoredCategories.length
    : null;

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

      checkResult(
        await supabase
          .from('player_initial_ratings')
          .insert({
            league_id: LEAGUE_ID,
            rater_player_id: myPlayer.id,
            rated_player_id: selectedPlayer,
            rating: Number(average.toFixed(2)),
            ...Object.fromEntries(categories.map(category => [
              category.key,
              ratings[category.key] === 'skip' ? null : Number(ratings[category.key])
            ]))
          })
      );

      setSelectedPlayer('');
      setRatings({ ...emptyRatings });

      await refresh();

      setMessage(
        'Yetenek değerlendirmen başarıyla kaydedildi.'
      );
    } catch (error) {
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
      loading ||
      matchLoading
    ) return;

    setLoading(true);
    setMessage('');

    try {
      const score = Number(performanceRating);

      if (
        !Number.isInteger(score) ||
        score < 1 ||
        score > 10
      ) {
        throw new Error(
          'Performans puanı 1 ile 10 arasında olmalıdır.'
        );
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
            rating: score
          })
      );

      setSelectedMatchPlayer('');
      setPerformanceRating('');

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

      <div className="actions">
        <button
          type="button"
          disabled={loading}
          className={
            mode === 'initial' ? 'primary' : ''
          }
          onClick={() => changeMode('initial')}
        >
          Yetenek değerlendirmesi
        </button>

        <button
          type="button"
          disabled={loading}
          className={
            mode === 'performance' ? 'primary' : ''
          }
          onClick={() => changeMode('performance')}
        >
          Maç performansı
        </button>
      </div>

      {message && (
        <div className="notice" role="status">
          {message}
        </div>
      )}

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
                  <span>Minimum değerlendirme</span>
                  <b>{minimumVotes}</b>
                </article>
              </div>

              <section className="panel">
                <h3>Yetenek değerlendirmesi</h3>

                <p className="muted">
                  12 yetenek kategorisi eşit ağırlıklıdır. Her başlığa 1–10 puan ver.
                  Kurtarış için oyuncuyu kalede görmediysen Değerlendiremiyorum seç; bu başlık ortalamaya katılmaz.
                </p>

                {availablePlayers.length === 0 ? (
                  <div className="empty">
                    Değerlendirebileceğin başka oyuncu
                    bulunmuyor.
                  </div>
                ) : (
                  <form onSubmit={saveInitialRating}>
                    <fieldset disabled={loading}>
                      <label>
                        Değerlendirilecek oyuncu

                        <select
                          value={selectedPlayer}
                          onChange={e => {
                            setSelectedPlayer(
                              e.target.value
                            );
                            setRatings({
                              ...emptyRatings
                            });
                          }}
                          required
                        >
                          <option value="">
                            Oyuncu seç
                          </option>

                          {availablePlayers.map(
                            player => (
                              <option
                                key={player.id}
                                value={player.id}
                              >
                                {playerName(player)}
                              </option>
                            )
                          )}
                        </select>
                      </label>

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
                          !allCategoriesFilled
                        }
                      >
                        {loading
                          ? 'Kaydediliyor…'
                          : 'Değerlendirmeyi kaydet'}
                      </button>
                    </fieldset>
                  </form>
                )}
              </section>

              <section className="panel">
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
                        {minimumVotes}
                        {' değerlendirme'}
                      </p>

                      <progress
                        value={Math.min(
                          Number(summary.vote_count),
                          minimumVotes
                        )}
                        max={minimumVotes}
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
              </section>
            </>
          )}

          {mode === 'performance' && (
            <section className="panel">
              <h3>Maç performansı değerlendirmesi</h3>

              <p className="muted">
                Katıldığın tamamlanmış maçlardaki
                diğer uygun oyuncuları
                değerlendirebilirsin.
              </p>

              <label>
                Maç seçimi

                <select
                  value={selectedMatch}
                  disabled={loading}
                  onChange={e =>
                    setSelectedMatch(e.target.value)
                  }
                >
                  <option value="">
                    Maç seç
                  </option>

                  {matches.map(match => (
                    <option
                      key={match.id}
                      value={match.id}
                    >
                      {match.match_date}
                      {' — '}
                      {match.team_a_name}
                      {' '}
                      {match.score_a ?? '-'}
                      {':'}
                      {match.score_b ?? '-'}
                      {' '}
                      {match.team_b_name}
                    </option>
                  ))}
                </select>
              </label>

              {matchLoading ? (
                <p>Maç bilgileri yükleniyor…</p>
              ) : selectedMatch && (
                <>
                  {!canRateMatch ? (
                    <div className="notice">
                      Bu maça katıldığın
                      doğrulanmadığı için
                      değerlendirme yapamazsın.
                    </div>
                  ) : availableMatchPlayers.length === 0 ? (
                    <div className="empty">
                      Değerlendirebileceğin başka
                      oyuncu bulunmuyor.
                    </div>
                  ) : (
                    <form onSubmit={savePerformanceRating}>
                      <fieldset disabled={loading}>
                        <label>
                          Oyuncu seçimi

                          <select
                            value={selectedMatchPlayer}
                            onChange={e => {
                              setSelectedMatchPlayer(
                                e.target.value
                              );
                              setPerformanceRating('');
                            }}
                            required
                          >
                            <option value="">
                              Oyuncu seç
                            </option>

                            {availableMatchPlayers.map(
                              member => (
                                <option
                                  key={member.player_id}
                                  value={member.player_id}
                                >
                                  {playerName(
                                    findPlayer(
                                      member.player_id
                                    )
                                  )}
                                  {' — '}
                                  {member.team} Takımı
                                </option>
                              )
                            )}
                          </select>
                        </label>

                        <RatingSelect
                          label="Maç performansı"
                          value={performanceRating}
                          onChange={setPerformanceRating}
                        />

                        <button
                          type="submit"
                          className="primary"
                          disabled={
                            loading ||
                            !selectedMatchPlayer ||
                            !performanceRating
                          }
                        >
                          {loading
                            ? 'Kaydediliyor…'
                            : 'Performans puanını kaydet'}
                        </button>
                      </fieldset>
                    </form>
                  )}

                  <h3>Yaptığın değerlendirmeler</h3>

                  {matchVotes
                    .filter(
                      vote =>
                        vote.rater_player_id ===
                        myPlayer.id
                    )
                    .map(vote => (
                      <article
                        className="tile"
                        key={vote.id}
                      >
                        <strong>
                          {playerName(
                            findPlayer(
                              vote.rated_player_id
                            )
                          )}
                        </strong>

                        <p>
                          Performans puanı:
                          {' '}
                          {Number(vote.rating) * 10}/100
                        </p>
                      </article>
                    ))}
                </>
              )}
            </section>
          )}
        </>
      )}
    </section>
  );
}
