import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Clock,
  ExternalLink,
  Filter,
  HeartHandshake,
  Info,
  Loader2,
  MapPin,
  RotateCcw,
  Search,
  Sparkles,
  Store,
  Users,
  X,
} from 'lucide-react';
import {
  getSocialShareCode,
  resolveDisplaySocialCategory,
  SOCIAL_CONTRIBUTION_CATEGORIES,
  type PublicSocialContribution,
  type SocialImpactSummary,
} from '../../shared/social-impact';
import { useApp } from '../context/AppContext';
import { formatDateBS, NEPAL_PROVINCES, toNepaliDigits } from '../lib/bs-date';
import { useBodyScrollLock } from '../lib/scroll-lock';
import { apiFetch, safeExternalUrl } from '../lib/utils';
import { trackPlatformEvent } from '../lib/analytics';
import { Button } from '../components/ui/button';
import { Input, Select } from '../components/ui/input';
import { BrandLogo } from '../components/BrandLogo';
import { SocialShareWidget } from '../components/SocialShareWidget';
import { SocialImpactPosterModal } from '../components/coop/SocialImpactPosterModal';

interface ApiResponse {
  items: PublicSocialContribution[];
  total: number;
  page: number;
  limit: number;
  summary: SocialImpactSummary;
  facets: {
    years: string[];
    provinces: string[];
    districts: string[];
  };
}

const EMPTY_SUMMARY: SocialImpactSummary = {
  total_activities: 0,
  participating_cooperatives: 0,
  total_beneficiaries: 0,
  total_estimated_amount_npr: 0,
  total_volunteers: 0,
};

function formatNpr(amount: number, lang: 'ne' | 'en'): string {
  const formatted = Math.round(amount).toLocaleString('en-IN');
  return lang === 'ne' ? `रू. ${toNepaliDigits(formatted)}` : `NPR ${formatted}`;
}

export function SocialImpactPage({ initialItemId }: { initialItemId?: string }) {
  const { lang, navigate } = useApp();
  const [items, setItems] = useState<PublicSocialContribution[]>([]);
  const [summary, setSummary] = useState<SocialImpactSummary>(EMPTY_SUMMARY);
  const [years, setYears] = useState<string[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [selectedItem, setSelectedItem] = useState<PublicSocialContribution | null>(null);
  const [posterItem, setPosterItem] = useState<PublicSocialContribution | null>(null);
  const [detailLoading, setDetailLoading] = useState(Boolean(initialItemId));
  const [detailItem, setDetailItem] = useState<PublicSocialContribution | null>(null);
  const [detailNotFound, setDetailNotFound] = useState(false);

  const isStandaloneDetail = Boolean(initialItemId);
  useBodyScrollLock(!isStandaloneDetail && Boolean(selectedItem));

  const [q, setQ] = useState('');
  const [province, setProvince] = useState('');
  const [district, setDistrict] = useState('');
  const [category, setCategory] = useState('');
  const [year, setYear] = useState('');

  const availableDistricts = useMemo(() => {
    if (province && NEPAL_PROVINCES[province]) return NEPAL_PROVINCES[province].districts;
    return Object.values(NEPAL_PROVINCES).flatMap((p) => p.districts).sort();
  }, [province]);

  const loadData = useCallback(async () => {
    if (isStandaloneDetail) return;
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (province) params.set('province', province);
      if (district) params.set('district', district);
      if (category) params.set('category', category);
      if (year) params.set('year', year);
      const res = await apiFetch<ApiResponse>(`/api/public/social-impact?${params.toString()}`);
      if (res.ok) {
        setItems(res.data.items || []);
        setSummary(res.data.summary || EMPTY_SUMMARY);
        setTotal(res.data.total || 0);
        setYears(res.data.facets?.years || []);
      }
    } finally {
      setLoading(false);
    }
  }, [isStandaloneDetail, q, province, district, category, year]);

  useEffect(() => {
    if (isStandaloneDetail) return;
    const timer = setTimeout(() => {
      loadData();
    }, 150);
    return () => clearTimeout(timer);
  }, [isStandaloneDetail, loadData]);

  useEffect(() => {
    if (!initialItemId) {
      setDetailItem(null);
      setDetailNotFound(false);
      setDetailLoading(false);
      return;
    }
    let active = true;
    setDetailLoading(true);
    setDetailNotFound(false);
    apiFetch<{ item: PublicSocialContribution }>(
      `/api/public/social-impact/${encodeURIComponent(initialItemId)}`
    )
      .then((res) => {
        if (!active) return;
        if (!res.ok || !res.data?.item) {
          setDetailItem(null);
          setDetailNotFound(true);
          return;
        }
        setDetailItem(res.data.item);
        trackPlatformEvent({
          eventType: 'social_impact_view',
          socialId: res.data.item.id,
          cooperativeId: res.data.item.cooperative_id || undefined,
        });
        const org = res.data.item.cooperative_name_ne || res.data.item.cooperative_name_en;
        document.title = `${res.data.item.title} — ${org} | सहकारी बजार नेपाल`;
      })
      .finally(() => {
        if (active) setDetailLoading(false);
      });
    return () => {
      active = false;
    };
  }, [initialItemId]);

  const hasFilters = Boolean(q.trim() || province || district || category || year);

  const resetFilters = () => {
    setQ('');
    setProvince('');
    setDistrict('');
    setCategory('');
    setYear('');
  };

  const renderDetailContent = (entry: PublicSocialContribution, standalone: boolean) => {
    const cat = resolveDisplaySocialCategory(entry.category, entry.title);
    const orgName =
      lang === 'ne'
        ? entry.cooperative_name_ne || entry.cooperative_name_en
        : entry.cooperative_name_en || entry.cooperative_name_ne;
    const safeRef = safeExternalUrl(entry.reference_url);
    const shortUrl = `${window.location.origin}/si/${encodeURIComponent(getSocialShareCode(entry.id))}`;
    const bannerImg = entry.poster_banner_url || '';
    const extraPhotos = (entry.photos || []).filter((u) => u && u !== bannerImg);

    return (
      <div className={standalone ? 'space-y-5' : 'space-y-4'}>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className="text-xs font-semibold px-2.5 py-0.5 rounded-full border"
            style={{ color: cat.color, backgroundColor: cat.bg, borderColor: cat.border }}
          >
            {lang === 'ne' ? cat.ne : cat.en}
          </span>
          <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-[#EEF5F0] text-[#155D43] border border-[#CFE0D5]">
            {lang === 'ne' ? 'सामाजिक योगदान अभिलेख' : 'Community Contribution'}
          </span>
        </div>

        <h1 className={standalone ? 'text-2xl sm:text-3xl font-bold text-[#18181B] leading-snug' : 'text-xl font-bold text-[#18181B] leading-snug'}>
          {entry.title}
        </h1>

        {bannerImg && (
          <div className="rounded-xl overflow-hidden border border-[#E5E7EB] bg-[#F4F7F5]">
            <img
              src={bannerImg}
              alt={entry.title}
              className="w-full max-h-[420px] object-cover"
            />
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#F8FAF9] border border-[#E5E7EB] p-3.5 sm:p-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-lg bg-white border border-[#E5E7EB] overflow-hidden flex items-center justify-center shrink-0">
              {entry.cooperative_logo_url ? (
                <img
                  src={entry.cooperative_logo_url}
                  alt={orgName}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <BrandLogo size={24} />
              )}
            </span>
            <div className="min-w-0">
              <p className="text-sm sm:text-base font-bold text-[#18181B] truncate">{orgName}</p>
              <p className="text-xs sm:text-sm text-[#4B5563] flex flex-wrap items-center gap-x-2.5 gap-y-0.5 mt-0.5">
                <span className="inline-flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-[#155D43]" />
                  {formatDateBS(entry.activity_date, lang)}
                </span>
                {entry.event_time && (
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-[#155D43]" />
                    {entry.event_time}
                  </span>
                )}
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-[#155D43]" />
                  {entry.venue ? `${entry.venue}, ` : ''}
                  {entry.municipality}
                  {entry.ward_number ? `-${lang === 'ne' ? toNepaliDigits(entry.ward_number) : entry.ward_number}` : ''},{' '}
                  {entry.district}
                </span>
              </p>
            </div>
          </div>
          {entry.cooperative_slug && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setSelectedItem(null);
                navigate(`/store/${entry.cooperative_slug}`);
              }}
            >
              <Store className="w-3.5 h-3.5" />
              {lang === 'ne' ? 'पसल हेर्नुहोस्' : 'View Store'}
            </Button>
          )}
        </div>

        {(entry.beneficiaries_count != null ||
          (entry.estimated_amount_npr != null && entry.estimated_amount_npr > 0) ||
          entry.volunteer_count != null) && (
          <div className="grid grid-cols-3 gap-2.5 text-center">
            <div className="rounded-lg border border-[#E5E7EB] p-3">
              <p className="text-[11px] text-[#4B5563]">{lang === 'ne' ? 'लाभान्वित' : 'Beneficiaries'}</p>
              <p className="text-base sm:text-lg font-bold text-[#18181B] tabular-nums">
                {entry.beneficiaries_count != null
                  ? lang === 'ne'
                    ? toNepaliDigits(entry.beneficiaries_count)
                    : entry.beneficiaries_count
                  : '—'}
              </p>
            </div>
            <div className="rounded-lg border border-[#E5E7EB] p-3">
              <p className="text-[11px] text-[#4B5563]">{lang === 'ne' ? 'अनुमानित योगदान' : 'Est. Value'}</p>
              <p className="text-sm sm:text-base font-bold text-[#0F6B46] tabular-nums">
                {entry.estimated_amount_npr != null && entry.estimated_amount_npr > 0
                  ? formatNpr(entry.estimated_amount_npr, lang)
                  : '—'}
              </p>
            </div>
            <div className="rounded-lg border border-[#E5E7EB] p-3">
              <p className="text-[11px] text-[#4B5563]">{lang === 'ne' ? 'स्वयंसेवक' : 'Volunteers'}</p>
              <p className="text-base sm:text-lg font-bold text-[#18181B] tabular-nums">
                {entry.volunteer_count != null
                  ? lang === 'ne'
                    ? toNepaliDigits(entry.volunteer_count)
                    : entry.volunteer_count
                  : '—'}
              </p>
            </div>
          </div>
        )}

        <p className="text-sm sm:text-base text-[#1F2937] whitespace-pre-line leading-relaxed">
          {entry.description}
        </p>

        {extraPhotos.length > 0 && (
          <div className={`grid gap-2.5 ${extraPhotos.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
            {extraPhotos.map((url, idx) => (
              <img
                key={url}
                src={url}
                alt={`${entry.title} ${idx + 1}`}
                className="w-full max-h-72 object-cover rounded-xl border border-[#E5E7EB]"
              />
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <Button
            type="button"
            size="sm"
            onClick={() => setPosterItem(entry)}
            className="bg-[#0F6B46] text-white hover:bg-[#0B5235]"
          >
            <Sparkles className="w-4 h-4" />
            {lang === 'ne' ? 'पोस्टर डाउनलोड र सेयर' : 'Download Poster & Share'}
          </Button>
          {safeRef && (
            <a
              href={safeRef}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1D4E89] hover:underline"
            >
              <ExternalLink className="w-4 h-4" />
              {lang === 'ne' ? 'सन्दर्भ / सूचना हेर्नुहोस्' : 'View Reference Link'}
            </a>
          )}
        </div>

        <SocialShareWidget
          id="social-impact-share"
          lang={lang}
          kind="store"
          url={shortUrl}
          title={`${entry.title} — ${orgName}`}
          description={entry.description.slice(0, 140)}
          imageUrl={entry.poster_cache_url || entry.poster_banner_url || entry.photos?.[0] || entry.cooperative_logo_url}
          metaLine={lang === 'ne' ? 'सामाजिक योगदान अभिलेख' : 'Community Contribution'}
          cooperativeId={entry.cooperative_id || undefined}
          socialId={entry.id}
        />
      </div>
    );
  };

  if (isStandaloneDetail) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-5">
        <button
          type="button"
          onClick={() => navigate('/social-impact')}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#155D43] hover:underline cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          {lang === 'ne' ? 'सबै सामाजिक योगदान हेर्नुहोस्' : 'View all community contributions'}
        </button>

        {detailLoading ? (
          <div className="bg-white rounded-2xl border border-[#E5E7EB] p-16 flex flex-col items-center justify-center gap-3">
            <Loader2 className="w-7 h-7 animate-spin text-[#155D43]" />
            <p className="text-sm text-[#4B5563]">
              {lang === 'ne' ? 'कार्यक्रमको विवरण लोड हुँदैछ...' : 'Loading program details...'}
            </p>
          </div>
        ) : detailNotFound || !detailItem ? (
          <div className="bg-white rounded-2xl border border-[#E5E7EB] p-12 text-center space-y-3">
            <HeartHandshake className="w-10 h-10 text-[#9CA3AF] mx-auto" />
            <h1 className="text-lg font-bold text-[#18181B]">
              {lang === 'ne' ? 'कार्यक्रम विवरण फेला परेन' : 'Contribution record not found'}
            </h1>
            <p className="text-sm text-[#4B5563]">
              {lang === 'ne'
                ? 'यो लिङ्क हटाइएको वा उपलब्ध नभएको हुन सक्छ।'
                : 'This link may have been removed or is unavailable.'}
            </p>
            <Button type="button" onClick={() => navigate('/social-impact')}>
              {lang === 'ne' ? 'सामाजिक योगदान पोर्टलमा जानुहोस्' : 'Open Social Impact Registry'}
            </Button>
          </div>
        ) : (
          <article className="bg-white rounded-2xl border border-[#E5E7EB] p-5 sm:p-8 shadow-sm">
            {renderDetailContent(detailItem, true)}
          </article>
        )}

        {posterItem && (
          <SocialImpactPosterModal
            open={Boolean(posterItem)}
            onClose={() => setPosterItem(null)}
            lang={lang}
            item={posterItem}
            mode="viewer"
          />
        )}
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      {/* Hero */}
      <section className="rounded-2xl bg-[#0C2E22] text-white p-6 sm:p-10 relative overflow-hidden">
        <div
          className="absolute inset-0 opacity-10 pointer-events-none"
          style={{
            backgroundImage: 'radial-gradient(circle at 85% 20%, #F0B44C 0%, transparent 45%)',
          }}
        />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-3xl space-y-3">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-full bg-white/10 text-[#F0B44C] border border-white/15">
              <HeartHandshake className="w-3.5 h-3.5" />
              {lang === 'ne' ? 'सहकारीको सातौँ सिद्धान्त — समुदायप्रति चासो' : '7th Cooperative Principle — Concern for Community'}
            </span>
            <h1 className="font-display text-2xl sm:text-4xl font-bold leading-tight text-white">
              {lang === 'ne'
                ? 'सहकारी सामाजिक योगदान अभिलेख'
                : 'Cooperative Social Impact Registry'}
            </h1>
            <p className="text-sm sm:text-base text-[#E6F0EB] leading-relaxed">
              {lang === 'ne'
                ? 'नेपालभरका सहकारी संस्था र उत्पादक समूहहरूले समुदायमा गरेका रक्तदान, स्वास्थ्य शिविर, छात्रवृत्ति, विपद् राहत, सरसफाइ र तालिमका सामाजिक योगदानहरूको एकीकृत सार्वजनिक अभिलेख।'
                : 'A unified public registry of community contributions by Nepal’s cooperatives and producer groups — blood donation, health camps, scholarships, relief, cleanliness, and training.'}
            </p>
          </div>
          <div className="shrink-0">
            <Button
              type="button"
              onClick={() => navigate('/cooperative')}
              className="bg-[#F0B44C] text-[#0C2E22] hover:bg-[#eab308] font-semibold"
            >
              <HeartHandshake className="w-4 h-4" />
              {lang === 'ne' ? 'आफ्नो योगदान दर्ता गर्नुहोस्' : 'Record Your Contribution'}
            </Button>
          </div>
        </div>
      </section>

      {/* Self-reported Disclaimer */}
      <div className="rounded-xl bg-[#FFFBEB] border border-[#FDE68A] px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm text-[#92400E]">
        <Info className="w-4 h-4 shrink-0 mt-0.5" />
        <p>
          {lang === 'ne'
            ? 'अस्वीकरण: यहाँ देखाइएका सबै सामाजिक योगदान विवरणहरू सम्बन्धित सहकारी वा उत्पादक संस्थाहरूद्वारा स्व-घोषित (Self-Reported) हुन्। सहकारी बजार नेपालले यी दाबीहरूको स्वतन्त्र लेखापरीक्षण गर्दैन; कुनै अनुचित वा भ्रामक सामग्री देखिएमा व्यवस्थापनले समीक्षाका लागि लुकाउन सक्छ।'
            : 'Disclaimer: All social contribution entries displayed here are self-reported directly by the respective cooperatives or producer organizations. Sahakari Bazar Nepal does not independently audit these declarations; inappropriate entries may be hidden upon review.'}
        </p>
      </div>

      {/* Aggregate KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white rounded-xl border border-[#E5E7EB] p-4 sm:p-5">
          <p className="text-xs font-medium text-[#4B5563]">
            {lang === 'ne' ? 'कुल योगदान कार्यक्रम' : 'Total Activities'}
          </p>
          <p className="text-2xl sm:text-3xl font-bold text-[#0C2E22] mt-1 tabular-nums">
            {lang === 'ne' ? toNepaliDigits(summary.total_activities) : summary.total_activities}
          </p>
        </div>
        <div className="bg-white rounded-xl border border-[#E5E7EB] p-4 sm:p-5">
          <p className="text-xs font-medium text-[#4B5563]">
            {lang === 'ne' ? 'सहभागी संस्थाहरू' : 'Contributing Orgs'}
          </p>
          <p className="text-2xl sm:text-3xl font-bold text-[#0C2E22] mt-1 tabular-nums">
            {lang === 'ne'
              ? toNepaliDigits(summary.participating_cooperatives)
              : summary.participating_cooperatives}
          </p>
        </div>
        <div className="bg-white rounded-xl border border-[#E5E7EB] p-4 sm:p-5">
          <p className="text-xs font-medium text-[#4B5563]">
            {lang === 'ne' ? 'अनुमानित लाभान्वित' : 'Est. Beneficiaries'}
          </p>
          <p className="text-2xl sm:text-3xl font-bold text-[#0F6B46] mt-1 tabular-nums">
            {lang === 'ne'
              ? toNepaliDigits(summary.total_beneficiaries.toLocaleString('en-IN'))
              : summary.total_beneficiaries.toLocaleString('en-IN')}
          </p>
        </div>
        <div className="bg-white rounded-xl border border-[#E5E7EB] p-4 sm:p-5">
          <p className="text-xs font-medium text-[#4B5563]">
            {lang === 'ne' ? 'अनुमानित कुल योगदान' : 'Estimated Total Value'}
          </p>
          <p className="text-xl sm:text-2xl font-bold text-[#0F6B46] mt-1 tabular-nums truncate">
            {formatNpr(summary.total_estimated_amount_npr, lang)}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-[#E5E7EB] p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#18181B]">
            <Filter className="w-4 h-4 text-[#0F6B46]" />
            {lang === 'ne' ? 'फिल्टर गर्नुहोस्' : 'Filter Registry'}
          </div>
          {hasFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#DC2626] hover:underline cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {lang === 'ne' ? 'फिल्टर हटाउनुहोस्' : 'Reset'}
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={lang === 'ne' ? 'विषय, स्थान खोज्नुहोस्...' : 'Search title, place...'}
              className="pl-9 h-10 bg-white"
            />
          </div>
          <Select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="h-10 bg-white"
          >
            <option value="">{lang === 'ne' ? 'सबै श्रेणीहरू' : 'All Categories'}</option>
            {SOCIAL_CONTRIBUTION_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {lang === 'ne' ? c.shortNe : c.shortEn}
              </option>
            ))}
          </Select>
          <Select
            value={province}
            onChange={(e) => {
              setProvince(e.target.value);
              setDistrict('');
            }}
            className="h-10 bg-white"
          >
            <option value="">{lang === 'ne' ? 'सबै प्रदेश' : 'All Provinces'}</option>
            {Object.entries(NEPAL_PROVINCES).map(([k, p]) => (
              <option key={k} value={k}>
                {lang === 'ne' ? p.ne : p.en}
              </option>
            ))}
          </Select>
          <Select
            value={district}
            onChange={(e) => setDistrict(e.target.value)}
            className="h-10 bg-white"
          >
            <option value="">{lang === 'ne' ? 'सबै जिल्ला' : 'All Districts'}</option>
            {availableDistricts.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </Select>
          <Select
            value={year}
            onChange={(e) => setYear(e.target.value)}
            className="h-10 bg-white"
          >
            <option value="">{lang === 'ne' ? 'सबै वर्ष' : 'All Years'}</option>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {/* Results */}
      {loading ? (
        <div className="bg-white rounded-xl border border-[#E5E7EB] p-16 flex items-center justify-center">
          <Loader2 className="w-7 h-7 animate-spin text-[#0F6B46]" />
        </div>
      ) : items.length === 0 ? (
        <div className="bg-white rounded-xl border border-dashed border-[#D1D5DB] p-12 text-center space-y-3">
          <HeartHandshake className="w-10 h-10 text-[#9CA3AF] mx-auto" />
          <h2 className="text-lg font-semibold text-[#18181B]">
            {hasFilters
              ? lang === 'ne'
                ? 'तपाईंको फिल्टर अनुसार कुनै अभिलेख भेटिएन'
                : 'No contributions matched your filters'
              : lang === 'ne'
              ? 'पहिलो सामाजिक योगदान अभिलेख प्रतीक्षामा छ'
              : 'Be the first cooperative to share a social contribution'}
          </h2>
          <p className="text-sm text-[#4B5563] max-w-md mx-auto">
            {hasFilters
              ? lang === 'ne'
                ? 'कृपया फिल्टर परिवर्तन गरेर फेरि हेर्नुहोस्।'
                : 'Try clearing or adjusting your filters.'
              : lang === 'ne'
              ? 'सहकारी संस्थाले ड्यासबोर्डको “सामाजिक योगदान” ट्याबबाट आफ्नो रक्तदान, छात्रवृत्ति, स्वास्थ्य शिविर वा राहत कार्य तुरुन्त स्व-घोषणा गर्न सक्छन्।'
              : 'Cooperatives can immediately self-announce community activities from the “Social Impact” tab in their dashboard.'}
          </p>
          {hasFilters ? (
            <Button type="button" variant="outline" onClick={resetFilters}>
              {lang === 'ne' ? 'सबै हेर्नुहोस्' : 'Show All'}
            </Button>
          ) : (
            <Button type="button" onClick={() => navigate('/cooperative')}>
              {lang === 'ne' ? 'ड्यासबोर्डबाट दर्ता गर्नुहोस्' : 'Open Dashboard'}
            </Button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-xs sm:text-sm text-[#4B5563]">
            {lang === 'ne'
              ? `कुल ${toNepaliDigits(total)} सामाजिक योगदान अभिलेख फेला परे।`
              : `Showing ${items.length} of ${total} community contributions.`}
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {items.map((item) => {
              const cat = resolveDisplaySocialCategory(item.category, item.title);
              const coverImg = item.poster_banner_url || item.photos?.[0] || '';
              const orgName =
                lang === 'ne'
                  ? item.cooperative_name_ne || item.cooperative_name_en
                  : item.cooperative_name_en || item.cooperative_name_ne;
              return (
                <article
                  key={item.id}
                  onClick={() => setSelectedItem(item)}
                  className="bg-white rounded-xl border border-[#E5E7EB] overflow-hidden hover:border-[#0F6B46]/50 hover:shadow-sm transition-all flex flex-col cursor-pointer"
                >
                  {coverImg ? (
                    <div className="h-44 w-full overflow-hidden bg-[#F3F4F6]">
                      <img
                        src={coverImg}
                        alt={item.title}
                        className="w-full h-full object-cover"
                        loading="lazy"
                      />
                    </div>
                  ) : (
                    <div
                      className="h-24 w-full flex items-center justify-center"
                      style={{ backgroundColor: cat.bg }}
                    >
                      <HeartHandshake className="w-8 h-8 opacity-60" style={{ color: cat.color }} />
                    </div>
                  )}

                  <div className="p-4 flex-1 flex flex-col space-y-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className="text-[11px] font-semibold px-2 py-0.5 rounded-full border"
                        style={{ color: cat.color, backgroundColor: cat.bg, borderColor: cat.border }}
                      >
                        {lang === 'ne' ? cat.shortNe : cat.shortEn}
                      </span>
                    </div>

                    <h3 className="text-base font-bold text-[#18181B] leading-snug line-clamp-2">
                      {item.title}
                    </h3>

                    <p className="text-xs sm:text-sm text-[#4B5563] line-clamp-2 flex-1">
                      {item.description}
                    </p>

                    <div className="pt-2 border-t border-[#F3F4F6] space-y-1.5 text-xs text-[#4B5563]">
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded bg-[#F4F7F5] border border-[#E5E7EB] overflow-hidden flex items-center justify-center shrink-0">
                          {item.cooperative_logo_url ? (
                            <img
                              src={item.cooperative_logo_url}
                              alt={orgName}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <BrandLogo size={16} />
                          )}
                        </span>
                        <span className="font-semibold text-[#18181B] truncate">{orgName}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          {formatDateBS(item.activity_date, lang)}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3 h-3" />
                          {item.district}
                        </span>
                        {item.beneficiaries_count != null && item.beneficiaries_count > 0 && (
                          <span className="inline-flex items-center gap-1 font-medium text-[#0F6B46]">
                            <Users className="w-3 h-3" />
                            {lang === 'ne' ? toNepaliDigits(item.beneficiaries_count) : item.beneficiaries_count}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* Detail Modal (directory browse only) */}
      {selectedItem && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto overscroll-contain"
          onClick={() => setSelectedItem(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto overscroll-contain shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 bg-white border-b border-[#E5E7EB] px-5 py-3 flex items-center justify-between gap-2 z-10">
              <span className="text-sm font-semibold text-[#18181B]">
                {lang === 'ne' ? 'कार्यक्रमको पूर्ण विवरण' : 'Program Details'}
              </span>
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                className="p-1.5 rounded-lg hover:bg-[#F3F4F6] text-[#4B5563] cursor-pointer"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 sm:p-6">
              {renderDetailContent(selectedItem, false)}
            </div>
          </div>
        </div>
      )}

      {posterItem && (
        <SocialImpactPosterModal
          open={Boolean(posterItem)}
          onClose={() => setPosterItem(null)}
          lang={lang}
          item={posterItem}
          mode="viewer"
        />
      )}
    </div>
  );
}
