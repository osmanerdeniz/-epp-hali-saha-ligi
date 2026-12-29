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
