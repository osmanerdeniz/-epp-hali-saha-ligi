export function elapsedUsage(timestamp,now=Date.now()){
 if(!timestamp)return null;
 const time=Date.parse(timestamp);
 if(!Number.isFinite(time)||!Number.isFinite(now))return null;
 const minutes=Math.max(0,Math.floor((now-time)/60000));
 if(minutes===0)return '<1dk';
 const days=Math.floor(minutes/1440),hours=Math.floor(minutes/60)%24,mins=minutes%60;
 if(days)return days+'g'+(hours?hours+'sa':'');
 if(hours)return hours+'sa'+(mins?mins+'dk':'');
 return mins+'dk';
}
