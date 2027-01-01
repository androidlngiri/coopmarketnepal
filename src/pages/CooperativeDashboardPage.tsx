import { useEffect, useState } from 'react';
import { scoreSmartMatch } from '../../shared/smart-search';
import { validateNewPassword } from '../lib/password-policy';
import {
  ArrowDown,
  ArrowUp,
  Award,
  BarChart3,
  Bell,
  Boxes,
  Briefcase,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Download,
  ExternalLink,
  Eye,
  FileText,
  HeartHandshake,
  HelpCircle,
  Home,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  MessageCircle,
  Package,
  Paintbrush,
  Pencil,
  Plus,
  QrCode,
  Share2,
  ShieldCheck,
  Sparkles,
  ShoppingCart,
  Tag,
  Trash2,
  TrendingUp,
  Truck,
  Users,
} from 'lucide-react';
import { getProducerOwnershipLabels, getTrustBadge, isHomeProducerRecord } from '../../shared/organization-types';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../lib/utils';
import { SHOW_PUBLIC_PRICING_PLANS } from '../lib/feature-flags';
import { formatDateBS, formatDateTimeBS, formatNPR, toNepaliDigits } from '../lib/bs-date';
import { labelFor, STATUS_LABELS } from '../lib/i18n';
import { optimizeImageFileToDataUrl } from '../lib/image-upload';
import { Input, Select, Textarea } from '../components/ui/input';
import { NepaliInput, NepaliTextarea } from '../components/ui/nepali-input';
import { Button } from '../components/ui/button';
import { ConfirmDialog } from '../components/ui/confirm-dialog';
import { SafeImage } from '../components/SafeImage';
import { ProductImageUploadField } from '../components/coop/ProductImageUploadField';
import { CoopSalesTrendChart } from '../components/coop/CoopSalesTrendChart';
import { CoopCopilotDrawer } from '../components/coop/CoopCopilotDrawer';
import {
  AiProductAssistantPanel,
  type AiGeneratedPayload,
  type AiHistoryRecord,
  type AiQuotaState,
} from '../components/coop/AiProductAssistantPanel';
import {
  EMPTY_RICH_FIELDS,
  ProductRichFieldsEditor,
  type ProductRichFormFields,
} from '../components/coop/ProductRichFieldsEditor';
import type { ProductAiDetails } from '../components/ProductCard';
import { B2BWorkspaceTab } from '../components/b2b/B2BWorkspaceTab';
import { DashboardLaunchChecklist } from '../components/coop/DashboardLaunchChecklist';
import { OrgVerificationAndDocsPanel } from '../components/coop/OrgVerificationAndDocsPanel';
import { ShopShareQrModal } from '../components/coop/ShopShareQrModal';
import { CoopMembersTab } from '../components/coop/CoopMembersTab';
import { SocialContributionsPanel } from '../components/coop/SocialContributionsPanel';
import { SellerInsightsPanel } from '../components/coop/SellerInsightsPanel';
import { QuickAddMemberModal, type CoopMemberItem } from '../components/coop/QuickAddMemberModal';
import { AmpisCommodityPickerModal } from '../components/coop/AmpisCommodityPickerModal';
import { AMPIS_SOURCE_URL, type AmpisCommodity } from '../../shared/ampis-commodities';
import { toast } from 'sonner';

type CoopTab =
  | 'overview'
  | 'profile'
  | 'store_builder'
  | 'products'
  | 'members'
  | 'social_impact'
  | 'inventory'
  | 'orders'
  | 'b2b'
  | 'customers'
  | 'reports'
  | 'promotions'
  | 'delivery'
  | 'staff'
  | 'billing'
  | 'support';

const COOP_TAB_ALIASES: Record<string, CoopTab> = {
  overview: 'overview',
  profile: 'profile',
  verification: 'profile',
  registration: 'profile',
  docs: 'profile',
  store: 'store_builder',
  store_builder: 'store_builder',
  products: 'products',
  members: 'members',
  producers: 'members',
  social_impact: 'social_impact',
  social: 'social_impact',
  impact: 'social_impact',
  inventory: 'inventory',
  orders: 'orders',
  b2b: 'b2b',
  customers: 'customers',
  reports: 'reports',
  promotions: 'promotions',
  delivery: 'delivery',
  staff: 'staff',
  billing: 'billing',
  support: 'support',
};

function resolveCoopTabFromUrl(): CoopTab {
  const param = (new URLSearchParams(window.location.search).get('tab') || '').toLowerCase();
  const resolved = COOP_TAB_ALIASES[param] || 'overview';
  if (resolved === 'billing' && !SHOW_PUBLIC_PRICING_PLANS) return 'overview';
  return resolved;
}

export function CooperativeDashboardPage() {
  const { lang, user, logout, navigate, refreshSession, currentPath } = useApp();
  const [tab, setTab] = useState<CoopTab>(() => resolveCoopTabFromUrl());
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [overview, setOverview] = useState<Record<string, unknown> | null>(null);
  const [otpInput, setOtpInput] = useState('');
  const [otpResending, setOtpResending] = useState(false);
  const [otpResendCooldown, setOtpResendCooldown] = useState(0);
  const [otpResendNotice, setOtpResendNotice] = useState('');
  const [aiStoreHint, setAiStoreHint] = useState('');
  const [aiStoreLoading, setAiStoreLoading] = useState(false);
  const [aiQuickLoading, setAiQuickLoading] = useState<'promotion' | 'delivery' | 'support' | null>(null);

  // Store Builder state
  const [storeForm, setStoreForm] = useState<Record<string, unknown> | null>(null);
  const [storeSlug, setStoreSlug] = useState('');
  const [confirmPublishStore, setConfirmPublishStore] = useState(false);
  const [savingStore, setSavingStore] = useState(false);
  const [orgProfile, setOrgProfile] = useState({
    whatsappNumber: '',
    websiteUrl: '',
    facebookUrl: '',
    contactEmail: '',
    productionCapacity: '',
    productsSummary: '',
  });
  const [savingOrgProfile, setSavingOrgProfile] = useState(false);
  const [shareQrOpen, setShareQrOpen] = useState(false);
  const [showMoreProdFields, setShowMoreProdFields] = useState(false);
  const [showMoreStoreFields, setShowMoreStoreFields] = useState(false);

  // Products, Categories & AI Assistant state
  const [products, setProducts] = useState<Array<Record<string, unknown>>>([]);
  const [productSearch, setProductSearch] = useState('');
  const [productStatusFilter, setProductStatusFilter] = useState<'all' | 'published' | 'draft' | 'archived'>('all');
  const [globalCats, setGlobalCats] = useState<Array<{ id: string; slug?: string; name_ne: string; name_en: string }>>([]);
  const [coopCats, setCoopCats] = useState<Array<{ id: string; name_ne: string; name_en: string }>>([]);
  const [aiQuota, setAiQuota] = useState<AiQuotaState | null>(null);
  const [geminiConfigured, setGeminiConfigured] = useState(false);
  const [geminiModel, setGeminiModel] = useState('');
  const [aiHistory, setAiHistory] = useState<AiHistoryRecord[]>([]);

  const [newProd, setNewProd] = useState({
    nameNe: '',
    nameEn: '',
    sku: '',
    priceNpr: '',
    discountPriceNpr: '',
    unitLabelNe: 'के.जी.',
    unitLabelEn: 'kg',
    stockQuantity: '10',
    lowStockThreshold: '5',
    listingType: 'product',
    minOrderQty: '1',
    supplyCapacity: '',
    productionLocation: '',
    b2bEnabled: true,
    globalCategoryId: '',
    coopCategoryId: '',
    originDistrict: '',
    producerName: '',
    producerType: 'cooperative' as 'cooperative' | 'member',
    producerMemberId: '',
    descriptionNe: '',
    descriptionEn: '',
    status: 'draft',
    isFeatured: false,
    imageBase64: '',
    aiAssisted: false,
    aiGenerationId: '',
    aiConfirmed: false,
  });
  const [members, setMembers] = useState<CoopMemberItem[]>([]);
  const [quickMemberModalTarget, setQuickMemberModalTarget] = useState<'create' | 'edit' | null>(null);
  const [ampisPickerOpen, setAmpisPickerOpen] = useState(false);
  const [newProdRich, setNewProdRich] = useState<ProductRichFormFields>(EMPTY_RICH_FIELDS);
  const [newProdRichExpanded, setNewProdRichExpanded] = useState(false);

  const [editingProd, setEditingProd] = useState<{
    id: string;
    nameNe: string;
    nameEn: string;
    sku: string;
    priceNpr: string;
    discountPriceNpr: string;
    unitLabelNe: string;
    unitLabelEn: string;
    listingType: string;
    minOrderQty: string;
    supplyCapacity: string;
    productionLocation: string;
    b2bEnabled: boolean;
    globalCategoryId: string;
    coopCategoryId: string;
    originDistrict: string;
    producerName: string;
    producerType: 'cooperative' | 'member';
    producerMemberId: string;
    lowStockThreshold: string;
    availabilityStatus: string;
    status: string;
    isFeatured: boolean;
    descriptionNe: string;
    descriptionEn: string;
    existingImageUrl: string;
    imageBase64: string;
    aiAssisted: boolean;
    aiGenerationId: string;
    aiConfirmed: boolean;
    rich: ProductRichFormFields;
  } | null>(null);
  const [savingProduct, setSavingProduct] = useState(false);
  const [visionScanning, setVisionScanning] = useState<'create' | 'edit' | null>(null);
  const [quickEditMode, setQuickEditMode] = useState(false);
  const [quickEdits, setQuickEdits] = useState<
    Record<string, { priceNpr: string; discountPriceNpr: string; stockDelta: string }>
  >({});
  const [savingQuickEdits, setSavingQuickEdits] = useState(false);
  const [aiInsights, setAiInsights] = useState<{
    headline: string;
    summary: string;
    actionItems: string[];
  } | null>(null);
  const [aiInsightsLoading, setAiInsightsLoading] = useState(false);
  const [stockDrafts, setStockDrafts] = useState<Record<string, { delta: string; note: string }>>({});
  const [newCoopCat, setNewCoopCat] = useState({ nameNe: '', nameEn: '' });

  // Confirmation modal targets
  const [deleteProdTarget, setDeleteProdTarget] = useState<{ id: string; name: string } | null>(null);
  const [deleteCatTarget, setDeleteCatTarget] = useState<{ id: string; name: string } | null>(null);
  const [deletePromoTarget, setDeletePromoTarget] = useState<{ id: string; code: string } | null>(null);
  const [deleteStaffTarget, setDeleteStaffTarget] = useState<{ id: string; name: string } | null>(null);
  const [pendingOrderCancel, setPendingOrderCancel] = useState<{ orderId: string; status: string } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  // Inventory, Orders, Customers, Reports
  const [movements, setMovements] = useState<Array<Record<string, unknown>>>([]);
  const [orders, setOrders] = useState<Array<Record<string, unknown>>>([]);
  const [orderStatusFilter, setOrderStatusFilter] = useState('');
  const [exportingOrdersCsv, setExportingOrdersCsv] = useState(false);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [courierDraft, setCourierDraft] = useState<{
    orderId: string;
    courierName: string;
    trackingNumber: string;
    trackingUrl: string;
  } | null>(null);
  const [customers, setCustomers] = useState<Array<Record<string, unknown>>>([]);
  const [reports, setReports] = useState<{
    monthly: Array<{ period: string; orders: number; revenue: number }>;
    productWise: Array<{ sku: string; product_name_ne: string; product_name_en: string; units_sold: number; gross_revenue: number }>;
  }>({ monthly: [], productWise: [] });

  // Promotions, Delivery, Staff, Billing, Support
  const [promotions, setPromotions] = useState<Array<Record<string, unknown>>>([]);
  const [newPromo, setNewPromo] = useState({ code: '', titleNe: '', discountType: 'percentage', discountValue: '10', minOrderNpr: '500' });
  const [deliveryConfig, setDeliveryConfig] = useState<Record<string, unknown> | null>(null);
  const [staffList, setStaffList] = useState<Array<Record<string, unknown>>>([]);
  const [newStaff, setNewStaff] = useState({
    fullName: '',
    email: '',
    phone: '',
    password: '',
    staffRole: 'manager',
    manage_products: true,
    manage_orders: true,
    manage_inventory: true,
    manage_store: false,
    view_reports: true,
  });
  const [billing, setBilling] = useState<{
    subscription: Record<string, unknown> | null;
    plans: Array<Record<string, unknown>>;
    payments: Array<Record<string, unknown>>;
  }>({ subscription: null, plans: [], payments: [] });
  const [billingPay, setBillingPay] = useState({ planId: '', billingCycle: 'monthly', paymentMethod: 'bank_transfer', referenceNumber: '' });
  const [notifications, setNotifications] = useState<Array<Record<string, unknown>>>([]);
  const [tickets, setTickets] = useState<Array<Record<string, unknown>>>([]);
  const [newTicket, setNewTicket] = useState({ subject: '', message: '' });
  const [ticketReplies, setTicketReplies] = useState<Record<string, string>>({});

  const loadOverview = async () => {
    const res = await apiFetch<Record<string, unknown>>('/api/coop-dashboard/overview');
    if (res.ok) {
      setOverview(res.data);
      const c = res.data.cooperative as Record<string, unknown> | undefined;
      if (c) {
        setOrgProfile({
          whatsappNumber: String(c.whatsapp_number || c.contact_phone || ''),
          websiteUrl: String(c.website_url || ''),
          facebookUrl: String(c.facebook_url || ''),
          contactEmail: String(c.contact_email || ''),
          productionCapacity: String(c.production_capacity || ''),
          productsSummary: String(c.products_summary || ''),
        });
        setNewProd((prev) => ({
          ...prev,
          originDistrict: prev.originDistrict || String(c.district || ''),
          producerName: prev.producerName || String(c.name_ne || c.name_en || ''),
        }));
      }
    }
  };

  const handleSaveOrgProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingOrgProfile(true);
    const res = await apiFetch('/api/coop-dashboard/organization-profile', {
      method: 'PATCH',
      body: JSON.stringify(orgProfile),
    });
    setSavingOrgProfile(false);
    if (!res.ok) {
      toast.error(res.error || (lang === 'ne' ? 'प्रोफाइल सुरक्षित गर्न सकिएन।' : 'Failed to save profile.'));
      return;
    }
    toast.success(lang === 'ne' ? 'संस्था तथा B2B प्रोफाइल सुरक्षित भयो!' : 'Organization & B2B profile updated!');
    loadOverview();
  };

  const loadMembers = async () => {
    const r = await apiFetch<{ members: CoopMemberItem[] }>('/api/coop-dashboard/members');
    if (r.ok) setMembers(r.data.members || []);
  };

  const loadAiQuotaAndHistory = async () => {
    const [qRes, hRes] = await Promise.all([
      apiFetch<{ quota: AiQuotaState; geminiConfigured: boolean; model: string }>('/api/coop-dashboard/products/ai-quota'),
      apiFetch<{ history: AiHistoryRecord[] }>('/api/coop-dashboard/products/ai-history'),
    ]);
    if (qRes.ok) {
      setAiQuota(qRes.data.quota);
      setGeminiConfigured(Boolean(qRes.data.geminiConfigured));
      setGeminiModel(qRes.data.model || '');
    }
    if (hRes.ok) {
      setAiHistory(hRes.data.history || []);
    }
  };

  const loadOrders = async (statusFilter = orderStatusFilter) => {
    const qs = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : '';
    const r = await apiFetch<{ orders: Array<Record<string, unknown>> }>(`/api/coop-dashboard/orders${qs}`);
    if (r.ok) setOrders(r.data.orders);
  };

  const handleExportOrdersCsv = async () => {
    setExportingOrdersCsv(true);
    try {
      const qs = orderStatusFilter ? `?status=${encodeURIComponent(orderStatusFilter)}` : '';
      const res = await fetch(`/api/coop-dashboard/orders/export.csv${qs}`, {
        credentials: 'include',
      });
      if (!res.ok) {
        let errMsg = lang === 'ne' ? 'अर्डर CSV डाउनलोड गर्न सकिएन।' : 'Failed to export order history CSV.';
        try {
          const payload = (await res.json()) as { error?: string };
          if (payload.error) errMsg = payload.error;
        } catch {
          // ignore non-JSON error
        }
        toast.error(errMsg);
        return;
      }

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      const suffix = orderStatusFilter ? `-${orderStatusFilter}` : '';
      link.href = url;
      link.download = `cooperative-orders${suffix}-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      toast.success(lang === 'ne' ? 'अर्डर इतिहास CSV डाउनलोड भयो!' : 'Order history CSV downloaded!');
    } catch {
      toast.error(lang === 'ne' ? 'नेटवर्क समस्याका कारण CSV डाउनलोड हुन सकेन।' : 'Network error while exporting CSV.');
    } finally {
      setExportingOrdersCsv(false);
    }
  };

  useEffect(() => {
    setTab(resolveCoopTabFromUrl());
  }, [currentPath]);

  useEffect(() => {
    if (user && (user.role === 'cooperative_admin' || user.role === 'cooperative_staff')) {
      loadOverview();
      loadAiQuotaAndHistory();
    }
  }, [user]);

  const hydrateStoreBuilderForm = (storeData: Record<string, unknown>) => {
    const draft = storeData.draftConfig as Record<string, unknown> | null;
    if (draft && typeof draft === 'object') {
      return {
        ...storeData,
        ...draft,
        liveSnapshot: storeData,
        draftConfig: draft,
        logoBase64: '',
        bannerBase64: '',
      };
    }
    return {
      ...storeData,
      logoBase64: '',
      bannerBase64: '',
    };
  };

  useEffect(() => {
    if (!user || !['cooperative_admin', 'cooperative_staff'].includes(user.role)) return;
    if (tab === 'store_builder') {
      apiFetch<{ cooperative: { slug: string }; store: Record<string, unknown> }>('/api/coop-dashboard/store').then(
        (r) => {
          if (r.ok) {
            setStoreSlug(r.data.cooperative.slug);
            setStoreForm(hydrateStoreBuilderForm(r.data.store));
          }
        }
      );
    } else if (tab === 'products') {
      apiFetch<{ products: Array<Record<string, unknown>> }>('/api/coop-dashboard/products').then((r) => {
        if (r.ok) setProducts(r.data.products);
      });
      apiFetch<{ globalCategories: typeof globalCats; coopCategories: typeof coopCats }>('/api/coop-dashboard/categories').then((r) => {
        if (r.ok) {
          setGlobalCats(r.data.globalCategories);
          setCoopCats(r.data.coopCategories);
        }
      });
      loadMembers();
      loadAiQuotaAndHistory();
    } else if (tab === 'members') {
      loadMembers();
    } else if (tab === 'inventory') {
      apiFetch<{ products: Array<Record<string, unknown>> }>('/api/coop-dashboard/products').then((r) => {
        if (r.ok) setProducts(r.data.products);
      });
      apiFetch<{ movements: Array<Record<string, unknown>> }>('/api/coop-dashboard/inventory-movements').then((r) => {
        if (r.ok) setMovements(r.data.movements);
      });
    } else if (tab === 'orders') {
      loadOrders();
    } else if (tab === 'customers') {
      apiFetch<{ customers: Array<Record<string, unknown>> }>('/api/coop-dashboard/customers').then((r) => {
        if (r.ok) setCustomers(r.data.customers);
      });
    } else if (tab === 'reports') {
      apiFetch<typeof reports>('/api/coop-dashboard/reports').then((r) => {
        if (r.ok) setReports(r.data);
      });
    } else if (tab === 'promotions') {
      apiFetch<{ promotions: Array<Record<string, unknown>> }>('/api/coop-dashboard/promotions').then((r) => {
        if (r.ok) setPromotions(r.data.promotions);
      });
    } else if (tab === 'delivery') {
      apiFetch<{ config: Record<string, unknown> }>('/api/coop-dashboard/delivery').then((r) => {
        if (r.ok) setDeliveryConfig(r.data.config);
      });
    } else if (tab === 'staff') {
      apiFetch<{ staff: Array<Record<string, unknown>> }>('/api/coop-dashboard/staff').then((r) => {
        if (r.ok) setStaffList(r.data.staff);
      });
    } else if (tab === 'billing') {
      apiFetch<typeof billing>('/api/coop-dashboard/billing').then((r) => {
        if (r.ok) setBilling(r.data);
      });
    } else if (tab === 'support') {
      apiFetch<{ notifications: Array<Record<string, unknown>> }>('/api/coop-dashboard/notifications').then((r) => {
        if (r.ok) setNotifications(r.data.notifications);
      });
      apiFetch<{ tickets: Array<Record<string, unknown>> }>('/api/coop-dashboard/support').then((r) => {
        if (r.ok) setTickets(r.data.tickets);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, user]);

  useEffect(() => {
    if (otpResendCooldown <= 0) return;
    const timer = window.setTimeout(() => setOtpResendCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [otpResendCooldown]);

  if (!user || !['cooperative_admin', 'cooperative_staff'].includes(user.role)) {
    return (
      <div className="max-w-lg mx-auto px-4 py-20 text-center space-y-4">
        <h1 className="font-display text-2xl font-bold text-[#18181B]">
          {lang === 'ne' ? 'संस्था / उत्पादक विक्रेता ड्यासबोर्ड' : 'Organization & Producer Seller Dashboard'}
        </h1>
        <p className="text-sm text-[#1F2937]">
          {user
            ? lang === 'ne'
              ? `तपाईं हाल ${user.email || user.phone} (${user.role}) बाट लगइन हुनुहुन्छ। केवल दर्ता भएका संस्था/समूह/उत्पादक खाताले मात्र यो ड्यासबोर्ड प्रयोग गर्न सक्छन्।`
              : `Signed in as ${user.email || user.phone} (${user.role}). Only registered organization or producer accounts may access this workspace.`
            : lang === 'ne'
            ? 'केवल दर्ता भएका संस्था, सहकारी, किसान वा उत्पादक समूह खाताले मात्र यो ड्यासबोर्ड प्रयोग गर्न सक्छन्।'
            : 'Only registered organization or producer accounts may access this workspace.'}
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          {!user ? (
            <>
              <Button onClick={() => navigate(`/login?redirect=${encodeURIComponent(currentPath || '/cooperative')}`)}>
                {lang === 'ne' ? 'लगइन' : 'Sign In'}
              </Button>
              <Button variant="outline" onClick={() => navigate('/register-cooperative')}>
                {lang === 'ne' ? 'संस्था / समूह दर्ता' : 'Register Organization'}
              </Button>
            </>
          ) : user.role === 'super_admin' ? (
            <>
              <Button onClick={() => navigate('/super-admin')}>
                {lang === 'ne' ? 'सुपर एडमिन प्यानलमा जानुहोस्' : 'Go to Super Admin'}
              </Button>
              <Button variant="outline" onClick={logout}>
                {lang === 'ne' ? 'बाहिर निस्कनुहोस्' : 'Sign Out'}
              </Button>
            </>
          ) : (
            <>
              <Button onClick={() => navigate('/register-cooperative')}>
                {lang === 'ne' ? 'संस्था / समूह दर्ता वा अपग्रेड' : 'Upgrade to Organization'}
              </Button>
              <Button variant="outline" onClick={() => navigate('/account')}>
                {lang === 'ne' ? 'मेरो खाता' : 'My Account'}
              </Button>
              <Button variant="outline" onClick={logout}>
                {lang === 'ne' ? 'बाहिर निस्कनुहोस्' : 'Sign Out'}
              </Button>
            </>
          )}
        </div>
      </div>
    );
  }

  const coop = overview?.cooperative as Record<string, unknown> | undefined;
  const coopStore = overview?.store as Record<string, unknown> | undefined;
  const sub = overview?.subscription as Record<string, unknown> | undefined;
  const metrics = overview?.metrics as Record<string, number> | undefined;
  const productStats = overview?.productStats as Record<string, number> | undefined;
  const documentsCount = Number(overview?.documentsCount || 0);
  const lowStockItems = (overview?.lowStockItems as Array<Record<string, unknown>>) || [];
  const recentOrders = (overview?.recentOrders as Array<Record<string, unknown>>) || [];
  const dailySales = (overview?.dailySales as Array<{ day: string; revenue: number; order_count: number }>) || [];
  const salesMeta = overview?.salesMeta as
    | { last14DaysRevenue?: number; last14DaysOrders?: number; olderOrdersCount?: number }
    | undefined;
  const coopOrgForBadge = coop
    ? {
        cooperative_type: String(coop.cooperative_type || ''),
        registration_number: coop.registration_number ? String(coop.registration_number) : null,
        status: coop.status ? String(coop.status) : null,
        org_metadata_json:
          coop.org_metadata_json && typeof coop.org_metadata_json === 'object'
            ? (coop.org_metadata_json as Record<string, unknown>)
            : null,
      }
    : null;
  const coopTrustBadge = getTrustBadge(coopOrgForBadge);
  const ownershipLabels = getProducerOwnershipLabels(coopOrgForBadge);
  const isSelfListedLive = String(coop?.status || '') === 'pending_review';
  const isHomeSeller =
    isHomeProducerRecord(coopOrgForBadge) && !String(coop?.registration_number || '').trim();
  const hasPublishedStore = Boolean(coopStore?.is_published);
  const hasFirstProduct = Number(productStats?.total_products || 0) >= 1;
  const hasFirstOrder =
    Number(metrics?.total_orders || 0) > 0 || Number(metrics?.total_sales || 0) > 0;
  const earnedMilestones = [hasFirstProduct, hasPublishedStore, hasFirstOrder].filter(Boolean).length;

  const handleChecklistNavigate = (targetTab: 'profile' | 'store_builder' | 'products', focusElementId?: string) => {
    setTab(targetTab);
    if (focusElementId) {
      let attempts = 0;
      const tryScroll = () => {
        const el = document.getElementById(focusElementId);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
          return;
        }
        attempts += 1;
        if (attempts < 15) {
          window.setTimeout(tryScroll, 120);
        }
      };
      window.setTimeout(tryScroll, 120);
    }
  };

  const handleAiPrefillStore = async () => {
    setAiStoreLoading(true);
    const res = await apiFetch<{
      prefill: {
        store_name_ne: string;
        store_name_en: string;
        tagline_ne: string;
        tagline_en: string;
        intro_ne: string;
        intro_en: string;
        mission_ne: string;
        mission_en: string;
        vision_ne: string;
        vision_en: string;
        notice_ne: string;
        notice_en: string;
        footer_text_ne: string;
        footer_text_en: string;
      };
    }>('/api/coop-dashboard/store/ai-prefill', {
      method: 'POST',
      body: JSON.stringify({ hint: aiStoreHint.trim(), language: lang }),
    });
    setAiStoreLoading(false);
    if (!res.ok) {
      toast.error(res.error || 'AI स्टोर विवरण तयार पार्न सकिएन।');
      return;
    }
    const p = res.data.prefill;
    setStoreForm((prev) =>
      prev
        ? {
            ...prev,
            store_name_ne: p.store_name_ne || prev.store_name_ne,
            store_name_en: p.store_name_en || prev.store_name_en,
            tagline_ne: p.tagline_ne || prev.tagline_ne,
            tagline_en: p.tagline_en || prev.tagline_en,
            intro_ne: p.intro_ne || prev.intro_ne,
            intro_en: p.intro_en || prev.intro_en,
            mission_ne: p.mission_ne || prev.mission_ne,
            mission_en: p.mission_en || prev.mission_en,
            vision_ne: p.vision_ne || prev.vision_ne,
            vision_en: p.vision_en || prev.vision_en,
            notice_ne: p.notice_ne || prev.notice_ne,
            notice_en: p.notice_en || prev.notice_en,
            footer_text_ne: p.footer_text_ne || prev.footer_text_ne,
            footer_text_en: p.footer_text_en || prev.footer_text_en,
          }
        : prev
    );
    toast.success(
      lang === 'ne'
        ? 'AI बाट पसल विवरण तयार भयो! समीक्षा गरी सुरक्षित गर्नुहोस्।'
        : 'Store details prefilled with AI! Review and save.'
    );
  };

  const handleAiQuickFill = async (kind: 'promotion' | 'delivery' | 'support', hint = '') => {
    setAiQuickLoading(kind);
    const res = await apiFetch<{
      draft: {
        code?: string;
        title_ne?: string;
        discount_type?: 'percentage' | 'flat';
        discount_value?: string;
        min_order_npr?: string;
        delivery_instructions_ne?: string;
        bank_payment_instructions_ne?: string;
        subject?: string;
        message?: string;
      };
    }>('/api/coop-dashboard/ai-quick-fill', {
      method: 'POST',
      body: JSON.stringify({ kind, hint, language: lang }),
    });
    setAiQuickLoading(null);
    if (!res.ok) {
      toast.error(res.error || 'AI ड्राफ्ट तयार पार्न सकिएन।');
      return;
    }
    const d = res.data.draft;
    if (kind === 'promotion') {
      setNewPromo((prev) => ({
        ...prev,
        code: d.code || prev.code,
        titleNe: d.title_ne || prev.titleNe,
        discountType: d.discount_type || prev.discountType,
        discountValue: d.discount_value || prev.discountValue,
        minOrderNpr: d.min_order_npr || prev.minOrderNpr,
      }));
      toast.success(lang === 'ne' ? 'AI कूपन ड्राफ्ट भरियो!' : 'Promo draft prefilled with AI!');
    } else if (kind === 'delivery') {
      setDeliveryConfig((prev) =>
        prev
          ? {
              ...prev,
              delivery_instructions_ne: d.delivery_instructions_ne || prev.delivery_instructions_ne,
              bank_payment_instructions_ne: d.bank_payment_instructions_ne || prev.bank_payment_instructions_ne,
            }
          : prev
      );
      toast.success(lang === 'ne' ? 'AI डेलिभरी र भुक्तानी निर्देशन तयार भयो!' : 'Delivery instructions prefilled!');
    } else if (kind === 'support') {
      setNewTicket((prev) => ({
        subject: d.subject || prev.subject,
        message: d.message || prev.message,
      }));
      toast.success(lang === 'ne' ? 'AI टिकट ड्राफ्ट भरियो!' : 'Support ticket draft prefilled!');
    }
  };

  const handleResendCoopOtp = async (phoneRaw: string) => {
    const phone = String(phoneRaw || '').trim();
    if (!phone) {
      toast.error(lang === 'ne' ? 'संस्थाको मोबाइल नम्बर उपलब्ध छैन।' : 'Organization mobile number not found.');
      return;
    }
    setOtpResending(true);
    setOtpResendNotice('');
    const res = await apiFetch<{
      smsSent?: boolean;
      cooldownSeconds?: number;
      localOtpNotice?: string;
      error?: string;
    }>('/api/auth/otp/request', {
      method: 'POST',
      body: JSON.stringify({ phone, purpose: 'coop_registration' }),
    });
    setOtpResending(false);
    if (!res.ok) {
      if (res.data?.cooldownSeconds) setOtpResendCooldown(Number(res.data.cooldownSeconds));
      toast.error(res.error || (lang === 'ne' ? 'OTP पठाउन सकिएन।' : 'Failed to resend OTP.'));
      return;
    }
    if (res.data.localOtpNotice) {
      setOtpResendNotice(res.data.localOtpNotice);
      setOtpResendCooldown(60);
      return;
    }
    if (!res.data.smsSent) {
      toast.error(
        res.data.error ||
          (lang === 'ne'
            ? 'SMS डेलिभरी हुन सकेन। कृपया केही समयपछि पुनः प्रयास गर्नुहोस्।'
            : 'SMS could not be delivered. Please try again later.')
      );
      return;
    }
    setOtpResendCooldown(60);
    toast.success(lang === 'ne' ? 'OTP पुनः पठाइयो।' : 'OTP resent.');
  };

  const handleVerifyCoopOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/api/cooperatives/verify-otp', {
      method: 'POST',
      body: JSON.stringify({ code: otpInput }),
    });
    if (!res.ok) {
      toast.error(res.error || 'OTP मिलेन।');
      return;
    }
    toast.success(
      lang === 'ne'
        ? 'मोबाइल प्रमाणित भयो! अब तपाईंको पसल र उत्पादन तुरुन्त लाइभ गर्न सक्नुहुन्छ।'
        : 'Phone verified! You can now publish your store and products live immediately.'
    );
    await refreshSession();
    loadOverview();
  };

  const handleSaveStore = async (publish: boolean) => {
    if (!storeForm) return;
    setSavingStore(true);
    const res = await apiFetch('/api/coop-dashboard/store', {
      method: 'PUT',
      body: JSON.stringify({ ...storeForm, publish }),
    });
    setSavingStore(false);
    if (!res.ok) {
      toast.error(res.error || 'पसल सुरक्षित गर्न सकिएन।');
      return;
    }
    setConfirmPublishStore(false);
    toast.success(
      publish
        ? lang === 'ne'
          ? 'पसल सफलतापूर्वक प्रकाशित भयो!'
          : 'Storefront published live!'
        : lang === 'ne'
        ? 'मस्यौदा सुरक्षित भयो।'
        : 'Draft saved.'
    );
    const r = await apiFetch<{ cooperative: { slug: string }; store: Record<string, unknown> }>('/api/coop-dashboard/store');
    if (r.ok) {
      setStoreSlug(r.data.cooperative.slug);
      setStoreForm(hydrateStoreBuilderForm(r.data.store));
    }
    if (publish) {
      loadOverview();
    }
  };

  const moveSection = (idx: number, dir: -1 | 1) => {
    if (!storeForm) return;
    const sections = [...((storeForm.sections as Array<Record<string, unknown>>) || [])];
    const target = idx + dir;
    if (target < 0 || target >= sections.length) return;
    [sections[idx], sections[target]] = [sections[target], sections[idx]];
    setStoreForm({ ...storeForm, sections });
  };

  const buildRichFieldsFromAi = (
    generated: AiGeneratedPayload,
    aiLanguage: 'ne' | 'en',
    currentRich: ProductRichFormFields
  ): ProductRichFormFields => ({
    shortDescriptionNe: generated.short_description_ne || currentRich.shortDescriptionNe,
    shortDescriptionEn: generated.short_description_en || currentRich.shortDescriptionEn,
    aiDetails: {
      product_type_detected: generated.product_type_detected || currentRich.aiDetails.product_type_detected || '',
      highlights: generated.highlights || [],
      known_specifications: generated.known_specifications || [],
      ingredients_or_materials: generated.ingredients_or_materials || [],
      uses_and_benefits: generated.uses_and_benefits || [],
      preparation_or_usage: generated.preparation_or_usage || '',
      recipe_suggestions: generated.recipe_suggestions || [],
      storage_instructions: generated.storage_instructions || '',
      handling_instructions: generated.handling_instructions || '',
      safety_precautions: generated.safety_precautions || '',
      packaging_suggestions: generated.packaging_suggestions || '',
      needs_confirmation: generated.needs_confirmation || [],
    },
    seoTitleNe:
      aiLanguage === 'ne'
        ? generated.seo_title || currentRich.seoTitleNe
        : currentRich.seoTitleNe || generated.refined_name_ne || '',
    seoTitleEn:
      aiLanguage === 'en'
        ? generated.seo_title || currentRich.seoTitleEn
        : currentRich.seoTitleEn || generated.refined_name_en || '',
    seoMetaDescriptionNe:
      aiLanguage === 'ne'
        ? generated.seo_meta_description || currentRich.seoMetaDescriptionNe
        : currentRich.seoMetaDescriptionNe || generated.short_description_ne || '',
    seoMetaDescriptionEn:
      aiLanguage === 'en'
        ? generated.seo_meta_description || currentRich.seoMetaDescriptionEn
        : currentRich.seoMetaDescriptionEn || generated.short_description_en || '',
    seoKeywords: generated.search_keywords || currentRich.seoKeywords || [],
  });

  const handleApplyAiToCreate = ({
    generated,
    generationId,
    suggestedCategoryId,
    language: aiLang,
  }: {
    generated: AiGeneratedPayload;
    generationId?: string;
    suggestedCategoryId?: string;
    language: 'ne' | 'en';
  }) => {
    setNewProd((prev) => ({
      ...prev,
      nameNe: generated.refined_name_ne || prev.nameNe,
      nameEn: generated.refined_name_en || prev.nameEn,
      unitLabelNe: generated.unit_label_ne || prev.unitLabelNe,
      unitLabelEn: generated.unit_label_en || prev.unitLabelEn,
      globalCategoryId: prev.globalCategoryId || suggestedCategoryId || '',
      descriptionNe: generated.detailed_description_ne || prev.descriptionNe,
      descriptionEn: generated.detailed_description_en || prev.descriptionEn,
      aiAssisted: true,
      aiGenerationId: generationId || prev.aiGenerationId,
      aiConfirmed: false,
    }));
    setNewProdRich((prev) => buildRichFieldsFromAi(generated, aiLang, prev));
    setNewProdRichExpanded(true);
  };

  const handleApplyAiToEdit = ({
    generated,
    generationId,
    suggestedCategoryId,
    language: aiLang,
  }: {
    generated: AiGeneratedPayload;
    generationId?: string;
    suggestedCategoryId?: string;
    language: 'ne' | 'en';
  }) => {
    setEditingProd((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        nameNe: generated.refined_name_ne || prev.nameNe,
        nameEn: generated.refined_name_en || prev.nameEn,
        unitLabelNe: generated.unit_label_ne || prev.unitLabelNe,
        unitLabelEn: generated.unit_label_en || prev.unitLabelEn,
        globalCategoryId: prev.globalCategoryId || suggestedCategoryId || '',
        descriptionNe: generated.detailed_description_ne || prev.descriptionNe,
        descriptionEn: generated.detailed_description_en || prev.descriptionEn,
        aiAssisted: true,
        aiGenerationId: generationId || prev.aiGenerationId,
        aiConfirmed: false,
        rich: buildRichFieldsFromAi(generated, aiLang, prev.rich),
      };
    });
  };

  const handleProductVisionScan = async (target: 'create' | 'edit', fileOrDataUrl?: File | string) => {
    let dataUrl = typeof fileOrDataUrl === 'string' ? fileOrDataUrl : '';
    if (fileOrDataUrl instanceof File) {
      try {
        dataUrl = await optimizeImageFileToDataUrl(fileOrDataUrl);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'फोटो तयार गर्न सकिएन।');
        return;
      }
      if (target === 'create') {
        setNewProd((prev) => ({ ...prev, imageBase64: dataUrl }));
      } else {
        setEditingProd((prev) => (prev ? { ...prev, imageBase64: dataUrl } : prev));
      }
    }

    if (!dataUrl || !dataUrl.startsWith('data:image/')) {
      toast.error(lang === 'ne' ? 'कृपया पहिले उत्पादनको फोटो छान्नुहोस्।' : 'Please select a product image first.');
      return;
    }

    setVisionScanning(target);
    const hint =
      target === 'create'
        ? newProd.nameNe || newProd.nameEn
        : editingProd?.nameNe || editingProd?.nameEn || '';
    const res = await apiFetch<{
      generated: AiGeneratedPayload;
      suggestedCategoryId: string;
    }>('/api/coop-dashboard/products/ai-vision', {
      method: 'POST',
      body: JSON.stringify({ imageDataUrl: dataUrl, language: lang, hint }),
    });
    setVisionScanning(null);

    if (!res.ok) {
      toast.error(res.error || (lang === 'ne' ? 'फोटोबाट विवरण तान्न सकिएन।' : 'Photo scan failed.'));
      return;
    }

    if (target === 'create') {
      handleApplyAiToCreate({
        generated: res.data.generated,
        suggestedCategoryId: res.data.suggestedCategoryId,
        language: lang,
      });
    } else {
      handleApplyAiToEdit({
        generated: res.data.generated,
        suggestedCategoryId: res.data.suggestedCategoryId,
        language: lang,
      });
    }

    toast.success(
      lang === 'ne'
        ? 'फोटो स्क्यान गरी उत्पादन विवरण भरियो! कृपया जाँच गरी सुरक्षित गर्नुहोस्।'
        : 'Extracted product details from photo! Please review and save.'
    );
  };

  const handleToggleQuickEdit = () => {
    if (quickEditMode) {
      setQuickEditMode(false);
      return;
    }
    const seed: Record<string, { priceNpr: string; discountPriceNpr: string; stockDelta: string }> = {};
    for (const p of products) {
      seed[String(p.id)] = {
        priceNpr: String(p.price_npr ?? ''),
        discountPriceNpr:
          p.discount_price_npr !== null && p.discount_price_npr !== undefined
            ? String(p.discount_price_npr)
            : '',
        stockDelta: '',
      };
    }
    setQuickEdits(seed);
    setQuickEditMode(true);
  };

  const handleSaveQuickEdits = async () => {
    const updates: Array<{
      id: string;
      priceNpr?: number;
      discountPriceNpr?: number | null;
      stockDelta?: number;
    }> = [];

    for (const p of products) {
      const id = String(p.id);
      const draft = quickEdits[id];
      if (!draft) continue;

      const origPrice = String(p.price_npr ?? '');
      const origDisc =
        p.discount_price_npr !== null && p.discount_price_npr !== undefined
          ? String(p.discount_price_npr)
          : '';
      const deltaNum = draft.stockDelta.trim() ? Math.floor(Number(draft.stockDelta)) : 0;

      const priceChanged = draft.priceNpr.trim() !== origPrice;
      const discChanged = draft.discountPriceNpr.trim() !== origDisc;
      const stockChanged = Number.isFinite(deltaNum) && deltaNum !== 0;

      if (!priceChanged && !discChanged && !stockChanged) continue;

      const entry: {
        id: string;
        priceNpr?: number;
        discountPriceNpr?: number | null;
        stockDelta?: number;
      } = { id };

      if (priceChanged) entry.priceNpr = Number(draft.priceNpr);
      if (discChanged) {
        entry.discountPriceNpr = draft.discountPriceNpr.trim() === '' ? null : Number(draft.discountPriceNpr);
      }
      if (stockChanged) entry.stockDelta = deltaNum;
      updates.push(entry);
    }

    if (updates.length === 0) {
      toast.message(lang === 'ne' ? 'कुनै परिवर्तन भेटिएन।' : 'No edits detected.');
      setQuickEditMode(false);
      return;
    }

    setSavingQuickEdits(true);
    const res = await apiFetch<{ ok: boolean; updatedCount: number; stockAdjustedCount: number }>(
      '/api/coop-dashboard/products/bulk-quick-update',
      {
        method: 'PATCH',
        body: JSON.stringify({ updates }),
      }
    );
    setSavingQuickEdits(false);
    if (!res.ok) {
      toast.error(res.error || (lang === 'ne' ? 'द्रुत अद्यावधिक असफल।' : 'Quick update failed.'));
      return;
    }

    toast.success(
      lang === 'ne'
        ? `${res.data.updatedCount} मूल्य र ${res.data.stockAdjustedCount} स्टक अद्यावधिक गरियो!`
        : `Updated ${res.data.updatedCount} price(s) and ${res.data.stockAdjustedCount} stock item(s)!`
    );
    setQuickEditMode(false);
    const prodRes = await apiFetch<{ products: Array<Record<string, unknown>> }>('/api/coop-dashboard/products');
    if (prodRes.ok) setProducts(prodRes.data.products);
    loadOverview();
  };

  const handleShareProductWhatsApp = async (p: Record<string, unknown>) => {
    const slug = String(p.slug || '');
    if (!slug) return;
    const url = `${window.location.origin}/product/${encodeURIComponent(slug)}`;
    const name = lang === 'ne' ? String(p.name_ne || p.name_en) : String(p.name_en || p.name_ne);
    const effective =
      p.discount_price_npr && Number(p.discount_price_npr) > 0
        ? Number(p.discount_price_npr)
        : Number(p.price_npr || 0);
    const text =
      lang === 'ne'
        ? `${name} — ${formatNPR(effective, 'ne')}\nहाम्रो सहकारी बजार नेपाल पसलबाट अर्डर गर्नुहोस्:\n${url}`
        : `${name} — ${formatNPR(effective, 'en')}\nOrder directly from our Sahakari Bazar Nepal store:\n${url}`;
    try {
      await navigator.clipboard?.writeText(text);
      toast.success(lang === 'ne' ? 'प्रोमो सन्देश कपी गरियो — WhatsApp खुल्दैछ।' : 'Promo message copied.');
    } catch {
      // ignore clipboard errors
    }
    const a = document.createElement('a');
    a.href = `https://wa.me/?text=${encodeURIComponent(text)}`;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.click();
  };

  const handleLoadAiInsights = async () => {
    setAiInsightsLoading(true);
    const res = await apiFetch<{
      insights: { headline: string; summary: string; actionItems: string[] };
    }>('/api/coop-dashboard/overview/ai-insights', {
      method: 'POST',
      body: JSON.stringify({ language: lang }),
    });
    setAiInsightsLoading(false);
    if (!res.ok) {
      toast.error(res.error || (lang === 'ne' ? 'AI सल्लाह तयार गर्न सकिएन।' : 'Failed to load AI insights.'));
      return;
    }
    setAiInsights(res.data.insights);
  };

  const handleCopilotApplied = async (affectedAreas: string[]) => {
    const areas = new Set(affectedAreas);
    const jobs: Array<Promise<unknown>> = [loadOverview()];
    if (areas.has('products')) {
      jobs.push(
        apiFetch<{ products: Array<Record<string, unknown>> }>('/api/coop-dashboard/products').then((r) => {
          if (r.ok) setProducts(r.data.products);
        })
      );
    }
    if (areas.has('inventory')) {
      jobs.push(
        apiFetch<{ movements: Array<Record<string, unknown>> }>('/api/coop-dashboard/inventory-movements').then(
          (r) => {
            if (r.ok) setMovements(r.data.movements);
          }
        )
      );
    }
    if (areas.has('orders')) {
      jobs.push(loadOrders(orderStatusFilter));
    }
    if (areas.has('promotions')) {
      jobs.push(
        apiFetch<{ promotions: Array<Record<string, unknown>> }>('/api/coop-dashboard/promotions').then((r) => {
          if (r.ok) setPromotions(r.data.promotions);
        })
      );
    }
    if (areas.has('delivery')) {
      jobs.push(
        apiFetch<{ config: Record<string, unknown> }>('/api/coop-dashboard/delivery').then((r) => {
          if (r.ok) setDeliveryConfig(r.data.config);
        })
      );
    }
    if (areas.has('store')) {
      jobs.push(
        apiFetch<{ cooperative: { slug: string }; store: Record<string, unknown> }>(
          '/api/coop-dashboard/store'
        ).then((r) => {
          if (r.ok) {
            setStoreSlug(r.data.cooperative.slug);
            setStoreForm(hydrateStoreBuilderForm(r.data.store));
          }
        })
      );
    }
    await Promise.all(jobs);
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newProd.aiAssisted && !newProd.aiConfirmed) {
      toast.error(
        lang === 'ne'
          ? 'कृपया AI बाट तयार भएको विवरण, मूल्य, तौल र मितिहरू जाँच गरी पुष्टि बक्समा चिन्ह लगाउनुहोस्।'
          : 'Please check the review confirmation box to verify AI-drafted product details before saving.'
      );
      return;
    }
    setSavingProduct(true);
    const autoNameEn =
      newProd.nameEn.trim() ||
      newProd.nameNe
        .trim()
        .slice(0, 80);
    const autoSku =
      newProd.sku.trim() ||
      `${(String(coop?.slug || 'PRD').replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toUpperCase() || 'PRD')}-${Math.floor(1000 + Math.random() * 9000)}`;
    const autoOrigin = newProd.originDistrict.trim() || String(coop?.district || '');
    const autoProducer =
      newProd.producerType === 'member'
        ? (() => {
            const m = members.find((x) => x.id === newProd.producerMemberId);
            return m ? m.name_ne || m.name_en : '';
          })()
        : newProd.producerName.trim() || String(coop?.name_ne || coop?.name_en || '');
    if (ownershipLabels.showMemberOption && newProd.producerType === 'member' && !newProd.producerMemberId) {
      setSavingProduct(false);
      toast.error(
        lang === 'ne'
          ? 'कृपया उत्पादक छान्नुहोस् वा "+ नयाँ सदस्य/उत्पादक थप्नुहोस्" थिच्नुहोस्।'
          : 'Please select a producer or click "+ Add New Member / Producer".'
      );
      return;
    }
    const res = await apiFetch('/api/coop-dashboard/products', {
      method: 'POST',
      body: JSON.stringify({
        ...newProd,
        nameEn: autoNameEn,
        sku: autoSku,
        originDistrict: autoOrigin,
        producerName: autoProducer,
        producerType: newProd.producerType,
        producerMemberId: newProd.producerType === 'member' ? newProd.producerMemberId : null,
        shortDescriptionNe: newProdRich.shortDescriptionNe,
        shortDescriptionEn: newProdRich.shortDescriptionEn,
        aiDetails: newProdRich.aiDetails,
        seoTitleNe: newProdRich.seoTitleNe,
        seoTitleEn: newProdRich.seoTitleEn,
        seoMetaDescriptionNe: newProdRich.seoMetaDescriptionNe,
        seoMetaDescriptionEn: newProdRich.seoMetaDescriptionEn,
        seoKeywords: newProdRich.seoKeywords,
        priceNpr: Number(newProd.priceNpr),
        discountPriceNpr: newProd.discountPriceNpr ? Number(newProd.discountPriceNpr) : null,
        stockQuantity: Number(newProd.stockQuantity || 10),
        lowStockThreshold: Number(newProd.lowStockThreshold || 5),
        minOrderQty: Math.max(1, Number(newProd.minOrderQty || 1)),
      }),
    });
    setSavingProduct(false);
    if (!res.ok) {
      toast.error(res.error || 'उत्पादन थप्न सकिएन।');
      return;
    }
    toast.success(lang === 'ne' ? 'उत्पादन सुरक्षित भयो!' : 'Product added!');
    setNewProd({
      ...newProd,
      nameNe: '',
      nameEn: '',
      sku: '',
      priceNpr: '',
      discountPriceNpr: '',
      minOrderQty: '1',
      supplyCapacity: '',
      productionLocation: '',
      b2bEnabled: true,
      producerName: '',
      producerType: 'cooperative',
      producerMemberId: '',
      descriptionNe: '',
      descriptionEn: '',
      isFeatured: false,
      imageBase64: '',
      aiAssisted: false,
      aiGenerationId: '',
      aiConfirmed: false,
    });
    setNewProdRich(EMPTY_RICH_FIELDS);
    setNewProdRichExpanded(false);
    const prodRes = await apiFetch<{ products: Array<Record<string, unknown>> }>('/api/coop-dashboard/products');
    if (prodRes.ok) setProducts(prodRes.data.products);
  };

  const handleUpdateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProd) return;
    if (editingProd.aiAssisted && !editingProd.aiConfirmed) {
      toast.error(
        lang === 'ne'
          ? 'कृपया AI बाट तयार भएको विवरण जाँच गरी पुष्टि बक्समा चिन्ह लगाउनुहोस्।'
          : 'Please verify AI-drafted fields by checking the confirmation box before saving.'
      );
      return;
    }
    setSavingProduct(true);
    const res = await apiFetch(`/api/coop-dashboard/products/${editingProd.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        nameNe: editingProd.nameNe,
        nameEn: editingProd.nameEn,
        sku: editingProd.sku,
        shortDescriptionNe: editingProd.rich.shortDescriptionNe,
        shortDescriptionEn: editingProd.rich.shortDescriptionEn,
        descriptionNe: editingProd.descriptionNe,
        descriptionEn: editingProd.descriptionEn,
        aiDetails: editingProd.rich.aiDetails,
        seoTitleNe: editingProd.rich.seoTitleNe,
        seoTitleEn: editingProd.rich.seoTitleEn,
        seoMetaDescriptionNe: editingProd.rich.seoMetaDescriptionNe,
        seoMetaDescriptionEn: editingProd.rich.seoMetaDescriptionEn,
        seoKeywords: editingProd.rich.seoKeywords,
        aiAssisted: editingProd.aiAssisted,
        aiGenerationId: editingProd.aiGenerationId || undefined,
        priceNpr: Number(editingProd.priceNpr),
        discountPriceNpr: editingProd.discountPriceNpr === '' ? null : Number(editingProd.discountPriceNpr),
        unitLabelNe: editingProd.unitLabelNe,
        unitLabelEn: editingProd.unitLabelEn,
        listingType: editingProd.listingType,
        minOrderQty: Math.max(1, Number(editingProd.minOrderQty || 1)),
        supplyCapacity: editingProd.supplyCapacity,
        productionLocation: editingProd.productionLocation,
        b2bEnabled: editingProd.b2bEnabled,
        globalCategoryId: editingProd.globalCategoryId || null,
        coopCategoryId: editingProd.coopCategoryId || null,
        originDistrict: editingProd.originDistrict,
        producerName: editingProd.producerName,
        producerType: editingProd.producerType,
        producerMemberId: editingProd.producerType === 'member' ? editingProd.producerMemberId : null,
        lowStockThreshold: Number(editingProd.lowStockThreshold || 5),
        availabilityStatus: editingProd.availabilityStatus,
        status: editingProd.status,
        isFeatured: editingProd.isFeatured,
        imageBase64: editingProd.imageBase64 || undefined,
      }),
    });
    setSavingProduct(false);
    if (!res.ok) {
      toast.error(res.error || 'उत्पादन अद्यावधिक गर्न सकिएन।');
      return;
    }
    toast.success(lang === 'ne' ? 'उत्पादन विवरण सुरक्षित भयो!' : 'Product updated!');
    setEditingProd(null);
    const prodRes = await apiFetch<{ products: Array<Record<string, unknown>> }>('/api/coop-dashboard/products');
    if (prodRes.ok) setProducts(prodRes.data.products);
  };

  const startEditingProduct = (p: Record<string, unknown>) => {
    const rawAi = (p.ai_details_json as ProductAiDetails) || {};
    const rawKeywords = Array.isArray(p.seo_keywords_json) ? (p.seo_keywords_json as string[]) : [];
    setEditingProd({
      id: String(p.id),
      nameNe: String(p.name_ne || ''),
      nameEn: String(p.name_en || ''),
      sku: String(p.sku || ''),
      priceNpr: String(p.price_npr ?? ''),
      discountPriceNpr: p.discount_price_npr !== null && p.discount_price_npr !== undefined ? String(p.discount_price_npr) : '',
      unitLabelNe: String(p.unit_label_ne || 'के.जी.'),
      unitLabelEn: String(p.unit_label_en || 'kg'),
      listingType: String(p.listing_type || 'product'),
      minOrderQty: String(p.min_order_qty ?? '1'),
      supplyCapacity: String(p.supply_capacity || ''),
      productionLocation: String(p.production_location || ''),
      b2bEnabled: p.b2b_enabled !== false,
      globalCategoryId: String(p.global_category_id || ''),
      coopCategoryId: String(p.coop_category_id || ''),
      originDistrict: String(p.origin_district || ''),
      producerName: String(p.producer_name || ''),
      producerType: p.producer_type === 'member' && p.producer_member_id ? 'member' : 'cooperative',
      producerMemberId: String(p.producer_member_id || ''),
      lowStockThreshold: String(p.low_stock_threshold ?? '5'),
      availabilityStatus: String(p.availability_status || 'in_stock'),
      status: String(p.status || 'draft'),
      isFeatured: Boolean(p.is_featured),
      descriptionNe: String(p.description_ne || ''),
      descriptionEn: String(p.description_en || ''),
      existingImageUrl: String(p.image_url || ''),
      imageBase64: '',
      aiAssisted: Boolean(p.ai_assisted),
      aiGenerationId: '',
      aiConfirmed: true,
      rich: {
        shortDescriptionNe: String(p.short_description_ne || ''),
        shortDescriptionEn: String(p.short_description_en || ''),
        aiDetails: {
          highlights: rawAi.highlights || [],
          known_specifications: rawAi.known_specifications || [],
          ingredients_or_materials: rawAi.ingredients_or_materials || [],
          uses_and_benefits: rawAi.uses_and_benefits || [],
          preparation_or_usage: rawAi.preparation_or_usage || '',
          recipe_suggestions: rawAi.recipe_suggestions || [],
          storage_instructions: rawAi.storage_instructions || '',
          handling_instructions: rawAi.handling_instructions || '',
          safety_precautions: rawAi.safety_precautions || '',
          packaging_suggestions: rawAi.packaging_suggestions || '',
          needs_confirmation: rawAi.needs_confirmation || [],
        },
        seoTitleNe: String(p.seo_title_ne || ''),
        seoTitleEn: String(p.seo_title_en || ''),
        seoMetaDescriptionNe: String(p.seo_meta_description_ne || ''),
        seoMetaDescriptionEn: String(p.seo_meta_description_en || ''),
        seoKeywords: rawKeywords,
      },
    });
  };

  const navItems: Array<{ id: CoopTab; ne: string; en: string; icon: React.ReactNode }> = [
    { id: 'overview', ne: 'अवलोकन', en: 'Overview', icon: <LayoutDashboard className="w-4 h-4" /> },
    {
      id: 'profile',
      ne: isHomeSeller ? 'मेरो ठेगाना र कागजात' : 'प्रोफाइल र दर्ता',
      en: isHomeSeller ? 'Location & Docs' : 'Profile & Verification',
      icon: <ShieldCheck className="w-4 h-4" />,
    },
    {
      id: 'store_builder',
      ne: isHomeSeller ? 'मेरो पसल डिजाइन' : 'स्टोर डिजाइन (बिल्डर)',
      en: isHomeSeller ? 'Shop Design' : 'Storefront Builder',
      icon: <Paintbrush className="w-4 h-4" />,
    },
    { id: 'products', ne: isHomeSeller ? 'मेरा उत्पादनहरू' : 'उत्पादन, सेवा र वर्ग', en: isHomeSeller ? 'My Products' : 'Products & Services', icon: <Package className="w-4 h-4" /> },
    {
      id: 'members',
      ne: isHomeSeller ? 'सदस्य / उत्पादक (ऐच्छिक)' : 'सदस्य / उत्पादक',
      en: isHomeSeller ? 'Members (Optional)' : 'Members / Producers',
      icon: <Users className="w-4 h-4" />,
    },
    {
      id: 'social_impact',
      ne: 'सामाजिक योगदान',
      en: 'Social Impact',
      icon: <HeartHandshake className="w-4 h-4" />,
    },
    { id: 'inventory', ne: 'मौज्दात (Inventory)', en: 'Inventory', icon: <Boxes className="w-4 h-4" /> },
    { id: 'orders', ne: 'अर्डर व्यवस्थापन', en: 'Orders', icon: <ShoppingCart className="w-4 h-4" /> },
    {
      id: 'b2b',
      ne: isHomeSeller ? 'थोक / B2B (ऐच्छिक)' : 'B2B व्यापार र च्याट',
      en: isHomeSeller ? 'Wholesale / B2B (Optional)' : 'B2B Trade & Chat',
      icon: <Briefcase className="w-4 h-4" />,
    },
    { id: 'customers', ne: 'ग्राहकहरू', en: 'Customers', icon: <Users className="w-4 h-4" /> },
    { id: 'reports', ne: 'इनसाइट्स र प्रतिवेदन', en: 'Insights & Reports', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'promotions', ne: 'कूपन र छुट', en: 'Promotions', icon: <Tag className="w-4 h-4" /> },
    { id: 'delivery', ne: 'डेलिभरी सेटिङ', en: 'Delivery', icon: <Truck className="w-4 h-4" /> },
    {
      id: 'staff',
      ne: isHomeSeller ? 'कर्मचारी (ऐच्छिक)' : 'कर्मचारी र अनुमति',
      en: isHomeSeller ? 'Staff (Optional)' : 'Staff & Roles',
      icon: <Users className="w-4 h-4" />,
    },
    ...(SHOW_PUBLIC_PRICING_PLANS
      ? [{ id: 'billing' as CoopTab, ne: 'सदस्यता र बिलिङ', en: 'Subscription', icon: <CreditCard className="w-4 h-4" /> }]
      : []),
    { id: 'support', ne: 'सूचना र सहायता', en: 'Support', icon: <HelpCircle className="w-4 h-4" /> },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Sidebar (240px desktop feel) */}
      <aside className="lg:col-span-3 bg-white border border-[#E5E7EB] rounded-xl p-3.5 sm:p-4 space-y-3 lg:space-y-4">
        <div className="pb-2.5 lg:pb-3 border-b border-[#E5E7EB] flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-lg border border-[#E5E7EB] bg-white overflow-hidden shrink-0">
              <SafeImage
                src={String(coopStore?.logo_url || coop?.logo_url || '')}
                alt={coop ? (lang === 'ne' ? String(coop.name_ne) : String(coop.name_en)) : 'Store Logo'}
                variant="store"
                compact
                lang={lang}
                className="w-full h-full object-cover"
              />
            </div>
            <div className="min-w-0">
              <span
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[11px] sm:text-[12px] font-semibold ${coopTrustBadge.className}`}
              >
                {coopTrustBadge.tier === 'home_producer' ? (
                  <Home className="w-2.5 h-2.5 shrink-0" />
                ) : coopTrustBadge.tier === 'community_group' ? (
                  <Users className="w-2.5 h-2.5 shrink-0" />
                ) : (
                  <ShieldCheck className="w-2.5 h-2.5 shrink-0" />
                )}
                <span className="truncate">{lang === 'ne' ? coopTrustBadge.labelNe : coopTrustBadge.labelEn}</span>
              </span>
              <p className="font-semibold text-sm text-[#18181B] truncate mt-0.5">
                {coop ? (lang === 'ne' ? String(coop.name_ne) : String(coop.name_en)) : '...'}
              </p>
              <p className="text-xs mt-0.5 font-medium text-[#0F6B46]">
                {coop ? labelFor(STATUS_LABELS, String(coop.status), lang) : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileNavOpen((v) => !v)}
            aria-expanded={mobileNavOpen}
            aria-label={
              mobileNavOpen
                ? lang === 'ne'
                  ? 'मेनु लुकाउनुहोस्'
                  : 'Hide menu'
                : lang === 'ne'
                ? 'मेनु देखाउनुहोस्'
                : 'Show menu'
            }
            className="lg:hidden inline-flex items-center gap-1 h-9 px-2.5 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] hover:bg-[#F3F4F6] text-xs font-semibold text-[#18181B] shrink-0 cursor-pointer"
          >
            <Menu className="w-4 h-4 text-[#0F6B46]" />
            <span>
              {mobileNavOpen
                ? lang === 'ne'
                  ? 'लुकाउनुहोस्'
                  : 'Hide'
                : lang === 'ne'
                ? 'मेनु'
                : 'Menu'}
            </span>
            {mobileNavOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>

        {/* Mobile compact icon-only quick bar when full menu is collapsed */}
        {!mobileNavOpen && (
          <div className="lg:hidden flex items-center gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">
            {navItems.map((item) => {
              const active = tab === item.id;
              const label = lang === 'ne' ? item.ne : item.en;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  title={label}
                  aria-label={label}
                  className={`shrink-0 h-10 w-10 rounded-lg inline-flex items-center justify-center border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#0C2E22] text-white border-[#0C2E22]'
                      : 'bg-[#FAFAFA] text-[#1F2937] border-[#E5E7EB] hover:bg-[#F3F4F6]'
                  }`}
                >
                  {item.icon}
                </button>
              );
            })}
          </div>
        )}

        <nav className={`${mobileNavOpen ? 'block' : 'hidden'} lg:block space-y-1`}>
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setMobileNavOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                tab === item.id ? 'bg-[#0C2E22] text-white' : 'text-[#1F2937] hover:bg-[#F3F4F6] hover:text-[#18181B]'
              }`}
            >
              {item.icon}
              <span>{lang === 'ne' ? item.ne : item.en}</span>
            </button>
          ))}
        </nav>

        <div className={`${mobileNavOpen ? 'block' : 'hidden'} lg:block pt-3 border-t border-[#E5E7EB]`}>
          <button
            type="button"
            onClick={logout}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-[#1F2937] hover:bg-red-50 hover:text-[#B91C1C] transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>{lang === 'ne' ? 'बाहिर निस्कनुहोस् (Sign Out)' : 'Sign Out'}</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="lg:col-span-9 space-y-6">
        {/* Approval / OTP Guard Banner */}
        {coop && coop.status === 'pending_otp' && (
          <form
            onSubmit={handleVerifyCoopOtp}
            className="p-4 rounded-xl border border-amber-300 bg-amber-50 space-y-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-amber-900">
                <p className="font-semibold">{lang === 'ne' ? 'मोबाइल OTP प्रमाणीकरण बाँकी छ' : 'Mobile OTP Verification Pending'}</p>
                <p>
                  {lang === 'ne'
                    ? `पसल समीक्षाको लागि पठाउन ${String(coop.contact_phone || '')} मा आएको OTP कोड प्रविष्ट गर्नुहोस्।`
                    : `Enter the OTP sent to ${String(coop.contact_phone || 'your phone')} to move to admin review.`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  value={otpInput}
                  onChange={(e) => setOtpInput(e.target.value)}
                  placeholder="OTP Code"
                  className="w-32 h-9 bg-white font-mono"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={otpResending || otpResendCooldown > 0}
                  onClick={() => void handleResendCoopOtp(String(coop.contact_phone || ''))}
                  className="bg-white"
                >
                  {otpResending
                    ? lang === 'ne'
                      ? 'पठाउँदै...'
                      : 'Sending...'
                    : otpResendCooldown > 0
                    ? lang === 'ne'
                      ? `पुनः (${otpResendCooldown}s)`
                      : `Resend (${otpResendCooldown}s)`
                    : lang === 'ne'
                    ? 'OTP पुनः पठाउनुहोस्'
                    : 'Resend OTP'}
                </Button>
                <Button type="submit" size="sm">
                  {lang === 'ne' ? 'प्रमाणित' : 'Verify'}
                </Button>
              </div>
            </div>
            {otpResendNotice && (
              <p className="text-xs text-[#0F6B46] font-mono bg-white border border-amber-200 rounded-lg px-2.5 py-1.5">
                {otpResendNotice}
              </p>
            )}
          </form>
        )}

        {coop && coop.status !== 'approved' && coop.status !== 'pending_otp' && (() => {
          const needsCoreProfile =
            !String(coop.province || '').trim() ||
            !String(coop.district || '').trim() ||
            !String(coop.municipality || '').trim() ||
            !String(coop.authorized_rep_name || '').trim();
          const isPendingReview = coop.status === 'pending_review';
          const isBlockedStatus = coop.status === 'rejected' || coop.status === 'suspended';
          return (
            <div
              className={`p-4 rounded-xl border text-xs sm:text-sm flex flex-wrap items-center justify-between gap-3 ${
                isBlockedStatus
                  ? 'border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]'
                  : isPendingReview
                  ? 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1E3A8A]'
                  : 'border-[#E5E7EB] bg-white text-[#1F2937]'
              }`}
            >
              <div>
                <strong className={isBlockedStatus ? 'text-[#7F1D1D]' : isPendingReview ? 'text-[#1E40AF]' : 'text-[#18181B]'}>
                  {lang === 'ne' ? 'स्थिति:' : 'Status:'} {labelFor(STATUS_LABELS, String(coop.status), lang)}
                </strong>{' '}
                —{' '}
                {isBlockedStatus
                  ? lang === 'ne'
                    ? 'तपाईंको खाता हाल सार्वजनिक रूपमा देखिएको छैन। थप जानकारीका लागि प्लेटफर्म सपोर्टमा सम्पर्क गर्नुहोस्।'
                    : 'Your store is currently hidden from the marketplace. Please contact support for details.'
                  : needsCoreProfile
                  ? lang === 'ne'
                    ? 'पसल तुरुन्त लाइभ गर्न पहिले ठेगाना र सम्पर्क व्यक्तिको विवरण पूरा गर्नुहोस्।'
                    : 'Complete your address and contact person first so your shop can go live immediately.'
                  : lang === 'ne'
                  ? 'तपाईंको पसल र उत्पादन स्व-घोषित रूपमा तुरुन्त लाइभ गर्न मिल्छ! पछि कागजात अपलोड गरी “प्रमाणित संस्था” ब्याज लिन सक्नुहुन्छ।'
                  : 'You can publish your store and products live right now as Self-Listed! Upload documents anytime later to earn the Verified Org badge.'}
              </div>
              {isPendingReview && needsCoreProfile && tab !== 'overview' && tab !== 'profile' && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => handleChecklistNavigate('profile', 'org-core-identity')}
                  className="whitespace-nowrap shrink-0"
                >
                  {lang === 'ne' ? 'प्रोफाइल पूरा गर्नुहोस्' : 'Complete Profile'}
                </Button>
              )}
              {isPendingReview && !needsCoreProfile && tab !== 'profile' && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => handleChecklistNavigate('profile', 'org-verification-docs')}
                  className="whitespace-nowrap shrink-0 bg-white border-[#93C5FD] text-[#1E40AF]"
                >
                  {lang === 'ne' ? 'कागजात थप्नुहोस् (ऐच्छिक)' : 'Verify Docs (Optional)'}
                </Button>
              )}
            </div>
          );
        })()}

        {/* TAB: OVERVIEW */}
        {tab === 'overview' && (
          <div className="space-y-6">
            {/* Simplified 3-Button Quick Action Bar for Home-Based Producers (only once core location is saved) */}
            {coop &&
              isHomeSeller &&
              Boolean(
                String(coop.province || '').trim() &&
                  String(coop.district || '').trim() &&
                  String(coop.municipality || '').trim() &&
                  String(coop.authorized_rep_name || '').trim()
              ) && (
              <div className="bg-[#FFF7ED] border border-[#FED7AA] rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[#9A3412]">
                    <Home className="w-4 h-4 shrink-0" />
                    <p className="text-xs sm:text-sm font-bold">
                      {lang === 'ne' ? 'घरैको उत्पादक — ३ सजिला काम' : 'Home Producer — 3 Simple Actions'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleChecklistNavigate('profile', 'org-verification-docs')}
                    className="text-[13px] font-medium text-[#9A3412] hover:underline cursor-pointer"
                  >
                    {lang === 'ne' ? 'पछि संस्थामा अपग्रेड गर्न मिल्छ →' : 'Upgrade to registered org anytime →'}
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setTab('products')}
                    className="flex items-center justify-center gap-2 h-11 rounded-lg bg-[#0C2E22] text-white hover:bg-[#0F6B46] text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span>{lang === 'ne' ? '१. उत्पादन थप्नुहोस्' : '1. Add Product'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('orders')}
                    className="flex items-center justify-center gap-2 h-11 rounded-lg bg-white border border-[#FED7AA] text-[#18181B] hover:border-[#9A3412] text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <ShoppingCart className="w-4 h-4 text-[#9A3412] shrink-0" />
                    <span>{lang === 'ne' ? '२. अर्डर हेर्नुहोस्' : '2. View Orders'}</span>
                  </button>
                  {String(coop.slug || '') ? (
                    <a
                      href={`https://wa.me/?text=${encodeURIComponent(
                        lang === 'ne'
                          ? `${String(coopStore?.store_name_ne || coop.name_ne)} — मेरो पसल सहकारी बजारमा हेर्नुहोस्: ${window.location.origin}/store/${String(coop.slug)}`
                          : `Check out ${String(coopStore?.store_name_en || coop.name_en)} on Sahakari Bazar Nepal: ${window.location.origin}/store/${String(coop.slug)}`
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-center gap-2 h-11 rounded-lg bg-[#0F6B46] text-white hover:bg-[#0C5A3B] text-xs font-semibold transition-colors"
                    >
                      <MessageCircle className="w-4 h-4 shrink-0" />
                      <span>{lang === 'ne' ? '३. WhatsApp मा सेयर' : '3. Share on WhatsApp'}</span>
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShareQrOpen(true)}
                      className="flex items-center justify-center gap-2 h-11 rounded-lg bg-[#0F6B46] text-white hover:bg-[#0C5A3B] text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <Share2 className="w-4 h-4 shrink-0" />
                      <span>{lang === 'ne' ? '३. पसल सेयर गर्नुहोस्' : '3. Share Shop'}</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Subtle Real-Data Playful Milestone Strip */}
            {coop && (
              <div className="bg-white border border-[#E5E7EB] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <div className="w-9 h-9 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] flex items-center justify-center shrink-0">
                    <Award className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#18181B]">
                      {earnedMilestones === 3
                        ? lang === 'ne'
                          ? 'बधाई छ! तपाईंले ३ वटै मुख्य कोसेढुङ्गा पार गर्नुभयो'
                          : 'Congratulations! All 3 Seller Milestones Reached'
                        : earnedMilestones === 2
                        ? lang === 'ne'
                          ? 'राम्रो प्रगति! अब पहिलो अर्डरको प्रतीक्षा छ'
                          : 'Great progress! Just your first order away'
                        : earnedMilestones === 1
                        ? lang === 'ne'
                          ? 'सुरुवात सफल भयो! अर्को चरण पूरा गर्दै जानुहोस्'
                          : 'Great start! Keep going to unlock your next milestone'
                        : lang === 'ne'
                        ? 'तपाईंको अनलाइन यात्रा सुरु गरौँ'
                        : 'Let us unlock your first seller milestone'}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[13px]">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border ${
                          hasFirstProduct
                            ? 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0] font-semibold'
                            : 'bg-[#FAFAFA] text-[#4B5563] border-[#E5E7EB]'
                        }`}
                      >
                        <Check className={`w-3 h-3 ${hasFirstProduct ? 'opacity-100' : 'opacity-30'}`} />
                        {lang === 'ne' ? 'पहिलो उत्पादन' : 'First Product'}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border ${
                          hasPublishedStore
                            ? 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0] font-semibold'
                            : 'bg-[#FAFAFA] text-[#4B5563] border-[#E5E7EB]'
                        }`}
                      >
                        <Check className={`w-3 h-3 ${hasPublishedStore ? 'opacity-100' : 'opacity-30'}`} />
                        {lang === 'ne' ? 'पसल प्रकाशित' : 'Store Live'}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border ${
                          hasFirstOrder
                            ? 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0] font-semibold'
                            : 'bg-[#FAFAFA] text-[#4B5563] border-[#E5E7EB]'
                        }`}
                      >
                        <Check className={`w-3 h-3 ${hasFirstOrder ? 'opacity-100' : 'opacity-30'}`} />
                        {lang === 'ne' ? 'पहिलो अर्डर' : 'First Order'}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="text-xs font-bold text-[#0F6B46] tabular-nums shrink-0">
                  {lang === 'ne'
                    ? `${toNepaliDigits(earnedMilestones)} / ३ पूरा`
                    : `${earnedMilestones} / 3 Earned`}
                </div>
              </div>
            )}

            {coop && (
              <DashboardLaunchChecklist
                lang={lang}
                coop={coop}
                store={coopStore}
                productStats={productStats}
                documentsCount={documentsCount}
                onNavigateTab={handleChecklistNavigate}
              />
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="bg-white border border-[#E5E7EB] rounded-xl p-4">
                <p className="text-xs text-[#1F2937]">{lang === 'ne' ? 'कुल बिक्री' : 'Total Sales'}</p>
                <p className="text-xl font-bold text-[#18181B] tabular-nums mt-1">
                  {formatNPR(metrics?.total_sales || 0, lang)}
                </p>
              </div>
              <div className="bg-white border border-[#E5E7EB] rounded-xl p-4">
                <p className="text-xs text-[#1F2937]">{lang === 'ne' ? 'आजको बिक्री' : "Today's Sales"}</p>
                <p className="text-xl font-bold text-[#0F6B46] tabular-nums mt-1">
                  {formatNPR(metrics?.today_sales || 0, lang)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTab('orders')}
                className="bg-white border border-[#E5E7EB] hover:border-[#0F6B46] rounded-xl p-4 text-left cursor-pointer"
              >
                <p className="text-xs text-[#1F2937]">{lang === 'ne' ? 'प्रतीक्षारत अर्डर' : 'Pending Orders'}</p>
                <p className="text-xl font-bold text-[#0F6B46] tabular-nums mt-1">
                  {lang === 'ne' ? toNepaliDigits(metrics?.pending_orders || 0) : metrics?.pending_orders || 0}
                </p>
              </button>
              <button
                type="button"
                onClick={() => setTab('products')}
                className="bg-white border border-[#E5E7EB] hover:border-[#18181B] rounded-xl p-4 text-left cursor-pointer"
              >
                <p className="text-xs text-[#1F2937]">{lang === 'ne' ? 'प्रकाशित उत्पादन' : 'Published Products'}</p>
                <p className="text-xl font-bold text-[#18181B] tabular-nums mt-1">
                  {lang === 'ne' ? toNepaliDigits(productStats?.published_products || 0) : productStats?.published_products || 0}
                </p>
              </button>
            </div>

            {/* AI Daily Quota Banner on Dashboard */}
            <div className="bg-white border border-[#E5E7EB] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-[#0F6B46]/10 text-[#0F6B46] flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-[#18181B]">
                    {lang === 'ne' ? 'आजको निःशुल्क AI उत्पादन सहायक कोटा' : "Today's Free AI Product Assistant Quota"}
                  </p>
                  <p className="text-xs text-[#1F2937] tabular-nums">
                    {aiQuota
                      ? lang === 'ne'
                        ? `बाँकी: ${toNepaliDigits(aiQuota.remaining)} / ${toNepaliDigits(aiQuota.limit)} (${aiQuota.dateKtm || 'Asia/Kathmandu'})`
                        : `Remaining: ${aiQuota.remaining} / ${aiQuota.limit} (${aiQuota.dateKtm || 'Asia/Kathmandu'})`
                      : lang === 'ne'
                      ? '२ / २ बाँकी (दैनिक सीमा)'
                      : '2 / 2 daily quota'}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {coop && String(coop.slug || '') && (
                  <Button size="sm" onClick={() => setShareQrOpen(true)}>
                    <QrCode className="w-3.5 h-3.5" />
                    {lang === 'ne' ? 'पसल सेयर / QR प्रिन्ट' : 'Share Shop / QR'}
                  </Button>
                )}
                <Button size="sm" variant="outline" onClick={() => setTab('reports')}>
                  <BarChart3 className="w-3.5 h-3.5 text-[#0F6B46]" />
                  {lang === 'ne' ? 'इनसाइट्स र प्रदर्शन' : 'Shop Insights'}
                </Button>
                <Button size="sm" variant="outline" onClick={() => setTab('products')}>
                  <Sparkles className="w-3.5 h-3.5" />
                  {lang === 'ne' ? 'AI बाट उत्पादन थप्नुहोस्' : 'Add Product with AI'}
                </Button>
              </div>
            </div>

            {/* 14-day sales chart + Plan summary */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2">
                <CoopSalesTrendChart
                  dailySales={dailySales}
                  salesMeta={salesMeta}
                  loading={overview === null}
                  lang={lang}
                  onOpenReports={() => setTab('reports')}
                  onOpenProducts={() => setTab('products')}
                />
              </div>

              <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-3">
                <h2 className="font-semibold text-sm text-[#18181B]">
                  {SHOW_PUBLIC_PRICING_PLANS
                    ? lang === 'ne'
                      ? 'सक्रिय सदस्यता र स्टक अलर्ट'
                      : 'Plan & Stock Alerts'
                    : lang === 'ne'
                    ? 'पहुँच र स्टक अलर्ट'
                    : 'Access & Stock Alerts'}
                </h2>
                {SHOW_PUBLIC_PRICING_PLANS ? (
                  <div className="text-xs text-[#1F2937] space-y-1">
                    <p>
                      {lang === 'ne' ? 'योजना:' : 'Plan:'}{' '}
                      <strong className="text-[#18181B]">
                        {sub ? (lang === 'ne' ? String(sub.plan_name_ne) : String(sub.plan_name_en)) : 'None'}
                      </strong>
                    </p>
                    {Boolean(sub?.ends_at) && (
                      <p className="tabular-nums">
                        {lang === 'ne' ? 'म्याद:' : 'Valid until:'} {formatDateBS(String(sub?.ends_at), lang)}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="text-xs text-[#1F2937] space-y-1">
                    <p className="font-semibold text-[#0F6B46]">
                      {lang === 'ne' ? 'प्रारम्भिक निःशुल्क पहुँच (Early Access)' : 'Free Early Access Active'}
                    </p>
                    <p className="text-[#4B5563]">
                      {lang === 'ne'
                        ? 'सुरुवाती सदस्यहरूका लागि हाल कुनै शुल्क लाग्दैन।'
                        : 'No platform fee applies for early members right now.'}
                    </p>
                  </div>
                )}
                <div className="pt-2 border-t border-[#E5E7EB] space-y-1.5">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-[#B91C1C]">
                      {lang === 'ne' ? 'कम स्टक चेतावनी' : 'Low Stock Alerts'} ({lowStockItems.length})
                    </p>
                    {lowStockItems.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setTab('inventory')}
                        className="text-xs text-[#18181B] hover:underline cursor-pointer"
                      >
                        {lang === 'ne' ? 'स्टक मिलाउनुहोस्' : 'Restock'}
                      </button>
                    )}
                  </div>
                  {lowStockItems.slice(0, 4).map((item) => (
                    <div key={String(item.id)} className="flex justify-between text-xs">
                      <span className="truncate text-[#1F2937]">
                        {lang === 'ne' ? String(item.name_ne) : String(item.name_en)}
                      </span>
                      <span className="font-mono font-bold text-[#B91C1C] tabular-nums">{String(item.stock_quantity)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* AI Business Advisor Card */}
            <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-[#0F6B46]/10 text-[#0F6B46] flex items-center justify-center shrink-0">
                    <TrendingUp className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="font-semibold text-sm text-[#18181B]">
                      {lang === 'ne' ? 'AI व्यापार सल्लाहकार विश्लेषण' : 'AI Store Business Advisor'}
                    </h2>
                    <p className="text-xs text-[#1F2937]">
                      {lang === 'ne'
                        ? 'बिक्री प्रवृत्ति, कम स्टक र बाँकी अर्डरको आधारमा तत्काल सुझाव लिनुहोस्।'
                        : 'Get actionable guidance from your live sales trend, low stock, and pending orders.'}
                    </p>
                  </div>
                </div>
                <Button size="sm" variant="outline" disabled={aiInsightsLoading} onClick={handleLoadAiInsights}>
                  {aiInsightsLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 text-[#0F6B46]" />
                  )}
                  {aiInsightsLoading
                    ? lang === 'ne'
                      ? 'विश्लेषण हुँदैछ...'
                      : 'Analyzing...'
                    : lang === 'ne'
                    ? 'AI सल्लाह हेर्नुहोस्'
                    : 'Generate AI Insights'}
                </Button>
              </div>

              {aiInsights && (
                <div className="p-4 rounded-lg bg-[#FAFAFA] border border-[#E5E7EB] space-y-2.5 text-xs">
                  <p className="font-semibold text-sm text-[#18181B]">{aiInsights.headline}</p>
                  <p className="text-[#1F2937] leading-relaxed">{aiInsights.summary}</p>
                  {aiInsights.actionItems.length > 0 && (
                    <ul className="space-y-1 text-[#0F6B46] font-medium list-disc pl-4">
                      {aiInsights.actionItems.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            {/* Recent Orders Summary */}
            <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold text-sm text-[#18181B]">
                  {lang === 'ne' ? 'हालैका अर्डरहरू' : 'Recent Orders'}
                </h2>
                <Button size="sm" variant="outline" onClick={() => setTab('orders')}>
                  {lang === 'ne' ? 'सबै अर्डर हेर्नुहोस्' : 'View All Orders'}
                </Button>
              </div>
              {recentOrders.length === 0 ? (
                <p className="text-xs text-[#4B5563]">{lang === 'ne' ? 'कुनै अर्डर छैन।' : 'No recent orders.'}</p>
              ) : (
                <div className="divide-y divide-[#F3F4F6] text-xs">
                  {recentOrders.slice(0, 5).map((ro) => (
                    <div key={String(ro.id)} className="py-2 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-mono text-[#4B5563] mr-2">{String(ro.order_number)}</span>
                        <span className="font-medium text-[#18181B]">{String(ro.customer_name)}</span>
                      </div>
                      <div className="flex items-center gap-3 tabular-nums">
                        <span className="text-[#0F6B46]">{labelFor(STATUS_LABELS, String(ro.status), lang)}</span>
                        <span className="font-semibold">{formatNPR(Number(ro.total_npr || 0), lang)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB: VISUAL STORE BUILDER */}
        {/* TAB: PROFILE & VERIFICATION (Dedicated 2-step post-signup registration form) */}
        {tab === 'profile' && coop && (
          <OrgVerificationAndDocsPanel
            lang={lang}
            coop={coop}
            isStorePublished={Boolean(coopStore?.is_published)}
            onSkipToProducts={() => setTab('products')}
            onUpdated={async () => {
              await loadOverview();
              const sr = await apiFetch<{ cooperative: { slug: string }; store: Record<string, unknown> }>(
                '/api/coop-dashboard/store'
              );
              if (sr.ok) {
                setStoreSlug(sr.data.cooperative.slug);
                setStoreForm(hydrateStoreBuilderForm(sr.data.store));
              }
            }}
          />
        )}

        {/* TAB: STOREFRONT BUILDER */}
        {tab === 'store_builder' && storeForm && (
          <div className="bg-white border border-[#E5E7EB] rounded-xl p-6 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E7EB] pb-4">
              <div>
                <h2 className="font-display text-xl font-bold text-[#18181B]">
                  {lang === 'ne' ? 'भिजुअल स्टोर बिल्डर' : 'Visual Storefront Builder'}
                </h2>
                <p className="text-xs text-[#1F2937]">
                  {lang === 'ne'
                    ? 'सुरक्षित पूर्व-निर्मित विषयवस्तु, रङ, फन्ट र खण्ड क्रम अनुकूलन गर्नुहोस्।'
                    : 'Customize themes, color schemes, fonts, and homepage section order without code.'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {(storeSlug || String(coop?.slug || '')) && (
                  <Button variant="outline" size="sm" onClick={() => setShareQrOpen(true)}>
                    <QrCode className="w-3.5 h-3.5 text-[#0F6B46]" />
                    {lang === 'ne' ? 'सेयर / QR पोस्टर' : 'Share / QR'}
                  </Button>
                )}
                <Button variant="outline" size="sm" onClick={() => navigate(`/store/${storeSlug}?preview=1`)}>
                  <ExternalLink className="w-3.5 h-3.5" />
                  {lang === 'ne' ? 'पूर्वावलोकन' : 'Preview'}
                </Button>
                <Button variant="outline" size="sm" disabled={savingStore} onClick={() => handleSaveStore(false)}>
                  {lang === 'ne' ? 'मस्यौदा सुरक्षित' : 'Save Draft'}
                </Button>
                <Button size="sm" disabled={savingStore} onClick={() => setConfirmPublishStore(true)}>
                  {lang === 'ne' ? 'पसल प्रकाशित गर्नुहोस्' : 'Publish Store'}
                </Button>
              </div>
            </div>

            {Boolean(storeForm.draftConfig) && (
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
                <span>
                  {lang === 'ne'
                    ? 'अप्रकाशित स्टोर मस्यौदा हाल सम्पादनमा लोड गरिएको छ। पसलमा देखाउन "पसल प्रकाशित गर्नुहोस्" थिच्नुहोस्।'
                    : 'Your saved unpublished draft is loaded in the editor. Click "Publish Store" to make it live.'}
                </span>
                {Boolean(storeForm.liveSnapshot) && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const live = storeForm.liveSnapshot as Record<string, unknown>;
                      setStoreForm({
                        ...live,
                        draftConfig: storeForm.draftConfig,
                        liveSnapshot: live,
                        logoBase64: '',
                        bannerBase64: '',
                      });
                      toast.success(lang === 'ne' ? 'हालको प्रकाशित विवरण लोड भयो।' : 'Live store values loaded.');
                    }}
                  >
                    {lang === 'ne' ? 'लाइभ संस्करण लोड' : 'Load Live Version'}
                  </Button>
                )}
              </div>
            )}

            <div className="rounded-xl border border-[#0F6B46]/20 bg-[#FAFAFA] p-3.5 flex flex-col sm:flex-row sm:items-center gap-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#18181B] shrink-0">
                <Sparkles className="w-4 h-4 text-[#0F6B46]" />
                <span>{lang === 'ne' ? 'AI बाट पसल विवरण भर्नुहोस्:' : 'AI Store Prefill:'}</span>
              </div>
              <Input
                value={aiStoreHint}
                onChange={(e) => setAiStoreHint(e.target.value)}
                placeholder={
                  lang === 'ne'
                    ? 'संक्षिप्त विषय (जस्तै: शुद्ध अर्गानिक चिया र अलैँची उत्पादन)'
                    : 'Optional focus (e.g. Organic highland tea & spices)'
                }
                className="bg-white h-9 text-xs flex-1"
              />
              <Button type="button" size="sm" variant="secondary" disabled={aiStoreLoading} onClick={handleAiPrefillStore}>
                <Sparkles className="w-3.5 h-3.5" />
                {aiStoreLoading
                  ? lang === 'ne'
                    ? 'तयार हुँदैछ...'
                    : 'Generating...'
                  : lang === 'ne'
                  ? 'पसल विवरण स्वतः भर्नुहोस्'
                  : 'Auto-Fill Store Profile'}
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1">
                  {lang === 'ne' ? 'पसलको नाम (नेपाली)' : 'Store Name (Nepali)'}
                </label>
                <Input
                  value={String(storeForm.store_name_ne || '')}
                  onChange={(e) => setStoreForm({ ...storeForm, store_name_ne: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  {lang === 'ne' ? 'पसलको नाम (English)' : 'Store Name (English)'}
                </label>
                <Input
                  value={String(storeForm.store_name_en || '')}
                  onChange={(e) => setStoreForm({ ...storeForm, store_name_en: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  {isHomeSeller
                    ? lang === 'ne'
                      ? 'छोटो परिचय / ट्यागलाइन (नेपाली)'
                      : 'Short Catchphrase (Nepali)'
                    : lang === 'ne'
                    ? 'नारा (नेपाली)'
                    : 'Tagline (Nepali)'}
                </label>
                <Input
                  value={String(storeForm.tagline_ne || '')}
                  onChange={(e) => setStoreForm({ ...storeForm, tagline_ne: e.target.value })}
                  placeholder={isHomeSeller ? 'उदा: घरमै बनेको शुद्ध टिम्बुर अचार' : undefined}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  {isHomeSeller
                    ? lang === 'ne'
                      ? 'छोटो परिचय / ट्यागलाइन (English)'
                      : 'Short Catchphrase (English)'
                    : lang === 'ne'
                    ? 'नारा (English)'
                    : 'Tagline (English)'}
                </label>
                <Input
                  value={String(storeForm.tagline_en || '')}
                  onChange={(e) => setStoreForm({ ...storeForm, tagline_en: e.target.value })}
                  placeholder={isHomeSeller ? 'e.g. Fresh homemade Timur pickles' : undefined}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-5 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1">{lang === 'ne' ? 'थिम' : 'Theme'}</label>
                <Select
                  value={String(storeForm.theme_key || 'himalayan_stone')}
                  onChange={(e) => setStoreForm({ ...storeForm, theme_key: e.target.value })}
                >
                  <option value="himalayan_stone">Himalayan Stone</option>
                  <option value="ilam_emerald">Ilam Emerald</option>
                  <option value="palpa_crimson">Palpa Crimson</option>
                  <option value="mustang_slate">Mustang Slate</option>
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">{lang === 'ne' ? 'फन्ट' : 'Approved Font'}</label>
                <Select
                  value={String(storeForm.font_key || 'noto_jakarta')}
                  onChange={(e) => setStoreForm({ ...storeForm, font_key: e.target.value })}
                >
                  <option value="noto_jakarta">Noto + Jakarta Sans</option>
                  <option value="serif_editorial">Editorial Serif</option>
                  <option value="modern_outfit">Modern Outfit</option>
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">{lang === 'ne' ? 'मुख्य रङ' : 'Primary Color'}</label>
                <Input
                  type="color"
                  value={String(storeForm.primary_color || '#0F6B46')}
                  onChange={(e) => setStoreForm({ ...storeForm, primary_color: e.target.value })}
                  className="h-10 p-1"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">{lang === 'ne' ? 'सहायक रङ' : 'Accent Color'}</label>
                <Input
                  type="color"
                  value={String(storeForm.accent_color || '#0F6B46')}
                  onChange={(e) => setStoreForm({ ...storeForm, accent_color: e.target.value })}
                  className="h-10 p-1"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">{lang === 'ne' ? 'कस्टम डोमेन (ऐच्छिक)' : 'Custom Domain (Optional)'}</label>
                <Input
                  value={String(storeForm.custom_domain || '')}
                  onChange={(e) => setStoreForm({ ...storeForm, custom_domain: e.target.value })}
                  placeholder="shop.yourcoop.org.np"
                />
                <p className="text-xs text-[#4B5563] mt-1">
                  {lang === 'ne'
                    ? 'सुरक्षित गरिसकेपछि DNS र SSL म्यापिङका लागि सपोर्ट टिकट पठाउनुहोस्।'
                    : 'Request DNS/SSL mapping via Support after saving.'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-[#18181B]">
                    {lang === 'ne' ? 'पसलको लोगो (Store Logo)' : 'Store Logo'}
                  </label>
                  {Boolean(storeForm.logoBase64) && (
                    <span className="text-xs font-medium text-[#0F6B46]">
                      {lang === 'ne' ? 'नयाँ लोगो चयन भयो — प्रकाशित गर्न तयार' : 'New logo ready to publish'}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-4">
                  <div className="w-20 h-20 rounded-xl border border-[#E5E7EB] bg-white overflow-hidden shrink-0">
                    {storeForm.logoBase64 ? (
                      <img
                        src={String(storeForm.logoBase64)}
                        alt="New store logo preview"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <SafeImage
                        src={String(storeForm.logo_url || '')}
                        alt="Current store logo"
                        variant="store"
                        compact
                        lang={lang}
                        className="w-full h-full object-cover"
                      />
                    )}
                  </div>
                  <div className="space-y-2 min-w-0 flex-1">
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        try {
                          const dataUrl = await optimizeImageFileToDataUrl(file, {
                            maxWidth: 480,
                            maxHeight: 480,
                            quality: 0.82,
                          });
                          setStoreForm((prev) => (prev ? { ...prev, logoBase64: dataUrl } : prev));
                        } catch (err) {
                          toast.error(err instanceof Error ? err.message : 'लोगो लोड असफल।');
                        }
                      }}
                      className="block w-full text-xs text-[#1F2937] file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-[#E5E7EB] file:text-xs file:font-medium file:bg-white file:text-[#18181B] hover:file:bg-[#F3F4F6] cursor-pointer"
                    />
                    <p className="text-xs text-[#4B5563]">
                      {lang === 'ne'
                        ? 'अपलोड पछि "मस्यौदा सुरक्षित" वा "पसल प्रकाशित गर्नुहोस्" थिच्नुहोस्।'
                        : 'Click "Save Draft" or "Publish Store" to save the updated logo.'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-[#18181B]">
                    {lang === 'ne' ? 'पसलको ब्यानर (Store Banner)' : 'Store Banner'}
                  </label>
                  {Boolean(storeForm.bannerBase64) && (
                    <span className="text-xs font-medium text-[#0F6B46]">
                      {lang === 'ne' ? 'नयाँ ब्यानर चयन भयो — प्रकाशित गर्न तयार' : 'New banner ready to publish'}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-4">
                  <div className="w-28 h-20 rounded-xl border border-[#E5E7EB] bg-white overflow-hidden shrink-0">
                    {storeForm.bannerBase64 ? (
                      <img
                        src={String(storeForm.bannerBase64)}
                        alt="New store banner preview"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <SafeImage
                        src={String(storeForm.banner_url || '')}
                        alt="Current store banner"
                        className="w-full h-full object-cover"
                      />
                    )}
                  </div>
                  <div className="space-y-2 min-w-0 flex-1">
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        try {
                          const dataUrl = await optimizeImageFileToDataUrl(file, {
                            maxWidth: 1600,
                            maxHeight: 900,
                            quality: 0.85,
                          });
                          setStoreForm((prev) => (prev ? { ...prev, bannerBase64: dataUrl } : prev));
                        } catch (err) {
                          toast.error(err instanceof Error ? err.message : 'ब्यानर लोड असफल।');
                        }
                      }}
                      className="block w-full text-xs text-[#1F2937] file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-[#E5E7EB] file:text-xs file:font-medium file:bg-white file:text-[#18181B] hover:file:bg-[#F3F4F6] cursor-pointer"
                    />
                    <p className="text-xs text-[#4B5563]">
                      {lang === 'ne' ? 'चौडा ब्यानर फोटो (१६:९ अनुपात उपयुक्त)' : 'Wide banner photo (16:9 recommended)'}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1">{lang === 'ne' ? 'सम्पर्क फोन' : 'Contact Phone'}</label>
                <Input
                  value={String(storeForm.contact_phone || '')}
                  onChange={(e) => setStoreForm({ ...storeForm, contact_phone: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">{lang === 'ne' ? 'सम्पर्क इमेल' : 'Contact Email'}</label>
                <Input
                  type="email"
                  value={String(storeForm.contact_email || '')}
                  onChange={(e) => setStoreForm({ ...storeForm, contact_email: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">{lang === 'ne' ? 'पसल ठेगाना' : 'Store Address'}</label>
                <Input
                  value={String(storeForm.address_text || '')}
                  onChange={(e) => setStoreForm({ ...storeForm, address_text: e.target.value })}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1">
                  {isHomeSeller
                    ? lang === 'ne'
                      ? 'मेरो घरको कथा (१–२ वाक्य)'
                      : 'My Home Story (1–2 sentences)'
                    : lang === 'ne'
                    ? 'सहकारी परिचय'
                    : 'Introduction'}
                </label>
                <Textarea
                  value={String(storeForm.intro_ne || '')}
                  onChange={(e) => setStoreForm({ ...storeForm, intro_ne: e.target.value })}
                  placeholder={
                    isHomeSeller
                      ? 'उदा: म घरमै शुद्ध र ताजा अचार बनाउँछु — बिना रसायन, आमाको रेसिपीमा।'
                      : undefined
                  }
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">{lang === 'ne' ? 'लक्ष्य / उद्देश्य (Mission)' : 'Mission'}</label>
                <Textarea
                  value={String(storeForm.mission_ne || '')}
                  onChange={(e) => setStoreForm({ ...storeForm, mission_ne: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">{lang === 'ne' ? 'दूरदृष्टि (Vision)' : 'Vision'}</label>
                <Textarea
                  value={String(storeForm.vision_ne || '')}
                  onChange={(e) => setStoreForm({ ...storeForm, vision_ne: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">{lang === 'ne' ? 'सूचना तथा घोषणा' : 'Store Notice'}</label>
                <Input
                  value={String(storeForm.notice_ne || '')}
                  onChange={(e) => setStoreForm({ ...storeForm, notice_ne: e.target.value })}
                />
                <label className="block text-xs font-medium mt-3 mb-1">{lang === 'ne' ? 'फुटर जानकारी' : 'Footer Text'}</label>
                <Input
                  value={String(storeForm.footer_text_ne || '')}
                  onChange={(e) => setStoreForm({ ...storeForm, footer_text_ne: e.target.value })}
                />
              </div>
            </div>

            {/* Section Arrangement */}
            <div className="space-y-2 pt-2 border-t border-[#E5E7EB]">
              <h3 className="text-xs font-semibold text-[#18181B]">
                {lang === 'ne' ? 'होमपेज खण्ड क्रम र दृश्यता' : 'Homepage Sections Order'}
              </h3>
              <div className="space-y-2">
                {((storeForm.sections as Array<{ id: string; type: string; visible: boolean; title_ne: string; title_en: string }>) || []).map(
                  (sec, idx) => (
                    <div
                      key={sec.id}
                      className="flex items-center justify-between p-3 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA]"
                    >
                      <div className="flex items-center gap-3">
                        <input
                          type="checkbox"
                          checked={sec.visible}
                          onChange={(e) => {
                            const next = [...((storeForm.sections as Array<Record<string, unknown>>) || [])];
                            next[idx] = { ...sec, visible: e.target.checked };
                            setStoreForm({ ...storeForm, sections: next });
                          }}
                        />
                        <span className="text-xs font-medium text-[#18181B]">
                          {sec.type} — {lang === 'ne' ? sec.title_ne : sec.title_en}
                        </span>
                      </div>
                      <div className="flex gap-1">
                        <Button type="button" size="sm" variant="outline" onClick={() => moveSection(idx, -1)}>
                          <ArrowUp className="w-3.5 h-3.5" />
                        </Button>
                        <Button type="button" size="sm" variant="outline" onClick={() => moveSection(idx, 1)}>
                          <ArrowDown className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>
                  )
                )}
              </div>
            </div>

            {/* Organization Outreach & Production Capacity Profile */}
            <form
              id="org-outreach-profile"
              onSubmit={handleSaveOrgProfile}
              className="pt-4 border-t border-[#E5E7EB] space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-[#18181B]">
                    {lang === 'ne' ? 'संस्था सम्पर्क, सामाजिक सञ्जाल र उत्पादन क्षमता' : 'Organization Outreach & Supply Capacity'}
                  </h3>
                  <p className="text-xs text-[#1F2937]">
                    {lang === 'ne'
                      ? 'यो जानकारी सार्वजनिक निर्देशिका, पसल र B2B क्रेताहरूका लागि प्रदर्शित हुन्छ।'
                      : 'Displayed on your public directory card, storefront, and B2B supplier comparisons.'}
                  </p>
                </div>
              </div>
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    className="flex-1 min-w-[200px]"
                    placeholder={lang === 'ne' ? 'WhatsApp नम्बर (उदा: 98XXXXXXXX)' : 'WhatsApp Number'}
                    value={orgProfile.whatsappNumber}
                    onChange={(e) => setOrgProfile({ ...orgProfile, whatsappNumber: e.target.value })}
                  />
                  {Boolean(coop?.contact_phone) && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setOrgProfile({ ...orgProfile, whatsappNumber: String(coop?.contact_phone || '') })
                      }
                    >
                      {lang === 'ne' ? 'सम्पर्क नम्बर नै राख्नुहोस्' : 'Same as Phone'}
                    </Button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setShowMoreStoreFields((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F6B46] hover:underline cursor-pointer"
                >
                  {showMoreStoreFields ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  {lang === 'ne'
                    ? showMoreStoreFields
                      ? 'ऐच्छिक सोसल र क्षमता लुकाउनुहोस्'
                      : 'सोसल लिंक, वेबसाइट र उत्पादन क्षमता थप्नुहोस् (ऐच्छिक)'
                    : showMoreStoreFields
                    ? 'Hide optional links & capacity'
                    : 'Add social links, website & capacity (Optional)'}
                </button>
                {showMoreStoreFields && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <Input
                      placeholder={lang === 'ne' ? 'Facebook पेज URL' : 'Facebook Page URL'}
                      value={orgProfile.facebookUrl}
                      onChange={(e) => setOrgProfile({ ...orgProfile, facebookUrl: e.target.value })}
                    />
                    <Input
                      placeholder={lang === 'ne' ? 'वेबसाइट URL' : 'Website URL'}
                      value={orgProfile.websiteUrl}
                      onChange={(e) => setOrgProfile({ ...orgProfile, websiteUrl: e.target.value })}
                    />
                    <Input
                      type="email"
                      placeholder={lang === 'ne' ? 'सम्पर्क इमेल' : 'Contact Email'}
                      value={orgProfile.contactEmail}
                      onChange={(e) => setOrgProfile({ ...orgProfile, contactEmail: e.target.value })}
                    />
                    <Input
                      placeholder={lang === 'ne' ? 'उत्पादन/आपूर्ति क्षमता (उदा: ५०० केजी/हप्ता)' : 'Production / Supply Capacity (e.g. 500 kg/week)'}
                      value={orgProfile.productionCapacity}
                      onChange={(e) => setOrgProfile({ ...orgProfile, productionCapacity: e.target.value })}
                    />
                    <Input
                      className="sm:col-span-2"
                      placeholder={lang === 'ne' ? 'मुख्य उत्पादन तथा सेवा सारांश' : 'Key Products & Services Summary'}
                      value={orgProfile.productsSummary}
                      onChange={(e) => setOrgProfile({ ...orgProfile, productsSummary: e.target.value })}
                    />
                  </div>
                )}
                <div className="flex justify-end pt-2">
                  <Button type="submit" size="sm" variant="secondary" disabled={savingOrgProfile} className="w-full sm:w-auto">
                    {savingOrgProfile
                      ? lang === 'ne'
                        ? 'सुरक्षित हुँदै...'
                        : 'Saving...'
                      : lang === 'ne'
                      ? 'सम्पर्क र क्षमता सुरक्षित गर्नुहोस्'
                      : 'Save Outreach & Capacity'}
                  </Button>
                </div>
              </div>
            </form>

            {/* Bottom Storefront Save & Publish Bar */}
            <div className="pt-4 border-t border-[#E5E7EB] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => handleChecklistNavigate('profile', 'org-core-identity')}
                className="text-xs font-semibold text-[#0F6B46] hover:underline text-left cursor-pointer"
              >
                {lang === 'ne'
                  ? 'संस्थाको ठेगाना, वर्ग वा दर्ता कागजात सच्याउन "प्रोफाइल र दर्ता" ट्याबमा जानुहोस् →'
                  : 'Edit address, category, or registration documents in Profile & Verification →'}
              </button>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" disabled={savingStore} onClick={() => handleSaveStore(false)}>
                  {lang === 'ne' ? 'मस्यौदा सुरक्षित' : 'Save Draft'}
                </Button>
                <Button size="sm" disabled={savingStore} onClick={() => setConfirmPublishStore(true)}>
                  {lang === 'ne' ? 'पसल प्रकाशित गर्नुहोस्' : 'Publish Store'}
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* TAB: PRODUCTS */}
        {tab === 'products' && (
          <div className="space-y-6">
            <form onSubmit={handleCreateProduct} className="bg-white border border-[#E5E7EB] rounded-xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-semibold text-base text-[#18181B]">
                    {lang === 'ne' ? 'नयाँ उत्पादन थप्नुहोस्' : 'Add New Product'}
                  </h2>
                  <span className="text-xs text-[#1F2937]">
                    {lang === 'ne'
                      ? 'नाम लेखेर "AI बाट विवरण बनाउनुहोस्" वा फोटो स्क्यान गर्नुहोस्।'
                      : 'Use "Generate with AI", scan a product photo, or fill manually.'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAmpisPickerOpen(true)}
                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-[#0F6B46]/35 bg-[#F3F4F6] hover:bg-[#E5E7EB] text-xs font-medium text-[#18181B] cursor-pointer transition-colors"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#0F6B46]" />
                    <span>
                      {lang === 'ne' ? 'सरकारी सूचीबाट छान्नुहोस् (AMPIS)' : 'Pick from Govt List (AMPIS)'}
                    </span>
                  </button>
                  <a
                    href={AMPIS_SOURCE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#FAFAFA] text-xs font-medium text-[#0F6B46] transition-colors"
                    title={lang === 'ne' ? 'कृषि विभागको आधिकारिक थोक बजारभाउ हेर्नुहोस्' : 'Check official Dept. of Agriculture wholesale prices'}
                  >
                    <span>{lang === 'ne' ? 'सरकारी बजारभाउ' : 'Govt Prices'}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  <label className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] hover:bg-[#F3F4F6] text-xs font-medium text-[#18181B] cursor-pointer">
                    {visionScanning === 'create' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0F6B46]" />
                    ) : (
                      <Camera className="w-3.5 h-3.5 text-[#0F6B46]" />
                    )}
                    <span>
                      {visionScanning === 'create'
                        ? lang === 'ne'
                          ? 'फोटो स्क्यान हुँदैछ...'
                          : 'Scanning photo...'
                        : lang === 'ne'
                        ? 'फोटोबाट AI भर्नुहोस्'
                        : 'Scan Photo to Fill'}
                    </span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      disabled={visionScanning === 'create'}
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleProductVisionScan('create', f);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
              </div>




              {/* Quick Add Essential Row: Name + Price + Stock + Category */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <NepaliInput
                  required
                  defaultAutoNepali={true}
                  placeholder={lang === 'ne' ? 'उत्पादनको नाम (नेपाली / रोमन) *' : 'Product Name *'}
                  value={newProd.nameNe}
                  onValueChange={(val) => setNewProd((prev) => ({ ...prev, nameNe: val }))}
                />
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    required
                    type="number"
                    placeholder={lang === 'ne' ? 'मूल्य (रु.) *' : 'Price NPR *'}
                    value={newProd.priceNpr}
                    onChange={(e) => setNewProd({ ...newProd, priceNpr: e.target.value })}
                  />
                  <Input
                    type="number"
                    placeholder={lang === 'ne' ? 'स्टक (डिफल्ट १०)' : 'Stock (default 10)'}
                    value={newProd.stockQuantity}
                    onChange={(e) => setNewProd({ ...newProd, stockQuantity: e.target.value })}
                  />
                </div>
              </div>

              {/* 1-Tap Quick Unit Chips */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[13px] font-medium text-[#4B5563] mr-1">
                    {lang === 'ne' ? 'एकाइ छान्नुहोस्:' : 'Quick unit:'}
                  </span>
                  {[
                    { ne: '१ के.जी.', en: '1 kg' },
                    { ne: '५०० ग्राम', en: '500 g' },
                    { ne: '१ लिटर', en: '1 litre' },
                    { ne: '१ दर्जन', en: '1 dozen' },
                    { ne: '१ थान', en: '1 piece' },
                    { ne: '१ प्याकेट', en: '1 packet' },
                    { ne: '१ पाथी', en: '1 pathi' },
                    { ne: '१ बक्स', en: '1 box' },
                  ].map((u) => {
                    const active = newProd.unitLabelNe === u.ne || newProd.unitLabelEn === u.en;
                    return (
                      <button
                        key={u.en}
                        type="button"
                        onClick={() => setNewProd((prev) => ({ ...prev, unitLabelNe: u.ne, unitLabelEn: u.en }))}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#0F6B46] text-white border-[#0F6B46]'
                            : 'bg-[#FAFAFA] text-[#1F2937] border-[#E5E7EB] hover:bg-[#F3F4F6]'
                        }`}
                      >
                        {lang === 'ne' ? u.ne : u.en}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Select
                  value={newProd.globalCategoryId}
                  onChange={(e) => setNewProd({ ...newProd, globalCategoryId: e.target.value })}
                >
                  <option value="">{lang === 'ne' ? 'मुख्य वर्ग छान्नुहोस्' : 'Select Category'}</option>
                  {globalCats.map((c) => (
                    <option key={c.id} value={c.id}>
                      {lang === 'ne' ? c.name_ne : c.name_en}
                    </option>
                  ))}
                </Select>
                <Input
                  placeholder={lang === 'ne' ? 'एकाइ (जस्तै: १ के.जी.)' : 'Custom Unit (e.g. 1 kg)'}
                  value={newProd.unitLabelNe}
                  onChange={(e) => setNewProd({ ...newProd, unitLabelNe: e.target.value, unitLabelEn: e.target.value })}
                />
                <Select value={newProd.status} onChange={(e) => setNewProd({ ...newProd, status: e.target.value })}>
                  <option value="published">{lang === 'ne' ? 'सिधै प्रकाशित (Publish)' : 'Publish Now'}</option>
                  <option value="draft">{lang === 'ne' ? 'मस्यौदा (Draft)' : 'Save as Draft'}</option>
                </Select>
              </div>

              {/* Optional Dynamic Producer Ownership Tag based on Organization Type */}
              <div className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFA]/70 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#18181B]">
                    {lang === 'ne' ? ownershipLabels.promptNe : ownershipLabels.promptEn}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setNewProd({ ...newProd, producerType: 'cooperative', producerMemberId: '' })}
                      className={`px-3 py-1 rounded-full text-xs font-medium border cursor-pointer transition-colors ${
                        !ownershipLabels.showMemberOption || newProd.producerType === 'cooperative'
                          ? 'bg-[#0F6B46] text-white border-[#0F6B46]'
                          : 'bg-white text-[#1F2937] border-[#E5E7EB] hover:border-[#0F6B46]'
                      }`}
                    >
                      {lang === 'ne' ? ownershipLabels.ownLabelNe : ownershipLabels.ownLabelEn}
                    </button>
                    {ownershipLabels.showMemberOption && (
                      <button
                        type="button"
                        onClick={() => setNewProd({ ...newProd, producerType: 'member' })}
                        className={`px-3 py-1 rounded-full text-xs font-medium border cursor-pointer transition-colors ${
                          newProd.producerType === 'member'
                            ? 'bg-[#0F6B46] text-white border-[#0F6B46]'
                            : 'bg-white text-[#1F2937] border-[#E5E7EB] hover:border-[#0F6B46]'
                        }`}
                      >
                        {lang === 'ne' ? ownershipLabels.memberLabelNe : ownershipLabels.memberLabelEn}
                      </button>
                    )}
                  </div>
                </div>

                {ownershipLabels.showMemberOption && newProd.producerType === 'member' && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Select
                      value={newProd.producerMemberId}
                      onChange={(e) => setNewProd({ ...newProd, producerMemberId: e.target.value })}
                      className="flex-1 min-w-[200px] bg-white"
                    >
                      <option value="">
                        {lang === 'ne' ? ownershipLabels.memberSectionNe : ownershipLabels.memberSectionEn}
                      </option>
                      {members.map((m) => (
                        <option key={m.id} value={m.id}>
                          {lang === 'ne' ? m.name_ne : m.name_en}
                          {m.ward_or_village ? ` (${m.ward_or_village})` : ''}
                        </option>
                      ))}
                    </Select>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setQuickMemberModalTarget('create')}
                    >
                      {lang === 'ne' ? '+ नयाँ सदस्य / उत्पादक थप्नुहोस्' : '+ Add New Member / Producer'}
                    </Button>
                  </div>
                )}
              </div>

              {isSelfListedLive && newProd.status === 'published' && (
                <p className="text-xs text-[#1E40AF] bg-[#EFF6FF] border border-[#BFDBFE] rounded-lg px-3 py-2">
                  {lang === 'ne'
                    ? 'स्व-घोषित प्रकाशन: यो उत्पादन तुरुन्त बजारमा लाइभ हुनेछ (मोबाइल प्रमाणित · स्व-घोषित ब्याजसहित)। कृपया मूल्य र विवरण सत्य भएको सुनिश्चित गर्नुहोस्।'
                    : 'Self-listed live publishing: this product goes live immediately with a Phone Verified · Self-Listed badge. Please ensure price and details are accurate.'}
                </p>
              )}

              <AiProductAssistantPanel
                lang={lang}
                mode="create"
                productName={newProd.nameNe.trim() || newProd.nameEn.trim()}
                unitHint={newProd.unitLabelNe || newProd.unitLabelEn}
                quota={aiQuota}
                geminiConfigured={geminiConfigured}
                modelName={geminiModel}
                history={aiHistory}
                globalCategories={globalCats}
                needsConfirmation={newProdRich.aiDetails.needs_confirmation || []}
                onApplyGenerated={handleApplyAiToCreate}
                onQuotaUpdate={setAiQuota}
                onRefreshHistory={loadAiQuotaAndHistory}
              />

              {/* Collapsible Optional & B2B Details (keeps Quick Add super fast!) */}
              <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA]/60 p-3 space-y-3">
                <button
                  type="button"
                  onClick={() => setShowMoreProdFields((v) => !v)}
                  className="w-full flex items-center justify-between text-xs font-semibold text-[#18181B] cursor-pointer"
                >
                  <span>
                    {lang === 'ne'
                      ? 'थप विवरण / B2B / SKU / विवरण (ऐच्छिक — SKU र जिल्ला स्वतः भरिन्छ)'
                      : 'More Details / B2B / SKU / Descriptions (Optional — auto-filled if blank)'}
                  </span>
                  {showMoreProdFields ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>

                {showMoreProdFields && (
                  <div className="space-y-3 pt-2 border-t border-[#E5E7EB]">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <Input
                        placeholder={lang === 'ne' ? 'English Name (खाली राखे स्वतः)' : 'English Name (auto if blank)'}
                        value={newProd.nameEn}
                        onChange={(e) => setNewProd({ ...newProd, nameEn: e.target.value })}
                      />
                      <Input
                        placeholder={lang === 'ne' ? 'SKU (खाली राखे स्वतः बन्छ)' : 'SKU (auto-generated if blank)'}
                        value={newProd.sku}
                        onChange={(e) => setNewProd({ ...newProd, sku: e.target.value })}
                      />
                      <Input
                        type="number"
                        placeholder={lang === 'ne' ? 'छुट मूल्य (रु.)' : 'Discount NPR'}
                        value={newProd.discountPriceNpr}
                        onChange={(e) => setNewProd({ ...newProd, discountPriceNpr: e.target.value })}
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                      <Select
                        value={newProd.coopCategoryId}
                        onChange={(e) => setNewProd({ ...newProd, coopCategoryId: e.target.value })}
                      >
                        <option value="">{lang === 'ne' ? 'पसल आन्तरिक वर्ग' : 'Store Category (Optional)'}</option>
                        {coopCats.map((c) => (
                          <option key={c.id} value={c.id}>
                            {lang === 'ne' ? c.name_ne : c.name_en}
                          </option>
                        ))}
                      </Select>
                      <Input
                        placeholder={lang === 'ne' ? 'उत्पादन जिल्ला' : 'Origin District'}
                        value={newProd.originDistrict}
                        onChange={(e) => setNewProd({ ...newProd, originDistrict: e.target.value })}
                      />
                      <Input
                        placeholder={lang === 'ne' ? 'उत्पादक / कृषक समूह नाम' : 'Producer / Farmer Group'}
                        value={newProd.producerName}
                        onChange={(e) => setNewProd({ ...newProd, producerName: e.target.value })}
                      />
                      <Input
                        type="number"
                        placeholder={lang === 'ne' ? 'न्यूनतम स्टक चेतावनी (५)' : 'Low Stock Alert (5)'}
                        value={newProd.lowStockThreshold}
                        onChange={(e) => setNewProd({ ...newProd, lowStockThreshold: e.target.value })}
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 items-center p-3 rounded-lg bg-white border border-[#E5E7EB]">
                      <Select
                        value={newProd.listingType}
                        onChange={(e) => setNewProd({ ...newProd, listingType: e.target.value })}
                      >
                        <option value="product">{lang === 'ne' ? 'उत्पादन (Product)' : 'Product'}</option>
                        <option value="service">{lang === 'ne' ? 'सेवा (Service)' : 'Service'}</option>
                      </Select>
                      <Input
                        type="number"
                        min="1"
                        placeholder={lang === 'ne' ? 'न्यूनतम अर्डर (MOQ)' : 'Min Order Qty (MOQ)'}
                        value={newProd.minOrderQty}
                        onChange={(e) => setNewProd({ ...newProd, minOrderQty: e.target.value })}
                      />
                      <Input
                        placeholder={lang === 'ne' ? 'आपूर्ति क्षमता (उदा: २ टन/महिना)' : 'Supply Capacity'}
                        value={newProd.supplyCapacity}
                        onChange={(e) => setNewProd({ ...newProd, supplyCapacity: e.target.value })}
                      />
                      <Input
                        placeholder={lang === 'ne' ? 'उत्पादन स्थान' : 'Production Location'}
                        value={newProd.productionLocation}
                        onChange={(e) => setNewProd({ ...newProd, productionLocation: e.target.value })}
                      />
                      <label className="inline-flex items-center gap-2 text-xs text-[#18181B]">
                        <input
                          type="checkbox"
                          checked={newProd.b2bEnabled}
                          onChange={(e) => setNewProd({ ...newProd, b2bEnabled: e.target.checked })}
                        />
                        <span>{lang === 'ne' ? 'B2B / कोटेशन खुला' : 'Enable B2B / RFQ'}</span>
                      </label>
                    </div>

                    <label className="inline-flex items-center gap-2 text-xs text-[#18181B]">
                      <input
                        type="checkbox"
                        checked={newProd.isFeatured}
                        onChange={(e) => setNewProd({ ...newProd, isFeatured: e.target.checked })}
                      />
                      <span>{lang === 'ne' ? 'पसलमा विशेष सूची बनाउनुहोस्' : 'Feature on Storefront'}</span>
                    </label>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <NepaliTextarea
                        defaultAutoNepali={true}
                        placeholder={lang === 'ne' ? 'विस्तृत विवरण (नेपाली)' : 'Detailed description (Nepali)'}
                        value={newProd.descriptionNe}
                        onValueChange={(val) => setNewProd((prev) => ({ ...prev, descriptionNe: val }))}
                      />
                      <Textarea
                        placeholder={lang === 'ne' ? 'विस्तृत विवरण (English)' : 'Detailed description (English)'}
                        value={newProd.descriptionEn}
                        onChange={(e) => setNewProd({ ...newProd, descriptionEn: e.target.value })}
                      />
                    </div>

                    <ProductRichFieldsEditor
                      key={newProdRichExpanded ? 'new-expanded' : 'new-collapsed'}
                      lang={lang}
                      value={newProdRich}
                      onChange={setNewProdRich}
                      defaultExpanded={newProdRichExpanded}
                    />
                  </div>
                )}
              </div>

              {newProd.aiAssisted && (
                <label className="flex items-start gap-2 p-3 rounded-lg bg-red-50/70 border border-red-200 text-xs text-[#18181B] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newProd.aiConfirmed}
                    onChange={(e) => setNewProd({ ...newProd, aiConfirmed: e.target.checked })}
                    className="mt-0.5"
                  />
                  <span>
                    {lang === 'ne'
                      ? 'मैले AI बाट तयार भएको सबै विवरण, मूल्य, एकाइ/तौल, सामग्री र दाबीहरू समीक्षा गरी प्रमाणित गरेको छु।'
                      : 'I confirm that I have reviewed and verified all AI-generated details, pricing, net weights, ingredients, and claims before saving/publishing.'}
                  </span>
                </label>
              )}

              <ProductImageUploadField
                lang={lang}
                previewUrl={newProd.imageBase64 || null}
                isNewSelection={Boolean(newProd.imageBase64)}
                productName={newProd.nameNe || newProd.nameEn}
                onImageSelect={(dataUrl) => setNewProd((prev) => ({ ...prev, imageBase64: dataUrl }))}
                onClearNewImage={() => setNewProd((prev) => ({ ...prev, imageBase64: '' }))}
              />

              <div className="flex justify-end">
                <Button type="submit" disabled={savingProduct}>
                  {savingProduct
                    ? lang === 'ne'
                      ? 'सुरक्षित हुँदैछ...'
                      : 'Saving...'
                    : lang === 'ne'
                    ? 'उत्पादन सुरक्षित गर्नुहोस्'
                    : 'Save Product'}
                </Button>
              </div>
            </form>

            {/* Cooperative Categories quick manager */}
            <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-3">
              <h3 className="font-semibold text-sm">{lang === 'ne' ? 'सहकारी आन्तरिक वर्गहरू' : 'Store Categories'}</h3>
              <div className="flex flex-wrap gap-2">
                {coopCats.map((c) => (
                  <span
                    key={c.id}
                    className="text-xs px-3 py-1.5 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] inline-flex items-center gap-2"
                  >
                    <span>{lang === 'ne' ? c.name_ne : c.name_en}</span>
                    <button
                      type="button"
                      aria-label={lang === 'ne' ? 'वर्ग हटाउनुहोस्' : 'Delete category'}
                      onClick={() =>
                        setDeleteCatTarget({ id: c.id, name: lang === 'ne' ? c.name_ne : c.name_en })
                      }
                      className="text-[#4B5563] hover:text-[#DC2626] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex flex-wrap gap-2 max-w-lg items-start">
                <div className="flex-1 min-w-[160px]">
                  <NepaliInput
                    defaultAutoNepali={true}
                    placeholder={lang === 'ne' ? 'नेपाली वर्ग नाम' : 'Nepali name'}
                    value={newCoopCat.nameNe}
                    onValueChange={(val) => setNewCoopCat((prev) => ({ ...prev, nameNe: val }))}
                  />
                </div>
                <Input
                  placeholder="English name"
                  value={newCoopCat.nameEn}
                  onChange={(e) => setNewCoopCat({ ...newCoopCat, nameEn: e.target.value })}
                  className="flex-1 min-w-[140px]"
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={async () => {
                    const res = await apiFetch('/api/coop-dashboard/categories', {
                      method: 'POST',
                      body: JSON.stringify(newCoopCat),
                    });
                    if (!res.ok) {
                      toast.error(res.error || (lang === 'ne' ? 'वर्ग थप्न सकिएन।' : 'Failed to add category.'));
                      return;
                    }
                    toast.success(lang === 'ne' ? 'नयाँ वर्ग थपियो।' : 'Category added.');
                    setNewCoopCat({ nameNe: '', nameEn: '' });
                    const r = await apiFetch<{ coopCategories: typeof coopCats }>('/api/coop-dashboard/categories');
                    if (r.ok) setCoopCats(r.data.coopCategories);
                  }}
                >
                  {lang === 'ne' ? 'थप्नुहोस्' : 'Add'}
                </Button>
              </div>
            </div>

            {/* Inline Edit Product Panel */}
            {editingProd && (
              <form
                onSubmit={handleUpdateProduct}
                className="bg-[#FAFAFA] border-2 border-[#18181B] rounded-xl p-6 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="font-semibold text-base text-[#18181B]">
                    {lang === 'ne' ? 'उत्पादन विवरण सम्पादन' : 'Edit Product Details'} —{' '}
                    <span className="font-mono text-xs">{editingProd.sku}</span>
                  </h3>
                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#F3F4F6] text-xs font-medium text-[#18181B] cursor-pointer">
                      {visionScanning === 'edit' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0F6B46]" />
                      ) : (
                        <Camera className="w-3.5 h-3.5 text-[#0F6B46]" />
                      )}
                      <span>
                        {visionScanning === 'edit'
                          ? lang === 'ne'
                            ? 'स्क्यान हुँदैछ...'
                            : 'Scanning...'
                          : lang === 'ne'
                          ? 'फोटो स्क्यान'
                          : 'Scan Photo'}
                      </span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        disabled={visionScanning === 'edit'}
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleProductVisionScan('edit', f);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    <Button type="button" size="sm" variant="outline" onClick={() => setEditingProd(null)}>
                      {lang === 'ne' ? 'बन्द गर्नुहोस्' : 'Cancel'}
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <NepaliInput
                    required
                    defaultAutoNepali={true}
                    placeholder={lang === 'ne' ? 'नेपाली नाम *' : 'Nepali Name *'}
                    value={editingProd.nameNe}
                    onValueChange={(val) => setEditingProd((prev) => (prev ? { ...prev, nameNe: val } : prev))}
                  />
                  <Input
                    required
                    placeholder={lang === 'ne' ? 'English Name *' : 'English Name *'}
                    value={editingProd.nameEn}
                    onChange={(e) => setEditingProd({ ...editingProd, nameEn: e.target.value })}
                  />
                  <Input
                    required
                    placeholder="SKU *"
                    value={editingProd.sku}
                    onChange={(e) => setEditingProd({ ...editingProd, sku: e.target.value })}
                  />
                </div>

                <AiProductAssistantPanel
                  lang={lang}
                  mode="edit"
                  productId={editingProd.id}
                  productName={editingProd.nameNe.trim() || editingProd.nameEn.trim()}
                  unitHint={editingProd.unitLabelNe || editingProd.unitLabelEn}
                  quota={aiQuota}
                  geminiConfigured={geminiConfigured}
                  modelName={geminiModel}
                  history={aiHistory}
                  globalCategories={globalCats}
                  needsConfirmation={editingProd.rich.aiDetails.needs_confirmation || []}
                  onApplyGenerated={handleApplyAiToEdit}
                  onQuotaUpdate={setAiQuota}
                  onRefreshHistory={loadAiQuotaAndHistory}
                />

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <Input
                    required
                    type="number"
                    placeholder={lang === 'ne' ? 'मूल्य (रु.) *' : 'Price NPR *'}
                    value={editingProd.priceNpr}
                    onChange={(e) => setEditingProd({ ...editingProd, priceNpr: e.target.value })}
                  />
                  <Input
                    type="number"
                    placeholder={lang === 'ne' ? 'छुट मूल्य (रु.)' : 'Discount NPR'}
                    value={editingProd.discountPriceNpr}
                    onChange={(e) => setEditingProd({ ...editingProd, discountPriceNpr: e.target.value })}
                  />
                  <Input
                    placeholder={lang === 'ne' ? 'एकाइ (नेपाली)' : 'Unit (Nepali)'}
                    value={editingProd.unitLabelNe}
                    onChange={(e) => setEditingProd({ ...editingProd, unitLabelNe: e.target.value })}
                  />
                  <Input
                    placeholder={lang === 'ne' ? 'एकाइ (English)' : 'Unit (English)'}
                    value={editingProd.unitLabelEn}
                    onChange={(e) => setEditingProd({ ...editingProd, unitLabelEn: e.target.value })}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <Select
                    value={editingProd.globalCategoryId}
                    onChange={(e) => setEditingProd({ ...editingProd, globalCategoryId: e.target.value })}
                  >
                    <option value="">{lang === 'ne' ? 'मुख्य वर्ग' : 'Global Category'}</option>
                    {globalCats.map((c) => (
                      <option key={c.id} value={c.id}>
                        {lang === 'ne' ? c.name_ne : c.name_en}
                      </option>
                    ))}
                  </Select>
                  <Select
                    value={editingProd.coopCategoryId}
                    onChange={(e) => setEditingProd({ ...editingProd, coopCategoryId: e.target.value })}
                  >
                    <option value="">{lang === 'ne' ? 'पसल आन्तरिक वर्ग' : 'Store Category'}</option>
                    {coopCats.map((c) => (
                      <option key={c.id} value={c.id}>
                        {lang === 'ne' ? c.name_ne : c.name_en}
                      </option>
                    ))}
                  </Select>
                  <Select
                    value={editingProd.availabilityStatus}
                    onChange={(e) => setEditingProd({ ...editingProd, availabilityStatus: e.target.value })}
                  >
                    <option value="in_stock">{labelFor(STATUS_LABELS, 'in_stock', lang)}</option>
                    <option value="out_of_stock">{labelFor(STATUS_LABELS, 'out_of_stock', lang)}</option>
                    <option value="preorder">{labelFor(STATUS_LABELS, 'preorder', lang)}</option>
                    <option value="discontinued">{labelFor(STATUS_LABELS, 'discontinued', lang)}</option>
                  </Select>
                  <Select
                    value={editingProd.status}
                    onChange={(e) => setEditingProd({ ...editingProd, status: e.target.value })}
                  >
                    <option value="draft">{labelFor(STATUS_LABELS, 'draft', lang)}</option>
                    <option value="published">{labelFor(STATUS_LABELS, 'published', lang)}</option>
                    <option value="archived">{labelFor(STATUS_LABELS, 'archived', lang)}</option>
                  </Select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-center">
                  <Input
                    placeholder={lang === 'ne' ? 'उत्पादन जिल्ला' : 'Origin District'}
                    value={editingProd.originDistrict}
                    onChange={(e) => setEditingProd({ ...editingProd, originDistrict: e.target.value })}
                  />
                  <Input
                    placeholder={lang === 'ne' ? 'उत्पादक / कृषक समूह' : 'Producer Name'}
                    value={editingProd.producerName}
                    onChange={(e) => setEditingProd({ ...editingProd, producerName: e.target.value })}
                  />
                  <Input
                    type="number"
                    placeholder={lang === 'ne' ? 'न्यूनतम स्टक चेतावनी' : 'Low Stock Threshold'}
                    value={editingProd.lowStockThreshold}
                    onChange={(e) => setEditingProd({ ...editingProd, lowStockThreshold: e.target.value })}
                  />
                  <label className="inline-flex items-center gap-2 text-xs text-[#18181B]">
                    <input
                      type="checkbox"
                      checked={editingProd.isFeatured}
                      onChange={(e) => setEditingProd({ ...editingProd, isFeatured: e.target.checked })}
                    />
                    <span>{lang === 'ne' ? 'विशेष सूची (Store Featured)' : 'Feature in Storefront'}</span>
                  </label>
                </div>

                {/* Producer Ownership Tag inside Edit Product */}
                <div className="rounded-xl border border-[#E5E7EB] bg-white p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#18181B]">
                      {lang === 'ne' ? ownershipLabels.promptNe : ownershipLabels.promptEn}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingProd({ ...editingProd, producerType: 'cooperative', producerMemberId: '' })}
                        className={`px-3 py-1 rounded-full text-xs font-medium border cursor-pointer ${
                          !ownershipLabels.showMemberOption || editingProd.producerType === 'cooperative'
                            ? 'bg-[#0F6B46] text-white border-[#0F6B46]'
                            : 'bg-white text-[#1F2937] border-[#E5E7EB]'
                        }`}
                      >
                        {lang === 'ne' ? ownershipLabels.ownShortNe : ownershipLabels.ownShortEn}
                      </button>
                      {ownershipLabels.showMemberOption && (
                        <button
                          type="button"
                          onClick={() => setEditingProd({ ...editingProd, producerType: 'member' })}
                          className={`px-3 py-1 rounded-full text-xs font-medium border cursor-pointer ${
                            editingProd.producerType === 'member'
                              ? 'bg-[#0F6B46] text-white border-[#0F6B46]'
                              : 'bg-white text-[#1F2937] border-[#E5E7EB]'
                          }`}
                        >
                          {lang === 'ne' ? ownershipLabels.memberShortNe : ownershipLabels.memberShortEn}
                        </button>
                      )}
                    </div>
                  </div>
                  {ownershipLabels.showMemberOption && editingProd.producerType === 'member' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <Select
                        value={editingProd.producerMemberId}
                        onChange={(e) => setEditingProd({ ...editingProd, producerMemberId: e.target.value })}
                        className="flex-1 min-w-[200px]"
                      >
                        <option value="">
                          {lang === 'ne' ? ownershipLabels.memberSectionNe : ownershipLabels.memberSectionEn}
                        </option>
                        {members.map((m) => (
                          <option key={m.id} value={m.id}>
                            {lang === 'ne' ? m.name_ne : m.name_en}
                            {m.ward_or_village ? ` (${m.ward_or_village})` : ''}
                          </option>
                        ))}
                      </Select>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setQuickMemberModalTarget('edit')}
                      >
                        {lang === 'ne' ? '+ नयाँ सदस्य / उत्पादक थप्नुहोस्' : '+ Add New Member / Producer'}
                      </Button>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 items-center p-3 rounded-lg bg-white border border-[#E5E7EB]">
                  <Select
                    value={editingProd.listingType}
                    onChange={(e) => setEditingProd({ ...editingProd, listingType: e.target.value })}
                  >
                    <option value="product">{lang === 'ne' ? 'उत्पादन (Product)' : 'Product'}</option>
                    <option value="service">{lang === 'ne' ? 'सेवा (Service)' : 'Service'}</option>
                  </Select>
                  <Input
                    type="number"
                    min="1"
                    placeholder={lang === 'ne' ? 'न्यूनतम अर्डर (MOQ)' : 'Min Order Qty (MOQ)'}
                    value={editingProd.minOrderQty}
                    onChange={(e) => setEditingProd({ ...editingProd, minOrderQty: e.target.value })}
                  />
                  <Input
                    placeholder={lang === 'ne' ? 'आपूर्ति क्षमता' : 'Supply Capacity'}
                    value={editingProd.supplyCapacity}
                    onChange={(e) => setEditingProd({ ...editingProd, supplyCapacity: e.target.value })}
                  />
                  <Input
                    placeholder={lang === 'ne' ? 'उत्पादन स्थान' : 'Production Location'}
                    value={editingProd.productionLocation}
                    onChange={(e) => setEditingProd({ ...editingProd, productionLocation: e.target.value })}
                  />
                  <label className="inline-flex items-center gap-2 text-xs text-[#18181B]">
                    <input
                      type="checkbox"
                      checked={editingProd.b2bEnabled}
                      onChange={(e) => setEditingProd({ ...editingProd, b2bEnabled: e.target.checked })}
                    />
                    <span>{lang === 'ne' ? 'B2B / कोटेशन खुला' : 'Enable B2B / RFQ'}</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <NepaliTextarea
                    defaultAutoNepali={true}
                    placeholder={lang === 'ne' ? 'विवरण (नेपाली)' : 'Description (Nepali)'}
                    value={editingProd.descriptionNe}
                    onValueChange={(val) => setEditingProd((prev) => (prev ? { ...prev, descriptionNe: val } : prev))}
                  />
                  <Textarea
                    placeholder={lang === 'ne' ? 'विवरण (English)' : 'Description (English)'}
                    value={editingProd.descriptionEn}
                    onChange={(e) => setEditingProd({ ...editingProd, descriptionEn: e.target.value })}
                  />
                </div>

                <ProductRichFieldsEditor
                  key={`edit-${editingProd.id}-${editingProd.aiGenerationId || 'base'}`}
                  lang={lang}
                  value={editingProd.rich}
                  onChange={(rich) => setEditingProd({ ...editingProd, rich })}
                  defaultExpanded={Boolean(
                    editingProd.aiGenerationId ||
                      editingProd.rich.shortDescriptionNe ||
                      (editingProd.rich.aiDetails.highlights && editingProd.rich.aiDetails.highlights.length > 0)
                  )}
                />

                {editingProd.aiAssisted && (
                  <label className="flex items-start gap-2 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-[#18181B] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingProd.aiConfirmed}
                      onChange={(e) => setEditingProd({ ...editingProd, aiConfirmed: e.target.checked })}
                      className="mt-0.5"
                    />
                    <span>
                      {lang === 'ne'
                        ? 'मैले अद्यावधिक गरिएको AI विवरण र प्रमाणिकरण बुँदाहरू जाँच गरी पुष्टि गरेको छु।'
                        : 'I confirm that I have reviewed and verified all AI-generated updates before saving.'}
                    </span>
                  </label>
                )}

                <ProductImageUploadField
                  lang={lang}
                  previewUrl={editingProd.imageBase64 || editingProd.existingImageUrl || null}
                  isNewSelection={Boolean(editingProd.imageBase64)}
                  productName={editingProd.nameNe || editingProd.nameEn}
                  onImageSelect={(dataUrl) =>
                    setEditingProd((prev) => (prev ? { ...prev, imageBase64: dataUrl } : prev))
                  }
                  onClearNewImage={() =>
                    setEditingProd((prev) => (prev ? { ...prev, imageBase64: '' } : prev))
                  }
                />

                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setEditingProd(null)}>
                    {lang === 'ne' ? 'रद्द' : 'Cancel'}
                  </Button>
                  <Button type="submit" disabled={savingProduct}>
                    {savingProduct
                      ? lang === 'ne'
                        ? 'सुरक्षित हुँदैछ...'
                        : 'Saving...'
                      : lang === 'ne'
                      ? 'परिवर्तन सुरक्षित गर्नुहोस्'
                      : 'Save Changes'}
                  </Button>
                </div>
              </form>
            )}

            {/* Product List Table with Search, Status Filter & Inline Bulk Quick-Edit */}
            <div className="bg-white border border-[#E5E7EB] rounded-xl overflow-hidden">
              <div className="p-4 border-b border-[#E5E7EB] bg-[#FAFAFA] flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-semibold text-sm text-[#18181B]">
                  {lang === 'ne' ? 'संस्था उत्पादन तथा सेवा सूची' : 'Organization Product & Service Catalog'} ({products.length})
                </h3>
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    placeholder={lang === 'ne' ? 'नाम वा SKU खोज्नुहोस्...' : 'Search product or SKU...'}
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    className="h-9 text-xs bg-white w-48"
                  />
                  <Select
                    value={productStatusFilter}
                    onChange={(e) => setProductStatusFilter(e.target.value as 'all' | 'published' | 'draft' | 'archived')}
                    className="h-9 text-xs bg-white w-36"
                  >
                    <option value="all">{lang === 'ne' ? 'सबै स्थिति' : 'All Statuses'}</option>
                    <option value="published">{labelFor(STATUS_LABELS, 'published', lang)}</option>
                    <option value="draft">{labelFor(STATUS_LABELS, 'draft', lang)}</option>
                    <option value="archived">{labelFor(STATUS_LABELS, 'archived', lang)}</option>
                  </Select>
                  {quickEditMode ? (
                    <>
                      <Button size="sm" disabled={savingQuickEdits} onClick={handleSaveQuickEdits}>
                        {savingQuickEdits ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />
                        ) : (
                          <Check className="w-3.5 h-3.5 mr-1" />
                        )}
                        {lang === 'ne' ? 'परिवर्तन सुरक्षित' : 'Save All'}
                      </Button>
                      <Button size="sm" variant="outline" disabled={savingQuickEdits} onClick={handleToggleQuickEdit}>
                        {lang === 'ne' ? 'रद्द' : 'Cancel'}
                      </Button>
                    </>
                  ) : (
                    <Button size="sm" variant="outline" onClick={handleToggleQuickEdit}>
                      <Pencil className="w-3.5 h-3.5 mr-1" />
                      {lang === 'ne' ? 'द्रुत मूल्य / स्टक' : 'Quick Edit'}
                    </Button>
                  )}
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#E5E7EB] text-left text-xs text-[#4B5563]">
                      <th className="p-3">{lang === 'ne' ? 'उत्पादन' : 'Product'}</th>
                      <th className="p-3">SKU</th>
                      <th className="p-3 text-right">
                        {quickEditMode ? (lang === 'ne' ? 'मूल्य / छुट (रु.)' : 'Price / Disc (NPR)') : lang === 'ne' ? 'मूल्य' : 'Price'}
                      </th>
                      <th className="p-3 text-right">
                        {quickEditMode ? (lang === 'ne' ? 'स्टक / +थपघट' : 'Stock / +/-Delta') : lang === 'ne' ? 'स्टक' : 'Stock'}
                      </th>
                      <th className="p-3">{lang === 'ne' ? 'उपलब्धता' : 'Availability'}</th>
                      <th className="p-3">{lang === 'ne' ? 'स्थिति' : 'Status'}</th>
                      <th className="p-3 text-right">{lang === 'ne' ? 'कार्य' : 'Actions'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F3F4F6]">
                    {products
                      .filter((p) => {
                        if (productStatusFilter !== 'all' && String(p.status) !== productStatusFilter) return false;
                        const q = productSearch.trim();
                        if (!q) return true;
                        return (
                          scoreSmartMatch(q, [
                            { text: String(p.name_ne || ''), weight: 1.5 },
                            { text: String(p.name_en || ''), weight: 1.5 },
                            { text: String(p.sku || ''), weight: 1.2 },
                            { text: String(p.unit_label_ne || ''), weight: 0.7 },
                            { text: String(p.unit_label_en || ''), weight: 0.7 },
                          ]) > 0
                        );
                      })
                      .map((p) => {
                        const pid = String(p.id);
                        const qe = quickEdits[pid];
                        return (
                          <tr key={pid}>
                            <td className="p-3 font-medium text-[#18181B]">
                              <div className="flex items-center gap-3">
                                <SafeImage
                                  src={String(p.image_url || '')}
                                  alt={lang === 'ne' ? String(p.name_ne) : String(p.name_en)}
                                  variant="product"
                                  compact
                                  lang={lang}
                                  className="w-10 h-10 rounded-lg border border-[#E5E7EB] shrink-0"
                                />
                                <div className="min-w-0">
                                  <p className="truncate">{lang === 'ne' ? String(p.name_ne) : String(p.name_en)}</p>
                                  <p className="text-xs text-[#4B5563]">
                                    {lang === 'ne' ? String(p.unit_label_ne || '') : String(p.unit_label_en || '')}
                                    {p.producer_type === 'member' && Boolean(p.producer_name) && (
                                      <span className="ml-1.5 text-[#0F6B46] font-medium">
                                        · {lang === 'ne' ? 'सदस्य:' : 'Member:'} {String(p.producer_name)}
                                      </span>
                                    )}
                                    {Boolean(p.ai_assisted) && ' · AI'}
                                    {!p.image_url && (
                                      <span className="ml-1.5 text-[#0F6B46] font-medium">
                                        · {lang === 'ne' ? 'फोटो अपलोड बाँकी' : 'No photo uploaded'}
                                      </span>
                                    )}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="p-3 font-mono text-xs text-[#1F2937]">{String(p.sku)}</td>
                            <td className="p-3 text-right tabular-nums">
                              {quickEditMode && qe ? (
                                <div className="flex items-center justify-end gap-1.5">
                                  <input
                                    type="number"
                                    value={qe.priceNpr}
                                    onChange={(e) =>
                                      setQuickEdits((prev) => ({
                                        ...prev,
                                        [pid]: { ...qe, priceNpr: e.target.value },
                                      }))
                                    }
                                    title={lang === 'ne' ? 'नियमित मूल्य (रु.)' : 'Regular Price NPR'}
                                    className="w-20 h-8 px-2 text-xs text-right rounded border border-[#E5E7EB] bg-white"
                                  />
                                  <input
                                    type="number"
                                    value={qe.discountPriceNpr}
                                    placeholder={lang === 'ne' ? 'छुट' : 'Disc'}
                                    onChange={(e) =>
                                      setQuickEdits((prev) => ({
                                        ...prev,
                                        [pid]: { ...qe, discountPriceNpr: e.target.value },
                                      }))
                                    }
                                    title={lang === 'ne' ? 'छुट मूल्य (खाली = छुट छैन)' : 'Discount Price NPR'}
                                    className="w-20 h-8 px-2 text-xs text-right rounded border border-[#E5E7EB] bg-[#FAFAFA]"
                                  />
                                </div>
                              ) : p.discount_price_npr ? (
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
                            <td className="p-3 text-right tabular-nums">
                              {quickEditMode && qe ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <span className="text-xs text-[#1F2937]">
                                    {lang === 'ne' ? toNepaliDigits(Number(p.stock_quantity || 0)) : String(p.stock_quantity)}
                                  </span>
                                  <input
                                    type="number"
                                    placeholder="+/-"
                                    value={qe.stockDelta}
                                    onChange={(e) =>
                                      setQuickEdits((prev) => ({
                                        ...prev,
                                        [pid]: { ...qe, stockDelta: e.target.value },
                                      }))
                                    }
                                    title={lang === 'ne' ? 'स्टक थप/घट (जस्तै: 10 वा -2)' : 'Stock change e.g. +10 or -2'}
                                    className="w-16 h-8 px-2 text-xs text-right rounded border border-[#E5E7EB] bg-white"
                                  />
                                </div>
                              ) : lang === 'ne' ? (
                                toNepaliDigits(Number(p.stock_quantity || 0))
                              ) : (
                                String(p.stock_quantity)
                              )}
                            </td>
                            <td className="p-3 text-xs text-[#1F2937]">
                              {labelFor(STATUS_LABELS, String(p.availability_status || 'in_stock'), lang)}
                            </td>
                            <td className="p-3 text-xs">{labelFor(STATUS_LABELS, String(p.status), lang)}</td>
                            <td className="p-3 text-right">
                              <div className="inline-flex flex-wrap justify-end items-center gap-1.5">
                                {Boolean(p.slug) && p.status === 'published' && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    title={lang === 'ne' ? 'WhatsApp मा सेयर गर्नुहोस्' : 'Share on WhatsApp'}
                                    onClick={() => handleShareProductWhatsApp(p)}
                                  >
                                    <Share2 className="w-3.5 h-3.5 text-[#0F6B46]" />
                                  </Button>
                                )}
                                {Boolean(p.slug) && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    title={lang === 'ne' ? 'उत्पादन पृष्ठ हेर्नुहोस्' : 'View Product'}
                                    onClick={() => navigate(`/product/${String(p.slug)}`)}
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                  </Button>
                                )}
                                <Button size="sm" variant="outline" onClick={() => startEditingProduct(p)}>
                                  <Pencil className="w-3.5 h-3.5" />
                                  {lang === 'ne' ? 'सम्पादन' : 'Edit'}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={async () => {
                                    const nextStatus = p.status === 'published' ? 'draft' : 'published';
                                    const r = await apiFetch(`/api/coop-dashboard/products/${p.id}`, {
                                      method: 'PATCH',
                                      body: JSON.stringify({ status: nextStatus }),
                                    });
                                    if (!r.ok) {
                                      toast.error(r.error || 'स्थिति परिवर्तन असफल');
                                      return;
                                    }
                                    toast.success(
                                      nextStatus === 'published'
                                        ? lang === 'ne'
                                          ? 'उत्पादन प्रकाशित भयो।'
                                          : 'Product published.'
                                        : lang === 'ne'
                                        ? 'उत्पादन मस्यौदामा सारियो।'
                                        : 'Moved to draft.'
                                    );
                                    const ref = await apiFetch<{ products: Array<Record<string, unknown>> }>(
                                      '/api/coop-dashboard/products'
                                    );
                                    if (ref.ok) setProducts(ref.data.products);
                                  }}
                                >
                                  {p.status === 'published'
                                    ? lang === 'ne'
                                      ? 'मस्यौदा'
                                      : 'Unpublish'
                                    : lang === 'ne'
                                    ? 'प्रकाशित'
                                    : 'Publish'}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  title={lang === 'ne' ? 'हटाउनुहोस् / आर्काइभ' : 'Delete / Archive'}
                                  onClick={() =>
                                    setDeleteProdTarget({
                                      id: String(p.id),
                                      name: lang === 'ne' ? String(p.name_ne) : String(p.name_en),
                                    })
                                  }
                                >
                                  <Trash2 className="w-3.5 h-3.5 text-[#DC2626]" />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB: INVENTORY */}
        {tab === 'inventory' && (
          <div className="space-y-6">
            <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-3">
              <h2 className="font-semibold text-base">
                {lang === 'ne' ? 'स्टक र उपलब्धता व्यवस्थापन' : 'Stock & Availability Management'}
              </h2>
              <div className="space-y-3">
                {products.map((p) => {
                  const id = String(p.id);
                  const draft = stockDrafts[id] || { delta: '', note: '' };
                  return (
                    <div
                      key={id}
                      className="flex flex-col md:flex-row md:items-center justify-between gap-3 py-3 border-b border-[#F3F4F6] text-sm"
                    >
                      <div>
                        <span className="font-medium">{lang === 'ne' ? String(p.name_ne) : String(p.name_en)}</span>
                        <span className="ml-2 text-xs font-mono text-[#4B5563]">{String(p.sku)}</span>
                        <p className="text-xs tabular-nums font-semibold text-[#18181B] mt-0.5">
                          {lang === 'ne'
                            ? `हालको मौज्दात: ${toNepaliDigits(Number(p.stock_quantity))}`
                            : `Current Qty: ${p.stock_quantity}`}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Select
                          value={String(p.availability_status || 'in_stock')}
                          onChange={async (e) => {
                            const r = await apiFetch(`/api/coop-dashboard/products/${p.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ availabilityStatus: e.target.value }),
                            });
                            if (!r.ok) {
                              toast.error(r.error || 'उपलब्धता परिवर्तन असफल');
                              return;
                            }
                            toast.success(lang === 'ne' ? 'उपलब्धता अद्यावधिक भयो' : 'Availability updated');
                            const pRes = await apiFetch<{ products: Array<Record<string, unknown>> }>(
                              '/api/coop-dashboard/products'
                            );
                            if (pRes.ok) setProducts(pRes.data.products);
                          }}
                          className="w-36 h-8 text-xs"
                        >
                          <option value="in_stock">{labelFor(STATUS_LABELS, 'in_stock', lang)}</option>
                          <option value="out_of_stock">{labelFor(STATUS_LABELS, 'out_of_stock', lang)}</option>
                          <option value="preorder">{labelFor(STATUS_LABELS, 'preorder', lang)}</option>
                          <option value="discontinued">{labelFor(STATUS_LABELS, 'discontinued', lang)}</option>
                        </Select>

                        <Input
                          type="number"
                          placeholder="+/- Qty"
                          value={draft.delta}
                          onChange={(e) =>
                            setStockDrafts((prev) => ({
                              ...prev,
                              [id]: { ...draft, delta: e.target.value },
                            }))
                          }
                          className="w-24 h-8 text-xs font-mono"
                        />
                        <Input
                          placeholder={lang === 'ne' ? 'कारण / टिप्पणी' : 'Adjustment note'}
                          value={draft.note}
                          onChange={(e) =>
                            setStockDrafts((prev) => ({
                              ...prev,
                              [id]: { ...draft, note: e.target.value },
                            }))
                          }
                          className="w-40 h-8 text-xs"
                        />
                        <Button
                          size="sm"
                          onClick={async () => {
                            const qtyDelta = Math.floor(Number(draft.delta));
                            if (!qtyDelta) {
                              toast.error(lang === 'ne' ? 'मान्य +/- संख्या प्रविष्ट गर्नुहोस्।' : 'Enter a valid non-zero delta.');
                              return;
                            }
                            const r = await apiFetch(`/api/coop-dashboard/products/${p.id}/adjust-stock`, {
                              method: 'POST',
                              body: JSON.stringify({
                                delta: qtyDelta,
                                movementType: qtyDelta > 0 ? 'restock' : 'adjustment',
                                note: draft.note || (qtyDelta > 0 ? 'Stock restock' : 'Manual adjustment'),
                              }),
                            });
                            if (!r.ok) {
                              toast.error(r.error || 'स्टक समायोजन असफल');
                              return;
                            }
                            toast.success(lang === 'ne' ? 'स्टक अद्यावधिक भयो' : 'Stock adjusted');
                            setStockDrafts((prev) => ({ ...prev, [id]: { delta: '', note: '' } }));
                            const [pRes, mRes] = await Promise.all([
                              apiFetch<{ products: Array<Record<string, unknown>> }>('/api/coop-dashboard/products'),
                              apiFetch<{ movements: Array<Record<string, unknown>> }>('/api/coop-dashboard/inventory-movements'),
                            ]);
                            if (pRes.ok) setProducts(pRes.data.products);
                            if (mRes.ok) setMovements(mRes.data.movements);
                          }}
                        >
                          {lang === 'ne' ? 'लागू गर्नुहोस्' : 'Apply'}
                        </Button>

                        <Button
                          size="sm"
                          variant="outline"
                          onClick={async () => {
                            const r = await apiFetch(`/api/coop-dashboard/products/${p.id}/adjust-stock`, {
                              method: 'POST',
                              body: JSON.stringify({ delta: 10, movementType: 'restock', note: 'Quick +10 restock' }),
                            });
                            if (!r.ok) {
                              toast.error(r.error || 'स्टक समायोजन असफल');
                              return;
                            }
                            const [pRes, mRes] = await Promise.all([
                              apiFetch<{ products: Array<Record<string, unknown>> }>('/api/coop-dashboard/products'),
                              apiFetch<{ movements: Array<Record<string, unknown>> }>('/api/coop-dashboard/inventory-movements'),
                            ]);
                            if (pRes.ok) setProducts(pRes.data.products);
                            if (mRes.ok) setMovements(mRes.data.movements);
                          }}
                        >
                          +10
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 overflow-x-auto">
              <h3 className="font-semibold text-sm mb-3">
                {lang === 'ne' ? 'स्टक आवागमन इतिहास' : 'Inventory Movement Ledger'}
              </h3>
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#E5E7EB] text-left text-[#4B5563]">
                    <th className="py-2 pr-3">{lang === 'ne' ? 'मिति र समय' : 'Date & Time'}</th>
                    <th className="py-2 pr-3">SKU</th>
                    <th className="py-2 pr-3">{lang === 'ne' ? 'प्रकार' : 'Type'}</th>
                    <th className="py-2 pr-3 text-right">{lang === 'ne' ? 'परिवर्तन' : 'Delta'}</th>
                    <th className="py-2 pr-3 text-right">{lang === 'ne' ? 'नयाँ स्टक' : 'New Qty'}</th>
                    <th className="py-2">{lang === 'ne' ? 'टिप्पणी' : 'Note'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3F4F6]">
                  {movements.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-[#4B5563]">
                        {lang === 'ne' ? 'कुनै स्टक आवागमन इतिहास फेला परेन।' : 'No stock movement history found.'}
                      </td>
                    </tr>
                  ) : (
                    movements.map((m) => {
                      const createdAt = m.created_at ? String(m.created_at) : '';
                      const adTimeLabel = createdAt
                        ? new Date(createdAt).toLocaleString('en-US', { timeZone: 'Asia/Kathmandu' })
                        : '';
                      return (
                        <tr key={String(m.id)}>
                          <td className="py-2 pr-3 whitespace-nowrap text-[#1F2937]" title={adTimeLabel}>
                            {createdAt ? formatDateTimeBS(createdAt, lang) : '—'}
                          </td>
                          <td className="py-2 pr-3 font-mono">{String(m.sku)}</td>
                          <td className="py-2 pr-3">{String(m.movement_type)}</td>
                          <td className="py-2 pr-3 text-right tabular-nums">{String(m.quantity_delta)}</td>
                          <td className="py-2 pr-3 text-right tabular-nums font-semibold">{String(m.new_quantity)}</td>
                          <td className="py-2 text-[#1F2937]">{String(m.note || '')}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB: ORDERS */}
        {tab === 'orders' && (
          <div className="space-y-4">
            <div className="bg-white border border-[#E5E7EB] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-semibold text-sm text-[#18181B]">
                {lang === 'ne' ? 'अर्डर व्यवस्थापन' : 'Order Fulfillment'} ({orders.length})
              </h2>
              <div className="flex flex-wrap items-center gap-2.5">
                <Select
                  value={orderStatusFilter}
                  onChange={(e) => {
                    const st = e.target.value;
                    setOrderStatusFilter(st);
                    loadOrders(st);
                  }}
                  className="w-48 h-9 text-xs"
                >
                  <option value="">{lang === 'ne' ? 'सबै स्थिति' : 'All Order Statuses'}</option>
                  {['pending', 'confirmed', 'processing', 'ready_for_dispatch', 'shipped', 'delivered', 'cancelled', 'returned'].map(
                    (st) => (
                      <option key={st} value={st}>
                        {labelFor(STATUS_LABELS, st, lang)}
                      </option>
                    )
                  )}
                </Select>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={exportingOrdersCsv || orders.length === 0}
                  onClick={handleExportOrdersCsv}
                >
                  <Download className="w-3.5 h-3.5" />
                  {exportingOrdersCsv
                    ? lang === 'ne'
                      ? 'डाउनलोड हुँदैछ...'
                      : 'Exporting...'
                    : lang === 'ne'
                    ? 'CSV निर्यात'
                    : 'Export CSV'}
                </Button>
              </div>
            </div>

            {orders.length === 0 ? (
              <div className="p-12 text-center bg-white border border-[#E5E7EB] rounded-xl text-sm text-[#1F2937]">
                {lang === 'ne' ? 'कुनै अर्डर फेला परेन।' : 'No matching orders found.'}
              </div>
            ) : (
              orders.map((o) => {
                const orderItems = (o.items as Array<Record<string, unknown>>) || [];
                const paymentObj = o.payment as Record<string, unknown> | null;
                const applyOrderStatusChange = async (newStatus: string) => {
                  setBusyOrderId(String(o.id));
                  const r = await apiFetch(`/api/coop-dashboard/orders/${o.id}/status`, {
                    method: 'PATCH',
                    body: JSON.stringify({ status: newStatus }),
                  });
                  setBusyOrderId(null);
                  if (!r.ok) {
                    toast.error(r.error || 'स्थिति अद्यावधिक असफल');
                    return;
                  }
                  toast.success(lang === 'ne' ? 'अर्डर स्थिति अद्यावधिक भयो' : 'Order updated');
                  loadOrders(orderStatusFilter);
                };

                return (
                  <div key={String(o.id)} className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-mono text-xs text-[#4B5563]">
                          {String(o.order_number)} · {String(o.invoice_number)}
                        </p>
                        <p className="font-semibold text-sm text-[#18181B]">
                          {String(o.customer_name)} ({String(o.customer_phone)})
                        </p>
                        <p className="text-xs text-[#1F2937]">
                          {String(o.delivery_address || 'Store Pickup')} · {formatDateBS(String(o.created_at), lang)}
                        </p>
                        {Boolean(o.delivery_note) && (
                          <p className="text-xs text-[#4B5563] mt-1">
                            {lang === 'ne' ? 'नोट:' : 'Note:'} {String(o.delivery_note)}
                          </p>
                        )}
                      </div>
                      <div className="text-right tabular-nums">
                        <p className="font-bold text-base text-[#18181B]">{formatNPR(Number(o.total_npr), lang)}</p>
                        <p className="text-xs text-[#1F2937]">
                          {String(o.payment_method)} · {labelFor(STATUS_LABELS, String(o.payment_status), lang)}
                        </p>
                        {Boolean(paymentObj?.reference_number) && (
                          <p className="text-xs font-mono text-[#4B5563]">
                            Ref: {String(paymentObj?.reference_number)}
                          </p>
                        )}
                      </div>
                    </div>

                    {orderItems.length > 0 && (
                      <div className="bg-[#FAFAFA] rounded-lg px-3 py-2 text-xs text-[#1F2937] space-y-1">
                        {orderItems.map((it) => (
                          <div key={String(it.id)} className="flex justify-between gap-2">
                            <span>
                              {lang === 'ne' ? String(it.product_name_ne) : String(it.product_name_en)} ×{' '}
                              {lang === 'ne' ? toNepaliDigits(Number(it.quantity)) : String(it.quantity)}
                            </span>
                            <span className="tabular-nums font-medium">{formatNPR(Number(it.line_total_npr || 0), lang)}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#F3F4F6]">
                      <Select
                        disabled={busyOrderId === String(o.id)}
                        value={String(o.status)}
                        onChange={(e) => {
                          const targetStatus = e.target.value;
                          if (['cancelled', 'returned', 'refunded'].includes(targetStatus)) {
                            setPendingOrderCancel({ orderId: String(o.id), status: targetStatus });
                            return;
                          }
                          if (targetStatus === 'shipped') {
                            setCourierDraft({
                              orderId: String(o.id),
                              courierName: '',
                              trackingNumber: '',
                              trackingUrl: '',
                            });
                            return;
                          }
                          applyOrderStatusChange(targetStatus);
                        }}
                        className="max-w-[200px] h-9 text-xs"
                      >
                        {['pending', 'confirmed', 'processing', 'ready_for_dispatch', 'shipped', 'delivered', 'cancelled', 'returned'].map(
                          (st) => (
                            <option key={st} value={st}>
                              {labelFor(STATUS_LABELS, st, lang)}
                            </option>
                          )
                        )}
                      </Select>

                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setCourierDraft(
                            courierDraft?.orderId === String(o.id)
                              ? null
                              : { orderId: String(o.id), courierName: '', trackingNumber: '', trackingUrl: '' }
                          )
                        }
                      >
                        {lang === 'ne' ? 'कुरियर विवरण' : 'Courier Info'}
                      </Button>

                      {o.payment_status !== 'verified' && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyOrderId === String(o.id)}
                          onClick={async () => {
                            setBusyOrderId(String(o.id));
                            const r = await apiFetch(`/api/coop-dashboard/orders/${o.id}/status`, {
                              method: 'PATCH',
                              body: JSON.stringify({ paymentStatus: 'verified' }),
                            });
                            setBusyOrderId(null);
                            if (!r.ok) {
                              toast.error(r.error || 'भुक्तानी प्रमाणित गर्न सकिएन');
                              return;
                            }
                            toast.success(lang === 'ne' ? 'भुक्तानी प्रमाणित भयो' : 'Payment verified');
                            loadOrders(orderStatusFilter);
                          }}
                        >
                          {lang === 'ne' ? 'भुक्तानी प्रमाणित गर्नुहोस्' : 'Verify Payment'}
                        </Button>
                      )}
                    </div>

                    {courierDraft?.orderId === String(o.id) && (
                      <div className="mt-2 p-3 rounded-lg bg-[#FAFAFA] border border-[#E5E7EB] grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <Input
                          placeholder={lang === 'ne' ? 'कुरियर नाम (जस्तै: NCM / Upaya)' : 'Courier (e.g. NCM / Upaya)'}
                          value={courierDraft.courierName}
                          onChange={(e) => setCourierDraft({ ...courierDraft, courierName: e.target.value })}
                          className="h-9 text-xs"
                        />
                        <Input
                          placeholder={lang === 'ne' ? 'ट्र्याकिङ नम्बर' : 'Tracking Number'}
                          value={courierDraft.trackingNumber}
                          onChange={(e) => setCourierDraft({ ...courierDraft, trackingNumber: e.target.value })}
                          className="h-9 text-xs font-mono"
                        />
                        <Input
                          placeholder={lang === 'ne' ? 'ट्र्याकिङ URL (ऐच्छिक)' : 'Tracking URL (optional)'}
                          value={courierDraft.trackingUrl}
                          onChange={(e) => setCourierDraft({ ...courierDraft, trackingUrl: e.target.value })}
                          className="h-9 text-xs"
                        />
                        <div className="sm:col-span-3 flex gap-2">
                          <Button
                            size="sm"
                            disabled={busyOrderId === String(o.id)}
                            onClick={async () => {
                              setBusyOrderId(String(o.id));
                              const r = await apiFetch(`/api/coop-dashboard/orders/${o.id}/status`, {
                                method: 'PATCH',
                                body: JSON.stringify({
                                  status: 'shipped',
                                  courierName: courierDraft.courierName.trim(),
                                  trackingNumber: courierDraft.trackingNumber.trim(),
                                  trackingUrl: courierDraft.trackingUrl.trim(),
                                }),
                              });
                              setBusyOrderId(null);
                              if (!r.ok) {
                                toast.error(r.error || 'कुरियर विवरण सुरक्षित गर्न सकिएन');
                                return;
                              }
                              toast.success(lang === 'ne' ? 'पठाइयो र कुरियर विवरण सुरक्षित भयो' : 'Marked shipped with courier details');
                              setCourierDraft(null);
                              loadOrders(orderStatusFilter);
                            }}
                          >
                            {lang === 'ne' ? 'पठाइयो भनी सुरक्षित गर्नुहोस्' : 'Save & Mark Shipped'}
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => setCourierDraft(null)}>
                            {lang === 'ne' ? 'बन्द' : 'Cancel'}
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* TAB: B2B WORKSPACE */}
        {tab === 'b2b' && <B2BWorkspaceTab scope="seller" />}

        {/* TAB: CUSTOMERS */}
        {tab === 'customers' && (
          <div className="bg-white border border-[#E5E7EB] rounded-xl overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E5E7EB] text-left text-xs text-[#4B5563]">
                  <th className="p-3">{lang === 'ne' ? 'ग्राहक नाम' : 'Customer'}</th>
                  <th className="p-3">{lang === 'ne' ? 'फोन' : 'Phone'}</th>
                  <th className="p-3">{lang === 'ne' ? 'जिल्ला' : 'District'}</th>
                  <th className="p-3 text-right">{lang === 'ne' ? 'अर्डर संख्या' : 'Orders'}</th>
                  <th className="p-3 text-right">{lang === 'ne' ? 'कुल खर्च' : 'Total Spent'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F4F6]">
                {customers.map((c, idx) => (
                  <tr key={idx}>
                    <td className="p-3 font-medium">{String(c.customer_name)}</td>
                    <td className="p-3 font-mono text-xs">{String(c.customer_phone)}</td>
                    <td className="p-3 text-xs">{String(c.delivery_district || '-')}</td>
                    <td className="p-3 text-right tabular-nums">{String(c.order_count)}</td>
                    <td className="p-3 text-right tabular-nums font-semibold">
                      {formatNPR(Number(c.total_spent), lang)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* TAB: REPORTS & SELLER INSIGHTS */}
        {tab === 'reports' && (
          <div className="space-y-6">
            <SellerInsightsPanel
              lang={lang}
              onNavigateTab={(target) => setTab(target)}
              onOpenShare={() => setShareQrOpen(true)}
            />

            {reports.productWise.length > 0 && (
              <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 overflow-x-auto">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div>
                    <h3 className="font-semibold text-sm text-[#18181B]">
                      {lang === 'ne' ? 'समग्र उत्पादन बिक्री खाता (सबै समय)' : 'All-Time Product Sales Ledger'}
                    </h3>
                    <p className="text-xs text-[#4B5563]">
                      {lang === 'ne' ? 'डाटाबेसबाट संकलित सुरुदेखि हालसम्मको बिक्री विवरण।' : 'Cumulative product-wise sales from day one.'}
                    </p>
                  </div>
                </div>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#E5E7EB] text-left text-xs text-[#4B5563]">
                      <th className="py-2">SKU</th>
                      <th className="py-2">{lang === 'ne' ? 'उत्पादन' : 'Product'}</th>
                      <th className="py-2 text-right">{lang === 'ne' ? 'बिक्री संख्या' : 'Units'}</th>
                      <th className="py-2 text-right">{lang === 'ne' ? 'कुल आम्दानी' : 'Revenue'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F3F4F6]">
                    {reports.productWise.map((pw) => (
                      <tr key={pw.sku}>
                        <td className="py-2 font-mono text-xs">{pw.sku}</td>
                        <td className="py-2">{lang === 'ne' ? pw.product_name_ne : pw.product_name_en}</td>
                        <td className="py-2 text-right tabular-nums">{pw.units_sold}</td>
                        <td className="py-2 text-right tabular-nums font-semibold">{formatNPR(pw.gross_revenue, lang)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB: PROMOTIONS */}
        {tab === 'promotions' && (
          <div className="space-y-5">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const res = await apiFetch('/api/coop-dashboard/promotions', {
                  method: 'POST',
                  body: JSON.stringify(newPromo),
                });
                if (!res.ok) return toast.error(res.error || 'त्रुटि');
                toast.success(lang === 'ne' ? 'कूपन सिर्जना भयो' : 'Coupon created');
                setNewPromo({ code: '', titleNe: '', discountType: 'percentage', discountValue: '10', minOrderNpr: '500' });
                const r = await apiFetch<{ promotions: Array<Record<string, unknown>> }>('/api/coop-dashboard/promotions');
                if (r.ok) setPromotions(r.data.promotions);
              }}
              className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold text-sm text-[#18181B]">
                  {lang === 'ne' ? 'नयाँ छुट कूपन सिर्जना गर्नुहोस्' : 'Create Promotion Coupon'}
                </h2>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={aiQuickLoading === 'promotion'}
                  onClick={() => handleAiQuickFill('promotion', newPromo.titleNe)}
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#0F6B46]" />
                  {aiQuickLoading === 'promotion'
                    ? lang === 'ne'
                      ? 'भर्दैछ...'
                      : 'Drafting...'
                    : lang === 'ne'
                    ? 'AI कूपन ड्राफ्ट'
                    : 'AI Suggest Coupon'}
                </Button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { labelNe: '१०% छुट', labelEn: '10% OFF', code: 'SAVE10', titleNe: 'विशेष १०% छुट', type: 'percentage', val: '10' },
                  { labelNe: '१५% छुट', labelEn: '15% OFF', code: 'SAVE15', titleNe: 'बम्पर १५% छुट', type: 'percentage', val: '15' },
                  { labelNe: 'रु. १०० छुट', labelEn: 'NPR 100 OFF', code: 'FLAT100', titleNe: 'रु. १०० सिधा छुट', type: 'flat', val: '100' },
                  { labelNe: 'रु. २५० छुट', labelEn: 'NPR 250 OFF', code: 'FLAT250', titleNe: 'रु. २५० विशेष छुट', type: 'flat', val: '250' },
                ].map((preset) => (
                  <button
                    key={preset.code}
                    type="button"
                    onClick={() =>
                      setNewPromo({
                        ...newPromo,
                        code: `${preset.code}-${Math.floor(10 + Math.random() * 89)}`,
                        titleNe: preset.titleNe,
                        discountType: preset.type,
                        discountValue: preset.val,
                      })
                    }
                    className="px-2.5 py-1 rounded-md text-xs font-medium bg-[#FAFAFA] border border-[#E5E7EB] text-[#18181B] hover:bg-[#F3F4F6] cursor-pointer"
                  >
                    {lang === 'ne' ? preset.labelNe : preset.labelEn}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
                <Input
                  required
                  placeholder="CODE (e.g. DASHAIN10)"
                  value={newPromo.code}
                  onChange={(e) => setNewPromo({ ...newPromo, code: e.target.value })}
                />
                <Input
                  required
                  placeholder={lang === 'ne' ? 'शीर्षक' : 'Title'}
                  value={newPromo.titleNe}
                  onChange={(e) => setNewPromo({ ...newPromo, titleNe: e.target.value })}
                />
                <Select
                  value={newPromo.discountType}
                  onChange={(e) => setNewPromo({ ...newPromo, discountType: e.target.value })}
                >
                  <option value="percentage">%</option>
                  <option value="flat">NPR Flat</option>
                </Select>
                <Input
                  required
                  type="number"
                  placeholder="Value"
                  value={newPromo.discountValue}
                  onChange={(e) => setNewPromo({ ...newPromo, discountValue: e.target.value })}
                />
                <Button type="submit">{lang === 'ne' ? 'कूपन थप्नुहोस्' : 'Add Coupon'}</Button>
              </div>
            </form>

            <div className="bg-white border border-[#E5E7EB] rounded-xl divide-y divide-[#F3F4F6]">
              {promotions.map((p) => (
                <div key={String(p.id)} className="p-4 flex items-center justify-between text-sm">
                  <div>
                    <p className="font-mono font-bold text-[#0F6B46]">{String(p.code)}</p>
                    <p className="text-xs text-[#1F2937]">
                      {String(p.title_ne)} · {String(p.discount_value)}{p.discount_type === 'percentage' ? '%' : ' NPR'}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setDeletePromoTarget({ id: String(p.id), code: String(p.code) })}
                  >
                    {lang === 'ne' ? 'हटाउनुहोस्' : 'Delete'}
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB: DELIVERY */}
        {tab === 'delivery' && deliveryConfig && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const res = await apiFetch('/api/coop-dashboard/delivery', {
                method: 'PUT',
                body: JSON.stringify(deliveryConfig),
              });
              if (!res.ok) {
                toast.error(res.error || 'डेलिभरी सेटिङ सुरक्षित गर्न सकिएन।');
                return;
              }
              toast.success(lang === 'ne' ? 'डेलिभरी सेटिङ सुरक्षित भयो।' : 'Delivery settings saved.');
            }}
            className="bg-white border border-[#E5E7EB] rounded-xl p-6 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold text-base">
                {lang === 'ne' ? 'डेलिभरी तथा भुक्तानी निर्देशन' : 'Delivery & Bank Instructions'}
              </h2>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={aiQuickLoading === 'delivery'}
                onClick={() => handleAiQuickFill('delivery')}
              >
                <Sparkles className="w-3.5 h-3.5 text-[#0F6B46]" />
                {aiQuickLoading === 'delivery'
                  ? lang === 'ne'
                    ? 'भर्दैछ...'
                    : 'Drafting...'
                  : lang === 'ne'
                  ? 'AI बाट निर्देशन लेख्नुहोस्'
                  : 'AI Draft Instructions'}
              </Button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1">{lang === 'ne' ? 'सामान्य शुल्क (रु.)' : 'Default Fee'}</label>
                <Input
                  type="number"
                  value={Number(deliveryConfig.default_fee_npr || 0)}
                  onChange={(e) => setDeliveryConfig({ ...deliveryConfig, default_fee_npr: Number(e.target.value) })}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  {lang === 'ne' ? 'निःशुल्क डेलिभरी सीमा' : 'Free Delivery Over'}
                </label>
                <Input
                  type="number"
                  value={Number(deliveryConfig.free_delivery_threshold_npr || 0)}
                  onChange={(e) =>
                    setDeliveryConfig({ ...deliveryConfig, free_delivery_threshold_npr: Number(e.target.value) })
                  }
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">{lang === 'ne' ? 'न्यूनतम अर्डर' : 'Min Order'}</label>
                <Input
                  type="number"
                  value={Number(deliveryConfig.minimum_order_npr || 0)}
                  onChange={(e) => setDeliveryConfig({ ...deliveryConfig, minimum_order_npr: Number(e.target.value) })}
                />
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#18181B] cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(deliveryConfig.pickup_enabled)}
                onChange={(e) => setDeliveryConfig({ ...deliveryConfig, pickup_enabled: e.target.checked })}
              />
              <span>{lang === 'ne' ? 'सहकारी पसलबाट प्रत्यक्ष पिकअप (Store Pickup) सक्षम गर्नुहोस्' : 'Enable In-Store Cooperative Pickup'}</span>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1">{lang === 'ne' ? 'पिकअप ठेगाना (नेपाली)' : 'Pickup Address (Nepali)'}</label>
                <Input
                  value={String(deliveryConfig.pickup_address_ne || '')}
                  onChange={(e) => setDeliveryConfig({ ...deliveryConfig, pickup_address_ne: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">{lang === 'ne' ? 'पिकअप ठेगाना (English)' : 'Pickup Address (English)'}</label>
                <Input
                  value={String(deliveryConfig.pickup_address_en || '')}
                  onChange={(e) => setDeliveryConfig({ ...deliveryConfig, pickup_address_en: e.target.value })}
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium">
                {lang === 'ne' ? 'सेवा क्षेत्रहरू छान्नुहोस् (१-ट्याप प्रिसेट वा चिप्स)' : 'Delivery Areas (1-Tap Presets or Chips)'}
              </label>
              <div className="flex flex-wrap gap-1.5">
                {[
                  {
                    ne: 'मेरो जिल्ला मात्र',
                    en: 'My District Only',
                    areas: coop?.district ? [String(coop.district)] : ['काठमाडौँ'],
                  },
                  {
                    ne: 'काठमाडौँ उपत्यका',
                    en: 'Kathmandu Valley',
                    areas: ['काठमाडौँ', 'ललितपुर', 'भक्तपुर'],
                  },
                  {
                    ne: 'प्रमुख सहरहरू',
                    en: 'Major Cities',
                    areas: ['काठमाडौँ', 'ललितपुर', 'भक्तपुर', 'पोखरा', 'चितवन', 'विराटनगर', 'बुटवल'],
                  },
                  {
                    ne: 'देशभर (All Nepal)',
                    en: 'All Nepal',
                    areas: ['नेपालभर डेलिभरी उपलब्ध'],
                  },
                ].map((p) => (
                  <button
                    key={p.en}
                    type="button"
                    onClick={() => setDeliveryConfig({ ...deliveryConfig, delivery_areas: p.areas })}
                    className="px-2.5 py-1 rounded-md text-xs font-medium bg-[#E8F4EE] border border-[#B6DCC9] text-[#0F6B46] hover:bg-[#D1EADF] cursor-pointer"
                  >
                    {lang === 'ne' ? p.ne : p.en}
                  </button>
                ))}
              </div>
              <Input
                value={
                  Array.isArray(deliveryConfig.delivery_areas)
                    ? (deliveryConfig.delivery_areas as string[]).join(', ')
                    : String(deliveryConfig.delivery_areas || '')
                }
                onChange={(e) =>
                  setDeliveryConfig({
                    ...deliveryConfig,
                    delivery_areas: e.target.value
                      .split(',')
                      .map((s) => s.trim())
                      .filter(Boolean),
                  })
                }
                placeholder="काठमाडौँ, ललितपुर, भक्तपुर"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">
                {lang === 'ne' ? 'डेलिभरी निर्देशन' : 'Delivery Instructions'}
              </label>
              <Textarea
                value={String(deliveryConfig.delivery_instructions_ne || '')}
                onChange={(e) => setDeliveryConfig({ ...deliveryConfig, delivery_instructions_ne: e.target.value })}
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">
                {lang === 'ne' ? 'बैंक / QR भुक्तानी निर्देशन' : 'Manual Bank / QR Payment Instructions'}
              </label>
              <Textarea
                value={String(deliveryConfig.bank_payment_instructions_ne || '')}
                onChange={(e) => setDeliveryConfig({ ...deliveryConfig, bank_payment_instructions_ne: e.target.value })}
              />
            </div>
            <Button type="submit">{lang === 'ne' ? 'सेटिङ सुरक्षित गर्नुहोस्' : 'Save Settings'}</Button>
          </form>
        )}

        {/* TAB: MEMBERS */}
        {tab === 'members' && (
          <CoopMembersTab
            lang={lang}
            members={members}
            defaultDistrict={String(coop?.district || '')}
            coopSlug={String(coop?.slug || '')}
            onRefresh={loadMembers}
          />
        )}

        {/* TAB: SOCIAL IMPACT */}
        {tab === 'social_impact' && (
          <SocialContributionsPanel
            lang={lang}
            defaultProvince={String(coop?.province || '')}
            defaultDistrict={String(coop?.district || '')}
            defaultMunicipality={String(coop?.municipality || '')}
            defaultWard={String(coop?.ward_number || '')}
            coopSlug={String(coop?.slug || '')}
            coopNameNe={String(coop?.name_ne || '')}
            coopNameEn={String(coop?.name_en || '')}
            coopLogoUrl={String(coopStore?.logo_url || coop?.logo_url || '')}
            onNavigate={navigate}
          />
        )}

        {/* TAB: STAFF */}
        {tab === 'staff' && (
          <div className="space-y-5">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const staffPassErr = validateNewPassword(newStaff.password, lang);
                if (staffPassErr) return toast.error(staffPassErr);
                const res = await apiFetch('/api/coop-dashboard/staff', {
                  method: 'POST',
                  body: JSON.stringify({
                    fullName: newStaff.fullName,
                    email: newStaff.email,
                    phone: newStaff.phone,
                    password: newStaff.password,
                    staffRole: newStaff.staffRole,
                    permissions: {
                      manage_products: newStaff.manage_products,
                      manage_orders: newStaff.manage_orders,
                      manage_inventory: newStaff.manage_inventory,
                      manage_store: newStaff.manage_store,
                      view_reports: newStaff.view_reports,
                    },
                  }),
                });
                if (!res.ok) return toast.error(res.error || 'कर्मचारी थप्न सकिएन');
                toast.success(lang === 'ne' ? 'कर्मचारी खाता सिर्जना भयो' : 'Staff account created');
                const r = await apiFetch<{ staff: Array<Record<string, unknown>> }>('/api/coop-dashboard/staff');
                if (r.ok) setStaffList(r.data.staff);
              }}
              className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold text-base">{lang === 'ne' ? 'नयाँ कर्मचारी थप्नुहोस्' : 'Add Cooperative Staff'}</h2>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    {
                      role: 'manager',
                      ne: 'म्यानेजर (सबै)',
                      en: 'Manager',
                      perms: { manage_products: true, manage_orders: true, manage_inventory: true, manage_store: true, view_reports: true },
                    },
                    {
                      role: 'order_handler',
                      ne: 'अर्डर सहायक',
                      en: 'Order Handler',
                      perms: { manage_products: false, manage_orders: true, manage_inventory: false, manage_store: false, view_reports: false },
                    },
                    {
                      role: 'inventory_staff',
                      ne: 'स्टक सहायक',
                      en: 'Inventory Staff',
                      perms: { manage_products: true, manage_orders: false, manage_inventory: true, manage_store: false, view_reports: false },
                    },
                  ].map((preset) => (
                    <button
                      key={preset.role}
                      type="button"
                      onClick={() => setNewStaff({ ...newStaff, staffRole: preset.role, ...preset.perms })}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium border cursor-pointer ${
                        newStaff.staffRole === preset.role
                          ? 'bg-[#0F6B46] text-white border-[#0F6B46]'
                          : 'bg-[#FAFAFA] text-[#1F2937] border-[#E5E7EB] hover:bg-[#F3F4F6]'
                      }`}
                    >
                      {lang === 'ne' ? preset.ne : preset.en}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <Input
                  required
                  placeholder={lang === 'ne' ? 'पूरा नाम' : 'Full Name'}
                  value={newStaff.fullName}
                  onChange={(e) => setNewStaff({ ...newStaff, fullName: e.target.value })}
                />
                <Input
                  type="email"
                  placeholder="Email"
                  value={newStaff.email}
                  onChange={(e) => setNewStaff({ ...newStaff, email: e.target.value })}
                />
                <Input
                  placeholder="98XXXXXXXX"
                  value={newStaff.phone}
                  onChange={(e) => setNewStaff({ ...newStaff, phone: e.target.value })}
                />
                <Input
                  required
                  type="password"
                  minLength={8}
                  placeholder={lang === 'ne' ? 'पासवर्ड (कम्तीमा ८ अक्षर)' : 'Password (min 8 chars)'}
                  value={newStaff.password}
                  onChange={(e) => setNewStaff({ ...newStaff, password: e.target.value })}
                />
              </div>
              <div className="flex flex-wrap gap-4 text-xs">
                {[
                  ['manage_products', 'Products'],
                  ['manage_orders', 'Orders'],
                  ['manage_inventory', 'Inventory'],
                  ['manage_store', 'Store Builder'],
                  ['view_reports', 'Reports'],
                ].map(([k, lbl]) => (
                  <label key={k} className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={Boolean((newStaff as Record<string, unknown>)[k])}
                      onChange={(e) => setNewStaff({ ...newStaff, [k]: e.target.checked })}
                    />
                    <span>{lbl}</span>
                  </label>
                ))}
              </div>
              <Button type="submit">{lang === 'ne' ? 'कर्मचारी थप्नुहोस्' : 'Create Staff Account'}</Button>
            </form>

            <div className="bg-white border border-[#E5E7EB] rounded-xl divide-y divide-[#F3F4F6]">
              {staffList.map((s) => (
                <div key={String(s.id)} className="p-4 flex items-center justify-between text-sm">
                  <div>
                    <p className="font-semibold">{String(s.full_name)}</p>
                    <p className="text-xs text-[#1F2937]">
                      {String(s.email || s.phone)} · {String(s.staff_role)}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setDeleteStaffTarget({ id: String(s.id), name: String(s.full_name) })}
                  >
                    {lang === 'ne' ? 'हटाउनुहोस्' : 'Remove'}
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB: BILLING (Soft-hidden during Early Access) */}
        {SHOW_PUBLIC_PRICING_PLANS && tab === 'billing' && (
          <div className="space-y-6">
            <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-2">
              <h2 className="font-semibold text-base">{lang === 'ne' ? 'सदस्यता योजना र नवीकरण' : 'Subscription & Billing'}</h2>
              {billing.subscription && (() => {
                const subEndsMs = new Date(String(billing.subscription.ends_at || '')).getTime();
                const isActiveSub =
                  ['trial', 'active'].includes(String(billing.subscription.status || '')) &&
                  Number.isFinite(subEndsMs) &&
                  subEndsMs > Date.now();
                return (
                  <p className={`text-sm ${isActiveSub ? 'text-[#1F2937]' : 'text-[#B91C1C] font-medium'}`}>
                    {isActiveSub
                      ? lang === 'ne'
                        ? 'सक्रिय योजना:'
                        : 'Active Plan:'
                      : lang === 'ne'
                      ? 'समाप्त भएको योजना (नवीकरण आवश्यक):'
                      : 'Expired Plan (Renewal Required):'}{' '}
                    <strong className={isActiveSub ? 'text-[#18181B]' : 'text-[#B91C1C]'}>
                      {lang === 'ne' ? String(billing.subscription.plan_name_ne) : String(billing.subscription.plan_name_en)}
                    </strong>{' '}
                    · {formatDateBS(String(billing.subscription.ends_at), lang)}
                  </p>
                );
              })()}
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const res = await apiFetch('/api/coop-dashboard/billing/submit-payment', {
                  method: 'POST',
                  body: JSON.stringify(billingPay),
                });
                if (!res.ok) return toast.error(res.error || 'पेश गर्न सकिएन');
                toast.success(lang === 'ne' ? 'भुक्तानी प्रमाण पेश गरियो। सुपर एडमिन स्वीकृतिपछि सक्रिय हुनेछ।' : 'Payment submitted!');
                const r = await apiFetch<typeof billing>('/api/coop-dashboard/billing');
                if (r.ok) setBilling(r.data);
              }}
              className="bg-white border border-[#E5E7EB] rounded-xl p-5 grid grid-cols-1 sm:grid-cols-4 gap-3"
            >
              <Select
                required
                value={billingPay.planId}
                onChange={(e) => setBillingPay({ ...billingPay, planId: e.target.value })}
              >
                <option value="">{lang === 'ne' ? 'योजना छान्नुहोस्' : 'Select Plan'}</option>
                {billing.plans.map((pl) => (
                  <option key={String(pl.id)} value={String(pl.id)}>
                    {lang === 'ne' ? String(pl.name_ne) : String(pl.name_en)} ({formatNPR(Number(pl.monthly_price_npr), lang)})
                  </option>
                ))}
              </Select>
              <Select
                value={billingPay.billingCycle}
                onChange={(e) => setBillingPay({ ...billingPay, billingCycle: e.target.value })}
              >
                <option value="monthly">{lang === 'ne' ? 'मासिक' : 'Monthly'}</option>
                <option value="annual">{lang === 'ne' ? 'वार्षिक' : 'Annual'}</option>
              </Select>
              <Input
                required
                placeholder={lang === 'ne' ? 'भौचर / ट्रान्जेक्सन नं.' : 'Bank Ref Number'}
                value={billingPay.referenceNumber}
                onChange={(e) => setBillingPay({ ...billingPay, referenceNumber: e.target.value })}
              />
              <Button type="submit">{lang === 'ne' ? 'भुक्तानी पेश गर्नुहोस्' : 'Submit Payment'}</Button>
            </form>

            <div className="bg-white border border-[#E5E7EB] rounded-xl divide-y divide-[#F3F4F6]">
              {billing.payments.map((pay) => (
                <div key={String(pay.id)} className="p-4 flex justify-between text-xs">
                  <span>
                    {lang === 'ne' ? String(pay.plan_name_ne) : String(pay.plan_name_en)} ({String(pay.billing_cycle)}) · Ref:{' '}
                    {String(pay.reference_number || '-')}
                  </span>
                  <span className="font-semibold tabular-nums">
                    {formatNPR(Number(pay.amount_npr), lang)} · {labelFor(STATUS_LABELS, String(pay.status), lang)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB: SUPPORT & NOTIFICATIONS */}
        {tab === 'support' && (
          <div className="space-y-6">
            <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold text-sm flex items-center gap-2">
                  <Bell className="w-4 h-4" /> {lang === 'ne' ? 'सूचनाहरू' : 'Notifications'}
                </h2>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    await apiFetch('/api/coop-dashboard/notifications/read-all', { method: 'POST' });
                    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
                  }}
                >
                  {lang === 'ne' ? 'सबै पढिएको चिन्ह' : 'Mark All Read'}
                </Button>
              </div>
              <div className="divide-y divide-[#F3F4F6] text-xs">
                {notifications.map((n) => (
                  <div key={String(n.id)} className="py-2.5 flex justify-between gap-2">
                    <div>
                      <p className="font-semibold text-[#18181B]">{lang === 'ne' ? String(n.title_ne) : String(n.title_en)}</p>
                      <p className="text-[#1F2937]">{lang === 'ne' ? String(n.body_ne) : String(n.body_en)}</p>
                    </div>
                    <span className="text-[#4B5563] shrink-0">{formatDateBS(String(n.created_at), lang)}</span>
                  </div>
                ))}
              </div>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const res = await apiFetch('/api/coop-dashboard/support', { method: 'POST', body: JSON.stringify(newTicket) });
                if (!res.ok) {
                  toast.error(res.error || 'सहायता टिकट पठाउन सकिएन।');
                  return;
                }
                toast.success(lang === 'ne' ? 'सहायता टिकट पठाइयो' : 'Support ticket submitted');
                setNewTicket({ subject: '', message: '' });
                const r = await apiFetch<{ tickets: Array<Record<string, unknown>> }>('/api/coop-dashboard/support');
                if (r.ok) setTickets(r.data.tickets);
              }}
              className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold text-sm">{lang === 'ne' ? 'प्लेटफर्म सहायता टिकट' : 'Platform Support Ticket'}</h3>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={aiQuickLoading === 'support'}
                  onClick={() => handleAiQuickFill('support', newTicket.subject || newTicket.message)}
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#0F6B46]" />
                  {aiQuickLoading === 'support'
                    ? lang === 'ne'
                      ? 'भर्दैछ...'
                      : 'Drafting...'
                    : lang === 'ne'
                    ? 'AI टिकट ड्राफ्ट'
                    : 'AI Draft Ticket'}
                </Button>
              </div>
              <Input
                required
                placeholder={lang === 'ne' ? 'विषय' : 'Subject'}
                value={newTicket.subject}
                onChange={(e) => setNewTicket({ ...newTicket, subject: e.target.value })}
              />
              <Textarea
                required
                placeholder={lang === 'ne' ? 'समस्याको विवरण' : 'Message'}
                value={newTicket.message}
                onChange={(e) => setNewTicket({ ...newTicket, message: e.target.value })}
              />
              <Button type="submit">{lang === 'ne' ? 'टिकट पठाउनुहोस्' : 'Submit Ticket'}</Button>
            </form>

            {tickets.map((tk) => {
              const tkId = String(tk.id);
              return (
                <div key={tkId} className="bg-white border border-[#E5E7EB] rounded-xl p-4 space-y-2 text-xs">
                  <div className="flex justify-between font-semibold">
                    <span>{String(tk.subject)}</span>
                    <span className="text-[#0F6B46]">{String(tk.status)}</span>
                  </div>
                  {((tk.messages as Array<Record<string, unknown>>) || []).map((m) => (
                    <p key={String(m.id)} className="text-[#1F2937]">
                      <strong>{String(m.sender_role)}:</strong> {String(m.message)}
                    </p>
                  ))}
                  <div className="flex gap-2 pt-2 border-t border-[#F3F4F6]">
                    <Input
                      value={ticketReplies[tkId] || ''}
                      onChange={(e) => setTicketReplies({ ...ticketReplies, [tkId]: e.target.value })}
                      placeholder={lang === 'ne' ? 'जवाफ थप्नुहोस्...' : 'Add reply...'}
                      className="h-8 text-xs"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        const msg = (ticketReplies[tkId] || '').trim();
                        if (!msg) return;
                        const r = await apiFetch(`/api/coop-dashboard/support/${tkId}/reply`, {
                          method: 'POST',
                          body: JSON.stringify({ message: msg }),
                        });
                        if (!r.ok) {
                          toast.error(r.error || 'जवाफ पठाउन सकिएन।');
                          return;
                        }
                        setTicketReplies({ ...ticketReplies, [tkId]: '' });
                        toast.success(lang === 'ne' ? 'जवाफ पठाइयो।' : 'Reply sent.');
                        const ref = await apiFetch<{ tickets: Array<Record<string, unknown>> }>('/api/coop-dashboard/support');
                        if (ref.ok) setTickets(ref.data.tickets);
                      }}
                    >
                      {lang === 'ne' ? 'पठाउनुहोस्' : 'Reply'}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Confirmation Dialogs */}
      <ConfirmDialog
        open={confirmPublishStore}
        title={lang === 'ne' ? 'पसल प्रकाशित गर्ने हो?' : 'Publish Storefront Live?'}
        description={
          isSelfListedLive
            ? lang === 'ne'
              ? 'प्रकाशित गरेपछि तपाईंको पसल “मोबाइल प्रमाणित · स्व-घोषित” ब्याजसहित तुरुन्त लाइभ हुनेछ। पछि कागजात अपलोड गरी “प्रमाणित संस्था” ब्याज लिन सक्नुहुन्छ। विवरण सत्य भएको पुष्टि गर्नुहोस्।'
              : 'Your storefront will go live immediately with a Phone Verified · Self-Listed badge. You can upload documents later to earn the Verified Org badge. Please confirm your details are accurate.'
            : lang === 'ne'
            ? 'प्रकाशित गरेपछि तपाईंको पसल र रङ/खण्ड संरचना सबै ग्राहकहरूको लागि देखिनेछ।'
            : 'Publishing makes your updated storefront live to marketplace visitors.'
        }
        confirmLabel={lang === 'ne' ? 'तुरुन्त प्रकाशित गर्नुहोस्' : 'Publish Live'}
        cancelLabel={lang === 'ne' ? 'रद्द' : 'Cancel'}
        loading={savingStore}
        onConfirm={() => handleSaveStore(true)}
        onCancel={() => setConfirmPublishStore(false)}
      />

      <ConfirmDialog
        open={Boolean(deleteProdTarget)}
        variant="destructive"
        title={lang === 'ne' ? 'उत्पादन हटाउनुहोस् / आर्काइभ गर्नुहोस्?' : 'Delete or Archive Product?'}
        description={
          lang === 'ne'
            ? `"${deleteProdTarget?.name || ''}" हटाउने निश्चित हुनुहुन्छ? यदि पहिले नै अर्डर छ भने उत्पादन आर्काइभ हुनेछ।`
            : `Are you sure you want to remove "${deleteProdTarget?.name || ''}"? Products with existing orders will be safely archived.`
        }
        confirmLabel={lang === 'ne' ? 'पुष्टि गर्नुहोस्' : 'Confirm'}
        cancelLabel={lang === 'ne' ? 'रद्द' : 'Cancel'}
        loading={confirmBusy}
        onConfirm={async () => {
          if (!deleteProdTarget) return;
          setConfirmBusy(true);
          const r = await apiFetch<{ message?: string }>(`/api/coop-dashboard/products/${deleteProdTarget.id}`, {
            method: 'DELETE',
          });
          setConfirmBusy(false);
          if (!r.ok) {
            toast.error(r.error || 'उत्पादन हटाउन सकिएन।');
            return;
          }
          toast.success(r.data?.message || (lang === 'ne' ? 'उत्पादन हटाइयो।' : 'Product removed.'));
          setDeleteProdTarget(null);
          const ref = await apiFetch<{ products: Array<Record<string, unknown>> }>('/api/coop-dashboard/products');
          if (ref.ok) setProducts(ref.data.products);
        }}
        onCancel={() => setDeleteProdTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteCatTarget)}
        variant="destructive"
        title={lang === 'ne' ? 'पसल वर्ग हटाउनुहोस्?' : 'Delete Store Category?'}
        description={
          lang === 'ne'
            ? `"${deleteCatTarget?.name || ''}" वर्ग हटाउने हो?`
            : `Remove "${deleteCatTarget?.name || ''}" category?`
        }
        confirmLabel={lang === 'ne' ? 'हटाउनुहोस्' : 'Delete'}
        cancelLabel={lang === 'ne' ? 'रद्द' : 'Cancel'}
        loading={confirmBusy}
        onConfirm={async () => {
          if (!deleteCatTarget) return;
          setConfirmBusy(true);
          const r = await apiFetch(`/api/coop-dashboard/categories/${deleteCatTarget.id}`, { method: 'DELETE' });
          setConfirmBusy(false);
          if (!r.ok) {
            toast.error(r.error || 'वर्ग हटाउन सकिएन।');
            return;
          }
          setCoopCats((prev) => prev.filter((x) => x.id !== deleteCatTarget.id));
          setDeleteCatTarget(null);
          toast.success(lang === 'ne' ? 'वर्ग हटाइयो।' : 'Category deleted.');
        }}
        onCancel={() => setDeleteCatTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(deletePromoTarget)}
        variant="destructive"
        title={lang === 'ne' ? 'कूपन हटाउनुहोस्?' : 'Delete Coupon?'}
        description={
          lang === 'ne'
            ? `कूपन "${deletePromoTarget?.code || ''}" हटाउने निश्चित हुनुहुन्छ?`
            : `Delete coupon "${deletePromoTarget?.code || ''}"?`
        }
        confirmLabel={lang === 'ne' ? 'हटाउनुहोस्' : 'Delete'}
        cancelLabel={lang === 'ne' ? 'रद्द' : 'Cancel'}
        loading={confirmBusy}
        onConfirm={async () => {
          if (!deletePromoTarget) return;
          setConfirmBusy(true);
          const r = await apiFetch(`/api/coop-dashboard/promotions/${deletePromoTarget.id}`, { method: 'DELETE' });
          setConfirmBusy(false);
          if (!r.ok) {
            toast.error(r.error || 'कूपन हटाउन सकिएन।');
            return;
          }
          setPromotions((prev) => prev.filter((x) => x.id !== deletePromoTarget.id));
          setDeletePromoTarget(null);
          toast.success(lang === 'ne' ? 'कूपन हटाइयो।' : 'Coupon deleted.');
        }}
        onCancel={() => setDeletePromoTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteStaffTarget)}
        variant="destructive"
        title={lang === 'ne' ? 'कर्मचारी हटाउनुहोस्?' : 'Remove Cooperative Staff?'}
        description={
          lang === 'ne'
            ? `"${deleteStaffTarget?.name || ''}" को पहुँच हटाउने निश्चित हुनुहुन्छ?`
            : `Remove access for "${deleteStaffTarget?.name || ''}"?`
        }
        confirmLabel={lang === 'ne' ? 'हटाउनुहोस्' : 'Remove'}
        cancelLabel={lang === 'ne' ? 'रद्द' : 'Cancel'}
        loading={confirmBusy}
        onConfirm={async () => {
          if (!deleteStaffTarget) return;
          setConfirmBusy(true);
          const r = await apiFetch(`/api/coop-dashboard/staff/${deleteStaffTarget.id}`, { method: 'DELETE' });
          setConfirmBusy(false);
          if (!r.ok) {
            toast.error(r.error || 'कर्मचारी हटाउन सकिएन।');
            return;
          }
          setStaffList((prev) => prev.filter((x) => x.id !== deleteStaffTarget.id));
          setDeleteStaffTarget(null);
          toast.success(lang === 'ne' ? 'कर्मचारी हटाइयो।' : 'Staff removed.');
        }}
        onCancel={() => setDeleteStaffTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(pendingOrderCancel)}
        variant="destructive"
        title={lang === 'ne' ? 'अर्डर रद्द / फिर्ता पुष्टि गर्नुहोस्' : 'Confirm Order Cancellation / Return'}
        description={
          lang === 'ne'
            ? `के तपाईं अर्डर स्थिति "${pendingOrderCancel?.status || ''}" मा परिवर्तन गर्न निश्चित हुनुहुन्छ?`
            : `Are you sure you want to change order status to "${pendingOrderCancel?.status || ''}"?`
        }
        confirmLabel={lang === 'ne' ? 'पुष्टि गर्नुहोस्' : 'Confirm Status'}
        cancelLabel={lang === 'ne' ? 'रद्द' : 'Cancel'}
        loading={confirmBusy}
        onConfirm={async () => {
          if (!pendingOrderCancel) return;
          setConfirmBusy(true);
          const r = await apiFetch(`/api/coop-dashboard/orders/${pendingOrderCancel.orderId}/status`, {
            method: 'PATCH',
            body: JSON.stringify({ status: pendingOrderCancel.status }),
          });
          setConfirmBusy(false);
          if (!r.ok) {
            toast.error(r.error || 'स्थिति परिवर्तन असफल');
            return;
          }
          setPendingOrderCancel(null);
          toast.success(lang === 'ne' ? 'अर्डर स्थिति अद्यावधिक भयो' : 'Order updated');
          loadOrders(orderStatusFilter);
        }}
        onCancel={() => setPendingOrderCancel(null)}
      />

      <CoopCopilotDrawer
        lang={lang}
        cooperativeSlug={String(coop?.slug || storeSlug || '')}
        onApplied={handleCopilotApplied}
      />

      <ShopShareQrModal
        open={shareQrOpen && Boolean(coop?.slug || storeSlug)}
        onClose={() => setShareQrOpen(false)}
        lang={lang}
        slug={String(coop?.slug || storeSlug || '')}
        storeNameNe={String(coopStore?.store_name_ne || coop?.name_ne || '')}
        storeNameEn={String(coopStore?.store_name_en || coop?.name_en || '')}
        taglineNe={String(coopStore?.tagline_ne || '')}
        taglineEn={String(coopStore?.tagline_en || '')}
        district={String(coop?.district || '')}
        contactPhone={String(coop?.whatsapp_number || coop?.contact_phone || '')}
        logoUrl={String(coopStore?.logo_url || coop?.logo_url || '')}
        primaryColor={String(coopStore?.primary_color || '#0F6B46')}
        isSubscriptionActive={(() => {
          const activeSub = billing.subscription || sub;
          if (!activeSub) return false;
          const endsMs = new Date(String(activeSub.ends_at || '')).getTime();
          return ['trial', 'active'].includes(String(activeSub.status || '')) && Number.isFinite(endsMs) && endsMs > Date.now();
        })()}
      />

      <QuickAddMemberModal
        open={quickMemberModalTarget !== null}
        lang={lang}
        defaultDistrict={String(coop?.district || '')}
        onClose={() => setQuickMemberModalTarget(null)}
        onSaved={(created) => {
          setMembers((prev) => [created, ...prev.filter((m) => m.id !== created.id)]);
          if (quickMemberModalTarget === 'create') {
            setNewProd((prev) => ({
              ...prev,
              producerType: 'member',
              producerMemberId: created.id,
              producerName: created.name_ne || created.name_en,
            }));
          } else if (quickMemberModalTarget === 'edit') {
            setEditingProd((prev) =>
              prev
                ? {
                    ...prev,
                    producerType: 'member',
                    producerMemberId: created.id,
                    producerName: created.name_ne || created.name_en,
                  }
                : prev
            );
          }
        }}
      />

      <AmpisCommodityPickerModal
        open={ampisPickerOpen}
        lang={lang}
        onClose={() => setAmpisPickerOpen(false)}
        onSelect={(item: AmpisCommodity) => {
          setNewProd((prev) => ({
            ...prev,
            nameNe: item.name_ne,
            sku: `AMP-${item.code}`,
            unitLabelNe: item.unit_ne,
            unitLabelEn: item.unit_en,
          }));
          toast.success(
            lang === 'ne'
              ? `"${item.name_ne}" (कोड: AMP-${item.code}) स्वतः भरियो। मूल्य र फोटो हालेर सुरक्षित गर्नुहोस्।`
              : `Filled "${item.name_ne}" (Code: AMP-${item.code}). Add price and save.`
          );
        }}
      />
    </div>
  );
}
