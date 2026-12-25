import { useMemo, useState } from 'react';
import { ExternalLink, Search, Sparkles, X } from 'lucide-react';
import {
  AMPIS_COMMODITIES,
  AMPIS_COMMODITIES_URL,
  AMPIS_GROUP_LABELS,
  AMPIS_SOURCE_URL,
  type AmpisCommodity,
  type AmpisGroupKey,
} from '../../../shared/ampis-commodities';
import { scoreSmartMatch } from '../../../shared/smart-search';
import { toNepaliDigits } from '../../lib/bs-date';
import { Input } from '../ui/input';

interface AmpisCommodityPickerModalProps {
  open: boolean;
  lang: 'ne' | 'en';
  onClose: () => void;
  onSelect: (item: AmpisCommodity) => void;
}

const GROUP_KEYS: Array<'all' | AmpisGroupKey> = [
  'all',
  'vegetables',
  'fruits',
  'spices',
  'dairy',
  'fish',
  'meat',
];

export function AmpisCommodityPickerModal({
  open,
  lang,
  onClose,
  onSelect,
}: AmpisCommodityPickerModalProps) {
  const [search, setSearch] = useState('');
  const [group, setGroup] = useState<'all' | AmpisGroupKey>('all');

  const filtered = useMemo(() => {
    const q = search.trim();
    const base = group === 'all' ? AMPIS_COMMODITIES : AMPIS_COMMODITIES.filter((c) => c.group === group);
    if (!q) return base;
    return base
      .map((item) => ({
        item,
        score: scoreSmartMatch(q, [
          { text: item.name_ne, weight: 1.6 },
          { text: item.code, weight: 1.4 },
          { text: `amp-${item.code}`, weight: 1.2 },
          { text: AMPIS_GROUP_LABELS[item.group].ne, weight: 0.7 },
          { text: AMPIS_GROUP_LABELS[item.group].en, weight: 0.7 },
        ]),
      }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((x) => x.item);
  }, [search, group]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white border border-[#E5E7EB] rounded-2xl w-full max-w-2xl max-h-[85vh] flex flex-col shadow-xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#F3F4F6] flex items-start justify-between gap-3">
          <div className="space-y-1">
            <h3 className="font-semibold text-sm text-[#18181B] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#0F6B46]" />
              {lang === 'ne'
                ? 'सरकारी कृषि उपज सूची (कोड सहित — १ ट्यापमा भर्नुहोस्)'
                : 'Official Agri Commodity List (With Codes — 1-Tap Fill)'}
            </h3>
            <p className="text-xs text-[#4B5563]">
              {lang === 'ne'
                ? `स्रोत: कृषि विभाग, AMPIS Nepal (${toNepaliDigits(AMPIS_COMMODITIES.length)} वस्तु)। छान्दा नाम, SKU कोड र एकाइ स्वतः भरिन्छ।`
                : `Source: Dept. of Agriculture, AMPIS Nepal (${AMPIS_COMMODITIES.length} items). Auto-fills name, SKU code & unit.`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[#4B5563] hover:bg-[#FAFAFA] cursor-pointer shrink-0"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search + Group Filters */}
        <div className="p-4 border-b border-[#F3F4F6] space-y-3 bg-[#FAFAFA]/60">
          <div className="relative">
            <Search className="w-4 h-4 text-[#4B5563] absolute left-3 top-2.5" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                lang === 'ne'
                  ? 'खोज्नुहोस्: जस्तै golbheda, आलु, tomato, aduwa, घ्यु, 101.1...'
                  : 'Search: tomato, alu, golbheda, ginger, ghee, 101.1...'
              }
              className="pl-9 h-9 text-xs bg-white"
              autoFocus
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {GROUP_KEYS.map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setGroup(key)}
                className={`px-2.5 py-1 rounded-full text-xs font-medium border cursor-pointer transition-colors ${
                  group === key
                    ? 'bg-[#0F6B46] text-white border-[#0F6B46]'
                    : 'bg-white text-[#1F2937] border-[#E5E7EB] hover:border-[#0F6B46]'
                }`}
              >
                {key === 'all'
                  ? lang === 'ne'
                    ? `सबै (${toNepaliDigits(AMPIS_COMMODITIES.length)})`
                    : `All (${AMPIS_COMMODITIES.length})`
                  : lang === 'ne'
                  ? AMPIS_GROUP_LABELS[key].ne
                  : AMPIS_GROUP_LABELS[key].en}
              </button>
            ))}
          </div>
        </div>

        {/* Results */}
        <div className="flex-1 overflow-y-auto divide-y divide-[#F3F4F6]">
          {filtered.length === 0 ? (
            <div className="py-12 px-4 text-center text-sm text-[#4B5563]">
              {lang === 'ne'
                ? 'खोज अनुसार कुनै कृषि उपज भेटिएन। अर्को शब्दले खोज्नुहोस्।'
                : 'No matching commodity found.'}
            </div>
          ) : (
            filtered.map((item) => (
              <button
                key={item.code}
                type="button"
                onClick={() => {
                  onSelect(item);
                  onClose();
                }}
                className="w-full px-5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[#FAFAFA] cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-[#F3F4F6] text-[#0F6B46] shrink-0">
                    {item.code}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#18181B] truncate">{item.name_ne}</p>
                    <p className="text-[13px] text-[#4B5563]">
                      {lang === 'ne' ? AMPIS_GROUP_LABELS[item.group].ne : AMPIS_GROUP_LABELS[item.group].en}
                      {' · '}
                      {lang === 'ne' ? item.unit_ne : item.unit_en}
                    </p>
                  </div>
                </div>
                <span className="text-xs font-medium text-[#0F6B46] shrink-0">
                  {lang === 'ne' ? 'छान्नुहोस्' : 'Select'}
                </span>
              </button>
            ))
          )}
        </div>

        {/* Footer attribution & safe live price links */}
        <div className="px-5 py-3 border-t border-[#F3F4F6] bg-[#FAFAFA] flex flex-wrap items-center justify-between gap-2 text-xs text-[#1F2937]">
          <a
            href={AMPIS_COMMODITIES_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[#4B5563] hover:text-[#0F6B46] hover:underline"
          >
            <span>{lang === 'ne' ? 'आधिकारिक सूची (ampis.gov.np)' : 'Official list (ampis.gov.np)'}</span>
            <ExternalLink className="w-3 h-3" />
          </a>
          <a
            href={AMPIS_SOURCE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-[#0F6B46] hover:underline"
          >
            <span>{lang === 'ne' ? 'आजको सरकारी थोक बजारभाउ हेर्नुहोस्' : 'Check Today’s Govt Wholesale Price'}</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>
    </div>
  );
}
