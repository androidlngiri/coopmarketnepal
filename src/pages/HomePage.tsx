import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Home,
  Leaf,
  MapPin,
  PackageCheck,
  QrCode,
  Search,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Store,
  Truck,
  Users,
} from 'lucide-react';
import { getTrustBadge } from '../../shared/organization-types';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../lib/utils';
import { SHOW_PUBLIC_PRICING_PLANS } from '../lib/feature-flags';
import { formatNPR, toNepaliDigits } from '../lib/bs-date';
import { t } from '../lib/i18n';
import { SafeImage } from '../components/SafeImage';
import { ProductCard, type ProductRecord } from '../components/ProductCard';
import { FaqSection } from '../components/FaqSection';
import { Button } from '../components/ui/button';

interface MarketplacePayload {
  categories: Array<{ id: string; slug: string; name_ne: string; name_en: string }>;
  featuredCooperatives: Array<{
    id: string;
    slug: string;
    name_ne: string;
    name_en: string;
    cooperative_type?: string | null;
    registration_number?: string | null;
    status?: string | null;
    org_metadata_json?: Record<string, unknown> | null;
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
  const { lang, navigate, user, cart } = useApp();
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
  const [heroQuery, setHeroQuery] = useState('');
  const [heroDistrict, setHeroDistrict] = useState('');
  const [heroCategory, setHeroCategory] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const handleHeroSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (heroQuery.trim()) params.set('q', heroQuery.trim());
    if (heroDistrict) params.set('district', heroDistrict);
    if (heroCategory) params.set('category', heroCategory);
    const qs = params.toString();
    navigate(qs ? `/marketplace?${qs}` : '/marketplace');
  };

  const loadMarketplace = () => {
    setLoading(true);
    setLoadError(false);
    apiFetch<MarketplacePayload>('/api/public/marketplace')
      .then((res) => {
        if (res.ok) {
          setData(res.data);
        } else {
          setLoadError(true);
        }
      })
      .catch(() => setLoadError(true))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadMarketplace();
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
        <section className="bg-gradient-to-br from-[#EAF4EE] via-[#FAFAFA] to-[#EBF2FA] border-b border-[#E5E7EB]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-8 sm:pt-12 pb-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-6 py-4">
              <h1 className="font-display text-[1.95rem] sm:text-4xl lg:text-[2.85rem] font-bold text-[#18181B] leading-[1.24]">
                {t('heroTitle', lang)}
              </h1>
              <p className="text-[15px] sm:text-[17px] text-[#1F2937] leading-[1.68] max-w-xl">{t('heroSubtitle', lang)}</p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Button size="lg" onClick={() => navigate('/marketplace')} className="min-h-[48px]">
                  <ShoppingBag className="w-4 h-4" />
                  <span>{t('exploreMarketplace', lang)}</span>
                  <ArrowRight className="w-4 h-4" />
                </Button>
                <Button size="lg" variant="outline" className="bg-white/95 min-h-[48px] border-[#0F6B46]/50 text-[#18181B]" onClick={() => navigate(coopCtaPath)}>
                  <Store className="w-4 h-4 text-[#0F6B46]" />
                  <span>{coopCtaLabel}</span>
                </Button>
              </div>
              <p className="text-xs sm:text-sm text-[#4B5563]">
                {lang === 'ne' ? 'होटल, मार्ट वा थोक खरिदकर्ता हुनुहुन्छ? ' : 'Buying in bulk for a hotel or business? '}
                <a
                  href="/business"
                  onClick={(e) => {
                    e.preventDefault();
                    navigate('/business');
                  }}
                  className="font-semibold text-[#1D4E89] hover:underline"
                >
                  {lang === 'ne' ? 'व्यवसायी / B2B पृष्ठ हेर्नुहोस् →' : 'Visit For Business Buyers →'}
                </a>
              </p>
            </div>

            <div className="lg:col-span-6">
              <button
                type="button"
                onClick={() => navigate('/marketplace')}
                className="w-full h-full min-h-[260px] sm:min-h-[360px] rounded-xl overflow-hidden border border-[#E5E7EB] hover:border-[#0F6B46]/60 bg-[#F3F4F6] shadow-sm block cursor-pointer transition-colors"
                aria-label={t('exploreMarketplace', lang)}
              >
                <SafeImage
                  src="/images/hero-nepal-cooperative.jpg"
                  alt={t('heroTitle', lang)}
                  className="w-full h-full object-cover"
                  priority
                />
              </button>
            </div>
          </div>

          {/* Prominent Homepage Search Bar (Query + District + Category) */}
          <form
            onSubmit={handleHeroSearch}
            className="mt-8 bg-white border border-[#E5E7EB] rounded-xl p-3 sm:p-4 shadow-sm space-y-3"
          >
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
              <div className="md:col-span-5 relative">
                <Search className="w-4 h-4 text-[#4B5563] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={heroQuery}
                  onChange={(e) => setHeroQuery(e.target.value)}
                  placeholder={
                    lang === 'ne'
                      ? 'मह, चिया, ढाका, अचार वा उत्पादक खोज्नुहोस्...'
                      : 'Search honey, tea, Dhaka, pickles, or farmer...'
                  }
                  className="w-full min-h-[44px] pl-10 pr-3 rounded-lg border border-[#E5E7EB] text-sm sm:text-base text-[#18181B] placeholder:text-[#4B5563] focus:outline-none focus:ring-2 focus:ring-[#0F6B46]"
                />
              </div>
              <div className="md:col-span-3">
                <select
                  value={heroDistrict}
                  onChange={(e) => setHeroDistrict(e.target.value)}
                  aria-label={lang === 'ne' ? 'जिल्ला छान्नुहोस्' : 'Select district'}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-[#E5E7EB] bg-white text-sm sm:text-base text-[#18181B] focus:outline-none focus:ring-2 focus:ring-[#0F6B46]"
                >
                  <option value="">{lang === 'ne' ? 'सबै जिल्ला' : 'All Districts'}</option>
                  {(data?.activeDistricts || []).map((dist) => (
                    <option key={dist} value={dist}>
                      {dist}
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-2">
                <select
                  value={heroCategory}
                  onChange={(e) => setHeroCategory(e.target.value)}
                  aria-label={lang === 'ne' ? 'वर्ग छान्नुहोस्' : 'Select category'}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-[#E5E7EB] bg-white text-sm sm:text-base text-[#18181B] focus:outline-none focus:ring-2 focus:ring-[#0F6B46]"
                >
                  <option value="">{lang === 'ne' ? 'सबै वर्ग' : 'All Categories'}</option>
                  {(data?.categories || []).map((cat) => (
                    <option key={cat.id} value={cat.slug}>
                      {lang === 'ne' ? cat.name_ne : cat.name_en}
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-2">
                <Button type="submit" className="w-full min-h-[44px]">
                  <Search className="w-4 h-4" />
                  <span>{lang === 'ne' ? 'खोज्नुहोस्' : 'Search'}</span>
                </Button>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-[#4B5563] font-medium">{lang === 'ne' ? 'छिटो छनोट:' : 'Quick Filters:'}</span>
              <button
                type="button"
                onClick={() => navigate('/marketplace?orgType=home_based_producer')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#FFF7ED] border border-[#FED7AA] text-[#9A3412] hover:bg-[#FFEDD5] font-medium cursor-pointer"
              >
                <Home className="w-3 h-3" />
                <span>{lang === 'ne' ? 'घरमै बनाइएका' : 'Homemade'}</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('/marketplace?q=अर्गानिक')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#EAF4EE] border border-[#C6DCCE] text-[#0F6B46] hover:bg-[#DCECE2] font-medium cursor-pointer"
              >
                <Leaf className="w-3 h-3" />
                <span>{lang === 'ne' ? 'अर्गानिक' : 'Organic'}</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('/marketplace?discounted=1')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#FAFAFA] border border-[#E5E7EB] text-[#1F2937] hover:bg-[#F3F4F6] font-medium cursor-pointer"
              >
                <span>{lang === 'ne' ? 'छुट भएका उत्पादन' : 'Deals'}</span>
              </button>
            </div>
          </form>

          {/* Full-Width 4-Column Quantitative Proof Row */}
          <div className="mt-8 grid grid-cols-2 lg:grid-cols-4 border border-[#E5E7EB] rounded-xl bg-white divide-y lg:divide-y-0 lg:divide-x divide-[#E5E7EB] shadow-xs overflow-hidden">
            <button
              type="button"
              onClick={() => navigate('/cooperatives')}
              className="p-5 text-left hover:bg-[#FAFAFA] transition-colors cursor-pointer group"
            >
              <p className="text-xs text-[#1F2937] group-hover:text-[#0F6B46]">{lang === 'ne' ? 'सूचीकृत संस्था तथा समूह' : 'Verified Organizations'}</p>
              <p className="mt-1 text-2xl font-bold text-[#18181B] tabular-nums inline-flex items-center gap-1.5">
                <span>
                  {loading
                    ? '—'
                    : lang === 'ne'
                    ? toNepaliDigits(data?.stats.approved_cooperatives ?? 0)
                    : data?.stats.approved_cooperatives ?? 0}
                </span>
                <ArrowRight className="w-4 h-4 text-[#0F6B46] opacity-100 group-hover:translate-x-0.5 transition-transform" />
              </p>
            </button>
            <button
              type="button"
              onClick={() => navigate('/marketplace')}
              className="p-5 text-left hover:bg-[#FAFAFA] transition-colors cursor-pointer group"
            >
              <p className="text-xs text-[#1F2937] group-hover:text-[#0F6B46]">{lang === 'ne' ? 'उपलब्ध वस्तु तथा सेवा' : 'Products & Services'}</p>
              <p className="mt-1 text-2xl font-bold text-[#18181B] tabular-nums inline-flex items-center gap-1.5">
                <span>
                  {loading
                    ? '—'
                    : lang === 'ne'
                    ? toNepaliDigits(data?.stats.published_products ?? 0)
                    : data?.stats.published_products ?? 0}
                </span>
                <ArrowRight className="w-4 h-4 text-[#0F6B46] opacity-100 group-hover:translate-x-0.5 transition-transform" />
              </p>
            </button>
            <button
              type="button"
              onClick={() => navigate('/cooperatives')}
              className="p-5 text-left hover:bg-[#FAFAFA] transition-colors cursor-pointer group"
            >
              <p className="text-xs text-[#1F2937] group-hover:text-[#0F6B46]">{lang === 'ne' ? 'सक्रिय जिल्ला' : 'Districts Covered'}</p>
              <p className="mt-1 text-2xl font-bold text-[#18181B] tabular-nums inline-flex items-center gap-1.5">
                <span>
                  {loading
                    ? '—'
                    : lang === 'ne'
                    ? toNepaliDigits(data?.stats.covered_districts ?? 0)
                    : data?.stats.covered_districts ?? 0}
                </span>
                <ArrowRight className="w-4 h-4 text-[#0F6B46] opacity-100 group-hover:translate-x-0.5 transition-transform" />
              </p>
            </button>
            <button
              type="button"
              onClick={() => navigate('/marketplace?b2bOnly=1')}
              className="p-5 text-left hover:bg-[#FAFAFA] transition-colors cursor-pointer group"
            >
              <p className="text-xs text-[#1F2937] group-hover:text-[#1D4E89]">{lang === 'ne' ? 'कारोबार प्रणाली' : 'Trade Modes'}</p>
              <p className="mt-1 text-base font-semibold text-[#1D4E89] group-hover:underline">
                {lang === 'ne' ? 'खुद्रा, थोक अर्डर, कोटेशन र १:१ वार्ता' : 'Retail, Bulk B2B, RFQ & Live Chat'}
              </p>
            </button>
            </div>
          </div>
        </section>
      </div>

      {/* Visual 3-Step How It Works */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6">
        <div className="text-center max-w-2xl mx-auto space-y-1.5">
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#18181B]">
            {lang === 'ne' ? 'कसरी काम गर्छ?' : 'How It Works'}
          </h2>
          <p className="text-sm sm:text-base text-[#1F2937]">
            {lang === 'ne'
              ? '३ सजिलो चरणमा सहकारी र स्थानीय उत्पादकका वस्तु सिधै अर्डर गर्नुहोस्।'
              : 'Three simple steps to order directly from Nepali cooperatives and local producers.'}
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {[
            {
              icon: Search,
              stepNe: '१. छान्नुहोस्',
              stepEn: '1. Choose Local Goods',
              descNe: 'जिल्ला वा वर्ग अनुसार शुद्ध मह, चिया, ढाका, अचार जस्ता वस्तु छान्नुहोस्।',
              descEn: 'Browse authentic honey, tea, Dhaka, pickles, crafts, and local goods by district.',
              ctaNe: 'बजार हेर्नुहोस्',
              ctaEn: 'Browse Marketplace',
              href: '/marketplace',
              color: 'bg-[#EBF2FA] text-[#1D4E89]',
            },
            {
              icon: ShoppingBag,
              stepNe: '२. सिधै अर्डर गर्नुहोस्',
              stepEn: '2. Order Without Account',
              descNe: 'खाता नखोली नै Guest Checkout बाट सुरक्षित रूपमा अर्डर पुष्टि गर्नुहोस्।',
              descEn: 'Place your order fast via Guest Checkout with COD, QR, or bank transfer.',
              ctaNe: cart.length > 0 ? 'चेकआउटमा जानुहोस्' : 'वस्तु छानेर अर्डर गर्नुहोस्',
              ctaEn: cart.length > 0 ? 'Go to Checkout' : 'Pick & Order Now',
              href: cart.length > 0 ? '/checkout' : '/marketplace',
              color: 'bg-[#EAF4EE] text-[#0F6B46]',
            },
            {
              icon: Truck,
              stepNe: '३. अर्डर ट्र्याक र प्राप्ति',
              stepEn: '3. Receive & Track',
              descNe: 'सुरक्षित कोडबाट अर्डरको स्थिति हेर्नुहोस् र सिधै उत्पादकबाट सामान पाउनुहोस्।',
              descEn: 'Track delivery with your code and receive goods straight from the producer.',
              ctaNe: 'अर्डर ट्र्याक गर्नुहोस्',
              ctaEn: 'Track Order',
              href: '/track-order',
              color: 'bg-[#FFF7ED] text-[#9A3412]',
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <a
                key={item.stepEn}
                href={item.href}
                onClick={(e) => {
                  e.preventDefault();
                  navigate(item.href);
                }}
                className="group bg-white border border-[#E5E7EB] hover:border-[#0F6B46]/60 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F6B46] rounded-xl p-5 flex items-start gap-4 transition-all duration-150 cursor-pointer"
              >
                <span className={`w-11 h-11 rounded-xl ${item.color} flex items-center justify-center shrink-0`}>
                  <Icon className="w-5 h-5" />
                </span>
                <div className="space-y-1.5 flex-1 min-w-0">
                  <h3 className="text-base sm:text-lg font-bold text-[#18181B] group-hover:text-[#0F6B46] transition-colors">
                    {lang === 'ne' ? item.stepNe : item.stepEn}
                  </h3>
                  <p className="text-sm text-[#1F2937] leading-relaxed">{lang === 'ne' ? item.descNe : item.descEn}</p>
                  <span className="inline-flex items-center gap-1 pt-0.5 text-xs font-semibold text-[#0F6B46] group-hover:underline">
                    <span>{lang === 'ne' ? item.ctaNe : item.ctaEn}</span>
                    <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                  </span>
                </div>
              </a>
            );
          })}
        </div>
      </section>

      {/* Section 2: Featured Products with Interactive Category Segmented Filter */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#E5E7EB] pb-4">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#18181B] leading-snug">
              {t('featuredProducts', lang)}
            </h2>
            <p className="text-sm sm:text-[15px] text-[#1F2937] leading-relaxed mt-1">
              {lang === 'ne'
                ? 'विभिन्न सहकारी, समूह र स्थानीय उद्यमका मौलिक उत्पादन एउटै कार्टमा जोड्नुहोस्।'
                : 'Combine authentic items from multiple cooperative, group, and local producer storefronts in one cart.'}
            </p>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                selectedCategory === 'all'
                  ? 'bg-[#0F6B46] text-white'
                  : 'bg-[#F3F4F6] text-[#1F2937] hover:text-[#18181B] hover:bg-[#E5E7EB]'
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
                    : 'bg-[#F3F4F6] text-[#1F2937] hover:text-[#18181B] hover:bg-[#E5E7EB]'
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
              <div key={n} className="h-80 rounded-xl bg-[#F3F4F6] animate-pulse" />
            ))}
          </div>
        ) : loadError && !data ? (
          <div className="py-10 px-4 text-center border border-[#FECACA] rounded-xl bg-[#FEF2F2] text-sm text-[#991B1B] space-y-3">
            <p>
              {lang === 'ne'
                ? 'इन्टरनेट ढिलो भएकाले बजार विवरण लोड हुन सकेन। कृपया फेरि प्रयास गर्नुहोस्।'
                : 'Could not load marketplace items due to a slow or interrupted connection.'}
            </p>
            <Button variant="outline" size="sm" onClick={loadMarketplace} className="bg-white">
              {lang === 'ne' ? 'फेरि प्रयास गर्नुहोस्' : 'Retry'}
            </Button>
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="py-12 text-center border border-[#E5E7EB] rounded-xl bg-white text-sm text-[#1F2937] space-y-3">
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
        <div className="flex items-end justify-between gap-4 border-b border-[#E5E7EB] pb-4">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#18181B]">
              {t('featuredCooperatives', lang)}
            </h2>
            <p className="text-sm text-[#1F2937] mt-1">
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
          {loading && !data
            ? [1, 2, 3, 4].map((n) => (
                <div key={`coop-skel-${n}`} className="h-72 rounded-xl border border-[#E5E7EB] bg-[#F3F4F6] animate-pulse" />
              ))
            : data?.featuredCooperatives.map((coop) => {
            const badge = getTrustBadge(coop);
            return (
            <div
              key={coop.id}
              onClick={() => navigate(`/store/${coop.slug}`)}
              className="group bg-white border border-[#E5E7EB] hover:border-[#0F6B46]/60 rounded-xl overflow-hidden flex flex-col justify-between hover:-translate-y-0.5 hover:shadow-sm transition-all duration-150 cursor-pointer"
            >
              <div>
                <div className="aspect-[16/10] bg-[#F3F4F6] relative">
                  <SafeImage
                    src={coop.banner_url || coop.logo_url}
                    alt={lang === 'ne' ? coop.store_name_ne : coop.store_name_en}
                    className="w-full h-full object-cover"
                  />
                  <span
                    className={`absolute top-2 right-2 inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[13px] font-semibold ${badge.className}`}
                  >
                    {badge.tier === 'home_producer' ? (
                      <Home className="w-3 h-3 shrink-0" />
                    ) : badge.tier === 'community_group' ? (
                      <Users className="w-3 h-3 shrink-0" />
                    ) : (
                      <ShieldCheck className="w-3 h-3 shrink-0" />
                    )}
                    <span>{lang === 'ne' ? badge.shortNe : badge.shortEn}</span>
                  </span>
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
                    <div className="flex flex-wrap items-center gap-1 text-xs text-[#4B5563]">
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
                  <h3 className="text-base font-semibold text-[#18181B] leading-snug group-hover:text-[#0F6B46] transition-colors">
                    {lang === 'ne' ? coop.store_name_ne : coop.store_name_en}
                  </h3>
                  <p className="text-xs text-[#1F2937] line-clamp-2">
                    {lang === 'ne' ? coop.tagline_ne : coop.tagline_en}
                  </p>
                </div>
              </div>
              <div className="px-4 py-3 border-t border-[#F3F4F6] flex items-center justify-between text-xs">
                <span className="text-[#1F2937] tabular-nums">
                  {lang === 'ne'
                    ? `${toNepaliDigits(coop.product_count)} उत्पादन`
                    : `${coop.product_count} products`}
                </span>
                <span className="font-semibold text-[#0F6B46] inline-flex items-center gap-1">
                  {t('viewStore', lang)} <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </div>
            </div>
            );
          })}
        </div>

        {/* Dedicated "Why Join Us?" Visual Infographic Section */}
        <div className="bg-[#0C2E22] border border-[#144433] rounded-xl overflow-hidden shadow-sm p-6 sm:p-10 space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-white/15 pb-5">
            <div className="space-y-1.5 max-w-2xl">
              <p className="text-xs font-semibold text-[#F0B44C] uppercase tracking-wider">
                {lang === 'ne' ? 'विक्रेता संस्था र उद्यमीका लागि' : 'For Sellers & Organizations'}
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-white leading-[1.28]">
                {lang === 'ne' ? 'किन जोडिने सहकारी बजार नेपालमा?' : 'Sell Directly Across Nepal in Minutes'}
              </h2>
            </div>
            <div className="flex flex-wrap gap-3 shrink-0">
              <Button onClick={() => navigate(coopCtaPath)} size="lg" className="bg-[#0F6B46] hover:bg-[#158A5B] text-white border border-[#1E9E6A]/40">
                <Store className="w-4 h-4" />
                <span>{coopCtaLabel}</span>
              </Button>
              <Button
                variant="outline"
                size="lg"
                onClick={() => navigate('/business')}
                className="bg-white/10 hover:bg-white/20 text-white border-white/25"
              >
                <Building2 className="w-4 h-4" />
                <span>{lang === 'ne' ? 'थोक खरिदकर्ता (B2B)' : 'For Business Buyers'}</span>
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              {
                icon: Smartphone,
                titleNe: 'मोबाइल OTP बाट छिटो दर्ता',
                titleEn: 'Fast Mobile OTP Setup',
                descNe: 'झन्झट बिना मोबाइल नम्बर प्रमाणित गरी केही मिनेटमै अनलाइन पसल खोल्नुहोस्।',
                descEn: 'Verify your phone via OTP and launch your digital store in minutes.',
                ctaNe: isCoopUser ? 'ड्यासबोर्ड खोल्नुहोस्' : 'अहिले दर्ता गर्नुहोस्',
                ctaEn: isCoopUser ? 'Open Dashboard' : 'Register Now',
                href: coopCtaPath,
              },
              {
                icon: QrCode,
                titleNe: 'आफ्नै पसल लिंक र QR पोस्टर',
                titleEn: 'Own Storefront & QR Poster',
                descNe: 'तपाईंको पसलको लिंक र QR कोड WhatsApp र Facebook मा एक क्लिकमै सेयर गर्नुहोस्।',
                descEn: 'Share your storefront link and printable QR poster on WhatsApp & Facebook.',
                ctaNe: isCoopUser ? 'पसल लिंक / QR' : 'पसलहरू हेर्नुहोस्',
                ctaEn: isCoopUser ? 'Store Link & QR' : 'View Storefronts',
                href: isCoopUser ? '/cooperative?tab=store_builder' : '/cooperatives',
              },
              {
                icon: ShieldCheck,
                titleNe: 'विश्वासको प्रमाणित चिन्ह',
                titleEn: 'Clear Verification Badge',
                descNe: 'प्रमाणित संस्था, सक्रिय समूह वा फोन-प्रमाणित घरैको उत्पादक भन्ने स्पष्ट पहिचान।',
                descEn: 'Display verified organization, community group, or phone-verified badges.',
                ctaNe: 'संस्था निर्देशिका',
                ctaEn: 'Explore Directory',
                href: '/cooperatives',
              },
              {
                icon: PackageCheck,
                titleNe: 'बिचौलिया बिना उचित मूल्य',
                titleEn: 'Direct Profit & Bulk Orders',
                descNe: 'खुद्रा मात्र होइन, होटल र मार्टबाट सिधै थोक अर्डर र कोटेशन पाउनुहोस्।',
                descEn: 'Keep fair margins on retail orders and unlock direct wholesale inquiries.',
                ctaNe: 'थोक B2B हेर्नुहोस्',
                ctaEn: 'Explore B2B',
                href: '/business',
              },
            ].map((card) => {
              const Icon = card.icon;
              return (
                <a
                  key={card.titleEn}
                  href={card.href}
                  onClick={(e) => {
                    e.preventDefault();
                    navigate(card.href);
                  }}
                  className="group rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 hover:border-[#F0B44C]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F0B44C] p-4 flex flex-col justify-between gap-3 transition-all duration-150 cursor-pointer"
                >
                  <div className="space-y-2">
                    <span className="w-9 h-9 rounded-lg bg-[#F0B44C]/20 text-[#F0B44C] flex items-center justify-center">
                      <Icon className="w-5 h-5" />
                    </span>
                    <h3 className="text-base font-bold text-white leading-snug group-hover:text-[#F0B44C] transition-colors">
                      {lang === 'ne' ? card.titleNe : card.titleEn}
                    </h3>
                    <p className="text-xs sm:text-sm text-[#F3F4F6] leading-relaxed">{lang === 'ne' ? card.descNe : card.descEn}</p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#F0B44C] group-hover:underline">
                    <span>{lang === 'ne' ? card.ctaNe : card.ctaEn}</span>
                    <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                  </span>
                </a>
              );
            })}
          </div>
        </div>
      </section>

      {/* Real Partner Highlights (derived strictly from live approved cooperatives in DB) */}
      {data?.featuredCooperatives && data.featuredCooperatives.some((c) => c.tagline_ne || c.tagline_en) && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-5">
          <div className="border-b border-[#E5E7EB] pb-3 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#18181B]">
                {lang === 'ne' ? 'हाम्रा सक्रिय साझेदारहरूको परिचय' : 'Active Partner Voices'}
              </h2>
              <p className="text-sm text-[#1F2937] mt-1">
                {lang === 'ne'
                  ? 'सहकारी बजार नेपालमा जोडिएर वास्तविक रूपमा उत्पादन बिक्री गरिरहेका संस्था र उत्पादकहरू।'
                  : 'Real cooperatives, groups, and local producers currently selling on Sahakari Bazar Nepal.'}
              </p>
            </div>
            <a
              href="/cooperatives"
              onClick={(e) => {
                e.preventDefault();
                navigate('/cooperatives');
              }}
              className="text-xs font-semibold text-[#0F6B46] hover:underline whitespace-nowrap"
            >
              {lang === 'ne' ? 'सबै पसल हेर्नुहोस् →' : 'See all stores →'}
            </a>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {data.featuredCooperatives
              .filter((c) => Boolean((lang === 'ne' ? c.tagline_ne : c.tagline_en)?.trim()))
              .slice(0, 3)
              .map((coop) => {
                const badge = getTrustBadge(coop);
                return (
                  <article
                    key={`voice-${coop.id}`}
                    onClick={() => navigate(`/store/${coop.slug}`)}
                    className="bg-white border border-[#E5E7EB] hover:border-[#0F6B46]/50 rounded-xl p-5 flex flex-col justify-between gap-4 cursor-pointer transition-colors"
                  >
                    <p className="text-sm sm:text-base text-[#1F2937] leading-relaxed">
                      “{lang === 'ne' ? coop.tagline_ne : coop.tagline_en}”
                    </p>
                    <div className="pt-3 border-t border-[#F3F4F6] flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#18181B] truncate">
                          {lang === 'ne' ? coop.store_name_ne : coop.store_name_en}
                        </p>
                        <p className="text-xs text-[#4B5563] truncate">
                          {coop.district}{coop.province ? ` · ${coop.province}` : ''}
                        </p>
                      </div>
                      <span className={`px-2 py-0.5 rounded border text-[13px] font-semibold shrink-0 ${badge.className}`}>
                        {lang === 'ne' ? badge.shortNe : badge.shortEn}
                      </span>
                    </div>
                  </article>
                );
              })}
          </div>
        </section>
      )}

      {/* SEO-Friendly Discovery Links: Homemade, Active Districts & Categories */}
      {data && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#F3F4F6] pb-3">
              <div>
                <h2 className="font-display text-lg sm:text-xl font-bold text-[#18181B]">
                  {lang === 'ne' ? 'जिल्ला, वर्ग र घरेलु उत्पादन अनुसार खोज्नुहोस्' : 'Explore by District, Category & Homemade'}
                </h2>
                <p className="text-xs text-[#4B5563] mt-0.5">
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
                <p className="text-xs font-semibold text-[#1F2937]">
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
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#E5E7EB] bg-[#FAFAFA] hover:border-[#0F6B46] hover:text-[#0F6B46] text-xs text-[#1F2937] transition-colors"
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
                <p className="text-xs font-semibold text-[#1F2937]">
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
                        className="px-2.5 py-1 rounded-md border border-[#E5E7EB] bg-white hover:border-[#0F6B46] hover:text-[#0F6B46] text-xs text-[#1F2937] transition-colors"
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

      {/* Section 4: Configurable SaaS Subscription Plans (Soft-hidden during Early Access) */}
      {SHOW_PUBLIC_PRICING_PLANS && data?.plans && data.plans.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6">
          <div className="border-b border-[#E5E7EB] pb-4">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#18181B]">
              {lang === 'ne' ? 'संस्था तथा उत्पादक सदस्यता योजनाहरू' : 'Organization & Producer SaaS Plans'}
            </h2>
            <p className="text-sm text-[#1F2937] mt-1">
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
                          : 'bg-white border-[#E5E7EB]'
                      }`}
                    >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-base font-bold text-[#18181B]">
                        {lang === 'ne' ? plan.name_ne : plan.name_en}
                      </h3>
                      {isHighlighted && (
                        <span className="text-xs font-semibold text-[#0F6B46] whitespace-nowrap">
                          {lang === 'ne' ? 'लोकप्रिय' : 'Popular'}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#1F2937] min-h-[34px]">
                      {lang === 'ne' ? plan.description_ne : plan.description_en}
                    </p>
                    <div className="pt-2 tabular-nums">
                      <span className={`text-xl font-bold ${isHighlighted ? 'text-[#0F6B46]' : 'text-[#18181B]'}`}>
                        {plan.monthly_price_npr === 0
                          ? lang === 'ne'
                            ? 'निःशुल्क'
                            : 'Free'
                          : formatNPR(plan.monthly_price_npr, lang)}
                      </span>
                      {plan.monthly_price_npr > 0 && (
                        <span className="text-xs text-[#4B5563]">/{lang === 'ne' ? 'महिना' : 'mo'}</span>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2 pt-3 border-t border-[#E5E7EB]/70 text-xs text-[#1F2937] tabular-nums">
                    <div className="flex justify-between">
                      <span>{lang === 'ne' ? 'अधिकतम उत्पादन' : 'Max Products'}</span>
                      <span className="font-semibold text-[#18181B]">
                        {lang === 'ne' ? toNepaliDigits(plan.max_products) : plan.max_products}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>{lang === 'ne' ? 'कर्मचारी खाता' : 'Staff Seats'}</span>
                      <span className="font-semibold text-[#18181B]">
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

      {!SHOW_PUBLIC_PRICING_PLANS && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="bg-white border border-[#E5E7EB] rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <p className="text-[13px] font-semibold text-[#0F6B46]">
                {lang === 'ne' ? 'प्रारम्भिक निःशुल्क पहुँच (Early Access)' : 'Free During Early Access'}
              </p>
              <h2 className="font-display text-2xl font-bold text-[#18181B]">
                {lang === 'ne'
                  ? 'अहिले दर्ता र अनलाइन पसल सञ्चालन पूर्णतः निःशुल्क छ'
                  : 'Joining and running your online shop is free right now'}
              </h2>
              <p className="text-sm text-[#1F2937] leading-relaxed">
                {lang === 'ne'
                  ? 'सहकारी, कृषक/महिला समूह तथा घरमै उत्पादन गर्ने उद्यमीहरूका लागि हाल कुनै शुल्क लाग्दैन। भविष्यमा सशुल्क योजना लागू भएमा कम्तीमा ३० दिनअगाडि पूर्व सूचना दिइनेछ र सुरुवाती सदस्यहरूलाई विशेष सहुलियत रहनेछ।'
                  : 'Cooperatives, community groups, and home producers can join with zero fees today. If paid plans are introduced later, we will give at least 30 days advance notice and special benefits for early members.'}
              </p>
            </div>
            <div className="shrink-0">
              <Button size="lg" onClick={() => navigate(coopCtaPath)} className="w-full md:w-auto whitespace-nowrap">
                <span>
                  {isCoopUser
                    ? lang === 'ne'
                      ? 'मेरो ड्यासबोर्ड'
                      : 'Open Dashboard'
                    : isSuperAdmin
                    ? lang === 'ne'
                      ? 'एडमिन प्यानल'
                      : 'Admin Panel'
                    : lang === 'ne'
                    ? 'निःशुल्क पसल खोल्नुहोस्'
                    : 'Open Free Shop'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </section>
      )}

      {/* Section 5: Frequently Asked Questions & Official References */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6">
        <div className="border-b border-[#E5E7EB] pb-4 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#18181B]">
              {lang === 'ne' ? 'बारम्बार सोधिने प्रश्नहरू' : 'Frequently Asked Questions'}
            </h2>
            <p className="text-sm text-[#1F2937] mt-1">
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

        <FaqSection compact showSearch={false} />

        <div className="bg-[#FAFAFA] border border-[#E5E7EB] rounded-xl px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#4B5563]">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-semibold text-[#1F2937]">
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
            <time dateTime="2026-12-28">{lang === 'ne' ? '२०२६-१२-२८' : '2026-12-28'}</time>
          </span>
        </div>
      </section>
    </div>
  );
}
