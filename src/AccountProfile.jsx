import React,{useEffect,useState} from 'react';
import {supabase,clearViewSnapshots} from './supabase';
import PlayerPhoto from './PlayerPhoto';
import PreferredPosition from './PreferredPosition';

export default function AccountProfile({player,session}){
 const userId=session?.user?.id;
 const allowed=Boolean(userId&&player?.auth_user_id===userId&&player.is_active&&!player.is_guest);
 const [preferences,setPreferences]=useState({position:'',foot:''});
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState('');
 const [retry,setRetry]=useState(0);
 useEffect(()=>{
  let live=true;
  setLoading(true);setError('');setPreferences({position:'',foot:''});
  if(!allowed)return;
  Promise.all([
   supabase.from('player_preferred_positions').select('position').eq('player_id',player.id).maybeSingle(),
   supabase.from('player_preferred_feet').select('foot').eq('player_id',player.id).maybeSingle()
  ]).then(([position,foot])=>{
   if(!live)return;
   if(position.error)throw position.error;
   if(foot.error)throw foot.error;
   setPreferences({position:position.data?.position||'',foot:foot.data?.foot||''});
  }).catch(err=>{if(live)setError(err.message||'Profil tercihleri yüklenemedi.');})
   .finally(()=>{if(live)setLoading(false);});
  return()=>{live=false;};
 },[player?.id,userId,allowed,retry]);
 if(!allowed)return null;
 function saved(kind,value){
  clearViewSnapshots();
  setPreferences(previous=>({...previous,[kind]:value}));
 }
 return <section className="panel epp-account-profile">
  <h2>Profilim</h2>
  <div className="epp-account-photo-copy"><strong>{player.first_name} {player.last_name}</strong></div>
  <div className="epp-account-photo"><PlayerPhoto player={player} session={session} isAdmin={false}/></div>
  <p className="muted epp-account-photo-note">Fotoğrafın oyuncu kartına, maçın oyuncusu ve sıralamalara otomatik yansır.</p>
  {loading&&<p className="muted" role="status">Profil tercihleri yükleniyor…</p>}
  {error&&<div role="alert"><p>{error}</p><button type="button" onClick={()=>setRetry(v=>v+1)}>Tekrar dene</button></div>}
  <div className="epp-account-preference-grid">
   <PreferredPosition playerId={player.id} value={preferences.position} disabled={loading||Boolean(error)} onSaved={value=>saved('position',value)}/>
   <PreferredPosition kind="foot" playerId={player.id} value={preferences.foot} disabled={loading||Boolean(error)} onSaved={value=>saved('foot',value)}/>
  </div>
 </section>;
}
