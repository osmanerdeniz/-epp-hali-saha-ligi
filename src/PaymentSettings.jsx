import {useLeagueId} from './LeagueScope';
import React,{useEffect,useState} from 'react';
import {supabase} from './supabase';
export default function PaymentSettings({session}){
  const LEAGUE_ID = useLeagueId();
 const [holder,setHolder]=useState(''),[iban,setIban]=useState(''),[loading,setLoading]=useState(true),[message,setMessage]=useState(''),[ready,setReady]=useState(false);
 useEffect(()=>{let active=true;setHolder('');setIban('');setReady(false);setMessage('');setLoading(true);
 supabase.rpc('get_league_payment_settings',{p_league_id:LEAGUE_ID}).then(({data,error})=>{if(!active)return;if(error)setMessage(error.message);else{setHolder(data?.account_holder||'');setIban(data?.iban||'');setReady(true);}setLoading(false);});
 return()=>{active=false;};},[session?.user?.id]);
 async function save(e){e.preventDefault();if(!ready||loading)return;const normalized=iban.replace(/\s/g,'').toUpperCase();if(!/^TR\d{24}$/.test(normalized)){setMessage('TR ile başlayan 26 karakterlik IBAN girin.');return;}
 if(!window.confirm('Hesap sahibi ve IBAN doğru mu? Bilgiler yeni yayımlanan maç ücretlerinde kullanılacak.'))return;
 setLoading(true);setMessage('');try{const {error}=await supabase.rpc('save_league_payment_settings',{p_league_id:LEAGUE_ID,p_account_holder:holder,p_iban:normalized});if(error)throw error;setIban(normalized);setMessage('Ödeme bilgileri kaydedildi.');}catch(err){setMessage(err.message);}finally{setLoading(false);}}
 return <section className="panel"><h3>Lig ödeme bilgileri</h3><p className="muted">Yalnızca ana yönetici düzenler. Yayımlanmış maçın IBAN bilgisi sonradan otomatik değişmez.</p>
 <form onSubmit={save}><fieldset disabled={loading||!ready}><label>Hesap sahibi<input required maxLength={150} value={holder} onChange={e=>setHolder(e.target.value)} autoComplete="off"/></label>
 <label>IBAN<input required value={iban} onChange={e=>setIban(e.target.value)} autoComplete="off" spellCheck={false} placeholder="TR…"/></label>
 <button className="primary" type="submit">Ödeme bilgilerini kaydet</button></fieldset></form>{message&&<p role="status" className="notice">{message}</p>}</section>;
}