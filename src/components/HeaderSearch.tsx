import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowRight, Loader2, Search, Sparkles, Store, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../lib/utils';
import { formatNPR, toNepaliDigits } from '../lib/bs-date';
import { t } from '../lib/i18n';
import { SafeImage } from './SafeImage';

interface SearchProductHit {
  id: string;
  slug: string;
  name_ne: string;
  name_en: string;
  price_npr: number;
  discount_price_npr: number | null;
  unit_label_ne: string;
  unit_label_en: string;
  image_url: string | null;
  cooperative_name_ne: string | null;
  cooperative_name_en: string | null;
  store_name_ne: string | null;
  store_name_en: string | null;
  cooperative_district: string | null;
}

interface SearchCoopHit {
  id: string;
  slug: string;
  name_ne: string;
  name_en: string;
  store_name_ne: string | null;
  store_name_en: string | null;
  district: string | null;
  logo_url: string | null;
  product_count: number;
}

type ResultEntry =
  | { kind: 'product'; key: string; item: SearchProductHit }
  | { kind: 'coop'; key: string; item: SearchCoopHit };

interface HeaderSearchProps {
  className?: string;
  autoFocus?: boolean;
  onResultSelect?: () => void;
}

interface SmartSearchIntent {
  keywords?: string[];
  maxPriceNpr?: number | null;
  categorySlug?: string | null;
  districtHint?: string | null;
  discountedOnly?: boolean;
  interpretation?: string;
}

export function HeaderSearch({ className = '', autoFocus = false, onResultSelect }: HeaderSearchProps) {
  const { lang, navigate, currentPath } = useApp();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [products, setProducts] = useState<SearchProductHit[]>([]);
  const [coops, setCoops] = useState<SearchCoopHit[]>([]);
  const [smartIntent, setSmartIntent] = useState<SmartSearchIntent | null>(null);
  const [aiUsed, setAiUsed] = useState(false);
  const [suggestion, setSuggestion] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listboxId = useId();

  useEffect(() => {
    setOpen(false);
    setActiveIndex(-1);
  }, [currentPath]);

  useEffect(() => {
    if (autoFocus) {
      inputRef.current?.focus();
    }
  }, [autoFocus]);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
        setActiveIndex(-1);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setProducts([]);
      setCoops([]);
      setSmartIntent(null);
      setAiUsed(false);
      setSuggestion(null);
      setLoading(false);
      setErrorMsg('');
      setActiveIndex(-1);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setErrorMsg('');

    const timer = window.setTimeout(async () => {
      try {
        const encoded = encodeURIComponent(trimmed);
        const res = await apiFetch<{
          products: SearchProductHit[];
          cooperatives: SearchCoopHit[];
          intent?: SmartSearchIntent | null;
          aiUsed?: boolean;
          suggestion?: string | null;
        }>(`/api/public/search/smart?q=${encoded}&lang=${lang}`, {
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        if (!res.ok) {
          setErrorMsg(lang === 'ne' ? 'खोज लोड गर्न सकिएन।' : 'Unable to load search results.');
          setProducts([]);
          setCoops([]);
          setSmartIntent(null);
          setAiUsed(false);
          setSuggestion(null);
        } else {
          setProducts((res.data.products || []).slice(0, 5));
          setCoops((res.data.cooperatives || []).slice(0, 4));
          setSmartIntent(res.data.intent || null);
          setAiUsed(Boolean(res.data.aiUsed));
          setSuggestion(res.data.suggestion || null);
        }
        setLoading(false);
        setActiveIndex(-1);
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        setLoading(false);
        setErrorMsg(lang === 'ne' ? 'नेटवर्क समस्या।' : 'Network error.');
      }
    }, 240);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, lang]);

  const flatEntries = useMemo<ResultEntry[]>(() => {
    const entries: ResultEntry[] = [];
    for (const item of products) {
      entries.push({ kind: 'product', key: `p-${item.id}`, item });
    }
    for (const item of coops) {
      entries.push({ kind: 'coop', key: `c-${item.id}`, item });
    }
    return entries;
  }, [products, coops]);

  const handleSelectEntry = (entry: ResultEntry) => {
    setOpen(false);
    setActiveIndex(-1);
    onResultSelect?.();
    if (entry.kind === 'product') {
      navigate(`/product/${encodeURIComponent(entry.item.slug)}`);
    } else {
      navigate(`/store/${encodeURIComponent(entry.item.slug)}`);
    }
  };

  const handleSubmitFullSearch = (target: 'marketplace' | 'cooperatives' = 'marketplace') => {
    const trimmed = query.trim();
    if (!trimmed) return;
    setOpen(false);
    setActiveIndex(-1);
    onResultSelect?.();
    navigate(`/${target}?q=${encodeURIComponent(trimmed)}`);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setOpen(false);
      setActiveIndex(-1);
      inputRef.current?.blur();
      return;
    }

    if (e.key === 'ArrowDown') {
      if (!open && query.trim().length >= 2) setOpen(true);
      if (flatEntries.length > 0) {
        e.preventDefault();
        setActiveIndex((prev) => (prev + 1) % flatEntries.length);
      }
      return;
    }

    if (e.key === 'ArrowUp') {
      if (flatEntries.length > 0) {
        e.preventDefault();
        setActiveIndex((prev) => (prev <= 0 ? flatEntries.length - 1 : prev - 1));
      }
      return;
    }

    if (e.key === 'Enter') {
      if (open && activeIndex >= 0 && activeIndex < flatEntries.length) {
        e.preventDefault();
        handleSelectEntry(flatEntries[activeIndex]);
      } else if (query.trim().length > 0) {
        e.preventDefault();
        handleSubmitFullSearch('marketplace');
      }
    }
  };

  const trimmed = query.trim();
  const showDropdown = open && trimmed.length >= 1;
  const hasResults = products.length > 0 || coops.length > 0;

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div className="relative flex items-center">
        <Search className="w-4 h-4 text-[#496257] absolute left-3 pointer-events-none" aria-hidden="true" />
        <input
          ref={inputRef}
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => {
            if (query.trim().length >= 1) setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={t('searchPlaceholder', lang)}
          aria-label={lang === 'ne' ? 'उत्पादन र सहकारी खोज्नुहोस्' : 'Search products and cooperatives'}
          role="combobox"
          aria-expanded={showDropdown}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined}
          className="w-full h-9 pl-9 pr-8 rounded-lg border border-[#D2DFD7] bg-[#F4F7F5] text-xs sm:text-sm text-[#0C2A1E] placeholder:text-[#496257] focus:outline-none focus:bg-white focus:border-[#0F6B46] focus:ring-2 focus:ring-[#0F6B46]/15 transition-colors [&::-webkit-search-cancel-button]:appearance-none"
        />
        {loading ? (
          <Loader2
            className="w-3.5 h-3.5 text-[#0F6B46] animate-spin absolute right-2.5 pointer-events-none"
            aria-hidden="true"
          />
        ) : query.length > 0 ? (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setProducts([]);
              setCoops([]);
              setSmartIntent(null);
              setAiUsed(false);
              setSuggestion(null);
              setOpen(false);
              inputRef.current?.focus();
            }}
            className="absolute right-1.5 w-6 h-6 inline-flex items-center justify-center rounded text-[#496257] hover:text-[#0C2A1E] hover:bg-[#E8EFEA] cursor-pointer"
            aria-label={lang === 'ne' ? 'खोज खाली गर्नुहोस्' : 'Clear search'}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        ) : null}
      </div>

      {showDropdown && (
        <div
          id={listboxId}
          role="listbox"
          className="absolute left-0 right-0 mt-1.5 bg-white border border-[#D2DFD7] rounded-xl shadow-lg z-50 overflow-hidden max-h-[75vh] overflow-y-auto"
        >
          {trimmed.length < 2 ? (
            <div className="px-4 py-3 text-xs text-[#496257]">
              {lang === 'ne'
                ? 'खोज्न कम्तीमा २ अक्षर टाइप गर्नुहोस् वा Enter थिच्नुहोस्।'
                : 'Type at least 2 characters to search or press Enter.'}
            </div>
          ) : loading && !hasResults ? (
            <div className="p-3 space-y-2" aria-live="polite">
              {[1, 2, 3].map((row) => (
                <div key={row} className="flex items-center gap-3 px-2 py-1.5">
                  <div className="w-9 h-9 rounded-lg bg-[#E8EFEA] animate-pulse shrink-0" />
                  <div className="flex-1 space-y-1.5">
                    <div className="h-3 w-2/3 rounded bg-[#E8EFEA] animate-pulse" />
                    <div className="h-2.5 w-1/2 rounded bg-[#E8EFEA] animate-pulse" />
                  </div>
                </div>
              ))}
            </div>
          ) : errorMsg ? (
            <div className="px-4 py-3 text-xs text-[#DC2626]">{errorMsg}</div>
          ) : !hasResults ? (
            <div className="px-4 py-5 text-center space-y-2">
              {suggestion && (
                <div className="pb-1">
                  <button
                    type="button"
                    onClick={() => {
                      setQuery(suggestion);
                      inputRef.current?.focus();
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#E8EFEA] hover:bg-[#D2DFD7] text-xs font-medium text-[#0C2A1E] cursor-pointer transition-colors"
                  >
                    <span>{lang === 'ne' ? 'के तपाईँले' : 'Did you mean'}</span>
                    <span className="font-bold text-[#0F6B46] underline">&ldquo;{suggestion}&rdquo;</span>
                    <span>{lang === 'ne' ? 'खोज्नुभएको हो?' : '?'}</span>
                  </button>
                </div>
              )}
              <p className="text-xs text-[#284035]">
                {lang === 'ne'
                  ? `"${trimmed}" सँग मिल्ने उत्पादन वा सहकारी फेला परेन।`
                  : `No products or cooperatives matched "${trimmed}".`}
              </p>
              <button
                type="button"
                onClick={() => handleSubmitFullSearch('marketplace')}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#0F6B46] hover:underline cursor-pointer"
              >
                <span>{lang === 'ne' ? 'सबै बजारमा खोज्नुहोस्' : 'Search all marketplace products'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#E8EFEA]">
              {suggestion && (
                <div className="px-3.5 py-2 bg-[#F4F7F5] flex flex-wrap items-center gap-1.5 text-xs text-[#284035]">
                  <span>{lang === 'ne' ? 'के तपाईँले खोज्नुभएको:' : 'Did you mean:'}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setQuery(suggestion);
                      inputRef.current?.focus();
                    }}
                    className="font-semibold text-[#0F6B46] hover:underline cursor-pointer"
                  >
                    &ldquo;{suggestion}&rdquo;
                  </button>
                </div>
              )}
              {aiUsed && smartIntent?.interpretation && (
                <div className="px-3.5 py-2 bg-[#F4F7F5] flex items-center gap-2 text-xs text-[#284035]">
                  <Sparkles className="w-3.5 h-3.5 text-[#0F6B46] shrink-0" aria-hidden="true" />
                  <span className="truncate">{smartIntent.interpretation}</span>
                </div>
              )}
              {products.length > 0 && (
                <div className="py-1.5">
                  <div className="px-3.5 py-1 flex items-center justify-between text-xs font-semibold text-[#496257]">
                    <span>{lang === 'ne' ? 'उत्पादनहरू' : 'Products'}</span>
                    <button
                      type="button"
                      onClick={() => handleSubmitFullSearch('marketplace')}
                      className="text-[#0F6B46] hover:underline font-medium cursor-pointer"
                    >
                      {lang === 'ne' ? 'सबै हेर्नुहोस्' : 'See all'}
                    </button>
                  </div>
                  {products.map((p, idx) => {
                    const entryIndex = idx;
                    const isActive = activeIndex === entryIndex;
                    const title = lang === 'ne' ? p.name_ne || p.name_en : p.name_en || p.name_ne;
                    const storeTitle =
                      lang === 'ne'
                        ? p.store_name_ne || p.cooperative_name_ne || ''
                        : p.store_name_en || p.cooperative_name_en || '';
                    const hasDiscount =
                      p.discount_price_npr !== null &&
                      Number(p.discount_price_npr) > 0 &&
                      Number(p.discount_price_npr) < Number(p.price_npr);
                    const effectivePrice = hasDiscount ? Number(p.discount_price_npr) : Number(p.price_npr);

                    return (
                      <button
                        key={p.id}
                        id={`${listboxId}-opt-${entryIndex}`}
                        type="button"
                        role="option"
                        aria-selected={isActive}
                        onMouseEnter={() => setActiveIndex(entryIndex)}
                        onClick={() => handleSelectEntry({ kind: 'product', key: `p-${p.id}`, item: p })}
                        className={`w-full px-3.5 py-2 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                          isActive ? 'bg-[#F4F7F5]' : 'hover:bg-[#F4F7F5]'
                        }`}
                      >
                        <div className="w-10 h-10 rounded-lg border border-[#D2DFD7] bg-[#F4F7F5] overflow-hidden shrink-0">
                          <SafeImage
                            src={p.image_url}
                            alt={title}
                            variant="product"
                            compact
                            lang={lang}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-semibold text-[#0C2A1E] truncate">{title}</p>
                          <p className="text-xs text-[#496257] truncate">
                            {[storeTitle, p.cooperative_district].filter(Boolean).join(' · ')}
                          </p>
                        </div>
                        <div className="text-right shrink-0 tabular-nums">
                          <p className="text-xs font-bold text-[#0C2A1E]">{formatNPR(effectivePrice, lang)}</p>
                          {hasDiscount && (
                            <p className="text-xs text-[#496257] line-through">
                              {formatNPR(Number(p.price_npr), lang)}
                            </p>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {coops.length > 0 && (
                <div className="py-1.5">
                  <div className="px-3.5 py-1 flex items-center justify-between text-xs font-semibold text-[#496257]">
                    <span>{lang === 'ne' ? 'सहकारी पसलहरू' : 'Cooperatives'}</span>
                    <button
                      type="button"
                      onClick={() => handleSubmitFullSearch('cooperatives')}
                      className="text-[#1D4E89] hover:underline font-medium cursor-pointer"
                    >
                      {lang === 'ne' ? 'निर्देशिका' : 'Directory'}
                    </button>
                  </div>
                  {coops.map((c, idx) => {
                    const entryIndex = products.length + idx;
                    const isActive = activeIndex === entryIndex;
                    const name =
                      lang === 'ne'
                        ? c.store_name_ne || c.name_ne || c.name_en
                        : c.store_name_en || c.name_en || c.name_ne;
                    const countLabel =
                      lang === 'ne'
                        ? `${toNepaliDigits(c.product_count)} उत्पादन`
                        : `${c.product_count} products`;

                    return (
                      <button
                        key={c.id}
                        id={`${listboxId}-opt-${entryIndex}`}
                        type="button"
                        role="option"
                        aria-selected={isActive}
                        onMouseEnter={() => setActiveIndex(entryIndex)}
                        onClick={() => handleSelectEntry({ kind: 'coop', key: `c-${c.id}`, item: c })}
                        className={`w-full px-3.5 py-2 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                          isActive ? 'bg-[#F4F7F5]' : 'hover:bg-[#F4F7F5]'
                        }`}
                      >
                        <div className="w-10 h-10 rounded-lg border border-[#D2DFD7] bg-[#F4F7F5] overflow-hidden shrink-0">
                          <SafeImage
                            src={c.logo_url}
                            alt={name}
                            variant="store"
                            compact
                            lang={lang}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-semibold text-[#0C2A1E] truncate">{name}</p>
                          <p className="text-xs text-[#496257] truncate">
                            {[c.district, countLabel].filter(Boolean).join(' · ')}
                          </p>
                        </div>
                        <Store className="w-3.5 h-3.5 text-[#1D4E89] shrink-0" aria-hidden="true" />
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="px-3.5 py-2 bg-[#F4F7F5] flex items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => handleSubmitFullSearch('marketplace')}
                  className="inline-flex items-center gap-1 font-medium text-[#0F6B46] hover:underline cursor-pointer truncate"
                >
                  <span>
                    {lang === 'ne' ? `"${trimmed}" बजारमा हेर्नुहोस्` : `Search "${trimmed}" in Marketplace`}
                  </span>
                  <ArrowRight className="w-3 h-3 shrink-0" />
                </button>
                <button
                  type="button"
                  onClick={() => handleSubmitFullSearch('cooperatives')}
                  className="font-medium text-[#284035] hover:text-[#1D4E89] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {lang === 'ne' ? 'सहकारी खोज्नुहोस्' : 'Coops'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
