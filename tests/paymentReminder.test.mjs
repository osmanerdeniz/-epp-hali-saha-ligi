import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('payment reminders use the published fee and unpaid member in the same league',()=>{
 const sql=read('supabase/match-day-payment-reminder.sql');
 assert.match(sql,/f\.published_at is not null/);
 assert.match(sql,/e\.paid_at is null/);
 assert.match(sql,/p\.league_id=f\.league_id/);
 assert.match(sql,/p\.rented_keeper_slot is null/);
 assert.match(sql,/payment_reminder_users\(p_league,source_id\)/);
 assert.match(sql,/payment_reminder_candidates\(now\(\)\)/);
 assert.match(sql,/time '12:45'\) at time zone 'Europe\/Istanbul'/);
 assert.match(sql,/payment_reminder:'\|\|m\.id\|\|':'\|\|m\.match_date/);
 assert.ok(sql.includes('Ücretler maç öncesinde toplanmaktadır, pamuk ellerinizi cebinizde görmek isteriz:) Şimdiden teşekkür ederiz😊'));
});
test('payment reminders have a dedicated notification preference and admin matrix column',()=>{
 const ui=read('src/Notifications.jsx'),matrix=read('src/NotificationMatrix.jsx');
 assert.ok(ui.includes("['payment_reminder','Maç ücreti hatırlatması'"));
 assert.ok(ui.includes("saved[k]===false"));
 assert.ok(matrix.includes("payment_reminder:'Maç ücreti'"));
});
