import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  LogIn,
  Package,
  Pencil,
  Plus,
  Sparkles,
  Store,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../lib/utils';
import { formatNPR, toNepaliDigits } from '../lib/bs-date';
import { SafeImage } from '../components/SafeImage';
import { ProductImageUploadField } from '../components/coop/ProductImageUploadField';
import { Button } from '../components/ui/button';
import { Input, Textarea } from '../components/ui/input';
import { toast } from 'sonner';

interface Membership {
  cooperativeId: string;
  cooperativeSlug: string;
  cooperativeNameNe: string;
  cooperativeNameEn: string;
  district: string | null;
  logoUrl: string | null;
  memberId: string;
  memberNameNe: string;
  memberNameEn: string;
  status: 'pending' | 'active' | 'rejected' | 'none';
  storeUrl: string;
}

interface MemberProduct {
  id: string;
  cooperative_id: string;
  slug: string;
  name_ne: string;
  name_en: string;
  description_ne: string;
  price_npr: number;
  discount_price_npr: number | null;
  unit_label_ne: string;
  stock_quantity: number;
  global_category_id: string | null;
  status: string;
  submission_status: 'pending_approval' | 'approved' | 'rejected';
  rejection_reason: string | null;
  image_url: string | null;
  category_name_ne: string | null;
}

interface CategoryOpt {
  id: string;
  name_ne: string;
  name_en: string;
}

export function MemberPortalPage() {
  const { lang, user, navigate } = useApp();
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [selectedCoopId, setSelectedCoopId] = useState('');
  const [products, setProducts] = useState<MemberProduct[]>([]);
  const [categories, setCategories] = useState<CategoryOpt[]>([]);
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [aiDrafting, setAiDrafting] = useState(false);

  const [form, setForm] = useState({
    nameNe: '',
    priceNpr: '',
    discountPriceNpr: '',
    unitLabelNe: 'के.जी.',
    stockQuantity: '10',
    globalCategoryId: '',
    descriptionNe: '',
    imageBase64: '',
    existingImageUrl: '',
  });

  const loadAll = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const [meRes, catRes] = await Promise.all([
      apiFetch<{ memberships: Membership[] }>('/api/member-portal/me'),
      apiFetch<{ categories: CategoryOpt[] }>('/api/member-portal/categories'),
    ]);
    const list = meRes.ok ? meRes.data.memberships || [] : [];
    setMemberships(list);
    if (catRes.ok) setCategories(catRes.data.categories || []);
    const active = list.filter((m) => m.status === 'active');
    const chosen = selectedCoopId && active.some((a) => a.cooperativeId === selectedCoopId)
      ? selectedCoopId
      : active[0]?.cooperativeId || '';
    setSelectedCoopId(chosen);
    if (chosen) {
      const pRes = await apiFetch<{ products: MemberProduct[] }>(
        `/api/member-portal/products?cooperativeId=${encodeURIComponent(chosen)}`
      );
      if (pRes.ok) setProducts(pRes.data.products || []);
    } else {
      setProducts([]);
    }
    setLoading(false);
  }, [user, selectedCoopId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const activeCoop = memberships.find((m) => m.cooperativeId === selectedCoopId && m.status === 'active');

  const resetForm = () => {
    setEditingId(null);
    setForm({
      nameNe: '',
      priceNpr: '',
      discountPriceNpr: '',
      unitLabelNe: 'के.जी.',
      stockQuantity: '10',
      globalCategoryId: '',
      descriptionNe: '',
      imageBase64: '',
      existingImageUrl: '',
    });
  };

  const openEdit = (p: MemberProduct) => {
    setEditingId(p.id);
    setForm({
      nameNe: p.name_ne,
      priceNpr: String(p.price_npr),
      discountPriceNpr: p.discount_price_npr ? String(p.discount_price_npr) : '',
      unitLabelNe: p.unit_label_ne || 'के.जी.',
      stockQuantity: String(p.stock_quantity),
      globalCategoryId: p.global_category_id || '',
      descriptionNe: p.description_ne || '',
      imageBase64: '',
      existingImageUrl: p.image_url || '',
    });
    setFormOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCoopId) return;
    if (!form.nameNe.trim() || !form.priceNpr) {
      toast.error(lang === 'ne' ? 'नाम र मूल्य आवश्यक छन्।' : 'Product name and price are required.');
      return;
    }
    setSaving(true);
    const payload = {
      cooperativeId: selectedCoopId,
      nameNe: form.nameNe.trim(),
      nameEn: form.nameNe.trim(),
      priceNpr: Number(form.priceNpr),
      discountPriceNpr: form.discountPriceNpr ? Number(form.discountPriceNpr) : null,
      unitLabelNe: form.unitLabelNe.trim() || 'के.जी.',
      stockQuantity: Number(form.stockQuantity || 0),
      globalCategoryId: form.globalCategoryId || null,
      descriptionNe: form.descriptionNe.trim(),
      imageBase64: form.imageBase64 || undefined,
    };

    const res = editingId
      ? await apiFetch<{ ok: boolean }>(`/api/member-portal/products/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        })
      : await apiFetch<{ ok: boolean }>('/api/member-portal/products', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
    setSaving(false);

    if (!res.ok) {
      toast.error(res.error || (lang === 'ne' ? 'सुरक्षित गर्न सकिएन।' : 'Could not save product.'));
      return;
    }
    toast.success(
      editingId
        ? lang === 'ne'
          ? 'उत्पादन अद्यावधिक गरी सहकारीमा पठाइयो।'
          : 'Product updated and submitted.'
        : lang === 'ne'
        ? 'उत्पादन स्वीकृतिका लागि सहकारीमा पठाइयो!'
        : 'Product submitted for cooperative approval!'
    );
    resetForm();
    setFormOpen(false);
    await loadAll();
  };

  const handleDelete = async (p: MemberProduct) => {
    const res = await apiFetch<{ ok: boolean }>(`/api/member-portal/products/${p.id}`, { method: 'DELETE' });
    if (!res.ok) {
      toast.error(res.error || (lang === 'ne' ? 'हटाउन सकिएन।' : 'Could not delete.'));
      return;
    }
    toast.success(lang === 'ne' ? 'उत्पादन हटाइयो।' : 'Product removed.');
    await loadAll();
  };

  if (!user) {
    return (
      <div className="max-w-lg mx-auto px-4 py-16 text-center space-y-4">
        <Package className="w-10 h-10 text-[#0F6B46] mx-auto" />
        <h1 className="font-display text-2xl font-bold text-[#18181B]">
          {lang === 'ne' ? 'सदस्य उत्पादन पोर्टल' : 'Member Producer Portal'}
        </h1>
        <p className="text-sm text-[#4B5563]">
          {lang === 'ne'
            ? 'आफ्नो सहकारीमा उत्पादन अपलोड गर्न कृपया पहिले लगइन गर्नुहोस्।'
            : 'Sign in to upload products under your cooperative.'}
        </p>
        <Button onClick={() => navigate('/login?redirect=/member-portal')}>
          <LogIn className="w-4 h-4 mr-1.5" />
          {lang === 'ne' ? 'लगइन गर्नुहोस्' : 'Sign In'}
        </Button>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-10 space-y-4">
        <div className="h-24 rounded-xl bg-[#F3F4F6] animate-pulse" />
        <div className="h-64 rounded-xl bg-[#F3F4F6] animate-pulse" />
      </div>
    );
  }

  if (memberships.length === 0) {
    return (
      <div className="max-w-xl mx-auto px-4 py-14">
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-6 text-center space-y-4">
          <Store className="w-10 h-10 text-[#0F6B46] mx-auto" />
          <h1 className="font-display text-xl font-bold text-[#18181B]">
            {lang === 'ne' ? 'अहिलेसम्म कुनै सहकारीमा जोडिनुभएको छैन' : 'Not Linked to Any Cooperative Yet'}
          </h1>
          <p className="text-sm text-[#1F2937] leading-relaxed">
            {lang === 'ne'
              ? 'आफ्नो सहकारीबाट पाएको "सदस्य आमन्त्रण लिङ्क" खोलेर जोडिनुहोस्। त्यसपछि मोबाइलबाटै आफ्ना उत्पादनहरू अपलोड गर्न सक्नुहुन्छ।'
              : 'Open the Member Invite Link shared by your cooperative to connect your account and start uploading products.'}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={() => navigate('/cooperatives')}>
              {lang === 'ne' ? 'सहकारीहरू हेर्नुहोस्' : 'Browse Cooperatives'}
            </Button>
            <Button variant="outline" onClick={() => navigate('/account')}>
              {lang === 'ne' ? 'मेरो खाता' : 'My Account'}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Header + Linked Cooperative */}
      <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-bold text-[#18181B]">
            {lang === 'ne' ? 'सदस्य उत्पादन पोर्टल' : 'Member Upload Portal'}
          </h1>
          <p className="text-xs sm:text-sm text-[#4B5563]">
            {lang === 'ne'
              ? 'आफ्ना सामान यहाँ अपलोड गर्नुहोस् — सहकारीले १ क्लिकमा स्वीकृत गरेपछि अनलाइन पसलमा देखिनेछ।'
              : 'Submit your products here — your cooperative approves and publishes them live.'}
          </p>
        </div>
        {activeCoop && (
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => {
                resetForm();
                setFormOpen(true);
              }}
              className="min-h-[42px]"
            >
              <Plus className="w-4 h-4 mr-1.5" />
              {lang === 'ne' ? 'नयाँ उत्पादन थप्नुहोस्' : 'Add Product'}
            </Button>
            <a
              href={activeCoop.storeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] text-xs font-semibold text-[#1D4E89] hover:border-[#1D4E89]"
            >
              <span>{lang === 'ne' ? 'मेरो पसल पृष्ठ' : 'My Mini-shop'}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        )}
      </div>

      {/* Membership Status Badges */}
      <div className="flex flex-wrap gap-2">
        {memberships.map((m) => (
          <button
            key={m.cooperativeId}
            type="button"
            onClick={() => m.status === 'active' && setSelectedCoopId(m.cooperativeId)}
            className={`px-3.5 py-2 rounded-xl border text-left text-xs flex items-center gap-2 transition-colors ${
              selectedCoopId === m.cooperativeId
                ? 'border-[#0F6B46] bg-[#EAF4EE] text-[#0C2E22]'
                : 'border-[#E5E7EB] bg-white text-[#1F2937]'
            }`}
          >
            <Store className="w-4 h-4 shrink-0 text-[#0F6B46]" />
            <span className="font-semibold">
              {lang === 'ne' ? m.cooperativeNameNe : m.cooperativeNameEn}
            </span>
            {m.status === 'pending' && (
              <span className="px-1.5 py-0.5 rounded bg-[#FEF3C7] text-[#92400E] text-[11px] font-semibold">
                {lang === 'ne' ? 'स्वीकृति प्रतीक्षामा' : 'Pending'}
              </span>
            )}
            {m.status === 'rejected' && (
              <span className="px-1.5 py-0.5 rounded bg-[#FEE2E2] text-[#991B1B] text-[11px] font-semibold">
                {lang === 'ne' ? 'अस्वीकृत' : 'Declined'}
              </span>
            )}
          </button>
        ))}
      </div>

      {!activeCoop && (
        <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-xl p-5 flex items-start gap-3 text-sm text-[#92400E]">
          <Clock className="w-5 h-5 shrink-0 mt-0.5" />
          <p>
            {lang === 'ne'
              ? 'तपाईंको सदस्यता अनुरोध सहकारीको स्वीकृति प्रतीक्षामा छ। स्वीकृत भएपछि यहाँबाट सिधै उत्पादन अपलोड गर्न सक्नुहुन्छ।'
              : 'Your membership request is pending approval by the cooperative administrator.'}
          </p>
        </div>
      )}

      {/* Simple Mobile-First Upload Form */}
      {activeCoop && formOpen && (
        <form onSubmit={handleSave} className="bg-white border border-[#C6DCCE] rounded-2xl p-5 space-y-4 shadow-sm">
          <div className="flex items-center justify-between border-b border-[#F3F4F6] pb-3">
            <h2 className="font-display text-lg font-bold text-[#18181B]">
              {editingId
                ? lang === 'ne'
                  ? 'उत्पादन सम्पादन गर्नुहोस्'
                  : 'Edit Product'
                : lang === 'ne'
                ? 'नयाँ उत्पादन अपलोड गर्नुहोस्'
                : 'Upload New Product'}
            </h2>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setFormOpen(false);
                resetForm();
              }}
            >
              {lang === 'ne' ? 'बन्द गर्नुहोस्' : 'Close'}
            </Button>
          </div>

          <ProductImageUploadField
            lang={lang}
            previewUrl={form.imageBase64 || form.existingImageUrl || null}
            isNewSelection={Boolean(form.imageBase64)}
            productName={form.nameNe}
            onImageSelect={(dataUrl) => setForm((prev) => ({ ...prev, imageBase64: dataUrl }))}
            onClearNewImage={() => setForm((prev) => ({ ...prev, imageBase64: '' }))}
          />

          {form.imageBase64 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#0F6B46]/20 bg-[#0F6B46]/[0.05] px-3 py-2">
              <p className="text-xs text-[#1F2937]">
                {lang === 'ne'
                  ? 'फोटोबाट उत्पादनको नाम, एकाइ र विवरण स्वतः भर्न चाहनुहुन्छ?'
                  : 'Want AI to draft product name, unit, and description from this photo?'}
              </p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={aiDrafting}
                onClick={async () => {
                  setAiDrafting(true);
                  try {
                    const r = await apiFetch<{
                      draft: {
                        nameNe: string;
                        unitLabelNe: string;
                        descriptionNe: string;
                        globalCategoryId: string;
                      };
                    }>('/api/member-portal/ai-draft-from-image', {
                      method: 'POST',
                      body: JSON.stringify({
                        imageBase64: form.imageBase64,
                        hint: form.nameNe || undefined,
                        language: lang,
                      }),
                    });
                    if (r.ok && r.data?.draft) {
                      const d = r.data.draft;
                      setForm((prev) => ({
                        ...prev,
                        nameNe: d.nameNe || prev.nameNe,
                        unitLabelNe: d.unitLabelNe || prev.unitLabelNe,
                        descriptionNe: d.descriptionNe || prev.descriptionNe,
                        globalCategoryId: d.globalCategoryId || prev.globalCategoryId,
                      }));
                      toast.success(
                        lang === 'ne'
                          ? 'फोटोबाट ड्राफ्ट भरियो — कृपया मूल्य र मात्रा जाँचेर पठाउनुहोस्।'
                          : 'Draft filled from photo — please confirm price and quantity.'
                      );
                    } else {
                      toast.error(r.error || (lang === 'ne' ? 'AI ड्राफ्ट तयार हुन सकेन।' : 'Could not draft from photo.'));
                    }
                  } finally {
                    setAiDrafting(false);
                  }
                }}
              >
                <Sparkles className="w-3.5 h-3.5 mr-1 text-[#0F6B46]" />
                {aiDrafting
                  ? lang === 'ne'
                    ? 'विश्लेषण हुँदैछ...'
                    : 'Analyzing...'
                  : lang === 'ne'
                  ? 'फोटोबाट विवरण भर्नुहोस्'
                  : 'Draft from Photo'}
              </Button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#18181B] mb-1">
                {lang === 'ne' ? 'उत्पादनको नाम *' : 'Product Name *'}
              </label>
              <Input
                required
                value={form.nameNe}
                onChange={(e) => setForm({ ...form, nameNe: e.target.value })}
                placeholder={lang === 'ne' ? 'जस्तै: शुद्ध पहाडी मह' : 'e.g., Pure Mountain Honey'}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#18181B] mb-1">
                {lang === 'ne' ? 'मूल्य (रु.) *' : 'Price (NPR) *'}
              </label>
              <Input
                required
                type="number"
                min="1"
                step="0.01"
                value={form.priceNpr}
                onChange={(e) => setForm({ ...form, priceNpr: e.target.value })}
                placeholder="500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#18181B] mb-1">
                {lang === 'ne' ? 'एकाइ (Unit)' : 'Unit'}
              </label>
              <Input
                value={form.unitLabelNe}
                onChange={(e) => setForm({ ...form, unitLabelNe: e.target.value })}
                placeholder={lang === 'ne' ? 'के.जी., लिटर, पिस...' : 'kg, liter, pcs...'}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#18181B] mb-1">
                {lang === 'ne' ? 'छुट मूल्य (वैकल्पिक)' : 'Discount Price (Optional)'}
              </label>
              <Input
                type="number"
                min="1"
                step="0.01"
                value={form.discountPriceNpr}
                onChange={(e) => setForm({ ...form, discountPriceNpr: e.target.value })}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#18181B] mb-1">
                {lang === 'ne' ? 'उपलब्ध स्टक' : 'Stock Quantity'}
              </label>
              <Input
                type="number"
                min="0"
                step="1"
                value={form.stockQuantity}
                onChange={(e) => setForm({ ...form, stockQuantity: e.target.value })}
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#18181B] mb-1">
                {lang === 'ne' ? 'वर्ग (Category)' : 'Category'}
              </label>
              <select
                value={form.globalCategoryId}
                onChange={(e) => setForm({ ...form, globalCategoryId: e.target.value })}
                className="w-full h-10 px-3 rounded-lg border border-[#E5E7EB] bg-white text-sm"
              >
                <option value="">{lang === 'ne' ? 'वर्ग छान्नुहोस्...' : 'Select category...'}</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {lang === 'ne' ? c.name_ne : c.name_en}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#18181B] mb-1">
                {lang === 'ne' ? 'उत्पादनको छोटो विवरण' : 'Short Description'}
              </label>
              <Textarea
                rows={3}
                value={form.descriptionNe}
                onChange={(e) => setForm({ ...form, descriptionNe: e.target.value })}
                placeholder={lang === 'ne' ? 'कसरी तयार गरिएको, गुणस्तर वा प्याकिङ बारे लेख्नुहोस्...' : 'Describe origin, quality, or packaging...'}
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-2">
            <Button type="submit" disabled={saving} className="min-h-[44px]">
              {saving
                ? lang === 'ne'
                  ? 'पठाइँदैछ...'
                  : 'Submitting...'
                : lang === 'ne'
                ? 'स्वीकृतिका लागि पठाउनुहोस्'
                : 'Submit for Approval'}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setFormOpen(false);
                resetForm();
              }}
            >
              {lang === 'ne' ? 'रद्द' : 'Cancel'}
            </Button>
          </div>
        </form>
      )}

      {/* Member's Own Product Submissions */}
      {activeCoop && (
        <div className="space-y-3">
          <h2 className="font-display text-lg font-bold text-[#18181B]">
            {lang === 'ne'
              ? `मेरा उत्पादनहरू (${toNepaliDigits(products.length)})`
              : `My Products (${products.length})`}
          </h2>

          {products.length === 0 ? (
            <div className="bg-white border border-dashed border-[#E5E7EB] rounded-2xl p-10 text-center space-y-3">
              <Package className="w-8 h-8 text-[#4B5563] mx-auto opacity-60" />
              <p className="text-sm text-[#4B5563]">
                {lang === 'ne'
                  ? 'अहिलेसम्म कुनै उत्पादन पठाउनुभएको छैन। "नयाँ उत्पादन थप्नुहोस्" थिचेर सुरु गर्नुहोस्।'
                  : 'You have not uploaded any products yet.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {products.map((p) => (
                <div
                  key={p.id}
                  className="bg-white border border-[#E5E7EB] rounded-xl p-4 flex flex-col justify-between gap-3"
                >
                  <div className="flex items-start gap-3">
                    <div className="w-20 h-16 rounded-lg overflow-hidden border border-[#E5E7EB] bg-[#F3F4F6] shrink-0">
                      <SafeImage
                        src={p.image_url}
                        alt={p.name_ne}
                        variant="product"
                        compact
                        lang={lang}
                        className="w-full h-full"
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="font-semibold text-sm text-[#18181B] truncate">{p.name_ne}</p>
                      <p className="text-xs text-[#1F2937]">
                        <span className="font-semibold text-[#0F6B46]">
                          {formatNPR(p.discount_price_npr || p.price_npr, lang)}
                        </span>{' '}
                        / {p.unit_label_ne} ·{' '}
                        {lang === 'ne' ? `स्टक: ${toNepaliDigits(p.stock_quantity)}` : `Stock: ${p.stock_quantity}`}
                      </p>
                      <div>
                        {p.submission_status === 'approved' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#EAF4EE] text-[#0F6B46] text-[11px] font-semibold">
                            <CheckCircle2 className="w-3 h-3" />
                            {lang === 'ne' ? 'पसलमा प्रकाशित' : 'Published Live'}
                          </span>
                        )}
                        {p.submission_status === 'pending_approval' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FEF3C7] text-[#92400E] text-[11px] font-semibold">
                            <Clock className="w-3 h-3" />
                            {lang === 'ne' ? 'सहकारी स्वीकृति प्रतीक्षामा' : 'Pending Approval'}
                          </span>
                        )}
                        {p.submission_status === 'rejected' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FEE2E2] text-[#991B1B] text-[11px] font-semibold">
                            <XCircle className="w-3 h-3" />
                            {lang === 'ne' ? 'सुधार आवश्यक' : 'Needs Edits'}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {p.submission_status === 'rejected' && p.rejection_reason && (
                    <p className="text-xs bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] rounded-lg px-3 py-2">
                      {lang === 'ne' ? 'सहकारीको सुझाव: ' : 'Cooperative note: '}
                      {p.rejection_reason}
                    </p>
                  )}

                  <div className="flex items-center justify-between pt-2 border-t border-[#F3F4F6]">
                    <div className="flex gap-1.5">
                      <Button type="button" size="sm" variant="outline" className="h-8 text-xs" onClick={() => openEdit(p)}>
                        <Pencil className="w-3.5 h-3.5 mr-1" />
                        {p.submission_status === 'rejected'
                          ? lang === 'ne'
                            ? 'सुधार गरी पठाउनुहोस्'
                            : 'Edit & Resubmit'
                          : lang === 'ne'
                          ? 'सम्पादन'
                          : 'Edit'}
                      </Button>
                      {p.status !== 'published' && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-8 text-xs text-[#DC2626]"
                          onClick={() => handleDelete(p)}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      )}
                    </div>
                    {p.status === 'published' && (
                      <a
                        href={`/product/${encodeURIComponent(p.slug)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-semibold text-[#1D4E89] hover:underline inline-flex items-center gap-1"
                      >
                        <span>{lang === 'ne' ? 'हेर्नुहोस्' : 'View'}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
