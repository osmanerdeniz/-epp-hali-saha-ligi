import React,{useEffect,useRef,useState} from 'react';
import {supabase} from './supabase';

export default function AccountActions({session,account,onComplete,leagueId,multiLeague=false,platformFounder=false,anyLeagueAdmin=false}){
 const [action,setAction]=useState(null),[confirmation,setConfirmation]=useState(''),[password,setPassword]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const dialog=useRef(null);
 const founder=Boolean(account.isBrandOwner||platformFounder),admin=Boolean(account.isAdmin),canLeave=Boolean(account.player?.is_active&&!account.player?.is_guest&&account.isMember&&!admin);
 const canDelete=!founder&&!admin&&!anyLeagueAdmin&&Boolean(session?.user?.email);
 const expected=action==='leave'?'AYRIL':'SİL';
 const phrase=confirmation.trim().toLocaleUpperCase('tr-TR');
 useEffect(()=>{const el=dialog.current;if(!el)return;if(action&&!el.open)el.showModal();if(!action&&el.open)el.close();},[action]);
 function open(kind){if(busy||kind==='leave'&&!canLeave||kind==='delete'&&!canDelete)return;setConfirmation('');setPassword('');setMessage('');setAction(kind);}
 function close(){if(busy)return;setPassword('');setConfirmation('');setMessage('');setAction(null);}
 async function submit(e){
  e.preventDefault();if(busy||!action||phrase!==expected||!password||!session.user.email)return;
  setBusy(true);setMessage('');
  try{
   // Reauthenticate against Supabase Auth. The password stays in this form only.
   const auth=await supabase.auth.signInWithPassword({email:session.user.email,password});
   setPassword('');
   if(auth.error||!auth.data?.session?.access_token||auth.data.user?.id!==session.user.id)throw new Error('Şifre doğrulanamadı. Tekrar dene.');
   const result=await supabase.functions.invoke('epp-account-actions',{headers:{Authorization:'Bearer '+auth.data.session.access_token},body:{action,confirmation:expected,...(multiLeague?{api_version:2,...(action==='leave'?{league_id:leagueId}:{})}:{})}});
   if(result.error){
    let detail;try{detail=await result.error.context?.json();}catch{}
    throw new Error(detail?.error||'İşlem tamamlanamadı. Bağlantını kontrol edip tekrar dene.');
   }
   if(!result.data?.ok||result.data.action!==action||(multiLeague&&action==='leave'&&result.data.league_id!==leagueId))throw new Error('İşlem doğrulanamadı. Tekrar dene.');
   await onComplete(action);
  }catch(err){setPassword('');setMessage(err.message||'İşlem tamamlanamadı.');}
  finally{setBusy(false);}
 }
 return <section className="panel epp-account-actions">
  <h3>Üyelik ve hesap işlemleri</h3>
  {founder&&<p className="muted">Kurucu hesabının kalıcı silinmesi kapalıdır; marka yetkin korunur.</p>}
  {admin&&<p className="muted">Bu ligdeki yöneticilik yetkin kaldırılmadan ligden ayrılamazsın.</p>}
  {(admin||anyLeagueAdmin)&&<p className="muted">Herhangi bir ligde aktif yöneticiliğin varken hesabını kalıcı silemezsin.</p>}
  <div className="epp-account-action-row"><div><strong>Ligden ayrıl</strong><p>Sadece seçili ligdeki üyeliğin pasifleşir. Diğer liglerin, giriş hesabın ve geçmiş maç kayıtların korunur. Yeniden katılmak için yöneticinle iletişime geçebilirsin.</p></div><button type="button" disabled={!canLeave||busy} onClick={()=>open('leave')}>Ligden ayrıl</button></div>
  <div className="epp-account-action-row"><div><strong>Hesabımı sil</strong><p>Giriş hesabın ve tüm liglerdeki kişisel profil bilgilerin kaldırılır. Geçmiş istatistikler isimsiz kayıt olarak kalır. Bu işlem geri alınamaz.</p></div><button type="button" className="danger" disabled={!canDelete||busy} onClick={()=>open('delete')}>Hesabımı sil</button></div>
  <dialog className="epp-account-action-dialog" ref={dialog} aria-labelledby="epp-account-action-title" onCancel={e=>{e.preventDefault();close();}}>
   {action&&<form onSubmit={submit}>
    <h2 id="epp-account-action-title">{action==='leave'?'Ligden ayrılmayı onayla':'Hesabını kalıcı olarak sil'}</h2>
    {action==='leave'?<p>Bu ligdeki gelecekteki katılım ve maç kadrosu kayıtların kaldırılacak. Bu ligin bildirimleri duracak; diğer liglerindeki üyeliğin, geçmiş istatistiklerin ve giriş hesabın korunacak.</p>:<><p>Tüm liglerdeki üyeliklerin, giriş hesabın, profil adın, profil fotoğrafın, bildirim kayıtların ve davet bilgilerindeki kişisel hesabın kaldırılacak. Geçmiş maç istatistiği isimsiz kayıt olarak kalacak. Gelecekteki katılım kayıtların kaldırılacak.</p><p><strong>Bu işlem geri alınamaz.</strong></p></>}
    <label>Onaylamak için <strong>{expected}</strong> yaz<input required autoComplete="off" value={confirmation} disabled={busy} onChange={e=>setConfirmation(e.target.value)} placeholder={expected}/></label>
    <label>Mevcut hesap şifren<input type="password" required autoComplete="current-password" value={password} disabled={busy} onChange={e=>setPassword(e.target.value)}/></label>
    {message&&<p className="notice" role="alert">{message}</p>}
    <div className="actions"><button type="button" disabled={busy} onClick={close}>Vazgeç</button><button className="danger" type="submit" disabled={busy||phrase!==expected||!password}>{busy?'İşlem sürüyor…':action==='leave'?'Ligden ayrıl':'Hesabı kalıcı sil'}</button></div>
   </form>}
  </dialog>
 </section>
}
