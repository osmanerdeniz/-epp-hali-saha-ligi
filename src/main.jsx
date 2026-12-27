import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import {BrandProvider} from './Brand';
import {LeagueScopeProvider,LEGACY_LEAGUE_ID} from './LeagueScope';
import './style.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <LeagueScopeProvider leagueId={LEGACY_LEAGUE_ID}><BrandProvider><App /></BrandProvider></LeagueScopeProvider>
  </React.StrictMode>
);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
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
