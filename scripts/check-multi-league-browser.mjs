import {chromium} from 'playwright-core';
import chromiumBin from '@sparticuz/chromium';
import assert from 'node:assert/strict';
const b=await chromium.launch({executablePath:await chromiumBin.executablePath(),headless:true,args:chromiumBin.args});
const uid='00000000-0000-4000-8000-000000000001', lid='58864905-5ba1-4a6c-83fb-5204b7879718', sid='s1';
const beta='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',newId='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
let founder=true, created=false, joined=false, left=false;
const directory=()=>[{league_id:lid,league_name:'EPP Test Alpha',short_name:'ALPHA',role:founder?'main_admin':'member'},{league_id:beta,league_name:'EPP Test Beta',short_name:'BETA',role:'member'},...(created?[{league_id:newId,league_name:'Test Yeni Lig',short_name:'YENİ',role:'main_admin'}]:[])];
const user={id:uid,aud:'authenticated',role:'authenticated',email:'test@example.invalid',email_confirmed_at:'2026-01-01T00:00:00Z',app_metadata:{},user_metadata:{},created_at:'2026-01-01T00:00:00Z'};
const token=Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url')+'.'+Buffer.from(JSON.stringify({sub:uid,exp:Math.floor(Date.now()/1000)+3600,role:'authenticated',aud:'authenticated'})).toString('base64url')+'.mock';
const session={access_token:token,refresh_token:'mock',token_type:'bearer',expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,user};
const date=n=>new Date(Date.now()+n*864e5).toISOString().slice(0,10),dt=n=>new Date(Date.now()+n*864e5).toISOString();
const season={id:sid,name:'EPP Halı Saha Ligi - 1. Sezon',status:'active',start_date:date(-30),end_date:date(90)};
const players=Array.from({length:43},(_,i)=>({id:'player'+i,first_name:'Test',last_name:'Oyuncu '+i,is_active:true,is_guest:false,auth_user_id:i===0?uid:null}));
const matches=[{id:'m1',match_date:date(-3),start_time:'20:00:00',end_time:'21:00:00',status:'completed',team_a_name:'Takım A',team_b_name:'Takım B',score_a:3,score_b:1,season_id:sid,venues:{name:'Saha'}},{id:'m2',match_date:date(2),start_time:'20:00:00',end_time:'21:00:00',status:'planned',team_a_name:'Takım A',team_b_name:'Takım B',season_id:sid,venues:{name:'Saha'}}];
const polls=[{id:'p0',league_id:lid,match_id:'m2',season_id:sid,week_start:date(0),status:'planned',player_limit:16,opens_at:dt(-1),closes_at:dt(2)},{id:'p1',league_id:lid,match_id:'m1',season_id:sid,week_start:date(-7),status:'closed',player_limit:16,opens_at:dt(-8),closes_at:dt(-4)},{id:'p2',league_id:lid,match_id:null,season_id:sid,week_start:date(-14),status:'cancelled',player_limit:16,opens_at:dt(-15),closes_at:dt(-11)}];
const responses=[{id:'r1',poll_id:'p0',player_id:'player1',response:'accepted'},{id:'r2',poll_id:'p0',player_id:'player2',response:'accepted'},{id:'r3',poll_id:'p1',player_id:'player2',response:'accepted'}];
const league={id:lid,name:'EPP',minimum_rating_votes:15,weekly_player_limit:16,minimum_match_players:12,weekly_poll_day:1,weekly_poll_time:'09:00:00',attendance_bonus_points:1};
const ctx=await b.newContext({viewport:{width:Number(process.env.TEST_WIDTH||360),height:800},isMobile:true,hasTouch:true,deviceScaleFactor:2,userAgent:'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36',serviceWorkers:'block'});
await ctx.addInitScript(({session,lid,uid})=>{localStorage.setItem('sb-epp-test-auth-token',JSON.stringify(session));localStorage.setItem('epp-installed-v1','1');localStorage.setItem('epp-push-prompt-v1:'+lid+':'+uid,'1');},{session,lid,uid});
let privateLogoReads=0;let publicBetaLogoReads=0;let voteCalls=0;let mvpMode='winner';let mvpCalls=0;let own=null;const initialCounts={clap:17,fire:4,star:3,trophy:2,strong:1};
const reactionSnapshot=()=>({visible:true,can_react:true,winners:[{player_id:'player1',reactors:{clap:['Alpha Test Üyesi']},counts:Object.fromEntries(Object.entries(initialCounts).map(([key,count])=>[key,count+(key===own?1:0)])),own_reaction:own}]});
await ctx.route('https://epp-test.supabase.co/**',async route=>{
 const req=route.request(),u=new URL(req.url()),name=u.pathname.split('/').pop(),isObj=(req.headers()['accept']||'').includes('object');let out=[];
 if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-methods':'*','access-control-allow-headers':'*'}});
 if(u.pathname.includes('/storage/')){
  if(u.pathname.includes('/epp-brand-assets/'+beta+'/'))publicBetaLogoReads++;
  if(u.pathname.includes('/epp-private-brand-assets/'+beta+'/')){
   privateLogoReads++;
   return route.fulfill({status:200,contentType:'image/png',headers:{'access-control-allow-origin':'*'},body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR3sAAAAASUVORK5CYII=','base64')});
  }
  return route.fulfill({status:404,contentType:'application/json',body:'{}'});
 }
 if(u.pathname.includes('/auth/'))out=name==='token'?session:user;
 else if(u.pathname.includes('/functions/v1/epp-account-actions')){
  const body=req.postDataJSON();
  assert.deepEqual(body,{action:'leave',confirmation:'AYRIL',api_version:2,league_id:lid});
  joined=false;left=true;out={ok:true,action:'leave',league_id:lid};
 }
 else if(u.pathname.includes('/rpc/')){
  if(name==='epp_my_leagues')out=founder?directory():joined?directory().slice(0,2):[directory()[1]];
  else if(name==='epp_platform_founder_status')out={is_founder:founder,can_create_league:founder};
  else if(name==='claim_player_registration_invite_v2'){assert.match(req.postDataJSON().p_code_hash,/^[0-9a-f]{64}$/);joined=true;out=lid;}
  else if(name==='epp_platform_create_league'){assert.equal(founder,true);assert.deepEqual(req.postDataJSON(),{p_name:'Test Yeni Lig',p_short_name:'YENİ'});created=true;out=newId;}
  else {
  const rpc={is_league_member:true,is_league_admin:false,is_main_admin:false,epp_is_brand_owner:false,epp_online_heartbeat:1,get_match_mvp:{visible:true,closed:true,winners:[{player_id:'player1',name:'Test Oyuncu 1',team:'A',votes:8}]},get_match_fee:{visible:true,participant_count:16,current_count:16,field_fee:7500,water_fee:13,keeper_fee:850,total_fee:9408,collect_fee:600,per_person:588,published:false},get_initial_rating_groups:[],get_card_category_averages_v2:[],get_season_player_stats:[],get_season_skill_progress:[],respond_to_weekly_poll:null};if(name==='respond_to_weekly_poll'){const payload=req.postDataJSON();assert.equal(payload.p_poll_id,'p0');voteCalls++;const prior=responses.find(r=>r.poll_id==='p0'&&r.player_id==='player0');if(prior)prior.response=payload.p_response;else responses.push({id:'ruser',poll_id:'p0',player_id:'player0',response:payload.p_response});out=null;}
  else if(name==='set_match_mvp_reaction'){const payload=req.postDataJSON();assert.equal(payload.p_winner_id,'player1');own=payload.p_reaction;out=reactionSnapshot();}
  else if(name==='get_match_mvp_reactions')out=reactionSnapshot();
  else if(name==='get_match_mvp'){mvpCalls++;await new Promise(r=>setTimeout(r,1300));if(mvpMode==='error')return route.fulfill({status:500,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({message:'Test connection error'})});out=mvpMode==='hidden'?{visible:false}:rpc[name];}
  else out=rpc[name]??[];}
 }else if(name==='players'){out=u.searchParams.has('auth_user_id')?players.slice(0,1):players;}
 else if(name==='leagues'){const id=u.searchParams.get('id')?.slice(3)||lid;out=[{...league,id,name:directory().find(x=>x.league_id===id)?.league_name||'Test'}];}else if(name==='league_periods')out=u.searchParams.get('league_id')==='eq.'+newId?[]:[season];else if(name==='matches')out=u.searchParams.get('league_id')==='eq.'+lid?matches:[];else if(name==='weekly_polls')out=u.searchParams.get('league_id')==='eq.'+lid?polls:[];
 else if(name==='weekly_poll_responses'){out=responses;const f=u.searchParams.get('poll_id');if(f?.startsWith('eq.'))out=out.filter(r=>r.poll_id===f.slice(3));}
 else if(name==='match_goals'){await new Promise(r=>setTimeout(r,700));out=[{player_id:'player1',goal_count:2}];}
 else if(name==='match_players'){await new Promise(r=>setTimeout(r,600));out=[{player_id:'player1',team:'A',attendance_status:'attended'}];}
 else if(name==='epp_brand_settings'){const id=u.searchParams.get('league_id')?.slice(3)||lid;const label=directory().find(x=>x.league_id===id)?.league_name||'Test';out=[{league_id:id,app_name:label,league_name:label,short_name:label,logo_version:id===beta?'90000000-0000-4000-8000-000000000099':null}];}else if(name==='match_formations')out=[];else if(name==='epp_push_public_key')out=[];
 if(isObj&&Array.isArray(out))out=out[0]??null;
 await route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-expose-headers':'content-range','content-range':'0-0/0'},body:JSON.stringify(out)});
});
const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));


try{
 await page.goto('http://127.0.0.1:5190/?league='+lid);
 await page.locator('#epp-league-select').waitFor({timeout:20000});
 assert.equal(await page.locator('#epp-league-select').inputValue(),lid);
 await page.locator('header').getByText('EPP TEST ALPHA',{exact:true}).waitFor();
 await page.locator('#epp-league-select').selectOption(beta);
 await page.locator('header').getByText('EPP TEST BETA',{exact:true}).waitFor();
 assert.equal(await page.locator('#epp-league-select').inputValue(),beta);
 assert.equal(await page.locator('header').getByText('EPP TEST ALPHA',{exact:true}).count(),0);
 await page.waitForFunction(()=>document.querySelector('header img.brandmark')?.getAttribute('src')?.startsWith('blob:'));
 assert.ok(privateLogoReads>0);
 assert.equal(publicBetaLogoReads,0);
 assert.equal(await page.locator('link[rel="icon"]').evaluate(el=>new URL(el.href).pathname),'/epp-logo.svg');
 assert.equal(await page.evaluate(()=>Object.keys(localStorage).some(k=>k==='epp-public-brand-v1:bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')),false);
 await page.getByRole('button',{name:'+ Yeni Lig',exact:true}).click();
 await page.getByLabel('Lig adı',{exact:true}).fill('Test Yeni Lig');
 await page.getByLabel('Kısa ad',{exact:true}).fill('YENİ');
 await page.getByRole('button',{name:'Ligi oluştur',exact:true}).click();
 await page.locator('header').getByText('TEST YENİ LİG',{exact:true}).waitFor();
 assert.equal(await page.locator('#epp-league-select').inputValue(),newId);
 assert.equal(await page.locator('header img.brandmark').getAttribute('src'),'/league-default.png');
 // A normal member cannot force an unauthorized scope through the URL or local preference.
 founder=false;
 await page.goto('http://127.0.0.1:5190/?league='+lid);
 await page.locator('header').getByText('EPP TEST BETA',{exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'+ Yeni Lig',exact:true}).count(),0);
 assert.equal(await page.locator('#epp-league-select').count(),0);
 assert.equal(new URL(page.url()).searchParams.get('league'),beta);
 // An existing user with a verified invite joins and switches to the returned league.
 await page.goto('http://127.0.0.1:5190/?invite=mock-second-league-invite');
 await page.locator('header').getByText('EPP TEST ALPHA',{exact:true}).waitFor({timeout:20000});
 assert.equal(await page.locator('#epp-league-select').inputValue(),lid);
 assert.equal(new URL(page.url()).searchParams.has('invite'),false);
 assert.equal(await page.getByRole('button',{name:'+ Yeni Lig',exact:true}).count(),0);
 assert.equal(joined,true);
 if(process.env.TEST_ACCOUNT==='true'){
  await page.locator('nav').getByRole('button',{name:'Hesabım',exact:true}).click();
  await page.locator('.epp-account-actions').getByRole('button',{name:'Ligden ayrıl',exact:true}).click();
  const modal=page.locator('dialog.epp-account-action-dialog');
  await modal.getByPlaceholder('AYRIL').fill('AYRIL');
  await modal.locator('input[type="password"]').fill('test-password');
  await modal.getByRole('button',{name:'Ligden ayrıl',exact:true}).click();
  await page.locator('header').getByText('EPP TEST BETA',{exact:true}).waitFor({timeout:20000});
  assert.equal(left,true);
  assert.equal(await page.locator('nav').getByRole('button',{name:'Hesabım',exact:true}).count(),1);
  assert.equal(new URL(page.url()).searchParams.get('league'),beta);
  await page.goto('http://127.0.0.1:5190/?league='+beta+'&section=ratings');
  await page.locator('header').getByText('EPP TEST BETA',{exact:true}).waitFor();
  await page.locator('nav button.active').getByText('Değerlendirme',{exact:true}).waitFor();
  await page.goto('http://127.0.0.1:5190/?league='+lid+'&section=ratings');
  await page.locator('header').getByText('EPP TEST BETA',{exact:true}).waitFor();
  assert.equal(new URL(page.url()).searchParams.get('league'),beta);
  await page.locator('nav button.active').getByText('Ana Sayfa',{exact:true}).waitFor();
  console.log('PASS: selected league leave preserves other membership and session; scoped notification links verified');
 }
 assert.deepEqual(errors,[]);
 console.log('PASS: mobile verified league switch, founder create flow, hidden normal-member create, forbidden URL fallback, existing-account invite routing');
}catch(e){console.error(e,errors);console.log((await page.locator('body').innerText()).slice(0,2000));process.exitCode=1;}finally{await b.close();}
