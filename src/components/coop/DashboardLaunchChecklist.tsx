import { ArrowRight, CheckCircle2, Circle, Rocket } from 'lucide-react';
import { getOrgTypeDef } from '../../../shared/organization-types';
import { toNepaliDigits } from '../../lib/bs-date';
import { Button } from '../ui/button';

interface DashboardLaunchChecklistProps {
  lang: 'ne' | 'en';
  coop: Record<string, unknown>;
  store?: Record<string, unknown>;
  productStats?: Record<string, number>;
  documentsCount: number;
  onNavigateTab: (tab: 'store_builder' | 'products', focusElementId?: string) => void;
}

export function DashboardLaunchChecklist({
  lang,
  coop,
  store,
  productStats,
  documentsCount,
  onNavigateTab,
}: DashboardLaunchChecklistProps) {
  const orgDef = getOrgTypeDef(String(coop.cooperative_type || 'other'));
  const orgMeta =
    coop.org_metadata_json && typeof coop.org_metadata_json === 'object'
      ? (coop.org_metadata_json as Record<string, unknown>)
      : {};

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

  const items = [
    {
      id: 'otp',
      done: otpVerified,
      titleNe: 'मोबाइल नम्बर (OTP) प्रमाणित',
      titleEn: 'Mobile Number (OTP) Verified',
      descNe: otpVerified
        ? 'तपाईंको सम्पर्क मोबाइल प्रमाणित भइसकेको छ।'
        : 'माथि दिइएको फारमबाट ६-अंकको OTP प्रमाणित गर्नुहोस्।',
      descEn: otpVerified
        ? 'Your mobile contact is verified via SMS OTP.'
        : 'Enter the 6-digit OTP in the banner above to continue.',
      actionLabelNe: '',
      actionLabelEn: '',
      onAction: undefined,
    },
    {
      id: 'core_identity',
      done: hasCoreIdentity,
      titleNe: 'संस्थाको वर्ग, ठेगाना र सम्पर्क व्यक्ति (स्वीकृतिको लागि आवश्यक)',
      titleEn: 'Organization Category, Address & Contact Person (Required)',
      descNe: hasCoreIdentity
        ? 'संस्थाको प्रकार, प्रदेश/जिल्ला/पालिका र सम्पर्क व्यक्ति पूरा भइसकेको छ।'
        : 'सुपर एडमिन स्वीकृतिको लागि संस्थाको प्रकार, ठेगाना र सम्पर्क व्यक्तिको नाम भर्नुहोस्।',
      descEn: hasCoreIdentity
        ? 'Category, full Nepal address, and contact person details are saved.'
        : 'Select your organization type, province/district/municipality, and contact person for approval.',
      actionLabelNe: hasCoreIdentity ? 'सम्पादन' : 'विवरण भर्नुहोस्',
      actionLabelEn: hasCoreIdentity ? 'Edit' : 'Complete Now',
      onAction: () => onNavigateTab('store_builder', 'org-core-identity'),
    },
    {
      id: 'logo',
      done: hasCustomLogo,
      titleNe: 'संस्थाको लोगो र पसल स्वरूप अपलोड',
      titleEn: 'Upload Organization Logo & Store Theme',
      descNe: 'ग्राहक विश्वासको लागि संस्थाको लोगो, ब्यानर र रङ छान्नुहोस्।',
      descEn: 'Add your organization logo, banner, and preferred storefront colors.',
      actionLabelNe: hasCustomLogo ? 'सम्पादन' : 'लोगो थप्नुहोस्',
      actionLabelEn: hasCustomLogo ? 'Edit' : 'Add Logo',
      onAction: () => onNavigateTab('store_builder'),
    },
    {
      id: 'docs',
      done: hasLegalDocOrPan,
      titleNe: orgDef.requiresFormalReg
        ? 'दर्ता विवरण र प्रमाणपत्र अपलोड (सिफारिस गरिएको)'
        : 'दर्ता / PAN र प्रमाणपत्र कागजात (ऐच्छिक)',
      titleEn: orgDef.requiresFormalReg
        ? 'Legal Registration Details & Certificate (Recommended)'
        : 'Registration / PAN & Supporting Document (Optional)',
      descNe: orgDef.requiresFormalReg
        ? 'दर्ता नम्बर, निकाय र प्रमाणपत्र स्क्यान अपलोड गरी छिटो प्रमाणीकरण प्राप्त गर्नुहोस्।'
        : 'विश्वसनीयताको लागि PAN वा समूह प्रमाणपत्र स्क्यान अपलोड गर्न सक्नुहुन्छ।',
      descEn: orgDef.requiresFormalReg
        ? 'Add registration number, authority, and certificate scan for faster Super Admin verification.'
        : 'Upload your PAN or local group registration proof to boost buyer trust.',
      actionLabelNe: hasLegalDocOrPan ? 'हेर्नुहोस्' : 'कागजात थप्नुहोस्',
      actionLabelEn: hasLegalDocOrPan ? 'Manage' : 'Add Docs',
      onAction: () => onNavigateTab('store_builder', 'org-verification-docs'),
    },
    {
      id: 'outreach',
      done: hasOutreachAndCapacity,
      titleNe: 'उत्पादन क्षमता र सामाजिक सञ्जाल (WhatsApp / Facebook)',
      titleEn: 'Supply Capacity & Social Outreach Links',
      descNe: 'B2B क्रेताहरूका लागि आपूर्ति क्षमता, मुख्य उत्पादन सारांश र लिंक राख्नुहोस्।',
      descEn: 'Add supply capacity, key products summary, website, and Facebook page.',
      actionLabelNe: hasOutreachAndCapacity ? 'सम्पादन' : 'विवरण भर्नुहोस्',
      actionLabelEn: hasOutreachAndCapacity ? 'Edit' : 'Add Details',
      onAction: () => onNavigateTab('store_builder', 'org-outreach-profile'),
    },
    {
      id: 'products',
      done: hasProducts,
      titleNe: 'पहिलो उत्पादन वा सेवा थप्नुहोस्',
      titleEn: 'Add Your First Product or Service',
      descNe: 'म्यानुअल वा AI सहायकको मद्दतले पहिलो उत्पादन मस्यौदा तयार गर्नुहोस्।',
      descEn: 'Create your first listing manually or with the AI Product Assistant.',
      actionLabelNe: hasProducts ? 'उत्पादन हेर्नुहोस्' : 'उत्पादन थप्नुहोस्',
      actionLabelEn: hasProducts ? 'View Catalog' : 'Add Product',
      onAction: () => onNavigateTab('products'),
    },
  ];

  const completedCount = items.filter((i) => i.done).length;
  const allDone = completedCount === items.length;
  if (allDone && String(coop.status) === 'approved') {
    return null;
  }

  const pct = Math.round((completedCount / items.length) * 100);

  return (
    <div className="bg-white border border-[#D2DFD7] rounded-xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-[#0C2E22] text-white flex items-center justify-center shrink-0">
            <Rocket className="w-4 h-4" />
          </div>
          <div>
            <h2 className="font-semibold text-sm text-[#0C2A1E]">
              {lang === 'ne' ? 'पसल सुरुवात तयारी सूची (Launch Checklist)' : 'Organization Launch Checklist'}
            </h2>
            <p className="text-xs text-[#284035]">
              {lang === 'ne'
                ? 'नाम र OTP बाट खाता तयार भइसकेको छ — अब तलका चरणहरू पूरा गरी पसल प्रकाशित गर्नुहोस्।'
                : 'Your account is active via Name & OTP — complete these steps to get approved and launch.'}
            </p>
          </div>
        </div>
        <div className="text-right tabular-nums">
          <p className="text-xs font-bold text-[#0C2A1E]">
            {lang === 'ne'
              ? `${toNepaliDigits(completedCount)} / ${toNepaliDigits(items.length)} पूरा`
              : `${completedCount} / ${items.length} Completed`}
          </p>
          <div className="w-28 h-1.5 rounded-full bg-[#E8EFEA] overflow-hidden mt-1">
            <div
              className="h-full bg-[#0F6B46] transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      </div>

      <div className="divide-y divide-[#E8EFEA] border-t border-[#E8EFEA]">
        {items.map((item) => (
          <div key={item.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              {item.done ? (
                <CheckCircle2 className="w-4 h-4 text-[#0F6B46] shrink-0 mt-0.5" />
              ) : (
                <Circle className="w-4 h-4 text-[#496257] shrink-0 mt-0.5" />
              )}
              <div className="min-w-0">
                <p className={`text-xs font-semibold ${item.done ? 'text-[#284035] line-through' : 'text-[#0C2A1E]'}`}>
                  {lang === 'ne' ? item.titleNe : item.titleEn}
                </p>
                <p className="text-xs text-[#496257] leading-relaxed">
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
    </div>
  );
}
