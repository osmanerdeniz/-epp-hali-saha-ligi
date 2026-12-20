export const CONFIDENCE_TARGET=15;
export function ratingConfidence(value){
 const count=Math.max(0,Number(value)||0);
 return {count,target:CONFIDENCE_TARGET,label:count>=CONFIDENCE_TARGET?'Yeterli örnek':count===0?'Henüz değerlendirme yok':'Ön değerlendirme'};
}
export function playerActions(data){
 return [
  ['poll','Katılım cevabını kesinleştir','Katılım'],
  ['new_initial','Yeni oyuncu yetenek değerlendirmelerini tamamla','Değerlendirme'],
  ['rating','Maç performansını değerlendir','Değerlendirme'],
  ['mvp','Maçın oyuncusuna oy ver','Değerlendirme'],
  ['push','Telefon bildirimlerini etkinleştir','Giriş'],
  ['profile','Mevki ve ayak tercihini tamamla','Giriş'],
 ].filter(([key])=>data?.[key]===true);
}
export function seasonLeaders(rows,metric){
 const qualified=rows.filter(r=>r[metric]!=null&&Number.isFinite(Number(r[metric]))&&Number(r[metric])>0);
 if(!qualified.length)return [];
 const highest=Math.max(...qualified.map(r=>Number(r[metric])));
 return qualified.filter(r=>Number(r[metric])===highest);
}
export function idealTeam(rows){
 return [['KL','Kaleci',1],['DF','Defans',2],['OS','Orta saha',2],['FV','Forvet',2]].map(([position,label,limit])=>({position,label,limit,players:rows.filter(p=>p.position===position&&p.played>0&&p.average!=null&&p.votes>0).sort((a,b)=>Number(b.average)-Number(a.average)||Number(b.votes)-Number(a.votes)||a.name.localeCompare(b.name,'tr')).slice(0,limit)}));
}
