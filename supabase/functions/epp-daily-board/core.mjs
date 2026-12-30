export const NEWS_URL='https://www.trthaber.com/spor_articles.rss';
export const TFF_URL='https://www.tff.org/?pageID=198';
export const MAJOR_LEAGUES=[203,39,140,135,78,61];
export const UEFA_CUPS=new Set([2,3,848]);
export const TURKEY_CUP=206;
export const LIVE=new Set(['1H','HT','2H','ET','BT','P','LIVE']);
export const UPCOMING=new Set(['NS','TBD']);
const entities={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',ccedil:'ç',Ccedil:'Ç',ouml:'ö',Ouml:'Ö',uuml:'ü',Uuml:'Ü'};
export function plain(value=''){
  return String(value).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/<[^>]*>/g,' ').replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi,(_,s)=>{
    if(s[0]==='#'){const n=s[1].toLowerCase()==='x'?parseInt(s.slice(2),16):parseInt(s.slice(1),10);return n>0&&n<=0x10ffff?String.fromCodePoint(n):' ';}
    return entities[s]||' ';
  }).replace(/\s+/g,' ').trim();
}
const tag=(xml,name)=>xml.match(new RegExp('<'+name+'(?:\\s[^>]*)?>([\\s\\S]*?)<\\/'+name+'>','i'))?.[1]||'';
export function parseNews(xml){
  const items=[],seen=new Set();
  for(const m of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)){
    const title=plain(tag(m[1],'title')),url=plain(tag(m[1],'link')||tag(m[1],'guid'));
    let u;try{u=new URL(url);}catch{continue;}
    const key=title.toLocaleLowerCase('tr-TR').replace(/[^\p{L}\p{N} ]/gu,'').trim();
    if(!title||seen.has(key)||u.protocol!=='https:'||u.hostname!=='www.trthaber.com'||!u.pathname.startsWith('/haber/spor/'))continue;
    const date=Date.parse(plain(tag(m[1],'pubDate')));
    items.push({title:title.slice(0,240),url:u.href,published_at:Number.isFinite(date)?new Date(date).toISOString():null});
    seen.add(key);
    if(items.length>=5)break;
  }
  if(!items.length)throw Error('Empty RSS');
  return items;
}
export function decodeTff(bytes,contentType=''){
  const charset=contentType.match(/charset\s*=\s*["']?([\w-]+)/i)?.[1];
  const utf=new TextDecoder().decode(bytes);
  if(charset&&/1254|8859-9/i.test(charset))return new TextDecoder('windows-1254').decode(bytes);
  return utf.includes('\uFFFD')?new TextDecoder('windows-1254').decode(bytes):utf;
}
export function parseStandings(html){
  const items=[];
  for(const m of html.matchAll(/<a\b[^>]*id=["'][^"']*grvACetvel_ctl\d+_lnkTakim["'][^>]*>([\s\S]*?)<\/a>([\s\S]*?)<\/tr>/gi)){
    const name=plain(m[1]).match(/^(\d+)\s*\.\s*(.+)$/);
    if(!name)continue;
    const vals=[...m[2].matchAll(/<span\b[^>]*>([\s\S]*?)<\/span>/gi)].map(a=>plain(a[1]));
    if(vals.length!==8||vals.some(v=>!/^[-+]?\d+$/.test(v)))continue;
    const rank=Number(name[1]),n=vals.map(Number);
    items.push({rank,team:name[2],played:n[0],wins:n[1],draws:n[2],losses:n[3],gf:n[4],ga:n[5],gd:n[6],points:n[7]});
  }
  if(items.length<16||items.length>22||items.some((t,i)=>t.rank!==i+1||t.played!==t.wins+t.draws+t.losses||t.gf-t.ga!==t.gd))throw Error('Unrecognized TFF table');
  return items;
}
export function istanbulDay(now){return new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Istanbul',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);}
export function seasonFor(day){const [year,month]=day.split('-').map(Number);return month>=7?year:year-1;}
export const isNationalTurkey=(name)=>/^(turkey|türkiye|turkiye)$/i.test(String(name||'').trim());
// Match provider names across independently maintained standings and fixture feeds.
const aliasGroups=[
 ['amed sportif faaliyetler','amed sk','amedspor','amed'],
 ['istanbul basaksehir','istanbul basaksehir fk','basaksehir','istanbul bb'],
 ['caykur rizespor','rizespor'],['tumosan konyaspor','konyaspor'],
 ['arca corum','corum','corum fk'],['corendon alanyaspor','alanyaspor'],
 ['gaziantep futbol kulubu','gaziantep','gaziantep fk','gaziantep bb'],
 ['erzurumspor','bb erzurumspor'],['ikasi eyupspor','eyupspor'],
 ['bayern munchen','bayern munich','bayern'],['bayer 04 leverkusen','bayer leverkusen','leverkusen'],
 ['borussia monchengladbach','borussia m gladbach','monchengladbach','mgladbach'],
 ['borussia dortmund','dortmund'],['rasenballsport leipzig','rb leipzig','leipzig'],
 ['internazionale milano','internazionale','inter milan','inter'],
 ['ac milan','milan','milano'],['as roma','roma'],
 ['hellas verona','verona'],['atalanta bergamasca calcio','atalanta'],
 ['juventus turin','juventus'],['napoli','ssc napoli'],['como 1907','como'],
 ['manchester united','man united','man utd'],['manchester city','man city'],
 ['newcastle united','newcastle'],['leeds united','leeds'],['tottenham hotspur','tottenham','spurs'],
 ['wolverhampton wanderers','wolves','wolverhampton'],['nottingham forest','nottm forest'],
 ['brighton and hove albion','brighton hove albion','brighton'],['west ham united','west ham'],
 ['paris saint germain','psg','paris sg'],['olympique de marseille','marseille'],
 ['olympique lyonnais','lyon'],['as monaco','monaco'],['losc lille','lille'],
 ['stade rennais','rennes'],['rc lens','lens'],['ogc nice','nice'],
 ['atletico de madrid','atletico madrid'],['real sociedad de futbol','real sociedad'],
 ['athletic club','athletic bilbao'],['real betis balompie','real betis','betis'],
 ['villarreal','villareal'],['rc celta de vigo','celta vigo','celta'],
 ['deportivo alaves','alaves'],['rcd espanyol','espanyol'],
];
function basicName(name){
 return String(name||'').toLowerCase().normalize('NFKD').replace(/\p{M}/gu,'').replace(/ı/g,'i')
 .replace(/a\s*\.\s*s\s*\.?\s*$/,'').replace(/[^a-z0-9]+/g,' ')
 .trim().split(/\s+/).filter(t=>!['fc','cf','fk','sk','sc','ac','as','sv','vfb','vfl','ssc','rc','rcd','ogc','cd','sd','ud','afc','club','calcio'].includes(t)).join(' ');
}
const aliases=new Map(aliasGroups.flatMap(group=>group.map(n=>[basicName(n),basicName(group[0])])));
export function teamKey(name){const n=basicName(name);return aliases.get(n)||n;}
export function parseEuropeanStandings(data){
 const table=data?.standings?.find(s=>s.type==='TOTAL')?.table;
 if(!Array.isArray(table)||table.length<16||table.length>22)throw Error('Unexpected league table');
 const top=table.slice().sort((a,b)=>a.position-b.position).slice(0,5);
 if(top.some((r,i)=>r.position!==i+1||!r.team?.name))throw Error('Invalid league ranks');
 return [...new Set(top.flatMap(r=>[r.team.name,r.team.shortName].map(teamKey)).filter(Boolean))];
}
// Keep the actual full table alongside the existing top-five fixture-name cache.
export function parseEuropeanTable(data){
 const table=data?.standings?.find(s=>s.type==='TOTAL')?.table;
 if(!Array.isArray(table)||table.length<16||table.length>22)throw Error('Unexpected league table');
 const rows=table.slice().sort((a,b)=>a.position-b.position);
 const names=new Set();
 const nonnegative=v=>Number.isInteger(v)&&v>=0?v:null;
 return rows.map((r,i)=>{
  const team=String(r.team?.name||'').trim();
  const gf=nonnegative(r.goalsFor),ga=nonnegative(r.goalsAgainst);
  const gd=Number.isInteger(r.goalDifference)?r.goalDifference:gf!==null&&ga!==null?gf-ga:null;
  // Preserve provider positions (including ties), awarded match records and points deductions.
  // Only the displayed rank, team, played, difference and points are required.
  if(!Number.isInteger(r.position)||r.position<1||r.position>table.length||(i===0&&r.position!==1)
    ||!team||names.has(team)||nonnegative(r.playedGames)===null||gd===null||!Number.isInteger(r.points))throw Error('Invalid table row');
  names.add(team);
  return {rank:r.position,team:team.slice(0,120),played:r.playedGames,wins:nonnegative(r.won),draws:nonnegative(r.draw),losses:nonnegative(r.lost),gf,ga,gd,points:r.points};
 });
}
export function needsEuropeanRefresh(entry,cycle,season){
 return !entry||entry.cycle!==cycle||entry.season!==season||!Array.isArray(entry.items)||entry.items.length<16;
}
export function europeanTables(euro,cycle,season,ids=MAJOR_LEAGUES.filter(id=>id!==203)){
 return ids.map(league_id=>{
  const entry=euro[league_id];
  const items=entry?.season===season&&Array.isArray(entry.items)&&entry.items.length>=16?entry.items:[];
  const updated_at=items.length&&Number.isFinite(entry.at)?new Date(entry.at).toISOString():null;
  return {league_id,items,updated_at,status:items.length?(entry.cycle===cycle?'ready':'error'):'pending'};
 });
}
const matchesTeam=(team,values)=>values?.some(x=>typeof x==='number'?x===team.id:x===teamKey(team.name))||false;
export function selectMatches(raw,topByLeague,allTurkey,day,{unfilteredLeagues=[]}={}){
  const allTop=Object.values(topByLeague).flat();
  const unfiltered=new Set(unfilteredLeagues);
  const items=[];
  for(const x of raw){
    const f=x.fixture,l=x.league,h=x.teams?.home,a=x.teams?.away;
    if(!f?.id||!l?.id||!h?.id||!a?.id||!f?.date||!h.name||!a.name)continue;
    const pair=[h,a],top=topByLeague[l.id]||[];
    const national=[h.name,a.name].some(isNationalTurkey);
    const allowed=MAJOR_LEAGUES.includes(l.id)?unfiltered.has(l.id)||pair.some(team=>matchesTeam(team,top)):
      UEFA_CUPS.has(l.id)?(unfilteredLeagues.length>0||pair.some(team=>matchesTeam(team,allTop)||matchesTeam(team,allTurkey))):
      l.id===TURKEY_CUP?unfiltered.has(203)||pair.some(team=>matchesTeam(team,topByLeague[203])):national;
    if(!allowed)continue;
    items.push({id:f.id,league:String(l.name).slice(0,120),home:String(h.name).slice(0,120),away:String(a.name).slice(0,120),
      kickoff:f.date,day,home_score:Number.isInteger(x.goals?.home)?x.goals.home:null,away_score:Number.isInteger(x.goals?.away)?x.goals.away:null,
      status:String(f.status?.short||'NS'),minute:Number.isInteger(f.status?.elapsed)?f.status.elapsed:null,channel:null});
  }
  return items.sort((a,b)=>Date.parse(a.kickoff)-Date.parse(b.kickoff));
}
export function needsLivePoll(items,now){
  return items.some(m=>{
    const age=(now-Date.parse(m.kickoff))/60000;
    return (LIVE.has(m.status)&&age>=-5&&age<=240)||(UPCOMING.has(m.status)&&age>=-2&&age<=170);
  });
}
export function liveInterval(items,now,remaining){
  if(remaining<=0)return Infinity;
  if(remaining<=15)return 10;
  const windows=items.filter(m=>LIVE.has(m.status)||UPCOMING.has(m.status)).map(m=>[Math.max(now,Date.parse(m.kickoff)-120000),Date.parse(m.kickoff)+130*60000])
    .filter(([a,b])=>Number.isFinite(a)&&b>a).sort((a,b)=>a[0]-b[0]);
  let minutes=0,last=null;
  for(const [a,b] of windows){if(!last||a>last[1]){if(last)minutes+=(last[1]-last[0])/60000;last=[a,b];}else last[1]=Math.max(last[1],b);}
  if(last)minutes+=(last[1]-last[0])/60000;
  return Math.ceil(minutes/2)<=remaining?2:Math.ceil(minutes/5)<=remaining?5:10;
}
