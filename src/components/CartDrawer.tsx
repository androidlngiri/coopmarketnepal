import { useEffect, useState } from 'react';
import { Minus, Plus, ShoppingBag, Trash2, Truck, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../lib/utils';
import { formatNPR, toNepaliDigits } from '../lib/bs-date';
import { t } from '../lib/i18n';
import { SafeImage } from './SafeImage';
import { Button } from './ui/button';

interface CoopDeliveryPreview {
  default_fee_npr: number;
  free_delivery_threshold_npr: number;
  minimum_order_npr: number;
}

export function CartDrawer() {
  const { lang, cart, cartOpen, setCartOpen, updateCartQty, removeFromCart, navigate } = useApp();
  const [deliveryByCoop, setDeliveryByCoop] = useState<Record<string, CoopDeliveryPreview>>({});

  useEffect(() => {
    if (!cartOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCartOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cartOpen, setCartOpen]);

  const coopIdsKey = Array.from(new Set(cart.map((c) => c.cooperativeId))).sort().join(',');

  useEffect(() => {
    if (!cartOpen || !coopIdsKey) return;
    let active = true;
    apiFetch<{ deliveryByCoop: Record<string, CoopDeliveryPreview> }>('/api/public/cart-delivery-preview', {
      method: 'POST',
      body: JSON.stringify({ cooperativeIds: coopIdsKey.split(',') }),
    }).then((res) => {
      if (active && res.ok && res.data?.deliveryByCoop) {
        setDeliveryByCoop(res.data.deliveryByCoop);
      }
    });
    return () => {
      active = false;
    };
  }, [cartOpen, coopIdsKey]);

  if (!cartOpen) return null;

  // Group items by cooperative so buyers see transparent multi-cooperative splitting
  const grouped = cart.reduce<Record<string, typeof cart>>((acc, item) => {
    if (!acc[item.cooperativeId]) acc[item.cooperativeId] = [];
    acc[item.cooperativeId].push(item);
    return acc;
  }, {});

  const subtotal = cart.reduce((sum, item) => {
    const unit = item.discountPriceNpr && item.discountPriceNpr > 0 ? item.discountPriceNpr : item.priceNpr;
    return sum + unit * item.quantity;
  }, 0);

  const coopCount = Object.keys(grouped).length;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={() => setCartOpen(false)}>
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md bg-white h-full flex flex-col border-l border-[#D2DFD7]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[#D2DFD7] flex items-center justify-between bg-[#F4F7F5]">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-5 h-5 text-[#0F6B46]" />
            <h2 className="font-semibold text-base text-[#0C2A1E]">
              {t('cart', lang)} ({lang === 'ne' ? toNepaliDigits(cart.length) : cart.length})
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setCartOpen(false)}
            className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-[#284035] hover:text-[#0C2A1E] hover:bg-[#E8EFEA] cursor-pointer"
            aria-label="Close cart"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {cart.length === 0 ? (
            <div className="py-16 text-center space-y-3">
              <ShoppingBag className="w-10 h-10 mx-auto text-[#496257]" />
              <p className="text-sm text-[#284035]">
                {lang === 'ne' ? 'तपाईंको कार्ट खाली छ।' : 'Your shopping cart is empty.'}
              </p>
              <Button
                variant="outline"
                onClick={() => {
                  setCartOpen(false);
                  navigate('/marketplace');
                }}
              >
                {t('exploreMarketplace', lang)}
              </Button>
            </div>
          ) : (
            <>
              {coopCount > 1 && (
                <div className="p-3 rounded-lg bg-[#EBF2FA] border border-[#C6DAEE] text-xs text-[#1D4E89]">
                  {lang === 'ne'
                    ? `${toNepaliDigits(coopCount)} वटा फरक संस्था तथा उत्पादकका उत्पादनहरू छन् — चेकआउटमा प्रत्येक विक्रेताको छुट्टै अर्डर स्वतः बन्नेछ।`
                    : `Items from ${coopCount} organizations/producers — orders will automatically split per seller at checkout.`}
                </div>
              )}

              {Object.entries(grouped).map(([coopId, items]) => {
                const storeName = lang === 'ne' ? items[0].storeNameNe : items[0].storeNameEn;
                const coopSubtotal = items.reduce((s, it) => {
                  const u = it.discountPriceNpr && it.discountPriceNpr > 0 ? it.discountPriceNpr : it.priceNpr;
                  return s + u * it.quantity;
                }, 0);
                const deliv = deliveryByCoop[coopId];
                const freeThresh = Number(deliv?.free_delivery_threshold_npr || 0);
                const minOrder = Number(deliv?.minimum_order_npr || 0);
                const pct = freeThresh > 0 ? Math.min(100, Math.round((coopSubtotal / freeThresh) * 100)) : 0;
                const remainingForFree = Math.max(0, freeThresh - coopSubtotal);

                return (
                  <div key={coopId} className="space-y-3 pb-4 border-b border-[#D2DFD7] last:border-b-0">
                    <div className="flex items-center justify-between text-xs font-semibold text-[#284035]">
                      {items[0].cooperativeSlug ? (
                        <button
                          type="button"
                          onClick={() => {
                            setCartOpen(false);
                            navigate(`/store/${items[0].cooperativeSlug}`);
                          }}
                          className="text-left hover:text-[#0F6B46] hover:underline cursor-pointer"
                        >
                          {storeName}
                        </button>
                      ) : (
                        <span>{storeName}</span>
                      )}
                      {items[0].cooperativeSlug && (
                        <button
                          type="button"
                          onClick={() => {
                            setCartOpen(false);
                            navigate(`/store/${items[0].cooperativeSlug}`);
                          }}
                          className="text-[#0F6B46] hover:underline cursor-pointer"
                        >
                          {t('viewStore', lang)}
                        </button>
                      )}
                    </div>

                    {deliv && freeThresh > 0 && (
                      <div className="p-2.5 rounded-lg bg-[#F4F7F5] border border-[#D2DFD7] space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="inline-flex items-center gap-1 font-medium text-[#0C2A1E]">
                            <Truck className="w-3.5 h-3.5 text-[#0F6B46] shrink-0" />
                            {remainingForFree <= 0
                              ? lang === 'ne'
                                ? 'निःशुल्क डेलिभरी योग्य!'
                                : 'Qualified for FREE delivery!'
                              : lang === 'ne'
                              ? `निःशुल्क डेलिभरीको लागि थप ${formatNPR(remainingForFree, lang)}`
                              : `Add ${formatNPR(remainingForFree, lang)} for FREE delivery`}
                          </span>
                          <span className="text-[#496257] tabular-nums shrink-0">
                            {lang === 'ne' ? `${toNepaliDigits(pct)}%` : `${pct}%`}
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-[#D2DFD7] rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              remainingForFree <= 0 ? 'bg-[#0F6B46]' : 'bg-[#C27D0E]'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {deliv && minOrder > 0 && coopSubtotal < minOrder && (
                      <p className="text-xs text-[#9A6008] bg-[#FDF5E4] border border-[#F3D7A0] rounded-lg px-2.5 py-1.5">
                        {lang === 'ne'
                          ? `न्यूनतम अर्डर रकम: ${formatNPR(minOrder, lang)} (थप ${formatNPR(minOrder - coopSubtotal, lang)})`
                          : `Minimum order: ${formatNPR(minOrder, lang)} (add ${formatNPR(minOrder - coopSubtotal, lang)})`}
                      </p>
                    )}

                    {items.map((item) => {
                      const unitPrice =
                        item.discountPriceNpr && item.discountPriceNpr > 0 ? item.discountPriceNpr : item.priceNpr;
                      const maxStock = Math.max(1, Math.floor(Number(item.stockQuantity || 1)));
                      const itemMoq = Math.min(maxStock, Math.max(1, Math.floor(Number(item.minOrderQty || 1))));
                      const atStockMax = item.quantity >= maxStock;
                      const atMoqMin = item.quantity <= itemMoq;
                      const openProduct = () => {
                        if (!item.slug) return;
                        setCartOpen(false);
                        navigate(`/product/${item.slug}`);
                      };
                      return (
                        <div key={item.productId} className="flex gap-3">
                          <button type="button" onClick={openProduct} className="shrink-0 cursor-pointer">
                            <SafeImage
                              src={item.imageUrl}
                              alt={lang === 'ne' ? item.nameNe : item.nameEn}
                              variant="product"
                              compact
                              lang={lang}
                              className="w-16 h-16 rounded-lg border border-[#D2DFD7]"
                            />
                          </button>
                          <div className="flex-1 min-w-0">
                            <button
                              type="button"
                              onClick={openProduct}
                              className="text-left text-sm font-medium text-[#0C2A1E] hover:text-[#0F6B46] truncate block w-full cursor-pointer"
                            >
                              {lang === 'ne' ? item.nameNe : item.nameEn}
                            </button>
                            <p className="text-xs text-[#284035] tabular-nums">
                              {formatNPR(unitPrice, lang)} · {lang === 'ne' ? item.unitLabelNe : item.unitLabelEn}
                              {itemMoq > 1 ? (lang === 'ne' ? ` · न्यूनतम: ${toNepaliDigits(itemMoq)}` : ` · MOQ: ${itemMoq}`) : ''}
                            </p>
                            <div className="mt-2 flex items-center justify-between gap-2">
                              <div className="inline-flex items-center border border-[#D2DFD7] rounded-lg">
                                <button
                                  type="button"
                                  disabled={itemMoq > 1 && atMoqMin}
                                  onClick={() => updateCartQty(item.productId, item.quantity - 1)}
                                  className="h-8 w-8 inline-flex items-center justify-center hover:bg-[#E8EFEA] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                                  aria-label={lang === 'ne' ? 'परिमाण घटाउनुहोस्' : 'Decrease quantity'}
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </button>
                                <span className="px-2.5 text-xs font-medium tabular-nums">
                                  {lang === 'ne' ? toNepaliDigits(item.quantity) : item.quantity}
                                </span>
                                <button
                                  type="button"
                                  disabled={atStockMax}
                                  onClick={() => updateCartQty(item.productId, item.quantity + 1)}
                                  className="h-8 w-8 inline-flex items-center justify-center hover:bg-[#E8EFEA] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                                  aria-label={lang === 'ne' ? 'परिमाण बढाउनुहोस्' : 'Increase quantity'}
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              </div>
                              <div className="flex items-center gap-2">
                                {atStockMax && (
                                  <span className="text-[11px] text-[#9A6008]">
                                    {lang === 'ne' ? 'अधिकतम स्टक' : 'Max stock'}
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => removeFromCart(item.productId)}
                                  className="text-[#496257] hover:text-[#DC2626] p-1 cursor-pointer"
                                  aria-label={lang === 'ne' ? 'वस्तु हटाउनुहोस्' : 'Remove item'}
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </>
          )}
        </div>

        {cart.length > 0 && (
          <div className="p-5 border-t border-[#D2DFD7] bg-[#F4F7F5] space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="text-[#284035]">{lang === 'ne' ? 'उप-जम्मा (डेलिभरी बाहेक)' : 'Subtotal (excl. delivery)'}</span>
              <span className="text-base font-bold text-[#0C2A1E] tabular-nums">{formatNPR(subtotal, lang)}</span>
            </div>
            <p className="text-xs text-[#284035]">{t('guestCheckoutNote', lang)}</p>
            <Button
              className="w-full"
              size="lg"
              onClick={() => {
                setCartOpen(false);
                navigate('/checkout');
              }}
            >
              {t('checkout', lang)}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
