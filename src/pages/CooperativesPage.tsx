import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Factory,
  Globe,
  Home,
  Mail,
  MapPin,
  MessageCircle,
  Package,
  Phone,
  Search,
  Share2,
  ShieldCheck,
  User,
  Users,
} from 'lucide-react';
import { getTrustBadge, PRIMARY_ORG_TYPES } from '../../shared/organization-types';
import { useApp } from '../context/AppContext';
import { apiFetch, safeExternalUrl, toNepalWhatsAppUrl } from '../lib/utils';
import { NEPAL_PROVINCES, toNepaliDigits } from '../lib/bs-date';
import { COOP_TYPES, labelFor, t } from '../lib/i18n';
import { SafeImage } from '../components/SafeImage';
import { Input, Select } from '../components/ui/input';
import { Button } from '../components/ui/button';

interface DirectoryCoop {
  id: string;
  slug: string;
  name_ne: string;
  name_en: string;
  cooperative_type: string;
  province: string;
  district: string;
  municipality: string;
  ward_number?: string;
  registration_number?: string | null;
  status?: string | null;
  contact_phone?: string | null;
  contact_email?: string | null;
  whatsapp_number?: string | null;
  website_url?: string | null;
  facebook_url?: string | null;
  production_capacity?: string | null;
  products_summary?: string | null;
  authorized_rep_name?: string | null;
  authorized_rep_designation?: string | null;
  org_metadata_json?: Record<string, unknown> | null;
  store_name_ne: string;
  store_name_en: string;
  tagline_ne: string;
  tagline_en: string;
  banner_url: string;
  logo_url: string;
  product_count: number;
}

export function CooperativesPage() {
  const { lang, navigate, user, currentPath } = useApp();
  const isCoopUser = Boolean(user && (user.role === 'cooperative_admin' || user.role === 'cooperative_staff'));
  const isSuperAdmin = user?.role === 'super_admin';
  const initialParams = new URLSearchParams(window.location.search);
  const [coops, setCoops] = useState<DirectoryCoop[]>([]);
  const [q, setQ] = useState(initialParams.get('q') || '');
  const [province, setProvince] = useState(initialParams.get('province') || '');
  const [type, setType] = useState(initialParams.get('type') || '');
  const [suggestion, setSuggestion] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState('');

  const fetchDirectory = async (overrides?: { q?: string; province?: string; type?: string }) => {
    setLoading(true);
    setFetchError('');
    const nextQ = overrides?.q !== undefined ? overrides.q : q;
    const nextProv = overrides?.province !== undefined ? overrides.province : province;
    const nextType = overrides?.type !== undefined ? overrides.type : type;

    const params = new URLSearchParams();
    if (nextQ.trim()) params.set('q', nextQ.trim());
    if (nextProv) params.set('province', nextProv);
    if (nextType) params.set('type', nextType);
    const res = await apiFetch<{ cooperatives: DirectoryCoop[]; suggestion?: string | null }>(
      `/api/public/cooperatives?${params.toString()}`
    );
    if (res.ok) {
      setCoops(res.data.cooperatives);
      setSuggestion(res.data.suggestion || null);
    } else {
      setFetchError(
        res.error || (lang === 'ne' ? 'संस्था निर्देशिका लोड गर्न सकिएन।' : 'Failed to load directory.')
      );
    }
    setLoading(false);
  };

  useEffect(() => {
    const searchStr = currentPath.includes('?') ? currentPath.slice(currentPath.indexOf('?')) : '';
    const sp = new URLSearchParams(searchStr);
    const urlQ = sp.get('q') || sp.get('district') || '';
    const urlProv = sp.get('province') || '';
    const urlType = sp.get('type') || '';
    setQ(urlQ);
    setProvince(urlProv);
    setType(urlType);
    fetchDirectory({ q: urlQ, province: urlProv, type: urlType });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPath]);

  useEffect(() => {
    fetchDirectory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [province, type]);

  const handleReset = () => {
    setQ('');
    setProvince('');
    setType('');
    fetchDirectory({ q: '', province: '', type: '' });
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E5E7EB] pb-5">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#18181B]">
            {lang === 'ne'
              ? 'संस्था, समूह तथा घरैका उत्पादक निर्देशिका'
              : 'Directory of Cooperatives, Groups & Home-Based Producers'}
          </h1>
          <p className="text-sm text-[#1F2937] mt-1">
            {lang === 'ne'
              ? 'नेपालभरका सहकारी संस्था, कृषक/महिला समूह, साना उद्योग र घरैबाट उत्पादन गर्ने व्यक्तिगत उद्यमीहरूको विश्वासिलो प्रोफाइल तथा सिधा सम्पर्क विवरण।'
              : 'Browse cooperatives, farmer and women groups, cottage industries, and home-based producers across Nepal with transparent trust badges and direct contact details.'}
          </p>
        </div>
        <Button
          onClick={() =>
            navigate(isSuperAdmin ? '/super-admin' : isCoopUser ? '/cooperative' : '/register-cooperative')
          }
        >
          {isSuperAdmin
            ? lang === 'ne'
              ? 'सुपर एडमिन प्यानल'
              : 'Super Admin Panel'
            : isCoopUser
            ? lang === 'ne'
              ? 'मेरो संस्था ड्यासबोर्ड'
              : 'My Organization Dashboard'
            : t('openCoopStore', lang)}
        </Button>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          fetchDirectory();
        }}
        className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-white p-4 border border-[#E5E7EB] rounded-xl"
      >
        <div className="relative">
          <Search className="w-4 h-4 text-[#4B5563] absolute left-3 top-3" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={lang === 'ne' ? 'संस्था, उत्पादन, जिल्ला वा प्रतिनिधि...' : 'Organization, product, district...'}
            className="pl-9"
          />
        </div>
        <Select value={province} onChange={(e) => setProvince(e.target.value)}>
          <option value="">{lang === 'ne' ? 'सबै प्रदेश' : 'All Provinces'}</option>
          {Object.entries(NEPAL_PROVINCES).map(([key, p]) => (
            <option key={key} value={key}>
              {lang === 'ne' ? p.ne : p.en}
            </option>
          ))}
        </Select>
        <Select value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">
            {lang === 'ne'
              ? `सबै प्रकार (${toNepaliDigits(PRIMARY_ORG_TYPES.length)} वर्ग)`
              : `All Seller Types (${PRIMARY_ORG_TYPES.length} Categories)`}
          </option>
          {PRIMARY_ORG_TYPES.map((org) => (
            <option key={org.value} value={org.value}>
              {lang === 'ne' ? org.ne : org.en}
            </option>
          ))}
        </Select>
        <div className="flex gap-2">
          <Button type="submit" disabled={loading} className="flex-1">
            {loading ? t('loading', lang) : lang === 'ne' ? 'खोज्नुहोस्' : 'Search'}
          </Button>
          {(q || province || type) && (
            <Button type="button" variant="outline" onClick={handleReset}>
              {lang === 'ne' ? 'रिसेट' : 'Reset'}
            </Button>
          )}
        </div>
      </form>

      {suggestion && q.trim() && (
        <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 bg-[#FAFAFA] border border-[#E5E7EB] rounded-xl text-sm text-[#1F2937]">
          <span>{lang === 'ne' ? 'के तपाईँले' : 'Did you mean'}</span>
          <button
            type="button"
            onClick={() => {
              setQ(suggestion);
              fetchDirectory({ q: suggestion });
            }}
            className="font-semibold text-[#0F6B46] underline hover:text-[#18181B] cursor-pointer"
          >
            &ldquo;{suggestion}&rdquo;
          </button>
          <span>{lang === 'ne' ? 'खोज्नुभएको हो?' : '?'}</span>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-80 rounded-xl bg-[#F3F4F6] animate-pulse" />
          ))}
        </div>
      ) : fetchError ? (
        <div className="py-14 text-center bg-white border border-red-200 rounded-xl space-y-3">
          <p className="text-sm text-[#B91C1C]">{fetchError}</p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={() => fetchDirectory()}>
              {lang === 'ne' ? 'पुनः प्रयास गर्नुहोस्' : 'Retry'}
            </Button>
            <Button variant="outline" onClick={() => navigate('/marketplace')}>
              {lang === 'ne' ? 'बजार हेर्नुहोस्' : 'Browse Marketplace'}
            </Button>
          </div>
        </div>
      ) : coops.length === 0 ? (
        <div className="py-14 text-center bg-white border border-[#E5E7EB] rounded-xl space-y-3">
          <p className="text-sm text-[#1F2937]">
            {lang === 'ne' ? 'कुनै संस्था वा समूह फेला परेन।' : 'No organizations or groups matched your search.'}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button variant="outline" onClick={handleReset}>
              {lang === 'ne' ? 'फिल्टर रिसेट गर्नुहोस्' : 'Reset Filters'}
            </Button>
            <Button variant="ghost" onClick={() => navigate('/marketplace')}>
              {lang === 'ne' ? 'बजारमा जानुहोस्' : 'Browse Marketplace'}
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {coops.map((c) => {
            const waUrl = toNepalWhatsAppUrl(c.whatsapp_number || c.contact_phone);
            const cleanFacebook = safeExternalUrl(c.facebook_url);
            const cleanWebsite = safeExternalUrl(c.website_url);
            const trust = getTrustBadge(c);
            const storyLine = lang === 'ne' ? c.tagline_ne || c.tagline_en : c.tagline_en || c.tagline_ne;
            return (
              <div
                key={c.id}
                className="bg-white border border-[#E5E7EB] rounded-xl overflow-hidden flex flex-col justify-between hover:border-[#18181B]/40 transition-colors"
              >
                <div>
                  <div
                    onClick={() => navigate(`/store/${c.slug}`)}
                    className="aspect-[16/9] bg-[#F3F4F6] relative cursor-pointer"
                  >
                    <SafeImage
                      src={c.banner_url || c.logo_url}
                      alt={lang === 'ne' ? c.store_name_ne : c.store_name_en}
                      className="w-full h-full object-cover"
                    />
                    <span
                      className={`absolute top-3 left-3 inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[13px] font-semibold ${trust.className}`}
                    >
                      {trust.tier === 'home_producer' ? (
                        <Home className="w-3 h-3 shrink-0" />
                      ) : trust.tier === 'community_group' ? (
                        <Users className="w-3 h-3 shrink-0" />
                      ) : (
                        <ShieldCheck className="w-3 h-3 shrink-0" />
                      )}
                      <span>{lang === 'ne' ? trust.labelNe : trust.labelEn}</span>
                    </span>
                    <div className="absolute -bottom-6 left-5 w-14 h-14 rounded-xl border-2 border-white bg-white shadow-sm overflow-hidden">
                      <SafeImage
                        src={c.logo_url}
                        alt={lang === 'ne' ? c.store_name_ne : c.store_name_en}
                        variant="store"
                        compact
                        lang={lang}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  </div>
                  <div className="p-5 pt-8 space-y-2.5">
                    <button
                      type="button"
                      onClick={() => setType(c.cooperative_type)}
                      className="text-xs font-medium text-[#0F6B46] hover:underline cursor-pointer text-left"
                    >
                      {labelFor(COOP_TYPES, c.cooperative_type, lang)}
                    </button>
                    <h2
                      onClick={() => navigate(`/store/${c.slug}`)}
                      className="text-lg font-bold text-[#18181B] cursor-pointer hover:text-[#0F6B46] transition-colors"
                    >
                      {lang === 'ne' ? c.store_name_ne : c.store_name_en}
                    </h2>
                    <button
                      type="button"
                      onClick={() => navigate(`/store/${c.slug}`)}
                      className="text-xs text-[#1F2937] font-medium hover:text-[#0F6B46] hover:underline cursor-pointer text-left block"
                    >
                      {lang === 'ne' ? c.name_ne : c.name_en}
                    </button>
                    {trust.tier === 'home_producer' && storyLine && (
                      <p className="text-xs italic text-[#7C2D12] bg-[#FFF7ED] border border-[#FED7AA] rounded-lg px-2.5 py-1.5 line-clamp-2">
                        &ldquo;{storyLine}&rdquo;
                      </p>
                    )}
                    {(c.municipality || c.district || c.province) && (
                      <div className="flex items-start gap-1.5 text-xs text-[#1F2937]">
                        <MapPin className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#4B5563]" />
                        <span className="flex flex-wrap gap-x-1">
                          {c.municipality && (
                            <span>{c.ward_number ? `${c.municipality}-${c.ward_number},` : `${c.municipality},`}</span>
                          )}
                          {c.district && (
                            <button
                              type="button"
                              onClick={() => {
                                setQ(c.district);
                                fetchDirectory({ q: c.district });
                              }}
                              className="hover:text-[#1D4E89] hover:underline cursor-pointer"
                            >
                              {c.district}
                              {c.province ? ',' : ''}
                            </button>
                          )}
                          {c.province && (
                            <button
                              type="button"
                              onClick={() => setProvince(c.province)}
                              className="hover:text-[#1D4E89] hover:underline cursor-pointer"
                            >
                              {c.province}
                            </button>
                          )}
                        </span>
                      </div>
                    )}

                    {c.authorized_rep_name && (
                      <div className="flex items-center gap-1.5 text-xs text-[#1F2937]">
                        <User className="w-3.5 h-3.5 shrink-0 text-[#4B5563]" />
                        <span>
                          {c.authorized_rep_name}
                          {c.authorized_rep_designation ? ` (${c.authorized_rep_designation})` : ''}
                        </span>
                      </div>
                    )}

                    {c.products_summary && (
                      <button
                        type="button"
                        onClick={() => navigate(`/store/${c.slug}`)}
                        className="flex items-start gap-1.5 text-xs text-[#1F2937] hover:text-[#0F6B46] text-left cursor-pointer w-full"
                      >
                        <Package className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#4B5563]" />
                        <span className="line-clamp-2 hover:underline">{c.products_summary}</span>
                      </button>
                    )}

                    {c.production_capacity && (
                      <div className="flex items-start gap-1.5 text-xs text-[#0F6B46]">
                        <Factory className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                        <span>
                          {lang === 'ne' ? 'उत्पादन क्षमता:' : 'Capacity:'} {c.production_capacity}
                        </span>
                      </div>
                    )}

                    {/* Direct Contact & Social Links */}
                    <div className="pt-2 flex flex-wrap gap-2 text-xs">
                      {c.contact_phone && (
                        <a
                          href={`tel:${c.contact_phone}`}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#E5E7EB] text-[#18181B] hover:bg-[#FAFAFA]"
                        >
                          <Phone className="w-3 h-3" />
                          <span className="tabular-nums">{c.contact_phone}</span>
                        </a>
                      )}
                      {c.contact_email && (
                        <a
                          href={`mailto:${c.contact_email}`}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#E5E7EB] text-[#18181B] hover:bg-[#FAFAFA]"
                          title={c.contact_email}
                        >
                          <Mail className="w-3 h-3" />
                          <span>Email</span>
                        </a>
                      )}
                      {waUrl && (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#E5E7EB] text-[#0F6B46] hover:bg-[#FAFAFA]"
                        >
                          <MessageCircle className="w-3 h-3" />
                          <span>WhatsApp</span>
                        </a>
                      )}
                      {cleanFacebook && (
                        <a
                          href={cleanFacebook}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#E5E7EB] text-[#18181B] hover:bg-[#FAFAFA]"
                        >
                          <Share2 className="w-3 h-3" />
                          <span>Facebook</span>
                        </a>
                      )}
                      {cleanWebsite && (
                        <a
                          href={cleanWebsite}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#E5E7EB] text-[#18181B] hover:bg-[#FAFAFA]"
                        >
                          <Globe className="w-3 h-3" />
                          <span>Website</span>
                        </a>
                      )}
                    </div>
                  </div>
                </div>

                <div className="px-5 py-3 border-t border-[#F3F4F6] flex items-center justify-between text-xs">
                  <span className="text-[#4B5563] font-mono truncate max-w-[140px]">
                    {c.registration_number
                      ? `Reg: ${c.registration_number}`
                      : lang === 'ne'
                      ? 'समुदाय समूह'
                      : 'Community Group'}
                  </span>
                  <button
                    type="button"
                    onClick={() => navigate(`/store/${c.slug}`)}
                    className="font-semibold text-[#0F6B46] inline-flex items-center gap-1 cursor-pointer hover:underline"
                  >
                    {t('viewStore', lang)} ({lang === 'ne' ? toNepaliDigits(c.product_count) : c.product_count}){' '}
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
