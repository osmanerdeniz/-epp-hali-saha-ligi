import React,{useCallback,useEffect,useRef,useState} from 'react';
import {supabase,clearViewSnapshots,isolatedPreview} from './supabase';
import {LeagueScopeProvider,LEGACY_LEAGUE_ID} from './LeagueScope';
import {BrandProvider} from './Brand';
import {chooseLeague,normalizeLeagueDirectory} from './leagueDirectory.mjs';
import App from './App';
import AuthPanel from './AuthPanel';
import {LeagueControls} from './LeagueControls';
import AccountActions from './AccountActions';
import {disableAllDevicePush,unsubscribeLocalPush} from './PushSettings';

// Off by default, including existing production and preview deployments.
export const MULTI_LEAGUE_ENABLED=import.meta.env.VITE_MULTI_LEAGUE_ENABLED==='true';
export const MULTI_LEAGUE_PUSH_ENABLED=MULTI_LEAGUE_ENABLED&&!isolatedPreview.enabled&&import.meta.env.VITE_MULTI_LEAGUE_PUSH_ENABLED==='true';
const MULTI_LEAGUE_ACCOUNT_ENABLED=MULTI_LEAGUE_ENABLED&&!isolatedPreview.enabled&&import.meta.env.VITE_MULTI_LEAGUE_ACCOUNT_ENABLED==='true';
const preferenceKey=uid=>'epp:last-league:'+uid;
const readPreference=uid=>{try{return localStorage.getItem(preferenceKey(uid));}catch{return null}};
const savePreference=(uid,id)=>{try{if(id)localStorage.setItem(preferenceKey(uid),id);else localStorage.removeItem(preferenceKey(uid));}catch{}};
const check=result=>{if(result.error)throw result.error;return result.data};
const urlLeague=()=>new URL(window.location.href).searchParams.get('league');
function resetNavigation(id,clearSection){
 const url=new URL(window.location.href);
 if(id)url.searchParams.set('league',id);else url.searchParams.delete('league');
 if(clearSection)url.searchParams.delete('section');
 try{window.history.replaceState(clearSection?{}:window.history.state,'',url);if(clearSection)window.scrollTo(0,0);}catch{}
}
function Scope({id,sessionKey,children}){
 return <LeagueScopeProvider key={sessionKey+':'+id} leagueId={id}><BrandProvider>{children}</BrandProvider></LeagueScopeProvider>;
}
function AccessScreen({children}){return <div className="shell stadium-home"><main><section className="panel epp-league-access">{children}</section></main></div>}
export default function LeagueWorkspace(){
 if(isolatedPreview.enabled){
  if(!isolatedPreview.valid||!supabase||!MULTI_LEAGUE_ENABLED)return <AccessScreen><p role="alert">Test ortamı ayarları doğrulanamadı. Canlı sisteme bağlantı kurulmadı.</p></AccessScreen>;
  return <><aside role="status" className="epp-preview-notice">TEST ORTAMI · Gerçek EPP bilgilerinle giriş yapma.</aside><MultiLeagueWorkspace/></>;
 }
 if(!MULTI_LEAGUE_ENABLED)return <Scope id={LEGACY_LEAGUE_ID} sessionKey="legacy"><App/></Scope>;
 return <MultiLeagueWorkspace/>;
}
function MultiLeagueWorkspace(){
 const [auth,setAuth]=useState({ready:!supabase,session:null}),[directory,setDirectory]=useState(null),[error,setError]=useState(''),[pending,setPending]=useState(false);
 const liveUser=useRef(null),generation=useRef(0),current=useRef(null);
 const uid=auth.session?.user?.id??null;
 useEffect(()=>{
  if(!supabase)return;
  let mounted=true;
  const receive=session=>{
   if(!mounted)return;
   const id=session?.user?.id??null;
   if(id!==liveUser.current){if(liveUser.current){resetNavigation(null,true);if(MULTI_LEAGUE_PUSH_ENABLED)void unsubscribeLocalPush().catch(()=>{});}generation.current++;clearViewSnapshots();current.current=null;setDirectory(null);setError('');setPending(false);}
   liveUser.current=id;setAuth({ready:true,session});
  };
  const {data}=supabase.auth.onAuthStateChange((_event,session)=>receive(session));
  // INITIAL_SESSION is emitted by Supabase even when no login exists.
  return()=>{mounted=false;generation.current++;data.subscription.unsubscribe();};
 },[]);
 const refresh=useCallback(async(preferred=null,switching=false)=>{
  const id=liveUser.current;if(!id)return false;
  const serial=++generation.current;
  setError('');setPending(true);
  if(switching){clearViewSnapshots();setDirectory(null);}
  try{
   const [list,founder]=await Promise.all([supabase.rpc('epp_my_leagues'),supabase.rpc('epp_platform_founder_status')]);
   if(serial!==generation.current||id!==liveUser.current)return false;
   const rows=normalizeLeagueDirectory(check(list)),status=check(founder);
   const requested=urlLeague();
   const selected=chooseLeague(rows,preferred,requested,current.current?.selected,readPreference(id),LEGACY_LEAGUE_ID);
   const changed=current.current?.selected!==selected;
   if(changed)clearViewSnapshots();
   const next={uid:id,rows,selected,founder:status?.is_founder===true,canCreate:status?.is_founder===true&&status?.can_create_league===true};
   current.current=next;setDirectory(next);savePreference(id,selected);resetNavigation(selected,switching||Boolean(requested&&requested!==selected));
   return preferred===null||selected===preferred;
  }catch(err){
   if(serial===generation.current&&id===liveUser.current){clearViewSnapshots();current.current=null;setDirectory(null);setError('Ligler alınamadı. Bağlantını kontrol edip tekrar dene.');}
   return false;
  }finally{if(serial===generation.current)setPending(false)}
 },[]);
 useEffect(()=>{if(uid)void refresh();},[uid,refresh]);
 useEffect(()=>{
  if(!uid)return;
  const recheck=()=>{if(document.visibilityState==='visible')void refresh();};
  window.addEventListener('focus',recheck);return()=>window.removeEventListener('focus',recheck);
 },[uid,refresh]);
 async function switchLeague(id){
  if(!directory?.rows.some(row=>row.league_id===id)||id===directory.selected)return;
  await refresh(id,true);
 }
 async function createLeague(name,shortName){
  const requestedBy=liveUser.current;
  if(!directory?.canCreate||directory.uid!==requestedBy)throw new Error('Yeni lig oluşturma yetkin bulunmuyor.');
  const id=check(await supabase.rpc('epp_platform_create_league',{p_name:name.trim(),p_short_name:shortName.trim()}));
  if(requestedBy!==liveUser.current)return;
  if(!await refresh(id,true))throw new Error('Lig oluşturuldu ancak liste yenilenemedi. Tekrar giriş yap.');
 }
 const signOut=async()=>{try{
  if(MULTI_LEAGUE_PUSH_ENABLED)await disableAllDevicePush(liveUser.current);
  check(await supabase.auth.signOut());resetNavigation(null,true);
 }catch(err){setError(err.message||'Çıkış yapılamadı.');throw err;}};
 const onDeleted=async()=>{
  if(MULTI_LEAGUE_PUSH_ENABLED)await unsubscribeLocalPush().catch(()=>{});
  try{await supabase.auth.signOut({scope:'local'});}catch{}
  liveUser.current=null;generation.current++;current.current=null;clearViewSnapshots();
  resetNavigation(null,true);setDirectory(null);setAuth({ready:true,session:null});
 };

 if(!auth.ready)return <AccessScreen><p role="status">Oturum kontrol ediliyor…</p></AccessScreen>;
 if(!uid)return <Scope id={LEGACY_LEAGUE_ID} sessionKey="guest"><App workspace={{testing:true,pushEnabled:MULTI_LEAGUE_PUSH_ENABLED}}/></Scope>;
 if(directory?.uid!==uid)return <AccessScreen>{error?<><p role="alert">{error}</p><button onClick={()=>void refresh()}>Tekrar dene</button><button onClick={()=>void signOut().catch(()=>{})}>Çıkış yap</button></>:<p role="status">Ligler yükleniyor…</p>}</AccessScreen>;
 const workspace={testing:true,pushEnabled:MULTI_LEAGUE_PUSH_ENABLED,accountEnabled:MULTI_LEAGUE_ACCOUNT_ENABLED,onLeave:()=>refresh(null,true),onDeleted,rows:directory.rows,selected:directory.selected,founder:directory.founder,canCreate:directory.canCreate,pending,onSelect:switchLeague,onCreate:createLeague,onJoin:id=>refresh(id,true)};
 if(!directory.selected)return <Scope id={LEGACY_LEAGUE_ID} sessionKey={uid}><AccessScreen><h2>Henüz bir lig üyeliğin yok</h2><LeagueControls workspace={workspace}/><AuthPanel session={auth.session} showAdminTools={false} multiLeague onSignOut={signOut} onProfileChanged={id=>refresh(id,true)}/>{MULTI_LEAGUE_ACCOUNT_ENABLED&&<AccountActions session={auth.session} account={{}} multiLeague platformFounder={directory.founder} onComplete={onDeleted}/>}</AccessScreen></Scope>;
 return <Scope id={directory.selected} sessionKey={uid}><App workspace={workspace}/></Scope>;
}
