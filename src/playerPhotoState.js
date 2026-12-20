import {useEffect,useState} from 'react';
import {supabase} from './supabase';
const EVENT='epp-player-photo-changed';
const BUCKET='epp-player-photos';

// Keep the private bucket and existing object path; bypass browser/CDN copies of replaced files.
export function downloadPlayerPhoto(playerId){
 return supabase.storage.from(BUCKET).download(playerId+'.jpg',{cacheNonce:String(Date.now())},{cache:'no-store'});
}
export function publishPlayerPhoto(playerId,userId,blob){
 window.dispatchEvent(new CustomEvent(EVENT,{detail:{playerId,userId,blob}}));
}
export function usePlayerPhoto(playerId,userId,enabled=true){
 const [photo,setPhoto]=useState(null);
 useEffect(()=>{
  let alive=true,objectUrl='',generation=0;
  const render=blob=>{
   if(!alive)return;
   const nextUrl=blob?URL.createObjectURL(blob):'';
   if(objectUrl)URL.revokeObjectURL(objectUrl);
   objectUrl=nextUrl;
   setPhoto({playerId,userId,url:nextUrl});
  };
  setPhoto(null);
  if(!enabled||!playerId||!userId||!supabase)return;
  const changed=event=>{
   const detail=event.detail;
   if(detail?.playerId!==playerId||detail?.userId!==userId)return;
   generation++;
   render(detail.blob);
  };
  window.addEventListener(EVENT,changed);
  const initialGeneration=generation;
  downloadPlayerPhoto(playerId).then(({data,error})=>{
   if(alive&&generation===initialGeneration&&!error&&data)render(data);
  }).catch(()=>{});
  return()=>{
   alive=false;
   window.removeEventListener(EVENT,changed);
   if(objectUrl)URL.revokeObjectURL(objectUrl);
  };
 },[playerId,userId,enabled]);
 return enabled&&photo?.playerId===playerId&&photo?.userId===userId?photo.url:'';
}
