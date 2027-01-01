import { useCallback, useEffect, useState } from 'react';
import { Calendar, Eye, EyeOff, HeartHandshake, Loader2, MapPin, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import {
  resolveDisplaySocialCategory,
  type PublicSocialContribution,
  type SocialImpactSummary,
} from '../../../shared/social-impact';
import { formatDateBS, toNepaliDigits } from '../../lib/bs-date';
import { apiFetch } from '../../lib/utils';
import { Button } from '../ui/button';
import { Input } from '../ui/input';

interface Props {
  lang: 'ne' | 'en';
}

interface AdminResponse {
  items: PublicSocialContribution[];
  summary: SocialImpactSummary;
  counts: {
    all: number;
    published: number;
    draft: number;
    hidden_by_admin: number;
  };
}

export function AdminSocialImpactPanel({ lang }: Props) {
  const [items, setItems] = useState<PublicSocialContribution[]>([]);
  const [counts, setCounts] = useState({ all: 0, published: 0, draft: 0, hidden_by_admin: 0 });
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reasonMap, setReasonMap] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : '';
      const res = await apiFetch<AdminResponse>(`/api/admin/social-contributions${qs}`);
      if (res.ok) {
        setItems(res.data.items || []);
        setCounts(res.data.counts || { all: 0, published: 0, draft: 0, hidden_by_admin: 0 });
      } else {
        toast.error(res.error || 'लोड गर्न सकिएन।');
      }
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const handleModerate = async (itemId: string, action: 'hide' | 'restore') => {
    setBusyId(itemId);
    try {
      const res = await apiFetch(`/api/admin/social-contributions/${itemId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          action,
          reason: action === 'hide' ? reasonMap[itemId] || '' : '',
        }),
      });
      if (!res.ok) {
        toast.error(res.error || 'अद्यावधिक असफल।');
        return;
      }
      toast.success(
        action === 'hide'
          ? lang === 'ne'
            ? 'योगदान विवरण लुकाइयो।'
            : 'Entry hidden from public registry.'
          : lang === 'ne'
          ? 'योगदान विवरण पुनः प्रकाशित गरियो।'
          : 'Entry restored to public registry.'
      );
      await load();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-[#E5E7EB] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <HeartHandshake className="w-5 h-5 text-[#0F6B46]" />
            <h2 className="text-lg font-bold text-[#18181B]">
              {lang === 'ne' ? 'सामाजिक योगदान अनुगमन (स्व-घोषित)' : 'Social Impact Moderation (Self-Reported)'}
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-[#4B5563] mt-0.5">
            {lang === 'ne'
              ? 'संस्थाहरूले स्व-घोषणा गरेका योगदानहरू सिधै प्रकाशित हुन्छन्। स्प्याम वा अनुचित सामग्री भेटिएमा मात्र यहाँबाट लुकाउन सकिन्छ।'
              : 'Self-reported entries publish immediately. Use Hide only for spam, privacy violations, or inappropriate content.'}
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={load}>
          <RefreshCw className="w-3.5 h-3.5" />
          {lang === 'ne' ? 'ताजा गर्नुहोस्' : 'Refresh'}
        </Button>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          { key: '', label: lang === 'ne' ? `सबै (${toNepaliDigits(counts.all)})` : `All (${counts.all})` },
          {
            key: 'published',
            label: lang === 'ne' ? `प्रकाशित (${toNepaliDigits(counts.published)})` : `Published (${counts.published})`,
          },
          { key: 'draft', label: lang === 'ne' ? `ड्राफ्ट (${toNepaliDigits(counts.draft)})` : `Draft (${counts.draft})` },
          {
            key: 'hidden_by_admin',
            label:
              lang === 'ne'
                ? `लुकाइएका (${toNepaliDigits(counts.hidden_by_admin)})`
                : `Hidden (${counts.hidden_by_admin})`,
          },
        ].map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setStatusFilter(f.key)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
              statusFilter === f.key
                ? 'bg-[#0F6B46] text-white border-[#0F6B46]'
                : 'bg-white text-[#1F2937] border-[#E5E7EB] hover:bg-[#F3F4F6]'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="bg-white rounded-xl border border-[#E5E7EB] p-10 flex items-center justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#0F6B46]" />
        </div>
      ) : items.length === 0 ? (
        <div className="bg-white rounded-xl border border-dashed border-[#D1D5DB] p-10 text-center text-sm text-[#4B5563]">
          {lang === 'ne' ? 'कुनै सामाजिक योगदान अभिलेख भेटिएन।' : 'No social contribution records found.'}
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const cat = resolveDisplaySocialCategory(item.category, item.title);
            return (
              <div
                key={item.id}
                className="bg-white rounded-xl border border-[#E5E7EB] p-4 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="text-[11px] font-semibold px-2 py-0.5 rounded-full border"
                      style={{ color: cat.color, backgroundColor: cat.bg, borderColor: cat.border }}
                    >
                      {lang === 'ne' ? cat.shortNe : cat.shortEn}
                    </span>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                        item.status === 'published'
                          ? 'bg-[#ECFDF5] text-[#0F6B46]'
                          : item.status === 'hidden_by_admin'
                          ? 'bg-[#FEE2E2] text-[#991B1B]'
                          : 'bg-[#FEF3C7] text-[#92400E]'
                      }`}
                    >
                      {item.status}
                    </span>
                  </div>
                  <span className="text-xs text-[#4B5563] font-medium">
                    {lang === 'ne' ? item.cooperative_name_ne : item.cooperative_name_en}
                  </span>
                </div>

                <h3 className="text-base font-bold text-[#18181B]">{item.title}</h3>
                <p className="text-xs sm:text-sm text-[#374151]">{item.description}</p>

                <div className="flex flex-wrap items-center gap-3 text-xs text-[#4B5563]">
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5" />
                    {formatDateBS(item.activity_date, lang)}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5" />
                    {item.municipality}, {item.district}
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-2 border-t border-[#F3F4F6]">
                  {item.status === 'published' && (
                    <Input
                      value={reasonMap[item.id] || ''}
                      onChange={(e) => setReasonMap((prev) => ({ ...prev, [item.id]: e.target.value }))}
                      placeholder={lang === 'ne' ? 'लुकाउनुको कारण (ऐच्छिक)' : 'Reason to hide (optional)'}
                      className="h-8 text-xs flex-1"
                    />
                  )}
                  <div className="flex items-center gap-2 shrink-0">
                    {item.status === 'published' && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busyId === item.id}
                        onClick={() => handleModerate(item.id, 'hide')}
                        className="text-[#DC2626] border-[#FECACA] hover:bg-[#FEF2F2]"
                      >
                        <EyeOff className="w-3.5 h-3.5" />
                        {lang === 'ne' ? 'लुकाउनुहोस्' : 'Hide'}
                      </Button>
                    )}
                    {item.status === 'hidden_by_admin' && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busyId === item.id}
                        onClick={() => handleModerate(item.id, 'restore')}
                      >
                        <Eye className="w-3.5 h-3.5" />
                        {lang === 'ne' ? 'पुनः देखाउनुहोस्' : 'Restore'}
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
