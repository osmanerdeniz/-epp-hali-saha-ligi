# EPP Halı Saha Ligi — başlangıç projesi

Bu paket, gerçek yayına hazır tamamlanmış ürün değil; Supabase bağlantısı ve ilk arayüz için başlangıç iskeletidir.

## Gerekenler
- Node.js 20 veya üzeri
- Supabase projesi

## Kurulum
1. Paketi bilgisayarda klasöre çıkarın.
2. Klasör içinde `.env.example` dosyasını `.env` olarak kopyalayın.
3. `.env` içindeki `VITE_SUPABASE_URL` alanına `https://<project-ref>.supabase.co` biçimindeki kök proje adresini yazın. `/rest/v1/` eklemeyin.
4. `VITE_SUPABASE_PUBLISHABLE_KEY` alanına Supabase Publishable Key'i yazın.
5. Terminalde `npm install`, sonra `npm run dev` komutlarını çalıştırın.

## Güvenlik
- Publishable key tarayıcıda kullanılmak içindir; veritabanı erişimi RLS politikalarıyla korunmalıdır.
- `service_role` veya `sb_secret_` anahtarlarını asla tarayıcıya, Git deposuna veya sohbet mesajına koymayın.
- Yönetici giriş ekranı Supabase Auth e-posta/şifre yöntemine bağlıdır. Henüz PIN tabanlı oyuncu girişi değildir.
- Oyuncu listeleme/ekleme işlemi, mevcut `players` tablosunun gerçek sütun adları doğrulandıktan sonra tamamlanmalıdır.
- SQL şemanızın yedeğini almadan tablo/politika silme veya değiştirme işlemi yapmayın.
