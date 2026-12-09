# BIDMAN Workspace: Kurulum Rehberi

Bu rehber uygulamayı önce kendi bilgisayarında çalıştırmanı, sonra kendi alan adınla internete açmanı adım adım anlatır. Toplam süre yaklaşık 1 saat.

## Neye ihtiyacın var

| Servis | Ne işe yarar | Maliyet |
|---|---|---|
| **Supabase** (supabase.com) | Veritabanı ve kullanıcı girişi | Başlangıç için ücretsiz plan yeterli |
| **Anthropic Console** (console.anthropic.com) | AI özellikleri için API anahtarı | Kullandıkça öde. Kredi yükleyip limit koyabilirsin |
| **GitHub** (github.com) | Kodun saklandığı yer | Ücretsiz |
| **Vercel** (vercel.com) | Uygulamayı internette yayınlar | Ücretsiz Hobby planı deneme için yeterli. Ticari kullanımda Pro plan gerekebilir |
| **Alan adı** | Örneğin app.bidman.co.uk | Yıllık küçük bir ücret |

Bilgisayarında **Node.js** (sürüm 18 veya üstü) ve **Claude Code** kurulu olmalı.

---

## 1. Projeyi aç

1. `bidman-app.zip` dosyasını bir klasöre çıkar, örneğin `Belgeler/bidman-app`.
2. Terminali aç ve klasöre gir:
   ```bash
   cd ~/Documents/bidman-app
   npm install
   ```
3. Claude Code'u bu klasörde başlat:
   ```bash
   claude
   ```
   Claude Code, klasördeki `CLAUDE.md` dosyasını okuyarak projenin yapısını ve kurallarını otomatik öğrenir.

## 2. Supabase'i kur

1. supabase.com'da hesap aç ve **New project** de. Bölge olarak **London (eu-west-2)** seç. Veritabanı şifresini bir yere not et.
2. Sol menüden **SQL Editor > New query** aç. `supabase/migrations/0001_init.sql` dosyasının tamamını yapıştır ve **Run** de. Bu adım tabloları ve güvenlik kurallarını oluşturur.
3. **Authentication > Users > Add user > Create new user** ile kendi hesabını oluştur. E-postanı ve güçlü bir şifre gir, **Auto Confirm User** kutusunu işaretle.
4. Kendini yönetici yap. SQL Editor'de şunu çalıştır (e-postanı yaz):
   ```sql
   update public.profiles set role = 'admin' where email = 'senin@epostan.com';
   ```
5. **Authentication > Providers > Email** bölümünde **Allow new users to sign up** seçeneğini kapat. Böylece sadece senin davet ettiğin kişiler hesap açabilir.
6. **Authentication > URL Configuration**:
   - Site URL: şimdilik `http://localhost:3000`
   - Redirect URLs: `http://localhost:3000/auth/callback`
7. **Project Settings > API** sayfasından üç değeri kopyala: Project URL, anon public key ve service_role key. **service_role anahtarını kimseyle paylaşma.** Bu anahtar tüm verilere erişim sağlar.

## 3. Anthropic API anahtarı

1. console.anthropic.com'da hesap aç ve kredi yükle.
2. **Settings > Limits** bölümünden aylık harcama limiti koy, böylece sürpriz fatura olmaz.
3. **API Keys > Create Key** ile bir anahtar oluştur ve kopyala.

## 4. Ortam değişkenleri

Proje klasöründe `.env.example` dosyasını kopyalayıp adını `.env.local` yap ve değerleri doldur:

```
NEXT_PUBLIC_SUPABASE_URL=...        (Project URL)
NEXT_PUBLIC_SUPABASE_ANON_KEY=...   (anon public key)
SUPABASE_SERVICE_ROLE_KEY=...       (service_role key)
ANTHROPIC_API_KEY=...
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

`.env.local` dosyası `.gitignore` içinde, yani GitHub'a gönderilmez. Bu dosyayı asla paylaşma.

## 5. Bilgisayarında çalıştır

```bash
npm run dev
```

Tarayıcıda http://localhost:3000 adresini aç ve 2. adımda oluşturduğun hesapla giriş yap. Bir test ihalesi ekleyip AI özelliklerini dene.

## 6. İnternete aç (Vercel + alan adı)

1. GitHub'da **private** (gizli) bir depo oluştur ve kodu gönder. Bunu Claude Code'a yaptırabilirsin: *"Bu projeyi git ile başlat ve GitHub'daki bidman-app adlı private depoma gönder."*
2. vercel.com'da GitHub ile giriş yap, **Add New > Project** de ve depoyu seç.
3. **Environment Variables** bölümüne `.env.local` dosyasındaki değişkenlerin hepsini ekle. `NEXT_PUBLIC_SITE_URL` değerini canlı adresin olarak yaz, örneğin `https://app.bidman.co.uk`.
4. **Deploy** de.
5. **Settings > Domains** bölümünden alan adını ekle. Vercel, alan adı sağlayıcına girmen gereken DNS kaydını gösterir.
6. Supabase'e dön: **Authentication > URL Configuration** bölümünde Site URL'yi canlı adresinle değiştir ve Redirect URLs listesine `https://app.bidman.co.uk/auth/callback` adresini ekle.

## 7. Müşteri portalı

1. Uygulamada **Clients** sayfasına git, müşteriyi ekle ve ihaleleri bu müşteriye bağla.
2. Müşterinin kartındaki **Invite to portal** ile davet gönder.
3. Müşteri e-postadaki linke tıklar, şifresini belirler ve sadece kendi ihalelerinin durum raporunu görür.
4. Müşteriler senin notlarını, AI tavsiyelerini, cevap metinlerini ve diğer müşterilerin ihalelerini **göremez.** Bu kısıt veritabanı seviyesinde kilitli.

Supabase'in ücretsiz e-posta servisinin saatlik gönderim limiti düşük. Çok sayıda davet göndereceksen **Project Settings > Authentication > SMTP** bölümünden kendi e-posta servisini bağla (örneğin Resend).

## 8. Claude Code ile geliştirmeye devam

Projeyi açtıktan sonra Claude Code'a doğrudan şöyle şeyler söyleyebilirsin:

- *"İhale dokümanlarını PDF olarak yükleyebileyim, AI compliance listesini doğrudan dosyadan çıkarsın."*
- *"Deadline'a 7 gün ve 2 gün kala bana e-posta hatırlatması gelsin."*
- *"Müşteriler portalda eksik belgeleri yükleyebilsin."*
- *"Dashboard'a aylık kazanma oranı grafiği ekle."*

Her değişiklikten sonra `npm run build` komutunun hatasız çalıştığından emin ol, sonra GitHub'a gönder. Vercel yeni sürümü otomatik olarak yayınlar.

## Güvenlik notları

- Turney Landscapes'e ait gizli ihale verilerini veya lisanslı kaynakları bu sisteme yükleme. BIDMAN'i kendi müşterilerin için kullan.
- Uygulama herkese açık kayıt almaz. Sadece senin oluşturduğun ya da davet ettiğin hesaplar giriş yapabilir.
- API anahtarlarını sadece `.env.local` dosyasında ve Vercel'in ortam değişkenlerinde tut.
