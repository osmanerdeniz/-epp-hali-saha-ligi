import test from 'node:test';
import assert from 'node:assert/strict';
import {parseNews,parseStandings,selectMatches,needsLivePoll,liveInterval,istanbulDay,seasonFor} from '../supabase/functions/epp-daily-board/core.mjs';
test('RSS uses only links and headlines, deduplicates',()=>{
 const item='<item><title>Örnek &amp; Haber</title><link>https://www.trthaber.com/haber/spor/test.html</link><description>article not collected</description></item>';
 const other='<item><title>Bad</title><link>https://example.com/haber/spor/test.html</link></item>';
 const rows=parseNews('<rss>'+item+item+other+'</rss>');assert.equal(rows.length,1);assert.equal(rows[0].title,'Örnek & Haber');assert.equal('description' in rows[0],false);
});
test('TFF table validates rank and football arithmetic',()=>{
 const rows=Array.from({length:18},(_,i)=>'<tr><td><a id="ctl00_MPane_grvACetvel_ctl'+(i+1)+'_lnkTakim">'+(i+1)+'. Örnek '+(i+1)+'</a></td>'+[12,7,3,2,20,12,8,24].map(n=>'<td><span>'+n+'</span></td>').join('')+'</tr>').join('');
 const table=parseStandings(rows);assert.equal(table.length,18);assert.equal(table[0].gd,8);assert.throws(()=>parseStandings(rows.replace('>8<','>9<')));
});
test('select one of current top five or Turkish UEFA team, no invented channels',()=>{
 const mk=(id,l,h,a)=>({fixture:{id,date:'2026-12-30T18:00:00+03:00',status:{short:'1H',elapsed:30}},league:{id:l,name:'Lig'},teams:{home:{id:h,name:'A'},away:{id:a,name:'B'}},goals:{home:1,away:0}});
 const rows=selectMatches([mk(1,203,10,20),mk(2,203,12,13),mk(3,2,99,50)],{203:[10,11,14,15,16]},[50],'2026-12-30');
 assert.deepEqual(rows.map(r=>r.id),[1,3]);assert.equal(rows[0].channel,null);
});
test('poll only during selected fixture windows and adapt to quota',()=>{
 const now=Date.parse('2026-12-30T15:00:00Z');
 const match={kickoff:new Date(now-10*60000).toISOString(),status:'1H'};
 assert.equal(needsLivePoll([match],now),true);assert.equal(needsLivePoll([{...match,status:'FT'}],now),false);assert.equal(liveInterval([match],now,90),2);assert.equal(liveInterval([match],now,10),10);assert.equal(liveInterval([match],now,0),Infinity);
 assert.equal(istanbulDay(new Date('2026-12-29T22:00:00Z')),'2026-12-30');assert.equal(seasonFor('2027-01-01'),2026);
});
test('Turkish sponsor names and European aliases match independent feeds',async()=>{
 const {teamKey,parseEuropeanStandings}=await import('../supabase/functions/epp-daily-board/core.mjs');
 assert.equal(teamKey('GALATASARAY A.Ş.'),teamKey('Galatasaray'));
 assert.equal(teamKey('AMED SPORTİF FAALİYETLER'),teamKey('Amed SK'));
 assert.equal(teamKey('İSTANBUL BAŞAKŞEHİR FK'),teamKey('Istanbul Basaksehir'));
 assert.equal(teamKey('Bayern München'),teamKey('Bayern Munich'));
 assert.equal(teamKey('FC Internazionale Milano'),teamKey('Inter'));
 assert.equal(teamKey('Como 1907'),teamKey('Como'));
 assert.equal(teamKey('Leeds United FC'),teamKey('Leeds'));
 const standings={standings:[{type:'TOTAL',table:Array.from({length:20},(_,i)=>({position:i+1,team:{name:'Team '+i,shortName:'T '+i}}))}]};
 assert.equal(parseEuropeanStandings(standings).length,10);
 assert.throws(()=>parseEuropeanStandings({standings:[]}));
 const mk=(id,l,h,a)=>({fixture:{id,date:'2026-12-30T18:00:00+03:00',status:{short:'NS'}},league:{id:l,name:'Lig'},teams:{home:{id:1000+id,name:h},away:{id:2000+id,name:a}},goals:{}});
 const matches=[mk(1,203,'Galatasaray','Other'),mk(2,203,'Other','Other2'),mk(3,39,'Other','Other2'),mk(4,140,'Other','Other2'),mk(5,2,'Other','Other2'),mk(6,71,'Other','Other2')];
 assert.deepEqual(selectMatches(matches,{203:[teamKey('GALATASARAY A.Ş.')],140:['real madrid']},[],'2026-12-30',{unfilteredLeagues:[39]}).map(m=>m.id),[1,3,5]);
 assert.deepEqual(selectMatches(matches,{203:[teamKey('GALATASARAY A.Ş.')],39:['arsenal'],140:['real madrid']},[],'2026-12-30').map(m=>m.id),[1]);
});

test('European full table validates all rows and retains top-five fixture aliases',async()=>{
 const {parseEuropeanTable,parseEuropeanStandings,europeanTables,needsEuropeanRefresh,MAJOR_LEAGUES}=await import('../supabase/functions/epp-daily-board/core.mjs');
 const rows=Array.from({length:20},(_,i)=>({position:i+1,team:{name:'Team '+(i+1),shortName:'T '+(i+1)},playedGames:12,won:7,draw:3,lost:2,goalsFor:20,goalsAgainst:12,goalDifference:8,points:24}));
 const data={standings:[{type:'TOTAL',table:rows}]};
 const full=parseEuropeanTable(data);assert.equal(full.length,20);assert.deepEqual(full[19],{rank:20,team:'Team 20',played:12,wins:7,draws:3,losses:2,gf:20,ga:12,gd:8,points:24});
 assert.equal(parseEuropeanStandings(data).length,10);
 assert.throws(()=>parseEuropeanTable({standings:[{type:'TOTAL',table:rows.map((r,i)=>i===19?{...r,playedGames:'bad'}:r)}]}));
 const adjusted=parseEuropeanTable({standings:[{type:'TOTAL',table:rows.map((r,i)=>i===19?{...r,position:19,won:null,points:20}:r)}]});assert.equal(adjusted[19].rank,19);assert.equal(adjusted[19].wins,null);assert.equal(adjusted[19].points,20);
 const euro={39:{teams:parseEuropeanStandings(data),cycle:'2026-12-30',season:2026,at:Date.parse('2026-12-30T20:00:00Z'),items:full},140:{teams:['a','b','c','d','e'],cycle:'2026-12-30',season:2026}};
 assert.equal(needsEuropeanRefresh(euro[39],'2026-12-30',2026),false);
 assert.equal(needsEuropeanRefresh(euro[140],'2026-12-30',2026),true);
 const published=europeanTables(euro,'2026-12-31',2026);
 assert.deepEqual(published.map(t=>t.league_id),MAJOR_LEAGUES.slice(1));assert.equal(published[0].items.length,20);assert.equal(published[0].status,'error');assert.equal(published[1].status,'pending');
 assert.equal(europeanTables(euro,'2027-08-01',2027)[0].items.length,0);
});
