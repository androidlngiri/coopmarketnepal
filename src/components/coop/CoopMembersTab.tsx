import { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Lock,
  MapPin,
  Package,
  Pencil,
  PowerOff,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { scoreSmartMatch } from '../../../shared/smart-search';
import { apiFetch } from '../../lib/utils';
import { toNepaliDigits } from '../../lib/bs-date';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { ConfirmDialog } from '../ui/confirm-dialog';
import { QuickAddMemberModal, type CoopMemberItem } from './QuickAddMemberModal';
import { MemberSelfUploadAdminPanel } from './MemberSelfUploadAdminPanel';
import { toast } from 'sonner';

interface CoopMembersTabProps {
  lang: 'ne' | 'en';
  members: CoopMemberItem[];
  defaultDistrict?: string;
  coopSlug?: string;
  onRefresh: () => Promise<void>;
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseMembersCsv(text: string): Array<Record<string, string>> {
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase().replace(/[^a-z0-9_]/g, ''));

  const pick = (row: string[], keys: string[]) => {
    for (const k of keys) {
      const idx = headers.indexOf(k);
      if (idx >= 0 && row[idx]) return row[idx].trim();
    }
    return '';
  };

  const out: Array<Record<string, string>> = [];
  for (let i = 1; i < lines.length; i++) {
    const row = parseCsvLine(lines[i]);
    const nameNe = pick(row, ['name_ne', 'namene', 'name', 'fullname', 'member_name', 'membername']) || row[0] || '';
    if (!nameNe.trim()) continue;
    out.push({
      nameNe: nameNe.trim(),
      nameEn: pick(row, ['name_en', 'nameen']) || nameNe.trim(),
      wardOrVillage: pick(row, ['ward_or_village', 'ward', 'village', 'address', 'tole', 'location']) || '',
      district: pick(row, ['district', 'jilla']) || '',
      phone: pick(row, ['phone', 'mobile', 'contact']) || '',
      memberCode: pick(row, ['member_code', 'code', 'id', 'member_no']) || '',
      bioNe: pick(row, ['bio_ne', 'bio', 'intro', 'description']) || '',
    });
  }
  return out;
}

export function CoopMembersTab({ lang, members, defaultDistrict = '', coopSlug = '', onRefresh }: CoopMembersTabProps) {
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CoopMemberItem | null>(null);
  const [deleting, setDeleting] = useState<CoopMemberItem | null>(null);
  const [busyDelete, setBusyDelete] = useState(false);
  const [busyAccessId, setBusyAccessId] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleAccessDecision = async (memberId: string, action: 'approve-access' | 'reject-access') => {
    setBusyAccessId(memberId);
    const res = await apiFetch<{ ok: boolean }>(`/api/coop-dashboard/members/${memberId}/${action}`, {
      method: 'POST',
    });
    setBusyAccessId(null);
    if (!res.ok) {
      toast.error(res.error || (lang === 'ne' ? 'अद्यावधिक गर्न सकिएन।' : 'Update failed.'));
      return;
    }
    toast.success(
      action === 'approve-access'
        ? lang === 'ne'
          ? 'सदस्यको स्व-अपलोड अनुमति स्वीकृत भयो।'
          : 'Member upload access approved.'
        : lang === 'ne'
        ? 'सदस्य अनुरोध अस्वीकार गरियो।'
        : 'Member request declined.'
    );
    await onRefresh();
  };

  const filtered = useMemo(() => {
    const q = search.trim();
    if (!q) return members;
    return members.filter(
      (m) =>
        scoreSmartMatch(q, [
          { text: m.name_ne, weight: 1.5 },
          { text: m.name_en, weight: 1.5 },
          { text: m.ward_or_village || '', weight: 1.2 },
          { text: m.district || '', weight: 1.2 },
          { text: m.member_code || '', weight: 1.0 },
          { text: m.bio_ne || '', weight: 0.8 },
        ]) > 0
    );
  }, [members, search]);

  const handleDownloadSample = () => {
    const header = 'name_ne,name_en,ward_or_village,district,phone,member_code,bio_ne';
    const sample1 = `सीता गुरुङ,Sita Gurung,"सूर्योदय-४, कन्याम",${defaultDistrict || 'इलाम'},9800000001,M-001,"१५ वर्षदेखि अर्ग्यानिक चिया खेती गर्दै"`;
    const sample2 = `राम बहादुर तामाङ,Ram Bahadur Tamang,"माइजोगमाई-२",${defaultDistrict || 'इलाम'},9800000002,M-002,"शुद्ध गाईको घ्यू र दूध उत्पादक"`;
    const csv = `\uFEFF${header}\n${sample1}\n${sample2}\n`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'cooperative-members-sample.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast.error(lang === 'ne' ? 'CSV फाइल २ MB भन्दा सानो हुनुपर्छ।' : 'CSV file must be under 2 MB.');
      return;
    }
    const text = await file.text();
    const parsed = parseMembersCsv(text);
    if (parsed.length === 0) {
      toast.error(
        lang === 'ne'
          ? 'फाइलमा मान्य सदस्य विवरण भेटिएन। कृपया नमुना CSV डाउनलोड गरी प्रयोग गर्नुहोस्।'
          : 'No valid rows found. Please use the sample CSV template.'
      );
      return;
    }
    setImporting(true);
    const res = await apiFetch<{ added: number; skipped: number; total: number }>('/api/coop-dashboard/members/import', {
      method: 'POST',
      body: JSON.stringify({ members: parsed }),
    });
    setImporting(false);
    if (!res.ok) {
      toast.error(res.error || (lang === 'ne' ? 'आयात असफल भयो।' : 'Import failed.'));
      return;
    }
    toast.success(
      lang === 'ne'
        ? `${toNepaliDigits(res.data.added)} सदस्य थपियो (${toNepaliDigits(res.data.skipped)} छाडियो)।`
        : `Imported ${res.data.added} members (${res.data.skipped} skipped).`
    );
    await onRefresh();
  };

  const handleToggleActive = async (member: CoopMemberItem, nextActive: boolean) => {
    const res = await apiFetch<{ member: CoopMemberItem }>(`/api/coop-dashboard/members/${member.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: nextActive }),
    });
    if (!res.ok) {
      toast.error(res.error || (lang === 'ne' ? 'स्थिति बदल्न सकिएन।' : 'Could not update member status.'));
      return;
    }
    toast.success(
      nextActive
        ? lang === 'ne'
          ? 'सदस्य पुनः सक्रिय गरियो।'
          : 'Member reactivated.'
        : lang === 'ne'
        ? 'सदस्य निष्क्रिय गरियो (पुरानो उत्पादन र कारोबार इतिहास सुरक्षित छ)।'
        : 'Member deactivated (past product & order history preserved).'
    );
    await onRefresh();
  };

  const handleDeleteConfirm = async () => {
    if (!deleting) return;
    setBusyDelete(true);
    if ((deleting.product_count || 0) > 0) {
      await handleToggleActive(deleting, false);
      setBusyDelete(false);
      setDeleting(null);
      return;
    }
    const res = await apiFetch<{ ok: boolean }>(`/api/coop-dashboard/members/${deleting.id}`, { method: 'DELETE' });
    setBusyDelete(false);
    setDeleting(null);
    if (!res.ok) {
      toast.error(res.error || (lang === 'ne' ? 'हटाउन सकिएन।' : 'Failed to remove member.'));
      return;
    }
    toast.success(lang === 'ne' ? 'सदस्य हटाइयो।' : 'Member removed.');
    await onRefresh();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 bg-white border border-[#E5E7EB] rounded-xl p-5">
        <div className="space-y-1 max-w-2xl">
          <h2 className="font-display text-lg font-bold text-[#18181B] flex items-center gap-2">
            <Users className="w-5 h-5 text-[#0F6B46]" />
            {lang === 'ne' ? 'सदस्य तथा उत्पादक सूची' : 'Members & Producers Directory'}
          </h2>
          <p className="text-xs text-[#1F2937]">
            {lang === 'ne'
              ? 'उत्पादन थप्दा सम्बन्धित सदस्य / साझेदार / उत्पादक छानेर ट्याग गर्न सकिन्छ। यसले उत्पादकमा अपनत्व र ग्राहकमा विश्वास बढाउँछ।'
              : 'Tag individual members, partners, or producers on their products so buyers see the authentic producer while keeping private phone numbers hidden.'}
          </p>
          <p className="text-[13px] text-[#4B5563] inline-flex items-center gap-1 pt-0.5">
            <Lock className="w-3 h-3 text-[#0F6B46]" />
            {lang === 'ne'
              ? 'उत्पादकको फोन नं. र कोड पूर्ण रूपमा गोप्य रहन्छ; अर्डर तपाईंको संस्था / समूहकै मार्फत आउनेछ।'
              : 'Phone numbers & member codes stay strictly private inside your dashboard.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={handleDownloadSample}>
            <Download className="w-3.5 h-3.5 mr-1.5" />
            {lang === 'ne' ? 'नमुना CSV' : 'Sample CSV'}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={importing}
            onClick={() => fileRef.current?.click()}
          >
            <Upload className="w-3.5 h-3.5 mr-1.5" />
            {importing
              ? lang === 'ne'
                ? 'आयात हुँदैछ...'
                : 'Importing...'
              : lang === 'ne'
              ? 'CSV आयात'
              : 'Import CSV'}
          </Button>
          <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={handleCsvUpload} />
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setEditing(null);
              setModalOpen(true);
            }}
          >
            <UserPlus className="w-3.5 h-3.5 mr-1.5" />
            {lang === 'ne' ? 'सदस्य थप्नुहोस्' : 'Add Member'}
          </Button>
        </div>
      </div>

      <MemberSelfUploadAdminPanel lang={lang} onChanged={onRefresh} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-[#4B5563] absolute left-3 top-2.5" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={lang === 'ne' ? 'नाम, गाउँ वा जिल्ला खोज्नुहोस्...' : 'Search by name, ward or district...'}
            className="pl-9 h-9 text-xs bg-white"
          />
        </div>
        <span className="text-xs text-[#4B5563] tabular-nums">
          {lang === 'ne'
            ? `जम्मा सदस्य: ${toNepaliDigits(members.length)}`
            : `Total members: ${members.length}`}
        </span>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-[#E5E7EB] rounded-xl p-10 text-center space-y-3">
          <Users className="w-8 h-8 text-[#4B5563] mx-auto opacity-60" />
          <p className="text-sm text-[#1F2937]">
            {members.length === 0
              ? lang === 'ne'
                ? 'अहिलेसम्म कुनै सदस्य थपिएको छैन। एक-एक गरी थप्नुहोस् वा CSV बाट एकैचोटि आयात गर्नुहोस्।'
                : 'No members added yet. Add one manually or bulk import from a CSV file.'
              : lang === 'ne'
              ? 'खोज अनुसार कुनै सदस्य भेटिएन।'
              : 'No members matched your search.'}
          </p>
          {members.length === 0 && (
            <Button
              size="sm"
              onClick={() => {
                setEditing(null);
                setModalOpen(true);
              }}
            >
              <UserPlus className="w-4 h-4 mr-1.5" />
              {lang === 'ne' ? 'पहिलो सदस्य थप्नुहोस्' : 'Add First Member'}
            </Button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((m) => {
            const displayName = lang === 'ne' ? m.name_ne || m.name_en : m.name_en || m.name_ne;
            const initials = displayName.slice(0, 2).toUpperCase();
            return (
              <div
                key={m.id}
                className="bg-white border border-[#E5E7EB] rounded-xl p-4 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start gap-3">
                  <div className="w-12 h-12 rounded-full bg-[#F3F4F6] border border-[#E5E7EB] overflow-hidden shrink-0 flex items-center justify-center text-sm font-bold text-[#0F6B46]">
                    {m.photo_url ? (
                      <img src={m.photo_url} alt={displayName} className="w-full h-full object-cover" />
                    ) : (
                      <span>{initials}</span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <p className="font-semibold text-sm text-[#18181B] truncate">{displayName}</p>
                      {m.account_status === 'pending' && (
                        <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A]">
                          {lang === 'ne' ? 'स्वीकृति प्रतीक्षामा' : 'Pending Access'}
                        </span>
                      )}
                      {m.account_status === 'active' && (
                        <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-[#EAF4EE] text-[#0F6B46] border border-[#C6DCCE]">
                          {lang === 'ne' ? 'स्व-अपलोड सक्रिय' : 'Self-Upload'}
                        </span>
                      )}
                      {m.phone_verified_at && (
                        <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-[#EBF2FA] text-[#1D4E89] border border-[#BFDBFE]">
                          {lang === 'ne' ? 'मोबाइल प्रमाणित ✓' : 'Phone Verified ✓'}
                        </span>
                      )}
                    </div>
                    {(m.ward_or_village || m.district) && (
                      <p className="text-xs text-[#4B5563] flex items-center gap-1 truncate">
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span className="truncate">
                          {[m.ward_or_village, m.district].filter(Boolean).join(', ')}
                        </span>
                      </p>
                    )}
                    {m.bio_ne && <p className="text-xs text-[#1F2937] line-clamp-2">{m.bio_ne}</p>}
                  </div>
                </div>

                {m.account_status === 'pending' && (
                  <div className="flex flex-wrap gap-2 pt-2 border-t border-[#FDE68A]">
                    <Button
                      type="button"
                      size="sm"
                      className="h-8 text-xs flex-1"
                      disabled={busyAccessId === m.id}
                      onClick={() => handleAccessDecision(m.id, 'approve-access')}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
                      {lang === 'ne' ? 'स्वीकृत गर्नुहोस्' : 'Approve'}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs text-[#991B1B]"
                      disabled={busyAccessId === m.id}
                      onClick={() => handleAccessDecision(m.id, 'reject-access')}
                    >
                      <XCircle className="w-3.5 h-3.5 mr-1" />
                      {lang === 'ne' ? 'अस्वीकार' : 'Reject'}
                    </Button>
                  </div>
                )}

                <div className="flex items-center justify-between pt-2.5 border-t border-[#F3F4F6] text-xs">
                  <div className="flex items-center gap-2 text-[#4B5563] flex-wrap">
                    <span className="inline-flex items-center gap-1 font-medium text-[#0F6B46]">
                      <Package className="w-3.5 h-3.5" />
                      {lang === 'ne'
                        ? `${toNepaliDigits(m.product_count || 0)} उत्पादन`
                        : `${m.product_count || 0} products`}
                    </span>
                    {coopSlug && m.is_active !== false && (
                      <a
                        href={`/store/${encodeURIComponent(coopSlug)}?member=${encodeURIComponent(m.id)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-0.5 text-[#1D4E89] hover:underline font-medium"
                      >
                        <span>{lang === 'ne' ? 'पसल लिङ्क' : 'Mini-shop'}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    {m.member_code && <span className="font-mono text-[13px]">#{m.member_code}</span>}
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="w-7 h-7"
                      onClick={() => {
                        setEditing(m);
                        setModalOpen(true);
                      }}
                      title={lang === 'ne' ? 'सम्पादन' : 'Edit'}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className={`w-7 h-7 ${m.is_active === false ? 'text-[#0F6B46] hover:bg-emerald-50' : 'text-amber-700 hover:bg-amber-50'}`}
                      onClick={() => handleToggleActive(m, m.is_active === false)}
                      title={
                        m.is_active === false
                          ? lang === 'ne'
                            ? 'पुनः सक्रिय गर्नुहोस्'
                            : 'Reactivate'
                          : lang === 'ne'
                          ? 'निष्क्रिय गर्नुहोस्'
                          : 'Deactivate'
                      }
                    >
                      {m.is_active === false ? <RotateCcw className="w-3.5 h-3.5" /> : <PowerOff className="w-3.5 h-3.5" />}
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="w-7 h-7 text-[#DC2626] hover:bg-red-50"
                      onClick={() => setDeleting(m)}
                      title={
                        (m.product_count || 0) > 0
                          ? lang === 'ne'
                            ? 'निष्क्रिय गर्नुहोस् (उत्पादन इतिहास छ)'
                            : 'Deactivate (has products)'
                          : lang === 'ne'
                          ? 'हटाउनुहोस्'
                          : 'Delete'
                      }
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <QuickAddMemberModal
        open={modalOpen}
        lang={lang}
        defaultDistrict={defaultDistrict}
        editingMember={editing}
        onClose={() => setModalOpen(false)}
        onSaved={async () => {
          await onRefresh();
        }}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        title={
          deleting && (deleting.product_count || 0) > 0
            ? lang === 'ne'
              ? 'स्थायी डिलिट नगरी निष्क्रिय गर्ने?'
              : 'Deactivate member instead?'
            : lang === 'ne'
            ? 'सदस्य हटाउने हो?'
            : 'Remove member?'
        }
        description={
          deleting && (deleting.product_count || 0) > 0
            ? lang === 'ne'
              ? 'यो सदस्यसँग उत्पादन/कारोबार इतिहास जोडिएकाले स्थायी डिलिट गर्न मिल्दैन। निष्क्रिय गर्दा नयाँ अपलोड रोकिन्छ, तर पुरानो लेखा र उत्पादन रेकर्ड सुरक्षित रहन्छ।'
              : 'This member has products/history attached, so permanent deletion is blocked. Deactivating blocks new uploads while preserving history.'
            : lang === 'ne'
            ? 'यो सदस्यसँग कुनै उत्पादन वा कारोबार जोडिएको छैन। सदस्य सूचीबाट स्थायी रूपमा हटाइनेछ।'
            : 'This member has no attached products or transactions and will be permanently removed.'
        }
        confirmLabel={
          deleting && (deleting.product_count || 0) > 0
            ? lang === 'ne'
              ? 'निष्क्रिय गर्नुहोस्'
              : 'Deactivate'
            : lang === 'ne'
            ? 'हटाउनुहोस्'
            : 'Remove'
        }
        cancelLabel={lang === 'ne' ? 'रद्द' : 'Cancel'}
        variant={deleting && (deleting.product_count || 0) > 0 ? 'default' : 'destructive'}
        loading={busyDelete}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}
