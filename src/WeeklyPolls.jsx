import {useLeagueId} from './LeagueScope';
import PollGuestInvites from './PollGuestInvites';
import WaitlistPanel from './WaitlistPanel';
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { supabase } from './supabase';


const responseOptions = {
  accepted: 'Geliyorum',
  declined: 'Gelemiyorum',
  undecided: 'Kararsızım'
};

const statusLabels = {
  planned: 'Planlandı',
  open: 'Katılıma açık',
  closed: 'Kapandı',
  cancelled: 'İptal edildi'
};

const cancellationReasons = {
  insufficient_players: 'Yetersiz oyuncu katılımı',
  weather: 'Hava koşulları',
  venue_unavailable: 'Saha müsait değil',
  other: 'Diğer nedenler'
};

function checkResult(result) {
  if (result.error) throw result.error;
  return result.data;
}

function formatDate(value) {
  if (!value) return 'Belirlenmedi';

  return new Date(value).toLocaleString('tr-TR', {
    timeZone: 'Europe/Istanbul',
    dateStyle: 'short',
    timeStyle: 'short'
  });
}

function PollArchiveDialog({title,loading,onClose,children}) {
  const ref=useRef(null);
  useEffect(()=>{
    const dialog=ref.current;
    if(dialog&&!dialog.open)dialog.showModal();
    return()=>{if(dialog?.open)dialog.close();};
  },[]);
  return createPortal(<dialog ref={ref} className="epp-match-detail-dialog epp-poll-archive-dialog" aria-label={title}
    onCancel={e=>{e.preventDefault();if(!loading)onClose();}}>
    <header className="epp-match-dialog-header"><strong>{title}</strong><button type="button" className="epp-match-dialog-close" disabled={loading} aria-label="Anketi kapat" onClick={onClose}>×</button></header>
    <div className="epp-match-list-details">{children}</div>
  </dialog>,document.body);
}

const pollIsActive=(p,now)=>p.status==='open'&&Date.parse(p.opens_at)<=now&&(!p.closes_at||Date.parse(p.closes_at)>now);
const pollDate=p=>p.week_start?.split('-').reverse().join('.')||'—';

export default function WeeklyPolls({
  session,
  isAdmin = false,
  onManageMatches,
  onManagePlayers
}) {
  const LEAGUE_ID = useLeagueId();
  const [polls, setPolls] = useState([]);
  const [participantCounts, setParticipantCounts] = useState({});
  const [responses, setResponses] = useState([]);
  const [players, setPlayers] = useState([]);
  const [matches, setMatches] = useState([]);
  const [periods, setPeriods] = useState([]);
  const [liveStatus, setLiveStatus] = useState('connecting');
  const [clock, setClock] = useState(Date.now());
  const detailRequest = useRef(0);
  const dataRequest = useRef(0);
  const selectedRef = useRef('');
  const userRef = useRef(session?.user?.id);

  const [bonuses, setBonuses] = useState([]);
  const [selectedPoll, setSelectedPoll] = useState('');
  const [archivePoll, setArchivePoll] = useState('');
  const [detailsPollId,setDetailsPollId]=useState('');
  selectedRef.current = selectedPoll;
  userRef.current = session?.user?.id;
  const [league, setLeague] = useState(null);
  const [editing, setEditing] = useState(false);
  const [adminForm, setAdminForm] = useState(null);
  const [manualPlayer, setManualPlayer] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  async function fetchData() {
    const results = await Promise.all([
      supabase
        .from('weekly_polls')
        .select('*')
        .eq('league_id', LEAGUE_ID)
        .order('week_start', { ascending: false }),

      supabase
        .from('players')
        .select(
          'id, first_name, last_name, auth_user_id, is_active, is_guest, rented_keeper_slot'
        )
        .eq('league_id', LEAGUE_ID),

      supabase
        .from('matches')
        .select(
          'id, match_date, start_time, status, team_a_name, team_b_name, season_id, score_a, score_b'
        )
        .eq('league_id', LEAGUE_ID)
        .order('match_date', { ascending: false }),

      supabase
        .from('leagues')
        .select(
          'weekly_player_limit, minimum_match_players, weekly_poll_day, weekly_poll_time, attendance_bonus_points'
        )
        .eq('id', LEAGUE_ID)
        .single(),

      supabase.from('league_periods')
        .select('id, name, status, start_date, end_date')
        .eq('league_id', LEAGUE_ID)
        .order('created_at', { ascending: false })
    ]);

    const [
      pollData,
      playerData,
      matchData,
      leagueData,
      periodData
    ] = results.map(checkResult);

    return {
      polls: (pollData || []).filter(p=>isAdmin || ['closed','cancelled'].includes(p.status) || !(playerData||[]).some(player=>player.auth_user_id===userRef.current && (p.invite_only_player_ids||[]).includes(player.id) && !(p.invited_player_ids||[]).includes(player.id))),
      players: playerData || [],
      matches: matchData || [],
      periods: periodData || [],
      league: leagueData
    };
  }

  function applyData(data) {
    setPolls(data.polls);
    setPlayers(data.players);
    setMatches(data.matches);
    setLeague(data.league);
    setPeriods(data.periods);

    setSelectedPoll(previous => data.polls.some(poll => poll.id === previous) ? previous : '');
    setArchivePoll(previous => data.polls.some(poll => poll.id === previous) ? previous : '');
  }

  async function refresh() {
    const request = ++dataRequest.current;
    const userId = userRef.current;
    const data = await fetchData();
    if (request !== dataRequest.current || userId !== userRef.current) return;
    applyData(data);
    void refreshParticipantCounts(data.polls,request,userId);
  }

  async function refreshParticipantCounts(pollList,request,userId) {
    // Only fetch accepted response IDs, in bounded batches. A count error
    // must not hide the poll list or prevent opening/voting in a poll.
    const ids = pollList.map(p => p.id);
    const counts = {};
    for (let i=0; i<ids.length; i+=30) {
      const batch=ids.slice(i,i+30);
      try {
        const batchCounts=Object.fromEntries(batch.map(id=>[id,0]));
        for(let offset=0;;offset+=500){
          const rows=checkResult(await supabase.from('weekly_poll_responses').select('poll_id').in('poll_id',batch).eq('response','accepted').order('id').range(offset,offset+499))||[];
          for(const row of rows)batchCounts[row.poll_id]=(batchCounts[row.poll_id]||0)+1;
          if(rows.length<500)break;
        }
        Object.assign(counts,batchCounts);
      } catch { /* unavailable counts are shown as — rather than a false zero */ }
      if(request!==dataRequest.current||userId!==userRef.current)return;
    }
    if(request===dataRequest.current&&userId===userRef.current)setParticipantCounts(previous=>{
      // The open dialog can have a newer, freshly loaded count.
      const selected=selectedRef.current;
      if(selected&&previous[selected]!=null&&Object.hasOwn(counts,selected))counts[selected]=previous[selected];
      return counts;
    });
  }

  async function fetchPollDetails(pollId) {
    const results = await Promise.all([
      supabase
        .from('weekly_poll_responses')
        .select('*')
        .eq('poll_id', pollId)
        .order('responded_at'),

      supabase
        .from('attendance_bonuses')
        .select('*')
        .eq('poll_id', pollId)
    ]);

    const [responseData, bonusData] =
      results.map(checkResult);

    return {
      responses: responseData || [],
      bonuses: bonusData || []
    };
  }

  async function refreshDetails(pollId) {
    const request = ++detailRequest.current;
    const userId = userRef.current;
    const data = await fetchPollDetails(pollId);
    if (request === detailRequest.current && selectedRef.current === pollId && userRef.current === userId) {
      setResponses(data.responses);
      setBonuses(data.bonuses);
      setDetailsPollId(pollId);
      setParticipantCounts(previous=>({...previous,[pollId]:data.responses.filter(row=>row.response==='accepted').length}));
    }
  }

  useEffect(() => {
    let cancelled = false;

    setPolls([]);
    setParticipantCounts({});
    setPlayers([]);
    setMatches([]);
    setPeriods([]);
    ++dataRequest.current;
    ++detailRequest.current;
    setResponses([]);
    setBonuses([]);
    setSelectedPoll('');
    setArchivePoll('');
    setDetailsPollId('');
    setLeague(null);
    setMessage('');
    setEditing(false);
    setAdminForm(null);
    setManualPlayer('');
    setLoading(false);

    if (!supabase || !session) return;

    async function initialize() {
      setLoading(true);

      try {
        await refresh();
      } catch (error) {
        if (!cancelled) {
          setMessage(
            `Anketler yüklenemedi: ${error.message}`
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    initialize();

    return () => {
      cancelled = true;
      ++dataRequest.current;
    };
  }, [session?.user?.id]);

  useEffect(() => {
    let cancelled = false;

    setResponses([]);
    setBonuses([]);
    setEditing(false);
    setAdminForm(null);
    setManualPlayer('');

    if (!supabase || !session || !selectedPoll) {
      return;
    }

    async function initializeDetails() {
      try {
        await refreshDetails(selectedPoll);
      } catch (error) {
        if (!cancelled) {
          setMessage(error.message);
        }
      }
    }

    initializeDetails();

    return () => {
      cancelled = true;
      ++detailRequest.current;
    };
  }, [selectedPoll, session?.user?.id]);

  useEffect(() => {
    if (!supabase || !session?.user?.id) return;
    let active = true;
    let timer;
    const sync = () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        if (!active) return;
        try {
          await refresh();
          if (active && selectedRef.current) await refreshDetails(selectedRef.current);
        } catch {
          if (active) setLiveStatus('error');
        }
      }, 200);
    };
    setLiveStatus('connecting');
    const channel = supabase.channel(`epp-polls-${session.user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'weekly_polls', filter: `league_id=eq.${LEAGUE_ID}` }, sync)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'weekly_poll_responses' }, sync)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'attendance_bonuses' }, sync)
      .subscribe(status => {
        if (!active) return;
        setLiveStatus(status === 'SUBSCRIBED' ? 'live' : 'error');
        if (status === 'SUBSCRIBED') sync();
      });
    // A missed event or reconnect is recovered by a periodic refresh.
    const interval = setInterval(sync, 30000);
    const tick = setInterval(() => setClock(Date.now()), 1000);
    return () => {
      active = false;
      clearTimeout(timer);
      clearInterval(interval);
      clearInterval(tick);
      ++dataRequest.current;
      ++detailRequest.current;
      void supabase.removeChannel(channel);
    };
  }, [session?.user?.id]);

  const sortedPolls=[...polls].sort((a,b)=>Number(pollIsActive(b,clock))-Number(pollIsActive(a,clock)) || (b.week_start||'').localeCompare(a.week_start||'') || (b.opens_at||'').localeCompare(a.opens_at||''));
  const currentPollId=sortedPolls.find(p=>pollIsActive(p,clock))?.id || sortedPolls.filter(p=>p.status==='planned'||(p.status==='open'&&Date.parse(p.opens_at)>clock)).sort((a,b)=>(a.week_start||'').localeCompare(b.week_start||''))[0]?.id;

  const listedPolls=[...sortedPolls].sort((a,b)=>Number(b.id===currentPollId)-Number(a.id===currentPollId));

  function openArchive(p){
    if(loading)return;
    setDetailsPollId('');
    setEditing(false);setAdminForm(null);setManualPlayer('');
    setMessage('');
    setArchivePoll(p.id);
    setSelectedPoll(p.id);
  }
  function closeArchive(){
    if(loading)return;
    if(editing&&!window.confirm('Kaydedilmemiş anket düzenlemeleri kapatılsın mı?'))return;
    setArchivePoll('');
    setEditing(false);setAdminForm(null);setManualPlayer('');
    setMessage('');
    setDetailsPollId('');setSelectedPoll('');
  }
  const poll = polls.find(item=>item.id===selectedPoll);

  const myPlayer = players.find(
    player =>
      player.auth_user_id === session?.user?.id &&
      player.is_active &&
      !player.is_guest
  );

  const canPlayerRespond = Boolean(myPlayer && (!(poll?.invite_only_player_ids||[]).includes(myPlayer.id) || (poll?.invited_player_ids||[]).includes(myPlayer.id)));
  const myResponse = responses.find(
    item => item.player_id === myPlayer?.id
  );

  const accepted = responses.filter(
    item => item.response === 'accepted'
  );

  const declined = responses.filter(
    item => item.response === 'declined'
  );

  const undecided = responses.filter(
    item => item.response === 'undecided'
  );

  const remaining = Math.max(
    0,
    Number(poll?.player_limit || 0) - accepted.length
  );

  const isOpen =
    poll?.status === 'open' &&
    new Date(poll.opens_at).getTime() <= clock &&
    (
      !poll.closes_at ||
      new Date(poll.closes_at).getTime() > clock
    );

  const linkedMatch = matches.find(match => match.id === poll?.match_id);
  const matchStartsAt = linkedMatch?.match_date && linkedMatch?.start_time
    ? Date.parse(linkedMatch.match_date + 'T' + linkedMatch.start_time.slice(0,5) + ':00+03:00')
    : NaN;
  const localToday = new Intl.DateTimeFormat('sv-SE',{ timeZone:'Europe/Istanbul',year:'numeric',month:'2-digit',day:'2-digit' }).format(new Date(clock));
  const canManageResponses = Boolean(isAdmin && poll && ['open','closed'].includes(poll.status) &&
    new Date(poll.opens_at).getTime() <= clock && bonuses.length === 0 &&
    (poll.match_id
      ? linkedMatch?.status === 'planned' && Number.isFinite(matchStartsAt) && clock < matchStartsAt
      : isOpen && Date.parse(localToday) < Date.parse(poll.week_start) + 7 * 86400000));
  const minimumMatch = Math.min(Number(league?.minimum_match_players ?? 12), Number(poll?.player_limit ?? 16));
  const reducedApproved = poll?.status === 'closed' && poll.reduced_match_count != null && Number(poll.reduced_match_count) === accepted.length;
  const canDecideReduced = Boolean(isAdmin && league && canManageResponses && linkedMatch && remaining > 0);
  const matchPollDeadline = matchStartsAt - 3600000;
  const canExtend = Boolean(canDecideReduced && clock < matchPollDeadline && (poll.status === 'closed' || (poll.closes_at && Date.parse(poll.closes_at) < matchPollDeadline)));
  async function confirmReducedMatch() {
    if (!canDecideReduced || accepted.length < minimumMatch || loading || !window.confirm(accepted.length + ' kişiyle maç onaylansın ve oyuncuların anket cevapları kapatılsın mı?')) return;
    setLoading(true); setMessage('');
    try {
      checkResult(await supabase.rpc('admin_confirm_reduced_match', { p_poll_id: poll.id, p_expected_count: accepted.length }));
      await refresh(); await refreshDetails(poll.id);
      setMessage('Alternatif maç onaylandı. Kadro ve ücret bilgilerini Maç Yönetimi bölümünden kontrol edin.');
    } catch (error) { setMessage('Maç onayı kaydedilemedi: ' + error.message); }
    finally { setLoading(false); }
  }
  async function extendPoll() {
    if (!canExtend || loading || !window.confirm('Anket maçtan 1 saat öncesine kadar yeniden açık kalsın mı? Mevcut cevaplar korunacak, alternatif maç onayı kaldırılacak.')) return;
    setLoading(true); setMessage('');
    try {
      checkResult(await supabase.from('weekly_polls').update({status:'open',closes_at:new Date(matchPollDeadline).toISOString(),reduced_match_count:null}).eq('id',poll.id).eq('league_id',LEAGUE_ID).eq('status',poll.status).select('id').single());
      await refresh(); await refreshDetails(poll.id);
      setMessage('Anket maçtan 1 saat öncesine kadar açıldı.');
    } catch(error) { setMessage('Anket uzatılamadı: ' + error.message); }
    finally { setLoading(false); }
  }
  const rentedCount = accepted.filter(r => players.some(p => p.id === r.player_id && p.rented_keeper_slot != null)).length;
  const canManageKeepers = Boolean(canManageResponses && linkedMatch);
  const manualPlayers = players.filter(player => player.is_active && player.rented_keeper_slot == null && (!(poll?.invite_only_player_ids||[]).includes(player.id)||(poll?.invited_player_ids||[]).includes(player.id)))
    .sort((a,b) => (a.first_name + ' ' + a.last_name).localeCompare(b.first_name + ' ' + b.last_name,'tr'));
  const manualCurrent = responses.find(item => item.player_id === manualPlayer);
  const manualIsGuest = Boolean(players.find(p=>p.id===manualPlayer)?.is_guest);

  async function setRentedKeepers(count) {
    if (!canManageKeepers || loading || count < 0 || count > 2 || count > rentedCount + remaining) return;
    if (!window.confirm(count + ' kiralık kaleci kaydedilsin mi? Kadro ve ücret hesabı güncellenecek.')) return;
    setLoading(true); setMessage('');
    try {
      checkResult(await supabase.rpc('admin_set_rented_keepers', {p_poll_id:poll.id,p_count:count}));
      await refresh(); await refreshDetails(poll.id);
      setMessage('Kiralık kaleci sayısı güncellendi: ' + count + '. Ücret yayımlandıysa güncel tutarı kontrol edin.');
    } catch(error) {setMessage('Kaleci işlemi başarısız: ' + error.message);}
    finally {setLoading(false);}
  }

  async function manageResponse(playerId, response) {
    if (!canManageResponses || !playerId || loading) return;
    const label = response === 'remove' ? 'anket cevabı kaldırılsın mı?' : 'adına "' + responseOptions[response] + '" cevabı kaydedilsin mi?';
    if (!window.confirm(playerName(playerId) + ' — ' + label)) return;
    setLoading(true);
    setMessage('');
    try {
      checkResult(await supabase.rpc('admin_set_weekly_poll_response', {
        p_poll_id: poll.id, p_player_id: playerId, p_response: response
      }));
      await refreshDetails(poll.id);
      setMessage(playerName(playerId) + (response === 'remove' ? ' anketten çıkarıldı.' : ' — ' + responseOptions[response] + ' cevabı kaydedildi.'));
      setManualPlayer('');
    } catch (error) {
      setMessage('Yönetici işlemi başarısız: ' + error.message);
      try { await refreshDetails(poll.id); } catch { /* keep original error */ }
    } finally { setLoading(false); }
  }

  function playerName(id) {
    const player = players.find(item => item.id === id);

    return player
      ? `${player.first_name} ${player.last_name}`
      : 'Oyuncu';
  }

  async function respond(response) {
    if (
      !session ||
      !canPlayerRespond ||
      !poll ||
      !isOpen ||
      loading
    ) return;

    setLoading(true);
    setMessage('');

    try {
      checkResult(
        await supabase.rpc(
          'respond_to_weekly_poll',
          {
            p_poll_id: poll.id,
            p_response: response
          }
        )
      );

      await refreshDetails(poll.id);

      setMessage('Katılım cevabın kaydedildi.');
    } catch (error) {
      setMessage(
        `Cevap kaydedilemedi: ${error.message}`
      );

      try {
        await refreshDetails(poll.id);
      } catch {
        // Asıl hata mesajı korunur.
      }
    } finally {
      setLoading(false);
    }
  }

  function startEditing() {
    if (!poll || !isAdmin) return;

    setAdminForm({
      player_limit: poll.player_limit,
      match_id: poll.match_id || '',
      season_id: poll.season_id || '',
      status: poll.status,
      cancellation_reason:
        poll.cancellation_reason || ''
    });

    setEditing(true);
    setMessage('');
  }

  function changeField(field, value) {
    setAdminForm(previous => ({
      ...previous,
      [field]: value,
      ...(field === 'season_id' ? { match_id: '' } : {})
    }));
  }

  async function savePoll(event) {
    event.preventDefault();

    if (
      !isAdmin ||
      !session ||
      !poll ||
      !adminForm ||
      loading
    ) return;

    setLoading(true);
    setMessage('');

    try {
      const limit = Number(adminForm.player_limit);

      if (!Number.isInteger(limit) || limit < 1) {
        throw new Error(
          'Katılımcı sınırı pozitif tam sayı olmalıdır.'
        );
      }

      const latest = await fetchPollDetails(poll.id);

      const acceptedCount = latest.responses.filter(
        item => item.response === 'accepted'
      ).length;

      if (limit < acceptedCount) {
        throw new Error(
          'Kontenjan mevcut katılımcı sayısından düşük olamaz.'
        );
      }

      if (
        adminForm.status === 'cancelled' &&
        !adminForm.cancellation_reason
      ) {
        throw new Error('İptal nedenini seçin.');
      }

      const linkedMatch = matches.find(item => item.id === adminForm.match_id);
      if (adminForm.match_id && (!linkedMatch || (linkedMatch.season_id || '') !== adminForm.season_id)) {
        throw new Error('Maç ve anket aynı sezona ait olmalıdır.');
      }
      const cancellationReason = adminForm.status === 'cancelled' ? adminForm.cancellation_reason : null;

      if (
        latest.bonuses.length > 0 &&
        (
          adminForm.status !== poll.status ||
          (adminForm.match_id || null) !== poll.match_id ||
          (adminForm.season_id || null) !== poll.season_id ||
          cancellationReason !== poll.cancellation_reason
        )
      ) {
        throw new Error(
          'Bonus kaydı bulunan anketin sonucu değiştirilemez.'
        );
      }

      if (
        adminForm.status === 'cancelled' &&
        !window.confirm(
          'Haftalık anket iptal edilsin mi?'
        )
      ) return;

      checkResult(
        await supabase
          .from('weekly_polls')
          .update({
            player_limit: limit,
            match_id: adminForm.match_id || null,
            season_id: adminForm.season_id || null,
            status: adminForm.status,
            ...(adminForm.status !== 'closed' || (adminForm.match_id || null) !== poll.match_id || limit !== poll.player_limit ? { reduced_match_count: null } : {}),
            cancellation_reason:
              adminForm.status === 'cancelled'
                ? adminForm.cancellation_reason
                : null
          })
          .eq('id', poll.id)
          .eq('league_id', LEAGUE_ID)
          .select('id')
          .single()
      );

      setEditing(false);
      setAdminForm(null);
    setManualPlayer('');

      await refresh();
      await refreshDetails(poll.id);

      setMessage('Anket bilgileri güncellendi.');
    } catch (error) {
      setMessage(
        `Anket güncellenemedi: ${error.message}`
      );
    } finally {
      setLoading(false);
    }
  }

  async function awardBonus() {
    if (!isAdmin || !poll || loading) return;

    const functionName =
      poll.status === 'cancelled'
        ? 'award_cancelled_match_bonus'
        : 'award_played_match_bonus';

    if (
      !window.confirm(
        'Uygun oyuncuların ek katılım bonusları kaydedilsin mi?'
      )
    ) return;

    setLoading(true);
    setMessage('');

    try {
      const count = checkResult(
        await supabase.rpc(functionName, {
          p_poll_id: poll.id
        })
      );

      await refreshDetails(poll.id);

      setMessage(
        Number(count) > 0
          ? `${count} oyuncuya bonus kaydedildi.`
          : 'Yeni bonus kaydı oluşturulmadı.'
      );
    } catch (error) {
      setMessage(
        `Bonus işlemi başarısız: ${error.message}`
      );
    } finally {
      setLoading(false);
    }
  }

  async function reloadPoll() {
    if (!poll || loading) return;

    setLoading(true);
    setMessage('');

    try {
      await refresh();
      await refreshDetails(poll.id);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  function renderResponses(title, items) {
    return (
      <section className="panel">
        <div className="panelhead">
          <h3>{title}</h3>
          <span className="count">
            {items.length}
          </span>
        </div>

        {items.length === 0 ? (
          <p className="muted">
            Henüz cevap bulunmuyor.
          </p>
        ) : (
          <ol>
            {items.map(item => (
              <li key={item.id}>
                {playerName(item.player_id)}{players.some(p=>p.id===item.player_id&&p.is_guest&&p.rented_keeper_slot==null) ? ' (Kayıtsız misafir)' : ''}
                {canManageResponses && <button type="button" className="danger" style={{marginLeft:'8px',padding:'4px 8px',fontSize:'12px'}}
                  disabled={loading} onClick={() => manageResponse(item.player_id,'remove')}
                  aria-label={playerName(item.player_id) + ' anket cevabını kaldır'}>Çıkar</button>}
              </li>
            ))}
          </ol>
        )}
      </section>
    );
  }

  const pollContent=poll&&(detailsPollId!==poll.id?<div role="status"><p>Anket bilgileri yükleniyor…</p><button type="button" onClick={reloadPoll} disabled={loading}>Listeyi yenile</button></div>:<>
              <p>Sezon: {periods.find(period => period.id === poll.season_id)?.name || 'Sezon belirlenmedi'}</p>
              <div className="grid">
                <article className="tile">
                  <span>Kontenjan</span>
                  <b>
                    {accepted.length}/{poll.player_limit}
                  </b>
                  <small>
                    {remaining} boş yer
                  </small>
                </article>

                <article className="tile">
                  <span>Anket durumu</span>
                  <h3>
                    {statusLabels[poll.status]}
                  </h3>
                  <small>
                    Açılış: {formatDate(poll.opens_at)}
                  </small>
                  {poll.closes_at && <small style={{display:'block'}}>Kapanış: {formatDate(poll.closes_at)}</small>}
                </article>

                <article className="tile">
                  <span>Katılım cevabın</span>
                  <h3>
                    {responseOptions[myResponse?.response]
                      || 'Cevap verilmedi'}
                  </h3>
                </article>
              </div>

              <progress
                value={Math.min(
                  accepted.length,
                  poll.player_limit
                )}
                max={poll.player_limit}
              />

              {poll.status === 'closed' && poll.reduced_match_count != null && (
                 <div className="notice" role="status">{reducedApproved ? 'Alternatif maç onaylandı: ' + accepted.length + ' oyuncu.' : 'Onay sonrası katılım değişti; yönetici kararı yeniden kontrol edilmeli.'}</div>
               )}
               {canDecideReduced && (
                 <section className="panel">
                   <h3>Eksik katılım kararı</h3>
                   <p>Hedef: {poll.player_limit} · Minimum: {minimumMatch} · Katılan: {accepted.length} · Eksik: {remaining}</p>
                   <p className="muted">{accepted.length >= minimumMatch ? (Math.floor(accepted.length/2) + "'e " + Math.floor(accepted.length/2) + (accepted.length%2 ? ' + 1 dönüşümlü oyuncu' : '') + ' oynanabilir. Saha uygunluğunu kontrol edin.') : 'Minimum katılım henüz sağlanmadı. Oyuncu arayın, anketi uzatın veya iptal/erteleme kararı verin.'}</p>
                   <div className="actions">
                     <button type="button" className="primary" disabled={loading || accepted.length < minimumMatch || reducedApproved} onClick={confirmReducedMatch}>{accepted.length} kişiyle maçı onayla</button>
                     <button type="button" disabled={loading || !canExtend} onClick={extendPoll}>Anketi maçtan 1 saat öncesine kadar uzat</button>
                     {onManagePlayers && <button type="button" onClick={onManagePlayers}>Oyuncu Yönetimi</button>}
                     {onManageMatches && <button type="button" onClick={onManageMatches}>Kadro, ücret veya erteleme</button>}
                     <button type="button" className="danger" disabled={loading} onClick={() => {startEditing();setAdminForm(previous=>({...previous,status:'cancelled',cancellation_reason:'insufficient_players'}));}}>Yetersiz katılımla anketi iptal et</button>
                   </div>
                   <small>Anket iptali ve maç kaydı ayrı işlemlerdir. Maçın durumunu Maç Yönetimi bölümünden de kontrol edin.</small>
                 </section>
               )}

               {isAdmin && <PollGuestInvites key={poll.id} poll={poll} players={players} remaining={remaining} canInvite={canManageResponses&&isOpen&&remaining>0} canAddManual={canManageResponses&&remaining>0} loading={loading} onInvited={async()=>{await refresh();await refreshDetails(poll.id);}}/>}

               {canManageKeepers && (
                 <section className="panel">
                   <h3>Kiralık kaleci</h3>
                   <p>{accepted.length - rentedCount} oyuncu + {rentedCount} kiralık kaleci = {accepted.length}/{poll.player_limit} katılımcı</p>
                   <p className="muted">Kiralık kaleciler maç kadrosuna eklenir; ücret ödemez, istikrar ve yetenek değerlendirmesine dahil edilmez. Misafir oyuncular ücret öder.</p>
                   <div className="actions">
                     {[0,1,2].map(count=><button type="button" key={count}
                       className={poll.rented_keepers_configured && rentedCount===count?'primary':''}
                       disabled={loading || count>rentedCount+remaining || (poll.rented_keepers_configured && count===rentedCount)}
                       onClick={()=>setRentedKeepers(count)}>{count===0?'Kaleci yok':count+' kiralık kaleci'}</button>)}
                   </div>
                   {!poll.rented_keepers_configured && <small>Kaleci seçilmediyse gider hesabında kaleci sayısı 0 kabul edilir.</small>}
                 </section>
               )}

               {poll.status === 'cancelled' && (
                <div className="notice warning">
                  İptal nedeni:
                  {' '}
                  {cancellationReasons[
                    poll.cancellation_reason
                  ] || 'Belirtilmedi'}
                </div>
              )}

              {canPlayerRespond && isOpen ? (
                <section className="panel">
                  <h3>Katılım durumunu bildir</h3>

                  <div className="actions">
                    {Object.entries(
                      responseOptions
                    ).map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        className={
                          myResponse?.response === value
                            ? 'primary'
                            : ''
                        }
                        disabled={
                          loading ||
                          (
                            value === 'accepted' &&
                            remaining === 0 &&
                            myResponse?.response !==
                              'accepted'
                          )
                        }
                        onClick={() => respond(value)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {remaining === 0 && (
                    <p className="muted">
                      Geliyorum kontenjanı dolmuştur.
                      Diğer cevapları verebilirsin.
                    </p>
                  )}
                </section>
              ) : (
                <p className="muted">
                  {!myPlayer
                    ? 'Cevap vermek için aktif oyuncu hesabı gereklidir.'
                    : !canPlayerRespond ? 'Bu oyuncu için henüz davet gönderilmedi.' : 'Bu anket şu anda cevap vermeye açık değil.'}
                </p>
              )}

              {(isAdmin||canPlayerRespond)&&<WaitlistPanel key={'waitlist-'+poll.id} pollId={poll.id} isAdmin={isAdmin} remaining={remaining} onChanged={reloadPoll}/>}
              <button
                type="button"
                onClick={reloadPoll}
                disabled={loading}
              >
                Listeyi yenile
              </button>

              {isAdmin && (
                <section className="panel">
                  <h3>Oyuncu adına katılım bildir</h3>
                  {canManageResponses ? <>
                    <p className="muted">Sözlü bildirilen katılımı ekle, değiştir veya kaldır. Kontenjan sınırı geçerlidir.</p>
                    <label>Oyuncu
                      <select value={manualPlayer} disabled={loading} onChange={e => setManualPlayer(e.target.value)}>
                        <option value="">Oyuncu seç</option>
                        {manualPlayers.map(player => {
                          const response = responses.find(item => item.player_id === player.id);
                          return <option key={player.id} value={player.id}>{playerName(player.id)}{player.is_guest ? ' (Misafir · ücretli)' : ''} — {responseOptions[response?.response] || 'Cevap yok'}</option>;
                        })}
                      </select>
                    </label>
                    <div className="actions">
                      {Object.entries(responseOptions).map(([value,label]) => (
                        <button type="button" key={value} disabled={loading || !manualPlayer || (manualIsGuest && value !== 'accepted') || (value === 'accepted' && remaining === 0 && manualCurrent?.response !== 'accepted')}
                          onClick={() => manageResponse(manualPlayer,value)}>{label}</button>
                      ))}
                      <button type="button" className="danger" disabled={loading || !manualCurrent} onClick={() => manageResponse(manualPlayer,'remove')}>Cevabı kaldır</button>
                    </div>
                  </> : <p className="muted">Bu anket şu anda yönetici tarafından değiştirilemez. Geçmiş, iptal edilmiş ve bonusu dağıtılmış anketler korunur.</p>}
                </section>
              )}
              <div className="grid">
                {renderResponses('Geliyorum', accepted)}
                {renderResponses('Gelemiyorum', declined)}
                {renderResponses('Kararsızım', undecided)}
              </div>

              {isAdmin && (
                <section className="panel">
                  <h3>Anket yönetimi</h3>

                  {!editing && (
                    <button
                      type="button"
                      onClick={startEditing}
                      disabled={loading}
                    >
                      Anketi düzenle
                    </button>
                  )}

                  {editing && adminForm && (
                    <form onSubmit={savePoll}>
                      <label>
                        Oyuncu kontenjanı

                        <input
                          type="number"
                          min={Math.max(1, accepted.length)}
                          step="1"
                          value={adminForm.player_limit}
                          onChange={e =>
                            changeField(
                              'player_limit',
                              e.target.value
                            )
                          }
                          required
                        />
                      </label>

                      <label>
                        Sezon
                        <select value={adminForm.season_id} disabled={loading || bonuses.length > 0}
                          onChange={e => changeField('season_id', e.target.value)}>
                          <option value="">Sezon seçilmedi</option>
                          {periods.map(period => <option key={period.id} value={period.id}>{period.name}</option>)}
                        </select>
                      </label>
                      {bonuses.length > 0 && <p className="muted">Bonus dağıtılmış anketin sezonu, maçı ve sonucu değiştirilemez.</p>}
                      <label>
                        İlişkili maç

                        <select
                          value={adminForm.match_id}
                          disabled={loading || bonuses.length > 0}
                          onChange={e =>
                            changeField(
                              'match_id',
                              e.target.value
                            )
                          }
                        >
                          <option value="">
                            Maç seçilmedi
                          </option>

                          {matches.filter(match => (match.season_id || '') === adminForm.season_id).map(match => (
                            <option
                              key={match.id}
                              value={match.id}
                            >
                              {match.match_date}
                              {' — '}
                              {match.start_time?.slice(0, 5)}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label>
                        Anket durumu

                        <select
                          value={adminForm.status}
                          disabled={loading || bonuses.length > 0}
                          onChange={e =>
                            changeField(
                              'status',
                              e.target.value
                            )
                          }
                        >
                          {Object.entries(statusLabels)
                            .map(([value, label]) => (
                              <option
                                key={value}
                                value={value}
                              >
                                {label}
                              </option>
                            ))}
                        </select>
                      </label>

                      {adminForm.status === 'cancelled' && (
                        <label>
                          İptal nedeni

                          <select
                            required
                            disabled={loading || bonuses.length > 0}
                            value={
                              adminForm.cancellation_reason
                            }
                            onChange={e =>
                              changeField(
                                'cancellation_reason',
                                e.target.value
                              )
                            }
                          >
                            <option value="">
                              Neden seçin
                            </option>

                            {Object.entries(
                              cancellationReasons
                            ).map(([value, label]) => (
                              <option
                                key={value}
                                value={value}
                              >
                                {label}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}

                      <button
                        type="submit"
                        className="primary"
                        disabled={loading}
                      >
                        Anketi kaydet
                      </button>

                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => {
                          setEditing(false);
                          setAdminForm(null);
    setManualPlayer('');
                        }}
                      >
                        Vazgeç
                      </button>
                    </form>
                  )}

                  {Number(
                    league?.attendance_bonus_points || 0
                  ) > 0 &&
                    (
                      (
                        poll.status === 'cancelled' &&
                        poll.cancellation_reason ===
                          'insufficient_players'
                      ) ||
                      (
                        poll.status === 'closed' &&
                        matches.some(
                          match =>
                            match.id === poll.match_id &&
                            match.status === 'completed' &&
                            match.score_a != null && match.score_b != null
                        )
                      )
                    ) && (
                      <button
                        type="button"
                        className="primary"
                        disabled={loading}
                        onClick={awardBonus}
                      >
                        Eksik ek bonusları kontrol et
                      </button>
                    )}
                </section>
              )}

              {bonuses.length > 0 && (
                <section className="panel">
                  <h3>Ek katılım bonusları</h3>

                  {bonuses.map(bonus => (
                    <article
                      className="tile"
                      key={bonus.id}
                    >
                      <strong>
                        {playerName(bonus.player_id)}
                      </strong>

                      <p>+{bonus.points} puan</p>

                      <p className="muted">
                        {bonus.reason === 'match_cancelled'
                          ? 'Maç iptali'
                          : 'Maç katılımı'}
                      </p>
                    </article>
                  ))}
                </section>
              )}
            </>);

  if (!session) {
    return (
      <section className="panel">
        <h2>Haftalık katılım</h2>
        <p>Anketlere katılmak için giriş yapmalısın.</p>
      </section>
    );
  }

  return (
    <section className="panel">
      <div className="panelhead">
        <h2>Haftalık katılım anketi</h2>
      </div>

      <p className="muted epp-poll-live-status" role="status">
        {liveStatus === 'live' ? 'Anlık güncelleme açık.' : 'Liste düzenli olarak yenileniyor.'}
      </p>

      {message && (
        <div className="notice" role="status">
          {message}
        </div>
      )}

      {polls.length === 0 ? (
        <div className="empty">
          {loading
            ? 'Anketler yükleniyor…'
            : 'Henüz haftalık katılım anketi oluşturulmadı.'}
          <button type="button" disabled={loading} onClick={async () => {
            try { await refresh(); } catch (error) { setMessage(error.message); }
          }}>Listeyi yenile</button>
        </div>
      ) : (
        <>
          <div className="epp-match-list epp-poll-list">
            {listedPolls.map(p=><article key={p.id} className="epp-match-list-item">
              <button type="button" className="epp-match-list-row epp-poll-history-row" aria-haspopup="dialog" aria-expanded={archivePoll===p.id} disabled={loading} onClick={()=>openArchive(p)}>
                <strong className="epp-match-list-number">{p.id===currentPollId?'Güncel anket':'Haftalık anket'}</strong>
                <span className="epp-match-list-date">{pollDate(p)}</span>
                <span className={'epp-match-list-status status-'+p.status}>{p.status==='open'&&!pollIsActive(p,clock)?(Date.parse(p.opens_at)>clock?'Planlandı':'Kapandı'):statusLabels[p.status]||p.status}</span>
                <span className="epp-match-list-score" aria-label={'Katılan: '+(participantCounts[p.id]??'bilinmiyor')+' / '+p.player_limit}>{participantCounts[p.id]??'—'}/{p.player_limit}</span>
                <span className="epp-match-list-chevron" aria-hidden="true">›</span>
              </button>
            </article>)}
          </div>
          {archivePoll&&poll?.id===archivePoll&&<PollArchiveDialog title={'Haftalık anket · '+pollDate(poll)} loading={loading} onClose={closeArchive}>
            {message&&<div className="notice" role="status">{message}</div>}
            {pollContent}
          </PollArchiveDialog>}
        </>
      )}
    </section>
  );
}