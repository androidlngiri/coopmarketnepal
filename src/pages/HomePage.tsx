import { useEffect, useState } from 'react';
import { ArrowRight, Home, MapPin, ShieldCheck, Store } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../lib/utils';
import { formatNPR, toNepaliDigits } from '../lib/bs-date';
import { t } from '../lib/i18n';
import { SafeImage } from '../components/SafeImage';
import { ProductCard, type ProductRecord } from '../components/ProductCard';
import { Button } from '../components/ui/button';

interface MarketplacePayload {
  categories: Array<{ id: string; slug: string; name_ne: string; name_en: string }>;
  featuredCooperatives: Array<{
    id: string;
    slug: string;
    name_ne: string;
    name_en: string;
    province: string;
    district: string;
    store_name_ne: string;
    store_name_en: string;
    tagline_ne: string;
    tagline_en: string;
    banner_url: string;
    logo_url: string;
    product_count: number;
  }>;
  featuredProducts: ProductRecord[];
  activeDistricts?: string[];
  plans: Array<{
    id: string;
    code: string;
    name_ne: string;
    name_en: string;
    description_ne: string;
    description_en: string;
    monthly_price_npr: number;
    annual_price_npr: number;
    max_products: number;
    max_staff: number;
    trial_days: number;
  }>;
  branding: {
    announcement_ne?: string;
    announcement_en?: string;
  };
  stats: {
    approved_cooperatives: number;
    published_products: number;
    covered_districts: number;
  };
}

export function HomePage() {
  const { lang, navigate, user } = useApp();
  const isCoopUser = Boolean(user && (user.role === 'cooperative_admin' || user.role === 'cooperative_staff'));
  const isSuperAdmin = user?.role === 'super_admin';
  const coopCtaPath = isSuperAdmin ? '/super-admin' : isCoopUser ? '/cooperative' : '/register-cooperative';
  const coopCtaLabel = isSuperAdmin
    ? lang === 'ne'
      ? 'सुपर एडमिन प्यानल'
      : 'Super Admin Panel'
    : isCoopUser
    ? lang === 'ne'
      ? 'मेरो संस्था ड्यासबोर्ड'
      : 'My Organization Dashboard'
    : t('openCoopStore', lang);
  const [data, setData] = useState<MarketplacePayload | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<MarketplacePayload>('/api/public/marketplace').then((res) => {
      if (res.ok) setData(res.data);
      setLoading(false);
    });
  }, []);

  const filteredProducts =
    data?.featuredProducts.filter((p) => selectedCategory === 'all' || p.category_slug === selectedCategory) || [];

  return (
    <div className="space-y-16">
      <div>
        {/* Slim Announcement Strip */}
        {(data?.branding?.announcement_ne || data?.branding?.announcement_en) && (
          <button
            type="button"
            onClick={() => navigate('/marketplace')}
            className="w-full bg-[#0C2E22] hover:bg-[#144433] text-[#F0B44C] text-xs font-medium py-2 px-4 text-center border-b border-[#144433] cursor-pointer transition-colors"
          >
            {lang === 'ne' ? data.branding.announcement_ne : data.branding.announcement_en}
          </button>
        )}

        {/* Section 1: Botanical Mist Cooperative Hero + 4-Column Proof Strip */}
        <section className="bg-gradient-to-br from-[#EAF4EE] via-[#F4F7F5] to-[#EBF2FA] border-b border-[#D2DFD7]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-8 sm:pt-12 pb-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-6 py-4">
              <p className="text-xs sm:text-sm font-semibold text-[#0F6B46] tracking-wide">
                {lang === 'ne'
                  ? 'सहकारी, उत्पादक, किसान तथा समूहहरूको साझा डिजिटल प्लेटफर्म'
                  : 'National Digital Commerce & B2B Hub for Cooperatives, Producers, Farmers & Groups'}
              </p>
              <h1 className="font-display text-[1.95rem] sm:text-4xl lg:text-[2.85rem] font-bold text-[#0C2A1E] leading-[1.24]">
                {t('heroTitle', lang)}
              </h1>
              <p className="text-[15px] sm:text-[17px] text-[#284035] leading-[1.68] max-w-xl">{t('heroSubtitle', lang)}</p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Button size="lg" onClick={() => navigate('/marketplace')}>
                  {t('exploreMarketplace', lang)}
                  <ArrowRight className="w-4 h-4" />
                </Button>
                <Button size="lg" variant="outline" className="bg-white/90" onClick={() => navigate(coopCtaPath)}>
                  {coopCtaLabel}
                </Button>
              </div>
            </div>

            <div className="lg:col-span-6">
              <button
                type="button"
                onClick={() => navigate('/marketplace')}
                className="w-full h-full min-h-[280px] sm:min-h-[380px] rounded-xl overflow-hidden border border-[#D2DFD7] hover:border-[#0F6B46]/60 bg-[#E8EFEA] shadow-sm block cursor-pointer transition-colors"
                aria-label={t('exploreMarketplace', lang)}
              >
                <SafeImage
                  src="/images/hero-nepal-cooperative.jpg"
                  alt={t('heroTitle', lang)}
                  className="w-full h-full object-cover"
                />
              </button>
            </div>
          </div>

          {/* Full-Width 4-Column Quantitative Proof Row */}
          <div className="mt-8 grid grid-cols-2 lg:grid-cols-4 border border-[#D2DFD7] rounded-xl bg-white divide-y lg:divide-y-0 lg:divide-x divide-[#D2DFD7] shadow-xs overflow-hidden">
            <button
              type="button"
              onClick={() => navigate('/cooperatives')}
              className="p-5 text-left hover:bg-[#F4F7F5] transition-colors cursor-pointer group"
            >
              <p className="text-xs text-[#284035] group-hover:text-[#0F6B46]">{lang === 'ne' ? 'सूचीकृत संस्था तथा समूह' : 'Verified Organizations'}</p>
              <p className="mt-1 text-2xl font-bold text-[#0C2A1E] tabular-nums inline-flex items-center gap-1.5">
                <span>
                  {loading
                    ? '—'
                    : lang === 'ne'
                    ? toNepaliDigits(data?.stats.approved_cooperatives ?? 0)
                    : data?.stats.approved_cooperatives ?? 0}
                </span>
                <ArrowRight className="w-4 h-4 text-[#0F6B46] opacity-60 group-hover:translate-x-0.5 transition-transform" />
              </p>
            </button>
            <button
              type="button"
              onClick={() => navigate('/marketplace')}
              className="p-5 text-left hover:bg-[#F4F7F5] transition-colors cursor-pointer group"
            >
              <p className="text-xs text-[#284035] group-hover:text-[#0F6B46]">{lang === 'ne' ? 'उपलब्ध वस्तु तथा सेवा' : 'Products & Services'}</p>
              <p className="mt-1 text-2xl font-bold text-[#0C2A1E] tabular-nums inline-flex items-center gap-1.5">
                <span>
                  {loading
                    ? '—'
                    : lang === 'ne'
                    ? toNepaliDigits(data?.stats.published_products ?? 0)
                    : data?.stats.published_products ?? 0}
                </span>
                <ArrowRight className="w-4 h-4 text-[#0F6B46] opacity-60 group-hover:translate-x-0.5 transition-transform" />
              </p>
            </button>
            <button
              type="button"
              onClick={() => navigate('/cooperatives')}
              className="p-5 text-left hover:bg-[#F4F7F5] transition-colors cursor-pointer group"
            >
              <p className="text-xs text-[#284035] group-hover:text-[#0F6B46]">{lang === 'ne' ? 'सक्रिय जिल्ला' : 'Districts Covered'}</p>
              <p className="mt-1 text-2xl font-bold text-[#0C2A1E] tabular-nums inline-flex items-center gap-1.5">
                <span>
                  {loading
                    ? '—'
                    : lang === 'ne'
                    ? toNepaliDigits(data?.stats.covered_districts ?? 0)
                    : data?.stats.covered_districts ?? 0}
                </span>
                <ArrowRight className="w-4 h-4 text-[#0F6B46] opacity-60 group-hover:translate-x-0.5 transition-transform" />
              </p>
            </button>
            <button
              type="button"
              onClick={() => navigate('/marketplace?b2bOnly=1')}
              className="p-5 text-left hover:bg-[#F4F7F5] transition-colors cursor-pointer group"
            >
              <p className="text-xs text-[#284035] group-hover:text-[#1D4E89]">{lang === 'ne' ? 'कारोबार प्रणाली' : 'Trade Modes'}</p>
              <p className="mt-1 text-base font-semibold text-[#1D4E89] group-hover:underline">
                {lang === 'ne' ? 'खुद्रा, थोक अर्डर, कोटेशन र १:१ वार्ता' : 'Retail, Bulk B2B, RFQ & Live Chat'}
              </p>
            </button>
            </div>
          </div>
        </section>
      </div>

      {/* Section 2: Featured Products with Interactive Category Segmented Filter */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#D2DFD7] pb-4">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0C2A1E] leading-snug">
              {t('featuredProducts', lang)}
            </h2>
            <p className="text-sm sm:text-[15px] text-[#284035] leading-relaxed mt-1">
              {lang === 'ne'
                ? 'विभिन्न सहकारी, किसान तथा उत्पादक पसलका ताजा र मौलिक उत्पादन एउटै कार्टमा जोड्नुहोस्।'
                : 'Combine items from multiple cooperative, producer, and farmer storefronts in a single cart.'}
            </p>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                selectedCategory === 'all'
                  ? 'bg-[#0F6B46] text-white'
                  : 'bg-[#E8EFEA] text-[#284035] hover:text-[#0C2A1E] hover:bg-[#D2DFD7]'
              }`}
            >
              {t('allCategories', lang)}
            </button>
            {data?.categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.slug)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  selectedCategory === cat.slug
                    ? 'bg-[#0F6B46] text-white'
                    : 'bg-[#E8EFEA] text-[#284035] hover:text-[#0C2A1E] hover:bg-[#D2DFD7]'
                }`}
              >
                {lang === 'ne' ? cat.name_ne : cat.name_en}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-80 rounded-xl bg-[#E8EFEA] animate-pulse" />
            ))}
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="py-12 text-center border border-[#D2DFD7] rounded-xl bg-white text-sm text-[#284035] space-y-3">
            <p>{lang === 'ne' ? 'यस वर्गमा हाल उत्पादन उपलब्ध छैन।' : 'No products found in this category.'}</p>
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="outline" size="sm" onClick={() => setSelectedCategory('all')}>
                {t('allCategories', lang)}
              </Button>
              <Button size="sm" onClick={() => navigate('/marketplace')}>
                {lang === 'ne' ? 'पूर्ण बजार हेर्नुहोस्' : 'Browse Full Marketplace'}
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {filteredProducts.slice(0, 8).map((prod) => (
              <ProductCard key={prod.id} product={prod} />
            ))}
          </div>
        )}

        <div className="flex justify-end">
          <Button
            variant="outline"
            onClick={() =>
              navigate(selectedCategory !== 'all' ? `/marketplace?category=${encodeURIComponent(selectedCategory)}` : '/marketplace')
            }
          >
            {lang === 'ne' ? 'सबै उत्पादन हेर्नुहोस्' : 'View Full Catalog'}
            <ArrowRight className="w-4 h-4" />
          </Button>
        </div>
      </section>

      {/* Section 3: Verified Cooperative Storefronts + Deep Forest Craftsmanship Banner */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-8">
        <div className="flex items-end justify-between gap-4 border-b border-[#D2DFD7] pb-4">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0C2A1E]">
              {t('featuredCooperatives', lang)}
            </h2>
            <p className="text-sm text-[#284035] mt-1">
              {lang === 'ne'
                ? 'प्रत्येक सूचीकृत सहकारी, उत्पादक समूह, किसान तथा उद्योगको आफ्नै स्वतन्त्र पसल, B2B कोटेशन र डेलिभरी व्यवस्थापन छ।'
                : 'Every verified cooperative, producer group, farm, and enterprise operates an independent storefront with direct fulfillment and B2B negotiation.'}
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => navigate('/cooperatives')}>
            {lang === 'ne' ? 'सबै संस्था तथा समूह' : 'All Organizations'}
          </Button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {data?.featuredCooperatives.map((coop) => (
            <div
              key={coop.id}
              onClick={() => navigate(`/store/${coop.slug}`)}
              className="group bg-white border border-[#D2DFD7] hover:border-[#0F6B46]/60 rounded-xl overflow-hidden flex flex-col justify-between hover:-translate-y-0.5 hover:shadow-sm transition-all duration-150 cursor-pointer"
            >
              <div>
                <div className="aspect-[16/10] bg-[#E8EFEA] relative">
                  <SafeImage
                    src={coop.banner_url || coop.logo_url}
                    alt={lang === 'ne' ? coop.store_name_ne : coop.store_name_en}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute -bottom-5 left-4 w-12 h-12 rounded-xl border-2 border-white bg-white shadow-sm overflow-hidden">
                    <SafeImage
                      src={coop.logo_url}
                      alt={lang === 'ne' ? coop.store_name_ne : coop.store_name_en}
                      variant="store"
                      compact
                      lang={lang}
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
                <div className="p-4 pt-7 space-y-2">
                  {(coop.district || coop.province) && (
                    <div className="flex flex-wrap items-center gap-1 text-xs text-[#496257]">
                      <MapPin className="w-3.5 h-3.5 shrink-0 text-[#1D4E89]" />
                      {coop.district && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            navigate(`/cooperatives?q=${encodeURIComponent(coop.district)}`);
                          }}
                          className="hover:text-[#1D4E89] hover:underline cursor-pointer"
                        >
                          {coop.district}
                        </button>
                      )}
                      {coop.district && coop.province && <span aria-hidden="true">·</span>}
                      {coop.province && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            navigate(`/cooperatives?province=${encodeURIComponent(coop.province)}`);
                          }}
                          className="hover:text-[#1D4E89] hover:underline cursor-pointer"
                        >
                          {coop.province}
                        </button>
                      )}
                    </div>
                  )}
                  <h3 className="text-base font-semibold text-[#0C2A1E] leading-snug group-hover:text-[#0F6B46] transition-colors">
                    {lang === 'ne' ? coop.store_name_ne : coop.store_name_en}
                  </h3>
                  <p className="text-xs text-[#284035] line-clamp-2">
                    {lang === 'ne' ? coop.tagline_ne : coop.tagline_en}
                  </p>
                </div>
              </div>
              <div className="px-4 py-3 border-t border-[#E8EFEA] flex items-center justify-between text-xs">
                <span className="text-[#284035] tabular-nums">
                  {lang === 'ne'
                    ? `${toNepaliDigits(coop.product_count)} उत्पादन`
                    : `${coop.product_count} products`}
                </span>
                <span className="font-semibold text-[#0F6B46] inline-flex items-center gap-1">
                  {t('viewStore', lang)} <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </div>
            </div>
          ))}
        </div>

        {/* Cooperative Craftsmanship Story — Deep Forest Showcase */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-0 items-stretch bg-[#0C2E22] border border-[#144433] rounded-xl overflow-hidden shadow-sm">
          <button
            type="button"
            onClick={() => navigate(coopCtaPath)}
            className="lg:col-span-6 min-h-[260px] bg-[#144433] block cursor-pointer overflow-hidden"
            aria-label={coopCtaLabel}
          >
            <SafeImage
              src="/images/banner-cooperative-artisan.jpg"
              alt={lang === 'ne' ? 'नेपाली सहकारी कृषक र उद्यमी' : 'Nepali Cooperative Artisans'}
              className="w-full h-full object-cover hover:scale-[1.02] transition-transform duration-300"
            />
          </button>
          <div className="lg:col-span-6 p-6 sm:p-10 flex flex-col justify-center space-y-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#F0B44C]">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>
                {lang === 'ne'
                  ? 'सहकारी, कृषक समूह, महिला उद्यमी तथा उत्पादक समुदायका लागि'
                  : 'Built for Cooperatives, Producer Groups, Farmers & Local Industries'}
              </span>
            </div>
            <h3 className="font-display text-2xl sm:text-3xl font-bold text-white leading-[1.3]">
              {lang === 'ne'
                ? 'तपाईंको सहकारी, समूह वा कृषि उद्यमको डिजिटल पसल आजै सुरु गर्नुहोस्'
                : 'Launch an Independent Digital Storefront & B2B Desk Today'}
            </h3>
            <p className="text-[15px] text-[#D8E6DF] leading-[1.68]">
              {lang === 'ne'
                ? 'दर्ता र मोबाइल OTP प्रमाणीकरण पश्चात् निःशुल्क परीक्षण अवधिमा भिजुअल स्टोर बिल्डर, थोक अर्डर, कोटेशन, प्रत्यक्ष वार्ता र १:१ ग्राहक संवाद प्रणाली प्राप्त गर्नुहोस्।'
                : 'Verify via Akash SMS OTP to access your independent storefront, product/service catalog, quotation management, bulk orders, and live buyer-seller chat.'}
            </p>
            <div className="pt-2">
              <Button onClick={() => navigate(coopCtaPath)} size="lg" className="bg-[#0F6B46] hover:bg-[#158A5B] text-white border border-[#1E9E6A]/40">
                <Store className="w-4 h-4" />
                {isCoopUser
                  ? lang === 'ne'
                    ? 'मेरो पसल व्यवस्थापन गर्नुहोस्'
                    : 'Manage My Storefront'
                  : coopCtaLabel}
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* SEO-Friendly Discovery Links: Homemade, Active Districts & Categories */}
      {data && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="bg-white border border-[#D2DFD7] rounded-xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#E8EFEA] pb-3">
              <div>
                <h2 className="font-display text-lg sm:text-xl font-bold text-[#0C2A1E]">
                  {lang === 'ne' ? 'जिल्ला, वर्ग र घरेलु उत्पादन अनुसार खोज्नुहोस्' : 'Explore by District, Category & Homemade'}
                </h2>
                <p className="text-xs text-[#496257] mt-0.5">
                  {lang === 'ne'
                    ? 'आफ्नो नजिकको जिल्ला वा मनपर्ने वर्गका वास्तविक उत्पादनहरू सिधै हेर्नुहोस्।'
                    : 'Jump straight to authentic listings from real active districts and categories.'}
                </p>
              </div>
              <a
                href="/marketplace?orgType=home_based_producer"
                onClick={(e) => {
                  e.preventDefault();
                  navigate('/marketplace?orgType=home_based_producer');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FFF7ED] border border-[#FED7AA] text-[#9A3412] hover:bg-[#FFEDD5] text-xs font-semibold whitespace-nowrap shrink-0 self-start sm:self-auto"
              >
                <Home className="w-3.5 h-3.5 shrink-0" />
                <span>{lang === 'ne' ? 'घरमै बनाइएका वस्तुहरू' : 'Homemade Goods'}</span>
              </a>
            </div>

            {data.activeDistricts && data.activeDistricts.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#284035]">
                  {lang === 'ne' ? 'सक्रिय जिल्लाहरू:' : 'Active Districts:'}
                </p>
                <div className="flex flex-wrap gap-2">
                  {data.activeDistricts.map((dist) => {
                    const href = `/marketplace?district=${encodeURIComponent(dist)}`;
                    return (
                      <a
                        key={dist}
                        href={href}
                        onClick={(e) => {
                          e.preventDefault();
                          navigate(href);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#D2DFD7] bg-[#F8FAF8] hover:border-[#0F6B46] hover:text-[#0F6B46] text-xs text-[#284035] transition-colors"
                      >
                        <MapPin className="w-3 h-3 text-[#1D4E89] shrink-0" />
                        <span>{dist}</span>
                      </a>
                    );
                  })}
                </div>
              </div>
            )}

            {data.categories.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#284035]">
                  {lang === 'ne' ? 'लोकप्रिय वर्गहरू:' : 'Popular Categories:'}
                </p>
                <div className="flex flex-wrap gap-2">
                  {data.categories.map((cat) => {
                    const href = `/marketplace?category=${encodeURIComponent(cat.slug)}`;
                    return (
                      <a
                        key={cat.id}
                        href={href}
                        onClick={(e) => {
                          e.preventDefault();
                          navigate(href);
                        }}
                        className="px-2.5 py-1 rounded-md border border-[#D2DFD7] bg-white hover:border-[#0F6B46] hover:text-[#0F6B46] text-xs text-[#284035] transition-colors"
                      >
                        {lang === 'ne' ? cat.name_ne : cat.name_en}
                      </a>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Section 4: Configurable SaaS Subscription Plans */}
      {data?.plans && data.plans.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6">
          <div className="border-b border-[#D2DFD7] pb-4">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0C2A1E]">
              {lang === 'ne' ? 'संस्था तथा उत्पादक सदस्यता योजनाहरू' : 'Organization & Producer SaaS Plans'}
            </h2>
            <p className="text-sm text-[#284035] mt-1">
              {lang === 'ne'
                ? 'प्रत्येक सहकारी, कृषक समूह, उत्पादक तथा उद्यमको आकार र आवश्यकता अनुसार लचिलो मासिक तथा वार्षिक योजना।'
                : 'Flexible monthly and annual tiers configurable by platform administration.'}
            </p>
          </div>

          {(() => {
            const planCount = data.plans.length;
            const plansGridClass =
              planCount === 1
                ? 'grid grid-cols-1 max-w-md mx-auto gap-5'
                : planCount === 2
                ? 'grid grid-cols-1 sm:grid-cols-2 max-w-3xl mx-auto gap-5'
                : planCount === 3
                ? 'grid grid-cols-1 md:grid-cols-3 gap-6'
                : planCount === 4
                ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4'
                : planCount === 5
                ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4'
                : planCount % 3 === 0
                ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5'
                : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4';

            return (
              <div className={plansGridClass}>
                {data.plans.map((plan) => {
                  const isHighlighted = plan.code === 'standard';
                  return (
                    <div
                      key={plan.id}
                      className={`rounded-xl flex flex-col justify-between h-full space-y-4 border transition-colors ${
                        planCount <= 3 ? 'p-6' : 'p-5'
                      } ${
                        isHighlighted
                          ? 'bg-[#EAF4EE]/60 border-[#0F6B46] ring-1 ring-[#0F6B46]/25'
                          : 'bg-white border-[#D2DFD7]'
                      }`}
                    >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-base font-bold text-[#0C2A1E]">
                        {lang === 'ne' ? plan.name_ne : plan.name_en}
                      </h3>
                      {isHighlighted && (
                        <span className="text-xs font-semibold text-[#0F6B46] whitespace-nowrap">
                          {lang === 'ne' ? 'लोकप्रिय' : 'Popular'}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#284035] min-h-[34px]">
                      {lang === 'ne' ? plan.description_ne : plan.description_en}
                    </p>
                    <div className="pt-2 tabular-nums">
                      <span className={`text-xl font-bold ${isHighlighted ? 'text-[#0F6B46]' : 'text-[#0C2A1E]'}`}>
                        {plan.monthly_price_npr === 0
                          ? lang === 'ne'
                            ? 'निःशुल्क'
                            : 'Free'
                          : formatNPR(plan.monthly_price_npr, lang)}
                      </span>
                      {plan.monthly_price_npr > 0 && (
                        <span className="text-xs text-[#496257]">/{lang === 'ne' ? 'महिना' : 'mo'}</span>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2 pt-3 border-t border-[#D2DFD7]/70 text-xs text-[#284035] tabular-nums">
                    <div className="flex justify-between">
                      <span>{lang === 'ne' ? 'अधिकतम उत्पादन' : 'Max Products'}</span>
                      <span className="font-semibold text-[#0C2A1E]">
                        {lang === 'ne' ? toNepaliDigits(plan.max_products) : plan.max_products}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>{lang === 'ne' ? 'कर्मचारी खाता' : 'Staff Seats'}</span>
                      <span className="font-semibold text-[#0C2A1E]">
                        {lang === 'ne' ? toNepaliDigits(plan.max_staff) : plan.max_staff}
                      </span>
                    </div>
                    <Button
                      variant={isHighlighted ? 'default' : 'outline'}
                      size="sm"
                      className="w-full mt-2"
                      onClick={() => navigate(coopCtaPath)}
                    >
                      {isCoopUser
                        ? lang === 'ne'
                          ? 'ड्यासबोर्ड / सदस्यता'
                          : 'Manage Plan'
                        : isSuperAdmin
                        ? lang === 'ne'
                          ? 'एडमिन प्यानल'
                          : 'Manage Plans'
                        : lang === 'ne'
                        ? 'संस्था / समूह दर्ता'
                        : 'Get Started'}
                    </Button>
                  </div>
                  </div>
                );
              })}
              </div>
            );
          })()}
        </section>
      )}

      {/* Section 5: Frequently Asked Questions & Official References */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6">
        <div className="border-b border-[#D2DFD7] pb-4 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0C2A1E]">
              {lang === 'ne' ? 'बारम्बार सोधिने प्रश्नहरू' : 'Frequently Asked Questions'}
            </h2>
            <p className="text-sm text-[#284035] mt-1">
              {lang === 'ne'
                ? 'खरिद, घरैबाट बिक्री सुरु गर्ने प्रक्रिया, थोक कोटेशन र प्रमाणीकरण बारे छोटो उत्तर।'
                : 'Quick answers on buying, selling from home, B2B quotations, and verification.'}
            </p>
          </div>
          <a
            href="/faq"
            onClick={(e) => {
              e.preventDefault();
              navigate('/faq');
            }}
            className="text-xs font-semibold text-[#0F6B46] hover:underline whitespace-nowrap"
          >
            {lang === 'ne' ? 'सबै प्रश्न हेर्नुहोस् →' : 'View all FAQs →'}
          </a>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[
            {
              qNe: 'के खाता नखोली सामान किन्न सकिन्छ?',
              aNe: 'हो, अतिथि चेकआउट (Guest Checkout) बाट खाता नबनाई नै खुद्रा अर्डर गर्न र सुरक्षा टोकन प्रयोग गरी अर्डर ट्र्याक गर्न सकिन्छ।',
              qEn: 'Can I buy without creating an account?',
              aEn: 'Yes. Guest checkout lets you place retail orders without registering and track them with a secure token.',
            },
            {
              qNe: 'के घरमै उत्पादन गर्ने व्यक्ति वा सानो उद्यमीले पनि पसल खोल्न सक्छन्?',
              aNe: 'हो, दर्ता भएका सहकारी मात्र होइन, कृषक समूह, महिला उद्यमी समूह, घरेलु उद्योग र घरमै उत्पादन गर्ने व्यक्तिगत उत्पादकहरूले पनि मोबाइल OTP बाट छिटो पसल खोल्न सक्छन्।',
              qEn: 'Can home-based or individual producers open a shop?',
              aEn: 'Yes. Beyond registered cooperatives, farmer groups, women producer groups, cottage industries, and home-based producers can launch quickly with mobile OTP.',
            },
            {
              qNe: 'थोक अर्डर, कोटेशन (RFQ) वा प्रत्यक्ष मोलमोलाइ कसरी गर्ने?',
              aNe: 'लगइन गरी कुनै पनि उत्पादन वा संस्थाको पसल पृष्ठबाट सिधै कोटेशन माग (RFQ), थोक अर्डर, दरभाउ वार्ता वा १:१ प्रत्यक्ष संवाद सुरु गर्न सकिन्छ।',
              qEn: 'How do bulk orders, RFQs, or direct negotiations work?',
              aEn: 'Sign in and request a quotation (RFQ), place bulk orders, negotiate terms, or start a 1:1 chat directly from any product or storefront page.',
            },
            {
              qNe: 'उत्पादनको वास्तविक बजार मूल्य र विवरण कसरी जाँच्ने?',
              aNe: 'प्लेटफर्मले कृषि बजार सूचना प्रणाली (AMPIS Nepal) को आधिकारिक सन्दर्भ लिङ्क प्रदान गर्छ र प्रत्येक पसलको प्रमाणीकरण स्तर स्पष्ट रूपमा देखाउँछ।',
              qEn: 'How can buyers verify reference prices and seller trust?',
              aEn: 'We reference Nepal’s official Agricultural Market Information System (AMPIS Nepal) and display clear verification tiers on every storefront.',
            },
          ].map((item) => (
            <article key={item.qEn} className="bg-white border border-[#D2DFD7] rounded-xl p-5 space-y-2">
              <h3 className="text-base font-semibold text-[#0C2A1E] leading-snug">
                {lang === 'ne' ? item.qNe : item.qEn}
              </h3>
              <p className="text-sm text-[#284035] leading-relaxed">
                {lang === 'ne' ? item.aNe : item.aEn}
              </p>
            </article>
          ))}
        </div>

        <div className="bg-[#F8FAF8] border border-[#D2DFD7] rounded-xl px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#496257]">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-semibold text-[#284035]">
              {lang === 'ne' ? 'आधिकारिक सन्दर्भ:' : 'Official References:'}
            </span>
            <a
              href="https://ampis.gov.np"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#0F6B46] hover:underline"
            >
              AMPIS Nepal (ampis.gov.np)
            </a>
            <span aria-hidden="true">·</span>
            <a
              href="https://deoc.gov.np"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#0F6B46] hover:underline"
            >
              {lang === 'ne' ? 'सहकारी विभाग नेपाल (deoc.gov.np)' : 'Department of Cooperatives (deoc.gov.np)'}
            </a>
          </div>
          <span className="shrink-0 tabular-nums">
            {lang === 'ne' ? 'पछिल्लो अद्यावधिक: ' : 'Last updated: '}
            <time dateTime="2026-12-24">{lang === 'ne' ? '२०२६-१२-२४' : '2026-12-24'}</time>
          </span>
        </div>
      </section>
    </div>
  );
}
