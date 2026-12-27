import {LEGACY_LEAGUE_ID} from './LeagueScope';
import React,{useEffect,useState} from 'react';
import {supabase} from './supabase';
import {useBrand,DEFAULT_BRAND} from './Brand';
const fields=[['app_name','Uygulama adı',60],['league_name','Lig adı',100],['short_name','Telefon ana ekranı kısa adı',20],['slogan','Slogan',120],['notification_title','Bildirim başlığı',50]];
const checked=r=>{if(r.error)throw r.error;return r.data};
async function rasterize(file){
 if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>5*1024*1024)throw new Error('En fazla 5 MB PNG, JPEG veya WebP seç.');
 const url=URL.createObjectURL(file);
 try{
  const image=await new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(new Error('Logo okunamadı.'));img.src=url;});
  if(!image.naturalWidth||!image.naturalHeight||image.naturalWidth*image.naturalHeight>40000000)throw new Error('Görsel çok büyük veya geçersiz.');
  const out={};
  for(const [name,size] of [['logo-512.png',512],['icon-192.png',192],['icon-180.png',180]]){
   const canvas=document.createElement('canvas');canvas.width=canvas.height=size;const ctx=canvas.getContext('2d');
   const scale=Math.min(size/image.naturalWidth,size/image.naturalHeight),w=image.naturalWidth*scale,h=image.naturalHeight*scale;
   ctx.drawImage(image,(size-w)/2,(size-h)/2,w,h);
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
   if(!blob||blob.size>1048576)throw new Error('Logo dosyası çok büyük. Daha küçük bir görsel seç.');
   out[name]=blob;
  }
  return out;
 }finally{URL.revokeObjectURL(url);}
}
export default function BrandSettings({leagueId,onBack}){
 const {brand,ready,error,refresh,apply}=useBrand();
 const [form,setForm]=useState(brand),[pending,setPending]=useState(null),[preview,setPreview]=useState(''),[busy,setBusy]=useState(false),[dirty,setDirty]=useState(false),[message,setMessage]=useState('');
 useEffect(()=>{if(ready&&!dirty)setForm(brand)},[brand,ready,dirty]);
 useEffect(()=>{if(!pending)return;const url=URL.createObjectURL(pending['logo-512.png']);setPreview(url);return()=>URL.revokeObjectURL(url);},[pending]);
 function field(key,value){setDirty(true);setForm(p=>({...p,[key]:value}));}
 async function pick(e){const file=e.target.files?.[0];e.target.value='';if(!file||busy)return;setMessage('');setBusy(true);try{setPending(await rasterize(file));setDirty(true);}catch(err){setMessage(err.message);}finally{setBusy(false);}}
 function clearLogo(){setPending(null);setPreview('');setDirty(true);setForm(p=>({...p,logo_version:null,logoUrl:leagueId===LEGACY_LEAGUE_ID?'/epp-logo.svg':'/league-default.png'}));}
 async function save(e){
  e.preventDefault();if(busy||!ready||!dirty)return;
  setBusy(true);setMessage('');
  try{
   let version=form.logo_version;
   if(pending){version=crypto.randomUUID();for(const [name,blob] of Object.entries(pending))checked(await supabase.storage.from(leagueId===LEGACY_LEAGUE_ID?'epp-brand-assets':'epp-private-brand-assets').upload(leagueId+'/'+version+'/'+name,blob,{contentType:'image/png',cacheControl:leagueId===LEGACY_LEAGUE_ID?'31536000':'0',upsert:false}));}
   const row=checked(await supabase.rpc('epp_save_brand',{p_league:leagueId,p_app_name:form.app_name,p_league_name:form.league_name,p_short_name:form.short_name,p_slogan:form.slogan,p_notification_title:form.notification_title,p_primary_color:form.primary_color,p_base_color:form.base_color,p_logo_version:version,p_revision:form.revision}));
   apply(Array.isArray(row)?row[0]:row);setPending(null);setPreview('');setDirty(false);setMessage('Marka ayarları kaydedildi. Yeni bilgiler diğer cihazlar yenilendiğinde görünecek.');
  }catch(err){setMessage('Kaydedilemedi: '+(err.message||'Tekrar dene.'));}finally{setBusy(false);}
 }
 if(!ready)return <section className="panel"><p>{error||'Marka ayarları yükleniyor…'}</p><button onClick={refresh}>Yenile</button></section>;
 return <section className="panel epp-brand-editor">
  <div className="panelhead"><h2>Kurucu marka ayarları</h2><button type="button" onClick={onBack}>← Hesabım</button></div>
  <p className="muted">Bu yetki yalnızca kurucu hesabına bağlıdır. Lig yöneticiliği değişse de korunur.</p>
  <div className="epp-brand-preview" style={{background:form.base_color}}><img src={pending?preview:form.logoUrl||(leagueId===LEGACY_LEAGUE_ID?'/epp-logo.svg':'/league-default.png')} alt="Logo önizlemesi"/><div><strong>{form.app_name}</strong><small>{form.slogan}</small><span style={{background:form.primary_color}}>Önizleme</span></div></div>
  <form onSubmit={save}>
   <div className="epp-brand-fields">{fields.map(([key,label,max])=><label key={key}>{label}<input required maxLength={max} value={form[key]||''} disabled={busy} onChange={e=>field(key,e.target.value)}/></label>)}</div>
   <div className="epp-brand-colors"><label>Vurgu rengi <input type="color" value={form.primary_color} onChange={e=>field('primary_color',e.target.value)} disabled={busy}/></label><label>Ana tema rengi <input type="color" value={form.base_color} onChange={e=>field('base_color',e.target.value)} disabled={busy}/></label></div>
   <div className="epp-brand-logo"><label>Logo yükle<input type="file" accept="image/png,image/jpeg,image/webp" onChange={pick} disabled={busy}/></label><button type="button" onClick={clearLogo} disabled={busy}>Varsayılan logo</button></div>
   <p className="muted">{leagueId===LEGACY_LEAGUE_ID?'Telefon ana ekranı adı ve simgesi, işletim sistemi ayarlarına bağlı olarak yeniden ekleme gerektirebilir. İnternet adresi değişmez.':'Bu ligin logosu yalnızca üyelerine gösterilir. Telefon ana ekranındaki ortak uygulama simgesi değişmez.'}</p>
   <div className="actions"><button type="submit" className="primary" disabled={busy||!dirty}>{busy?'Kaydediliyor…':'Markayı kaydet'}</button><button type="button" disabled={busy} onClick={()=>{setDirty(false);setPending(null);setPreview('');setForm(brand);setMessage('');void refresh();}}>Değişiklikleri iptal et</button></div>
  </form>
  {message&&<p role="status" className="notice">{message}</p>}
 </section>
}
