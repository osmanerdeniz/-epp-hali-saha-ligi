# Çoklu lig geçişi — 1–4. aşama / güvenli temel

**Güncel durum (28 Aralık 2026):** Üretimde v2.81 çoklu lig arayüzü ve kurucuya özel yeni lig oluşturma özelliği etkin. Gerçek mevcut lig sayısı hâlâ 1. Aşağıdaki önceki aşama notları kronolojik geçmişi gösterir; güncel durum dosyanın son bölümündedir.

## Kabul edilen yetki modeli
- Yalnızca mevcut doğrulanmış kurucu hesabı yeni lig kurabilir. Lig ana yöneticiliği veya marka sahipliği sonradan devredilse bile bu platform yetkisi devredilmez.
- Bir hesap, farklı liglerde bağımsız oyuncu kaydı ve yönetici rolüne sahip olabilir.
- Her yeni lig sıfırdan kurulur; mevcut ligin oyuncu, maç, puan, anket, saha, ödeme, bildirim veya sezon verileri kopyalanmaz.
- Üye yalnızca yetkisi olan ligleri görür. Seçilen lig kimliği istemcinin yetki beyanı değil, sunucuda kontrol edilen kapsamdır.

## Aşama 1 (bu dal)
- Merkezi LeagueScope ile istemcideki sabit lig kimliklerinin tek kaynakta toplanması.
- Önbellek ve profil ön yükleme kapsamının lig kimliğine göre ayrılması.
- Ayrı, private platform kurucu kaydı; mevcut tek doğrulanmış marka sahibinden fail-closed başlangıç.
- Yeni lig üretim işleminin yetki kontrollü, atomik taslağı; açık RPC yok, etkinleştirme bayrağı kapalı.
- EPP'nin canlı rotası ve lig kimliği değişmez.

## Geçiş kontrol listesi
1. `players.auth_user_id` üzerinde iki genel unique kısıtı/index var. Bunları oyuncu üyeliği başına `(league_id,auth_user_id)` tekilliğine çevir. Davet talebi, oyuncu sahipliği, hesap ayrılma/silme ve profil fotoğrafı fonksiyonlarının birden çok üyelikte doğru ligi kullandığını doğrula.
2. Her alt kayıtta maç, oyuncu, dönem ve anketin aynı lige ait olduğu sunucuda doğrulanmalı. Örneğin mevcut match_players yazma politikası yalnızca maçın yönetici yetkisini doğruluyor, oyuncunun da aynı lige ait olması şartını açıkça içermiyor. Bu tür ilişkileri kısıtlarla veya güvenli trigger/RPC doğrulamalarıyla kapat.
3. `epp_push_subscriptions.endpoint` global unique; aynı cihazdaki birden fazla lig aboneliği, üye bazlı tercih, bildirimden doğru lige yönlendirme, abonelikten çıkma ve dağıtım fonksiyonu ayrı incelenmeli. Edge push dağıtım kodu sabit EPP ligi içeriyor.
4. Kurucu için yeni lig formu, tüm kullanıcılar için sunucudan doğrulanmış üyelik listesi ve lig seçimi; çıkış/girişte ve lig değişiminde eski veri, önbellek, route, form ve Realtime abonelikleri temizlenmeli.
5. Lig bazlı marka ve PWA/davet linkleri: manifest API'si halen sabit EPP; marka tablosu genel okunabilir. Üyelik modeli, anonim kayıt ekranının ihtiyaç duyduğu sınırlı marka alanlarından ayrı ele alınmalı. Profil fotoğrafı ve Storage izinleri lig bazında test edilmeli.
6. Lig seçimini kullanmayan sorgular (örn. tercih edilen mevki/ayak listesi) ve tüm veritabanı fonksiyonları, otomasyonları, cron işleri, bildirim/hesap edge işlevleri denetlenmeli.
7. Test veritabanı ile iki lig ve ortak kullanıcı, farklı lig admini, yetkisiz üye, kurucu, giriş yapmamış ziyaretçi senaryoları. Hem normal UI hem doğrudan API/RPC ile çapraz lig veri okuma/yazma reddi. Puanlar, kadrolar, maç yorumları, beğeniler, sıralama, ücret, anket, davet, bildirim, dosya erişimi ve yedekler ayrı ayrı test edilecek.
8. Üretim geçişinden önce yedek, mevcut lig veri sayıları ve geçmiş skor/puan tutarlılığı kontrolü; canlı geçişten önce test sürümü. Testler başarılı olmadan yeni lig açma RPC'si yayınlanmayacak ve private bayrak açılmayacak.

## Aşama 2A–2B: ayrı Supabase test projesinde doğrulananlar

- Ücretsiz, canlıdan ayrı Supabase test projesi; yalnızca şema ve sentetik veriler kullanıldı. Gerçek kullanıcılar, veriler, dosyalar ve cron/gönderim işleri aktarılmadı.
- Canlı şema üzerinde 25 ilişki için sadece-okuma ön kontrolü: uyuşmayan kayıt bulunmadı.
- `multi-league-isolation.sql`: 22 ilişki guard'ı, 16 lig kimliği değişmezlik guard'ı, eksik lig/maç ilişkileri için FK ve lig başına kullanıcı tekilliği. Doğrudan istemci tarafından oyuncu hesabı bağlanması engellenir.
- `multi-league-memberships.sql`: doğrulanmış e-posta + davet kapsamından üyelik, davet edilen ligde ikinci üyelik engeli, seçili ligden ayrılma ve bütün üyelikleri kapsayan ayrı hesap silme akışı. Eski istemci birden çok üyelikte lig belirtmeden ayrılma isteği gönderirse işlem geri çevrilir.
- İki sentetik ligde ortak hesap, farklı hesaplar, kurucu ve yetkisiz hesap kullanıldı. Kurucu bayrağı kapalıyken lig oluşturma engellendi; test sırasında geçici açılarak başka hesabın reddi ve kurucunun boş lig oluşturması doğrulandı. Test bayrağı yeniden kapatıldı.
- Farklı ligleri bağlayan kadro, saha, sezon, oyuncu taşıma, forma, anket cevabı, davet, davetli listesi ve mükerrer üyelik yazımları reddedildi (9 negatif senaryo).
- Tek lig üyesinin diğer ligin ana kayıtlarını okuyamadığı, yetkisiz hesabın kayıt görmediği ve ortak hesabın iki ligde bağımsız anket yanıtı verebildiği doğrulandı.
- Aynı doğrulanmış hesap iki ayrı davetle iki ligde üyelik edindi. Ayrılma işleminde sadece seçilen üyelik ve bildirim kaydı kaldırıldı; diğer üyelik ve abonelik korundu. Test hesabı silme iki oyuncu kaydını anonimleştirdi, Auth hesabını kaldırdı, ilgisiz hesabın iki üyeliğine dokunmadı.
- SQL dosyaları sırasıyla foundation → isolation → memberships; mevcut şema üzerinden test amaçlı çalıştırıldı. Bunlar üretimde çalışma onayı veya otomatik migrasyon değildir.

## Aşama 3: lig seçimi ve kurucu ekranı (test dalı)

- `multi-league-directory.sql`: RLS kapsamlı üyelik listesi; kurucuya özel, doğrulanmış hesap ve kapalı varsayılan sunucu bayrağı ile korunan yeni lig RPC'si. Diğer liglerin marka satırları üyelik/marka sahipliği olmadan okunamaz; eski ligin halka açık giriş arayüzü korunur.
- `VITE_MULTI_LEAGUE_ENABLED=true` sadece ayrı test ortamında kullanılmalı. Varsayılan false; canlı EPP ve normal preview aynı tek ligli akışta kalır. SQL sıralaması: foundation → isolation → memberships → directory. Üretime uygulama yok.
- Üyelik listesi sunucudan alınır; URL ve tarayıcı seçimi yalnızca bu listede bulunan ID'leri seçebilir. Lig/hesap değişiminde önceki sayfa alt ağacı ve kısa ömürlü önbellek temizlenir. Üye tek ligdeyse seçim alanı gösterilmez. Kurucu ve açma bayrağı doğrulanırsa + Yeni Lig düğmesi görünür. Yeni ligde EPP logosu yerine nötr başlangıç resmi kullanılır.
- Davet v2, katılınan ligi döndürür; mevcut hesabın ikinci lig davetini kabul etmesi ve sunucuda doğrulanan lige geçmesi sağlanır.
- Ayrı test DB'de kurucu iki lig, tekil üyeler birer lig, yardımcı yönetici yalnız kendi ligi gördü. Anonim ziyaretçi yalnız eski lig marka satırını gördü. Bayrak kapalıyken kurucu reddedildi; test amaçlı rollback işleminde açıldığında yardımcı yönetici reddedildi, kurucu boş lig oluşturdu ve mükerrer isim reddedildi. Kalıcı test lig sayısı iki ve bayrak kapalı.
- 38 Node testi ve Vite build başarılı. Mobil taklit API tarayıcı testinde lig değiştirme, kurucu formu ile oluşturma ve seçme, normal üyede düğmenin gizlenmesi, yetkisiz URL'nin reddi, mevcut hesabın ikinci davetinden doğru lige geçiş başarılı. Tek ligli varsayılan modda yedi ana sayfa taklit API ile açıldı. Tarayıcı testi gerçek telefon/gerçek Supabase oturumuyla uçtan uca test değildir. İsteğe bağlı tekrar: Playwright Core ve Chromium test ortamında, mock Supabase URL/key ve `VITE_MULTI_LEAGUE_ENABLED=true` ile 5190 portunda Vite çalıştır; `node scripts/check-multi-league-browser.mjs`.
- Güvenlik danışmanı yeni public invoker RPC'leri işaretlemedi; eski public security-definer fonksiyonları ve parola koruması uyarıları ayrıca incelenecek. Özel tablolardaki erişimsiz RLS uyarıları savunma katmanı olarak değerlendirilmeli.
- Test modunda mevcut tek cihaz push aboneliği ve hesap silme/ayrılma arayüzü kapalı; bunlar gerçek çoklu-lig Edge/UI entegrasyonu tamamlanınca etkinleştirilecek. PWA yükleme ve servis çalışanı kaydı da test modunda kapalı. Bu test kapısı açılsa bile yeni lig oluşturma sunucu bayrağı kapalıdır.

## Aşama 4: cihaz bildirimleri, otomatik anket ve hesap işlemleri

- `multi-league-notifications.sql`: eski genel endpoint tekilliği, hesap/lig/cihaz tekilliğine dönüşür; özel cihaz sahipliği tablosu aynı endpoint ve anahtar çiftinin yalnız tek bir hesaba bağlanmasını zorunlu tutar. Aynı hesaba ait iki lig tek fiziksel web-push aboneliğini paylaşır, ayrı tercihler/cihaz satırları/tıklama rotaları kullanır. Üyelik veya bildirim izni iptal edildiyse worker son anda yeniden doğrular. Bir bildirim yalnız okundu bilgisi yönünden üye tarafından değiştirilebilir.
- Bildirim olay tekilliği lig+olay anahtarıdır; tarayıcıya giden bildirim markası ve `?league=<uuid>&section=...` rota verisi ilgili ligden alınır. Eski worker RPC'leri sadece eski ligi işler; yeni v2 worker yalnız service_role tarafından çağrılabilir. Gönderim anahtarları ve cihaz endpoint'leri loglanmaz. Eski servis çalışanının ağ erişimini bozmamak için fetch handler eklenmedi.
- Bir ligi kapatmak cihazın diğer lig kaydını veya fiziksel aboneliğini kapatmaz. Cihazdan hesabın çıkışı o hesabın tüm lig kayıtlarını kaldırır ve fiziksel aboneliği kapatır. Push sağlayıcısı endpoint'i artık geçersiz sayarsa sadece aynı hesabın aynı cihaz kayıtları devre dışı kalır. Kullanıcı başka hesaba geçtiğinde mevcut cihaz kaydı miras alınmaz.
- `multi-league-scheduling.sql`: önceden ankete bağlanan maç otomatik ikinci anket açılmaması için atlanır; haftalık açılış/kapanış işleri lig başına çalışır. Beklenmedik lig hataları yalnız SQLSTATE/lig ID uyarısı olarak loglanır, diğer liglerin işini durdurmaz. Mevcut canlı cron ve network dispatch yapılandırması korunur; test projesinde cron ve gerçek push kapalıdır.
- Mevcut hesap Edge işlevi v2 seçili lig ayrılma işlemini ve tüm hesaba yönelik silmeyi ayırt eder. İstek doğrulanmış oturumla ve şifre yenilemesi ile çalışır. Sadece başka ligde yöneticilik mevcutsa bile kalıcı silme engellenir. Seçili ligden ayrılınca Auth oturumu ve diğer ligler korunur; liste yeniden doğrulanır.
- Ayrı test veritabanında: ortak cihaz iki lige kaydoldu, farklı hesabın aynı endpoint'i alamadığı, bir ligden cihaz silinince ötekinin kaldığı, aynı event_key iki ligde ayrı oluştuğu, tekrar emit/scan ile mükerrer kayıt oluşmadığı doğrulandı. İşler v2 claim/validate ile kendi liginde işlendi; bir ligde tercih kapanınca sadece onun gönderimi reddedildi. Expired endpoint iki ilgili cihaz kaydını devre dışı bıraktı, diğer fiziksel cihaz etkilenmedi. Normal kullanıcı worker veya account execute RPC'sini çağıramıyor. Test işlemleri rollback; gerçek kişiye bildirim gönderilmedi.
- Saat kontrollü otomasyon testi: Alpha pazartesi 09:00/14 kişi, Beta salı 11:00/16 kişi; farklı maç/lig, tekrar yürütmede mükerrer yok. Daha önce farklı haftada ankete bağlanmış maç ikinci anket açılmasına yol açmadı.
- SQL hesap testi: seçili lig ayrılınca diğer lig/cihaz/Auth hesabı korundu. Global hesap silme 2 sentetik profili anonimleştirdi ve o hesabın cihaz/abonelik kayıtlarını kaldırdı, diğer 3 hesap korundu. Tümü rollback.
- Vite build, 44 Node testi, Edge TS sözdizimi ve simüle mobil UI testinde ligden ayrılma (Auth oturumu/diğer lig korundu), yetkili/yetkisiz lig bildirim URL'si ve önceki aşama kontrolleri başarılı. Test gerçek push sağlayıcısı, gerçek iPhone/Android veya konuşlandırılmış Edge işleviyle uçtan uca değildir.
- `VITE_MULTI_LEAGUE_PUSH_ENABLED` ve `VITE_MULTI_LEAGUE_ACCOUNT_ENABLED` ek test kapılarıdır, varsayılan false. Testte sadece açıkça ihtiyaç varsa true; gerçek push testine başlamadan ayrı test projesi ve gerçek olmayan test cihazı/hesabı doğrulanmalı. Test Edge CORS kaynağı için `EPP_ALLOWED_ORIGIN` ayarlanabilir (varsayılan mevcut canlı adres).
- Yayına çıkış sırası onaylandıktan sonra: yedek/ön kontrol, SQL foundation → isolation → memberships → directory → notifications → scheduling → final-security (yeni lig bayrağı hala kapalı), yeni Edge işlevleri tüm dosyalarıyla, varsayılan tek-lig uyumlu istemci, kontrollü test, çoklu-lig UI ve alt özellik kapıları, yalnız son aşamada kurucu oluşturma bayrağı. Eski önbellekli istemcinin endpoint upsert'i yeni tekillik şemasında hata alabilir; yeniden yükleme/yeniden etkinleştirme ve eski istemci testi planlanmalı. Eski worker sadece eski lig işini alır. Üretim ortamına herhangi bir yazma/deploy yapılmadı.

## Aşama 5: mahremiyet ve yönetici güvenliği

- `multi-league-final-security.sql`: eski EPP markası ve kurulu uygulama simgesi korunur. Yeni lig logoları yalnız kimliği doğrulanmış kendi lig üyelerinin okuyabildiği özel bucket'a yüklenir; sadece kurucu yükleyebilir. Yeni lig dosyalarının eski public bucket'a yüklenmesi engellenir. İstemci dosyayı yetkili indirme ile alır; özel logonun URL'si veya marka verisi kalıcı tarayıcı cache'ine yazılmaz. Lig/hesap değişiminde geçici blob URL iptal edilir. Ortak yüklenmiş uygulamanın simgesi ve yeni lig push bildiriminde nötr simge kullanılır. Lig içi marka ayarları ve teması bağımsızdır.
- Doğrudan lig yönetici tablosu INSERT/UPDATE/DELETE yetkileri istemci rollerinden kaldırıldı. Mevcut doğrulama yapan yönetici atama ve devir RPC'leri muhafaza edildi. Oyuncu kartlarında mevki ve tercih edilen ayak sorguları da seçili ligle filtrelenir.
- Gerçek test DB'de, rollback ile: aynı ligi oynayan/oynamayan üye maçın oyuncusuna tepki veren sentetik hesabın o lige ait görünen adını gördü; diğer ligdeki farklı adı veya herhangi bir tepkiyi görmedi. Başka lig adına tepki verme reddedildi. İlk yetenek ve maç değerlendirmesi ham oyları yalnız oy veren ve lig yöneticisi tarafından okunabildi; sıradan lig üyesi ve yabancı lig üyesi okuyamadı. Başka lig puan ve sıralama RPC'leri boş döndü. Kurucunun doğrudan yönetici tablo yazma izni yok. Doğrulanan RPC ile aynı lig üyesi yardımcı yönetici oldu ve ana yöneticilik devredildi; başka lig üyesinin atanması reddedildi. Diğer ligin ana yöneticiliği ve kurucu hakkı değişmedi (rollback; `supabase/tests/multi-league-admin-check.sql`).
- Storage RLS sentetik metadata testi: fotoğraf ve logo sadece yetkili lig üyesine, logo yazma sadece kurucuya; çapraz lig yazma ve eski public bucket'a yeni lig logosu yükleme reddedildi. Anonim erişim reddedildi. Gerçek medya dosyası yüklenmedi. Test betikleri `supabase/tests/multi-league-privacy-check.sql` ve `supabase/tests/multi-league-storage-check.sql` yalnız bu sentetik test verisine yöneliktir; üretimde çalıştırılmaz.
- 47 Node testi ve Vite build başarılı (ana paket boyutu uyarısı var). Mobil mock tarayıcıda yeni lig özel logosu blob URL ile yüklendi; public URL kullanılmadı, başka lig ve kurulu uygulama simgesi değişmedi, özel marka kalıcı cache'e yazılmadı. Aşama 4'ün önceki lig geçişi/üyelik/davet testleri tekrar geçti.
- İki yeni Edge işlevi yalnız ayrı Supabase test projesine konuşlandırıldı ve ACTIVE durumda. Cron kurulu değil, push dispatch yapılandırma tablosu boş; gerçek bildirim gönderilmedi. Edge endpoint uçtan uca gerçek oturumla henüz test edilmedi.

## Henüz tamamlanmayanlar

- Ayrı test projesine bağlanan güvenli web önizlemesi ve gerçek test cihazı kurulumu; iPhone/Android push, kapalı/açık tercih, çıkış ve yeniden giriş testleri. Üretim cron zamanlayıcıları sadece okunur kontrol edildi; test ortamında zaman kontrollü fonksiyonlar çağrıldı, gerçek cron veya push gönderilmedi.
- Tüm eski RPC izinlerinin kapsamlı regresyonu, yönetici değişimi RPC akışının tarayıcı uçtan uca testi, gerçek Storage API ve gerçek cihazla test. Tek kurulu uygulama manifesti ortak kalır; yeni liglerin özel logosu manifestte yayımlanmaz. Canlı öncesi yedek / regresyon.
- Yeni lig RPC'si yalnız test DB'de mevcut; gerçek kurulum açma bayrağı kapalı. Canlı EPP'ye hiçbir SQL veya deployment yapılmadı.

## Yayın koşulu
Tüm kalan kontroller geçmeden bu dalı birleştirmeyin, üretimde SQL dosyasını çalıştırmayın veya lig oluşturmayı etkinleştirmeyin.



## Canlı geçiş ön kontrolü (27 Aralık 2026)

- Canlı EPP tek lig, 45 oyuncu kaydı (39 aktif), 3 maç, 2 haftalık anket, 225 başlangıç ve 63 maç değerlendirmesi, 29 Auth hesabı, 12 fotoğraf ve 6 push aboneliği. 25 ilişki kontrolünde sıfır hatalı kayıt, doğrulanmış tek kurucu ve mükerrer üyelik/cihaz yok; tüm public tablolar RLS'li. Bunlar sadece-okuma sayımlarıdır, yedek değildir.
- Supabase organizasyon planı Free, mevcut bağlantıda otomatik veya dışarıya kaydedilmiş tam yedek doğrulanamadı. Üretim SQL'i çalıştırmadan önce güvenli yerel CLI yedeği ve ayrı Storage dosya yedeği gerekir. Auth ve Vault yapılandırması, cron, Edge işlevleri ve uygulama sürümü de geri dönüş planında korunmalı. Hassas yedek verisi GitHub'a/sohbete yüklenmemeli.
- Mevcut Vercel projesinin hazır v2.79 (main 4bf7ba1) sürümü geri dönüş adayıdır; uygulama geri dönüşü veritabanı geri dönüşü değildir.
- Yeni Vercel projesi açmadan yalnız `feature/multi-league-foundation` Preview ortamına sentetik test Supabase URL ve publishable key, `VITE_EPP_STAGING=true`, `VITE_MULTI_LEAGUE_ENABLED=true`, push/account false tanımlandı. Canlı ve genel preview değişkenleri değiştirilmedi. Test işareti yanlış backend varsa istemciyi kapatır; doğru ise sentetik legacy ligiyle çalışır ve test bannerı gösterir. Testte PWA kurulumu, push ve hesap silme kapalı. Üretimde bayraklar varsayılan olarak kapalı ve eski lig kimliği değişmedi. Üretim çoklu-lig push açıldığında mevcut PWA kurulum menüsü korunur.
- Üretim geçişi yedek doğrulaması ve gerçek tarayıcı/cihaz testi sonrasına kaldı, PR taslak ve main birleştirilmemiştir.


## Canlı geçiş — 28 Aralık 2026

- İlk üretim aşaması: v2.80, tek-lig uyumlu istemci yayınlandı; üretim çoklu lig/push/account özellik bayrakları kapalı kaldı.
- İkinci üretim aşaması kullanıcı tarafından onaylandı. Android'de alınan 2.1 MB veritabanı arşivi okuma kontrolünden ve 12 fotoğraf içeren 703 KB ZIP bütünlük kontrolünden geçmişti; ayrı ortama gerçek geri yükleme yapılmadı.
- Yedi SQL dosyası tek atomik migration içinde uygulandı: `20261227233702_multi_league_production_foundation_gated`. İlk denemede scheduling dosyasındaki dollar-quote yazımı nedeniyle PostgreSQL işlemi reddetti; sıfır şema değişikliği doğrulandı. Düzeltme, test ortamında scanner tanımını birebir yeniden oluşturup rollback ile kontrol edildikten sonra geçiş başarıyla tamamlandı.
- İşlem öncesi ve sonrası mevcut public ve EPP iç tabloları, Auth kullanıcıları, Storage nesne metadata'sı ve cron tanımlarının satır sayısı/içerik özetleri işlem içinde doğrulandı. 1 lig, 45 oyuncu, 3 maç, 225 ilk yetenek ve 63 maç oyu, 29 Auth hesabı, 12 fotoğraf, 6 aktif push aboneliği ve 5 aktif cron korundu. 39 lig ilişki/kimlik koruma trigger'ı etkin. Live founder gate=false; kurucu ve normal üye için kapalı oluşturma RPC'si reddedildi, lig listesi ve normal üyenin ham oy erişim sınırı doğrulandı.
- **Geçici uyumluluk:** üretimde `epp_push_subscriptions_endpoint_key UNIQUE(endpoint)` tekrar eklendi; ayrı test projesinde eski endpoint ve yeni (user_id, league_id, endpoint) upsert hedeflerinin ikisi de başarılı oldu (rollback). Bu kısıt birden fazla gerçek lig oluşturulmadan önce kaldırılmalı; lig oluşturma kapalı kaldığı sürece iki sürüm aynı mevcut cihazları kullanabilir. Yeni cihaz sahipliği tablosu ve lig bazlı unique kısıtı etkin.
- Edge işlevleri üretimde güncellendi: epp-account-actions v3, epp-push-dispatch v5. Önceki verify_jwt ayarları korundu; yeni kod kendi doğrulanmış token/dispatch-token kontrolünü yapar. Yetkisiz hesap çağrısı 401, yanlış origin 403, eksik/yanlış push token 401; gerçek üyeye test bildirimi gönderilmedi. Gerçek telefon bildirimi ve canlı üye oturumuyla tarayıcı testi halen yapılmadı.
- Bir sonraki kontrollü aşama: üretim istemci özellik bayrakları ve yeni lig oluşturma sunucu kapısı ancak son doğrulamadan sonra açılmalı. Oluşturma kapısı açılmadan geçici eski endpoint kısıtı kaldırılmalı. Eski istemci yeniden yükleme riski göz önünde bulundurulmalı; mevcut tüm verileri ve cron taşıma yapılandırmasını koru. Gerçek yeni lig oluşturulana kadar üretimde yalnız EPP ligi vardır.


### Son etkinleştirme — 28 Aralık 2026

- Kullanıcının onayladığı ikinci üretim aşaması kapsamında sadece Production ortamında `VITE_MULTI_LEAGUE_ENABLED=true`, `VITE_MULTI_LEAGUE_PUSH_ENABLED=true`, `VITE_MULTI_LEAGUE_ACCOUNT_ENABLED=true` tanımlandı. Staging preview ayarları değişmedi. v2.81 (main `dbac802`) üretim dağıtımı READY; gerçek genel adres HTTP 200, doğru Supabase projesi ve yeni lig RPC'leri pakette doğrulandı. Anonim tarayıcıda ana sayfa açıldı. 49/49 Node testi ve mock mobil çoklu lig/davet/ayrılma/bildirim rotası testi geçti.
- `20261227234626_multi_league_founder_activation`: atomik işlemde geçici endpoint-only unique kısıtı kaldırıldı, lig+hesap+endpoint tekilliği ve cihaz sahibi doğrulaması korundu, kurucu bayrağı açıldı. Normal üye RPC çağrısı reddedildi; doğrulanmış kurucu aynı işlemde geçici bir boş lig oluşturabildi, yönetici/marka sahibi oldu, iki ligi gördü, normal üye geçici ligi/markasını göremedi. Alt işlemin kasıtlı rollback'i ile test ligi bırakılmadı. Push aboneliklerinin içerik özetleri değişmedi. Aktif kurucu sayısı 1, kalıcı lig sayısı 1. 45 oyuncu, 3 maç, 225 ilk yetenek oyu, 63 maç oyu, 29 hesap, 12 fotoğraf, 6 aktif abonelik, 5 aktif cron ve 39 izolasyon guard'ı korundu. Son kontrol sırasında geçiş sonrası cron hatası ve yeni Vercel error/fatal log kaydı yoktu.
- Kullanıcı kendi hesabıyla ana ekran üstündeki + Yeni Lig formundan gerçek ikinci ligi oluşturabilir. Lig seçici ikinci üyelikle görünür. Eski v2.79 istemci açık kalmışsa cihaz bildirimlerini yeniden kaydetmek için uygulamayı yenilemesi gerekir; mevcut push kayıtları korunmuştur. Fiziksel iOS/Android teslimatı, gerçek üretim üyesinin tarayıcı giriş ve lig değiştirme deneyimi ve Android yedeğinin ayrı ortama tam geri yüklenmesi denenmedi; gerçek kullanıcıya test bildirimi gönderilmedi. Yeni lig oluştuktan sonra yalnız ilgili test üyeleriyle UI ve cihaz kontrolleri önerilir.
