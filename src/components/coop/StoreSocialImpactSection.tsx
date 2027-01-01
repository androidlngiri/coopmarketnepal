import { useEffect, useState } from 'react';
import { Calendar, HeartHandshake, MapPin, Users } from 'lucide-react';
import {
  getSocialShareCode,
  resolveDisplaySocialCategory,
  type PublicSocialContribution,
  type SocialImpactSummary,
} from '../../../shared/social-impact';
import { formatDateBS, toNepaliDigits } from '../../lib/bs-date';
import { apiFetch } from '../../lib/utils';

interface Props {
  slug: string;
  lang: 'ne' | 'en';
  onNavigate: (path: string) => void;
}

export function StoreSocialImpactSection({ slug, lang, onNavigate }: Props) {
  const [items, setItems] = useState<PublicSocialContribution[]>([]);
  const [summary, setSummary] = useState<SocialImpactSummary | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    apiFetch<{ items: PublicSocialContribution[]; summary: SocialImpactSummary }>(
      `/api/public/cooperatives/${encodeURIComponent(slug)}/social-impact`
    )
      .then((res) => {
        if (!active) return;
        if (res.ok) {
          setItems(res.data.items || []);
          setSummary(res.data.summary || null);
        }
      })
      .finally(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  if (!loaded || items.length === 0) return null;

  return (
    <section className="mt-8">
      <div className="bg-white rounded-2xl border border-[#E5E7EB] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <HeartHandshake className="w-5 h-5 text-[#0F6B46]" />
              <h2 className="text-lg sm:text-xl font-bold text-[#18181B]">
                {lang === 'ne' ? 'हाम्रो सामाजिक योगदान' : 'Community Contributions'}
              </h2>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#F3F4F6] text-[#374151]">
                {lang === 'ne' ? 'स्व-घोषित' : 'Self-Reported'}
              </span>
            </div>
            {summary && (
              <p className="text-xs sm:text-sm text-[#4B5563]">
                {lang === 'ne'
                  ? `कुल ${toNepaliDigits(summary.total_activities)} कार्यक्रम · ${toNepaliDigits(summary.total_beneficiaries)} अनुमानित लाभान्वित`
                  : `${summary.total_activities} activities · ${summary.total_beneficiaries} est. beneficiaries`}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/social-impact')}
            className="text-xs sm:text-sm font-semibold text-[#0F6B46] hover:underline self-start sm:self-auto cursor-pointer"
          >
            {lang === 'ne' ? 'सबै सहकारी योगदान हेर्नुहोस् →' : 'Explore all social impact →'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.slice(0, 6).map((item) => {
            const cat = resolveDisplaySocialCategory(item.category, item.title);
            const cover = item.poster_banner_url || item.photos?.[0] || '';
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(`/si/${encodeURIComponent(getSocialShareCode(item.id))}`)}
                className="text-left rounded-xl border border-[#E5E7EB] overflow-hidden bg-[#FAFAFA] hover:border-[#0F6B46]/50 transition-colors flex flex-col cursor-pointer"
              >
                {cover && (
                  <img
                    src={cover}
                    alt={item.title}
                    className="w-full h-36 object-cover"
                    loading="lazy"
                  />
                )}
                <div className="p-3.5 space-y-2 flex-1 flex flex-col">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className="text-[10px] font-semibold px-2 py-0.5 rounded-full border"
                      style={{ color: cat.color, backgroundColor: cat.bg, borderColor: cat.border }}
                    >
                      {lang === 'ne' ? cat.shortNe : cat.shortEn}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-[#18181B] leading-snug">{item.title}</h3>
                  <p className="text-xs text-[#4B5563] line-clamp-2 flex-1">{item.description}</p>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#4B5563] pt-1">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3 h-3" />
                      {formatDateBS(item.activity_date, lang)}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3 h-3" />
                      {item.venue ? `${item.venue}, ${item.district}` : item.district}
                    </span>
                    {item.beneficiaries_count != null && item.beneficiaries_count > 0 && (
                      <span className="inline-flex items-center gap-1 font-medium text-[#0F6B46]">
                        <Users className="w-3 h-3" />
                        {lang === 'ne' ? toNepaliDigits(item.beneficiaries_count) : item.beneficiaries_count}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
