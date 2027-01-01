import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Clock,
  Download,
  ExternalLink,
  HeartHandshake,
  ImagePlus,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  Printer,
  ShieldAlert,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  buildSocialContributionTemplate,
  getSocialCategoryDef,
  parseSocialNumber,
  resolveDisplaySocialCategory,
  sanitizeSocialNumberInput,
  SOCIAL_CONTRIBUTION_CATEGORIES,
  type PublicSocialContribution,
  type SocialContributionCategory,
  type SocialContributionRecord,
  type SocialImpactSummary,
} from '../../../shared/social-impact';
import { formatDateBS, getMunicipalitiesForDistrict, NEPAL_PROVINCES, toNepaliDigits } from '../../lib/bs-date';
import { apiFetch } from '../../lib/utils';
import { Button } from '../ui/button';
import { Input, Select } from '../ui/input';
import { NepaliInput, NepaliTextarea } from '../ui/nepali-input';
import { SocialImpactPosterModal } from './SocialImpactPosterModal';

interface Props {
  lang: 'ne' | 'en';
  defaultProvince?: string;
  defaultDistrict?: string;
  defaultMunicipality?: string;
  defaultWard?: string;
  coopSlug?: string;
  coopNameNe?: string;
  coopNameEn?: string;
  coopLogoUrl?: string;
  onNavigate?: (path: string) => void;
}

interface FormState {
  title: string;
  category: SocialContributionCategory;
  activityDate: string;
  province: string;
  district: string;
  municipality: string;
  wardNumber: string;
  venue: string;
  eventTime: string;
  description: string;
  beneficiariesCount: string;
  estimatedAmountNpr: string;
  volunteerCount: string;
  referenceUrl: string;
  photos: string[];
  photosBase64: string[];
  posterBannerUrl: string;
  posterBannerBase64: string;
  selfDeclaredConfirmed: boolean;
}

const EMPTY_SUMMARY: SocialImpactSummary = {
  total_activities: 0,
  participating_cooperatives: 0,
  total_beneficiaries: 0,
  total_estimated_amount_npr: 0,
  total_volunteers: 0,
};

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function formatNpr(amount: number, lang: 'ne' | 'en'): string {
  const formatted = Math.round(amount).toLocaleString('en-IN');
  return lang === 'ne' ? `रू. ${toNepaliDigits(formatted)}` : `NPR ${formatted}`;
}

function csvEscape(val: unknown): string {
  const s = String(val ?? '');
  return `"${s.replace(/"/g, '""')}"`;
}

async function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('तस्बिर पढ्न सकिएन।'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('अमान्य तस्बिर फाइल।'));
      img.onload = () => {
        const maxDim = 1280;
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w >= h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('तस्बिर प्रोसेस गर्न सकिएन।'));
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function SocialContributionsPanel({
  lang,
  defaultProvince = '',
  defaultDistrict = '',
  defaultMunicipality = '',
  defaultWard = '',
  coopSlug = '',
  coopNameNe = '',
  coopNameEn = '',
  coopLogoUrl = '',
  onNavigate,
}: Props) {
  const [items, setItems] = useState<SocialContributionRecord[]>([]);
  const [summary, setSummary] = useState<SocialImpactSummary>(EMPTY_SUMMARY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [posterItem, setPosterItem] = useState<PublicSocialContribution | null>(null);
  const [draftingAi, setDraftingAi] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const bannerInputRef = useRef<HTMLInputElement | null>(null);

  const toPublicItem = useCallback(
    (rec: SocialContributionRecord): PublicSocialContribution => ({
      ...rec,
      cooperative_name_ne: coopNameNe || coopNameEn || 'सहकारी संस्था',
      cooperative_name_en: coopNameEn || coopNameNe || 'Cooperative',
      cooperative_slug: coopSlug || '',
      cooperative_logo_url: coopLogoUrl || null,
      cooperative_type: null,
    }),
    [coopLogoUrl, coopNameEn, coopNameNe, coopSlug]
  );

  const buildEmptyForm = useCallback(
    (): FormState => ({
      title: '',
      category: 'blood_donation',
      activityDate: todayIso(),
      province: defaultProvince || '',
      district: defaultDistrict || '',
      municipality: defaultMunicipality || '',
      wardNumber: defaultWard || '',
      venue: '',
      eventTime: '',
      description: '',
      beneficiariesCount: '',
      estimatedAmountNpr: '',
      volunteerCount: '',
      referenceUrl: '',
      photos: [],
      photosBase64: [],
      posterBannerUrl: '',
      posterBannerBase64: '',
      selfDeclaredConfirmed: false,
    }),
    [defaultProvince, defaultDistrict, defaultMunicipality, defaultWard]
  );

  const [form, setForm] = useState<FormState>(() => buildEmptyForm());

  const loadItems = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ items: SocialContributionRecord[]; summary: SocialImpactSummary }>(
        '/api/coop-dashboard/social-contributions'
      );
      if (res.ok) {
        setItems(res.data.items || []);
        setSummary(res.data.summary || EMPTY_SUMMARY);
      } else {
        toast.error(res.error || (lang === 'ne' ? 'डेटा लोड गर्न सकिएन।' : 'Failed to load contributions.'));
      }
    } finally {
      setLoading(false);
    }
  }, [lang]);

  useEffect(() => {
    loadItems();
  }, [loadItems]);

  const districts = useMemo(() => {
    if (!form.province || !NEPAL_PROVINCES[form.province]) return [];
    return NEPAL_PROVINCES[form.province].districts;
  }, [form.province]);

  const munList = useMemo(() => {
    if (!form.district) return [];
    return getMunicipalitiesForDistrict(form.district);
  }, [form.district]);

  const openNewForm = () => {
    setEditingId(null);
    setForm(buildEmptyForm());
    setFormOpen(true);
  };

  const openEditForm = (item: SocialContributionRecord) => {
    setEditingId(item.id);
    setForm({
      title: item.title,
      category: item.category,
      activityDate: item.activity_date,
      province: item.province,
      district: item.district,
      municipality: item.municipality,
      wardNumber: item.ward_number || '',
      venue: item.venue || '',
      eventTime: item.event_time || '',
      description: item.description,
      beneficiariesCount:
        item.beneficiaries_count != null
          ? lang === 'ne'
            ? toNepaliDigits(item.beneficiaries_count)
            : String(item.beneficiaries_count)
          : '',
      estimatedAmountNpr:
        item.estimated_amount_npr != null
          ? lang === 'ne'
            ? toNepaliDigits(item.estimated_amount_npr)
            : String(item.estimated_amount_npr)
          : '',
      volunteerCount:
        item.volunteer_count != null
          ? lang === 'ne'
            ? toNepaliDigits(item.volunteer_count)
            : String(item.volunteer_count)
          : '',
      referenceUrl: item.reference_url || '',
      photos: [...(item.photos || [])],
      photosBase64: [],
      posterBannerUrl: item.poster_banner_url || '',
      posterBannerBase64: '',
      selfDeclaredConfirmed: item.status === 'published',
    });
    setFormOpen(true);
  };

  const handlePhotoFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const totalCount = form.photos.length + form.photosBase64.length;
    const remaining = 3 - totalCount;
    if (remaining <= 0) {
      toast.error(lang === 'ne' ? 'बढीमा ३ वटा तस्बिर मात्र राख्न मिल्छ।' : 'Maximum 3 photos allowed.');
      return;
    }
    try {
      const picked = Array.from(files).slice(0, remaining);
      const converted: string[] = [];
      for (const f of picked) {
        if (!f.type.startsWith('image/')) continue;
        const dataUrl = await compressImageToDataUrl(f);
        converted.push(dataUrl);
      }
      if (converted.length > 0) {
        setForm((prev) => ({ ...prev, photosBase64: [...prev.photosBase64, ...converted].slice(0, 3) }));
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'तस्बिर अपलोड असफल।');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleBannerFile = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setForm((prev) => ({ ...prev, posterBannerBase64: dataUrl }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'ब्यानर अपलोड असफल।');
    } finally {
      if (bannerInputRef.current) bannerInputRef.current.value = '';
    }
  };

  const handleApplyFreeTemplate = () => {
    if (form.title.trim().length < 2) {
      toast.error(lang === 'ne' ? 'पहिले कार्यक्रमको नाम लेख्नुहोस्।' : 'Please enter the program title first.');
      return;
    }
    const organizerName = lang === 'ne' ? coopNameNe || coopNameEn : coopNameEn || coopNameNe;
    const text = buildSocialContributionTemplate({
      organizerName,
      title: form.title,
      category: form.category,
      district: form.district,
      municipality: form.municipality,
      venue: form.venue,
      eventTime: form.eventTime,
      activityDate: form.activityDate,
      activityDateLabel: form.activityDate ? formatDateBS(form.activityDate, lang) : '',
      beneficiariesCount: parseSocialNumber(form.beneficiariesCount, { integer: true, max: 10_000_000 }),
      volunteerCount: parseSocialNumber(form.volunteerCount, { integer: true, max: 1_000_000 }),
      lang,
    });
    setForm((prev) => ({ ...prev, description: text }));
    toast.success(lang === 'ne' ? 'निःशुल्क टेम्प्लेट विवरण भरियो।' : 'Free template draft applied.');
  };

  const handleAiDraftDescription = async () => {
    if (form.title.trim().length < 3) {
      toast.error(
        lang === 'ne'
          ? 'पहिले कार्यक्रमको नाम (कम्तीमा ३ अक्षर) लेख्नुहोस्।'
          : 'Please enter a program title (at least 3 characters) first.'
      );
      return;
    }
    setDraftingAi(true);
    try {
      const organizerName = lang === 'ne' ? coopNameNe || coopNameEn : coopNameEn || coopNameNe;
      const res = await apiFetch<{ ok: boolean; description: string; source: 'ai' | 'template'; cached?: boolean }>(
        '/api/coop-dashboard/social-contributions/ai-draft',
        {
          method: 'POST',
          body: JSON.stringify({
            organizer_name: organizerName,
            title: form.title,
            category: form.category,
            district: form.district,
            municipality: form.municipality,
            venue: form.venue,
            event_time: form.eventTime,
            activity_date: form.activityDate,
            activity_date_label: form.activityDate ? formatDateBS(form.activityDate, lang) : '',
            beneficiaries_count: parseSocialNumber(form.beneficiariesCount, { integer: true, max: 10_000_000 }),
            volunteer_count: parseSocialNumber(form.volunteerCount, { integer: true, max: 1_000_000 }),
            lang,
          }),
        }
      );
      if (res.ok && res.data?.description) {
        setForm((prev) => ({ ...prev, description: res.data.description }));
        toast.success(
          res.data.cached
            ? lang === 'ne'
              ? 'पहिले तयार सुझाव पुनः प्रयोग गरियो (० अतिरिक्त टोकन)।'
              : 'Reused cached suggestion (zero extra tokens).'
            : res.data.source === 'ai'
            ? lang === 'ne'
              ? 'AI विवरण सुझाव भरियो — कृपया जाँच र सम्पादन गर्नुहोस्।'
              : 'AI draft applied — please review before saving.'
            : lang === 'ne'
            ? 'निःशुल्क टेम्प्लेट विवरण भरियो।'
            : 'Template draft applied.'
        );
      } else {
        handleApplyFreeTemplate();
      }
    } catch {
      handleApplyFreeTemplate();
    } finally {
      setDraftingAi(false);
    }
  };

  const handlePosterCached = useCallback(async (id: string, posterDataUrl: string, posterHash: string) => {
    try {
      const res = await apiFetch<{ ok: boolean; poster_cache_url: string; poster_cache_hash: string }>(
        `/api/coop-dashboard/social-contributions/${id}/poster-cache`,
        {
          method: 'POST',
          body: JSON.stringify({ posterDataUrl, posterHash }),
        }
      );
      if (res.ok && res.data?.poster_cache_url) {
        setItems((prev) =>
          prev.map((entry) =>
            entry.id === id
              ? {
                  ...entry,
                  poster_cache_url: res.data.poster_cache_url,
                  poster_cache_hash: res.data.poster_cache_hash,
                }
              : entry
          )
        );
      }
    } catch {
      // Non-blocking cache persistence
    }
  }, []);

  const submitForm = async (targetStatus: 'published' | 'draft') => {
    if (targetStatus === 'published' && !form.selfDeclaredConfirmed) {
      toast.error(
        lang === 'ne'
          ? 'प्रकाशन गर्नुअघि स्व-घोषणा र गोपनीयता सहमति चेकबक्समा चिन्ह लगाउनुहोस्।'
          : 'Please confirm the self-declaration checkbox before publishing.'
      );
      return;
    }
    setSaving(true);
    try {
      const payload = {
        title: form.title,
        category: form.category,
        activity_date: form.activityDate,
        province: form.province,
        district: form.district,
        municipality: form.municipality,
        ward_number: form.wardNumber || null,
        venue: form.venue || null,
        event_time: form.eventTime || null,
        description: form.description,
        beneficiaries_count: parseSocialNumber(form.beneficiariesCount, { integer: true, max: 10_000_000 }),
        estimated_amount_npr: parseSocialNumber(form.estimatedAmountNpr, { max: 10_000_000_000 }),
        volunteer_count: parseSocialNumber(form.volunteerCount, { integer: true, max: 1_000_000 }),
        reference_url: form.referenceUrl || null,
        photos: form.photos,
        photosBase64: form.photosBase64,
        poster_banner_url: form.posterBannerUrl || null,
        posterBannerBase64: form.posterBannerBase64 || undefined,
        status: targetStatus,
        self_declared_confirmed: form.selfDeclaredConfirmed,
      };

      const res = editingId
        ? await apiFetch<{ ok: boolean; item: SocialContributionRecord }>(
            `/api/coop-dashboard/social-contributions/${editingId}`,
            { method: 'PATCH', body: JSON.stringify(payload) }
          )
        : await apiFetch<{ ok: boolean; item: SocialContributionRecord }>(
            '/api/coop-dashboard/social-contributions',
            { method: 'POST', body: JSON.stringify(payload) }
          );

      if (!res.ok) {
        toast.error(res.error || (lang === 'ne' ? 'सुरक्षित गर्न सकिएन।' : 'Could not save entry.'));
        return;
      }

      toast.success(
        targetStatus === 'draft'
          ? lang === 'ne'
            ? 'ड्राफ्ट सुरक्षित गरियो।'
            : 'Saved as draft.'
          : lang === 'ne'
          ? 'स्व-घोषित सामाजिक योगदान प्रकाशित गरियो।'
          : 'Self-announced contribution published.'
      );
      setFormOpen(false);
      setEditingId(null);
      setForm(buildEmptyForm());
      await loadItems();
      if (targetStatus === 'published' && res.data?.item) {
        setPosterItem(toPublicItem(res.data.item));
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (itemId: string) => {
    setDeletingId(itemId);
    try {
      const res = await apiFetch(`/api/coop-dashboard/social-contributions/${itemId}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        toast.error(res.error || (lang === 'ne' ? 'हटाउन सकिएन।' : 'Failed to delete.'));
        return;
      }
      toast.success(lang === 'ne' ? 'अभिलेख हटाइयो।' : 'Contribution removed.');
      await loadItems();
    } finally {
      setDeletingId(null);
    }
  };

  const exportCsv = () => {
    const headers = [
      'Date',
      'Time',
      'Title',
      'Category',
      'Province',
      'District',
      'Municipality',
      'Ward',
      'Venue',
      'Beneficiaries',
      'Estimated Amount NPR',
      'Volunteers',
      'Status',
      'Self Declared',
      'Description',
    ];
    const rows = items.map((i) => [
      i.activity_date,
      i.event_time || '',
      i.title,
      resolveDisplaySocialCategory(i.category, i.title).en,
      i.province,
      i.district,
      i.municipality,
      i.ward_number || '',
      i.venue || '',
      i.beneficiaries_count ?? '',
      i.estimated_amount_npr ?? '',
      i.volunteer_count ?? '',
      i.status,
      'Yes (Self-Reported)',
      i.description,
    ]);
    const csv = '\uFEFF' + [headers, ...rows].map((r) => r.map(csvEscape).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `social-contributions-${todayIso()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-white rounded-xl border border-[#E5E7EB] p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <HeartHandshake className="w-5 h-5 text-[#0F6B46]" />
              <h2 className="text-lg sm:text-xl font-bold text-[#18181B]">
                {lang === 'ne' ? 'सामाजिक योगदान अभिलेख' : 'Social Contribution Registry'}
              </h2>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#ECFDF5] text-[#0F6B46] border border-[#A7F3D0]">
                {lang === 'ne' ? 'स्व-घोषित (Self-Reported)' : 'Self-Reported'}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-[#4B5563] max-w-2xl">
              {lang === 'ne'
                ? 'रक्तदान, स्वास्थ्य शिविर, छात्रवृत्ति, विपद् राहत, सरसफाइ वा तालिम जस्ता सामुदायिक कार्यहरूको एकीकृत अभिलेख राख्नुहोस्। प्रकाशित विवरण सिधै तपाईंको पसल पेज र सार्वजनिक सामाजिक योगदान पोर्टलमा देखिन्छ।'
                : 'Keep a unified record of community contributions such as blood donation, health camps, scholarships, relief, cleanliness, or training. Published entries appear on your store page and public Social Impact registry.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0 print:hidden">
            {onNavigate && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onNavigate('/social-impact')}
              >
                <ExternalLink className="w-3.5 h-3.5" />
                {lang === 'ne' ? 'सार्वजनिक पोर्टल' : 'Public Portal'}
              </Button>
            )}
            <Button type="button" size="sm" onClick={openNewForm}>
              <Plus className="w-4 h-4" />
              {lang === 'ne' ? 'नयाँ योगदान थप्नुहोस्' : 'Add Contribution'}
            </Button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-5 pt-4 border-t border-[#F3F4F6]">
          <div className="rounded-lg bg-[#F8FAF9] border border-[#E5E7EB] p-3">
            <p className="text-[11px] font-medium text-[#4B5563]">
              {lang === 'ne' ? 'प्रकाशित कार्यक्रम' : 'Published Activities'}
            </p>
            <p className="text-xl font-bold text-[#0C2E22] mt-0.5 tabular-nums">
              {lang === 'ne' ? toNepaliDigits(summary.total_activities) : summary.total_activities}
            </p>
          </div>
          <div className="rounded-lg bg-[#F8FAF9] border border-[#E5E7EB] p-3">
            <p className="text-[11px] font-medium text-[#4B5563]">
              {lang === 'ne' ? 'अनुमानित लाभान्वित' : 'Beneficiaries Reached'}
            </p>
            <p className="text-xl font-bold text-[#0C2E22] mt-0.5 tabular-nums">
              {lang === 'ne' ? toNepaliDigits(summary.total_beneficiaries) : summary.total_beneficiaries}
            </p>
          </div>
          <div className="rounded-lg bg-[#F8FAF9] border border-[#E5E7EB] p-3">
            <p className="text-[11px] font-medium text-[#4B5563]">
              {lang === 'ne' ? 'स्व-घोषित अनुमानित रकम' : 'Self-Reported Amount'}
            </p>
            <p className="text-xl font-bold text-[#0F6B46] mt-0.5 tabular-nums truncate">
              {formatNpr(summary.total_estimated_amount_npr, lang)}
            </p>
          </div>
          <div className="rounded-lg bg-[#F8FAF9] border border-[#E5E7EB] p-3">
            <p className="text-[11px] font-medium text-[#4B5563]">
              {lang === 'ne' ? 'स्वयंसेवक सहभागिता' : 'Volunteers'}
            </p>
            <p className="text-xl font-bold text-[#0C2E22] mt-0.5 tabular-nums">
              {lang === 'ne' ? toNepaliDigits(summary.total_volunteers) : summary.total_volunteers}
            </p>
          </div>
        </div>

        {/* Export actions */}
        {items.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 mt-4 pt-3 border-t border-[#F3F4F6] print:hidden">
            <p className="text-xs text-[#4B5563]">
              {lang === 'ne'
                ? 'वार्षिक साधारण सभा (AGM) प्रतिवेदनका लागि निर्यात गर्नुहोस्:'
                : 'Export summary for your AGM or annual report:'}
            </p>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={exportCsv}>
                <Download className="w-3.5 h-3.5" />
                {lang === 'ne' ? 'CSV डाउनलोड' : 'Export CSV'}
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => window.print()}>
                <Printer className="w-3.5 h-3.5" />
                {lang === 'ne' ? 'प्रिन्ट / PDF' : 'Print / PDF'}
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Add / Edit Form */}
      {formOpen && (
        <div className="bg-white rounded-xl border-2 border-[#0F6B46]/30 p-5 sm:p-6 space-y-4 print:hidden">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#F3F4F6]">
            <h3 className="text-base font-bold text-[#18181B]">
              {editingId
                ? lang === 'ne'
                  ? 'सामाजिक योगदान सच्याउनुहोस्'
                  : 'Edit Social Contribution'
                : lang === 'ne'
                ? 'नयाँ स्व-घोषित सामाजिक योगदान थप्नुहोस्'
                : 'Add New Self-Announced Contribution'}
            </h3>
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                setEditingId(null);
              }}
              className="p-1.5 rounded-lg text-[#4B5563] hover:bg-[#F3F4F6] cursor-pointer"
              aria-label="Close form"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="rounded-lg bg-[#FFFBEB] border border-[#FDE68A] px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-[#92400E]">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              {lang === 'ne'
                ? 'गोपनीयता सूचना: राहत वा छात्रवृत्ति पाएका व्यक्तिगत लाभग्राहीको नागरिकता, बैंक खाता, निजी फोन वा अनुमतिबिनाको तस्बिर सार्वजनिक नगर्नुहोस्।'
                : 'Privacy notice: Do not publish personal IDs, bank details, private phone numbers, or photos of beneficiaries without consent.'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-[#18181B] mb-1">
                {lang === 'ne' ? 'कार्यक्रम / योगदानको शीर्षक *' : 'Activity Title *'}
              </label>
              <NepaliInput
                required
                defaultAutoNepali={lang === 'ne'}
                showHelper={false}
                value={form.title}
                onValueChange={(val) => setForm((prev) => ({ ...prev, title: val }))}
                placeholder={lang === 'ne' ? 'जस्तै: निःशुल्क रक्तदान तथा स्वास्थ्य परीक्षण शिविर' : 'e.g. Free Blood Donation & Health Camp'}
                className="bg-white h-10"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-[#18181B] mb-1">
                {lang === 'ne' ? 'श्रेणी *' : 'Category *'}
              </label>
              <Select
                value={form.category}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, category: e.target.value as SocialContributionCategory }))
                }
                className="bg-white h-10"
              >
                {SOCIAL_CONTRIBUTION_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {lang === 'ne' ? c.ne : c.en}
                  </option>
                ))}
                {form.category === 'health_blood' && (
                  <option value="health_blood">{getSocialCategoryDef('health_blood')[lang]}</option>
                )}
              </Select>
            </div>

            <div>
              <label className="block text-sm font-medium text-[#18181B] mb-1">
                {lang === 'ne' ? 'कार्यक्रम मिति *' : 'Activity Date *'}
              </label>
              <Input
                type="date"
                value={form.activityDate}
                onChange={(e) => setForm((prev) => ({ ...prev, activityDate: e.target.value }))}
                className="bg-white h-10"
              />
              {form.activityDate && (
                <p className="text-[11px] text-[#155D43] font-medium mt-1">
                  {lang === 'ne' ? `वि.सं.: ${formatDateBS(form.activityDate, 'ne')}` : `BS: ${formatDateBS(form.activityDate, 'en')}`}
                </p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-[#18181B] mb-1">
                {lang === 'ne' ? 'कार्यक्रम समय (ऐच्छिक)' : 'Event Time (Optional)'}
              </label>
              <NepaliInput
                defaultAutoNepali={lang === 'ne'}
                showHelper={false}
                value={form.eventTime}
                onValueChange={(val) => setForm((prev) => ({ ...prev, eventTime: val }))}
                placeholder={lang === 'ne' ? 'उदा: बिहान ७:०० बजे देखि ११:०० बजेसम्म' : 'e.g. 7:00 AM - 11:00 AM'}
                className="bg-white h-10"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-[#18181B] mb-1">
                {lang === 'ne' ? 'प्रदेश *' : 'Province *'}
              </label>
              <Select
                value={form.province}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    province: e.target.value,
                    district: '',
                    municipality: '',
                  }))
                }
                className="bg-white h-10"
              >
                <option value="">{lang === 'ne' ? 'प्रदेश छान्नुहोस्' : 'Select Province'}</option>
                {Object.entries(NEPAL_PROVINCES).map(([k, p]) => (
                  <option key={k} value={k}>
                    {lang === 'ne' ? p.ne : p.en}
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <label className="block text-sm font-medium text-[#18181B] mb-1">
                {lang === 'ne' ? 'जिल्ला *' : 'District *'}
              </label>
              <Select
                disabled={!form.province}
                value={form.district}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    district: e.target.value,
                    municipality: '',
                  }))
                }
                className="bg-white h-10 disabled:opacity-60"
              >
                <option value="">{lang === 'ne' ? 'जिल्ला छान्नुहोस्' : 'Select District'}</option>
                {districts.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <label className="block text-sm font-medium text-[#18181B] mb-1">
                {lang === 'ne' ? 'पालिका *' : 'Municipality *'}
              </label>
              {munList.length > 0 ? (
                <Select
                  value={form.municipality}
                  onChange={(e) => setForm((prev) => ({ ...prev, municipality: e.target.value }))}
                  className="bg-white h-10"
                >
                  <option value="">{lang === 'ne' ? 'पालिका छान्नुहोस्' : 'Select Municipality'}</option>
                  {munList.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                  {form.municipality && !munList.includes(form.municipality) && (
                    <option value={form.municipality}>{form.municipality}</option>
                  )}
                </Select>
              ) : (
                <NepaliInput
                  defaultAutoNepali={lang === 'ne'}
                  showHelper={false}
                  value={form.municipality}
                  onValueChange={(val) => setForm((prev) => ({ ...prev, municipality: val }))}
                  placeholder={lang === 'ne' ? 'पालिकाको नाम' : 'Municipality name'}
                  className="bg-white h-10"
                />
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-[#18181B] mb-1">
                {lang === 'ne' ? 'वडा नं. (ऐच्छिक)' : 'Ward No. (Optional)'}
              </label>
              <Input
                value={form.wardNumber}
                onChange={(e) => setForm((prev) => ({ ...prev, wardNumber: e.target.value }))}
                placeholder={lang === 'ne' ? 'उदा: ४' : 'e.g. 4'}
                className="bg-white h-10 tabular-nums"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-2">
              <label className="block text-sm font-medium text-[#18181B] mb-1">
                {lang === 'ne' ? 'कार्यक्रम स्थान / ठाउँ (ऐच्छिक)' : 'Venue / Exact Place (Optional)'}
              </label>
              <NepaliInput
                defaultAutoNepali={lang === 'ne'}
                showHelper={false}
                value={form.venue}
                onValueChange={(val) => setForm((prev) => ({ ...prev, venue: val }))}
                placeholder={lang === 'ne' ? 'उदा: ट्राफिक चोक / संस्थाको कार्यालय प्राङ्गण' : 'e.g. Traffic Chowk / Cooperative Office Premises'}
                className="bg-white h-10"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-[#18181B] mb-1">
                {lang === 'ne' ? 'लाभान्वित संख्या (ऐच्छिक)' : 'Beneficiaries (Optional)'}
              </label>
              <Input
                type="text"
                inputMode="numeric"
                value={form.beneficiariesCount}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    beneficiariesCount: sanitizeSocialNumberInput(e.target.value, false),
                  }))
                }
                placeholder={lang === 'ne' ? 'उदा: १२०' : 'e.g. 120'}
                className="bg-white h-10 tabular-nums"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-[#18181B] mb-1">
                {lang === 'ne' ? 'अनुमानित योगदान रू. (ऐच्छिक)' : 'Estimated Cost NPR (Optional)'}
              </label>
              <Input
                type="text"
                inputMode="decimal"
                value={form.estimatedAmountNpr}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    estimatedAmountNpr: sanitizeSocialNumberInput(e.target.value, true),
                  }))
                }
                placeholder={lang === 'ne' ? 'उदा: ५०,०००' : 'e.g. 50000'}
                className="bg-white h-10 tabular-nums"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-[#18181B] mb-1">
                {lang === 'ne' ? 'स्वयंसेवक संख्या (ऐच्छिक)' : 'Volunteers (Optional)'}
              </label>
              <Input
                type="text"
                inputMode="numeric"
                value={form.volunteerCount}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    volunteerCount: sanitizeSocialNumberInput(e.target.value, false),
                  }))
                }
                placeholder={lang === 'ne' ? 'उदा: २५' : 'e.g. 25'}
                className="bg-white h-10 tabular-nums"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-[#18181B] mb-1">
                {lang === 'ne' ? 'सन्दर्भ लिङ्क (ऐच्छिक)' : 'Reference Link (Optional)'}
              </label>
              <Input
                type="url"
                value={form.referenceUrl}
                onChange={(e) => setForm((prev) => ({ ...prev, referenceUrl: e.target.value }))}
                placeholder="https://..."
                className="bg-white h-10"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="block text-sm font-medium text-[#18181B]">
                  {lang === 'ne' ? 'योगदानको संक्षिप्त विवरण *' : 'Brief Description *'}
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleApplyFreeTemplate}
                    className="h-7 px-2.5 rounded-lg border border-[#DCE5DF] bg-[#F4F8F2] text-[11px] font-semibold text-[#155D43] hover:bg-[#E7F1E3] cursor-pointer"
                  >
                    {lang === 'ne' ? 'निःशुल्क टेम्प्लेट' : 'Free Template'}
                  </button>
                  <button
                    type="button"
                    disabled={draftingAi}
                    onClick={handleAiDraftDescription}
                    className="h-7 px-2.5 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] text-[11px] font-semibold text-[#0F6B46] hover:bg-[#D1FAE5] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    {draftingAi ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                    <span>{lang === 'ne' ? 'AI विवरण सुझाव' : 'AI Draft Helper'}</span>
                  </button>
                </div>
              </div>
              <NepaliTextarea
                rows={3}
                defaultAutoNepali={lang === 'ne'}
                showHelper={false}
                value={form.description}
                onValueChange={(val) => setForm((prev) => ({ ...prev, description: val }))}
                placeholder={
                  lang === 'ne'
                    ? 'कार्यक्रमको नाम लेखेपछि माथिको “निःशुल्क टेम्प्लेट” वा “AI विवरण सुझाव” थिच्न सक्नुहुन्छ, वा आफैं छोटकरीमा लेख्नुहोस्...'
                    : 'Type the program title and click “Free Template” or “AI Draft Helper”, or write briefly...'
                }
                className="bg-white"
              />
            </div>

            {/* Dedicated Program Poster Banner Upload */}
            <div className="sm:col-span-2 lg:col-span-3 space-y-2 rounded-xl border border-[#DCE5DF] bg-[#F4F8F2]/60 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <label className="block text-sm font-medium text-[#18181B]">
                    {lang === 'ne' ? 'कार्यक्रमको पोस्टर ब्यानर (ऐच्छिक)' : 'Program Poster Banner (Optional)'}
                  </label>
                  <p className="text-[11px] text-[#4B5563]">
                    {lang === 'ne'
                      ? 'यो ब्यानर फेसबुक पोस्टरको मुख्य भागमा देखिन्छ। नराखेमा श्रेणीअनुसार आकर्षक डाइनामिक ब्यानर स्वतः बन्छ।'
                      : 'Shown prominently on the shareable Facebook poster. If omitted, a crisp category banner is generated automatically.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => bannerInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#155D43]/30 bg-white text-xs font-semibold text-[#155D43] hover:bg-[#ECFDF5] cursor-pointer"
                >
                  <ImagePlus className="w-4 h-4" />
                  {form.posterBannerBase64 || form.posterBannerUrl
                    ? lang === 'ne'
                      ? 'ब्यानर बदल्नुहोस्'
                      : 'Change Banner'
                    : lang === 'ne'
                    ? 'ब्यानर अपलोड गर्नुहोस्'
                    : 'Upload Banner'}
                </button>
              </div>
              <input
                ref={bannerInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleBannerFile(e.target.files)}
              />
              {(form.posterBannerBase64 || form.posterBannerUrl) && (
                <div className="relative inline-block rounded-lg overflow-hidden border border-[#155D43]/30 max-w-sm">
                  <img
                    src={form.posterBannerBase64 || form.posterBannerUrl}
                    alt="Poster banner preview"
                    className="h-28 w-auto object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, posterBannerBase64: '', posterBannerUrl: '' }))}
                    className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/70 text-white flex items-center justify-center cursor-pointer"
                    aria-label="Remove banner"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            {/* Photos */}
            <div className="sm:col-span-2 lg:col-span-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-sm font-medium text-[#18181B]">
                  {lang === 'ne' ? 'तस्बिरहरू (ऐच्छिक, बढीमा ३ वटा)' : 'Photos (Optional, max 3)'}
                </label>
                {form.photos.length + form.photosBase64.length < 3 && (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F6B46] hover:underline cursor-pointer"
                  >
                    <ImagePlus className="w-4 h-4" />
                    {lang === 'ne' ? 'तस्बिर छान्नुहोस्' : 'Add Photo'}
                  </button>
                )}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => handlePhotoFiles(e.target.files)}
              />
              {(form.photos.length > 0 || form.photosBase64.length > 0) && (
                <div className="flex flex-wrap gap-2.5">
                  {form.photos.map((url, idx) => (
                    <div key={url} className="relative w-20 h-20 rounded-lg overflow-hidden border border-[#E5E7EB]">
                      <img src={url} alt="" className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            photos: prev.photos.filter((_, i) => i !== idx),
                          }))
                        }
                        className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/70 text-white flex items-center justify-center cursor-pointer"
                        aria-label="Remove photo"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                  {form.photosBase64.map((url, idx) => (
                    <div key={idx} className="relative w-20 h-20 rounded-lg overflow-hidden border border-[#0F6B46]/40">
                      <img src={url} alt="" className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            photosBase64: prev.photosBase64.filter((_, i) => i !== idx),
                          }))
                        }
                        className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/70 text-white flex items-center justify-center cursor-pointer"
                        aria-label="Remove photo"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Self-declaration checkbox */}
          <label className="flex items-start gap-2.5 rounded-lg bg-[#F4F7F5] border border-[#D1E7DC] p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={form.selfDeclaredConfirmed}
              onChange={(e) => setForm((prev) => ({ ...prev, selfDeclaredConfirmed: e.target.checked }))}
              className="mt-1 h-4 w-4 accent-[#0F6B46]"
            />
            <span className="text-xs sm:text-sm text-[#18181B]">
              {lang === 'ne'
                ? 'स्व-घोषणा: म/हामीले प्रस्तुत गरेको यो सामाजिक योगदानको विवरण सत्य र तथ्यपरक छ, र यसमा व्यक्तिगत गोपनीयता उल्लंघन गरिएको छैन। यो प्लेटफर्ममा “स्व-घोषित” रूपमा सार्वजनिक हुनेमा सहमत छौं।'
                : 'Self-declaration: We confirm this social contribution record is accurate and respects personal privacy, and agree to publish it as “Self-Reported”.'}
            </span>
          </label>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#F3F4F6]">
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={() => {
                setFormOpen(false);
                setEditingId(null);
              }}
            >
              {lang === 'ne' ? 'रद्द गर्नुहोस्' : 'Cancel'}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={() => submitForm('draft')}
            >
              {lang === 'ne' ? 'ड्राफ्ट राख्नुहोस्' : 'Save Draft'}
            </Button>
            <Button type="button" disabled={saving} onClick={() => submitForm('published')}>
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              {lang === 'ne' ? 'स्व-घोषित प्रकाशन गर्नुहोस्' : 'Publish Self-Reported'}
            </Button>
          </div>
        </div>
      )}

      {/* List */}
      {loading ? (
        <div className="bg-white rounded-xl border border-[#E5E7EB] p-10 flex items-center justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#0F6B46]" />
        </div>
      ) : items.length === 0 ? (
        <div className="bg-white rounded-xl border border-dashed border-[#D1D5DB] p-10 text-center space-y-3">
          <HeartHandshake className="w-9 h-9 text-[#9CA3AF] mx-auto" />
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-[#18181B]">
              {lang === 'ne' ? 'अहिलेसम्म सामाजिक योगदान दर्ता गरिएको छैन' : 'No social contributions recorded yet'}
            </h3>
            <p className="text-sm text-[#4B5563] max-w-md mx-auto">
              {lang === 'ne'
                ? 'आफ्नो संस्थाले समुदायमा गरेको पहिलो रक्तदान, स्वास्थ्य शिविर, छात्रवृत्ति वा राहत कार्यको अभिलेख यहाँबाट सुरु गर्नुहोस्।'
                : 'Start recording your organization’s first blood donation, health camp, scholarship, or community relief event.'}
            </p>
          </div>
          <Button type="button" onClick={openNewForm}>
            <Plus className="w-4 h-4" />
            {lang === 'ne' ? 'पहिलो योगदान थप्नुहोस्' : 'Add First Contribution'}
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const cat = resolveDisplaySocialCategory(item.category, item.title);
            const thumbUrl = item.poster_banner_url || item.photos?.[0] || '';
            return (
              <div
                key={item.id}
                className="bg-white rounded-xl border border-[#E5E7EB] p-4 sm:p-5 flex flex-col sm:flex-row gap-4"
              >
                {thumbUrl && (
                  <div className="w-full sm:w-28 h-40 sm:h-24 rounded-lg overflow-hidden border border-[#E5E7EB] shrink-0 bg-[#F3F4F6]">
                    <img src={thumbUrl} alt={item.title} className="w-full h-full object-cover" />
                  </div>
                )}
                <div className="flex-1 min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="text-[11px] font-semibold px-2 py-0.5 rounded-full border"
                      style={{ color: cat.color, backgroundColor: cat.bg, borderColor: cat.border }}
                    >
                      {lang === 'ne' ? cat.shortNe : cat.shortEn}
                    </span>
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#F3F4F6] text-[#374151]">
                      {lang === 'ne' ? 'स्व-घोषित' : 'Self-Reported'}
                    </span>
                    {item.status === 'draft' && (
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#92400E]">
                        {lang === 'ne' ? 'ड्राफ्ट' : 'Draft'}
                      </span>
                    )}
                    {item.status === 'hidden_by_admin' && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#FEE2E2] text-[#991B1B]">
                        <AlertTriangle className="w-3 h-3" />
                        {lang === 'ne' ? 'एडमिनद्वारा लुकाइएको' : 'Hidden by Admin'}
                      </span>
                    )}
                  </div>

                  <div className="flex items-start justify-between gap-2">
                    <h4 className="text-base font-bold text-[#18181B] leading-snug">{item.title}</h4>
                    <div className="flex items-center gap-1 shrink-0 print:hidden">
                      {item.status === 'published' && (
                        <button
                          type="button"
                          onClick={() => setPosterItem(toPublicItem(item))}
                          className="h-8 px-2.5 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] text-xs font-semibold text-[#0F6B46] hover:bg-[#D1FAE5] inline-flex items-center gap-1 cursor-pointer"
                          title={lang === 'ne' ? 'फेसबुक पोस्टर / सेयर' : 'Facebook Poster & Share'}
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">{lang === 'ne' ? 'पोस्टर / सेयर' : 'Poster'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditForm(item)}
                        className="h-8 px-2.5 rounded-lg border border-[#E5E7EB] text-xs font-medium text-[#1F2937] hover:bg-[#F3F4F6] inline-flex items-center gap-1 cursor-pointer"
                        title={lang === 'ne' ? 'सच्याउनुहोस्' : 'Edit'}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">{lang === 'ne' ? 'सच्याउनुहोस्' : 'Edit'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={deletingId === item.id}
                        onClick={() => handleDelete(item.id)}
                        className="h-8 w-8 rounded-lg border border-[#E5E7EB] text-[#6B7280] hover:text-[#DC2626] hover:border-[#FECACA] hover:bg-[#FEF2F2] inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
                        title={lang === 'ne' ? 'हटाउनुहोस्' : 'Delete'}
                        aria-label="Delete contribution"
                      >
                        {deletingId === item.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  <p className="text-sm text-[#374151] line-clamp-2">{item.description}</p>

                  {item.status === 'hidden_by_admin' && item.hidden_reason && (
                    <p className="text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-md px-2.5 py-1.5">
                      {lang === 'ne' ? `कारण: ${item.hidden_reason}` : `Reason: ${item.hidden_reason}`}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#4B5563] pt-0.5">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5" />
                      {formatDateBS(item.activity_date, lang)}
                    </span>
                    {item.event_time && (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        {item.event_time}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5" />
                      {item.venue ? `${item.venue}, ` : ''}
                      {item.municipality}
                      {item.ward_number ? `-${lang === 'ne' ? toNepaliDigits(item.ward_number) : item.ward_number}` : ''},{' '}
                      {item.district}
                    </span>
                    {item.beneficiaries_count != null && item.beneficiaries_count > 0 && (
                      <span className="inline-flex items-center gap-1 font-medium text-[#18181B]">
                        <Users className="w-3.5 h-3.5 text-[#0F6B46]" />
                        {lang === 'ne'
                          ? `${toNepaliDigits(item.beneficiaries_count)} लाभान्वित`
                          : `${item.beneficiaries_count} beneficiaries`}
                      </span>
                    )}
                    {item.estimated_amount_npr != null && item.estimated_amount_npr > 0 && (
                      <span className="font-semibold text-[#0F6B46]">
                        {formatNpr(item.estimated_amount_npr, lang)}
                      </span>
                    )}
                    {coopSlug && item.status === 'published' && onNavigate && (
                      <button
                        type="button"
                        onClick={() => onNavigate(`/store/${coopSlug}`)}
                        className="text-[#1D4E89] hover:underline font-medium cursor-pointer"
                      >
                        {lang === 'ne' ? 'पसल पेजमा हेर्नुहोस्' : 'View on store'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {posterItem && (
        <SocialImpactPosterModal
          open={Boolean(posterItem)}
          onClose={() => setPosterItem(null)}
          lang={lang}
          item={posterItem}
          mode="organizer"
          onPosterCached={handlePosterCached}
        />
      )}
    </div>
  );
}
