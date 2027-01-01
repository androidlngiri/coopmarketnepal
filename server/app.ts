import express from 'express';
import path from 'path';
import { attachAuth } from './auth.ts';
import { authRouter } from './routes/auth.ts';
import { publicRouter } from './routes/public.ts';
import { cooperativesRouter } from './routes/cooperatives.ts';
import { buyerRouter, checkoutRouter } from './routes/checkout.ts';
import { coopDashboardRouter } from './routes/coop-dashboard.ts';
import { adminRouter } from './routes/admin.ts';
import { notificationsRouter } from './routes/notifications.ts';
import { b2bRouter } from './routes/b2b.ts';
import { paymentsRouter } from './routes/payments.ts';
import { coopMemberPortalAdminRouter, memberPortalRouter } from './routes/member-portal.ts';
import { getSupabaseAdminClient, verifySupabaseConnection } from './supabase-admin.ts';
import { resolveStoreSlugRedirect } from './services/store-slugs.ts';
import { enrichWithCooperativeInfo, listAllSocialContributions } from './services/social-contributions.ts';
import { getSocialShareCode, matchesSocialIdentifier } from '../shared/social-impact.ts';
import { LIVE_COOP_STATUSES, isCoopLiveStatus } from '../shared/organization-types.ts';

export function createExpressApp() {
  const app = express();
  app.set('trust proxy', 1);

  // Security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL)) {
      res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains');
    }
    next();
  });

  app.use(express.json({ limit: '8mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use((req, res, next) => {
    // Parse cookies without requiring external state
    const raw = req.headers.cookie;
    const parsed: Record<string, string> = {};
    if (raw) {
      for (const part of raw.split(';')) {
        const idx = part.indexOf('=');
        if (idx > 0) {
          const k = part.slice(0, idx).trim();
          const v = part.slice(idx + 1).trim();
          try {
            parsed[k] = decodeURIComponent(v);
          } catch {
            parsed[k] = v;
          }
        }
      }
    }
    req.cookies = parsed;
    next();
  });
  app.use(attachAuth);

  // Serve generated static storefront showcase images and root favicons
  app.use('/images', express.static(path.join(process.cwd(), 'public', 'images')));
  for (const iconFile of ['favicon.ico', 'favicon.svg', 'favicon-32x32.png', 'apple-touch-icon.png']) {
    app.get(`/${iconFile}`, (_req, res) => {
      res.sendFile(path.join(process.cwd(), 'public', iconFile));
    });
  }

  // Health Check
  app.get('/api/health', async (_req, res) => {
    const supabaseStatus = await verifySupabaseConnection();
    res.json({
      ok: true,
      database: 'supabase_postgresql',
      supabase: supabaseStatus,
      timezone: 'Asia/Kathmandu',
      runtime: process.env.VERCEL ? 'vercel' : 'node',
      timestamp: new Date().toISOString(),
    });
  });

  // API Routers
  app.use('/api/auth', authRouter);
  app.use('/api/public', publicRouter);
  app.use('/api/cooperatives', cooperativesRouter);
  app.use('/api/checkout', checkoutRouter);
  app.use('/api/buyer', buyerRouter);
  app.use('/api/orders', checkoutRouter);
  app.use('/api/coop-dashboard', coopMemberPortalAdminRouter);
  app.use('/api/coop-dashboard', coopDashboardRouter);
  app.use('/api/member-portal', memberPortalRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/notifications', notificationsRouter);
  app.use('/api/b2b', b2bRouter);
  app.use('/api/payments', paymentsRouter);

  // Dynamic OpenGraph Preview HTML for WhatsApp / Facebook / Telegram / X crawlers on /store/:slug & /product/:slug
  const escapeHtml = (str: string) =>
    String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  const resolvePublicBaseUrl = (req: express.Request) => {
    const rawEnv = process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL;
    if (rawEnv) return rawEnv.replace(/\/+$/, '');
    const host = req.get('x-forwarded-host') || req.get('host');
    const proto = req.get('x-forwarded-proto') || req.protocol || 'https';
    if (host) return `${proto}://${host}`;
    return 'https://sahakaribazar.com';
  };

  const resolveOgImageUrl = (rawUrl: unknown, baseUrl: string) => {
    const fallback = `${baseUrl}/images/og-sahakari-bazar.jpg`;
    if (typeof rawUrl !== 'string') return fallback;
    const trimmed = rawUrl.trim();
    if (!trimmed || trimmed.startsWith('data:')) return fallback;
    if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) return trimmed;
    if (trimmed.startsWith('/')) return `${baseUrl}${trimmed}`;
    return fallback;
  };

  const STATIC_PAGE_SEO: Record<string, { title: string; description: string; h1: string; body: string; noindex?: boolean }> = {
    '/': {
      title: 'सहकारी बजार नेपाल — Sahakari Bazar | Cooperative & Local Producer Marketplace Nepal',
      description: 'Sahakari Bazar Nepal — cooperative marketplace in Nepal connecting Nepal cooperatives, farmers, women entrepreneurs, producer groups, and local producers for agricultural products and B2B wholesale.',
      h1: 'सहकारी बजार नेपाल — Cooperative & Local Producer Marketplace in Nepal',
      body: 'सहकारी बजार नेपाल (sahakaribazar.com) नेपालभरका सहकारी संस्था, किसान, महिला उद्यमी, उत्पादक समूह र स्थानीय उत्पादकहरूलाई क्रेतासँग सिधै जोड्ने डिजिटल खुद्रा तथा थोक B2B बजार हो। Browse Nepal cooperatives, cooperative products, local Nepali goods, agricultural products in Nepal, and wholesale B2B suppliers.',
    },
    '/marketplace': {
      title: 'स्थानीय र कृषि उत्पादन बजार — Marketplace Nepal | Sahakari Bazar Nepal',
      description: 'नेपालभरका सहकारी संस्था, किसान, महिला उद्यमी र उत्पादक समूहहरूका कृषि तथा स्थानीय उत्पादनहरू। Browse local products, agricultural products in Nepal, and cooperative goods.',
      h1: 'सहकारी बजार — Local & Agricultural Products Marketplace in Nepal',
      body: 'नेपालभरका प्रमाणित सहकारी संस्था, कृषक समूह, महिला उद्यमी तथा घरैका उत्पादकहरूका कृषि, दुग्ध, चिया, मह, ढाका, अचार, गुन्द्रुक र हस्तकला उत्पादनहरू सिधै खरिद गर्नुहोस्। Direct retail and wholesale agricultural products from Nepali producers.',
    },
    '/cooperatives': {
      title: 'सहकारी र उत्पादक निर्देशिका — Cooperatives Directory Nepal | Sahakari Bazar',
      description: 'प्रदेश र जिल्लाअनुसार नेपालका सहकारी, किसान समूह, महिला उद्यमी र उत्पादकहरूको निर्देशिका। Directory of Nepal cooperatives, cooperative product suppliers, and producer groups.',
      h1: 'नेपालका सहकारी तथा उत्पादक निर्देशिका (Cooperative Suppliers Directory)',
      body: 'नेपालका दर्ता भएका सहकारी संस्था, कृषक समूह, महिला उत्पादक समूह, घरेलु उद्योग र घरमै उत्पादन गर्ने उद्यमीहरूको प्रदेश र जिल्लाअनुसारको निर्देशिका। Find verified cooperative product suppliers and local producers across Nepal.',
    },
    '/social-impact': {
      title: 'सहकारी सामाजिक योगदान अभिलेख — Cooperative Social Impact Registry | Sahakari Bazar Nepal',
      description: 'नेपालभरका सहकारी संस्था र उत्पादक समूहहरूले समुदायमा गरेका रक्तदान, स्वास्थ्य शिविर, छात्रवृत्ति, विपद् राहत, सरसफाइ र तालिमका स्व-घोषित सामाजिक योगदानहरू।',
      h1: 'सहकारी सामाजिक योगदान अभिलेख (Social Impact Registry)',
      body: 'सहकारीको सातौँ सिद्धान्त “समुदायप्रति चासो” अन्तर्गत नेपालका सहकारी तथा उत्पादक संस्थाहरूले स्व-घोषणा गरेका सामाजिक योगदानहरू प्रदेश, जिल्ला र विषयअनुसार एकै ठाउँमा हेर्नुहोस्।',
    },
    '/business': {
      title: 'थोक कृषि तथा B2B बजार — Wholesale B2B Marketplace Nepal | Sahakari Bazar',
      description: 'होटल, मार्ट र वितरकका लागि सहकारी र उत्पादकसँग सिधै थोक अर्डर र कोटेशन (RFQ)। B2B marketplace in Nepal for wholesale agricultural products and cooperative suppliers.',
      h1: 'थोक खरिद तथा B2B बजार (Wholesale Agricultural Products in Nepal)',
      body: 'होटल, रेस्टुरेन्ट, सुपरमार्केट र वितरकहरूले नेपालका सहकारी संस्था र उत्पादकहरूसँग सिधै थोक अर्डर, आधिकारिक कोटेशन (RFQ), मूल्य वार्ता र सामूहिक अर्डर गर्न सक्छन्। Connect directly with cooperative product suppliers in Nepal.',
    },
    '/register-cooperative': {
      title: 'पसल तथा उत्पादक दर्ता — Sell on Sahakari Bazar Nepal',
      description: 'सहकारी संस्था, किसान समूह, महिला उद्यमी वा घरेलु उत्पादकले मोबाइल OTP बाट निःशुल्क अनलाइन पसल खोल्नुहोस्। Register your cooperative or producer shop in Nepal.',
      h1: 'सहकारी, किसान, महिला उद्यमी वा घरेलु पसल दर्ता गर्नुहोस्',
      body: 'प्रारम्भिक निःशुल्क पहुँच (Early Access) अन्तर्गत सहकारी संस्था, कृषक समूह, महिला उद्यमी र घरैका उत्पादकहरूले मोबाइल OTP मार्फत छिट्टै अनलाइन पसल सुरु गर्न सक्छन्।',
    },
    '/track-order': {
      title: 'अर्डर ट्र्याक — Track Order | Sahakari Bazar Nepal',
      description: 'अर्डर नम्बर र सुरक्षित ट्र्याकिङ कोड प्रयोग गरी आफ्नो अर्डरको ताजा स्थिति हेर्नुहोस्।',
      h1: 'आफ्नो अर्डरको स्थिति ट्र्याक गर्नुहोस्',
      body: 'चेकआउट पूरा गर्दा प्राप्त अर्डर नम्बर र गोप्य सुरक्षा कोड प्रविष्ट गरी सामानको डेलिभरी अवस्था तुरुन्त जाँच्नुहोस्।',
      noindex: true,
    },
    '/about': {
      title: 'हाम्रो बारेमा — About Sahakari Bazar Nepal',
      description: 'Sahakari Bazar Nepal (सहकारी बजार नेपाल) — cooperative & local producer marketplace in Nepal for farmers, women entrepreneurs, cooperatives, and B2B wholesale trade.',
      h1: 'सहकारी बजार नेपालको बारेमा (About Sahakari Bazar Nepal)',
      body: 'सहकारी बजार नेपाल (sahakaribazar.com) नेपालका सहकारी संस्था, सहकारी सदस्य, कृषक समूह, महिला उद्यमी र घरमै उत्पादन गर्ने उत्पादकहरूलाई क्रेतासँग सिधै जोड्ने डिजिटल खुद्रा र B2B बजार हो। We build direct retail and wholesale agricultural market access for Nepali cooperatives and local producers.',
    },
    '/faq': {
      title: 'बारम्बार सोधिने प्रश्न (FAQ) — Sahakari Bazar Nepal',
      description: 'खाता नखोली खरिद, अर्डर ट्र्याक, सहकारी/उत्पादक दर्ता, र थोक B2B कोटेशन सम्बन्धी प्रश्नहरूको उत्तर। FAQs on buying and selling on Sahakari Bazar Nepal.',
      h1: 'बारम्बार सोधिने प्रश्नहरू (Frequently Asked Questions)',
      body: 'ग्राहकले अतिथि चेकआउटबाट खाता नखोली नै सामान किन्न र सुरक्षित कोडबाट ट्र्याक गर्न सक्छन्। किसान, महिला उद्यमी समूह, सहकारी र घरैका उत्पादकहरूले मोबाइल OTP बाट पसल खोल्न सक्छन्।',
    },
    '/terms': {
      title: 'प्रयोगका सर्तहरू — Terms of Service | Sahakari Bazar Nepal',
      description: 'सहकारी बजार नेपाल प्रयोग तथा विक्रेता/क्रेता आचारसंहिता र Early Access शुल्क नीति सम्बन्धी सर्तहरू।',
      h1: 'प्रयोगका सर्तहरू',
      body: 'हाल प्रारम्भिक निःशुल्क पहुँच (Early Access) मा दर्ता र आधारभूत प्रयोग निःशुल्क छ। भविष्यमा सशुल्क योजना लागू भएमा कम्तीमा ३० दिनअगाडि सूचना दिइनेछ।',
    },
    '/privacy': {
      title: 'गोपनीयता नीति — Privacy Policy | Sahakari Bazar Nepal',
      description: 'सहकारी बजार नेपालमा प्रयोगकर्ताको व्यक्तिगत विवरण, अर्डर डेटा, कुकी र सुरक्षा नीति।',
      h1: 'गोपनीयता नीति',
      body: 'हामी अर्डर, कोटेशन र प्रत्यक्ष संवाद सञ्चालनका लागि अत्यावश्यक विवरण मात्र सुरक्षित रूपमा संकलन गर्छौं।',
    },
  };

  const FAQ_PAGE_ITEMS: Array<{ q: string; a: string }> = [
    {
      q: 'के खाता नखोली नै सामान किन्न सकिन्छ?',
      a: 'हो, मज्जाले सकिन्छ। तपाईंले Guest Checkout बाट खाता नबनाई नै आफ्नो नाम, फोन नम्बर र ठेगाना भरेर अर्डर गर्न सक्नुहुन्छ। अर्डर गरिसकेपछि एउटा सुरक्षित कोड मिल्छ, जसबाट पछि सामान कहाँ पुग्यो भनेर सजिलै हेर्न सकिन्छ।',
    },
    {
      q: 'मैले गरेको अर्डर कहाँ पुग्यो भनेर कसरी हेर्ने?',
      a: 'अर्डर पूरा गर्दा स्क्रिनमा देखिने अर्डर नम्बर र तपाईंको अर्डर कहाँ पुग्यो भनेर हेर्ने सुरक्षित कोड प्रयोग गरेर "अर्डर ट्र्याक" पृष्ठबाट सिधै स्थिति जाँच्न सक्नुहुन्छ।',
    },
    {
      q: 'घरमै बनाइएका शुद्ध र स्थानीय वस्तु कसरी खोज्ने?',
      a: 'बजार पृष्ठमा रहेको "घरमै बनाइएका" बटन थिचेर अचार, मह, गुन्द्रुक, खाद्यान्न र हस्तकला जस्ता स्थानीय उत्पादकहरूले घरमै तयार पारेका वस्तुहरू एकै ठाउँमा हेर्न र किन्न सक्नुहुन्छ।',
    },
    {
      q: 'उत्पादनको उचित बजार मूल्य र विक्रेताको विश्वास कसरी जाँच्ने?',
      a: 'हामी आधिकारिक कृषि बजार सूचना प्रणाली (AMPIS) को सन्दर्भ लिङ्क उपलब्ध गराउँछौं। साथै हरेक पसलमा प्रमाणित संस्था, समूह वा फोन-प्रमाणित घरैको उत्पादक भन्ने स्पष्ट चिन्ह राखिएको हुन्छ।',
    },
    {
      q: 'के किसान वा घरमै उत्पादन गर्ने व्यक्तिले पनि पसल खोल्न सक्छन्?',
      a: 'हो, दर्ता भएका सहकारी मात्र होइन, कृषक समूह, महिला उद्यमी समूह, घरेलु उद्योग र घरमै उत्पादन गर्ने व्यक्तिहरूले पनि आफ्नो नाम र मोबाइल OTP मार्फत केही मिनेटमै अनलाइन पसल सुरु गर्न सक्छन्।',
    },
    {
      q: 'थोक अर्डर, कोटेशन र प्रत्यक्ष मोलमोलाइ कसरी गर्ने?',
      a: 'लगइन गरेपछि कुनै पनि उत्पादन वा पसल पृष्ठबाट सिधै थोक B2B अर्डर, आधिकारिक कोटेशन माग (RFQ), दरभाउ वार्ता वा विक्रेतासँग १:१ प्रत्यक्ष कुराकानी सुरु गर्न सकिन्छ।',
    },
    {
      q: 'पसल दर्ता भएपछि उत्पादन र अर्डर कहाँबाट व्यवस्थापन गर्ने?',
      a: 'लगइन गरेर आफ्नो Dashboard भित्रबाट नयाँ उत्पादनको फोटो र मूल्य थप्ने, आएको अर्डर हेर्ने, संस्थाको कागजात पूरा गर्ने र पसलको लिंक वा QR कोड बनाएर WhatsApp र Facebook मा सेयर गर्ने सबै काम गर्न सकिन्छ।',
    },
  ];

  const handleOgRequest = async (req: express.Request, res: express.Response) => {
    const baseUrl = resolvePublicBaseUrl(req).replace(/\/+$/, '') || 'https://sahakaribazar.com';
    const canonicalBase =
      baseUrl.includes('vercel.app') && !process.env.APP_URL && !process.env.NEXT_PUBLIC_APP_URL
        ? 'https://sahakaribazar.com'
        : baseUrl;
    const type = String(req.query.type || '');
    const slug = String(req.query.slug || '').trim();
    const rawPagePath = String(req.query.path || '').trim();
    const normalizedPagePath =
      rawPagePath.startsWith('/') ? rawPagePath.replace(/\/+$/, '') || '/' : `/${rawPagePath}`;

    let title = 'सहकारी बजार नेपाल — Sahakari Bazar Nepal';
    let description =
      'नेपालभरका सहकारी संस्था, कृषि उत्पादक, किसान, महिला उद्यमी तथा उत्पादक समूहहरूका स्थानीय वस्तु, सेवा र थोक B2B कारोबारको डिजिटल बजार।';
    let heading = title;
    let bodyText = description;
    let imageUrl = `${canonicalBase}/images/og-sahakari-bazar.jpg`;
    let canonicalUrl = `${canonicalBase}/`;
    let ogType = 'website';
    let httpStatus = 200;
    let extraMetaLines: string[] = [];
    let jsonLdBlocks: Array<Record<string, unknown>> = [];
    let extraBodyHtml = '';

    const sb = getSupabaseAdminClient();
    if (type === '404') {
      httpStatus = 404;
      title = 'पृष्ठ फेला परेन (404) — सहकारी बजार नेपाल';
      heading = 'यो पृष्ठ फेला परेन (Page Not Found)';
      bodyText = 'तपाईंले खोज्नुभएको ठेगाना उपलब्ध छैन वा हटाइएको छ। कृपया गृहपृष्ठ, बजार वा सहकारी निर्देशिकामा जानुहोस्।';
      canonicalUrl = `${canonicalBase}/`;
      extraMetaLines.push('<meta name="robots" content="noindex, follow" />');
    } else if (type === 'page') {
      const seo = STATIC_PAGE_SEO[normalizedPagePath];
      if (seo) {
        title = seo.title;
        description = seo.description;
        heading = seo.h1;
        bodyText = seo.body;
        canonicalUrl = `${canonicalBase}${normalizedPagePath}`;
        if (seo.noindex) {
          extraMetaLines.push('<meta name="robots" content="noindex, nofollow" />');
        }
        if (normalizedPagePath === '/') {
          jsonLdBlocks.push(
            {
              '@context': 'https://schema.org',
              '@type': 'Organization',
              name: 'Sahakari Bazar Nepal',
              alternateName: ['सहकारी बजार नेपाल', 'Sahakari Bazar', 'Sahakari Bajar Nepal', 'Coop Market Nepal'],
              url: `${canonicalBase}/`,
              logo: `${canonicalBase}/apple-touch-icon.png`,
              description,
              areaServed: { '@type': 'Country', name: 'Nepal' },
            },
            {
              '@context': 'https://schema.org',
              '@type': 'WebSite',
              name: 'Sahakari Bazar Nepal',
              alternateName: 'सहकारी बजार नेपाल',
              url: `${canonicalBase}/`,
              inLanguage: ['ne-NP', 'en-US'],
              potentialAction: {
                '@type': 'SearchAction',
                target: `${canonicalBase}/marketplace?q={search_term_string}`,
                'query-input': 'required name=search_term_string',
              },
            }
          );
        } else {
          jsonLdBlocks.push({
            '@context': 'https://schema.org',
            '@type': 'WebPage',
            url: canonicalUrl,
            name: title,
            description,
            inLanguage: ['ne-NP', 'en-US'],
            isPartOf: { '@type': 'WebSite', name: 'Sahakari Bazar Nepal', url: `${canonicalBase}/` },
          });
        }
        if (normalizedPagePath === '/faq') {
          jsonLdBlocks.push({
            '@context': 'https://schema.org',
            '@type': 'FAQPage',
            mainEntity: FAQ_PAGE_ITEMS.map((item) => ({
              '@type': 'Question',
              name: item.q,
              acceptedAnswer: {
                '@type': 'Answer',
                text: item.a,
              },
            })),
          });
          extraBodyHtml = `<section aria-label="Frequently Asked Questions">${FAQ_PAGE_ITEMS.map(
            (item) => `<article><h2>${escapeHtml(item.q)}</h2><p>${escapeHtml(item.a)}</p></article>`
          ).join('')}</section>`;
        }

        // Inject real, published database links on key discovery pages so crawlers can reach every store & product
        if (sb && ['/', '/marketplace', '/cooperatives', '/business'].includes(normalizedPagePath)) {
          try {
            const { data: activeSubs } = await sb
              .from('subscriptions')
              .select('cooperative_id')
              .in('status', ['trial', 'active'])
              .gt('ends_at', new Date().toISOString());
            const activeIds = Array.from(
              new Set((activeSubs || []).map((r: { cooperative_id: string }) => String(r.cooperative_id)))
            );
            if (activeIds.length > 0) {
              const includeStores = true;
              const includeProducts = normalizedPagePath !== '/cooperatives';
              const [sRes, pRes] = await Promise.all([
                includeStores
                  ? sb
                      .from('cooperatives')
                      .select('slug, name_ne, name_en, district, stores!inner(store_name_ne, store_name_en, is_published)')
                      .in('id', activeIds)
                      .in('status', LIVE_COOP_STATUSES)
                      .is('deleted_at', null)
                      .eq('stores.is_published', true)
                      .limit(30)
                  : Promise.resolve({ data: [] }),
                includeProducts
                  ? sb
                      .from('products')
                      .select('slug, name_ne, name_en, price_npr, discount_price_npr, unit_label_ne, b2b_enabled, cooperatives!inner(status, deleted_at)')
                      .in('cooperative_id', activeIds)
                      .eq('status', 'published')
                      .is('deleted_at', null)
                      .eq('is_prohibited', false)
                      .in('cooperatives.status', LIVE_COOP_STATUSES)
                      .is('cooperatives.deleted_at', null)
                      .limit(40)
                  : Promise.resolve({ data: [] }),
              ]);

              const sections: string[] = [];
              const storesList = (sRes.data || []) as Array<Record<string, unknown>>;
              if (storesList.length > 0) {
                const items = storesList
                  .map((s) => {
                    const st = (Array.isArray(s.stores) ? s.stores[0] : s.stores) as Record<string, unknown> | null;
                    const label = String(st?.store_name_ne || s.name_ne || st?.store_name_en || s.name_en || s.slug);
                    const enLabel = String(st?.store_name_en || s.name_en || '');
                    const loc = s.district ? ` (${String(s.district)})` : '';
                    return `<li><a href="${canonicalBase}/store/${encodeURIComponent(String(s.slug))}">${escapeHtml(label)}${enLabel && enLabel !== label ? ` — ${escapeHtml(enLabel)}` : ''}</a>${escapeHtml(loc)}</li>`;
                  })
                  .join('');
                sections.push(`<section><h2>Active Cooperatives &amp; Local Producers</h2><ul>${items}</ul></section>`);
              }

              const prodsList = (pRes.data || []) as Array<Record<string, unknown>>;
              const filteredProds =
                normalizedPagePath === '/business' ? prodsList.filter((p) => Boolean(p.b2b_enabled)) : prodsList;
              if (filteredProds.length > 0) {
                const items = filteredProds
                  .map((p) => {
                    const label = String(p.name_ne || p.name_en || p.slug);
                    const enLabel = String(p.name_en || '');
                    const amt = Number(p.discount_price_npr || p.price_npr || 0);
                    const priceText = amt > 0 ? ` — NPR ${amt}${p.unit_label_ne ? ` / ${String(p.unit_label_ne)}` : ''}` : '';
                    return `<li><a href="${canonicalBase}/product/${encodeURIComponent(String(p.slug))}">${escapeHtml(label)}${enLabel && enLabel !== label ? ` (${escapeHtml(enLabel)})` : ''}</a>${escapeHtml(priceText)}</li>`;
                  })
                  .join('');
                sections.push(
                  `<section><h2>${normalizedPagePath === '/business' ? 'Wholesale (B2B) Products' : 'Published Local & Agricultural Products'}</h2><ul>${items}</ul></section>`
                );
              }
              if (sections.length > 0) {
                extraBodyHtml = `${extraBodyHtml}${sections.join('')}`;
              }
            }
          } catch {
            // Non-blocking SEO link enrichment
          }
        }
      } else {
        httpStatus = 404;
        title = 'पृष्ठ फेला परेन (404) — सहकारी बजार नेपाल';
        heading = 'यो पृष्ठ फेला परेन (Page Not Found)';
        bodyText = 'तपाईंले खोज्नुभएको पृष्ठ उपलब्ध छैन।';
        extraMetaLines.push('<meta name="robots" content="noindex, follow" />');
      }
    } else if (sb && slug) {
      if (type === 'store') {
        canonicalUrl = `${canonicalBase}/store/${encodeURIComponent(slug)}`;
        const { data: coop } = await sb
          .from('cooperatives')
          .select('name_ne, name_en, district, province, municipality, logo_url, status, deleted_at, stores!inner(store_name_ne, store_name_en, tagline_ne, tagline_en, intro_ne, banner_url, logo_url, is_published)')
          .eq('slug', slug)
          .in('status', LIVE_COOP_STATUSES)
          .is('deleted_at', null)
          .maybeSingle();

        const store = coop ? (Array.isArray(coop.stores) ? coop.stores[0] : coop.stores) as Record<string, unknown> | null : null;
        if (coop && store && store.is_published) {
          const storeName = String(store.store_name_ne || coop.name_ne || store.store_name_en || coop.name_en);
          const storeNameEn = String(store.store_name_en || coop.name_en || storeName);
          title = `${storeName} — सहकारी बजार नेपाल`;
          heading = storeName;
          const locationParts = [coop.municipality, coop.district, coop.province].filter(Boolean).join(', ');
          const rawDesc =
            store.tagline_ne ||
            store.tagline_en ||
            `${coop.name_ne}${locationParts ? ` (${locationParts})` : ''} का प्रमाणित स्थानीय तथा अर्गानिक उत्पादनहरू सिधै खरिद गर्नुहोस्।`;
          description = String(rawDesc).slice(0, 160);
          bodyText = String(store.intro_ne || rawDesc);
          const candidateImg =
            (store.banner_url && store.banner_url !== '/images/hero-nepal-cooperative.jpg' ? store.banner_url : null) ||
            (store.logo_url && store.logo_url !== '/images/hero-nepal-cooperative.jpg' ? store.logo_url : null) ||
            (coop.logo_url && coop.logo_url !== '/images/hero-nepal-cooperative.jpg' ? coop.logo_url : null);
          imageUrl = resolveOgImageUrl(candidateImg, canonicalBase);
          jsonLdBlocks.push(
            {
              '@context': 'https://schema.org',
              '@type': 'Store',
              name: storeName,
              alternateName: storeNameEn !== storeName ? storeNameEn : undefined,
              description,
              url: canonicalUrl,
              image: imageUrl,
              address: {
                '@type': 'PostalAddress',
                addressLocality: coop.district || undefined,
                addressRegion: coop.province || undefined,
                addressCountry: 'NP',
              },
            },
            {
              '@context': 'https://schema.org',
              '@type': 'BreadcrumbList',
              itemListElement: [
                { '@type': 'ListItem', position: 1, name: 'Home', item: `${canonicalBase}/` },
                { '@type': 'ListItem', position: 2, name: 'Cooperatives', item: `${canonicalBase}/cooperatives` },
                { '@type': 'ListItem', position: 3, name: storeName, item: canonicalUrl },
              ],
            }
          );
        } else {
          const redirectTarget = await resolveStoreSlugRedirect(sb, slug);
          if (redirectTarget) {
            return res.redirect(301, `/store/${encodeURIComponent(redirectTarget)}`);
          }
          httpStatus = 404;
          title = 'पसल फेला परेन — सहकारी बजार नेपाल';
          heading = 'पसल फेला परेन';
          bodyText = 'यो पसल हाल उपलब्ध छैन वा हटाइएको छ।';
          extraMetaLines.push('<meta name="robots" content="noindex, follow" />');
        }
      } else if (type === 'product') {
        canonicalUrl = `${canonicalBase}/product/${encodeURIComponent(slug)}`;
        const { data: prod } = await sb
          .from('products')
          .select('name_ne, name_en, seo_title_ne, seo_title_en, seo_meta_description_ne, seo_meta_description_en, short_description_ne, short_description_en, description_ne, description_en, price_npr, discount_price_npr, unit_label_ne, unit_label_en, stock_quantity, status, deleted_at, is_prohibited, product_images(image_url, is_primary, sort_order), cooperatives!inner(slug, name_ne, name_en, district, status, deleted_at, stores!inner(store_name_ne, store_name_en, is_published))')
          .eq('slug', slug)
          .eq('status', 'published')
          .is('deleted_at', null)
          .eq('is_prohibited', false)
          .maybeSingle();

        const coop = prod ? (Array.isArray(prod.cooperatives) ? prod.cooperatives[0] : prod.cooperatives) as Record<string, unknown> | null : null;
        const store = coop ? (Array.isArray(coop.stores) ? coop.stores[0] : coop.stores) as Record<string, unknown> | null : null;
        if (prod && coop && isCoopLiveStatus(String(coop.status || '')) && !coop.deleted_at && store?.is_published) {
          const activePrice = prod.discount_price_npr && Number(prod.discount_price_npr) > 0 ? Number(prod.discount_price_npr) : Number(prod.price_npr);
          const storeName = String(store.store_name_ne || coop.name_ne || 'सहकारी बजार नेपाल');
          const storeSlug = String(coop.slug || '');
          const unitNe = String(prod.unit_label_ne || prod.unit_label_en || '');
          const prodNameNe = String(prod.name_ne || prod.name_en);
          const prodNameEn = String(prod.name_en || prodNameNe);
          const customSeoTitle = String(prod.seo_title_ne || prod.seo_title_en || '').trim();
          title = customSeoTitle || `${prodNameNe} (रु. ${activePrice}${unitNe ? `/${unitNe}` : ''}) — ${storeName}`;
          heading = prodNameNe;
          const descCandidate =
            prod.seo_meta_description_ne ||
            prod.seo_meta_description_en ||
            prod.short_description_ne ||
            prod.description_ne ||
            prod.short_description_en ||
            `${storeName} बाट प्रमाणित ${prodNameNe} सिधै अर्डर गर्नुहोस्।`;
          description = String(descCandidate).trim().slice(0, 160);
          bodyText = `${prodNameNe} (${prodNameEn}) — मूल्य: रु. ${activePrice}${unitNe ? ` / ${unitNe}` : ''} · विक्रेता: ${storeName}${coop.district ? ` (${String(coop.district)})` : ''}। ${String(prod.description_ne || descCandidate)}`;
          const imgs = (prod.product_images as Array<{ image_url: string; is_primary?: boolean; sort_order?: number }>) || [];
          const sortedImgs = [...imgs].sort((a, b) => (Boolean(b.is_primary) ? 1 : 0) - (Boolean(a.is_primary) ? 1 : 0));
          imageUrl = resolveOgImageUrl(sortedImgs[0]?.image_url, canonicalBase);
          ogType = 'product';
          const inStock = prod.stock_quantity === null || prod.stock_quantity === undefined || Number(prod.stock_quantity) > 0;
          jsonLdBlocks.push(
            {
              '@context': 'https://schema.org',
              '@type': 'Product',
              name: prodNameNe,
              alternateName: prodNameEn !== prodNameNe ? prodNameEn : undefined,
              description,
              image: [imageUrl],
              url: canonicalUrl,
              brand: {
                '@type': 'Organization',
                name: storeName,
              },
              offers: {
                '@type': 'Offer',
                url: canonicalUrl,
                priceCurrency: 'NPR',
                price: activePrice,
                itemCondition: 'https://schema.org/NewCondition',
                availability: inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
                seller: {
                  '@type': 'Organization',
                  name: storeName,
                  url: storeSlug ? `${canonicalBase}/store/${encodeURIComponent(storeSlug)}` : `${canonicalBase}/cooperatives`,
                },
              },
            },
            {
              '@context': 'https://schema.org',
              '@type': 'BreadcrumbList',
              itemListElement: [
                { '@type': 'ListItem', position: 1, name: 'Home', item: `${canonicalBase}/` },
                { '@type': 'ListItem', position: 2, name: 'Marketplace', item: `${canonicalBase}/marketplace` },
                { '@type': 'ListItem', position: 3, name: prodNameNe, item: canonicalUrl },
              ],
            }
          );
          extraMetaLines.push(
            `<meta property="product:price:amount" content="${activePrice}" />`,
            '<meta property="product:price:currency" content="NPR" />'
          );
        } else {
          httpStatus = 404;
          title = 'उत्पादन फेला परेन — सहकारी बजार नेपाल';
          heading = 'उत्पादन फेला परेन';
          bodyText = 'यो उत्पादन हाल उपलब्ध छैन वा हटाइएको छ।';
          extraMetaLines.push('<meta name="robots" content="noindex, follow" />');
        }
      } else if (type === 'social_impact') {
        const allItems = await listAllSocialContributions(sb);
        const found = allItems.find((i) => matchesSocialIdentifier(i.id, slug) && i.status === 'published');
        if (found) {
          const [enriched] = await enrichWithCooperativeInfo(sb, [found]);
          const orgName = enriched.cooperative_name_ne || enriched.cooperative_name_en || 'सहकारी संस्था';
          canonicalUrl = `${canonicalBase}/si/${encodeURIComponent(getSocialShareCode(enriched.id))}`;
          ogType = 'article';
          title = `${enriched.title} — ${orgName} | सहकारी बजार नेपाल`;
          const statsBits: string[] = [];
          if (enriched.beneficiaries_count && enriched.beneficiaries_count > 0) {
            statsBits.push(`लाभान्वित: ${enriched.beneficiaries_count}`);
          }
          if (enriched.estimated_amount_npr && enriched.estimated_amount_npr > 0) {
            statsBits.push(`अनुमानित योगदान: रू. ${Math.round(enriched.estimated_amount_npr).toLocaleString('en-IN')}`);
          }
          const locText = [enriched.venue, enriched.municipality, enriched.district].filter(Boolean).join(', ');
          const metaPrefix = [orgName, locText, enriched.activity_date, enriched.event_time, ...statsBits]
            .filter(Boolean)
            .join(' · ');
          description = `${metaPrefix} — ${enriched.description}`.slice(0, 260);
          heading = enriched.title;
          bodyText = `${metaPrefix}। ${enriched.description}`;
          if (enriched.poster_cache_url) {
            imageUrl = resolveOgImageUrl(enriched.poster_cache_url, canonicalBase);
          } else if (enriched.poster_banner_url) {
            imageUrl = resolveOgImageUrl(enriched.poster_banner_url, canonicalBase);
          } else if (enriched.photos && enriched.photos[0]) {
            imageUrl = resolveOgImageUrl(enriched.photos[0], canonicalBase);
          } else if (enriched.cooperative_logo_url) {
            imageUrl = resolveOgImageUrl(enriched.cooperative_logo_url, canonicalBase);
          }
          jsonLdBlocks.push(
            {
              '@context': 'https://schema.org',
              '@type': 'Article',
              headline: enriched.title,
              description,
              datePublished: enriched.declared_at || enriched.created_at,
              dateModified: enriched.updated_at,
              image: [imageUrl],
              author: {
                '@type': 'Organization',
                name: orgName,
                url: enriched.cooperative_slug
                  ? `${canonicalBase}/store/${encodeURIComponent(enriched.cooperative_slug)}`
                  : canonicalBase,
              },
              publisher: {
                '@type': 'Organization',
                name: 'सहकारी बजार नेपाल — Sahakari Bazar Nepal',
                url: canonicalBase,
              },
              mainEntityOfPage: canonicalUrl,
            },
            {
              '@context': 'https://schema.org',
              '@type': 'BreadcrumbList',
              itemListElement: [
                { '@type': 'ListItem', position: 1, name: 'Home', item: `${canonicalBase}/` },
                { '@type': 'ListItem', position: 2, name: 'Social Impact', item: `${canonicalBase}/social-impact` },
                { '@type': 'ListItem', position: 3, name: enriched.title, item: canonicalUrl },
              ],
            }
          );
          extraMetaLines.push(
            '<meta property="article:section" content="Social Impact" />',
            `<meta property="article:published_time" content="${escapeHtml(enriched.declared_at || enriched.created_at)}" />`
          );
        } else {
          httpStatus = 404;
          title = 'सामाजिक योगदान अभिलेख फेला परेन — सहकारी बजार नेपाल';
          heading = 'अभिलेख फेला परेन';
          bodyText = 'यो सामाजिक योगदान विवरण हाल उपलब्ध छैन वा हटाइएको छ।';
          extraMetaLines.push('<meta name="robots" content="noindex, follow" />');
        }
      }
    }

    const jsonLdHtml = jsonLdBlocks
      .map((block) => `<script type="application/ld+json">${JSON.stringify(block).replace(/</g, '\\u003c')}</script>`)
      .join('\n    ');

    const html = `<!doctype html>
<html lang="ne">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeHtml(description)}" />
    <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />
    <link rel="alternate" type="text/plain" href="${canonicalBase}/llms.txt" title="LLM Context" />
    ${extraMetaLines.join('\n    ')}
    <meta property="og:type" content="${ogType}" />
    <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />
    <meta property="og:locale" content="ne_NP" />
    <meta property="og:locale:alternate" content="en_US" />
    <meta property="og:site_name" content="सहकारी बजार नेपाल — Sahakari Bazar Nepal" />
    <meta property="og:title" content="${escapeHtml(title)}" />
    <meta property="og:description" content="${escapeHtml(description)}" />
    <meta property="og:image" content="${escapeHtml(imageUrl)}" />
    <meta property="og:image:secure_url" content="${escapeHtml(imageUrl)}" />
    <meta property="og:image:alt" content="${escapeHtml(title)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtml(title)}" />
    <meta name="twitter:description" content="${escapeHtml(description)}" />
    <meta name="twitter:image" content="${escapeHtml(imageUrl)}" />
    ${jsonLdHtml}
  </head>
  <body>
    <header>
      <nav aria-label="Main navigation">
        <a href="${canonicalBase}/">सहकारी बजार नेपाल</a> |
        <a href="${canonicalBase}/marketplace">बजार</a> |
        <a href="${canonicalBase}/cooperatives">सहकारी तथा उत्पादक निर्देशिका</a> |
        <a href="${canonicalBase}/social-impact">सामाजिक योगदान</a> |
        <a href="${canonicalBase}/business">थोक (B2B)</a> |
        <a href="${canonicalBase}/register-cooperative">पसल दर्ता</a> |
        <a href="${canonicalBase}/about">हाम्रो बारेमा</a> |
        <a href="${canonicalBase}/faq">FAQ</a>
      </nav>
    </header>
    <main>
      <article>
        <h1>${escapeHtml(heading)}</h1>
        <p>${escapeHtml(bodyText)}</p>
        <p><img src="${escapeHtml(imageUrl)}" alt="${escapeHtml(heading)}" /></p>
        <p><a href="${escapeHtml(canonicalUrl)}">${escapeHtml(title)}</a></p>
      </article>
      ${extraBodyHtml}
    </main>
    <footer>
      <a href="${canonicalBase}/sitemap.xml">Sitemap</a> |
      <a href="${canonicalBase}/llms.txt">llms.txt</a> |
      <a href="${canonicalBase}/terms">Terms</a> |
      <a href="${canonicalBase}/privacy">Privacy</a>
    </footer>
  </body>
</html>`;

    res.status(httpStatus);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=300');
    res.send(html);
  };

  app.get('/api/og', handleOgRequest);
  app.use((req, res, next) => {
    if (req.query.__og === '1') {
      void handleOgRequest(req, res);
      return;
    }
    next();
  });

  // Dynamic SEO Sitemap & Robots.txt backed by Supabase PostgreSQL
  app.get('/robots.txt', (req, res) => {
    const baseUrl = resolvePublicBaseUrl(req).replace(/\/+$/, '') || 'https://sahakaribazar.com';
    const canonicalBase =
      baseUrl.includes('vercel.app') && !process.env.APP_URL && !process.env.NEXT_PUBLIC_APP_URL
        ? 'https://sahakaribazar.com'
        : baseUrl;
    const sharedRules = [
      'Allow: /',
      'Allow: /cooperatives',
      'Allow: /social-impact',
      'Allow: /si/',
      'Disallow: /cooperative$',
      'Disallow: /cooperative/',
      'Disallow: /super-admin$',
      'Disallow: /super-admin/',
      'Disallow: /member-portal$',
      'Disallow: /member-portal/',
      'Disallow: /member-join/',
      'Disallow: /api/',
    ];
    res.type('text/plain').send(
      [
        'User-agent: *',
        ...sharedRules,
        '',
        'User-agent: GPTBot',
        ...sharedRules,
        '',
        'User-agent: OAI-SearchBot',
        ...sharedRules,
        '',
        'User-agent: ChatGPT-User',
        ...sharedRules,
        '',
        'User-agent: ClaudeBot',
        ...sharedRules,
        '',
        'User-agent: PerplexityBot',
        ...sharedRules,
        '',
        'User-agent: Google-Extended',
        ...sharedRules,
        '',
        'User-agent: Applebot',
        ...sharedRules,
        '',
        `Sitemap: ${canonicalBase}/sitemap.xml`,
        '',
      ].join('\n')
    );
  });

  app.get('/sitemap.xml', async (req, res) => {
    const baseUrl = resolvePublicBaseUrl(req).replace(/\/+$/, '') || 'https://sahakaribazar.com';
    const canonicalBase =
      baseUrl.includes('vercel.app') && !process.env.APP_URL && !process.env.NEXT_PUBLIC_APP_URL
        ? 'https://sahakaribazar.com'
        : baseUrl;

    const toLastMod = (raw: unknown): string | null => {
      if (typeof raw !== 'string' || !raw.trim()) return null;
      const d = new Date(raw);
      return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
    };

    const entries: Array<{ path: string; lastmod?: string | null }> = [
      { path: '/' },
      { path: '/cooperatives' },
      { path: '/social-impact' },
      { path: '/marketplace' },
      { path: '/business' },
      { path: '/register-cooperative' },
      { path: '/about' },
      { path: '/faq' },
      { path: '/terms' },
      { path: '/privacy' },
    ];

    const sb = getSupabaseAdminClient();
    if (sb) {
      const { data: activeSubs } = await sb
        .from('subscriptions')
        .select('cooperative_id')
        .in('status', ['trial', 'active'])
        .gt('ends_at', new Date().toISOString());
      const activeIds = Array.from(new Set((activeSubs || []).map((r: { cooperative_id: string }) => String(r.cooperative_id))));

      if (activeIds.length > 0) {
        const [sRes, pRes] = await Promise.all([
          sb
            .from('cooperatives')
            .select('slug, updated_at, stores!inner(is_published, updated_at)')
            .in('id', activeIds)
            .in('status', LIVE_COOP_STATUSES)
            .is('deleted_at', null)
            .eq('stores.is_published', true),
          sb
            .from('products')
            .select('slug, updated_at, cooperatives!inner(status, deleted_at)')
            .in('cooperative_id', activeIds)
            .eq('status', 'published')
            .is('deleted_at', null)
            .eq('is_prohibited', false)
            .in('cooperatives.status', LIVE_COOP_STATUSES)
            .is('cooperatives.deleted_at', null),
        ]);
        for (const s of (sRes.data || []) as Array<{ slug: string; updated_at?: string; stores?: { updated_at?: string } | Array<{ updated_at?: string }> }>) {
          const st = Array.isArray(s.stores) ? s.stores[0] : s.stores;
          entries.push({
            path: `/store/${encodeURIComponent(s.slug)}`,
            lastmod: toLastMod(st?.updated_at || s.updated_at),
          });
        }
        for (const p of (pRes.data || []) as Array<{ slug: string; updated_at?: string }>) {
          entries.push({
            path: `/product/${encodeURIComponent(p.slug)}`,
            lastmod: toLastMod(p.updated_at),
          });
        }
      }

      try {
        const socialItems = await listAllSocialContributions(sb);
        for (const item of socialItems.filter((i) => i.status === 'published').slice(0, 500)) {
          entries.push({
            path: `/si/${encodeURIComponent(getSocialShareCode(item.id))}`,
            lastmod: toLastMod(item.updated_at || item.activity_date),
          });
        }
      } catch {
        // Non-blocking for sitemap generation
      }
    }

    const escapeXml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries
      .map((e) => {
        const locTag = `<loc>${escapeXml(`${canonicalBase}${e.path}`)}</loc>`;
        const modTag = e.lastmod ? `<lastmod>${e.lastmod}</lastmod>` : '';
        return `  <url>${locTag}${modTag}</url>`;
      })
      .join('\n')}\n</urlset>`;
    res.type('application/xml').send(xml);
  });

  const buildLlmsText = async (canonicalBase: string, full: boolean): Promise<string> => {
    let storeLines: string[] = [];
    let productLines: string[] = [];
    let districtLines: string[] = [];
    const sb = getSupabaseAdminClient();
    if (sb) {
      const { data: activeSubs } = await sb
        .from('subscriptions')
        .select('cooperative_id')
        .in('status', ['trial', 'active'])
        .gt('ends_at', new Date().toISOString());
      const activeIds = Array.from(new Set((activeSubs || []).map((r: { cooperative_id: string }) => String(r.cooperative_id))));

      if (activeIds.length > 0) {
        const [sRes, pRes] = await Promise.all([
          sb
            .from('cooperatives')
            .select('slug, name_en, name_ne, district, province, stores!inner(tagline_en, tagline_ne, is_published)')
            .in('id', activeIds)
            .in('status', LIVE_COOP_STATUSES)
            .is('deleted_at', null)
            .eq('stores.is_published', true)
            .limit(full ? 120 : 40),
          sb
            .from('products')
            .select('slug, name_en, name_ne, short_description_en, short_description_ne, price_npr, discount_price_npr, unit_label_en, unit_label_ne, cooperatives!inner(slug, name_en, name_ne, district, status, deleted_at)')
            .in('cooperative_id', activeIds)
            .eq('status', 'published')
            .is('deleted_at', null)
            .eq('is_prohibited', false)
            .in('cooperatives.status', LIVE_COOP_STATUSES)
            .is('cooperatives.deleted_at', null)
            .limit(full ? 200 : 60),
        ]);
        storeLines = (sRes.data || []).map((s: Record<string, unknown>) => {
          const slug = String(s.slug || '');
          const name = String(s.name_en || s.name_ne || slug);
          const nameNe = s.name_ne && s.name_ne !== name ? ` / ${String(s.name_ne)}` : '';
          const loc = [s.district, s.province].filter(Boolean).join(', ');
          const storeObj = Array.isArray(s.stores) ? s.stores[0] : s.stores;
          const tagline = full && storeObj && typeof storeObj === 'object'
            ? String((storeObj as Record<string, unknown>).tagline_en || (storeObj as Record<string, unknown>).tagline_ne || '').trim()
            : '';
          return `- [${name}${full ? nameNe : ''}](${canonicalBase}/store/${slug})${loc ? ` (${loc})` : ''}${tagline ? ` — ${tagline}` : ''}`;
        });
        const uniqueDistricts = Array.from(
          new Set((sRes.data || []).map((s: { district?: string | null }) => String(s.district || '').trim()).filter(Boolean))
        );
        districtLines = uniqueDistricts.map(
          (dist) => `- [${dist}](${canonicalBase}/marketplace?district=${encodeURIComponent(dist)})`
        );
        productLines = (pRes.data || []).map((p: Record<string, unknown>) => {
          const slug = String(p.slug || '');
          const name = String(p.name_en || p.name_ne || slug);
          const unit = String(p.unit_label_en || p.unit_label_ne || '');
          const amt = Number(p.discount_price_npr || p.price_npr || 0);
          const price = amt > 0 ? ` — NPR ${amt}${unit ? ` / ${unit}` : ''}` : '';
          const coopObj = Array.isArray(p.cooperatives) ? p.cooperatives[0] : p.cooperatives;
          const sellerName = full && coopObj && typeof coopObj === 'object'
            ? String((coopObj as Record<string, unknown>).name_en || (coopObj as Record<string, unknown>).name_ne || '')
            : '';
          const shortDesc = full
            ? String(p.short_description_en || p.short_description_ne || '').trim().slice(0, 140)
            : '';
          return `- [${name}](${canonicalBase}/product/${slug})${price}${sellerName ? ` · Seller: ${sellerName}` : ''}${shortDesc ? ` — ${shortDesc}` : ''}`;
        });
      }
    }

    const lines = [
      '# Sahakari Bazar Nepal (सहकारी बजार नेपाल)',
      '',
      '> Also known as Sahakari Bajar, Sahakari Bajaar, Coop Bazar Nepal, Coop Market Nepal, and Coop Mart Nepal. Sahakari Bazar Nepal is a cooperative and local producer marketplace in Nepal connecting registered cooperatives, coop members, farmers, women entrepreneurs, producer groups, cottage industries, and home-based producers directly with retail shoppers and B2B wholesale buyers for Nepali agricultural and local products.',
      '',
      '## Key Capabilities',
      '- Direct retail checkout (guest checkout supported) with NPR pricing and token-based order tracking.',
      '- B2B marketplace in Nepal for wholesale agricultural products, Request for Quotation (RFQ), price negotiations, and collaborative Group Orders across multiple cooperative product suppliers.',
      '- Welcomes Nepal cooperatives, farmers, women entrepreneurs, community producer groups, and phone-verified home-based individual producers.',
      '- Free during Early Access (with at least 30 days advance notice before any future paid plan).',
      '- Bilingual platform in Nepali (नेपाली) and English.',
      '- Official reference links to Nepal wholesale agricultural market prices (AMPIS Nepal) and Department of Cooperatives (deoc.gov.np).',
      '',
      '## Main Pages',
      `- [Home](${canonicalBase}/): Overview of Sahakari Bazar Nepal — cooperative and local producer marketplace in Nepal.`,
      `- [Marketplace](${canonicalBase}/marketplace): Browse verified Nepali cooperative products, agricultural products in Nepal, and local producer goods.`,
      `- [Homemade Local Goods](${canonicalBase}/marketplace?orgType=home_based_producer): Discover authentic goods made by home-based individual producers.`,
      `- [Cooperatives Directory](${canonicalBase}/cooperatives): Explore Nepal cooperatives, cooperative product suppliers, producer groups, and home producers by province and district.`,
      `- [Social Impact Registry](${canonicalBase}/social-impact): Self-announced community contributions by Nepal cooperatives (blood donation, scholarships, relief, environment, training).`,
      `- [B2B Wholesale & Business Buyers](${canonicalBase}/business): Wholesale agricultural products, bulk ordering, RFQ quotations, and direct supplier negotiation.`,
      `- [Register Organization or Home Shop](${canonicalBase}/register-cooperative): Fast mobile-OTP onboarding for cooperatives, farms, women entrepreneurs, groups, and home-based producers.`,
      `- [About](${canonicalBase}/about): Mission and platform overview.`,
      `- [FAQ](${canonicalBase}/faq): Answers on buying, guest checkout, B2B quotations, and seller registration.`,
      `- [Privacy Policy](${canonicalBase}/privacy): Data protection and cookie practices.`,
      `- [Terms of Service](${canonicalBase}/terms): Marketplace usage terms.`,
      '',
      ...(full
        ? [
            '## Frequently Asked Questions (Summary)',
            '- Can buyers purchase without an account? Yes, Guest Checkout supports ordering with a name, phone number, address, and a secret order tracking token.',
            '- Can farmers or home-based producers sell online? Yes, individual home producers, women’s groups, and registered cooperatives can open a shop in minutes using mobile OTP. No registration number is required for home producers.',
            '- Are there platform fees right now? Registration and core use are free during Early Access. At least 30 days advance notice will be given before any future fee.',
            '- How do B2B buyers place wholesale orders? Sign in to request formal quotations (RFQ), negotiate rates, or place collaborative Group Orders directly with verified sellers.',
            '',
          ]
        : []),
      ...(districtLines.length > 0 ? ['## Browse by Active District', ...districtLines, ''] : []),
      ...(storeLines.length > 0 ? ['## Active Storefronts', ...storeLines, ''] : []),
      ...(productLines.length > 0 ? ['## Featured Published Products', ...productLines, ''] : []),
      '## Machine-Readable Resources',
      `- [Sitemap](${canonicalBase}/sitemap.xml)`,
      `- [llms.txt](${canonicalBase}/llms.txt)`,
      `- [llms-full.txt](${canonicalBase}/llms-full.txt)`,
      '',
    ];

    return lines.join('\n');
  };

  // Dynamic AI-readable summaries (llmstxt.org) for GEO / generative search discovery
  app.get('/llms.txt', async (req, res) => {
    const baseUrl = resolvePublicBaseUrl(req).replace(/\/+$/, '') || 'https://sahakaribazar.com';
    const canonicalBase =
      baseUrl.includes('vercel.app') && !process.env.APP_URL && !process.env.NEXT_PUBLIC_APP_URL
        ? 'https://sahakaribazar.com'
        : baseUrl;
    const text = await buildLlmsText(canonicalBase, false);
    res.type('text/plain; charset=utf-8').send(text);
  });

  app.get('/llms-full.txt', async (req, res) => {
    const baseUrl = resolvePublicBaseUrl(req).replace(/\/+$/, '') || 'https://sahakaribazar.com';
    const canonicalBase =
      baseUrl.includes('vercel.app') && !process.env.APP_URL && !process.env.NEXT_PUBLIC_APP_URL
        ? 'https://sahakaribazar.com'
        : baseUrl;
    const text = await buildLlmsText(canonicalBase, true);
    res.type('text/plain; charset=utf-8').send(text);
  });

  return app;
}
