import { Check, Home, Scale, ShieldCheck, ShoppingBag, Users } from 'lucide-react';
import { getTrustBadge } from '../../shared/organization-types';
import { useApp } from '../context/AppContext';
import { formatNPR, normalizeUnitLabel, toNepaliDigits } from '../lib/bs-date';
import { labelFor, STATUS_LABELS, t } from '../lib/i18n';
import { resolveStoreDisplayName } from '../lib/utils';
import { SafeImage } from './SafeImage';
import { toast } from 'sonner';

export interface ProductAiDetails {
  product_type_detected?: string;
  highlights?: string[];
  known_specifications?: Array<{ label: string; value: string }>;
  ingredients_or_materials?: string[];
  uses_and_benefits?: string[];
  preparation_or_usage?: string;
  recipe_suggestions?: Array<{ title: string; ingredients: string[]; steps: string[] }>;
  storage_instructions?: string;
  handling_instructions?: string;
  safety_precautions?: string;
  packaging_suggestions?: string;
  needs_confirmation?: string[];
}

export interface ProductRecord {
  id: string;
  slug: string;
  cooperative_id: string;
  cooperative_slug: string;
  cooperative_type?: string | null;
  cooperative_province?: string | null;
  cooperative_phone?: string | null;
  cooperative_email?: string | null;
  cooperative_whatsapp?: string | null;
  cooperative_facebook?: string | null;
  cooperative_website?: string | null;
  cooperative_capacity?: string | null;
  registration_number?: string | null;
  cooperative_status?: string | null;
  org_metadata_json?: Record<string, unknown> | null;
  store_name_ne: string;
  store_name_en: string;
  display_name_ne?: string | null;
  cooperative_district?: string;
  name_ne: string;
  name_en: string;
  short_description_ne?: string | null;
  short_description_en?: string | null;
  price_npr: number;
  discount_price_npr: number | null;
  unit_label_ne: string;
  unit_label_en: string;
  stock_quantity: number;
  availability_status?: string;
  listing_type?: 'product' | 'service' | string;
  min_order_qty?: number | null;
  supply_capacity?: string | null;
  production_location?: string | null;
  b2b_enabled?: boolean;
  image_url?: string | null;
  category_name_ne?: string | null;
  category_name_en?: string | null;
  category_slug?: string | null;
  ai_details_json?: ProductAiDetails | null;
  seo_title_ne?: string | null;
  seo_title_en?: string | null;
  seo_meta_description_ne?: string | null;
  seo_meta_description_en?: string | null;
  seo_keywords_json?: string[] | null;
  ai_assisted?: boolean;
}

export function ProductCard({
  product,
  compareSelected = false,
  onToggleCompare,
}: {
  product: ProductRecord;
  compareSelected?: boolean;
  onToggleCompare?: (product: ProductRecord) => void;
}) {
  const { lang, navigate, addToCart } = useApp();
  const effectivePrice =
    product.discount_price_npr && product.discount_price_npr > 0 ? product.discount_price_npr : product.price_npr;
  const hasDiscount = Boolean(product.discount_price_npr && product.discount_price_npr < product.price_npr);
  const title = lang === 'ne' ? product.name_ne : product.name_en;
  const storeName = resolveStoreDisplayName(product, lang);
  const unitLabel = normalizeUnitLabel(lang === 'ne' ? product.unit_label_ne : product.unit_label_en, lang);
  const avail = product.availability_status || 'in_stock';
  const canBuy =
    avail !== 'out_of_stock' &&
    avail !== 'discontinued' &&
    product.stock_quantity > 0;
  const isService = product.listing_type === 'service';
  const moq = Number(product.min_order_qty || 1);
  const trustBadge = getTrustBadge({
    ...product,
    status: product.cooperative_status ?? null,
  });
  const isHomemade = trustBadge.tier === 'home_producer';

  const handleAdd = (e: React.MouseEvent) => {
    e.stopPropagation();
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
        imageUrl: product.image_url || '',
        stockQuantity: product.stock_quantity,
        minOrderQty: moq,
      },
      moq
    );
    toast.success(lang === 'ne' ? `${title} कार्टमा थपियो` : `${title} added to cart`);
  };

  return (
    <article
      onClick={() => navigate(`/product/${product.slug}`)}
      className={`group bg-white border rounded-xl overflow-hidden flex flex-col transition-all duration-150 hover:-translate-y-0.5 hover:shadow-sm cursor-pointer ${
        compareSelected ? 'border-[#0F6B46] ring-1 ring-[#0F6B46]' : 'border-[#E5E7EB] hover:border-[#0F6B46]/60'
      }`}
    >
      <div className="aspect-[4/3] w-full bg-[#F3F4F6] overflow-hidden relative">
        <SafeImage
          src={product.image_url}
          alt={title}
          fallbackLabel={title}
          variant="product"
          lang={lang}
          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
        />
        {avail === 'preorder' && canBuy && (
          <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-[#0C2E22]/90 text-[#F0B44C] text-xs font-semibold">
            {labelFor(STATUS_LABELS, 'preorder', lang)}
          </span>
        )}
        {isHomemade && !(avail === 'preorder' && canBuy) && (
          <span className="absolute top-2 left-2 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FFF7ED]/95 text-[#9A3412] border border-[#FED7AA] text-[13px] font-semibold">
            <Home className="w-3 h-3 shrink-0" />
            <span>{lang === 'ne' ? 'घरमै बनाइएको' : 'Homemade'}</span>
          </span>
        )}
        {!isHomemade && !(avail === 'preorder' && canBuy) && (
          <span
            className={`absolute top-2 left-2 inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[13px] font-semibold backdrop-blur-xs ${trustBadge.className}`}
          >
            {trustBadge.tier === 'community_group' ? (
              <Users className="w-3 h-3 shrink-0" />
            ) : (
              <ShieldCheck className="w-3 h-3 shrink-0" />
            )}
            <span>{lang === 'ne' ? trustBadge.shortNe : trustBadge.shortEn}</span>
          </span>
        )}
        {isService && (
          <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded bg-[#1D4E89]/90 text-white text-xs font-medium">
            {lang === 'ne' ? 'सेवा' : 'Service'}
          </span>
        )}
        {onToggleCompare && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleCompare(product);
            }}
            aria-pressed={compareSelected}
            className={`absolute top-2 right-2 h-7 px-2 rounded-md text-xs font-medium border inline-flex items-center gap-1 transition-colors cursor-pointer ${
              compareSelected
                ? 'bg-[#0F6B46] text-white border-[#0F6B46]'
                : 'bg-white/95 text-[#18181B] border-[#E5E7EB] hover:bg-[#F3F4F6]'
            }`}
          >
            {compareSelected ? <Check className="w-3 h-3" /> : <Scale className="w-3 h-3" />}
            <span>{lang === 'ne' ? 'तुलना' : 'Compare'}</span>
          </button>
        )}
      </div>

      <div className="p-3.5 sm:p-4 flex-1 flex flex-col justify-between gap-3 min-w-0">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-1.5 text-xs text-[#4B5563] truncate min-w-0">
            {product.cooperative_slug ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  navigate(`/store/${product.cooperative_slug}`);
                }}
                className="truncate hover:text-[#1D4E89] hover:underline cursor-pointer"
              >
                {storeName}
              </button>
            ) : (
              <span className="truncate">{storeName}</span>
            )}
            {product.cooperative_district && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    navigate(`/marketplace?district=${encodeURIComponent(product.cooperative_district!)}`);
                  }}
                  className="shrink-0 hover:text-[#1D4E89] hover:underline cursor-pointer"
                >
                  {product.cooperative_district}
                </button>
              </>
            )}
          </div>
          <h3 className="text-base font-semibold text-[#18181B] leading-snug line-clamp-2">{title}</h3>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#1F2937] tabular-nums">
            <span>{unitLabel}</span>
            {moq > 1 && (
              <>
                <span aria-hidden="true">·</span>
                <span>{lang === 'ne' ? `न्यूनतम: ${toNepaliDigits(moq)}` : `MOQ: ${moq}`}</span>
              </>
            )}
            {product.production_location && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    navigate(`/marketplace?q=${encodeURIComponent(product.production_location!)}`);
                  }}
                  className="truncate max-w-[140px] hover:text-[#1D4E89] hover:underline cursor-pointer"
                >
                  {product.production_location}
                </button>
              </>
            )}
          </div>
        </div>

        <div className="pt-2 border-t border-[#F3F4F6] flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-baseline gap-1.5 sm:gap-2 tabular-nums min-w-0 flex-wrap">
            <span className="text-[15px] font-bold text-[#18181B] whitespace-nowrap">{formatNPR(effectivePrice, lang)}</span>
            {hasDiscount && (
              <span className="text-xs text-[#4B5563] line-through whitespace-nowrap">{formatNPR(product.price_npr, lang)}</span>
            )}
          </div>

          <button
            type="button"
            disabled={!canBuy}
            onClick={handleAdd}
            className="h-9 px-3 rounded-lg bg-[#0C2E22] text-white hover:bg-[#0F6B46] disabled:bg-[#F3F4F6] disabled:text-[#4B5563] disabled:cursor-not-allowed text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>
              {canBuy
                ? t('addToCart', lang)
                : avail === 'discontinued'
                ? labelFor(STATUS_LABELS, 'discontinued', lang)
                : t('outOfStock', lang)}
            </span>
          </button>
        </div>
      </div>
    </article>
  );
}
