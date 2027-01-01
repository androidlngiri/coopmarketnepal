import { useState } from 'react';
import { ArrowRight, CheckCircle2, ChevronDown, ChevronUp, Circle, Rocket } from 'lucide-react';
import { getOrgTypeDef, isHomeProducerRecord } from '../../../shared/organization-types';
import { toNepaliDigits } from '../../lib/bs-date';
import { Button } from '../ui/button';

interface DashboardLaunchChecklistProps {
  lang: 'ne' | 'en';
  coop: Record<string, unknown>;
  store?: Record<string, unknown>;
  productStats?: Record<string, number>;
  documentsCount: number;
  onNavigateTab: (tab: 'profile' | 'store_builder' | 'products', focusElementId?: string) => void;
}

export function DashboardLaunchChecklist({
  lang,
  coop,
  store,
  productStats,
  documentsCount,
  onNavigateTab,
}: DashboardLaunchChecklistProps) {
  const [showOptional, setShowOptional] = useState(false);
  const orgDef = getOrgTypeDef(String(coop.cooperative_type || 'other'));
  const orgMeta =
    coop.org_metadata_json && typeof coop.org_metadata_json === 'object'
      ? (coop.org_metadata_json as Record<string, unknown>)
      : {};
  const isHomeSeller = isHomeProducerRecord({
    cooperative_type: String(coop.cooperative_type || ''),
    org_metadata_json: orgMeta,
  }) && !String(coop.registration_number || '').trim();

  const storeLogo = String(store?.logo_url || coop.logo_url || '');
  const hasCustomLogo = Boolean(storeLogo && storeLogo !== '/images/hero-nepal-cooperative.jpg');
  const otpVerified = String(coop.status || '') !== 'pending_otp';

  const categoryConfirmed =
    orgMeta.onboardingFlow !== 'name_phone_otp' ||
    Boolean(orgMeta.categoryConfirmed) ||
    String(coop.cooperative_type || 'other') !== 'other';

  const hasCoreIdentity = Boolean(
    categoryConfirmed &&
      String(coop.province || '').trim() &&
      String(coop.district || '').trim() &&
      String(coop.municipality || '').trim() &&
      String(coop.authorized_rep_name || '').trim()
  );

  const hasLegalDocOrPan = orgDef.requiresFormalReg
    ? Boolean(coop.registration_number && documentsCount > 0)
    : Boolean(documentsCount > 0 || coop.pan_vat_number || coop.registration_number);
  const hasOutreachAndCapacity = Boolean(
    coop.production_capacity || coop.products_summary || coop.website_url || coop.facebook_url
  );
  const hasProducts = Number(productStats?.total_products || 0) > 0;

  const essentialItems = [
    {
      id: 'otp',
      done: otpVerified,
      titleNe: 'मोबाइल नम्बर (OTP) प्रमाणित',
      titleEn: 'Mobile Number (OTP) Verified',
      descNe: otpVerified
        ? 'तपाईंको सम्पर्क मोबाइल प्रमाणित भइसकेको छ।'
        : 'माथि दिइएको फारमबाट ६-अंकको OTP प्रमाणित गर्नुहोस्।',
      descEn: otpVerified
        ? 'Your mobile contact is verified.'
        : 'Enter the 6-digit OTP in the banner above to continue.',
      actionLabelNe: '',
      actionLabelEn: '',
      onAction: undefined,
    },
    {
      id: 'core_identity',
      done: hasCoreIdentity,
      titleNe: isHomeSeller ? 'मेरो ठेगाना र नाम (आवश्यक)' : 'संस्थाको वर्ग र ठेगाना (आवश्यक)',
      titleEn: isHomeSeller ? 'Your Location & Name (Required)' : 'Category & Address (Required)',
      descNe: hasCoreIdentity
        ? isHomeSeller
          ? 'तपाईंको ठेगाना र सम्पर्क विवरण पूरा भइसकेको छ।'
          : 'संस्थाको प्रकार, ठेगाना र सम्पर्क व्यक्ति पूरा भइसकेको छ।'
        : isHomeSeller
        ? 'ग्राहकले नजिकबाट चिन्न जिल्ला, पालिका र आफ्नो नाम छान्नुहोस् — दर्ता नं. अनिवार्य छैन।'
        : 'पसल तुरुन्त लाइभ गर्न प्रकार, जिल्ला/पालिका र सम्पर्क व्यक्ति छान्नुहोस् — एडमिन स्वीकृति कुर्नुपर्दैन।',
      descEn: hasCoreIdentity
        ? 'Category, address, and contact person details are saved.'
        : isHomeSeller
        ? 'Pick your district, municipality, and name — no registration number required.'
        : 'Pick your organization type, address, and contact person.',
      actionLabelNe: hasCoreIdentity ? 'सम्पादन' : 'पूरा गर्नुहोस्',
      actionLabelEn: hasCoreIdentity ? 'Edit' : 'Complete',
      onAction: () => onNavigateTab('profile', 'org-core-identity'),
    },
    {
      id: 'products',
      done: hasProducts,
      titleNe: 'पहिलो उत्पादन / सेवा थप्नुहोस्',
      titleEn: 'Add Your First Product',
      descNe: 'फोटो वा नाम + मूल्य मात्र हालेर १ मिनेटमा पहिलो उत्पादन राख्नुहोस्।',
      descEn: 'Add your first item with just photo or name + price.',
      actionLabelNe: hasProducts ? 'हेर्नुहोस्' : 'थप्नुहोस्',
      actionLabelEn: hasProducts ? 'View' : 'Add Product',
      onAction: () => onNavigateTab('products'),
    },
  ];

  const optionalItems = [
    {
      id: 'logo',
      done: hasCustomLogo,
      titleNe: 'लोगो र पसल स्वरूप',
      titleEn: 'Logo & Store Theme',
      descNe: 'ग्राहक विश्वासका लागि आफ्नै लोगो र ब्यानर थप्नुहोस्।',
      descEn: 'Add your own logo and banner photo.',
      actionLabelNe: hasCustomLogo ? 'सम्पादन' : 'थप्नुहोस्',
      actionLabelEn: hasCustomLogo ? 'Edit' : 'Add Logo',
      onAction: () => onNavigateTab('store_builder'),
    },
    {
      id: 'docs',
      done: hasLegalDocOrPan,
      titleNe: orgDef.requiresFormalReg ? 'दर्ता प्रमाणपत्र / PAN' : 'PAN / समूह प्रमाणपत्र (ऐच्छिक)',
      titleEn: orgDef.requiresFormalReg ? 'Registration / PAN Certificate' : 'PAN / Group Proof (Optional)',
      descNe: 'विश्वसनीयता र छिटो प्रमाणीकरणका लागि कागजात अपलोड गर्न सक्नुहुन्छ।',
      descEn: 'Upload certificate or PAN to boost buyer trust.',
      actionLabelNe: hasLegalDocOrPan ? 'हेर्नुहोस्' : 'अपलोड',
      actionLabelEn: hasLegalDocOrPan ? 'Manage' : 'Upload',
      onAction: () => onNavigateTab('profile', 'org-verification-docs'),
    },
    {
      id: 'outreach',
      done: hasOutreachAndCapacity,
      titleNe: 'उत्पादन क्षमता र सोसल लिंक',
      titleEn: 'Supply Capacity & Social Links',
      descNe: 'B2B क्रेताहरूका लागि WhatsApp/Facebook लिंक र क्षमता थप्नुहोस्।',
      descEn: 'Optional links and capacity for wholesale buyers.',
      actionLabelNe: hasOutreachAndCapacity ? 'सम्पादन' : 'थप्नुहोस्',
      actionLabelEn: hasOutreachAndCapacity ? 'Edit' : 'Add Details',
      onAction: () => onNavigateTab('store_builder', 'org-outreach-profile'),
    },
  ];

  const essentialDoneCount = essentialItems.filter((i) => i.done).length;
  const optionalDoneCount = optionalItems.filter((i) => i.done).length;
  const allEssentialDone = essentialDoneCount === essentialItems.length;
  const allDone = allEssentialDone && optionalDoneCount === optionalItems.length;
  if (allDone && String(coop.status) === 'approved') {
    return null;
  }

  const pct = Math.round((essentialDoneCount / essentialItems.length) * 100);

  return (
    <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-[#0C2E22] text-white flex items-center justify-center shrink-0">
            <Rocket className="w-4 h-4" />
          </div>
          <div>
            <h2 className="font-semibold text-sm text-[#18181B]">
              {lang === 'ne' ? 'पसल सुरुवातका ३ मुख्य चरण' : '3 Essential Steps to Go Live'}
            </h2>
            <p className="text-xs text-[#1F2937]">
              {allEssentialDone
                ? lang === 'ne'
                  ? 'मुख्य चरणहरू पूरा भयो! चाहेमा तलबाट पसललाई अझ राम्रो बनाउनुहोस्।'
                  : 'All essentials complete! Polish your store anytime below.'
                : lang === 'ne'
                ? 'कम भन्दा कम चरणमा पसल तयार पारी बिक्री सुरु गर्नुहोस्।'
                : 'Launch fast with minimal steps — extra profile details are optional.'}
            </p>
          </div>
        </div>
        <div className="text-right tabular-nums">
          <p className="text-xs font-bold text-[#18181B]">
            {lang === 'ne'
              ? `${toNepaliDigits(essentialDoneCount)} / ${toNepaliDigits(essentialItems.length)} मुख्य पूरा`
              : `${essentialDoneCount} / ${essentialItems.length} Essential`}
          </p>
          <div className="w-28 h-1.5 rounded-full bg-[#F3F4F6] overflow-hidden mt-1">
            <div className="h-full bg-[#0F6B46] transition-all duration-300" style={{ width: `${pct}%` }} />
          </div>
        </div>
      </div>

      <div className="divide-y divide-[#F3F4F6] border-t border-[#F3F4F6]">
        {essentialItems.map((item) => (
          <div key={item.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              {item.done ? (
                <CheckCircle2 className="w-4 h-4 text-[#0F6B46] shrink-0 mt-0.5" />
              ) : (
                <Circle className="w-4 h-4 text-[#4B5563] shrink-0 mt-0.5" />
              )}
              <div className="min-w-0">
                <p className={`text-xs font-semibold ${item.done ? 'text-[#1F2937] line-through' : 'text-[#18181B]'}`}>
                  {lang === 'ne' ? item.titleNe : item.titleEn}
                </p>
                <p className="text-xs text-[#4B5563] leading-relaxed">
                  {lang === 'ne' ? item.descNe : item.descEn}
                </p>
              </div>
            </div>
            {item.onAction && (
              <Button
                type="button"
                size="sm"
                variant={item.done ? 'outline' : 'secondary'}
                onClick={item.onAction}
                className="whitespace-nowrap shrink-0 h-8 text-xs"
              >
                <span>{lang === 'ne' ? item.actionLabelNe : item.actionLabelEn}</span>
                <ArrowRight className="w-3 h-3" />
              </Button>
            )}
          </div>
        ))}
      </div>

      <div className="pt-2 border-t border-[#F3F4F6]">
        <button
          type="button"
          onClick={() => setShowOptional((v) => !v)}
          className="w-full flex items-center justify-between text-xs font-semibold text-[#1F2937] hover:text-[#18181B] py-1 cursor-pointer"
        >
          <span>
            {lang === 'ne'
              ? `स्टोरलाई अझ राम्रो बनाउनुहोस् (ऐच्छिक · ${toNepaliDigits(optionalDoneCount)}/${toNepaliDigits(optionalItems.length)})`
              : `Improve Your Store (Optional · ${optionalDoneCount}/${optionalItems.length})`}
          </span>
          {showOptional ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        {showOptional && (
          <div className="divide-y divide-[#F3F4F6] mt-2">
            {optionalItems.map((item) => (
              <div key={item.id} className="py-2 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  {item.done ? (
                    <CheckCircle2 className="w-4 h-4 text-[#0F6B46] shrink-0 mt-0.5" />
                  ) : (
                    <Circle className="w-4 h-4 text-[#4B5563] shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <p className={`text-xs font-medium ${item.done ? 'text-[#1F2937] line-through' : 'text-[#18181B]'}`}>
                      {lang === 'ne' ? item.titleNe : item.titleEn}
                    </p>
                    <p className="text-[13px] text-[#4B5563]">{lang === 'ne' ? item.descNe : item.descEn}</p>
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={item.onAction}
                  className="whitespace-nowrap shrink-0 h-7 text-xs"
                >
                  <span>{lang === 'ne' ? item.actionLabelNe : item.actionLabelEn}</span>
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
