import React,{createContext,useContext,useEffect,useCallback,useState} from 'react';
import {supabase} from './supabase';
export const BRAND_LEAGUE_ID='58864905-5ba1-4a6c-83fb-5204b7879718';
export const DEFAULT_BRAND=Object.freeze({league_id:BRAND_LEAGUE_ID,app_name:'EPP Halı Saha Ligi',league_name:'EPP Halı Saha Ligi',short_name:'EPP Lig',slogan:'Birlikte mücadele, birlikte rekabet!',notification_title:'EPP',primary_color:'#19794e',base_color:'#10291f',logo_version:null,revision:1});
const defaults={...DEFAULT_BRAND,logoUrl:'/epp-logo.svg',icon180:'/epp-icon-180.png',mark:'EPP'};
const BrandContext=createContext({brand:defaults,ready:false,error:'',refresh:async()=>{},apply:()=>{}});
function enrich(row){
 const data={...DEFAULT_BRAND,...row};
 const path=data.league_id+'/'+data.logo_version+'/';
 const url=name=>supabase.storage.from('epp-brand-assets').getPublicUrl(path+name).data.publicUrl;
 return {...data,mark:data.short_name==='EPP Lig'?'EPP':data.short_name,logoUrl:data.logo_version&&supabase?url('logo-512.png'):'/epp-logo.svg',icon180:data.logo_version&&supabase?url('icon-180.png'):'/epp-icon-180.png'};
}
function readable(hex){
 const a=hex.slice(1).match(/../g).map(s=>parseInt(s,16)/255).map(v=>v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4));
 return .2126*a[0]+.7152*a[1]+.0722*a[2]>.179?'#101810':'#ffffff';
}
export function BrandProvider({children}){
 const [brand,setBrand]=useState(()=>{try{const row=JSON.parse(localStorage.getItem('epp-public-brand-v1')||'null');return row&&row.league_id===BRAND_LEAGUE_ID?enrich(row):defaults;}catch{return defaults;}}),[ready,setReady]=useState(false),[error,setError]=useState('');
 const apply=useCallback(row=>{setBrand(enrich(row));setReady(true);setError('');try{localStorage.setItem('epp-public-brand-v1',JSON.stringify(row));}catch{}},[]);
 const refresh=useCallback(async()=>{
  if(!supabase){setError('Marka servisi hazır değil.');return;}
  try{const r=await supabase.from('epp_brand_settings').select('*').eq('league_id',BRAND_LEAGUE_ID).single();if(r.error)throw r.error;apply(r.data);}
  catch(e){setError('Marka ayarları alınamadı. '+(e.message||''));}
 },[apply]);
 useEffect(()=>{void refresh();const onFocus=()=>{if(document.visibilityState==='visible')void refresh();};window.addEventListener('focus',onFocus);document.addEventListener('visibilitychange',onFocus);return()=>{window.removeEventListener('focus',onFocus);document.removeEventListener('visibilitychange',onFocus)}},[refresh]);
 useEffect(()=>{
  document.title=brand.app_name;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content',brand.base_color);
  document.querySelector('meta[name="apple-mobile-web-app-title"]')?.setAttribute('content',brand.short_name);
  const icon=document.querySelector('link[rel="icon"]');if(icon){icon.href=brand.logoUrl;icon.type=brand.logo_version?'image/png':'image/svg+xml';}
  document.querySelector('link[rel="apple-touch-icon"]')?.setAttribute('href',brand.icon180);
  const root=document.documentElement;root.style.setProperty('--club-primary',brand.primary_color);root.style.setProperty('--club-base',brand.base_color);root.style.setProperty('--club-primary-text',readable(brand.primary_color));root.style.setProperty('--club-base-text',readable(brand.base_color));
  root.dataset.clubTheme=brand.primary_color!==DEFAULT_BRAND.primary_color||brand.base_color!==DEFAULT_BRAND.base_color?'custom':'default';
 },[brand]);
 return <BrandContext.Provider value={{brand,ready,error,refresh,apply}}>{children}</BrandContext.Provider>
}
export const useBrand=()=>useContext(BrandContext);
