import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../public/sw.js',import.meta.url),'utf8');
function worker({windows=[]}={}){
  const handlers=new Map(), notifications=[], opened=[];
  let claimed=0, skipped=0;
  vm.runInNewContext(source,{
    self:{
      location:{origin:'https://epp.test'},
      addEventListener:(name,callback)=>handlers.set(name,callback),
      skipWaiting:()=>{skipped++;return Promise.resolve();},
      clients:{
        claim:()=>{claimed++;return Promise.resolve();},
        matchAll:async()=>windows,
        openWindow:async url=>{opened.push(url);}
      },
      registration:{showNotification:async(title,options)=>notifications.push({title,options})}
    },
    URL
  });
  async function dispatch(name,event={}){
    let pending;
    handlers.get(name)({...event,waitUntil:value=>{pending=value;}});
    await pending;
  }
  return {handlers,dispatch,notifications,opened,counts:()=>({claimed,skipped})};
}

test('all requests use native browser networking; no fetch listener or cached fallback',()=>{
  const w=worker();
  assert.equal(w.handlers.has('fetch'),false);
  assert.doesNotMatch(source,/respondWith|caches\.|AbortController|RECOVERY_HTML/);
});
test('new worker skips waiting and claims existing clients without unregistering',async()=>{
  const w=worker();
  await w.dispatch('install');
  await w.dispatch('activate');
  assert.deepEqual(w.counts(),{claimed:1,skipped:1});
  assert.doesNotMatch(source,/unregister\(/);
});
test('push shows notification and preserves allowed deep link',async()=>{
  const w=worker();
  await w.dispatch('push',{data:{json:()=>({title:'EPP',body:'Yeni maç',url:'/?section=matches',tag:'match'})}});
  assert.equal(w.notifications.length,1);
  const {title,options}=w.notifications[0];
  assert.equal(title,'EPP');
  assert.equal(options.body,'Yeni maç');
  assert.equal(options.tag,'match');
  assert.equal(options.data.url,'/?section=matches');
});
test('invalid push payload uses safe defaults',async()=>{
  const w=worker();
  await w.dispatch('push',{data:{json:()=>{throw new Error('bad JSON');}}});
  assert.equal(w.notifications[0].title,'EPP Halı Saha Ligi');
  assert.equal(w.notifications[0].options.data.url,'/?section=participation');
});
test('untrusted notification link and icon are rejected',async()=>{
  const w=worker();
  await w.dispatch('push',{data:{json:()=>({url:'https://other.test/?section=matches',icon:'https://other.test/icon.png'})}});
  assert.equal(w.notifications[0].options.data.url,'/?section=participation');
  assert.equal(w.notifications[0].options.icon,'/epp-icon-192.png');
});
test('notification opens correct section when no app window exists',async()=>{
  const w=worker();
  await w.dispatch('notificationclick',{notification:{close:()=>{},data:{url:'/?section=ratings'}}});
  assert.deepEqual(w.opened,['https://epp.test/?section=ratings']);
});
test('notification reuses and focuses existing app window',async()=>{
  const visited=[];let focused=0,closed=0;
  const w=worker({windows:[{url:'https://epp.test/',navigate:async url=>{visited.push(url);return {focus:async()=>{focused++;}};}}]});
  await w.dispatch('notificationclick',{notification:{close:()=>{closed++;},data:{url:'/?section=matches'}}});
  assert.deepEqual(visited,['https://epp.test/?section=matches']);
  assert.equal(focused,1);
  assert.equal(closed,1);
  assert.equal(w.opened.length,0);
});
test('failed in-app navigation falls back to opening the correct section',async()=>{
  const w=worker({windows:[{url:'https://epp.test/',navigate:async()=>{throw new Error('unavailable');}}]});
  await w.dispatch('notificationclick',{notification:{close:()=>{},data:{url:'/?section=notifications'}}});
  assert.deepEqual(w.opened,['https://epp.test/?section=notifications']);
});

test('league-specific push link preserves valid league and route; malformed league is rejected',async()=>{
 const w=worker(),league='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 await w.dispatch('push',{data:{json:()=>({title:'Alpha',url:'/?league='+league+'&section=matches',icon:'/league-default.png'})}});
 assert.equal(w.notifications[0].options.data.url,'/?league='+league+'&section=matches');
 await w.dispatch('push',{data:{json:()=>({url:'/?league=invalid&section=matches'})}});
 assert.equal(w.notifications[1].options.data.url,'/?section=participation');
 await w.dispatch('notificationclick',{notification:{close:()=>{},data:{url:'/?league='+league+'&section=ratings'}}});
 assert.deepEqual(w.opened,['https://epp.test/?league='+league+'&section=ratings']);
});
