import { useEffect, useState } from 'react';
import {
  Bell,
  Facebook,
  Globe,
  Home,
  Mail,
  MapPin,
  MessageCircle,
  MessageSquare,
  PackageCheck,
  Phone,
  QrCode,
  Quote,
  Scale,
  Share2,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { getTrustBadge } from '../../shared/organization-types';
import { useApp } from '../context/AppContext';
import { apiFetch, safeExternalUrl, toNepalWhatsAppUrl } from '../lib/utils';
import { trackPlatformEvent } from '../lib/analytics';
import { formatNPR } from '../lib/bs-date';
import { COOP_TYPES, labelFor } from '../lib/i18n';
import { SafeImage } from '../components/SafeImage';
import { ProductCard, type ProductRecord } from '../components/ProductCard';
import { B2BQuickActionModal, type B2BActionMode } from '../components/b2b/B2BQuickActionModal';
import { ShopShareQrModal } from '../components/coop/ShopShareQrModal';
import { SocialShareWidget } from '../components/SocialShareWidget';
import { StoreSocialImpactSection } from '../components/coop/StoreSocialImpactSection';
import { Button } from '../components/ui/button';

interface StorePayload {
  cooperative: {
    id: string;
    slug: string;
    name_ne: string;
    name_en: string;
    cooperative_type?: string | null;
    registration_number: string;
    registration_authority: string;
    registration_date_bs: string;
    province: string;
    district: string;
    municipality: string;
    ward_number: string;
    tole_address: string;
    contact_phone: string;
    contact_email: string;
    whatsapp_number?: string | null;
    website_url?: string | null;
    facebook_url?: string | null;
    production_capacity?: string | null;
    products_summary?: string | null;
    authorized_rep_name?: string | null;
    authorized_rep_designation?: string | null;
    org_metadata_json?: Record<string, unknown> | null;
    logo_url?: string | null;
    status?: string | null;
  };
  store: {
    store_name_ne: string;
    store_name_en: string;
    tagline_ne: string;
    tagline_en: string;
    theme_key: string;
    primary_color: string;
    accent_color: string;
    font_key: string;
    logo_url: string;
    banner_url: string;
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
    sections: Array<{ id: string; type: string; visible: boolean; title_ne: string; title_en: string }>;
  };
  coopCategories: Array<{ id: string; name_ne: string; name_en: string }>;
  members?: Array<{
    id: string;
    name_ne: string;
    name_en: string;
    ward_or_village?: string | null;
    district?: string | null;
    bio_ne?: string | null;
    bio_en?: string | null;
    photo_url?: string | null;
  }>;
  deliveryConfig: {
    default_fee_npr: number;
    free_delivery_threshold_npr: number;
    minimum_order_npr: number;
    pickup_enabled: number;
    pickup_address_ne: string;
    delivery_areas: string[];
  } | null;
  products: ProductRecord[];
  subscriptionActive?: boolean;
  subscriptionStatus?: string | null;
  subscriptionEndsAt?: string | null;
}

export function StorefrontPage({ slug }: { slug: string }) {
  const { lang, navigate } = useApp();
  const [data, setData] = useState<StorePayload | null>(null);
  const [error, setError] = useState('');
  const [selectedCat, setSelectedCat] = useState<string>('all');
  const [selectedMemberId, setSelectedMemberId] = useState<string>(() => {
    try {
      return new URLSearchParams(window.location.search).get('member') || '';
    } catch {
      return '';
    }
  });
  const [b2bMode, setB2bMode] = useState<B2BActionMode | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const isPreview = window.location.search.includes('preview=1');
  const isFromQr = window.location.search.includes('src=qr');

  useEffect(() => {
    setError('');
    apiFetch<StorePayload & { redirected_to_slug?: string }>(
      `/api/public/stores/${slug}${isPreview ? '?preview=1' : ''}`
    ).then((res) => {
      if (res.ok) {
        if (res.data.redirected_to_slug && res.data.redirected_to_slug !== slug) {
          window.history.replaceState(
            null,
            '',
            `/store/${encodeURIComponent(res.data.redirected_to_slug)}${window.location.search}`
          );
        }
        setData(res.data);
        if (!isPreview && res.data.cooperative?.id) {
          trackPlatformEvent({
            eventType: 'store_view',
            cooperativeId: res.data.cooperative.id,
          });
        }
        const sName = res.data.store?.store_name_ne || res.data.cooperative?.name_ne || res.data.store?.store_name_en;
        if (sName) document.title = `${sName} — सहकारी बजार नेपाल`;
      } else setError(res.error || 'Store not found');
    });
  }, [slug, isPreview]);

  useEffect(() => {
    if (!data?.cooperative) return;
    const c = data.cooperative;
    const s = data.store;
    const sName =
      lang === 'ne'
        ? s?.store_name_ne || c.name_ne || s?.store_name_en || c.name_en
        : s?.store_name_en || c.name_en || s?.store_name_ne || c.name_ne;
    const sDesc =
      (lang === 'ne' ? s?.tagline_ne || s?.intro_ne : s?.tagline_en || s?.intro_en) ||
      `${sName} — ${c.district ? `${c.district}, ` : ''}Nepal`;
    const rawLogo = c.logo_url || s?.banner_url || `${window.location.origin}/images/og-sahakari-bazar.jpg`;
    const absLogo = rawLogo.startsWith('http') ? rawLogo : `${window.location.origin}${rawLogo.startsWith('/') ? '' : '/'}${rawLogo}`;
    const sNameAlt =
      lang === 'ne'
        ? s?.store_name_en || c.name_en || ''
        : s?.store_name_ne || c.name_ne || '';
    const pageTitle = `${sName} — सहकारी बजार नेपाल`;
    const pageDesc = String(sDesc).slice(0, 160);
    const canonicalUrl = `${window.location.origin}/store/${encodeURIComponent(c.slug || slug)}`;

    const setMeta = (attr: 'name' | 'property', key: string, content: string) => {
      if (!content) return;
      let el = document.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.setAttribute('content', content);
    };

    document.title = pageTitle;
    setMeta('name', 'description', pageDesc);
    setMeta('name', 'robots', 'index, follow');
    setMeta('property', 'og:type', 'website');
    setMeta('property', 'og:title', pageTitle);
    setMeta('property', 'og:description', pageDesc);
    setMeta('property', 'og:image', absLogo);
    setMeta('property', 'og:url', canonicalUrl);
    setMeta('name', 'twitter:title', pageTitle);
    setMeta('name', 'twitter:description', pageDesc);
    setMeta('name', 'twitter:image', absLogo);

    const scriptId = 'ld-json-store';
    document.getElementById(scriptId)?.remove();
    const script = document.createElement('script');
    script.id = scriptId;
    script.type = 'application/ld+json';
    script.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'Store',
          name: sName,
          ...(sNameAlt && sNameAlt !== sName ? { alternateName: sNameAlt } : {}),
          description: String(sDesc).slice(0, 260),
          url: canonicalUrl,
          image: absLogo,
          address: {
            '@type': 'PostalAddress',
            addressLocality: c.district || undefined,
            addressRegion: c.province || undefined,
            addressCountry: 'NP',
          },
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            {
              '@type': 'ListItem',
              position: 1,
              name: lang === 'ne' ? 'गृहपृष्ठ' : 'Home',
              item: `${window.location.origin}/`,
            },
            {
              '@type': 'ListItem',
              position: 2,
              name: lang === 'ne' ? 'सहकारी निर्देशिका' : 'Cooperatives',
              item: `${window.location.origin}/cooperatives`,
            },
            {
              '@type': 'ListItem',
              position: 3,
              name: sName,
              item: canonicalUrl,
            },
          ],
        },
      ],
    });
    document.head.appendChild(script);
    return () => {
      document.getElementById(scriptId)?.remove();
    };
  }, [data, lang, slug]);

  if (error) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-20 text-center space-y-4">
        <h1 className="font-display text-2xl font-bold text-[#18181B]">{error}</h1>
        <div className="flex flex-wrap justify-center gap-3">
          <Button onClick={() => navigate('/cooperatives')}>
            {lang === 'ne' ? 'संस्था तथा समूह निर्देशिका' : 'Back to Directory'}
          </Button>
          <Button variant="outline" onClick={() => navigate('/marketplace')}>
            {lang === 'ne' ? 'बजार हेर्नुहोस्' : 'Browse Marketplace'}
          </Button>
          <Button variant="ghost" onClick={() => navigate('/')}>
            {lang === 'ne' ? 'गृहपृष्ठ' : 'Home'}
          </Button>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-12 space-y-6">
        <div className="h-64 rounded-xl bg-[#F3F4F6] animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-72 rounded-xl bg-[#F3F4F6] animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  const { cooperative, store, products, coopCategories, deliveryConfig } = data;
  const primaryColor = store.primary_color || '#0F6B46';
  const accentColor = store.accent_color || '#0F6B46';

  const themeStyles: Record<
    string,
    { pageSurface: string; cardBorder: string; subtleBg: string; heroAccentBg: string }
  > = {
    himalayan_stone: {
      pageSurface: 'bg-transparent',
      cardBorder: 'border-[#E5E7EB]',
      subtleBg: 'bg-[#F3F4F6]',
      heroAccentBg: 'bg-white',
    },
    ilam_emerald: {
      pageSurface: 'bg-[#F3F7F4]/60 rounded-2xl',
      cardBorder: 'border-[#CFE0D4]',
      subtleBg: 'bg-[#E9F2EC]',
      heroAccentBg: 'bg-white',
    },
    palpa_crimson: {
      pageSurface: 'bg-[#FDF6F6]/70 rounded-2xl',
      cardBorder: 'border-[#EAD6D6]',
      subtleBg: 'bg-[#F7ECEC]',
      heroAccentBg: 'bg-white',
    },
    mustang_slate: {
      pageSurface: 'bg-[#F1F5F9]/75 rounded-2xl',
      cardBorder: 'border-[#CBD5E1]',
      subtleBg: 'bg-[#E2E8F0]',
      heroAccentBg: 'bg-white',
    },
  };
  const activeTheme = themeStyles[store.theme_key] || themeStyles.himalayan_stone;

  const fontFamilies: Record<string, { body: string; heading: string }> = {
    noto_jakarta: {
      body: '"Noto Sans Devanagari", "Plus Jakarta Sans", system-ui, sans-serif',
      heading: '"Noto Serif Devanagari", "Fraunces", Georgia, serif',
    },
    serif_editorial: {
      body: '"Noto Serif Devanagari", "Fraunces", Georgia, serif',
      heading: '"Noto Serif Devanagari", "Fraunces", Georgia, serif',
    },
    modern_outfit: {
      body: '"Plus Jakarta Sans", "Noto Sans Devanagari", system-ui, sans-serif',
      heading: '"Plus Jakarta Sans", "Noto Sans Devanagari", system-ui, sans-serif',
    },
  };
  const activeFont = fontFamilies[store.font_key] || fontFamilies.noto_jakarta;

  const activeMember = selectedMemberId
    ? (data.members || []).find((m) => m.id === selectedMemberId) || null
    : null;

  const filteredProducts = products.filter((p: ProductRecord & { coop_category_id?: string; producer_member_id?: string | null }) => {
    if (selectedCat !== 'all' && p.coop_category_id !== selectedCat) return false;
    if (selectedMemberId && p.producer_member_id !== selectedMemberId) return false;
    return true;
  });

  const visibleSections =
    store.sections && store.sections.length > 0
      ? store.sections.filter((s) => s.visible)
      : [
          { id: 'hero', type: 'hero', visible: true, title_ne: '', title_en: '' },
          { id: 'notice', type: 'notice', visible: true, title_ne: '', title_en: '' },
          { id: 'featured_products', type: 'featured_products', visible: true, title_ne: 'उत्पादन तथा सेवाहरू', title_en: 'Products & Services' },
          { id: 'about', type: 'about', visible: true, title_ne: 'हाम्रो परिचय', title_en: 'About' },
        ];

  const cleanWebsite = safeExternalUrl(cooperative.website_url);
  const cleanFacebook = safeExternalUrl(cooperative.facebook_url);
  const waHref = toNepalWhatsAppUrl(cooperative.whatsapp_number);
  const regParts = [cooperative.registration_number, cooperative.registration_authority].filter(Boolean);
  const footerText = lang === 'ne' ? store.footer_text_ne || store.footer_text_en : store.footer_text_en || store.footer_text_ne;
  const trustBadge = getTrustBadge(cooperative);
  const isHomeSeller = trustBadge.tier === 'home_producer';
  const homeStory = lang === 'ne' ? store.intro_ne || store.tagline_ne : store.intro_en || store.tagline_en;

  return (
    <div
      className={`max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-12 ${activeTheme.pageSurface}`}
      style={{ fontFamily: activeFont.body }}
    >
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-[#4B5563] -mb-6">
        <button type="button" onClick={() => navigate('/')} className="hover:text-[#18181B] hover:underline cursor-pointer">
          {lang === 'ne' ? 'गृहपृष्ठ' : 'Home'}
        </button>
        <span aria-hidden="true">/</span>
        <button type="button" onClick={() => navigate('/cooperatives')} className="hover:text-[#18181B] hover:underline cursor-pointer">
          {lang === 'ne' ? 'संस्था निर्देशिका' : 'Directory'}
        </button>
        <span aria-hidden="true">/</span>
        <span className="text-[#18181B] font-medium truncate max-w-[220px]">
          {lang === 'ne' ? store.store_name_ne : store.store_name_en}
        </span>
      </nav>
      {data.subscriptionActive === false && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs sm:text-sm flex flex-wrap items-center justify-between gap-3">
          <span>
            {lang === 'ne'
              ? '⚠️ यो सहकारी पसलको सदस्यता अवधि समाप्त भइसकेको छ। अरू ग्राहकले सेयर लिङ्क खोल्दा "सदस्यता निष्क्रिय" देखिनेछ — कृपया नवीकरण गर्नुहोस्।'
              : '⚠️ This cooperative’s subscription has expired. Public visitors cannot open shared links until it is renewed.'}
          </span>
          <Button size="sm" onClick={() => navigate('/cooperative?tab=billing')}>
            {lang === 'ne' ? 'सदस्यता नवीकरण गर्नुहोस्' : 'Renew Subscription'}
          </Button>
        </div>
      )}
      {isPreview && (
        <div className="p-3 rounded-lg bg-[#0C2E22] text-white text-xs flex items-center justify-between">
          <span>{lang === 'ne' ? 'पसल मस्यौदा पूर्वावलोकन मोड (Draft Preview)' : 'Store Builder Draft Preview Mode'}</span>
          <button type="button" onClick={() => navigate('/cooperative')} className="underline cursor-pointer">
            {lang === 'ne' ? 'ड्यासबोर्डमा फर्कनुहोस्' : 'Return to Dashboard'}
          </button>
        </div>
      )}
      {isFromQr && !isPreview && (
        <div className="p-3.5 rounded-xl bg-[#E8F4EE] border border-[#B6DCC9] text-[#0C2E22] text-xs sm:text-sm flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 font-medium">
            <QrCode className="w-4 h-4 text-[#0F6B46] shrink-0" />
            {lang === 'ne'
              ? 'QR स्क्यानबाट स्वागत छ! मनपर्ने वस्तु छानेर लगइन/OTP बिना सिधै गेस्ट अर्डर गर्नुहोस्।'
              : 'Welcome via QR! Add products to cart and place an express guest order with zero signup.'}
          </span>
        </div>
      )}

      {visibleSections.map((sec) => {
        if (sec.type === 'hero') {
          return (
            <section
              key={sec.id}
              className={`${activeTheme.heroAccentBg} border ${activeTheme.cardBorder} rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch`}
            >
              <div className="lg:col-span-6 p-6 sm:p-10 flex flex-col justify-center space-y-4">
                <div className="flex items-center gap-3">
                  <SafeImage
                    src={store.logo_url || cooperative.logo_url}
                    alt={lang === 'ne' ? store.store_name_ne : store.store_name_en}
                    variant="store"
                    compact
                    lang={lang}
                    className={`w-16 h-16 rounded-xl border ${activeTheme.cardBorder} bg-white shrink-0`}
                  />
                  <div>
                    <p className="text-xs text-[#1F2937]">{lang === 'ne' ? cooperative.name_ne : cooperative.name_en}</p>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs mt-0.5">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-semibold ${trustBadge.className}`}
                      >
                        {trustBadge.tier === 'home_producer' ? (
                          <Home className="w-3 h-3 shrink-0" />
                        ) : trustBadge.tier === 'community_group' ? (
                          <Users className="w-3 h-3 shrink-0" />
                        ) : (
                          <ShieldCheck className="w-3 h-3 shrink-0" />
                        )}
                        <span>{lang === 'ne' ? trustBadge.labelNe : trustBadge.labelEn}</span>
                      </span>
                      {cooperative.cooperative_type && (
                        <>
                          <span className="text-[#4B5563]">·</span>
                          <button
                            type="button"
                            onClick={() => navigate(`/cooperatives?type=${encodeURIComponent(cooperative.cooperative_type || '')}`)}
                            className="text-[#1F2937] hover:text-[#0F6B46] hover:underline cursor-pointer"
                          >
                            {labelFor(COOP_TYPES, cooperative.cooperative_type, lang)}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
                <h1
                  className="text-3xl sm:text-4xl font-bold text-[#18181B]"
                  style={{ fontFamily: activeFont.heading }}
                >
                  {lang === 'ne' ? store.store_name_ne : store.store_name_en}
                </h1>
                <p className="text-base text-[#1F2937]">{lang === 'ne' ? store.tagline_ne : store.tagline_en}</p>
                <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-[#1F2937] pt-1">
                  {(cooperative.municipality || cooperative.district) && (
                    <button
                      type="button"
                      onClick={() =>
                        navigate(`/cooperatives?q=${encodeURIComponent(cooperative.district || cooperative.municipality || '')}`)
                      }
                      className="inline-flex items-center gap-1 hover:text-[#1D4E89] hover:underline cursor-pointer"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      {[
                        cooperative.municipality
                          ? cooperative.ward_number
                            ? `${cooperative.municipality}-${cooperative.ward_number}`
                            : cooperative.municipality
                          : '',
                        cooperative.district,
                      ]
                        .filter(Boolean)
                        .join(', ')}
                    </button>
                  )}
                  {cooperative.contact_phone && (
                    <a href={`tel:${cooperative.contact_phone}`} className="inline-flex items-center gap-1 tabular-nums hover:text-[#18181B]">
                      <Phone className="w-3.5 h-3.5" />
                      {cooperative.contact_phone}
                    </a>
                  )}
                  {cooperative.contact_email && (
                    <a href={`mailto:${cooperative.contact_email}`} className="inline-flex items-center gap-1 hover:text-[#18181B]">
                      <Mail className="w-3.5 h-3.5" />
                      {cooperative.contact_email}
                    </a>
                  )}
                  {waHref && (
                    <a
                      href={waHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 hover:underline"
                      style={{ color: accentColor }}
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      WhatsApp
                    </a>
                  )}
                  {cleanFacebook && (
                    <a
                      href={cleanFacebook}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 hover:text-[#18181B] hover:underline"
                    >
                      <Facebook className="w-3.5 h-3.5" />
                      Facebook
                    </a>
                  )}
                  {cleanWebsite && (
                    <a
                      href={cleanWebsite}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 hover:text-[#18181B] hover:underline"
                    >
                      <Globe className="w-3.5 h-3.5" />
                      {lang === 'ne' ? 'वेबसाइट' : 'Website'}
                    </a>
                  )}
                </div>

                {/* Direct B2B Action Bar */}
                <div className={`pt-3 border-t ${activeTheme.cardBorder} flex flex-wrap gap-2`}>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setB2bMode('quotation')}
                    style={{ backgroundColor: primaryColor, borderColor: primaryColor }}
                  >
                    <Quote className="w-3.5 h-3.5" />
                    {lang === 'ne' ? 'कोटेशन माग्नुहोस्' : 'Request Quote'}
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => setB2bMode('bulk_order')}>
                    <PackageCheck className="w-3.5 h-3.5" />
                    {lang === 'ne' ? 'थोक अर्डर' : 'Bulk Order'}
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => setB2bMode('negotiation')}>
                    <Scale className="w-3.5 h-3.5" />
                    {lang === 'ne' ? 'मूल्य वार्ता' : 'Negotiate'}
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => setB2bMode('chat')}>
                    <MessageSquare className="w-3.5 h-3.5" />
                    {lang === 'ne' ? '१:१ च्याट' : '1:1 Chat'}
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => setShareOpen(true)}>
                    <Share2 className="w-3.5 h-3.5 text-[#0F6B46]" />
                    {lang === 'ne' ? 'सेयर / QR' : 'Share / QR'}
                  </Button>
                </div>
              </div>
              <div className={`lg:col-span-6 min-h-[260px] ${activeTheme.subtleBg}`}>
                <SafeImage
                  src={store.banner_url}
                  alt={lang === 'ne' ? store.store_name_ne : store.store_name_en}
                  className="w-full h-full object-cover"
                />
              </div>
            </section>
          );
        }

        if (sec.type === 'notice' && (store.notice_ne || store.notice_en)) {
          return (
            <section
              key={sec.id}
              className={`p-4 rounded-xl border ${activeTheme.cardBorder} bg-white flex items-start gap-3`}
            >
              <Bell className="w-5 h-5 shrink-0 mt-0.5" style={{ color: primaryColor }} />
              <div className="text-sm text-[#18181B]">
                <span className="font-semibold mr-2">
                  {lang === 'ne' ? 'सूचना:' : 'Notice:'}
                </span>
                {lang === 'ne' ? store.notice_ne : store.notice_en}
              </div>
            </section>
          );
        }

        if (sec.type === 'featured_products') {
          return (
            <section key={sec.id} className="space-y-6">
              <div className={`flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b ${activeTheme.cardBorder} pb-4`}>
                <h2 className="text-2xl font-bold text-[#18181B]" style={{ fontFamily: activeFont.heading }}>
                  {lang === 'ne' ? sec.title_ne || 'वस्तु तथा सेवाहरू' : sec.title_en || 'Products & Services'}
                </h2>
                {coopCategories.length > 0 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto">
                    <button
                      type="button"
                      onClick={() => setSelectedCat('all')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                        selectedCat === 'all' ? 'text-white' : `${activeTheme.subtleBg} text-[#1F2937]`
                      }`}
                      style={selectedCat === 'all' ? { backgroundColor: primaryColor } : undefined}
                    >
                      {lang === 'ne' ? 'सबै' : 'All'}
                    </button>
                    {coopCategories.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setSelectedCat(c.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                          selectedCat === c.id ? 'text-white' : `${activeTheme.subtleBg} text-[#1F2937]`
                        }`}
                        style={selectedCat === c.id ? { backgroundColor: primaryColor } : undefined}
                      >
                        {lang === 'ne' ? c.name_ne : c.name_en}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {isHomeSeller && (
                <div className="rounded-xl border border-[#FED7AA] bg-[#FFF7ED] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start gap-3">
                  <div className="w-9 h-9 rounded-lg bg-white border border-[#FED7AA] text-[#9A3412] flex items-center justify-center shrink-0">
                    <Home className="w-4 h-4" />
                  </div>
                  <div className="space-y-1 min-w-0">
                    <p className="text-xs font-bold text-[#9A3412]">
                      {lang === 'ne' ? 'मेरो घरको कथा · घरमै बनाइएको' : 'Our Home Story · Made With Care'}
                    </p>
                    {homeStory ? (
                      <p className="text-sm text-[#431407] leading-relaxed">{homeStory}</p>
                    ) : null}
                    <p className="text-[13px] text-[#7C2D12]">
                      {lang === 'ne'
                        ? 'घरमै तयार पारिएका ताजा खाद्य वस्तुमा उत्पादन मिति, सामग्री र भण्डारण विधिबारे विक्रेतासँग सिधै सोध्न सक्नुहुन्छ।'
                        : 'For fresh homemade food items, feel free to ask the producer directly about batch date, ingredients, and storage.'}
                    </p>
                  </div>
                </div>
              )}

              {filteredProducts.length === 0 ? (
                <div className={`p-10 text-center bg-white border ${activeTheme.cardBorder} rounded-xl space-y-3`}>
                  <p className="text-sm text-[#1F2937]">
                    {selectedCat !== 'all'
                      ? lang === 'ne'
                        ? 'यस वर्गमा हाल कुनै उत्पादन भेटिएन।'
                        : 'No listings found in this category.'
                      : lang === 'ne'
                      ? 'यस पसलमा हाल प्रकाशित वस्तु वा सेवा छैनन्।'
                      : 'No published listings yet.'}
                  </p>
                  <div className="flex flex-wrap justify-center gap-2">
                    {selectedCat !== 'all' ? (
                      <Button size="sm" variant="outline" onClick={() => setSelectedCat('all')}>
                        {lang === 'ne' ? 'सबै उत्पादन देखाउनुहोस्' : 'Show All Listings'}
                      </Button>
                    ) : (
                      <>
                        <Button size="sm" onClick={() => setB2bMode('quotation')}>
                          {lang === 'ne' ? 'कोटेशन / जानकारी माग्नुहोस्' : 'Send Inquiry / RFQ'}
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => navigate('/marketplace')}>
                          {lang === 'ne' ? 'अन्य उत्पादन हेर्नुहोस्' : 'Browse Marketplace'}
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {activeMember && (
                    <div className="rounded-xl border border-[#C6DCCE] bg-[#EAF4EE] p-4 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-12 h-12 rounded-full border-2 border-white bg-white overflow-hidden shrink-0">
                          <SafeImage
                            src={activeMember.photo_url}
                            alt={lang === 'ne' ? activeMember.name_ne : activeMember.name_en}
                            variant="store"
                            compact
                            lang={lang}
                            className="w-full h-full"
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#0F6B46]">
                            {lang === 'ne' ? 'सदस्य / उत्पादकको उत्पादन संग्रह' : 'Member / Producer Collection'}
                          </p>
                          <p className="text-sm font-bold text-[#0C2E22] truncate">
                            {lang === 'ne' ? activeMember.name_ne : activeMember.name_en}
                            {activeMember.ward_or_village ? ` · ${activeMember.ward_or_village}` : ''}
                          </p>
                        </div>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="bg-white text-xs"
                        onClick={() => {
                          setSelectedMemberId('');
                          window.history.replaceState({}, '', `/store/${slug}`);
                        }}
                      >
                        {lang === 'ne' ? 'सबै उत्पादन देखाउनुहोस्' : 'Show All Store Products'}
                      </Button>
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                    {filteredProducts.map((p) => (
                    <ProductCard
                      key={p.id}
                      product={{
                        ...p,
                        cooperative_slug: cooperative.slug,
                        cooperative_type: cooperative.cooperative_type,
                        registration_number: cooperative.registration_number,
                        org_metadata_json: cooperative.org_metadata_json,
                        store_name_ne: store.store_name_ne,
                        store_name_en: store.store_name_en,
                        cooperative_district: cooperative.district,
                      }}
                    />
                  ))}
                  </div>
                </div>
              )}
            </section>
          );
        }

        if (sec.type === 'about') {
          return (
            <section key={sec.id} className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className={`bg-white border ${activeTheme.cardBorder} rounded-xl p-6 space-y-2.5`}>
                <h3 className="font-semibold text-base text-[#18181B]">
                  {lang === 'ne' ? 'संस्था / उत्पादक परिचय' : 'About Organization'}
                </h3>
                <p className="text-sm text-[#1F2937] leading-relaxed">
                  {lang === 'ne' ? store.intro_ne : store.intro_en}
                </p>
                {cooperative.production_capacity && (
                  <p className="text-xs text-[#18181B]">
                    <span className="font-semibold">{lang === 'ne' ? 'उत्पादन/आपूर्ति क्षमता: ' : 'Production Capacity: '}</span>
                    {cooperative.production_capacity}
                  </p>
                )}
                {cooperative.products_summary && (
                  <p className="text-xs text-[#1F2937]">
                    <span className="font-semibold text-[#18181B]">{lang === 'ne' ? 'मुख्य उत्पादन/सेवा: ' : 'Key Offerings: '}</span>
                    {cooperative.products_summary}
                  </p>
                )}
                {cooperative.authorized_rep_name && (
                  <p className="text-xs text-[#1F2937]">
                    <span className="font-semibold text-[#18181B]">{lang === 'ne' ? 'सम्पर्क व्यक्ति: ' : 'Contact Person: '}</span>
                    {cooperative.authorized_rep_name}
                    {cooperative.authorized_rep_designation ? ` (${cooperative.authorized_rep_designation})` : ''}
                  </p>
                )}
                {regParts.length > 0 && (
                  <p className="text-xs text-[#4B5563] pt-1 font-mono">
                    {lang === 'ne' ? 'दर्ता नं.:' : 'Reg:'} {regParts.join(' · ')}
                  </p>
                )}
              </div>
              <div className={`bg-white border ${activeTheme.cardBorder} rounded-xl p-6 space-y-2`}>
                <h3 className="font-semibold text-base text-[#18181B]">
                  {lang === 'ne' ? 'लक्ष्य र उद्देश्य (Mission & Vision)' : 'Mission & Vision'}
                </h3>
                <p className="text-sm text-[#1F2937] leading-relaxed">
                  {lang === 'ne' ? store.mission_ne : store.mission_en}
                </p>
                <p className="text-sm text-[#1F2937] leading-relaxed pt-1">
                  {lang === 'ne' ? store.vision_ne : store.vision_en}
                </p>
              </div>
              <div className={`bg-white border ${activeTheme.cardBorder} rounded-xl p-6 space-y-2`}>
                <h3 className="font-semibold text-base text-[#18181B]">
                  {lang === 'ne' ? 'डेलिभरी तथा पसल जानकारी' : 'Delivery & Store Info'}
                </h3>
                {deliveryConfig && (
                  <div className="text-sm text-[#1F2937] space-y-1.5 tabular-nums">
                    <p>
                      {lang === 'ne' ? 'न्यूनतम अर्डर:' : 'Min Order:'}{' '}
                      <strong className="text-[#18181B]">{formatNPR(deliveryConfig.minimum_order_npr, lang)}</strong>
                    </p>
                    <p>
                      {lang === 'ne' ? 'डेलिभरी शुल्क:' : 'Delivery Fee:'}{' '}
                      <strong className="text-[#18181B]">{formatNPR(deliveryConfig.default_fee_npr, lang)}</strong>
                    </p>
                    <p>
                      {lang === 'ne' ? 'निःशुल्क डेलिभरी:' : 'Free Delivery Over:'}{' '}
                      <strong style={{ color: accentColor }}>
                        {formatNPR(deliveryConfig.free_delivery_threshold_npr, lang)}
                      </strong>
                    </p>
                    {Boolean(deliveryConfig.pickup_enabled) && (
                      <p className="text-xs text-[#18181B] pt-1">
                        <span className="font-semibold">{lang === 'ne' ? 'पसल पिकअप:' : 'Store Pickup:'}</span>{' '}
                        {deliveryConfig.pickup_address_ne || (lang === 'ne' ? 'उपलब्ध छ' : 'Available')}
                      </p>
                    )}
                    {deliveryConfig.delivery_areas.length > 0 && (
                      <p className="text-xs text-[#4B5563] pt-1">
                        {lang === 'ne' ? 'सेवा क्षेत्र:' : 'Areas:'} {deliveryConfig.delivery_areas.join(', ')}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </section>
          );
        }

        return null;
      })}

      {/* Self-reported Community / Social Contributions */}
      <StoreSocialImpactSection slug={cooperative.slug || slug} lang={lang} onNavigate={navigate} />

      {/* Direct Social Share Bar & Link Preview Widget */}
      <SocialShareWidget
        id="store-share-widget"
        lang={lang}
        kind="store"
        url={
          typeof window !== 'undefined'
            ? `${window.location.origin}/store/${cooperative.slug}`
            : `https://sahakaribazar.com/store/${cooperative.slug}`
        }
        title={lang === 'ne' ? store.store_name_ne || cooperative.name_ne : store.store_name_en || cooperative.name_en}
        description={
          lang === 'ne'
            ? store.tagline_ne || store.intro_ne || ''
            : store.tagline_en || store.intro_en || ''
        }
        imageUrl={store.banner_url || store.logo_url || cooperative.logo_url || ''}
        metaLine={cooperative.district || ''}
        accentColor={primaryColor}
        onOpenQr={() => setShareOpen(true)}
        cooperativeId={cooperative.id}
      />

      {footerText && (
        <div className={`border-t ${activeTheme.cardBorder} pt-5 text-xs text-[#1F2937] text-center`}>
          {footerText}
        </div>
      )}

      <B2BQuickActionModal
        open={Boolean(b2bMode)}
        initialMode={b2bMode || 'quotation'}
        cooperativeId={cooperative.id}
        cooperativeNameNe={cooperative.name_ne}
        cooperativeNameEn={cooperative.name_en}
        onClose={() => setB2bMode(null)}
      />

      <ShopShareQrModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        lang={lang}
        slug={cooperative.slug}
        storeNameNe={store.store_name_ne || cooperative.name_ne}
        storeNameEn={store.store_name_en || cooperative.name_en}
        taglineNe={store.tagline_ne}
        taglineEn={store.tagline_en}
        district={cooperative.district}
        contactPhone={cooperative.whatsapp_number || cooperative.contact_phone}
        logoUrl={store.logo_url || cooperative.logo_url || ''}
        primaryColor={primaryColor}
      />
    </div>
  );
}
