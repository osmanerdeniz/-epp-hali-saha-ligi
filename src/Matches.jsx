import {useLeagueId} from './LeagueScope';
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { supabase, readViewSnapshot, writeViewSnapshot, viewSnapshotGeneration } from './supabase';
import MatchWeather from './MatchWeather';
import MatchFee from './MatchFee';
import MatchFormation from './MatchFormation';
import { CompletedMatchFeature } from './MatchDayFeature';
import { validateTeamGoalTotals } from './matchScoreValidation.mjs';
import { balanceTeams, buildBalanceProfiles, teamBalanceSummary } from './teamBalance.mjs';


const halfHourTimes = Array.from({ length: 48 }, (_, index) =>
  String(Math.floor(index / 2)).padStart(2, '0') + ':' + (index % 2 === 0 ? '00' : '30')
);

function MatchTimeSelect({ value, onChange, required = false, originalValue }) {
  const legacy = originalValue && !halfHourTimes.includes(originalValue);
  return <select required={required} value={value} onChange={e => onChange(e.target.value)}>
    <option value="">{required ? 'Saat seç' : 'Belirtilmedi'}</option>
    {legacy && value === originalValue && <option value={originalValue}>{originalValue} (mevcut kayıt)</option>}
    {halfHourTimes.map(time => <option key={time} value={time}>{time}</option>)}
  </select>;
}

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

function MatchDetailDialog({title,onClose,loading,children}) {
  const ref=useRef(null);
  useEffect(()=>{
    const dialog=ref.current;
    if(dialog&&!dialog.open)dialog.showModal();
    return()=>{if(dialog?.open)dialog.close();};
  },[]);
  return createPortal(
    <dialog ref={ref} className="epp-match-detail-dialog" aria-label={title} onCancel={e=>{e.preventDefault();if(!loading)onClose();}}>
      <header className="epp-match-dialog-header"><strong>{title}</strong><button type="button" className="epp-match-dialog-close" aria-label="Maç detaylarını kapat" disabled={loading} onClick={onClose}>×</button></header>
      <div className="epp-match-list-details">{children}</div>
    </dialog>,document.body
  );
}

export default function Matches({
  session,
  isAdmin = false,
  isMainAdmin = false,
  canEditTeams = isAdmin,
  playerId = null,
  canModerateComments = isAdmin,
  onVote
}) {
  const LEAGUE_ID = useLeagueId();
  const formRef = useRef(null);
  const [matches, setMatches] = useState([]);
  const [polls, setPolls] = useState([]);
  const [players, setPlayers] = useState([]);
  const [venues, setVenues] = useState([]);
  const [periods, setPeriods] = useState([]);
  const [form, setForm] = useState({ ...emptyForm });
  const [roster, setRoster] = useState({});
  const [editingMatch, setEditingMatch] = useState(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [expandedMatch, setExpandedMatch] = useState(null);
  const [matchDetails, setMatchDetails] = useState(null);
  const [teamEditor, setTeamEditor] = useState(null);
  const [formationRefresh, setFormationRefresh] = useState(0);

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
        .select('id, first_name, last_name, is_active, is_guest, rented_keeper_slot')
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
        .order('created_at', { ascending: false }),
      supabase.from('weekly_polls').select('id,match_id,week_start,status,opens_at,closes_at').eq('league_id',LEAGUE_ID)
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
    setPolls(data[4] || []);
  }

  async function refresh() {
    applyData(await fetchAll());
    setFormationRefresh(v=>v+1);
  }

  useEffect(() => {
    let cancelled = false;

    setMatches([]);
    setPolls([]);
    setPlayers([]);
    setVenues([]);
    setPeriods([]);
    setExpandedMatch(null);
    setMatchDetails(null);
    setTeamEditor(null);
    setEditingMatch(null);
    setForm({ ...emptyForm });
    setRoster({});
    setMessage('');
    setLoading(false);

    if (!supabase || !session) return;

    async function initialize() {
      const userId = session?.user?.id;
      const generation = viewSnapshotGeneration();
      const cached = !isAdmin ? readViewSnapshot(userId, LEAGUE_ID+':matches') : null;
      if (cached) applyData(cached);
      setLoading(!cached);

      try {
        const data = await fetchAll();
        if (!cancelled) {
          applyData(data);
          if (!isAdmin) writeViewSnapshot(userId, LEAGUE_ID+':matches', data, generation);
        }
      } catch (error) {
        if (!cancelled) {
          setMatches([]); setPolls([]); setPlayers([]); setVenues([]); setPeriods([]);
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
      if (!window.confirm('Skor, gol, kendi kalesine gol ve asist bilgileri sıfırlanacak. Devam edilsin mi?')) return;
      setRoster(previous => Object.fromEntries(Object.entries(previous).map(
        ([id, item]) => [id, { ...item, goals: 0, ownGoals: 0, assists: 0, attendance_status: 'pending' }]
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
    if (existing && (Number(existing.goals) > 0 || Number(existing.ownGoals) > 0 || Number(existing.assists) > 0)) {
      setMessage('Gol, kendi kalesine gol veya asist kaydı olan oyuncuyu çıkarmadan önce istatistiklerini düzeltin.');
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
          ownGoals: 0,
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
    if (clearStats && (Number(item.goals) > 0 || Number(item.ownGoals) > 0 || Number(item.assists) > 0) &&
        !window.confirm('Bu oyuncunun gol, kendi kalesine gol ve asist bilgileri sıfırlanacak. Devam edilsin mi?')) return;
    setRoster(previous => ({
      ...previous,
      [playerId]: {
        ...previous[playerId],
        [field]: value,
        ...(clearStats ? { goals: 0, ownGoals: 0, assists: 0 } : {})
      }
    }));
  }

  async function fetchDetails(matchId) {
    const results = await Promise.all([
      supabase
        .from('match_players')
        .select('player_id, team, attendance_status, own_goal_count')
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
          ownGoals: member.own_goal_count || 0,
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
      setExpandedMatch(null);
      setMatchDetails(null);
      setTeamEditor(null);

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

    for (const key of ['start_time', 'end_time']) {
      const value = form[key];
      if (value && !halfHourTimes.includes(value) && value !== editingMatch?.[key]?.slice(0, 5)) {
        throw new Error('Maç saatleri yalnızca 00 veya 30 dakika olarak seçilebilir.');
      }
    }

    const entries = Object.entries(roster);

    for (const [, item] of entries) {
      if (
        !Number.isInteger(Number(item.goals)) ||
        Number(item.goals) < 0 ||
        !Number.isInteger(Number(item.ownGoals)) ||
        Number(item.ownGoals) < 0 ||
        !Number.isInteger(Number(item.assists)) ||
        Number(item.assists) < 0
      ) {
        throw new Error(
          'Gol, kendi kalesine gol ve asist sayıları negatif olmayan tam sayı olmalıdır.'
        );
      }

      if (
        (Number(item.goals) > 0 ||
          Number(item.ownGoals) > 0 ||
          Number(item.assists) > 0) &&
        item.attendance_status !== 'attended'
      ) {
        throw new Error(
          'Gol, kendi kalesine gol veya asist girilen oyuncunun katılım durumu Katıldı olmalıdır.'
        );
      }
    }

    if (form.status !== 'completed') {
      if (
        entries.some(([, item]) =>
          Number(item.goals) > 0 ||
          Number(item.ownGoals) > 0 ||
          Number(item.assists) > 0
        )
      ) {
        throw new Error(
          'Gol, kendi kalesine gol ve asistler tamamlanan maçlara kaydedilmelidir.'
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

    validateTeamGoalTotals(attendedA.map(([, item])=>item), attendedB.map(([, item])=>item), scoreA, scoreB);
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
        own_goals: Number(item.ownGoals),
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

  async function openMatchPoll(match) {
    if (!session || !isAdmin || loading || match.status !== 'planned') return;
    if (!window.confirm(match.match_date + ' tarihli maçın katılım anketi şimdi açılsın mı? Mevcut haftalık anket varsa uygun olduğu takdirde maça bağlanacak.')) return;
    setLoading(true);setMessage('');
    try {
      checkResult(await supabase.rpc('admin_open_match_poll',{p_match_id:match.id}));
      await refresh();
      setMessage('Katılım anketi açıldı ve maça bağlandı. Katılım bölümünden cevapları takip edebilirsin.');
    } catch (error) {
      setMessage('Anket açılamadı: '+error.message);
    } finally {setLoading(false);}
  }
  function renderPollAction(match) {
    const linked=polls.find(p=>p.match_id===match.id);
    const starts=Date.parse(match.match_date+'T'+match.start_time?.slice(0,5)+':00+03:00');
    const active=linked?.status==='open' && Date.parse(linked.opens_at)<=Date.now() && (!linked.closes_at || Date.parse(linked.closes_at)>Date.now());
    if (linked && (active || ['closed','cancelled'].includes(linked.status) || (linked.closes_at && Date.parse(linked.closes_at)<=Date.now()))) {
      return <p className="muted">Katılım anketi: {active?'Açık':linked.status==='cancelled'?'İptal edildi':'Kapalı'}</p>;
    }
    if (!isAdmin || match.status!=='planned' || !Number.isFinite(starts) || starts<=Date.now()) return null;
    return <button type="button" className="primary" disabled={loading} onClick={()=>openMatchPoll(match)}>Katılım anketi aç</button>;
  }

  function closeDetails(){
    setExpandedMatch(null);
    setMatchDetails(null);
    setTeamEditor(null);
  }

  async function showDetails(match) {
    setTeamEditor(null);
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

  function memberSignature(details) {
    return JSON.stringify(details.members.map(m => [m.player_id, m.team, m.attendance_status, m.own_goal_count]).sort((a,b)=>a[0].localeCompare(b[0])));
  }

  async function fetchPollCandidates(matchId) {
    const poll = checkResult(await supabase.from('weekly_polls')
      .select('id,status,opens_at').eq('league_id',LEAGUE_ID).eq('match_id',matchId).maybeSingle());
    if (!poll || !['open','closed'].includes(poll.status) || Date.parse(poll.opens_at) > Date.now())
      throw new Error('Bu maça bağlı açılmış veya kapanmış bir katılım anketi bulunamadı.');
    const [responses, activePlayers] = (await Promise.all([
      supabase.from('weekly_poll_responses').select('player_id').eq('poll_id',poll.id).eq('response','accepted'),
      supabase.from('players').select('id,first_name,last_name,is_guest,rented_keeper_slot').eq('league_id',LEAGUE_ID).eq('is_active',true)
    ])).map(checkResult);
    const ids = new Set((responses || []).map(r=>r.player_id));
    const candidates = (activePlayers || []).filter(p=>ids.has(p.id))
      .sort((a,b)=>(a.first_name+' '+a.last_name).localeCompare(b.first_name+' '+b.last_name,'tr'));
    return {pollId:poll.id,candidates};
  }

  async function fetchBalanceProfiles(match, candidates, members) {
    const [skills,categories,preferences,progress] = (await Promise.all([
      supabase.rpc('get_initial_rating_groups',{p_league_id:LEAGUE_ID}),
      supabase.rpc('get_card_category_averages_v2',{p_league_id:LEAGUE_ID}),
      supabase.from('player_preferred_positions').select('player_id,position,players!inner(league_id)').eq('players.league_id',LEAGUE_ID),
      match.season_id ? supabase.rpc('get_season_skill_progress',{p_league_id:LEAGUE_ID,p_season_id:match.season_id}) : Promise.resolve({data:[]})
    ])).map(checkResult);
    const ids = new Set(members.map(m=>m.player_id));
    const relevant = new Map(players.filter(p=>ids.has(p.id)).map(p=>[p.id,p]));
    candidates.forEach(p=>relevant.set(p.id,p));
    return buildBalanceProfiles([...relevant.values()],{skills,categories,preferences,progress});
  }

  function generateBalancedDraft(editor) {
    const history = [...(editor.balanceHistory || [])];
    if (history.length && history[history.length-1]!==editor.draft) history.push(editor.draft);
    const draft = balanceTeams(editor.candidates,editor.original,editor.balanceProfiles,history);
    const previous = history[history.length-1];
    const samePartition = previous && (Object.keys(draft).every(id=>previous[id]===draft[id]) ||
      Object.keys(draft).every(id=>previous[id] && previous[id]!==draft[id]));
    return {...editor,draft,balanceHistory:[...history,draft].slice(-12),
      balanceNotice:samePartition?'Aynı sayı ve kaleci dengesinde yeni bir kadro bulunamadı.':'Dengeli kadro hazır. İstersen yeniden oluştur veya elle değiştir.',
      autoCandidateKey:JSON.stringify(editor.candidates.map(p=>p.id).sort())};
  }

  async function openTeamEditor(match, autoBalance = false) {
    if (!canEditTeams || !session || loading || match.status !== 'planned') return;
    if (autoBalance && teamEditor?.matchId===match.id && teamEditor.balanceProfiles) {
      try {setTeamEditor(generateBalancedDraft(teamEditor));}
      catch(error){setMessage(error.message);}
      return;
    }
    setLoading(true);setMessage('');
    try {
      const [details,source,freshMatch] = await Promise.all([
        fetchDetails(match.id),fetchPollCandidates(match.id),
        supabase.from('matches').select('id,status,season_id').eq('league_id',LEAGUE_ID).eq('id',match.id).single().then(checkResult)
      ]);
      if (freshMatch.status !== 'planned') throw new Error('Yalnızca planlanmış maçların takımları düzenlenebilir.');
      if (details.ratings.length || details.goals.length || details.assists.length || details.members.some(m => m.own_goal_count > 0)) throw new Error('Bu maçın istatistikleri mevcut. Maç Yönetimi bölümünü kullanın.');
      setMatchDetails(details);
      const editor={matchId:match.id,pollId:source.pollId,candidates:source.candidates,
        original:details.members,signature:memberSignature(details),
        draft:Object.fromEntries(details.members.map(m=>[m.player_id,m.team]))};
      if (autoBalance) {
        editor.balanceProfiles=await fetchBalanceProfiles(freshMatch,source.candidates,details.members);
        setTeamEditor(generateBalancedDraft(editor));
      } else setTeamEditor(editor);
    } catch(error) {setMessage(error.message);}
    finally {setLoading(false);}
  }

  function chooseTeam(playerId,team) {
    if (!canEditTeams || loading || !playerId) return;
    setTeamEditor(prev => {
      if (!prev || !prev.candidates.some(p=>p.id===playerId)) return prev;
      const existing=prev.original.find(m=>m.player_id===playerId);
      if (existing && existing.attendance_status !== 'pending') return prev;
      return {...prev,draft:{...prev.draft,[playerId]:team}};
    });
  }

  function undoTeamChoice(playerId) {
    setTeamEditor(prev => {
      if (!prev || loading) return prev;
      const draft={...prev.draft};
      const original=prev.original.find(m=>m.player_id===playerId);
      if (original) draft[playerId]=original.team; else delete draft[playerId];
      return {...prev,draft};
    });
  }

  async function savePollTeams(match) {
    if (!canEditTeams || !session || loading || teamEditor?.matchId !== match.id || match.status!=='planned') return;
    const draft=teamEditor;
    const changes=Object.entries(draft.draft).filter(([id,team])=>draft.original.find(m=>m.player_id===id)?.team!==team);
    if (!changes.length) {setTeamEditor(null);return;}
    setLoading(true);setMessage('');
    let saved=false;
    try {
      const [freshMatch,details,source]=await Promise.all([
        supabase.from('matches').select('*').eq('league_id',LEAGUE_ID).eq('id',match.id).single().then(checkResult),
        fetchDetails(match.id),fetchPollCandidates(match.id)
      ]);
      if (freshMatch.status!=='planned' || details.ratings.length || details.goals.length || details.assists.length || details.members.some(m => m.own_goal_count > 0))
        throw new Error('Maç durumu veya istatistikleri değişti. Kadro düzenlenemedi.');
      if (source.pollId!==draft.pollId || memberSignature(details)!==draft.signature)
        throw new Error('Maç kadrosu veya bağlı anket değişti. Takım seçimini yeniden açın.');
      if (draft.autoCandidateKey && JSON.stringify(source.candidates.map(p=>p.id).sort())!==draft.autoCandidateKey)
        throw new Error('Geliyorum listesi değişti. Anket listesini yenileyip yeniden dengeli takım oluşturun.');
      const accepted=new Set(source.candidates.map(p=>p.id));
      if(changes.some(([id,team])=>!accepted.has(id) || !['A','B'].includes(team)))
        throw new Error('Seçilen oyunculardan biri artık Geliyorum listesinde değil. Anketi yeniden yükleyin.');
      const members=new Map(details.members.map(m=>[m.player_id,{...m}]));
      changes.forEach(([id,team])=>{
        const old=members.get(id);
        if(old && old.attendance_status!=='pending') throw new Error('Katılım durumu belirlenmiş oyuncunun takımı bu ekrandan değiştirilemez.');
        members.set(id,{player_id:id,team,attendance_status:old?.attendance_status || 'pending'});
      });
      const payload={
        match_date:freshMatch.match_date,start_time:freshMatch.start_time,end_time:freshMatch.end_time,
        venue_id:freshMatch.venue_id,season_id:freshMatch.season_id,description:freshMatch.description,
        team_a_name:freshMatch.team_a_name,team_b_name:freshMatch.team_b_name,
        score_a:null,score_b:null,status:'planned'
      };
      checkResult(await supabase.rpc('save_match_atomic',{p_league_id:LEAGUE_ID,p_match_id:match.id,p_match:payload,
        p_roster:[...members.values()].map(m=>({player_id:m.player_id,team:m.team,attendance_status:m.attendance_status,goals:0,own_goals:0,assists:0,goal_count:0,assist_count:0}))}));
      saved=true;
      setTeamEditor(null);
      setMatchDetails(await fetchDetails(match.id));
      // Any open general editing form may now contain an old roster.
      if(editingMatch?.id===match.id) resetForm();
      await refresh();
      setMessage('Takımlar başarıyla maç kadrosuna kaydedildi.');
    } catch(error) {setMessage(saved?'Takımlar kaydedildi ancak ekran yenilenemedi: '+error.message:'Takımlar kaydedilemedi: '+error.message);}
    finally {setLoading(false);}
  }

  function playerName(id) {
    const player = players.find(item => item.id === id);

    return player
      ? `${player.first_name} ${player.last_name}`
      : 'Oyuncu';
  }

  const balanceSummary = teamEditor?.balanceProfiles ? teamBalanceSummary(teamEditor.draft,teamEditor.balanceProfiles) : null;
  const roleLabels = {KL:'KLC',DF:'DFS',OS:'ORT',FV:'HÜC'};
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

  const today = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date());
  const currentMatch = matches.find(match => match.status === 'planned' && match.match_date >= today);
  // Number matches chronologically, independent of the display order.
  const matchDateKey = match => (match.match_date || '') + 'T' + (match.start_time || '');
  const matchNumbers = new Map([...matches].sort((a,b)=>matchDateKey(a).localeCompare(matchDateKey(b)) || a.id.localeCompare(b.id)).map((match,index)=>[match.id,index+1]));
  const orderedMatches = currentMatch ? [currentMatch,...matches.filter(match=>match.id!==currentMatch.id)] : matches;
  const renderMatchCard = match => (
          <article className={'epp-match-list-item'+(expandedMatch===match.id?' is-expanded':'')} key={match.id} onClick={event=>{if(event.target===event.currentTarget&&!loading)void showDetails(match);}}>
            <button type="button" className="epp-match-list-row" aria-haspopup="dialog" aria-expanded={expandedMatch===match.id} disabled={loading} onClick={()=>showDetails(match)}>
              <strong className="epp-match-list-number">{matchNumbers.get(match.id)}. Maç</strong>
              <span className="epp-match-list-date">{match.match_date?.split('-').reverse().join('.') || '—'} <small>{match.start_time?.slice(0,5)}</small></span>
              <span className={'epp-match-list-status status-'+match.status}>{match.id===currentMatch?.id?'Sıradaki maç':statusLabels[match.status]||match.status}</span>
              <span className="epp-match-list-score">{match.status==='completed'&&match.score_a!=null&&match.score_b!=null?match.score_a+' : '+match.score_b:'—'}</span>
              <span className="epp-match-list-chevron" aria-hidden="true">{expandedMatch===match.id?'▴':'▾'}</span>
            </button>
            {expandedMatch===match.id && <MatchDetailDialog title={matchNumbers.get(match.id)+'. Maç · '+match.match_date?.split('-').reverse().join('.')} loading={loading} onClose={closeDetails}>
            {message && <div className="notice" role="status">{message}</div>}
            {match.status==='completed'&&match.score_a!=null&&match.score_b!=null&&matchDetails&&(
              <CompletedMatchFeature key={match.id} match={match} session={session} playerId={playerId} isAdmin={canModerateComments} onVote={onVote}
                matchData={{id:match.id,members:matchDetails.members,extra:matchDetails.goals,third:matchDetails.assists,
                  names:Object.fromEntries(players.map(p=>[p.id,[p.first_name,p.last_name].filter(Boolean).join(' ')]))}}/>
            )}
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

            {!(match.status==='completed'&&match.score_a!=null&&match.score_b!=null&&matchDetails)&&<strong>
              {match.team_a_name}
              {' '}
              {match.score_a ?? '-'}
              {' : '}
              {match.score_b ?? '-'}
              {' '}
              {match.team_b_name}
            </strong>}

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

            {match.status === 'planned' && <MatchWeather matchDate={match.match_date} startTime={match.start_time} latitude={match.venues?.latitude} longitude={match.venues?.longitude}/>}

            {renderPollAction(match)}
            {isAdmin && <div className="actions">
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
            </div>}

            <MatchFormation key={'formation-'+match.id} match={match} session={session} players={players} editable={isAdmin} refreshToken={formationRefresh}/>
            <MatchFee key={match.id} matchId={match.id} session={session} isAdmin={isAdmin}/>
            {expandedMatch === match.id && matchDetails && (
              <>
              {canEditTeams && match.status === 'planned' && (
                <div className="actions">
                  <button type="button" className="primary" disabled={loading} onClick={()=>openTeamEditor(match)}>
                    {teamEditor?.matchId===match.id?'Anket listesini yenile':'Anketten oyuncu seç'}
                  </button>
                  <button type="button" className="primary" disabled={loading} onClick={()=>openTeamEditor(match,true)}>
                    {teamEditor?.matchId===match.id && teamEditor.balanceProfiles ? 'Yeniden dengeli takım oluştur' : 'Dengeli takım oluştur'}
                  </button>
                  {teamEditor?.matchId===match.id && <button type="button" disabled={loading} onClick={()=>setTeamEditor(null)}>Vazgeç</button>}
                </div>
              )}
              {teamEditor?.matchId===match.id && <p className="muted">{teamEditor.candidates.length} aktif oyuncu Geliyorum listesinde. Değişiklikler kaydedilene kadar taslak olarak kalır.</p>}
              {teamEditor?.matchId===match.id && teamEditor.balanceProfiles && <>
                <p className="notice" role="status">{teamEditor.balanceNotice}</p>
                {Object.values(balanceSummary).some(t=>t.estimated>0) && <p className="muted">Puanı olmayan oyuncular için varsa mevcut puanların ortalaması kullanılır. Hiç puan yoksa yalnızca sayı ve mevki dengelenir; profil puanları değişmez.</p>}
              </>}
              <div className="grid">
                {['A', 'B'].map(team => (
                  <section className="panel" key={team}>
                    <h3>
                      {team === 'A'
                        ? match.team_a_name
                        : match.team_b_name}
                    </h3>

                    {teamEditor?.matchId===match.id ? <>
                      <p className="muted">{Object.values(teamEditor.draft).filter(t=>t===team).length} oyuncu</p>
                      {balanceSummary && <p className="muted">
                        <strong>Ortalama güç: {balanceSummary[team].average==null?'—':(balanceSummary[team].average*10).toLocaleString('tr-TR',{maximumFractionDigits:2})}{balanceSummary[team].average!=null && balanceSummary[team].estimated>0?' (tahmini)':''}</strong>
                        {' · '}{Object.entries(roleLabels).map(([role,label])=>label+' '+balanceSummary[team].roles[role]).join(' · ')}
                        {balanceSummary[team].unknownRole>0?' · Mevki belirsiz '+balanceSummary[team].unknownRole:''}
                      </p>}
                      {Object.entries(teamEditor.draft).filter(([,t])=>t===team).map(([id])=>{
                        const old=teamEditor.original.find(m=>m.player_id===id);
                        const changed=old?.team!==team;
                        const p=teamEditor.candidates.find(p=>p.id===id);
                        return <div key={id} className="tile">
                          <strong>{p?p.first_name+' '+p.last_name:playerName(id)}</strong>
                          {teamEditor.balanceProfiles && <small className="muted"> · {roleLabels[teamEditor.balanceProfiles[id]?.role] || 'Mevki belirsiz'}</small>}
                          {!p && <p className="muted">Mevcut kadro · Anket listesinde değil</p>}
                          {changed && <button type="button" disabled={loading} onClick={()=>undoTeamChoice(id)}>Seçimi geri al</button>}
                        </div>;
                      })}
                      <label>Geliyorum listesinden oyuncu ekle
                        <select value="" disabled={loading} onChange={e=>chooseTeam(e.target.value,team)}>
                          <option value="">Oyuncu seç</option>
                          {teamEditor.candidates.filter(p=>teamEditor.draft[p.id]!==team &&
                            !teamEditor.original.some(m=>m.player_id===p.id && m.attendance_status!=='pending'))
                            .map(p=><option key={p.id} value={p.id}>{p.first_name} {p.last_name}{teamEditor.draft[p.id]?' (diğer takımdan taşı)':''}</option>)}
                        </select>
                      </label>
                    </> : matchDetails.members
                      .filter(member => member.team === team)
                      .map(member => (
                        <div key={member.player_id}>
                          <strong>
                            {playerName(member.player_id)}
                          </strong>

                          {match.status === 'completed' && (
                            <p>
                              {attendanceOptions[
                                member.attendance_status
                              ] || 'Belirlenmedi'}
                            </p>
                          )}

                          {match.status === 'completed' && (
                            <p>
                              Gol: {
                                matchDetails.goals.find(
                                  item =>
                                    item.player_id ===
                                    member.player_id
                                )?.goal_count || 0
                              }
                              {member.own_goal_count > 0 && ` | Kendi kalesine gol: ${member.own_goal_count}`}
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
              {teamEditor?.matchId===match.id && <div className="actions">
                <button type="button" className="primary" disabled={loading || !Object.entries(teamEditor.draft).some(([id,t])=>teamEditor.original.find(m=>m.player_id===id)?.team!==t)} onClick={()=>savePollTeams(match)}>Takımları kaydet</button>
              </div>}
              </>
            )}
            </MatchDetailDialog>}
          </article>
  );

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

      <div className="epp-match-list">
        {orderedMatches.length===0?<p>{loading?'Maçlar yükleniyor…':'Henüz maç kaydı yok.'}</p>:orderedMatches.map(renderMatchCard)}
      </div>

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
            <MatchTimeSelect required value={form.start_time}
              originalValue={editingMatch?.start_time?.slice(0, 5)}
              onChange={value => changeField('start_time', value)}
            />
          </label>

          <label>
            Bitiş saati
            <MatchTimeSelect value={form.end_time}
              originalValue={editingMatch?.end_time?.slice(0, 5)}
              onChange={value => changeField('end_time', value)}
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

          {form.status === 'completed' && Object.keys(roster).length > 0 && (
            <div className="actions">
              <button type="button" className="primary"
                disabled={loading || Object.values(roster).every(item => item.attendance_status === 'attended')}
                onClick={() => setRoster(previous => Object.fromEntries(
                  Object.entries(previous).map(([id, item]) => [id, { ...item, attendance_status: 'attended' }])
                ))}>
                Tüm oyuncular katıldı
              </button>
              <small className="muted">
                {Object.values(roster).filter(item => item.attendance_status === 'attended').length}/{Object.keys(roster).length} katıldı. Katılmayanları aşağıdan tek tek düzeltebilirsin.
              </small>
            </div>
          )}

          <p>
            {form.team_a_name}: {teamACount} oyuncu
          </p>

          <p>
            {form.team_b_name}: {teamBCount} oyuncu
          </p>

          {players.filter(
            player => (player.is_active && player.rented_keeper_slot == null) || roster[player.id]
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
                  {player.rented_keeper_slot != null ? ' (Ücretsiz)' : player.is_guest ? ' (Misafir)' : ''}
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
                          Kendi kalesine gol
                          <input
                            type="number"
                            min="0"
                            step="1"
                            disabled={item.attendance_status !== 'attended' || loading}
                            value={item.ownGoals}
                            onChange={e => updateRoster(player.id, 'ownGoals', e.target.value)}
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

 
    </section>
  );
}