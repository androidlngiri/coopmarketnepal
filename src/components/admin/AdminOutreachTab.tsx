import { useEffect, useState } from 'react';
import {
  CheckSquare,
  Copy,
  Facebook,
  Loader2,
  Mail,
  MessageCircle,
  Phone,
  Search,
  Send,
  Sparkles,
  Square,
} from 'lucide-react';
import { PRIMARY_ORG_TYPES } from '../../../shared/organization-types';
import { useApp } from '../../context/AppContext';
import { apiFetch } from '../../lib/utils';
import { formatDateBS, NEPAL_PROVINCES, toNepaliDigits } from '../../lib/bs-date';
import { COOP_TYPES, labelFor, STATUS_LABELS } from '../../lib/i18n';
import { Input, Select, Textarea } from '../ui/input';
import { Button } from '../ui/button';
import { toast } from 'sonner';

interface OutreachOrg {
  id: string;
  slug: string;
  name_ne: string;
  name_en: string;
  cooperative_type: string;
  province: string;
  district: string;
  municipality: string;
  ward_number?: string;
  contact_phone?: string | null;
  contact_email?: string | null;
  whatsapp_number?: string | null;
  website_url?: string | null;
  facebook_url?: string | null;
  production_capacity?: string | null;
  products_summary?: string | null;
  authorized_rep_name?: string | null;
  authorized_rep_designation?: string | null;
  status: string;
  product_count?: number;
  product_names?: string[];
}

interface OutreachLogRow {
  id: string;
  cooperative_id: string;
  recipient_name: string;
  recipient_type?: string | null;
  recipient_phone?: string | null;
  recipient_whatsapp?: string | null;
  recipient_email?: string | null;
  channel: string;
  language: string;
  subject?: string | null;
  message_body: string;
  delivery_status: string;
  ai_generated?: boolean;
  sender_name?: string | null;
  created_at: string;
  sent_at?: string | null;
}

function safeUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const u = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}

function buildMessengerUrl(fbUrl?: string | null): string | null {
  const clean = safeUrl(fbUrl);
  if (!clean) return null;
  try {
    const u = new URL(clean);
    const seg = u.pathname.split('/').filter(Boolean)[0];
    if (!seg || seg === 'profile.php' || seg === 'pages' || seg === 'share') return clean;
    return `https://m.me/${encodeURIComponent(seg)}`;
  } catch {
    return clean;
  }
}

export function AdminOutreachTab() {
  const { lang } = useApp();
  const [orgs, setOrgs] = useState<OutreachOrg[]>([]);
  const [history, setHistory] = useState<OutreachLogRow[]>([]);
  const [loadingOrgs, setLoadingOrgs] = useState(true);
  const [loadingHistory, setLoadingHistory] = useState(true);

  // Filters
  const [typeFilter, setTypeFilter] = useState('');
  const [provinceFilter, setProvinceFilter] = useState('');
  const [districtFilter, setDistrictFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [searchQ, setSearchQ] = useState('');

  // Multi-select
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Composer
  const [draftLang, setDraftLang] = useState<'ne' | 'en'>('ne');
  const [purpose, setPurpose] = useState('marketplace_onboarding');
  const [topic, setTopic] = useState('');
  const [subject, setSubject] = useState('');
  const [emailBody, setEmailBody] = useState('');
  const [whatsappMessage, setWhatsappMessage] = useState('');
  const [aiGenerated, setAiGenerated] = useState(false);
  const [generatingAi, setGeneratingAi] = useState(false);
  const [loggingBatch, setLoggingBatch] = useState(false);

  const loadOrganizations = async () => {
    setLoadingOrgs(true);
    const params = new URLSearchParams();
    if (typeFilter) params.set('type', typeFilter);
    if (provinceFilter) params.set('province', provinceFilter);
    if (districtFilter) params.set('district', districtFilter);
    if (statusFilter) params.set('status', statusFilter);
    if (searchQ.trim()) params.set('q', searchQ.trim());

    const res = await apiFetch<{ organizations: OutreachOrg[] }>(`/api/admin/outreach/organizations?${params.toString()}`);
    setLoadingOrgs(false);
    if (res.ok) {
      setOrgs(res.data.organizations || []);
    } else {
      toast.error(res.error || 'Failed to load organizations');
    }
  };

  const loadHistory = async () => {
    setLoadingHistory(true);
    const res = await apiFetch<{ history: OutreachLogRow[] }>('/api/admin/outreach/history');
    setLoadingHistory(false);
    if (res.ok) {
      setHistory(res.data.history || []);
    }
  };

  useEffect(() => {
    loadOrganizations();
    loadHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    loadOrganizations();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typeFilter, provinceFilter, districtFilter, statusFilter]);

  const districts = provinceFilter ? NEPAL_PROVINCES[provinceFilter]?.districts || [] : [];

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === orgs.length && orgs.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(orgs.map((o) => o.id));
    }
  };

  const selectedOrgs = orgs.filter((o) => selectedIds.includes(o.id));

  const handleGenerateAiDraft = async () => {
    if (!topic.trim()) {
      toast.error(lang === 'ne' ? 'कृपया सन्देशको विषय वा निर्देशन लेख्नुहोस्।' : 'Please enter an outreach topic.');
      return;
    }
    setGeneratingAi(true);
    const recipientSummary =
      selectedOrgs.length === 1
        ? selectedOrgs[0].name_ne || selectedOrgs[0].name_en
        : selectedOrgs.length > 1
        ? `${selectedOrgs.length} चयन गरिएका संस्था तथा समूहहरू`
        : typeFilter
        ? labelFor(COOP_TYPES, typeFilter, draftLang)
        : 'पञ्जीकृत सहकारी, उत्पादक तथा किसान समूहहरू';

    const res = await apiFetch<{
      subject: string;
      emailBody: string;
      whatsappMessage: string;
      aiGenerated?: boolean;
    }>('/api/admin/outreach/ai-draft', {
      method: 'POST',
      body: JSON.stringify({
        topic: topic.trim(),
        purpose,
        recipientSummary,
        language: draftLang,
      }),
    });
    setGeneratingAi(false);
    if (!res.ok) {
      toast.error(res.error || 'ड्राफ्ट तयार गर्न सकिएन।');
      return;
    }
    setSubject(res.data.subject || '');
    setEmailBody(res.data.emailBody || '');
    setWhatsappMessage(res.data.whatsappMessage || '');
    setAiGenerated(Boolean(res.data.aiGenerated));
    toast.success(
      res.data.aiGenerated
        ? lang === 'ne'
          ? 'AI बाट इमेल र WhatsApp ड्राफ्ट तयार भयो!'
          : 'AI Email & WhatsApp draft ready!'
        : lang === 'ne'
        ? 'तयारी टेम्प्लेट ड्राफ्ट लोड भयो!'
        : 'Template draft ready!'
    );
  };

  const logOutreach = async (params: {
    organizationIds: string[];
    channel: 'email' | 'whatsapp' | 'messenger' | 'phone';
    deliveryStatus: 'prepared' | 'opened' | 'sent';
    messageBody: string;
    subject?: string;
  }) => {
    const res = await apiFetch('/api/admin/outreach/log', {
      method: 'POST',
      body: JSON.stringify({
        organizationIds: params.organizationIds,
        channel: params.channel,
        deliveryStatus: params.deliveryStatus,
        subject: params.subject || subject,
        messageBody: params.messageBody,
        language: draftLang,
        aiGenerated,
        filtersSnapshot: { typeFilter, provinceFilter, districtFilter, statusFilter, searchQ },
      }),
    });
    if (res.ok) {
      loadHistory();
      return true;
    }
    toast.error(res.error || 'लग सुरक्षित गर्न सकिएन।');
    return false;
  };

  const handleBatchLog = async (channel: 'email' | 'whatsapp', status: 'prepared' | 'sent') => {
    const targetIds = selectedIds.length > 0 ? selectedIds : orgs.map((o) => o.id);
    if (targetIds.length === 0) {
      toast.error(lang === 'ne' ? 'कम्तीमा १ संस्था छान्नुहोस्।' : 'Select at least 1 organization.');
      return;
    }
    const body = channel === 'whatsapp' ? whatsappMessage.trim() || emailBody.trim() : emailBody.trim() || whatsappMessage.trim();
    if (!body) {
      toast.error(lang === 'ne' ? 'कृपया सन्देश लेख्नुहोस् वा AI ड्राफ्ट बनाउनुहोस्।' : 'Compose or generate a message first.');
      return;
    }
    setLoggingBatch(true);
    const ok = await logOutreach({
      organizationIds: targetIds,
      channel,
      deliveryStatus: status,
      messageBody: body,
      subject,
    });
    setLoggingBatch(false);
    if (ok) {
      toast.success(
        lang === 'ne'
          ? `${toNepaliDigits(targetIds.length)} संस्थाको सम्पर्क इतिहासमा अभिलेख गरियो!`
          : `Logged outreach for ${targetIds.length} organization(s)!`
      );
    }
  };

  const handleBulkMailtoBcc = async () => {
    const targetList = selectedOrgs.length > 0 ? selectedOrgs : orgs;
    const emails = Array.from(new Set(targetList.map((o) => o.contact_email?.trim()).filter(Boolean) as string[]));
    if (emails.length === 0) {
      toast.error(lang === 'ne' ? 'चयन गरिएका संस्थामा मान्य इमेल उपलब्ध छैन।' : 'No valid email addresses found in selection.');
      return;
    }
    const body = emailBody.trim() || whatsappMessage.trim() || topic.trim() || 'राष्ट्रिय साझा बजार सूचना';
    await logOutreach({
      organizationIds: targetList.filter((o) => Boolean(o.contact_email)).map((o) => o.id),
      channel: 'email',
      deliveryStatus: 'opened',
      messageBody: body,
      subject,
    });
    const mailUrl = `mailto:?bcc=${encodeURIComponent(emails.join(','))}&subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    const a = document.createElement('a');
    a.href = mailUrl;
    a.click();
  };

  const launchOrgChannel = async (
    org: OutreachOrg,
    channel: 'email' | 'whatsapp' | 'messenger' | 'phone'
  ) => {
    const textForWa = (whatsappMessage.trim() || emailBody.trim() || `नमस्कार ${org.name_ne} ज्यू! राष्ट्रिय साझा बजारबाट सम्पर्क गरिएको हो।`).replace(
      /\{name\}/gi,
      org.name_ne
    );
    const textForEmail = (emailBody.trim() || whatsappMessage.trim() || `आदरणीय ${org.name_ne} ज्यू,\n\nराष्ट्रिय साझा बजारको तर्फबाट नमस्कार।`).replace(
      /\{name\}/gi,
      org.name_ne
    );

    if (channel === 'email' && org.contact_email) {
      await logOutreach({
        organizationIds: [org.id],
        channel: 'email',
        deliveryStatus: 'opened',
        messageBody: textForEmail,
        subject,
      });
      const a = document.createElement('a');
      a.href = `mailto:${encodeURIComponent(org.contact_email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(textForEmail)}`;
      a.click();
      return;
    }

    if (channel === 'whatsapp') {
      const digits = (org.whatsapp_number || org.contact_phone || '').replace(/[^\d]/g, '');
      if (!digits) {
        toast.error(lang === 'ne' ? 'WhatsApp वा फोन नम्बर उपलब्ध छैन।' : 'No WhatsApp/phone number available.');
        return;
      }
      const intl = digits.startsWith('977') ? digits : digits.length === 10 ? `977${digits}` : digits;
      await logOutreach({
        organizationIds: [org.id],
        channel: 'whatsapp',
        deliveryStatus: 'opened',
        messageBody: textForWa,
      });
      const a = document.createElement('a');
      a.href = `https://wa.me/${intl}?text=${encodeURIComponent(textForWa)}`;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.click();
      return;
    }

    if (channel === 'messenger' && org.facebook_url) {
      const targetUrl = buildMessengerUrl(org.facebook_url) || safeUrl(org.facebook_url);
      if (!targetUrl) return;
      await logOutreach({
        organizationIds: [org.id],
        channel: 'messenger',
        deliveryStatus: 'opened',
        messageBody: textForWa,
      });
      const a = document.createElement('a');
      a.href = targetUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.click();
      return;
    }

    if (channel === 'phone' && org.contact_phone) {
      await logOutreach({
        organizationIds: [org.id],
        channel: 'phone',
        deliveryStatus: 'opened',
        messageBody: textForWa,
      });
      const a = document.createElement('a');
      a.href = `tel:${org.contact_phone}`;
      a.click();
    }
  };

  const updateLogStatus = async (logId: string, deliveryStatus: string) => {
    const res = await apiFetch(`/api/admin/outreach/log/${logId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ deliveryStatus }),
    });
    if (res.ok) {
      setHistory((prev) => prev.map((h) => (h.id === logId ? { ...h, delivery_status: deliveryStatus } : h)));
      toast.success(lang === 'ne' ? 'स्थिति अद्यावधिक भयो' : 'Status updated');
    } else {
      toast.error(res.error || 'Failed to update status');
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-[#D2DFD7] rounded-xl p-5 space-y-4">
        <div>
          <h2 className="font-display text-xl font-bold text-[#0C2A1E]">
            {lang === 'ne' ? 'संस्था तथा उत्पादक सम्पर्क र समन्वय कक्ष' : 'Super Admin Outreach & Communication Console'}
          </h2>
          <p className="text-xs text-[#284035]">
            {lang === 'ne'
              ? 'संस्थाको किसिम, प्रदेश, जिल्ला वा उत्पादन अनुसार खोज्नुहोस्, नेपाली/English इमेल तथा WhatsApp ड्राफ्ट बनाउनुहोस्, सम्पादन गर्नुहोस् र सिधै पठाउनुहोस्।'
              : 'Filter registered organizations nationwide, draft Nepali/English emails & WhatsApp messages, edit before sending, launch channels, and track delivery status.'}
          </p>
        </div>

        {/* Filter Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadOrganizations();
          }}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5"
        >
          <div className="lg:col-span-2 relative">
            <Search className="w-4 h-4 text-[#496257] absolute left-3 top-3" />
            <Input
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder={lang === 'ne' ? 'संस्था, उत्पादन, क्षमता वा प्रतिनिधि खोज्नुहोस्...' : 'Search name, products, capacity...'}
              className="pl-9"
            />
          </div>
          <Select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
            <option value="">{lang === 'ne' ? 'सबै १५ वर्ग/किसिम' : 'All 15 Categories'}</option>
            {PRIMARY_ORG_TYPES.map((item) => (
              <option key={item.value} value={item.value}>
                {lang === 'ne' ? item.ne : item.en}
              </option>
            ))}
          </Select>
          <Select
            value={provinceFilter}
            onChange={(e) => {
              setProvinceFilter(e.target.value);
              setDistrictFilter('');
            }}
          >
            <option value="">{lang === 'ne' ? 'सबै प्रदेश' : 'All Provinces'}</option>
            {Object.entries(NEPAL_PROVINCES).map(([k, p]) => (
              <option key={k} value={k}>
                {lang === 'ne' ? p.ne : p.en}
              </option>
            ))}
          </Select>
          <Select value={districtFilter} onChange={(e) => setDistrictFilter(e.target.value)} disabled={!provinceFilter}>
            <option value="">{lang === 'ne' ? 'सबै जिल्ला' : 'All Districts'}</option>
            {districts.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </Select>
          <div className="flex gap-2">
            <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="flex-1">
              <option value="">{lang === 'ne' ? 'सबै स्थिति' : 'All Status'}</option>
              <option value="approved">{labelFor(STATUS_LABELS, 'approved', lang)}</option>
              <option value="pending_review">{labelFor(STATUS_LABELS, 'pending_review', lang)}</option>
              <option value="suspended">{labelFor(STATUS_LABELS, 'suspended', lang)}</option>
            </Select>
            <Button type="submit" size="sm" variant="outline">
              {lang === 'ne' ? 'खोज' : 'Go'}
            </Button>
          </div>
        </form>
      </div>

      {/* Composer + Selected Organizations */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Message Composer (5 cols) */}
        <div className="lg:col-span-5 bg-white border border-[#D2DFD7] rounded-xl p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-semibold text-sm text-[#0C2A1E]">
              {lang === 'ne' ? 'सन्देश तयार र सम्पादन (Nepali Email & WhatsApp)' : 'Compose & Edit Outreach Message'}
            </h3>
            <div className="inline-flex border border-[#D2DFD7] rounded-lg overflow-hidden text-xs">
              <button
                type="button"
                onClick={() => setDraftLang('ne')}
                className={`px-2.5 py-1 cursor-pointer ${draftLang === 'ne' ? 'bg-[#0C2E22] text-white' : 'bg-white text-[#284035]'}`}
              >
                नेपाली
              </button>
              <button
                type="button"
                onClick={() => setDraftLang('en')}
                className={`px-2.5 py-1 cursor-pointer ${draftLang === 'en' ? 'bg-[#0C2E22] text-white' : 'bg-white text-[#284035]'}`}
              >
                English
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Select value={purpose} onChange={(e) => setPurpose(e.target.value)}>
              <option value="marketplace_onboarding">{lang === 'ne' ? 'बजार आबद्धता / अनबोर्डिङ' : 'Marketplace Onboarding'}</option>
              <option value="b2b_update">{lang === 'ne' ? 'थोक व्यापार तथा B2B कोटेशन' : 'B2B & Quotation Drive'}</option>
              <option value="product_catalog_update">{lang === 'ne' ? 'उत्पादन तथा क्षमता अद्यावधिक' : 'Catalog & Capacity Update'}</option>
              <option value="verification_followup">{lang === 'ne' ? 'दर्ता कागजात प्रमाणीकरण' : 'Verification Follow-up'}</option>
              <option value="general_announcement">{lang === 'ne' ? 'राष्ट्रिय सूचना / अभियान' : 'National Notice'}</option>
            </Select>
            <Button type="button" variant="secondary" size="sm" disabled={generatingAi} onClick={handleGenerateAiDraft}>
              {generatingAi ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              {lang === 'ne' ? 'AI नेपाली ड्राफ्ट' : 'AI Draft'}
            </Button>
          </div>

          <Input
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder={lang === 'ne' ? 'मुख्य विषय (उदा: सिजनल तरकारी थोक आपूर्तिका लागि कोटेशन सक्रिय गर्नुहोस्)' : 'Topic / instruction for email & WhatsApp...'}
          />

          <div>
            <label className="block text-xs font-medium text-[#284035] mb-1">
              {lang === 'ne' ? 'इमेल विषय (Editable Subject)' : 'Email Subject'}
            </label>
            <Input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder={lang === 'ne' ? 'इमेल विषय...' : 'Email subject...'} />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-medium text-[#284035]">
                {lang === 'ne' ? 'इमेल सन्देश (Editable Email Body)' : 'Email Body'}
              </label>
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard?.writeText(`${subject}\n\n${emailBody}`);
                  toast.success(lang === 'ne' ? 'इमेल कपी भयो' : 'Email copied');
                }}
                className="text-xs text-[#0C2A1E] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <Copy className="w-3 h-3" /> {lang === 'ne' ? 'कपी' : 'Copy'}
              </button>
            </div>
            <Textarea
              value={emailBody}
              onChange={(e) => setEmailBody(e.target.value)}
              placeholder={lang === 'ne' ? 'यहाँ इमेल लेख्नुहोस् वा माथि AI ड्राफ्ट थिच्नुहोस्...' : 'Write or edit email body...'}
              className="min-h-[140px] text-xs"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-medium text-[#284035]">
                {lang === 'ne' ? 'WhatsApp / Messenger सन्देश (Editable)' : 'WhatsApp / Messenger Message'}
              </label>
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard?.writeText(whatsappMessage);
                  toast.success(lang === 'ne' ? 'सन्देश कपी भयो' : 'Message copied');
                }}
                className="text-xs text-[#0C2A1E] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <Copy className="w-3 h-3" /> {lang === 'ne' ? 'कपी' : 'Copy'}
              </button>
            </div>
            <Textarea
              value={whatsappMessage}
              onChange={(e) => setWhatsappMessage(e.target.value)}
              placeholder={lang === 'ne' ? 'छोटो WhatsApp वा Messenger सन्देश...' : 'Short WhatsApp / Messenger text...'}
              className="min-h-[85px] text-xs"
            />
          </div>

          <div className="pt-2 border-t border-[#D2DFD7] flex flex-wrap gap-2">
            <Button type="button" size="sm" onClick={handleBulkMailtoBcc}>
              <Mail className="w-3.5 h-3.5" />
              {lang === 'ne'
                ? `समूह इमेल पठाउनुहोस् (${toNepaliDigits(selectedIds.length || orgs.length)})`
                : `Open Bulk BCC Email (${selectedIds.length || orgs.length})`}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={loggingBatch}
              onClick={() => handleBatchLog('email', 'sent')}
            >
              <Send className="w-3.5 h-3.5" />
              {lang === 'ne' ? 'इमेल लग सुरक्षित' : 'Log Email Sent'}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={loggingBatch}
              onClick={() => handleBatchLog('whatsapp', 'prepared')}
            >
              <MessageCircle className="w-3.5 h-3.5 text-[#0F6B46]" />
              {lang === 'ne' ? 'WhatsApp लग सुरक्षित' : 'Log WhatsApp Batch'}
            </Button>
          </div>
        </div>

        {/* Right: Filtered Organization Directory & Direct Channel Launchers (7 cols) */}
        <div className="lg:col-span-7 bg-white border border-[#D2DFD7] rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-[#D2DFD7] bg-[#F4F7F5] flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={toggleSelectAll}
              className="inline-flex items-center gap-2 text-xs font-semibold text-[#0C2A1E] cursor-pointer"
            >
              {selectedIds.length === orgs.length && orgs.length > 0 ? (
                <CheckSquare className="w-4 h-4 text-[#0F6B46]" />
              ) : (
                <Square className="w-4 h-4 text-[#496257]" />
              )}
              <span>
                {lang === 'ne'
                  ? `सबै छान्नुहोस् (${toNepaliDigits(selectedIds.length)}/${toNepaliDigits(orgs.length)} चयन)`
                  : `Select All (${selectedIds.length}/${orgs.length} selected)`}
              </span>
            </button>
            <span className="text-xs text-[#496257]">
              {lang === 'ne' ? 'प्रत्येक संस्थामा सिधै Email / WA / FB / Call गर्नुहोस्' : 'Direct per-organization dispatch'}
            </span>
          </div>

          {loadingOrgs ? (
            <div className="p-8 text-center text-xs text-[#284035]">{lang === 'ne' ? 'लोड हुँदैछ...' : 'Loading organizations...'}</div>
          ) : orgs.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#284035]">
              {lang === 'ne' ? 'फिल्टर अनुसार कुनै संस्था वा समूह भेटिएन।' : 'No matching organizations found.'}
            </div>
          ) : (
            <div className="divide-y divide-[#E8EFEA] max-h-[540px] overflow-y-auto">
              {orgs.map((org) => {
                const checked = selectedIds.includes(org.id);
                const hasWa = Boolean(org.whatsapp_number || org.contact_phone);
                const fbUrl = safeUrl(org.facebook_url);
                return (
                  <div key={org.id} className={`p-3.5 space-y-2 ${checked ? 'bg-[#F4F7F5]' : 'bg-white'}`}>
                    <div className="flex items-start justify-between gap-3">
                      <label className="flex items-start gap-2.5 cursor-pointer min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSelect(org.id)}
                          className="mt-1 shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="font-semibold text-sm text-[#0C2A1E] truncate">
                            {lang === 'ne' ? org.name_ne : org.name_en}
                          </p>
                          <p className="text-xs text-[#284035]">
                            {labelFor(COOP_TYPES, org.cooperative_type, lang)} · {org.municipality}, {org.district}
                          </p>
                          {(org.products_summary || org.production_capacity) && (
                            <p className="text-xs text-[#496257] truncate mt-0.5">
                              {org.products_summary || ''}
                              {org.production_capacity ? ` · ${org.production_capacity}` : ''}
                            </p>
                          )}
                        </div>
                      </label>
                      <span className="text-xs font-medium text-[#0F6B46] shrink-0">
                        {labelFor(STATUS_LABELS, org.status, lang)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pl-6 text-xs">
                      {org.contact_email && (
                        <button
                          type="button"
                          onClick={() => launchOrgChannel(org, 'email')}
                          className="h-7 px-2.5 rounded border border-[#D2DFD7] bg-white hover:bg-[#E8EFEA] text-[#0C2A1E] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Mail className="w-3 h-3 text-[#0F6B46]" />
                          <span>{org.contact_email}</span>
                        </button>
                      )}
                      {hasWa && (
                        <button
                          type="button"
                          onClick={() => launchOrgChannel(org, 'whatsapp')}
                          className="h-7 px-2.5 rounded border border-[#D2DFD7] bg-white hover:bg-[#E8EFEA] text-[#0F6B46] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <MessageCircle className="w-3 h-3" />
                          <span>WhatsApp ({org.whatsapp_number || org.contact_phone})</span>
                        </button>
                      )}
                      {fbUrl && (
                        <button
                          type="button"
                          onClick={() => launchOrgChannel(org, 'messenger')}
                          className="h-7 px-2.5 rounded border border-[#D2DFD7] bg-white hover:bg-[#E8EFEA] text-blue-700 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Facebook className="w-3 h-3" />
                          <span>Messenger / FB</span>
                        </button>
                      )}
                      {org.contact_phone && (
                        <button
                          type="button"
                          onClick={() => launchOrgChannel(org, 'phone')}
                          className="h-7 px-2.5 rounded border border-[#D2DFD7] bg-white hover:bg-[#E8EFEA] text-[#284035] inline-flex items-center gap-1 tabular-nums cursor-pointer"
                        >
                          <Phone className="w-3 h-3" />
                          <span>{org.contact_phone}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Communication History & Delivery Status */}
      <div className="bg-white border border-[#D2DFD7] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#D2DFD7] bg-[#F4F7F5] flex items-center justify-between">
          <h3 className="font-semibold text-sm text-[#0C2A1E]">
            {lang === 'ne' ? 'सम्पर्क इतिहास र डेलिभरी स्थिति' : 'Communication History & Delivery Status'} ({history.length})
          </h3>
          <Button type="button" size="sm" variant="outline" onClick={loadHistory} disabled={loadingHistory}>
            {lang === 'ne' ? 'ताजा गर्नुहोस्' : 'Refresh'}
          </Button>
        </div>
        {history.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#496257]">
            {lang === 'ne' ? 'अहिलेसम्म कुनै सम्पर्क अभिलेख छैन।' : 'No communication history recorded yet.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#D2DFD7] text-left text-[#496257]">
                  <th className="p-3">{lang === 'ne' ? 'संस्था' : 'Organization'}</th>
                  <th className="p-3">{lang === 'ne' ? 'माध्यम' : 'Channel'}</th>
                  <th className="p-3">{lang === 'ne' ? 'सन्देश / विषय' : 'Subject / Message'}</th>
                  <th className="p-3">{lang === 'ne' ? 'मिति' : 'Date'}</th>
                  <th className="p-3 text-right">{lang === 'ne' ? 'स्थिति अद्यावधिक' : 'Delivery Status'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8EFEA]">
                {history.map((h) => (
                  <tr key={h.id}>
                    <td className="p-3 font-medium text-[#0C2A1E]">
                      <p>{h.recipient_name}</p>
                      <p className="text-xs text-[#496257]">{h.recipient_email || h.recipient_whatsapp || h.recipient_phone || ''}</p>
                    </td>
                    <td className="p-3 uppercase font-mono text-xs">{h.channel}</td>
                    <td className="p-3 max-w-xs">
                      {h.subject && <p className="font-semibold text-[#0C2A1E] truncate">{h.subject}</p>}
                      <p className="text-[#284035] line-clamp-2">{h.message_body}</p>
                    </td>
                    <td className="p-3 tabular-nums text-[#496257] whitespace-nowrap">{formatDateBS(h.created_at, lang)}</td>
                    <td className="p-3 text-right">
                      <select
                        value={h.delivery_status}
                        onChange={(e) => updateLogStatus(h.id, e.target.value)}
                        className="h-8 px-2 rounded border border-[#D2DFD7] bg-white text-xs"
                      >
                        <option value="prepared">{labelFor(STATUS_LABELS, 'prepared', lang)}</option>
                        <option value="opened">{labelFor(STATUS_LABELS, 'opened', lang)}</option>
                        <option value="sent">{labelFor(STATUS_LABELS, 'sent', lang)}</option>
                        <option value="delivered">{labelFor(STATUS_LABELS, 'delivered', lang)}</option>
                        <option value="failed">{labelFor(STATUS_LABELS, 'failed', lang)}</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
