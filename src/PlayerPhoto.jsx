import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {supabase} from './supabase';
const bucket=()=>supabase.storage.from('epp-player-photos');
const WIDTH=480,HEIGHT=600;
function drawCrop(canvas,img,zoom,x,y){
 const ctx=canvas.getContext('2d');
 const scale=Math.max(WIDTH/img.naturalWidth,HEIGHT/img.naturalHeight)*zoom;
 const w=img.naturalWidth*scale,h=img.naturalHeight*scale;
 ctx.fillStyle='#10291f';ctx.fillRect(0,0,WIDTH,HEIGHT);
 ctx.drawImage(img,(WIDTH-w)*(x/100),(HEIGHT-h)*(y/100),w,h);
}
export default function PlayerPhoto({player,session,isAdmin,editable=true}){
 const [url,setUrl]=useState('');
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const [revision,setRevision]=useState(0);
 const [crop,setCrop]=useState(null);
 const [zoom,setZoom]=useState(1);
 const [x,setX]=useState(50);
 const [y,setY]=useState(50);
 const canvasRef=useRef(null);
 const dialogRef=useRef(null);
 const inputRef=useRef(null);
 const path=player.id+'.jpg';
 const allowed=Boolean(editable&&session?.user?.id&&(isAdmin||(player.auth_user_id===session.user.id&&player.is_active&&!player.is_guest)));
 useEffect(()=>{
   let active=true,objectUrl;
   setUrl('');
   bucket().download(path).then(({data,error})=>{
     if(!error&&data&&active){objectUrl=URL.createObjectURL(data);setUrl(objectUrl);}
   }).catch(()=>{});
   return ()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl);};
 },[path,revision,session?.user?.id]);
 useEffect(()=>{if(crop&&canvasRef.current)drawCrop(canvasRef.current,crop,zoom,x,y);},[crop,zoom,x,y]);
 useEffect(()=>{if(crop&&!dialogRef.current?.open)dialogRef.current?.showModal();},[crop]);
 async function choose(e){
   const file=e.target.files?.[0];e.target.value='';
   if(!file||!allowed||busy)return;
   if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>10000000){setMessage('JPG, PNG veya WebP seç (en fazla 10 MB).');return;}
   setBusy(true);setMessage('');
   const objectUrl=URL.createObjectURL(file);
   try{
     const img=new Image();img.src=objectUrl;await img.decode();
     if(!img.naturalWidth||!img.naturalHeight)throw new Error('Görsel okunamadı.');
     setZoom(1);setX(50);setY(50);setCrop(img);
   }catch(err){setMessage('Fotoğraf açılamadı: '+err.message);}finally{URL.revokeObjectURL(objectUrl);setBusy(false);}
 }
 async function save(){
   if(!crop||!allowed||busy)return;
   if(!window.confirm('Fotoğraf lig üyelerine gösterilecek. Fotoğraftaki kişinin izni var mı?'))return;
   setBusy(true);setMessage('');
   try{
     const canvas=document.createElement('canvas');canvas.width=WIDTH;canvas.height=HEIGHT;
     drawCrop(canvas,crop,zoom,x,y);
     const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.82));
     if(!blob||blob.size>524288)throw new Error('Fotoğraf boyutu çok büyük.');
     const {error}=await bucket().upload(path,blob,{upsert:true,contentType:'image/jpeg',cacheControl:'0'});
     if(error)throw error;
     setRevision(r=>r+1);setCrop(null);setMessage('Fotoğraf kaydedildi.');
   }catch(err){setMessage('Fotoğraf yüklenemedi: '+err.message);}finally{setBusy(false);}
 }
 async function remove(){
   if(!allowed||busy||!window.confirm('Fotoğraf kaldırılsın mı?'))return;
   setBusy(true);setMessage('');
   try{const {error}=await bucket().remove([path]);if(error)throw error;setRevision(r=>r+1);setMessage('Fotoğraf kaldırıldı.');}
   catch(err){setMessage(err.message);}finally{setBusy(false);}
 }
 return <div className="epp-photo">
   <div className="epp-portrait">{url?<img src={url} alt="Oyuncu profil fotoğrafı" />:<svg viewBox="0 0 100 110" aria-hidden="true"><circle cx="50" cy="30" r="20" fill="#b6c9b4"/><path d="M31 55L9 67 1 90 18 99 25 86 25 110 75 110 75 86 82 99 99 90 91 67 69 55Q50 70 31 55Z" fill="#b32c3b"/><path d="M39 62V110M61 62V110" stroke="#193a29" strokeWidth="11"/></svg>}</div>
   {allowed&&<div className="epp-photo-tools"><input ref={inputRef} hidden type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={choose}/><button type="button" disabled={busy} onClick={()=>inputRef.current?.click()}>{busy?'İşleniyor…':url?'Fotoğrafı değiştir':'Fotoğraf ekle'}</button>{url&&<button type="button" disabled={busy} onClick={remove}>Kaldır</button>}</div>}
   {message&&!crop&&<small role="status">{message}</small>}
   {crop&&allowed&&createPortal(<dialog ref={dialogRef} className="epp-crop-dialog" onCancel={e=>{e.preventDefault();if(!busy)setCrop(null);}} aria-label="Fotoğrafı karta sığdır">
      <h3>Fotoğrafı karta sığdır</h3>
      <p>Yakınlaştır ve konumu ayarla. Fotoğrafın kartta bu şekilde görünecek.</p>
      <canvas ref={canvasRef} width={WIDTH} height={HEIGHT} aria-label="Kırpma önizlemesi"/>
      <label>Yakınlaştırma<input type="range" min="1" max="3" step=".05" value={zoom} disabled={busy} onChange={e=>setZoom(Number(e.target.value))}/></label>
      <label>Yatay konum<input type="range" min="0" max="100" value={x} disabled={busy} onChange={e=>setX(Number(e.target.value))}/></label>
      <label>Dikey konum<input type="range" min="0" max="100" value={y} disabled={busy} onChange={e=>setY(Number(e.target.value))}/></label>
      {message&&<p role="status">{message}</p>}
      <div className="actions"><button className="primary" type="button" disabled={busy} onClick={save}>{busy?'Kaydediliyor…':'Fotoğrafı kaydet'}</button><button type="button" disabled={busy} onClick={()=>setCrop(null)}>İptal</button></div>
   </dialog>,document.body)}
 </div>;
}
