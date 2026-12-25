import { useEffect, useState } from 'react';
import { ExternalLink, Home, Leaf, Loader2, RotateCcw, Scale, Search, X } from 'lucide-react';
import { PRIMARY_ORG_TYPES } from '../../shared/organization-types';
import { AMPIS_SOURCE_URL } from '../../shared/ampis-commodities';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../lib/utils';
import { formatNPR, toNepaliDigits } from '../lib/bs-date';
import { COOP_TYPES, labelFor, t } from '../lib/i18n';
import { ProductCard, type ProductRecord } from '../components/ProductCard';
import { SafeImage } from '../components/SafeImage';
import { Input, Select } from '../components/ui/input';
import { Button } from '../components/ui/button';
import { toast } from 'sonner';

type ComparisonItem = ProductRecord & {
  deliveryConfig?: {
    default_fee_npr: number;
    free_delivery_threshold_npr: number;
    minimum_order_npr: number;
  } | null;
};

export function MarketplacePage() {
  const { lang, currentPath, navigate } = useApp();
  const initialParams = new URLSearchParams(window.location.search);
  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [categories, setCategories] = useState<Array<{ id: string; slug: string; name_ne: string; name_en: string }>>([]);
  const [q, setQ] = useState(initialParams.get('q') || '');
  const [category, setCategory] = useState(initialParams.get('category') || '');
  const [district, setDistrict] = useState(initialParams.get('district') || '');
  const [listingType, setListingType] = useState(initialParams.get('listingType') || '');
  const [orgType, setOrgType] = useState(initialParams.get('orgType') || '');
  const [maxMoq, setMaxMoq] = useState(initialParams.get('maxMoq') || '');
  const [b2bOnly, setB2bOnly] = useState(initialParams.get('b2bOnly') === '1');
  const [discounted, setDiscounted] = useState(initialParams.get('discounted') === '1');
  const [minPrice, setMinPrice] = useState(initialParams.get('minPrice') || '');
  const [maxPrice, setMaxPrice] = useState(initialParams.get('maxPrice') || '');
  const [organicOnly, setOrganicOnly] = useState(initialParams.get('organic') === '1');
  const [sort, setSort] = useState(initialParams.get('sort') || 'featured');
  const [suggestion, setSuggestion] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [compareList, setCompareList] = useState<ProductRecord[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareLoading, setCompareLoading] = useState(false);
  const [compareItems, setCompareItems] = useState<ComparisonItem[]>([]);

  const loadProducts = async (overrides?: {
    q?: string;
    category?: string;
    district?: string;
    listingType?: string;
    orgType?: string;
    maxMoq?: string;
    b2bOnly?: boolean;
    discounted?: boolean;
    sort?: string;
  }) => {
    setLoading(true);
    const nextQ = overrides?.q !== undefined ? overrides.q : q;
    const nextCat = overrides?.category !== undefined ? overrides.category : category;
    const nextDist = overrides?.district !== undefined ? overrides.district : district;
    const nextListingType = overrides?.listingType !== undefined ? overrides.listingType : listingType;
    const nextOrgType = overrides?.orgType !== undefined ? overrides.orgType : orgType;
    const nextMaxMoq = overrides?.maxMoq !== undefined ? overrides.maxMoq : maxMoq;
    const nextB2b = overrides?.b2bOnly !== undefined ? overrides.b2bOnly : b2bOnly;
    const nextDisc = overrides?.discounted !== undefined ? overrides.discounted : discounted;
    const nextSort = overrides?.sort !== undefined ? overrides.sort : sort;

    const params = new URLSearchParams();
    if (nextQ.trim()) params.set('q', nextQ.trim());
    if (nextCat) params.set('category', nextCat);
    if (nextDist.trim()) params.set('district', nextDist.trim());
    if (nextListingType) params.set('listingType', nextListingType);
    if (nextOrgType) params.set('orgType', nextOrgType);
    if (nextMaxMoq.trim()) params.set('maxMoq', nextMaxMoq.trim());
    if (nextB2b) params.set('b2bOnly', '1');
    if (nextDisc) params.set('discounted', '1');
    if (nextSort) params.set('sort', nextSort);

    const res = await apiFetch<{ products: ProductRecord[]; suggestion?: string | null }>(
      `/api/public/products?${params.toString()}`
    );
    if (res.ok) {
      setProducts(res.data.products);
      setSuggestion(res.data.suggestion || null);
    }
    setLoading(false);
  };

  useEffect(() => {
    apiFetch<{ categories: Array<{ id: string; slug: string; name_ne: string; name_en: string }> }>('/api/public/marketplace').then(
      (res) => {
        if (res.ok) setCategories(res.data.categories);
      }
    );
  }, []);

  useEffect(() => {
    const searchStr = currentPath.includes('?') ? currentPath.slice(currentPath.indexOf('?')) : '';
    const params = new URLSearchParams(searchStr);
    const urlQ = params.get('q') || '';
    const urlCat = params.get('category') || '';
    const urlDist = params.get('district') || '';
    const urlListing = params.get('listingType') || '';
    const urlOrgType = params.get('orgType') || '';
    const urlMaxMoq = params.get('maxMoq') || '';
    const urlB2b = params.get('b2bOnly') === '1';
    const urlDisc = params.get('discounted') === '1';
    const urlSort = params.get('sort') || 'featured';
    setQ(urlQ);
    setCategory(urlCat);
    setDistrict(urlDist);
    setListingType(urlListing);
    setOrgType(urlOrgType);
    setMaxMoq(urlMaxMoq);
    setB2bOnly(urlB2b);
    setDiscounted(urlDisc);
    setSort(urlSort);
    loadProducts({
      q: urlQ,
      category: urlCat,
      district: urlDist,
      listingType: urlListing,
      orgType: urlOrgType,
      maxMoq: urlMaxMoq,
      b2bOnly: urlB2b,
      discounted: urlDisc,
      sort: urlSort,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPath]);

  useEffect(() => {
    loadProducts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category, listingType, orgType, b2bOnly, discounted, sort]);

  const handleResetFilters = () => {
    setQ('');
    setCategory('');
    setDistrict('');
    setListingType('');
    setOrgType('');
    setMaxMoq('');
    setB2bOnly(false);
    setDiscounted(false);
    setMinPrice('');
    setMaxPrice('');
    setOrganicOnly(false);
    setSort('featured');
    loadProducts({
      q: '',
      category: '',
      district: '',
      listingType: '',
      orgType: '',
      maxMoq: '',
      b2bOnly: false,
      discounted: false,
      sort: 'featured',
    });
  };

  const toggleCompare = (product: ProductRecord) => {
    setCompareList((prev) => {
      const exists = prev.some((p) => p.id === product.id);
      if (exists) return prev.filter((p) => p.id !== product.id);
      if (prev.length >= 4) {
        toast.error(lang === 'ne' ? 'एकैपटकमा अधिकतम ४ वस्तु मात्र तुलना गर्न सकिन्छ।' : 'Compare up to 4 items at once.');
        return prev;
      }
      return [...prev, product];
    });
  };

  const openComparison = async () => {
    if (compareList.length < 2) {
      toast.error(lang === 'ne' ? 'तुलना गर्न कम्तीमा २ वस्तु छान्नुहोस्।' : 'Select at least 2 items to compare.');
      return;
    }
    setCompareOpen(true);
    setCompareLoading(true);
    const ids = compareList.map((p) => p.id).join(',');
    const res = await apiFetch<{ items: ComparisonItem[] }>(`/api/public/products/compare?ids=${encodeURIComponent(ids)}`);
    setCompareLoading(false);
    if (res.ok) {
      setCompareItems(res.data.items);
    } else {
      setCompareItems(compareList);
    }
  };

  const visibleProducts = products.filter((p) => {
    const activePrice =
      p.discount_price_npr && p.discount_price_npr > 0 ? p.discount_price_npr : p.price_npr;
    const minVal = minPrice.trim() ? Number(minPrice) : null;
    const maxVal = maxPrice.trim() ? Number(maxPrice) : null;
    if (minVal !== null && Number.isFinite(minVal) && activePrice < minVal) return false;
    if (maxVal !== null && Number.isFinite(maxVal) && activePrice > maxVal) return false;
    if (organicOnly) {
      const hay = `${p.name_ne || ''} ${p.name_en || ''} ${p.short_description_ne || ''} ${p.short_description_en || ''}`
        .normalize('NFC')
        .toLowerCase();
      if (!/(अर्गानिक|अर्ग्यानिक|जैविक|organic)/i.test(hay)) return false;
    }
    return true;
  });

  const hasActiveFilter = Boolean(
    q.trim() ||
      category ||
      district.trim() ||
      listingType ||
      orgType ||
      maxMoq.trim() ||
      minPrice.trim() ||
      maxPrice.trim() ||
      organicOnly ||
      b2bOnly ||
      discounted ||
      sort !== 'featured'
  );
  const selectedCategoryObj = categories.find((c) => c.slug === category);
  const isHomemadeView = orgType === 'home_based_producer';
  const activeOrgLabel = orgType ? labelFor(COOP_TYPES, orgType, lang) : '';

  const dynamicHeading = (() => {
    const parts: string[] = [];
    if (district.trim()) parts.push(lang === 'ne' ? `${district.trim()}का` : `${district.trim()}`);
    if (isHomemadeView) {
      parts.push(lang === 'ne' ? 'घरमै बनाइएका शुद्ध उत्पादनहरू' : 'Homemade Local Products');
    } else if (selectedCategoryObj) {
      parts.push(
        lang === 'ne'
          ? `${selectedCategoryObj.name_ne} उत्पादनहरू`
          : `${selectedCategoryObj.name_en} Products`
      );
    } else if (orgType) {
      parts.push(lang === 'ne' ? `${activeOrgLabel}का उत्पादनहरू` : `${activeOrgLabel} Products`);
    } else {
      parts.push(
        lang === 'ne'
          ? district.trim()
            ? 'स्थानीय तथा सहकारी उत्पादनहरू'
            : 'राष्ट्रिय साझा वस्तु तथा सेवा बजार'
          : district.trim()
          ? 'Local & Cooperative Products'
          : 'National Products & Services Marketplace'
      );
    }
    return parts.join(' ');
  })();

  const dynamicSubtitle = (() => {
    if (isHomemadeView) {
      return lang === 'ne'
        ? 'नेपालभरका घरैबाट ताजा र शुद्ध सामग्री उत्पादन गर्ने उद्यमीहरूका वस्तुहरू सिधै खरिद गर्नुहोस्।'
        : 'Buy authentic, small-batch homemade goods directly from individual home-based producers across Nepal.';
    }
    if (district.trim()) {
      return lang === 'ne'
        ? `${district.trim()} जिल्लाका सहकारी, समूह र घरैका उत्पादकहरूबाट सिधै अर्डर गर्नुहोस्।`
        : `Order directly from cooperatives, groups, and home producers in ${district.trim()}, Nepal.`;
    }
    if (selectedCategoryObj) {
      return lang === 'ne'
        ? `नेपालभरका प्रमाणित संस्था, समूह र उत्पादकहरूका ${selectedCategoryObj.name_ne} सामग्री तुलना गरी सिधै खरिद गर्नुहोस्।`
        : `Browse and compare ${selectedCategoryObj.name_en} from cooperatives, groups, and local producers across Nepal.`;
    }
    return lang === 'ne'
      ? 'सहकारी, समूह तथा घरैका उत्पादकहरूद्वारा उत्पादित वस्तु र सेवा खोज्नुहोस्, तुलना गर्नुहोस् र सिधै व्यापार गर्नुहोस्।'
      : 'Search and compare products, services, and supply capacities from cooperatives, groups, and home-based producers across Nepal.';
  })();

  useEffect(() => {
    const suffix = 'सहकारी बजार नेपाल — Sahakari Bazar Nepal';
    const pageTitle =
      district.trim() || category || orgType
        ? `${dynamicHeading} — ${suffix}`
        : `बजार — ${suffix}`;
    document.title = pageTitle;

    const setMeta = (attr: 'name' | 'property', key: string, content: string) => {
      let el = document.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.setAttribute('content', content);
    };

    const desc = dynamicSubtitle.slice(0, 160);
    setMeta('name', 'description', desc);
    setMeta('property', 'og:title', pageTitle);
    setMeta('property', 'og:description', desc);
    setMeta('name', 'twitter:title', pageTitle);
    setMeta('name', 'twitter:description', desc);

    const seoParams = new URLSearchParams();
    if (district.trim()) seoParams.set('district', district.trim());
    if (category) seoParams.set('category', category);
    if (orgType) seoParams.set('orgType', orgType);
    const canonicalUrl = `${window.location.origin}/marketplace${seoParams.toString() ? `?${seoParams.toString()}` : ''}`;
    const canonical = document.querySelector('link[rel="canonical"]');
    if (canonical) canonical.setAttribute('href', canonicalUrl);

    const scriptId = 'ld-json-marketplace';
    document.getElementById(scriptId)?.remove();
    const script = document.createElement('script');
    script.id = scriptId;
    script.type = 'application/ld+json';
    script.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: dynamicHeading,
      description: desc,
      url: canonicalUrl,
      numberOfItems: products.length,
    });
    document.head.appendChild(script);
    return () => {
      document.getElementById(scriptId)?.remove();
    };
  }, [dynamicHeading, dynamicSubtitle, district, category, orgType, products.length]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8 pb-24">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#D2DFD7] pb-5">
        <div className="space-y-2 max-w-3xl">
          <h1 className="font-display text-3xl font-bold text-[#0C2A1E]">
            {dynamicHeading}
          </h1>
          <p className="text-sm text-[#284035]">
            {dynamicSubtitle}
          </p>
        </div>
        <a
          href={AMPIS_SOURCE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl border border-[#D2DFD7] bg-[#F4F7F5] hover:bg-[#E8EFEA] transition-colors shrink-0 max-w-xs"
        >
          <ExternalLink className="w-4 h-4 text-[#0F6B46] mt-0.5 shrink-0" />
          <div className="space-y-0.5">
            <p className="text-xs font-semibold text-[#0C2A1E]">
              {lang === 'ne' ? 'आजको सरकारी बजारभाउ हेर्नुहोस् (AMPIS)' : 'Official Govt Wholesale Prices (AMPIS)'}
            </p>
            <p className="text-[11px] text-[#496257] leading-snug">
              {lang === 'ne'
                ? 'कृषि विभागको थोक सन्दर्भ मूल्य (खुद्रा/अर्ग्यानिक फरक हुन सक्छ)।'
                : 'Dept. of Agriculture wholesale reference (retail/organic may vary).'}
            </p>
          </div>
        </a>
      </div>

      {/* Filter Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          loadProducts();
        }}
        className="space-y-3 bg-white p-4 border border-[#D2DFD7] rounded-xl"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="lg:col-span-2 relative">
            <Search className="w-4 h-4 text-[#496257] absolute left-3 top-3" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t('searchPlaceholder', lang)}
              className="pl-9"
            />
          </div>

          <Select value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">{t('allCategories', lang)}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.slug}>
                {lang === 'ne' ? c.name_ne : c.name_en}
              </option>
            ))}
          </Select>

          <Select value={listingType} onChange={(e) => setListingType(e.target.value)}>
            <option value="">{lang === 'ne' ? 'सबै (वस्तु र सेवा)' : 'All (Products & Services)'}</option>
            <option value="product">{lang === 'ne' ? 'उत्पादन मात्र' : 'Products Only'}</option>
            <option value="service">{lang === 'ne' ? 'सेवा मात्र' : 'Services Only'}</option>
          </Select>

          <Select value={orgType} onChange={(e) => setOrgType(e.target.value)}>
            <option value="">{lang === 'ne' ? 'सबै संस्था/समूह प्रकार' : 'All Organization Types'}</option>
            {PRIMARY_ORG_TYPES.map((item) => (
              <option key={item.value} value={item.value}>
                {lang === 'ne' ? item.ne : item.en}
              </option>
            ))}
          </Select>

          <Select value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="featured">{lang === 'ne' ? 'विशेष क्रम' : 'Featured'}</option>
            <option value="newest">{lang === 'ne' ? 'नयाँ आगमन' : 'New Arrivals'}</option>
            <option value="price_asc">{lang === 'ne' ? 'कम मूल्य पहिले' : 'Price: Low to High'}</option>
            <option value="price_desc">{lang === 'ne' ? 'बढी मूल्य पहिले' : 'Price: High to Low'}</option>
          </Select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-center pt-1">
          <Input
            value={district}
            onChange={(e) => setDistrict(e.target.value)}
            placeholder={lang === 'ne' ? 'जिल्ला (जस्तै: इलाम, जुम्ला)' : 'District (e.g. Ilam, Jumla)'}
          />
          <div className="flex items-center gap-1.5">
            <Input
              type="number"
              min="0"
              value={minPrice}
              onChange={(e) => setMinPrice(e.target.value)}
              placeholder={lang === 'ne' ? 'न्यूनतम रु.' : 'Min NPR'}
              aria-label={lang === 'ne' ? 'न्यूनतम मूल्य' : 'Minimum price'}
            />
            <span className="text-xs text-[#496257]">–</span>
            <Input
              type="number"
              min="0"
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              placeholder={lang === 'ne' ? 'अधिकतम रु.' : 'Max NPR'}
              aria-label={lang === 'ne' ? 'अधिकतम मूल्य' : 'Maximum price'}
            />
          </div>
          <div className="lg:col-span-4 flex flex-wrap items-center gap-2 justify-end">
            <button
              type="button"
              onClick={() => setOrganicOnly((v) => !v)}
              className={`h-10 px-3 rounded-lg text-xs font-medium border inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                organicOnly
                  ? 'bg-[#0F6B46] text-white border-[#0F6B46]'
                  : 'bg-[#EAF4EE] text-[#0F6B46] border-[#C6DCCE] hover:bg-[#DCECE2]'
              }`}
            >
              <Leaf className="w-3.5 h-3.5 shrink-0" />
              <span>{lang === 'ne' ? 'अर्गानिक' : 'Organic'}</span>
            </button>
            <button
              type="button"
              onClick={() => setOrgType((prev) => (prev === 'home_based_producer' ? '' : 'home_based_producer'))}
              className={`h-10 px-3 rounded-lg text-xs font-medium border inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                isHomemadeView
                  ? 'bg-[#9A3412] text-white border-[#9A3412]'
                  : 'bg-[#FFF7ED] text-[#9A3412] border-[#FED7AA] hover:bg-[#FFEDD5]'
              }`}
            >
              <Home className="w-3.5 h-3.5 shrink-0" />
              <span>{lang === 'ne' ? 'घरमै बनाइएका' : 'Homemade'}</span>
            </button>
            <button
              type="button"
              onClick={() => setB2bOnly((v) => !v)}
              className={`h-10 px-3 rounded-lg text-xs font-medium border whitespace-nowrap cursor-pointer ${
                b2bOnly ? 'bg-[#0C2E22] text-white border-[#0C2A1E]' : 'bg-white text-[#284035] border-[#D2DFD7]'
              }`}
            >
              {lang === 'ne' ? 'थोक / B2B उपलब्ध मात्र' : 'B2B / Bulk Ready'}
            </button>
            <button
              type="button"
              onClick={() => setDiscounted((d) => !d)}
              className={`h-10 px-3 rounded-lg text-xs font-medium border whitespace-nowrap cursor-pointer ${
                discounted ? 'bg-[#0F6B46] text-white border-[#0F6B46]' : 'bg-white text-[#284035] border-[#D2DFD7]'
              }`}
            >
              {lang === 'ne' ? 'छुट मात्र' : 'Deals'}
            </button>
            <Button type="submit" disabled={loading}>
              {loading ? t('loading', lang) : lang === 'ne' ? 'खोज्नुहोस्' : 'Apply Filter'}
            </Button>
            {hasActiveFilter && (
              <button
                type="button"
                onClick={handleResetFilters}
                title={lang === 'ne' ? 'फिल्टर रिसेट' : 'Reset Filters'}
                className="h-10 w-10 inline-flex items-center justify-center rounded-lg border border-[#D2DFD7] text-[#284035] hover:text-[#0C2A1E] hover:bg-[#E8EFEA] shrink-0 cursor-pointer"
                aria-label="Reset filters"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </form>

      {suggestion && q.trim() && (
        <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 bg-[#F4F7F5] border border-[#D2DFD7] rounded-xl text-sm text-[#284035]">
          <span>{lang === 'ne' ? 'के तपाईँले' : 'Did you mean'}</span>
          <button
            type="button"
            onClick={() => {
              setQ(suggestion);
              loadProducts({ q: suggestion });
            }}
            className="font-semibold text-[#0F6B46] underline hover:text-[#0C2A1E] cursor-pointer"
          >
            &ldquo;{suggestion}&rdquo;
          </button>
          <span>{lang === 'ne' ? 'खोज्नुभएको हो?' : '?'}</span>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
            <div key={n} className="h-80 rounded-xl bg-[#E8EFEA] animate-pulse" />
          ))}
        </div>
      ) : visibleProducts.length === 0 ? (
        <div className="py-16 text-center bg-white border border-[#D2DFD7] rounded-xl space-y-3">
          <p className="text-sm text-[#284035]">
            {lang === 'ne' ? 'खोज अनुसार कुनै वस्तु वा सेवा फेला परेन।' : 'No matching products or services found.'}
          </p>
          <Button variant="outline" onClick={handleResetFilters}>
            {lang === 'ne' ? 'फिल्टर रिसेट गर्नुहोस्' : 'Reset Filters'}
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {visibleProducts.map((prod) => (
            <ProductCard
              key={prod.id}
              product={prod}
              compareSelected={compareList.some((c) => c.id === prod.id)}
              onToggleCompare={toggleCompare}
            />
          ))}
        </div>
      )}

      {/* Sticky Comparison Tray */}
      {compareList.length > 0 && (
        <div className="fixed bottom-[74px] md:bottom-4 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-1.5rem)] max-w-4xl bg-[#0C2E22] text-white rounded-xl px-4 py-3 shadow-xl border border-[#1E5B44] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 overflow-x-auto">
            <span className="text-xs font-semibold inline-flex items-center gap-1.5 shrink-0">
              <Scale className="w-4 h-4 text-[#F0B44C]" />
              {lang === 'ne'
                ? `तुलना सूची (${toNepaliDigits(compareList.length)}/४)`
                : `Compare (${compareList.length}/4)`}
            </span>
            <div className="flex items-center gap-1.5">
              {compareList.map((item) => (
                <span
                  key={item.id}
                  className="inline-flex items-center gap-1 text-xs bg-white/10 px-2 py-1 rounded-md max-w-[150px]"
                >
                  <span className="truncate">{lang === 'ne' ? item.name_ne : item.name_en}</span>
                  <button
                    type="button"
                    onClick={() => toggleCompare(item)}
                    className="hover:text-red-300 cursor-pointer"
                    aria-label="Remove from compare"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setCompareList([])}
              className="text-xs text-[#C8DBD2] hover:text-white px-2 py-1 cursor-pointer"
            >
              {lang === 'ne' ? 'खाली गर्नुहोस्' : 'Clear'}
            </button>
            <Button
              size="sm"
              className="bg-[#0F6B46] hover:bg-[#0B5235] text-white"
              onClick={openComparison}
            >
              {lang === 'ne' ? 'सप्लायर र वस्तु तुलना गर्नुहोस्' : 'Compare Suppliers & Items'}
            </Button>
          </div>
        </div>
      )}

      {/* Side-by-Side Comparison Modal */}
      {compareOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setCompareOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-5xl bg-white border border-[#D2DFD7] rounded-xl overflow-hidden max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[#D2DFD7] bg-[#F4F7F5] flex items-center justify-between">
              <div>
                <h2 className="font-display text-lg font-bold text-[#0C2A1E]">
                  {lang === 'ne' ? 'उत्पादन तथा सप्लायर तुलना तालिका' : 'Product & Supplier Side-by-Side Comparison'}
                </h2>
                <p className="text-xs text-[#284035]">
                  {lang === 'ne' ? 'दर, न्यूनतम अर्डर, क्षमता र डेलिभरी सर्त तुलना गर्नुहोस्।' : 'Compare unit rate, MOQ, supply capacity, and delivery terms.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCompareOpen(false)}
                className="h-8 w-8 rounded-lg hover:bg-[#D2DFD7]/60 inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-auto">
              {compareLoading ? (
                <div className="py-12 flex items-center justify-center gap-2 text-sm text-[#284035]">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{t('loading', lang)}</span>
                </div>
              ) : (
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-[#D2DFD7]">
                      <th className="py-3 pr-4 font-semibold text-[#284035] w-40">{lang === 'ne' ? 'विवरण' : 'Attribute'}</th>
                      {compareItems.map((item) => (
                        <th key={item.id} className="py-3 px-3 min-w-[180px] align-top">
                          <div className="space-y-2">
                            <button
                              type="button"
                              onClick={() => {
                                setCompareOpen(false);
                                navigate(`/product/${item.slug}`);
                              }}
                              className="h-24 w-full rounded-lg overflow-hidden bg-[#E8EFEA] border border-[#D2DFD7] block cursor-pointer hover:opacity-90 transition-opacity"
                            >
                              <SafeImage
                                src={item.image_url}
                                alt={lang === 'ne' ? item.name_ne : item.name_en}
                                variant="product"
                                compact
                                lang={lang}
                                className="w-full h-full object-cover"
                              />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setCompareOpen(false);
                                navigate(`/product/${item.slug}`);
                              }}
                              className="font-semibold text-[#0C2A1E] hover:text-[#0F6B46] text-left cursor-pointer"
                            >
                              {lang === 'ne' ? item.name_ne : item.name_en}
                            </button>
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8EFEA] tabular-nums">
                    <tr>
                      <td className="py-2.5 pr-4 font-medium text-[#284035]">{lang === 'ne' ? 'प्रभावी मूल्य' : 'Effective Rate'}</td>
                      {compareItems.map((item) => {
                        const eff = item.discount_price_npr && item.discount_price_npr > 0 ? item.discount_price_npr : item.price_npr;
                        return (
                          <td key={item.id} className="py-2.5 px-3 font-bold text-[#0C2A1E]">
                            {formatNPR(eff, lang)} / {lang === 'ne' ? item.unit_label_ne : item.unit_label_en}
                          </td>
                        );
                      })}
                    </tr>
                    <tr>
                      <td className="py-2.5 pr-4 font-medium text-[#284035]">{lang === 'ne' ? 'किसिम' : 'Listing Type'}</td>
                      {compareItems.map((item) => (
                        <td key={item.id} className="py-2.5 px-3">
                          <button
                            type="button"
                            onClick={() => {
                              const nextType = item.listing_type === 'service' ? 'service' : 'product';
                              setCompareOpen(false);
                              setListingType(nextType);
                              loadProducts({ listingType: nextType });
                            }}
                            className="hover:text-[#0F6B46] hover:underline cursor-pointer"
                          >
                            {item.listing_type === 'service' ? (lang === 'ne' ? 'सेवा' : 'Service') : lang === 'ne' ? 'उत्पादन' : 'Product'}
                          </button>
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="py-2.5 pr-4 font-medium text-[#284035]">{lang === 'ne' ? 'न्यूनतम अर्डर (MOQ)' : 'Min Order Qty (MOQ)'}</td>
                      {compareItems.map((item) => (
                        <td key={item.id} className="py-2.5 px-3">
                          {item.min_order_qty || 1} {lang === 'ne' ? item.unit_label_ne : item.unit_label_en}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="py-2.5 pr-4 font-medium text-[#284035]">{lang === 'ne' ? 'उपलब्ध मौज्दात' : 'Available Stock'}</td>
                      {compareItems.map((item) => (
                        <td key={item.id} className="py-2.5 px-3">{item.stock_quantity}</td>
                      ))}
                    </tr>
                    <tr>
                      <td className="py-2.5 pr-4 font-medium text-[#284035]">{lang === 'ne' ? 'आपूर्ति क्षमता' : 'Supply Capacity'}</td>
                      {compareItems.map((item) => (
                        <td key={item.id} className="py-2.5 px-3 font-sans">
                          {item.supply_capacity || item.cooperative_capacity || '—'}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="py-2.5 pr-4 font-medium text-[#284035]">{lang === 'ne' ? 'उत्पादन स्थान' : 'Production Location'}</td>
                      {compareItems.map((item) => (
                        <td key={item.id} className="py-2.5 px-3 font-sans">
                          {item.production_location || item.cooperative_district ? (
                            <button
                              type="button"
                              onClick={() => {
                                setCompareOpen(false);
                                if (item.cooperative_district && !item.production_location) {
                                  setDistrict(item.cooperative_district);
                                  loadProducts({ district: item.cooperative_district });
                                } else {
                                  const loc = item.production_location || item.cooperative_district || '';
                                  setQ(loc);
                                  loadProducts({ q: loc });
                                }
                              }}
                              className="hover:text-[#0F6B46] hover:underline text-left cursor-pointer"
                            >
                              {item.production_location || item.cooperative_district}
                            </button>
                          ) : (
                            '—'
                          )}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="py-2.5 pr-4 font-medium text-[#284035]">{lang === 'ne' ? 'उत्पादक / संस्था' : 'Supplier / Organization'}</td>
                      {compareItems.map((item) => (
                        <td key={item.id} className="py-2.5 px-3 font-sans">
                          <button
                            type="button"
                            onClick={() => {
                              setCompareOpen(false);
                              navigate(`/store/${item.cooperative_slug}`);
                            }}
                            className="text-[#0F6B46] hover:underline font-medium inline-flex items-center gap-1 cursor-pointer"
                          >
                            <span>{lang === 'ne' ? item.store_name_ne : item.store_name_en}</span>
                            <ExternalLink className="w-3 h-3" />
                          </button>
                          {item.cooperative_type && (
                            <button
                              type="button"
                              onClick={() => {
                                setCompareOpen(false);
                                navigate(`/cooperatives?type=${encodeURIComponent(item.cooperative_type || '')}`);
                              }}
                              className="text-xs text-[#496257] hover:text-[#0F6B46] hover:underline block cursor-pointer"
                            >
                              {labelFor(COOP_TYPES, item.cooperative_type, lang)}
                            </button>
                          )}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="py-2.5 pr-4 font-medium text-[#284035]">{lang === 'ne' ? 'डेलिभरी शुल्क' : 'Delivery Fee'}</td>
                      {compareItems.map((item) => (
                        <td key={item.id} className="py-2.5 px-3">
                          {item.deliveryConfig
                            ? `${formatNPR(item.deliveryConfig.default_fee_npr, lang)} (${lang === 'ne' ? 'निःशुल्क माथि' : 'Free >'} ${formatNPR(item.deliveryConfig.free_delivery_threshold_npr, lang)})`
                            : '—'}
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
