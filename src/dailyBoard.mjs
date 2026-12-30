export function circularPage(tabs,current,direction) {
  const index=tabs.indexOf(current);
  if(index<0||!tabs.length||![-1,1].includes(direction))return null;
  return tabs[(index+direction+tabs.length)%tabs.length];
}
export const liveStatuses=new Set(['1H','HT','2H','ET','BT','P','LIVE']);
export const isLiveMatch=m=>liveStatuses.has(m?.status);
export const isFreshMatch=(row,now=Date.now())=>Boolean(row?.updated_at&&row?.status==='ready'&&now-Date.parse(row.updated_at)<16*60*1000);
export const hasLiveMatch=(row,now=Date.now())=>isFreshMatch(row,now)&&Array.isArray(row.payload?.items)&&row.payload.items.some(isLiveMatch);
export function formatBoardTime(value,options={}) {
  if(!value||!Number.isFinite(Date.parse(value)))return '—';
  return new Intl.DateTimeFormat('tr-TR',{timeZone:'Europe/Istanbul',hour:'2-digit',minute:'2-digit',...options}).format(new Date(value));
}
export const officialNewsUrl='https://www.trthaber.com/spor_haberleri.html';
export const officialTableUrl='https://www.tff.org/?pageID=198';
export function approvedNewsUrl(value){
  try {const u=new URL(value);return u.protocol==='https:'&&u.hostname==='www.trthaber.com'&&u.pathname.startsWith('/haber/spor/')?u.href:null;}catch{return null;}
}

export const standingsLeagues=[
 {id:203,name:'Süper Lig'},{id:39,name:'Premier League'},{id:140,name:'La Liga'},
 {id:135,name:'Serie A'},{id:78,name:'Bundesliga'},{id:61,name:'Ligue 1'}
];
export const europeanTableUrl='https://www.football-data.org/';
export function standingsPanels(tff,europe){
 const byId=new Map((Array.isArray(europe?.payload?.tables)?europe.payload.tables:[]).map(t=>[Number(t.league_id),t]));
 return standingsLeagues.map(league=>{
  const source=league.id===203?tff:byId.get(league.id);
  const raw=league.id===203?source?.payload?.items:source?.items;
  return {...league,items:Array.isArray(raw)?raw:[],updated_at:source?.updated_at||null,status:source?.status||'pending'};
 });
}
export function standingsPageIndex(scrollLeft,pageWidth,length){
 return pageWidth>0&&length>0?Math.max(0,Math.min(length-1,Math.round(scrollLeft/pageWidth))):0;
}
