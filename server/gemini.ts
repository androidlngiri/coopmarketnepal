import { GoogleGenAI, ThinkingLevel, Type, type Schema } from '@google/genai';
import { ALL_ORG_TYPE_VALUES, isValidOrgType } from '../shared/organization-types.ts';

export const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';
export const FAST_GEMINI_MODEL = 'gemini-3.1-flash-lite';

export function getGeminiModel(): string {
  const configured = process.env.GEMINI_MODEL?.trim();
  return configured && configured.length > 0 ? configured : DEFAULT_GEMINI_MODEL;
}

export function getFastGeminiModel(): string {
  const configured = process.env.GEMINI_FAST_MODEL?.trim();
  return configured && configured.length > 0 ? configured : FAST_GEMINI_MODEL;
}

function getThinkingLevelForModel(model: string): ThinkingLevel {
  return model.includes('flash-lite') ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW;
}

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
}

export interface GlobalCategoryChoice {
  id: string;
  slug: string;
  name_ne: string;
  name_en: string;
}

export interface AiGenerateProductInput {
  productName: string;
  language: 'ne' | 'en';
  cooperativeName?: string;
  cooperativeType?: string;
  cooperativeDistrict?: string;
  existingNotes?: string;
  knownSpecs?: string;
  unitHint?: string;
  globalCategories: GlobalCategoryChoice[];
}

export interface AiSpecificationItem {
  label: string;
  value: string;
}

export interface AiRecipeSuggestion {
  title: string;
  ingredients: string[];
  steps: string[];
}

export interface AiGeneratedProductData {
  refined_name_ne: string;
  refined_name_en: string;
  short_description_ne: string;
  short_description_en: string;
  detailed_description_ne: string;
  detailed_description_en: string;
  highlights: string[];
  suggested_category_slug: string;
  suggested_category_reason: string;
  unit_label_ne: string;
  unit_label_en: string;
  product_type_detected: string;
  known_specifications: AiSpecificationItem[];
  ingredients_or_materials: string[];
  uses_and_benefits: string[];
  preparation_or_usage: string;
  recipe_suggestions: AiRecipeSuggestion[];
  storage_instructions: string;
  handling_instructions: string;
  safety_precautions: string;
  packaging_suggestions: string;
  seo_title: string;
  seo_meta_description: string;
  search_keywords: string[];
  needs_confirmation: string[];
}

export type GeminiErrorCode =
  | 'AI_UNCONFIGURED'
  | 'AI_QUOTA_EXHAUSTED'
  | 'AI_AUTH_ERROR'
  | 'AI_MODEL_NOT_FOUND'
  | 'AI_TIMEOUT'
  | 'AI_INVALID_OUTPUT'
  | 'AI_FAILED';

export class GeminiAssistantError extends Error {
  code: GeminiErrorCode;
  httpStatus: number;

  constructor(code: GeminiErrorCode, message: string, httpStatus = 502) {
    super(message);
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

const productResponseSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    refined_name_ne: { type: Type.STRING, description: 'Clear customer-ready product name in Nepali Devanagari.' },
    refined_name_en: { type: Type.STRING, description: 'Clear customer-ready product name in English.' },
    short_description_ne: { type: Type.STRING, description: 'Concise 1-2 sentence Nepali summary.' },
    short_description_en: { type: Type.STRING, description: 'Concise 1-2 sentence English summary.' },
    detailed_description_ne: {
      type: Type.STRING,
      description: 'Natural, professional customer-friendly Nepali description (2-3 paragraphs).',
    },
    detailed_description_en: {
      type: Type.STRING,
      description: 'Natural, professional customer-friendly English description (2-3 paragraphs).',
    },
    highlights: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '3 to 6 product highlights / key features in the primary requested language.',
    },
    suggested_category_slug: {
      type: Type.STRING,
      description: 'Exact slug chosen from the provided global_categories list, or empty string if none fit.',
    },
    suggested_category_reason: {
      type: Type.STRING,
      description: 'Brief explanation for why this category fits.',
    },
    unit_label_ne: { type: Type.STRING, description: 'Suggested Nepali unit label such as के.जी., लिटर, प्याकेट, थान.' },
    unit_label_en: { type: Type.STRING, description: 'Suggested English unit label such as kg, liter, pack, piece.' },
    product_type_detected: {
      type: Type.STRING,
      description: 'Category style: agricultural, dairy, food_beverage, handicraft, textile, herbal, or general.',
    },
    known_specifications: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          label: { type: Type.STRING },
          value: { type: Type.STRING },
        },
        required: ['label', 'value'],
      },
      description:
        'Specifications ONLY when explicitly known or supplied in input/notes. Do NOT fabricate weights, prices, dates, or nutritional facts.',
    },
    ingredients_or_materials: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Primary ingredients or raw materials where clearly applicable; empty array if unknown or irrelevant.',
    },
    uses_and_benefits: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Practical uses and everyday benefits, strictly avoiding unsupported medical or curative health claims.',
    },
    preparation_or_usage: {
      type: Type.STRING,
      description: 'Product-specific preparation or usage instructions.',
    },
    recipe_suggestions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          ingredients: { type: Type.ARRAY, items: { type: Type.STRING } },
          steps: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['title', 'ingredients', 'steps'],
      },
      description: 'Recipe suggestions ONLY for food/cooking/beverage items; MUST be empty [] for non-food products.',
    },
    storage_instructions: {
      type: Type.STRING,
      description: 'Specific storage and preservation guidance appropriate to this product.',
    },
    handling_instructions: {
      type: Type.STRING,
      description: 'Shipping, handling, and care instructions.',
    },
    safety_precautions: {
      type: Type.STRING,
      description: 'Relevant allergen, handling, or safety precautions.',
    },
    packaging_suggestions: {
      type: Type.STRING,
      description: 'Practical cooperative packaging and presentation recommendations.',
    },
    seo_title: { type: Type.STRING, description: 'Search-friendly title under 65 characters.' },
    seo_meta_description: { type: Type.STRING, description: 'Meta description around 120-160 characters.' },
    search_keywords: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '5 to 10 relevant bilingual Nepali/English search keywords.',
    },
    needs_confirmation: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description:
        'Explicit checklist of facts the cooperative MUST verify/fill before publishing (weight, price, harvest/expiry dates, certifications, ingredients).',
    },
  },
  required: [
    'refined_name_ne',
    'refined_name_en',
    'short_description_ne',
    'short_description_en',
    'detailed_description_ne',
    'detailed_description_en',
    'highlights',
    'suggested_category_slug',
    'suggested_category_reason',
    'unit_label_ne',
    'unit_label_en',
    'product_type_detected',
    'known_specifications',
    'ingredients_or_materials',
    'uses_and_benefits',
    'preparation_or_usage',
    'recipe_suggestions',
    'storage_instructions',
    'handling_instructions',
    'safety_precautions',
    'packaging_suggestions',
    'seo_title',
    'seo_meta_description',
    'search_keywords',
    'needs_confirmation',
  ],
};

function sanitizeStringArray(arr: unknown, max = 12): string[] {
  if (!Array.isArray(arr)) return [];
  return arr
    .map((v) => String(v ?? '').trim())
    .filter((v) => v.length > 0)
    .slice(0, max);
}

function normalizeAiPayload(
  raw: Record<string, unknown>,
  categories: GlobalCategoryChoice[]
): AiGeneratedProductData {
  const validSlugs = new Set(categories.map((c) => c.slug));
  const rawSlug = String(raw.suggested_category_slug ?? '').trim();
  const suggested_category_slug = validSlugs.has(rawSlug) ? rawSlug : '';

  const known_specifications = Array.isArray(raw.known_specifications)
    ? raw.known_specifications
        .map((item) => {
          const obj = item as Record<string, unknown>;
          return {
            label: String(obj?.label ?? '').trim(),
            value: String(obj?.value ?? '').trim(),
          };
        })
        .filter((item) => item.label.length > 0 && item.value.length > 0)
        .slice(0, 12)
    : [];

  const recipe_suggestions = Array.isArray(raw.recipe_suggestions)
    ? raw.recipe_suggestions
        .map((item) => {
          const obj = item as Record<string, unknown>;
          return {
            title: String(obj?.title ?? '').trim(),
            ingredients: sanitizeStringArray(obj?.ingredients, 12),
            steps: sanitizeStringArray(obj?.steps, 10),
          };
        })
        .filter((r) => r.title.length > 0 && (r.ingredients.length > 0 || r.steps.length > 0))
        .slice(0, 3)
    : [];

  return {
    refined_name_ne: String(raw.refined_name_ne ?? '').trim(),
    refined_name_en: String(raw.refined_name_en ?? '').trim(),
    short_description_ne: String(raw.short_description_ne ?? '').trim(),
    short_description_en: String(raw.short_description_en ?? '').trim(),
    detailed_description_ne: String(raw.detailed_description_ne ?? '').trim(),
    detailed_description_en: String(raw.detailed_description_en ?? '').trim(),
    highlights: sanitizeStringArray(raw.highlights, 8),
    suggested_category_slug,
    suggested_category_reason: String(raw.suggested_category_reason ?? '').trim(),
    unit_label_ne: String(raw.unit_label_ne ?? '').trim() || 'के.जी.',
    unit_label_en: String(raw.unit_label_en ?? '').trim() || 'kg',
    product_type_detected: String(raw.product_type_detected ?? 'general').trim(),
    known_specifications,
    ingredients_or_materials: sanitizeStringArray(raw.ingredients_or_materials, 12),
    uses_and_benefits: sanitizeStringArray(raw.uses_and_benefits, 8),
    preparation_or_usage: String(raw.preparation_or_usage ?? '').trim(),
    recipe_suggestions,
    storage_instructions: String(raw.storage_instructions ?? '').trim(),
    handling_instructions: String(raw.handling_instructions ?? '').trim(),
    safety_precautions: String(raw.safety_precautions ?? '').trim(),
    packaging_suggestions: String(raw.packaging_suggestions ?? '').trim(),
    seo_title: String(raw.seo_title ?? '').trim(),
    seo_meta_description: String(raw.seo_meta_description ?? '').trim(),
    search_keywords: sanitizeStringArray(raw.search_keywords, 12),
    needs_confirmation: sanitizeStringArray(raw.needs_confirmation, 10),
  };
}

function createGeminiClient(): { ai: GoogleGenAI; model: string } {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new GeminiAssistantError(
      'AI_UNCONFIGURED',
      'AI सेवा हाल सर्भरमा कन्फिगर गरिएको छैन। कृपया म्यानुअल रूपमा विवरण भर्नुहोस्।',
      503
    );
  }

  return {
    model: getGeminiModel(),
    ai: new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    }),
  };
}

function mapGeminiRuntimeError(err: unknown, model: string): GeminiAssistantError {
  if (err instanceof GeminiAssistantError) {
    return err;
  }

  const status = (err as { status?: number })?.status;
  const msg = err instanceof Error ? err.message : String(err);
  console.error('[Gemini Error]', { model, status: status ?? null, message: msg.slice(0, 350) });

  if (status === 429 || /RESOURCE_EXHAUSTED|quota|rate limit/i.test(msg)) {
    return new GeminiAssistantError(
      'AI_QUOTA_EXHAUSTED',
      'AI सेवाको हालको अनुरोध सीमा पूरा भएको छ। तपाईं म्यानुअल रूपमा विवरण भरेर सुरक्षित गर्न सक्नुहुन्छ।',
      429
    );
  }
  if (status === 400 || status === 401 || status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(msg)) {
    return new GeminiAssistantError(
      'AI_AUTH_ERROR',
      'AI सेवा कुञ्जी मान्य छैन वा अनुमति अस्वीकृत भयो। कृपया म्यानुअल प्रविष्टि जारी राख्नुहोस्।',
      503
    );
  }
  if (status === 404 || /NOT_FOUND|not found/i.test(msg)) {
    return new GeminiAssistantError(
      'AI_MODEL_NOT_FOUND',
      `चयन गरिएको AI मोडेल (${model}) उपलब्ध छैन। म्यानुअल प्रविष्टि जारी राख्नुहोस्।`,
      502
    );
  }

  return new GeminiAssistantError(
    'AI_FAILED',
    'AI सहायक हाल अस्थायी रूपमा अनुपलब्ध छ। कृपया म्यानुअल रूपमा विवरण भर्नुहोस्।',
    502
  );
}

async function runStructuredGeminiPrompt<T>(params: {
  systemInstruction: string;
  userPrompt: string;
  responseSchema: Schema;
  timeoutMs?: number;
  modelOverride?: string;
  inlineImage?: { mimeType: string; data: string };
}): Promise<{ parsed: T; model: string; promptTokens: number | null; outputTokens: number | null }> {
  const { ai, model: defaultModel } = createGeminiClient();
  const model = params.modelOverride || defaultModel;
  const timeoutMs = params.timeoutMs ?? 45_000;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const contents = params.inlineImage
    ? [
        {
          inlineData: {
            mimeType: params.inlineImage.mimeType,
            data: params.inlineImage.data,
          },
        },
        params.userPrompt,
      ]
    : params.userPrompt;

  try {
    const response = await Promise.race([
      ai.models.generateContent({
        model,
        contents,
        config: {
          systemInstruction: params.systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: params.responseSchema,
          thinkingConfig: { thinkingLevel: getThinkingLevelForModel(model) },
        },
      }),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(
            new GeminiAssistantError(
              'AI_TIMEOUT',
              'AI प्रतिक्रिया समय समाप्त भयो। कृपया पुनः प्रयास वा म्यानुअल प्रविष्टि गर्नुहोस्।',
              504
            )
          );
        }, timeoutMs);
      }),
    ]);

    const rawText = (response.text ?? '').trim();
    if (!rawText) {
      throw new GeminiAssistantError('AI_INVALID_OUTPUT', 'AI बाट खाली प्रतिक्रिया प्राप्त भयो।', 502);
    }

    let parsed: T;
    try {
      parsed = JSON.parse(rawText) as T;
    } catch {
      throw new GeminiAssistantError('AI_INVALID_OUTPUT', 'AI प्रतिक्रिया JSON ढाँचामा प्राप्त भएन।', 502);
    }

    const usage = response.usageMetadata as
      | { promptTokenCount?: number; candidatesTokenCount?: number }
      | undefined;

    return {
      parsed,
      model,
      promptTokens: typeof usage?.promptTokenCount === 'number' ? usage.promptTokenCount : null,
      outputTokens: typeof usage?.candidatesTokenCount === 'number' ? usage.candidatesTokenCount : null,
    };
  } catch (err) {
    throw mapGeminiRuntimeError(err, model);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function generateProductWithGemini(input: AiGenerateProductInput): Promise<{
  data: AiGeneratedProductData;
  model: string;
  promptTokens: number | null;
  outputTokens: number | null;
}> {
  const primaryLangLabel =
    input.language === 'en'
      ? 'English (clear, natural, customer-friendly English for Nepali and international buyers; still populate *_ne fields accurately in Nepali Devanagari)'
      : 'Nepali (natural, respectful, customer-friendly Nepali Devanagari as the primary language across highlights, usage, storage, handling, safety, packaging, recipes, SEO, and confirmation checklist; also populate *_en fields accurately in English)';

  const categoryListText = input.globalCategories
    .map((c) => `- ${c.slug} (${c.name_ne} / ${c.name_en})`)
    .join('\n');

  const systemInstruction = `You are a careful product and service merchandising specialist for "Sahakari Bazar Nepal" (सहकारी बजार नेपाल) across Nepal.

STRICT ACCURACY & SAFETY RULES:
1. NEVER invent, guess, or assume:
   - Words like "Organic" / "अर्गानिक", "100% Pure", "Certified", ISO, DFTQC, Fair Trade, or GI tags unless explicitly stated in the user input
   - Manufacturing dates, harvest dates, or expiry dates
   - Net weights, volumes, prices, or batch numbers unless explicitly supplied
   - Laboratory nutritional values or chemical breakdowns
   - Undisclosed ingredients/additives
   - Unsupported medical, therapeutic, or disease-curing health claims
2. List everything the cooperative must verify (e.g., net weight, price, certification proof, expiry/batch date, ingredient/origin details) as 3-5 short items in "needs_confirmation".
3. Known specifications ("known_specifications") MUST ONLY include facts explicitly supplied in the input; otherwise return [].
4. Recipes ("recipe_suggestions"): Generate 1 concise practical recipe ONLY if the product is an edible food, spice, dairy, tea/coffee, grain, or cooking ingredient. Return an EMPTY array [] for handicrafts, textiles, fertilizers, utensils, cosmetics, or non-food items.
5. Tailor tone specifically to the product category (agricultural, dairy, food, handicraft, herbal, etc.) — avoid generic filler.
6. Primary output language: ${primaryLangLabel}. Keep content crisp and scannable: write the primary detailed description in 2 concise paragraphs (~70-120 words), keep the secondary-language detailed description to 2 concise sentences, keep list bullets short, and complete concisely so merchants can review quickly.`;

  const userPrompt = [
    `Product Name Input: ${input.productName}`,
    input.cooperativeName ? `Cooperative Name: ${input.cooperativeName}` : null,
    input.cooperativeType ? `Cooperative Type: ${input.cooperativeType}` : null,
    input.cooperativeDistrict ? `Origin District: ${input.cooperativeDistrict}` : null,
    input.unitHint ? `Unit Hint: ${input.unitHint}` : null,
    input.knownSpecs ? `Known Specifications Supplied by Store:\n${input.knownSpecs}` : null,
    input.existingNotes ? `Additional Cooperative Notes:\n${input.existingNotes}` : null,
    `\nAvailable Global Categories (choose exact slug or leave empty):\n${categoryListText}`,
  ]
    .filter(Boolean)
    .join('\n');

  const { parsed, model, promptTokens, outputTokens } = await runStructuredGeminiPrompt<Record<string, unknown>>({
    systemInstruction,
    userPrompt,
    responseSchema: productResponseSchema,
  });

  return {
    data: normalizeAiPayload(parsed, input.globalCategories),
    model,
    promptTokens,
    outputTokens,
  };
}

export interface AiCoopPrefillSource {
  title: string;
  url: string;
}

export interface AiCoopPrefillResult {
  name_ne: string;
  name_en: string;
  registration_number: string;
  registration_authority: string;
  registration_date_ad: string;
  registration_date_bs: string;
  cooperative_type: string;
  pan_vat_number: string;
  province: string;
  district: string;
  municipality: string;
  ward_number: string;
  tole_address: string;
  contact_email: string;
  contact_phone: string;
  authorized_rep_name: string;
  authorized_rep_designation: string;
  requested_store_name: string;
  requested_slug: string;
  research_summary: string;
  sources: AiCoopPrefillSource[];
}

const NEPAL_PROVINCE_DISTRICTS: Record<string, string[]> = {
  'कोशी प्रदेश': ['इलाम', 'झापा', 'मोरङ', 'सुनसरी', 'धनकुटा', 'ताप्लेजुङ', 'भोजपुर', 'उदयपुर', 'संखुवासभा', 'ओखलढुंगा', 'सोलुखुम्बु', 'खोटाङ', 'तेह्रथुम', 'पाँचथर'],
  'मधेश प्रदेश': ['पर्सा', 'बारा', 'रौतहट', 'सर्लाही', 'महोत्तरी', 'धनुषा', 'सिरहा', 'सप्तरी'],
  'बागमती प्रदेश': ['काठमाडौँ', 'ललितपुर', 'भक्तपुर', 'काभ्रेपलाञ्चोक', 'चितवन', 'मकवानपुर', 'धादिङ', 'नुवाकोट', 'सिन्धुपाल्चोक', 'दोलखा', 'रामेछाप', 'सिन्धुली', 'रसुवा'],
  'गण्डकी प्रदेश': ['कास्की', 'गोरखा', 'लमजुङ', 'तनहुँ', 'स्याङ्जा', 'पर्वत', 'बागलुङ', 'म्याग्दी', 'मुस्ताङ', 'मनाङ', 'नवलपुर'],
  'लुम्बिनी प्रदेश': ['रुपन्देही', 'पाल्पा', 'गुल्मी', 'अर्घाखाँची', 'कपिलवस्तु', 'दाङ', 'बाँके', 'बर्दिया', 'प्युठान', 'रोल्पा', 'पूर्वी रुकुम', 'परासी'],
  'कर्णाली प्रदेश': ['सुर्खेत', 'जुम्ला', 'दैलेख', 'सल्यान', 'कालिकोट', 'मुगु', 'डोल्पा', 'हुम्ला', 'जाजरकोट', 'पश्चिम रुकुम'],
  'सुदूरपश्चिम प्रदेश': ['कैलाली', 'कञ्चनपुर', 'डडेल्धुरा', 'डोटी', 'अछाम', 'बाजुरा', 'बझाङ', 'बैतडी', 'दार्चुला'],
};

function resolveProvinceAndDistrict(rawProv: string, rawDist: string): { province: string; district: string } {
  const cleanProv = rawProv.trim();
  const cleanDist = rawDist.trim();

  if (cleanProv && Object.prototype.hasOwnProperty.call(NEPAL_PROVINCE_DISTRICTS, cleanProv)) {
    const validDistrict = NEPAL_PROVINCE_DISTRICTS[cleanProv].includes(cleanDist) ? cleanDist : '';
    return { province: cleanProv, district: validDistrict };
  }

  if (cleanDist) {
    for (const [prov, dists] of Object.entries(NEPAL_PROVINCE_DISTRICTS)) {
      if (dists.includes(cleanDist)) {
        return { province: prov, district: cleanDist };
      }
    }
  }

  return { province: '', district: '' };
}

const coopPrefillSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    name_ne: { type: Type.STRING, description: 'Full official cooperative name in Nepali Devanagari.' },
    name_en: { type: Type.STRING, description: 'Full official cooperative name in English.' },
    registration_number: {
      type: Type.STRING,
      description: 'Official registration number ONLY if explicitly found in search results or user input, else empty string "".',
    },
    registration_authority: {
      type: Type.STRING,
      description: 'Registration authority in Nepali (discovered from research, or appropriate Nepali office like डिभिजन सहकारी कार्यालय / स्थानीय तह सहकारी शाखा).',
    },
    registration_date_ad: {
      type: Type.STRING,
      description: 'Registration date in YYYY-MM-DD AD ONLY if explicitly found in research/input, else empty string "".',
    },
    registration_date_bs: {
      type: Type.STRING,
      description: 'Registration date in YYYY-MM-DD BS (ASCII digits e.g. 2068-04-12) ONLY if explicitly found in research/input, else empty string "".',
    },
    cooperative_type: {
      type: Type.STRING,
      description: `One of: ${ALL_ORG_TYPE_VALUES.join(', ')}.`,
    },
    pan_vat_number: {
      type: Type.STRING,
      description: 'PAN or VAT number ONLY if explicitly found in research/input, else empty string "".',
    },
    province: { type: Type.STRING, description: 'Exact Nepali province key if known/inferred, else empty string.' },
    district: { type: Type.STRING, description: 'Exact Nepali district name inside that province, else empty string.' },
    municipality: {
      type: Type.STRING,
      description: 'Municipality or Rural Municipality name in Nepali (e.g. गुलरिया नगरपालिका) if found in research or user hint, else empty string.',
    },
    ward_number: {
      type: Type.STRING,
      description: 'Ward number (digits e.g. 5) ONLY if explicitly found in research or user hint, else empty string.',
    },
    tole_address: {
      type: Type.STRING,
      description: 'Tole/street/locality in Nepali if found in research or user hint, else empty string.',
    },
    contact_email: {
      type: Type.STRING,
      description: 'Official cooperative email ONLY if explicitly found in research/input, else empty string.',
    },
    contact_phone: {
      type: Type.STRING,
      description: 'Official Nepal phone/mobile number ONLY if explicitly found in research/input, else empty string.',
    },
    authorized_rep_name: {
      type: Type.STRING,
      description: 'Chairperson/Manager/Secretary full name in Nepali ONLY if explicitly found in research/input, else empty string.',
    },
    authorized_rep_designation: {
      type: Type.STRING,
      description: 'Representative designation in Nepali e.g. अध्यक्ष or व्यवस्थापक.',
    },
    requested_store_name: { type: Type.STRING, description: 'Customer-facing store name in Nepali.' },
    requested_slug: { type: Type.STRING, description: 'Clean URL slug using lowercase a-z, digits, hyphens only.' },
    research_summary: {
      type: Type.STRING,
      description: 'Concise 1-2 sentence summary in requested UI language stating what public cooperative details were found online and what must be filled/verified manually.',
    },
  },
  required: [
    'name_ne',
    'name_en',
    'registration_number',
    'registration_authority',
    'registration_date_ad',
    'registration_date_bs',
    'cooperative_type',
    'pan_vat_number',
    'province',
    'district',
    'municipality',
    'ward_number',
    'tole_address',
    'contact_email',
    'contact_phone',
    'authorized_rep_name',
    'authorized_rep_designation',
    'requested_store_name',
    'requested_slug',
    'research_summary',
  ],
};

function extractJsonObject(rawText: string): Record<string, unknown> | null {
  const cleaned = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();
  try {
    const direct = JSON.parse(cleaned);
    if (direct && typeof direct === 'object' && !Array.isArray(direct)) {
      return direct as Record<string, unknown>;
    }
  } catch {
    // Fall through to brace slicing
  }
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    try {
      const sliced = JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
      if (sliced && typeof sliced === 'object' && !Array.isArray(sliced)) {
        return sliced as Record<string, unknown>;
      }
    } catch {
      return null;
    }
  }
  return null;
}

async function researchAndStructureCooperativeOnline(
  hint: string,
  language: 'ne' | 'en',
  locationGuide: string
): Promise<{
  parsed: Record<string, unknown> | null;
  researchNotes: string;
  sources: AiCoopPrefillSource[];
}> {
  const { ai, model } = createGeminiClient();
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    const response = await Promise.race([
      ai.models.generateContent({
        model,
        contents: `Search the internet thoroughly for this Nepali cooperative: "${hint}".
Look for any publicly available official records, municipality cooperative lists, Department of Cooperatives (deoc.gov.np) records, news articles, directories, or official social pages/websites.

Return ONLY a single valid JSON object (no markdown commentary) with these exact keys:
{
  "name_ne": "Full official cooperative name in Nepali Devanagari",
  "name_en": "Full official cooperative name in English",
  "registration_number": "Official registration number ONLY if explicitly found online or in hint, else empty string",
  "registration_authority": "Registration authority in Nepali (from web if found, else appropriate Nepali authority e.g. स्थानीय तह सहकारी शाखा / डिभिजन सहकारी कार्यालय)",
  "registration_date_ad": "YYYY-MM-DD AD ONLY if explicitly found online or in hint, else empty string",
  "registration_date_bs": "YYYY-MM-DD BS ASCII digits ONLY if explicitly found online or in hint, else empty string",
  "cooperative_type": "ONE OF: ${ALL_ORG_TYPE_VALUES.join(', ')}",
  "pan_vat_number": "PAN/VAT ONLY if explicitly found online or in hint, else empty string",
  "province": "Exact Nepali province key from the province list below",
  "district": "Exact Nepali district name from that province in the list below",
  "municipality": "Municipality/Rural Municipality in Nepali if found online or in hint, else empty string",
  "ward_number": "Ward digits ONLY if explicitly found online or in hint, else empty string",
  "tole_address": "Tole/street in Nepali if found online or in hint, else empty string",
  "contact_email": "Official email ONLY if explicitly found online or in hint, else empty string",
  "contact_phone": "Official Nepal phone/mobile ONLY if explicitly found online or in hint, else empty string",
  "authorized_rep_name": "Chairperson/Manager name in Nepali ONLY if explicitly found online or in hint, else empty string",
  "authorized_rep_designation": "Designation in Nepali e.g. अध्यक्ष or व्यवस्थापक or संयोजक",
  "requested_store_name": "Customer-facing store name in Nepali",
  "requested_slug": "lowercase a-z 0-9 hyphen slug",
  "research_summary": "1-2 concise sentences in ${language === 'en' ? 'English' : 'Nepali'} summarizing what public details were found online vs what needs manual verification"
}

STRICT ACCURACY RULES:
- NEVER invent, guess, or fabricate registration_number, registration_date_ad, registration_date_bs, pan_vat_number, ward_number, contact_email, contact_phone, or authorized_rep_name; use "" if not verified in search results or user hint.
- Map organization type accurately (e.g., महिला उत्पादक समूह -> womens_producer_group, कृषक समूह -> farmers_group, बीउ उत्पादक -> seed_producer_group, दुग्ध उत्पादक -> dairy_producer_group, फलफूल तरकारी -> fruits_veg_producer_group, घरेलु तथा साना उद्योग -> cottage_small_industry, घरेलु तथा व्यक्तिगत उत्पादक -> home_based_producer, कृषि फर्म -> agro_farm_individual, उत्पादक सहकारी -> producer_cooperative, बजारीकरण सहकारी -> marketing_cooperative, बहुउद्देश्यीय -> multipurpose, कृषि सहकारी -> agriculture).
- Use EXACT Nepali province and district names from:\n${locationGuide}`,
        config: {
          systemInstruction:
            'You are a careful Nepal cooperative registry researcher. Use Google Search grounding to look up the requested Nepali cooperative and output strictly valid JSON with verified facts only.',
          tools: [{ googleSearch: {} }],
          thinkingConfig: { thinkingLevel: getThinkingLevelForModel(model) },
        },
      }),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(
            new GeminiAssistantError(
              'AI_TIMEOUT',
              'AI प्रतिक्रिया समय समाप्त भयो। कृपया पुनः प्रयास वा म्यानुअल प्रविष्टि गर्नुहोस्।',
              504
            )
          );
        }, 20_000);
      }),
    ]);

    const rawText = (response.text ?? '').trim();
    const rawChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
    const seenUrls = new Set<string>();
    const sources: AiCoopPrefillSource[] = [];

    if (Array.isArray(rawChunks)) {
      for (const chunk of rawChunks) {
        const uri = chunk?.web?.uri ? String(chunk.web.uri).trim() : '';
        if (!uri || seenUrls.has(uri)) continue;
        seenUrls.add(uri);
        const title = chunk?.web?.title ? String(chunk.web.title).trim() : uri;
        sources.push({ title: title || 'Web Source', url: uri });
        if (sources.length >= 5) break;
      }
    }

    return {
      parsed: rawText ? extractJsonObject(rawText) : null,
      researchNotes: rawText,
      sources,
    };
  } catch (err) {
    throw mapGeminiRuntimeError(err, model);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function prefillCooperativeRegistrationWithGemini(input: {
  hint: string;
  language: 'ne' | 'en';
}): Promise<AiCoopPrefillResult> {
  const locationGuide = Object.entries(NEPAL_PROVINCE_DISTRICTS)
    .map(([p, ds]) => `${p}: ${ds.join(', ')}`)
    .join('\n');

  let parsed: Record<string, unknown> | null = null;
  let sources: AiCoopPrefillSource[] = [];
  let webSearchSkippedNote = '';

  try {
    const grounded = await researchAndStructureCooperativeOnline(input.hint, input.language, locationGuide);
    parsed = grounded.parsed;
    sources = grounded.sources;

    if (!parsed && grounded.researchNotes) {
      const structured = await runStructuredGeminiPrompt<Record<string, unknown>>({
        systemInstruction: `Extract cooperative registration fields strictly from the provided hint and web research notes. Never fabricate registration numbers, PAN, dates, ward numbers, phones, emails, or personal names. Use exact Nepali province/district keys:\n${locationGuide}`,
        userPrompt: `Preferred UI language: ${input.language}\nUser Hint:\n${input.hint}\n\nWeb Research Notes:\n${grounded.researchNotes}`,
        responseSchema: coopPrefillSchema,
        timeoutMs: 25_000,
      });
      parsed = structured.parsed;
    }
  } catch (err) {
    const mapped = err instanceof GeminiAssistantError ? err : mapGeminiRuntimeError(err, getGeminiModel());
    if (mapped.code === 'AI_AUTH_ERROR' || mapped.code === 'AI_UNCONFIGURED' || mapped.code === 'AI_MODEL_NOT_FOUND') {
      throw mapped;
    }
    webSearchSkippedNote =
      input.language === 'en'
        ? 'Live web search is temporarily rate-limited; auto-filled bilingual names and Nepal location from your input.'
        : 'इन्टरनेट खोज सीमा अस्थायी रूपमा पूरा भएकाले तपाईंले लेख्नुभएको नाम र ठेगानाबाट नेपाली/अंग्रेजी विवरण मात्र स्वतः भरिएको छ। बाँकी दर्ता र सम्पर्क विवरण कृपया म्यानुअल रूपमा भर्नुहोस्।';

    const fallbackStructured = await runStructuredGeminiPrompt<Record<string, unknown>>({
      systemInstruction: `You structure Nepali cooperative registration details faithfully from the user's input.
RULES:
- Translate/transliterate faithfully between Nepali Devanagari and English for name_ne, name_en, requested_store_name.
- NEVER invent registration_number, registration_date_ad, registration_date_bs, pan_vat_number, ward_number, contact_email, contact_phone, or authorized_rep_name (return "" if not in input).
- Pick cooperative_type ONLY from: ${ALL_ORG_TYPE_VALUES.join(', ')}.
- Pick EXACT Nepali province and district from:\n${locationGuide}
- Clean lowercase hyphenated requested_slug (a-z, 0-9, hyphens).`,
      userPrompt: `Preferred UI language: ${input.language}\nUser Cooperative Hint:\n${input.hint}`,
      responseSchema: coopPrefillSchema,
      timeoutMs: 25_000,
    });
    parsed = fallbackStructured.parsed;
  }

  if (!parsed) {
    throw new GeminiAssistantError('AI_INVALID_OUTPUT', 'AI बाट मान्य JSON विवरण प्राप्त भएन।', 502);
  }

  const rawType = String(parsed.cooperative_type || '').trim();
  const coopType = isValidOrgType(rawType) ? rawType : 'multipurpose';

  const { province, district } = resolveProvinceAndDistrict(
    String(parsed.province || ''),
    String(parsed.district || '')
  );

  const slug = String(parsed.requested_slug || '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);

  const rawDateAd = String(parsed.registration_date_ad || '').trim();
  const registration_date_ad = /^\d{4}-\d{2}-\d{2}$/.test(rawDateAd) ? rawDateAd : '';

  const rawDateBs = String(parsed.registration_date_bs || '').trim();
  const registration_date_bs = /^\d{4}-\d{2}-\d{2}$/.test(rawDateBs) ? rawDateBs : '';

  const rawEmail = String(parsed.contact_email || '').trim().toLowerCase();
  const contact_email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail) ? rawEmail : '';

  const rawPhoneDigits = String(parsed.contact_phone || '').replace(/[^0-9]/g, '');
  let contact_phone = '';
  if (rawPhoneDigits.length === 13 && rawPhoneDigits.startsWith('977')) {
    contact_phone = rawPhoneDigits.slice(3);
  } else if (rawPhoneDigits.length >= 9 && rawPhoneDigits.length <= 10) {
    contact_phone = rawPhoneDigits;
  }

  const rawWard = String(parsed.ward_number || '').replace(/[^0-9]/g, '').slice(0, 3);

  return {
    name_ne: String(parsed.name_ne || '').trim(),
    name_en: String(parsed.name_en || '').trim(),
    registration_number: String(parsed.registration_number || '').trim(),
    registration_authority: String(parsed.registration_authority || '').trim(),
    registration_date_ad,
    registration_date_bs,
    cooperative_type: coopType,
    pan_vat_number: String(parsed.pan_vat_number || '').replace(/[^0-9A-Za-z-]/g, '').trim(),
    province,
    district,
    municipality: String(parsed.municipality || '').trim(),
    ward_number: rawWard,
    tole_address: String(parsed.tole_address || '').trim(),
    contact_email,
    contact_phone,
    authorized_rep_name: String(parsed.authorized_rep_name || '').trim(),
    authorized_rep_designation: String(parsed.authorized_rep_designation || '').trim() || 'अध्यक्ष',
    requested_store_name: String(parsed.requested_store_name || '').trim(),
    requested_slug: slug,
    research_summary: webSearchSkippedNote || String(parsed.research_summary || '').trim(),
    sources,
  };
}

export interface AiStorePrefillResult {
  store_name_ne: string;
  store_name_en: string;
  tagline_ne: string;
  tagline_en: string;
  intro_ne: string;
  intro_en: string;
  mission_ne: string;
  mission_en: string;
  vision_ne: string;
  vision_en: string;
  notice_ne: string;
  notice_en: string;
  footer_text_ne: string;
  footer_text_en: string;
}

const storePrefillSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    store_name_ne: { type: Type.STRING },
    store_name_en: { type: Type.STRING },
    tagline_ne: { type: Type.STRING },
    tagline_en: { type: Type.STRING },
    intro_ne: { type: Type.STRING },
    intro_en: { type: Type.STRING },
    mission_ne: { type: Type.STRING },
    mission_en: { type: Type.STRING },
    vision_ne: { type: Type.STRING },
    vision_en: { type: Type.STRING },
    notice_ne: { type: Type.STRING },
    notice_en: { type: Type.STRING },
    footer_text_ne: { type: Type.STRING },
    footer_text_en: { type: Type.STRING },
  },
  required: [
    'store_name_ne',
    'store_name_en',
    'tagline_ne',
    'tagline_en',
    'intro_ne',
    'intro_en',
    'mission_ne',
    'mission_en',
    'vision_ne',
    'vision_en',
    'notice_ne',
    'notice_en',
    'footer_text_ne',
    'footer_text_en',
  ],
};

export async function prefillStoreBuilderWithGemini(input: {
  coopNameNe: string;
  coopNameEn: string;
  district: string;
  cooperativeType: string;
  hint?: string;
  language: 'ne' | 'en';
}): Promise<AiStorePrefillResult> {
  const systemInstruction = `You write warm, trustworthy, bilingual Nepali & English storefront copy for a registered cooperative, producer, farmer, or enterprise organization on Sahakari Bazar Nepal (सहकारी बजार नेपाल).
Keep taglines under 12 words, intro/mission/vision concise (1-2 sentences each), notice clear and helpful (e.g. ordering & dispatch timing guidance without inventing fake phone numbers or guarantees), and never fabricate certifications or statistics.`;

  const userPrompt = [
    `Cooperative Name (Nepali): ${input.coopNameNe}`,
    `Cooperative Name (English): ${input.coopNameEn}`,
    `District: ${input.district}`,
    `Cooperative Type: ${input.cooperativeType}`,
    `Primary UI Language: ${input.language}`,
    input.hint ? `Cooperative Focus / Hint: ${input.hint}` : null,
  ]
    .filter(Boolean)
    .join('\n');

  const { parsed } = await runStructuredGeminiPrompt<Record<string, unknown>>({
    systemInstruction,
    userPrompt,
    responseSchema: storePrefillSchema,
    timeoutMs: 25_000,
  });

  return {
    store_name_ne: String(parsed.store_name_ne || '').trim(),
    store_name_en: String(parsed.store_name_en || '').trim(),
    tagline_ne: String(parsed.tagline_ne || '').trim(),
    tagline_en: String(parsed.tagline_en || '').trim(),
    intro_ne: String(parsed.intro_ne || '').trim(),
    intro_en: String(parsed.intro_en || '').trim(),
    mission_ne: String(parsed.mission_ne || '').trim(),
    mission_en: String(parsed.mission_en || '').trim(),
    vision_ne: String(parsed.vision_ne || '').trim(),
    vision_en: String(parsed.vision_en || '').trim(),
    notice_ne: String(parsed.notice_ne || '').trim(),
    notice_en: String(parsed.notice_en || '').trim(),
    footer_text_ne: String(parsed.footer_text_ne || '').trim(),
    footer_text_en: String(parsed.footer_text_en || '').trim(),
  };
}

export interface AiDashboardDraftResult {
  code?: string;
  title_ne?: string;
  title_en?: string;
  discount_type?: 'percentage' | 'flat';
  discount_value?: string;
  min_order_npr?: string;
  delivery_instructions_ne?: string;
  bank_payment_instructions_ne?: string;
  subject?: string;
  message?: string;
}

const dashboardDraftSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    code: { type: Type.STRING, description: 'Uppercase promo coupon code (e.g. TEEJ10) when kind=promotion.' },
    title_ne: { type: Type.STRING, description: 'Nepali promo campaign title when kind=promotion.' },
    title_en: { type: Type.STRING, description: 'English promo campaign title when kind=promotion.' },
    discount_type: { type: Type.STRING, description: 'percentage or flat when kind=promotion.' },
    discount_value: { type: Type.STRING, description: 'Numeric string e.g. 10 or 150 when kind=promotion.' },
    min_order_npr: { type: Type.STRING, description: 'Numeric string e.g. 500 when kind=promotion.' },
    delivery_instructions_ne: { type: Type.STRING, description: 'Clear Nepali delivery & dispatch instructions when kind=delivery.' },
    bank_payment_instructions_ne: { type: Type.STRING, description: 'Safe template reminder for bank/QR reference upload when kind=delivery (no invented account numbers).' },
    subject: { type: Type.STRING, description: 'Support ticket subject when kind=support.' },
    message: { type: Type.STRING, description: 'Clear support ticket message when kind=support.' },
  },
};

export async function prefillDashboardDraftWithGemini(input: {
  kind: 'promotion' | 'delivery' | 'support';
  hint?: string;
  coopName: string;
  district: string;
  language: 'ne' | 'en';
}): Promise<AiDashboardDraftResult> {
  const systemInstruction = `You generate concise, practical seller drafts for organizations on Sahakari Bazar Nepal.
- Never invent real bank account numbers, phone numbers, or fake order IDs (use clear placeholders like "[खाता नम्बर राख्नुहोस्]" if needed).
- Tailor strictly to kind="${input.kind}".`;

  const userPrompt = [
    `Draft Kind: ${input.kind}`,
    `Cooperative: ${input.coopName} (${input.district})`,
    `Language Preference: ${input.language}`,
    input.hint ? `Seller Hint: ${input.hint}` : 'No custom hint given; create a helpful standard cooperative template.',
  ].join('\n');

  const { parsed } = await runStructuredGeminiPrompt<Record<string, unknown>>({
    systemInstruction,
    userPrompt,
    responseSchema: dashboardDraftSchema,
    timeoutMs: 25_000,
  });

  return {
    code: parsed.code ? String(parsed.code).trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 16) : undefined,
    title_ne: parsed.title_ne ? String(parsed.title_ne).trim() : undefined,
    title_en: parsed.title_en ? String(parsed.title_en).trim() : undefined,
    discount_type: parsed.discount_type === 'flat' ? 'flat' : 'percentage',
    discount_value: parsed.discount_value ? String(parsed.discount_value).replace(/[^0-9.]/g, '') : undefined,
    min_order_npr: parsed.min_order_npr ? String(parsed.min_order_npr).replace(/[^0-9.]/g, '') : undefined,
    delivery_instructions_ne: parsed.delivery_instructions_ne ? String(parsed.delivery_instructions_ne).trim() : undefined,
    bank_payment_instructions_ne: parsed.bank_payment_instructions_ne ? String(parsed.bank_payment_instructions_ne).trim() : undefined,
    subject: parsed.subject ? String(parsed.subject).trim() : undefined,
    message: parsed.message ? String(parsed.message).trim() : undefined,
  };
}

export function parseSafeBase64ImageDataUrl(dataUrl: string): { mimeType: string; data: string } {
  const trimmed = String(dataUrl || '').trim();
  const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/i.exec(trimmed);
  if (!match) {
    throw new GeminiAssistantError(
      'AI_INVALID_OUTPUT',
      'अमान्य छवि ढाँचा। कृपया PNG, JPG वा WebP फोटो अपलोड गर्नुहोस्।',
      400
    );
  }
  const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const base64Data = match[2];
  const estimatedBytes = Math.floor((base64Data.length * 3) / 4);
  if (estimatedBytes > 4 * 1024 * 1024) {
    throw new GeminiAssistantError(
      'AI_INVALID_OUTPUT',
      'फोटो ४ MB भन्दा सानो हुनुपर्छ।',
      400
    );
  }
  return { mimeType, data: base64Data };
}

// 1. Multimodal Vision: Product Photo -> Structured Listing Draft
export async function extractProductFromImageWithGemini(input: {
  imageDataUrl: string;
  language: 'ne' | 'en';
  cooperativeName?: string;
  cooperativeDistrict?: string;
  hint?: string;
  globalCategories: GlobalCategoryChoice[];
}): Promise<{ data: AiGeneratedProductData; model: string }> {
  const inlineImage = parseSafeBase64ImageDataUrl(input.imageDataUrl);
  const primaryLangLabel =
    input.language === 'en'
      ? 'English primary (still populate *_ne fields accurately in Nepali Devanagari)'
      : 'Nepali Devanagari primary (still populate *_en fields accurately in English)';

  const categoryListText = input.globalCategories
    .map((c) => `- ${c.slug} (${c.name_ne} / ${c.name_en})`)
    .join('\n');

  const systemInstruction = `You inspect a producer, farmer, or cooperative product photo for Sahakari Bazar Nepal and draft an accurate product listing.
STRICT VISION ACCURACY RULES:
1. Read visible label text (product name, net weight/volume, ingredients, district/producer) ONLY if clearly printed on the label in the image.
2. NEVER invent certifications (Organic/अर्गानिक, ISO, DFTQC), dates, weights, or ingredients that are NOT visible in the photo or hint.
3. Put everything the seller must double-check (price, stock quantity, net weight if unclear, batch/expiry dates) in "needs_confirmation".
4. Choose exact slug from globalCategories or "" if none fit.
5. Output primary copy in ${primaryLangLabel}.`;

  const userPrompt = [
    'Analyze this product image and extract/draft a cooperative product listing.',
    input.cooperativeName ? `Cooperative: ${input.cooperativeName}` : null,
    input.cooperativeDistrict ? `District: ${input.cooperativeDistrict}` : null,
    input.hint ? `Seller Note: ${input.hint}` : null,
    `\nAvailable Global Categories:\n${categoryListText}`,
  ]
    .filter(Boolean)
    .join('\n');

  const { parsed, model } = await runStructuredGeminiPrompt<Record<string, unknown>>({
    systemInstruction,
    userPrompt,
    responseSchema: productResponseSchema,
    inlineImage,
    timeoutMs: 35_000,
  });

  return {
    data: normalizeAiPayload(parsed, input.globalCategories),
    model,
  };
}

// 2. Multimodal Vision: Registration Certificate / PAN Document OCR
export interface AiDocumentOcrResult {
  name_ne: string;
  name_en: string;
  registration_number: string;
  registration_authority: string;
  registration_date_ad: string;
  registration_date_bs: string;
  pan_vat_number: string;
  province: string;
  district: string;
  municipality: string;
  ward_number: string;
  tole_address: string;
  authorized_rep_name: string;
  authorized_rep_designation: string;
  extracted_notes: string;
}

const documentOcrSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    name_ne: { type: Type.STRING },
    name_en: { type: Type.STRING },
    registration_number: { type: Type.STRING },
    registration_authority: { type: Type.STRING },
    registration_date_ad: { type: Type.STRING },
    registration_date_bs: { type: Type.STRING },
    pan_vat_number: { type: Type.STRING },
    province: { type: Type.STRING },
    district: { type: Type.STRING },
    municipality: { type: Type.STRING },
    ward_number: { type: Type.STRING },
    tole_address: { type: Type.STRING },
    authorized_rep_name: { type: Type.STRING },
    authorized_rep_designation: { type: Type.STRING },
    extracted_notes: { type: Type.STRING },
  },
  required: [
    'name_ne',
    'name_en',
    'registration_number',
    'registration_authority',
    'registration_date_ad',
    'registration_date_bs',
    'pan_vat_number',
    'province',
    'district',
    'municipality',
    'ward_number',
    'tole_address',
    'authorized_rep_name',
    'authorized_rep_designation',
    'extracted_notes',
  ],
};

export async function extractCooperativeDocumentOcrWithGemini(input: {
  imageDataUrl: string;
  language: 'ne' | 'en';
}): Promise<AiDocumentOcrResult> {
  const inlineImage = parseSafeBase64ImageDataUrl(input.imageDataUrl);
  const locationGuide = Object.entries(NEPAL_PROVINCE_DISTRICTS)
    .map(([p, ds]) => `${p}: ${ds.join(', ')}`)
    .join('\n');

  const systemInstruction = `You perform strict OCR extraction from a Nepali Cooperative Registration Certificate or PAN/VAT document image.
STRICT RULES:
1. Extract ONLY fields visibly printed/stamped in the image. Use empty string "" for any unreadable or absent field. NEVER guess or invent registration numbers, PANs, dates, wards, or names.
2. Convert Nepali digits in registration_date_bs / registration_date_ad / ward_number to ASCII digits (e.g. "2078-05-12", ward "5"). Leave date empty "" if format is uncertain.
3. Match province and district to exact Nepali keys below when clearly identifiable from the certificate:\n${locationGuide}
4. Write a concise 1-sentence "extracted_notes" in ${input.language === 'en' ? 'English' : 'Nepali'} summarizing what was read from the document.`;

  const { parsed } = await runStructuredGeminiPrompt<Record<string, unknown>>({
    systemInstruction,
    userPrompt: 'Read all clearly printed fields from this cooperative registration or PAN certificate image.',
    responseSchema: documentOcrSchema,
    inlineImage,
    timeoutMs: 30_000,
  });

  const { province, district } = resolveProvinceAndDistrict(
    String(parsed.province || ''),
    String(parsed.district || '')
  );
  const rawDateAd = String(parsed.registration_date_ad || '').trim();
  const rawDateBs = String(parsed.registration_date_bs || '').trim();

  return {
    name_ne: String(parsed.name_ne || '').trim(),
    name_en: String(parsed.name_en || '').trim(),
    registration_number: String(parsed.registration_number || '').trim(),
    registration_authority: String(parsed.registration_authority || '').trim(),
    registration_date_ad: /^\d{4}-\d{2}-\d{2}$/.test(rawDateAd) ? rawDateAd : '',
    registration_date_bs: /^\d{4}-\d{2}-\d{2}$/.test(rawDateBs) ? rawDateBs : '',
    pan_vat_number: String(parsed.pan_vat_number || '').replace(/[^0-9A-Za-z-]/g, '').trim(),
    province,
    district,
    municipality: String(parsed.municipality || '').trim(),
    ward_number: String(parsed.ward_number || '').replace(/[^0-9]/g, '').slice(0, 3),
    tole_address: String(parsed.tole_address || '').trim(),
    authorized_rep_name: String(parsed.authorized_rep_name || '').trim(),
    authorized_rep_designation: String(parsed.authorized_rep_designation || '').trim(),
    extracted_notes: String(parsed.extracted_notes || '').trim(),
  };
}

// 3. Cooperative AI Copilot Planner (Strict Preview-Before-Apply, Multi-Tenant Safe)
export type CopilotActionType =
  | 'update_product_price'
  | 'bulk_discount'
  | 'clear_bulk_discount'
  | 'adjust_stock'
  | 'set_low_stock_threshold'
  | 'update_product_status'
  | 'update_order_status'
  | 'verify_order_payment'
  | 'create_promotion'
  | 'update_delivery_config'
  | 'update_store_notice';

export interface CopilotPlannedActionRaw {
  actionType: CopilotActionType;
  summary: string;
  productId?: string;
  categoryId?: string;
  orderId?: string;
  newPriceNpr?: number;
  newDiscountPriceNpr?: number | null;
  discountPercent?: number;
  stockDelta?: number;
  stockNote?: string;
  lowStockThreshold?: number;
  productStatus?: 'published' | 'draft' | 'archived';
  availabilityStatus?: 'in_stock' | 'out_of_stock' | 'preorder' | 'discontinued';
  isFeatured?: boolean;
  orderStatus?: string;
  orderNote?: string;
  promoCode?: string;
  promoTitleNe?: string;
  promoTitleEn?: string;
  promoDiscountType?: 'percentage' | 'flat';
  promoDiscountValue?: number;
  promoMinOrderNpr?: number;
  defaultFeeNpr?: number;
  freeDeliveryThresholdNpr?: number;
  minimumOrderNpr?: number;
  deliveryInstructionsNe?: string;
  noticeNe?: string;
  noticeEn?: string;
}

const copilotPlanSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    reply: {
      type: Type.STRING,
      description: 'Helpful natural response in requested UI language explaining answer or proposed changes.',
    },
    proposedActions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          actionType: {
            type: Type.STRING,
            description:
              'One of: update_product_price, bulk_discount, clear_bulk_discount, adjust_stock, set_low_stock_threshold, update_product_status, update_order_status, verify_order_payment, create_promotion, update_delivery_config, update_store_notice',
          },
          summary: { type: Type.STRING, description: 'Clear 1-line summary in UI language for confirmation card.' },
          productId: { type: Type.STRING },
          categoryId: { type: Type.STRING },
          orderId: { type: Type.STRING },
          newPriceNpr: { type: Type.NUMBER },
          newDiscountPriceNpr: { type: Type.NUMBER, nullable: true },
          discountPercent: { type: Type.NUMBER },
          stockDelta: { type: Type.INTEGER },
          stockNote: { type: Type.STRING },
          lowStockThreshold: { type: Type.INTEGER },
          productStatus: { type: Type.STRING },
          availabilityStatus: { type: Type.STRING },
          isFeatured: { type: Type.BOOLEAN },
          orderStatus: { type: Type.STRING },
          orderNote: { type: Type.STRING },
          promoCode: { type: Type.STRING },
          promoTitleNe: { type: Type.STRING },
          promoTitleEn: { type: Type.STRING },
          promoDiscountType: { type: Type.STRING },
          promoDiscountValue: { type: Type.NUMBER },
          promoMinOrderNpr: { type: Type.NUMBER },
          defaultFeeNpr: { type: Type.NUMBER },
          freeDeliveryThresholdNpr: { type: Type.NUMBER },
          minimumOrderNpr: { type: Type.NUMBER },
          deliveryInstructionsNe: { type: Type.STRING },
          noticeNe: { type: Type.STRING },
          noticeEn: { type: Type.STRING },
        },
        required: ['actionType', 'summary'],
      },
    },
  },
  required: ['reply', 'proposedActions'],
};

export async function planCoopCopilotWithGemini(input: {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
  language: 'ne' | 'en';
  coopSnapshot: Record<string, unknown>;
}): Promise<{ reply: string; proposedActions: CopilotPlannedActionRaw[]; model: string }> {
  const systemInstruction = `You are the Store Operations Copilot for Sahakari Bazar Nepal (सहकारी बजार नेपाल).
You understand Devanagari Nepali, Romanized Nepali (e.g. "sabai ma 10% chhut deu", "bhau 450 gara", "stock 20 thapa", "aaja ko bikri kati bhayo"), and English.

RULES:
1. Answer read-only questions (sales totals, pending orders, low stock items, active coupons, prices) directly in "reply" using ONLY numbers and items present in the cooperative snapshot below, and return proposedActions: [].
2. For ANY store mutation request (price/discount/stock/product status/order status/payment verify/promo creation/delivery settings/store notice), DO NOT claim it is already saved — propose structured actions in "proposedActions" so the store owner can review & click "Confirm & Apply".
3. Use ONLY exact UUIDs ("productId", "categoryId", "orderId") found in the cooperative snapshot. Never invent IDs or prices.
4. Allowed orderStatus: pending, confirmed, processing, ready_for_dispatch, shipped, delivered, cancelled, returned, refunded. Note: changing order status notifies customer via SMS.
5. Allowed productStatus: published, draft, archived. Allowed availabilityStatus: in_stock, out_of_stock, preorder, discontinued.
6. For "bulk_discount", set "discountPercent" (1..80) and optional "categoryId" (omit or "" for all active products).
7. Always respond in ${input.language === 'en' ? 'English' : 'clear, polite Nepali Devanagari'}. Keep replies concise (2-5 sentences or bullet points).`;

  const historyText = input.history
    .slice(-6)
    .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.text}`)
    .join('\n');

  const userPrompt = [
    `COOPERATIVE LIVE SNAPSHOT (JSON):\n${JSON.stringify(input.coopSnapshot)}`,
    historyText ? `\nRECENT CHAT HISTORY:\n${historyText}` : null,
    `\nCURRENT SELLER MESSAGE:\n${input.message}`,
  ]
    .filter(Boolean)
    .join('\n');

  const model = getFastGeminiModel();
  const { parsed } = await runStructuredGeminiPrompt<{
    reply: string;
    proposedActions: CopilotPlannedActionRaw[];
  }>({
    systemInstruction,
    userPrompt,
    responseSchema: copilotPlanSchema,
    modelOverride: model,
    timeoutMs: 25_000,
  });

  return {
    reply: String(parsed.reply || '').trim(),
    proposedActions: Array.isArray(parsed.proposedActions) ? parsed.proposedActions.slice(0, 20) : [],
    model,
  };
}

// 4. Smart Public Search Intent Parser (Romanized Nepali + Conversational -> Keywords/Price/Category)
export interface SmartSearchIntent {
  keywords: string[];
  maxPriceNpr: number | null;
  categorySlug: string | null;
  districtHint: string | null;
  discountedOnly: boolean;
  interpretation: string;
}

const smartSearchSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    keywords: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '2 to 6 bilingual Nepali Devanagari + English root search keywords.',
    },
    maxPriceNpr: { type: Type.NUMBER, nullable: true },
    categorySlug: { type: Type.STRING, nullable: true },
    districtHint: { type: Type.STRING, nullable: true },
    discountedOnly: { type: Type.BOOLEAN },
    interpretation: { type: Type.STRING },
  },
  required: ['keywords', 'discountedOnly', 'interpretation'],
};

export async function parseSmartSearchIntentWithGemini(input: {
  query: string;
  language: 'ne' | 'en';
  categories: Array<{ slug: string; name_ne: string; name_en: string }>;
}): Promise<SmartSearchIntent> {
  const catText = input.categories.map((c) => `${c.slug} (${c.name_ne} / ${c.name_en})`).join(', ');
  const systemInstruction = `You convert Nepali, Romanized Nepali, or English marketplace search queries into structured filters for Sahakari Bazar Nepal.
Examples:
- "jumla ko marsi" -> keywords: ["मार्सी", "marsi", "चामल", "rice", "जुम्ला", "jumla"], districtHint: "जुम्ला"
- "500 bhanda sasto mah" -> keywords: ["मह", "honey", "maha"], maxPriceNpr: 500
- "discount bhako ghee" -> keywords: ["घिउ", "ghee"], discountedOnly: true
Use categorySlug ONLY from: [${catText}] or null.`;

  const { parsed } = await runStructuredGeminiPrompt<Record<string, unknown>>({
    systemInstruction,
    userPrompt: `UI Language: ${input.language}\nBuyer Query: "${input.query}"`,
    responseSchema: smartSearchSchema,
    modelOverride: getFastGeminiModel(),
    timeoutMs: 8_000,
  });

  const validSlugs = new Set(input.categories.map((c) => c.slug));
  const rawSlug = parsed.categorySlug ? String(parsed.categorySlug).trim() : '';

  return {
    keywords: sanitizeStringArray(parsed.keywords, 6),
    maxPriceNpr:
      parsed.maxPriceNpr !== null && parsed.maxPriceNpr !== undefined && Number(parsed.maxPriceNpr) > 0
        ? Number(parsed.maxPriceNpr)
        : null,
    categorySlug: validSlugs.has(rawSlug) ? rawSlug : null,
    districtHint: parsed.districtHint ? String(parsed.districtHint).trim() : null,
    discountedOnly: Boolean(parsed.discountedOnly),
    interpretation: String(parsed.interpretation || '').trim(),
  };
}

// 5. Buyer Product Q&A Grounded in Real DB Fields
const productQaSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    answer: { type: Type.STRING },
  },
  required: ['answer'],
};

export async function answerProductQuestionWithGemini(input: {
  question: string;
  language: 'ne' | 'en';
  productFacts: Record<string, unknown>;
}): Promise<{ answer: string; model: string }> {
  const systemInstruction = `You answer buyer questions about a specific product or service on Sahakari Bazar Nepal.
STRICT GROUNDING RULES:
1. Answer ONLY using facts explicitly provided in PRODUCT_FACTS JSON (name, price, unit, stock, district, cooperative, descriptions, ingredients/materials, usage, storage, recipes, delivery fees/areas).
2. If the buyer asks about something NOT in PRODUCT_FACTS (e.g., medical cure claims, unverified lab certifications, exact expiry date when absent), politely state that that detail is not listed and suggest contacting the cooperative directly.
3. Respond concisely in 2-4 helpful sentences in ${input.language === 'en' ? 'English' : 'natural Nepali Devanagari'}.`;

  const model = getFastGeminiModel();
  const { parsed } = await runStructuredGeminiPrompt<{ answer: string }>({
    systemInstruction,
    userPrompt: `PRODUCT_FACTS:\n${JSON.stringify(input.productFacts)}\n\nBUYER QUESTION:\n${input.question}`,
    responseSchema: productQaSchema,
    modelOverride: model,
    timeoutMs: 15_000,
  });

  return { answer: String(parsed.answer || '').trim(), model };
}

// 6. Cooperative Business Advisor Insights (Overview Tab)
export interface CoopBusinessInsights {
  headline: string;
  summary: string;
  actionItems: string[];
}

const coopInsightsSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    headline: { type: Type.STRING },
    summary: { type: Type.STRING },
    actionItems: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: ['headline', 'summary', 'actionItems'],
};

export async function generateCoopBusinessInsightsWithGemini(input: {
  language: 'ne' | 'en';
  metricsSnapshot: Record<string, unknown>;
}): Promise<{ insights: CoopBusinessInsights; model: string }> {
  const systemInstruction = `You are a practical marketplace e-commerce and B2B advisor for Sahakari Bazar Nepal.
Analyze the store's real metrics, 14-day sales trend, low-stock items, and pending orders to give 1 short headline, a 2-sentence performance summary, and 3 concrete action items (e.g. restocking top low-stock SKUs, processing pending orders, or launching a targeted promo).
Respond strictly in ${input.language === 'en' ? 'English' : 'Nepali Devanagari'} using ONLY the provided numbers.`;

  const model = getFastGeminiModel();
  const { parsed } = await runStructuredGeminiPrompt<CoopBusinessInsights>({
    systemInstruction,
    userPrompt: `STORE METRICS SNAPSHOT:\n${JSON.stringify(input.metricsSnapshot)}`,
    responseSchema: coopInsightsSchema,
    modelOverride: model,
    timeoutMs: 18_000,
  });

  return {
    insights: {
      headline: String(parsed.headline || '').trim(),
      summary: String(parsed.summary || '').trim(),
      actionItems: sanitizeStringArray(parsed.actionItems, 4),
    },
    model,
  };
}

// 7. Super Admin Cooperative Registration Pre-Check Summary
export interface AdminCoopAiReview {
  riskLevel: 'low' | 'medium' | 'high';
  summary: string;
  checks: string[];
  missingOrAttention: string[];
}

const adminReviewSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    riskLevel: { type: Type.STRING, description: 'low, medium, or high' },
    summary: { type: Type.STRING },
    checks: { type: Type.ARRAY, items: { type: Type.STRING } },
    missingOrAttention: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: ['riskLevel', 'summary', 'checks', 'missingOrAttention'],
};

export async function reviewCooperativeApplicationWithGemini(input: {
  language: 'ne' | 'en';
  applicationData: Record<string, unknown>;
}): Promise<{ review: AdminCoopAiReview; model: string }> {
  const systemInstruction = `You assist the Super Admin of Sahakari Bazar Nepal by reviewing an organization registration record for completeness and consistency.
Check: bilingual name alignment, Nepal province/district/municipality consistency, registration number/authority/date presence, PAN format, OTP verification status, and uploaded document presence.
Never invent external facts. Output concise bullets in ${input.language === 'en' ? 'English' : 'Nepali Devanagari'}.`;

  const model = getFastGeminiModel();
  const { parsed } = await runStructuredGeminiPrompt<AdminCoopAiReview>({
    systemInstruction,
    userPrompt: `COOPERATIVE APPLICATION:\n${JSON.stringify(input.applicationData)}`,
    responseSchema: adminReviewSchema,
    modelOverride: model,
    timeoutMs: 18_000,
  });

  const risk = parsed.riskLevel === 'high' ? 'high' : parsed.riskLevel === 'medium' ? 'medium' : 'low';
  return {
    review: {
      riskLevel: risk,
      summary: String(parsed.summary || '').trim(),
      checks: sanitizeStringArray(parsed.checks, 5),
      missingOrAttention: sanitizeStringArray(parsed.missingOrAttention, 5),
    },
    model,
  };
}

// 8. Super Admin Ready-to-Send Nepali Outreach Email + WhatsApp Draft Generator
export interface OutreachDraftResult {
  subject: string;
  emailBody: string;
  whatsappMessage: string;
  model: string;
}

const outreachDraftSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    subject: { type: Type.STRING, description: 'Concise, polite email subject in Nepali Devanagari (or English if requested).' },
    emailBody: { type: Type.STRING, description: 'Ready-to-send formal outreach email body in polite Nepali Devanagari.' },
    whatsappMessage: { type: Type.STRING, description: 'Short friendly WhatsApp outreach message under 450 characters.' },
  },
  required: ['subject', 'emailBody', 'whatsappMessage'],
};

export async function generateNepaliOutreachEmailWithGemini(input: {
  topic: string;
  purpose: string;
  recipientSummary: string;
  language?: 'ne' | 'en';
}): Promise<OutreachDraftResult> {
  const lang = input.language === 'en' ? 'en' : 'ne';
  const systemInstruction = `You draft official outreach messages for the Super Admin of "सहकारी बजार नेपाल (Sahakari Bazar Nepal)" in Nepal.
RULES:
1. Write respectful, practical, action-oriented communication strictly in ${lang === 'en' ? 'clear English' : 'natural formal Nepali Devanagari'}.
2. Tailor tone to Nepali cooperatives, farmers' groups, women producer groups, cottage industries, and agro farms.
3. Keep placeholders minimal (e.g., [संस्थाको नाम]) only if multiple organizations are targeted; if a single organization name is provided in RECIPIENT_CONTEXT, address them directly.
4. Provide a ready-to-send email subject, complete email body with proper Nepali salutation and sign-off, and a crisp WhatsApp companion message.`;

  const model = getFastGeminiModel();
  const { parsed } = await runStructuredGeminiPrompt<{
    subject: string;
    emailBody: string;
    whatsappMessage: string;
  }>({
    systemInstruction,
    userPrompt: `PURPOSE: ${input.purpose}\nTOPIC/INSTRUCTIONS: ${input.topic}\nRECIPIENT_CONTEXT: ${input.recipientSummary}`,
    responseSchema: outreachDraftSchema,
    modelOverride: model,
    timeoutMs: 18_000,
  });

  return {
    subject: String(parsed.subject || '').trim(),
    emailBody: String(parsed.emailBody || '').trim(),
    whatsappMessage: String(parsed.whatsappMessage || '').trim(),
    model,
  };
}

// 8b. Super Admin Daily Ops / SMS / SEO Digest (Fast Model)
export interface AdminOpsDigestResult {
  summary: string;
  priorities: string[];
  smsNote: string;
  seoNote: string;
  model: string;
}

const adminOpsDigestSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    summary: { type: Type.STRING, description: 'Concise 2-sentence operational overview based strictly on provided metrics.' },
    priorities: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '3 to 5 crisp, actionable next steps grounded in the provided counts.',
    },
    smsNote: { type: Type.STRING, description: '1-2 sentence assessment of SMS delivery/review holds and token hygiene.' },
    seoNote: { type: Type.STRING, description: '1-2 sentence assessment of real SEO gaps found in the audit.' },
  },
  required: ['summary', 'priorities', 'smsNote', 'seoNote'],
};

export async function generateAdminOpsDigestWithGemini(input: {
  metricsSummary: string;
  language?: 'ne' | 'en';
}): Promise<AdminOpsDigestResult> {
  const lang = input.language === 'en' ? 'en' : 'ne';
  const systemInstruction = `You are the internal operations briefing assistant for the Super Admin of "सहकारी बजार नेपाल (Sahakari Bazar Nepal)".
STRICT RULES:
1. Respond strictly in ${lang === 'en' ? 'clear, concise English' : 'clear, natural Nepali Devanagari'}.
2. Use ONLY the verified numbers provided in METRICS. Never invent revenue, rankings, users, or claims.
3. Highlight urgent approvals, failed/HELD_FOR_REVIEW SMS counts, and real SEO metadata gaps clearly.`;

  const model = getFastGeminiModel();
  const { parsed } = await runStructuredGeminiPrompt<{
    summary: string;
    priorities: string[];
    smsNote: string;
    seoNote: string;
  }>({
    systemInstruction,
    userPrompt: `METRICS:\n${input.metricsSummary}`,
    responseSchema: adminOpsDigestSchema,
    modelOverride: model,
    timeoutMs: 18_000,
  });

  return {
    summary: String(parsed.summary || '').trim(),
    priorities: Array.isArray(parsed.priorities)
      ? parsed.priorities.map((p) => String(p || '').trim()).filter(Boolean).slice(0, 5)
      : [],
    smsNote: String(parsed.smsNote || '').trim(),
    seoNote: String(parsed.seoNote || '').trim(),
    model,
  };
}

// 9. Fast Bilingual Organization Name Translation / Transliteration (Onboarding Step 1)
export interface BilingualOrgNameResult {
  name_ne: string;
  name_en: string;
  requested_store_name: string;
  suggested_slug: string;
  sourceScript: 'devanagari' | 'latin' | 'mixed';
  aiTranslated: boolean;
}

const DEVANAGARI_CHAR_MAP: Record<string, string> = {
  अ: 'a', आ: 'aa', इ: 'i', ई: 'ee', उ: 'u', ऊ: 'oo', ऋ: 'ri', ए: 'e', ऐ: 'ai', ओ: 'o', औ: 'au',
  क: 'k', ख: 'kh', ग: 'g', घ: 'gh', ङ: 'ng',
  च: 'ch', छ: 'chh', ज: 'j', झ: 'jh', ञ: 'yn',
  ट: 't', ठ: 'th', ड: 'd', ढ: 'dh', ण: 'n',
  त: 't', थ: 'th', द: 'd', ध: 'dh', न: 'n',
  प: 'p', फ: 'ph', ब: 'b', भ: 'bh', म: 'm',
  य: 'y', र: 'r', ल: 'l', व: 'w', श: 'sh', ष: 'sh', स: 's', ह: 'h',
  क्ष: 'ksh', त्र: 'tr', ज्ञ: 'gy',
  'ा': 'a', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo', 'ृ': 'ri',
  'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ं': 'n', 'ँ': 'n', 'ः': 'h', '्': '',
  '०': '0', '१': '1', '२': '2', '३': '3', '४': '4', '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
};

const DEVANAGARI_CONSONANTS = new Set([
  'क','ख','ग','घ','ङ','च','छ','ज','झ','ञ','ट','ठ','ड','ढ','ण','त','थ','द','ध','न',
  'प','फ','ब','भ','म','य','र','ल','व','श','ष','स','ह',
]);
const DEVANAGARI_MATRAS = new Set(['ा','ि','ी','ु','ू','ृ','े','ै','ो','ौ','्']);

export function transliterateDevanagariToLatin(input: string): string {
  const chars = Array.from(input.trim());
  let out = '';
  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i];
    const next = chars[i + 1] || '';
    const mapped = DEVANAGARI_CHAR_MAP[ch];
    if (mapped !== undefined) {
      out += mapped;
      if (DEVANAGARI_CONSONANTS.has(ch) && !DEVANAGARI_MATRAS.has(next) && next !== '' && next !== ' ') {
        out += 'a';
      }
    } else {
      out += ch;
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

function detectScriptKind(text: string): 'devanagari' | 'latin' | 'mixed' {
  const devCount = (text.match(/[\u0900-\u097F]/g) || []).length;
  const latCount = (text.match(/[A-Za-z]/g) || []).length;
  if (devCount > 0 && latCount === 0) return 'devanagari';
  if (latCount > 0 && devCount === 0) return 'latin';
  return devCount >= latCount ? 'devanagari' : 'mixed';
}

function buildSafeSlug(input: string, fallbackPrefix = 'org'): string {
  const cleaned = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 44);
  return cleaned || `${fallbackPrefix}-${Date.now().toString(36).slice(-4)}`;
}

export function buildFallbackBilingualOrgName(rawName: string): BilingualOrgNameResult {
  const clean = String(rawName || '').trim();
  const sourceScript = detectScriptKind(clean);
  if (sourceScript === 'devanagari') {
    const romanized = transliterateDevanagariToLatin(clean)
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
    const nameEn = romanized || clean;
    return {
      name_ne: clean,
      name_en: nameEn,
      requested_store_name: clean,
      suggested_slug: buildSafeSlug(nameEn),
      sourceScript,
      aiTranslated: false,
    };
  }
  return {
    name_ne: clean,
    name_en: clean,
    requested_store_name: clean,
    suggested_slug: buildSafeSlug(clean),
    sourceScript,
    aiTranslated: false,
  };
}

const bilingualNameSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    name_ne: { type: Type.STRING, description: 'Natural Nepali Devanagari name of the organization/cooperative/group.' },
    name_en: { type: Type.STRING, description: 'Clear English name of the organization/cooperative/group.' },
    requested_store_name: { type: Type.STRING, description: 'Clean storefront display name matching the user input script.' },
    suggested_slug: { type: Type.STRING, description: 'Lowercase hyphenated URL slug using only a-z, 0-9, and hyphens.' },
  },
  required: ['name_ne', 'name_en', 'requested_store_name', 'suggested_slug'],
};

export async function translateOrganizationNameWithGemini(input: {
  name: string;
  cooperativeType?: string;
  district?: string;
}): Promise<BilingualOrgNameResult> {
  const cleanName = String(input.name || '').trim();
  const fallback = buildFallbackBilingualOrgName(cleanName);
  if (!cleanName || !isGeminiConfigured()) {
    return fallback;
  }

  try {
    const { parsed } = await runStructuredGeminiPrompt<Record<string, unknown>>({
      systemInstruction: `You translate/transliterate Nepali organization, cooperative, farmer group, women's group, and local enterprise names accurately between Nepali Devanagari and English.
RULES:
1. Preserve the proper noun closely (transliterate brand/place names cleanly, and translate institutional suffixes naturally: e.g. "कृषि सहकारी" <-> "Agriculture Cooperative", "महिला उत्पादक समूह" <-> "Women's Producer Group", "कृषक समूह" <-> "Farmers' Group", "फार्म" <-> "Agro Farm").
2. "name_ne" MUST be in Nepali Devanagari script.
3. "name_en" MUST be in English Latin script.
4. "suggested_slug" MUST be lowercase a-z, 0-9, hyphens only, under 44 chars.`,
      userPrompt: [
        `Organization Name: ${cleanName}`,
        input.cooperativeType ? `Category: ${input.cooperativeType}` : null,
        input.district ? `District: ${input.district}` : null,
      ]
        .filter(Boolean)
        .join('\n'),
      responseSchema: bilingualNameSchema,
      modelOverride: getFastGeminiModel(),
      timeoutMs: 8_000,
    });

    const nameNe = String(parsed.name_ne || '').trim() || fallback.name_ne;
    const nameEn = String(parsed.name_en || '').trim() || fallback.name_en;
    const storeName = String(parsed.requested_store_name || '').trim() || (fallback.sourceScript === 'devanagari' ? nameNe : nameEn);
    const slug = buildSafeSlug(String(parsed.suggested_slug || nameEn));

    return {
      name_ne: nameNe,
      name_en: nameEn,
      requested_store_name: storeName,
      suggested_slug: slug,
      sourceScript: fallback.sourceScript,
      aiTranslated: true,
    };
  } catch {
    return fallback;
  }
}

export async function resolveBilingualOrgNames(input: {
  primaryName?: string;
  nameNe?: string;
  nameEn?: string;
  requestedStoreName?: string;
  requestedSlug?: string;
  cooperativeType?: string;
  district?: string;
}): Promise<{
  nameNe: string;
  nameEn: string;
  requestedStoreName: string;
  requestedSlug: string;
}> {
  const cleanNe = String(input.nameNe || '').trim();
  const cleanEn = String(input.nameEn || '').trim();
  const seed = String(input.primaryName || cleanNe || cleanEn).trim();

  if (cleanNe && cleanEn) {
    return {
      nameNe: cleanNe,
      nameEn: cleanEn,
      requestedStoreName: String(input.requestedStoreName || '').trim() || cleanNe,
      requestedSlug: buildSafeSlug(String(input.requestedSlug || cleanEn)),
    };
  }

  const translated = await translateOrganizationNameWithGemini({
    name: seed,
    cooperativeType: input.cooperativeType,
    district: input.district,
  });

  const finalNe = cleanNe || translated.name_ne;
  const finalEn = cleanEn || translated.name_en;
  return {
    nameNe: finalNe,
    nameEn: finalEn,
    requestedStoreName: String(input.requestedStoreName || '').trim() || translated.requested_store_name || finalNe,
    requestedSlug: buildSafeSlug(String(input.requestedSlug || translated.suggested_slug || finalEn)),
  };
}

// 10. Super Admin Support Ticket Reply Drafter (Fast Model)
export interface AiSupportReplyDraftResult {
  reply: string;
  suggestedStatus: 'in_progress' | 'resolved';
  model: string;
}

const supportReplyDraftSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    reply: {
      type: Type.STRING,
      description: 'Polite, concise, practical response (2-4 sentences) ready for a human admin to review before sending.',
    },
    suggestedStatus: {
      type: Type.STRING,
      description: 'Either "in_progress" (if more follow-up/info needed) or "resolved" (if complete answer given).',
    },
  },
  required: ['reply', 'suggestedStatus'],
};

export async function draftSupportReplyWithGemini(input: {
  subject: string;
  cooperativeName?: string;
  messagesSummary: string;
  language?: 'ne' | 'en';
}): Promise<AiSupportReplyDraftResult> {
  const lang: 'ne' | 'en' = input.language === 'en' ? 'en' : 'ne';
  const model = getFastGeminiModel();

  const systemInstruction = `You draft helpful, respectful support replies for the Super Admin of "सहकारी बजार नेपाल (Sahakari Bazar Nepal)".
STRICT RULES:
1. Write strictly in ${lang === 'en' ? 'clear, polite English' : 'clear, polite Nepali Devanagari'}.
2. Keep it concise (2-4 sentences), actionable, and human-friendly.
3. NEVER invent payment confirmations, refund approvals, phone numbers, dates, or legal promises not present in the ticket history. If account verification or admin review is needed, state that clearly.
4. Set suggestedStatus to "resolved" only when the query can be answered directly without waiting for more action/proof, else "in_progress".`;

  const userPrompt = [
    `Ticket Subject: ${String(input.subject || '').slice(0, 200)}`,
    input.cooperativeName ? `Organization: ${String(input.cooperativeName).slice(0, 140)}` : null,
    `Conversation History:\n${String(input.messagesSummary || '(no messages yet)').slice(0, 3000)}`,
  ]
    .filter(Boolean)
    .join('\n');

  const { parsed } = await runStructuredGeminiPrompt<{
    reply: string;
    suggestedStatus: string;
  }>({
    systemInstruction,
    userPrompt,
    responseSchema: supportReplyDraftSchema,
    modelOverride: model,
    timeoutMs: 15_000,
  });

  const suggestedStatus = parsed.suggestedStatus === 'resolved' ? 'resolved' : 'in_progress';
  return {
    reply: String(parsed.reply || '').trim(),
    suggestedStatus,
    model,
  };
}

// 11. B2B / RFQ Free-Text Message Structurer (Fast Model)
export interface AiStructuredRfqResult {
  itemSummary: string;
  quantity: number | null;
  unit: string;
  district: string;
  deliveryWindow: string;
  suggestedReplyNe: string;
  suggestedReplyEn: string;
  model: string;
}

const b2bRfqStructureSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    itemSummary: { type: Type.STRING, description: 'Concise item/product requirement summary.' },
    quantity: { type: Type.NUMBER, nullable: true, description: 'Numeric quantity only if explicitly mentioned, else null.' },
    unit: { type: Type.STRING, description: 'Unit like kg, quintal, liter, packet, crate, pcs, or empty string if absent.' },
    district: { type: Type.STRING, description: 'Delivery district/city in Nepal if mentioned, else empty string.' },
    deliveryWindow: { type: Type.STRING, description: 'Delivery timeline/date hint if mentioned, else empty string.' },
    suggestedReplyNe: { type: Type.STRING, description: 'Short polite Nepali quotation/inquiry acknowledgement (1-2 sentences).' },
    suggestedReplyEn: { type: Type.STRING, description: 'Short polite English quotation/inquiry acknowledgement (1-2 sentences).' },
  },
  required: [
    'itemSummary',
    'unit',
    'district',
    'deliveryWindow',
    'suggestedReplyNe',
    'suggestedReplyEn',
  ],
};

export async function structureB2bRfqWithGemini(input: {
  rawText: string;
  language?: 'ne' | 'en';
}): Promise<AiStructuredRfqResult> {
  const model = getFastGeminiModel();

  const systemInstruction = `You extract structured B2B wholesale quotation (RFQ) fields from a free-text message written in Nepali Devanagari, Romanized Nepali, or English for Sahakari Bazar Nepal.
STRICT RULES:
1. Extract ONLY facts explicitly stated in the message. Return null for quantity and "" for missing fields — NEVER invent prices, quantities, dates, or districts.
2. Provide concise, polite acknowledgement replies in both Nepali ("suggestedReplyNe") and English ("suggestedReplyEn") that avoid committing to unverified prices or stock.`;

  const { parsed } = await runStructuredGeminiPrompt<Record<string, unknown>>({
    systemInstruction,
    userPrompt: `Preferred UI Language: ${input.language === 'en' ? 'en' : 'ne'}\nBuyer/Seller RFQ Message:\n${String(input.rawText || '').slice(0, 2000)}`,
    responseSchema: b2bRfqStructureSchema,
    modelOverride: model,
    timeoutMs: 12_000,
  });

  const rawQty = parsed.quantity;
  const parsedQty =
    rawQty !== null && rawQty !== undefined && Number.isFinite(Number(rawQty)) && Number(rawQty) > 0
      ? Number(rawQty)
      : null;

  return {
    itemSummary: String(parsed.itemSummary || '').trim().slice(0, 240),
    quantity: parsedQty,
    unit: String(parsed.unit || '').trim().slice(0, 40),
    district: String(parsed.district || '').trim().slice(0, 80),
    deliveryWindow: String(parsed.deliveryWindow || '').trim().slice(0, 120),
    suggestedReplyNe: String(parsed.suggestedReplyNe || '').trim().slice(0, 400),
    suggestedReplyEn: String(parsed.suggestedReplyEn || '').trim().slice(0, 400),
    model,
  };
}

const socialDraftSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    description: {
      type: Type.STRING,
      description: 'Concise, natural, respectful 2-4 sentence summary of the community program in the requested language.',
    },
  },
  required: ['description'],
};

export async function draftSocialContributionDescriptionWithGemini(input: {
  organizerName?: string;
  title: string;
  categoryLabel: string;
  district?: string;
  municipality?: string;
  venue?: string;
  eventTime?: string;
  activityDate?: string;
  activityDateLabel?: string;
  isUpcoming?: boolean;
  beneficiariesCount?: number | null;
  volunteerCount?: number | null;
  language?: 'ne' | 'en';
}): Promise<{ description: string; model: string }> {
  const model = getFastGeminiModel();
  const lang = input.language === 'en' ? 'en' : 'ne';
  const organizer = String(input.organizerName || '').trim();
  const loc = [input.venue, input.municipality, input.district].filter(Boolean).join(', ');
  const dateDisplay = input.activityDateLabel || input.activityDate || '';
  const isUpcoming = Boolean(input.isUpcoming);

  const systemInstruction = `You write concise, dignified, community-friendly descriptions for Nepali cooperative social impact programs on Sahakari Bazar Nepal.
STRICT RULES:
1. Write ONLY in ${lang === 'en' ? 'English' : 'clean, natural Devanagari Nepali'}.
2. Keep it 2 to 4 crisp sentences (under 480 characters).
3. ${organizer ? `MANDATORY: Clearly credit "${organizer}" as the organizer (e.g. ${lang === 'en' ? `"Organized by ${organizer}..."` : `"${organizer}को आयोजनामा..."`}). NEVER omit or neglect the organizing cooperative's name.` : 'Credit the organizing cooperative clearly.'}
4. Use ONLY the facts provided (organizer, program title, category, venue/location, date, time, beneficiaries/volunteers if given). NEVER invent blood pint counts, rupee amounts, hospital names, partner organizations, dates, or times not provided.
5. Tense: ${isUpcoming ? 'This is an UPCOMING event — write strictly in future tense (e.g. "आयोजना गरिने भएको छ / हुने अपेक्षा छ" or "will be held / expected").' : 'Write in completed/past tense (e.g. "सम्पन्न भएको छ / आयोजना गरिएको छ" or "was held / completed").'}
6. If a specific venue, date, or time is provided, weave them naturally into the description.
7. Do NOT write "स्व-घोषित" or "Self-Reported" inside the description.`;

  const lines = [
    organizer ? `Organizer (MUST mention clearly): ${organizer}` : '',
    `Program Title: ${input.title}`,
    `Category: ${input.categoryLabel}`,
    `Event Timing Status: ${isUpcoming ? 'UPCOMING (future tense)' : 'COMPLETED / HELD (past tense)'}`,
    loc ? `Venue & Location: ${loc}` : '',
    dateDisplay ? `Date: ${dateDisplay}` : '',
    input.eventTime ? `Time: ${input.eventTime}` : '',
    input.beneficiariesCount && input.beneficiariesCount > 0
      ? `Estimated Beneficiaries: ${input.beneficiariesCount}`
      : '',
    input.volunteerCount && input.volunteerCount > 0 ? `Volunteers: ${input.volunteerCount}` : '',
  ].filter(Boolean);

  const { parsed } = await runStructuredGeminiPrompt<Record<string, unknown>>({
    systemInstruction,
    userPrompt: lines.join('\n'),
    responseSchema: socialDraftSchema,
    modelOverride: model,
    timeoutMs: 10_000,
  });

  return {
    description: String(parsed.description || '').trim().slice(0, 1000),
    model,
  };
}





