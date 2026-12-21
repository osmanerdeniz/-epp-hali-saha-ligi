// One mutually exclusive home hero state; awaiting data is not "not ready".
export function selectMatchdayDisplay({next,last,roster,poll,now=Date.now()}){
 if(!next)return last?'result':'empty';
 if(!roster||roster.error||roster.id!==next.id||roster.pollId!==(poll?.id||null))return 'pending';
 const a=(roster.members||[]).filter(m=>m.team==='A'),b=(roster.members||[]).filter(m=>m.team==='B');
 const ids=new Set([...a,...b].map(m=>m.player_id));
 const accepted=roster.third||[];
 const fullTeams=a.length>=7&&b.length>=7&&a.length===b.length;
 const validPoll=!poll||(['open','closed'].includes(poll.status)&&Date.parse(poll.opens_at)<=now&&accepted.length===ids.size&&accepted.every(r=>ids.has(r.player_id)));
 if(fullTeams&&validPoll)return 'promo';
 return last?'result':'upcoming';
}
