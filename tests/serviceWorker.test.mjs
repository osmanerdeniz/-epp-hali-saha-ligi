import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../public/sw.js',import.meta.url),'utf8');
function worker(network,{fastTimeout=false}={}){
  const handlers=new Map(), calls=[];
  vm.runInNewContext(source,{
    self:{location:{origin:'https://epp.test'},addEventListener:(name,callback)=>handlers.set(name,callback)},
    URL,Response,AbortController,clearTimeout,
    setTimeout:(cb,ms)=>setTimeout(cb,ms===500||fastTimeout?1:ms),
    fetch:(request,options)=>{calls.push({request,options});return network(request,options,calls.length);}
  });
  function dispatch(overrides={}){
    let response;
    handlers.get('fetch')({request:{mode:'navigate',method:'GET',url:'https://epp.test/?section=matches',...overrides},respondWith:value=>{response=value;}});
    return response;
  }
  return {dispatch,calls,handlers};
}

test('successful navigation uses one network request',async()=>{
  const live=new Response('EPP');
  const w=worker(async()=>live);
  assert.equal(await w.dispatch(),live);
  assert.equal(w.calls.length,1);
});
test('first network failure retries and recovers',async()=>{
  const w=worker(async(req,opts,n)=>{if(n===1)throw new TypeError('network');return new Response('EPP');});
  assert.equal(await (await w.dispatch()).text(),'EPP');
  assert.equal(w.calls.length,2);
  assert.equal(w.calls[1].options.cache,'reload');
  assert.match(w.calls[1].request.url,/section=matches/);
});
test('temporary gateway error retries rather than showing a dead end',async()=>{
  const w=worker(async(req,opts,n)=>n===1?new Response('',{status:503}):new Response('EPP'));
  assert.equal(await (await w.dispatch()).text(),'EPP');
  assert.equal(w.calls.length,2);
});
test('unreachable network yields a recoverable uncached screen',async()=>{
  const w=worker(async()=>{throw new TypeError('network');});
  const result=await w.dispatch();
  assert.equal(result.status,503);
  assert.equal(result.headers.get('Cache-Control'),'no-store');
  const html=await result.text();
  assert.match(html,/Tekrar dene/);
  assert.match(html,/addEventListener\('online',retry/);
  assert.match(html,/sessionStorage\.setItem/);
  assert.equal(w.calls.length,2);
});
test('stalled requests time out and retry',async()=>{
  const w=worker(async(req,{signal},n)=>{
    if(n===2)return new Response('EPP');
    await new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(new Error('timeout')),{once:true}));
  },{fastTimeout:true});
  assert.equal(await (await w.dispatch()).text(),'EPP');
  assert.equal(w.calls.length,2);
});
test('permanent HTTP errors are returned without repeated requests',async()=>{
  const w=worker(async()=>new Response('not found',{status:404}));
  assert.equal((await w.dispatch()).status,404);
  assert.equal(w.calls.length,1);
});
test('non-navigation, cross-origin and POST requests are left alone; push listeners remain registered',()=>{
  const w=worker(async()=>{throw new Error('must not intercept');});
  assert.equal(w.dispatch({mode:'cors'}),undefined);
  assert.equal(w.dispatch({url:'https://other.test/'}),undefined);
  assert.equal(w.dispatch({method:'POST'}),undefined);
  assert.equal(w.calls.length,0);
  assert.ok(w.handlers.has('push'));
  assert.ok(w.handlers.has('notificationclick'));
});
