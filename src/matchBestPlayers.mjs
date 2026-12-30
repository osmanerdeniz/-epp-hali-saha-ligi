import {rowSizes, formationRowRole} from './formationRules.mjs';

export const minimumBestEvaluations=2;
export const canPublishMatchBest=mvp=>mvp?.visible===true&&mvp.closed===true;

export const bestCategories=[
 {role:'FV',label:'En iyi hücum'},
 {role:'OS',label:'En iyi orta saha'},
 {role:'DF',label:'En iyi defans'}
];

// The saved completed-match lineup, not the player's season preference, identifies
// their actual position. Compare the existing match evaluation average within it.
export function selectMatchBestPlayers({members=[],formation,people=[],scores=new Map()}={}){
 const categories=bestCategories.map(category=>({...category,winners:[]}));
 const roster=Object.fromEntries(['A','B'].map(team=>[team,members.filter(m=>m.team===team&&m.attendance_status==='attended').map(m=>m.player_id)]));
 const roles=new Map();
 for(const team of ['A','B']){
  const suffix=team.toLowerCase(), ids=roster[team], saved=formation?.['team_'+suffix];
  if(!ids.length||!Array.isArray(saved)||saved.length!==ids.length||new Set(saved).size!==ids.length||!saved.every(id=>ids.includes(id)))
   return {status:'formation_missing',categories};
  const sizes=rowSizes(ids.length,formation?.['formation_'+suffix]);
  let offset=0;
  sizes.forEach((size,index)=>{
   const role=formationRowRole(index,sizes.length);
   for(const id of saved.slice(offset,offset+size))roles.set(id,{role,team});
   offset+=size;
  });
 }
 const validPlayers=new Map(people.filter(p=>p.is_guest===false).map(p=>[p.id,p]));
 for(const category of categories){
  const candidates=[];
  for(const [id,position] of roles){
   if(position.role!==category.role||!validPlayers.has(id))continue;
   const rating=scores.get(id),score=rating?.score,count=rating?.count;
   if(!Number.isFinite(score)||score<10||score>100||!Number.isInteger(count)||(count<minimumBestEvaluations&&!(count===1&&rating.trustedSingle===true)))continue;
   const person=validPlayers.get(id);
   candidates.push({player_id:id,team:position.team,name:[person.first_name,person.last_name].filter(Boolean).join(' ')||'Oyuncu',score,count});
  }
  const max=Math.max(...candidates.map(p=>p.score));
  category.winners=candidates.filter(p=>p.score===max).sort((a,b)=>a.name.localeCompare(b.name,'tr')||a.player_id.localeCompare(b.player_id));
 }
 return {status:'ready',categories};
}
export const formatBestScore=score=>(score/10).toLocaleString('tr-TR',{minimumFractionDigits:1,maximumFractionDigits:1});
