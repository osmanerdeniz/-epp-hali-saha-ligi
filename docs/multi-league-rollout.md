# Çoklu lig geçişi — 1. aşama / güvenli temel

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

## Tespit edilen engeller / aşama 2
1. `players.auth_user_id` üzerinde iki genel unique kısıtı/index var. Bunları oyuncu üyeliği başına `(league_id,auth_user_id)` tekilliğine çevir. Davet talebi, oyuncu sahipliği, hesap ayrılma/silme ve profil fotoğrafı fonksiyonlarının birden çok üyelikte doğru ligi kullandığını doğrula.
2. Her alt kayıtta maç, oyuncu, dönem ve anketin aynı lige ait olduğu sunucuda doğrulanmalı. Örneğin mevcut match_players yazma politikası yalnızca maçın yönetici yetkisini doğruluyor, oyuncunun da aynı lige ait olması şartını açıkça içermiyor. Bu tür ilişkileri kısıtlarla veya güvenli trigger/RPC doğrulamalarıyla kapat.
3. `epp_push_subscriptions.endpoint` global unique; aynı cihazdaki birden fazla lig aboneliği, üye bazlı tercih, bildirimden doğru lige yönlendirme, abonelikten çıkma ve dağıtım fonksiyonu ayrı incelenmeli. Edge push dağıtım kodu sabit EPP ligi içeriyor.
4. Kurucu için yeni lig formu, tüm kullanıcılar için sunucudan doğrulanmış üyelik listesi ve lig seçimi; çıkış/girişte ve lig değişiminde eski veri, önbellek, route, form ve Realtime abonelikleri temizlenmeli.
5. Lig bazlı marka ve PWA/davet linkleri: manifest API'si halen sabit EPP; marka tablosu genel okunabilir. Üyelik modeli, anonim kayıt ekranının ihtiyaç duyduğu sınırlı marka alanlarından ayrı ele alınmalı. Profil fotoğrafı ve Storage izinleri lig bazında test edilmeli.
6. Lig seçimini kullanmayan sorgular (örn. tercih edilen mevki/ayak listesi) ve tüm veritabanı fonksiyonları, otomasyonları, cron işleri, bildirim/hesap edge işlevleri denetlenmeli.
7. Test veritabanı ile iki lig ve ortak kullanıcı, farklı lig admini, yetkisiz üye, kurucu, giriş yapmamış ziyaretçi senaryoları. Hem normal UI hem doğrudan API/RPC ile çapraz lig veri okuma/yazma reddi. Puanlar, kadrolar, maç yorumları, beğeniler, sıralama, ücret, anket, davet, bildirim, dosya erişimi ve yedekler ayrı ayrı test edilecek.
8. Üretim geçişinden önce yedek, mevcut lig veri sayıları ve geçmiş skor/puan tutarlılığı kontrolü; canlı geçişten önce test sürümü. Testler başarılı olmadan yeni lig açma RPC'si yayınlanmayacak ve private bayrak açılmayacak.

## Yayın koşulu
Aşama 2'nin tamamı geçmeden bu dalı birleştirmeyin veya SQL dosyasını üretimde çalıştırmayın.
