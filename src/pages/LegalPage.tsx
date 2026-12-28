import { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../lib/utils';
import { DEFAULT_FAQ_ITEMS, FaqSection } from '../components/FaqSection';
import { Button } from '../components/ui/button';

interface LegalDocContent {
  titleNe: string;
  titleEn: string;
  bodyNe: string[];
  bodyEn: string[];
}

export function LegalPage({ doc }: { doc: 'about' | 'faq' | 'terms' | 'privacy' }) {
  const { lang, navigate } = useApp();
  const [customContent, setCustomContent] = useState<Partial<LegalDocContent> | null>(null);

  useEffect(() => {
    setCustomContent(null);
    apiFetch<{ custom: Partial<LegalDocContent> | null }>(`/api/public/legal/${doc}`).then((res) => {
      if (res.ok && res.data.custom) {
        setCustomContent(res.data.custom);
      }
    });
  }, [doc]);

  const content: Record<typeof doc, LegalDocContent> = {
    about: {
      titleNe: 'सहकारी बजार नेपालको बारेमा',
      titleEn: 'About Sahakari Bazar Nepal',
      bodyNe: [
        'सहकारी बजार नेपाल (sahakaribazar.com) नेपालभरका उत्पादक/बजारीकरण/कृषि/बहुउद्देश्यीय सहकारी, सहकारी सदस्य (coop members), कृषक समूह, महिला उत्पादक तथा उद्यमी समूह, बीउ/दुग्ध/फलफूल उत्पादक समूह, घरेलु उद्योग, कृषि फर्म र घरमै उत्पादन गर्ने उद्यमी (home producers) हरूलाई एउटै डिजिटल व्यापार प्रणालीमा जोड्ने साझा प्लेटफर्म हो।',
        'Sahakari Bazar लाई प्रयोगकर्ताहरूले Sahakari Bajar, Coop Market वा Coop Bazar Nepal का नामले पनि चिन्छन्। यहाँ खुद्रा खरिद मात्र नभई B2B थोक अर्डर, कोटेशन (RFQ), प्रत्यक्ष दरभाउ तथा सर्त वार्ता, र क्रेता–विक्रेता १:१ प्रत्यक्ष संवाद (कागजात तथा छवि आदानप्रदान सहित) को सम्पूर्ण सुविधा उपलब्ध छ।',
      ],
      bodyEn: [
        'Sahakari Bazar Nepal (sahakaribazar.com), also searched as Sahakari Bajar, Coop Market, or Coop Bazar Nepal, unites Nepal’s cooperatives, coop members, farmers’ groups, women’s producer and entrepreneur groups, seed/dairy/vegetable producer groups, cottage and small industries, agro farms, and home producers on a unified cooperative platform.',
        'In addition to multi-vendor retail checkout for local products, the platform provides national B2B bulk ordering, formal quotations (RFQ), direct commercial-term negotiations, and real-time 1:1 buyer-seller chat with document sharing.',
      ],
    },
    faq: {
      titleNe: 'बारम्बार सोधिने प्रश्नहरू (FAQ)',
      titleEn: 'Frequently Asked Questions',
      bodyNe: [
        'प्र: के खाता नखोली सामान किन्न सकिन्छ? — उ: हो, अतिथि चेकआउट (Guest Checkout) बाट खाता बिना नै खुद्रा अर्डर गर्न र सुरक्षा टोकनबाट अर्डर ट्र्याक गर्न सकिन्छ।',
        'प्र: थोक अर्डर, कोटेशन वा प्रत्यक्ष मोलमोलाइ कसरी गर्ने? — उ: लगइन गरी कुनै पनि उत्पादन वा संस्थाको पसल पृष्ठबाट सिधै "कोटेशन माग", "थोक अर्डर" वा "१:१ संवाद" सुरु गर्न सकिन्छ।',
        'प्र: के किसान समूह वा महिला उत्पादक समूह पनि दर्ता हुन सक्छन्? — उ: हो, पञ्जीकृत सहकारी, कृषक समूह, महिला उत्पादक समूह, कृषि फर्म तथा घरेलु उद्योगहरू सबै नाम र मोबाइल OTP बाट छिटो दर्ता भई ड्यासबोर्डभित्र १५ संस्था श्रेणीअनुसार विवरण तथा प्रमाणपत्र पूरा गर्न सक्छन्।',
      ],
      bodyEn: [
        'Q: Can I buy retail items without creating an account? — A: Yes, guest checkout is supported with secure token-based order tracking.',
        'Q: How do B2B bulk orders, quotations, and negotiations work? — A: Sign in and launch a Quotation Request, Bulk Order, Price Negotiation, or 1:1 Chat directly from any product or storefront page.',
        'Q: Can farmers’ groups, women’s producer groups, or local farms register? — A: Yes! Register in seconds with your organization name and mobile OTP, then complete category-specific profile and verification details across all 15 organization types inside your Dashboard Launch Checklist.',
      ],
    },
    terms: {
      titleNe: 'प्रयोगका सर्तहरू',
      titleEn: 'Terms of Service',
      bodyNe: [
        'सहकारी बजार नेपालमा वास्तविक सहकारी संस्था, उत्पादक समूह, किसान, कृषि फर्म र स्थानीय उद्योगहरूले मात्र उत्पादन तथा सेवा सूचीकरण गर्न पाउनेछन्।',
        'प्रत्येक बिक्रेता संस्था आफ्नो उत्पादन/सेवाको गुणस्तर, मूल्य, स्टक, कोटेशन प्रतिबद्धता र समयमै डेलिभरीका लागि स्वयं जिम्मेवार हुनेछ। निषेधित वस्तुहरू बिक्री गर्न पूर्ण प्रतिबन्ध छ।',
        'प्रारम्भिक निःशुल्क पहुँच (Early Access): हाल प्लेटफर्म दर्ता र आधारभूत पसल सञ्चालन निःशुल्क उपलब्ध छ। भविष्यमा सशुल्क योजना वा सेवा शुल्क लागू गरिने भएमा कम्तीमा ३० दिनअगाडि स्पष्ट सूचना दिइनेछ र सुरुवाती सक्रिय सदस्यहरूका लागि विशेष सहुलियत वा छुट नीति रहनेछ।',
      ],
      bodyEn: [
        'Only genuine cooperatives, producer groups, farmers, agricultural farms, and local enterprises in Nepal may operate seller storefronts on Sahakari Bazar Nepal.',
        'Each selling organization is solely responsible for product/service quality, accurate inventory, quotation commitments, tax compliance, and timely fulfillment. Prohibited items are strictly barred.',
        'Early Access Pricing Policy: Registration and core storefront use are currently free during early access. If paid plans or platform fees are introduced in the future, at least 30 days advance notice will be provided, along with special benefits or founding-member terms for early active sellers.',
      ],
    },
    privacy: {
      titleNe: 'गोपनीयता नीति',
      titleEn: 'Privacy Policy',
      bodyNe: [
        'हामी अर्डर, कोटेशन र १:१ संवाद सञ्चालनका लागि अत्यावश्यक विवरण (नाम, फोन, ठेगाना र संवाद फाइलहरू) मात्र संकलन गर्छौं।',
        'सबै संस्थाका निजी डाटा, अर्डर, कोटेशन, वार्ता र १:१ च्याट फाइलहरू Row-Level Security (RLS) तथा कडा सहभागी प्रमाणीकरणद्वारा सुरक्षित राखिएका छन्।',
        'यो वेबसाइटले लगइन सत्र, कार्ट र भाषा छनोट सुरक्षित राख्न अत्यावश्यक कुकी तथा ब्राउजर स्टोरेज प्रयोग गर्छ। वैकल्पिक एनालिटिक्स कुकीहरू तपाईंको अनुमति ("स्वीकार्नुहोस्") पछि मात्र सक्रिय हुन्छन्।',
      ],
      bodyEn: [
        'We collect only the essential contact and transaction information required to fulfill retail orders, bulk B2B deals, quotations, and 1:1 buyer-seller communications.',
        'All tenant records, B2B negotiations, and private chat attachments are protected by strict participant-level authorization and PostgreSQL Row Level Security.',
        'We use essential cookies and browser storage to preserve your login session, cart, and language preferences. Optional analytics cookies are only enabled if you explicitly click "Accept All".',
      ],
    },
  };

  const defaults = content[doc];
  const titleNe = customContent?.titleNe || defaults.titleNe;
  const titleEn = customContent?.titleEn || defaults.titleEn;
  const bodyNe = Array.isArray(customContent?.bodyNe) && customContent.bodyNe.length > 0 ? customContent.bodyNe : defaults.bodyNe;
  const bodyEn = Array.isArray(customContent?.bodyEn) && customContent.bodyEn.length > 0 ? customContent.bodyEn : defaults.bodyEn;

  useEffect(() => {
    const scriptId = 'ld-json-faq';
    document.getElementById(scriptId)?.remove();
    if (doc !== 'faq') return;
    const mainEntity = DEFAULT_FAQ_ITEMS.map((item) => ({
      '@type': 'Question',
      name: lang === 'ne' ? item.questionNe : item.questionEn,
      acceptedAnswer: {
        '@type': 'Answer',
        text: lang === 'ne' ? item.answerNe : item.answerEn,
      },
    }));
    const script = document.createElement('script');
    script.id = scriptId;
    script.type = 'application/ld+json';
    script.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity,
    });
    document.head.appendChild(script);
    return () => {
      document.getElementById(scriptId)?.remove();
    };
  }, [doc, lang]);

  return (
    <div className={`${doc === 'faq' ? 'max-w-4xl' : 'max-w-3xl'} mx-auto px-4 sm:px-6 py-10 sm:py-12 space-y-6`}>
      <header className="border-b border-[#E5E7EB] pb-4 space-y-1.5">
        <h1 className="font-display text-3xl font-bold text-[#18181B]">
          {lang === 'ne' ? titleNe : titleEn}
        </h1>
        {doc === 'faq' && (
          <p className="text-sm sm:text-base text-[#1F2937]">
            {lang === 'ne'
              ? 'ग्राहक र किसान/विक्रेताका लागि सरल भाषामा तयार पारिएका मुख्य प्रश्न र तिनका तुरुन्त उत्तर।'
              : 'Plain-language answers organized for shoppers, farmers, cooperatives, and home-based sellers.'}
          </p>
        )}
      </header>

      {doc === 'faq' ? (
        <div className="space-y-8">
          <FaqSection showSearch />
          {customContent && (lang === 'ne' ? customContent.bodyNe : customContent.bodyEn)?.length ? (
            <div className="bg-white border border-[#E5E7EB] rounded-xl p-6 sm:p-8 space-y-4 text-sm text-[#1F2937] leading-relaxed">
              {(lang === 'ne' ? customContent.bodyNe || [] : customContent.bodyEn || []).map((para, idx) => (
                <p key={idx}>{para}</p>
              ))}
            </div>
          ) : null}
        </div>
      ) : (
        <div className="space-y-6">
          <div className="bg-white border border-[#E5E7EB] rounded-xl p-6 sm:p-8 space-y-4 text-sm text-[#1F2937] leading-relaxed">
            {(lang === 'ne' ? bodyNe : bodyEn).map((para, idx) => (
              <p key={idx}>{para}</p>
            ))}
          </div>
          <div className="bg-[#FAFAFA] border border-[#E5E7EB] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <p className="text-sm font-medium text-[#1F2937]">
              {lang === 'ne' ? 'सहकारी बजार नेपालमा अर्को चरण:' : 'Continue exploring Sahakari Bazar Nepal:'}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => navigate('/marketplace')}>
                {lang === 'ne' ? 'बजार हेर्नुहोस्' : 'Marketplace'}
              </Button>
              <Button size="sm" variant="outline" className="bg-white" onClick={() => navigate('/cooperatives')}>
                {lang === 'ne' ? 'संस्था निर्देशिका' : 'Directory'}
              </Button>
              <Button size="sm" variant="outline" className="bg-white" onClick={() => navigate('/faq')}>
                {lang === 'ne' ? 'प्रश्नोत्तर (FAQ)' : 'FAQ'}
              </Button>
              <Button size="sm" variant="outline" className="bg-white" onClick={() => navigate('/register-cooperative')}>
                {lang === 'ne' ? 'संस्था दर्ता' : 'Register'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
