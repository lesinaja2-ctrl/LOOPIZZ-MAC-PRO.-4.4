export type SubscriberSortOrder = 'relevant' | 'most' | 'least';

export interface KeywordSuggestionItem {
  keyword: string;
  label: string;
  note: string;
  isLive?: boolean;
}

export interface KeywordRefinementResult {
  original: string;
  refined: string;
  wasRefined: boolean;
  wasTranslated: boolean;
  needsRemoteTranslate: boolean;
  needsRemoteSuggestions: boolean;
  reason: string;
  isMusicTopic: boolean;
  detectedCategoryId: string;
  suggestions: KeywordSuggestionItem[];
  topicLabel: string;
}

export const REGION_NAME_EN: Record<string, string> = {
  WORLDWIDE: '',
  ID: 'Indonesia',
  US: 'USA',
  GB: 'UK',
  MY: 'Malaysia',
  SG: 'Singapore',
  JP: 'Japan',
  KR: 'Korea',
  IN: 'India',
  AU: 'Australia',
  DE: 'Germany',
  FR: 'France',
  BR: 'Brazil',
  CA: 'Canada',
  PH: 'Philippines',
  TH: 'Thailand',
  VN: 'Vietnam',
  SA: 'Saudi Arabia',
  AE: 'UAE',
  TR: 'Turkey',
  ES: 'Spain',
  IT: 'Italy',
  MX: 'Mexico',
  NL: 'Netherlands',
  TW: 'Taiwan',
  RU: 'Russia',
};

export const MUSIC_POPULAR_KEYWORDS_ID: KeywordSuggestionItem[] = [
  { keyword: 'lagu populer terbaru Indonesia', label: 'Lagu Populer', note: 'Pencarian utama untuk tren lagu hits Indonesia terbaru' },
  { keyword: 'lagu viral tiktok terbaru', label: 'Viral TikTok', note: 'Cocok untuk riset lagu & sound yang sedang FYP/trending' },
  { keyword: 'lagu pop Indonesia terbaru', label: 'Pop Indonesia', note: 'Rilisan & kompilasi pop lokal dengan penonton tinggi' },
  { keyword: 'musik santai pengantar tidur', label: 'Santai & Tidur', note: 'Niche durasi panjang (1-3 jam) untuk retensi & jam tayang' },
  { keyword: 'lagu galau sedih terbaik', label: 'Lagu Galau', note: 'Pencarian evergreen dengan engagement komentar sangat tinggi' },
  { keyword: 'musik akustik kafe santai', label: 'Akustik Kafe', note: 'Cocok untuk cover akustik, BGM kafe, dan kerja santai' },
  { keyword: 'lagu nostalgia kenangan 80an 90an', label: 'Nostalgia', note: 'Audiens dewasa loyal, durasi tonton rata-rata tinggi' },
  { keyword: 'dangdut koplo terbaru full album', label: 'Dangdut Koplo', note: 'Volume pencarian harian sangat besar di pasar Indonesia' },
  { keyword: 'sholawat penenang hati merdu', label: 'Sholawat', note: 'Niche religi stabil sepanjang tahun & tinggi jam tayang' },
];

export const MUSIC_POPULAR_KEYWORDS_EN: KeywordSuggestionItem[] = [
  { keyword: 'latest popular music hits', label: 'Popular Hits', note: 'Main global search for trending top chart music' },
  { keyword: 'viral tiktok songs playlist', label: 'Viral TikTok', note: 'Fast-growing trending tracks & viral compilations' },
  { keyword: 'relaxing sleep music deep rest', label: 'Sleep Music', note: 'High watch-time long-form ambient & sleep niche' },
  { keyword: 'lofi hip hop beats study chill', label: 'Lofi Study', note: 'Evergreen instrumental focus & 24/7 live stream niche' },
  { keyword: 'acoustic cafe jazz relaxing music', label: 'Cafe Jazz', note: 'Popular background music for work, coffee shops & study' },
  { keyword: 'best pop ballads emotional songs', label: 'Ballads', note: 'Strong evergreen demand & high listener retention' },
  { keyword: '80s 90s classic hits nostalgia playlist', label: '80s/90s Hits', note: 'Loyal audience with strong long-session watch time' },
  { keyword: 'karaoke popular songs with lyrics', label: 'Karaoke', note: 'High-intent search traffic for sing-along lyric videos' },
  { keyword: 'trending dj remix workout bass', label: 'DJ Remix', note: 'High-energy remix, EDM, and gym playlist searches' },
];

// Complete popular keyword libraries for ALL 25 categories in Riset YT (Indonesia)
export const CATEGORY_POPULAR_KEYWORDS_ID: Record<string, { label: string; items: KeywordSuggestionItem[] }> = {
  all: {
    label: 'Semua Niche Populer (Indonesia)',
    items: [
      { keyword: 'lagu populer terbaru Indonesia', label: 'Musik Hits', note: 'Pencarian musik & lagu hits Indonesia terpopuler' },
      { keyword: 'tutorial AI pemula lengkap Indonesia', label: 'AI & Tech', note: 'Niche edukasi AI dengan pertumbuhan penonton tercepat' },
      { keyword: 'review HP terbaik harga terjangkau', label: 'Gadget', note: 'Pencarian aktif calon pembeli dengan CTR tinggi' },
      { keyword: 'ide bisnis modal kecil menjanjikan', label: 'Bisnis', note: 'RPM iklan tinggi di kategori finansial & UMKM' },
      { keyword: 'resep masakan rumahan simple enak', label: 'Kuliner', note: 'Konten evergreen yang dicari ibu rumah tangga setiap hari' },
      { keyword: 'gameplay game viral terbaru Indonesia', label: 'Gaming', note: 'Volume views harian tinggi dari komunitas gamer lokal' },
      { keyword: 'musik santai pengantar tidur lelap', label: 'Relaksasi', note: 'Durasi tonton sangat panjang untuk jam tayang channel' },
      { keyword: 'podcast inspiratif kisah sukses terbaru', label: 'Podcast', note: 'Retensi tinggi untuk diskusi & cerita pengalaman nyata' },
      { keyword: 'cerita horor kisah nyata terbaru', label: 'Hiburan', note: 'Engagement komentar tinggi & audiens loyal malam hari' },
    ],
  },
  '10': { label: 'Musik & Audio (Indonesia)', items: MUSIC_POPULAR_KEYWORDS_ID },
  lofi_ambient: {
    label: 'Lofi, Ambient & Relaksasi',
    items: [
      { keyword: 'musik lofi santai fokus belajar kerja', label: 'Lofi Belajar', note: 'Dicari pelajar & pekerja sepanjang hari untuk fokus' },
      { keyword: 'musik instrumental piano penenang hati', label: 'Piano Tenang', note: 'Niche relaksasi dengan jam tayang rata-rata tinggi' },
      { keyword: 'musik ambient kafe hujan santai', label: 'Kafe Hujan', note: 'Format video 1-3 jam untuk background kerja/baca' },
      { keyword: 'musik jazz kafe pagi santai', label: 'Jazz Pagi', note: 'Banyak diputar di kafe, kantor, dan rutinitas pagi' },
      { keyword: 'musik meditasi penghilang stres cemas', label: 'Meditasi', note: 'Audiens global & lokal dengan repeat views tinggi' },
      { keyword: 'frekuensi 432hz penyembuhan ketenangan', label: '432Hz Healing', note: 'Niche healing spesifik dengan retensi sangat kuat' },
    ],
  },
  nature_sleep: {
    label: 'Suara Alam & Tidur (Sleep)',
    items: [
      { keyword: 'suara hujan lebat malam hari untuk tidur', label: 'Hujan Lebat', note: 'Keyword tidur paling populer dengan durasi tonton 1-8 jam' },
      { keyword: 'suara hujan dan petir lembut tidur nyenyak', label: 'Hujan Petir', note: 'Layar gelap (black screen) sangat disukai penonton malam' },
      { keyword: 'suara ombak pantai tenang pengantar tidur', label: 'Ombak Pantai', note: 'White noise alami evergreen sepanjang tahun' },
      { keyword: 'suara hutan malam jangkrik aliran sungai', label: 'Hutan & Sungai', note: 'Cocok untuk relaksasi, terapi insomnia & meditasi' },
      { keyword: 'white noise bayi tidur lelap tanpa iklan', label: 'Tidur Bayi', note: 'Pencarian rutin orang tua setiap malam hari' },
      { keyword: 'musik pengantar tidur lelap 3 jam layar gelap', label: 'Layar Gelap', note: 'Format hemat baterai HP dengan AVD tertinggi' },
    ],
  },
  asmr_study: {
    label: 'ASMR & Study With Me',
    items: [
      { keyword: 'study with me 2 jam pomodoro Indonesia', label: 'Pomodoro', note: 'Sangat dicari mahasiswa & pelajar saat musim ujian' },
      { keyword: 'asmr suara ketikan keyboard mekanik', label: 'ASMR Keyboard', note: 'Niche audio memuaskan untuk fokus & relaksasi' },
      { keyword: 'asmr mukbang makanan pedas renyah', label: 'ASMR Mukbang', note: 'CTR thumbnail tinggi & jangkauan lintas negara' },
      { keyword: 'asmr tidur cepat suara lembut tanpa bicara', label: 'ASMR Tidur', note: 'Durasi tonton panjang pada jam 21:00–01:00 WIB' },
      { keyword: 'belajar bareng suara hujan ambient kamar', label: 'Belajar Hujan', note: 'Gabungan study with me + suara hujan yang sangat populer' },
      { keyword: 'asmr merapikan barang suara menenangkan', label: 'ASMR Rapi', note: 'Konten visual memuaskan (oddly satisfying) mudah viral' },
    ],
  },
  '20': {
    label: 'Gaming & Esports',
    items: [
      { keyword: 'gameplay mobile legends rank mythic terbaru', label: 'MLBB', note: 'Volume pencarian gaming terbesar di Indonesia' },
      { keyword: 'tips pemula pro player build tersakit', label: 'Tips & Build', note: 'Pencarian aktif pemain setiap ada update patch baru' },
      { keyword: 'minecraft survival 100 hari bahasa Indonesia', label: 'Minecraft 100D', note: 'Format storytelling gaming dengan retensi sangat tinggi' },
      { keyword: 'roblox game seru viral terbaru Indonesia', label: 'Roblox Viral', note: 'Sangat digemari audiens muda & cepat mendapat views' },
      { keyword: 'free fire gameplay headshot terbaru', label: 'Free Fire', note: 'Basis penonton mobile gaming sangat besar di Indonesia' },
      { keyword: 'rekomendasi game android offline seru ringan', label: 'Game Offline', note: 'Keyword evergreen yang dicari sepanjang tahun' },
    ],
  },
  '24': {
    label: 'Entertainment & Hiburan',
    items: [
      { keyword: 'cerita horor kisah nyata terbaru seram', label: 'Horor Nyata', note: 'Salah satu niche hiburan dengan durasi tonton terlama' },
      { keyword: 'fakta unik dunia jarang diketahui orang', label: 'Fakta Unik', note: 'Cocok untuk format daftar & video pendek/panjang viral' },
      { keyword: 'tantangan seru hiburan viral terbaru', label: 'Challenge Viral', note: 'CTR tinggi dengan konsep visual menarik sejak awal' },
      { keyword: 'reaksi video viral trending Indonesia', label: 'Reaction', note: 'Cepat menunggangi momentum tren harian' },
      { keyword: 'kisah misteri dunia belum terpecahkan', label: 'Misteri Dunia', note: 'Storytelling kuat yang memicu diskusi di komentar' },
      { keyword: 'momen tak terduga terekam kamera terbaru', label: 'Terekam Kamera', note: 'Format kompilasi yang mudah menembus Browse Features' },
    ],
  },
  '27': {
    label: 'Edukasi & Pembelajaran',
    items: [
      { keyword: 'tutorial microsoft excel lengkap pemula kerja', label: 'Excel Kerja', note: 'Pencarian evergreen tinggi dari pekerja & pelamar kerja' },
      { keyword: 'belajar bahasa inggris percakapan sehari hari', label: 'Bahasa Inggris', note: 'Demand konsisten tinggi dengan audiens belajar berulang' },
      { keyword: 'sejarah dunia dan indonesia diceritakan seru', label: 'Sejarah Seru', note: 'Storytelling edukatif dengan durasi tonton panjang' },
      { keyword: 'penjelasan sains populer mudah dipahami', label: 'Sains Populer', note: 'Menarik audiens luas dengan animasi & visualisasi jelas' },
      { keyword: 'tips belajar cepat mudah paham materi', label: 'Tips Belajar', note: 'Ramai dicari pelajar SMP, SMA, hingga mahasiswa' },
      { keyword: 'cara membuat presentasi powerpoint menarik', label: 'PowerPoint', note: 'Keyword problem-solving dengan niat tonton hingga selesai' },
    ],
  },
  '28': {
    label: 'Sains & Teknologi',
    items: [
      { keyword: 'perkembangan teknologi AI terbaru masa depan', label: 'Tren AI', note: 'Topik teknologi paling cepat viral di berbagai negara' },
      { keyword: 'penemuan teknologi canggih terbaru dunia', label: 'Inovasi Tech', note: 'CTR tinggi dengan visual futuristik & penjelasan ringkas' },
      { keyword: 'fakta luar angkasa dan alam semesta terbaru', label: 'Luar Angkasa', note: 'Niche dokumenter sains dengan retensi sangat panjang' },
      { keyword: 'cara kerja mesin dan teknologi modern', label: 'Cara Kerja', note: 'Format animasi 3D/edukasi berdaya tarik global' },
      { keyword: 'berita teknologi terbaru wajib tahu', label: 'Berita Tech', note: 'Cocok untuk update mingguan audiens tech enthusiast' },
      { keyword: 'eksperimen sains unik menakjubkan', label: 'Eksperimen', note: 'Visual hook kuat di 10 detik pertama' },
    ],
  },
  ai_coding: {
    label: 'AI, Coding & Pemrograman',
    items: [
      { keyword: 'tutorial AI gratis untuk produktivitas kerja', label: 'Tools AI Gratis', note: 'Volume pencarian sangat tinggi dari kreator & pekerja' },
      { keyword: 'belajar coding python dari nol pemula', label: 'Python Pemula', note: 'Keyword pemrograman paling banyak dicari di YouTube' },
      { keyword: 'cara membuat website dengan AI cepat', label: 'Website AI', note: 'CTR tinggi karena menawarkan hasil cepat & praktis' },
      { keyword: 'cara menghasilkan uang dengan AI terbaru', label: 'Cuan AI', note: 'RPM tinggi gabungan niche teknologi + bisnis' },
      { keyword: 'tutorial chatgpt dan gemini prompt efektif', label: 'Prompt AI', note: 'Dicari pengguna harian yang ingin hasil AI lebih akurat' },
      { keyword: 'belajar javascript react pemula lengkap', label: 'Web Dev', note: 'Niche developer dengan jam tayang seri playlist panjang' },
    ],
  },
  review_gadget: {
    label: 'Review Gadget & Tech',
    items: [
      { keyword: 'rekomendasi HP terbaik harga 2 jutaan terbaru', label: 'HP 2 Jutaan', note: 'Keyword gadget dengan volume pencarian tertinggi di Indonesia' },
      { keyword: 'review jujur smartphone terbaru setelah pemakaian', label: 'Review Jujur', note: 'Audiens percaya format long-term review sebelum membeli' },
      { keyword: 'rekomendasi laptop terbaik untuk mahasiswa kerja', label: 'Laptop Terbaik', note: 'Pencarian tinggi menjelang semester & awal tahun' },
      { keyword: 'perbandingan kamera HP flagship terbaru', label: 'Adu Kamera', note: 'Memicu debat aktif di kolom komentar (engagement tinggi)' },
      { keyword: 'rekomendasi aksesoris gadget murah berkualitas', label: 'Aksesoris Murah', note: 'Cocok untuk affiliate link & konversi klik tinggi' },
      { keyword: 'unboxing dan tes gaming HP terbaru', label: 'Tes Gaming HP', note: 'Menggabungkan audiens gadget dan gamer mobile' },
    ],
  },
  '26': {
    label: 'Tutorial, Gaya & How-To',
    items: [
      { keyword: 'tutorial capcut edit video estetik pemula', label: 'Edit Video', note: 'Sangat dicari kreator konten pemula setiap hari' },
      { keyword: 'tutorial desain canva mudah cepat pemula', label: 'Desain Canva', note: 'Keyword how-to populer untuk pelajar, UMKM & kreator' },
      { keyword: 'tips skincare pemula mencerahkan wajah alami', label: 'Skincare', note: 'Niche kecantikan dengan potensi sponsor brand besar' },
      { keyword: 'cara memperbaiki barang rumah tangga sendiri DIY', label: 'DIY Praktis', note: 'Pencarian problem-solving dengan retensi tonton tinggi' },
      { keyword: 'tips berpakaian rapi keren pria wanita', label: 'Fashion & Gaya', note: 'Evergreen dengan visual before-after yang memikat' },
      { keyword: 'tutorial fotografi HP hasil seperti kamera', label: 'Foto HP Keren', note: 'Menjangkau audiens luas karena semua orang punya HP' },
    ],
  },
  finance_biz: {
    label: 'Bisnis, Keuangan & Investasi',
    items: [
      { keyword: 'ide bisnis modal kecil untung besar terbaru', label: 'Ide Bisnis', note: 'Salah satu keyword dengan CPM/RPM tertinggi di Indonesia' },
      { keyword: 'belajar investasi saham reksadana pemula', label: 'Investasi Pemula', note: 'Audiens dewasa bernilai iklan tinggi (finansial)' },
      { keyword: 'cara mengatur keuangan gaji bulanan menabung', label: 'Atur Keuangan', note: 'Pencarian konsisten tinggi di awal & akhir bulan' },
      { keyword: 'ide jualan makanan laris modal kecil', label: 'Ide Jualan', note: 'Sangat populer di pasar UMKM Indonesia' },
      { keyword: 'cara mendapatkan penghasilan tambahan online', label: 'Side Hustle', note: 'CTR sangat tinggi untuk topik kerja remote & freelance' },
      { keyword: 'analisa crypto bitcoin terbaru untuk pemula', label: 'Crypto & Market', note: 'Lonjakan views cepat saat pasar sedang aktif' },
    ],
  },
  podcast_talk: {
    label: 'Podcast & Talkshow',
    items: [
      { keyword: 'podcast inspiratif kisah sukses pengusaha', label: 'Kisah Sukses', note: 'Retensi 30–60 menit dengan audiens loyal' },
      { keyword: 'podcast horor pengalaman mistis nyata', label: 'Podcast Horor', note: 'Sangat ramai diputar malam hari sebagai teman tidur/kerja' },
      { keyword: 'podcast edukasi psikologi dan kehidupan', label: 'Psikologi', note: 'Banyak di-share & disimpan penonton untuk ditonton ulang' },
      { keyword: 'podcast berita viral dan isu terkini', label: 'Isu Terkini', note: 'Cepat menembus rekomendasi saat membahas topik hangat' },
      { keyword: 'talkshow komedi obrolan santai lucu', label: 'Obrolan Lucu', note: 'Komentar aktif & mudah dipotong jadi Shorts viral' },
      { keyword: 'podcast keuangan bisnis dan karier anak muda', label: 'Karier & Bisnis', note: 'RPM tinggi & diminati audiens usia 20–40 tahun' },
    ],
  },
  '22': {
    label: 'Vlog & People',
    items: [
      { keyword: 'daily vlog kehidupan sehari hari estetik', label: 'Daily Vlog', note: 'Format santai dengan koneksi personal kuat ke subscriber' },
      { keyword: 'vlog tinggal di luar negeri kerja kuliah', label: 'Vlog Diaspora', note: 'Rasa penasaran penonton Indonesia sangat tinggi' },
      { keyword: 'room tour dan makeover kamar minimalis', label: 'Room Makeover', note: 'Visual before-after menghasilkan CTR & retensi tinggi' },
      { keyword: 'vlog kehidupan desa tenang sederhana', label: 'Vlog Pedesaan', note: 'Menenangkan & sangat digemari penonton kota' },
      { keyword: 'a day in my life pekerja produktif', label: 'Day in My Life', note: 'Format storytelling rutin yang mudah dibangun jadi seri' },
      { keyword: 'vlog keluarga seru liburan akhir pekan', label: 'Vlog Keluarga', note: 'Audiens keluarga stabil & aman untuk semua iklan' },
    ],
  },
  '1': {
    label: 'Film & Animasi',
    items: [
      { keyword: 'alur cerita film terbaik penuh plot twist', label: 'Alur Cerita Film', note: 'Volume views raksasa & durasi tonton panjang' },
      { keyword: 'rekomendasi film terbaru wajib ditonton', label: 'Rekomendasi Film', note: 'Dicari penonton terutama menjelang akhir pekan' },
      { keyword: 'review dan pembahasan anime terbaru populer', label: 'Anime Populer', note: 'Komunitas super aktif dengan komentar melimpah' },
      { keyword: 'animasi pendek lucu cerita kehidupan', label: 'Animasi Pendek', note: 'Potensi viral tinggi & cocok untuk Shorts + long-form' },
      { keyword: 'penjelasan ending film misteri thriller', label: 'Bedah Ending', note: 'Pencarian langsung dari penonton yang baru selesai menonton' },
      { keyword: 'tutorial membuat animasi 2D 3D pemula', label: 'Belajar Animasi', note: 'Audiens kreator setia yang mengikuti seri tutorial' },
    ],
  },
  '25': {
    label: 'Berita & Politik',
    items: [
      { keyword: 'berita viral hari ini terbaru Indonesia', label: 'Berita Hari Ini', note: 'Lonjakan trafik harian tinggi dari pencarian real-time' },
      { keyword: 'berita ekonomi dan kebijakan terbaru', label: 'Berita Ekonomi', note: 'Audiens dewasa dengan nilai iklan lebih tinggi' },
      { keyword: 'analisa geopolitik dan berita dunia terbaru', label: 'Berita Dunia', note: 'Retensi tinggi pada format penjelasan mendalam (explainer)' },
      { keyword: 'rangkuman berita utama hari ini lengkap', label: 'Rangkuman Berita', note: 'Cocok untuk penonton sibuk yang ingin update cepat' },
      { keyword: 'berita olahraga dan sepak bola hari ini', label: 'Update Olahraga', note: 'Pencarian melonjak drastis setelah pertandingan besar' },
      { keyword: 'bedah isu publik dan fakta terkini', label: 'Bedah Fakta', note: 'Mendorong diskusi panjang di kolom komentar' },
    ],
  },
  '23': {
    label: 'Komedi & Sketsa',
    items: [
      { keyword: 'sketsa komedi lucu kehidupan sehari hari', label: 'Sketsa Relate', note: 'Konten relatable paling mudah dibagikan (shareable)' },
      { keyword: 'stand up comedy Indonesia paling lucu', label: 'Stand Up', note: 'Pencarian evergreen hiburan pelepas penat' },
      { keyword: 'parodi film dan tren viral kocak', label: 'Parodi Viral', note: 'Cepat naik dengan memanfaatkan tren yang sedang ramai' },
      { keyword: 'video lucu bikin ngakak terbaru', label: 'Kompilasi Lucu', note: 'Volume pencarian hiburan ringan sangat besar' },
      { keyword: 'prank lucu ramah tidak merugikan', label: 'Prank Ramah', note: 'CTR tinggi dengan ekspresi thumbnail yang kuat' },
      { keyword: 'komedi situasi kantor dan anak kos', label: 'Komedi Anak Kos', note: 'Sangat dekat dengan audiens muda Indonesia' },
    ],
  },
  '17': {
    label: 'Olahraga',
    items: [
      { keyword: 'highlight sepak bola timnas Indonesia terbaru', label: 'Timnas & Bola', note: 'Lonjakan views raksasa setiap jadwal pertandingan' },
      { keyword: 'berita transfer dan analisa liga eropa', label: 'Analisa Bola', note: 'Audiens loyal yang rutin mencari update harian' },
      { keyword: 'highlight badminton Indonesia terbaru', label: 'Badminton', note: 'Olahraga kebanggaan Indonesia dengan penonton fanatik' },
      { keyword: 'tips latihan skill sepak bola dan futsal', label: 'Latihan Skill', note: 'Pencarian evergreen dari pemain amatir & pelajar' },
      { keyword: 'latihan gym dan kalistenik di rumah pemula', label: 'Gym & Kalistenik', note: 'Tinggi retensi karena penonton mengikuti gerakannya' },
      { keyword: 'momen terbaik motogp dan balapan terbaru', label: 'MotoGP & Balap', note: 'Ramai dicari setiap akhir pekan seri balapan' },
    ],
  },
  '19': {
    label: 'Travel, Alam & Kuliner',
    items: [
      { keyword: 'kuliner viral enak murah terbaru Indonesia', label: 'Kuliner Viral', note: 'Salah satu niche dengan CTR & views paling konsisten' },
      { keyword: 'resep masakan rumahan enak mudah praktis', label: 'Resep Masakan', note: 'Dicari setiap hari dengan bookmark/save rate tinggi' },
      { keyword: 'rekomendasi tempat wisata alam hits terbaru', label: 'Wisata Hits', note: 'Ramai dicari menjelang akhir pekan & musim liburan' },
      { keyword: 'street food Indonesia paling laris', label: 'Street Food', note: 'Bisa menembus penonton internasional tanpa banyak bicara' },
      { keyword: 'review hotel villa estetik harga terjangkau', label: 'Review Villa', note: 'Niche travel dengan audiens berniat transaksi tinggi' },
      { keyword: 'camping santai suara hujan alam pegunungan', label: 'Solo Camping', note: 'Format sinematik relaksasi dengan jam tayang tinggi' },
    ],
  },
  '2': {
    label: 'Otomotif',
    items: [
      { keyword: 'review mobil terbaru tes jalan Indonesia', label: 'Review Mobil', note: 'RPM tinggi karena menyasar calon pembeli kendaraan' },
      { keyword: 'rekomendasi motor matic terbaik irit terbaru', label: 'Motor Matic', note: 'Volume pencarian harian sangat tinggi di Indonesia' },
      { keyword: 'modifikasi motor mobil keren rapi terbaru', label: 'Modifikasi', note: 'Komunitas antusias & visual menarik untuk thumbnail' },
      { keyword: 'tips perawatan mesin motor dan mobil sendiri', label: 'Servis & Rawat', note: 'Konten evergreen yang dicari pemilik kendaraan' },
      { keyword: 'rekomendasi mobil bekas terbaik murah awet', label: 'Mobil Bekas', note: 'Pencarian sangat tinggi dari pembeli mobil pertama' },
      { keyword: 'review motor listrik dan mobil listrik terbaru', label: 'Kendaraan Listrik', note: 'Tren otomotif modern yang sedang bertumbuh pesat' },
    ],
  },
  '15': {
    label: 'Hewan & Peliharaan',
    items: [
      { keyword: 'video kucing lucu menggemaskan bikin gemas', label: 'Kucing Lucu', note: 'Konten universal dengan potensi viral global' },
      { keyword: 'cara merawat kucing persia kampung agar gemuk sehat', label: 'Rawat Kucing', note: 'Dicari pemilik anabul baru setiap hari' },
      { keyword: 'masteran suara burung kicau gacor jernih', label: 'Kicau Burung', note: 'Niche unik Indonesia dengan durasi putar berulang sangat panjang' },
      { keyword: 'setup aquascape dan ikan hias pemula', label: 'Ikan & Aquascape', note: 'Visual menenangkan dengan komunitas hobi loyal' },
      { keyword: 'mancing ikan besar strike seru terbaru', label: 'Mancing Mania', note: 'Basis penonton besar di Indonesia dengan retensi kuat' },
      { keyword: 'fakta menarik hewan liar alam semesta', label: 'Satwa Liar', note: 'Format dokumenter edukatif yang aman untuk keluarga' },
    ],
  },
  health_fit: {
    label: 'Kesehatan & Fitness',
    items: [
      { keyword: 'olahraga mengecilkan perut di rumah 15 menit', label: 'Workout Rumah', note: 'Penonton menonton penuh & mengulang setiap hari' },
      { keyword: 'tips diet sehat menurunkan berat badan alami', label: 'Diet Sehat', note: 'Volume pencarian tinggi sepanjang tahun' },
      { keyword: 'senam pagi peregangan tubuh segar pemula', label: 'Senam Pagi', note: 'Ramai diputar rutin jam 05:00–08:00 WIB' },
      { keyword: 'tips kesehatan alami menjaga daya tahan tubuh', label: 'Tips Kesehatan', note: 'Audiens dewasa & keluarga yang sangat aktif mencari' },
      { keyword: 'yoga relaksasi pemula penghilang pegal stres', label: 'Yoga Pemula', note: 'Durasi tonton panjang & repeat views tinggi' },
      { keyword: 'menu makanan sehat tinggi protein murah', label: 'Menu Sehat', note: 'Gabungan niche fitness + kuliner yang sangat dicari' },
    ],
  },
  kids_edu: {
    label: 'Anak & Keluarga',
    items: [
      { keyword: 'lagu anak indonesia ceria edukasi balita', label: 'Lagu Anak', note: 'Repeat views sangat tinggi karena diputar berulang oleh anak' },
      { keyword: 'belajar membaca berhitung anak TK animasi', label: 'Belajar Anak', note: 'Dicari orang tua untuk tontonan edukatif yang aman' },
      { keyword: 'dongeng anak sebelum tidur penuh pesan moral', label: 'Dongeng Anak', note: 'Sangat ramai diputar malam hari sebelum tidur' },
      { keyword: 'kartun animasi anak edukasi mengenal hewan', label: 'Kartun Edukasi', note: 'Visual warna cerah dengan retensi kuat' },
      { keyword: 'ide bermain kreatif anak di rumah tanpa gadget', label: 'Aktivitas Anak', note: 'Menyasar orang tua muda (RPM lebih tinggi dari Made for Kids)' },
      { keyword: 'parenting tips mendidik anak usia dini', label: 'Parenting', note: 'Audiens orang tua dengan engagement komentar tinggi' },
    ],
  },
  motivation: {
    label: 'Motivasi & Pengembangan Diri',
    items: [
      { keyword: 'motivasi hidup sukses penuh makna penyemangat', label: 'Motivasi Hidup', note: 'Sering ditonton pagi hari & malam hari untuk refleksi' },
      { keyword: 'cara meningkatkan fokus disiplin dan produktivitas', label: 'Produktivitas', note: 'Niche self-improvement favorit anak muda & profesional' },
      { keyword: 'tips membangun kebiasaan baik atomic habits', label: 'Bangun Kebiasaan', note: 'Format ringkasan buku dengan retensi tonton tinggi' },
      { keyword: 'cara mengatasi overthinking dan kecemasan', label: 'Atasi Cemas', note: 'Pencarian emosional tinggi dengan komentar mendalam' },
      { keyword: 'tips komunikasi percaya diri public speaking', label: 'Public Speaking', note: 'Skill praktis yang terus dicari pelajar & pekerja' },
      { keyword: 'kisah inspiratif bangkit dari kegagalan', label: 'Kisah Bangkit', note: 'Storytelling kuat yang mudah dibagikan penonton' },
    ],
  },
};

// Complete popular keyword libraries for ALL 25 categories (International / English)
export const CATEGORY_POPULAR_KEYWORDS_EN: Record<string, { label: string; items: KeywordSuggestionItem[] }> = {
  all: {
    label: 'All Popular Niches (International)',
    items: [
      { keyword: 'latest popular music hits', label: 'Music Hits', note: 'Top trending global music searches' },
      { keyword: 'best AI tools for productivity tutorial', label: 'AI Tools', note: 'Fastest-growing high-CPM tech education niche' },
      { keyword: 'honest smartphone tech review latest', label: 'Tech Review', note: 'High buyer-intent audience with strong CTR' },
      { keyword: 'personal finance investing for beginners', label: 'Finance', note: 'One of the highest-RPM niches on YouTube' },
      { keyword: 'relaxing rain sounds for deep sleep', label: 'Sleep Sounds', note: 'Long watch-time evergreen global traffic' },
      { keyword: 'easy quick homemade cooking recipes', label: 'Cooking', note: 'Massive daily evergreen demand worldwide' },
      { keyword: 'trending viral gameplay highlights', label: 'Gaming', note: 'High daily view velocity across global gamers' },
      { keyword: '15 minute home workout fat burn', label: 'Fitness', note: 'High repeat views & full video completion rate' },
      { keyword: 'self improvement habits discipline guide', label: 'Self Growth', note: 'Strong loyal subscriber conversion' },
    ],
  },
  '10': { label: 'Music & Audio (Global)', items: MUSIC_POPULAR_KEYWORDS_EN },
  lofi_ambient: {
    label: 'Lofi, Ambient & Relaxation',
    items: [
      { keyword: 'lofi hip hop beats to relax study', label: 'Lofi Study', note: 'Top evergreen focus & 24/7 stream keyword' },
      { keyword: 'calming piano instrumental ambient music', label: 'Calm Piano', note: 'High watch-time global instrumental niche' },
      { keyword: 'cozy coffee shop jazz ambience rain', label: 'Cafe Ambience', note: 'Long-form 2-4 hour background video favorite' },
      { keyword: 'deep focus ambient music for work', label: 'Work Focus', note: 'Strong weekday daytime global traffic' },
      { keyword: 'stress relief meditation healing music 432hz', label: '432Hz Healing', note: 'Dedicated wellness audience with high retention' },
      { keyword: 'cyberpunk ambient synthwave focus music', label: 'Ambient Synth', note: 'Growing niche for coders and night workers' },
    ],
  },
  nature_sleep: {
    label: 'Nature & Deep Sleep Sounds',
    items: [
      { keyword: 'heavy rain sounds on window for sleeping', label: 'Rain Sleep', note: 'Highest search volume sleep niche globally' },
      { keyword: 'rain and gentle thunder black screen sleep', label: 'Black Screen', note: 'Massive overnight session watch duration' },
      { keyword: 'calm ocean waves nature sounds sleep', label: 'Ocean Waves', note: 'Evergreen relaxation & insomnia relief' },
      { keyword: 'forest stream birds nature ambience 4k', label: 'Forest Stream', note: 'Great for 4K TV background & meditation' },
      { keyword: 'white noise for baby sleep soothing', label: 'Baby Sleep', note: 'High nightly repeat views from parents' },
      { keyword: 'crackling fireplace cozy winter cabin ambience', label: 'Fireplace', note: 'Very strong seasonal & evening watch time' },
    ],
  },
  asmr_study: {
    label: 'ASMR & Study With Me',
    items: [
      { keyword: 'study with me 2 hours pomodoro timer', label: 'Pomodoro', note: 'High retention among global students' },
      { keyword: 'asmr mechanical keyboard typing sounds', label: 'Keyboard ASMR', note: 'Popular for focus & tingling relaxation' },
      { keyword: 'asmr no talking triggers for sleep', label: 'Sleep ASMR', note: 'No language barrier — attracts global viewers' },
      { keyword: 'asmr crispy mukbang eating sounds', label: 'Mukbang ASMR', note: 'High CTR & cross-border viral reach' },
      { keyword: 'real time study with me rain sounds', label: 'Rain Study', note: 'Combines study motivation with soothing ambience' },
      { keyword: 'oddly satisfying asmr organizing restock', label: 'Satisfying', note: 'Easy to repurpose across Shorts and long-form' },
    ],
  },
  '20': {
    label: 'Gaming & Esports',
    items: [
      { keyword: 'minecraft 100 days survival challenge', label: 'Minecraft 100D', note: 'Top storytelling gaming format with huge retention' },
      { keyword: 'trending gameplay tips tricks beginners guide', label: 'Pro Tips', note: 'High search intent right after game updates' },
      { keyword: 'funny gaming moments highlights compilation', label: 'Funny Moments', note: 'High shareability and fast viral potential' },
      { keyword: 'best indie games you must play', label: 'Indie Games', note: 'Great discovery keyword with lower competition' },
      { keyword: 'valorant pro gameplay montage highlights', label: 'FPS Esports', note: 'Active competitive gaming audience worldwide' },
      { keyword: 'cozy relaxing games gameplay no commentary', label: 'Cozy Gaming', note: 'Zero language barrier with strong watch time' },
    ],
  },
  '24': {
    label: 'Entertainment',
    items: [
      { keyword: 'true scary horror stories narration', label: 'Horror Stories', note: 'Very long average view duration at night' },
      { keyword: 'mind blowing facts you did not know', label: 'Fun Facts', note: 'Strong curiosity CTR for both Shorts and long videos' },
      { keyword: 'unsolved mysteries documentary explained', label: 'Mysteries', note: 'Deep storytelling drives huge comment engagement' },
      { keyword: 'viral challenge entertainment highlights', label: 'Challenges', note: 'High Browse Features push with bold thumbnails' },
      { keyword: 'caught on camera unbelievable moments', label: 'Caught on Cam', note: 'Universal visual hook in first 5 seconds' },
      { keyword: 'pop culture breakdown video essay', label: 'Video Essay', note: 'Loyal subscriber base and high watch time' },
    ],
  },
  '27': {
    label: 'Education & Learning',
    items: [
      { keyword: 'microsoft excel complete tutorial for beginners', label: 'Excel Guide', note: 'High evergreen search traffic from professionals' },
      { keyword: 'world history documentary animated explained', label: 'History', note: 'Long watch time & high global audience appeal' },
      { keyword: 'english speaking practice daily conversation', label: 'Learn English', note: 'Massive global ESL demand every single day' },
      { keyword: 'how to learn faster study techniques', label: 'Study Tips', note: 'Strong seasonal spikes and evergreen demand' },
      { keyword: 'psychology facts human behavior explained', label: 'Psychology', note: 'High CTR curiosity topics with active comments' },
      { keyword: 'geography and countries explained animated', label: 'Geography', note: 'Engaging educational storytelling with broad appeal' },
    ],
  },
  '28': {
    label: 'Science & Technology',
    items: [
      { keyword: 'future technology innovations documentary', label: 'Future Tech', note: 'High CTR with futuristic visuals and strong RPM' },
      { keyword: 'space universe discoveries documentary 4k', label: 'Space & Cosmos', note: 'Ultra-high watch time evergreen science niche' },
      { keyword: 'how modern machines work 3d animation', label: '3D Explained', note: 'Visual engineering content loved worldwide' },
      { keyword: 'latest artificial intelligence breakthroughs', label: 'AI News', note: 'Fast trending velocity in global tech searches' },
      { keyword: 'amazing science experiments explained', label: 'Experiments', note: 'Strong visual hook & family-friendly monetization' },
      { keyword: 'quantum physics simplified for beginners', label: 'Deep Science', note: 'Curiosity-driven audience with long watch sessions' },
    ],
  },
  ai_coding: {
    label: 'AI, Coding & Programming',
    items: [
      { keyword: 'best free AI tools workflow tutorial', label: 'AI Tools', note: 'Huge demand from creators, marketers & developers' },
      { keyword: 'python programming full course for beginners', label: 'Python Course', note: 'Top coding search keyword globally' },
      { keyword: 'build web app with AI coding tutorial', label: 'AI Coding', note: 'Fast-growing high-CPM developer niche' },
      { keyword: 'ai automation tutorial step by step', label: 'AI Automation', note: 'High business-owner intent and sponsor value' },
      { keyword: 'react typescript project tutorial beginners', label: 'Web Dev', note: 'Strong playlist binge-watching behavior' },
      { keyword: 'prompt engineering tips chatgpt gemini', label: 'Prompting', note: 'Practical daily-use search traffic' },
    ],
  },
  review_gadget: {
    label: 'Gadget & Tech Reviews',
    items: [
      { keyword: 'best budget smartphone review comparison', label: 'Budget Phones', note: 'Highest commercial search intent in tech' },
      { keyword: 'best laptop for students and creators', label: 'Best Laptops', note: 'High RPM & strong affiliate conversion' },
      { keyword: 'desk setup tour minimalist tech gear', label: 'Desk Setup', note: 'Visual aesthetic niche with loyal followers' },
      { keyword: 'honest long term review after 30 days', label: 'Long-Term', note: 'Builds strong viewer trust & subscriber growth' },
      { keyword: 'best budget wireless earbuds comparison', label: 'Audio Gear', note: 'Evergreen accessory buying-guide traffic' },
      { keyword: 'smartphone camera test comparison', label: 'Camera Test', note: 'High comment engagement & viewer debate' },
    ],
  },
  '26': {
    label: 'How-To, Style & DIY',
    items: [
      { keyword: 'video editing tutorial beginners step by step', label: 'Video Editing', note: 'Consistent demand from aspiring creators' },
      { keyword: 'skincare routine glowing skin beginners', label: 'Skincare', note: 'High sponsor value & repeat viewership' },
      { keyword: 'easy diy home organization hacks', label: 'DIY & Home', note: 'Strong evergreen problem-solving traffic' },
      { keyword: 'canva graphic design tutorial beginners', label: 'Canva Design', note: 'Popular for freelancers and small businesses' },
      { keyword: 'minimalist wardrobe style tips', label: 'Fashion Style', note: 'High aesthetic appeal & evergreen views' },
      { keyword: 'smartphone photography tips look professional', label: 'Mobile Photo', note: 'Broad universal audience appeal' },
    ],
  },
  finance_biz: {
    label: 'Business, Finance & Investing',
    items: [
      { keyword: 'investing for beginners stock market guide', label: 'Investing', note: 'Top-tier YouTube RPM & evergreen demand' },
      { keyword: 'online business ideas low startup cost', label: 'Business Ideas', note: 'High CTR & strong entrepreneurial audience' },
      { keyword: 'personal finance budgeting save money fast', label: 'Budgeting', note: 'Relatable evergreen financial education' },
      { keyword: 'passive income side hustle ideas realistic', label: 'Side Hustle', note: 'High search volume among young professionals' },
      { keyword: 'business case study how brands grow', label: 'Case Studies', note: 'Documentary business format with high retention' },
      { keyword: 'crypto market analysis bitcoin explained', label: 'Crypto', note: 'High engagement during active market cycles' },
    ],
  },
  podcast_talk: {
    label: 'Podcast & Talkshow',
    items: [
      { keyword: 'entrepreneur success story podcast interview', label: 'Founders', note: 'Long-form watch time & high-value audience' },
      { keyword: 'psychology self growth podcast clips', label: 'Mindset Clips', note: 'Great for Shorts funnel into full episodes' },
      { keyword: 'true crime mystery podcast episode', label: 'True Crime', note: 'Dedicated listener base with 45+ min sessions' },
      { keyword: 'tech and AI founder podcast discussion', label: 'Tech Talk', note: 'High CPM & trending industry insights' },
      { keyword: 'comedy podcast funny highlights clips', label: 'Comedy Clips', note: 'High viral shareability and engagement' },
      { keyword: 'health neuroscience expert podcast', label: 'Health Talk', note: 'High viewer trust and bookmark/save rate' },
    ],
  },
  '22': {
    label: 'Vlogs & People',
    items: [
      { keyword: 'aesthetic daily vlog slow living', label: 'Slow Living', note: 'Calming cinematic vlogs with global reach' },
      { keyword: 'a day in my life productive routine', label: 'Day in My Life', note: 'Popular storytelling format with high relatability' },
      { keyword: 'room makeover minimalist transformation', label: 'Room Makeover', note: 'Before-and-after hook drives strong CTR' },
      { keyword: 'living abroad expat life vlog', label: 'Living Abroad', note: 'High curiosity search traffic globally' },
      { keyword: 'silent vlog cooking cozy apartment life', label: 'Silent Vlog', note: 'Cross-cultural appeal with zero language barrier' },
      { keyword: 'minimalist lifestyle declutter vlog', label: 'Minimalism', note: 'Loyal community & high watch completion' },
    ],
  },
  '1': {
    label: 'Film & Animation',
    items: [
      { keyword: 'movie recap thriller plot twist explained', label: 'Movie Recap', note: 'Massive global views & strong session retention' },
      { keyword: 'best sci fi movies explained ending', label: 'Ending Explained', note: 'High search traffic right after movie releases' },
      { keyword: 'animated short film emotional storytelling', label: 'Short Film', note: 'High shareability & global non-verbal reach' },
      { keyword: 'top trending anime review breakdown', label: 'Anime Review', note: 'Passionate community with high comment velocity' },
      { keyword: 'blender 3d animation tutorial beginners', label: '3D Animation', note: 'Evergreen creator-learning niche' },
      { keyword: 'upcoming movies trailer breakdown analysis', label: 'Trailer Analysis', note: 'Fast trending spikes on major film announcements' },
    ],
  },
  '25': {
    label: 'News & Politics',
    items: [
      { keyword: 'breaking world news analysis today', label: 'World News', note: 'Real-time daily search spikes' },
      { keyword: 'global economy market update explained', label: 'Economy News', note: 'High-RPM mature audience' },
      { keyword: 'geopolitics documentary map explained', label: 'Geopolitics', note: 'Visual explainer format with very long watch time' },
      { keyword: 'daily news summary headlines 5 minutes', label: 'Daily Brief', note: 'Builds daily habitual returning viewers' },
      { keyword: 'tech policy and AI regulation news', label: 'Tech Policy', note: 'High engagement among tech & business viewers' },
      { keyword: 'investigative journalism mini documentary', label: 'Mini Doc', note: 'High shareability & authority building' },
    ],
  },
  '23': {
    label: 'Comedy & Sketches',
    items: [
      { keyword: 'relatable everyday life comedy skit', label: 'Relatable Skit', note: 'Highest share rate across Shorts and feed' },
      { keyword: 'stand up comedy best crowd work clips', label: 'Stand Up', note: 'Fast-growing viral clip format' },
      { keyword: 'funny parody viral trends comedy', label: 'Parody', note: 'Rides existing viral waves effectively' },
      { keyword: 'try not to laugh funny compilation', label: 'Funny Clips', note: 'Huge evergreen entertainment search volume' },
      { keyword: 'wholesome funny prank public reactions', label: 'Wholesome Prank', note: 'Advertiser-safe comedy with high CTR' },
      { keyword: 'office work life comedy sketch', label: 'Work Comedy', note: 'Highly relatable for adult working audiences' },
    ],
  },
  '17': {
    label: 'Sports',
    items: [
      { keyword: 'football match highlights tactical analysis', label: 'Football', note: 'Huge global spikes every matchday' },
      { keyword: 'nba basketball best plays breakdown', label: 'Basketball', note: 'High international engagement & debate' },
      { keyword: 'calisthenics beginner workout progression', label: 'Calisthenics', note: 'Evergreen athletic skill-learning traffic' },
      { keyword: 'combat sports mma boxing technique analysis', label: 'Combat Sports', note: 'Passionate fanbase with high retention' },
      { keyword: 'badminton pro match highlights rallies', label: 'Badminton', note: 'Massive Asian & global viewership' },
      { keyword: 'motorsport f1 motogp race review', label: 'Motorsport', note: 'Consistent weekend search surges' },
    ],
  },
  '19': {
    label: 'Travel, Nature & Food',
    items: [
      { keyword: 'street food tour best local food', label: 'Street Food', note: 'Universal visual appeal & massive global reach' },
      { keyword: 'solo camping heavy rain relaxing nature', label: 'Solo Camping', note: 'High watch time & soothing cinematic audio' },
      { keyword: 'travel guide hidden gems budget tips', label: 'Travel Guide', note: 'High-intent trip planning searches' },
      { keyword: 'easy 15 minute dinner recipes delicious', label: 'Quick Recipes', note: 'Evergreen daily search volume worldwide' },
      { keyword: 'walking tour 4k city ambience rain', label: '4K Walk Tour', note: 'Great for Smart TV long-session viewers' },
      { keyword: 'luxury hotel villa tour review', label: 'Hotel Tour', note: 'High CPM travel & hospitality niche' },
    ],
  },
  '2': {
    label: 'Automotive',
    items: [
      { keyword: 'new car test drive honest review', label: 'Car Review', note: 'High commercial CPM from auto advertisers' },
      { keyword: 'electric vehicle ev real world range test', label: 'EV Review', note: 'Fast-growing automotive search category' },
      { keyword: 'classic car restoration transformation timelapse', label: 'Restoration', note: 'Satisfying visual storytelling with global appeal' },
      { keyword: 'best reliable used cars to buy guide', label: 'Used Cars', note: 'High evergreen buyer-intent search traffic' },
      { keyword: 'motorcycle ride pov exhaust sound 4k', label: 'Moto POV', note: 'Zero language barrier & immersive audio' },
      { keyword: 'diy car detailing deep cleaning satisfying', label: 'Car Detailing', note: 'Oddly satisfying niche with strong retention' },
    ],
  },
  '15': {
    label: 'Pets & Animals',
    items: [
      { keyword: 'funny cute cats compilation adorable', label: 'Cute Cats', note: 'Universal evergreen viral entertainment' },
      { keyword: 'dog training tips puppy obedience beginners', label: 'Dog Training', note: 'High search intent from new pet owners' },
      { keyword: 'planted aquarium aquascape setup timelapse', label: 'Aquascape', note: 'Relaxing visual hobby with loyal audience' },
      { keyword: 'wildlife nature documentary 4k animals', label: 'Wildlife 4K', note: 'High watch time on TV and desktop screens' },
      { keyword: 'cat care tips healthy diet grooming', label: 'Cat Care', note: 'Consistent evergreen search demand' },
      { keyword: 'fishing adventure big catch outdoor', label: 'Fishing', note: 'Dedicated outdoor hobby community' },
    ],
  },
  health_fit: {
    label: 'Health & Fitness',
    items: [
      { keyword: '15 minute home workout no equipment', label: 'Home Workout', note: 'High completion rate & daily repeat views' },
      { keyword: 'healthy meal prep high protein budget', label: 'Meal Prep', note: 'Strong evergreen fitness & nutrition demand' },
      { keyword: 'morning stretching routine flexibility mobility', label: 'Morning Stretch', note: 'Peak daily traffic in morning hours' },
      { keyword: 'beginner yoga flow stress relief', label: 'Yoga Flow', note: 'Loyal returning audience with long sessions' },
      { keyword: 'science based fat loss nutrition tips', label: 'Fat Loss Tips', note: 'High CTR & high viewer trust' },
      { keyword: 'back pain relief exercises physical therapy', label: 'Pain Relief', note: 'Strong evergreen problem-solving traffic' },
    ],
  },
  kids_edu: {
    label: 'Kids & Family',
    items: [
      { keyword: 'kids educational songs nursery rhymes', label: 'Kids Songs', note: 'Massive repeat viewership globally' },
      { keyword: 'bedtime stories for kids calming animation', label: 'Bedtime Story', note: 'Peak evening playback by parents' },
      { keyword: 'learn phonics numbers preschool animation', label: 'Early Learning', note: 'Evergreen educational search volume' },
      { keyword: 'easy kids craft diy activities at home', label: 'Kids Crafts', note: 'Targets parents with better ad revenue' },
      { keyword: 'positive parenting tips toddler behavior', label: 'Parenting', note: 'High engagement & community comments' },
      { keyword: 'fun science experiments for kids at home', label: 'Kids Science', note: 'Great family-friendly weekend viewing' },
    ],
  },
  motivation: {
    label: 'Motivation & Self-Improvement',
    items: [
      { keyword: 'morning motivation speech discipline mindset', label: 'Morning Mindset', note: 'Strong morning routine search volume' },
      { keyword: 'how to build good habits stop procrastinating', label: 'Stop Procrastinate', note: 'High evergreen demand among students & workers' },
      { keyword: 'stoicism philosophy daily life lessons', label: 'Stoicism', note: 'High retention faceless narration niche' },
      { keyword: 'how to stop overthinking mental clarity', label: 'Mental Clarity', note: 'Strong emotional resonance & comment engagement' },
      { keyword: 'book summary top self improvement books', label: 'Book Summary', note: 'Loyal lifelong-learner subscriber base' },
      { keyword: 'confidence communication social skills tips', label: 'Social Skills', note: 'Practical evergreen self-growth topic' },
    ],
  },
};

// Broad single/short keyword refinements for Indonesia (ID) across ALL niches
const BROAD_REFINEMENTS_ID: Record<string, { refined: string; reason: string; categoryId: string; isMusic?: boolean }> = {
  // Musik & Audio
  musik: { refined: 'lagu populer terbaru Indonesia', reason: 'Kata kunci "musik" disempurnakan ke pencarian lagu populer terbaru Indonesia', categoryId: '10', isMusic: true },
  music: { refined: 'lagu populer terbaru Indonesia', reason: 'Kata kunci "music" disempurnakan untuk pasar Indonesia', categoryId: '10', isMusic: true },
  lagu: { refined: 'lagu populer terbaru Indonesia', reason: 'Kata kunci "lagu" disempurnakan ke lagu populer terbaru', categoryId: '10', isMusic: true },
  song: { refined: 'lagu populer terbaru Indonesia', reason: 'Kata kunci "song" disempurnakan ke lagu populer Indonesia', categoryId: '10', isMusic: true },
  songs: { refined: 'lagu populer terbaru Indonesia', reason: 'Kata kunci "songs" disempurnakan ke lagu populer Indonesia', categoryId: '10', isMusic: true },
  pop: { refined: 'lagu pop Indonesia terbaru populer', reason: 'Disempurnakan ke rilisan & kompilasi pop Indonesia yang sedang naik', categoryId: '10', isMusic: true },
  dangdut: { refined: 'dangdut koplo terbaru populer Indonesia', reason: 'Disempurnakan ke pencarian dangdut koplo terpopuler', categoryId: '10', isMusic: true },
  koplo: { refined: 'dangdut koplo terbaru full album', reason: 'Disempurnakan ke format album/kompilasi koplo yang paling dicari', categoryId: '10', isMusic: true },
  sholawat: { refined: 'sholawat penenang hati merdu terbaru', reason: 'Disempurnakan ke pencarian sholawat merdu dengan jam tayang tinggi', categoryId: '10', isMusic: true },
  karaoke: { refined: 'karaoke lagu populer Indonesia tanpa vokal', reason: 'Disempurnakan ke pencarian karaoke populer', categoryId: '10', isMusic: true },
  dj: { refined: 'remix dj viral tiktok full bass terbaru', reason: 'Disempurnakan ke tren remix DJ terbaru', categoryId: '10', isMusic: true },
  remix: { refined: 'remix dj viral terbaru full bass', reason: 'Disempurnakan ke pencarian remix viral terbaru', categoryId: '10', isMusic: true },
  rock: { refined: 'lagu slow rock nostalgia populer terbaik', reason: 'Disempurnakan ke pencarian slow rock populer', categoryId: '10', isMusic: true },
  galau: { refined: 'lagu galau sedih Indonesia terbaru', reason: 'Disempurnakan ke pencarian lagu galau Indonesia', categoryId: '10', isMusic: true },
  nostalgia: { refined: 'lagu nostalgia kenangan 80an 90an terbaik', reason: 'Disempurnakan ke pencarian lagu nostalgia 80an-90an', categoryId: '10', isMusic: true },
  // Lofi / Relaksasi / Tidur / ASMR
  relaksasi: { refined: 'musik relaksasi pengantar tidur lelap', reason: 'Disempurnakan ke pencarian relaksasi & tidur populer', categoryId: 'lofi_ambient', isMusic: true },
  lofi: { refined: 'musik lofi santai fokus belajar kerja', reason: 'Disempurnakan ke pencarian lofi fokus & belajar', categoryId: 'lofi_ambient', isMusic: true },
  akustik: { refined: 'musik akustik kafe santai populer', reason: 'Disempurnakan ke pencarian akustik kafe santai', categoryId: 'lofi_ambient', isMusic: true },
  jazz: { refined: 'musik jazz kafe santai relaksasi', reason: 'Disempurnakan ke pencarian jazz santai', categoryId: 'lofi_ambient', isMusic: true },
  instrumental: { refined: 'musik instrumental santai penenang hati', reason: 'Disempurnakan ke pencarian musik instrumental santai', categoryId: 'lofi_ambient', isMusic: true },
  meditasi: { refined: 'musik meditasi penenang pikiran penghilang stres', reason: 'Disempurnakan ke niche meditasi & terapi stres', categoryId: 'lofi_ambient', isMusic: true },
  tidur: { refined: 'suara hujan dan musik pengantar tidur lelap', reason: 'Disempurnakan ke pencarian pengantar tidur populer', categoryId: 'nature_sleep', isMusic: true },
  hujan: { refined: 'suara hujan lebat alami pengantar tidur', reason: 'Disempurnakan ke niche suara hujan pengantar tidur', categoryId: 'nature_sleep', isMusic: true },
  alam: { refined: 'suara alam hujan sungai relaksasi tidur', reason: 'Disempurnakan ke niche suara alam & tidur', categoryId: 'nature_sleep', isMusic: true },
  asmr: { refined: 'asmr suara menenangkan relaksasi tidur cepat', reason: 'Disempurnakan ke pencarian ASMR populer', categoryId: 'asmr_study' },
  // Gaming
  game: { refined: 'gameplay game seru viral terbaru Indonesia', reason: 'Disempurnakan ke pencarian gameplay terbaru Indonesia', categoryId: '20' },
  gaming: { refined: 'gameplay game viral terbaru Indonesia', reason: 'Disempurnakan ke pencarian gaming viral Indonesia', categoryId: '20' },
  mlbb: { refined: 'gameplay mobile legends rank mythic terbaru', reason: 'Disempurnakan ke pencarian gameplay MLBB populer', categoryId: '20' },
  ff: { refined: 'gameplay free fire terbaru headshot viral', reason: 'Disempurnakan ke pencarian Free Fire populer', categoryId: '20' },
  minecraft: { refined: 'minecraft survival 100 hari Indonesia seru', reason: 'Disempurnakan ke format Minecraft paling tinggi retensinya', categoryId: '20' },
  roblox: { refined: 'roblox gameplay seru viral terbaru Indonesia', reason: 'Disempurnakan ke pencarian Roblox viral Indonesia', categoryId: '20' },
  // Hiburan / Horor / Misteri
  hiburan: { refined: 'video hiburan seru viral terbaru Indonesia', reason: 'Disempurnakan ke konten hiburan populer Indonesia', categoryId: '24' },
  horor: { refined: 'cerita horor kisah nyata terseram terbaru', reason: 'Disempurnakan ke niche cerita horor berdurasi tonton tinggi', categoryId: '24' },
  misteri: { refined: 'kisah misteri dunia nyata belum terpecahkan', reason: 'Disempurnakan ke konten storytelling misteri populer', categoryId: '24' },
  fakta: { refined: 'fakta unik dunia jarang diketahui orang', reason: 'Disempurnakan ke format fakta unik CTR tinggi', categoryId: '24' },
  // Edukasi / Sains / AI / Coding / Gadget
  edukasi: { refined: 'video edukasi pengetahuan menarik mudah dipahami', reason: 'Disempurnakan ke konten edukasi populer', categoryId: '27' },
  belajar: { refined: 'cara belajar efektif cepat paham pemula', reason: 'Disempurnakan ke pencarian tips belajar populer', categoryId: '27' },
  excel: { refined: 'tutorial microsoft excel lengkap pemula untuk kerja', reason: 'Disempurnakan ke pencarian tutorial Excel paling tinggi', categoryId: '27' },
  sejarah: { refined: 'sejarah dunia dan indonesia diceritakan seru', reason: 'Disempurnakan ke niche storytelling sejarah', categoryId: '27' },
  sains: { refined: 'penjelasan sains luar angkasa menarik Indonesia', reason: 'Disempurnakan ke konten sains populer', categoryId: '28' },
  teknologi: { refined: 'perkembangan teknologi AI dan gadget terbaru Indonesia', reason: 'Disempurnakan ke pencarian teknologi terkini', categoryId: '28' },
  ai: { refined: 'tutorial AI gratis untuk produktivitas terbaru Indonesia', reason: 'Disempurnakan ke pencarian AI paling populer saat ini', categoryId: 'ai_coding' },
  coding: { refined: 'belajar coding pemrograman dari nol pemula Indonesia', reason: 'Disempurnakan ke pencarian belajar coding pemula', categoryId: 'ai_coding' },
  python: { refined: 'tutorial belajar python pemula lengkap Indonesia', reason: 'Disempurnakan ke panduan Python paling dicari', categoryId: 'ai_coding' },
  gadget: { refined: 'review HP dan gadget terbaik terbaru Indonesia', reason: 'Disempurnakan ke pencarian review gadget terpopuler', categoryId: 'review_gadget' },
  hp: { refined: 'rekomendasi HP terbaik terbaru harga terjangkau', reason: 'Disempurnakan ke pencarian rekomendasi HP paling tinggi', categoryId: 'review_gadget' },
  laptop: { refined: 'rekomendasi laptop terbaik mahasiswa kerja terbaru', reason: 'Disempurnakan ke pencarian rekomendasi laptop terpopuler', categoryId: 'review_gadget' },
  // Tutorial / Gaya / Bisnis / Keuangan / Podcast
  tutorial: { refined: 'tutorial lengkap pemula mudah dipahami terbaru', reason: 'Disempurnakan ke pencarian tutorial pemula', categoryId: '26' },
  editing: { refined: 'tutorial edit video capcut estetik pemula', reason: 'Disempurnakan ke pencarian edit video paling banyak dicari', categoryId: '26' },
  canva: { refined: 'tutorial desain canva mudah cepat pemula', reason: 'Disempurnakan ke panduan Canva populer', categoryId: '26' },
  skincare: { refined: 'tips skincare pemula mencerahkan wajah alami', reason: 'Disempurnakan ke pencarian skincare populer Indonesia', categoryId: '26' },
  makeup: { refined: 'tutorial makeup natural pemula tahan lama', reason: 'Disempurnakan ke pencarian tutorial makeup populer', categoryId: '26' },
  bisnis: { refined: 'ide bisnis modal kecil untung besar terbaru Indonesia', reason: 'Disempurnakan ke pencarian peluang bisnis ber-RPM tinggi', categoryId: 'finance_biz' },
  keuangan: { refined: 'cara mengatur keuangan dan investasi pemula Indonesia', reason: 'Disempurnakan ke pencarian edukasi keuangan populer', categoryId: 'finance_biz' },
  saham: { refined: 'belajar investasi saham pemula dari nol Indonesia', reason: 'Disempurnakan ke pencarian saham pemula Indonesia', categoryId: 'finance_biz' },
  investasi: { refined: 'tips investasi pemula aman menguntungkan Indonesia', reason: 'Disempurnakan ke pencarian investasi pemula', categoryId: 'finance_biz' },
  crypto: { refined: 'edukasi dan analisa crypto bitcoin pemula terbaru', reason: 'Disempurnakan ke pencarian crypto terkini', categoryId: 'finance_biz' },
  jualan: { refined: 'ide jualan makanan laris modal kecil untung besar', reason: 'Disempurnakan ke pencarian ide jualan UMKM terpopuler', categoryId: 'finance_biz' },
  podcast: { refined: 'podcast inspiratif obrolan seru terbaru Indonesia', reason: 'Disempurnakan ke pencarian podcast populer Indonesia', categoryId: 'podcast_talk' },
  // Vlog / Film / Berita / Komedi / Olahraga
  vlog: { refined: 'daily vlog kehidupan sehari hari estetik Indonesia', reason: 'Disempurnakan ke pencarian vlog populer', categoryId: '22' },
  film: { refined: 'alur cerita film terbaik penuh plot twist', reason: 'Disempurnakan ke format alur cerita film paling populer', categoryId: '1' },
  anime: { refined: 'rekomendasi dan ulasan anime terbaru populer', reason: 'Disempurnakan ke pencarian anime populer', categoryId: '1' },
  berita: { refined: 'berita viral hari ini terbaru Indonesia', reason: 'Disempurnakan ke pencarian berita terkini Indonesia', categoryId: '25' },
  komedi: { refined: 'sketsa komedi lucu bikin ngakak Indonesia', reason: 'Disempurnakan ke pencarian komedi lokal populer', categoryId: '23' },
  lucu: { refined: 'video lucu bikin ngakak komedi terbaru', reason: 'Disempurnakan ke pencarian video lucu populer', categoryId: '23' },
  olahraga: { refined: 'latihan olahraga di rumah dan highlight terbaru', reason: 'Disempurnakan ke pencarian olahraga populer', categoryId: '17' },
  bola: { refined: 'highlight sepak bola dan berita timnas terbaru', reason: 'Disempurnakan ke pencarian sepak bola terpopuler', categoryId: '17' },
  badminton: { refined: 'highlight badminton Indonesia terbaru seru', reason: 'Disempurnakan ke pencarian badminton populer', categoryId: '17' },
  // Travel / Kuliner / Otomotif / Hewan / Kesehatan / Anak / Motivasi
  travel: { refined: 'rekomendasi tempat wisata alam hits terbaru Indonesia', reason: 'Disempurnakan ke pencarian wisata populer Indonesia', categoryId: '19' },
  wisata: { refined: 'rekomendasi wisata hits viral terbaru Indonesia', reason: 'Disempurnakan ke pencarian wisata viral Indonesia', categoryId: '19' },
  kuliner: { refined: 'kuliner viral enak murah terbaru Indonesia', reason: 'Disempurnakan ke pencarian kuliner viral Indonesia', categoryId: '19' },
  masak: { refined: 'resep masakan rumahan enak mudah praktis', reason: 'Disempurnakan ke pencarian resep masakan populer', categoryId: '19' },
  resep: { refined: 'resep masakan rumahan simple enak terbaru', reason: 'Disempurnakan ke pencarian resep rumahan terpopuler', categoryId: '19' },
  kopi: { refined: 'cara seduh kopi enak dan inspirasi kedai kopi', reason: 'Disempurnakan ke pencarian kopi & kafe populer', categoryId: '19' },
  otomotif: { refined: 'review mobil dan motor terbaru Indonesia', reason: 'Disempurnakan ke pencarian otomotif terpopuler', categoryId: '2' },
  mobil: { refined: 'review mobil terbaru dan tips mobil bekas terbaik', reason: 'Disempurnakan ke pencarian review mobil Indonesia', categoryId: '2' },
  motor: { refined: 'review motor terbaru dan modifikasi keren Indonesia', reason: 'Disempurnakan ke pencarian motor populer Indonesia', categoryId: '2' },
  hewan: { refined: 'video hewan peliharaan lucu dan tips perawatan', reason: 'Disempurnakan ke pencarian konten hewan populer', categoryId: '15' },
  kucing: { refined: 'video kucing lucu menggemaskan dan cara merawatnya', reason: 'Disempurnakan ke pencarian kucing populer di YouTube', categoryId: '15' },
  burung: { refined: 'masteran suara burung kicau gacor jernih', reason: 'Disempurnakan ke pencarian kicau burung paling dicari', categoryId: '15' },
  mancing: { refined: 'mancing ikan besar strike seru spot mantap', reason: 'Disempurnakan ke pencarian mancing mania populer', categoryId: '15' },
  kesehatan: { refined: 'tips kesehatan alami dan gaya hidup sehat', reason: 'Disempurnakan ke pencarian edukasi kesehatan populer', categoryId: 'health_fit' },
  diet: { refined: 'tips diet sehat menurunkan berat badan alami', reason: 'Disempurnakan ke pencarian diet sehat populer', categoryId: 'health_fit' },
  fitness: { refined: 'olahraga workout di rumah pemula tanpa alat', reason: 'Disempurnakan ke pencarian workout rumahan terpopuler', categoryId: 'health_fit' },
  anak: { refined: 'lagu anak edukasi ceria dan kartun Indonesia', reason: 'Disempurnakan ke pencarian konten anak edukatif', categoryId: 'kids_edu', isMusic: true },
  kartun: { refined: 'kartun animasi anak edukasi seru Indonesia', reason: 'Disempurnakan ke pencarian kartun edukasi anak', categoryId: 'kids_edu' },
  motivasi: { refined: 'motivasi hidup sukses penuh makna penyemangat', reason: 'Disempurnakan ke pencarian motivasi populer', categoryId: 'motivation' },
  psikologi: { refined: 'edukasi psikologi cara mengatasi overthinking hidup', reason: 'Disempurnakan ke pencarian psikologi populer', categoryId: 'motivation' },
};

// Broad single/short keyword refinements for International / Non-ID regions (English) across ALL niches
const BROAD_REFINEMENTS_EN: Record<string, { refined: string; reason: string; categoryId: string; isMusic?: boolean }> = {
  musik: { refined: 'latest popular music hits', reason: 'Kata kunci "musik" diterjemahkan & disempurnakan ke bahasa Inggris', categoryId: '10', isMusic: true },
  music: { refined: 'latest popular music hits', reason: 'Broad keyword "music" refined to trending popular music hits', categoryId: '10', isMusic: true },
  lagu: { refined: 'latest popular songs hits', reason: 'Kata kunci "lagu" diterjemahkan & disempurnakan ke bahasa Inggris', categoryId: '10', isMusic: true },
  song: { refined: 'latest popular songs hits', reason: 'Broad keyword "song" refined to trending songs', categoryId: '10', isMusic: true },
  songs: { refined: 'latest popular songs hits', reason: 'Broad keyword "songs" refined to trending songs', categoryId: '10', isMusic: true },
  pop: { refined: 'latest pop music hits playlist', reason: 'Refined to trending pop music hits', categoryId: '10', isMusic: true },
  dangdut: { refined: 'indonesian dangdut koplo remix hits', reason: 'Disempurnakan untuk pencarian internasional', categoryId: '10', isMusic: true },
  sholawat: { refined: 'peaceful islamic nasheed relaxing vocals', reason: 'Diterjemahkan & disempurnakan ke pasar global', categoryId: '10', isMusic: true },
  relaksasi: { refined: 'relaxing sleep music deep calm', reason: 'Diterjemahkan & disempurnakan ke bahasa Inggris', categoryId: 'lofi_ambient', isMusic: true },
  tidur: { refined: 'deep sleep relaxing rain sounds', reason: 'Diterjemahkan & disempurnakan ke bahasa Inggris', categoryId: 'nature_sleep', isMusic: true },
  lofi: { refined: 'lofi hip hop beats chill study music', reason: 'Disempurnakan ke pencarian lofi global', categoryId: 'lofi_ambient', isMusic: true },
  akustik: { refined: 'relaxing acoustic cafe guitar music', reason: 'Diterjemahkan & disempurnakan ke bahasa Inggris', categoryId: 'lofi_ambient', isMusic: true },
  karaoke: { refined: 'karaoke popular songs with lyrics', reason: 'Disempurnakan ke pencarian karaoke global', categoryId: '10', isMusic: true },
  dj: { refined: 'trending dj remix viral bass hits', reason: 'Disempurnakan ke tren DJ remix global', categoryId: '10', isMusic: true },
  remix: { refined: 'trending viral remix songs playlist', reason: 'Disempurnakan ke pencarian remix global', categoryId: '10', isMusic: true },
  jazz: { refined: 'relaxing coffee shop jazz music', reason: 'Disempurnakan ke pencarian jazz kafe global', categoryId: 'lofi_ambient', isMusic: true },
  rock: { refined: 'classic slow rock greatest hits playlist', reason: 'Disempurnakan ke pencarian slow rock global', categoryId: '10', isMusic: true },
  galau: { refined: 'sad emotional heartbreak songs playlist', reason: 'Diterjemahkan & disempurnakan ke bahasa Inggris', categoryId: '10', isMusic: true },
  nostalgia: { refined: '80s 90s classic nostalgia greatest hits', reason: 'Disempurnakan ke pencarian lagu nostalgia global', categoryId: '10', isMusic: true },
  instrumental: { refined: 'calming instrumental piano ambient music', reason: 'Disempurnakan ke pencarian instrumental global', categoryId: 'lofi_ambient', isMusic: true },
  hujan: { refined: 'heavy rain sounds for deep sleep', reason: 'Diterjemahkan & disempurnakan ke bahasa Inggris', categoryId: 'nature_sleep', isMusic: true },
  asmr: { refined: 'asmr relaxing triggers for deep sleep', reason: 'Disempurnakan ke pencarian ASMR global', categoryId: 'asmr_study' },
  game: { refined: 'trending gameplay highlights latest', reason: 'Disempurnakan ke bahasa Inggris untuk lokasi internasional', categoryId: '20' },
  gaming: { refined: 'trending viral gameplay highlights', reason: 'Disempurnakan ke bahasa Inggris untuk lokasi internasional', categoryId: '20' },
  horor: { refined: 'true scary horror stories narration', reason: 'Diterjemahkan & disempurnakan ke bahasa Inggris', categoryId: '24' },
  misteri: { refined: 'unsolved mysteries documentary explained', reason: 'Diterjemahkan & disempurnakan ke bahasa Inggris', categoryId: '24' },
  edukasi: { refined: 'educational documentary explained animated', reason: 'Diterjemahkan & disempurnakan ke bahasa Inggris', categoryId: '27' },
  excel: { refined: 'microsoft excel complete tutorial for beginners', reason: 'Disempurnakan ke tutorial Excel global', categoryId: '27' },
  sejarah: { refined: 'world history documentary animated explained', reason: 'Diterjemahkan & disempurnakan ke bahasa Inggris', categoryId: '27' },
  sains: { refined: 'space science discoveries documentary 4k', reason: 'Diterjemahkan & disempurnakan ke bahasa Inggris', categoryId: '28' },
  teknologi: { refined: 'latest tech innovations gadget review', reason: 'Diterjemahkan & disempurnakan ke bahasa Inggris', categoryId: '28' },
  ai: { refined: 'best free AI tools productivity tutorial', reason: 'Disempurnakan ke pencarian AI global', categoryId: 'ai_coding' },
  coding: { refined: 'programming coding tutorial for beginners', reason: 'Disempurnakan ke pencarian coding global', categoryId: 'ai_coding' },
  python: { refined: 'python programming complete tutorial beginners', reason: 'Disempurnakan ke tutorial Python global', categoryId: 'ai_coding' },
  gadget: { refined: 'best smartphone tech gadget review latest', reason: 'Disempurnakan ke pencarian gadget global', categoryId: 'review_gadget' },
  hp: { refined: 'best budget smartphone review comparison', reason: 'Diterjemahkan & disempurnakan ke bahasa Inggris', categoryId: 'review_gadget' },
  laptop: { refined: 'best laptop review for work and students', reason: 'Disempurnakan ke pencarian laptop global', categoryId: 'review_gadget' },
  tutorial: { refined: 'complete beginner tutorial step by step', reason: 'Disempurnakan ke bahasa Inggris untuk lokasi internasional', categoryId: '26' },
  skincare: { refined: 'daily skincare routine glowing skin beginners', reason: 'Disempurnakan ke pencarian skincare global', categoryId: '26' },
  bisnis: { refined: 'profitable online business ideas for beginners', reason: 'Diterjemahkan & disempurnakan ke bahasa Inggris', categoryId: 'finance_biz' },
  keuangan: { refined: 'personal finance investing tips for beginners', reason: 'Diterjemahkan & disempurnakan ke bahasa Inggris', categoryId: 'finance_biz' },
  saham: { refined: 'stock market investing guide for beginners', reason: 'Diterjemahkan & disempurnakan ke bahasa Inggris', categoryId: 'finance_biz' },
  investasi: { refined: 'investing tips for beginners wealth building', reason: 'Diterjemahkan & disempurnakan ke bahasa Inggris', categoryId: 'finance_biz' },
  crypto: { refined: 'crypto bitcoin market analysis beginners', reason: 'Disempurnakan ke pencarian crypto global', categoryId: 'finance_biz' },
  podcast: { refined: 'top trending podcast interview highlights', reason: 'Disempurnakan ke bahasa Inggris untuk lokasi internasional', categoryId: 'podcast_talk' },
  vlog: { refined: 'aesthetic daily vlog slow living routine', reason: 'Disempurnakan ke pencarian vlog global', categoryId: '22' },
  film: { refined: 'movie recap thriller plot twist explained', reason: 'Diterjemahkan & disempurnakan ke bahasa Inggris', categoryId: '1' },
  anime: { refined: 'top trending anime review breakdown', reason: 'Disempurnakan ke pencarian anime global', categoryId: '1' },
  berita: { refined: 'breaking trending world news today', reason: 'Diterjemahkan ke bahasa Inggris untuk lokasi internasional', categoryId: '25' },
  komedi: { refined: 'relatable comedy skit funny highlights', reason: 'Diterjemahkan & disempurnakan ke bahasa Inggris', categoryId: '23' },
  olahraga: { refined: 'sports highlights and home workout routine', reason: 'Diterjemahkan & disempurnakan ke bahasa Inggris', categoryId: '17' },
  bola: { refined: 'football match highlights tactical analysis', reason: 'Diterjemahkan & disempurnakan ke bahasa Inggris', categoryId: '17' },
  travel: { refined: 'travel guide hidden gems budget vlog', reason: 'Disempurnakan ke pencarian travel global', categoryId: '19' },
  wisata: { refined: 'best travel destinations hidden gems guide', reason: 'Diterjemahkan & disempurnakan ke bahasa Inggris', categoryId: '19' },
  masak: { refined: 'easy delicious homemade cooking recipes', reason: 'Diterjemahkan ke bahasa Inggris', categoryId: '19' },
  resep: { refined: 'easy quick delicious cooking recipes', reason: 'Diterjemahkan ke bahasa Inggris', categoryId: '19' },
  kuliner: { refined: 'viral street food culinary tour review', reason: 'Diterjemahkan ke bahasa Inggris', categoryId: '19' },
  kopi: { refined: 'specialty coffee brewing guide aesthetic cafe', reason: 'Diterjemahkan & disempurnakan ke bahasa Inggris', categoryId: '19' },
  otomotif: { refined: 'new car review test drive automotive', reason: 'Diterjemahkan & disempurnakan ke bahasa Inggris', categoryId: '2' },
  mobil: { refined: 'new car honest review test drive', reason: 'Diterjemahkan & disempurnakan ke bahasa Inggris', categoryId: '2' },
  motor: { refined: 'motorcycle review pov ride exhaust sound', reason: 'Diterjemahkan & disempurnakan ke bahasa Inggris', categoryId: '2' },
  kucing: { refined: 'funny cute cats compilation care tips', reason: 'Diterjemahkan & disempurnakan ke bahasa Inggris', categoryId: '15' },
  hewan: { refined: 'cute pets funny animals wildlife 4k', reason: 'Diterjemahkan & disempurnakan ke bahasa Inggris', categoryId: '15' },
  mancing: { refined: 'fishing adventure big catch outdoor', reason: 'Diterjemahkan & disempurnakan ke bahasa Inggris', categoryId: '15' },
  kesehatan: { refined: 'science based health wellness fitness tips', reason: 'Diterjemahkan & disempurnakan ke bahasa Inggris', categoryId: 'health_fit' },
  diet: { refined: 'healthy fat loss diet meal prep tips', reason: 'Diterjemahkan & disempurnakan ke bahasa Inggris', categoryId: 'health_fit' },
  fitness: { refined: '15 minute home workout no equipment', reason: 'Disempurnakan ke pencarian fitness global', categoryId: 'health_fit' },
  anak: { refined: 'kids educational nursery rhymes songs', reason: 'Diterjemahkan ke bahasa Inggris', categoryId: 'kids_edu', isMusic: true },
  motivasi: { refined: 'daily life motivation discipline mindset speech', reason: 'Diterjemahkan ke bahasa Inggris', categoryId: 'motivation' },
  psikologi: { refined: 'psychology facts overcome overthinking habits', reason: 'Diterjemahkan & disempurnakan ke bahasa Inggris', categoryId: 'motivation' },
};

// Multi-word Indonesian phrases -> English (checked before word-by-word translation)
const ID_TO_EN_PHRASES: Array<[RegExp, string]> = [
  [/\blagu populer terbaru indonesia\b/gi, 'latest popular indonesian songs'],
  [/\blagu populer terbaru\b/gi, 'latest popular songs'],
  [/\bmusik populer terbaru\b/gi, 'latest popular music'],
  [/\blagu viral tiktok terbaru\b/gi, 'latest viral tiktok songs'],
  [/\blagu viral terbaru\b/gi, 'latest viral songs'],
  [/\bmusik santai pengantar tidur\b/gi, 'relaxing sleep music'],
  [/\bpengantar tidur lelap\b/gi, 'for deep sleep'],
  [/\bpengantar tidur\b/gi, 'for sleep'],
  [/\btidur nyenyak\b/gi, 'deep sleep'],
  [/\btidur lelap\b/gi, 'deep sleep'],
  [/\bpenenang hati\b/gi, 'calming soothing'],
  [/\bpenenang pikiran\b/gi, 'mind calming'],
  [/\btanpa vokal\b/gi, 'instrumental no vocals'],
  [/\bfokus belajar kerja\b/gi, 'focus study work'],
  [/\bfokus belajar\b/gi, 'study focus'],
  [/\bsuara hujan lebat\b/gi, 'heavy rain sounds'],
  [/\bsuara hujan\b/gi, 'rain sounds'],
  [/\bsuara alam\b/gi, 'nature sounds'],
  [/\blagu sedih santai\b/gi, 'relaxing sad songs'],
  [/\blagu galau sedih\b/gi, 'sad heartbreak songs'],
  [/\blagu sedih\b/gi, 'sad songs'],
  [/\blagu galau\b/gi, 'heartbreak songs'],
  [/\blagu cinta romantis\b/gi, 'romantic love songs'],
  [/\blagu cinta\b/gi, 'love songs'],
  [/\blagu santai\b/gi, 'relaxing songs'],
  [/\blagu terbaru\b/gi, 'latest songs'],
  [/\blagu populer\b/gi, 'popular songs'],
  [/\bmusik santai\b/gi, 'relaxing music'],
  [/\bmusik tidur\b/gi, 'sleep music'],
  [/\bmusik relaksasi\b/gi, 'relaxing music'],
  [/\bmusik sedih\b/gi, 'sad music'],
  [/\bmusik akustik\b/gi, 'acoustic music'],
  [/\bmusik instrumental\b/gi, 'instrumental music'],
  [/\blagu kenangan\b/gi, 'nostalgia classic songs'],
  [/\blagu nostalgia\b/gi, 'nostalgia classic songs'],
  [/\bmusik akustik kafe\b/gi, 'acoustic cafe music'],
  [/\bmudah cepat\b/gi, 'easy fast'],
  [/\bcara membuat\b/gi, 'how to make'],
  [/\bcara cepat\b/gi, 'fast way to'],
  [/\bcara merawat\b/gi, 'how to care for'],
  [/\buntuk pemula\b/gi, 'for beginners'],
  [/\bhari ini\b/gi, 'today'],
  [/\bpaling enak didengar\b/gi, 'best easy listening'],
  [/\benak didengar\b/gi, 'easy listening'],
  [/\bterbaik sepanjang masa\b/gi, 'greatest of all time'],
  [/\bfull album terbaru\b/gi, 'latest full album'],
  [/\bbahasa indonesia\b/gi, 'indonesian'],
  [/\bide bisnis\b/gi, 'business ideas'],
  [/\bmodal kecil\b/gi, 'low budget'],
  [/\bresep masakan\b/gi, 'cooking recipes'],
  [/\balur cerita film\b/gi, 'movie recap'],
  [/\bcerita horor\b/gi, 'horror stories'],
  [/\btempat wisata\b/gi, 'travel destinations'],
];

const ID_TO_EN_WORDS: Record<string, string> = {
  musik: 'music', lagu: 'songs', populer: 'popular', terbaru: 'latest', terbaik: 'best',
  terpopuler: 'most popular', santai: 'relaxing', tenang: 'calm', relaksasi: 'relaxing',
  tidur: 'sleep', lelap: 'deep', nyenyak: 'deep', sedih: 'sad', galau: 'heartbreak',
  cinta: 'love', romantis: 'romantic', bahagia: 'happy', ceria: 'cheerful', semangat: 'energetic',
  olahraga: 'workout', belajar: 'study', kerja: 'work', fokus: 'focus', meditasi: 'meditation',
  terapi: 'therapy', stres: 'stress relief', hujan: 'rain', alam: 'nature', suara: 'sounds',
  kafe: 'cafe', kopi: 'coffee', akustik: 'acoustic', gitar: 'guitar', piano: 'piano',
  biola: 'violin', seruling: 'flute', vokal: 'vocals', lirik: 'lyrics', merdu: 'melodious',
  nostalgia: 'nostalgia', kenangan: 'classic memories', lawas: 'oldies', jadul: 'retro classic',
  klasik: 'classic', daerah: 'traditional', anak: 'kids', bayi: 'baby', pengantar: 'for',
  untuk: 'for', dan: 'and', yang: '', dengan: 'with', tanpa: 'without', dari: 'from',
  di: 'in', ke: 'to', terkenal: 'famous', terhits: 'top hits', hits: 'hits', terkini: 'latest',
  baru: 'new', lama: 'old', cepat: 'fast', lambat: 'slow', pelan: 'soft', lembut: 'soft',
  keras: 'loud', indah: 'beautiful', keren: 'cool', seru: 'exciting', lucu: 'funny',
  horor: 'horror', seram: 'scary', misteri: 'mystery', berita: 'news', film: 'movie',
  komedi: 'comedy', masak: 'cooking', masakan: 'cooking', resep: 'recipe', makanan: 'food',
  minuman: 'drinks', kuliner: 'culinary', jalan: 'travel', wisata: 'travel', liburan: 'vacation',
  cara: 'how to', panduan: 'guide', pemula: 'beginner', lengkap: 'complete', mudah: 'easy',
  rahasia: 'secret', fakta: 'facts', sejarah: 'history', motivasi: 'motivation', hidup: 'life',
  sukses: 'success', bisnis: 'business', keuangan: 'finance', investasi: 'investing', uang: 'money',
  saham: 'stocks', jualan: 'selling', teknologi: 'technology', komputer: 'computer',
  kesehatan: 'health', kecantikan: 'beauty', otomotif: 'automotive', mobil: 'car',
  motor: 'motorcycle', sepakbola: 'football', bola: 'football', malam: 'night', pagi: 'morning',
  sore: 'evening', siang: 'afternoon', harian: 'daily', mingguan: 'weekly', bulanan: 'monthly',
  tahunan: 'yearly', kompilasi: 'compilation', kumpulan: 'collection', daftar: 'playlist',
  putar: 'play', tanah: 'land', hati: 'heart', jiwa: 'soul', pikiran: 'mind', doa: 'prayer',
  religi: 'religious', islami: 'islamic', rohani: 'spiritual', kucing: 'cat', anjing: 'dog',
  burung: 'bird', ikan: 'fish', mancing: 'fishing', hewan: 'animals', tanaman: 'plants',
  pertanian: 'farming', rumah: 'home', kamar: 'room', murah: 'budget', mahal: 'luxury',
  wajah: 'face', kulit: 'skin', perut: 'belly', diet: 'diet', kurus: 'weight loss',
  menggambar: 'drawing', desain: 'design', foto: 'photography', kamera: 'camera',
};

const INDONESIAN_SIGNAL_WORDS = new Set([
  ...Object.keys(ID_TO_EN_WORDS),
  'indonesia', 'nusantara', 'jawa', 'sunda', 'minang', 'batak', 'melayu', 'bali',
  'sholawat', 'dangdut', 'koplo', 'campursari', 'keroncong', 'qasidah',
  'banget', 'paling', 'sangat', 'bikin', 'buat', 'bisa', 'tidak', 'nggak', 'gak',
  'adalah', 'atau', 'juga', 'lagi', 'sedang', 'sudah', 'belum', 'akan', 'tentang',
  'terdengar', 'didengar', 'menenangkan', 'menyenangkan', 'menyentuh', 'baper',
  'patah', 'rindu', 'kangen', 'sendiri', 'hujan', 'senja', 'fajar', 'rumahan', 'jajanan',
]);

const MUSIC_SIGNAL_REGEX = /\b(musik|music|lagu|song|songs|pop|dangdut|koplo|sholawat|lofi|akustik|acoustic|karaoke|dj|remix|jazz|rock|galau|nostalgia|instrumental|piano|gitar|guitar|biola|vokal|lirik|lyrics|album|playlist|beats|ballad|melodi|melody|relaksasi|relaxing|tidur|sleep|hujan|rain|ambient|chill|cover)\b/i;

const ALREADY_REFINED_MODIFIER_RX = /\b(terbaru|populer|terpopuler|lengkap|terbaik|pemula|viral|tutorial|review|gameplay|resep|full album|tips|cara|panduan|latest|popular|best|beginners|beginner|guide|complete|highlights|2025|2026)\b/i;

export function looksIndonesian(text: string): boolean {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return false;
  return words.some((w) => INDONESIAN_SIGNAL_WORDS.has(w));
}

function detectCategoryFromKeyword(normalized: string, explicitCategoryId: string): string {
  const cat = (explicitCategoryId || 'all').trim();
  if (cat && cat.toLowerCase() !== 'all' && CATEGORY_POPULAR_KEYWORDS_ID[cat]) {
    return cat;
  }
  if (!normalized) return 'all';
  if (/\b(lofi|lo-fi|ambient|relaksasi|relaxing|meditasi|meditation|432hz|piano tenang|jazz kafe)\b/i.test(normalized)) return 'lofi_ambient';
  if (/\b(hujan|rain|tidur|sleep|ombak|ocean|white noise|suara alam|nature sounds|insomnia)\b/i.test(normalized)) return 'nature_sleep';
  if (/\b(asmr|study with me|pomodoro|belajar bareng|mukbang)\b/i.test(normalized)) return 'asmr_study';
  if (MUSIC_SIGNAL_REGEX.test(normalized)) return '10';
  if (/\b(game|gaming|gameplay|mlbb|mobile legends|free fire|ff|pubg|valorant|roblox|minecraft|genshin|esports|ps5|steam)\b/i.test(normalized)) return '20';
  if (/\b(ai|chatgpt|gemini|coding|programming|python|javascript|react|website|developer|kode|koding|prompt)\b/i.test(normalized)) return 'ai_coding';
  if (/\b(hp|smartphone|iphone|samsung|xiaomi|laptop|gadget|earbuds|kamera|camera|tablet|smartwatch|unboxing)\b/i.test(normalized)) return 'review_gadget';
  if (/\b(bisnis|business|keuangan|finance|saham|stock|investasi|investing|crypto|bitcoin|umkm|jualan|cuan|uang|money|passive income)\b/i.test(normalized)) return 'finance_biz';
  if (/\b(podcast|talkshow|wawancara|interview|obrolan)\b/i.test(normalized)) return 'podcast_talk';
  if (/\b(skincare|makeup|fashion|canva|capcut|edit video|editing|diy|desain|fotografi|tutorial|cara membuat)\b/i.test(normalized)) return '26';
  if (/\b(excel|word|powerpoint|bahasa inggris|english|sejarah|history|belajar|matematika|edukasi|pelajaran|kuliah)\b/i.test(normalized)) return '27';
  if (/\b(sains|science|luar angkasa|space|teknologi|technology|fisika|robot|mesin|eksperimen)\b/i.test(normalized)) return '28';
  if (/\b(film|movie|anime|kartun|animasi|animation|bioskop|series|drama korea|drakor|alur cerita)\b/i.test(normalized)) return '1';
  if (/\b(berita|news|politik|ekonomi|isu|terkini|geopolitik)\b/i.test(normalized)) return '25';
  if (/\b(komedi|comedy|lucu|ngakak|sketsa|stand up|parodi|prank|kocak)\b/i.test(normalized)) return '23';
  if (/\b(bola|sepak bola|football|soccer|timnas|badminton|basket|nba|motogp|f1|futsal|olahraga|sports)\b/i.test(normalized)) return '17';
  if (/\b(travel|wisata|liburan|hotel|villa|camping|kuliner|masak|masakan|resep|recipe|food|makanan|kopi|coffee|street food)\b/i.test(normalized)) return '19';
  if (/\b(mobil|motor|otomotif|car|motorcycle|modifikasi|bengkel|servis|vespa|toyota|honda|ev)\b/i.test(normalized)) return '2';
  if (/\b(kucing|cat|anjing|dog|burung|bird|kicau|ikan|fish|aquascape|mancing|fishing|hewan|pet|animal)\b/i.test(normalized)) return '15';
  if (/\b(kesehatan|health|diet|fitness|workout|gym|yoga|senam|kalistenik|olahraga rumah|nutrisi)\b/i.test(normalized)) return 'health_fit';
  if (/\b(anak|kids|balita|bayi|dongeng|parenting|tk|paud)\b/i.test(normalized)) return 'kids_edu';
  if (/\b(motivasi|motivation|psikologi|psychology|produktivitas|kebiasaan|habits|overthinking|stoicism|sukses|inspirasi)\b/i.test(normalized)) return 'motivation';
  if (/\b(vlog|daily|room tour|makeover|desa|sehari hari)\b/i.test(normalized)) return '22';
  if (/\b(horor|horror|misteri|mystery|fakta unik|hiburan|entertainment|reaction|challenge)\b/i.test(normalized)) return '24';
  return 'all';
}

function buildUniversalRefinement(cleanKeyword: string, categoryId: string, isID: boolean, region: string): { refined: string; reason: string } {
  const country = REGION_NAME_EN[(region || 'ID').toUpperCase()] || '';
  if (isID) {
    switch (categoryId) {
      case '10':
        return { refined: `lagu ${cleanKeyword} populer terbaru Indonesia`, reason: `Disempurnakan untuk kategori Musik & Audio (${cleanKeyword})` };
      case 'lofi_ambient':
        return { refined: `musik ${cleanKeyword} santai fokus relaksasi`, reason: `Disempurnakan untuk kategori Lofi & Relaksasi` };
      case 'nature_sleep':
        return { refined: `suara ${cleanKeyword} alami pengantar tidur lelap`, reason: `Disempurnakan untuk kategori Suara Alam & Tidur` };
      case 'asmr_study':
        return { refined: `asmr ${cleanKeyword} santai fokus menenangkan`, reason: `Disempurnakan untuk kategori ASMR & Belajar` };
      case '20':
        return { refined: `gameplay ${cleanKeyword} terbaru seru Indonesia`, reason: `Disempurnakan untuk kategori Gaming & Esports` };
      case 'ai_coding':
        return { refined: `tutorial ${cleanKeyword} lengkap pemula Indonesia`, reason: `Disempurnakan untuk kategori AI & Coding` };
      case 'review_gadget':
        return { refined: `review ${cleanKeyword} terbaru lengkap Indonesia`, reason: `Disempurnakan untuk kategori Review Gadget` };
      case '26':
        return { refined: `tutorial ${cleanKeyword} mudah lengkap pemula`, reason: `Disempurnakan untuk kategori Tutorial & How-To` };
      case '27':
        return { refined: `belajar ${cleanKeyword} lengkap mudah dipahami pemula`, reason: `Disempurnakan untuk kategori Edukasi` };
      case '28':
        return { refined: `penjelasan teknologi ${cleanKeyword} terbaru lengkap`, reason: `Disempurnakan untuk kategori Sains & Teknologi` };
      case 'finance_biz':
        return { refined: `tips ${cleanKeyword} pemula terbaru Indonesia`, reason: `Disempurnakan untuk kategori Bisnis & Keuangan` };
      case 'podcast_talk':
        return { refined: `podcast bahas ${cleanKeyword} terbaru Indonesia`, reason: `Disempurnakan untuk kategori Podcast & Talkshow` };
      case '22':
        return { refined: `vlog ${cleanKeyword} seru terbaru Indonesia`, reason: `Disempurnakan untuk kategori Vlog & People` };
      case '1':
        return { refined: `alur cerita review ${cleanKeyword} terbaru terbaik`, reason: `Disempurnakan untuk kategori Film & Animasi` };
      case '25':
        return { refined: `berita ${cleanKeyword} viral hari ini terbaru Indonesia`, reason: `Disempurnakan untuk kategori Berita & Politik` };
      case '23':
        return { refined: `komedi ${cleanKeyword} lucu bikin ngakak terbaru`, reason: `Disempurnakan untuk kategori Komedi & Sketsa` };
      case '17':
        return { refined: `highlight ${cleanKeyword} terbaru hari ini`, reason: `Disempurnakan untuk kategori Olahraga` };
      case '19':
        return { refined: `${cleanKeyword} viral enak populer terbaru Indonesia`, reason: `Disempurnakan untuk kategori Travel & Kuliner` };
      case '2':
        return { refined: `review ${cleanKeyword} terbaru lengkap Indonesia`, reason: `Disempurnakan untuk kategori Otomotif` };
      case '15':
        return { refined: `${cleanKeyword} lucu dan tips perawatan lengkap`, reason: `Disempurnakan untuk kategori Hewan & Peliharaan` };
      case 'health_fit':
        return { refined: `tips ${cleanKeyword} sehat alami pemula terbaru`, reason: `Disempurnakan untuk kategori Kesehatan & Fitness` };
      case 'kids_edu':
        return { refined: `${cleanKeyword} edukasi anak ceria Indonesia`, reason: `Disempurnakan untuk kategori Anak & Keluarga` };
      case 'motivation':
        return { refined: `motivasi ${cleanKeyword} penuh makna inspiratif`, reason: `Disempurnakan untuk kategori Motivasi` };
      default:
        return { refined: `${cleanKeyword} populer terbaru Indonesia`, reason: `Kata kunci "${cleanKeyword}" disempurnakan agar langsung menemukan video tren populer Indonesia` };
    }
  }

  const suffix = country && region.toUpperCase() !== 'WORLDWIDE' ? ` ${country}` : '';
  switch (categoryId) {
    case '10':
      return { refined: `latest popular ${cleanKeyword} songs hits${suffix}`.trim(), reason: `Refined for Music & Audio search (${country || 'Global'})` };
    case 'lofi_ambient':
      return { refined: `relaxing ${cleanKeyword} ambient focus music`, reason: `Refined for Lofi & Relaxation (${country || 'Global'})` };
    case 'nature_sleep':
      return { refined: `${cleanKeyword} nature sounds for deep sleep`, reason: `Refined for Sleep & Nature Sounds (${country || 'Global'})` };
    case '20':
      return { refined: `${cleanKeyword} latest gameplay highlights tips`, reason: `Refined for Gaming & Esports (${country || 'Global'})` };
    case 'ai_coding':
      return { refined: `${cleanKeyword} complete tutorial for beginners`, reason: `Refined for AI & Coding (${country || 'Global'})` };
    case 'review_gadget':
      return { refined: `${cleanKeyword} honest review latest comparison`, reason: `Refined for Gadget Reviews (${country || 'Global'})` };
    case '26':
    case '27':
      return { refined: `${cleanKeyword} complete guide for beginners`, reason: `Refined for Tutorial & Education (${country || 'Global'})` };
    case 'finance_biz':
      return { refined: `${cleanKeyword} tips for beginners latest guide`, reason: `Refined for Business & Finance (${country || 'Global'})` };
    case '19':
      return { refined: `best ${cleanKeyword} guide latest review${suffix}`.trim(), reason: `Refined for Travel & Food (${country || 'Global'})` };
    case '2':
      return { refined: `${cleanKeyword} full review test drive latest`, reason: `Refined for Automotive (${country || 'Global'})` };
    case 'health_fit':
      return { refined: `${cleanKeyword} healthy tips routine beginners`, reason: `Refined for Health & Fitness (${country || 'Global'})` };
    default:
      return { refined: `latest popular ${cleanKeyword} guide${suffix}`.trim(), reason: `Keyword refined automatically for ${country || 'Global'} search` };
  }
}

function buildDynamicKeywordSuggestions(
  baseKeyword: string,
  categoryId: string,
  isID: boolean
): KeywordSuggestionItem[] {
  const kw = baseKeyword.trim();
  if (!kw || kw.length < 2) return [];
  // Avoid repeating if user already typed a very long full sentence
  const shortKw = kw.split(/\s+/).slice(0, 3).join(' ');

  if (isID) {
    const templates: Array<{ keyword: string; label: string; note: string }> =
      categoryId === '20'
        ? [
            { keyword: `gameplay ${shortKw} terbaru seru`, label: 'Gameplay', note: `Pencarian video gameplay "${shortKw}" paling ramai` },
            { keyword: `tips pemula ${shortKw} pro player`, label: 'Tips Pro', note: `Dicari pemain yang ingin cepat jago di ${shortKw}` },
            { keyword: `${shortKw} momen lucu viral terbaru`, label: 'Momen Lucu', note: `Format kompilasi hiburan dengan shareability tinggi` },
          ]
        : categoryId === 'review_gadget' || categoryId === '2'
        ? [
            { keyword: `review jujur ${shortKw} terbaru Indonesia`, label: 'Review Jujur', note: `Dicari calon pembeli sebelum memutuskan membeli ${shortKw}` },
            { keyword: `rekomendasi ${shortKw} terbaik harga terjangkau`, label: 'Rekomendasi', note: `CTR tinggi untuk format daftar pilihan terbaik` },
            { keyword: `kelebihan dan kekurangan ${shortKw}`, label: 'Plus Minus', note: `Pencarian aktif dengan durasi tonton panjang` },
          ]
        : categoryId === 'finance_biz'
        ? [
            { keyword: `cara mulai ${shortKw} untuk pemula`, label: 'Pemula', note: `Keyword high-intent untuk audiens yang baru mulai` },
            { keyword: `tips sukses ${shortKw} modal kecil`, label: 'Tips Sukses', note: `Topik praktis yang banyak dicari & disimpan` },
            { keyword: `kesalahan pemula dalam ${shortKw}`, label: 'Hindari Rugi', note: `Hook rasa ingin tahu dengan CTR sangat tinggi` },
          ]
        : categoryId === '19'
        ? [
            { keyword: `${shortKw} viral paling enak terbaru`, label: 'Viral Enak', note: `Pencarian populer untuk tren kuliner/wisata terkini` },
            { keyword: `rekomendasi ${shortKw} terbaik murah`, label: 'Rekomendasi', note: `Dicari audiens yang sedang merencanakan kunjungan/masak` },
            { keyword: `cara membuat ${shortKw} mudah enak`, label: 'Cara Buat', note: `Konten evergreen dengan tingkat simpan tinggi` },
          ]
        : [
            { keyword: `${shortKw} populer terbaru Indonesia`, label: 'Tren Terbaru', note: `Pencarian utama untuk video "${shortKw}" yang sedang naik` },
            { keyword: `tutorial ${shortKw} lengkap untuk pemula`, label: 'Panduan Pemula', note: `Menyasar audiens baru dengan niat belajar hingga selesai` },
            { keyword: `tips dan trik ${shortKw} terbaik wajib tahu`, label: 'Tips & Trik', note: `Format problem-solving dengan potensi CTR tinggi` },
            { keyword: `review ${shortKw} lengkap terbaru`, label: 'Review Detail', note: `Cocok untuk perbandingan & evaluasi mendalam` },
          ];
    return templates;
  }

  return [
    { keyword: `latest popular ${shortKw}`, label: 'Trending', note: `Top trending videos around "${shortKw}"` },
    { keyword: `${shortKw} complete tutorial for beginners`, label: 'Beginner Guide', note: `High-intent learning traffic with strong watch time` },
    { keyword: `best ${shortKw} tips and tricks`, label: 'Tips & Tricks', note: `Problem-solving format with high click-through rate` },
    { keyword: `${shortKw} honest review latest`, label: 'Honest Review', note: `Comparison & buyer-intent research keyword` },
  ];
}

function translateLocalIdToEn(text: string): { translated: string; changed: boolean; unknownIdRatio: number } {
  let result = text.trim();
  let changed = false;

  for (const [pattern, replacement] of ID_TO_EN_PHRASES) {
    if (pattern.test(result)) {
      result = result.replace(pattern, replacement);
      changed = true;
    }
  }

  const tokens = result.split(/\s+/).filter(Boolean);
  let translatedWordCount = 0;
  let untranslatedCount = 0;

  const mappedTokens: string[] = [];
  for (const token of tokens) {
    const clean = token.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (clean && Object.prototype.hasOwnProperty.call(ID_TO_EN_WORDS, clean)) {
      const en = ID_TO_EN_WORDS[clean];
      if (en) mappedTokens.push(en);
      if (en !== clean) {
        changed = true;
        translatedWordCount += 1;
      }
    } else {
      mappedTokens.push(token);
      if (clean.length >= 3 && !/^\d+$/.test(clean)) {
        untranslatedCount += 1;
      }
    }
  }

  const finalStr = mappedTokens
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();

  const totalSignificant = translatedWordCount + untranslatedCount;
  const unknownIdRatio = totalSignificant > 0 ? untranslatedCount / totalSignificant : 0;

  return {
    translated: finalStr || text.trim(),
    changed: changed || finalStr.toLowerCase() !== text.trim().toLowerCase(),
    unknownIdRatio,
  };
}

function appendRegionSuffix(query: string, region: string): string {
  const r = (region || 'ID').toUpperCase();
  if (r === 'WORLDWIDE' || r === 'ID') return query;
  const countryName = REGION_NAME_EN[r];
  if (!countryName) return query;
  if (new RegExp(`\\b${countryName}\\b`, 'i').test(query)) return query;
  if (/\b(music|songs|hits|news|podcast|pop|trending)\b/i.test(query)) {
    return `${query} ${countryName}`.trim();
  }
  return query;
}

function mergeUniqueSuggestions(
  dynamicItems: KeywordSuggestionItem[],
  categoryItems: KeywordSuggestionItem[],
  maxTotal: number = 9
): KeywordSuggestionItem[] {
  const seen = new Set<string>();
  const out: KeywordSuggestionItem[] = [];
  for (const item of [...dynamicItems, ...categoryItems]) {
    const key = item.keyword.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= maxTotal) break;
  }
  return out;
}

export function refineKeywordClient(
  rawKeyword: string,
  region: string = 'ID',
  categoryId: string = 'all'
): KeywordRefinementResult {
  const original = (rawKeyword || '').trim();
  const normalized = original.toLowerCase().replace(/\s+/g, ' ').trim();
  const isID = (region || 'ID').toUpperCase() === 'ID';
  const regionLabel = REGION_NAME_EN[(region || 'ID').toUpperCase()] || 'Global';

  const detectedCategoryId = detectCategoryFromKeyword(normalized, categoryId);
  const isMusicTopic = ['10', 'lofi_ambient', 'nature_sleep'].includes(detectedCategoryId) || MUSIC_SIGNAL_REGEX.test(normalized);

  const catPack = (isID ? CATEGORY_POPULAR_KEYWORDS_ID : CATEGORY_POPULAR_KEYWORDS_EN)[detectedCategoryId]
    || (isID ? CATEGORY_POPULAR_KEYWORDS_ID.all : CATEGORY_POPULAR_KEYWORDS_EN.all);

  if (!original) {
    return {
      original: '',
      refined: '',
      wasRefined: false,
      wasTranslated: false,
      needsRemoteTranslate: false,
      needsRemoteSuggestions: false,
      reason: '',
      isMusicTopic,
      detectedCategoryId,
      suggestions: catPack.items,
      topicLabel: isID
        ? `Keyword Populer ${catPack.label}`
        : `Popular Keywords: ${catPack.label} (${regionLabel})`,
    };
  }

  const wordCount = normalized.split(/\s+/).filter(Boolean).length;

  // Case 1: Region is Indonesia (ID)
  if (isID) {
    const exactMatch = BROAD_REFINEMENTS_ID[normalized];
    if (exactMatch) {
      const matchCatPack = CATEGORY_POPULAR_KEYWORDS_ID[exactMatch.categoryId] || catPack;
      const dyn = buildDynamicKeywordSuggestions(original, exactMatch.categoryId, true);
      return {
        original,
        refined: exactMatch.refined,
        wasRefined: true,
        wasTranslated: false,
        needsRemoteTranslate: false,
        needsRemoteSuggestions: original.length >= 2,
        reason: exactMatch.reason,
        isMusicTopic: isMusicTopic || Boolean(exactMatch.isMusic),
        detectedCategoryId: exactMatch.categoryId,
        suggestions: mergeUniqueSuggestions(
          exactMatch.isMusic ? [] : dyn.slice(0, 3),
          matchCatPack.items,
          9
        ),
        topicLabel: `Keyword Populer ${matchCatPack.label}`,
      };
    }

    // Broad 2-word Indonesian music phrases
    if (/^(musik|music)\s+indonesia$/i.test(normalized) || /^(musik|lagu)\s+terbaru$/i.test(normalized)) {
      return {
        original,
        refined: 'lagu populer terbaru Indonesia',
        wasRefined: true,
        wasTranslated: false,
        needsRemoteTranslate: false,
        needsRemoteSuggestions: true,
        reason: 'Disempurnakan ke pencarian lagu populer terbaru Indonesia',
        isMusicTopic: true,
        detectedCategoryId: '10',
        suggestions: MUSIC_POPULAR_KEYWORDS_ID,
        topicLabel: 'Keyword Populer Musik & Audio (Indonesia)',
      };
    }
    if (/^(musik|lagu)\s+santai$/i.test(normalized)) {
      return {
        original,
        refined: 'musik santai akustik pengantar kerja tidur',
        wasRefined: true,
        wasTranslated: false,
        needsRemoteTranslate: false,
        needsRemoteSuggestions: true,
        reason: 'Disempurnakan ke pencarian musik santai yang sering dicari',
        isMusicTopic: true,
        detectedCategoryId: 'lofi_ambient',
        suggestions: CATEGORY_POPULAR_KEYWORDS_ID.lofi_ambient.items,
        topicLabel: 'Keyword Populer Lofi, Ambient & Relaksasi',
      };
    }

    // UNIVERSAL REFINEMENT for ANY 1-2 word keyword (even words not in dictionary!)
    const dynSuggestions = buildDynamicKeywordSuggestions(original, detectedCategoryId, true);
    const mergedSuggestions = mergeUniqueSuggestions(dynSuggestions, catPack.items, 9);
    const topicLabel =
      detectedCategoryId !== 'all'
        ? `Keyword Populer "${original}" · ${catPack.label}`
        : `Keyword Populer untuk "${original}" (Indonesia)`;

    if (wordCount <= 2 && original.length >= 2 && !ALREADY_REFINED_MODIFIER_RX.test(normalized)) {
      const uni = buildUniversalRefinement(original, detectedCategoryId, true, region);
      return {
        original,
        refined: uni.refined,
        wasRefined: true,
        wasTranslated: false,
        needsRemoteTranslate: false,
        needsRemoteSuggestions: true,
        reason: uni.reason,
        isMusicTopic,
        detectedCategoryId,
        suggestions: mergedSuggestions,
        topicLabel,
      };
    }

    return {
      original,
      refined: original,
      wasRefined: false,
      wasTranslated: false,
      needsRemoteTranslate: false,
      needsRemoteSuggestions: original.length >= 2,
      reason: '',
      isMusicTopic,
      detectedCategoryId,
      suggestions: mergedSuggestions,
      topicLabel,
    };
  }

  // Case 2: Region is OUTSIDE Indonesia (Auto-Refine + Auto-Translate ID -> EN for ALL keywords!)
  const exactEn = BROAD_REFINEMENTS_EN[normalized];
  if (exactEn) {
    const withRegion = appendRegionSuffix(exactEn.refined, region);
    const wasTranslated = looksIndonesian(original) && original.toLowerCase() !== withRegion.toLowerCase();
    const matchCatPack = CATEGORY_POPULAR_KEYWORDS_EN[exactEn.categoryId] || catPack;
    return {
      original,
      refined: withRegion,
      wasRefined: true,
      wasTranslated,
      needsRemoteTranslate: false,
      needsRemoteSuggestions: original.length >= 2,
      reason: exactEn.reason,
      isMusicTopic: isMusicTopic || Boolean(exactEn.isMusic),
      detectedCategoryId: exactEn.categoryId,
      suggestions: matchCatPack.items,
      topicLabel: `Popular Keywords: ${matchCatPack.label} (${regionLabel})`,
    };
  }

  // Translate Indonesian input -> English and refine if broad
  const hasIndonesian = looksIndonesian(original);
  if (hasIndonesian) {
    const { translated, changed, unknownIdRatio } = translateLocalIdToEn(original);
    let cleaned = translated.replace(/\s+/g, ' ').trim();
    const cleanedWords = cleaned.split(/\s+/).filter(Boolean).length;
    if (cleanedWords <= 2 && cleaned.length >= 2 && !ALREADY_REFINED_MODIFIER_RX.test(cleaned)) {
      cleaned = buildUniversalRefinement(cleaned, detectedCategoryId, false, region).refined;
    }
    const dynEn = buildDynamicKeywordSuggestions(translated || original, detectedCategoryId, false);
    return {
      original,
      refined: cleaned,
      wasRefined: changed || cleaned.toLowerCase() !== original.toLowerCase(),
      wasTranslated: changed,
      needsRemoteTranslate: unknownIdRatio > 0.2 || !changed,
      needsRemoteSuggestions: original.length >= 2,
      reason: `Diterjemahkan otomatis (ID → EN) & disempurnakan untuk lokasi ${regionLabel}`,
      isMusicTopic,
      detectedCategoryId,
      suggestions: mergeUniqueSuggestions(dynEn, catPack.items, 9),
      topicLabel: `Popular Keywords: ${catPack.label} (${regionLabel})`,
    };
  }

  // Possibly non-English Indonesian word outside local dictionary OR short English keyword outside Indonesia
  const words = normalized.split(/\s+/).filter(Boolean);
  const looksPossiblyNonEnglish = words.some((w) =>
    /(nya|kan|lah|pun|meng|ber|ter|per|di[a-z]{3,}|[bcdfghjklmnpqrstvwxyz]an)$/i.test(w) &&
    !/^(man|can|plan|than|van|fan|ran|ban|span|scan|urban|human|woman|clean|mean|ocean|american|korean|japanese|indian|indonesian|italian|german|russian|musician)$/i.test(w)
  );

  const dynEn = buildDynamicKeywordSuggestions(original, detectedCategoryId, false);
  const mergedEn = mergeUniqueSuggestions(dynEn, catPack.items, 9);

  if (!looksPossiblyNonEnglish && wordCount <= 2 && original.length >= 2 && !ALREADY_REFINED_MODIFIER_RX.test(normalized)) {
    const uniEn = buildUniversalRefinement(original, detectedCategoryId, false, region);
    return {
      original,
      refined: uniEn.refined,
      wasRefined: true,
      wasTranslated: false,
      needsRemoteTranslate: false,
      needsRemoteSuggestions: true,
      reason: uniEn.reason,
      isMusicTopic,
      detectedCategoryId,
      suggestions: mergedEn,
      topicLabel: `Popular Keywords "${original}" · ${catPack.label} (${regionLabel})`,
    };
  }

  return {
    original,
    refined: original,
    wasRefined: false,
    wasTranslated: false,
    needsRemoteTranslate: looksPossiblyNonEnglish,
    needsRemoteSuggestions: original.length >= 2,
    reason: '',
    isMusicTopic,
    detectedCategoryId,
    suggestions: mergedEn,
    topicLabel: `Popular Keywords "${original}" · ${catPack.label} (${regionLabel})`,
  };
}
