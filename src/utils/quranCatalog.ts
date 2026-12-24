export interface SurahMeta {
  number: number;
  name: string;
  arabicName: string;
  ayahs: number;
  aliases: string[];
}

export const QURAN_SURAHS: SurahMeta[] = [
  { number: 1, name: 'Al-Fatihah', arabicName: 'الفاتحة', ayahs: 7, aliases: ['fatihah', 'fatiha', 'alfatihah'] },
  { number: 2, name: 'Al-Baqarah', arabicName: 'البقرة', ayahs: 286, aliases: ['baqarah', 'baqara', 'albaqarah'] },
  { number: 3, name: 'Ali Imran', arabicName: 'آل عمران', ayahs: 200, aliases: ['imran', 'aliimran', 'alimran'] },
  { number: 4, name: 'An-Nisa', arabicName: 'النساء', ayahs: 176, aliases: ['nisa', 'annisa'] },
  { number: 5, name: 'Al-Maidah', arabicName: 'المائدة', ayahs: 120, aliases: ['maidah', 'maida'] },
  { number: 6, name: 'Al-Anam', arabicName: 'الأنعام', ayahs: 165, aliases: ['anam', 'alanam'] },
  { number: 7, name: 'Al-Araf', arabicName: 'الأعراف', ayahs: 206, aliases: ['araf', 'alaraf'] },
  { number: 8, name: 'Al-Anfal', arabicName: 'الأنفال', ayahs: 75, aliases: ['anfal'] },
  { number: 9, name: 'At-Taubah', arabicName: 'التوبة', ayahs: 129, aliases: ['taubah', 'tawbah', 'tauba'] },
  { number: 10, name: 'Yunus', arabicName: 'يونس', ayahs: 109, aliases: ['yunus'] },
  { number: 11, name: 'Hud', arabicName: 'هود', ayahs: 123, aliases: ['hud'] },
  { number: 12, name: 'Yusuf', arabicName: 'يوسف', ayahs: 111, aliases: ['yusuf'] },
  { number: 13, name: 'Ar-Rad', arabicName: 'الرعد', ayahs: 43, aliases: ['rad', 'arrad'] },
  { number: 14, name: 'Ibrahim', arabicName: 'إبراهيم', ayahs: 52, aliases: ['ibrahim'] },
  { number: 15, name: 'Al-Hijr', arabicName: 'الحجر', ayahs: 99, aliases: ['hijr'] },
  { number: 16, name: 'An-Nahl', arabicName: 'النحل', ayahs: 128, aliases: ['nahl'] },
  { number: 17, name: 'Al-Isra', arabicName: 'الإسراء', ayahs: 111, aliases: ['isra', 'alisra'] },
  { number: 18, name: 'Al-Kahf', arabicName: 'الكهف', ayahs: 110, aliases: ['kahf', 'kahfi', 'alkahfi', 'alkahf'] },
  { number: 19, name: 'Maryam', arabicName: 'مريم', ayahs: 98, aliases: ['maryam'] },
  { number: 20, name: 'Taha', arabicName: 'طه', ayahs: 135, aliases: ['taha', 'thaha'] },
  { number: 21, name: 'Al-Anbiya', arabicName: 'الأنبياء', ayahs: 112, aliases: ['anbiya'] },
  { number: 22, name: 'Al-Hajj', arabicName: 'الحج', ayahs: 78, aliases: ['hajj', 'haji'] },
  { number: 23, name: 'Al-Muminun', arabicName: 'المؤمنون', ayahs: 118, aliases: ['muminun', 'mukminun'] },
  { number: 24, name: 'An-Nur', arabicName: 'النور', ayahs: 64, aliases: ['nur', 'annur'] },
  { number: 25, name: 'Al-Furqan', arabicName: 'الفرقان', ayahs: 77, aliases: ['furqan'] },
  { number: 26, name: 'Asy-Syuara', arabicName: 'الشعراء', ayahs: 227, aliases: ['syuara', 'shuara'] },
  { number: 27, name: 'An-Naml', arabicName: 'النمل', ayahs: 93, aliases: ['naml'] },
  { number: 28, name: 'Al-Qasas', arabicName: 'القصص', ayahs: 88, aliases: ['qasas', 'qashash'] },
  { number: 29, name: 'Al-Ankabut', arabicName: 'العنكبوت', ayahs: 69, aliases: ['ankabut'] },
  { number: 30, name: 'Ar-Rum', arabicName: 'الروم', ayahs: 60, aliases: ['rum', 'arrum'] },
  { number: 31, name: 'Luqman', arabicName: 'لقمان', ayahs: 34, aliases: ['luqman', 'lukman'] },
  { number: 32, name: 'As-Sajdah', arabicName: 'السجدة', ayahs: 30, aliases: ['sajdah', 'sajda'] },
  { number: 33, name: 'Al-Ahzab', arabicName: 'الأحزاب', ayahs: 73, aliases: ['ahzab'] },
  { number: 34, name: 'Saba', arabicName: 'سبأ', ayahs: 54, aliases: ['saba'] },
  { number: 35, name: 'Fatir', arabicName: 'فاطر', ayahs: 45, aliases: ['fatir', 'fathir'] },
  { number: 36, name: 'Yasin', arabicName: 'يس', ayahs: 83, aliases: ['yasin', 'yaseen', 'yaasin'] },
  { number: 37, name: 'As-Saffat', arabicName: 'الصافات', ayahs: 182, aliases: ['saffat', 'shaffat'] },
  { number: 38, name: 'Sad', arabicName: 'ص', ayahs: 88, aliases: ['sad', 'shaad'] },
  { number: 39, name: 'Az-Zumar', arabicName: 'الزمر', ayahs: 75, aliases: ['zumar'] },
  { number: 40, name: 'Ghafir', arabicName: 'غافر', ayahs: 85, aliases: ['ghafir', 'mumin'] },
  { number: 41, name: 'Fussilat', arabicName: 'فصلت', ayahs: 54, aliases: ['fussilat', 'fushshilat'] },
  { number: 42, name: 'Asy-Syura', arabicName: 'الشورى', ayahs: 53, aliases: ['syura', 'shura'] },
  { number: 43, name: 'Az-Zukhruf', arabicName: 'الزخرف', ayahs: 89, aliases: ['zukhruf'] },
  { number: 44, name: 'Ad-Dukhan', arabicName: 'الدخان', ayahs: 59, aliases: ['dukhan'] },
  { number: 45, name: 'Al-Jasiyah', arabicName: 'الجاثية', ayahs: 37, aliases: ['jasiyah', 'jathiyah'] },
  { number: 46, name: 'Al-Ahqaf', arabicName: 'الأحقاف', ayahs: 35, aliases: ['ahqaf'] },
  { number: 47, name: 'Muhammad', arabicName: 'محمد', ayahs: 38, aliases: ['muhammad'] },
  { number: 48, name: 'Al-Fath', arabicName: 'الفتح', ayahs: 29, aliases: ['fath', 'alfath'] },
  { number: 49, name: 'Al-Hujurat', arabicName: 'الحجرات', ayahs: 18, aliases: ['hujurat'] },
  { number: 50, name: 'Qaf', arabicName: 'ق', ayahs: 45, aliases: ['qaf'] },
  { number: 51, name: 'Az-Zariyat', arabicName: 'الذاريات', ayahs: 60, aliases: ['zariyat', 'dhariyat'] },
  { number: 52, name: 'At-Tur', arabicName: 'الطور', ayahs: 49, aliases: ['tur', 'thur'] },
  { number: 53, name: 'An-Najm', arabicName: 'النجم', ayahs: 62, aliases: ['najm'] },
  { number: 54, name: 'Al-Qamar', arabicName: 'القمر', ayahs: 55, aliases: ['qamar'] },
  { number: 55, name: 'Ar-Rahman', arabicName: 'الرحمن', ayahs: 78, aliases: ['rahman', 'arrahman'] },
  { number: 56, name: 'Al-Waqiah', arabicName: 'الواقعة', ayahs: 96, aliases: ['waqiah', 'waqia', 'alwaqiah'] },
  { number: 57, name: 'Al-Hadid', arabicName: 'الحديد', ayahs: 29, aliases: ['hadid'] },
  { number: 58, name: 'Al-Mujadalah', arabicName: 'المجادلة', ayahs: 22, aliases: ['mujadalah', 'mujadila'] },
  { number: 59, name: 'Al-Hasyr', arabicName: 'الحشر', ayahs: 24, aliases: ['hasyr', 'hashr'] },
  { number: 60, name: 'Al-Mumtahanah', arabicName: 'الممتحنة', ayahs: 13, aliases: ['mumtahanah'] },
  { number: 61, name: 'As-Saff', arabicName: 'الصف', ayahs: 14, aliases: ['saff', 'shaff'] },
  { number: 62, name: 'Al-Jumuah', arabicName: 'الجمعة', ayahs: 11, aliases: ['jumuah', 'jumat'] },
  { number: 63, name: 'Al-Munafiqun', arabicName: 'المنافقون', ayahs: 11, aliases: ['munafiqun'] },
  { number: 64, name: 'At-Tagabun', arabicName: 'التغابن', ayahs: 18, aliases: ['tagabun', 'taghabun'] },
  { number: 65, name: 'At-Talaq', arabicName: 'الطلاق', ayahs: 12, aliases: ['talaq', 'thalaq'] },
  { number: 66, name: 'At-Tahrim', arabicName: 'التحريم', ayahs: 12, aliases: ['tahrim'] },
  { number: 67, name: 'Al-Mulk', arabicName: 'الملك', ayahs: 30, aliases: ['mulk', 'almulk'] },
  { number: 68, name: 'Al-Qalam', arabicName: 'القلم', ayahs: 52, aliases: ['qalam'] },
  { number: 69, name: 'Al-Haqqah', arabicName: 'الحاقة', ayahs: 52, aliases: ['haqqah', 'haaqqah'] },
  { number: 70, name: 'Al-Maarij', arabicName: 'المعارج', ayahs: 44, aliases: ['maarij'] },
  { number: 71, name: 'Nuh', arabicName: 'نوح', ayahs: 28, aliases: ['nuh'] },
  { number: 72, name: 'Al-Jinn', arabicName: 'الجن', ayahs: 28, aliases: ['jinn', 'jin'] },
  { number: 73, name: 'Al-Muzzammil', arabicName: 'المزمل', ayahs: 20, aliases: ['muzzammil', 'muzammil'] },
  { number: 74, name: 'Al-Muddassir', arabicName: 'المدثر', ayahs: 56, aliases: ['muddassir', 'mudatsir'] },
  { number: 75, name: 'Al-Qiyamah', arabicName: 'القيامة', ayahs: 40, aliases: ['qiyamah'] },
  { number: 76, name: 'Al-Insan', arabicName: 'الإنسان', ayahs: 31, aliases: ['insan'] },
  { number: 77, name: 'Al-Mursalat', arabicName: 'المرسلات', ayahs: 50, aliases: ['mursalat'] },
  { number: 78, name: 'An-Naba', arabicName: 'النبأ', ayahs: 40, aliases: ['naba', 'annaba'] },
  { number: 79, name: 'An-Naziat', arabicName: 'النازعات', ayahs: 46, aliases: ['naziat'] },
  { number: 80, name: 'Abasa', arabicName: 'عبس', ayahs: 42, aliases: ['abasa'] },
  { number: 81, name: 'At-Takwir', arabicName: 'التكوير', ayahs: 29, aliases: ['takwir'] },
  { number: 82, name: 'Al-Infitar', arabicName: 'الإنفطار', ayahs: 19, aliases: ['infitar'] },
  { number: 83, name: 'Al-Mutaffifin', arabicName: 'المطففين', ayahs: 36, aliases: ['mutaffifin'] },
  { number: 84, name: 'Al-Insyiqaq', arabicName: 'الإنشقاق', ayahs: 25, aliases: ['insyiqaq', 'inshiqaq'] },
  { number: 85, name: 'Al-Buruj', arabicName: 'البروج', ayahs: 22, aliases: ['buruj'] },
  { number: 86, name: 'At-Tariq', arabicName: 'الطارق', ayahs: 17, aliases: ['tariq', 'thariq'] },
  { number: 87, name: 'Al-Ala', arabicName: 'الأعلى', ayahs: 19, aliases: ['ala', 'alala'] },
  { number: 88, name: 'Al-Gasyiyah', arabicName: 'الغاشية', ayahs: 26, aliases: ['gasyiyah', 'ghashiyah'] },
  { number: 89, name: 'Al-Fajr', arabicName: 'الفجر', ayahs: 30, aliases: ['fajr'] },
  { number: 90, name: 'Al-Balad', arabicName: 'البلد', ayahs: 20, aliases: ['balad'] },
  { number: 91, name: 'Asy-Syams', arabicName: 'الشمس', ayahs: 15, aliases: ['syams', 'shams'] },
  { number: 92, name: 'Al-Lail', arabicName: 'الليل', ayahs: 21, aliases: ['lail', 'layl'] },
  { number: 93, name: 'Ad-Duha', arabicName: 'الضحى', ayahs: 11, aliases: ['duha', 'dhuha'] },
  { number: 94, name: 'Asy-Syarh', arabicName: 'الشرح', ayahs: 8, aliases: ['syarh', 'insyirah', 'sharh'] },
  { number: 95, name: 'At-Tin', arabicName: 'التين', ayahs: 8, aliases: ['tin', 'attin'] },
  { number: 96, name: 'Al-Alaq', arabicName: 'العلق', ayahs: 19, aliases: ['alaq'] },
  { number: 97, name: 'Al-Qadr', arabicName: 'القدر', ayahs: 5, aliases: ['qadr', 'qadar'] },
  { number: 98, name: 'Al-Bayyinah', arabicName: 'البينة', ayahs: 8, aliases: ['bayyinah'] },
  { number: 99, name: 'Az-Zalzalah', arabicName: 'الزلزلة', ayahs: 8, aliases: ['zalzalah', 'zilzal'] },
  { number: 100, name: 'Al-Adiyat', arabicName: 'العاديات', ayahs: 11, aliases: ['adiyat'] },
  { number: 101, name: 'Al-Qariah', arabicName: 'القارعة', ayahs: 11, aliases: ['qariah'] },
  { number: 102, name: 'At-Takasur', arabicName: 'التكاثر', ayahs: 8, aliases: ['takasur', 'takathur'] },
  { number: 103, name: 'Al-Asr', arabicName: 'العصر', ayahs: 3, aliases: ['asr', 'ashr'] },
  { number: 104, name: 'Al-Humazah', arabicName: 'الهمزة', ayahs: 9, aliases: ['humazah'] },
  { number: 105, name: 'Al-Fil', arabicName: 'الفيل', ayahs: 5, aliases: ['fil', 'fiil'] },
  { number: 106, name: 'Quraisy', arabicName: 'قريش', ayahs: 4, aliases: ['quraisy', 'quraish'] },
  { number: 107, name: 'Al-Maun', arabicName: 'الماعون', ayahs: 7, aliases: ['maun'] },
  { number: 108, name: 'Al-Kausar', arabicName: 'الكوثر', ayahs: 3, aliases: ['kausar', 'kautsar', 'kawthar'] },
  { number: 109, name: 'Al-Kafirun', arabicName: 'الكافرون', ayahs: 6, aliases: ['kafirun'] },
  { number: 110, name: 'An-Nasr', arabicName: 'النصر', ayahs: 3, aliases: ['nasr', 'nashr'] },
  { number: 111, name: 'Al-Lahab', arabicName: 'المسد', ayahs: 5, aliases: ['lahab', 'masad'] },
  { number: 112, name: 'Al-Ikhlas', arabicName: 'الإخلاص', ayahs: 4, aliases: ['ikhlas', 'alikhlas'] },
  { number: 113, name: 'Al-Falaq', arabicName: 'الفلق', ayahs: 5, aliases: ['falaq', 'alfalaq'] },
  { number: 114, name: 'An-Nas', arabicName: 'الناس', ayahs: 6, aliases: ['nas', 'annas'] },
];

import {
  OFFICIAL_QURAN_TRANSLATIONS,
  OfficialQuranTranslation,
} from './quranTranslationsCatalog';

export { OFFICIAL_QURAN_TRANSLATIONS };
export type { OfficialQuranTranslation };

export const TRANSLATION_EDITIONS = [
  { id: 'id.indonesian', label: 'Indonesian — Kemenag RI (Indonesian Islamic Affairs Ministry)' },
  { id: 'id.muntakhab', label: 'Indonesian — Quraish Shihab (Muntakhab)' },
  { id: 'en.sahih', label: 'English — Sahih International' },
  { id: 'en.asad', label: 'English — Muhammad Asad' },
] as const;

export function getTranslationEditionMeta(editionId: string): {
  id: string;
  language: string;
  author: string;
  direction: 'ltr' | 'rtl';
  label: string;
} {
  const legacyMap: Record<
    string,
    { id: string; language: string; author: string; direction: 'ltr' | 'rtl'; label: string }
  > = {
    'id.indonesian': {
      id: 'id.indonesian',
      language: 'Indonesian',
      author: 'Kemenag RI (Indonesian Islamic Affairs Ministry)',
      direction: 'ltr',
      label: 'Indonesian — Kemenag RI (Indonesian Islamic Affairs Ministry)',
    },
    'id.muntakhab': {
      id: 'id.muntakhab',
      language: 'Indonesian',
      author: 'Quraish Shihab (Muntakhab)',
      direction: 'ltr',
      label: 'Indonesian — Quraish Shihab (Muntakhab)',
    },
    'en.sahih': {
      id: 'en.sahih',
      language: 'English',
      author: 'Sahih International',
      direction: 'ltr',
      label: 'English — Sahih International',
    },
    'en.asad': {
      id: 'en.asad',
      language: 'English',
      author: 'Muhammad Asad',
      direction: 'ltr',
      label: 'English — Muhammad Asad',
    },
  };
  if (legacyMap[editionId]) return legacyMap[editionId];
  const found = OFFICIAL_QURAN_TRANSLATIONS.find((t) => t.id === editionId);
  if (found) return found;
  return legacyMap['id.indonesian'];
}

export function detectSurahFromFilename(filename: string): SurahMeta | null {
  if (!filename) return null;
  const base = filename.replace(/\.[^.]+$/, '').toLowerCase();
  const normalized = base.replace(/[^a-z0-9]/g, '');

  // 1. Check leading 1-3 digit surah number e.g. "036-yasin", "001_fatihah", "67 al mulk"
  const numMatch = base.match(/(?:^|[^0-9])0*([1-9][0-9]{0,2})(?:$|[^0-9])/);
  if (numMatch) {
    const n = parseInt(numMatch[1], 10);
    if (n >= 1 && n <= 114) {
      const byNum = QURAN_SURAHS.find((s) => s.number === n);
      if (byNum) return byNum;
    }
  }

  // 2. Match by surah name or alias
  for (const s of QURAN_SURAHS) {
    const cleanName = s.name.toLowerCase().replace(/[^a-z]/g, '');
    if (normalized.includes(cleanName) && cleanName.length >= 4) {
      return s;
    }
    for (const alias of s.aliases) {
      if (alias.length >= 4 && normalized.includes(alias)) {
        return s;
      }
    }
  }

  return null;
}

export function toArabicIndicNumber(num: number): string {
  const digits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  return String(num)
    .split('')
    .map((ch) => (ch >= '0' && ch <= '9' ? digits[Number(ch)] : ch))
    .join('');
}
