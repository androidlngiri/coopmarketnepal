import { useState } from 'react';
import { CheckCircle2, FileSearch, RefreshCw, Sparkles, TriangleAlert } from 'lucide-react';
import { apiFetch } from '../../lib/utils';
import { toNepaliDigits } from '../../lib/bs-date';
import { Button } from '../ui/button';
import { toast } from 'sonner';

interface SeoAuditPayload {
  totalPublishedProducts: number;
  totalPublishedStores: number;
  issues: {
    missingSeoTitleCount: number;
    missingSeoDescCount: number;
    shortDescCount: number;
    missingImageCount: number;
    missingEnglishNameCount: number;
    storesMissingTaglineCount: number;
  };
  samples: {
    missingSeoTitle: Array<{ slug: string; name: string }>;
    missingSeoDesc: Array<{ slug: string; name: string }>;
    shortDesc: Array<{ slug: string; name: string }>;
    missingImage: Array<{ slug: string; name: string }>;
    storesMissingTagline: Array<{ slug: string; name: string }>;
  };
}

interface DigestPayload {
  summary: string;
  priorities: string[];
  smsNote: string;
  seoNote: string;
  model?: string;
  usedAi?: boolean;
}

export function AdminAiOpsDigestPanel({ lang }: { lang: 'ne' | 'en' }) {
  const [audit, setAudit] = useState<SeoAuditPayload | null>(null);
  const [digest, setDigest] = useState<DigestPayload | null>(null);
  const [loadingAudit, setLoadingAudit] = useState(false);
  const [loadingDigest, setLoadingDigest] = useState(false);

  const num = (v: number) => (lang === 'ne' ? toNepaliDigits(v) : String(v));

  const runSeoAudit = async () => {
    setLoadingAudit(true);
    try {
      const r = await apiFetch<SeoAuditPayload>('/api/admin/seo-audit');
      if (r.ok && r.data) {
        setAudit(r.data);
      } else {
        toast.error(r.error || (lang === 'ne' ? 'SEO अडिट लोड हुन सकेन।' : 'Failed to run SEO audit.'));
      }
    } finally {
      setLoadingAudit(false);
    }
  };

  const runAiDigest = async () => {
    setLoadingDigest(true);
    try {
      const r = await apiFetch<{ digest: DigestPayload; audit: SeoAuditPayload }>('/api/admin/ai-ops-digest', {
        method: 'POST',
        body: JSON.stringify({ language: lang }),
      });
      if (r.ok && r.data) {
        setDigest(r.data.digest);
        setAudit(r.data.audit);
      } else {
        toast.error(r.error || (lang === 'ne' ? 'AI सारांश तयार हुन सकेन।' : 'Failed to generate AI digest.'));
      }
    } finally {
      setLoadingDigest(false);
    }
  };

  return (
    <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold text-sm text-[#18181B] flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#0F6B46]" />
            <span>{lang === 'ne' ? 'SEO अडिटर र AI दैनिक सारांश' : 'SEO Auditor & AI Ops Digest'}</span>
          </h2>
          <p className="text-xs text-[#4B5563] mt-0.5">
            {lang === 'ne'
              ? 'प्रकाशित उत्पादन/पसलका वास्तविक SEO कमी, २४ घण्टाको SMS स्थिति, र प्राथमिकता कार्यहरू हेर्नुहोस्।'
              : 'Inspect real SEO metadata gaps, 24h SMS delivery/holds, and prioritized operational actions.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" variant="outline" disabled={loadingAudit} onClick={runSeoAudit}>
            <FileSearch className={`w-3.5 h-3.5 mr-1.5 ${loadingAudit ? 'animate-pulse' : ''}`} />
            {lang === 'ne' ? 'SEO जाँच' : 'Run SEO Audit'}
          </Button>
          <Button type="button" size="sm" disabled={loadingDigest} onClick={runAiDigest}>
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loadingDigest ? 'animate-spin' : ''}`} />
            {loadingDigest
              ? lang === 'ne'
                ? 'तयार हुँदैछ...'
                : 'Generating...'
              : lang === 'ne'
              ? 'AI सारांश निकाल्नुहोस्'
              : 'Generate AI Briefing'}
          </Button>
        </div>
      </div>

      {digest && (
        <div className="rounded-lg border border-[#0F6B46]/20 bg-[#0F6B46]/[0.04] p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold text-[#0C2E22]">
              {lang === 'ne' ? 'प्रशासनिक सारांश' : 'Executive Summary'}
            </p>
            <span className="text-[11px] text-[#4B5563]">
              {digest.usedAi ? `AI (${digest.model || 'gemini'})` : lang === 'ne' ? 'आधारभूत तथ्याङ्क' : 'Rule-based'}
            </span>
          </div>
          <p className="text-[#1F2937] leading-relaxed">{digest.summary}</p>
          {digest.priorities.length > 0 && (
            <ul className="space-y-1 text-[#18181B]">
              {digest.priorities.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#0F6B46] shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <div className="rounded-md bg-white border border-[#E5E7EB] p-2.5">
              <p className="font-semibold text-[#18181B] mb-0.5">
                {lang === 'ne' ? 'SMS स्थिति' : 'SMS Hygiene'}
              </p>
              <p className="text-[#4B5563] leading-snug">{digest.smsNote}</p>
            </div>
            <div className="rounded-md bg-white border border-[#E5E7EB] p-2.5">
              <p className="font-semibold text-[#18181B] mb-0.5">
                {lang === 'ne' ? 'SEO टिप्पणी' : 'SEO Note'}
              </p>
              <p className="text-[#4B5563] leading-snug">{digest.seoNote}</p>
            </div>
          </div>
        </div>
      )}

      {audit && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
            {[
              {
                label: lang === 'ne' ? 'SEO शीर्षक छैन' : 'No SEO Title',
                value: audit.issues.missingSeoTitleCount,
              },
              {
                label: lang === 'ne' ? 'SEO विवरण छैन' : 'No SEO Desc',
                value: audit.issues.missingSeoDescCount,
              },
              {
                label: lang === 'ne' ? 'छोटो विवरण' : 'Short Desc',
                value: audit.issues.shortDescCount,
              },
              {
                label: lang === 'ne' ? 'फोटो नभएको' : 'No Image',
                value: audit.issues.missingImageCount,
              },
              {
                label: lang === 'ne' ? 'अङ्ग्रेजी नाम छैन' : 'No EN Name',
                value: audit.issues.missingEnglishNameCount,
              },
              {
                label: lang === 'ne' ? 'परिचय नभएको पसल' : 'Stores No Intro',
                value: audit.issues.storesMissingTaglineCount,
              },
            ].map((m) => (
              <div
                key={m.label}
                className={`rounded-lg border p-2.5 ${
                  m.value > 0 ? 'border-amber-200 bg-amber-50/70' : 'border-[#E5E7EB] bg-[#FAFAFA]'
                }`}
              >
                <p className="text-[11px] text-[#4B5563] leading-tight">{m.label}</p>
                <p className={`text-base font-bold tabular-nums mt-0.5 ${m.value > 0 ? 'text-amber-800' : 'text-[#0F6B46]'}`}>
                  {num(m.value)}
                </p>
              </div>
            ))}
          </div>

          {(audit.samples.missingSeoTitle.length > 0 || audit.samples.storesMissingTagline.length > 0) && (
            <div className="flex items-start gap-2 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-xs text-[#374151]">
              <TriangleAlert className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-0.5 min-w-0">
                {audit.samples.missingSeoTitle.length > 0 && (
                  <p className="truncate">
                    <strong>{lang === 'ne' ? 'SEO शीर्षक थप्नुपर्ने:' : 'Missing SEO title:'}</strong>{' '}
                    {audit.samples.missingSeoTitle.map((x) => x.name).join(', ')}
                  </p>
                )}
                {audit.samples.storesMissingTagline.length > 0 && (
                  <p className="truncate">
                    <strong>{lang === 'ne' ? 'परिचय थप्नुपर्ने पसल:' : 'Stores missing tagline:'}</strong>{' '}
                    {audit.samples.storesMissingTagline.map((x) => x.name).join(', ')}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
