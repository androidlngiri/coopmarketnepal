import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  Link2,
  MessageCircle,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { apiFetch, safeExternalUrl } from '../../lib/utils';
import { formatNPR, toNepaliDigits } from '../../lib/bs-date';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { SafeImage } from '../SafeImage';
import { toast } from 'sonner';

interface InviteInfo {
  enabled: boolean;
  isCustom?: boolean;
  requireJoinApproval: boolean;
  requireOtpVerification?: boolean;
  code: string;
  invitePath: string;
  suggestedSlug?: string;
}

interface MemberSubmission {
  id: string;
  slug: string;
  name_ne: string;
  name_en: string;
  price_npr: number;
  discount_price_npr: number | null;
  unit_label_ne: string;
  unit_label_en: string;
  stock_quantity: number;
  product_status: string;
  submission_status: 'pending_approval' | 'approved' | 'rejected';
  rejection_reason: string | null;
  submitted_at: string;
  member_id: string | null;
  member_name_ne: string;
  member_name_en: string;
  image_url: string | null;
  category_name_ne: string | null;
}

interface MemberSelfUploadAdminPanelProps {
  lang: 'ne' | 'en';
  onChanged?: () => Promise<void>;
}

export function MemberSelfUploadAdminPanel({ lang, onChanged }: MemberSelfUploadAdminPanelProps) {
  const [invite, setInvite] = useState<InviteInfo | null>(null);
  const [submissions, setSubmissions] = useState<MemberSubmission[]>([]);
  const [loadingInvite, setLoadingInvite] = useState(true);
  const [rotating, setRotating] = useState(false);
  const [customSlugInput, setCustomSlugInput] = useState('');
  const [savingCustom, setSavingCustom] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const loadData = useCallback(async () => {
    setLoadingInvite(true);
    const [invRes, subRes] = await Promise.all([
      apiFetch<InviteInfo>('/api/coop-dashboard/members/invite'),
      apiFetch<{ submissions: MemberSubmission[] }>('/api/coop-dashboard/member-submissions'),
    ]);
    if (invRes.ok) {
      setInvite(invRes.data);
      setCustomSlugInput(invRes.data.isCustom ? invRes.data.code : invRes.data.suggestedSlug || '');
    }
    if (subRes.ok) setSubmissions(subRes.data.submissions || []);
    setLoadingInvite(false);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const inviteUrl = invite ? `${window.location.origin}${invite.invitePath}` : '';

  const handleCopy = async () => {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      toast.success(lang === 'ne' ? 'सदस्य आमन्त्रण लिङ्क कपी भयो।' : 'Invite link copied.');
    } catch {
      toast.error(lang === 'ne' ? 'कपी गर्न सकिएन।' : 'Could not copy link.');
    }
  };

  const handleRotate = async () => {
    setRotating(true);
    const res = await apiFetch<InviteInfo>('/api/coop-dashboard/members/invite/rotate', { method: 'POST' });
    setRotating(false);
    if (!res.ok) {
      toast.error(res.error || (lang === 'ne' ? 'नयाँ लिङ्क बनाउन सकिएन।' : 'Could not regenerate link.'));
      return;
    }
    setInvite(res.data);
    setCustomSlugInput(res.data.suggestedSlug || '');
    toast.success(
      lang === 'ne'
        ? 'नयाँ गोप्य लिङ्क बन्यो (पुरानो लिङ्क निष्क्रिय भयो)।'
        : 'New secret invite link generated (previous link revoked).'
    );
  };

  const handleSaveCustomSlug = async () => {
    const raw = customSlugInput.trim();
    if (!raw) return;
    setSavingCustom(true);
    const res = await apiFetch<InviteInfo>('/api/coop-dashboard/members/invite/custom', {
      method: 'POST',
      body: JSON.stringify({ slug: raw }),
    });
    setSavingCustom(false);
    if (!res.ok) {
      toast.error(res.error || (lang === 'ne' ? 'कस्टम लिङ्क सेभ गर्न सकिएन।' : 'Could not save custom link.'));
      return;
    }
    setInvite(res.data);
    setCustomSlugInput(res.data.code);
    toast.success(
      lang === 'ne'
        ? 'सजिलो नामको लिङ्क सुरक्षित भयो! (सुरक्षाका लागि सदस्य स्वीकृति अनिवार्य राखिएको छ।)'
        : 'Custom invite link saved! (Admin approval stays required for safety.)'
    );
  };

  const handleToggle = async (patch: {
    enabled?: boolean;
    requireJoinApproval?: boolean;
    requireOtpVerification?: boolean;
  }) => {
    const res = await apiFetch<InviteInfo>('/api/coop-dashboard/members/invite', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    if (!res.ok) {
      toast.error(res.error || 'सेटिङ अपडेट गर्न सकिएन।');
      return;
    }
    setInvite(res.data);
    toast.success(lang === 'ne' ? 'सेटिङ सुरक्षित भयो।' : 'Settings updated.');
  };

  const handleApproveSubmission = async (id: string) => {
    setBusyId(id);
    const res = await apiFetch<{ ok: boolean }>(`/api/coop-dashboard/member-submissions/${id}/approve`, {
      method: 'POST',
    });
    setBusyId(null);
    if (!res.ok) {
      toast.error(res.error || (lang === 'ne' ? 'स्वीकृत गर्न सकिएन।' : 'Could not approve product.'));
      return;
    }
    toast.success(
      lang === 'ne'
        ? 'उत्पादन स्वीकृत भई सहकारीको पसलमा प्रकाशित भयो!'
        : 'Product approved and published live to your store!'
    );
    await loadData();
    if (onChanged) await onChanged();
  };

  const handleRejectSubmission = async (id: string) => {
    setBusyId(id);
    const res = await apiFetch<{ ok: boolean }>(`/api/coop-dashboard/member-submissions/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason: rejectReason.trim() }),
    });
    setBusyId(null);
    if (!res.ok) {
      toast.error(res.error || (lang === 'ne' ? 'फर्काउन सकिएन।' : 'Could not send back for edits.'));
      return;
    }
    setRejectingId(null);
    setRejectReason('');
    toast.success(lang === 'ne' ? 'सुधारको अनुरोध सदस्यलाई पठाइयो।' : 'Sent back to member with feedback.');
    await loadData();
    if (onChanged) await onChanged();
  };

  const pendingSubmissions = submissions.filter((s) => s.submission_status === 'pending_approval');
  const waShareHref = inviteUrl
    ? safeExternalUrl(
        `https://wa.me/?text=${encodeURIComponent(
          `हाम्रो सहकारीमा सदस्यका रूपमा जोडिएर आफ्ना उत्पादनहरू सिधै अपलोड गर्न यो लिङ्क खोल्नुहोस्:\n${inviteUrl}`
        )}`
      )
    : null;

  return (
    <div className="space-y-4">
      {/* Member Self-Upload Invite Link */}
      <div className="bg-white border border-[#C6DCCE] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 max-w-2xl">
            <h3 className="font-display text-base font-bold text-[#0C2E22] flex items-center gap-2">
              <Link2 className="w-4 h-4 text-[#0F6B46]" />
              {lang === 'ne'
                ? 'सदस्य स्व-अपलोड आमन्त्रण लिङ्क (Member Invite Link)'
                : 'Member Self-Upload Invite Link'}
            </h3>
            <p className="text-xs text-[#1F2937] leading-relaxed">
              {lang === 'ne'
                ? 'यो लिङ्क आफ्ना सदस्यहरूलाई पठाउनुहोस्। सदस्यले मोबाइलबाटै आफ्नो उत्पादनको फोटो, मूल्य र स्टक अपलोड गर्नेछन् — तपाईंले केवल १ क्लिकमा स्वीकृत (Approve & Publish) गरिदिनुभए पुग्छ।'
                : 'Share this link with your members. They upload their own product photos, price, and stock — you just approve & publish with one click.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA]">
              <input
                type="checkbox"
                checked={invite?.enabled ?? true}
                disabled={loadingInvite || !invite}
                onChange={(e) => handleToggle({ enabled: e.target.checked })}
                className="accent-[#0F6B46]"
              />
              <span>{lang === 'ne' ? 'लिङ्क सक्रिय' : 'Link Active'}</span>
            </label>
            <label
              className="inline-flex items-center gap-1.5 cursor-pointer select-none px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA]"
              title={
                invite?.isCustom
                  ? lang === 'ne'
                    ? 'कस्टम नाम भएको लिङ्कमा एडमिन स्वीकृति अनिवार्य रहन्छ।'
                    : 'Admin approval is required when using a custom link.'
                  : undefined
              }
            >
              <input
                type="checkbox"
                checked={invite?.requireJoinApproval ?? true}
                disabled={loadingInvite || !invite || Boolean(invite?.isCustom)}
                onChange={(e) => handleToggle({ requireJoinApproval: e.target.checked })}
                className="accent-[#0F6B46]"
              />
              <span>{lang === 'ne' ? 'सदस्य स्वीकृति आवश्यक' : 'Approve Members First'}</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA]">
              <input
                type="checkbox"
                checked={invite?.requireOtpVerification ?? true}
                disabled={loadingInvite || !invite}
                onChange={(e) => handleToggle({ requireOtpVerification: e.target.checked })}
                className="accent-[#0F6B46]"
              />
              <span>{lang === 'ne' ? 'OTP जाँच अनिवार्य' : 'Require Mobile OTP'}</span>
            </label>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <Input
            readOnly
            value={loadingInvite ? (lang === 'ne' ? 'लोड हुँदैछ...' : 'Loading...') : inviteUrl}
            className="text-xs font-mono bg-[#FAFAFA]"
            onFocus={(e) => e.currentTarget.select()}
          />
          <div className="flex flex-wrap gap-2 shrink-0">
            <Button type="button" size="sm" onClick={handleCopy} disabled={!inviteUrl}>
              <Copy className="w-3.5 h-3.5 mr-1.5" />
              {lang === 'ne' ? 'कपी गर्नुहोस्' : 'Copy'}
            </Button>
            {waShareHref && (
              <a
                href={waShareHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#0F6B46]/40 bg-[#EAF4EE] text-[#0F6B46] text-xs font-semibold hover:bg-[#DCECE2]"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>WhatsApp</span>
              </a>
            )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={rotating}
              onClick={handleRotate}
              title={lang === 'ne' ? 'पुरानो लिङ्क रद्द गरी नयाँ गोप्य कोड बनाउनुहोस्' : 'Revoke old link and create a secret random link'}
            >
              <RefreshCw className={`w-3.5 h-3.5 mr-1 ${rotating ? 'animate-spin' : ''}`} />
              {lang === 'ne' ? 'नयाँ गोप्य लिङ्क' : 'Rotate'}
            </Button>
          </div>
        </div>

        <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3 space-y-2">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <div className="flex items-center flex-1 min-w-0 rounded-lg border border-[#E5E7EB] bg-white overflow-hidden">
              <span className="px-2.5 py-2 text-xs text-[#6B7280] bg-[#F3F4F6] border-r border-[#E5E7EB] whitespace-nowrap shrink-0">
                /member-join/
              </span>
              <input
                type="text"
                value={customSlugInput}
                onChange={(e) => setCustomSlugInput(e.target.value.toLowerCase().replace(/[^a-z0-9-\s_]/g, ''))}
                placeholder={lang === 'ne' ? 'hamro-samuha (जस्तै: ilam-tea-coop)' : 'your-group-name'}
                className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono text-[#18181B] focus:outline-none"
                maxLength={40}
              />
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={savingCustom || !customSlugInput.trim() || loadingInvite}
              onClick={handleSaveCustomSlug}
              className="shrink-0"
            >
              {savingCustom
                ? lang === 'ne'
                  ? 'सेभ हुँदैछ...'
                  : 'Saving...'
                : lang === 'ne'
                ? 'सजिलो नाम राख्नुहोस्'
                : 'Save Custom Link'}
            </Button>
          </div>
          <p className="text-[11px] text-[#4B5563]">
            {lang === 'ne'
              ? 'संस्था वा समूहको छोटो अङ्ग्रेजी नाम (a-z, 0-9, -) राख्नुहोस्। सजिलो नाम प्रयोग गर्दा नचिनेका व्यक्ति सिधै सदस्य बन्न नसकून् भनी एडमिन स्वीकृति अनिवार्य रहन्छ।'
              : 'Use a short name (a-z, 0-9, -). Admin approval stays enabled on custom links so strangers cannot auto-join.'}
          </p>
        </div>
      </div>

      {/* Pending Member Product Submissions Queue */}
      <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-base font-bold text-[#18181B] flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#C27D0E]" />
            <span>
              {lang === 'ne'
                ? `सदस्यका उत्पादन स्वीकृति (${toNepaliDigits(pendingSubmissions.length)})`
                : `Member Product Approvals (${pendingSubmissions.length})`}
            </span>
          </h3>
          <Button type="button" size="sm" variant="ghost" onClick={loadData}>
            <RefreshCw className="w-3.5 h-3.5 mr-1" />
            {lang === 'ne' ? 'ताजा गर्नुहोस्' : 'Refresh'}
          </Button>
        </div>

        {pendingSubmissions.length === 0 ? (
          <p className="text-xs text-[#4B5563] py-4 text-center bg-[#FAFAFA] border border-dashed border-[#E5E7EB] rounded-lg">
            {lang === 'ne'
              ? 'अहिले स्वीकृति प्रतीक्षामा कुनै सदस्य उत्पादन छैन। सदस्यले अपलोड गरेपछि यहाँ १-क्लिक स्वीकृतिको लागि देखिनेछ।'
              : 'No member submissions waiting for approval right now.'}
          </p>
        ) : (
          <div className="space-y-3">
            {pendingSubmissions.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB]/60 p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-16 h-16 rounded-lg overflow-hidden border border-[#E5E7EB] bg-white shrink-0">
                    <SafeImage
                      src={item.image_url}
                      alt={lang === 'ne' ? item.name_ne : item.name_en}
                      variant="product"
                      compact
                      lang={lang}
                      className="w-full h-full"
                    />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <p className="font-semibold text-sm text-[#18181B] truncate">
                      {lang === 'ne' ? item.name_ne : item.name_en}
                    </p>
                    <p className="text-xs text-[#1F2937]">
                      <span className="font-semibold text-[#0F6B46]">
                        {formatNPR(item.discount_price_npr || item.price_npr, lang)}
                      </span>{' '}
                      / {lang === 'ne' ? item.unit_label_ne : item.unit_label_en} ·{' '}
                      {lang === 'ne'
                        ? `स्टक: ${toNepaliDigits(item.stock_quantity)}`
                        : `Stock: ${item.stock_quantity}`}
                    </p>
                    <p className="text-xs text-[#4B5563]">
                      {lang === 'ne' ? 'अपलोडकर्ता सदस्य: ' : 'Submitted by: '}
                      <span className="font-medium text-[#18181B]">
                        {lang === 'ne' ? item.member_name_ne : item.member_name_en}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="flex flex-col gap-2 md:items-end shrink-0">
                  {rejectingId === item.id ? (
                    <div className="flex flex-col sm:flex-row gap-2 w-full md:w-auto">
                      <Input
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        placeholder={lang === 'ne' ? 'सुधारको कारण लेख्नुहोस्...' : 'Reason for revision...'}
                        className="h-8 text-xs bg-white min-w-[200px]"
                      />
                      <div className="flex gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 text-xs border-[#DC2626] text-[#DC2626]"
                          disabled={busyId === item.id}
                          onClick={() => handleRejectSubmission(item.id)}
                        >
                          {lang === 'ne' ? 'पठाउनुहोस्' : 'Send'}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-8 text-xs"
                          onClick={() => {
                            setRejectingId(null);
                            setRejectReason('');
                          }}
                        >
                          {lang === 'ne' ? 'रद्द' : 'Cancel'}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        disabled={busyId === item.id}
                        onClick={() => handleApproveSubmission(item.id)}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
                        {busyId === item.id
                          ? lang === 'ne'
                            ? 'प्रकाशन हुँदैछ...'
                            : 'Publishing...'
                          : lang === 'ne'
                          ? 'स्वीकृत र प्रकाशित'
                          : 'Approve & Publish'}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="border-[#E5E7EB] text-[#991B1B] bg-white"
                        disabled={busyId === item.id}
                        onClick={() => {
                          setRejectingId(item.id);
                          setRejectReason('');
                        }}
                      >
                        <XCircle className="w-3.5 h-3.5 mr-1.5" />
                        {lang === 'ne' ? 'सुधार माग्नुहोस्' : 'Request Edits'}
                      </Button>
                      <a
                        href={`/product/${encodeURIComponent(item.slug)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center px-2 text-xs text-[#4B5563] hover:text-[#0F6B46]"
                        title={lang === 'ne' ? 'विवरण' : 'Preview'}
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
