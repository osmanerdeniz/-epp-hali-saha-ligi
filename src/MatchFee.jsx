import React,{useEffect,useRef,useState} from 'react';
import {supabase} from './supabase';
const money=n=>n==null?'—':Number(n).toLocaleString('tr-TR',{minimumFractionDigits:2,maximumFractionDigits:2})+' TL';
import {roundMatchFee} from './matchFeeRounding.mjs';
export default function MatchFee({matchId,session,isAdmin=false,compact=false,manageCosts=false}){
 const [data,setData]=useState(null),[manual,setManual]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const generation=useRef(0);
 const [waterEdit,setWaterEdit]=useState(null),[keeperEdit,setKeeperEdit]=useState(null);
 async function load(){const request=++generation.current;const {data,error}=await supabase.rpc('get_match_fee',{p_match_id:matchId});if(request!==generation.current)return;if(error){setData(null);setMessage(error.message);}else setData(data);}
 useEffect(()=>{setData(null);setManual('');setWaterEdit(null);setKeeperEdit(null);setMessage('');if(!matchId||!session?.user?.id)return;void load();const timer=setInterval(()=>{void load();},15000);return()=>{clearInterval(timer);++generation.current;};},[matchId,session?.user?.id]);
 async function action(name,args,confirmation){if(busy||!window.confirm(confirmation))return;setBusy(true);setMessage('');try{const {error}=await supabase.rpc(name,args);if(error)throw error;await load();setManual('');setMessage('Kaydedildi.');}catch(err){setMessage(err.message);}finally{setBusy(false);}}
 if(!data){return message&&isAdmin?<p className="notice" role="status">Ücret bilgisi: {message}</p>:manageCosts?<p>Ücret bilgileri yükleniyor…</p>:null;}
 if(!data.visible)return null;
 const d=data, savedN=Number(d.participant_count||0), current=Number(d.current_count||0), currentWater=Number(d.current_water_count??current), currentKeepers=Number(d.current_keeper_count??d.keeper_count??0);
 const draft=Boolean(d.roster_changed&&d.can_publish), n=draft?current:savedN, waterN=draft?currentWater:Number(d.water_participant_count??n), keeperCount=draft?currentKeepers:Number(d.keeper_count??0);
 const fieldFee=Number(draft?(d.draft_field_fee??d.field_fee):d.field_fee), waterFee=Number(draft?(d.draft_water_fee??d.water_fee):d.water_fee), keeperFee=Number(draft?(d.draft_keeper_fee??d.keeper_fee):d.keeper_fee);
 const revisedTotal=draft?fieldFee+waterFee*currentWater+keeperFee*currentKeepers:Number(d.total_fee);
 const proposed=draft?(current>0?roundMatchFee(revisedTotal,current):null):d.collect_fee;
 const collect=manual.trim()!==''?Number(manual):proposed;
 const waterInput=waterEdit??String(d.draft_water_fee??d.water_fee??0), keeperInput=keeperEdit??String(d.draft_keeper_fee??d.keeper_fee??0);
 const validCosts=[waterInput,keeperInput].every(x=>x.trim()!==''&&Number.isFinite(Number(x))&&Number(x)>=0&&Number(x)<=9999999999&&Math.abs(Number(x)*100-Math.round(Number(x)*100))<0.00001);
 const dirtyCosts=Number(waterInput)!==Number(d.draft_water_fee??d.water_fee)||Number(keeperInput)!==Number(d.draft_keeper_fee??d.keeper_fee);
 async function saveCosts(){if(!validCosts||busy||!d.can_edit_costs)return;setBusy(true);setMessage('');try{const {error}=await supabase.rpc('save_match_variable_costs',{p_match_id:matchId,p_water_fee:Number(waterInput),p_keeper_fee:Number(keeperInput)});if(error)throw error;await load();setWaterEdit(null);setKeeperEdit(null);setManual('');setMessage('Bu maçın birim ücretleri kaydedildi.');}catch(err){setMessage(err.message);}finally{setBusy(false);}}
 const rows=[['Saha ücreti',fieldFee],['Su ('+waterFee+' × '+waterN+')',waterFee*waterN],['Kaleci ('+keeperFee+' × '+keeperCount+')',keeperFee*keeperCount],['Toplam ücret',revisedTotal],['Kişi başı ücret',draft?(n>0?revisedTotal/n:null):d.per_person],['Toplanacak kişi başı ücret',proposed]];
 const hasDetails=d.field_fee!=null;
 return <section className="panel match-fee">
 <h3>{compact?'Maç Ücreti':'Maç Ücretlendirmesi'}</h3>
 {d.cancelled&&<p className="notice warning">Maç veya anket iptal edildi. Ödeme yapmayın.</p>}
 {d.pending&&!d.cancelled&&<p className="muted">Ödeme bilgileri henüz yayımlanmadı veya katılım değişikliği nedeniyle güncelleniyor.</p>}
 {d.historical&&<p className="muted">Bu maç için yayımlanmış ücret kaydı yok.</p>}
 {hasDetails&&<>
 {isAdmin&&manageCosts&&!compact&&<section className="panel">
 <h4>Bu maça özel gider ayarları</h4>
 <p className="muted">Saha ücreti seçilen sahadan, kaleci sayısı katılım anketinden otomatik gelir. Su ve kaleci birim ücretleri yalnızca bu maç için kaydedilir.</p>
 <label>Kişi başı su (TL)<input type="number" min="0" max="9999999999" step="0.01" value={waterInput} disabled={!d.can_edit_costs||busy} onChange={e=>setWaterEdit(e.target.value)}/></label>
 <label>Bir kaleci ücreti (TL)<input type="number" min="0" max="9999999999" step="0.01" value={keeperInput} disabled={!d.can_edit_costs||busy} onChange={e=>setKeeperEdit(e.target.value)}/></label>
 <div className="fee-lines"><div><span>Kaleci sayısı (anketten)</span><b>{currentKeepers}</b></div></div>
 {d.can_edit_costs?<button type="button" className="primary" disabled={!validCosts||busy||!dirtyCosts} onClick={saveCosts}>Bu maçın gider ayarlarını kaydet</button>:<p className="muted">Ödeme alınmış, başlamış veya iptal edilmiş maçın gider ayarları değiştirilemez.</p>}
 </section>}
 <div className="fee-lines">
 <div><span>{compact?'Ücret ödeyecek oyuncular':'Ücret ödeyen oyuncular'}</span><b>{n} kişi</b></div>
 {compact&&d.paid_count!=null&&<div><span>Ödeme yapan oyuncular</span><b>{d.paid_count} kişi</b></div>}
 {waterN>n&&<div><span>Kiralık kaleci (ücretsiz)</span><b>{waterN-n} kişi</b></div>}
 <div><span>Toplam katılımcı</span><b>{waterN} kişi</b></div>
 {(!compact?rows:rows.slice(-1)).map(([label,value])=><div key={label}><span>{label}</span><b>{money(value)}</b></div>)}
 {!compact&&proposed!=null&&<><div><span>Toplanacak toplam</span><b>{money(Number(proposed)*n)}</b></div><div><span>Gider fazlası / açığı</span><b>{money(Number(proposed)*n-revisedTotal)}</b></div></>}
 </div>
 {!d.published&&<p className="muted">{d.poll_linked?'Taslak ücret — ödeme için yönetici yayını bekleniyor.':'Katılım anketini bu maça bağlayın. Katılımcı sayısı anketten alınacak.'}</p>}
 {draft&&<p className="muted">Güncel anket seçimine göre otomatik hesaplanan taslak ücret. Yayımlamak için aşağıdaki düğmeyi kullan.</p>}
 {d.roster_changed&&<p className="notice warning">Katılım, saha veya gider ayarları değişti. Yayımlanan kayıt {savedN} ücretli kişi, güncel anket {current} ücretli kişi. Güncel kaleci sayısı: {currentKeepers}. Ödeme bilgileri yeniden yayımlanana kadar oyunculara gösterilmez. {d.has_paid?'Ödeme kayıtları bulunduğundan tutarı değiştirmeden önce kayıtları kontrol edin.':''}</p>}
 {d.published&&!d.cancelled&&!d.roster_changed&&d.iban&&<div className="fee-account">
 <small>Hesap sahibi</small><strong>{d.account_holder}</strong>
 <small>IBAN</small><strong className="fee-iban">{d.iban.match(/.{1,4}/g).join(' ')}</strong>
 <button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(d.iban);setMessage('IBAN kopyalandı.');}catch{setMessage('Kopyalama başarısız; IBAN’ı elle seçebilirsin.');}}}>IBAN’ı kopyala</button>
 {d.own_paid!=null&&<p>Ödeme durumun: <strong>{d.own_paid?'Ödendi':'Ödeme bekleniyor'}</strong></p>}
 </div>}
 {isAdmin&&manageCosts&&!compact&&d.can_publish&&<div className="fee-publish">
 <label>Toplanacak kişi başı ücret (otomatik / manuel)
 <input type="number" min="0" step="0.01" value={manual} placeholder={proposed==null?'':String(proposed)} onChange={e=>setManual(e.target.value)}/></label>
 {d.roster_changed&&<p className="muted">Yeni katılım üzerinden tahmini toplanacak tutar: {money(proposed)}. Yayımlarken güncel maç giderleri kullanılır.</p>}
 <button type="button" className="primary" disabled={busy||(manageCosts&&dirtyCosts)||!Number.isFinite(collect)||collect<0}
 onClick={()=>action('publish_match_fee',{p_match_id:matchId,p_collect_fee:manual.trim()===''?null:collect},'Ücret ve katılımcı listesi yayımlansın mı? Oyuncular ödeme bilgilerini görebilecek.')}>{d.published?'Ücreti yeniden yayımla':'Ücreti yayımla'}</button>
 </div>}
 {isAdmin&&manageCosts&&d.published&&!compact&&Array.isArray(d.payments)&&<><h4>Ödeme takibi ({d.payments.filter(p=>p.paid).length}/{d.payments.length})</h4>
 <div className="fee-payment-list">{d.payments.map(p=><div key={p.player_id}><span>{p.name}</span><button type="button" disabled={busy||(!p.paid&&!d.can_pay)} onClick={()=>action('set_match_payment_status',{p_match_id:matchId,p_player_id:p.player_id,p_paid:!p.paid},p.name+' — '+(p.paid?'Ödendi işareti kaldırılsın mı?':'Ödeme alındı olarak işaretlensin mi?'))}>{p.paid?'Ödendi ✓':'Ödeme bekleniyor'}</button></div>)}</div></>}
 </>}
 {message&&<p role="status" className="notice">{message}</p>}
 </section>;
}