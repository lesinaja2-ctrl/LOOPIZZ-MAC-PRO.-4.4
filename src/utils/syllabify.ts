/**
 * Indonesian (PUEBI/EYD) + English-friendly Lyric Syllabification Engine
 *
 * Splits words into syllables separated by hyphens (e.g. cinta -> cin-ta,
 * rindu -> rin-du, ketika -> ke-ti-ka, bunga -> bu-nga, cahaya -> ca-ha-ya)
 * while preserving [Section Tags], capitalization, punctuation, and line breaks.
 */

const VOWELS = new Set(['a', 'e', 'i', 'o', 'u']);

// True Indonesian diphthongs when occurring at the end of a root/word
const END_DIPHTHONGS = new Set(['ai', 'au', 'oi', 'ei']);

// Common Indonesian words ending in ai/au that are actually hiatus (two syllables)
const HIATUS_ENDINGS = new Set([
  'mau',
  'tau',
  'bau',
  'kau',
  'jau',
  'cintai',
  'lukai',
  'melukai',
  'sukai',
  'menyukai',
  'temui',
  'menemui',
  'rindui',
  'merindui',
  'lalui',
  'melalui',
  'ketahui',
  'mengetahui',
  'akui',
  'mengakui',
  'patuhi',
  'mematuhi',
  'jauhi',
  'menjauhi',
  'temani',
  'mulai',
  'memulai',
  'hargai',
  'menghargai',
  'tandai',
  'menandai',
  'warnai',
  'mewarnai',
  'rasai',
  'merasai',
  'kuasai',
  'menguasai',
  'sesuai',
  'tuai',
  'menuai',
  'buai',
  'membuai',
]);

// Valid 2-consonant liquid onsets that can stay together after an open vowel (e.g. pu-tra, ci-tra)
const VALID_2C_ONSETS = new Set([
  'pr',
  'tr',
  'kr',
  'br',
  'dr',
  'gr',
  'fr',
  'pl',
  'kl',
  'bl',
  'gl',
  'fl',
  'sw',
]);

// Valid 3-consonant onsets (for 3+ consonant clusters like in-stru-men, kon-struk-si)
const VALID_3C_ONSETS = new Set(['str', 'skr', 'spr']);

// Common short English lyric words with silent trailing 'e' that should remain 1 syllable
const ENGLISH_SINGLE_SYLLABLE = new Set([
  'love',
  'like',
  'time',
  'life',
  'live',
  'give',
  'have',
  'save',
  'wave',
  'fade',
  'made',
  'make',
  'take',
  'wake',
  'fake',
  'shake',
  'break',
  'ache',
  'face',
  'place',
  'space',
  'grace',
  'trace',
  'name',
  'same',
  'flame',
  'game',
  'came',
  'home',
  'come',
  'some',
  'alone',
  'stone',
  'bone',
  'tone',
  'gone',
  'done',
  'one',
  'none',
  'more',
  'core',
  'sore',
  'fire',
  'here',
  'there',
  'where',
  'eyes',
  'skies',
  'lies',
  'dies',
  'tries',
  'cries',
  'flies',
  'shine',
  'mine',
  'fine',
  'line',
  'wine',
  'night',
  'light',
  'bright',
  'right',
  'sight',
  'fight',
  'might',
  'heart',
  'dream',
  'breath',
  'breathe',
  'leave',
  'move',
  'prove',
  'close',
  'rose',
  'hope',
  'soul',
  'hold',
  'cold',
  'gold',
  'blue',
  'true',
  'you',
  'your',
  'our',
  'out',
  'through',
  'though',
  'thought',
  'voice',
  'choice',
  'noise',
  'smile',
  'while',
  'change',
  'dance',
  'chance',
  'once',
  'since',
  'please',
  'peace',
  'feel',
  'free',
  'tree',
  'see',
  'need',
  'keep',
  'deep',
  'sleep',
  'sweet',
  'street',
  'rain',
  'pain',
  'stay',
  'away',
  'day',
  'way',
  'say',
  'play',
  'pray',
]);

interface Token {
  text: string; // Preserves original case
  lower: string;
  isVowel: boolean;
}

function tokenizeWord(word: string): Token[] {
  const tokens: Token[] = [];
  const lower = word.toLowerCase();
  let i = 0;

  while (i < word.length) {
    const pair = lower.slice(i, i + 2);
    // Indonesian consonant digraphs: ng, ny, sy, kh
    if (pair === 'ng' || pair === 'ny' || pair === 'sy' || pair === 'kh') {
      tokens.push({
        text: word.slice(i, i + 2),
        lower: pair,
        isVowel: false,
      });
      i += 2;
      continue;
    }

    // Trailing Indonesian diphthongs (ai, au, oi, ei) when preceded by a consonant and not in hiatus list
    if (
      i === word.length - 2 &&
      word.length >= 4 &&
      END_DIPHTHONGS.has(pair) &&
      !HIATUS_ENDINGS.has(lower) &&
      tokens.length > 0 &&
      !tokens[tokens.length - 1].isVowel
    ) {
      tokens.push({
        text: word.slice(i, i + 2),
        lower: pair,
        isVowel: true,
      });
      i += 2;
      continue;
    }

    const ch = lower[i];
    tokens.push({
      text: word[i],
      lower: ch,
      isVowel: VOWELS.has(ch),
    });
    i += 1;
  }

  return tokens;
}

/**
 * Syllabifies a single pure alphabetic word (no hyphens or punctuation).
 */
export function syllabifySingleWord(word: string): string {
  if (!word || word.length <= 2) return word;
  const lower = word.toLowerCase();

  // Keep known single-syllable English words intact
  if (ENGLISH_SINGLE_SYLLABLE.has(lower)) {
    return word;
  }

  const tokens = tokenizeWord(word);
  const vowelIndices: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].isVowel) vowelIndices.push(i);
  }

  // 0 or 1 vowel nucleus -> cannot split
  if (vowelIndices.length <= 1) return word;

  const splitPoints = new Set<number>();

  for (let v = 0; v < vowelIndices.length - 1; v++) {
    const v1 = vowelIndices[v];
    const v2 = vowelIndices[v + 1];
    const consCount = v2 - v1 - 1;

    if (consCount === 0) {
      // Adjacent vowels (V-V) -> split between them (e.g. do-a, da-un, su-a-ra, se-ti-a, ba-ha-gi-a)
      // Exception: keep English 'oo' / 'ee' / 'ea' / 'ou' only if part of common English patterns?
      // For Indonesian lyrics, splitting adjacent vowels like sa-at, ma-af, do-a, la-ut, bu-ah is exact PUEBI.
      splitPoints.add(v2);
    } else if (consCount === 1) {
      // V-C-V -> split before consonant (e.g. ke-ti-ka, bu-nga, ca-ha-ya, ha-nya)
      splitPoints.add(v1 + 1);
    } else if (consCount === 2) {
      // V-C1-C2-V
      const c1 = tokens[v1 + 1].lower;
      const c2 = tokens[v1 + 2].lower;
      const cluster = c1 + c2;
      // Keep liquid onset cluster together (e.g. pu-tra, ci-tra, sa-stra handled in 3C) only when c1 & c2 are 1-char
      if (c1.length === 1 && c2.length === 1 && VALID_2C_ONSETS.has(cluster)) {
        splitPoints.add(v1 + 1);
      } else {
        // Default Indonesian PUEBI V-CC-V -> VC-CV (e.g. cin-ta, rin-du, sam-pai, bang-sa, meng-geng-gam)
        splitPoints.add(v1 + 2);
      }
    } else {
      // 3 or more consonants between vowels (e.g. in-stru-men, kon-trak, kom-pleks)
      const lastTwo = tokens[v2 - 2].lower + tokens[v2 - 1].lower;
      const lastThree =
        consCount >= 3
          ? tokens[v2 - 3].lower + tokens[v2 - 2].lower + tokens[v2 - 1].lower
          : '';

      if (VALID_3C_ONSETS.has(lastThree)) {
        splitPoints.add(v2 - 3);
      } else if (VALID_2C_ONSETS.has(lastTwo)) {
        splitPoints.add(v2 - 2);
      } else {
        // Split after first consonant (PUEBI rule for 3 consonants: VC-CCV or VCC-CV)
        splitPoints.add(v1 + 2);
      }
    }
  }

  let out = '';
  for (let i = 0; i < tokens.length; i++) {
    if (splitPoints.has(i)) out += '-';
    out += tokens[i].text;
  }
  return out;
}

const ZERO_WIDTH_REGEX = /[\uFEFF\u200B\u200C\u200D\u2060\u00AD]/g;

/**
 * Syllabifies full multi-line song lyrics.
 * - Preserves section markers like [Intro], [Verse 1], [Chorus], [Bridge], [Outro]
 * - Preserves punctuation, spacing, capitalization, and line breaks
 * - Handles lyrics containing invisible UTF-8 BOM / zero-width characters (e.g. copied from Overstem)
 *   so words split into clean syllables instead of breaking on invisible chars
 * - Idempotent on already-hyphenated words (e.g. cin-ta stays cin-ta)
 */
export function syllabifyLyrics(rawLyrics: string): string {
  if (!rawLyrics) return rawLyrics;

  // Split by bracketed section tags [ ... ] so tags are never touched
  const segments = rawLyrics.split(/(\[[^\]]*\])/g);

  return segments
    .map((segment) => {
      if (segment.startsWith('[') && segment.endsWith(']')) {
        return segment;
      }
      // Match alphabetic words even if interleaved with zero-width / BOM characters
      return segment.replace(
        /[A-Za-zÀ-ÖØ-öø-ÿ]+(?:[\uFEFF\u200B\u200C\u200D\u2060\u00AD]+[A-Za-zÀ-ÖØ-öø-ÿ]+)*/g,
        (rawWord) => {
          const cleanWord = rawWord.replace(ZERO_WIDTH_REGEX, '');
          return syllabifySingleWord(cleanWord);
        }
      );
    })
    .join('');
}
