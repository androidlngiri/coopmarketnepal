import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChefHat,
  Globe,
  Heart,
  Home,
  Loader2,
  MapPin,
  MessageSquare,
  Minus,
  PackageCheck,
  Phone,
  Plus,
  Quote,
  Scale,
  Send,
  Share2,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
  Truck,
  Users,
} from 'lucide-react';
import { getTrustBadge } from '../../shared/organization-types';
import { useApp } from '../context/AppContext';
import { apiFetch, resolveStoreDisplayName, safeExternalUrl, toNepalViberUrl, toNepalWhatsAppUrl } from '../lib/utils';
import { trackPlatformEvent } from '../lib/analytics';
import { formatNPR, normalizeUnitLabel, toNepaliDigits } from '../lib/bs-date';
import { COOP_TYPES, labelFor, STATUS_LABELS, t } from '../lib/i18n';
import { SafeImage } from '../components/SafeImage';
import { ProductCard, type ProductAiDetails, type ProductRecord } from '../components/ProductCard';
import { B2BQuickActionModal, type B2BActionMode } from '../components/b2b/B2BQuickActionModal';
import { ProductReviewsSection } from '../components/ProductReviewsSection';
import { SocialShareWidget } from '../components/SocialShareWidget';
import { Button } from '../components/ui/button';
import { toast } from 'sonner';

interface ProductDetailResponse {
  product: ProductRecord & {
    sku: string;
    description_ne: string;
    description_en: string;
    origin_district: string;
    producer_name: string;
    cooperative_name_ne: string;
    cooperative_name_en: string;
    cooperative_province: string;
    registration_number: string;
    org_metadata_json?: Record<string, unknown> | null;
    producer_type?: 'cooperative' | 'member';
    producer_member?: {
      id: string;
      name_ne: string;
      name_en: string;
      ward_or_village?: string | null;
      district?: string | null;
      bio_ne?: string | null;
      bio_en?: string | null;
      photo_url?: string | null;
    } | null;
  };
  images: Array<{ id: string; image_url: string; alt_text: string }>;
  deliveryConfig: {
    default_fee_npr: number;
    free_delivery_threshold_npr: number;
    pickup_enabled: number;
    delivery_instructions_ne: string;
    delivery_areas: string[];
  } | null;
  related: ProductRecord[];
}

export function ProductDetailPage({ slug }: { slug: string }) {
  const { lang, navigate, addToCart, user } = useApp();
  const [data, setData] = useState<ProductDetailResponse | null>(null);
  const [activeImage, setActiveImage] = useState<string>('');
  const [qty, setQty] = useState(1);
  const [error, setError] = useState('');
  const [savedInWishlist, setSavedInWishlist] = useState(false);
  const [wishlistBusy, setWishlistBusy] = useState(false);
  const [qaQuestion, setQaQuestion] = useState('');
  const [qaAnswer, setQaAnswer] = useState('');
  const [qaError, setQaError] = useState('');
  const [qaLoading, setQaLoading] = useState(false);
  const [b2bModalMode, setB2bModalMode] = useState<B2BActionMode | null>(null);

  useEffect(() => {
    setError('');
    setQty(1);
    setData(null);
    setQaQuestion('');
    setQaAnswer('');
    setQaError('');
    apiFetch<ProductDetailResponse>(`/api/public/products/${slug}`).then((res) => {
      if (res.ok) {
        setData(res.data);
        if (res.data.product?.id) {
          trackPlatformEvent({
            eventType: 'product_view',
            productId: res.data.product.id,
            cooperativeId: res.data.product.cooperative_id || undefined,
          });
        }
        setActiveImage(res.data.images[0]?.image_url || '');
        const pStock = Math.max(1, Math.floor(Number(res.data.product.stock_quantity || 1)));
        const pMoq = Math.max(1, Math.floor(Number(res.data.product.min_order_qty || 1)));
        setQty(Math.min(pStock, pMoq));
      } else {
        setError(res.error || 'उत्पादन फेला परेन।');
      }
    });
  }, [slug]);

  useEffect(() => {
    if (!user || !data?.product?.id) {
      setSavedInWishlist(false);
      return;
    }
    apiFetch<{ items: Array<{ id: string }> }>('/api/buyer/wishlist').then((res) => {
      if (res.ok) {
        setSavedInWishlist(res.data.items.some((item) => item.id === data.product.id));
      }
    });
  }, [user, data?.product?.id]);

  useEffect(() => {
    if (!data?.product) return;
    const p = data.product;
    const seoTitle =
      (lang === 'ne' ? p.seo_title_ne : p.seo_title_en) ||
      `${lang === 'ne' ? p.name_ne : p.name_en} | ${lang === 'ne' ? 'सहकारी बजार नेपाल' : 'Sahakari Bazar Nepal'}`;
    const seoDesc =
      (lang === 'ne' ? p.seo_meta_description_ne : p.seo_meta_description_en) ||
      (lang === 'ne' ? p.short_description_ne || p.description_ne : p.short_description_en || p.description_en) ||
      '';
    const rawPrice = Number(p.discount_price_npr || p.price_npr || 0);
    const primaryImg = data.images?.[0]?.image_url || `${window.location.origin}/images/og-sahakari-bazar.jpg`;
    const absImg = primaryImg.startsWith('http') ? primaryImg : `${window.location.origin}${primaryImg.startsWith('/') ? '' : '/'}${primaryImg}`;
    const canonicalUrl = `${window.location.origin}/product/${encodeURIComponent(p.slug)}`;
    const sellerName = lang === 'ne' ? p.cooperative_name_ne || p.cooperative_name_en : p.cooperative_name_en || p.cooperative_name_ne;
    const sellerUrl = p.cooperative_slug
      ? `${window.location.origin}/store/${encodeURIComponent(p.cooperative_slug)}`
      : `${window.location.origin}/cooperatives`;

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

    document.title = seoTitle;
    setMeta('name', 'description', seoDesc.slice(0, 160));
    setMeta('name', 'robots', 'index, follow');
    setMeta('property', 'og:type', 'product');
    setMeta('property', 'og:title', seoTitle);
    setMeta('property', 'og:description', seoDesc.slice(0, 160));
    setMeta('property', 'og:image', absImg);
    setMeta('property', 'og:url', canonicalUrl);
    setMeta('name', 'twitter:title', seoTitle);
    setMeta('name', 'twitter:description', seoDesc.slice(0, 160));
    setMeta('name', 'twitter:image', absImg);

    const scriptId = 'ld-json-product';
    document.getElementById(scriptId)?.remove();
    const script = document.createElement('script');
    script.id = scriptId;
    script.type = 'application/ld+json';
    const prodName = lang === 'ne' ? p.name_ne || p.name_en : p.name_en || p.name_ne;
    const schema = {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'Product',
          name: prodName,
          description: seoDesc.slice(0, 300),
          image: [absImg],
          url: canonicalUrl,
          ...(sellerName
            ? {
                brand: {
                  '@type': 'Organization',
                  name: sellerName,
                },
              }
            : {}),
          offers: {
            '@type': 'Offer',
            url: canonicalUrl,
            priceCurrency: 'NPR',
            price: rawPrice > 0 ? String(rawPrice) : undefined,
            availability: Number(p.stock_quantity ?? 0) > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
            itemCondition: 'https://schema.org/NewCondition',
            ...(sellerName
              ? {
                  seller: {
                    '@type': 'Organization',
                    name: sellerName,
                    url: sellerUrl,
                  },
                }
              : {}),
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
              name: lang === 'ne' ? 'बजार' : 'Marketplace',
              item: `${window.location.origin}/marketplace`,
            },
            {
              '@type': 'ListItem',
              position: 3,
              name: prodName,
              item: `${window.location.origin}/product/${p.slug}`,
            },
          ],
        },
      ],
    };
    script.textContent = JSON.stringify(schema);
    document.head.appendChild(script);
    return () => {
      document.getElementById(scriptId)?.remove();
    };
  }, [data, lang]);

  if (error) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-20 text-center space-y-4">
        <p className="text-lg font-semibold text-[#18181B]">{error}</p>
        <div className="flex justify-center gap-3">
          <Button
            variant="outline"
            onClick={() => {
              if (window.history.length > 1) window.history.back();
              else navigate('/cooperatives');
            }}
          >
            {lang === 'ne' ? 'पछाडि फर्कनुहोस्' : 'Go Back'}
          </Button>
          <Button onClick={() => navigate('/marketplace')}>
            {lang === 'ne' ? 'बजारमा जानुहोस्' : 'Browse Marketplace'}
          </Button>
        </div>
      </div>
    );
  }

  if (!data) {
    return <div className="max-w-7xl mx-auto px-4 py-12 h-96 bg-[#F3F4F6] rounded-xl animate-pulse" />;
  }

  const { product, images, deliveryConfig, related } = data;
  const effectivePrice =
    product.discount_price_npr && product.discount_price_npr > 0 ? product.discount_price_npr : product.price_npr;
  const hasDiscount = Boolean(product.discount_price_npr && product.discount_price_npr < product.price_npr);
  const title = lang === 'ne' ? product.name_ne : product.name_en;
  const shortDesc = lang === 'ne' ? product.short_description_ne : product.short_description_en;
  const fullDesc = lang === 'ne' ? product.description_ne : product.description_en;
  const avail = product.availability_status || 'in_stock';
  const canBuy = avail !== 'out_of_stock' && avail !== 'discontinued' && product.stock_quantity > 0;
  const details: ProductAiDetails = (product.ai_details_json || {}) as ProductAiDetails;

  const hasRichDetails =
    (details.highlights && details.highlights.length > 0) ||
    (details.known_specifications && details.known_specifications.length > 0) ||
    (details.ingredients_or_materials && details.ingredients_or_materials.length > 0) ||
    (details.uses_and_benefits && details.uses_and_benefits.length > 0) ||
    Boolean(details.preparation_or_usage) ||
    (details.recipe_suggestions && details.recipe_suggestions.length > 0) ||
    Boolean(details.storage_instructions) ||
    Boolean(details.handling_instructions) ||
    Boolean(details.safety_precautions) ||
    Boolean(details.packaging_suggestions);

  const handleBack = () => {
    if (window.history.length > 1) {
      window.history.back();
    } else {
      navigate('/marketplace');
    }
  };

  const handleAddToCart = () => {
    if (!canBuy) return;
    addToCart(
      {
        productId: product.id,
        slug: product.slug,
        cooperativeId: product.cooperative_id,
        cooperativeSlug: product.cooperative_slug,
        storeNameNe: product.store_name_ne,
        storeNameEn: product.store_name_en,
        nameNe: product.name_ne,
        nameEn: product.name_en,
        priceNpr: product.price_npr,
        discountPriceNpr: product.discount_price_npr,
        unitLabelNe: product.unit_label_ne,
        unitLabelEn: product.unit_label_en,
        imageUrl: activeImage,
        stockQuantity: product.stock_quantity,
        minOrderQty: Math.max(1, Math.floor(Number(product.min_order_qty || 1))),
      },
      qty
    );
    toast.success(lang === 'ne' ? 'कार्टमा थपियो' : 'Added to cart');
  };

  const handleWishlist = async () => {
    if (!user) {
      navigate(`/login?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`);
      return;
    }
    setWishlistBusy(true);
    const res = await apiFetch<{ saved: boolean }>('/api/buyer/wishlist/toggle', {
      method: 'POST',
      body: JSON.stringify({ productId: product.id }),
    });
    setWishlistBusy(false);
    if (!res.ok) {
      toast.error(res.error || 'इच्छा सूची अद्यावधिक गर्न सकिएन।');
      return;
    }
    setSavedInWishlist(res.data.saved);
    toast.success(
      res.data.saved
        ? lang === 'ne'
          ? 'इच्छा सूचीमा सुरक्षित गरियो'
          : 'Saved to wishlist'
        : lang === 'ne'
        ? 'इच्छा सूचीबाट हटाइयो'
        : 'Removed from wishlist'
    );
  };

  const handleShareScroll = () => {
    const el = document.getElementById('product-share-widget');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const handleAskProduct = async (questionText?: string) => {
    const q = (questionText ?? qaQuestion).trim();
    if (q.length < 3) {
      setQaError(lang === 'ne' ? 'कृपया कम्तीमा ३ अक्षरको प्रश्न लेख्नुहोस्।' : 'Please enter at least 3 characters.');
      return;
    }
    if (questionText) setQaQuestion(q);
    setQaLoading(true);
    setQaError('');
    const res = await apiFetch<{ answer: string }>(`/api/public/products/${encodeURIComponent(slug)}/ask`, {
      method: 'POST',
      body: JSON.stringify({ question: q, language: lang }),
    });
    setQaLoading(false);
    if (!res.ok) {
      setQaError(res.error || (lang === 'ne' ? 'उत्तर तयार गर्न सकिएन।' : 'Unable to answer right now.'));
      return;
    }
    setQaAnswer(res.data.answer || '');
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-12">
      {/* Back + Breadcrumbs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={handleBack}
          className="inline-flex items-center gap-1.5 text-sm text-[#1F2937] hover:text-[#18181B] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{lang === 'ne' ? 'पछाडि फर्कनुहोस्' : 'Back'}</span>
        </button>

        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-[#4B5563]">
          <button type="button" onClick={() => navigate('/')} className="hover:text-[#18181B] cursor-pointer">
            {lang === 'ne' ? 'गृहपृष्ठ' : 'Home'}
          </button>
          <span>/</span>
          <button type="button" onClick={() => navigate('/marketplace')} className="hover:text-[#18181B] hover:underline cursor-pointer">
            {t('navMarketplace', lang)}
          </button>
          {product.category_slug && (product.category_name_ne || product.category_name_en) && (
            <>
              <span>/</span>
              <button
                type="button"
                onClick={() => navigate(`/marketplace?category=${encodeURIComponent(product.category_slug!)}`)}
                className="hover:text-[#0F6B46] hover:underline cursor-pointer truncate max-w-[140px]"
              >
                {lang === 'ne' ? product.category_name_ne || product.category_name_en : product.category_name_en || product.category_name_ne}
              </button>
            </>
          )}
          <span>/</span>
          <button
            type="button"
            onClick={() => navigate(`/store/${product.cooperative_slug}`)}
            className="hover:text-[#0F6B46] hover:underline cursor-pointer truncate max-w-[160px]"
          >
            {resolveStoreDisplayName(product, lang)}
          </button>
          <span>/</span>
          <span className="text-[#18181B] font-medium truncate max-w-[180px]">{title}</span>
        </nav>
      </div>

      {/* Contiguous Purchase Module */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Gallery Left */}
        <div className="lg:col-span-7 space-y-3">
          <div className="aspect-[4/3] rounded-xl overflow-hidden border border-[#E5E7EB] bg-white">
            <SafeImage
              src={activeImage}
              alt={title}
              fallbackLabel={title}
              variant="product"
              lang={lang}
              className="w-full h-full object-cover"
            />
          </div>
          {images.length > 1 && (
            <div className="flex gap-3 overflow-x-auto pb-1">
              {images.map((img) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => setActiveImage(img.image_url)}
                  className={`w-20 h-16 rounded-lg overflow-hidden border shrink-0 cursor-pointer ${
                    activeImage === img.image_url ? 'border-[#0F6B46] ring-1 ring-[#0F6B46]' : 'border-[#E5E7EB]'
                  }`}
                >
                  <SafeImage
                    src={img.image_url}
                    alt={img.alt_text || title}
                    variant="product"
                    compact
                    lang={lang}
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Sticky Purchase Module Right */}
        <div className="lg:col-span-5 bg-white border border-[#E5E7EB] rounded-xl p-6 space-y-5 lg:sticky lg:top-24">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs">
              <button
                type="button"
                onClick={() => navigate(`/store/${product.cooperative_slug}`)}
                className="inline-flex items-center gap-1.5 font-medium text-[#0F6B46] hover:underline cursor-pointer"
              >
                <Store className="w-3.5 h-3.5" />
                <span>{resolveStoreDisplayName(product, lang)}</span>
              </button>
              {(() => {
                const badge = getTrustBadge({
                  ...product,
                  status: product.cooperative_status ?? null,
                });
                return (
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[13px] font-semibold ${badge.className}`}
                  >
                    {badge.tier === 'home_producer' ? (
                      <Home className="w-3 h-3 shrink-0" />
                    ) : badge.tier === 'community_group' ? (
                      <Users className="w-3 h-3 shrink-0" />
                    ) : (
                      <ShieldCheck className="w-3 h-3 shrink-0" />
                    )}
                    <span>{lang === 'ne' ? badge.labelNe : badge.labelEn}</span>
                  </span>
                );
              })()}
              {product.cooperative_type && (
                <>
                  <span className="text-[#4B5563]">·</span>
                  <button
                    type="button"
                    onClick={() => navigate(`/cooperatives?type=${encodeURIComponent(product.cooperative_type!)}`)}
                    className="text-[#1F2937] hover:text-[#0F6B46] hover:underline cursor-pointer"
                  >
                    {labelFor(COOP_TYPES, product.cooperative_type, lang)}
                  </button>
                </>
              )}
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#18181B]">{title}</h1>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#4B5563] font-mono">
              <span>SKU: {product.sku}</span>
              {product.origin_district && (
                <>
                  <span>·</span>
                  <button
                    type="button"
                    onClick={() => navigate(`/marketplace?district=${encodeURIComponent(product.origin_district)}`)}
                    className="font-sans inline-flex items-center gap-1 hover:text-[#1D4E89] hover:underline cursor-pointer"
                  >
                    <MapPin className="w-3 h-3" /> {product.origin_district}
                  </button>
                </>
              )}
              {product.producer_name && (
                <>
                  <span>·</span>
                  <button
                    type="button"
                    onClick={() => navigate(`/store/${product.cooperative_slug}`)}
                    className="font-sans hover:text-[#0F6B46] hover:underline cursor-pointer"
                  >
                    {product.producer_name}
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="pt-3 border-t border-[#E5E7EB] flex items-baseline gap-3 tabular-nums">
            <span className="text-2xl font-bold text-[#18181B]">{formatNPR(effectivePrice, lang)}</span>
            {hasDiscount && (
              <span className="text-sm text-[#4B5563] line-through">{formatNPR(product.price_npr, lang)}</span>
            )}
            <span className="text-xs text-[#1F2937]">/ {normalizeUnitLabel(lang === 'ne' ? product.unit_label_ne : product.unit_label_en, lang)}</span>
          </div>

          {shortDesc ? (
            <p className="text-sm font-medium text-[#18181B] leading-relaxed">{shortDesc}</p>
          ) : null}

          <p className="text-sm text-[#1F2937] leading-relaxed whitespace-pre-line">{fullDesc}</p>

          <div className="flex items-center justify-between text-xs py-2 px-3 rounded-lg bg-[#FAFAFA] border border-[#E5E7EB]">
            <span className={canBuy ? 'text-[#0F6B46] font-medium' : 'text-[#DC2626] font-medium'}>
              {labelFor(STATUS_LABELS, canBuy ? avail : avail === 'discontinued' ? 'discontinued' : 'out_of_stock', lang)}
            </span>
            <span className="tabular-nums text-[#1F2937]">
              {lang === 'ne'
                ? `मौज्दात: ${toNepaliDigits(product.stock_quantity)}`
                : `Available: ${product.stock_quantity}`}
            </span>
          </div>

          {getTrustBadge({ ...product, status: product.cooperative_status ?? null }).tier === 'home_producer' && (
            <div className="flex items-start gap-2 text-[13px] text-[#7C2D12] bg-[#FFF7ED] border border-[#FED7AA] rounded-lg px-3 py-2">
              <Home className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#9A3412]" />
              <span>
                {lang === 'ne'
                  ? 'घरमै बनाइएको उत्पादन: ताजापन, उत्पादन मिति र भण्डारण विधिबारे विक्रेतासँग सिधै जानकारी लिन सक्नुहुन्छ।'
                  : 'Homemade product: ask the seller directly for batch date, freshness, and storage guidance.'}
              </span>
            </div>
          )}

          {product.producer_type === 'member' && product.producer_member && (
            <div className="flex items-start gap-3.5 p-3.5 rounded-xl bg-[#FAFAFA] border border-[#0F6B46]/25">
              <div className="w-12 h-12 rounded-full bg-white border border-[#E5E7EB] overflow-hidden shrink-0 flex items-center justify-center text-sm font-bold text-[#0F6B46]">
                {product.producer_member.photo_url ? (
                  <img
                    src={product.producer_member.photo_url}
                    alt={lang === 'ne' ? product.producer_member.name_ne : product.producer_member.name_en}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span>
                    {(lang === 'ne' ? product.producer_member.name_ne : product.producer_member.name_en).slice(0, 2).toUpperCase()}
                  </span>
                )}
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[13px] font-semibold uppercase tracking-wide text-[#0F6B46]">
                    {lang === 'ne' ? 'उत्पादक सदस्य' : 'Produced by Member'}
                  </span>
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#0F6B46]" />
                </div>
                <p className="text-sm font-bold text-[#18181B]">
                  {lang === 'ne'
                    ? product.producer_member.name_ne || product.producer_member.name_en
                    : product.producer_member.name_en || product.producer_member.name_ne}
                </p>
                {(product.producer_member.ward_or_village || product.producer_member.district) && (
                  <button
                    type="button"
                    onClick={() =>
                      navigate(`/cooperatives?q=${encodeURIComponent(product.producer_member!.district || product.producer_member!.ward_or_village || '')}`)
                    }
                    className="text-xs text-[#4B5563] hover:text-[#1D4E89] hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <MapPin className="w-3 h-3 shrink-0" />
                    <span>
                      {[product.producer_member.ward_or_village, product.producer_member.district]
                        .filter(Boolean)
                        .join(', ')}
                    </span>
                  </button>
                )}
                {(product.producer_member.bio_ne || product.producer_member.bio_en) && (
                  <p className="text-xs text-[#1F2937] leading-relaxed">
                    {lang === 'ne'
                      ? product.producer_member.bio_ne || product.producer_member.bio_en
                      : product.producer_member.bio_en || product.producer_member.bio_ne}
                  </p>
                )}
                <p className="text-[13px] text-[#4B5563]">
                  {lang === 'ne'
                    ? 'अर्डर, भुक्तानी र डेलिभरी सुरक्षित रूपमा सहकारीमार्फत व्यवस्थापन हुन्छ।'
                    : 'Orders, payment, and delivery are fulfilled safely through the cooperative.'}
                </p>
              </div>
            </div>
          )}

          {(product.min_order_qty || product.supply_capacity || product.production_location || product.listing_type === 'service') && (
            <div className="grid grid-cols-2 gap-2 text-xs bg-[#FAFAFA] border border-[#E5E7EB] rounded-lg p-3">
              <div>
                <span className="text-[#4B5563] block">{lang === 'ne' ? 'सूची प्रकार' : 'Listing Type'}</span>
                <button
                  type="button"
                  onClick={() => navigate(`/marketplace?listingType=${encodeURIComponent(product.listing_type || 'product')}`)}
                  className="font-medium text-[#18181B] hover:text-[#0F6B46] hover:underline cursor-pointer"
                >
                  {product.listing_type === 'service' ? (lang === 'ne' ? 'सेवा' : 'Service') : lang === 'ne' ? 'उत्पादन' : 'Product'}
                </button>
              </div>
              <div className="tabular-nums">
                <span className="text-[#4B5563] block">{lang === 'ne' ? 'न्यूनतम अर्डर (MOQ)' : 'Min Order Qty'}</span>
                <span className="font-medium text-[#18181B]">
                  {lang === 'ne' ? toNepaliDigits(product.min_order_qty || 1) : product.min_order_qty || 1}{' '}
                  {normalizeUnitLabel(lang === 'ne' ? product.unit_label_ne : product.unit_label_en, lang)}
                </span>
              </div>
              {product.supply_capacity && (
                <div>
                  <span className="text-[#4B5563] block">{lang === 'ne' ? 'आपूर्ति क्षमता' : 'Supply Capacity'}</span>
                  <span className="font-medium text-[#18181B]">{product.supply_capacity}</span>
                </div>
              )}
              {product.production_location && (
                <div>
                  <span className="text-[#4B5563] block">{lang === 'ne' ? 'उत्पादन स्थान' : 'Production Location'}</span>
                  <button
                    type="button"
                    onClick={() => navigate(`/marketplace?q=${encodeURIComponent(product.production_location!)}`)}
                    className="font-medium text-[#18181B] hover:text-[#1D4E89] hover:underline cursor-pointer text-left"
                  >
                    {product.production_location}
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center gap-3">
            <div className="inline-flex items-center border border-[#E5E7EB] rounded-lg h-11">
              <button
                type="button"
                disabled={!canBuy || qty <= Math.min(Math.max(1, product.stock_quantity), Math.max(1, Number(product.min_order_qty || 1)))}
                onClick={() =>
                  setQty((q) =>
                    Math.max(
                      Math.min(Math.max(1, product.stock_quantity), Math.max(1, Number(product.min_order_qty || 1))),
                      q - 1
                    )
                  )
                }
                className="w-10 h-full inline-flex items-center justify-center hover:bg-[#F3F4F6] disabled:opacity-40 cursor-pointer"
                aria-label={lang === 'ne' ? 'परिमाण घटाउनुहोस्' : 'Decrease quantity'}
              >
                <Minus className="w-4 h-4" />
              </button>
              <span className="px-4 text-sm font-semibold tabular-nums">
                {lang === 'ne' ? toNepaliDigits(qty) : qty}
              </span>
              <button
                type="button"
                disabled={!canBuy || qty >= product.stock_quantity}
                onClick={() => setQty((q) => Math.min(product.stock_quantity, q + 1))}
                className="w-10 h-full inline-flex items-center justify-center hover:bg-[#F3F4F6] disabled:opacity-40 cursor-pointer"
                aria-label="Increase quantity"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>

            <Button size="lg" className="flex-1" disabled={!canBuy} onClick={handleAddToCart}>
              <ShoppingBag className="w-4 h-4" />
              {canBuy ? t('addToCart', lang) : labelFor(STATUS_LABELS, avail === 'discontinued' ? 'discontinued' : 'out_of_stock', lang)}
            </Button>

            <Button
              type="button"
              variant="outline"
              size="icon"
              disabled={wishlistBusy}
              onClick={handleWishlist}
              aria-label="Save to wishlist"
              className={savedInWishlist ? 'border-[#B91C1C] text-[#B91C1C] bg-red-50' : ''}
            >
              <Heart className={`w-4 h-4 ${savedInWishlist ? 'fill-[#B91C1C]' : ''}`} />
            </Button>

            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={handleShareScroll}
              aria-label={lang === 'ne' ? 'फेसबुक, ह्वाट्सएप वा भाइबरमा सेयर गर्नुहोस्' : 'Share product'}
              title={lang === 'ne' ? 'फेसबुक, ह्वाट्सएप वा भाइबरमा सेयर' : 'Share product'}
            >
              <Share2 className="w-4 h-4 text-[#0F6B46]" />
            </Button>
          </div>

          {/* Accepted Payment Methods Trust Strip (Honest to real supported checkout flows) */}
          <div className="flex flex-wrap items-center gap-2 px-3.5 py-2.5 rounded-lg bg-[#FAFAFA] border border-[#E5E7EB] text-[13px] sm:text-xs text-[#1F2937]">
            <span className="font-semibold text-[#18181B]">
              {lang === 'ne' ? 'भुक्तानी सुविधा:' : 'Accepted Payments:'}
            </span>
            <span className="px-2 py-0.5 rounded bg-white border border-[#E5E7EB] font-medium">
              {lang === 'ne' ? 'डेलिभरीमा नगद (COD)' : 'Cash on Delivery'}
            </span>
            <span className="px-2 py-0.5 rounded bg-white border border-[#E5E7EB] font-medium">
              {lang === 'ne' ? 'QR (eSewa / Khalti / मोबाइल बैंकिङ म्यानुअल)' : 'QR (eSewa / Khalti / Bank manual)'}
            </span>
            <span className="px-2 py-0.5 rounded bg-white border border-[#E5E7EB] font-medium">
              {lang === 'ne' ? 'बैंक / ConnectIPS ट्रान्सफर' : 'Bank / ConnectIPS Transfer'}
            </span>
          </div>

          {(product.cooperative_whatsapp || product.cooperative_phone) && (
            <div className="flex flex-wrap gap-2">
              {(() => {
                const waHref = toNepalWhatsAppUrl(product.cooperative_whatsapp);
                return waHref ? (
                  <a
                    href={waHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-lg bg-[#0F6B46] hover:bg-[#0C5738] text-white text-xs font-semibold transition-colors"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>{lang === 'ne' ? 'WhatsApp मा सिधै कुरा गर्नुहोस्' : 'Chat on WhatsApp'}</span>
                  </a>
                ) : null;
              })()}
              {(() => {
                const viberHref = toNepalViberUrl(product.cooperative_phone);
                return viberHref ? (
                  <a
                    href={viberHref}
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-lg bg-[#59267C] hover:bg-[#491F66] text-white text-xs font-semibold transition-colors"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>{lang === 'ne' ? 'Viber मा सम्पर्क' : 'Viber Seller'}</span>
                  </a>
                ) : null;
              })()}
              {product.cooperative_phone && (
                <a
                  href={`tel:${product.cooperative_phone}`}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-lg bg-white border border-[#E5E7EB] hover:bg-[#FAFAFA] text-[#18181B] text-xs font-semibold transition-colors"
                >
                  <Phone className="w-3.5 h-3.5 text-[#0F6B46]" />
                  <span className="tabular-nums">{product.cooperative_phone}</span>
                </a>
              )}
            </div>
          )}

          {product.b2b_enabled !== false && (
            <div className="pt-3 border-t border-[#E5E7EB] space-y-2">
              <p className="text-xs font-semibold text-[#18181B]">
                {lang === 'ne' ? 'थोक व्यापार तथा प्रत्यक्ष वार्ता (B2B)' : 'Wholesale, Quotation & Direct Negotiation'}
              </p>
              <div className="grid grid-cols-2 gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setB2bModalMode('quotation')}>
                  <Quote className="w-3.5 h-3.5" />
                  {lang === 'ne' ? 'कोटेशन माग्नुहोस्' : 'Request Quote'}
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={() => setB2bModalMode('bulk_order')}>
                  <PackageCheck className="w-3.5 h-3.5" />
                  {lang === 'ne' ? 'थोक अर्डर' : 'Bulk Order'}
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={() => setB2bModalMode('negotiation')}>
                  <Scale className="w-3.5 h-3.5" />
                  {lang === 'ne' ? 'मूल्य मोलमोलाइ' : 'Negotiate Price'}
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={() => setB2bModalMode('chat')}>
                  <MessageSquare className="w-3.5 h-3.5" />
                  {lang === 'ne' ? '१:१ च्याट' : '1:1 Chat'}
                </Button>
              </div>
              {safeExternalUrl(product.cooperative_website) && (
                <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-[#1F2937]">
                  <a
                    href={safeExternalUrl(product.cooperative_website)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 hover:text-[#18181B] hover:underline"
                  >
                    <Globe className="w-3 h-3" />
                    {lang === 'ne' ? 'वेबसाइट' : 'Website'}
                  </a>
                </div>
              )}
            </div>
          )}

          {deliveryConfig && (
            <div className="pt-4 border-t border-[#E5E7EB] space-y-1.5 text-xs text-[#1F2937]">
              <p className="font-semibold text-[#18181B] inline-flex items-center gap-1.5">
                <Truck className="w-4 h-4" />
                {lang === 'ne' ? 'डेलिभरी तथा भुक्तानी' : 'Delivery & Payment'}
              </p>
              <p className="tabular-nums">
                {lang === 'ne'
                  ? `डेलिभरी शुल्क: ${formatNPR(deliveryConfig.default_fee_npr, lang)} (${formatNPR(deliveryConfig.free_delivery_threshold_npr, lang)} माथि निःशुल्क)`
                  : `Standard Delivery: ${formatNPR(deliveryConfig.default_fee_npr, lang)} (Free above ${formatNPR(deliveryConfig.free_delivery_threshold_npr, lang)})`}
              </p>
              <p>
                {lang === 'ne'
                  ? 'भुक्तानी: नगद (COD), बैंक ट्रान्सफर र QR भुक्तानी उपलब्ध।'
                  : 'Accepted: Cash on Delivery (COD), Bank Transfer, and verified QR.'}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Direct Social Share Bar & Link Preview Widget */}
      <SocialShareWidget
        id="product-share-widget"
        lang={lang}
        kind="product"
        url={typeof window !== 'undefined' ? `${window.location.origin}/product/${product.slug}` : `https://sahakaribazar.com/product/${product.slug}`}
        title={title}
        description={shortDesc || fullDesc}
        imageUrl={activeImage || images[0]?.image_url || ''}
        metaLine={`${formatNPR(effectivePrice, lang)} · ${resolveStoreDisplayName(product, lang)}`}
        cooperativeId={product.cooperative_id || undefined}
        productId={product.id}
      />

      {/* Rich Structured Product Details */}
      {hasRichDetails && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {details.highlights && details.highlights.length > 0 && (
            <div className="bg-white border border-[#E5E7EB] rounded-xl p-6 space-y-3">
              <h2 className="font-semibold text-base text-[#18181B] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#0F6B46]" />
                {lang === 'ne' ? 'मुख्य विशेषताहरू' : 'Key Highlights'}
              </h2>
              <ul className="space-y-2 text-sm text-[#1F2937] list-disc pl-5">
                {details.highlights.map((h, i) => (
                  <li key={i}>{h}</li>
                ))}
              </ul>
            </div>
          )}

          {details.uses_and_benefits && details.uses_and_benefits.length > 0 && (
            <div className="bg-white border border-[#E5E7EB] rounded-xl p-6 space-y-3">
              <h2 className="font-semibold text-base text-[#18181B]">
                {lang === 'ne' ? 'प्रयोग र फाइदाहरू' : 'Uses & Practical Benefits'}
              </h2>
              <ul className="space-y-2 text-sm text-[#1F2937] list-disc pl-5">
                {details.uses_and_benefits.map((u, i) => (
                  <li key={i}>{u}</li>
                ))}
              </ul>
            </div>
          )}

          {details.known_specifications && details.known_specifications.length > 0 && (
            <div className="bg-white border border-[#E5E7EB] rounded-xl p-6 space-y-3">
              <h2 className="font-semibold text-base text-[#18181B]">
                {lang === 'ne' ? 'उत्पादन विवरण (Specifications)' : 'Product Specifications'}
              </h2>
              <dl className="divide-y divide-[#F3F4F6] text-sm">
                {details.known_specifications.map((s, i) => (
                  <div key={i} className="py-2 flex justify-between gap-4">
                    <dt className="text-[#1F2937]">{s.label}</dt>
                    <dd className="font-medium text-[#18181B] text-right">{s.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          {details.ingredients_or_materials && details.ingredients_or_materials.length > 0 && (
            <div className="bg-white border border-[#E5E7EB] rounded-xl p-6 space-y-3">
              <h2 className="font-semibold text-base text-[#18181B]">
                {lang === 'ne' ? 'कच्चा पदार्थ / सामग्री' : 'Ingredients / Raw Materials'}
              </h2>
              <div className="flex flex-wrap gap-2">
                {details.ingredients_or_materials.map((ing, i) => (
                  <span key={i} className="text-xs px-3 py-1 rounded-lg bg-[#FAFAFA] border border-[#E5E7EB] text-[#18181B]">
                    {ing}
                  </span>
                ))}
              </div>
            </div>
          )}

          {(details.preparation_or_usage || details.storage_instructions || details.handling_instructions || details.packaging_suggestions) && (
            <div className="bg-white border border-[#E5E7EB] rounded-xl p-6 space-y-3 lg:col-span-2">
              <h2 className="font-semibold text-base text-[#18181B] flex items-center gap-2">
                <PackageCheck className="w-4 h-4 text-[#0F6B46]" />
                {lang === 'ne' ? 'प्रयोग, भण्डारण तथा ह्यान्डलिङ जानकारी' : 'Usage, Storage & Handling Guidance'}
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm text-[#1F2937]">
                {details.preparation_or_usage && (
                  <div className="p-3 rounded-lg bg-[#FAFAFA] border border-[#E5E7EB]">
                    <p className="text-xs font-semibold text-[#18181B] mb-1">
                      {lang === 'ne' ? 'तयारी र प्रयोग विधि' : 'Preparation & Usage'}
                    </p>
                    <p>{details.preparation_or_usage}</p>
                  </div>
                )}
                {details.storage_instructions && (
                  <div className="p-3 rounded-lg bg-[#FAFAFA] border border-[#E5E7EB]">
                    <p className="text-xs font-semibold text-[#18181B] mb-1">
                      {lang === 'ne' ? 'भण्डारण र संरक्षण' : 'Storage & Preservation'}
                    </p>
                    <p>{details.storage_instructions}</p>
                  </div>
                )}
                {details.handling_instructions && (
                  <div className="p-3 rounded-lg bg-[#FAFAFA] border border-[#E5E7EB]">
                    <p className="text-xs font-semibold text-[#18181B] mb-1">
                      {lang === 'ne' ? 'ढुवानी तथा ह्यान्डलिङ' : 'Handling Instructions'}
                    </p>
                    <p>{details.handling_instructions}</p>
                  </div>
                )}
                {details.packaging_suggestions && (
                  <div className="p-3 rounded-lg bg-[#FAFAFA] border border-[#E5E7EB]">
                    <p className="text-xs font-semibold text-[#18181B] mb-1">
                      {lang === 'ne' ? 'प्याकेजिङ जानकारी' : 'Packaging & Presentation'}
                    </p>
                    <p>{details.packaging_suggestions}</p>
                  </div>
                )}
              </div>
              {details.safety_precautions && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold">{lang === 'ne' ? 'सावधानी: ' : 'Safety Precautions: '}</span>
                    {details.safety_precautions}
                  </div>
                </div>
              )}
            </div>
          )}

          {details.recipe_suggestions && details.recipe_suggestions.length > 0 && (
            <div className="bg-white border border-[#E5E7EB] rounded-xl p-6 space-y-4 lg:col-span-2">
              <h2 className="font-semibold text-base text-[#18181B] flex items-center gap-2">
                <ChefHat className="w-4 h-4 text-[#0F6B46]" />
                {lang === 'ne' ? 'परम्परागत परिकार / रेसिपी सुझाव' : 'Suggested Recipes'}
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {details.recipe_suggestions.map((rec, i) => (
                  <div key={i} className="p-4 rounded-lg bg-[#FAFAFA] border border-[#E5E7EB] space-y-2 text-xs">
                    <h3 className="font-semibold text-sm text-[#18181B]">{rec.title}</h3>
                    {rec.ingredients.length > 0 && (
                      <p className="text-[#1F2937]">
                        <strong className="text-[#18181B]">{lang === 'ne' ? 'सामग्री: ' : 'Ingredients: '}</strong>
                        {rec.ingredients.join(', ')}
                      </p>
                    )}
                    {rec.steps.length > 0 && (
                      <ol className="list-decimal pl-4 space-y-1 text-[#1F2937]">
                        {rec.steps.map((st, si) => (
                          <li key={si}>{st}</li>
                        ))}
                      </ol>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Grounded Product AI Q&A */}
      <section className="bg-white border border-[#E5E7EB] rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-[#0F6B46]" />
            <h2 className="font-semibold text-base text-[#18181B]">
              {lang === 'ne' ? 'उत्पादन बारे सोध्नुहोस् (AI सहायक)' : 'Ask About This Product (AI Q&A)'}
            </h2>
          </div>
          <span className="text-xs text-[#4B5563] inline-flex items-center gap-1">
            <Sparkles className="w-3 h-3 text-[#0F6B46]" />
            {lang === 'ne' ? 'उपलब्ध प्रमाणित विवरणमा आधारित' : 'Grounded in verified listing details'}
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          {(lang === 'ne'
            ? [
                'यो कसरी प्रयोग र भण्डारण गर्ने?',
                'डेलिभरी शुल्क र क्षेत्र कस्तो छ?',
                'यसमा के के सामग्री वा विशेषता छन्?',
              ]
            : [
                'How should I use and store this?',
                'What are the delivery fee and areas?',
                'What ingredients or materials does it have?',
              ]
          ).map((preset) => (
            <button
              key={preset}
              type="button"
              disabled={qaLoading}
              onClick={() => handleAskProduct(preset)}
              className="text-xs px-3 py-1.5 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] hover:bg-[#F3F4F6] text-[#18181B] transition-colors cursor-pointer disabled:opacity-50"
            >
              {preset}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleAskProduct();
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <input
            type="text"
            value={qaQuestion}
            onChange={(e) => setQaQuestion(e.target.value)}
            maxLength={280}
            placeholder={
              lang === 'ne'
                ? 'तौल, प्रयोग, डेलिभरी वा भण्डारण सम्बन्धी प्रश्न लेख्नुहोस्...'
                : 'Ask about usage, storage, weight, or delivery...'
            }
            className="flex-1 h-10 px-3 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] text-sm text-[#18181B] focus:outline-none focus:bg-white focus:border-[#18181B]"
          />
          <Button type="submit" disabled={qaLoading || qaQuestion.trim().length < 3}>
            {qaLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            {lang === 'ne' ? 'उत्तर हेर्नुहोस्' : 'Ask AI'}
          </Button>
        </form>

        {qaError && <p className="text-xs text-[#B91C1C]">{qaError}</p>}

        {qaAnswer && (
          <div className="p-4 rounded-lg bg-[#FAFAFA] border border-[#E5E7EB] text-sm text-[#18181B] leading-relaxed whitespace-pre-line">
            {qaAnswer}
          </div>
        )}
      </section>

      <ProductReviewsSection slug={product.slug} />

      {related.length > 0 && (
        <section className="space-y-5">
          <h2 className="font-display text-2xl font-bold text-[#18181B]">
            {lang === 'ne' ? 'यसै संस्था / उत्पादकका अन्य वस्तु तथा सेवाहरू' : 'More from this Organization / Producer'}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {related.map((r) => (
              <ProductCard key={r.id} product={r} />
            ))}
          </div>
        </section>
      )}

      <B2BQuickActionModal
        open={Boolean(b2bModalMode)}
        initialMode={b2bModalMode || 'quotation'}
        cooperativeId={product.cooperative_id}
        cooperativeNameNe={product.cooperative_name_ne}
        cooperativeNameEn={product.cooperative_name_en}
        productId={product.id}
        productTitleNe={product.name_ne}
        productTitleEn={product.name_en}
        defaultUnitPriceNpr={effectivePrice}
        defaultMoq={product.min_order_qty || 10}
        defaultUnitLabel={lang === 'ne' ? product.unit_label_ne : product.unit_label_en}
        onClose={() => setB2bModalMode(null)}
      />
    </div>
  );
}
