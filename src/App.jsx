import DailyBoard from './DailyBoard';
import {circularPage} from './dailyBoard.mjs';
import {useLeagueId} from './LeagueScope';
import {LeagueControls} from './LeagueControls';
import React, {
  useEffect,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
  useCallback,
  useRef,
  lazy,
  Suspense
} from 'react';

import {
  supabase,
  isSupabaseConfigured,
  passwordRecovery,
  clearViewSnapshots
} from './supabase';

const loadAuthPanel = () => import('./AuthPanel');
const AuthPanel = lazy(loadAuthPanel);
const loadPlayers = () => import('./Players');
const Players = lazy(loadPlayers);
const loadPlayerProfiles = () => import('./PlayerProfiles');
const PlayerProfiles = lazy(loadPlayerProfiles);
const loadVenues = () => import('./Venues');
const Venues = lazy(loadVenues);
const loadMatches = () => import('./Matches');
const Matches = lazy(loadMatches);
const loadRankings = () => import('./Rankings');
const Rankings = lazy(loadRankings);
const loadLeagueSettings = () => import('./LeagueSettings');
const LeagueSettings = lazy(loadLeagueSettings);
const loadWeeklyPolls = () => import('./WeeklyPolls');
const WeeklyPolls = lazy(loadWeeklyPolls);
import MatchFee from './MatchFee';
const loadMatchFeeManagement = () => import('./MatchFeeManagement');
const MatchFeeManagement = lazy(loadMatchFeeManagement);
import InstallPrompt, { InstallLink } from './InstallPrompt';
import MatchDayFeature from './MatchDayFeature';
import HomePollPrompt,{isPollAvailable} from './HomePollPrompt';
import { useBrand } from './Brand';
import BrandSettings from './BrandSettings';
import AccountActions from './AccountActions';
import {RatingQualityCard} from './RatingQuality';
import {ActivityNotice,ActivityPrivacyInfo} from './ActivityTracking';
const loadUserActivity=()=>import('./UserActivity');
const UserActivity=lazy(loadUserActivity);
import PushSettings, { disableAllDevicePush, unsubscribeLocalPush } from './PushSettings';
import { NotificationBell, NotificationCenter, NotificationPreferences, notificationRoutes } from './Notifications';
import {AdminWeekSummary,PlayerWeekTasks} from './LeagueOperations';
const loadNotificationManagement = () => import('./NotificationManagement');
const NotificationManagement = lazy(loadNotificationManagement);
const loadRatings = () => import('./Ratings');
const Ratings = lazy(loadRatings);


const APP_VERSION = '2.84';

// Warm code only, never mount hidden pages or start their data subscriptions.
const pageLoaders = {
  'Oyuncu Profil Kartı': loadPlayerProfiles, Sahalar: loadVenues,
  Maçlar: loadMatches, Katılım: loadWeeklyPolls, Değerlendirme: loadRatings,
  Sıralamalar: loadRankings, Giriş: loadAuthPanel,
  'admin:players': loadPlayers, 'admin:profiles': loadPlayerProfiles,
  'admin:venues': loadVenues, 'admin:matches': loadMatches,
  'admin:polls': loadWeeklyPolls, 'admin:ratings': loadRatings,
  'admin:league': loadLeagueSettings, 'admin:fees': loadMatchFeeManagement, 'admin:activity': loadUserActivity, 'admin:notifications': loadNotificationManagement
};
function warmPage(page) { pageLoaders[page]?.().catch(() => {}); }

const homeIconPaths = {
  home: <><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/></>,
  user: <><circle cx="12" cy="7" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2z"/></>,
  field: <><rect x="2" y="4" width="20" height="16" rx="2"/><path d="M12 4v16M2 8h4v8H2m20-8h-4v8h4"/><circle cx="12" cy="12" r="3"/></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18"/></>,
  users: <><circle cx="9" cy="7" r="3"/><path d="M2 21v-2a7 7 0 0 1 14 0v2M17 4a3 3 0 0 1 0 6m1 4a5 5 0 0 1 4 5v2"/></>,
  guest: <><circle cx="8" cy="6" r="3.5"/><path d="M2 21v-2a6 6 0 0 1 12 0v2m4-11v10m-5-5h10"/></>,
  star: <path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.9-6.2-3.3-6.2 3.3 1.2-6.9-5-4.9 6.9-1z"/>,
  chart: <path d="M4 20v-4m5 4V11m5 9V7m5 13V3"/>,
  trophy: <><path d="M7 3h10v6a5 5 0 0 1-10 0zM7 5H3v3a4 4 0 0 0 5 4m9-7h4v3a4 4 0 0 1-5 4m-4 2v5m-5 2h10"/></>,
  settings: <><circle cx="12" cy="12" r="3"/><path d="m9 3-1 3-3 1-2 4 2 2v3l4 3 3-1 3 1 4-3v-3l2-2-2-4-3-1-1-3z"/></>,
  check: <><circle cx="12" cy="12" r="9"/><path d="m7 12 3 3 7-7"/></>,
  clipboard: <><rect x="5" y="4" width="14" height="18" rx="2"/><rect x="9" y="2" width="6" height="4" rx="1"/><path d="m8 11 1 1 2-2m2 1h3m-8 6 1 1 2-2m2 1h3"/></>,
  clock: <><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/></>,
  refresh: <><path d="M20 7v5h-5M4 17v-5h5M5 8a8 8 0 0 1 14-2l1 6M4 12l1 6a8 8 0 0 0 14-2"/></>,
  ball: <><circle cx="12" cy="12" r="10"/><path d="m12 7 5 4-2 6H9l-2-6zM12 7V2M17 11l5-2M15 17l3 3M9 17l-3 3M7 11 2 9"/></>,
  coins: <><ellipse cx="8" cy="6" rx="6" ry="3"/><path d="M2 6v5c0 4 12 4 12 0V6M2 11v5c0 4 12 4 12 0v-5m1-1c6 0 9 2 7 5-1 2-5 3-8 2m8-3v4c0 2-4 4-9 3"/></>,
  list: <path d="M8 5h13M8 12h13M8 19h13M3 5h1M3 12h1M3 19h1"/>
};
const navIconNames = {'Ana Sayfa':'home','Oyuncu Profil Kartı':'user','Sahalar':'field','Maçlar':'calendar','Katılım':'users','Değerlendirme':'star','Sıralamalar':'chart','Lig ve Sezon':'trophy'};
function HomeIcon({name,className=''}) {
  return <svg className={'home-icon '+className} width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{homeIconPaths[name] || homeIconPaths.home}</svg>;
}

const sections = [
  'Ana Sayfa',
  'Oyuncu Profil Kartı',
  'Sahalar',
  'Maçlar',
  'Katılım',
  'Değerlendirme',
  'Sıralamalar'
];

const managementSections = [
  { id: 'admin:players', title: 'Oyuncu Yönetimi', description: 'Oyuncu ekleme, düzenleme, forma numaraları' },
  { id: 'admin:profiles', title: 'Profil Kartı Yönetimi', description: 'Oyuncu profil fotoğrafları' },
  { id: 'admin:activity', title: 'Kullanıcı Aktivitesi', description: 'Günlük, haftalık ve aylık kullanım sıklığı' },
  { id: 'admin:invites', title: 'Davet ve Üyelik', description: 'Oyuncu davetleri ve hesap eşleştirme' },
  { id: 'admin:venues', title: 'Saha Yönetimi', description: 'Saha ekleme, düzenleme ve silme' },
  { id: 'admin:matches', title: 'Maç Yönetimi', description: 'Maç planlama, kadro, skor ve anket açma' },
  { id: 'admin:fees', title: 'Maç Ücretlendirilmesi', description: 'Maça özel su ve kaleci ücretleri, ücret yayını ve ödeme takibi' },
  { id: 'admin:polls', title: 'Anket Yönetimi', description: 'Katılım cevapları, anket düzenleme ve iptal' },
  { id: 'admin:ratings', title: 'Puanlama Yönetimi', description: 'Değerlendirmeler ve başlangıç puanları' },
  { id: 'admin:notifications', title: 'Bildirim Yönetimi', description: 'Duyurular, gönderim durumları ve bildirim matrisi' },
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
    passwordRecovery.getSnapshot() ||
    params.has('invite') ||
    params.has('reset') ||
    hash.get('type') === 'recovery'
  ) {
    return 'Giriş';
  }

  if (notificationRoutes[params.get('section')]) return notificationRoutes[params.get('section')];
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
  isBrandOwner: false,
  isMember: false,
  player: null
};

// Read the exact accepted count for this poll, including confirmed guests and keepers.
function HomePollCounts({pollId, playerLimit, status}) {
  const [accepted, setAccepted] = useState(null);

  useEffect(() => {
    let live = true;
    let reading = false;
    async function refresh() {
      if (!live || reading || document.hidden) return;
      reading = true;
      try {
        const {count, error} = await supabase
          .from('weekly_poll_responses')
          .select('id', {count: 'exact', head: true})
          .eq('poll_id', pollId)
          .eq('response', 'accepted');
        if (!live) return;
        setAccepted(error || !Number.isInteger(count) ? null : count);
      } catch {
        if (live) setAccepted(null);
      } finally {
        reading = false;
      }
    }

    void refresh();
    const timer = setInterval(refresh, 10000);
    const channel = supabase.channel('epp-home-count-' + pollId)
      .on('postgres_changes', {event: '*', schema: 'public', table: 'weekly_poll_responses', filter: 'poll_id=eq.' + pollId}, refresh)
      .subscribe();
    document.addEventListener('visibilitychange', refresh);
    return () => {
      live = false;
      clearInterval(timer);
      void supabase.removeChannel(channel);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [pollId]);

  const limit = Number(playerLimit);
  const remaining = accepted !== null && playerLimit != null && Number.isInteger(limit) && limit > 0
    ? Math.max(0, limit - accepted)
    : null;

  return <>
    <span>Kontenjan: <strong>{playerLimit ?? '—'}</strong></span>
    <span>Katılan: <strong>{accepted ?? '—'}</strong></span>
    <span>Kalan: <strong>{remaining ?? '—'}</strong></span>
    {remaining === 0 && status !== 'cancelled' && <span style={{color:'#b9f6bd',fontWeight:700}}>✓ Kontenjan doldu</span>}
  </>;
}

export default function App({workspace=null}={}) {
  const multiLeague=workspace?.testing===true;
  const LEAGUE_ID = useLeagueId();
  const {brand}=useBrand();
  const [ratingEntryMode,setRatingEntryMode]=useState('performance');
  const [section, setSection] =
    useState(initialSection);
  useEffect(()=>{
    const url=new URL(window.location.href);
    if(notificationRoutes[url.searchParams.get('section')]){
      url.searchParams.delete('section');
      window.history.replaceState(window.history.state,'',url);
    }
  },[]);

  const [session, setSession] = useState(null);
  const recoveryUserId = useSyncExternalStore(passwordRecovery.subscribe, passwordRecovery.getSnapshot);
  useEffect(() => {
    if (recoveryUserId && recoveryUserId === session?.user?.id) setSection('Giriş');
  }, [recoveryUserId, session?.user?.id]);

  const [authLoading, setAuthLoading] =
    useState(Boolean(supabase));

  const [accountBusy, setAccountLoading] = useState(false);
  const [accountUserId, setAccountUserId] = useState(null);
  const accountLoading = accountBusy || Boolean(session?.user?.id && accountUserId !== session.user.id);

  const [account, setAccount] =
    useState({ ...emptyAccount });

  const [league, setLeague] = useState(null);
  const [periods, setPeriods] = useState([]);
  const [matches, setMatches] = useState([]);
  const [polls, setPolls] = useState([]);

  const [homeLoading, setHomeLoading] =
    useState(false);

  const [message, setMessage] = useState('');
  const [onlineCount, setOnlineCount] = useState(null);
  const navRef = useRef(null);
  const stickyHeaderRef = useRef(null);
  useEffect(() => {
    const header = stickyHeaderRef.current;
    if (!header) return;
    const root = document.documentElement;
    const measure = () => root.style.setProperty('--epp-sticky-header-height', `${Math.ceil(header.getBoundingClientRect().height)}px`);
    measure();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    observer?.observe(header);
    window.addEventListener('resize', measure);
    return () => { observer?.disconnect(); window.removeEventListener('resize', measure); root.style.removeProperty('--epp-sticky-header-height'); };
  }, []);
  const swipeStart = useRef(null);
  const swipeViewport = useRef(null);
  const swipeHandlers = useRef(null);
  const swipeTimer = useRef(null);
  const swipeFrame = useRef(null);
  const swipeSettling = useRef(false);
  const swipeClickUntil = useRef(0);
  const swipePreview = useRef(null);
  const swipePreviewTitle = useRef(null);
  const pageRef=useRef(section);
  pageRef.current=section;
  const historyNavigate=useRef(null);
  const dialogBackPending=useRef(false);
  const modalHistoryClosing=useRef(false);
  const historyEnabled=useRef(false);

  // Keep browser/Android back navigation inside the app, without changing auth URLs.
  function writePageHistory(page,replace=false,modal=false){
    const value={...window.history.state,eppPage:{page,modal,leagueId:LEAGUE_ID}};
    try{
      if(replace)window.history.replaceState(value,'');
      else window.history.pushState(value,'');
      historyEnabled.current=true;
    }catch{historyEnabled.current=false;}
  }

  useEffect(()=>{
    writePageHistory(pageRef.current,true);
    const previousRestoration = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    let disposed=false,frame=0;
    const activeDialog=()=>[...document.querySelectorAll('dialog[open]')].at(-1);
    const syncDialog=()=>{
      if(disposed||!historyEnabled.current||dialogBackPending.current||modalHistoryClosing.current)return;
      const entry=window.history.state?.eppPage;
      if(entry?.page!==pageRef.current)return;
      const dialog=activeDialog();
      if(dialog&&!entry.modal)writePageHistory(pageRef.current,false,true);
      else if(!dialog&&entry.modal){
        modalHistoryClosing.current=true;
        window.history.back();
      }
    };
    const containsDialog=node=>node.nodeType===1&&(node.matches('dialog')||Boolean(node.querySelector('dialog')));
    const observer=new MutationObserver(records=>{
      // Ignore unrelated live counters, lists and swipe preview DOM updates.
      if(records.some(record=>record.type==='attributes'?record.target.matches('dialog'):
        [...record.addedNodes,...record.removedNodes].some(containsDialog)))syncDialog();
    });
    observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['open']});
    const onPop=event=>{
      const entry=event.state?.eppPage;
      modalHistoryClosing.current=false;
      if(!entry||entry.leagueId!==LEAGUE_ID||!([...sections,'Giriş','Bildirimler','Marka Ayarları','Lig ve Sezon','Yönetim Paneli',...managementSections.map(item=>item.id)].includes(entry.page)))return;
      const dialog=activeDialog();
      if(dialog){
        dialogBackPending.current=true;
        const cancelled= !dialog.dispatchEvent(new Event('cancel',{cancelable:true}));
        if(!cancelled&&dialog.open)dialog.close();
        frame=window.requestAnimationFrame(()=>{
          if(disposed)return;
          dialogBackPending.current=false;
          if(activeDialog()){
            // A busy dialog or cancelled unsaved-change confirmation stays open.
            if(!window.history.state?.eppPage?.modal)writePageHistory(pageRef.current,false,true);
            return;
          }
          // Even if the browser skips a temporary entry, the first back closes only the dialog.
          if(entry.page!==pageRef.current)writePageHistory(pageRef.current,false,false);
          else if(entry.modal)writePageHistory(entry.page,true,false);
        });
        return;
      }
      if(entry.modal)writePageHistory(entry.page,true,false);
      if(entry.page!==pageRef.current)historyNavigate.current?.(entry.page);
    };
    window.addEventListener('popstate',onPop);
    return()=>{
      disposed=true;observer.disconnect();
      window.history.scrollRestoration = previousRestoration;
      window.removeEventListener('popstate',onPop);
      if(frame)window.cancelAnimationFrame(frame);
      dialogBackPending.current=false;modalHistoryClosing.current=false;
    };
  },[]);

  // Authentication can change the visible page without a navigation button.
  useEffect(()=>{
    const entry=window.history.state?.eppPage;
    if(historyEnabled.current&&entry?.page!==section)writePageHistory(section,true);
  },[section]);

  function resetSlide() {
    swipeStart.current = null;
    if (swipeTimer.current !== null) window.clearTimeout(swipeTimer.current);
    swipeTimer.current = null;
    if (swipeFrame.current !== null) window.cancelAnimationFrame(swipeFrame.current);
    swipeFrame.current = null;
    swipeSettling.current = false;
    const viewport = swipeViewport.current;
    if (viewport) {
      viewport.classList.remove('epp-is-settling','epp-is-sliding');
      viewport.querySelector('.epp-page-pane.is-current')?.style.removeProperty('transform');
      const preview=swipePreview.current;
      if(preview){preview.hidden=true;preview.style.removeProperty('transform');preview.style.removeProperty('top');}
    }
  }

  // Commit a page change, clear gesture styles and reset vertical position
  // before the browser paints the destination (including Android back).
  useLayoutEffect(() => {
    resetSlide();
    window.scrollTo({top:0,left:0,behavior:'instant'});
    return () => {
      if (swipeTimer.current !== null) window.clearTimeout(swipeTimer.current);
      if (swipeFrame.current !== null) window.cancelAnimationFrame(swipeFrame.current);
      swipeFrame.current = null;
      swipeStart.current = null;
      swipeTimer.current = null;
      swipeSettling.current = false;
    };
  }, [section, session?.user?.id]);

  useEffect(() => {
    const viewport = swipeViewport.current;
    if (!viewport) return;
    // Only horizontal drags cancel native touch movement; vertical
    // gestures exit early and remain handled by the browser.
    const start = event => swipeHandlers.current?.start(event);
    const suppressSwipeClick = event => {
      if (event.detail !== 0 && performance.now() < swipeClickUntil.current &&
          event.sourceCapabilities?.firesTouchEvents !== false) {
        event.preventDefault();
        event.stopImmediatePropagation();
        swipeClickUntil.current=0;
      }
    };
    const move = event => swipeHandlers.current?.move(event);
    const end = event => swipeHandlers.current?.end(event);
    const cancel = event => swipeHandlers.current?.cancel(event);
    viewport.addEventListener('click', suppressSwipeClick, true);
    viewport.addEventListener('touchstart', start, {passive:true});
    viewport.addEventListener('touchmove', move, {passive:false});
    viewport.addEventListener('touchend', end, {passive:false});
    viewport.addEventListener('touchcancel', cancel, {passive:true});
    return () => {
      viewport.removeEventListener('click', suppressSwipeClick, true);
      viewport.removeEventListener('touchstart', start);
      viewport.removeEventListener('touchmove', move);
      viewport.removeEventListener('touchend', end);
      viewport.removeEventListener('touchcancel', cancel);
    };
  }, []);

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

          if (event === 'SIGNED_OUT') {
            if(!multiLeague)void unsubscribeLocalPush().catch(()=>{});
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
            'id, first_name, last_name, is_active, is_guest, auth_user_id'
          )
          .eq('league_id', LEAGUE_ID)
          .eq('auth_user_id', userId)
          .maybeSingle(),
        supabase.rpc('epp_is_brand_owner',{p_league:LEAGUE_ID})
      ]);

      const [
        admin,
        mainAdmin,
        member,
        player
      ] = results.slice(0,4).map(checkResult);

      return {
        isBrandOwner: results[4]?.data===true&&!results[4]?.error,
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
    setAccountUserId(null);
    setAccount({ ...emptyAccount });
    setAccountLoading(false);

    setLeague(null);
    setPeriods([]);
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
          setAccountUserId(session.user.id);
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
    if (!supabase || !session?.user?.id || accountLoading || !account.isMember || (section === 'Ana Sayfa' && !league)) return;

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
  }, [session?.user?.id, account.isMember, account.isAdmin, accountLoading, section === 'Ana Sayfa' && !league]);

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
            'id, match_id, week_start, status, opens_at, closes_at, player_limit, invite_only_player_ids, invited_player_ids'
          )
          .eq('league_id', LEAGUE_ID)
          .order('week_start', {
            ascending: false
          })
      ]);

      const [
        leagueData,
        periodData,
        matchData,
        pollData
      ] = results.map(checkResult);

      return {
        league: leagueData,
        periods: periodData || [],
        matches: matchData || [],
        polls: pollData || []
      };
    },
    []
  );

  function applyHomeData(data) {
    setLeague(data.league);
    setPeriods(data.periods);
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
    let refreshing=false;
    async function refreshQuietly(){
      if(cancelled||refreshing||document.hidden)return;
      refreshing=true;
      try {const data=await fetchHomeData();if(!cancelled)applyHomeData(data);}catch{}finally{refreshing=false;}
    }
    const timer=setInterval(refreshQuietly,45000);
    // A newly opened weekly poll should appear even while the home screen is already open.
    let pollRefreshTimer;
    const pollChannel=supabase.channel('epp-home-poll-'+session.user.id)
      .on('postgres_changes',{event:'*',schema:'public',table:'weekly_polls',filter:'league_id=eq.'+LEAGUE_ID},()=>{
        clearTimeout(pollRefreshTimer);pollRefreshTimer=setTimeout(refreshQuietly,120);
      }).subscribe();
    document.addEventListener('visibilitychange',refreshQuietly);
    return () => {
      cancelled = true;
      clearInterval(timer);clearTimeout(pollRefreshTimer);
      void supabase.removeChannel(pollChannel);
      document.removeEventListener('visibilitychange',refreshQuietly);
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
    // Notifications are bound to the signed-in account on this device.
    if(multiLeague&&workspace?.pushEnabled)await disableAllDevicePush(session?.user?.id);
    else if(!multiLeague)await disableAllDevicePush(session?.user?.id).catch(()=>{});

    const { error } =
      await supabase.auth.signOut();

    if (error) throw error;

    setSession(null);
    setAccountUserId(null);
    setAccount({ ...emptyAccount });
    setLeague(null);
    setPeriods([]);
    setMatches([]);
    setPolls([]);

    setMessage('Oturum kapatıldı.');
    setSection('Ana Sayfa');
  }

  async function finishAccountAction(action){
    if(multiLeague){
      if(action==='leave'){await workspace?.onLeave?.();return;}
      if(action==='delete'){await workspace?.onDeleted?.();return;}
    }
    // Server already completed the authorized operation; only local session cleanup remains.
    await unsubscribeLocalPush().catch(()=>{});
    try{await supabase.auth.signOut({scope:action==='delete'?'local':'global'});}catch{}
    clearViewSnapshots();
    setSession(null);setAccountUserId(null);setAccount({...emptyAccount});
    setLeague(null);setPeriods([]);setMatches([]);setPolls([]);
    setMessage(action==='delete'?'Hesabın silindi.':'Lig üyeliğin pasife alındı.');
    setSection('Ana Sayfa');
  }

  useEffect(() => {
    const index = sections.indexOf(section);
    if (index < 0) return;
    const warm = () => { warmPage(sections[index + 1]); warmPage(sections[index - 1]); };
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(warm, {timeout: 1200});
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(warm, 350);
    return () => window.clearTimeout(id);
  }, [section]);

  function navigate(nextSection,fromHistory=false,ratingMode='performance') {
    if(nextSection==='Değerlendirme')setRatingEntryMode(ratingMode);
    if(nextSection!==pageRef.current&&!fromHistory){
      // Navigation initiated from an open dialog replaces its temporary entry.
      writePageHistory(nextSection,Boolean(window.history.state?.eppPage?.modal));
    }
    pageRef.current=nextSection;
    resetSlide();
    if (nextSection !== section && (section.startsWith('admin:') || section === 'Değerlendirme' || section === 'Katılım' || section === 'Giriş')) clearViewSnapshots();
    setMessage('');
    setSection(nextSection);
  }

  historyNavigate.current=target=>{
    const adminTarget=target==='Yönetim Paneli'||target.startsWith('admin:');
    const allowed=target==='Marka Ayarları'?Boolean(session&&account.isBrandOwner&&!accountLoading&&!authLoading):!adminTarget||(session&&account.isAdmin&&!accountLoading&&!authLoading);
    if(!allowed){writePageHistory('Ana Sayfa',true);navigate('Ana Sayfa',true);}
    else navigate(target,true);
  };

  const currentPeriod =
    periods.find(
      period => period.status === 'active'
    ) ||
    periods.find(
      period => period.status === 'planned'
    ) ||
    periods[0];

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

  const visiblePolls = polls.filter(p=>['closed','cancelled'].includes(p.status)||!account.player?.id||!(p.invite_only_player_ids||[]).includes(account.player.id)||(p.invited_player_ids||[]).includes(account.player.id));
  const openPolls = visiblePolls.filter(p=>p.status==='open' && Date.parse(p.opens_at)<=Date.now() && (!p.closes_at || Date.parse(p.closes_at)>Date.now()))
    .sort((a,b)=>a.week_start.localeCompare(b.week_start));
  const latestPoll = openPolls.find(p=>p.match_id===nextMatch?.id) || openPolls[0] || visiblePolls.find(p=>p.match_id===nextMatch?.id) || visiblePolls[0];

  const currentPollOpen =
    latestPoll?.status === 'open' &&
    new Date(latestPoll.opens_at).getTime()
      <= Date.now() &&
    (
      !latestPoll.closes_at ||
      new Date(latestPoll.closes_at).getTime()
        > Date.now()
    );

  const promptPoll=[latestPoll,...openPolls].find(p=>isPollAvailable(p,matches.find(m=>m.id===p?.match_id)));
  const promptMatch=matches.find(m=>m.id===promptPoll?.match_id);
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

  useEffect(() => {
    if (section !== 'Ana Sayfa' || authLoading || accountLoading || !account.isMember || !league) return;
    let stopped = false;
    let handle;
    const idle = typeof window.requestIdleCallback === 'function';
    const loaders = [loadPlayerProfiles, loadMatches, loadWeeklyPolls, loadRankings, loadRatings, loadVenues, loadLeagueSettings, loadAuthPanel];
    const schedule = () => {
      if (stopped || !loaders.length) return;
      handle = idle ? window.requestIdleCallback(run, {timeout: 2000}) : window.setTimeout(run, 350);
    };
    const run = () => {
      if (stopped) return;
      const loader = loaders.shift();
      Promise.resolve().then(loader).catch(() => {}).finally(schedule);
    };
    schedule();
    return () => {
      stopped = true;
      if (idle) window.cancelIdleCallback(handle); else window.clearTimeout(handle);
    };
  }, [section, authLoading, accountLoading, account.isMember, Boolean(league)]);

  // Warm only the complete profile snapshot after the home screen is ready.
  useEffect(() => {
    if (section !== 'Ana Sayfa' || authLoading || accountLoading || homeLoading || !account.isMember || !session?.user?.id || !league) return;
    if (navigator.connection?.saveData || /(^|-)2g$/.test(navigator.connection?.effectiveType || '')) return;
    let stopped = false;
    let idleHandle;
    const idle = typeof window.requestIdleCallback === 'function';
    const run = () => {
      if (stopped || document.hidden) return;
      void loadPlayerProfiles().then(module => {
        if (!stopped) return module.warmProfilePage(session.user.id, currentPeriod?.id, LEAGUE_ID);
      }).catch(() => {});
    };
    const timer = window.setTimeout(() => {
      if (idle) idleHandle = window.requestIdleCallback(run, {timeout: 2000});
      else run();
    }, 900);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      if (idleHandle != null) window.cancelIdleCallback(idleHandle);
    };
  }, [section, authLoading, accountLoading, homeLoading, account.isMember, session?.user?.id, Boolean(league), currentPeriod?.id]);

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
          <h2>{brand.app_name}</h2>

          <p>
            {brand.slogan}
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

    if (!league) return <section className="panel" role="status"><h2>{brand.app_name}</h2><p>{message && !homeLoading ? 'Lig bilgileri henüz alınamadı.' : 'Lig bilgileri yükleniyor…'}</p>{message && !homeLoading && <button type="button" onClick={refreshHome}>Tekrar dene</button>}</section>;

    return (
      <div className="stadium-dashboard">
        {promptPoll&&account.player?.is_active&&!account.player?.is_guest&&<HomePollPrompt
          key={session.user.id+':'+promptPoll.id} poll={promptPoll} match={promptMatch} playerId={account.player.id} userId={session.user.id}
          active={section==='Ana Sayfa'&&!homeLoading} onResponded={label=>setMessage('Katılım cevabın kaydedildi: '+label+'.')}
          onPollChanged={()=>void refreshHome()}/>}
        <MatchDayFeature key={session.user.id} matches={matches} polls={visiblePolls} session={session} playerId={account.player?.is_active&&!account.player?.is_guest?account.player.id:null} isAdmin={account.isAdmin} active={section==='Ana Sayfa'} onDetails={()=>navigate('Maçlar')} onVote={()=>navigate('Değerlendirme')}>

          <PlayerWeekTasks key={'tasks-'+session.user.id} leagueId={LEAGUE_ID} onNavigate={(route,key)=>navigate(route,false,key==='new_initial'?'initial':'performance')} />
          <section className="panel home-next-match">
            <HomeIcon name="ball" className="home-card-icon"/>
            <div className="home-card-content">
              <h2>Sıradaki Maç</h2>
              {nextMatch ? <>
                <h3>{nextMatch.venues?.name || 'Saha bilgisi yok'}</h3>
                <div className="home-inline-details"><span><HomeIcon name="calendar"/>Tarih: {formatDate(nextMatch.match_date)}</span><span><HomeIcon name="clock"/>Saat: {nextMatch.start_time?.slice(0,5)}{nextMatch.end_time ? ' - '+nextMatch.end_time.slice(0,5) : ''}</span></div>
                <p>{nextMatch.team_a_name} — {nextMatch.team_b_name}</p>
                <button type="button" onClick={()=>navigate('Maçlar')}><HomeIcon name="list"/>Maç detayları</button>
              </> : <p className="muted">Henüz planlanmış yeni maç yok.</p>}
            </div>
          </section>
          <section className="panel home-participation">
            <HomeIcon name="clipboard" className="home-card-icon"/>
            <div className="home-card-content"><h2>Haftalık Katılım Anketi</h2>
              {latestPoll ? <>
                <div className="home-inline-details"><span>Hafta: {formatDate(latestPoll.week_start)}</span><span>Anket durumu: {statusLabels[latestPoll.status] || latestPoll.status}</span><HomePollCounts key={session.user.id+':'+LEAGUE_ID+':'+latestPoll.id} pollId={latestPoll.id} playerLimit={latestPoll.player_limit} status={latestPoll.status}/></div>
                <button type="button" className={currentPollOpen ? 'primary' : ''} onClick={()=>navigate('Katılım')}><HomeIcon name="check"/>{currentPollOpen ? 'Katılım cevabını bildir' : 'Katılım anketlerini gör'}</button>
              </> : <><p className="muted">Henüz haftalık katılım anketi oluşturulmadı.</p><button type="button" onClick={()=>navigate('Katılım')}>Katılım ekranı</button></>}
            </div>
          </section>
          {nextMatch && <MatchFee key={nextMatch.id} matchId={nextMatch.id} session={session} isAdmin={false} compact/>}
          <section className="panel home-rankings">
            <HomeIcon name="trophy" className="home-card-icon"/>
            <div className="home-card-content"><h2>Lig Sıralamaları</h2><p className="muted">Yetenek, performans, istikrar, gol krallığı ve asist krallığı.</p>
              <div className="actions"><button type="button" className="primary" onClick={()=>navigate('Sıralamalar')}><HomeIcon name="chart"/>Sıralamaları gör</button><button type="button" onClick={()=>navigate('Değerlendirme')}><HomeIcon name="star"/>Oyuncu değerlendir</button></div>
            </div>
          </section>
        </MatchDayFeature>
      </div>
    );
  }

  function renderManagement(target = section) {
    if (!session || !account.isAdmin || accountLoading) {
      return <section className="panel"><p>Bu alan yalnızca lig yöneticilerine açıktır.</p></section>;
    }
    if (target === 'Yönetim Paneli') {
      return <section className="panel">
        <div className="panelhead"><h2>Yönetim işlemleri</h2></div>
        <p className="muted">{account.isMainAdmin ? 'Ana yönetici' : 'Yardımcı yönetici'} · Çevrimiçi: {onlineCount ?? '—'} · V{APP_VERSION}</p>
        <AdminWeekSummary leagueId={LEAGUE_ID} onNavigate={navigate}/>
        <div className="grid epp-management-grid">
          {account.isBrandOwner&&<button type="button" className="tile epp-management-card" onClick={()=>navigate('Marka Ayarları')}><span className="epp-management-card-copy"><strong>Marka Ayarları</strong><span className="epp-management-card-description">Yalnızca kurucuya özel</span></span></button>}
          {managementSections.map(item => (
            <button type="button" className="tile epp-management-card" key={item.id} onClick={event => {event.preventDefault();navigate(item.id);}}>
              <span className="epp-management-card-copy">
                <strong>{item.title}</strong>
                <span className="epp-management-card-description">{item.description}</span>
              </span>
            </button>
          ))}
        </div>
      </section>;
    }
    let content;
    switch (target) {
      case 'admin:players': content = <Players {...managementProps} />; break;
      case 'admin:profiles': content = <PlayerProfiles {...managementProps} seasonHint={currentPeriod?.id} />; break;
      case 'admin:invites': content = <AuthPanel session={session} onSignOut={signOut} onProfileChanged={workspace?.onJoin||refreshAccount} multiLeague={multiLeague} showAdminTools />; break;
      case 'admin:venues': content = <Venues {...managementProps} />; break;
      case 'admin:matches': content = <Matches {...managementProps} playerId={account.player?.is_active&&!account.player?.is_guest?account.player.id:null} onVote={()=>navigate('Değerlendirme')} />; break;
      case 'admin:fees': content = <MatchFeeManagement {...managementProps} />; break;
      case 'admin:polls': content = <WeeklyPolls {...managementProps} onManageMatches={() => navigate('admin:matches')} onManagePlayers={() => navigate('admin:players')} />; break;
      case 'admin:ratings': content = <Ratings {...managementProps} initialMode="initial" />; break;
      case 'admin:activity': content = <UserActivity key={session.user.id} leagueId={LEAGUE_ID} />; break;
      case 'admin:notifications': content = <NotificationManagement key={session.user.id} session={session} leagueId={LEAGUE_ID} />; break;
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

  function renderSection(target = section) {
    if (target === 'Giriş') {
      return (
        <>
        <AuthPanel
          session={session}
          onSignOut={signOut}
          onProfileChanged={workspace?.onJoin||refreshAccount}
          multiLeague={multiLeague}
          showAdminTools={false}
          profilePlayer={account.isMember&&!accountLoading&&!authLoading?account.player:null}
        />
        {session && account.isMember && !authLoading && !accountLoading && account.player?.is_active && !account.player?.is_guest && <RatingQualityCard key={LEAGUE_ID+'-'+session.user.id} leagueId={LEAGUE_ID} userId={session.user.id}/>}
        {session && account.isMember && !accountLoading && <>{(!multiLeague||workspace?.pushEnabled)&&<PushSettings key={session.user.id} session={session} leagueId={LEAGUE_ID} multiLeague={multiLeague}/>}<NotificationPreferences key={'pref-'+session.user.id} session={session} leagueId={LEAGUE_ID}/></>}
        {session && account.isMember && !accountLoading && <ActivityPrivacyInfo key={'usage-privacy-'+session.user.id} leagueId={LEAGUE_ID} userId={session.user.id}/>}
        {session && account.isBrandOwner && !accountLoading && <section className="panel"><h3>Kurucu ayarları</h3><button type="button" className="primary" onClick={()=>navigate('Marka Ayarları')}>Marka Ayarları</button></section>}
        {(!multiLeague||workspace?.accountEnabled) && session && !authLoading && !accountLoading && <AccountActions key={'account-actions-'+session.user.id} session={session} account={account} onComplete={finishAccountAction} leagueId={LEAGUE_ID} multiLeague={multiLeague} platformFounder={workspace?.founder} anyLeagueAdmin={workspace?.rows?.some(row=>row.role!=='member')}/>}
        {(!multiLeague||workspace?.pushEnabled)&&<InstallLink />}
        </>
      );
    }

    if (target === 'Ana Sayfa') {
      return renderHome();
    }

    if (authLoading || accountLoading) {
      return (
        <section className="panel">
          <p>Hesap yetkileri kontrol ediliyor…</p>
        </section>
      );
    }

    if(target==='Marka Ayarları')return session&&account.isBrandOwner?<BrandSettings key={session.user.id} leagueId={LEAGUE_ID} onBack={()=>navigate('Giriş')}/>:<section className="panel"><p>Bu alan yalnızca kurucu hesabına açıktır.</p></section>;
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

    if (target === 'Yönetim Paneli' || managementSections.some(item => item.id === target)) return renderManagement(target);

    switch (target) {
      case 'Bildirimler': return <NotificationCenter key={session.user.id} session={session} leagueId={LEAGUE_ID} onNavigate={navigate}/>;
      case 'Oyuncu Profil Kartı':
        return <PlayerProfiles {...sharedProps} seasonHint={currentPeriod?.id} />;

      case 'Sahalar':
        return <Venues {...sharedProps} />;

      case 'Maçlar':
        return <Matches {...sharedProps} canEditTeams={false} playerId={account.player?.is_active&&!account.player?.is_guest?account.player.id:null} canModerateComments={account.isAdmin} onVote={()=>navigate('Değerlendirme')} />;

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
        return <Ratings {...sharedProps} initialMode={ratingEntryMode} />;

      default:
        return renderHome();
    }
  }

  const isStadiumSubpage = section !== 'Ana Sayfa';
  const hasStadiumTheme = true;
  const showManagementTab = Boolean(session && account.isAdmin && !accountLoading && !authLoading);

  // Keep the selected top-level tab visible without moving the vertical page.
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    function followActive() {
      const active = nav.querySelector('button.active');
      if (!active || nav.scrollWidth <= nav.clientWidth + 1) return;
      const outer = nav.getBoundingClientRect();
      const inner = active.getBoundingClientRect();
      const left = Math.max(0, Math.min(nav.scrollWidth - nav.clientWidth,
        nav.scrollLeft + inner.left - outer.left - (nav.clientWidth - inner.width) / 2));
      // The highlighted tab should follow the committed page immediately.
      nav.scrollTo({left, behavior:'instant'});
    }
    followActive();
    window.addEventListener('resize', followActive);
    return () => window.removeEventListener('resize', followActive);
  }, [section, showManagementTab, Boolean(session)]);

  function startPageSwipe(event) {
    if(event.touches.length!==1){
      if(swipeStart.current||swipeSettling.current)resetSlide();
      return;
    }
    if(swipeSettling.current)resetSlide();
    swipeStart.current=null;
    swipeClickUntil.current=0;
    if(authLoading||accountLoading||document.querySelector('dialog[open]'))return;
    const params=new URLSearchParams(window.location.search);
    const hash=new URLSearchParams(window.location.hash.slice(1));
    if(params.has('invite')||params.has('reset')||hash.get('type')==='recovery')return;
    const target=event.target;
    // Preserve forms, embedded media and independent scrolling areas. For
    // ordinary taps do no geometry reads or style work on pointerdown.
    if(!(target instanceof Element)||
       target.closest('input,textarea,select,dialog,video,audio,[contenteditable],[role="slider"],[role="combobox"],.table-wrap,.rating-picker-menu,.jersey-number-grid,[data-formation-slot],.fee-iban,.epp-mvp-reactions,.epp-performance-scroll,[data-no-page-swipe]'))return;
    const fieldLabel=target.closest('label');
    if(fieldLabel&&(fieldLabel.control||fieldLabel.querySelector('input,textarea,select,[contenteditable]')))return;
    const touch=event.touches[0];
    if(touch.clientX<16||touch.clientX>window.innerWidth-16)return;
    const now=performance.now();
    swipeStart.current={x:touch.clientX,y:touch.clientY,time:now,id:touch.identifier,width:window.innerWidth,
      section,userId:session?.user?.id,direction:0,target:null,dx:0,node:target,
      lastX:touch.clientX,lastTime:now,velocity:0};
  }

  function applySwipeTransform(start,dx=start.dx) {
    if(start.pane)start.pane.style.transform='translate3d('+dx+'px,0,0)';
    if(swipePreview.current)swipePreview.current.style.transform='translate3d('+(dx+start.direction*start.width)+'px,0,0)';
  }

  function paintSwipe(start) {
    if(swipeFrame.current!==null)return;
    swipeFrame.current=window.requestAnimationFrame(()=>{
      swipeFrame.current=null;
      if(swipeStart.current!==start||swipeSettling.current)return;
      applySwipeTransform(start);
    });
  }

  function settlePageSwipe(commit) {
    if(swipeSettling.current)return;
    const start=swipeStart.current;
    swipeStart.current=null;
    if(swipeFrame.current!==null)window.cancelAnimationFrame(swipeFrame.current);
    swipeFrame.current=null;
    const viewport=swipeViewport.current;
    if(!start?.target||!viewport){resetSlide();return;}
    if(commit&&pageRef.current===start.section&&!document.querySelector('dialog[open]')){
      // Let the native touchend finish before replacing its target. The
      // destination is committed on the very next frame, not after a slide.
      swipeSettling.current=true;
      swipeFrame.current=window.requestAnimationFrame(()=>{
        swipeFrame.current=null;
        if(pageRef.current===start.section&&!document.querySelector('dialog[open]'))navigate(start.target);
        else resetSlide();
      });
      return;
    }
    // Only a cancelled gesture needs a short return animation. It does not
    // delay a committed page change and a new touch can interrupt it.
    if(window.matchMedia('(prefers-reduced-motion: reduce)').matches){resetSlide();return;}
    swipeSettling.current=true;
    applySwipeTransform(start);
    swipeFrame.current=window.requestAnimationFrame(()=>{
      swipeFrame.current=null;
      if(!swipeSettling.current)return;
      viewport.classList.add('epp-is-settling');
      applySwipeTransform(start,0);
      swipeTimer.current=window.setTimeout(resetSlide,90);
    });
  }

  function movePageSwipe(event) {
    const start=swipeStart.current;
    if(!start||swipeSettling.current)return;
    if(event.touches.length!==1){resetSlide();return;}
    const touch=event.touches[0];
    if(touch.identifier!==start.id)return;
    if(start.section!==section||start.userId!==session?.user?.id){resetSlide();return;}
    const dx=touch.clientX-start.x,dy=touch.clientY-start.y;
    if(!start.direction){
      if(Math.abs(dy)>=8&&Math.abs(dy)>=Math.abs(dx)){swipeStart.current=null;return;}
      if(Math.abs(dx)<8||Math.abs(dx)<Math.abs(dy)*1.2)return;
      const viewport=swipeViewport.current;
      // Check unusual horizontal scroll containers only once an actual
      // horizontal gesture is identified, not on every vertical touch.
      for(let node=start.node;node&&node!==viewport;node=node.parentElement){
        if(node.scrollWidth>node.clientWidth+1){
          const overflow=window.getComputedStyle(node).overflowX;
          if(overflow==='auto'||overflow==='scroll'){swipeStart.current=null;return;}
        }
      }
      const tabs=[...sections,...(showManagementTab?['Yönetim Paneli']:[]),'Giriş'];
      const index=tabs.indexOf(managementPage?'Yönetim Paneli':section);
      const direction=dx<0?1:-1,target=circularPage(tabs,tabs[index],direction);
      if(index<0||!target||!viewport||!event.cancelable||document.querySelector('dialog[open]')){swipeStart.current=null;return;}
      start.direction=direction;start.target=target;start.width=viewport.clientWidth||window.innerWidth;
      start.dx=direction>0?Math.max(-start.width,Math.min(0,dx)):Math.min(start.width,Math.max(0,dx));
      swipeClickUntil.current=performance.now()+400;
      start.pane=viewport.querySelector('.epp-page-pane.is-current');
      const preview=swipePreview.current;
      const title=swipePreviewTitle.current;
      if(preview){
        preview.hidden=false;
        preview.style.top=Math.max(0,-viewport.getBoundingClientRect().top)+'px';
      }
      if(title){title.hidden=target==='Ana Sayfa';title.querySelector('h1').textContent=pageTitle(target);}
      viewport.classList.add('epp-is-sliding');
      applySwipeTransform(start);
      document.dispatchEvent(new Event('epp:page-swipe-start'));
      warmPage(target);
    }
    if(event.cancelable)event.preventDefault();
    swipeClickUntil.current=performance.now()+400;
    const now=performance.now(),dt=now-start.lastTime;
    if(dt>0){
      const speed=(touch.clientX-start.lastX)/dt;
      start.velocity=dt>100?speed:start.velocity*.35+speed*.65;
    }
    start.lastX=touch.clientX;start.lastTime=now;
    start.dx=start.direction>0?Math.max(-start.width,Math.min(0,dx)):Math.min(start.width,Math.max(0,dx));
    paintSwipe(start);
  }

  function endPageSwipe(event) {
    const start=swipeStart.current;
    if(!start)return;
    const touch=Array.from(event.changedTouches).find(t=>t.identifier===start.id);
    if(!touch)return;
    if(!start.target||swipeSettling.current){swipeStart.current=null;return;}
    swipeClickUntil.current=performance.now()+400;
    if(event.cancelable)event.preventDefault();
    const now=performance.now(),dx=touch.clientX-start.x;
    start.dx=start.direction>0?Math.max(-start.width,Math.min(0,dx)):Math.min(start.width,Math.max(0,dx));
    const distance=Math.abs(start.dx);
    const flick=now-start.lastTime<100&&start.velocity*start.direction<-.25;
    const commit=distance>=Math.min(64,start.width*.17)||(distance>=26&&flick)||(distance>=40&&now-start.time<270);
    settlePageSwipe(commit);
  }

  swipeHandlers.current={
    start:startPageSwipe,move:movePageSwipe,end:endPageSwipe,
    cancel:()=>{if(swipeStart.current)resetSlide();}
  };

  function pageTitle(target){
    return target === 'Giriş' && session ? 'Hesabım' :
      managementSections.find(item => item.id === target)?.title || target;
  }

  function renderPage(target) {
    const title=pageTitle(target);
    return (
      <div key={`${session?.user?.id || 'guest'}:${target}`} className="epp-page-pane is-current">
        {target==='Ana Sayfa' ? <h1 className="epp-home-sr-title">Ana Sayfa</h1> : (
          <section className="hero epp-compact-page-title">
            <h1>{title}</h1>
          </section>
        )}
        {message && <div className="notice" role="status">{message}</div>}
        <Suspense fallback={<section className="panel" role="status"><p>{title} hazırlanıyor…</p></section>}>
          {renderSection(target)}
        </Suspense>
      </div>
    );
  }

  return (
    <div className={isStadiumSubpage ? 'shell stadium-home stadium-subpage' : 'shell stadium-home'}>
      <div className="epp-sticky-header" ref={stickyHeaderRef}>
      <header className="top epp-account-header">
        <img className="brandmark" src={brand.logoUrl} alt={brand.app_name+" arması"} />

        <div>
          <strong>
            {brand.app_name.toLocaleUpperCase('tr-TR')}
          </strong>

          <small>
            {brand.slogan}
          </small>
        </div>

        {session && account.isMember && !authLoading && !accountLoading ? (
          <div className="home-compact-info" aria-label="Hesap ve sezon bilgileri">
          <div className="home-compact-text">
            <div className="home-compact-person">
              {account.player && <strong>{account.player.first_name} {account.player.last_name}</strong>}
              <span className="home-compact-role">{account.isMainAdmin ? 'Ana yönetici' : account.isAdmin ? 'Yardımcı yönetici' : 'Lig oyuncusu'}</span>
            </div>
            {currentPeriod ? <div className="home-compact-season">
              <span>{(currentPeriod.name.startsWith(brand.league_name)?currentPeriod.name.slice(brand.league_name.length).replace(/^\s*[-–—:]?\s*/,''):currentPeriod.name.replace(/^EPP\s+Halı\s+Saha\s+Ligi\s*[-–—:]?\s*/i,'')) || 'Sezon'} · {statusLabels[currentPeriod.status] || currentPeriod.status}</span>
              <span>{formatDate(currentPeriod.start_date)} – {formatDate(currentPeriod.end_date)}</span>
            </div> : <small>Henüz sezon oluşturulmadı.</small>}
          </div>
          <NotificationBell key={session.user.id} session={session} leagueId={LEAGUE_ID} onOpen={()=>navigate('Bildirimler')}/>
          <button type="button" className="home-compact-refresh" onClick={refreshHome} disabled={homeLoading} aria-label={homeLoading?'Yenileniyor':'Bilgileri yenile'} title="Yenile"><HomeIcon name="refresh"/></button>
        </div>
        ) : (
          <button type="button" className="status" onClick={()=>navigate('Giriş')}>{headerStatus}</button>
        )}
      </header>
      {multiLeague&&<LeagueControls workspace={workspace}/>}

      <nav
        className="nav"
        ref={navRef}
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
            {hasStadiumTheme && <HomeIcon name={navIconNames[item]}/>}{item}
          </button>
        ))}

        {session && account.isAdmin && !accountLoading && !authLoading && (
          <button type="button" className={inManagement ? 'active' : ''} aria-current={inManagement ? 'page' : undefined} onClick={() => navigate('Yönetim Paneli')}>
            {hasStadiumTheme && <HomeIcon name="settings"/>}Yönetim Paneli
          </button>
        )}

        <button
          type="button"
          className={
            section === 'Giriş'
              ? 'active'
              : ''
          }
          aria-current={section === 'Giriş' ? 'page' : undefined}
          onClick={() => navigate('Giriş')}
        >
          {hasStadiumTheme && <HomeIcon name="user"/>}{session
            ? 'Hesabım'
            : 'Giriş'}
        </button>
      </nav>
      </div>
      <div className={section==='Ana Sayfa'?'epp-daily-strip':'epp-standard-strip'}>
        {section==='Ana Sayfa'&&<DailyBoard/>}
        <div className={section==='Ana Sayfa'?'epp-strip-info':''}>
      {hasStadiumTheme && <p className="mobile-nav-hint">{section==='Ana Sayfa'?'Yana kaydır ›':'Menüyü veya ekranı yana kaydır ›'}</p>}

      {session && account.isAdmin && !accountLoading && (
        <div className="app-admin-status" style={{ textAlign: 'right', fontSize: '11px', opacity: 0.7, padding: '4px 2px' }}>
          <span title="Son iki dakikada aktif olan benzersiz lig üyeleri; yaklaşık 45 saniyede bir güncellenir">
            <span aria-hidden="true" style={{ color: onlineCount === null ? 'inherit' : '#16803c' }}>●</span>
            {' '}Çevrimiçi: {onlineCount === null ? '—' : onlineCount}
          </span>
          {'  ·  '}Sürüm V{APP_VERSION}
        </div>
      )}
        </div>
      </div>

      <main>
        {session && accountUserId===session.user.id && !authLoading && !accountLoading && account.isMember && account.player?.is_active && !account.player.is_guest && <ActivityNotice key={session.user.id} userId={session.user.id} leagueId={LEAGUE_ID}/>}
        {(!multiLeague||workspace?.pushEnabled) && session && account.isMember && !authLoading && !accountLoading && <PushSettings key={'prompt-'+session.user.id} session={session} leagueId={LEAGUE_ID} multiLeague={multiLeague} prompt onOpenSettings={()=>navigate('Giriş')}/>}
        {!isSupabaseConfigured && <div className="notice warning">Supabase bağlantısı yapılandırılmadı.</div>}
        <div ref={swipeViewport} className="epp-page-viewport">
          {renderPage(section)}
          <div ref={swipePreview} className="epp-page-pane is-preview epp-light-preview" aria-hidden="true" inert="" hidden>
            <section ref={swipePreviewTitle} className="hero epp-compact-page-title"><h1/></section>
            <div className="epp-swipe-preview-lines"><span/><span/><span/></div>
          </div>
        </div>
      </main>

      {(!multiLeague||workspace?.pushEnabled)&&<InstallPrompt />}
      <footer>
        © {brand.app_name}
        {' · '}
        Modüler yönetim sistemi
      </footer>
    </div>
  );
}
