import React,{useEffect,useRef,useState} from 'react';
import {supabase} from './supabase';
const money=n=>n==null?'—':Number(n).toLocaleString('tr-TR',{minimumFractionDigits:2,maximumFractionDigits:2})+' TL';
const round50=n=>Math.ceil(n/50)*50;
export default function MatchFee({matchId,session,isAdmin=false,compact=false}){
 const [data,setData]=useState(null),[manual,setManual]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const generation=useRef(0);
 async function load(){const request=++generation.current;const {data,error}=await supabase.rpc('get_match_fee',{p_match_id:matchId});if(request!==generation.current)return;if(error){setData(null);setMessage(error.message);}else setData(data);}
 useEffect(()=>{setData(null);setManual('');setMessage('');if(!matchId||!session?.user?.id)return;void load();const timer=setInterval(()=>{void load();},15000);return()=>{clearInterval(timer);++generation.current;};},[matchId,session?.user?.id]);
 async function action(name,args,confirmation){if(busy||!window.confirm(confirmation))return;setBusy(true);setMessage('');try{const {error}=await supabase.rpc(name,args);if(error)throw error;await load();setManual('');setMessage('Kaydedildi.');}catch(err){setMessage(err.message);}finally{setBusy(false);}}
 if(!data){return message&&isAdmin?<p className="notice" role="status">Ücret bilgisi: {message}</p>:null;}
 if(!data.visible)return null;
 const d=data, n=Number(d.participant_count||0), current=Number(d.current_count||0), waterN=Number(d.water_participant_count??n), currentWater=Number(d.current_water_count??current), currentKeepers=Number(d.current_keeper_count??d.keeper_count??0);
 const revisedTotal=d.roster_changed?Number(d.field_fee)+Number(d.water_fee)*currentWater+Number(d.keeper_fee)*currentKeepers:Number(d.total_fee);
 const proposed=d.roster_changed?(current>0?round50(revisedTotal/current):null):d.collect_fee;
 const collect=manual.trim()!==''?Number(manual):proposed;
 const rows=[['Saha ücreti',d.field_fee],['Su ('+d.water_fee+' × '+waterN+')',Number(d.water_fee)*waterN],['Kaleci ('+d.keeper_fee+' × '+d.keeper_count+')',Number(d.keeper_fee)*Number(d.keeper_count)],['Toplam ücret',d.total_fee],['Kişi başı ücret',d.per_person],['Toplanacak kişi başı ücret',d.collect_fee]];
 const hasDetails=d.field_fee!=null;
 return <section className="panel match-fee">
 <h3>{compact?'Maç Ücreti':'Maç Ücretlendirmesi'}</h3>
 {d.cancelled&&<p className="notice warning">Maç veya anket iptal edildi. Ödeme yapmayın.</p>}
 {d.pending&&!d.cancelled&&<p className="muted">Ödeme bilgileri henüz yayımlanmadı veya katılım değişikliği nedeniyle güncelleniyor.</p>}
 {d.historical&&<p className="muted">Bu maç için yayımlanmış ücret kaydı yok.</p>}
 {hasDetails&&<>
 <div className="fee-lines">
 <div><span>Ücret ödeyen oyuncular</span><b>{n} kişi</b></div>
 {waterN>n&&<div><span>Kiralık kaleci (ücretsiz)</span><b>{waterN-n} kişi</b></div>}
 <div><span>Toplam katılımcı</span><b>{waterN} kişi</b></div>
 {(!compact?rows:rows.slice(-1)).map(([label,value])=><div key={label}><span>{label}</span><b>{money(value)}</b></div>)}
 {!compact&&d.collect_fee!=null&&<><div><span>Toplanacak toplam</span><b>{money(Number(d.collect_fee)*n)}</b></div><div><span>Gider fazlası / açığı</span><b>{money(Number(d.collect_fee)*n-Number(d.total_fee))}</b></div></>}
 </div>
 {!d.published&&<p className="muted">{d.poll_linked?'Taslak ücret — ödeme için yönetici yayını bekleniyor.':'Katılım anketini bu maça bağlayın. Katılımcı sayısı anketten alınacak.'}</p>}
 {d.roster_changed&&<p className="notice warning">Katılım veya saha değişti. Yayımlanan kayıt {n} ücretli kişi, güncel anket {current} ücretli kişi. Güncel kaleci sayısı: {currentKeepers}. Ödeme bilgileri yeniden yayımlanana kadar oyunculara gösterilmez. {d.has_paid?'Ödeme kayıtları bulunduğundan tutarı değiştirmeden önce kayıtları kontrol edin.':''}</p>}
 {d.published&&!d.cancelled&&!d.roster_changed&&d.iban&&<div className="fee-account">
 <small>Hesap sahibi</small><strong>{d.account_holder}</strong>
 <small>IBAN</small><strong className="fee-iban">{d.iban.match(/.{1,4}/g).join(' ')}</strong>
 <button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(d.iban);setMessage('IBAN kopyalandı.');}catch{setMessage('Kopyalama başarısız; IBAN’ı elle seçebilirsin.');}}}>IBAN’ı kopyala</button>
 {d.own_paid!=null&&<p>Ödeme durumun: <strong>{d.own_paid?'Ödendi':'Ödeme bekleniyor'}</strong></p>}
 </div>}
 {isAdmin&&!compact&&d.can_publish&&<div className="fee-publish">
 <label>Toplanacak kişi başı ücret (otomatik / manuel)
 <input type="number" min="0" step="0.01" value={manual} placeholder={proposed==null?'':String(proposed)} onChange={e=>setManual(e.target.value)}/></label>
 {d.roster_changed&&<p className="muted">Yeni katılım üzerinden tahmini toplanacak tutar: {money(proposed)}. Yayımlarken güncel saha fiyatları alınır.</p>}
 <button type="button" className="primary" disabled={busy||!Number.isFinite(collect)||collect<0}
 onClick={()=>action('publish_match_fee',{p_match_id:matchId,p_collect_fee:manual.trim()===''?null:collect},'Ücret ve katılımcı listesi yayımlansın mı? Oyuncular ödeme bilgilerini görebilecek.')}>{d.published?'Ücreti yeniden yayımla':'Ücreti yayımla'}</button>
 </div>}
 {isAdmin&&d.published&&!compact&&Array.isArray(d.payments)&&<><h4>Ödeme takibi ({d.payments.filter(p=>p.paid).length}/{d.payments.length})</h4>
 <div className="fee-payment-list">{d.payments.map(p=><div key={p.player_id}><span>{p.name}</span><button type="button" disabled={busy||(!p.paid&&!d.can_pay)} onClick={()=>action('set_match_payment_status',{p_match_id:matchId,p_player_id:p.player_id,p_paid:!p.paid},p.name+' — '+(p.paid?'Ödendi işareti kaldırılsın mı?':'Ödeme alındı olarak işaretlensin mi?'))}>{p.paid?'Ödendi ✓':'Ödeme bekleniyor'}</button></div>)}</div></>}
 </>}
 {message&&<p role="status" className="notice">{message}</p>}
 </section>;
}