import React,{useState} from 'react';
import {NotificationAdmin} from './Notifications';
import NotificationMatrix from './NotificationMatrix';

export default function NotificationManagement({session,leagueId}){
 const [view,setView]=useState('delivery');
 return <>
  <div className="epp-activity-view-tabs" aria-label="Bildirim yönetimi görünümü">
   <button type="button" className={view==='delivery'?'primary':''} aria-pressed={view==='delivery'} onClick={()=>setView('delivery')}>Duyuru ve Gönderim</button>
   <button type="button" className={view==='matrix'?'primary':''} aria-pressed={view==='matrix'} onClick={()=>setView('matrix')}>Bildirim Matrisi</button>
  </div>
  {view==='delivery'?<NotificationAdmin session={session} leagueId={leagueId}/>:<NotificationMatrix leagueId={leagueId}/>}
 </>;
}
