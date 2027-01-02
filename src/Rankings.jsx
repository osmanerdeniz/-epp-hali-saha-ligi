import {useLeagueId} from './LeagueScope';
import React, { useEffect, useState } from 'react';
import { supabase, readViewSnapshot, writeViewSnapshot, viewSnapshotGeneration } from './supabase';
import SkillStars from './SkillStars';
import RankingPodium from './RankingPodium';
import {RankMovement} from './RankingMovement';
import SeasonReport from './SeasonReport';
import {activePlayers,activePlayerIds,onlyActiveRows} from './activeRoster.mjs';
import {currentSkillRating} from './currentSkillRanking.mjs';


const rankingTypes = [
  { id: 'skill', name: 'Yetenek' },
  { id: 'performance', name: 'Performans' },
  { id: 'consistency', name: 'İstikrar' },
  { id: 'goals', name: 'Gol Krallığı' },
  { id: 'assists', name: 'Asist Krallığı' },
  { id: 'report', name: 'Sezon Raporu' }
];

function checkResult(result) {
  if (result.error) throw result.error;
  return result.data || [];
}

function formatNumber(value) {
  if (value === null || value === undefined) {
    return '—';
  }

  return Number(value).toLocaleString('tr-TR', {
    maximumFractionDigits: 2
  });
}

function fullName(player) {
  return `${player.first_name || ''} ${player.last_name || ''}`.trim();
}

function RankingTable({ columns, rows, scoreKey, allRows = rows, previousRanks = null }) {
  if (rows.length === 0) {
    return (
      <div className="empty">
        Henüz sıralamaya uygun kayıt bulunmuyor.
      </div>
    );
  }

  return (
    <div className="table-wrap">
      <table className="ranking-table">
        <thead>
          <tr>
            <th>Sıra</th>
            <th>Oyuncu</th>

            {columns.map(column => (
              <th key={column.key}>
                {column.label}
              </th>
            ))}
          </tr>
        </thead>

        <tbody>
          {rows.map(row => {
            const rank =
              allRows.findIndex(
                item =>
                  Number(item[scoreKey]) ===
                  Number(row[scoreKey])
              ) + 1;

            return (
              <tr
                key={row.player_id}
                className={rank <= 3 ? 'ranking-top' : ''}
              >
                <td>
                  <span className="epp-ranking-number">{rank}</span><RankMovement previousRanks={previousRanks} playerId={row.player_id} rank={rank}/>
                  {rank <= 3 && <span className="epp-ranking-medal" aria-hidden="true">{['🥇','🥈','🥉'][rank - 1]}</span>}
                </td>

                <td>{fullName(row)}</td>

                {columns.map(column => (
                  <td key={column.key}>
                    {column.key === 'rating_group' ? <SkillStars group={row.rating_group}/> : formatNumber(column.key === 'average_rating' && row[column.key] != null ? Number(row[column.key]) * 10 : row[column.key])}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function Rankings({ session }) {
  const LEAGUE_ID = useLeagueId();
  const [rankingType, setRankingType] = useState('skill');

  const [periods, setPeriods] = useState([]);
  const [selectedPeriod, setSelectedPeriod] = useState('');

  const [players, setPlayers] = useState([]);
  const [skillRatings, setSkillRatings] = useState([]);
  const [currentSkill, setCurrentSkill] = useState(null);
  const [currentSkillError, setCurrentSkillError] = useState('');
  const [performance, setPerformance] = useState([]);
  const [consistency, setConsistency] = useState([]);
  const [seasonStats, setSeasonStats] = useState([]);
  const [previousRankings, setPreviousRankings] = useState(null);

  const [minimumVotes, setMinimumVotes] = useState(15);

  const [loading, setLoading] = useState(false);
  const [seasonLoading, setSeasonLoading] = useState(false);

  const [message, setMessage] = useState('');

  const [showStatistics, setShowStatistics] = useState(false);

  useEffect(() => {
    let cancelled = false;

    setPeriods([]);
    setSelectedPeriod('');
    setPlayers([]);
    setSkillRatings([]);
    setCurrentSkill(null);
    setCurrentSkillError('');
    setPerformance([]);
    setConsistency([]);
    setSeasonStats([]);
    setPreviousRankings(null);
    setMessage('');
    setLoading(false);
    setSeasonLoading(false);

    if (!supabase || !session) return;

    async function initialize() {
      const userId = session.user.id;
      const generation = viewSnapshotGeneration();
      const cached = readViewSnapshot(userId, LEAGUE_ID+':rankings-base-v2-active');
      function applyBase([periodData, playerData, skillData, leagueData]) {
        setPeriods(periodData);
        setPlayers(activePlayers(playerData));
        setSkillRatings(skillData);
        setMinimumVotes(leagueData.minimum_rating_votes ?? 15);
        const currentPeriod = periodData.find(period => period.status === 'active') || periodData.find(period => period.status === 'planned') || periodData[0];
        setSelectedPeriod(previous => periodData.some(period => period.id === previous) ? previous : currentPeriod?.id || '');
      }
      if (cached) applyBase(cached);
      setLoading(!cached);

      try {
        const results = await Promise.all([
          supabase
            .from('league_periods')
            .select('id, name, status, start_date, end_date')
            .eq('league_id', LEAGUE_ID)
            .order('created_at', { ascending: false }),

          supabase
            .from('players')
            .select(
              'id, first_name, last_name, is_active, is_guest'
            )
            .eq('league_id', LEAGUE_ID)
            .eq('is_active',true),

          supabase.rpc('get_initial_rating_groups', {
            p_league_id: LEAGUE_ID
          }),

          supabase
            .from('leagues')
            .select('minimum_rating_votes')
            .eq('id', LEAGUE_ID)
            .single()
        ]);

        if (cancelled) return;

        const value = results.map(checkResult);
        applyBase(value);
        writeViewSnapshot(userId, LEAGUE_ID+':rankings-base-v2-active', value, generation);

      } catch (error) {
        if (!cancelled) {
          setPeriods([]); setSelectedPeriod(''); setPlayers([]); setSkillRatings([]);
          setMessage(
            `Sıralamalar yüklenemedi: ${error.message}`
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    initialize();

    return () => {
      cancelled = true;
    };
  }, [session?.user?.id, LEAGUE_ID]);

  // Ability is league-wide, with current progression from the same default season as profile cards.
  // Keep this independent of the historical season selected for performance and other statistics.
  const skillSeason = periods.find(period => period.status === 'active') || periods.find(period => period.status === 'planned') || periods[0];
  const skillSeasonId = skillSeason?.id || '';
  useEffect(() => {
    let cancelled = false;
    let running = false;
    setCurrentSkill(null);
    setCurrentSkillError('');
    if (!supabase || !session || !skillSeasonId) return;

    async function loadCurrentSkill(background = false) {
      if (running || cancelled || (background && document.hidden)) return;
      running = true;
      try {
        const params = {p_league_id: LEAGUE_ID, p_season_id: skillSeasonId};
        const [progressResult, previousResult] = await Promise.all([
          supabase.rpc('get_season_skill_progress', params),
          supabase.rpc('get_previous_ranking_positions', params).then(result => result.error ? null : result.data, () => null)
        ]);
        const progress = checkResult(progressResult);
        if (cancelled) return;
        setCurrentSkill({leagueId: LEAGUE_ID, userId: session.user.id, seasonId: skillSeasonId, progress, previous: previousResult});
        setCurrentSkillError('');
      } catch (error) {
        if (!cancelled && !background) setCurrentSkillError(error.message || 'Güncel yetenek puanları yüklenemedi.');
      } finally {
        running = false;
      }
    }
    void loadCurrentSkill();
    const timer = setInterval(() => void loadCurrentSkill(true), 30000);
    const onFocus = () => void loadCurrentSkill(true);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [session?.user?.id, LEAGUE_ID, skillSeasonId]);

  const skillSnapshot = currentSkill?.leagueId === LEAGUE_ID && currentSkill?.userId === session?.user?.id && currentSkill?.seasonId === skillSeasonId ? currentSkill : null;
  const skillProgressById = new Map((skillSnapshot?.progress || []).map(row => [row.player_id, row]));

  useEffect(() => {
    let cancelled = false;

    setPerformance([]);
    setConsistency([]);
    setSeasonStats([]);
    setPreviousRankings(null);
    setSeasonLoading(false);

    if (
      !supabase ||
      !session ||
      !selectedPeriod
    ) {
      return;
    }

    let running=false;
    async function loadSeasonRankings(background=false) {
      if(running || cancelled || (background && document.hidden)) return;
      running=true;
      const userId = session.user.id;
      const key = 'rankings-season-v3:' + selectedPeriod;
      const generation = viewSnapshotGeneration();
      const cached = !background && readViewSnapshot(userId, LEAGUE_ID+':'+key);
      const applySeason = ([performanceData, consistencyData, statisticsData, previousData]) => {
        setPerformance(performanceData);
        setConsistency(consistencyData);
        setSeasonStats(statisticsData);
        setPreviousRankings(previousData || null);
      };
      if (cached) applySeason(cached);
      if(!background) {setSeasonLoading(!cached);setMessage('');}

      try {
        const params = {p_league_id:LEAGUE_ID,p_season_id:selectedPeriod};
        const results = await Promise.all([
          supabase.rpc('get_season_performance_rankings', params),
          supabase.rpc('get_season_consistency_rankings', params),
          supabase.rpc('get_season_player_stats', params),
          supabase.rpc('get_previous_ranking_positions', params).then(result=>result.error?null:result.data,()=>null)
        ]);
        if (cancelled) return;
        const value = [...results.slice(0,3).map(checkResult),results[3]];
        applySeason(value);
        setMessage('');
        writeViewSnapshot(userId, LEAGUE_ID+':'+key, value, generation);
      } catch (error) {
        if (!cancelled && !background) {
          if(!cached) {setPerformance([]);setConsistency([]);setSeasonStats([]);setPreviousRankings(null);}
          setMessage(`Sezon istatistikleri yüklenemedi: ${error.message}`);
        }
      } finally {
        running=false;
        if (!cancelled && !background) setSeasonLoading(false);
      }
    }

    void loadSeasonRankings();
    const timer=setInterval(()=>void loadSeasonRankings(true),30000);
    const onFocus=()=>void loadSeasonRankings(true);
    document.addEventListener('visibilitychange',onFocus);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange',onFocus);
    };
  }, [session?.user?.id, LEAGUE_ID, selectedPeriod]);

  const activeIds = activePlayerIds(players);
  const activePerformance = onlyActiveRows(performance,activeIds);
  const activeConsistency = onlyActiveRows(consistency,activeIds);
  const activeSeasonStats = onlyActiveRows(seasonStats,activeIds);
  function findPlayer(playerId) {
    return players.find(
      player => player.is_active && player.id === playerId
    );
  }

  function sortByScore(rows, field) {
    return [...rows].sort((a, b) => {
      const difference =
        Number(b[field] || 0) -
        Number(a[field] || 0);

      if (difference !== 0) return difference;

      return fullName(a).localeCompare(
        fullName(b),
        'tr'
      );
    });
  }

  const skillRows = skillRatings
    .filter(rating => rating.is_ready)
    .map(rating => {
      const player = findPlayer(rating.player_id);

      if (!player || player.is_guest) return null;

      return {
        ...currentSkillRating(rating, skillProgressById.get(rating.player_id)),
        first_name: player.first_name,
        last_name: player.last_name
      };
    })
    .filter(Boolean);

  const pendingSkillRows = skillRatings
    .filter(rating => !rating.is_ready)
    .map(rating => {
      const player = findPlayer(rating.player_id);

      if (!player || player.is_guest) return null;

      return {
        ...rating,
        first_name: player.first_name,
        last_name: player.last_name
      };
    })
    .filter(Boolean);

  const regularSeasonStats = activeSeasonStats.filter(
    row => {
      const player = findPlayer(row.player_id);
      return player && !player.is_guest;
    }
  );

  const goalRows = sortByScore(
    regularSeasonStats.filter(
      row => Number(row.goals) > 0
    ),
    'goals'
  );

  const assistRows = sortByScore(
    regularSeasonStats.filter(
      row => Number(row.assists) > 0
    ),
    'assists'
  );

  const selectedSeason = periods.find(
    period => period.id === selectedPeriod
  );

  function previousRanks(category) {
    if(category==='skill') {
      const previous=skillSnapshot?.previous;
      return previous?.current_skill_match_date && previous.current_skill_reliable ? previous.ranks?.current_skill || {} : null;
    }
    if(!previousRankings)return null;
    if(!previousRankings.has_prior_matches && !previousRankings.ranks?.[category])return null;
    return previousRankings.ranks?.[category] || {};
  }
  function rankingComparison() {
    if(rankingType==='report'||loading||(rankingType==='skill' ? (skillSeasonId&&!skillSnapshot) : seasonLoading))return null;
    const oldRanks=previousRanks(rankingType);
    if(!oldRanks)return <p className="muted epp-ranking-comparison">Önceki sıralama karşılaştırması henüz yok.</p>;
    const date=rankingType==='skill'?skillSnapshot.previous.current_skill_match_date:previousRankings.match_date;
    return <p className="muted epp-ranking-comparison">Karşılaştırma: {date?.split('-').reverse().join('.')} maçı öncesi · ↑ Yükseliş · ↓ Düşüş · — Aynı · Yeni</p>;
  }
  const previousPlayedRanks=previousRankings?.has_prior_matches?Object.fromEntries(sortByScore(activeSeasonStats.map(row=>({...row,matches_played:previousRankings.played?.[row.player_id]??0})),'matches_played').map((row,index)=>[row.player_id,index+1])):null;

  function renderRanking() {
    if (loading) {
      return <p>Sıralamalar yükleniyor…</p>;
    }

    if (
      rankingType !== 'skill' &&
      !selectedPeriod
    ) {
      return (
        <div className="empty">
          Henüz sezon seçilmedi.
        </div>
      );
    }

    if (
      rankingType !== 'skill' &&
      seasonLoading
    ) {
      return <p>Sezon istatistikleri yükleniyor…</p>;
    }

    if(rankingType==='report' && selectedPeriod)return <SeasonReport leagueId={LEAGUE_ID} periodId={selectedPeriod} activeIds={activeIds}/>;

    if (rankingType === 'skill') {
      if (skillSeasonId && !skillSnapshot) {
        return currentSkillError ? <p role="alert">Güncel yetenek puanları yüklenemedi: {currentSkillError}</p> : <p>Güncel yetenek puanları yükleniyor…</p>;
      }
      return (
        <>
          <h3>Yetenek sıralaması</h3>

          <p className="muted">
            {skillSeason?.name ? `${skillSeason.name} · ` : ''}Profil kartındaki güncel genel yetenek puanına göre sıralanır. Başlangıç puanı, tamamlanan maç değerlendirmeleriyle güncellenir. Kurtarış yalnızca kaleci gücünde kullanılır.
          </p>

          <p>
            Minimum değerlendirme sayısı:
            {' '}
            <strong>{minimumVotes}</strong>
          </p>

          <RankingTable
            rows={sortByScore(
              skillRows,
              'average_rating'
            )}
            scoreKey="average_rating"
            previousRanks={previousRanks('skill')}
            columns={[
              {
                key: 'average_rating',
                label: 'Güncel yetenek / 100'
              },
              {
                key: 'vote_count',
                label: 'Oy'
              },
              {
                key: 'rating_group',
                label: 'Başlangıç yetenek seviyesi'
              }
            ]}
          />

          {pendingSkillRows.length > 0 && (
            <section className="panel">
              <h3>
                Değerlendirmesi devam eden oyuncular
              </h3>

              {pendingSkillRows.map(player => (
                <article
                  className="tile"
                  key={player.player_id}
                >
                  <strong>{fullName(player)}</strong>

                  <p>
                    {player.vote_count} / {minimumVotes}
                    {' değerlendirme'}
                  </p>

                  <progress
                    value={Math.min(
                      Number(player.vote_count),
                      minimumVotes
                    )}
                    max={minimumVotes}
                  />

                  <p className="muted">
                    {Math.max(
                      0,
                      minimumVotes -
                      Number(player.vote_count)
                    )}
                    {' değerlendirme daha gerekli'}
                  </p>
                </article>
              ))}
            </section>
          )}
        </>
      );
    }

    if (rankingType === 'performance') {
      return (
        <>
          <h3>Performans sıralaması</h3>

          <p className="muted">
            Tamamlanan maçlarda alınan oyuncu
            değerlendirmelerinin ortalaması.
          </p>

          <RankingTable
            rows={sortByScore(
              activePerformance,
              'average_rating'
            )}
            scoreKey="average_rating"
            previousRanks={previousRanks('performance')}
            columns={[
              {
                key: 'average_rating',
                label: 'Performans / 100'
              },
              {
                key: 'rated_match_count',
                label: 'Maç'
              },
              {
                key: 'vote_count',
                label: 'Oy'
              }
            ]}
          />
        </>
      );
    }

    if (rankingType === 'consistency') {
      const rows = [...activeConsistency].sort(
        (a, b) =>
          Number(b.consistency_points) -
          Number(a.consistency_points) ||
          Number(b.attended_count) -
          Number(a.attended_count) ||
          fullName(a).localeCompare(
            fullName(b),
            'tr'
          )
      );

      return (
        <>
          <h3>İstikrar sıralaması</h3>

          <p className="muted">
            Katılım +1, mazeretsiz katılmama −1,
            mazeretli katılmama 0 puandır.
            Yetersiz katılım nedeniyle iptal edilen
            maçlarda hak edilen bonus korunur.
          </p>

          <RankingTable
            rows={rows}
            scoreKey="consistency_points"
            previousRanks={previousRanks('consistency')}
            columns={[
              {
                key: 'consistency_points',
                label: 'Puan'
              },
              {
                key: 'attended_count',
                label: 'Katılım'
              },
              {
                key: 'excused_count',
                label: 'Mazeretli'
              },
              {
                key: 'unexcused_count',
                label: 'Mazeretsiz'
              },
              {
                key: 'cancelled_bonus_count',
                label: 'İptal bonusu'
              }
            ]}
          />
        </>
      );
    }

    if (rankingType === 'goals') {
      return (
        <>
          <RankingPodium rows={goalRows} scoreKey="goals" session={session} previousRanks={previousRanks('goals')}/>
          {(goalRows.length===0 || goalRows.length>3) && <RankingTable
            rows={goalRows.slice(3)}
            allRows={goalRows}
            scoreKey="goals"
            previousRanks={previousRanks('goals')}
            columns={[
              {
                key: 'goals',
                label: 'Gol'
              },
              {
                key: 'assists',
                label: 'Asist'
              }
            ]}
          />}
        </>
      );
    }

    if (rankingType === 'assists') {
      return (
        <>
          <RankingPodium rows={assistRows} scoreKey="assists" session={session} previousRanks={previousRanks('assists')}/>
          {(assistRows.length===0 || assistRows.length>3) && <RankingTable
            rows={assistRows.slice(3)}
            allRows={assistRows}
            scoreKey="assists"
            previousRanks={previousRanks('assists')}
            columns={[
              {
                key: 'assists',
                label: 'Asist'
              },
              {
                key: 'goals',
                label: 'Gol'
              }
            ]}
          />}
        </>
      );
    }

    return null;
  }

  if (!session) {
    return (
      <section className="panel">
        <h2>Sıralamalar</h2>

        <p>
          Sıralamaları görmek için giriş yapmalısın.
        </p>
      </section>
    );
  }

  return (
    <section className="panel">
      <div className="panelhead">
        <h2>Lig sıralamaları</h2>
      </div>

      <div className="ranking-tabs">
        {rankingTypes.map(type => (
          <button
            key={type.id}
            type="button"
            className={
              rankingType === type.id
                ? 'primary'
                : ''
            }
            onClick={() => setRankingType(type.id)}
          >
            {type.name}
          </button>
        ))}
      </div>

      {rankingType !== 'skill' && (
        <label>
          Sezon seçimi

          <select
            value={selectedPeriod}
            onChange={event =>
              setSelectedPeriod(event.target.value)
            }
          >
            <option value="">Sezon seç</option>

            {periods.map(period => (
              <option
                key={period.id}
                value={period.id}
              >
                {period.name}
              </option>
            ))}
          </select>
        </label>
      )}

      {message && (
        <div className="notice" role="status">
          {message}
        </div>
      )}

      {rankingComparison()}
      {renderRanking()}

      {selectedPeriod && rankingType!=='report' && (
        <section className="panel">
          <div className="panelhead">
            <h3>Sezon oyuncu istatistikleri</h3>

            <button
              type="button"
              onClick={() =>
                setShowStatistics(previous => !previous)
              }
            >
              {showStatistics
                ? 'Gizle'
                : 'Göster'}
            </button>
          </div>

          {showStatistics && (
            <>
              <p className="muted">
                {selectedSeason?.name}
              </p>

              <p className="muted">
                Maç istatistikleri tamamlanan maçlarda gerçek katılımı olan oyunculara göre hesaplanır. Ek katılım bonusu ayrı gösterilir.
              </p>

              {seasonLoading ? (
                <p>İstatistikler yükleniyor…</p>
              ) : activeSeasonStats.length === 0 ? (
                <div className="empty">
                  Henüz istatistik bulunmuyor.
                </div>
              ) : (
                <div className="table-wrap">
                  <table className="ranking-table">
                    <thead>
                      <tr>
                        <th>Sıra</th>
                        <th>Oyuncu</th>
                        <th>Maç</th>
                        <th>G</th>
                        <th>B</th>
                        <th>M</th>
                        <th>Gol</th>
                        <th>Asist</th>
                        <th>Ek bonus</th>
                      </tr>
                    </thead>

                    <tbody>
                      {sortByScore(
                        activeSeasonStats,
                        'matches_played'
                      ).map((player,index) => (
                        <tr key={player.player_id}>
                          <td className="epp-ranking-number">{index+1}<RankMovement previousRanks={previousPlayedRanks} playerId={player.player_id} rank={index+1}/></td>
                          <td>
                            {fullName(player)}
                          </td>

                          <td>
                            {player.matches_played}
                          </td>

                          <td>{player.wins}</td>
                          <td>{player.draws}</td>
                          <td>{player.losses}</td>
                          <td>{player.goals}</td>
                          <td>{player.assists}</td>
                          <td>{formatNumber(player.attendance_bonus ?? 0)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <p className="muted">
                G: Galibiyet · B: Beraberlik ·
                M: Mağlubiyet
              </p>
            </>
          )}
        </section>
      )}
    </section>
  );
}
