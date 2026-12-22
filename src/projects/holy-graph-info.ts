// What the Holy Graph's data doesn't say about a project (holy-graph.ts): solo or team, the language
// it's written in, and what it asks for in a sentence, in Turkish. Kept here rather than on our server:
// it hardly ever changes, and the card then has nothing to wait for.
// Each project: slug: [team, language, summary].
//  - team: '' = solo, 'T' = a team whose size we haven't checked, '2–3' = its size, '?' = we don't know.
//  - language: '' = we don't know (the card leaves it out), 'Serbest' = your choice.

type Row = [team: string, language: string, about: string];

export interface ProjectInfo {
  /** "Solo", "Takım", "Takım · 2–3 kişi", or '' when we don't know. */
  team: string;
  /** For the graph itself, where there's little room: "Solo", "Takım" or "2–3 kişi". */
  shortTeam: string;
  /** A team, but we don't know of how many. */
  sizeMissing?: true;
  language: string;
  about: string;
}

const CPP = 'C++98';
const ANY = 'Serbest';
const KERNEL = 'Serbest + Assembly';

const AGENT_SMITH: Row = ['2–3', 'Python', 'Kod yazıp sandbox’ta çalıştıran ve hatasını kendi düzelten bir yapay zekâ ajanı.'];
const RAG: Row = ['', 'Python', 'Bir kod deposu hakkındaki soruları, ilgili dosyaları bulup kaynak göstererek cevaplayan sistem.'];
const CALL_ME: Row = ['', 'Python', 'Doğal dildeki isteği, küçük bir LLM ile geçerli JSON fonksiyon çağrısına çevir.'];
const B2B: Row = ['', 'Linux, Bash', 'Sanal makinede güvenli bir Linux sunucusu kur: bölümler, sudo, SSH ve güvenlik duvarı.'];

const PROJECTS: Record<string, Row> = {
  // ---------- Common Core ----------
  '42cursus-libft': ['', 'C', 'C standart kütüphanesinin temel fonksiyonlarını yeniden yaz, kendi kütüphaneni oluştur.'],
  '42cursus-ft_printf': ['', 'C', 'printf’i baştan yaz, değişken sayıda argümanla çalışmayı öğren.'],
  '42cursus-get_next_line': ['', 'C', 'Bir dosyayı her çağrıda bir satır döndürecek şekilde oku.'],
  born2beroot: B2B,
  '42next-born2beroot': B2B,
  '42cursus-push_swap': ['', 'C', 'İki stack ve sınırlı komutla sayıları en az hamlede sırala.'],
  '42next-push_swap': ['2', 'C', 'İki stack ve sınırlı komutla sayıları en az hamlede sırala.'],
  'a-maze-ing': ['2', 'Python', 'Verilen kurallara uyan labirentler üret ve ekranda göster.'],
  'python-module-00': ['', 'Python', 'Python’a giriş: değişkenler, fonksiyonlar, döngüler.'],
  'python-module-01': ['', 'Python', 'Sınıflar ve nesnelerle nesne yönelimli programlamaya giriş.'],
  'python-module-02': ['', 'Python', 'Hata yakalama: try/except ve kendi hata sınıfların.'],
  'python-module-03': ['', 'Python', 'Liste, sözlük, küme, tuple gibi veri yapılarıyla veri işle.'],
  'python-module-04': ['', 'Python', 'Dosya okuma yazma ve veri akışlarını güvenle yönetme.'],
  'python-module-05': ['', 'Python', 'Soyut sınıflar ve polimorfizm ile veri işleyen sistemler yaz.'],
  'python-module-05-bis': ['', 'Python', 'Sanal ortam, pip ve Poetry ile düzgün paketlenmiş bir proje kur.'],
  'python-module-06': ['', 'Python', 'import sistemi: paketler, __init__.py ve döngüsel import sorunları.'],
  'python-module-06-bis': ['', 'Python', 'Soyut sınıflar, Protocol ve temel tasarım desenleri.'],
  'python-module-07': ['', 'Python', 'Soyut sınıf ve arayüzlerle modüler bir kart oyunu sistemi.'],
  'python-module-08': ['', 'Python', 'Sanal ortam, paket yönetimi ve ortam değişkenleri.'],
  'python-module-09': ['', 'Python', 'Pydantic ile veri modelleri ve doğrulama kuralları yaz.'],
  'python-module-10': ['', 'Python', 'Fonksiyonel programlama: lambda, closure, functools ve decorator.'],
  'call-me-maybe': CALL_ME,
  '42cursus-call-me-maybe': CALL_ME,
  codexion: ['', 'C', 'Thread ve mutex ile sınırlı kaynağı paylaşan kodlayıcıların simülasyonu.'],
  'fly-in': ['', 'Python', 'Drone filosunu kapasite kurallarına uyarak hedefe en az turda ulaştır.'],
  netpractice: ['', 'Kod yok', '10 seviyelik ağ bulmacası: IP, subnet ve yönlendirme ayarlarını düzelt.'],
  'rag-against-the-machine': RAG,
  '42cursus-rag-against-the-machine': RAG,
  'pac-man': ['2', 'Python', 'Menüsü, seviyeleri ve skor tablosu olan, paketlenmiş bir Pac-Man oyunu.'],
  inception: ['', 'Docker, Bash', 'Docker Compose ile NGINX, WordPress ve MariaDB’den oluşan bir altyapı kur.'],
  'the-answer-protocol': ['2–3', 'C, C++, Rust, Go veya Zig', 'Çok oyunculu metin macerası: TCP sunucusu, terminal ve grafik istemcileri.'],
  'agent-smith': AGENT_SMITH,
  '42cursus-agent-smith': AGENT_SMITH,
  tree_nity: ['2–3', 'C++ veya Go', 'Kafka benzeri bir mesaj kuyruğu: topic, producer ve consumer.'],
  ft_transcendence: ['4–5', ANY, 'Takımın seçtiği konuda, modüllerle puan toplanan eksiksiz bir web uygulaması.'],
  '42_collaborative_resume': ['', 'Kod yok', 'Bir arkadaşınla karşılıklı görüşme yapıp güçlü yönlerinizi anlatan CV’ler hazırlayın.'],
  pipex: ['', 'C', 'Shell’deki pipe ve yönlendirmeleri kendi programınla yap.'],
  minitalk: ['', 'C', 'İki program arasında sadece UNIX sinyalleriyle mesaj gönder.'],
  so_long: ['', 'C', 'MiniLibX ile küçük bir 2D oyun: eşyaları topla, çıkışa ulaş.'],
  '42cursus-fdf': ['', 'C', 'Yükseklik haritasını 3 boyutlu tel kafes olarak çiz.'],
  '42cursus-fract-ol': ['', 'C', 'Mandelbrot ve Julia fraktallarını çiz, içlerine yakınlaş.'],
  '42cursus-philosophers': ['', 'C', 'Yemek yiyen filozoflar: thread ve mutex ile kimse aç kalmasın.'],
  '42cursus-minishell': ['2', 'C', 'Bash benzeri küçük bir shell yaz: komut, pipe, yönlendirme, sinyal.'],
  cub3d: ['2', 'C', 'Raycasting ile Wolfenstein 3D tarzı bir labirent görünümü çiz.'],
  minirt: ['2', 'C', 'Işın izleme ile küre, düzlem ve silindirden oluşan 3D sahneler çiz.'],
  webserv: ['2–3', CPP, 'Tarayıcıyla çalışan kendi HTTP sunucunu yaz.'],
  ft_irc: ['2–3', CPP, 'Gerçek bir IRC istemcisiyle çalışan sohbet sunucusu yaz.'],
  'cpp-module-00': ['', CPP, 'C++’a giriş: sınıflar, üye fonksiyonlar, akışlar.'],
  'cpp-module-01': ['', CPP, 'Bellek ayırma, referanslar ve üye işaretçileri.'],
  'cpp-module-02': ['', CPP, 'Operatör aşırı yükleme ve Orthodox Canonical sınıflar.'],
  'cpp-module-03': ['', CPP, 'Sınıflar arasında kalıtım.'],
  'cpp-module-04': ['', CPP, 'Polimorfizm, soyut sınıflar ve arayüzler.'],
  'cpp-module-05': ['', CPP, 'try/catch ve exception’lar.'],
  'cpp-module-06': ['', CPP, 'C++ tür dönüşümleri (cast).'],
  'cpp-module-07': ['', CPP, 'Template’ler.'],
  'cpp-module-08': ['', CPP, 'Template container’lar, iterator’lar ve algoritmalar.'],
  'cpp-module-09': ['', CPP, 'STL container’larıyla küçük problemler çöz.'],
  '42next-exam-rank-02': ['', '', 'Okulda, internetsiz ve tek başına girilen sınav.'],
  '42next-exam-rank-03': ['', '', 'Okulda, internetsiz ve tek başına girilen sınav.'],
  '42next-exam-rank-04': ['', '', 'Okulda, internetsiz ve tek başına girilen sınav.'],
  '42next-exam-rank-05': ['', '', 'Okulda, internetsiz ve tek başına girilen sınav.'],
  '42next-exam-rank-06': ['', '', 'Okulda, internetsiz ve tek başına girilen sınav.'],
  'exam-rank-02': ['', '', 'Okulda, internetsiz ve tek başına girilen sınav.'],
  'exam-rank-03': ['', '', 'Okulda, internetsiz ve tek başına girilen sınav.'],
  'exam-rank-04': ['', '', 'Okulda, internetsiz ve tek başına girilen sınav.'],
  'exam-rank-05': ['', '', 'Okulda, internetsiz ve tek başına girilen sınav.'],
  'exam-rank-06': ['', '', 'Okulda, internetsiz ve tek başına girilen sınav.'],

  // ---------- Unix ----------
  '42cursus-42sh': ['T', 'C', 'Minishell’in büyüğü: takım hâlinde eksiksiz bir shell.'],
  '42cursus-ft_ls': ['', 'C', 'ls komutunu yeniden yaz.'],
  '42cursus-ft_select': ['', 'C', 'Termcaps ile terminalde seçim yapılan bir arayüz.'],
  '42cursus-ft_script': ['', 'C', 'script komutunu yeniden yaz: terminal oturumunu kaydet.'],
  '42cursus-malloc': ['', 'C', 'malloc, free ve realloc’u kendin yaz.'],
  nm: ['', 'C', 'nm komutunu yeniden yaz: çalıştırılabilir dosyanın sembollerini listele.'],
  '42cursus-strace': ['', 'C', 'strace’i yeniden yaz: bir programın sistem çağrılarını göster.'],
  '42cursus-dr-quine': ['', 'C ve Assembly', 'Kendi kaynak kodunu çıktı olarak veren programlar yaz.'],
  '42cursus-lem-ipc': ['', 'C', 'Paylaşımlı bellek, semafor ve mesaj kuyruğuyla süreçler arası bir oyun.'],
  '42cursus-taskmaster': ['T', ANY, 'supervisor benzeri, süreçleri başlatan ve izleyen bir program.'],
  '42cursus-matt-daemon': ['T', 'C++', 'Bir portu dinleyen ve gelenleri kaydeden bir daemon.'],
  '42cursus-corewar': ['T', 'C', 'Programların savaştığı sanal arena: sanal makine ve assembler yaz.'],
  '42cursus-zappy': ['T', '', 'Ağ üzerinden çok oyunculu oyun: sunucu, grafik istemci ve yapay zekâ oyuncu.'],
  libasm: ['', 'Assembly', 'Birkaç C kütüphane fonksiyonunu 64-bit assembly ile yaz.'],
  b: ['', '', 'C’nin atası olan B dili için bir derleyici yaz.'],
  cc1: ['T', '', 'Kendi C derleyicini yaz.'],
  ft_lex: ['', '', 'lex’i yeniden yaz: düzenli ifadelerden sözcük çözümleyici üret.'],
  ft_yacc: ['', '', 'yacc’ı yeniden yaz: gramerden ayrıştırıcı üret.'],
  ft_kleene: ['', '', 'Otomatlar ve biçimsel diller üzerinden dil teorisini uygula.'],

  // ---------- Kernel ----------
  '42cursus-ft_linux': ['', 'Linux, Bash', 'Kendi Linux dağıtımını sıfırdan derleyip kur.'],
  '42cursus-little-penguin-1': ['', 'C', 'Linux çekirdeği için küçük modül ve yama görevleri.'],
  '42cursus-process-and-memory': ['', 'C', 'Linux çekirdeğine süreç bilgisi veren kendi sistem çağrını ekle.'],
  '42cursus-drivers-and-interrupts': ['', 'C', 'Linux çekirdeği için klavye sürücüsü yaz.'],
  '42cursus-filesystem': ['T', 'C', 'Linux çekirdeği için kendi dosya sistemini yaz.'],
  '42cursus-userspace_digressions': ['T', '', 'Linux’ta ilk çalışan programı (init) kendin yaz.'],
  '42cursus-kfs-1': ['T', KERNEL, 'Sıfırdan çekirdek 1: GRUB ile açılan, ekrana yazan bir kernel.'],
  '42cursus-kfs-2': ['T', KERNEL, 'Sıfırdan çekirdek 2: GDT ve kernel stack’i kur.'],
  '42cursus-kfs-3': ['T', KERNEL, 'Sıfırdan çekirdek 3: bellek yönetimi ve sayfalama.'],
  '42cursus-kfs-4': ['T', KERNEL, 'Sıfırdan çekirdek 4: kesmeler ve Interrupt Descriptor Table.'],
  '42cursus-kfs-5': ['T', KERNEL, 'Sıfırdan çekirdek 5: süreç yönetimi.'],
  '42cursus-kfs-6': ['T', KERNEL, 'Sıfırdan çekirdek 6: dosya sistemi.'],
  '42cursus-kfs-7': ['T', KERNEL, 'Sıfırdan çekirdek 7: sistem çağrıları, kullanıcılar ve soketler.'],
  '42cursus-kfs-8': ['T', KERNEL, 'Sıfırdan çekirdek 8: çekirdek modülleri.'],
  '42cursus-kfs-9': ['T', KERNEL, 'Sıfırdan çekirdek 9: ELF dosyalarını okuyup çalıştır.'],
  '42cursus-kfs-x': ['T', KERNEL, 'Çekirdek serisinin finali: her şeyi birleştirip tam bir ortam kur.'],

  // ---------- Security ----------
  '42cursus-snow-crash': ['T', 'Kod yok', 'Sanal makinede güvenlik açıklarını bularak seviye seviye ilerle.'],
  '42cursus-darkly': ['T', 'Kod yok', 'Bilerek açık bırakılmış bir web sitesindeki güvenlik açıklarını bul.'],
  '42cursus-rainfall': ['T', 'Kod yok', 'Snow Crash’in devamı: programlardaki bellek açıklarını kullan.'],
  '42cursus-override': ['T', 'Kod yok', 'Rainfall’un zoru: korumaları açık programlardaki açıkları kullan.'],
  '42cursus-boot2root': ['T', 'Kod yok', 'Açıkları olan bir sunucuda en az iki farklı yolla root ol.'],
  unleashthebox: ['', 'Kod yok', 'Güvenlik laboratuvarı makinelerini çözerek sızma testi öğren.'],
  ft_malcolm: ['', 'C', 'Yerel ağda ARP ile ortadaki adam saldırısının nasıl çalıştığını göster.'],
  '42cursus-ft_ssl_md5': ['', 'C', 'OpenSSL’in MD5 ve SHA-256 gibi hash kısımlarını yeniden yaz.'],
  '42cursus-ft_ssl_des': ['', 'C', 'OpenSSL’in Base64 ve DES şifreleme kısımlarını yeniden yaz.'],
  '42cursus-ft_ssl_rsa': ['', 'C', 'Asal sayı üretip RSA anahtarları oluştur.'],
  '42cursus-woody-woodpacker': ['T', 'C ve Assembly', 'Bir ELF programını şifreleyen ve çalışınca kendini açan paketleyici.'],
  '42cursus-famine': ['T', 'C veya Assembly', 'Laboratuvarda, dosyalara imza ekleyen basit bir virüsün nasıl çalıştığını incele.'],
  '42cursus-pestilence': ['T', '', 'Famine’in devamı: kodun kendini gizleme yöntemleri.'],
  '42cursus-war': ['T', '', 'Pestilence’ın devamı: her çalışmada değişen imza.'],
  '42cursus-death': ['T', '', 'Serinin finali: kendi kodunu değiştiren (metamorfik) program.'],
  '42cursus-ft_shield': ['T', '', 'Laboratuvarda, arka planda çalışan basit bir truva atının yapısını öğren.'],
  'tinky-winkey': ['T', 'C veya C++', 'Windows servislerini ve klavye olaylarını öğreten Windows projesi.'],

  // ---------- Network, DevOps ----------
  '42cursus-ft_ping': ['', 'C', 'ping komutunu yeniden yaz.'],
  '42cursus-ft_traceroute': ['', 'C', 'traceroute’u yeniden yaz: paketin geçtiği yolu göster.'],
  '42cursus-ft_nmap': ['T', 'C', 'nmap’in port taramasını thread’lerle yeniden yaz.'],
  'bgp-at-doors-of-autonomous-systems-is-simple': ['T', 'GNS3, Docker', 'GNS3’te VXLAN ve BGP-EVPN ile ağlar kur.'],
  'inception-of-things': ['T', 'Kubernetes, Bash', 'K3s, K3d ve Argo CD ile küçük Kubernetes kümeleri kur.'],
  'inception-of-wisdom': ['T', '', 'Çöken servisi fark edip yerel bir LLM ile kendi onaran sistem.'],
  'inception-of-context': ['T', '', 'Kendi bilgisayarında çalışan bir yapay zekâ kod asistanı kur.'],
  '42cursus-cloud-1': ['T', 'Otomasyon araçları', 'Bir siteyi bulut sunucusuna otomatik kurulumla yayınla.'],
  ft_lgtm: ['T', '', 'WASM kodu çalıştıran bir uygulamayı Kubernetes’te izleme sistemiyle yayınla.'],
  ecomesh: ['T', '', 'Doğada bir yıl müdahalesiz çalışacak, pilli bir sensör ağı tasarla.'],
  datomic: ['', 'SQL ve diğerleri', 'Altı farklı veritabanında yirmi seviyelik görevleri çöz.'],

  // ---------- Algorithms, AI, math ----------
  '42cursus-lem_in': ['T', 'C', 'Karınca kolonisini odalardan en az adımda hedefe geçir.'],
  '42cursus-n-puzzle': ['T', ANY, 'Kaydırmalı sayı bulmacasını A* algoritmasıyla çöz.'],
  '42cursus-rubik': ['T', ANY, 'Rubik küpünü az hamlede çözen program.'],
  '42cursus-gomoku': ['T', ANY, 'Beşi bir yerde oyununda insanı yenen yapay zekâ.'],
  '42cursus-expert-system': ['T', ANY, 'Verilen mantık kurallarından sonuç çıkaran program.'],
  '42cursus-krpsim': ['T', ANY, 'Sınırlı kaynakla süreç zincirini en verimli sıraya koy.'],
  '42cursus-computorv1': ['', ANY, 'İkinci dereceye kadar denklemleri çözen program.'],
  '42cursus-computorv2': ['', ANY, 'Matris, karmaşık sayı ve fonksiyon destekli hesap makinesi.'],
  'ready-set-boole': ['', '', 'Boole cebri ve küme teorisi alıştırmaları.'],
  matrix: ['', '', 'Vektör ve matris işlemlerini kendin yazarak doğrusal cebir öğren.'],
  ft_kalman: ['T', ANY, 'Hatalı sensör verisinden Kalman filtresiyle aracın konumunu bul.'],
  '42cursus-ft_linear_regression': ['', ANY, 'Kilometreye göre araba fiyatı tahmin eden ilk makine öğrenmesi projen.'],
  '42cursus-dslr': ['T', '', 'Lojistik regresyonla Hogwarts’ın Seçmen Şapkası’nı yap.'],
  '42cursus-multilayer-perceptron': ['', '', 'Sıfırdan çok katmanlı bir yapay sinir ağı yaz.'],
  '42cursus-total-perspective-vortex': ['', 'Python', 'Beyin dalgası (EEG) verisinden hareketi tahmin et.'],
  leaffliction: ['T', '', 'Yaprak fotoğraflarından bitki hastalığını tanıyan görüntü işleme projesi.'],
  learn2slither: ['', '', 'Yılan oyununu Q-learning ile kendi kendine öğrenen yapay zekâ.'],
  ftl_quantum: ['', '', 'Gerçek kuantum bilgisayarında çalışan programlar yaz.'],
  supercharge: ['', '', 'Şarj istasyonlarını haritaya yerleştir, klasik ve kuantum yöntemi karşılaştır.'],
  'python-for-data-science': ['', 'Python', 'Veri bilimi için Python piscine’i.'],
  'piscine-data-science': ['', '', 'Veri mühendisliği, analiz ve modellemeyi tanıtan piscine.'],
  'piscine-deep-learning': ['', '', 'Derin öğrenme piscine’i: sinir ağlarını adım adım öğren.'],

  // ---------- Functional ----------
  '42cursus-piscine-ocaml': ['', 'OCaml', 'OCaml ile fonksiyonel programlama piscine’i.'],
  '42cursus-ft_turing': ['T', 'OCaml', 'Fonksiyonel dille Turing makinesi simülatörü yaz.'],
  '42cursus-ft_ality': ['T', 'OCaml', 'Dövüş oyunu kombolarını sonlu otomatla tanıyan program.'],
  '42cursus-h42n42': ['', 'OCaml', 'Ocsigen ile tarayıcıda çalışan canlı bir simülasyon.'],

  // ---------- C++, Java, objects ----------
  'piscine-object': ['', '', 'Nesne yönelimli tasarım ve tasarım desenleri piscine’i.'],
  libftpp: ['', 'C++', 'İleri C++ araçlarından oluşan kendi kütüphaneni yaz.'],
  abstract_data: ['', 'C++', 'C++ container’larını (vector, map…) baştan yaz.'],
  '42cursus-abstract-vm': ['', 'C++', 'Basit bir assembly dilini çalıştıran stack tabanlı sanal makine.'],
  '42cursus-nibbler': ['T', 'C++', 'Çalışırken grafik kütüphanesi değiştirilebilen yılan oyunu.'],
  '42cursus-bomberman': ['T', 'C++', 'Takım hâlinde eksiksiz bir 3D Bomberman oyunu.'],
  '42cursus-avaj-launcher': ['', 'Java', 'UML şemasına uyarak küçük bir hava aracı simülasyonu yaz.'],
  '42cursus-swingy': ['', 'Java', 'Swing arayüzlü küçük bir RPG oyunu.'],
  '42cursus-fix-me': ['', 'Java', 'Ağ üzerinden alım satım yapan borsa simülasyonu.'],

  // ---------- Web, web3 ----------
  '42cursus-camagru': ['', '', 'Fotoğraf montajı yapılan küçük bir Instagram benzeri site.'],
  '42cursus-matcha': ['T', ANY, 'Mikro framework ile bir tanışma sitesi yap.'],
  '42cursus-hypertube': ['T', ANY, 'Film arayıp tarayıcıda izleten bir web uygulaması.'],
  '42cursus-red-tetris': ['T', 'JavaScript', 'Ağ üzerinden çok oyunculu Tetris.'],
  'piscine-django': ['', 'Python', 'Django ile web geliştirme piscine’i.'],
  'piscine-ror': ['', 'Ruby', 'Ruby on Rails ile web geliştirme piscine’i.'],
  'piscine-symfony': ['', 'PHP', 'Symfony ile web geliştirme piscine’i.'],
  tokenizer: ['', '', 'Blokzincirde kendi token’ını oluştur.'],
  tokenizeart: ['', '', 'Blokzincirde kendi NFT’ni oluştur.'],
  tokenzwap: ['', '', 'Token takası yapılan otomatik bir piyasa (AMM) kur.'],

  // ---------- Mobile ----------
  mobile: ['', '', 'Mobil uygulama geliştirme piscine’i.'],
  '42cursus-ft_hangouts': ['', '', 'Android için kişi yönetimi ve mesajlaşma uygulaması.'],
  '42cursus-swifty-companion': ['', '', '42 API ile öğrenci profili gösteren mobil uygulama.'],
  '42cursus-swifty-proteins': ['T', '', 'Protein moleküllerini 3 boyutlu gösteren mobil uygulama.'],
  '42cursus-music-room': ['T', '', 'Birlikte çalma listesi yapılan mobil uygulama ve sunucusu.'],
  peace_break: ['T', '', 'Tuğla kırma oyunu tarzında bir mobil oyun.'],

  // ---------- Graphics, games ----------
  '42cursus-scop': ['', '', 'GPU ile 3D model gösteren küçük bir görüntüleyici.'],
  '42cursus-42run': ['', '', 'OpenGL ile Temple Run tarzı koşu oyunu.'],
  '42cursus-humangl': ['T', '', 'OpenGL’de matrislerle hareket eden bir insan modeli.'],
  '42cursus-particle-system': ['', '', 'Milyonlarca parçacığı GPU’da akıcı çalıştır.'],
  '42cursus-shaderpixel': ['T', '', 'Shader’larla fraktal, bulut gibi görsel efektler yap.'],
  '42cursus-ft_vox': ['T', '', 'Rastgele üretilen, Minecraft benzeri bir voxel dünya.'],
  ft_minecraft: ['T', '', 'ft_vox’un devamı: gelişmiş dünya üretimi, görsellik ve ağ.'],
  '42cursus-mod1': ['T', '', '3D arazi üzerinde akan su simülasyonu.'],
  '42cursus-rt': ['T', 'C', 'miniRT’nin büyüğü: ayna, saydamlık ve dokulu ışın izleme.'],
  '42cursus-doom-nukem': ['T', 'C', 'cub3D’nin büyüğü: Doom ve Duke Nukem tarzı oyun.'],
  '42cursus-guimp': ['T', 'C', 'Kendi arayüz kütüphaneni ve onunla bir çizim programı yaz.'],
  '42cursus-in-the-shadows': ['', '', 'Cisimleri çevirip gölgeyle şekil oluşturulan bulmaca oyunu.'],
  '42cursus-xv': ['T', 'Unity', 'Endüstriyel süreçler için Unity ile grafik arayüz.'],
  'freddie-mercury': ['T', '', 'Sanal gerçeklikte kaçış oyunu.'],
  unity: ['', 'C#', 'Unity ile oyun geliştirme piscine’i.'],
  ft_newton: ['T', '', 'Yerçekimi ve çarpışma hesaplayan bir fizik motoru.'],
  very_real_engine: ['T', '', 'Grafik ve fizik motoru içeren kendi oyun motorunu yaz.'],
  retroemu: ['T', '', 'Game Boy ve Game Boy Color emülatörü yaz.'],

  // ---------- Piscines, rushes, work ----------
  cybersecurity: ['', '', 'Siber güvenliğe giriş piscine’i.'],
  '42cursus-rushes': ['?', '', 'Ara sıra açılan, 48 saatlik hızlı projeler.'],
  'ai-rushes': ['', '', 'Yapay zekâ konulu kısa süreli projeler.'],
  'open-project': ['T', ANY, 'Konusunu takımın seçtiği, 6 aya kadar süren büyük proje.'],
  'work-experience-i': ['', 'İş deneyimi', 'Bir şirkette ilk iş deneyimin (staj veya iş).'],
  'work-experience-ii': ['', 'İş deneyimi', 'Bir şirkette ikinci iş deneyimin.'],
  'part_time-i': ['', 'İş deneyimi', 'Yarı zamanlı ilk iş deneyimin.'],
  'part_time-ii': ['', 'İş deneyimi', 'Yarı zamanlı ikinci iş deneyimin.'],
  'startup-experience': ['', 'İş deneyimi', 'Kendi girişimini kur ve tam zamanlı üzerinde çalış.'],
};

/** `known`: the team's size as intra gives it (team-size.ts), for those we only know to be a team. */
export function projectInfo(slug: string, known?: string): ProjectInfo | undefined {
  if (!Object.hasOwn(PROJECTS, slug)) return undefined;
  const [listed, language, about] = PROJECTS[slug];
  const size = listed === 'T' && known ? known : listed;
  if (size === '?') return { team: '', shortTeam: '', language, about };
  if (!size) return { team: 'Solo', shortTeam: 'Solo', language, about };
  if (size === 'T') return { team: 'Takım', shortTeam: 'Takım', sizeMissing: true, language, about };
  return { team: `Takım · ${size} kişi`, shortTeam: `${size} kişi`, language, about };
}
