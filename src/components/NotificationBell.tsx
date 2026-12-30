import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  CreditCard,
  Handshake,
  Info,
  MessageSquare,
  ShieldAlert,
  ShoppingCart,
  Sparkles,
  Store,
  UserPlus,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../lib/utils';
import { formatDateBS, toNepaliDigits } from '../lib/bs-date';

interface SmartAlertItem {
  id: string;
  severity: 'urgent' | 'warning' | 'info';
  title_ne: string;
  title_en: string;
  body_ne: string;
  body_en: string;
  action_url: string;
}

interface NotificationRow {
  id: string;
  type: string;
  title_ne: string;
  title_en: string;
  body_ne: string;
  body_en: string;
  action_url?: string | null;
  is_read: boolean;
  created_at: string;
}

interface NotificationsPayload {
  notifications: NotificationRow[];
  smartAlerts: SmartAlertItem[];
  unreadCount: number;
  unreadNotificationsCount: number;
}

type GroupKey =
  | 'security'
  | 'cooperatives'
  | 'orders'
  | 'b2b'
  | 'members'
  | 'payments'
  | 'support'
  | 'users'
  | 'other';

interface GroupMeta {
  key: GroupKey;
  labelNe: string;
  labelEn: string;
  icon: typeof Bell;
  tone: string;
  order: number;
}

const GROUP_META: Record<GroupKey, GroupMeta> = {
  security: {
    key: 'security',
    labelNe: 'सुरक्षा अलर्ट',
    labelEn: 'Security Alerts',
    icon: ShieldAlert,
    tone: 'text-[#DC2626] bg-red-50 border-red-200',
    order: 1,
  },
  orders: {
    key: 'orders',
    labelNe: 'अर्डर र विवाद',
    labelEn: 'Orders & Disputes',
    icon: ShoppingCart,
    tone: 'text-[#0F6B46] bg-[#0F6B46]/10 border-[#0F6B46]/20',
    order: 2,
  },
  cooperatives: {
    key: 'cooperatives',
    labelNe: 'सहकारी र पसल',
    labelEn: 'Cooperatives & Stores',
    icon: Store,
    tone: 'text-[#0F6B46] bg-[#0F6B46]/10 border-[#0F6B46]/20',
    order: 3,
  },
  payments: {
    key: 'payments',
    labelNe: 'भुक्तानी र सदस्यता',
    labelEn: 'Payments & Plans',
    icon: CreditCard,
    tone: 'text-amber-800 bg-amber-50 border-amber-200',
    order: 4,
  },
  b2b: {
    key: 'b2b',
    labelNe: 'थोक र B2B संवाद',
    labelEn: 'B2B & Wholesale',
    icon: Handshake,
    tone: 'text-[#1D4E89] bg-[#EBF2FA] border-[#C6DAEE]',
    order: 5,
  },
  members: {
    key: 'members',
    labelNe: 'सदस्य र उत्पादन',
    labelEn: 'Members & Submissions',
    icon: Users,
    tone: 'text-[#1D4E89] bg-[#EBF2FA] border-[#C6DAEE]',
    order: 6,
  },
  support: {
    key: 'support',
    labelNe: 'सहायता टिकट',
    labelEn: 'Support Tickets',
    icon: MessageSquare,
    tone: 'text-amber-800 bg-amber-50 border-amber-200',
    order: 7,
  },
  users: {
    key: 'users',
    labelNe: 'नयाँ प्रयोगकर्ता',
    labelEn: 'New Users',
    icon: UserPlus,
    tone: 'text-[#374151] bg-[#F3F4F6] border-[#E5E7EB]',
    order: 8,
  },
  other: {
    key: 'other',
    labelNe: 'अन्य सूचनाहरू',
    labelEn: 'General Updates',
    icon: Bell,
    tone: 'text-[#374151] bg-[#F3F4F6] border-[#E5E7EB]',
    order: 9,
  },
};

function getGroupKey(type: string): GroupKey {
  const t = String(type || '').toLowerCase();
  if (t.startsWith('security_')) return 'security';
  if (t.startsWith('order_')) return 'orders';
  if (t.startsWith('coop_') || t.startsWith('cooperative_')) return 'cooperatives';
  if (t.startsWith('subscription_') || t.startsWith('payment_')) return 'payments';
  if (t.startsWith('b2b_')) return 'b2b';
  if (t.startsWith('member_')) return 'members';
  if (t.startsWith('support_')) return 'support';
  if (t.startsWith('new_buyer_') || t.startsWith('user_')) return 'users';
  return 'other';
}

interface NotificationGroup {
  meta: GroupMeta;
  items: NotificationRow[];
  unreadCount: number;
  latest: NotificationRow;
}

export function NotificationBell({ compact = false }: { compact?: boolean }) {
  const { lang, user, navigate } = useApp();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<Partial<Record<GroupKey, boolean>>>({});
  const [data, setData] = useState<NotificationsPayload>({
    notifications: [],
    smartAlerts: [],
    unreadCount: 0,
    unreadNotificationsCount: 0,
  });
  const containerRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [panelPos, setPanelPos] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
  } | null>(null);

  const updatePanelPosition = useCallback(() => {
    const btn = buttonRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const margin = 12;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.max(260, Math.min(400, vw - margin * 2));
    const rightAlignedLeft = rect.right - width;
    const idealLeft = rightAlignedLeft >= margin ? rightAlignedLeft : rect.left;
    const left = Math.max(margin, Math.min(idealLeft, vw - width - margin));
    const top = Math.max(margin, Math.min(rect.bottom + 8, vh - 180));
    const maxHeight = Math.max(200, Math.min(Math.round(vh * 0.78), vh - top - margin));
    setPanelPos({ top, left, width, maxHeight });
  }, []);

  const loadNotifications = useCallback(async () => {
    if (!user) return;
    const res = await apiFetch<NotificationsPayload>('/api/notifications');
    if (res.ok && res.data) {
      setData(res.data);
    }
  }, [user]);

  useEffect(() => {
    if (!user) {
      setData({ notifications: [], smartAlerts: [], unreadCount: 0, unreadNotificationsCount: 0 });
      setExpandedGroups({});
      setOpen(false);
      return;
    }
    void loadNotifications();
    const timer = window.setInterval(() => {
      void loadNotifications();
    }, 30_000);
    const onFocus = () => void loadNotifications();
    const onRefresh = () => void loadNotifications();
    window.addEventListener('focus', onFocus);
    window.addEventListener('sahakari:refresh-notifications', onRefresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('sahakari:refresh-notifications', onRefresh);
    };
  }, [user, loadNotifications]);

  useLayoutEffect(() => {
    if (!open) {
      setPanelPos(null);
      return;
    }
    updatePanelPosition();
  }, [open, updatePanelPosition]);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        (!panelRef.current || !panelRef.current.contains(target))
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onReposition = () => updatePanelPosition();
    document.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onReposition);
    window.addEventListener('scroll', onReposition, true);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onReposition);
      window.removeEventListener('scroll', onReposition, true);
    };
  }, [open, updatePanelPosition]);

  const groupedNotifications = useMemo<NotificationGroup[]>(() => {
    const map = new Map<GroupKey, NotificationRow[]>();
    for (const n of data.notifications) {
      const key = getGroupKey(n.type);
      const list = map.get(key);
      if (list) list.push(n);
      else map.set(key, [n]);
    }
    return Array.from(map.entries())
      .map(([key, items]) => {
        const sorted = [...items].sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
        return {
          meta: GROUP_META[key],
          items: sorted,
          unreadCount: sorted.filter((x) => !x.is_read).length,
          latest: sorted[0],
        };
      })
      .sort((a, b) => {
        if ((a.unreadCount > 0) !== (b.unreadCount > 0)) return a.unreadCount > 0 ? -1 : 1;
        if (a.meta.order !== b.meta.order) return a.meta.order - b.meta.order;
        return a.latest.created_at < b.latest.created_at ? 1 : -1;
      });
  }, [data.notifications]);

  if (!user) return null;

  const totalCount = data.unreadCount;
  const hasUrgent =
    data.smartAlerts.some((a) => a.severity === 'urgent') ||
    groupedNotifications.some((g) => g.meta.key === 'security' && g.unreadCount > 0);

  const handleToggle = async () => {
    const next = !open;
    setOpen(next);
    if (next) {
      setLoading(true);
      await loadNotifications();
      setLoading(false);
    }
  };

  const toggleGroup = (key: GroupKey) => {
    setExpandedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleMarkAllRead = async () => {
    const res = await apiFetch('/api/notifications/read-all', { method: 'POST' });
    if (res.ok) {
      setData((prev) => ({
        ...prev,
        notifications: prev.notifications.map((n) => ({ ...n, is_read: true })),
        unreadNotificationsCount: 0,
        unreadCount: prev.smartAlerts.length,
      }));
    }
  };

  const handleMarkGroupRead = async (group: NotificationGroup) => {
    const unreadIds = group.items.filter((i) => !i.is_read).map((i) => i.id);
    if (unreadIds.length === 0) return;
    const res = await apiFetch('/api/notifications/read-batch', {
      method: 'POST',
      body: JSON.stringify({ ids: unreadIds }),
    });
    if (res.ok) {
      const idSet = new Set(unreadIds);
      setData((prev) => {
        const nextList = prev.notifications.map((x) => (idSet.has(x.id) ? { ...x, is_read: true } : x));
        const nextUnreadNotifs = nextList.filter((x) => !x.is_read).length;
        return {
          ...prev,
          notifications: nextList,
          unreadNotificationsCount: nextUnreadNotifs,
          unreadCount: nextUnreadNotifs + prev.smartAlerts.length,
        };
      });
    }
  };

  const handleClickAlert = (url: string) => {
    setOpen(false);
    if (url) navigate(url);
  };

  const handleClickNotification = async (n: NotificationRow) => {
    if (!n.is_read) {
      void apiFetch(`/api/notifications/${n.id}/read`, { method: 'POST' });
      setData((prev) => {
        const nextList = prev.notifications.map((x) => (x.id === n.id ? { ...x, is_read: true } : x));
        const nextUnreadNotifs = nextList.filter((x) => !x.is_read).length;
        return {
          ...prev,
          notifications: nextList,
          unreadNotificationsCount: nextUnreadNotifs,
          unreadCount: nextUnreadNotifs + prev.smartAlerts.length,
        };
      });
    }
    setOpen(false);
    if (n.action_url) navigate(n.action_url);
  };

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        ref={buttonRef}
        type="button"
        onClick={handleToggle}
        aria-label={lang === 'ne' ? 'सूचना तथा स्मार्ट अलर्ट' : 'Notifications & Early Alerts'}
        title={lang === 'ne' ? 'सूचना तथा स्मार्ट अलर्ट' : 'Notifications & Early Alerts'}
        className={`relative inline-flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${
          compact ? 'h-8 w-8' : 'h-9 w-9'
        } ${
          open
            ? 'border-[#0F6B46] bg-[#F3F4F6] text-[#18181B]'
            : 'border-[#E5E7EB] bg-white text-[#18181B] hover:bg-[#F3F4F6]'
        }`}
      >
        <Bell className={`${compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} ${hasUrgent ? 'text-[#DC2626]' : ''}`} />
        {totalCount > 0 && (
          <span
            className={`absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full text-xs font-bold text-white flex items-center justify-center tabular-nums leading-none ${
              hasUrgent ? 'bg-[#DC2626]' : 'bg-[#0F6B46]'
            }`}
          >
            {totalCount > 99
              ? lang === 'ne'
                ? '९९+'
                : '99+'
              : lang === 'ne'
              ? toNepaliDigits(totalCount)
              : totalCount}
          </span>
        )}
      </button>

      {open &&
        panelPos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={panelRef}
            style={{
              top: panelPos.top,
              left: panelPos.left,
              width: panelPos.width,
              maxHeight: panelPos.maxHeight,
            }}
            className="fixed z-[100] flex flex-col bg-white border border-[#E5E7EB] rounded-xl shadow-lg overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-[#E5E7EB] bg-[#FAFAFA] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Sparkles className="w-4 h-4 text-[#0F6B46] shrink-0" />
                <span className="text-xs font-bold text-[#18181B] truncate">
                  {lang === 'ne' ? 'समूहीकृत अलर्ट र सूचनाहरू' : 'Grouped Alerts & Notifications'}
                </span>
              </div>
              {data.unreadNotificationsCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#0F6B46] hover:underline cursor-pointer shrink-0"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>{lang === 'ne' ? 'सबै पढिएको' : 'Mark all read'}</span>
                </button>
              )}
            </div>

            <div className="overflow-y-auto divide-y divide-[#F3F4F6]">
              {loading && data.smartAlerts.length === 0 && data.notifications.length === 0 && (
                <div className="p-6 text-center text-xs text-[#4B5563]">
                  {lang === 'ne' ? 'सूचना लोड हुँदैछ...' : 'Loading notifications...'}
                </div>
              )}

              {/* Grouped Live Action Alerts */}
              {data.smartAlerts.length > 0 && (
                <div className="p-3 bg-[#FAFAFA]/70 space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#4B5563] px-1">
                    {lang === 'ne' ? 'तत्काल ध्यान दिनुपर्ने (समूह सारांश)' : 'Action Summary Alerts'}
                  </p>
                  {data.smartAlerts.map((alert) => {
                    const style =
                      alert.severity === 'urgent'
                        ? 'border-red-200 bg-red-50/70 text-red-950'
                        : alert.severity === 'warning'
                        ? 'border-amber-200 bg-amber-50/80 text-amber-950'
                        : 'border-[#C6DAEE] bg-[#EBF2FA] text-[#153A66]';
                    const IconComp =
                      alert.severity === 'urgent' || alert.severity === 'warning' ? AlertTriangle : Info;
                    const iconColor =
                      alert.severity === 'urgent'
                        ? 'text-[#DC2626]'
                        : alert.severity === 'warning'
                        ? 'text-amber-700'
                        : 'text-[#1D4E89]';
                    return (
                      <button
                        key={alert.id}
                        type="button"
                        onClick={() => handleClickAlert(alert.action_url)}
                        className={`w-full text-left p-2.5 rounded-lg border ${style} hover:opacity-90 transition-opacity flex items-start justify-between gap-2 cursor-pointer`}
                      >
                        <div className="flex items-start gap-2 min-w-0">
                          <IconComp className={`w-4 h-4 shrink-0 mt-0.5 ${iconColor}`} />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold leading-snug">
                              {lang === 'ne' ? alert.title_ne : alert.title_en}
                            </p>
                            <p className="text-xs opacity-80 leading-snug mt-0.5">
                              {lang === 'ne' ? alert.body_ne : alert.body_en}
                            </p>
                          </div>
                        </div>
                        <ChevronRight className="w-3.5 h-3.5 shrink-0 mt-0.5 opacity-60" />
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Grouped Event Notifications */}
              {groupedNotifications.length === 0 ? (
                data.smartAlerts.length === 0 &&
                !loading && (
                  <div className="p-8 text-center text-xs text-[#4B5563] space-y-1">
                    <Bell className="w-6 h-6 mx-auto opacity-30" />
                    <p>{lang === 'ne' ? 'अहिले नयाँ सूचना छैन। सब ठीक छ!' : 'All caught up! No new notifications.'}</p>
                  </div>
                )
              ) : (
                <div className="divide-y divide-[#F3F4F6]">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#4B5563] px-4 pt-3 pb-1.5">
                    {lang === 'ne' ? 'सूचना समूहहरू' : 'Notification Groups'}
                  </p>
                  {groupedNotifications.map((group) => {
                    const isExpanded = Boolean(expandedGroups[group.meta.key]);
                    const IconComp = group.meta.icon;
                    const countLabel = lang === 'ne' ? toNepaliDigits(group.items.length) : String(group.items.length);
                    const unreadLabel =
                      lang === 'ne' ? toNepaliDigits(group.unreadCount) : String(group.unreadCount);

                    return (
                      <div key={group.meta.key} className={group.unreadCount > 0 ? 'bg-[#0F6B46]/[0.03]' : ''}>
                        <div className="flex items-start gap-2 px-4 py-3 hover:bg-[#FAFAFA] transition-colors">
                          <button
                            type="button"
                            onClick={() => toggleGroup(group.meta.key)}
                            className="flex-1 min-w-0 flex items-start gap-2.5 text-left cursor-pointer"
                          >
                            <span
                              className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${group.meta.tone}`}
                            >
                              <IconComp className="w-3.5 h-3.5" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className="text-xs font-semibold text-[#18181B] truncate">
                                    {lang === 'ne' ? group.meta.labelNe : group.meta.labelEn}
                                  </span>
                                  <span className="text-[11px] font-medium text-[#4B5563] tabular-nums shrink-0">
                                    ({countLabel})
                                  </span>
                                  {group.unreadCount > 0 && (
                                    <span className="px-1.5 py-0.5 rounded-full bg-[#0F6B46] text-white text-[10px] font-bold leading-none tabular-nums shrink-0">
                                      {unreadLabel}
                                    </span>
                                  )}
                                </div>
                                <span className="text-[11px] text-[#4B5563] shrink-0">
                                  {formatDateBS(group.latest.created_at, lang)}
                                </span>
                              </div>
                              {!isExpanded && (
                                <p className="text-xs text-[#4B5563] truncate mt-0.5">
                                  {lang === 'ne' ? group.latest.title_ne : group.latest.title_en}
                                </p>
                              )}
                            </div>
                            {isExpanded ? (
                              <ChevronDown className="w-4 h-4 text-[#4B5563] shrink-0 mt-1" />
                            ) : (
                              <ChevronRight className="w-4 h-4 text-[#4B5563] shrink-0 mt-1" />
                            )}
                          </button>
                        </div>

                        {isExpanded && (
                          <div className="bg-[#FAFAFA]/80 border-t border-[#F3F4F6]">
                            {group.unreadCount > 1 && (
                              <div className="px-4 py-1.5 flex justify-end border-b border-[#F3F4F6]">
                                <button
                                  type="button"
                                  onClick={() => handleMarkGroupRead(group)}
                                  className="text-[11px] font-medium text-[#0F6B46] hover:underline cursor-pointer"
                                >
                                  {lang === 'ne' ? 'यो समूह पढिएको चिन्ह लगाउनुहोस्' : 'Mark group read'}
                                </button>
                              </div>
                            )}
                            <div className="divide-y divide-[#F3F4F6]">
                              {group.items.map((n) => (
                                <button
                                  key={n.id}
                                  type="button"
                                  onClick={() => handleClickNotification(n)}
                                  className={`w-full text-left pl-12 pr-4 py-2.5 hover:bg-white transition-colors flex items-start gap-2 cursor-pointer ${
                                    !n.is_read ? 'bg-[#0F6B46]/[0.04]' : ''
                                  }`}
                                >
                                  <span
                                    className={`w-1.5 h-1.5 rounded-full mt-1.5 shrink-0 ${
                                      !n.is_read ? 'bg-[#0F6B46]' : 'bg-transparent'
                                    }`}
                                  />
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center justify-between gap-2">
                                      <p
                                        className={`text-xs truncate ${
                                          !n.is_read ? 'font-semibold text-[#18181B]' : 'font-medium text-[#374151]'
                                        }`}
                                      >
                                        {lang === 'ne' ? n.title_ne : n.title_en}
                                      </p>
                                      <span className="text-[11px] text-[#6B7280] shrink-0">
                                        {formatDateBS(n.created_at, lang)}
                                      </span>
                                    </div>
                                    <p className="text-xs text-[#4B5563] leading-snug mt-0.5">
                                      {lang === 'ne' ? n.body_ne : n.body_en}
                                    </p>
                                  </div>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
