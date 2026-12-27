# Çoklu lig geçişi — 1–3. aşama / güvenli temel

**Durum:** Hazırlık dalı, canlıda etkin değil. Tek bir EPP liginden ikinci bir lig oluşturmadan önce bütün izolasyon kontrolleri tamamlanmalı.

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

## Henüz tamamlanmayanlar

- Hesap işlemleri Edge/UI bağlantısı; seçili lig ayrılma akışı ve global silme, çoklu-lig oturumu ve cihaz kayıtlarıyla tamamlanmalı.
- Bildirim endpoint tekilliği, cihaz bazlı lig abonelikleri, doğrulanmış hedefli push dağıtımı, bildirimden doğru lige yönlendirme, zamanlanmış işlemler.
- Lig bazlı manifest, Storage erişimi; ayrıntılı tüm RPC, RLS, puanlama, medya ve beğeni görünürlüğü testleri. Test tarayıcısında iki lig arasında geçiş ve canlı öncesi yedek / regresyon.
- Yeni lig RPC'si yalnız test DB'de mevcut; gerçek kurulum açma bayrağı kapalı. Canlı EPP'ye hiçbir SQL veya deployment yapılmadı.

## Yayın koşulu
Tüm kalan kontroller geçmeden bu dalı birleştirmeyin, üretimde SQL dosyasını çalıştırmayın veya lig oluşturmayı etkinleştirmeyin.


