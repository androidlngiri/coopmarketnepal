import { useMemo, useState, useRef, useEffect, type ReactNode } from 'react';
import {
  ArrowRight,
  ChevronDown,
  HelpCircle,
  MessageCircle,
  Phone,
  Search,
  ShoppingCart,
  Sprout,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch, toNepalWhatsAppUrl } from '../lib/utils';
import { Button } from './ui/button';

export interface FaqItem {
  id: string;
  category: 'shoppers' | 'sellers';
  questionNe: string;
  answerNe: string;
  questionEn: string;
  answerEn: string;
  ctaLabelNe: string;
  ctaLabelEn: string;
  ctaHref: string;
  keywords: string[];
  featured?: boolean;
}

const TERM_DEFINITIONS: Record<string, { ne: string; en: string }> = {
  'Guest Checkout': {
    ne: 'खाता नखोली नै सीधै नाम, फोन र ठेगाना भरेर सामान किन्ने सजिलो तरिका।',
    en: 'An easy checkout option to order without creating an account.',
  },
  OTP: {
    ne: 'तपाईंको मोबाइल नम्बरमा SMS बाट आउने एकपटक मात्र चल्ने सुरक्षित ४–६ अंकको कोड।',
    en: 'One-Time Password: a secure code sent via SMS to verify your phone number.',
  },
  Dashboard: {
    ne: 'तपाईंको पसल, उत्पादन, अर्डर र हिसाबकिताब हेर्ने र चलाउने व्यक्तिगत कन्ट्रोल प्यानल।',
    en: 'Your private control panel for managing products, orders, and store details.',
  },
  B2B: {
    ne: 'पसल, होटल वा संस्थाहरूले एकैचोटि धेरै परिमाणमा (थोकमा) सामान किन्ने–बेच्ने व्यापार।',
    en: 'Business-to-Business wholesale buying and selling in bulk quantities.',
  },
  RFQ: {
    ne: 'धेरै सामान किन्नुपर्दा विक्रेतासँग आधिकारिक मूल्य र सर्त (कोटेशन) माग्ने प्रक्रिया।',
    en: 'Request for Quotation: asking sellers for a formal bulk price offer.',
  },
  AMPIS: {
    ne: 'नेपाल सरकार (कृषि विभाग) को आधिकारिक कृषि बजार सूचना प्रणाली (ampis.gov.np)।',
    en: 'Agricultural Market Information System run by Nepal’s Department of Agriculture.',
  },
  QR: {
    ne: 'मोबाइल क्यामेराले स्क्यान गरेर सिधै तपाईंको अनलाइन पसल खोल्न मिल्ने चौकुने कोड।',
    en: 'A scannable square code that opens your online shop instantly on any phone.',
  },
};

const TERM_REGEX = new RegExp(
  `\\b(${Object.keys(TERM_DEFINITIONS)
    .sort((a, b) => b.length - a.length)
    .map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|')})\\b`,
  'g'
);

function TermTooltip({ term, lang }: { term: string; lang: 'ne' | 'en' }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLSpanElement | null>(null);
  const def = TERM_DEFINITIONS[term];

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!def) return <>{term}</>;

  return (
    <span
      ref={wrapRef}
      className="relative inline-block"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        aria-expanded={open}
        aria-label={`${term}: ${lang === 'ne' ? def.ne : def.en}`}
        className="inline font-semibold text-[#1D4E89] underline decoration-dotted decoration-[#1D4E89]/70 underline-offset-4 hover:text-[#0F6B46] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F6B46] rounded-sm cursor-help"
      >
        {term}
      </button>
      {open && (
        <span
          role="tooltip"
          className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-64 max-w-[80vw] rounded-lg bg-[#0C2E22] text-white text-xs leading-relaxed p-2.5 shadow-lg z-30 border border-white/15 pointer-events-none"
        >
          <span className="font-bold text-[#F0B44C] block mb-0.5">{term}</span>
          {lang === 'ne' ? def.ne : def.en}
        </span>
      )}
    </span>
  );
}

function renderTextWithTerms(text: string, lang: 'ne' | 'en'): ReactNode[] {
  const parts = text.split(TERM_REGEX);
  return parts.map((part, idx) => {
    if (TERM_DEFINITIONS[part]) {
      return <TermTooltip key={`${part}-${idx}`} term={part} lang={lang} />;
    }
    return <span key={idx}>{part}</span>;
  });
}

function renderQuestionWithBoldPrefix(question: string, lang: 'ne' | 'en') {
  const words = question.trim().split(/\s+/);
  const head = words.slice(0, 3).join(' ');
  const tail = words.slice(3).join(' ');
  return (
    <>
      <strong className="font-bold text-[#18181B]">{renderTextWithTerms(head, lang)}</strong>
      {tail ? <> {renderTextWithTerms(tail, lang)}</> : null}
    </>
  );
}

export const DEFAULT_FAQ_ITEMS: FaqItem[] = [
  {
    id: 'guest-checkout',
    category: 'shoppers',
    featured: true,
    questionNe: 'के खाता नखोली नै सामान किन्न सकिन्छ?',
    answerNe:
      'हो, मज्जाले सकिन्छ। तपाईंले Guest Checkout बाट खाता नबनाई नै आफ्नो नाम, फोन नम्बर र ठेगाना भरेर अर्डर गर्न सक्नुहुन्छ। अर्डर गरिसकेपछि एउटा सुरक्षित कोड मिल्छ, जसबाट पछि सामान कहाँ पुग्यो भनेर सजिलै हेर्न सकिन्छ।',
    questionEn: 'Can I buy items without creating an account?',
    answerEn:
      'Yes! With Guest Checkout, simply enter your name, phone number, and delivery address to order without registering. You receive a secure code to check your order status anytime.',
    ctaLabelNe: 'अतिथि चेकआउटसहित बजार जानुहोस्',
    ctaLabelEn: 'Start Guest Checkout',
    ctaHref: '/marketplace',
    keywords: ['guest', 'checkout', 'buy', 'account', 'अतिथि', 'चेकआउट', 'खाता', 'किन्ने', 'सामान'],
  },
  {
    id: 'track-order',
    category: 'shoppers',
    featured: true,
    questionNe: 'मैले गरेको अर्डर कहाँ पुग्यो भनेर कसरी हेर्ने?',
    answerNe:
      'अर्डर पूरा गर्दा स्क्रिनमा देखिने अर्डर नम्बर र तपाईंको अर्डर कहाँ पुग्यो भनेर हेर्ने सुरक्षित कोड (अर्डर नम्बरसँगै पाइने गोप्य कोड) प्रयोग गरेर "अर्डर ट्र्याक" पृष्ठबाट सिधै स्थिति जाँच्न सक्नुहुन्छ।',
    questionEn: 'How do I check where my order is?',
    answerEn:
      'Open the Track Order page and enter your order number along with the secure tracking code shown when you placed your order to see live status updates.',
    ctaLabelNe: 'अर्डर ट्र्याक गर्नुहोस्',
    ctaLabelEn: 'Track My Order',
    ctaHref: '/track-order',
    keywords: ['track', 'order', 'code', 'token', 'delivery', 'अर्डर', 'ट्र्याक', 'कोड', 'डेलिभरी'],
  },
  {
    id: 'homemade-goods',
    category: 'shoppers',
    featured: false,
    questionNe: 'घरमै बनाइएका शुद्ध र स्थानीय वस्तु कसरी खोज्ने?',
    answerNe:
      'बजार पृष्ठमा रहेको "घरमै बनाइएका" बटन थिचेर अचार, मह, गुन्द्रुक, खाद्यान्न र हस्तकला जस्ता स्थानीय उत्पादकहरूले घरमै तयार पारेका वस्तुहरू एकै ठाउँमा हेर्न र किन्न सक्नुहुन्छ।',
    questionEn: 'How can I find authentic homemade local products?',
    answerEn:
      'Use the Homemade filter in the marketplace to browse pickles, honey, gundruk, grains, and crafts made directly by local home-based producers.',
    ctaLabelNe: 'घरमै बनाइएका वस्तु हेर्नुहोस्',
    ctaLabelEn: 'Browse Homemade Goods',
    ctaHref: '/marketplace?orgType=home_based_producer',
    keywords: ['homemade', 'home producer', 'local', 'product', 'achar', 'honey', 'घरमै', 'घरेलु', 'उत्पादन', 'अचार', 'मह', 'शुद्ध'],
  },
  {
    id: 'verify-prices',
    category: 'shoppers',
    featured: false,
    questionNe: 'उत्पादनको उचित बजार मूल्य र विक्रेताको विश्वास कसरी जाँच्ने?',
    answerNe:
      'हामी आधिकारिक कृषि बजार सूचना प्रणाली (AMPIS) को सन्दर्भ लिङ्क उपलब्ध गराउँछौं। साथै हरेक पसलमा प्रमाणित संस्था, समूह वा फोन-प्रमाणित घरैको उत्पादक भन्ने स्पष्ट चिन्ह राखिएको हुन्छ।',
    questionEn: 'How do I verify fair prices and seller trustworthiness?',
    answerEn:
      'We link to Nepal’s official AMPIS reference list and display clear trust badges showing whether a seller is a verified cooperative, community group, or phone-verified home producer.',
    ctaLabelNe: 'प्रमाणित पसलहरू हेर्नुहोस्',
    ctaLabelEn: 'Explore Verified Sellers',
    ctaHref: '/cooperatives',
    keywords: ['price', 'trust', 'ampis', 'verify', 'मूल्य', 'विश्वास', 'प्रमाणित'],
  },
  {
    id: 'seller-register',
    category: 'sellers',
    featured: true,
    questionNe: 'के किसान वा घरमै उत्पादन गर्ने व्यक्तिले पनि पसल खोल्न सक्छन्?',
    answerNe:
      'हो, दर्ता भएका सहकारी मात्र होइन, कृषक समूह, महिला उद्यमी समूह, घरेलु उद्योग र घरमै उत्पादन गर्ने व्यक्तिहरूले पनि आफ्नो नाम र मोबाइल OTP मार्फत केही मिनेटमै अनलाइन पसल सुरु गर्न सक्छन्।',
    questionEn: 'Can farmers or home-based producers open a shop?',
    answerEn:
      'Yes! Registered cooperatives, farmers’ groups, women’s producer groups, cottage industries, and individual home producers can all launch a shop in minutes using mobile OTP.',
    ctaLabelNe: 'किसान / उत्पादक दर्ता गर्नुहोस्',
    ctaLabelEn: 'Register as Farmer / Seller',
    ctaHref: '/register-cooperative',
    keywords: ['register', 'farmer', 'home', 'home producer', 'coop member', 'coop platform', 'coop market', 'bajar', 'bajaar', 'bazar', 'otp', 'sell', 'दर्ता', 'किसान', 'सदस्य', 'घरमै', 'पसल'],
  },
  {
    id: 'b2b-wholesale',
    category: 'sellers',
    featured: true,
    questionNe: 'थोक अर्डर, कोटेशन र प्रत्यक्ष मोलमोलाइ कसरी गर्ने?',
    answerNe:
      'लगइन गरेपछि कुनै पनि उत्पादन वा पसल पृष्ठबाट सिधै थोक B2B अर्डर, आधिकारिक कोटेशन माग (RFQ), दरभाउ वार्ता वा विक्रेतासँग १:१ प्रत्यक्ष कुराकानी सुरु गर्न सकिन्छ।',
    questionEn: 'How do wholesale orders, quotes, and negotiations work?',
    answerEn:
      'Sign in and open any product or storefront to launch a B2B bulk order, send a formal RFQ quote request, negotiate rates, or chat 1:1 with the seller.',
    ctaLabelNe: 'थोक अर्डर र कोटेशन (RFQ)',
    ctaLabelEn: 'Request Quote / B2B',
    ctaHref: '/marketplace?b2bOnly=1',
    keywords: ['wholesale', 'b2b', 'rfq', 'quote', 'bulk', 'थोक', 'कोटेशन', 'मोलमोलाइ'],
  },
  {
    id: 'dashboard-manage',
    category: 'sellers',
    featured: false,
    questionNe: 'पसल दर्ता भएपछि उत्पादन र अर्डर कहाँबाट व्यवस्थापन गर्ने?',
    answerNe:
      'लगइन गरेर आफ्नो Dashboard भित्रबाट नयाँ उत्पादनको फोटो र मूल्य थप्ने, आएको अर्डर हेर्ने, संस्थाको कागजात पूरा गर्ने र पसलको लिंक वा QR कोड बनाएर WhatsApp र Facebook मा सेयर गर्ने सबै काम गर्न सकिन्छ।',
    questionEn: 'Where do I manage products and orders after registering?',
    answerEn:
      'After signing in, use your Dashboard to add product photos and prices, manage incoming orders, upload verification documents, and share your store link or QR poster on WhatsApp and Facebook.',
    ctaLabelNe: 'मेरो Dashboard खोल्नुहोस्',
    ctaLabelEn: 'Open Dashboard',
    ctaHref: '/cooperative',
    keywords: ['dashboard', 'qr', 'manage', 'upload', 'order', 'ड्यासबोर्ड', 'व्यवस्थापन', 'उत्पादन'],
  },
];

interface FaqSectionProps {
  compact?: boolean;
  showSearch?: boolean;
  customItems?: FaqItem[];
}

export function FaqSection({ compact = false, showSearch = true, customItems }: FaqSectionProps) {
  const { lang, navigate } = useApp();
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState<string | null>(compact ? 'guest-checkout' : 'guest-checkout');

  const items = customItems && customItems.length > 0 ? customItems : DEFAULT_FAQ_ITEMS;

  const filteredItems = useMemo(() => {
    const base = compact ? items.filter((i) => i.featured) : items;
    const q = query.trim().normalize('NFC').toLowerCase();
    if (!q) return base;
    return items.filter((item) => {
      const hay = [
        item.questionNe,
        item.answerNe,
        item.questionEn,
        item.answerEn,
        ...item.keywords,
      ]
        .join(' ')
        .normalize('NFC')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [compact, items, query]);

  const shopperItems = filteredItems.filter((i) => i.category === 'shoppers');
  const sellerItems = filteredItems.filter((i) => i.category === 'sellers');

  const [remoteSupport, setRemoteSupport] = useState<{ phone: string; whatsapp: string }>({ phone: '', whatsapp: '' });

  useEffect(() => {
    let active = true;
    apiFetch<{ supportPhone?: string; supportWhatsapp?: string }>('/api/public/support-contacts').then((res) => {
      if (active && res.ok) {
        setRemoteSupport({
          phone: res.data.supportPhone || '',
          whatsapp: res.data.supportWhatsapp || '',
        });
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const supportWhatsappRaw =
    remoteSupport.whatsapp || (import.meta.env.VITE_SUPPORT_WHATSAPP as string | undefined) || '';
  const supportPhoneRaw =
    remoteSupport.phone || (import.meta.env.VITE_SUPPORT_PHONE as string | undefined) || '';
  const whatsappUrl = toNepalWhatsAppUrl(supportWhatsappRaw);
  const phoneClean = supportPhoneRaw.replace(/[^0-9+]/g, '');

  const renderCategory = (
    key: 'shoppers' | 'sellers',
    titleNe: string,
    titleEn: string,
    subtitleNe: string,
    subtitleEn: string,
    list: FaqItem[],
    Icon: typeof ShoppingCart,
    iconBg: string,
    iconColor: string
  ) => {
    if (list.length === 0) return null;
    return (
      <section aria-labelledby={`faq-cat-${key}`} className="space-y-4">
        <div className="flex items-center gap-3 pb-2 border-b border-[#E5E7EB]">
          <span
            className={`w-10 h-10 rounded-xl ${iconBg} ${iconColor} flex items-center justify-center shrink-0`}
            aria-hidden="true"
          >
            <Icon className="w-5 h-5" />
          </span>
          <div>
            <h2
              id={`faq-cat-${key}`}
              className="font-display text-xl sm:text-2xl font-bold text-[#18181B] leading-snug"
            >
              {lang === 'ne' ? titleNe : titleEn}
            </h2>
            <p className="text-xs sm:text-sm text-[#4B5563]">
              {lang === 'ne' ? subtitleNe : subtitleEn}
            </p>
          </div>
        </div>

        {/* 24px vertical whitespace between Q&A pairs */}
        <div className="space-y-6 pt-2">
          {list.map((item) => {
            const isOpen = openId === item.id;
            const panelId = `faq-panel-${item.id}`;
            const headerId = `faq-header-${item.id}`;
            const question = lang === 'ne' ? item.questionNe : item.questionEn;
            const answer = lang === 'ne' ? item.answerNe : item.answerEn;
            const ctaLabel = lang === 'ne' ? item.ctaLabelNe : item.ctaLabelEn;

            return (
              <div
                key={item.id}
                className={`rounded-xl border transition-colors bg-white ${
                  isOpen ? 'border-[#0F6B46]/60 shadow-xs' : 'border-[#E5E7EB] hover:border-[#0F6B46]/40'
                }`}
              >
                <h3 className="m-0">
                  <button
                    id={headerId}
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => setOpenId(isOpen ? null : item.id)}
                    className="w-full min-h-[56px] px-4 sm:px-5 py-3.5 flex items-start justify-between gap-3 text-left cursor-pointer rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F6B46]"
                  >
                    <span className="flex items-start gap-2.5 text-base sm:text-lg leading-snug text-[#18181B]">
                      <span className="sr-only">{lang === 'ne' ? 'प्रश्न: ' : 'Question: '}</span>
                      <span
                        aria-hidden="true"
                        className="font-bold text-[#0F6B46] shrink-0 select-none"
                      >
                        {lang === 'ne' ? 'प्र:' : 'Q:'}
                      </span>
                      <span>{renderQuestionWithBoldPrefix(question, lang)}</span>
                    </span>
                    <ChevronDown
                      aria-hidden="true"
                      className={`w-5 h-5 shrink-0 mt-1 text-[#0F6B46] transition-transform duration-200 ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                </h3>

                {isOpen && (
                  <div
                    id={panelId}
                    role="region"
                    aria-labelledby={headerId}
                    className="px-4 sm:px-5 pb-5 pt-1 border-t border-[#F3F4F6] space-y-4"
                  >
                    <div className="flex items-start gap-2.5 text-sm sm:text-[15px] text-[#1F2937] leading-relaxed">
                      <span className="sr-only">{lang === 'ne' ? 'उत्तर: ' : 'Answer: '}</span>
                      <span
                        aria-hidden="true"
                        className="font-bold text-[#1D4E89] shrink-0 select-none"
                      >
                        {lang === 'ne' ? 'उ:' : 'A:'}
                      </span>
                      <p className="m-0">{renderTextWithTerms(answer, lang)}</p>
                    </div>

                    <div className="pl-7 sm:pl-8">
                      <Button
                        size="sm"
                        onClick={() => navigate(item.ctaHref)}
                        className="min-h-[40px]"
                      >
                        <span>{ctaLabel}</span>
                        <ArrowRight className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    );
  };

  return (
    <div className="space-y-8">
      {showSearch && (
        <div className="sticky top-[68px] z-20 bg-[#FAFAFA]/95 backdrop-blur-sm py-2.5 -mx-2 px-2">
          <label htmlFor="faq-search-input" className="sr-only">
            {lang === 'ne' ? 'प्रश्न खोज्नुहोस्' : 'Search frequently asked questions'}
          </label>
          <div className="relative">
            <Search
              aria-hidden="true"
              className="w-4 h-4 text-[#4B5563] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <input
              id="faq-search-input"
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                if (e.target.value.trim()) {
                  const needle = e.target.value.trim().normalize('NFC').toLowerCase();
                  const first = items.find((i) =>
                    [i.questionNe, i.answerNe, i.questionEn, i.answerEn, ...i.keywords]
                      .join(' ')
                      .normalize('NFC')
                      .toLowerCase()
                      .includes(needle)
                  );
                  if (first) setOpenId(first.id);
                }
              }}
              placeholder={
                lang === 'ne'
                  ? 'प्रश्न खोज्नुहोस् (जस्तै: अर्डर, OTP, घरमै, थोक)...'
                  : 'Search questions (e.g., order, OTP, homemade, wholesale)...'
              }
              className="w-full min-h-[46px] pl-10 pr-10 py-2.5 rounded-xl bg-white border border-[#E5E7EB] text-sm sm:text-base text-[#18181B] placeholder:text-[#4B5563] focus:outline-none focus:ring-2 focus:ring-[#0F6B46] shadow-xs"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label={lang === 'ne' ? 'खोज मेटाउनुहोस्' : 'Clear search'}
                className="w-9 h-9 flex items-center justify-center rounded-lg text-[#4B5563] hover:bg-[#F3F4F6] absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          {query && (
            <p className="text-xs text-[#4B5563] mt-1.5 px-1" aria-live="polite">
              {lang === 'ne'
                ? `${filteredItems.length} वटा प्रश्न फेला परे`
                : `${filteredItems.length} matching question${filteredItems.length === 1 ? '' : 's'}`}
            </p>
          )}
        </div>
      )}

      {filteredItems.length === 0 ? (
        <div className="bg-white border border-[#E5E7EB] rounded-xl p-8 text-center space-y-3">
          <HelpCircle className="w-8 h-8 text-[#4B5563] mx-auto" aria-hidden="true" />
          <p className="text-sm sm:text-base text-[#1F2937]">
            {lang === 'ne'
              ? 'तपाईंले खोज्नुभएको शब्दसँग मिल्ने प्रश्न फेला परेन।'
              : 'No questions matched your search.'}
          </p>
          <Button variant="outline" size="sm" onClick={() => setQuery('')}>
            {lang === 'ne' ? 'सबै प्रश्न देखाउनुहोस्' : 'Show all questions'}
          </Button>
        </div>
      ) : (
        <div className={compact ? 'grid grid-cols-1 lg:grid-cols-2 gap-8' : 'space-y-10'}>
          {renderCategory(
            'shoppers',
            'ग्राहक / खरिदकर्ताका लागि',
            'For Shoppers',
            'अतिथि चेकआउट, अर्डर ट्र्याक र शुद्ध सामान खोज्ने तरिका',
            'Guest checkout, order tracking, and finding trusted goods',
            shopperItems,
            ShoppingCart,
            'bg-[#EBF2FA]',
            'text-[#1D4E89]'
          )}
          {renderCategory(
            'sellers',
            'किसान, उत्पादक र विक्रेताका लागि',
            'For Farmers & Sellers',
            'पसल दर्ता, घरैबाट बिक्री, थोक अर्डर र कोटेशन',
            'Registration, home production, wholesale, and quotes',
            sellerItems,
            Sprout,
            'bg-[#EAF4EE]',
            'text-[#0F6B46]'
          )}
        </div>
      )}

      {/* Trust Layer Footer */}
      <div className="bg-[#EAF4EE]/70 border border-[#C6DCCE] rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="font-display text-lg font-bold text-[#18181B]">
            {lang === 'ne' ? 'थप सहयोग चाहिन्छ?' : 'Need more help?'}
          </p>
          <p className="text-sm text-[#1F2937]">
            {lang === 'ne'
              ? 'कुनै विक्रेतासँग सिधै कुरा गर्न वा प्लेटफर्मको बारेमा बुझ्न तलका विकल्प प्रयोग गर्नुहोस्।'
              : 'Reach out directly to a verified seller storefront or review our platform guide.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {whatsappUrl && (
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-lg bg-[#0F6B46] hover:bg-[#0C5738] text-white text-sm font-semibold transition-colors"
            >
              <MessageCircle className="w-4 h-4" aria-hidden="true" />
              <span>{lang === 'ne' ? 'WhatsApp सहयोग' : 'WhatsApp Support'}</span>
            </a>
          )}
          {phoneClean && (
            <a
              href={`tel:${phoneClean}`}
              className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-lg bg-white border border-[#0F6B46]/40 hover:bg-[#FAFAFA] text-[#18181B] text-sm font-semibold transition-colors"
            >
              <Phone className="w-4 h-4 text-[#0F6B46]" aria-hidden="true" />
              <span className="tabular-nums">{supportPhoneRaw}</span>
            </a>
          )}
          <Button variant="outline" onClick={() => navigate('/cooperatives')} className="min-h-[44px] bg-white">
            <MessageCircle className="w-4 h-4 text-[#0F6B46]" aria-hidden="true" />
            <span>{lang === 'ne' ? 'विक्रेतासँग सम्पर्क' : 'Contact Sellers'}</span>
          </Button>
          <Button variant="outline" onClick={() => navigate('/about')} className="min-h-[44px] bg-white">
            <span>{lang === 'ne' ? 'हाम्रो बारेमा' : 'About Platform'}</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
