# DONE! — Retro Arena

**Sürüm:** 1.0.0 · [Oyunu aç](https://srnahmet.github.io/done/) · [GitHub deposu](https://github.com/srnahmet/done)

Agile ekipleri için anime esintili, Türkçe kart oyunu. Frontend tamamen statiktir ve GitHub Pages'e uygundur. Oyun motoru klasik 108 kartlık UNO davranışını esas alır; 11 oyuncu, iki deste ve 5 kart başlangıç özel masa seçenekleridir.

## Yerelde çalıştırma

Node.js 24 ile:

```sh
npm ci
npm run dev
```

Tarayıcıda `http://localhost:5173` açılır. **Masayı kur → Provayı aç** ile Supabase olmadan gerçek kurallarla botlara karşı oynanabilir. Prova yalnızca açık sayfanın belleğindedir. **Masayı yönet** ile oyuncu olmayan ortak ekran da denenebilir.

```sh
npm test
npm run build
npm run preview
```

## Bu sürüm

- Anime esintili menü, duyarlı telefon arayüzü, ortak ekran ve oyuncunun özel eli.
- Aynı sekmeyi yenileyince mevcut misafir kimliğiyle masaya otomatik dönüş. Bunun için yalnızca masa kodu SessionStorage'da tutulur; fotoğraflar geri yüklenmez. Başka bir masanın QR daveti açılırsa davet önceliklidir. Açıkça ayrılınca dönüş kaydı silinir.
- **Klasik / Masa görünümü** seçimi: lobide ve oyunda açılabilen oval masa, çevresinde oyuncu fotoğrafları veya isimleri, sıra vurgusu ve kart hareketi. Her cihaz kendi görünümünü seçer; geçiş oyunu veya karakter seçimini sıfırlamaz. Oyuncu kendi ekranında masanın altına yerleşir. Kalabalık telefon masası, isimleri küçültmek yerine dikeyde uzar.
- 1–10 botla yerel prova; yönetici modunda en az iki bot.
- Renk/sayı/sembol eşleştirme, tek kart çekme, çekilen kartı oynama/pas, Reverse, Skip, +2, Wild, +4 ve itiraz.
- +4 blöfü engellenmez; itirazı sunucu kuralları çözer. İtiraz edilen el yalnızca itiraz eden oyuncuya açılır.
- UNO bildirimi, yakalama penceresi, deste yenileme, el sonu puanı ve rövanş. 500 puan hedefi seçilebilir.
- İsteğe bağlı ve tekil karakter seçimi; fotoğrafsız oyuncuda yalnız isim. Fotoğraflar kare ortalama kırpmayla hazırlanır.
- +4 VS, Reverse, Skip, itiraz ve zafer sahneleri. Ses isteğe bağlıdır. Azaltılmış hareket tercihi desteklenir.
- Oyun başladıktan 30 saniye sonra ilk terlik hazır olur; her oyuncu 30 saniyede bir başka oyuncuya terlik atabilir. Sıra kendisinde olmak zorunda değildir. Aynı hedefe aralarında en fazla 3 saniye olan atışlar `×2`, `×3` biçiminde birleşir. Hedefin ekranı kısa süre sallanır; azaltılmış harekette uçuş/sallanma kaldırılır, isabet bildirimi kalır. Ortak ekrandaki yönetici terlik atmaz.
- En çok **terlik yiyen** oyuncu el sonunda **Terlik Şampiyonu** olur; eşitlikte unvan paylaşılır, hiç atış yoksa şampiyon seçilmez. Atılan ve alınan terlikler ayrı sayılır. UNO skoru, sırası, çekilen kartı ve +4/UNO itiraz pencereleri değişmez. Tek el rövanşında terlik toplamları sıfırlanır; 500 puan maçında maç sonuna kadar korunur.
- Supabase Edge Function, özel şema, atomik sürüm kontrolü ve özel Realtime kanallarıyla çevrimiçi masa. Masa yöneticisi ve oyuncular ayrı cihazlardan bağlanabilir.

## Supabase kurulumu

DONE! ayrı Supabase projesini kullanır: `udtipvjukdcdhaluvjwz` (**DONE! Retro Arena**). Vampir Köylü projesi değiştirilmedi. Misafir girişi etkin, Realtime herkese açık kanallar kapalı ve `done-game` yayımlanmış durumdadır. Aşağıdaki adımlar başka bir projeye kurulum içindir.

1. Authentication ayarlarında **Anonymous Sign-ins** etkinleştirin. Üretimde Auth hız sınırlarını yapılandırın.
2. `supabase/migrations/` altındaki SQL dosyalarını ad sırasıyla uygulayın. İkinci migration erişim yardımcısını özel şemaya taşır ve saatlik oda temizliğini kurar. `done_private` şemasını Data API'ye açmayın.
3. Realtime ayarlarında **Allow public access** kapatın. Fotoğraf kanalı INSERT politikası yalnızca yöneticiye izin verir. Oyuncular fotoğrafları yalnızca yetkili masa kanalı üzerinden alır.
4. Supabase CLI ile aşağıdaki Edge Function'ı yayımlayın:

```sh
supabase login
supabase link --project-ref PROJE_KIMLIGI
supabase functions deploy done-game
```

`verify_jwt=false`, JWT'yi atlamak değildir: fonksiyon her istekte tokenı `auth.getUser()` ile doğrular. Fonksiyonun `SUPABASE_SERVICE_ROLE_KEY` değeri yalnızca Supabase'in sunucu ortamında kullanılır; frontend'e eklenmez.

5. `.env.example` dosyasını `.env.local` olarak kopyalayıp `VITE_SUPABASE_URL` ve `VITE_SUPABASE_PUBLISHABLE_KEY` girin. Kaynakta eski projeye otomatik dönüş yoktur.
6. Frontend'i yeniden derleyin. İki farklı tarayıcı/cihazla çevrimiçi kabul testlerini yapın.

Oyun durumu özel şemadaki JSON kaydıdır. Edge Function ortak TypeScript motorunu çalıştırır ve sürümü karşılaştırarak tek işlemde günceller. Eşzamanlı karakter seçiminin kaybeden isteği güncel kayıt üzerinde yeniden doğrulanır. Çift/eski oyun hamlesi reddedilir. Realtime yalnızca sürüm bildirimi taşır; her istemci kendisine özel görünümü alır. Sekiz saniyelik yedek durum sorgusu ve tekrar odaklanınca eşitleme vardır.

Terlikler de sunucuda doğrulanır: 30 saniyelik süre istemci saatiyle veya sayfa yenilemeyle atlanamaz. Eşzamanlı atışlar atomik sürüm kontrolüyle birleştirilir. Ayrı `gameVersion`, terlik olaylarının bekleyen bir UNO hamlesini eskimiş saymasını engeller. Aynı UNO sürümüyle ikinci hamle hâlâ reddedilir. Terlik güncellemesinde yeni SQL migration gerekmez; ortak motorla birlikte `done-game` Edge Function yeniden yayımlanmalıdır. Yerel provada botlar da 30 saniyede bir rastgele birine terlik atar.

## Fotoğraf oturumunun sınırları

Fotoğraf dosyaları veya base64 içerikleri oyun veritabanına, Storage'a, LocalStorage'a, SessionStorage'a, IndexedDB'ye ya da uygulama günlüklerine yazılmaz. Tarayıcı belleğinde küçültülür; doğrudan **istemci Broadcast** üzerinden özel kanala gönderilir. Canlı WebSocket ve katılınmış kanal yoksa fotoğraf gönderimi yapılmaz; SDK'nin HTTP yedeğine düşmesi önlenir. Bağlantı geri gelince alıcılar fotoğrafları kaynak sekmeden yeniden ister. Fotoğrafları veritabanı Broadcast fonksiyonuyla göndermeyin.

Veritabanında yalnızca rastgele karakter ID'leri, oyuncunun seçimi ve fotoğraf oturumunun sona erme zamanı bulunur. Görüntüler DOM'da data URL olarak kullanılır; uygulama medya önbelleği veya service worker kurmaz. Başka bir cihaz bu sayfaya yeni katıldığında açık yönetici sekmesinden fotoğrafları yeniden ister.

**Kaynak oturum fotoğrafları yükleyen sekmedir**, kalıcı Supabase giriş oturumu değildir. Yönetici sekmesinin yenilenmesi fotoğrafları kaybettirir. Kullanıcı masadan ayrılırsa uygulamadaki referanslar kaldırılır. Diğer açık cihazlar son doğrulanmış canlı mesajdan yaklaşık 15–16 saniye sonra fotoğrafları kaldırır; askıya alınmış sekme geri görünür olduğunda yeniden doğrulamadan önce süresi dolan fotoğrafları kaldırır. Tarayıcı kapanışı bütün cihazlarda anında algılanamaz. Bu, uygulama düzeyinde geçici tutmadır; işletim sistemi belleğinin güvenli silinmesi veya kullanıcıların ekran görüntülerinin silinmesi garantisi değildir.

Fotoğraf menüsü şu an kare ortadan kırpar; elle kırpma editörü henüz eklenmedi. Lobide ekleme/kaldırma yapılabilir; oyun sırasında seçimler değişmez. Fotoğraf kaybolsa da oyun isimlerle devam eder.

## GitHub Pages

`.github/workflows/pages.yml`, `main` dalına gönderimde test ve derleme sonrası `dist/` çıktısını yayımlar. GitHub deposunda Settings → Pages → Source: **GitHub Actions** seçin.

Yayın ön kontrolü, Supabase URL'si veya publishable anahtar yoksa derlemeyi durdurur. Böylece eksik ayarlarla yalnızca demo sunan bir paket canlıya çıkmaz. Yerel `npm run build` demo/prova amacıyla bağlantısız çalışabilir. Yazı tipleri uygulama paketinde sunulur; Google Fonts bağlantısı gerekmez.

Repository Variables'a şu iki açık istemci değerini ekleyin:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

Vite `base: './'` ve `?oda=ABC123` bağlantıları sayesinde repo alt yolunda ve QR ile doğrudan açılışta çalışır. Service-role anahtarı GitHub frontend build değişkenlerine eklenmez. GitHub Pages yayını Edge Function veya SQL migration'ını kendiliğinden uygulamaz.

## Kabul kontrolleri

- İki ayrı misafir kimliği ve oyuncu olmayan bir yöneticiyle oda oluşturma, QR/davet, hazırlık ve başlatma.
- Yönetici ekranında ve başka oyuncunun yanıtında gizli kartların bulunmaması.
- İki oyuncunun aynı karakteri aynı anda seçmesi; yalnızca birinin kazanması.
- Sonradan katılan cihazın fotoğrafları alması; farklı odanın fotoğrafları alamaması.
- Telefon arka plana alınıp döndüğünde durum ve fotoğraf süresinin doğrulanması.
- Yönetici sekmesini yenileme/kapatma; fotoğrafların kaldırılması ve oyunun isimlerle devamı.
- +4 doğru/haksız itiraz, son kartta ceza ve puan, UNO yakalama, tekrar gönderilen hamle, bağlantıdan dönüş ve rövanş.
- Android Chrome ve iPhone Safari'de dar ekran/dokunma; ortak ekranda 11 oyuncu.

## Mevcut sınırlamalar

6 Aralık 2026 doğrulaması: 40 otomatik test ve üretim derlemesi başarılı. Canlı Supabase'de dört bağımsız misafir kimliğiyle üyelik ve veri erişimi, eşzamanlı karakter seçimi, özel fotoğraf kanalı, terlik süresi/sayacı, 124 hamlelik tam el, puanlama ve rövanş kontrol edildi. GitHub Pages üzerindeki ortak ekrana iki ayrı misafir bağlanarak karakter fotoğrafı aktarımı, hazırlık ve oyun başlatma da doğrulandı. Deneme fotoğrafı veritabanı oyun kaydında veya `realtime.messages` içinde bulunmadı.

Android Chrome ve iPhone Safari'nin fiziksel cihaz kabul kontrolleri ayrıca yapılmalıdır. Yönetici devri, aktif oyundan oyuncu çıkarma, bağlantısı kopan oyuncuya otomatik hamle ve sesli sohbet bu sürümde yoktur. Oyun sırasında bir oyuncu dönmezse oyun onun sırasında bekler; yönetici masayı kapatabilir. Animasyonlar istemciye olay ulaştığında başlar; cihazlar arasında kare düzeyinde senkronizasyon vaat edilmez.

Oda verileri için `done_cleanup()` 24 saat etkinlik olmayan masaları siler. `done-room-retention` zamanlayıcısı saatte bir, 17. dakikada çalışır. Bu fonksiyon Auth hesaplarını veya sağlayıcı günlüklerini silmez. Fotoğraf temizliği bu işe bağlı değildir. Yerel erişim notları `.private/` altında tutulur ve Git'e dahil edilmez.
