const routes=new Set(['matches','ratings','notifications','participation']);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function buildPushPayload(job,brand){
 if(!uuid.test(job?.league_id||''))throw new Error('Notification league missing');
 const test=job.kind==='test',modern=job.kind==='notification';
 const route=modern&&routes.has(job.route)?job.route:'participation';
 return {
  title:modern?brand.title+' · '+job.title:test?brand.title+' bildirim testi':brand.title+' · ⚽ Haftalık katılım anketi açıldı!',
  icon:brand.icon,
  body:modern?job.body:test?'Telefon bildirimlerin çalışıyor.':'Bu haftaki maç için katılım durumunu bildir. Kontenjan '+(job.player_limit??16)+' kişi.',
  url:'/?league='+job.league_id+'&section='+route,
  tag:'epp-'+job.league_id+'-'+(modern?'notification-'+job.notification_id:test?'test-'+job.job_id:'poll-'+job.poll_id)
 };
}
