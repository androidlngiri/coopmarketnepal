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
import { getSupabaseAdminClient, verifySupabaseConnection } from './supabase-admin.ts';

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
  app.use('/api/coop-dashboard', coopDashboardRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/notifications', notificationsRouter);
  app.use('/api/b2b', b2bRouter);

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

  const handleOgRequest = async (req: express.Request, res: express.Response) => {
    const baseUrl = resolvePublicBaseUrl(req);
    const type = String(req.query.type || '');
    const slug = String(req.query.slug || '').trim();

    let title = 'सहकारी बजार नेपाल — Sahakari Bazar Nepal';
    let description =
      'नेपालभरका सहकारी संस्था, कृषि उत्पादक, किसान, महिला उद्यमी तथा उत्पादक समूहहरूका स्थानीय वस्तु, सेवा र थोक B2B कारोबारको डिजिटल बजार।';
    let imageUrl = `${baseUrl}/images/og-sahakari-bazar.jpg`;
    let canonicalUrl = `${baseUrl}/`;
    let ogType = 'website';

    const sb = getSupabaseAdminClient();
    if (sb && slug) {
      if (type === 'store') {
        canonicalUrl = `${baseUrl}/store/${encodeURIComponent(slug)}`;
        const { data: coop } = await sb
          .from('cooperatives')
          .select('name_ne, name_en, district, province, logo_url, status, deleted_at, stores!inner(store_name_ne, store_name_en, tagline_ne, tagline_en, banner_url, logo_url, is_published)')
          .eq('slug', slug)
          .eq('status', 'approved')
          .is('deleted_at', null)
          .maybeSingle();

        const store = coop ? (Array.isArray(coop.stores) ? coop.stores[0] : coop.stores) as Record<string, unknown> | null : null;
        if (coop && store && store.is_published) {
          const storeName = String(store.store_name_ne || coop.name_ne || store.store_name_en || coop.name_en);
          title = `${storeName} — सहकारी बजार नेपाल`;
          const rawDesc =
            store.tagline_ne ||
            store.tagline_en ||
            `${coop.name_ne} (${coop.district}, ${coop.province}) का प्रमाणित स्थानीय तथा अर्गानिक उत्पादनहरू सिधै खरिद गर्नुहोस्।`;
          description = String(rawDesc).slice(0, 160);
          const candidateImg =
            (store.banner_url && store.banner_url !== '/images/hero-nepal-cooperative.jpg' ? store.banner_url : null) ||
            (store.logo_url && store.logo_url !== '/images/hero-nepal-cooperative.jpg' ? store.logo_url : null) ||
            (coop.logo_url && coop.logo_url !== '/images/hero-nepal-cooperative.jpg' ? coop.logo_url : null);
          imageUrl = resolveOgImageUrl(candidateImg, baseUrl);
        }
      } else if (type === 'product') {
        canonicalUrl = `${baseUrl}/product/${encodeURIComponent(slug)}`;
        const { data: prod } = await sb
          .from('products')
          .select('name_ne, name_en, short_description_ne, description_ne, price_npr, discount_price_npr, unit_label_ne, status, deleted_at, is_prohibited, product_images(image_url, is_primary, sort_order), cooperatives!inner(name_ne, status, deleted_at, stores!inner(store_name_ne, is_published))')
          .eq('slug', slug)
          .eq('status', 'published')
          .is('deleted_at', null)
          .eq('is_prohibited', false)
          .maybeSingle();

        const coop = prod ? (Array.isArray(prod.cooperatives) ? prod.cooperatives[0] : prod.cooperatives) as Record<string, unknown> | null : null;
        const store = coop ? (Array.isArray(coop.stores) ? coop.stores[0] : coop.stores) as Record<string, unknown> | null : null;
        if (prod && coop && coop.status === 'approved' && !coop.deleted_at && store?.is_published) {
          const activePrice = prod.discount_price_npr && Number(prod.discount_price_npr) > 0 ? prod.discount_price_npr : prod.price_npr;
          const storeName = String(store.store_name_ne || coop.name_ne || 'सहकारी बजार नेपाल');
          title = `${prod.name_ne} (रु. ${activePrice}/${prod.unit_label_ne}) — ${storeName}`;
          description = String(prod.short_description_ne || prod.description_ne || `${storeName} बाट प्रमाणित ${prod.name_ne} सिधै अर्डर गर्नुहोस्।`).slice(0, 160);
          const imgs = (prod.product_images as Array<{ image_url: string; is_primary?: boolean; sort_order?: number }>) || [];
          const sortedImgs = [...imgs].sort((a, b) => (Boolean(b.is_primary) ? 1 : 0) - (Boolean(a.is_primary) ? 1 : 0));
          imageUrl = resolveOgImageUrl(sortedImgs[0]?.image_url, baseUrl);
          ogType = 'product';
        }
      }
    }

    const html = `<!doctype html>
<html lang="ne">
  <head>
    <meta charset="UTF-8" />
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeHtml(description)}" />
    <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />
    <meta property="og:type" content="${ogType}" />
    <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />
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
  </head>
  <body>
    <p><a href="${escapeHtml(canonicalUrl)}">${escapeHtml(title)}</a></p>
  </body>
</html>`;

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
    res.type('text/plain').send(
      [
        'User-agent: *',
        'Allow: /',
        'Allow: /cooperatives',
        'Disallow: /cooperative$',
        'Disallow: /cooperative/',
        'Disallow: /super-admin$',
        'Disallow: /super-admin/',
        'Disallow: /api/',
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

    let storeSlugs: string[] = [];
    let productSlugs: string[] = [];
    let activeDistricts: string[] = [];
    let categorySlugs: string[] = [];
    const sb = getSupabaseAdminClient();
    if (sb) {
      const [{ data: activeSubs }, { data: catsData }] = await Promise.all([
        sb
          .from('subscriptions')
          .select('cooperative_id')
          .in('status', ['trial', 'active'])
          .gt('ends_at', new Date().toISOString()),
        sb.from('global_categories').select('slug').eq('is_active', true),
      ]);
      categorySlugs = (catsData || []).map((c: { slug: string }) => c.slug).filter(Boolean);
      const activeIds = Array.from(new Set((activeSubs || []).map((r: { cooperative_id: string }) => String(r.cooperative_id))));

      if (activeIds.length > 0) {
        const [sRes, pRes] = await Promise.all([
          sb
            .from('cooperatives')
            .select('slug, district, stores!inner(is_published)')
            .in('id', activeIds)
            .eq('status', 'approved')
            .is('deleted_at', null)
            .eq('stores.is_published', true),
          sb
            .from('products')
            .select('slug, cooperatives!inner(status, deleted_at)')
            .in('cooperative_id', activeIds)
            .eq('status', 'published')
            .is('deleted_at', null)
            .eq('is_prohibited', false)
            .eq('cooperatives.status', 'approved')
            .is('cooperatives.deleted_at', null),
        ]);
        storeSlugs = (sRes.data || []).map((s: { slug: string }) => s.slug);
        activeDistricts = Array.from(
          new Set(
            (sRes.data || [])
              .map((s: { district?: string | null }) => String(s.district || '').trim())
              .filter(Boolean)
          )
        );
        productSlugs = (pRes.data || []).map((p: { slug: string }) => p.slug);
      }
    }

    const urls = [
      '/',
      '/cooperatives',
      '/marketplace',
      '/marketplace?orgType=home_based_producer',
      '/business',
      '/register-cooperative',
      '/track-order',
      '/about',
      '/faq',
      '/terms',
      '/privacy',
      ...categorySlugs.map((slug) => `/marketplace?category=${encodeURIComponent(slug)}`),
      ...activeDistricts.map((dist) => `/marketplace?district=${encodeURIComponent(dist)}`),
      ...storeSlugs.map((slug) => `/store/${slug}`),
      ...productSlugs.map((slug) => `/product/${slug}`),
    ];

    const escapeXml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
      .map((u) => `  <url><loc>${escapeXml(`${canonicalBase}${u}`)}</loc></url>`)
      .join('\n')}\n</urlset>`;
    res.type('application/xml').send(xml);
  });

  // Dynamic AI-readable summary (llmstxt.org) for GEO / generative search discovery
  app.get('/llms.txt', async (req, res) => {
    const baseUrl = resolvePublicBaseUrl(req).replace(/\/+$/, '') || 'https://sahakaribazar.com';
    const canonicalBase =
      baseUrl.includes('vercel.app') && !process.env.APP_URL && !process.env.NEXT_PUBLIC_APP_URL
        ? 'https://sahakaribazar.com'
        : baseUrl;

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
            .select('slug, name_en, name_ne, district, stores!inner(is_published)')
            .in('id', activeIds)
            .eq('status', 'approved')
            .is('deleted_at', null)
            .eq('stores.is_published', true)
            .limit(40),
          sb
            .from('products')
            .select('slug, name_en, name_ne, price_npr, discount_price_npr, unit_label_en, unit_label_ne, cooperatives!inner(name_en, status, deleted_at)')
            .in('cooperative_id', activeIds)
            .eq('status', 'published')
            .is('deleted_at', null)
            .eq('is_prohibited', false)
            .eq('cooperatives.status', 'approved')
            .is('cooperatives.deleted_at', null)
            .limit(60),
        ]);
        storeLines = (sRes.data || []).map((s: { slug: string; name_en?: string; name_ne?: string; district?: string }) => {
          const name = s.name_en || s.name_ne || s.slug;
          const dist = s.district ? ` (${s.district})` : '';
          return `- [${name}](${canonicalBase}/store/${s.slug})${dist}`;
        });
        const uniqueDistricts = Array.from(
          new Set((sRes.data || []).map((s: { district?: string | null }) => String(s.district || '').trim()).filter(Boolean))
        );
        districtLines = uniqueDistricts.map(
          (dist) => `- [${dist}](${canonicalBase}/marketplace?district=${encodeURIComponent(dist)})`
        );
        productLines = (pRes.data || []).map(
          (p: {
            slug: string;
            name_en?: string;
            name_ne?: string;
            price_npr?: number;
            discount_price_npr?: number | null;
            unit_label_en?: string | null;
            unit_label_ne?: string | null;
          }) => {
            const name = p.name_en || p.name_ne || p.slug;
            const unit = p.unit_label_en || p.unit_label_ne || '';
            const amt = p.discount_price_npr || p.price_npr;
            const price = amt ? ` — NPR ${amt}${unit ? ` / ${unit}` : ''}` : '';
            return `- [${name}](${canonicalBase}/product/${p.slug})${price}`;
          }
        );
      }
    }

    const lines = [
      '# Sahakari Bazar Nepal (सहकारी बजार नेपाल)',
      '',
      '> Sahakari Bazar Nepal is Nepal’s digital retail and B2B marketplace connecting registered cooperatives, farmers’ groups, women’s producer groups, cottage industries, and home-based individual producers directly with buyers across Nepal.',
      '',
      '## Key Capabilities',
      '- Direct retail checkout (guest checkout supported) with NPR pricing and token-based order tracking.',
      '- B2B bulk ordering, Request for Quotation (RFQ), price negotiations, and collaborative Group Orders across multiple cooperatives.',
      '- Welcomes formal cooperatives, community groups, and phone-verified home-based individual producers.',
      '- Bilingual platform in Nepali (नेपाली) and English.',
      '- Daily official reference links to Nepal wholesale agricultural market prices (AMPIS Nepal).',
      '',
      '## Main Pages',
      `- [Home](${canonicalBase}/): Overview of Sahakari Bazar Nepal.`,
      `- [Marketplace](${canonicalBase}/marketplace): Browse verified Nepali cooperative, group, and home-based products.`,
      `- [Homemade Local Goods](${canonicalBase}/marketplace?orgType=home_based_producer): Discover authentic goods made by home-based individual producers.`,
      `- [Cooperatives Directory](${canonicalBase}/cooperatives): Explore registered cooperatives, producer groups, and home producers by province and district.`,
      `- [Register Organization or Home Shop](${canonicalBase}/register-cooperative): Fast mobile-OTP onboarding for cooperatives, farms, groups, and home-based producers.`,
      `- [Track Order](${canonicalBase}/track-order): Track retail orders securely.`,
      `- [About](${canonicalBase}/about): Mission and platform overview.`,
      `- [FAQ](${canonicalBase}/faq): Answers on buying, guest checkout, B2B quotations, and seller registration.`,
      `- [Privacy Policy](${canonicalBase}/privacy): Data protection and cookie practices.`,
      `- [Terms of Service](${canonicalBase}/terms): Marketplace usage terms.`,
      '',
      ...(districtLines.length > 0 ? ['## Browse by Active District', ...districtLines, ''] : []),
      ...(storeLines.length > 0 ? ['## Active Storefronts', ...storeLines, ''] : []),
      ...(productLines.length > 0 ? ['## Featured Published Products', ...productLines, ''] : []),
      '## Sitemap',
      `- ${canonicalBase}/sitemap.xml`,
      '',
    ];

    res.type('text/plain; charset=utf-8').send(lines.join('\n'));
  });

  return app;
}
