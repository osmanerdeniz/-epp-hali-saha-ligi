import React from 'react';
import ReactDOM from 'react-dom/client';
import LeagueWorkspace,{MULTI_LEAGUE_ENABLED,MULTI_LEAGUE_PUSH_ENABLED} from './LeagueWorkspace';
import './style.css';
import './leagueWorkspace.css';
import './dailyBoard.css';
import {isolatedPreview} from './supabase';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <LeagueWorkspace/>
  </React.StrictMode>
);

if (import.meta.env.PROD && !isolatedPreview.enabled && (!MULTI_LEAGUE_ENABLED||MULTI_LEAGUE_PUSH_ENABLED) && 'serviceWorker' in navigator) {
  let registration, updating=false, lastCheck=0;
  async function refreshWorker(force=false) {
    if(updating||navigator.onLine===false||document.hidden||(!force&&Date.now()-lastCheck<60000))return;
    updating=true;lastCheck=Date.now();
    try{
      if(!registration)registration=await navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'});
      else await registration.update();
    }catch(error){console.warn('Service worker update:',error);}
    finally{updating=false;}
  }
  const start=()=>void refreshWorker(true);
  if(document.readyState==='complete')start();
  else window.addEventListener('load',start,{once:true});
  window.addEventListener('online',start);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refreshWorker();});
}
