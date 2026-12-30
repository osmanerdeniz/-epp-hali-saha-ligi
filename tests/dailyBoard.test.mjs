import test from 'node:test';
import assert from 'node:assert/strict';
import {circularPage,hasLiveMatch,isFreshMatch,approvedNewsUrl} from '../src/dailyBoard.mjs';
test('page swipe wraps both ways and preserves member/admin tabs',()=>{
  const tabs=['Ana Sayfa','Oyuncu Profil Kartı','Giriş'];
  assert.equal(circularPage(tabs,'Giriş',1),'Ana Sayfa');
  assert.equal(circularPage(tabs,'Ana Sayfa',-1),'Giriş');
  assert.equal(circularPage(tabs,'Ana Sayfa',1),'Oyuncu Profil Kartı');
  assert.equal(circularPage([...tabs.slice(0,2),'Yönetim Paneli','Giriş'],'Yönetim Paneli',1),'Giriş');
  assert.equal(circularPage(tabs,'Bildirimler',1),null);
});
test('blink only while a verified live cache is fresh',()=>{
  const now=Date.parse('2026-12-30T17:00:00Z');
  let row={updated_at:new Date(now).toISOString(),status:'ready',payload:{items:[{status:'1H'}]}};
  assert.equal(hasLiveMatch(row,now),true);
  assert.equal(hasLiveMatch(row,now+17*60*1000),false);
  assert.equal(hasLiveMatch({...row,status:'error'},now),false);
  assert.equal(hasLiveMatch({...row,payload:{items:[{status:'FT'}]}},now),false);
  assert.equal(isFreshMatch(null,now),false);
});
test('news links restricted to approved news domain',()=>{
  assert.ok(approvedNewsUrl('https://www.trthaber.com/haber/spor/example.html'));
  assert.equal(approvedNewsUrl('javascript:alert(1)'),null);
  assert.equal(approvedNewsUrl('https://malicious.example/haber/spor/example.html'),null);
});

test('six standings panels follow the same domestic league order, retaining each source independently',async()=>{
 const {standingsPanels,standingsPageIndex}=await import('../src/dailyBoard.mjs');
 const {MAJOR_LEAGUES}=await import('../supabase/functions/epp-daily-board/core.mjs');
 const tr={status:'ready',updated_at:'2026-12-30T19:30:00Z',payload:{items:[{rank:1,team:'TR'}]}};
 const eu={payload:{tables:[{league_id:39,items:[{rank:1,team:'UK'}],updated_at:'2026-12-30T20:00:00Z',status:'error'},{league_id:61,items:[{rank:1,team:'FR'}],status:'ready'}]}};
 const panels=standingsPanels(tr,eu);assert.deepEqual(panels.map(p=>p.id),MAJOR_LEAGUES);
 assert.equal(panels[0].items[0].team,'TR');assert.equal(panels[1].items[0].team,'UK');assert.equal(panels[1].status,'error');assert.equal(panels[2].items.length,0);assert.equal(panels[5].items[0].team,'FR');
 assert.equal(standingsPageIndex(320,320,6),1);assert.equal(standingsPageIndex(1580,320,6),5);assert.equal(standingsPageIndex(-10,320,6),0);assert.equal(standingsPageIndex(3000,320,6),5);
});
