export interface WeightedSearchField {
  text: string | null | undefined;
  weight?: number;
}

export type SmartSearchField = string | null | undefined | WeightedSearchField;

export interface SmartQueryAnalysis {
  original: string;
  normalized: string;
  tokens: string[];
  /** Each entry is the list of equivalent search terms for a query token */
  expandedGroups: string[][];
  /** Best corrected term for each token if a typo matched a known synonym */
  correctedTokens: Array<{ from: string; to: string; changed: boolean }>;
  /** Human-friendly corrected query string if any token changed, else null */
  suggestion: string | null;
  /** True when the query reads like a sentence/budget/comparison query suited for AI */
  isNaturalLanguage: boolean;
}

export interface SmartMatchResult {
  score: number;
  matchedTokens: number;
  totalTokens: number;
  usedFuzzy: boolean;
  usedSynonym: boolean;
}

/**
 * Curated bilingual (English / Romanized Nepali / Devanagari) synonym groups
 * covering Nepal's everyday agricultural products, spices, dairy, grains,
 * handicrafts, cooperatives, and major districts.
 */
export const SYNONYM_GROUPS: string[][] = [
  // Beverages
  ['tea', 'chiya', 'chia', 'chiyapatti', 'chiyapati', 'chai', 'green tea', 'orthodox tea', 'ctc tea', 'चिया', 'चियापत्ती', 'ग्रिन टी', 'अर्थोडक्स चिया'],
  ['coffee', 'kafi', 'koffi', 'cofee', 'arabica', 'कफी', 'कफि'],

  // Dairy
  ['ghee', 'ghiu', 'ghyoo', 'gheeu', 'clarified butter', 'nauni', 'घ्यु', 'घ्यू', 'घिउ', 'नौनी'],
  ['chhurpi', 'churpi', 'chhurpy', 'hard cheese', 'yak cheese', 'cheese', 'छुर्पी', 'चुर्पी', 'चीज'],
  ['dahi', 'curd', 'yogurt', 'yoghurt', 'juju dhau', 'dhau', 'दही', 'जुजु धौ'],
  ['milk', 'dudh', 'doodh', 'दूध', 'दुध'],
  ['paneer', 'panir', 'पनिर', 'पनीर'],

  // Sweeteners & Bee products
  ['honey', 'maha', 'maaha', 'mah', 'raw honey', 'wild honey', 'cliff honey', 'mad honey', 'मह', 'माहुरीको मह', 'जंगली मह'],
  ['jaggery', 'gud', 'sakhar', 'chaku', 'गुड', 'सखर', 'चाकु'],

  // Beans, Pulses & Grains
  ['rajma', 'beans', 'red beans', 'kidney beans', 'simi', 'jumli rajma', 'राजमा', 'सिमी', 'जुम्ली राजमा'],
  ['dal', 'daal', 'lentil', 'lentils', 'masuro', 'rahar', 'moong', 'mug', 'maas', 'black lentil', 'दाल', 'मुसुरो', 'रहर', 'मुग', 'मास'],
  ['rice', 'chamal', 'chawal', 'bhat', 'basmati', 'marsi', 'jumli marsi', 'चामल', 'मार्सी', 'जुम्ली मार्सी', 'बासमती'],
  ['millet', 'kodo', 'pitho', 'flour', 'कोदो', 'पिठो', 'कोदोको पिठो'],
  ['buckwheat', 'phapar', 'fapar', 'फापर', 'फापरको पिठो'],
  ['barley', 'jau', 'sattu', 'जौ', 'सातु'],
  ['maize', 'corn', 'makai', 'मकै'],
  ['soybean', 'bhatmas', 'भटमास'],
  ['quinoa', 'latte', 'किन्वा', 'लट्टे'],
  ['chiura', 'beaten rice', 'flattened rice', 'चिउरा'],

  // Spices & Herbs
  ['cardamom', 'alaichi', 'elaichi', 'badi elaichi', 'large cardamom', 'अलैँची', 'अलैंची', 'एलाइची'],
  ['timur', 'timmur', 'sichuan pepper', 'szechuan pepper', 'टिम्मुर', 'टिमुर'],
  ['ginger', 'aduwa', 'sutho', 'dry ginger', 'अदुवा', 'सुठो'],
  ['turmeric', 'besar', 'beshar', 'haldi', 'बेसार', 'हल्दी'],
  ['chilli', 'chili', 'khursani', 'dalle', 'dalle khursani', 'akabare', 'pepper', 'खुर्सानी', 'डल्ले खुर्सानी', 'अकबरे'],
  ['garlic', 'lasun', 'lahsun', 'लसुन'],
  ['cinnamon', 'dalchini', 'tejpat', 'tejpatta', 'दालचिनी', 'तेजपात'],
  ['cumin', 'jeera', 'jira', 'जिरा'],
  ['coriander', 'dhaniya', 'dhania', 'धनिया'],
  ['saffron', 'kesar', 'keshar', 'केसर'],
  ['yarsagumba', 'yarsha', 'cordyceps', 'यार्सागुम्बा', 'यार्सा'],
  ['silajit', 'shilajit', 'शिलाजीत', 'सिलाजित'],
  ['herbal', 'jadibuti', 'jadi', 'ayurvedic', 'जडिबुटी', 'जडीबुटी', 'आयुर्वेदिक'],

  // Traditional foods, Pickles & Oils
  ['pickle', 'achar', 'achaar', 'चटनी', 'अचार'],
  ['gundruk', 'fermented greens', 'गुन्द्रुक'],
  ['sinki', 'सिन्की'],
  ['maseura', 'मस्यौरा'],
  ['oil', 'tel', 'mustard oil', 'tori', 'toriko tel', 'sesame', 'til', 'तेल', 'तोरीको तेल', 'तोरी', 'तिलको तेल'],
  ['noodles', 'chau chau', 'chaumin', 'thukpa', 'चाउमिन', 'थुक्पा'],
  ['jam', 'jelly', 'juice', 'squash', 'syrup', 'ज्याम्', 'जुस', 'स्क्वास'],
  ['walnut', 'okhar', 'almond', 'badam', 'nut', 'nuts', 'dry fruit', 'ओखर', 'बदाम', 'काजु'],
  ['mushroom', 'chyau', 'च्याउ'],

  // Fruits & Vegetables
  ['apple', 'syau', 'sau', 'mustang apple', 'jumla apple', 'स्याउ'],
  ['orange', 'suntala', 'mandarin', 'citrus', 'सुन्तला'],
  ['banana', 'kera', 'केरा'],
  ['mango', 'aap', 'aamp', 'aanp', 'आँप'],
  ['grapes', 'angur', 'अंगुर'],
  ['pomegranate', 'anar', 'अनार'],
  ['guava', 'amba', 'अम्बा'],
  ['papaya', 'mewa', 'मेवा'],
  ['pear', 'naspati', 'नासपाती'],
  ['cucumber', 'kakro', 'kankro', 'काँक्रो', 'काक्रो'],
  ['kiwi', 'kivi', 'किवी', 'किवि'],
  ['avocado', 'ghiuphal', 'एभोकाडो'],
  ['lemon', 'kagati', 'lime', 'कागती'],
  ['potato', 'alu', 'aaloo', 'aalu', 'आलु', 'आलू'],
  ['onion', 'pyaj', 'pyaaz', 'प्याज'],
  ['tomato', 'golbheda', 'golbeda', 'golbhenda', 'tamatar', 'गोलभेडा', 'गोलभेंडा', 'गोलभेँडा', 'टमाटर'],
  ['cauliflower', 'kauli', 'cauli', 'काउली', 'काउलि'],
  ['cabbage', 'banda', 'banda kobi', 'बन्दा', 'बन्दा कोभी'],
  ['carrot', 'gajar', 'gaajar', 'गाँजर', 'गाजर'],
  ['radish', 'mula', 'मूला', 'मुला'],
  ['broccoli', 'brocauli', 'ब्रोकाउली'],
  ['brinjal', 'eggplant', 'bhanta', 'bhantaa', 'भण्टा', 'भन्टा', 'बैगुन'],
  ['bitter gourd', 'karela', 'tito karela', 'करेला', 'तिते करेला'],
  ['bottle gourd', 'lauka', 'louka', 'लौका'],
  ['okra', 'bhindi', 'lady finger', 'भिण्डी', 'भिन्डी', 'रामतोरिया'],
  ['pumpkin', 'pharsi', 'farsi', 'फर्सी'],
  ['spinach', 'palungo', 'saag', 'sag', 'पालुङ्गो', 'पालुंगो', 'रायो'],
  ['vegetable', 'tarkari', 'sag', 'saag', 'तरकारी', 'साग'],
  ['fruit', 'phal', 'phalphul', 'फलफूल', 'फल'],

  // Handicrafts & Textiles
  ['dhaka', 'topi', 'dhaka topi', 'palpali dhaka', 'shawl', 'ढाका', 'टोपी', 'ढाका टोपी'],
  ['pashmina', 'cashmere', 'wool', 'woolen', 'scarf', 'पश्मिना', 'ऊन', 'ऊनी'],
  ['hemp', 'allo', 'bhang', 'nettle', 'bag', 'अल्लो', 'भाङ', 'झोला'],
  ['lokta', 'paper', 'notebook', 'diary', 'लोक्ता', 'नेपाली कागज'],
  ['handicraft', 'craft', 'handmade', 'artisan', 'hastakala', 'हस्तकला', 'हातले बनेको'],
  ['bamboo', 'bans', 'nigalo', 'doko', 'nanglo', 'बाँस', 'निगालो', 'डोको', 'नाङ्लो'],
  ['carpet', 'galaincha', 'rug', 'गलैँचा', 'गलैंचा'],
  ['statue', 'murti', 'brass', 'copper', 'tama', 'मूर्ति', 'तामा', 'पित्तल'],
  ['soap', 'sabun', 'चिउरी साबुन', 'साबुन'],
  ['incense', 'dhup', 'dhoop', 'धुप', 'धूप'],

  // Quality & Org Terms
  ['organic', 'organik', 'natural', 'fresh', 'pure', 'shuddha', 'sudha', 'अर्ग्यानिक', 'प्राङ्गारिक', 'शुद्ध', 'ताजा', 'प्राकृतिक'],
  ['cooperative', 'coop', 'sahakari', 'sahkari', 'samiti', 'sangh', 'sanstha', 'सहकारी', 'समिति', 'संघ', 'संस्था'],
  ['farm', 'farmer', 'krishi', 'kisan', 'agriculture', 'agro', 'कृषि', 'किसान', 'फार्म'],
  ['women', 'mahila', 'महिला'],
  ['dairy', 'dugdha', 'दुग्ध'],
  ['local', 'swadeshi', 'nepali', 'nepal', 'स्थानीय', 'स्वदेशी', 'नेपाली', 'गाउँले'],

  // Major Nepal Districts & Regions (Romanized <-> Devanagari)
  ['ilam', 'elam', 'illam', 'इलाम'],
  ['jumla', 'jumli', 'जुम्ला', 'जुम्ली'],
  ['mustang', 'mustangi', 'मुस्ताङ', 'मुस्ताङी'],
  ['palpa', 'palpali', 'पाल्पा', 'पाल्पाली'],
  ['pokhara', 'kaski', 'पोखरा', 'कास्की'],
  ['kathmandu', 'ktm', 'काठमाडौं', 'काठमाडौँ'],
  ['lalitpur', 'patan', 'ललितपुर', 'पाटन'],
  ['bhaktapur', 'bkt', 'भक्तपुर'],
  ['chitwan', 'चितवन'],
  ['jhapa', 'झापा'],
  ['morang', 'biratnagar', 'मोरङ', 'विराटनगर'],
  ['sunsari', 'dharan', 'itahari', 'सुनसरी', 'धरान', 'इटहरी'],
  ['taplejung', 'ताप्लेजुङ'],
  ['panchthar', 'पाँचथर'],
  ['dhankuta', 'धनकुटा'],
  ['terhathum', 'तेह्रथुम'],
  ['bhojpur', 'भोजपुर'],
  ['solukhumbu', 'everest', 'सोलुखुम्बु'],
  ['kavre', 'kavrepalanchok', 'काभ्रे', 'काभ्रेपलाञ्चोक'],
  ['sindhupalchok', 'सिन्धुपाल्चोक'],
  ['dolakha', 'दोलखा'],
  ['rasuwa', 'रसुवा'],
  ['nuwakot', 'नुवाकोट'],
  ['dhading', 'धादिङ'],
  ['makwanpur', 'hetauda', 'मकवानपुर', 'हेटौंडा'],
  ['gorkha', 'गोरखा'],
  ['lamjung', 'लमजुङ'],
  ['tanahun', 'तनहुँ'],
  ['syangja', 'स्याङ्जा'],
  ['manang', 'मनाङ'],
  ['baglung', 'बागलुङ'],
  ['myagdi', 'म्याग्दी'],
  ['parbat', 'पर्वत'],
  ['gulmi', 'गुल्मी'],
  ['arghakhanchi', 'अर्घाखाँची'],
  ['rupandehi', 'butwal', 'lumbini', 'रुपन्देही', 'बुटवल', 'लुम्बिनी'],
  ['kapilvastu', 'कपिलवस्तु'],
  ['dang', 'दाङ'],
  ['banke', 'nepalgunj', 'बाँके', 'नेपालगन्ज'],
  ['bardiya', 'बर्दिया'],
  ['surkhet', 'सुर्खेत'],
  ['dailekh', 'दैलेख'],
  ['kalikot', 'कालिकोट'],
  ['mugu', 'मुगु'],
  ['humla', 'हुम्ला'],
  ['dolpa', 'डोल्पा'],
  ['rukum', 'रुकुम'],
  ['rolpa', 'रोल्पा'],
  ['pyuthan', 'प्युठान'],
  ['salyan', 'सल्यान'],
  ['kailali', 'dhangadhi', 'कैलाली', 'धनगढी'],
  ['kanchanpur', 'कञ्चनपुर'],
  ['dadeldhura', 'डडेलधुरा'],
  ['darchula', 'दार्चुला'],
  ['baitadi', 'बैतडी'],
  ['bajhang', 'बझाङ'],
  ['bajura', 'बाजुरा'],
  ['achham', 'अछाम'],
  ['doti', 'डोटी'],
  ['bara', 'बारा'],
  ['parsa', 'birgunj', 'पर्सा', 'वीरगन्ज'],
  ['rautahat', 'रौतहट'],
  ['sarlahi', 'सर्लाही'],
  ['mahottari', 'महोत्तरी'],
  ['dhanusha', 'janakpur', 'धनुषा', 'जनकपुर'],
  ['siraha', 'सिराहा'],
  ['saptari', 'सप्तरी'],
  ['udayapur', 'उदयपुर'],
  ['khotang', 'खोटाङ'],
  ['okhaldhunga', 'ओखलढुङ्गा'],
  ['sankhuwasabha', 'संखुवासभा'],
  ['sindhuli', 'सिन्धुली'],
  ['ramechhap', 'रामेछाप'],
  ['nawalpur', 'nawalparasi', 'नवलपुर', 'नवलपरासी'],
];

const STOPWORDS = new Set([
  'the', 'a', 'an', 'of', 'in', 'on', 'at', 'to', 'for', 'from', 'with', 'and', 'or', 'by', 'is', 'are', 'me', 'my',
  'ko', 'ma', 'bata', 'baata', 'ra', 'le', 'lai', 'pani', 'haru', 'cha', 'chha', 'ho', 'chaina',
  'को', 'मा', 'बाट', 'र', 'ले', 'लाई', 'पनि', 'हरू', 'हर', 'छ', 'हो', 'चाहियो', 'दिनुहोस्',
]);

const NATURAL_LANGUAGE_HINTS = [
  'under', 'below', 'less than', 'above', 'over', 'between', 'cheap', 'cheapest', 'affordable', 'budget',
  'best', 'top', 'gift', 'combo', 'pack', 'offer', 'discount', 'sale', 'wholesale', 'bulk', 'price', 'npr', 'rs',
  'sasto', 'ramro', 'chhut', 'bhanda', 'kam', 'mathi', 'bich', 'samma', 'kati', 'upahar', 'thok', 'mulya',
  'सस्तो', 'राम्रो', 'छुट', 'भन्दा', 'कम', 'माथि', 'सम्म', 'कति', 'उपहार', 'थोक', 'मूल्य', 'रु', 'रुपैयाँ',
  'खोज', 'चाहियो', 'देखाउ', 'दिने', 'बन्ने',
];

const NORMALIZED_GROUPS: string[][] = SYNONYM_GROUPS.map((group) =>
  Array.from(new Set(group.map((t) => normalizeSearchText(t)).filter(Boolean))),
);

const ALL_SYNONYM_TERMS: Array<{ term: string; groupIdx: number; isPrimary: boolean }> = [];
const EXACT_SYNONYM_SET = new Set<string>();
NORMALIZED_GROUPS.forEach((group, groupIdx) => {
  group.forEach((term, idx) => {
    EXACT_SYNONYM_SET.add(term);
    // Only single-token terms participate in single-token fuzzy matching
    if (!term.includes(' ')) {
      ALL_SYNONYM_TERMS.push({ term, groupIdx, isPrimary: idx === 0 });
    }
  });
});

export function normalizeSearchText(input: string | null | undefined): string {
  if (!input) return '';
  return String(input)
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u097f]+/g, ' ')
    .trim();
}

function stripLightSuffix(token: string): string {
  // Never strip a word that is already a known term (e.g. "rajma" ends with "ma")
  if (EXACT_SYNONYM_SET.has(token)) return token;
  // Strip possessive/locative Nepali suffixes only when the resulting stem is a known term
  const suffixes = ['bata', 'ko', 'ma', 'बाट', 'को', 'मा'];
  for (const sfx of suffixes) {
    if (token.length > sfx.length + 2 && token.endsWith(sfx)) {
      const stem = token.slice(0, -sfx.length);
      if (EXACT_SYNONYM_SET.has(stem)) return stem;
    }
  }
  return token;
}

export function tokenizeSmartQuery(query: string): string[] {
  const norm = normalizeSearchText(query);
  if (!norm) return [];
  const rawTokens = norm.split(' ').filter((t) => t.length > 0);
  const filtered = rawTokens.filter((t) => !STOPWORDS.has(t));
  const finalTokens = filtered.length > 0 ? filtered : rawTokens;
  return Array.from(new Set(finalTokens.map(stripLightSuffix).filter(Boolean)));
}

/** Fast Damerau-Levenshtein edit distance (treats adjacent transpositions as cost 1). */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  const al = a.length;
  const bl = b.length;
  if (al === 0) return bl;
  if (bl === 0) return al;
  if (Math.abs(al - bl) > 2) return 3;

  const dp: number[][] = Array.from({ length: al + 1 }, () => new Array<number>(bl + 1).fill(0));
  for (let i = 0; i <= al; i++) dp[i][0] = i;
  for (let j = 0; j <= bl; j++) dp[0][j] = j;

  for (let i = 1; i <= al; i++) {
    for (let j = 1; j <= bl; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost,
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1);
      }
    }
  }
  return dp[al][bl];
}

function isSubsequence(shortStr: string, longStr: string): boolean {
  let i = 0;
  let j = 0;
  while (i < shortStr.length && j < longStr.length) {
    if (shortStr[i] === longStr[j]) i++;
    j++;
  }
  return i === shortStr.length;
}

function isFuzzyWordMatch(queryWord: string, targetWord: string): boolean {
  if (queryWord === targetWord) return true;
  const ql = queryWord.length;
  const tl = targetWord.length;
  // Don't fuzzy-match very short words (< 4 chars) to avoid noisy matches
  if (ql < 4 || tl < 3) return false;
  if (Math.abs(ql - tl) > 2) return false;

  const dist = editDistance(queryWord, targetWord);
  if (dist === 0) return true;

  if (tl === 3) {
    // Allow e.g. "trea" -> "tea" (extra typo letter), reject unrelated 3-letter words
    return ql === 4 && dist === 1 && isSubsequence(targetWord, queryWord);
  }
  if (ql <= 5) {
    return dist <= 1;
  }
  return dist <= 2;
}

function isAsciiWord(word: string): boolean {
  return /^[a-z0-9]+$/.test(word);
}

/** Match single token strictly or via fuzzy distance against synonym dictionary */
function findMatchingSynonymGroups(token: string): {
  groupIndices: number[];
  fuzzyCorrectedTo: string | null;
} {
  const exactGroups = new Set<number>();
  NORMALIZED_GROUPS.forEach((group, idx) => {
    if (group.includes(token)) {
      exactGroups.add(idx);
    }
  });
  if (exactGroups.size > 0) {
    return { groupIndices: Array.from(exactGroups), fuzzyCorrectedTo: null };
  }

  // Try fuzzy match against known synonym terms
  let bestDist = 3;
  let bestTerm: string | null = null;
  let bestGroupIdx = -1;
  const queryIsAscii = isAsciiWord(token);

  for (const entry of ALL_SYNONYM_TERMS) {
    // Keep fuzzy comparison inside the same script (Latin vs Devanagari)
    if (isAsciiWord(entry.term) !== queryIsAscii) continue;
    if (!isFuzzyWordMatch(token, entry.term)) continue;

    const d = editDistance(token, entry.term);
    if (
      d < bestDist ||
      (d === bestDist && entry.isPrimary && bestGroupIdx !== entry.groupIdx)
    ) {
      bestDist = d;
      bestTerm = entry.term;
      bestGroupIdx = entry.groupIdx;
    }
  }

  if (bestGroupIdx >= 0 && bestTerm) {
    return { groupIndices: [bestGroupIdx], fuzzyCorrectedTo: bestTerm };
  }

  return { groupIndices: [], fuzzyCorrectedTo: null };
}

export function expandTokenTerms(token: string): string[] {
  const norm = normalizeSearchText(token);
  if (!norm) return [];
  const { groupIndices } = findMatchingSynonymGroups(norm);
  const terms = new Set<string>([norm]);
  for (const idx of groupIndices) {
    for (const syn of NORMALIZED_GROUPS[idx]) {
      terms.add(syn);
    }
  }
  return Array.from(terms);
}

export function isNaturalLanguageSearchQuery(query: string): boolean {
  const lower = String(query || '').trim().toLowerCase();
  if (!lower) return false;
  if (/\d{2,}/.test(lower)) return true; // contains price/weight numbers like 500, 1000
  if (NATURAL_LANGUAGE_HINTS.some((hint) => lower.includes(hint))) return true;
  const tokens = lower.split(/\s+/).filter(Boolean);
  return tokens.length >= 4;
}

export function analyzeSmartQuery(query: string): SmartQueryAnalysis {
  const original = String(query || '').trim();
  const normalized = normalizeSearchText(original);
  const tokens = tokenizeSmartQuery(original);
  const expandedGroups: string[][] = [];
  const correctedTokens: Array<{ from: string; to: string; changed: boolean }> = [];
  let anyChanged = false;

  for (const token of tokens) {
    const { groupIndices, fuzzyCorrectedTo } = findMatchingSynonymGroups(token);
    const terms = new Set<string>([token]);
    for (const idx of groupIndices) {
      for (const syn of NORMALIZED_GROUPS[idx]) {
        terms.add(syn);
      }
    }
    if (fuzzyCorrectedTo) {
      terms.add(fuzzyCorrectedTo);
      correctedTokens.push({ from: token, to: fuzzyCorrectedTo, changed: true });
      anyChanged = true;
    } else {
      correctedTokens.push({ from: token, to: token, changed: false });
    }
    expandedGroups.push(Array.from(terms));
  }

  const suggestion = anyChanged
    ? correctedTokens.map((c) => c.to).join(' ').trim()
    : null;

  return {
    original,
    normalized,
    tokens,
    expandedGroups,
    correctedTokens,
    suggestion: suggestion && suggestion !== normalized ? suggestion : null,
    isNaturalLanguage: isNaturalLanguageSearchQuery(original),
  };
}

function normalizeFieldList(fields: SmartSearchField[]): Array<{ norm: string; words: string[]; weight: number }> {
  const out: Array<{ norm: string; words: string[]; weight: number }> = [];
  for (const f of fields) {
    if (!f) continue;
    const text = typeof f === 'string' ? f : f.text;
    const weight = typeof f === 'string' ? 1 : (f.weight ?? 1);
    const norm = normalizeSearchText(text);
    if (!norm) continue;
    out.push({ norm, words: norm.split(' ').filter(Boolean), weight });
  }
  return out;
}

export function scoreSmartMatchDetailed(
  queryOrAnalysis: string | SmartQueryAnalysis,
  fields: SmartSearchField[],
): SmartMatchResult {
  const analysis =
    typeof queryOrAnalysis === 'string'
      ? analyzeSmartQuery(queryOrAnalysis)
      : queryOrAnalysis;

  if (!analysis.normalized || analysis.tokens.length === 0) {
    return { score: 0, matchedTokens: 0, totalTokens: 0, usedFuzzy: false, usedSynonym: false };
  }

  const normalizedFields = normalizeFieldList(fields);
  if (normalizedFields.length === 0) {
    return { score: 0, matchedTokens: 0, totalTokens: analysis.tokens.length, usedFuzzy: false, usedSynonym: false };
  }

  let totalScore = 0;
  let matchedTokens = 0;
  let usedFuzzy = false;
  let usedSynonym = false;

  // Exact full phrase boost
  for (const field of normalizedFields) {
    if (field.norm === analysis.normalized) {
      totalScore += 120 * field.weight;
      break;
    }
    if (field.norm.includes(analysis.normalized)) {
      totalScore += 65 * field.weight;
      break;
    }
  }

  // Per-token evaluation
  for (let i = 0; i < analysis.tokens.length; i++) {
    const token = analysis.tokens[i];
    const synonyms = analysis.expandedGroups[i] || [token];
    const corrected = analysis.correctedTokens[i];
    let bestTokenScore = 0;
    let tokenMatchKind: 'none' | 'direct' | 'synonym' | 'fuzzy' = 'none';

    for (const field of normalizedFields) {
      // 1. Direct exact word match
      if (field.words.includes(token)) {
        const s = 26 * field.weight;
        if (s > bestTokenScore) {
          bestTokenScore = s;
          tokenMatchKind = 'direct';
        }
        continue;
      }

      // 2. Direct substring match
      if (field.norm.includes(token)) {
        const s = 20 * field.weight;
        if (s > bestTokenScore) {
          bestTokenScore = s;
          tokenMatchKind = 'direct';
        }
        continue;
      }

      // 3. Synonym match (exact word or substring for multi-word synonyms)
      let foundSyn = false;
      for (const syn of synonyms) {
        if (syn === token) continue;
        if (syn.includes(' ')) {
          if (field.norm.includes(syn)) {
            foundSyn = true;
            break;
          }
        } else if (field.words.includes(syn) || (syn.length >= 4 && field.norm.includes(syn))) {
          foundSyn = true;
          break;
        }
      }
      if (foundSyn) {
        const s = (corrected?.changed ? 14 : 18) * field.weight;
        if (s > bestTokenScore) {
          bestTokenScore = s;
          tokenMatchKind = corrected?.changed ? 'fuzzy' : 'synonym';
        }
        continue;
      }

      // 4. Direct fuzzy word match against product/item words (handles typos like "chya", "rjma", "pashmna")
      if (token.length >= 4) {
        const queryIsAscii = isAsciiWord(token);
        const fuzzyHit = field.words.some(
          (w) => isAsciiWord(w) === queryIsAscii && isFuzzyWordMatch(token, w),
        );
        if (fuzzyHit) {
          const s = 9 * field.weight;
          if (s > bestTokenScore) {
            bestTokenScore = s;
            tokenMatchKind = 'fuzzy';
          }
        }
      }
    }

    if (bestTokenScore > 0) {
      matchedTokens++;
      totalScore += bestTokenScore;
      if (tokenMatchKind === 'fuzzy') usedFuzzy = true;
      if (tokenMatchKind === 'synonym') usedSynonym = true;
    }
  }

  // Multi-word queries: require ALL tokens to match when there are 2+ tokens
  // (e.g. "tea ilam" must match both tea AND ilam, unless we return a partial score strictly below full matches).
  if (matchedTokens === 0) {
    return { score: 0, matchedTokens: 0, totalTokens: analysis.tokens.length, usedFuzzy, usedSynonym };
  }

  if (analysis.tokens.length > 1) {
    if (matchedTokens === analysis.tokens.length) {
      totalScore += 45;
    } else {
      // Penalize partial multi-word matches so full matches always come first
      totalScore = Math.round(totalScore * (matchedTokens / analysis.tokens.length) * 0.45);
    }
  }

  return {
    score: totalScore,
    matchedTokens,
    totalTokens: analysis.tokens.length,
    usedFuzzy,
    usedSynonym,
  };
}

export function scoreSmartMatch(
  queryOrAnalysis: string | SmartQueryAnalysis,
  fields: SmartSearchField[],
): number {
  return scoreSmartMatchDetailed(queryOrAnalysis, fields).score;
}

/**
 * Finds a "Did you mean?" suggestion using synonym dictionary corrections first,
 * then falling back to candidate vocabulary words from real products/cooperatives.
 */
export function findTypoSuggestion(query: string, candidateTexts: string[] = []): string | null {
  const analysis = analyzeSmartQuery(query);
  if (analysis.suggestion) return analysis.suggestion;
  if (analysis.tokens.length === 0 || candidateTexts.length === 0) return null;

  const vocab = new Set<string>();
  for (const text of candidateTexts) {
    const norm = normalizeSearchText(text);
    for (const w of norm.split(' ')) {
      if (w.length >= 3) vocab.add(w);
    }
  }

  let changed = false;
  const fixedTokens = analysis.tokens.map((tok) => {
    if (vocab.has(tok) || tok.length < 4) return tok;
    const tokAscii = isAsciiWord(tok);
    let bestWord: string | null = null;
    let bestDist = 3;
    for (const w of vocab) {
      if (isAsciiWord(w) !== tokAscii) continue;
      if (!isFuzzyWordMatch(tok, w)) continue;
      const d = editDistance(tok, w);
      if (d < bestDist) {
        bestDist = d;
        bestWord = w;
      }
    }
    if (bestWord && bestWord !== tok) {
      changed = true;
      return bestWord;
    }
    return tok;
  });

  if (!changed) return null;
  const suggested = fixedTokens.join(' ').trim();
  return suggested && suggested !== analysis.normalized ? suggested : null;
}
