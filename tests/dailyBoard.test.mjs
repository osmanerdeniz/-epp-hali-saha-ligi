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
