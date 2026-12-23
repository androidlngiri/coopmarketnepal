import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Layers,
  Loader2,
  MapPin,
  Phone,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { useApp } from '../../context/AppContext';
import { apiFetch } from '../../lib/utils';
import { formatDateBS, formatNPR, NEPAL_PROVINCES, toNepaliDigits } from '../../lib/bs-date';
import { Button } from '../ui/button';
import { Input, Textarea } from '../ui/input';
import { AmpisCommodityPickerModal } from '../coop/AmpisCommodityPickerModal';

type PoolStatus = 'open' | 'filled' | 'closed' | 'cancelled';
type PledgeStatus = 'pending' | 'approved' | 'backup' | 'rejected' | 'withdrawn';
type QualityGrade = 'any' | 'grade_a' | 'grade_b' | 'organic' | 'standard';

interface GroupPledge {
  id: string;
  cooperative_id: string;
  cooperative_name_ne: string;
  cooperative_name_en: string;
  cooperative_district: string | null;
  offered_qty: number;
  offered_unit_price_npr: number;
  quality_grade: QualityGrade;
  ready_date: string | null;
  note: string | null;
  status: PledgeStatus;
  bulk_order_id: string | null;
  bulk_order_number: string | null;
  created_at: string;
  updated_at: string;
}

interface GroupOrderItem {
  id: string;
  pool_number: string;
  created_by_role: 'buyer' | 'super_admin';
  buyer_name: string;
  buyer_contact_phone: string | null;
  item_title: string;
  ampis_code: string | null;
  target_qty: number;
  unit_label: string;
  max_unit_price_npr: number | null;
  quality_grade_required: QualityGrade;
  delivery_province: string;
  delivery_district: string;
  delivery_address: string | null;
  deadline_date: string | null;
  expected_delivery_date: string | null;
  notes: string | null;
  status: PoolStatus;
  created_at: string;
  updated_at: string;
  can_manage: boolean;
  totals: {
    approved_qty: number;
    pending_qty: number;
    backup_qty: number;
    progress_pct: number;
    approved_coop_count: number;
    pledge_count: number;
  };
  pledges: GroupPledge[];
}

interface GroupOrdersPanelProps {
  scope: 'buyer' | 'seller' | 'admin';
  onOrderCreated?: () => void;
}

const POOL_STATUS_LABELS: Record<PoolStatus, { ne: string; en: string; cls: string }> = {
  open: { ne: 'खुला (हिस्सा लिँदै)', en: 'Open', cls: 'bg-[#E8F5EE] text-[#0F6B46] border-[#B8DEC8]' },
  filled: { ne: 'लक्ष्य पूरा भयो', en: 'Target Filled', cls: 'bg-[#E0F2FE] text-[#0369A1] border-[#BAE6FD]' },
  closed: { ne: 'बन्द', en: 'Closed', cls: 'bg-[#F4F7F5] text-[#496257] border-[#D2DFD7]' },
  cancelled: { ne: 'रद्द', en: 'Cancelled', cls: 'bg-[#FEE2E2] text-[#B91C1C] border-[#FECACA]' },
};

const PLEDGE_STATUS_LABELS: Record<PledgeStatus, { ne: string; en: string; cls: string }> = {
  pending: { ne: 'निर्णय बाँकी', en: 'Pending', cls: 'bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]' },
  approved: { ne: 'स्वीकृत', en: 'Approved', cls: 'bg-[#E8F5EE] text-[#0F6B46] border-[#B8DEC8]' },
  backup: { ne: 'ब्याकअप', en: 'Backup', cls: 'bg-[#E0F2FE] text-[#0369A1] border-[#BAE6FD]' },
  rejected: { ne: 'अस्वीकृत', en: 'Rejected', cls: 'bg-[#FEE2E2] text-[#B91C1C] border-[#FECACA]' },
  withdrawn: { ne: 'फिर्ता', en: 'Withdrawn', cls: 'bg-[#F4F7F5] text-[#496257] border-[#D2DFD7]' },
};

const GRADE_LABELS: Record<QualityGrade, { ne: string; en: string }> = {
  any: { ne: 'जुनसुकै स्वीकार्य', en: 'Any Grade' },
  grade_a: { ne: 'ग्रेड ए (उत्तम)', en: 'Grade A' },
  grade_b: { ne: 'ग्रेड बी (सामान्य)', en: 'Grade B' },
  organic: { ne: 'अर्ग्यानिक', en: 'Organic' },
  standard: { ne: 'मानक गुणस्तर', en: 'Standard' },
};

const PROVINCE_KEYS = Object.keys(NEPAL_PROVINCES);

export function GroupOrdersPanel({ scope, onOrderCreated }: GroupOrdersPanelProps) {
  const { lang, user, navigate } = useApp();
  const [pools, setPools] = useState<GroupOrderItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'all' | PoolStatus>('all');
  const [showCreate, setShowCreate] = useState(false);
  const [showAmpisPicker, setShowAmpisPicker] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const [createForm, setCreateForm] = useState({
    itemTitle: '',
    ampisCode: '',
    targetQty: '',
    unitLabel: 'के.जी.',
    maxUnitPriceNpr: '',
    qualityGradeRequired: 'any' as QualityGrade,
    deliveryProvince: 'बागमती प्रदेश',
    deliveryDistrict: 'काठमाडौँ',
    deliveryAddress: '',
    deadlineDate: '',
    expectedDeliveryDate: '',
    buyerName: user?.full_name || '',
    buyerContactPhone: user?.phone || '',
    notes: '',
  });

  const [pledgePoolId, setPledgePoolId] = useState<string | null>(null);
  const [pledgeForm, setPledgeForm] = useState({
    offeredQty: '',
    offeredUnitPriceNpr: '',
    qualityGrade: 'standard' as QualityGrade,
    readyDate: '',
    note: '',
  });

  const canCreatePool = scope === 'buyer' || scope === 'admin';

  const loadPools = useCallback(async () => {
    const res = await apiFetch<{ groupOrders: GroupOrderItem[] }>('/api/b2b/group-orders');
    if (res.ok) {
      setPools(res.data.groupOrders || []);
    } else {
      toast.error(res.error || (lang === 'ne' ? 'सामूहिक अर्डर लोड गर्न सकिएन।' : 'Failed to load group orders.'));
    }
    setLoading(false);
  }, [lang]);

  useEffect(() => {
    loadPools();
  }, [loadPools]);

  const districtsForProvince = useMemo(() => {
    return NEPAL_PROVINCES[createForm.deliveryProvince]?.districts || [];
  }, [createForm.deliveryProvince]);

  const filteredPools = useMemo(() => {
    if (statusFilter === 'all') return pools;
    return pools.filter((p) => p.status === statusFilter);
  }, [pools, statusFilter]);

  const handleProvinceChange = (province: string) => {
    const nextDistricts = NEPAL_PROVINCES[province]?.districts || [];
    setCreateForm((prev) => ({
      ...prev,
      deliveryProvince: province,
      deliveryDistrict: nextDistricts[0] || '',
    }));
  };

  const handleCreatePool = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const res = await apiFetch<{ groupOrder: GroupOrderItem }>('/api/b2b/group-orders', {
      method: 'POST',
      body: JSON.stringify({
        itemTitle: createForm.itemTitle,
        ampisCode: createForm.ampisCode || null,
        targetQty: Number(createForm.targetQty),
        unitLabel: createForm.unitLabel || 'के.जी.',
        maxUnitPriceNpr: createForm.maxUnitPriceNpr ? Number(createForm.maxUnitPriceNpr) : null,
        qualityGradeRequired: createForm.qualityGradeRequired,
        deliveryProvince: createForm.deliveryProvince,
        deliveryDistrict: createForm.deliveryDistrict,
        deliveryAddress: createForm.deliveryAddress,
        deadlineDate: createForm.deadlineDate || null,
        expectedDeliveryDate: createForm.expectedDeliveryDate || null,
        buyerName: createForm.buyerName || user?.full_name || '',
        buyerContactPhone: createForm.buyerContactPhone || user?.phone || '',
        notes: createForm.notes || null,
      }),
    });
    setSubmitting(false);

    if (!res.ok) {
      toast.error(res.error || (lang === 'ne' ? 'माग पोस्ट गर्न सकिएन।' : 'Could not create group demand.'));
      return;
    }

    toast.success(
      lang === 'ne'
        ? 'सामूहिक अर्डर माग बोर्डमा पोस्ट भयो! अब सहकारीहरूले हिस्सा दिन सक्छन्।'
        : 'Group demand posted! Cooperatives can now pledge shares.'
    );
    setShowCreate(false);
    setCreateForm({
      itemTitle: '',
      ampisCode: '',
      targetQty: '',
      unitLabel: 'के.जी.',
      maxUnitPriceNpr: '',
      qualityGradeRequired: 'any',
      deliveryProvince: 'बागमती प्रदेश',
      deliveryDistrict: 'काठमाडौँ',
      deliveryAddress: '',
      deadlineDate: '',
      expectedDeliveryDate: '',
      buyerName: user?.full_name || '',
      buyerContactPhone: user?.phone || '',
      notes: '',
    });
    loadPools();
  };

  const openPledgeForm = (pool: GroupOrderItem) => {
    const existing = pool.pledges.find((p) => p.status === 'pending' || p.status === 'backup');
    const remaining = Math.max(0, Number((pool.target_qty - pool.totals.approved_qty).toFixed(2)));
    setPledgePoolId(pledgePoolId === pool.id ? null : pool.id);
    setPledgeForm({
      offeredQty: String(existing?.offered_qty || (remaining > 0 ? remaining : '')),
      offeredUnitPriceNpr: String(existing?.offered_unit_price_npr || pool.max_unit_price_npr || ''),
      qualityGrade: existing?.quality_grade || (pool.quality_grade_required === 'any' ? 'standard' : pool.quality_grade_required),
      readyDate: existing?.ready_date || pool.expected_delivery_date || '',
      note: existing?.note || '',
    });
  };

  const handleSubmitPledge = async (e: React.FormEvent, poolId: string) => {
    e.preventDefault();
    setBusyKey(`pledge:${poolId}`);
    const res = await apiFetch<{ groupOrder: GroupOrderItem }>(`/api/b2b/group-orders/${poolId}/pledge`, {
      method: 'POST',
      body: JSON.stringify({
        offeredQty: Number(pledgeForm.offeredQty),
        offeredUnitPriceNpr: Number(pledgeForm.offeredUnitPriceNpr),
        qualityGrade: pledgeForm.qualityGrade,
        readyDate: pledgeForm.readyDate || null,
        note: pledgeForm.note || null,
      }),
    });
    setBusyKey(null);
    if (!res.ok) {
      toast.error(res.error || (lang === 'ne' ? 'हिस्सा पठाउन सकिएन।' : 'Failed to submit pledge.'));
      return;
    }
    toast.success(
      lang === 'ne'
        ? 'तपाईँको सहकारीको हिस्सा प्रस्ताव पठाइयो!'
        : 'Your cooperative pledge has been submitted!'
    );
    setPledgePoolId(null);
    loadPools();
  };

  const handleWithdraw = async (poolId: string, pledgeId: string) => {
    setBusyKey(`withdraw:${pledgeId}`);
    const res = await apiFetch(`/api/b2b/group-orders/${poolId}/pledges/${pledgeId}/withdraw`, {
      method: 'POST',
    });
    setBusyKey(null);
    if (!res.ok) {
      toast.error(res.error || (lang === 'ne' ? 'प्रस्ताव फिर्ता गर्न सकिएन।' : 'Failed to withdraw pledge.'));
      return;
    }
    toast.success(lang === 'ne' ? 'प्रस्ताव फिर्ता गरियो।' : 'Pledge withdrawn.');
    loadPools();
  };

  const handleDecide = async (poolId: string, pledgeId: string, decision: 'approved' | 'backup' | 'rejected') => {
    setBusyKey(`decide:${pledgeId}:${decision}`);
    const res = await apiFetch<{ ok: boolean; bulkOrder?: { bulk_order_number?: string } }>(
      `/api/b2b/group-orders/${poolId}/pledges/${pledgeId}/decide`,
      {
        method: 'POST',
        body: JSON.stringify({ decision }),
      }
    );
    setBusyKey(null);
    if (!res.ok) {
      toast.error(res.error || (lang === 'ne' ? 'निर्णय सुरक्षित गर्न सकिएन।' : 'Could not update decision.'));
      return;
    }
    if (decision === 'approved') {
      const bulkNo = res.data?.bulkOrder?.bulk_order_number;
      toast.success(
        lang === 'ne'
          ? `स्वीकृत गरियो! ${bulkNo ? `छुट्टै थोक अर्डर (${bulkNo}) स्वतः बन्यो।` : 'थोक अर्डर स्वतः बन्यो।'}`
          : `Approved! ${bulkNo ? `Individual Bulk Order ${bulkNo} created.` : 'Bulk Order created.'}`
      );
      onOrderCreated?.();
    } else if (decision === 'backup') {
      toast.success(lang === 'ne' ? 'ब्याकअप सूचीमा राखियो।' : 'Marked as backup.');
    } else {
      toast.success(lang === 'ne' ? 'प्रस्ताव अस्वीकार गरियो।' : 'Pledge rejected.');
    }
    loadPools();
  };

  const handlePoolStatus = async (poolId: string, status: PoolStatus) => {
    setBusyKey(`status:${poolId}`);
    const res = await apiFetch(`/api/b2b/group-orders/${poolId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    setBusyKey(null);
    if (!res.ok) {
      toast.error(res.error || (lang === 'ne' ? 'स्थिति परिवर्तन गर्न सकिएन।' : 'Failed to update status.'));
      return;
    }
    toast.success(lang === 'ne' ? 'सामूहिक अर्डर स्थिति अद्यावधिक भयो।' : 'Group order status updated.');
    loadPools();
  };

  const fmtNum = (n: number) => (lang === 'ne' ? toNepaliDigits(n) : String(n));

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-white border border-[#D2DFD7] rounded-xl p-5 flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <div className="flex items-center gap-2 text-[#0C2A1E]">
            <Users className="w-5 h-5 text-[#0F6B46]" />
            <h3 className="font-semibold text-base">
              {lang === 'ne' ? 'सामूहिक माग बोर्ड (Group Order Pool)' : 'Group Demand Pool'}
            </h3>
          </div>
          <p className="text-xs text-[#284035] leading-relaxed">
            {lang === 'ne'
              ? 'धेरै साना सहकारीले मिलेर एउटै ठूलो B2B माग पूरा गर्न सक्छन्। हिस्सा स्वीकृत हुनासाथ हरेक सहकारीका लागि छुट्टै थोक अर्डर स्वतः बन्छ ताकि बिल, डेलिभरी र संवाद सफा रहोस्।'
              : 'Multiple small cooperatives can team up to fulfill one large B2B demand. Approving a pledge automatically creates an individual Bulk Order per cooperative.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setLoading(true);
              loadPools();
            }}
            disabled={loading}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            {lang === 'ne' ? 'ताजा गर्नुहोस्' : 'Refresh'}
          </Button>
          {canCreatePool && (
            <Button
              type="button"
              size="sm"
              onClick={() => setShowCreate((v) => !v)}
            >
              {showCreate ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
              {showCreate
                ? lang === 'ne'
                  ? 'फारम बन्द गर्नुहोस्'
                  : 'Close Form'
                : lang === 'ne'
                ? 'सामूहिक अर्डर माग राख्नुहोस्'
                : 'Post Group Demand'}
            </Button>
          )}
        </div>
      </div>

      {/* Create Form */}
      {canCreatePool && showCreate && (
        <form
          onSubmit={handleCreatePool}
          className="bg-white border border-[#0F6B46]/30 rounded-xl p-5 space-y-4 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E8EFEA]">
            <div>
              <h4 className="text-sm font-semibold text-[#0C2A1E]">
                {lang === 'ne' ? 'नयाँ सामूहिक माग विवरण भर्नुहोस्' : 'Create a New Group Demand Pool'}
              </h4>
              <p className="text-[11px] text-[#496257] mt-0.5 flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-[#0F6B46]" />
                {lang === 'ne'
                  ? 'सम्पर्क नम्बर र पूरा ठेगाना स्वीकृत सहकारीलाई मात्र देखिन्छ।'
                  : 'Your phone and exact street address remain hidden until a pledge is approved.'}
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setShowAmpisPicker(true)}
            >
              <Sparkles className="w-3.5 h-3.5 text-[#0F6B46]" />
              {lang === 'ne' ? 'सरकारी उपज सूचीबाट छान्नुहोस्' : 'Pick Official Commodity'}
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="sm:col-span-2 space-y-1">
              <label className="text-xs font-medium text-[#284035]">
                {lang === 'ne' ? 'आवश्यक वस्तुको नाम *' : 'Item Name *'}
              </label>
              <Input
                required
                placeholder={lang === 'ne' ? 'जस्तै: ताजा गोलभेंडा / रातो आलु / इलाम चिया' : 'e.g. Fresh Tomato / Red Potato'}
                value={createForm.itemTitle}
                onChange={(e) => setCreateForm({ ...createForm, itemTitle: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#284035]">
                {lang === 'ne' ? 'जम्मा परिमाण *' : 'Target Qty *'}
              </label>
              <Input
                required
                type="number"
                min="1"
                step="0.01"
                placeholder="500"
                value={createForm.targetQty}
                onChange={(e) => setCreateForm({ ...createForm, targetQty: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#284035]">
                {lang === 'ne' ? 'एकाइ *' : 'Unit *'}
              </label>
              <Input
                required
                placeholder="के.जी."
                value={createForm.unitLabel}
                onChange={(e) => setCreateForm({ ...createForm, unitLabel: e.target.value })}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#284035]">
                {lang === 'ne' ? 'अधिकतम दर (रु./एकाइ)' : 'Max Price (NPR/unit)'}
              </label>
              <Input
                type="number"
                min="0"
                step="0.01"
                placeholder={lang === 'ne' ? 'ऐच्छिक (जस्तै: ६५)' : 'Optional'}
                value={createForm.maxUnitPriceNpr}
                onChange={(e) => setCreateForm({ ...createForm, maxUnitPriceNpr: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#284035]">
                {lang === 'ne' ? 'गुणस्तर' : 'Quality Grade'}
              </label>
              <select
                value={createForm.qualityGradeRequired}
                onChange={(e) => setCreateForm({ ...createForm, qualityGradeRequired: e.target.value as QualityGrade })}
                className="w-full h-9 rounded-md border border-[#D2DFD7] bg-white px-2.5 text-sm text-[#0C2A1E] focus:outline-none focus:ring-2 focus:ring-[#0F6B46]/30"
              >
                {(Object.keys(GRADE_LABELS) as QualityGrade[]).map((g) => (
                  <option key={g} value={g}>
                    {lang === 'ne' ? GRADE_LABELS[g].ne : GRADE_LABELS[g].en}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#284035]">
                {lang === 'ne' ? 'अन्तिम मिति (आवेदन)' : 'Pledge Deadline'}
              </label>
              <Input
                type="date"
                value={createForm.deadlineDate}
                onChange={(e) => setCreateForm({ ...createForm, deadlineDate: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#284035]">
                {lang === 'ne' ? 'चाहिने मिति (डेलिभरी)' : 'Expected Delivery'}
              </label>
              <Input
                type="date"
                value={createForm.expectedDeliveryDate}
                onChange={(e) => setCreateForm({ ...createForm, expectedDeliveryDate: e.target.value })}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#284035]">
                {lang === 'ne' ? 'प्रदेश *' : 'Province *'}
              </label>
              <select
                value={createForm.deliveryProvince}
                onChange={(e) => handleProvinceChange(e.target.value)}
                className="w-full h-9 rounded-md border border-[#D2DFD7] bg-white px-2.5 text-sm text-[#0C2A1E] focus:outline-none focus:ring-2 focus:ring-[#0F6B46]/30"
              >
                {PROVINCE_KEYS.map((prov) => (
                  <option key={prov} value={prov}>
                    {lang === 'ne' ? NEPAL_PROVINCES[prov].ne : NEPAL_PROVINCES[prov].en}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#284035]">
                {lang === 'ne' ? 'जिल्ला *' : 'District *'}
              </label>
              <select
                value={createForm.deliveryDistrict}
                onChange={(e) => setCreateForm({ ...createForm, deliveryDistrict: e.target.value })}
                className="w-full h-9 rounded-md border border-[#D2DFD7] bg-white px-2.5 text-sm text-[#0C2A1E] focus:outline-none focus:ring-2 focus:ring-[#0F6B46]/30"
              >
                {districtsForProvince.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#284035]">
                {lang === 'ne' ? 'डेलिभरी ठेगाना *' : 'Delivery Address *'}
              </label>
              <Input
                required
                placeholder={lang === 'ne' ? 'टोल / गोदाम / होटलको नाम' : 'Street / Warehouse / Hotel'}
                value={createForm.deliveryAddress}
                onChange={(e) => setCreateForm({ ...createForm, deliveryAddress: e.target.value })}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#284035]">
                {lang === 'ne' ? 'खरिदकर्ता / संस्थाको नाम' : 'Buyer / Organization Name'}
              </label>
              <Input
                placeholder={lang === 'ne' ? 'उदा: अन्नपूर्ण होटल' : 'e.g. Hotel Annapurna'}
                value={createForm.buyerName}
                onChange={(e) => setCreateForm({ ...createForm, buyerName: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#284035]">
                {lang === 'ne' ? 'सम्पर्क फोन (गोप्य)' : 'Contact Phone (Private)'}
              </label>
              <Input
                placeholder="98XXXXXXXX"
                value={createForm.buyerContactPhone}
                onChange={(e) => setCreateForm({ ...createForm, buyerContactPhone: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#284035]">
                {lang === 'ne' ? 'AMPIS कोड (ऐच्छिक)' : 'AMPIS Code (Optional)'}
              </label>
              <Input
                placeholder="AMP-101.1"
                value={createForm.ampisCode}
                onChange={(e) => setCreateForm({ ...createForm, ampisCode: e.target.value })}
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-[#284035]">
              {lang === 'ne' ? 'थप सर्त वा जानकारी (प्याकेजिङ, ताजापन आदि)' : 'Additional Notes (Packaging, freshness, etc.)'}
            </label>
            <Textarea
              className="min-h-[64px]"
              placeholder={lang === 'ne' ? 'जस्तै: २५ के.जी. को क्रेटमा सफा गरेर पठाउनुपर्ने।' : 'e.g. Clean crates of 25 kg each.'}
              value={createForm.notes}
              onChange={(e) => setCreateForm({ ...createForm, notes: e.target.value })}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" size="sm" variant="outline" onClick={() => setShowCreate(false)}>
              {lang === 'ne' ? 'रद्द' : 'Cancel'}
            </Button>
            <Button type="submit" size="sm" disabled={submitting}>
              {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
              {lang === 'ne' ? 'माग बोर्डमा पोस्ट गर्नुहोस्' : 'Post Group Demand'}
            </Button>
          </div>
        </form>
      )}

      {/* Status Filter */}
      {pools.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {(['all', 'open', 'filled', 'closed', 'cancelled'] as const).map((st) => {
            const count = st === 'all' ? pools.length : pools.filter((p) => p.status === st).length;
            if (st !== 'all' && count === 0) return null;
            return (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1 rounded-full text-xs font-medium border cursor-pointer transition-colors ${
                  statusFilter === st
                    ? 'bg-[#0F6B46] text-white border-[#0F6B46]'
                    : 'bg-white text-[#284035] border-[#D2DFD7] hover:border-[#0F6B46]'
                }`}
              >
                {st === 'all'
                  ? lang === 'ne'
                    ? `सबै (${fmtNum(count)})`
                    : `All (${count})`
                  : `${lang === 'ne' ? POOL_STATUS_LABELS[st].ne : POOL_STATUS_LABELS[st].en} (${fmtNum(count)})`}
              </button>
            );
          })}
        </div>
      )}

      {/* Pool List */}
      {loading ? (
        <div className="h-40 rounded-xl bg-[#E8EFEA] animate-pulse" />
      ) : filteredPools.length === 0 ? (
        <div className="bg-white border border-[#D2DFD7] rounded-xl p-10 text-center space-y-2">
          <Layers className="w-8 h-8 text-[#496257]/50 mx-auto" />
          <p className="text-sm font-medium text-[#0C2A1E]">
            {lang === 'ne' ? 'अहिलेसम्म कुनै सामूहिक अर्डर माग छैन।' : 'No group demand pools yet.'}
          </p>
          <p className="text-xs text-[#496257]">
            {canCreatePool
              ? lang === 'ne'
                ? 'माथिको "+ सामूहिक अर्डर माग राख्नुहोस्" बटन थिचेर पहिलो माग पोस्ट गर्नुहोस्।'
                : 'Click "Post Group Demand" above to create the first group order.'
              : lang === 'ne'
              ? 'क्रेता वा एडमिनले ठूलो माग पोस्ट गरेपछि यहाँ देखिन्छ र तपाईँले आफ्नो सहकारीको हिस्सा दिन सक्नुहुन्छ।'
              : 'When buyers or admins post a large demand, it will appear here for cooperatives to pledge shares.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredPools.map((pool) => {
            const stMeta = POOL_STATUS_LABELS[pool.status];
            const isPledging = pledgePoolId === pool.id;
            const ownActivePledge = pool.pledges.find((p) => p.status !== 'withdrawn');
            const remainingQty = Math.max(0, Number((pool.target_qty - pool.totals.approved_qty).toFixed(2)));

            return (
              <div key={pool.id} className="bg-white border border-[#D2DFD7] rounded-xl p-5 space-y-4">
                {/* Top Summary */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono text-[#496257]">{pool.pool_number}</span>
                      <span className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${stMeta.cls}`}>
                        {lang === 'ne' ? stMeta.ne : stMeta.en}
                      </span>
                      {pool.ampis_code && (
                        <span className="font-mono px-2 py-0.5 rounded bg-[#E8EFEA] text-[#0F6B46] text-[11px] font-semibold">
                          {pool.ampis_code}
                        </span>
                      )}
                      <span className="text-[#496257]">{formatDateBS(pool.created_at, lang)}</span>
                    </div>

                    <h4 className="font-semibold text-base text-[#0C2A1E]">{pool.item_title}</h4>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#284035] tabular-nums">
                      <span>
                        {lang === 'ne' ? 'जम्मा माग:' : 'Target:'}{' '}
                        <strong className="text-[#0C2A1E]">
                          {fmtNum(pool.target_qty)} {pool.unit_label}
                        </strong>
                      </span>
                      {pool.max_unit_price_npr && (
                        <span>
                          · {lang === 'ne' ? 'अधिकतम दर:' : 'Max:'}{' '}
                          <strong className="text-[#0F6B46]">{formatNPR(pool.max_unit_price_npr, lang)}</strong>/{pool.unit_label}
                        </span>
                      )}
                      <span>
                        · {lang === 'ne' ? 'गुणस्तर:' : 'Grade:'}{' '}
                        {lang === 'ne' ? GRADE_LABELS[pool.quality_grade_required].ne : GRADE_LABELS[pool.quality_grade_required].en}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#496257]">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5" />
                        {pool.delivery_address ? `${pool.delivery_address}, ` : ''}
                        {pool.delivery_district}, {pool.delivery_province}
                      </span>
                      {pool.buyer_contact_phone && (
                        <span className="inline-flex items-center gap-1 text-[#0C2A1E] font-medium">
                          <Phone className="w-3.5 h-3.5 text-[#0F6B46]" />
                          {pool.buyer_name} · {pool.buyer_contact_phone}
                        </span>
                      )}
                      {!pool.buyer_contact_phone && (
                        <span>{pool.buyer_name}</span>
                      )}
                      {pool.deadline_date && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" />
                          {lang === 'ne' ? 'अन्तिम मिति:' : 'Deadline:'} {formatDateBS(pool.deadline_date, lang)}
                        </span>
                      )}
                      {pool.expected_delivery_date && (
                        <span>
                          {lang === 'ne' ? 'डेलिभरी:' : 'Delivery:'} {formatDateBS(pool.expected_delivery_date, lang)}
                        </span>
                      )}
                    </div>

                    {pool.notes && (
                      <p className="text-xs text-[#284035] bg-[#F4F7F5] rounded-lg px-3 py-2 border border-[#E8EFEA]">
                        {pool.notes}
                      </p>
                    )}
                  </div>

                  {/* Primary Action Buttons */}
                  <div className="flex flex-wrap gap-2 shrink-0">
                    {scope === 'seller' && (pool.status === 'open' || pool.status === 'filled') && (
                      <Button size="sm" onClick={() => openPledgeForm(pool)}>
                        <Plus className="w-3.5 h-3.5" />
                        {ownActivePledge && (ownActivePledge.status === 'pending' || ownActivePledge.status === 'backup')
                          ? lang === 'ne'
                            ? 'हिस्सा सच्याउनुहोस्'
                            : 'Update Pledge'
                          : lang === 'ne'
                          ? 'हिस्सा दिनुहोस्'
                          : 'Pledge Share'}
                      </Button>
                    )}

                    {pool.can_manage && pool.status === 'open' && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyKey === `status:${pool.id}`}
                        onClick={() => handlePoolStatus(pool.id, 'closed')}
                      >
                        {lang === 'ne' ? 'माग बन्द गर्नुहोस्' : 'Close Pool'}
                      </Button>
                    )}
                    {pool.can_manage && pool.status === 'closed' && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyKey === `status:${pool.id}`}
                        onClick={() => handlePoolStatus(pool.id, 'open')}
                      >
                        {lang === 'ne' ? 'फेरि खोल्नुहोस्' : 'Reopen'}
                      </Button>
                    )}
                    {pool.can_manage && pool.status !== 'cancelled' && pool.totals.approved_coop_count === 0 && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyKey === `status:${pool.id}`}
                        onClick={() => handlePoolStatus(pool.id, 'cancelled')}
                      >
                        <XCircle className="w-3.5 h-3.5 text-[#DC2626]" />
                        {lang === 'ne' ? 'रद्द' : 'Cancel'}
                      </Button>
                    )}
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="space-y-1.5 bg-[#F4F7F5] rounded-lg p-3 border border-[#E8EFEA]">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                    <span className="font-semibold text-[#0C2A1E]">
                      {lang === 'ne'
                        ? `${fmtNum(pool.totals.approved_qty)} / ${fmtNum(pool.target_qty)} ${pool.unit_label} पूरा (${fmtNum(pool.totals.progress_pct)}%)`
                        : `${pool.totals.approved_qty} / ${pool.target_qty} ${pool.unit_label} filled (${pool.totals.progress_pct}%)`}
                    </span>
                    <span className="text-[#496257]">
                      {lang === 'ne'
                        ? `${fmtNum(pool.totals.approved_coop_count)} सहकारी स्वीकृत · बाँकी ${fmtNum(remainingQty)} ${pool.unit_label}`
                        : `${pool.totals.approved_coop_count} coops approved · ${remainingQty} ${pool.unit_label} left`}
                    </span>
                  </div>
                  <div className="w-full h-2.5 bg-[#DCE7E0] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#0F6B46] rounded-full transition-all duration-300"
                      style={{ width: `${pool.totals.progress_pct}%` }}
                    />
                  </div>
                  {(pool.totals.pending_qty > 0 || pool.totals.backup_qty > 0) && (
                    <div className="flex flex-wrap gap-3 text-[11px] text-[#496257] tabular-nums">
                      {pool.totals.pending_qty > 0 && (
                        <span>
                          {lang === 'ne'
                            ? `निर्णय बाँकी प्रस्ताव: ${fmtNum(pool.totals.pending_qty)} ${pool.unit_label}`
                            : `Pending pledges: ${pool.totals.pending_qty} ${pool.unit_label}`}
                        </span>
                      )}
                      {pool.totals.backup_qty > 0 && (
                        <span>
                          {lang === 'ne'
                            ? `ब्याकअप: ${fmtNum(pool.totals.backup_qty)} ${pool.unit_label}`
                            : `Backup: ${pool.totals.backup_qty} ${pool.unit_label}`}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Seller Pledge Form */}
                {scope === 'seller' && isPledging && (
                  <form
                    onSubmit={(e) => handleSubmitPledge(e, pool.id)}
                    className="p-4 rounded-lg bg-[#F4F7F5] border border-[#0F6B46]/30 space-y-3"
                  >
                    <p className="text-xs font-semibold text-[#0C2A1E]">
                      {lang === 'ne'
                        ? 'तपाईँको सहकारीले दिन सक्ने हिस्सा विवरण भर्नुहोस्'
                        : 'Enter your cooperative supply pledge'}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                      <Input
                        required
                        type="number"
                        min="0.1"
                        step="0.01"
                        placeholder={lang === 'ne' ? `परिमाण (${pool.unit_label}) *` : `Qty (${pool.unit_label}) *`}
                        value={pledgeForm.offeredQty}
                        onChange={(e) => setPledgeForm({ ...pledgeForm, offeredQty: e.target.value })}
                      />
                      <Input
                        required
                        type="number"
                        min="0.1"
                        step="0.01"
                        placeholder={lang === 'ne' ? `दर (रु./${pool.unit_label}) *` : `Rate (NPR/${pool.unit_label}) *`}
                        value={pledgeForm.offeredUnitPriceNpr}
                        onChange={(e) => setPledgeForm({ ...pledgeForm, offeredUnitPriceNpr: e.target.value })}
                      />
                      <select
                        value={pledgeForm.qualityGrade}
                        onChange={(e) => setPledgeForm({ ...pledgeForm, qualityGrade: e.target.value as QualityGrade })}
                        className="w-full h-9 rounded-md border border-[#D2DFD7] bg-white px-2.5 text-sm text-[#0C2A1E]"
                      >
                        {(Object.keys(GRADE_LABELS) as QualityGrade[])
                          .filter((g) => g !== 'any')
                          .map((g) => (
                            <option key={g} value={g}>
                              {lang === 'ne' ? GRADE_LABELS[g].ne : GRADE_LABELS[g].en}
                            </option>
                          ))}
                      </select>
                      <Input
                        type="date"
                        value={pledgeForm.readyDate}
                        onChange={(e) => setPledgeForm({ ...pledgeForm, readyDate: e.target.value })}
                      />
                    </div>
                    <Textarea
                      className="min-h-[55px]"
                      placeholder={lang === 'ne' ? 'टिप्पणी (जस्तै: ढुवानी व्यवस्था, प्याकेजिङ, ताजापन)' : 'Note (transport, packaging, freshness)'}
                      value={pledgeForm.note}
                      onChange={(e) => setPledgeForm({ ...pledgeForm, note: e.target.value })}
                    />
                    <div className="flex justify-end gap-2">
                      <Button type="button" size="sm" variant="outline" onClick={() => setPledgePoolId(null)}>
                        {lang === 'ne' ? 'बन्द' : 'Cancel'}
                      </Button>
                      <Button type="submit" size="sm" disabled={busyKey === `pledge:${pool.id}`}>
                        {busyKey === `pledge:${pool.id}` ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                        {lang === 'ne' ? 'प्रस्ताव पठाउनुहोस्' : 'Submit Pledge'}
                      </Button>
                    </div>
                  </form>
                )}

                {/* Pledges Section (Owner/Admin sees all; Seller sees own) */}
                {pool.pledges.length > 0 && (
                  <div className="border-t border-[#D2DFD7] pt-3 space-y-2">
                    <p className="text-xs font-semibold text-[#0C2A1E]">
                      {pool.can_manage
                        ? lang === 'ne'
                          ? `सहकारी प्रस्तावहरू (${fmtNum(pool.pledges.length)})`
                          : `Cooperative Pledges (${pool.pledges.length})`
                        : lang === 'ne'
                        ? 'तपाईँको सहकारीको प्रस्ताव'
                        : 'Your Cooperative Pledge'}
                    </p>
                    <div className="space-y-2">
                      {pool.pledges.map((pl) => {
                        const pMeta = PLEDGE_STATUS_LABELS[pl.status];
                        const subtotal = pl.offered_qty * pl.offered_unit_price_npr;
                        return (
                          <div
                            key={pl.id}
                            className="p-3 rounded-lg border border-[#E8EFEA] bg-[#FAFCFB] flex flex-wrap items-start justify-between gap-3"
                          >
                            <div className="space-y-1 text-xs min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    navigate(
                                      `/cooperatives?q=${encodeURIComponent(
                                        (lang === 'ne' ? pl.cooperative_name_ne : pl.cooperative_name_en) ||
                                          pl.cooperative_name_ne ||
                                          pl.cooperative_name_en
                                      )}`
                                    )
                                  }
                                  className="font-semibold text-[#0C2A1E] hover:text-[#0F6B46] hover:underline cursor-pointer text-left"
                                >
                                  {lang === 'ne' ? pl.cooperative_name_ne : pl.cooperative_name_en}
                                </button>
                                {pl.cooperative_district && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      navigate(`/cooperatives?q=${encodeURIComponent(pl.cooperative_district || '')}`)
                                    }
                                    className="text-[#496257] hover:text-[#0F6B46] hover:underline cursor-pointer"
                                  >
                                    ({pl.cooperative_district})
                                  </button>
                                )}
                                <span className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${pMeta.cls}`}>
                                  {lang === 'ne' ? pMeta.ne : pMeta.en}
                                </span>
                                {pl.bulk_order_number && (
                                  <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-[#E8F5EE] text-[#0F6B46] border border-[#B8DEC8]">
                                    {lang === 'ne' ? 'थोक अर्डर:' : 'Order:'} {pl.bulk_order_number}
                                  </span>
                                )}
                              </div>
                              <p className="text-[#284035] tabular-nums">
                                {fmtNum(pl.offered_qty)} {pool.unit_label} × {formatNPR(pl.offered_unit_price_npr, lang)} ={' '}
                                <strong className="text-[#0C2A1E]">{formatNPR(subtotal, lang)}</strong>
                                {' · '}
                                {lang === 'ne' ? GRADE_LABELS[pl.quality_grade].ne : GRADE_LABELS[pl.quality_grade].en}
                                {pl.ready_date ? ` · ${lang === 'ne' ? 'तयार:' : 'Ready:'} ${formatDateBS(pl.ready_date, lang)}` : ''}
                              </p>
                              {pl.note && <p className="text-[#496257]">{pl.note}</p>}
                            </div>

                            <div className="flex flex-wrap gap-1.5 shrink-0">
                              {scope === 'seller' && (pl.status === 'pending' || pl.status === 'backup') && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={busyKey === `withdraw:${pl.id}`}
                                  onClick={() => handleWithdraw(pool.id, pl.id)}
                                >
                                  <Trash2 className="w-3.5 h-3.5 text-[#DC2626]" />
                                  {lang === 'ne' ? 'फिर्ता लिनुहोस्' : 'Withdraw'}
                                </Button>
                              )}

                              {pool.can_manage && pl.status !== 'withdrawn' && pl.status !== 'approved' && (
                                <>
                                  <Button
                                    size="sm"
                                    disabled={busyKey !== null}
                                    onClick={() => handleDecide(pool.id, pl.id, 'approved')}
                                  >
                                    {busyKey === `decide:${pl.id}:approved` ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                    )}
                                    {lang === 'ne' ? 'स्वीकृत (थोक अर्डर)' : 'Approve'}
                                  </Button>
                                  {pl.status !== 'backup' && (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      disabled={busyKey !== null}
                                      onClick={() => handleDecide(pool.id, pl.id, 'backup')}
                                    >
                                      {lang === 'ne' ? 'ब्याकअप' : 'Backup'}
                                    </Button>
                                  )}
                                  {pl.status !== 'rejected' && (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      disabled={busyKey !== null}
                                      onClick={() => handleDecide(pool.id, pl.id, 'rejected')}
                                    >
                                      <XCircle className="w-3.5 h-3.5 text-[#DC2626]" />
                                      {lang === 'ne' ? 'अस्वीकार' : 'Reject'}
                                    </Button>
                                  )}
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Official AMPIS Commodity Picker */}
      <AmpisCommodityPickerModal
        open={showAmpisPicker}
        lang={lang}
        onClose={() => setShowAmpisPicker(false)}
        onSelect={(item) => {
          setCreateForm((prev) => ({
            ...prev,
            itemTitle: item.name_ne,
            ampisCode: `AMP-${item.code}`,
            unitLabel: lang === 'ne' ? item.unit_ne : item.unit_en,
          }));
        }}
      />
    </div>
  );
}
