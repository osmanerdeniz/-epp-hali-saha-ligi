import React, {useEffect,useState} from 'react';
import {supabase} from './supabase';
const bucket = () => supabase.storage.from('epp-player-photos');
export default function PlayerPhoto({player,session,isAdmin}) {
 const [url,setUrl]=useState('');
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const [revision,setRevision]=useState(0);
 const path=player.id+'.jpg';
 const allowed=isAdmin || (player.auth_user_id===session?.user?.id && player.is_active && !player.is_guest);
 useEffect(()=>{
   let active=true,objectUrl;
   setUrl('');
   bucket().download(path).then(({data,error})=>{
     if(!error && data && active){objectUrl=URL.createObjectURL(data);setUrl(objectUrl);}
   }).catch(()=>{});
   return ()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl);};
 },[path,revision,session?.user?.id]);
 async function upload(e){
   const file=e.target.files?.[0];e.target.value='';
   if(!file||!allowed||busy)return;
   if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>10000000){setMessage('JPG, PNG veya WebP seç (en fazla 10 MB).');return;}
   if(!window.confirm('Fotoğraf lig üyelerine gösterilecek. Fotoğraftaki kişinin izni var mı?'))return;
   setBusy(true);setMessage('');
   let bitmap;
   try{
     bitmap=await createImageBitmap(file);
     const scale=Math.min(1,640/Math.max(bitmap.width,bitmap.height));
     const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
     const ctx=canvas.getContext('2d');ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
     const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.8));
     if(!blob||blob.size>524288)throw new Error('Fotoğraf boyutu çok büyük.');
     const {error}=await bucket().upload(path,blob,{upsert:true,contentType:'image/jpeg',cacheControl:'0'});
     if(error)throw error;
     setRevision(r=>r+1);setMessage('Fotoğraf kaydedildi.');
   }catch(err){setMessage('Fotoğraf yüklenemedi: '+err.message);}finally{bitmap?.close();setBusy(false);}
 }
 async function remove(){
   if(!allowed||busy||!window.confirm('Fotoğraf kaldırılsın mı?'))return;
   setBusy(true);setMessage('');
   try{const {error}=await bucket().remove([path]);if(error)throw error;setRevision(r=>r+1);setMessage('Fotoğraf kaldırıldı.');}
   catch(err){setMessage(err.message);}finally{setBusy(false);}
 }
 return <div className="epp-photo">
   <div className="epp-portrait">{url?<img src={url} alt="Oyuncu profil fotoğrafı" />:<svg viewBox="0 0 100 110" aria-hidden="true"><circle cx="50" cy="30" r="20" fill="#b6c9b4"/><path d="M31 55L9 67 1 90 18 99 25 86 25 110 75 110 75 86 82 99 99 90 91 67 69 55Q50 70 31 55Z" fill="#b32c3b"/><path d="M39 62V110M61 62V110" stroke="#193a29" strokeWidth="11"/></svg>}</div>
   {allowed&&<><label className="epp-photo-upload">{busy?'İşleniyor…':url?'Fotoğrafı değiştir':'Fotoğraf ekle'}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={upload}/></label>{url&&<button type="button" disabled={busy} onClick={remove}>Kaldır</button>}</>}
   {message&&<small role="status">{message}</small>}
 </div>;
}
