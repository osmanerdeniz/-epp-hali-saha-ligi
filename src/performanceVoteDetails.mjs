import {skillCategories} from './skillCategories.js';
const scoredCategories=skillCategories.filter(c=>c.key!=='saves');
const numeric=v=>v!=null&&v!==''&&Number.isFinite(Number(v));
export function performanceVoteScore(vote){
 const scores=scoredCategories.map(c=>vote[c.key]);
 return scores.every(numeric)?Number((scores.reduce((sum,v)=>sum+Number(v),0)/scores.length).toFixed(2)):numeric(vote.rating)?Number(vote.rating):null;
}
export function averageScore(votes,getScore){
 const values=votes.map(getScore).filter(numeric).map(Number);
 return values.length?values.reduce((sum,v)=>sum+v,0)/values.length:null;
}
