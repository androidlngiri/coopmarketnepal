import { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Briefcase,
  Building2,
  CreditCard,
  Database,
  Eye,
  Globe,
  HeartHandshake,
  LayoutDashboard,
  Loader2,
  LogOut,
  Mail,
  Pencil,
  Power,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { PRIMARY_ORG_TYPES } from '../../shared/organization-types';
import { scoreSmartMatch } from '../../shared/smart-search';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../lib/utils';
import { formatDateBS, formatNPR, toNepaliDigits } from '../lib/bs-date';
import { COOP_TYPES, labelFor, STATUS_LABELS } from '../lib/i18n';
import { Input, Select } from '../components/ui/input';
import { Button } from '../components/ui/button';
import { ConfirmDialog } from '../components/ui/confirm-dialog';
import { DataCleanupMaintenancePanel } from '../components/admin/DataCleanupMaintenancePanel';
import { AdminOutreachTab } from '../components/admin/AdminOutreachTab';
import { AdminB2BMonitorTab } from '../components/admin/AdminB2BMonitorTab';
import { AdminAiOpsDigestPanel } from '../components/admin/AdminAiOpsDigestPanel';
import { AdminSocialImpactPanel } from '../components/admin/AdminSocialImpactPanel';
import { AdminInsightsPanel } from '../components/admin/AdminInsightsPanel';
import { toast } from 'sonner';

type AdminTab = 'overview' | 'insights' | 'cooperatives' | 'outreach' | 'b2b' | 'social_impact' | 'plans' | 'marketplace' | 'users' | 'logs' | 'maintenance';
const VALID_ADMIN_TABS: AdminTab[] = ['overview', 'insights', 'cooperatives', 'outreach', 'b2b', 'social_impact', 'plans', 'marketplace', 'users', 'logs', 'maintenance'];

function resolveAdminTabFromUrl(): AdminTab {
  const param = new URLSearchParams(window.location.search).get('tab') as AdminTab | null;
  return param && VALID_ADMIN_TABS.includes(param) ? param : 'overview';
}

interface ConfirmState {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  variant?: 'default' | 'destructive';
  requireReason?: boolean;
  reasonLabel?: string;
  reasonPlaceholder?: string;
  defaultReason?: string;
  onConfirm: (reason?: string) => Promise<void>;
}

interface IntegrationsStatus {
  supabase?: { message: string; connected: boolean; migrationsApplied: boolean };
  akashSms?: { configured: boolean; endpoint: string };
  gemini?: { configured: boolean; model: string };
  email?: { configured: boolean };
}

interface AiUsagePayload {
  stats: {
    today_ktm?: string;
    total_completed?: number;
    today_completed?: number;
    total_failed?: number;
    active_coops_today?: number;
    by_cooperative?: Array<Record<string, unknown>>;
  };
  recentGenerations: Array<Record<string, unknown>>;
  geminiConfigured: boolean;
  model: string;
}

export function SuperAdminDashboardPage() {
  const { lang, user, logout, navigate, currentPath } = useApp();
  const [tab, setTab] = useState<AdminTab>(() => resolveAdminTabFromUrl());
  const [loadingTab, setLoadingTab] = useState(false);

  const [overview, setOverview] = useState<Record<string, unknown> | null>(null);
  const [cooperatives, setCooperatives] = useState<Array<Record<string, unknown>>>([]);
  const [orgSearch, setOrgSearch] = useState('');
  const [orgTypeFilter, setOrgTypeFilter] = useState('');
  const [orgStatusFilter, setOrgStatusFilter] = useState('');
  const [selectedCoop, setSelectedCoop] = useState<Record<string, unknown> | null>(null);
  const [assignSubCoop, setAssignSubCoop] = useState<Record<string, unknown> | null>(null);
  const [assignForm, setAssignForm] = useState({ planId: '', billingCycle: 'monthly', extendDays: '30' });
  const [assigningSub, setAssigningSub] = useState(false);

  const [plansData, setPlansData] = useState<{
    plans: Array<Record<string, unknown>>;
    payments: Array<Record<string, unknown>>;
  }>({ plans: [], payments: [] });
  const [creatingPlan, setCreatingPlan] = useState(false);
  const [togglingPlanId, setTogglingPlanId] = useState<string | null>(null);
  const [savingPlan, setSavingPlan] = useState(false);
  const [editingPlan, setEditingPlan] = useState<{
    id: string;
    code: string;
    nameNe: string;
    nameEn: string;
    descriptionNe: string;
    descriptionEn: string;
    monthlyPriceNpr: string;
    annualPriceNpr: string;
    discountPercent: string;
    trialDays: string;
    maxProducts: string;
    maxStaff: string;
    maxStorageMb: string;
    sortOrder: string;
    isActive: boolean;
  } | null>(null);
  const [newPlan, setNewPlan] = useState({
    code: '',
    nameNe: '',
    nameEn: '',
    descriptionNe: '',
    descriptionEn: '',
    monthlyPriceNpr: '1500',
    annualPriceNpr: '15000',
    discountPercent: '0',
    trialDays: '14',
    maxProducts: '100',
    maxStaff: '5',
    maxStorageMb: '500',
    sortOrder: '10',
  });

  const [marketCtrl, setMarketCtrl] = useState<{
    categories: Array<Record<string, unknown>>;
    products: Array<Record<string, unknown>>;
    branding: Record<string, unknown>;
  }>({ categories: [], products: [], branding: {} });
  const [savingBranding, setSavingBranding] = useState(false);
  const [creatingCat, setCreatingCat] = useState(false);
  const [togglingCatId, setTogglingCatId] = useState<string | null>(null);
  const [newCat, setNewCat] = useState({ nameNe: '', nameEn: '' });
  const [productFilter, setProductFilter] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<Record<string, unknown> | null>(null);
  const [aiUsage, setAiUsage] = useState<AiUsagePayload | null>(null);

  const [usersList, setUsersList] = useState<Array<Record<string, unknown>>>([]);
  const [togglingUserId, setTogglingUserId] = useState<string | null>(null);

  const [logs, setLogs] = useState<{
    auditLogs: Array<Record<string, unknown>>;
    loginActivities: Array<Record<string, unknown>>;
    smsLogs: Array<Record<string, unknown>>;
    tickets: Array<Record<string, unknown>>;
    smsConfigured: boolean;
  }>({ auditLogs: [], loginActivities: [], smsLogs: [], tickets: [], smsConfigured: false });
  const [ticketReplies, setTicketReplies] = useState<Record<string, string>>({});
  const [sendingReplyId, setSendingReplyId] = useState<string | null>(null);
  const [draftingTicketId, setDraftingTicketId] = useState<string | null>(null);

  const [diagStatus, setDiagStatus] = useState<IntegrationsStatus | null>(null);
  const [checkingDiag, setCheckingDiag] = useState(false);
  const [testSmsPhone, setTestSmsPhone] = useState('');
  const [testingSms, setTestingSms] = useState(false);

  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [confirmLoading, setConfirmLoading] = useState(false);
  const [aiReviewsByCoop, setAiReviewsByCoop] = useState<
    Record<
      string,
      { riskLevel: 'low' | 'medium' | 'high'; summary: string; checks: string[]; missingOrAttention: string[] }
    >
  >({});
  const [aiReviewBusyId, setAiReviewBusyId] = useState<string | null>(null);
  const [adminSlugDraft, setAdminSlugDraft] = useState('');
  const [savingAdminSlug, setSavingAdminSlug] = useState(false);

  useEffect(() => {
    setAdminSlugDraft(selectedCoop ? String(selectedCoop.slug || '') : '');
  }, [selectedCoop?.id, selectedCoop?.slug]);

  const loadTab = async (active: AdminTab) => {
    setLoadingTab(true);
    try {
      if (active === 'overview') {
        const [ovRes, diagRes] = await Promise.all([
          apiFetch<Record<string, unknown>>('/api/admin/overview'),
          apiFetch<IntegrationsStatus>('/api/admin/integrations-status'),
        ]);
        if (ovRes.ok) setOverview(ovRes.data);
        else toast.error(ovRes.error || 'Failed to load overview');
        if (diagRes.ok) setDiagStatus(diagRes.data);
      } else if (active === 'cooperatives') {
        const [coopRes, planRes] = await Promise.all([
          apiFetch<{ cooperatives: Array<Record<string, unknown>> }>('/api/admin/cooperatives'),
          plansData.plans.length === 0
            ? apiFetch<typeof plansData>('/api/admin/plans')
            : Promise.resolve(null),
        ]);
        if (coopRes.ok) setCooperatives(coopRes.data.cooperatives);
        else toast.error(coopRes.error || 'Failed to load cooperatives');
        if (planRes && planRes.ok) setPlansData(planRes.data);
      } else if (active === 'plans') {
        const r = await apiFetch<typeof plansData>('/api/admin/plans');
        if (r.ok) setPlansData(r.data);
        else toast.error(r.error || 'Failed to load plans');
      } else if (active === 'marketplace') {
        const [mktRes, aiRes] = await Promise.all([
          apiFetch<typeof marketCtrl>('/api/admin/marketplace-controls'),
          apiFetch<AiUsagePayload>('/api/admin/ai-usage'),
        ]);
        if (mktRes.ok) setMarketCtrl(mktRes.data);
        else toast.error(mktRes.error || 'Failed to load platform controls');
        if (aiRes.ok) setAiUsage(aiRes.data);
      } else if (active === 'users') {
        const r = await apiFetch<{ users: Array<Record<string, unknown>> }>('/api/admin/users');
        if (r.ok) setUsersList(r.data.users);
        else toast.error(r.error || 'Failed to load users');
      } else if (active === 'logs') {
        const [logRes, diagRes] = await Promise.all([
          apiFetch<typeof logs>('/api/admin/logs'),
          apiFetch<IntegrationsStatus>('/api/admin/integrations-status'),
        ]);
        if (logRes.ok) setLogs(logRes.data);
        else toast.error(logRes.error || 'Failed to load logs');
        if (diagRes.ok) setDiagStatus(diagRes.data);
      }
    } finally {
      setLoadingTab(false);
    }
  };

  useEffect(() => {
    setTab(resolveAdminTabFromUrl());
  }, [currentPath]);

  useEffect(() => {
    if (user?.role === 'super_admin') loadTab(tab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, user]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedCoop(null);
        setAssignSubCoop(null);
        setSelectedProduct(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!user || user.role !== 'super_admin') {
    return (
      <div className="max-w-lg mx-auto px-4 py-20 text-center space-y-4">
        <ShieldCheck className="w-10 h-10 mx-auto text-[#0F6B46]" />
        <h1 className="font-display text-2xl font-bold text-[#18181B]">
          {lang === 'ne' ? 'सुपर एडमिन नियन्त्रण कक्ष' : 'SaaS Super-Admin Control Panel'}
        </h1>
        <p className="text-sm text-[#1F2937]">
          {user
            ? lang === 'ne'
              ? `तपाईं हाल ${user.email || user.phone} (${user.role}) बाट लगइन हुनुहुन्छ। यहाँ प्रवेश गर्न सुपर एडमिन खाता आवश्यक छ।`
              : `Signed in as ${user.email || user.phone} (${user.role}). Super-Admin authorization is required here.`
            : lang === 'ne'
            ? 'यो क्षेत्रमा प्रवेश गर्न सर्भर-प्रमाणित सुपर एडमिन अधिकार आवश्यक छ।'
            : 'Server-verified Super-Admin authorization is required.'}
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          {!user ? (
            <Button onClick={() => navigate(`/login?redirect=${encodeURIComponent(currentPath || '/super-admin')}`)}>
              {lang === 'ne' ? 'सुपर एडमिन लगइन' : 'Sign In'}
            </Button>
          ) : (
            <>
              <Button
                onClick={() =>
                  navigate(
                    user.role === 'cooperative_admin' || user.role === 'cooperative_staff'
                      ? '/cooperative'
                      : '/account'
                  )
                }
              >
                {lang === 'ne' ? 'मेरो ड्यासबोर्डमा जानुहोस्' : 'Go to My Dashboard'}
              </Button>
              <Button variant="outline" onClick={logout}>
                {lang === 'ne' ? 'बाहिर निस्कनुहोस् (Sign Out)' : 'Sign Out'}
              </Button>
            </>
          )}
        </div>
      </div>
    );
  }

  const coopCounts = (overview?.coopCounts as Record<string, number>) || {};
  const subCounts = (overview?.subCounts as Record<string, number>) || {};
  const mStats = (overview?.marketplaceStats as Record<string, number>) || {};

  const navItems: Array<{ id: AdminTab; ne: string; en: string; icon: React.ReactNode }> = [
    { id: 'overview', ne: 'प्लेटफर्म अवलोकन', en: 'Overview', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'insights', ne: 'इनसाइट्स र विश्लेषण', en: 'Platform Insights', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'cooperatives', ne: 'संस्था तथा समूह प्रशासन', en: 'Organizations & Groups', icon: <Building2 className="w-4 h-4" /> },
    { id: 'outreach', ne: 'सम्पर्क र समन्वय (Outreach)', en: 'Outreach & Comms', icon: <Mail className="w-4 h-4" /> },
    { id: 'b2b', ne: 'राष्ट्रिय B2B व्यापार अनुगमन', en: 'B2B Trade Monitor', icon: <Briefcase className="w-4 h-4" /> },
    { id: 'social_impact', ne: 'सामाजिक योगदान', en: 'Social Impact', icon: <HeartHandshake className="w-4 h-4" /> },
    { id: 'plans', ne: 'सदस्यता योजना र भुक्तानी', en: 'Subscriptions', icon: <CreditCard className="w-4 h-4" /> },
    { id: 'marketplace', ne: 'प्लेटफर्म र अनुगमन', en: 'Platform & Monitor', icon: <Globe className="w-4 h-4" /> },
    { id: 'users', ne: 'प्रयोगकर्ता व्यवस्थापन', en: 'Users & Roles', icon: <Users className="w-4 h-4" /> },
    { id: 'logs', ne: 'अडिट, SMS र सहायता', en: 'Logs & Support', icon: <Activity className="w-4 h-4" /> },
  ];

  const handleDecision = async (coopId: string, status: string, reason = '') => {
    const res = await apiFetch(`/api/admin/cooperatives/${coopId}/decision`, {
      method: 'POST',
      body: JSON.stringify({ status, reason }),
    });
    if (!res.ok) {
      toast.error(res.error || 'कार्य असफल भयो।');
      return;
    }
    toast.success(lang === 'ne' ? `सहकारी स्थिति "${status}" मा अद्यावधिक भयो।` : `Cooperative marked ${status}`);
    await loadTab('cooperatives');
  };

  const handleCoopAiReview = async (coopId: string) => {
    setAiReviewBusyId(coopId);
    const res = await apiFetch<{
      review: { riskLevel: 'low' | 'medium' | 'high'; summary: string; checks: string[]; missingOrAttention: string[] };
    }>(`/api/admin/cooperatives/${coopId}/ai-review`, {
      method: 'POST',
      body: JSON.stringify({ language: lang }),
    });
    setAiReviewBusyId(null);
    if (!res.ok) {
      toast.error(res.error || (lang === 'ne' ? 'AI समीक्षा असफल भयो।' : 'AI Pre-Check failed.'));
      return;
    }
    if (res.data?.review) {
      setAiReviewsByCoop((prev) => ({ ...prev, [coopId]: res.data.review }));
    }
  };

  const openDecisionConfirm = (coop: Record<string, unknown>, status: 'approved' | 'rejected' | 'suspended') => {
    const coopName = lang === 'ne' ? String(coop.name_ne || '') : String(coop.name_en || '');
    const config = {
      approved: {
        title: lang === 'ne' ? 'सहकारी स्वीकृत र सक्रिय गर्नुहोस्' : 'Approve Cooperative',
        description:
          lang === 'ne'
            ? `"${coopName}" लाई स्वीकृत गरी परीक्षण/सक्रिय पसलका रूपमा प्रकाशित गर्नुहुन्छ?`
            : `Approve "${coopName}" and publish its cooperative store?`,
        confirmLabel: lang === 'ne' ? 'स्वीकृत गर्नुहोस्' : 'Approve & Activate',
        variant: 'default' as const,
        defaultReason: 'Documents verified',
      },
      rejected: {
        title: lang === 'ne' ? 'सहकारी दर्ता अस्वीकृत गर्नुहोस्' : 'Reject Cooperative Application',
        description:
          lang === 'ne'
            ? `"${coopName}" को दर्ता अनुरोध अस्वीकृत गर्नुहोस् र कारण उल्लेख गर्नुहोस्।`
            : `Reject "${coopName}" and record a clear reason.`,
        confirmLabel: lang === 'ne' ? 'अस्वीकृत गर्नुहोस्' : 'Reject',
        variant: 'destructive' as const,
        defaultReason: 'Incomplete registration documents',
      },
      suspended: {
        title: lang === 'ne' ? 'सहकारी निलम्बन गर्नुहोस्' : 'Suspend Cooperative Store',
        description:
          lang === 'ne'
            ? `"${coopName}" निलम्बन गर्दा यसको पसल सार्वजनिक बजारबाट अस्थायी रूपमा हट्नेछ।`
            : `Suspending "${coopName}" temporarily hides its store from the public marketplace.`,
        confirmLabel: lang === 'ne' ? 'निलम्बन गर्नुहोस्' : 'Suspend',
        variant: 'destructive' as const,
        defaultReason: 'Policy or verification review',
      },
    }[status];

    setConfirmState({
      open: true,
      title: config.title,
      description: config.description,
      confirmLabel: config.confirmLabel,
      variant: config.variant,
      requireReason: true,
      reasonLabel: lang === 'ne' ? 'टिप्पणी / कारण' : 'Decision Reason',
      reasonPlaceholder: lang === 'ne' ? 'कारण लेख्नुहोस्...' : 'Enter reason...',
      defaultReason: config.defaultReason,
      onConfirm: async (reason) => {
        await handleDecision(String(coop.id), status, reason || config.defaultReason);
      },
    });
  };

  const runConfirmAction = async (reason?: string) => {
    if (!confirmState) return;
    setConfirmLoading(true);
    try {
      await confirmState.onConfirm(reason);
      setConfirmState(null);
    } finally {
      setConfirmLoading(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <aside className="lg:col-span-3 bg-white border border-[#E5E7EB] rounded-xl p-4 space-y-4">
        <div className="pb-3 border-b border-[#E5E7EB] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs text-[#0F6B46] font-semibold">SaaS Super Admin</p>
            <p className="font-semibold text-sm text-[#18181B] truncate">{user.full_name}</p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={loadingTab}
              onClick={() => loadTab(tab)}
              title={lang === 'ne' ? 'ताजा गर्नुहोस्' : 'Refresh'}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingTab ? 'animate-spin' : ''}`} />
            </Button>
          </div>
        </div>
        <nav className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-1 gap-1">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium cursor-pointer text-left ${
                tab === item.id ? 'bg-[#0C2E22] text-white' : 'text-[#1F2937] hover:bg-[#F3F4F6]'
              }`}
            >
              {item.icon}
              <span className="truncate">{lang === 'ne' ? item.ne : item.en}</span>
            </button>
          ))}
        </nav>

        <div className="pt-3 border-t border-[#E5E7EB] space-y-1.5">
          <p className="px-2 text-xs font-semibold uppercase tracking-wider text-[#4B5563]">
            {lang === 'ne' ? 'प्रणाली मर्मत (System Maintenance)' : 'System Maintenance'}
          </p>
          <button
            type="button"
            onClick={() => setTab('maintenance')}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium cursor-pointer text-left ${
              tab === 'maintenance' ? 'bg-[#0F6B46] text-white' : 'text-[#1F2937] hover:bg-[#F3F4F6]'
            }`}
          >
            <Database className="w-4 h-4 shrink-0" />
            <span className="truncate">
              {lang === 'ne' ? 'डाटा सफाई र मर्मत' : 'Data Cleanup & Maintenance'}
            </span>
          </button>
        </div>

        <div className="pt-3 border-t border-[#E5E7EB]">
          <button
            type="button"
            onClick={logout}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-[#1F2937] hover:bg-red-50 hover:text-[#B91C1C] transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>{lang === 'ne' ? 'बाहिर निस्कनुहोस् (Sign Out)' : 'Sign Out'}</span>
          </button>
        </div>
      </aside>

      <div className="lg:col-span-9 space-y-6">
        {/* OVERVIEW */}
        {tab === 'overview' && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <button
                type="button"
                onClick={() => setTab('cooperatives')}
                className="text-left bg-white border border-[#E5E7EB] rounded-xl p-4 hover:border-[#18181B]/40 transition-colors cursor-pointer"
              >
                <p className="text-xs text-[#1F2937]">{lang === 'ne' ? 'जम्मा संस्था तथा समूह' : 'Total Organizations'}</p>
                <p className="text-2xl font-bold tabular-nums mt-1">
                  {lang === 'ne' ? toNepaliDigits(coopCounts.total || 0) : coopCounts.total || 0}
                </p>
                <p className="text-xs text-[#0F6B46] mt-1 tabular-nums">
                  {lang === 'ne'
                    ? `स्वीकृत: ${toNepaliDigits(coopCounts.approved || 0)} · प्रतीक्षारत: ${toNepaliDigits(coopCounts.pending || 0)}`
                    : `Approved: ${coopCounts.approved || 0} · Pending: ${coopCounts.pending || 0}`}
                </p>
              </button>

              <button
                type="button"
                onClick={() => setTab('marketplace')}
                className="text-left bg-white border border-[#E5E7EB] rounded-xl p-4 hover:border-[#18181B]/40 transition-colors cursor-pointer"
              >
                <p className="text-xs text-[#1F2937]">{lang === 'ne' ? 'बजार कारोबार (GMV)' : 'Marketplace GMV'}</p>
                <p className="text-xl font-bold tabular-nums mt-1">{formatNPR(mStats.gmv_npr || 0, lang)}</p>
                <p className="text-xs text-[#1F2937] mt-1 tabular-nums">
                  {lang === 'ne'
                    ? `अर्डर: ${toNepaliDigits(mStats.total_orders || 0)} (अतिथि: ${toNepaliDigits(mStats.guest_orders || 0)})`
                    : `Orders: ${mStats.total_orders || 0} (Guest: ${mStats.guest_orders || 0})`}
                </p>
              </button>

              <button
                type="button"
                onClick={() => setTab('plans')}
                className="text-left bg-white border border-[#E5E7EB] rounded-xl p-4 hover:border-[#18181B]/40 transition-colors cursor-pointer"
              >
                <p className="text-xs text-[#1F2937]">{lang === 'ne' ? 'मासिक आवर्ती राजस्व (MRR)' : 'Monthly Recurring Revenue'}</p>
                <p className="text-xl font-bold text-[#0F6B46] tabular-nums mt-1">
                  {formatNPR(Number(overview?.mrrNpr || 0), lang)}
                </p>
                <p className="text-xs text-[#1F2937] mt-1 tabular-nums">
                  {lang === 'ne'
                    ? `सक्रिय सदस्यता: ${toNepaliDigits(subCounts.active_subs || 0)}`
                    : `Active Subs: ${subCounts.active_subs || 0}`}
                </p>
              </button>

              <button
                type="button"
                onClick={() => setTab('marketplace')}
                className="text-left bg-white border border-[#E5E7EB] rounded-xl p-4 hover:border-[#18181B]/40 transition-colors cursor-pointer"
              >
                <p className="text-xs text-[#1F2937]">{lang === 'ne' ? 'कुल उत्पादन र क्रेता' : 'Products & Buyers'}</p>
                <p className="text-2xl font-bold tabular-nums mt-1">
                  {lang === 'ne' ? toNepaliDigits(mStats.total_products || 0) : mStats.total_products || 0}
                </p>
                <p className="text-xs text-[#1F2937] mt-1 tabular-nums">
                  {lang === 'ne'
                    ? `दर्ता क्रेता: ${toNepaliDigits(mStats.registered_buyers || 0)}`
                    : `Buyers: ${mStats.registered_buyers || 0}`}
                </p>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="bg-white border border-[#E5E7EB] rounded-xl p-4 text-xs space-y-1">
                <p className="text-[#4B5563] font-medium">Supabase PostgreSQL</p>
                <p className={`font-semibold ${diagStatus?.supabase?.connected ? 'text-[#0F6B46]' : 'text-[#1F2937]'}`}>
                  {diagStatus?.supabase ? diagStatus.supabase.message : lang === 'ne' ? 'जाँच हुँदै...' : 'Checking...'}
                </p>
              </div>
              <div className="bg-white border border-[#E5E7EB] rounded-xl p-4 text-xs space-y-1">
                <p className="text-[#4B5563] font-medium">Akash SMS Gateway</p>
                <p className={`font-semibold ${overview?.smsConfigured ? 'text-[#0F6B46]' : 'text-amber-700'}`}>
                  {overview?.smsConfigured
                    ? lang === 'ne'
                      ? 'सक्रिय (Env कन्फिगर गरिएको)'
                      : 'Configured (Server Env)'
                    : lang === 'ne'
                    ? 'कन्फिगर नगरिएको'
                    : 'Unconfigured (Env Key Required)'}
                </p>
              </div>
              <div className="bg-white border border-[#E5E7EB] rounded-xl p-4 text-xs space-y-1">
                <p className="text-[#4B5563] font-medium">Gemini AI Product Assistant</p>
                <p className={`font-semibold ${diagStatus?.gemini?.configured ? 'text-[#0F6B46]' : 'text-amber-700'}`}>
                  {diagStatus?.gemini?.configured
                    ? `Configured (${diagStatus.gemini.model})`
                    : lang === 'ne'
                    ? `कन्फिगर नगरिएको (${diagStatus?.gemini?.model || 'GEMINI_API_KEY'})`
                    : `Unconfigured (${diagStatus?.gemini?.model || 'GEMINI_API_KEY needed'})`}
                </p>
              </div>
            </div>

            <div className="bg-[#0C2E22] text-white rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <h2 className="text-sm font-bold text-white flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-[#DDA638]" />
                  {lang === 'ne' ? 'विस्तृत प्लेटफर्म इनसाइट्स तयार छ' : 'Detailed Platform Insights Available'}
                </h2>
                <p className="text-xs text-white/80">
                  {lang === 'ne'
                    ? 'भ्यु, सेयर क्लिक, कारोबार प्रवृत्ति, शीर्ष पसल/उत्पादन, जिल्ला वितरण र सामाजिक पहुँच हेर्नुहोस्।'
                    : 'Track views, share clicks, GMV trends, top shops/products, districts, and social reach.'}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                onClick={() => setTab('insights')}
                className="bg-[#DDA638] text-[#0C2E22] hover:bg-[#e5b34c] font-semibold shrink-0"
              >
                {lang === 'ne' ? 'इनसाइट्स खोल्नुहोस् →' : 'Open Insights →'}
              </Button>
            </div>

            <AdminAiOpsDigestPanel lang={lang} />

            <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold text-sm">
                  {lang === 'ne' ? 'हालैका प्रशासनिक गतिविधि' : 'Recent Platform Audit Activity'}
                </h2>
                <button
                  type="button"
                  onClick={() => setTab('logs')}
                  className="text-xs text-[#0F6B46] hover:underline cursor-pointer"
                >
                  {lang === 'ne' ? 'सबै लग हेर्नुहोस्' : 'View Full Logs'}
                </button>
              </div>
              <div className="divide-y divide-[#F3F4F6] text-xs">
                {((overview?.recentAudits as Array<Record<string, unknown>>) || []).length === 0 ? (
                  <p className="py-4 text-[#4B5563]">{lang === 'ne' ? 'हाल कुनै अडिट लग छैन।' : 'No recent audit events.'}</p>
                ) : (
                  ((overview?.recentAudits as Array<Record<string, unknown>>) || []).map((a) => (
                    <div key={String(a.id)} className="py-2.5 flex justify-between gap-2">
                      <span>
                        <strong className="font-mono">{String(a.action)}</strong> · {String(a.entity_type)} (
                        {String(a.actor_name || 'System')})
                      </span>
                      <span className="text-[#4B5563] tabular-nums shrink-0">{formatDateBS(String(a.created_at), lang)}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* COOPERATIVES & ORGANIZATIONS ADMIN */}
        {tab === 'cooperatives' && (
          <div className="space-y-4">
            <div className="bg-white border border-[#E5E7EB] rounded-xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Input
                value={orgSearch}
                onChange={(e) => setOrgSearch(e.target.value)}
                placeholder={lang === 'ne' ? 'संस्था नाम, जिल्ला, उत्पादन वा दर्ता नं. खोज्नुहोस्...' : 'Search organization, district, product, reg #...'}
              />
              <Select value={orgTypeFilter} onChange={(e) => setOrgTypeFilter(e.target.value)}>
                <option value="">{lang === 'ne' ? 'सबै १५ संस्था/समूह वर्ग' : 'All 15 Organization Categories'}</option>
                {PRIMARY_ORG_TYPES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {lang === 'ne' ? item.ne : item.en}
                  </option>
                ))}
              </Select>
              <Select value={orgStatusFilter} onChange={(e) => setOrgStatusFilter(e.target.value)}>
                <option value="">{lang === 'ne' ? 'सबै स्वीकृति स्थिति' : 'All Statuses'}</option>
                <option value="pending_review">{labelFor(STATUS_LABELS, 'pending_review', lang)}</option>
                <option value="approved">{labelFor(STATUS_LABELS, 'approved', lang)}</option>
                <option value="suspended">{labelFor(STATUS_LABELS, 'suspended', lang)}</option>
                <option value="rejected">{labelFor(STATUS_LABELS, 'rejected', lang)}</option>
              </Select>
            </div>

            {cooperatives.length === 0 ? (
              <div className="bg-white border border-[#E5E7EB] rounded-xl p-8 text-center text-sm text-[#4B5563]">
                {loadingTab
                  ? lang === 'ne'
                    ? 'संस्था तथा समूह विवरण लोड हुँदैछ...'
                    : 'Loading organizations...'
                  : lang === 'ne'
                  ? 'कुनै संस्था वा समूह दर्ता भेटिएन।'
                  : 'No organizations found.'}
              </div>
            ) : (
              cooperatives
                .filter((c) => {
                  if (orgTypeFilter && String(c.cooperative_type) !== orgTypeFilter) return false;
                  if (orgStatusFilter && String(c.status) !== orgStatusFilter) return false;
                  const s = orgSearch.trim();
                  if (!s) return true;
                  return (
                    scoreSmartMatch(s, [
                      { text: String(c.name_ne || ''), weight: 1.4 },
                      { text: String(c.name_en || ''), weight: 1.4 },
                      { text: String(c.district || ''), weight: 1.3 },
                      { text: String(c.municipality || ''), weight: 1.0 },
                      { text: String(c.registration_number || ''), weight: 1.2 },
                      { text: String(c.products_summary || ''), weight: 1.2 },
                      { text: String(c.production_capacity || ''), weight: 0.8 },
                      { text: String(c.authorized_rep_name || ''), weight: 0.9 },
                    ]) > 0
                  );
                })
                .map((c) => (
                <div key={String(c.id)} className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-mono text-[#4B5563]">
                        {[
                          c.registration_number ? String(c.registration_number) : lang === 'ne' ? 'दर्ता नं. बाँकी' : 'Reg No. Pending',
                          labelFor(COOP_TYPES, String(c.cooperative_type || ''), lang),
                          [c.district, c.province].filter(Boolean).join(', ') || (lang === 'ne' ? 'ठेगाना बाँकी' : 'Address Pending'),
                        ].join(' · ')}
                      </p>
                      <h3 className="text-base font-bold text-[#18181B]">
                        {lang === 'ne' ? String(c.name_ne) : String(c.name_en)}
                      </h3>
                      <p className="text-xs text-[#1F2937]">
                        Rep:{' '}
                        {c.authorized_rep_name
                          ? `${String(c.authorized_rep_name)}${c.authorized_rep_designation ? ` (${String(c.authorized_rep_designation)})` : ''}`
                          : lang === 'ne'
                          ? 'प्रोफाइल बाँकी'
                          : 'Pending'}{' '}
                        · {String(c.contact_phone)}
                        {c.contact_email ? ` · ${String(c.contact_email)}` : ''}
                      </p>
                      {Boolean(c.products_summary || c.production_capacity) && (
                        <p className="text-xs text-[#4B5563] mt-0.5">
                          {c.products_summary ? `${String(c.products_summary)}` : ''}
                          {c.production_capacity ? ` · ${lang === 'ne' ? 'क्षमता' : 'Capacity'}: ${String(c.production_capacity)}` : ''}
                        </p>
                      )}
                    </div>
                    <div className="text-right space-y-1">
                      <span className="text-xs font-bold text-[#0F6B46]">
                        {labelFor(STATUS_LABELS, String(c.status), lang)}
                      </span>
                      <p className="text-xs text-[#1F2937]">
                        {c.plan_name_en ? `Plan: ${String(c.plan_name_en)}` : 'No active plan'}
                        {c.subscription_status ? ` (${String(c.subscription_status)})` : ''}
                      </p>
                    </div>
                  </div>

                  {/* Documents */}
                  {((c.documents as Array<Record<string, unknown>>) || []).length > 0 && (
                    <div className="flex flex-wrap gap-2 text-xs">
                      {((c.documents as Array<Record<string, unknown>>) || []).map((d) => (
                        <a
                          key={String(d.id)}
                          href={String(d.file_url)}
                          target="_blank"
                          rel="noreferrer"
                          className="px-2.5 py-1 rounded border border-[#E5E7EB] bg-[#FAFAFA] hover:underline"
                        >
                          {String(d.file_name)} ({String(d.verified_status)})
                        </a>
                      ))}
                    </div>
                  )}

                  {aiReviewsByCoop[String(c.id)] && (() => {
                    const rv = aiReviewsByCoop[String(c.id)];
                    const riskColor =
                      rv.riskLevel === 'high'
                        ? 'text-[#B91C1C] bg-red-50 border-red-200'
                        : rv.riskLevel === 'medium'
                        ? 'text-amber-800 bg-amber-50 border-amber-200'
                        : 'text-[#0F6B46] bg-green-50 border-green-200';
                    return (
                      <div className="p-3.5 rounded-lg bg-[#FAFAFA] border border-[#E5E7EB] space-y-2 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[#18181B] inline-flex items-center gap-1.5">
                            <Sparkles className="w-3.5 h-3.5 text-[#0F6B46]" />
                            {lang === 'ne' ? 'AI दर्ता पूर्व-जाँच (Pre-Check)' : 'AI Registration Pre-Check'}
                          </span>
                          <span className={`px-2 py-0.5 rounded border text-xs font-semibold uppercase ${riskColor}`}>
                            {lang === 'ne' ? `जोखिम: ${rv.riskLevel}` : `Risk: ${rv.riskLevel}`}
                          </span>
                        </div>
                        <p className="text-[#1F2937] leading-relaxed">{rv.summary}</p>
                        {rv.checks.length > 0 && (
                          <div className="text-[#0F6B46] space-y-0.5">
                            {rv.checks.map((chk, idx) => (
                              <p key={idx}>✓ {chk}</p>
                            ))}
                          </div>
                        )}
                        {rv.missingOrAttention.length > 0 && (
                          <div className="text-amber-800 space-y-0.5">
                            {rv.missingOrAttention.map((attn, idx) => (
                              <p key={idx}>! {attn}</p>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#F3F4F6]">
                    <Button size="sm" variant="outline" onClick={() => setSelectedCoop(c)}>
                      <Eye className="w-3.5 h-3.5 mr-1" />
                      {lang === 'ne' ? 'विवरण हेर्नुहोस्' : 'View Details'}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={aiReviewBusyId === String(c.id)}
                      onClick={() => handleCoopAiReview(String(c.id))}
                    >
                      {aiReviewBusyId === String(c.id) ? (
                        <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5 mr-1 text-[#0F6B46]" />
                      )}
                      {lang === 'ne' ? 'AI पूर्व-जाँच' : 'AI Pre-Check'}
                    </Button>
                    {Boolean(c.slug && c.is_published) && (
                      <Button size="sm" variant="ghost" onClick={() => navigate(`/store/${String(c.slug)}`)}>
                        {lang === 'ne' ? 'पसल हेर्नुहोस्' : 'Visit Store'}
                      </Button>
                    )}
                    {c.status !== 'approved' && (
                      <Button size="sm" onClick={() => openDecisionConfirm(c, 'approved')}>
                        {c.status === 'suspended'
                          ? lang === 'ne'
                            ? 'पुनः सक्रिय गर्नुहोस्'
                            : 'Reactivate'
                          : c.status === 'pending_review'
                          ? lang === 'ne'
                            ? 'प्रमाणित ब्याज दिनुहोस्'
                            : 'Grant Verified Badge'
                          : lang === 'ne'
                          ? 'स्वीकृत गर्नुहोस्'
                          : 'Approve & Activate Trial'}
                      </Button>
                    )}
                    {c.status === 'pending_review' && (
                      <Button size="sm" variant="outline" onClick={() => openDecisionConfirm(c, 'rejected')}>
                        {lang === 'ne' ? 'अस्वीकृत' : 'Reject'}
                      </Button>
                    )}
                    {c.status === 'approved' && (
                      <Button size="sm" variant="outline" onClick={() => openDecisionConfirm(c, 'suspended')}>
                        {lang === 'ne' ? 'निलम्बन गर्नुहोस्' : 'Suspend'}
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const defaultPlanId = String(c.plan_id || plansData.plans[0]?.id || '');
                        setAssignForm({ planId: defaultPlanId, billingCycle: 'monthly', extendDays: '30' });
                        setAssignSubCoop(c);
                      }}
                    >
                      {lang === 'ne' ? 'सदस्यता दिनुहोस्' : 'Assign Plan'}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        const res = await apiFetch(`/api/admin/cooperatives/${c.id}/featured`, {
                          method: 'PATCH',
                          body: JSON.stringify({ isFeatured: !c.is_featured }),
                        });
                        if (!res.ok) return toast.error(res.error || 'Failed to update featured state');
                        toast.success(lang === 'ne' ? 'विशेष पसल स्थिति अद्यावधिक भयो' : 'Featured status updated');
                        loadTab('cooperatives');
                      }}
                    >
                      {c.is_featured
                        ? lang === 'ne'
                          ? 'विशेषबाट हटाउनुहोस्'
                          : 'Unfeature'
                        : lang === 'ne'
                        ? 'विशेष पसल बनाउनुहोस्'
                        : 'Feature Store'}
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'outreach' && <AdminOutreachTab />}

        {tab === 'b2b' && <AdminB2BMonitorTab />}

        {/* PLANS & BILLING */}
        {tab === 'plans' && (
          <div className="space-y-6">
            <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-semibold text-base text-[#18181B]">
                    {lang === 'ne' ? 'उपलब्ध सदस्यता योजनाहरू' : 'Configured Subscription Plans'}
                  </h2>
                  <p className="text-xs text-[#4B5563] mt-0.5">
                    {lang === 'ne'
                      ? 'प्रत्येक योजना सम्पादन गर्न, सक्रिय/निष्क्रिय बनाउन वा प्रयोगमा नभएको योजना हटाउन सकिन्छ।'
                      : 'Edit pricing and limits, toggle availability, or delete unused plans.'}
                  </p>
                </div>
                <span className="text-xs font-medium text-[#1F2937] tabular-nums">
                  {lang === 'ne'
                    ? `जम्मा ${toNepaliDigits(plansData.plans.length)} योजना`
                    : `${plansData.plans.length} plans`}
                </span>
              </div>

              {plansData.plans.length === 0 ? (
                <p className="text-sm text-[#4B5563]">{lang === 'ne' ? 'कुनै योजना छैन।' : 'No plans configured.'}</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 text-xs">
                  {plansData.plans.map((p) => {
                    const isActive = p.is_active !== false;
                    const planId = String(p.id);
                    const displayTitle = lang === 'ne' ? String(p.name_ne) : String(p.name_en);
                    const displayDesc = lang === 'ne' ? String(p.description_ne || '') : String(p.description_en || '');
                    return (
                      <div
                        key={planId}
                        className={`border rounded-xl p-4 flex flex-col justify-between gap-3 transition-colors ${
                          isActive
                            ? 'border-[#E5E7EB] bg-[#FAFAFA]'
                            : 'border-[#E5E7EB] bg-[#F3F4F6]/60 opacity-80'
                        }`}
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <strong className="text-sm font-bold text-[#18181B] block truncate">
                                {displayTitle}
                              </strong>
                              <span className="font-mono text-xs text-[#4B5563]">
                                {String(p.code)} · #{String(p.sort_order ?? 0)}
                              </span>
                            </div>
                            <span
                              className={`text-xs font-semibold shrink-0 ${
                                isActive ? 'text-[#0F6B46]' : 'text-[#9A6008]'
                              }`}
                            >
                              {isActive
                                ? lang === 'ne'
                                  ? 'सक्रिय'
                                  : 'Active'
                                : lang === 'ne'
                                ? 'निष्क्रिय'
                                : 'Inactive'}
                            </span>
                          </div>
                          {displayDesc && (
                            <p className="text-xs text-[#1F2937] line-clamp-2 leading-relaxed">{displayDesc}</p>
                          )}
                          <p className="text-sm font-semibold text-[#18181B] tabular-nums pt-1">
                            {formatNPR(Number(p.monthly_price_npr || 0), lang)} / {lang === 'ne' ? 'महिना' : 'mo'}
                            <span className="text-[#4B5563] font-normal"> · </span>
                            {formatNPR(Number(p.annual_price_npr || 0), lang)} / {lang === 'ne' ? 'वर्ष' : 'yr'}
                          </p>
                          <p className="text-xs text-[#1F2937] tabular-nums">
                            {lang === 'ne'
                              ? `उत्पादन: ${toNepaliDigits(Number(p.max_products || 0))} · कर्मचारी: ${toNepaliDigits(Number(p.max_staff || 0))} · स्टोरेज: ${toNepaliDigits(Number(p.max_storage_mb || 250))} MB`
                              : `Products: ${String(p.max_products)} · Staff: ${String(p.max_staff)} · Storage: ${String(p.max_storage_mb ?? 250)} MB`}
                          </p>
                          <p className="text-xs text-[#4B5563] tabular-nums">
                            {lang === 'ne'
                              ? `परीक्षण: ${toNepaliDigits(Number(p.trial_days || 0))} दिन · छुट: ${toNepaliDigits(Number(p.discount_percent || 0))}%`
                              : `Trial: ${String(p.trial_days ?? 0)} days · Discount: ${String(p.discount_percent ?? 0)}%`}
                          </p>
                        </div>

                        <div className="pt-2.5 border-t border-[#E5E7EB] flex flex-wrap items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              setEditingPlan({
                                id: planId,
                                code: String(p.code || ''),
                                nameNe: String(p.name_ne || ''),
                                nameEn: String(p.name_en || ''),
                                descriptionNe: String(p.description_ne || ''),
                                descriptionEn: String(p.description_en || ''),
                                monthlyPriceNpr: String(p.monthly_price_npr ?? 0),
                                annualPriceNpr: String(p.annual_price_npr ?? 0),
                                discountPercent: String(p.discount_percent ?? 0),
                                trialDays: String(p.trial_days ?? 0),
                                maxProducts: String(p.max_products ?? 25),
                                maxStaff: String(p.max_staff ?? 2),
                                maxStorageMb: String(p.max_storage_mb ?? 250),
                                sortOrder: String(p.sort_order ?? 0),
                                isActive,
                              })
                            }
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>{lang === 'ne' ? 'सम्पादन' : 'Edit'}</span>
                          </Button>

                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={togglingPlanId === planId}
                            onClick={async () => {
                              setTogglingPlanId(planId);
                              try {
                                const res = await apiFetch(`/api/admin/plans/${planId}`, {
                                  method: 'PATCH',
                                  body: JSON.stringify({ isActive: !isActive }),
                                });
                                if (!res.ok) {
                                  toast.error(res.error || (lang === 'ne' ? 'अवस्था परिवर्तन गर्न सकिएन' : 'Failed to update plan status'));
                                  return;
                                }
                                toast.success(
                                  !isActive
                                    ? lang === 'ne'
                                      ? 'योजना सक्रिय गरियो'
                                      : 'Plan activated'
                                    : lang === 'ne'
                                    ? 'योजना निष्क्रिय गरियो'
                                    : 'Plan deactivated'
                                );
                                loadTab('plans');
                              } finally {
                                setTogglingPlanId(null);
                              }
                            }}
                          >
                            {togglingPlanId === planId ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Power className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {isActive
                                ? lang === 'ne'
                                  ? 'निष्क्रिय'
                                  : 'Deactivate'
                                : lang === 'ne'
                                ? 'सक्रिय'
                                : 'Activate'}
                            </span>
                          </Button>

                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="text-[#DC2626] hover:bg-red-50 hover:border-red-200 ml-auto"
                            onClick={() =>
                              setConfirmState({
                                open: true,
                                title: lang === 'ne' ? 'सदस्यता योजना हटाउनुहोस्' : 'Delete Subscription Plan',
                                description:
                                  lang === 'ne'
                                    ? `"${displayTitle}" (${String(p.code)}) हटाउनुहुन्छ? यदि यो कुनै सदस्यतामा प्रयोग भएको छ भने हटाउनुको सट्टा निष्क्रिय बनाउनु पर्नेछ।`
                                    : `Delete "${displayTitle}" (${String(p.code)})? Plans referenced by subscriptions cannot be deleted.`,
                                confirmLabel: lang === 'ne' ? 'हटाउनुहोस्' : 'Delete',
                                variant: 'destructive',
                                onConfirm: async () => {
                                  const res = await apiFetch(`/api/admin/plans/${planId}`, { method: 'DELETE' });
                                  if (!res.ok) {
                                    toast.error(res.error || (lang === 'ne' ? 'योजना हटाउन सकिएन' : 'Failed to delete plan'));
                                    return;
                                  }
                                  toast.success(lang === 'ne' ? 'योजना हटाइयो' : 'Plan deleted');
                                  loadTab('plans');
                                },
                              })
                            }
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span className="sr-only">{lang === 'ne' ? 'हटाउनुहोस्' : 'Delete'}</span>
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {editingPlan && (
              <div
                className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
                onClick={() => !savingPlan && setEditingPlan(null)}
                role="dialog"
                aria-modal="true"
              >
                <form
                  onClick={(e) => e.stopPropagation()}
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setSavingPlan(true);
                    try {
                      const r = await apiFetch(`/api/admin/plans/${editingPlan.id}`, {
                        method: 'PATCH',
                        body: JSON.stringify({
                          nameNe: editingPlan.nameNe,
                          nameEn: editingPlan.nameEn,
                          descriptionNe: editingPlan.descriptionNe,
                          descriptionEn: editingPlan.descriptionEn,
                          monthlyPriceNpr: editingPlan.monthlyPriceNpr,
                          annualPriceNpr: editingPlan.annualPriceNpr,
                          discountPercent: editingPlan.discountPercent,
                          trialDays: editingPlan.trialDays,
                          maxProducts: editingPlan.maxProducts,
                          maxStaff: editingPlan.maxStaff,
                          maxStorageMb: editingPlan.maxStorageMb,
                          sortOrder: editingPlan.sortOrder,
                          isActive: editingPlan.isActive,
                        }),
                      });
                      if (!r.ok) {
                        toast.error(r.error || (lang === 'ne' ? 'योजना अद्यावधिक गर्न सकिएन' : 'Failed to update plan'));
                        return;
                      }
                      toast.success(lang === 'ne' ? 'सदस्यता योजना अद्यावधिक भयो' : 'Subscription plan updated');
                      setEditingPlan(null);
                      loadTab('plans');
                    } finally {
                      setSavingPlan(false);
                    }
                  }}
                  className="bg-white border border-[#E5E7EB] rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-xl"
                >
                  <div className="flex items-start justify-between gap-3 border-b border-[#E5E7EB] pb-3">
                    <div>
                      <h3 className="font-semibold text-base text-[#18181B]">
                        {lang === 'ne' ? 'सदस्यता योजना सम्पादन गर्नुहोस्' : 'Edit Subscription Plan'}
                      </h3>
                      <p className="text-xs font-mono text-[#4B5563] mt-0.5">{editingPlan.code}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditingPlan(null)}
                      className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-[#4B5563] hover:bg-[#F3F4F6] cursor-pointer"
                      aria-label="Close"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <label className="space-y-1">
                      <span className="font-medium text-[#1F2937]">{lang === 'ne' ? 'नेपाली नाम *' : 'Nepali Name *'}</span>
                      <Input
                        required
                        value={editingPlan.nameNe}
                        onChange={(e) => setEditingPlan({ ...editingPlan, nameNe: e.target.value })}
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-medium text-[#1F2937]">{lang === 'ne' ? 'अंग्रेजी नाम *' : 'English Name *'}</span>
                      <Input
                        required
                        value={editingPlan.nameEn}
                        onChange={(e) => setEditingPlan({ ...editingPlan, nameEn: e.target.value })}
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-medium text-[#1F2937]">{lang === 'ne' ? 'विवरण (नेपाली)' : 'Description (Nepali)'}</span>
                      <Input
                        value={editingPlan.descriptionNe}
                        onChange={(e) => setEditingPlan({ ...editingPlan, descriptionNe: e.target.value })}
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-medium text-[#1F2937]">{lang === 'ne' ? 'विवरण (अंग्रेजी)' : 'Description (English)'}</span>
                      <Input
                        value={editingPlan.descriptionEn}
                        onChange={(e) => setEditingPlan({ ...editingPlan, descriptionEn: e.target.value })}
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <label className="space-y-1">
                      <span className="font-medium text-[#1F2937]">{lang === 'ne' ? 'मासिक शुल्क (रु.)' : 'Monthly (NPR)'}</span>
                      <Input
                        type="number"
                        min={0}
                        value={editingPlan.monthlyPriceNpr}
                        onChange={(e) => setEditingPlan({ ...editingPlan, monthlyPriceNpr: e.target.value })}
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-medium text-[#1F2937]">{lang === 'ne' ? 'वार्षिक शुल्क (रु.)' : 'Annual (NPR)'}</span>
                      <Input
                        type="number"
                        min={0}
                        value={editingPlan.annualPriceNpr}
                        onChange={(e) => setEditingPlan({ ...editingPlan, annualPriceNpr: e.target.value })}
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-medium text-[#1F2937]">{lang === 'ne' ? 'छुट (%)' : 'Discount (%)'}</span>
                      <Input
                        type="number"
                        min={0}
                        max={100}
                        value={editingPlan.discountPercent}
                        onChange={(e) => setEditingPlan({ ...editingPlan, discountPercent: e.target.value })}
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-medium text-[#1F2937]">{lang === 'ne' ? 'परीक्षण दिन' : 'Trial Days'}</span>
                      <Input
                        type="number"
                        min={0}
                        value={editingPlan.trialDays}
                        onChange={(e) => setEditingPlan({ ...editingPlan, trialDays: e.target.value })}
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-medium text-[#1F2937]">{lang === 'ne' ? 'अधिकतम उत्पादन' : 'Max Products'}</span>
                      <Input
                        type="number"
                        min={1}
                        value={editingPlan.maxProducts}
                        onChange={(e) => setEditingPlan({ ...editingPlan, maxProducts: e.target.value })}
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-medium text-[#1F2937]">{lang === 'ne' ? 'अधिकतम कर्मचारी' : 'Max Staff'}</span>
                      <Input
                        type="number"
                        min={1}
                        value={editingPlan.maxStaff}
                        onChange={(e) => setEditingPlan({ ...editingPlan, maxStaff: e.target.value })}
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-medium text-[#1F2937]">{lang === 'ne' ? 'स्टोरेज (MB)' : 'Storage (MB)'}</span>
                      <Input
                        type="number"
                        min={50}
                        value={editingPlan.maxStorageMb}
                        onChange={(e) => setEditingPlan({ ...editingPlan, maxStorageMb: e.target.value })}
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-medium text-[#1F2937]">{lang === 'ne' ? 'क्रम (Sort Order)' : 'Sort Order'}</span>
                      <Input
                        type="number"
                        value={editingPlan.sortOrder}
                        onChange={(e) => setEditingPlan({ ...editingPlan, sortOrder: e.target.value })}
                      />
                    </label>
                  </div>

                  <label className="flex items-center gap-2 text-sm text-[#18181B] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingPlan.isActive}
                      onChange={(e) => setEditingPlan({ ...editingPlan, isActive: e.target.checked })}
                      className="h-4 w-4 accent-[#0F6B46] cursor-pointer"
                    />
                    <span>{lang === 'ne' ? 'सक्रिय (सार्वजनिक योजना सूचीमा देखाउनुहोस्)' : 'Active (show publicly on pricing and registration)'}</span>
                  </label>

                  <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#E5E7EB]">
                    <Button type="button" variant="outline" onClick={() => setEditingPlan(null)} disabled={savingPlan}>
                      {lang === 'ne' ? 'रद्द गर्नुहोस्' : 'Cancel'}
                    </Button>
                    <Button type="submit" disabled={savingPlan}>
                      {savingPlan && <Loader2 className="w-4 h-4 animate-spin" />}
                      <span>{lang === 'ne' ? 'परिवर्तन सुरक्षित गर्नुहोस्' : 'Save Changes'}</span>
                    </Button>
                  </div>
                </form>
              </div>
            )}

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setCreatingPlan(true);
                try {
                  const r = await apiFetch('/api/admin/plans', { method: 'POST', body: JSON.stringify(newPlan) });
                  if (!r.ok) return toast.error(r.error || 'योजना थप्न सकिएन');
                  toast.success(lang === 'ne' ? 'नयाँ सदस्यता योजना थपियो' : 'Plan created');
                  setNewPlan({
                    code: '',
                    nameNe: '',
                    nameEn: '',
                    descriptionNe: '',
                    descriptionEn: '',
                    monthlyPriceNpr: '1500',
                    annualPriceNpr: '15000',
                    discountPercent: '0',
                    trialDays: '14',
                    maxProducts: '100',
                    maxStaff: '5',
                    maxStorageMb: '500',
                    sortOrder: '10',
                  });
                  loadTab('plans');
                } finally {
                  setCreatingPlan(false);
                }
              }}
              className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-4"
            >
              <h2 className="font-semibold text-base text-[#18181B]">
                {lang === 'ne' ? 'नयाँ सदस्यता योजना थप्नुहोस्' : 'Create Configurable Plan'}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="font-medium text-[#1F2937]">{lang === 'ne' ? 'योजना कोड *' : 'Plan Code *'}</span>
                  <Input
                    required
                    placeholder="district_union"
                    value={newPlan.code}
                    onChange={(e) => setNewPlan({ ...newPlan, code: e.target.value })}
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[#1F2937]">{lang === 'ne' ? 'नेपाली नाम *' : 'Nepali Name *'}</span>
                  <Input
                    required
                    placeholder={lang === 'ne' ? 'जिल्ला संघ योजना' : 'Nepali Name'}
                    value={newPlan.nameNe}
                    onChange={(e) => setNewPlan({ ...newPlan, nameNe: e.target.value })}
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[#1F2937]">{lang === 'ne' ? 'अंग्रेजी नाम *' : 'English Name *'}</span>
                  <Input
                    required
                    placeholder="District Union"
                    value={newPlan.nameEn}
                    onChange={(e) => setNewPlan({ ...newPlan, nameEn: e.target.value })}
                  />
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="font-medium text-[#1F2937]">{lang === 'ne' ? 'विवरण (नेपाली)' : 'Description (Nepali)'}</span>
                  <Input
                    placeholder={lang === 'ne' ? 'छोटो विवरण...' : 'Short description in Nepali...'}
                    value={newPlan.descriptionNe}
                    onChange={(e) => setNewPlan({ ...newPlan, descriptionNe: e.target.value })}
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[#1F2937]">{lang === 'ne' ? 'विवरण (अंग्रेजी)' : 'Description (English)'}</span>
                  <Input
                    placeholder="Short description in English..."
                    value={newPlan.descriptionEn}
                    onChange={(e) => setNewPlan({ ...newPlan, descriptionEn: e.target.value })}
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="font-medium text-[#1F2937]">{lang === 'ne' ? 'मासिक शुल्क (रु.)' : 'Monthly (NPR)'}</span>
                  <Input
                    type="number"
                    min={0}
                    value={newPlan.monthlyPriceNpr}
                    onChange={(e) => setNewPlan({ ...newPlan, monthlyPriceNpr: e.target.value })}
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[#1F2937]">{lang === 'ne' ? 'वार्षिक शुल्क (रु.)' : 'Annual (NPR)'}</span>
                  <Input
                    type="number"
                    min={0}
                    value={newPlan.annualPriceNpr}
                    onChange={(e) => setNewPlan({ ...newPlan, annualPriceNpr: e.target.value })}
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[#1F2937]">{lang === 'ne' ? 'छुट (%)' : 'Discount (%)'}</span>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={newPlan.discountPercent}
                    onChange={(e) => setNewPlan({ ...newPlan, discountPercent: e.target.value })}
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[#1F2937]">{lang === 'ne' ? 'परीक्षण दिन' : 'Trial Days'}</span>
                  <Input
                    type="number"
                    min={0}
                    value={newPlan.trialDays}
                    onChange={(e) => setNewPlan({ ...newPlan, trialDays: e.target.value })}
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[#1F2937]">{lang === 'ne' ? 'अधिकतम उत्पादन' : 'Max Products'}</span>
                  <Input
                    type="number"
                    min={1}
                    value={newPlan.maxProducts}
                    onChange={(e) => setNewPlan({ ...newPlan, maxProducts: e.target.value })}
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[#1F2937]">{lang === 'ne' ? 'अधिकतम कर्मचारी' : 'Max Staff'}</span>
                  <Input
                    type="number"
                    min={1}
                    value={newPlan.maxStaff}
                    onChange={(e) => setNewPlan({ ...newPlan, maxStaff: e.target.value })}
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[#1F2937]">{lang === 'ne' ? 'स्टोरेज (MB)' : 'Storage (MB)'}</span>
                  <Input
                    type="number"
                    min={50}
                    value={newPlan.maxStorageMb}
                    onChange={(e) => setNewPlan({ ...newPlan, maxStorageMb: e.target.value })}
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[#1F2937]">{lang === 'ne' ? 'क्रम (Sort Order)' : 'Sort Order'}</span>
                  <Input
                    type="number"
                    value={newPlan.sortOrder}
                    onChange={(e) => setNewPlan({ ...newPlan, sortOrder: e.target.value })}
                  />
                </label>
              </div>
              <Button type="submit" disabled={creatingPlan}>
                {creatingPlan && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {creatingPlan
                    ? lang === 'ne'
                      ? 'सुरक्षित हुँदै...'
                      : 'Creating...'
                    : lang === 'ne'
                    ? 'योजना सुरक्षित गर्नुहोस्'
                    : 'Create Plan'}
                </span>
              </Button>
            </form>

            <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-3">
              <h3 className="font-semibold text-sm">
                {lang === 'ne' ? 'सदस्यता भुक्तानी प्रमाणीकरण' : 'Subscription Payment Verification'}
              </h3>
              {plansData.payments.length === 0 ? (
                <p className="text-xs text-[#4B5563]">
                  {lang === 'ne' ? 'कुनै म्यानुअल भुक्तानी अनुरोध छैन।' : 'No pending payments.'}
                </p>
              ) : (
                plansData.payments.map((pay) => (
                  <div
                    key={String(pay.id)}
                    className="flex flex-wrap items-center justify-between gap-2 py-2 border-b border-[#F3F4F6] text-xs"
                  >
                    <span>
                      <strong>{lang === 'ne' ? String(pay.cooperative_name_ne) : String(pay.cooperative_name_en)}</strong> —{' '}
                      {String(pay.plan_name_en)} ({formatNPR(Number(pay.amount_npr), lang)}) · Ref:{' '}
                      {String(pay.reference_number)}
                    </span>
                    {pay.status === 'pending' ? (
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          onClick={() =>
                            setConfirmState({
                              open: true,
                              title: lang === 'ne' ? 'भुक्तानी प्रमाणित गर्नुहोस्' : 'Verify & Activate Payment',
                              description:
                                lang === 'ne'
                                  ? `सन्दर्भ नं ${String(pay.reference_number)} प्रमाणित गरी सदस्यता सक्रिय गर्नुहुन्छ?`
                                  : `Confirm verification of reference ${String(pay.reference_number)} and activate subscription?`,
                              confirmLabel: lang === 'ne' ? 'प्रमाणित र सक्रिय' : 'Verify & Activate',
                              onConfirm: async () => {
                                const res = await apiFetch(`/api/admin/subscription-payments/${pay.id}/verify`, {
                                  method: 'POST',
                                  body: JSON.stringify({ decision: 'verified' }),
                                });
                                if (!res.ok) toast.error(res.error || 'Failed to verify payment');
                                else {
                                  toast.success(lang === 'ne' ? 'भुक्तानी प्रमाणित भयो' : 'Payment verified');
                                  await loadTab('plans');
                                }
                              },
                            })
                          }
                        >
                          {lang === 'ne' ? 'प्रमाणित र सक्रिय' : 'Verify & Activate'}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setConfirmState({
                              open: true,
                              title: lang === 'ne' ? 'भुक्तानी अस्वीकृत गर्नुहोस्' : 'Reject Subscription Payment',
                              description:
                                lang === 'ne'
                                  ? `सन्दर्भ नं ${String(pay.reference_number)} को भुक्तानी अस्वीकृत गर्नुहुन्छ?`
                                  : `Reject payment submission with reference ${String(pay.reference_number)}?`,
                              confirmLabel: lang === 'ne' ? 'अस्वीकृत गर्नुहोस्' : 'Reject',
                              variant: 'destructive',
                              onConfirm: async () => {
                                const res = await apiFetch(`/api/admin/subscription-payments/${pay.id}/verify`, {
                                  method: 'POST',
                                  body: JSON.stringify({ decision: 'rejected' }),
                                });
                                if (!res.ok) toast.error(res.error || 'Failed to reject payment');
                                else {
                                  toast.success(lang === 'ne' ? 'भुक्तानी अस्वीकृत भयो' : 'Payment rejected');
                                  await loadTab('plans');
                                }
                              },
                            })
                          }
                        >
                          {lang === 'ne' ? 'अस्वीकृत' : 'Reject'}
                        </Button>
                      </div>
                    ) : (
                      <span className="font-semibold">{labelFor(STATUS_LABELS, String(pay.status), lang)}</span>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* MARKETPLACE CONTROLS, AI MONITOR & READ-ONLY PRODUCT MONITORING */}
        {tab === 'marketplace' && (
          <div className="space-y-6">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setSavingBranding(true);
                try {
                  const res = await apiFetch('/api/admin/settings/branding', {
                    method: 'PUT',
                    body: JSON.stringify(marketCtrl.branding),
                  });
                  if (!res.ok) return toast.error(res.error || 'सेटिङ सुरक्षित गर्न सकिएन');
                  toast.success(lang === 'ne' ? 'प्लेटफर्म सेटिङ सुरक्षित भयो' : 'Branding & announcements saved');
                } finally {
                  setSavingBranding(false);
                }
              }}
              className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-3"
            >
              <h2 className="font-semibold text-sm">
                {lang === 'ne' ? 'प्लेटफर्म घोषणा तथा ब्रान्डिङ' : 'Platform Announcement Banner'}
              </h2>
              <Input
                placeholder="Nepali Announcement"
                value={String(marketCtrl.branding.announcement_ne || '')}
                onChange={(e) =>
                  setMarketCtrl({ ...marketCtrl, branding: { ...marketCtrl.branding, announcement_ne: e.target.value } })
                }
              />
              <Input
                placeholder="English Announcement"
                value={String(marketCtrl.branding.announcement_en || '')}
                onChange={(e) =>
                  setMarketCtrl({ ...marketCtrl, branding: { ...marketCtrl.branding, announcement_en: e.target.value } })
                }
              />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                <div>
                  <label className="block text-xs font-medium text-[#1F2937] mb-1">
                    {lang === 'ne' ? 'आधिकारिक सपोर्ट फोन' : 'Official Support Phone'}
                  </label>
                  <Input
                    placeholder="98XXXXXXXX"
                    value={String(marketCtrl.branding.support_phone || '')}
                    onChange={(e) =>
                      setMarketCtrl({ ...marketCtrl, branding: { ...marketCtrl.branding, support_phone: e.target.value } })
                    }
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1F2937] mb-1">
                    {lang === 'ne' ? 'आधिकारिक WhatsApp नम्बर' : 'Official WhatsApp Number'}
                  </label>
                  <Input
                    placeholder="98XXXXXXXX"
                    value={String(marketCtrl.branding.support_whatsapp || '')}
                    onChange={(e) =>
                      setMarketCtrl({ ...marketCtrl, branding: { ...marketCtrl.branding, support_whatsapp: e.target.value } })
                    }
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1F2937] mb-1">
                    {lang === 'ne' ? 'COD OTP सीमा (रु.)' : 'COD OTP Threshold (NPR)'}
                  </label>
                  <Input
                    type="number"
                    min={0}
                    step={500}
                    placeholder="10000"
                    value={String(marketCtrl.branding.cod_otp_threshold_npr ?? '')}
                    onChange={(e) =>
                      setMarketCtrl({
                        ...marketCtrl,
                        branding: {
                          ...marketCtrl.branding,
                          cod_otp_threshold_npr: e.target.value === '' ? undefined : Number(e.target.value),
                        },
                      })
                    }
                  />
                </div>
              </div>
              <Button type="submit" size="sm" disabled={savingBranding}>
                {savingBranding
                  ? lang === 'ne'
                    ? 'सुरक्षित हुँदै...'
                    : 'Saving...'
                  : lang === 'ne'
                  ? 'सेटिङ अद्यावधिक गर्नुहोस्'
                  : 'Save Settings'}
              </Button>
            </form>

            {/* GLOBAL CATEGORIES MANAGEMENT */}
            <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-4">
              <h2 className="font-semibold text-sm">{lang === 'ne' ? 'वैश्विक उत्पादन वर्गहरू' : 'Global Categories'}</h2>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setCreatingCat(true);
                  try {
                    const r = await apiFetch('/api/admin/categories', { method: 'POST', body: JSON.stringify(newCat) });
                    if (!r.ok) return toast.error(r.error || 'वर्ग थप्न सकिएन');
                    toast.success(lang === 'ne' ? 'नयाँ वर्ग थपियो' : 'Global category added');
                    setNewCat({ nameNe: '', nameEn: '' });
                    loadTab('marketplace');
                  } finally {
                    setCreatingCat(false);
                  }
                }}
                className="flex flex-wrap gap-3"
              >
                <Input
                  required
                  placeholder={lang === 'ne' ? 'नयाँ वर्ग (नेपाली)' : 'Category (Nepali)'}
                  value={newCat.nameNe}
                  onChange={(e) => setNewCat({ ...newCat, nameNe: e.target.value })}
                  className="flex-1"
                />
                <Input
                  required
                  placeholder="Category (English)"
                  value={newCat.nameEn}
                  onChange={(e) => setNewCat({ ...newCat, nameEn: e.target.value })}
                  className="flex-1"
                />
                <Button type="submit" disabled={creatingCat}>
                  {creatingCat ? '...' : lang === 'ne' ? 'वर्ग थप्नुहोस्' : 'Add Global Category'}
                </Button>
              </form>

              {marketCtrl.categories.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-2">
                  {marketCtrl.categories.map((cat) => (
                    <div
                      key={String(cat.id)}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-[#18181B] truncate">
                          {lang === 'ne' ? String(cat.name_ne) : String(cat.name_en)}
                        </p>
                        <p className="text-xs font-mono text-[#4B5563] truncate">{String(cat.slug)}</p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={togglingCatId === String(cat.id)}
                        onClick={async () => {
                          setTogglingCatId(String(cat.id));
                          try {
                            const res = await apiFetch(`/api/admin/categories/${cat.id}/toggle`, { method: 'PATCH' });
                            if (!res.ok) return toast.error(res.error || 'Failed to toggle category');
                            await loadTab('marketplace');
                          } finally {
                            setTogglingCatId(null);
                          }
                        }}
                      >
                        {cat.is_active ? (lang === 'ne' ? 'सक्रिय' : 'Active') : lang === 'ne' ? 'निष्क्रिय' : 'Inactive'}
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* PLATFORM AI USAGE MONITOR */}
            <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <h2 className="font-semibold text-sm text-[#18181B] flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-[#0F6B46]" />
                    {lang === 'ne' ? 'प्लेटफर्म AI उत्पादन प्रयोग अनुगमन' : 'Platform AI Product Assistant Monitor'}
                  </h2>
                  <p className="text-xs text-[#1F2937]">
                    {lang === 'ne'
                      ? 'प्रत्येक सहकारी पसलका लागि दैनिक २ नि:शुल्क AI जेनेरेसन कोटा (Asia/Kathmandu समय अनुसार)'
                      : 'Free daily quota: 2 generations per cooperative per Nepal-local day (Asia/Kathmandu)'}
                  </p>
                </div>
                <span
                  className={`text-xs font-medium px-2.5 py-1 rounded border ${
                    aiUsage?.geminiConfigured
                      ? 'border-emerald-200 bg-emerald-50 text-[#0F6B46]'
                      : 'border-amber-200 bg-amber-50 text-amber-800'
                  }`}
                >
                  {aiUsage?.geminiConfigured
                    ? `Gemini Live · ${aiUsage.model}`
                    : `Gemini Unconfigured · ${aiUsage?.model || 'default'}`}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="border border-[#E5E7EB] rounded-lg p-3 bg-[#FAFAFA]">
                  <p className="text-[#4B5563]">{lang === 'ne' ? 'आजको सफल AI जेनेरेसन' : 'Today Completed'}</p>
                  <p className="text-lg font-bold tabular-nums mt-0.5">
                    {lang === 'ne'
                      ? toNepaliDigits(aiUsage?.stats?.today_completed || 0)
                      : aiUsage?.stats?.today_completed || 0}
                  </p>
                </div>
                <div className="border border-[#E5E7EB] rounded-lg p-3 bg-[#FAFAFA]">
                  <p className="text-[#4B5563]">{lang === 'ne' ? 'आज सक्रिय सहकारी' : 'Active Coops Today'}</p>
                  <p className="text-lg font-bold tabular-nums mt-0.5">
                    {lang === 'ne'
                      ? toNepaliDigits(aiUsage?.stats?.active_coops_today || 0)
                      : aiUsage?.stats?.active_coops_today || 0}
                  </p>
                </div>
                <div className="border border-[#E5E7EB] rounded-lg p-3 bg-[#FAFAFA]">
                  <p className="text-[#4B5563]">{lang === 'ne' ? 'कुल सफल जेनेरेसन' : 'Total Completed'}</p>
                  <p className="text-lg font-bold tabular-nums mt-0.5">
                    {lang === 'ne'
                      ? toNepaliDigits(aiUsage?.stats?.total_completed || 0)
                      : aiUsage?.stats?.total_completed || 0}
                  </p>
                </div>
                <div className="border border-[#E5E7EB] rounded-lg p-3 bg-[#FAFAFA]">
                  <p className="text-[#4B5563]">{lang === 'ne' ? 'असफल प्रयास' : 'Failed Attempts'}</p>
                  <p className="text-lg font-bold tabular-nums mt-0.5">
                    {lang === 'ne'
                      ? toNepaliDigits(aiUsage?.stats?.total_failed || 0)
                      : aiUsage?.stats?.total_failed || 0}
                  </p>
                </div>
              </div>

              {(aiUsage?.stats?.by_cooperative || []).length > 0 && (
                <div className="overflow-x-auto border border-[#E5E7EB] rounded-lg">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-[#E5E7EB] text-left text-[#4B5563] bg-[#FAFAFA]">
                        <th className="p-2.5">{lang === 'ne' ? 'सहकारी पसल' : 'Cooperative'}</th>
                        <th className="p-2.5 text-right">{lang === 'ne' ? 'आज प्रयोग (सीमा २)' : 'Today Used (Limit 2)'}</th>
                        <th className="p-2.5 text-right">{lang === 'ne' ? 'कुल सफल' : 'Total Completed'}</th>
                        <th className="p-2.5 text-right">{lang === 'ne' ? 'अन्तिम प्रयोग' : 'Last Used'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F3F4F6]">
                      {(aiUsage?.stats?.by_cooperative || []).map((row) => (
                        <tr key={String(row.cooperative_id)}>
                          <td className="p-2.5 font-medium text-[#18181B]">
                            {lang === 'ne'
                              ? String(row.cooperative_name_ne || '')
                              : String(row.cooperative_name_en || '')}
                          </td>
                          <td className="p-2.5 text-right tabular-nums">
                            {Number(row.today_used || 0)} / 2
                          </td>
                          <td className="p-2.5 text-right tabular-nums">{Number(row.total_completed || 0)}</td>
                          <td className="p-2.5 text-right text-[#4B5563] tabular-nums">
                            {row.last_generated_at ? formatDateBS(String(row.last_generated_at), lang) : '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {(aiUsage?.recentGenerations || []).length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-[#1F2937]">
                    {lang === 'ne' ? 'हालैका AI जेनेरेसन गतिविधि' : 'Recent AI Generation Events'}
                  </p>
                  <div className="divide-y divide-[#F3F4F6] text-xs max-h-56 overflow-y-auto border border-[#E5E7EB] rounded-lg px-3">
                    {(aiUsage?.recentGenerations || []).map((g) => (
                      <div key={String(g.id)} className="py-2 flex flex-wrap justify-between gap-2">
                        <span>
                          <strong>{String(g.product_name_input)}</strong> ·{' '}
                          {lang === 'ne' ? String(g.cooperative_name_ne || '') : String(g.cooperative_name_en || '')} (
                          {String(g.language).toUpperCase()}, {String(g.mode)})
                        </span>
                        <span className="text-[#4B5563] tabular-nums">
                          {String(g.status)} · {String(g.generation_date_ktm)}
                          {g.error_message ? ` — ${String(g.error_message)}` : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* COOPERATIVE PRODUCTS MONITOR (READ-ONLY) */}
            <div className="bg-white border border-[#E5E7EB] rounded-xl overflow-hidden">
              <div className="p-4 border-b border-[#E5E7EB] flex flex-wrap items-center justify-between gap-3 bg-[#FAFAFA]">
                <div className="space-y-1">
                  <h2 className="font-semibold text-sm text-[#18181B] flex items-center gap-2">
                    <Eye className="w-4 h-4 text-[#1F2937]" />
                    {lang === 'ne' ? 'सहकारी उत्पादन अनुगमन (पढ्न मात्र)' : 'Cooperative Products Monitor (Read-Only)'}
                  </h2>
                  <p className="text-xs text-[#1F2937]">
                    {lang === 'ne'
                      ? 'उत्पादन थप्ने, सम्पादन, मूल्य निर्धारण, स्टक र उपलब्धताको सम्पूर्ण व्यवस्थापन सम्बन्धित सहकारी पसलले मात्र गर्दछ।'
                      : 'Adding, editing, pricing, stock updates, availability, and product details are managed exclusively by each Cooperative Store.'}
                  </p>
                </div>
                <Input
                  placeholder={lang === 'ne' ? 'उत्पादन, SKU वा सहकारी खोज्नुहोस्...' : 'Filter by product, SKU, or cooperative...'}
                  value={productFilter}
                  onChange={(e) => setProductFilter(e.target.value)}
                  className="max-w-xs h-9 text-xs bg-white"
                />
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#E5E7EB] text-left text-[#4B5563]">
                      <th className="p-3">{lang === 'ne' ? 'उत्पादन' : 'Product'}</th>
                      <th className="p-3">{lang === 'ne' ? 'सहकारी पसल' : 'Cooperative Store'}</th>
                      <th className="p-3">{lang === 'ne' ? 'वर्ग' : 'Category'}</th>
                      <th className="p-3 text-right">{lang === 'ne' ? 'मूल्य' : 'Price'}</th>
                      <th className="p-3 text-right">{lang === 'ne' ? 'स्टक' : 'Stock'}</th>
                      <th className="p-3">{lang === 'ne' ? 'उपलब्धता' : 'Availability'}</th>
                      <th className="p-3">{lang === 'ne' ? 'स्थिति' : 'Status'}</th>
                      <th className="p-3 text-right">{lang === 'ne' ? 'विवरण' : 'Inspect'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F3F4F6]">
                    {marketCtrl.products
                      .filter((p) => {
                        const q = productFilter.trim();
                        if (!q) return true;
                        return (
                          scoreSmartMatch(q, [
                            { text: String(p.name_ne || ''), weight: 1.5 },
                            { text: String(p.name_en || ''), weight: 1.5 },
                            { text: String(p.sku || ''), weight: 1.2 },
                            { text: String(p.cooperative_name_ne || ''), weight: 1.1 },
                            { text: String(p.cooperative_name_en || ''), weight: 1.1 },
                          ]) > 0
                        );
                      })
                      .map((p) => (
                        <tr key={String(p.id)}>
                          <td className="p-3">
                            <p className="font-medium text-[#18181B]">
                              {lang === 'ne' ? String(p.name_ne) : String(p.name_en)}
                            </p>
                            <p className="font-mono text-xs text-[#4B5563]">{String(p.sku)}</p>
                          </td>
                          <td className="p-3 text-[#1F2937]">
                            {p.cooperative_slug ? (
                              <button
                                type="button"
                                onClick={() => navigate(`/store/${String(p.cooperative_slug)}`)}
                                className="text-left hover:underline text-[#18181B] font-medium cursor-pointer"
                              >
                                {lang === 'ne' ? String(p.cooperative_name_ne || '') : String(p.cooperative_name_en || '')}
                              </button>
                            ) : (
                              <span>
                                {lang === 'ne' ? String(p.cooperative_name_ne || '') : String(p.cooperative_name_en || '')}
                              </span>
                            )}
                          </td>
                          <td className="p-3 text-[#1F2937]">
                            {lang === 'ne' ? String(p.category_name_ne || '-') : String(p.category_name_en || '-')}
                          </td>
                          <td className="p-3 text-right tabular-nums">
                            {p.discount_price_npr ? (
                              <div>
                                <span className="font-semibold text-[#18181B]">
                                  {formatNPR(Number(p.discount_price_npr), lang)}
                                </span>
                                <span className="block text-xs line-through text-[#4B5563]">
                                  {formatNPR(Number(p.price_npr), lang)}
                                </span>
                              </div>
                            ) : (
                              formatNPR(Number(p.price_npr), lang)
                            )}
                          </td>
                          <td className="p-3 text-right tabular-nums font-medium">
                            {lang === 'ne' ? toNepaliDigits(Number(p.stock_quantity || 0)) : Number(p.stock_quantity || 0)}
                          </td>
                          <td className="p-3 text-[#1F2937]">
                            {labelFor(STATUS_LABELS, String(p.availability_status || 'in_stock'), lang)}
                          </td>
                          <td className="p-3 font-medium">
                            {labelFor(STATUS_LABELS, String(p.status || 'draft'), lang)}
                          </td>
                          <td className="p-3 text-right">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setSelectedProduct(p)}
                              title={lang === 'ne' ? 'विवरण हेर्नुहोस्' : 'Inspect (Read-Only)'}
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </Button>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* USERS */}
        {tab === 'users' && (
          <div className="bg-white border border-[#E5E7EB] rounded-xl overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#E5E7EB] text-left text-[#4B5563]">
                  <th className="p-3">{lang === 'ne' ? 'नाम' : 'Name'}</th>
                  <th className="p-3">{lang === 'ne' ? 'इमेल / फोन' : 'Contact'}</th>
                  <th className="p-3">{lang === 'ne' ? 'भूमिका' : 'Role'}</th>
                  <th className="p-3 text-right">{lang === 'ne' ? 'स्थिति' : 'Status'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F4F6]">
                {usersList.map((u) => (
                  <tr key={String(u.id)}>
                    <td className="p-3 font-medium">{String(u.full_name)}</td>
                    <td className="p-3">{String(u.email || u.phone || '-')}</td>
                    <td className="p-3 font-mono">{String(u.role)}</td>
                    <td className="p-3 text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={togglingUserId === String(u.id)}
                        onClick={() =>
                          setConfirmState({
                            open: true,
                            title: u.is_active
                              ? lang === 'ne'
                                ? 'प्रयोगकर्ता निष्क्रिय गर्नुहोस्'
                                : 'Deactivate User'
                              : lang === 'ne'
                              ? 'प्रयोगकर्ता सक्रिय गर्नुहोस्'
                              : 'Activate User',
                            description: `${String(u.full_name)} (${String(u.email || u.phone)})`,
                            confirmLabel: u.is_active
                              ? lang === 'ne'
                                ? 'निष्क्रिय गर्नुहोस्'
                                : 'Disable Account'
                              : lang === 'ne'
                              ? 'सक्रिय गर्नुहोस्'
                              : 'Activate Account',
                            variant: u.is_active ? 'destructive' : 'default',
                            onConfirm: async () => {
                              setTogglingUserId(String(u.id));
                              try {
                                const res = await apiFetch(`/api/admin/users/${u.id}/toggle-active`, { method: 'PATCH' });
                                if (!res.ok) {
                                  toast.error(res.error || 'प्रयोगकर्ता स्थिति बदल्न सकिएन');
                                  return;
                                }
                                toast.success(lang === 'ne' ? 'प्रयोगकर्ता स्थिति अद्यावधिक भयो' : 'User status updated');
                                await loadTab('users');
                              } finally {
                                setTogglingUserId(null);
                              }
                            },
                          })
                        }
                      >
                        {u.is_active ? (lang === 'ne' ? 'सक्रिय' : 'Active') : lang === 'ne' ? 'निष्क्रिय' : 'Disabled'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* LOGS & SUPPORT */}
        {tab === 'logs' && (
          <div className="space-y-6">
            <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-3">
              <h2 className="font-semibold text-sm">{lang === 'ne' ? 'सहायता टिकटहरू' : 'Support Tickets'}</h2>
              {logs.tickets.length === 0 ? (
                <p className="text-xs text-[#4B5563]">{lang === 'ne' ? 'कुनै सहायता टिकट छैन।' : 'No support tickets.'}</p>
              ) : (
                logs.tickets.map((tk) => {
                  const tkId = String(tk.id);
                  const msgs = (tk.messages as Array<Record<string, unknown>>) || [];
                  return (
                    <div key={tkId} className="p-3 rounded-lg border border-[#E5E7EB] text-xs space-y-2.5">
                      <div className="flex flex-wrap justify-between gap-2 font-semibold">
                        <span>
                          {String(tk.subject)} — {String(tk.cooperative_name_ne || '')}
                        </span>
                        <span className="font-mono text-[#0F6B46]">{String(tk.status)}</span>
                      </div>

                      {msgs.length > 0 && (
                        <div className="space-y-1 bg-[#FAFAFA] p-2.5 rounded border border-[#F3F4F6] max-h-40 overflow-y-auto">
                          {msgs.map((m) => (
                            <div key={String(m.id)} className="text-xs">
                              <strong className="uppercase">{String(m.sender_role)}:</strong> {String(m.message)}
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="flex flex-wrap sm:flex-nowrap gap-2">
                        <Input
                          value={ticketReplies[tkId] || ''}
                          onChange={(e) => setTicketReplies({ ...ticketReplies, [tkId]: e.target.value })}
                          placeholder={lang === 'ne' ? 'प्रतिक्रिया लेख्नुहोस्...' : 'Write reply...'}
                          className="h-8 text-xs"
                        />
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={draftingTicketId === tkId || sendingReplyId === tkId}
                          onClick={async () => {
                            setDraftingTicketId(tkId);
                            try {
                              const res = await apiFetch<{
                                reply: string;
                                suggestedStatus?: string;
                                aiGenerated?: boolean;
                              }>(`/api/admin/tickets/${tkId}/ai-draft-reply`, {
                                method: 'POST',
                                body: JSON.stringify({ language: lang }),
                              });
                              if (!res.ok) return toast.error(res.error || 'ड्राफ्ट तयार गर्न सकिएन');
                              setTicketReplies((prev) => ({ ...prev, [tkId]: res.data.reply || '' }));
                              toast.success(
                                res.data.aiGenerated
                                  ? lang === 'ne'
                                    ? 'AI उत्तर ड्राफ्ट भरियो — पठाउनु अघि जाँच्नुहोस्'
                                    : 'AI draft ready — review before sending'
                                  : lang === 'ne'
                                  ? 'टेम्पलेट ड्राफ्ट भरियो — पठाउनु अघि जाँच्नुहोस्'
                                  : 'Template draft ready — review before sending'
                              );
                            } finally {
                              setDraftingTicketId(null);
                            }
                          }}
                          className="shrink-0 h-8 text-xs gap-1"
                        >
                          {draftingTicketId === tkId ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Sparkles className="w-3.5 h-3.5" />
                          )}
                          {lang === 'ne' ? 'AI उत्तर ड्राफ्ट' : 'AI Draft'}
                        </Button>
                        <Button
                          size="sm"
                          disabled={sendingReplyId === tkId || !(ticketReplies[tkId] || '').trim()}
                          onClick={async () => {
                            const msg = (ticketReplies[tkId] || '').trim();
                            if (!msg) return;
                            setSendingReplyId(tkId);
                            try {
                              const res = await apiFetch(`/api/admin/tickets/${tkId}/reply`, {
                                method: 'POST',
                                body: JSON.stringify({ message: msg, status: 'resolved' }),
                              });
                              if (!res.ok) return toast.error(res.error || 'जवाफ पठाउन सकिएन');
                              toast.success(lang === 'ne' ? 'प्रतिक्रिया पठाइयो' : 'Reply sent & ticket resolved');
                              setTicketReplies({ ...ticketReplies, [tkId]: '' });
                              await loadTab('logs');
                            } finally {
                              setSendingReplyId(null);
                            }
                          }}
                        >
                          {sendingReplyId === tkId
                            ? '...'
                            : lang === 'ne'
                            ? 'जवाफ पठाउनुहोस्'
                            : 'Reply & Resolve'}
                        </Button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold text-sm">Akash SMS, Gemini AI, Email & Supabase Diagnostics</h3>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={checkingDiag}
                  onClick={async () => {
                    setCheckingDiag(true);
                    try {
                      const r = await apiFetch<IntegrationsStatus>('/api/admin/integrations-status');
                      if (r.ok) {
                        setDiagStatus(r.data);
                        toast.info(
                          `Supabase: ${r.data.supabase?.message || 'OK'} · Gemini: ${
                            r.data.gemini?.configured ? 'Configured' : 'Unconfigured'
                          } · Email: ${r.data.email?.configured ? 'Configured' : 'Unconfigured'}`
                        );
                      } else {
                        toast.error(r.error || 'Diagnostics check failed');
                      }
                    } finally {
                      setCheckingDiag(false);
                    }
                  }}
                >
                  {checkingDiag
                    ? '...'
                    : lang === 'ne'
                    ? 'एकीकरण जडान जाँच्नुहोस्'
                    : 'Check Integrations'}
                </Button>
              </div>

              <div className="flex flex-wrap gap-2 items-center pt-1">
                <Input
                  value={testSmsPhone}
                  onChange={(e) => setTestSmsPhone(e.target.value)}
                  placeholder="98XXXXXXXX (Test Akash SMS)"
                  className="max-w-xs h-9 text-xs font-mono"
                />
                <Button
                  size="sm"
                  variant="outline"
                  disabled={testingSms || !testSmsPhone.trim()}
                  onClick={async () => {
                    setTestingSms(true);
                    try {
                      const r = await apiFetch<{ message: string }>('/api/admin/test-sms', {
                        method: 'POST',
                        body: JSON.stringify({ phone: testSmsPhone.trim() }),
                      });
                      if (r.ok) toast.success(r.data.message);
                      else toast.error(r.error || r.data?.message || 'SMS test failed');
                      await loadTab('logs');
                    } finally {
                      setTestingSms(false);
                    }
                  }}
                >
                  {testingSms
                    ? '...'
                    : lang === 'ne'
                    ? 'परीक्षण SMS पठाउनुहोस्'
                    : 'Send Test SMS'}
                </Button>
                <span className="text-xs text-[#1F2937]">
                  Status: {logs.smsConfigured ? 'Akash Auth Token Detected' : 'AKASH_SMS_API_KEY not set in env'}
                </span>
              </div>

              <div className="divide-y divide-[#F3F4F6] text-xs pt-2 max-h-56 overflow-y-auto">
                {logs.smsLogs.map((s) => (
                  <div key={String(s.id)} className="py-2 flex justify-between gap-3">
                    <span className="font-mono shrink-0">
                      {String(s.recipient_phone)} · {String(s.purpose)}
                    </span>
                    <span className="text-right truncate">
                      {String(s.status)} — {String(s.provider_response || '')}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-2">
                <h3 className="font-semibold text-sm">{lang === 'ne' ? 'अडिट लग' : 'System Audit Logs'}</h3>
                <div className="divide-y divide-[#F3F4F6] text-xs max-h-64 overflow-y-auto">
                  {logs.auditLogs.map((a) => (
                    <div key={String(a.id)} className="py-2 flex justify-between gap-2">
                      <span>
                        <strong className="font-mono">{String(a.action)}</strong> · {String(a.entity_type)} (
                        {String(a.actor_name || 'System')})
                      </span>
                      <span className="text-[#4B5563] tabular-nums shrink-0">{formatDateBS(String(a.created_at), lang)}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-2">
                <h3 className="font-semibold text-sm">{lang === 'ne' ? 'लगइन गतिविधि' : 'Login Activities'}</h3>
                <div className="divide-y divide-[#F3F4F6] text-xs max-h-64 overflow-y-auto">
                  {logs.loginActivities.map((l) => (
                    <div key={String(l.id)} className="py-2 flex justify-between gap-2">
                      <span className="truncate">
                        {String(l.identifier || l.user_id || '-')} ·{' '}
                        <strong className={l.success ? 'text-[#0F6B46]' : 'text-[#DC2626]'}>
                          {l.success ? 'Success' : `Failed${l.failure_reason ? ` (${String(l.failure_reason)})` : ''}`}
                        </strong>
                      </span>
                      <span className="text-[#4B5563] tabular-nums shrink-0">{formatDateBS(String(l.created_at), lang)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'insights' && (
          <AdminInsightsPanel
            lang={lang}
            onNavigateTab={(target) => setTab(target)}
          />
        )}
        {tab === 'social_impact' && <AdminSocialImpactPanel lang={lang} />}
        {tab === 'maintenance' && <DataCleanupMaintenancePanel />}
      </div>

      {/* COOPERATIVE DETAILS MODAL */}
      {selectedCoop && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setSelectedCoop(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-2xl max-h-[88vh] overflow-y-auto bg-white border border-[#E5E7EB] rounded-xl p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-mono text-[#4B5563]">
                  {selectedCoop.registration_number
                    ? String(selectedCoop.registration_number)
                    : lang === 'ne'
                    ? 'दर्ता नं. उल्लेख नभएको'
                    : 'No Registration Number'}
                </p>
                <h3 className="text-lg font-bold text-[#18181B]">
                  {lang === 'ne' ? String(selectedCoop.name_ne) : String(selectedCoop.name_en)}
                </h3>
                <p className="text-xs text-[#1F2937]">
                  {[selectedCoop.province, selectedCoop.district, selectedCoop.municipality].filter(Boolean).join(' · ') ||
                    (lang === 'ne' ? 'ठेगाना ड्यासबोर्डबाट भर्न बाँकी' : 'Address pending completion')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCoop(null)}
                className="text-[#4B5563] hover:text-[#18181B] p-1 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-[#FAFAFA] border border-[#E5E7EB] rounded-lg p-3">
              <div>
                <p className="text-[#4B5563]">{lang === 'ne' ? 'संस्था / समूह वर्ग' : 'Organization Type'}</p>
                <p className="font-medium text-[#18181B]">
                  {labelFor(COOP_TYPES, String(selectedCoop.cooperative_type || ''), lang)}
                </p>
              </div>
              <div>
                <p className="text-[#4B5563]">{lang === 'ne' ? 'प्रतिनिधि' : 'Representative'}</p>
                <p className="font-medium text-[#18181B]">
                  {String(selectedCoop.authorized_rep_name || '-')} ({String(selectedCoop.authorized_rep_designation || '-')})
                </p>
              </div>
              <div>
                <p className="text-[#4B5563]">{lang === 'ne' ? 'मालिक खाता' : 'Owner Account'}</p>
                <p className="font-medium text-[#18181B]">
                  {String(selectedCoop.owner_name || '-')} · {String(selectedCoop.owner_email || selectedCoop.owner_phone || '')}
                </p>
              </div>
              <div>
                <p className="text-[#4B5563]">{lang === 'ne' ? 'सम्पर्क तथा WhatsApp' : 'Contact & WhatsApp'}</p>
                <p className="font-medium text-[#18181B]">
                  {String(selectedCoop.contact_phone || '-')} · {String(selectedCoop.contact_email || '-')}
                  {selectedCoop.whatsapp_number ? ` · WA: ${String(selectedCoop.whatsapp_number)}` : ''}
                </p>
              </div>
              <div>
                <p className="text-[#4B5563]">{lang === 'ne' ? 'पसल / सदस्यता' : 'Store & Subscription'}</p>
                <p className="font-medium text-[#18181B]">
                  {selectedCoop.is_published ? 'Published' : 'Unpublished'} · {String(selectedCoop.plan_name_en || 'No Plan')}
                </p>
              </div>
              <div>
                <p className="text-[#4B5563]">{lang === 'ne' ? 'उत्पादन क्षमता र वेब' : 'Capacity & Social Links'}</p>
                <p className="font-medium text-[#18181B]">
                  {String(selectedCoop.production_capacity || '-')}
                  {selectedCoop.website_url ? ` · ${String(selectedCoop.website_url)}` : ''}
                  {selectedCoop.facebook_url ? ` · FB: ${String(selectedCoop.facebook_url)}` : ''}
                </p>
              </div>
              {Boolean(selectedCoop.products_summary) && (
                <div className="sm:col-span-2">
                  <p className="text-[#4B5563]">{lang === 'ne' ? 'मुख्य उत्पादन तथा सेवाहरू' : 'Products & Services Summary'}</p>
                  <p className="font-medium text-[#18181B]">{String(selectedCoop.products_summary)}</p>
                </div>
              )}
              <div className="sm:col-span-2 pt-2 border-t border-[#F3F4F6] space-y-1.5">
                <p className="text-[#4B5563]">
                  {lang === 'ne' ? 'पसल URL Slug (बदल्दा पुरानो लिङ्क स्वतः रिडाइरेक्ट हुन्छ)' : 'Store URL Slug (old link auto-redirects with 301)'}
                </p>
                <div className="flex flex-wrap sm:flex-nowrap gap-2 items-center">
                  <Input
                    value={adminSlugDraft}
                    onChange={(e) => setAdminSlugDraft(e.target.value)}
                    placeholder="laltinmart"
                    className="h-9 text-xs font-mono bg-white"
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={savingAdminSlug || !(adminSlugDraft || '').trim() || adminSlugDraft.trim() === String(selectedCoop.slug || '')}
                    onClick={async () => {
                      const nextSlug = adminSlugDraft.trim();
                      if (!nextSlug) return;
                      setSavingAdminSlug(true);
                      try {
                        const r = await apiFetch<{ slug: string; oldSlug: string }>(
                          `/api/admin/cooperatives/${String(selectedCoop.id)}/slug`,
                          { method: 'PATCH', body: JSON.stringify({ slug: nextSlug }) }
                        );
                        if (!r.ok) {
                          toast.error(r.error || 'URL Slug बदल्न सकिएन।');
                          return;
                        }
                        toast.success(
                          lang === 'ne'
                            ? `पसल लिङ्क अपडेट भयो: /store/${r.data.slug} (पुरानो लिङ्क स्वतः रिडाइरेक्ट हुन्छ)`
                            : `Updated: /store/${r.data.slug} (old link auto-redirects)`
                        );
                        setSelectedCoop((prev) => (prev ? { ...prev, slug: r.data.slug } : prev));
                        setAdminSlugDraft(r.data.slug);
                        await loadTab('cooperatives');
                      } finally {
                        setSavingAdminSlug(false);
                      }
                    }}
                    className="shrink-0 h-9 text-xs"
                  >
                    {savingAdminSlug ? '...' : lang === 'ne' ? 'लिङ्क सच्याउनुहोस्' : 'Update Slug'}
                  </Button>
                </div>
                <p className="text-[11px] font-mono text-[#0F6B46] break-all">
                  sahakaribazar.com/store/{(adminSlugDraft || String(selectedCoop.slug || '')).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '')}
                </p>
              </div>
            </div>

            {((selectedCoop.documents as Array<Record<string, unknown>>) || []).length > 0 && (
              <div className="space-y-1.5">
                <h4 className="text-xs font-semibold text-[#18181B]">{lang === 'ne' ? 'कागजातहरू' : 'Submitted Documents'}</h4>
                <div className="flex flex-wrap gap-2 text-xs">
                  {((selectedCoop.documents as Array<Record<string, unknown>>) || []).map((d) => (
                    <a
                      key={String(d.id)}
                      href={String(d.file_url)}
                      target="_blank"
                      rel="noreferrer"
                      className="px-2.5 py-1 rounded border border-[#E5E7EB] bg-[#FAFAFA] hover:underline"
                    >
                      {String(d.file_name)} ({String(d.verified_status)})
                    </a>
                  ))}
                </div>
              </div>
            )}

            {((selectedCoop.history as Array<Record<string, unknown>>) || []).length > 0 && (
              <div className="space-y-1.5">
                <h4 className="text-xs font-semibold text-[#18181B]">
                  {lang === 'ne' ? 'स्थिति परिवर्तन इतिहास' : 'Status History'}
                </h4>
                <div className="divide-y divide-[#F3F4F6] text-xs border border-[#E5E7EB] rounded-lg px-3">
                  {((selectedCoop.history as Array<Record<string, unknown>>) || []).map((h) => (
                    <div key={String(h.id)} className="py-2 flex justify-between gap-2">
                      <span>
                        <strong>{String(h.new_status || h.status || '')}</strong>
                        {h.reason ? ` — ${String(h.reason)}` : ''}
                      </span>
                      <span className="text-[#4B5563] tabular-nums">{formatDateBS(String(h.created_at), lang)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ASSIGN SUBSCRIPTION MODAL */}
      {assignSubCoop && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setAssignSubCoop(null)}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!assignForm.planId) return toast.error(lang === 'ne' ? 'योजना छान्नुहोस्' : 'Select a plan');
              setAssigningSub(true);
              try {
                const res = await apiFetch(`/api/admin/cooperatives/${assignSubCoop.id}/assign-subscription`, {
                  method: 'POST',
                  body: JSON.stringify({
                    planId: assignForm.planId,
                    billingCycle: assignForm.billingCycle,
                    extendDays: Number(assignForm.extendDays || 30),
                  }),
                });
                if (!res.ok) return toast.error(res.error || 'Failed to assign subscription');
                toast.success(lang === 'ne' ? 'सदस्यता अद्यावधिक भयो' : 'Subscription assigned');
                setAssignSubCoop(null);
                await loadTab('cooperatives');
              } finally {
                setAssigningSub(false);
              }
            }}
            className="w-full max-w-md bg-white border border-[#E5E7EB] rounded-xl p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-bold text-[#18181B]">
                  {lang === 'ne' ? 'सदस्यता योजना प्रदान गर्नुहोस्' : 'Assign / Extend Subscription'}
                </h3>
                <p className="text-xs text-[#1F2937]">
                  {lang === 'ne' ? String(assignSubCoop.name_ne) : String(assignSubCoop.name_en)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAssignSubCoop(null)}
                className="text-[#4B5563] hover:text-[#18181B] p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block mb-1 font-medium">{lang === 'ne' ? 'सदस्यता योजना' : 'Plan'}</label>
                <Select
                  required
                  value={assignForm.planId}
                  onChange={(e) => setAssignForm({ ...assignForm, planId: e.target.value })}
                >
                  <option value="">-- {lang === 'ne' ? 'छान्नुहोस्' : 'Select Plan'} --</option>
                  {plansData.plans.map((p) => (
                    <option key={String(p.id)} value={String(p.id)}>
                      {lang === 'ne' ? String(p.name_ne) : String(p.name_en)} ({formatNPR(Number(p.monthly_price_npr), lang)})
                    </option>
                  ))}
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block mb-1 font-medium">{lang === 'ne' ? 'अवधि चक्र' : 'Billing Cycle'}</label>
                  <Select
                    value={assignForm.billingCycle}
                    onChange={(e) => setAssignForm({ ...assignForm, billingCycle: e.target.value })}
                  >
                    <option value="monthly">{lang === 'ne' ? 'मासिक' : 'Monthly'}</option>
                    <option value="annual">{lang === 'ne' ? 'वार्षिक' : 'Annual'}</option>
                  </Select>
                </div>
                <div>
                  <label className="block mb-1 font-medium">{lang === 'ne' ? 'थप दिन' : 'Extend Days'}</label>
                  <Input
                    type="number"
                    min="1"
                    required
                    value={assignForm.extendDays}
                    onChange={(e) => setAssignForm({ ...assignForm, extendDays: e.target.value })}
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setAssignSubCoop(null)}>
                {lang === 'ne' ? 'रद्द गर्नुहोस्' : 'Cancel'}
              </Button>
              <Button type="submit" size="sm" disabled={assigningSub}>
                {assigningSub ? '...' : lang === 'ne' ? 'सदस्यता सक्रिय गर्नुहोस्' : 'Assign Plan'}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* READ-ONLY PRODUCT DETAILS MODAL */}
      {selectedProduct && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setSelectedProduct(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-2xl max-h-[88vh] overflow-y-auto bg-white border border-[#E5E7EB] rounded-xl p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-mono text-[#4B5563]">
                  Read-Only Monitor · SKU {String(selectedProduct.sku)}
                </p>
                <h3 className="text-lg font-bold text-[#18181B]">
                  {lang === 'ne' ? String(selectedProduct.name_ne) : String(selectedProduct.name_en)}
                </h3>
                <p className="text-xs text-[#1F2937]">
                  {lang === 'ne'
                    ? String(selectedProduct.cooperative_name_ne || '')
                    : String(selectedProduct.cooperative_name_en || '')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProduct(null)}
                className="text-[#4B5563] hover:text-[#18181B] p-1 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-[#FAFAFA] border border-[#E5E7EB] rounded-lg p-3">
              <div>
                <p className="text-[#4B5563]">{lang === 'ne' ? 'मूल्य' : 'Price'}</p>
                <p className="font-semibold text-[#18181B]">
                  {formatNPR(Number(selectedProduct.discount_price_npr || selectedProduct.price_npr || 0), lang)}
                </p>
              </div>
              <div>
                <p className="text-[#4B5563]">{lang === 'ne' ? 'स्टक' : 'Stock'}</p>
                <p className="font-semibold text-[#18181B]">
                  {String(selectedProduct.stock_quantity || 0)} {String(selectedProduct.unit_en || '')}
                </p>
              </div>
              <div>
                <p className="text-[#4B5563]">{lang === 'ne' ? 'उपलब्धता' : 'Availability'}</p>
                <p className="font-semibold text-[#18181B]">
                  {labelFor(STATUS_LABELS, String(selectedProduct.availability_status || 'in_stock'), lang)}
                </p>
              </div>
              <div>
                <p className="text-[#4B5563]">{lang === 'ne' ? 'स्थिति' : 'Status'}</p>
                <p className="font-semibold text-[#18181B]">
                  {labelFor(STATUS_LABELS, String(selectedProduct.status || 'draft'), lang)}
                </p>
              </div>
            </div>

            {Boolean(selectedProduct.short_description_ne || selectedProduct.short_description_en) && (
              <div className="text-xs space-y-1">
                <p className="font-semibold text-[#18181B]">{lang === 'ne' ? 'छोटो विवरण' : 'Short Description'}</p>
                <p className="text-[#1F2937]">
                  {lang === 'ne'
                    ? String(selectedProduct.short_description_ne || selectedProduct.short_description_en || '')
                    : String(selectedProduct.short_description_en || selectedProduct.short_description_ne || '')}
                </p>
              </div>
            )}

            {Boolean(selectedProduct.description_ne || selectedProduct.description_en) && (
              <div className="text-xs space-y-1">
                <p className="font-semibold text-[#18181B]">{lang === 'ne' ? 'विस्तृत विवरण' : 'Full Description'}</p>
                <p className="text-[#1F2937] whitespace-pre-line">
                  {lang === 'ne'
                    ? String(selectedProduct.description_ne || selectedProduct.description_en || '')
                    : String(selectedProduct.description_en || selectedProduct.description_ne || '')}
                </p>
              </div>
            )}

            {Boolean(
              selectedProduct.ai_details_json &&
                Array.isArray((selectedProduct.ai_details_json as Record<string, unknown>).highlights) &&
                ((selectedProduct.ai_details_json as Record<string, unknown>).highlights as unknown[]).length > 0
            ) && (
              <div className="text-xs space-y-1">
                <p className="font-semibold text-[#18181B]">{lang === 'ne' ? 'मुख्य विशेषताहरू' : 'Key Highlights'}</p>
                <ul className="list-disc pl-4 text-[#1F2937] space-y-0.5">
                  {((selectedProduct.ai_details_json as Record<string, unknown>).highlights as string[]).map((h, i) => (
                    <li key={i}>{h}</li>
                  ))}
                </ul>
              </div>
            )}

            {Array.isArray(selectedProduct.seo_keywords_json) && selectedProduct.seo_keywords_json.length > 0 && (
              <div className="text-xs space-y-1">
                <p className="font-semibold text-[#18181B]">SEO Keywords</p>
                <p className="text-[#1F2937]">{(selectedProduct.seo_keywords_json as string[]).join(', ')}</p>
              </div>
            )}

            <div className="flex justify-between items-center pt-2 border-t border-[#F3F4F6] text-xs text-[#4B5563]">
              <span>
                {selectedProduct.ai_assisted ? 'AI Assisted Draft Reviewed by Cooperative' : 'Manual Cooperative Listing'}
              </span>
              {Boolean(selectedProduct.slug && selectedProduct.status === 'published') && (
                <Button size="sm" variant="outline" onClick={() => navigate(`/product/${String(selectedProduct.slug)}`)}>
                  {lang === 'ne' ? 'सार्वजनिक पृष्ठमा हेर्नुहोस्' : 'Open Public Page'}
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {confirmState && (
        <ConfirmDialog
          open={confirmState.open}
          title={confirmState.title}
          description={confirmState.description}
          confirmLabel={confirmState.confirmLabel}
          cancelLabel={lang === 'ne' ? 'रद्द गर्नुहोस्' : 'Cancel'}
          variant={confirmState.variant}
          requireReason={confirmState.requireReason}
          reasonLabel={confirmState.reasonLabel}
          reasonPlaceholder={confirmState.reasonPlaceholder}
          defaultReason={confirmState.defaultReason}
          loading={confirmLoading}
          onConfirm={runConfirmAction}
          onCancel={() => {
            if (!confirmLoading) setConfirmState(null);
          }}
        />
      )}
    </div>
  );
}
