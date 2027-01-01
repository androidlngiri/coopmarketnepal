import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileCheck2,
  KeyRound,
  Loader2,
  Pencil,
  ScanLine,
  Trash2,
  Upload,
} from 'lucide-react';
import { getOrgTypeDef, isHomeProducerType, PRIMARY_ORG_TYPES } from '../../../shared/organization-types';
import {
  adStringToBsString,
  bsStringToAdString,
  formatDateBS,
  getMunicipalitiesForDistrict,
  NEPAL_PROVINCES,
  parseBsDateInput,
} from '../../lib/bs-date';
import { COOP_TYPES } from '../../lib/i18n';
import { validateNewPassword } from '../../lib/password-policy';
import { apiFetch } from '../../lib/utils';
import { Button } from '../ui/button';
import { Input, Select } from '../ui/input';
import { NepaliInput } from '../ui/nepali-input';
import { toast } from 'sonner';

interface CoopDocumentRecord {
  id: string;
  document_type: string;
  file_name: string;
  file_url: string;
  file_size_bytes: number;
  verified_status: string;
  created_at: string;
}

interface OrgVerificationAndDocsPanelProps {
  lang: 'ne' | 'en';
  coop: Record<string, unknown>;
  isStorePublished: boolean;
  onUpdated: () => Promise<void> | void;
  onSkipToProducts?: () => void;
}

const DOC_TYPE_LABELS: Record<string, { ne: string; en: string }> = {
  registration_certificate: { ne: 'संस्था / समूह दर्ता प्रमाणपत्र', en: 'Registration Certificate' },
  pan_vat_certificate: { ne: 'PAN / VAT प्रमाणपत्र', en: 'PAN / VAT Certificate' },
  authorized_id: { ne: 'प्रतिनिधि परिचयपत्र', en: 'Representative ID' },
  tax_clearance: { ne: 'कर चुक्ता प्रमाणपत्र', en: 'Tax Clearance' },
  other: { ne: 'अन्य कागजात', en: 'Other Document' },
};

export function OrgVerificationAndDocsPanel({
  lang,
  coop,
  isStorePublished,
  onUpdated,
  onSkipToProducts,
}: OrgVerificationAndDocsPanelProps) {
  const initialProv = String(coop.province || '').trim();
  const initialDist = String(coop.district || '').trim();
  const initialMun = String(coop.municipality || '').trim();
  const initialType = String(coop.cooperative_type || 'other');
  const orgDef = getOrgTypeDef(initialType);

  const [coreForm, setCoreForm] = useState({
    cooperativeType: initialType,
    province: initialProv,
    district: initialDist,
    municipality: initialMun,
    wardNumber: String(coop.ward_number || ''),
    toleAddress: String(coop.tole_address || ''),
    authorizedRepName: String(coop.authorized_rep_name || ''),
    authorizedRepDesignation:
      String(coop.authorized_rep_designation || '').trim() ||
      (lang === 'ne' ? orgDef.repTitleNe : orgDef.repTitleEn),
  });
  const [customMunicipality, setCustomMunicipality] = useState(false);
  const [savingCore, setSavingCore] = useState(false);

  const [legalForm, setLegalForm] = useState({
    nameNe: String(coop.name_ne || ''),
    nameEn: String(coop.name_en || ''),
    slug: String(coop.slug || ''),
    registrationNumber: String(coop.registration_number || ''),
    registrationAuthority: String(coop.registration_authority || ''),
    registrationDateAd: coop.registration_date_ad ? String(coop.registration_date_ad).slice(0, 10) : '',
    registrationDateBs: String(coop.registration_date_bs || ''),
    panVatNumber: String(coop.pan_vat_number || ''),
  });
  const [showIdentityNames, setShowIdentityNames] = useState(
    !String(coop.name_ne || '').trim() || !String(coop.name_en || '').trim()
  );
  const [savingLegal, setSavingLegal] = useState(false);

  const hasSavedCoreInitial = Boolean(
    initialProv && initialDist && initialMun && String(coop.authorized_rep_name || '').trim()
  );
  const [showCoreSection, setShowCoreSection] = useState(!hasSavedCoreInitial);
  const [editingCore, setEditingCore] = useState(!hasSavedCoreInitial);
  const [showLegalSection, setShowLegalSection] = useState(false);
  const [editingLegal, setEditingLegal] = useState(false);

  const [showSecurityBox, setShowSecurityBox] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  const [documents, setDocuments] = useState<CoopDocumentRecord[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(true);
  const [docType, setDocType] = useState('registration_certificate');
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [ocrScanning, setOcrScanning] = useState(false);
  const [deletingDocId, setDeletingDocId] = useState<string | null>(null);

  useEffect(() => {
    const prov = String(coop.province || '').trim();
    const dist = String(coop.district || '').trim();
    const mun = String(coop.municipality || '').trim();
    const nextType = String(coop.cooperative_type || 'other');
    const nextDef = getOrgTypeDef(nextType);

    setCoreForm({
      cooperativeType: nextType,
      province: prov,
      district: dist,
      municipality: mun,
      wardNumber: String(coop.ward_number || ''),
      toleAddress: String(coop.tole_address || ''),
      authorizedRepName: String(coop.authorized_rep_name || ''),
      authorizedRepDesignation:
        String(coop.authorized_rep_designation || '').trim() ||
        (lang === 'ne' ? nextDef.repTitleNe : nextDef.repTitleEn),
    });

    if (dist && mun) {
      const munList = getMunicipalitiesForDistrict(dist);
      if (!munList.includes(mun)) {
        setCustomMunicipality(true);
      }
    }

    setLegalForm({
      nameNe: String(coop.name_ne || ''),
      nameEn: String(coop.name_en || ''),
      slug: String(coop.slug || ''),
      registrationNumber: String(coop.registration_number || ''),
      registrationAuthority: String(coop.registration_authority || ''),
      registrationDateAd: coop.registration_date_ad ? String(coop.registration_date_ad).slice(0, 10) : '',
      registrationDateBs: String(coop.registration_date_bs || ''),
      panVatNumber: String(coop.pan_vat_number || ''),
    });
  }, [coop, lang]);

  const districts = coreForm.province ? NEPAL_PROVINCES[coreForm.province]?.districts || [] : [];
  const munList = coreForm.district ? getMunicipalitiesForDistrict(coreForm.district) : [];
  const coreOrgDef = getOrgTypeDef(coreForm.cooperativeType);
  const isHomeSeller = isHomeProducerType(coreForm.cooperativeType) && !String(coop.registration_number || '').trim();

  const coreComplete = Boolean(
    String(coop.province || '').trim() &&
      String(coop.district || '').trim() &&
      String(coop.municipality || '').trim() &&
      String(coop.authorized_rep_name || '').trim()
  );
  const docsComplete = coreOrgDef.requiresFormalReg
    ? Boolean(coop.registration_number && documents.length > 0)
    : Boolean(documents.length > 0 || coop.pan_vat_number || coop.registration_number);

  const loadDocuments = async () => {
    setLoadingDocs(true);
    const res = await apiFetch<{ documents: CoopDocumentRecord[] }>('/api/coop-dashboard/documents');
    setLoadingDocs(false);
    if (res.ok) {
      setDocuments(res.data.documents || []);
    }
  };

  useEffect(() => {
    void loadDocuments();
  }, []);

  const handleSaveCoreIdentity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!coreForm.province) {
      toast.error(lang === 'ne' ? 'कृपया प्रदेश छान्नुहोस्।' : 'Please select your Province.');
      return;
    }
    if (!coreForm.district) {
      toast.error(lang === 'ne' ? 'कृपया जिल्ला छान्नुहोस्।' : 'Please select your District.');
      return;
    }
    if (!coreForm.municipality.trim()) {
      toast.error(
        lang === 'ne'
          ? 'कृपया नगरपालिका वा गाउँपालिका छान्नुहोस् वा लेख्नुहोस्।'
          : 'Please select or enter your Municipality / Rural Municipality.'
      );
      return;
    }
    if (!coreForm.authorizedRepName.trim()) {
      toast.error(
        lang === 'ne' ? 'कृपया सम्पर्क व्यक्तिको नाम प्रविष्ट गर्नुहोस्।' : 'Please enter the contact person name.'
      );
      return;
    }

    setSavingCore(true);
    const res = await apiFetch('/api/coop-dashboard/organization-profile', {
      method: 'PATCH',
      body: JSON.stringify({
        cooperativeType: coreForm.cooperativeType,
        province: coreForm.province,
        district: coreForm.district,
        municipality: coreForm.municipality.trim(),
        wardNumber: coreForm.wardNumber.trim(),
        toleAddress: coreForm.toleAddress.trim(),
        authorizedRepName: coreForm.authorizedRepName.trim(),
        authorizedRepDesignation:
          coreForm.authorizedRepDesignation.trim() ||
          (lang === 'ne' ? coreOrgDef.repTitleNe : coreOrgDef.repTitleEn),
      }),
    });
    setSavingCore(false);

    if (!res.ok) {
      toast.error(res.error || (lang === 'ne' ? 'विवरण सुरक्षित गर्न सकिएन।' : 'Failed to save core details.'));
      return;
    }

    toast.success(
      lang === 'ne'
        ? 'चरण १ सुरक्षित भयो! अब दर्ता विवरण / कागजात हेर्नुहोस् वा सिधै उत्पादन थप्नुहोस्।'
        : 'Step 1 saved! Continue to legal documents or add your first product.'
    );
    setEditingCore(false);
    await onUpdated();
  };

  const handleSaveLegalDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingLegal(true);
    const payload: Record<string, unknown> = {
      nameNe: legalForm.nameNe.trim(),
      nameEn: legalForm.nameEn.trim(),
      registrationNumber: legalForm.registrationNumber.trim(),
      registrationAuthority: legalForm.registrationAuthority.trim(),
      registrationDateAd: legalForm.registrationDateAd.trim(),
      registrationDateBs: legalForm.registrationDateBs.trim(),
      panVatNumber: legalForm.panVatNumber.trim(),
    };
    if (legalForm.slug.trim() && legalForm.slug.trim() !== String(coop.slug || '')) {
      payload.slug = legalForm.slug.trim();
    }

    const res = await apiFetch('/api/coop-dashboard/organization-profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    setSavingLegal(false);
    if (!res.ok) {
      toast.error(res.error || (lang === 'ne' ? 'दर्ता विवरण सुरक्षित गर्न सकिएन।' : 'Failed to update legal details.'));
      return;
    }
    toast.success(lang === 'ne' ? 'दर्ता तथा परिचय विवरण सुरक्षित भयो!' : 'Legal & identity details saved!');
    setEditingLegal(false);
    await onUpdated();
  };

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const passError = validateNewPassword(newPassword, lang);
    if (passError) {
      toast.error(passError);
      return;
    }
    setSavingPassword(true);
    const res = await apiFetch('/api/coop-dashboard/organization-profile', {
      method: 'PATCH',
      body: JSON.stringify({ newPassword }),
    });
    setSavingPassword(false);
    if (!res.ok) {
      toast.error(res.error || (lang === 'ne' ? 'पासवर्ड अद्यावधिक गर्न सकिएन।' : 'Failed to update password.'));
      return;
    }
    setNewPassword('');
    setShowSecurityBox(false);
    toast.success(lang === 'ne' ? 'लगइन पासवर्ड सुरक्षित भयो!' : 'Login password saved!');
  };

  const handleFileUpload = (file?: File, runOcr = false) => {
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      toast.error(lang === 'ne' ? 'फाइल ४ MB भन्दा सानो हुनुपर्छ।' : 'File must be under 4MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      if (!dataUrl) return;

      setUploadingDoc(true);
      const upRes = await apiFetch<{ document: CoopDocumentRecord }>('/api/coop-dashboard/documents', {
        method: 'POST',
        body: JSON.stringify({
          documentType: docType,
          fileName: file.name,
          fileBase64: dataUrl,
        }),
      });
      setUploadingDoc(false);

      if (!upRes.ok) {
        toast.error(upRes.error || (lang === 'ne' ? 'कागजात अपलोड असफल भयो।' : 'Document upload failed.'));
        return;
      }

      toast.success(lang === 'ne' ? 'कागजात सुरक्षित रूपमा अपलोड भयो!' : 'Document uploaded!');
      await loadDocuments();
      await onUpdated();

      if (runOcr && dataUrl.startsWith('data:image/')) {
        setOcrScanning(true);
        const ocrRes = await apiFetch<{
          extracted: {
            name_ne?: string;
            name_en?: string;
            registration_number?: string;
            registration_authority?: string;
            registration_date_ad?: string;
            registration_date_bs?: string;
            pan_vat_number?: string;
          };
        }>('/api/coop-dashboard/documents/ocr', {
          method: 'POST',
          body: JSON.stringify({ imageDataUrl: dataUrl, language: lang }),
        });
        setOcrScanning(false);

        if (ocrRes.ok && ocrRes.data?.extracted) {
          const d = ocrRes.data.extracted;
          const syncedAd =
            d.registration_date_ad || (d.registration_date_bs ? bsStringToAdString(d.registration_date_bs) || '' : '');
          const syncedBs = syncedAd
            ? adStringToBsString(syncedAd, true) || d.registration_date_bs || ''
            : d.registration_date_bs || '';

          setLegalForm((prev) => ({
            ...prev,
            nameNe: d.name_ne || prev.nameNe,
            nameEn: d.name_en || prev.nameEn,
            registrationNumber: d.registration_number || prev.registrationNumber,
            registrationAuthority: d.registration_authority || prev.registrationAuthority,
            registrationDateAd: syncedAd || prev.registrationDateAd,
            registrationDateBs: syncedBs || prev.registrationDateBs,
            panVatNumber: d.pan_vat_number || prev.panVatNumber,
          }));

          toast.success(
            lang === 'ne'
              ? 'प्रमाणपत्र स्क्यान गरी उपलब्ध विवरण भरियो — तल जाँच गरी सुरक्षित गर्नुहोस्!'
              : 'Certificate scanned and fields prefilled — please review and save below!'
          );
        }
      }
    };
    reader.readAsDataURL(file);
  };

  const handleDeleteDoc = async (docId: string) => {
    setDeletingDocId(docId);
    const res = await apiFetch(`/api/coop-dashboard/documents/${docId}`, { method: 'DELETE' });
    setDeletingDocId(null);
    if (!res.ok) {
      toast.error(res.error || (lang === 'ne' ? 'कागजात हटाउन सकिएन।' : 'Could not delete document.'));
      return;
    }
    toast.success(lang === 'ne' ? 'कागजात हटाइयो।' : 'Document removed.');
    await loadDocuments();
    await onUpdated();
  };

  const normalizedSlugPreview = legalForm.slug
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');

  return (
    <div className="space-y-6">
      {/* Compact Step Progress Header */}
      <div className="bg-white border border-[#E5E7EB] rounded-xl p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg sm:text-xl font-bold text-[#18181B]">
              {lang === 'ne' ? 'संस्थाको प्रोफाइल र दर्ता विवरण' : 'Profile & Registration Setup'}
            </h2>
            <p className="text-xs sm:text-sm text-[#4B5563] mt-0.5">
              {isHomeSeller
                ? lang === 'ne'
                  ? 'चरण १ पूरा गरे पुग्छ — दर्ता नम्बर र कागजात घरमै उत्पादन गर्नेका लागि ऐच्छिक छन्।'
                  : 'Complete Step 1 to get started — registration and documents are optional for home sellers.'
                : lang === 'ne'
                ? 'पसल तुरुन्त लाइभ गर्न चरण १ पूरा गर्नुहोस्। “प्रमाणित संस्था” ब्याजका लागि कागजात (चरण २) पछि पनि अपलोड गर्न सक्नुहुन्छ।'
                : 'Complete Step 1 to go live immediately. Upload documents (Step 2) anytime for the Verified Org badge.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
            <a
              href="#org-core-identity"
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border ${
                coreComplete
                  ? 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]'
                  : 'bg-[#0C2E22] text-white border-[#0C2E22]'
              }`}
            >
              {coreComplete && <CheckCircle2 className="w-3.5 h-3.5" />}
              <span>{lang === 'ne' ? '१. ठेगाना र सम्पर्क' : '1. Address & Contact'}</span>
            </a>
            <a
              href="#org-verification-docs"
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border ${
                docsComplete
                  ? 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]'
                  : 'bg-[#FAFAFA] text-[#1F2937] border-[#E5E7EB]'
              }`}
            >
              {docsComplete && <CheckCircle2 className="w-3.5 h-3.5" />}
              <span>
                {lang === 'ne'
                  ? isHomeSeller
                    ? '२. कागजात (ऐच्छिक)'
                    : '२. दर्ता र कागजात'
                  : isHomeSeller
                  ? '2. Docs (Optional)'
                  : '2. Registration & Docs'}
              </span>
            </a>
          </div>
        </div>
      </div>

      {/* STEP 1: Core Identity — Category, Nepal Location & Contact Person */}
      <form
        id="org-core-identity"
        onSubmit={handleSaveCoreIdentity}
        className={`bg-white rounded-xl border p-5 sm:p-6 space-y-5 scroll-mt-20 ${
          !coreComplete ? 'border-[#0F6B46]/50 ring-1 ring-[#0F6B46]/15' : 'border-[#E5E7EB]'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
          <button
            type="button"
            onClick={() => setShowCoreSection((v) => !v)}
            className="flex items-start gap-2 text-left min-w-0 flex-1 cursor-pointer"
          >
            <Building2 className="w-4 h-4 text-[#0F6B46] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <h3 className="text-base font-bold text-[#18181B]">
                {lang === 'ne'
                  ? 'चरण १: वर्ग, ठेगाना र सम्पर्क व्यक्ति'
                  : 'Step 1: Category, Address & Contact Person'}
              </h3>
              <p className="text-xs sm:text-sm text-[#4B5563] mt-0.5 truncate">
                {coreComplete
                  ? [coreForm.district, coreForm.municipality, coreForm.authorizedRepName].filter(Boolean).join(' · ')
                  : lang === 'ne'
                  ? 'ग्राहकले नजिकबाट चिन्न र पसल प्रमाणीकरणको लागि वास्तविक ठेगाना छान्नुहोस्।'
                  : 'Select your real location so buyers can find you locally and admins can verify your shop.'}
              </p>
            </div>
          </button>
          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`text-xs font-semibold px-2.5 py-1 rounded-md border ${
                coreComplete
                  ? 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]'
                  : 'bg-[#FFF7ED] text-[#9A3412] border-[#FED7AA]'
              }`}
            >
              {coreComplete
                ? lang === 'ne'
                  ? 'पूरा भयो'
                  : 'Completed'
                : lang === 'ne'
                ? 'आवश्यक'
                : 'Required'}
            </span>
            {coreComplete && !editingCore && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setShowCoreSection(true);
                  setEditingCore(true);
                }}
                className="h-8 text-xs gap-1"
              >
                <Pencil className="w-3.5 h-3.5" />
                {lang === 'ne' ? 'सच्याउनुहोस्' : 'Edit'}
              </Button>
            )}
            <button
              type="button"
              onClick={() => setShowCoreSection((v) => !v)}
              aria-label={showCoreSection ? 'Collapse section' : 'Expand section'}
              className="h-8 w-8 rounded-lg border border-[#E5E7EB] inline-flex items-center justify-center text-[#4B5563] hover:bg-[#F3F4F6] cursor-pointer"
            >
              {showCoreSection ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {showCoreSection && !editingCore && (
          <dl className="grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-3 pt-3 border-t border-[#F3F4F6] text-xs">
            <div>
              <dt className="text-[#4B5563]">{lang === 'ne' ? 'संस्थाको प्रकार' : 'Category'}</dt>
              <dd className="font-semibold text-[#18181B] mt-0.5">
                {lang === 'ne' ? coreOrgDef.ne : coreOrgDef.en}
              </dd>
            </div>
            <div>
              <dt className="text-[#4B5563]">{lang === 'ne' ? 'प्रदेश / जिल्ला' : 'Province / District'}</dt>
              <dd className="font-semibold text-[#18181B] mt-0.5">
                {[coreForm.province, coreForm.district].filter(Boolean).join(', ') || '—'}
              </dd>
            </div>
            <div>
              <dt className="text-[#4B5563]">{lang === 'ne' ? 'पालिका / वडा' : 'Municipality / Ward'}</dt>
              <dd className="font-semibold text-[#18181B] mt-0.5">
                {coreForm.municipality
                  ? `${coreForm.municipality}${coreForm.wardNumber ? `-${coreForm.wardNumber}` : ''}`
                  : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-[#4B5563]">{lang === 'ne' ? 'टोल / गाउँ' : 'Area / Tole'}</dt>
              <dd className="font-semibold text-[#18181B] mt-0.5">{coreForm.toleAddress || '—'}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-[#4B5563]">{lang === 'ne' ? 'सम्पर्क व्यक्ति' : 'Contact Person'}</dt>
              <dd className="font-semibold text-[#18181B] mt-0.5">
                {coreForm.authorizedRepName || '—'}
                {coreForm.authorizedRepDesignation ? ` (${coreForm.authorizedRepDesignation})` : ''}
              </dd>
            </div>
          </dl>
        )}

        {showCoreSection && editingCore && (
        <>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-[#F3F4F6]">
          <div className="sm:col-span-3">
            <label className="block text-sm font-medium text-[#18181B] mb-1.5">
              {lang === 'ne' ? 'संस्था / उत्पादक / समूहको प्रकार *' : 'Organization / Producer Category *'}
            </label>
            <Select
              value={coreForm.cooperativeType}
              onChange={(e) => {
                const nextType = e.target.value;
                const nextDef = getOrgTypeDef(nextType);
                setCoreForm((prev) => ({
                  ...prev,
                  cooperativeType: nextType,
                  authorizedRepDesignation:
                    !prev.authorizedRepDesignation ||
                    prev.authorizedRepDesignation === orgDef.repTitleNe ||
                    prev.authorizedRepDesignation === orgDef.repTitleEn
                      ? lang === 'ne'
                        ? nextDef.repTitleNe
                        : nextDef.repTitleEn
                      : prev.authorizedRepDesignation,
                }));
              }}
              className="bg-white h-10"
            >
              {PRIMARY_ORG_TYPES.map((item) => (
                <option key={item.value} value={item.value}>
                  {lang === 'ne' ? item.ne : item.en}
                </option>
              ))}
              {!PRIMARY_ORG_TYPES.some((t) => t.value === coreForm.cooperativeType) &&
                COOP_TYPES[coreForm.cooperativeType] && (
                  <option value={coreForm.cooperativeType}>
                    {lang === 'ne' ? COOP_TYPES[coreForm.cooperativeType].ne : COOP_TYPES[coreForm.cooperativeType].en}
                  </option>
                )}
            </Select>
          </div>

          <div>
            <label className="block text-sm font-medium text-[#18181B] mb-1.5">
              {lang === 'ne' ? 'प्रदेश *' : 'Province *'}
            </label>
            <Select
              required
              value={coreForm.province}
              onChange={(e) => {
                const nextProv = e.target.value;
                setCustomMunicipality(false);
                setCoreForm((prev) => ({
                  ...prev,
                  province: nextProv,
                  district: '',
                  municipality: '',
                }));
              }}
              className="bg-white h-10"
            >
              <option value="">{lang === 'ne' ? 'प्रदेश छान्नुहोस्' : 'Select Province'}</option>
              {Object.entries(NEPAL_PROVINCES).map(([k, p]) => (
                <option key={k} value={k}>
                  {lang === 'ne' ? p.ne : p.en}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <label className="block text-sm font-medium text-[#18181B] mb-1.5">
              {lang === 'ne' ? 'जिल्ला *' : 'District *'}
            </label>
            <Select
              required
              disabled={!coreForm.province}
              value={coreForm.district}
              onChange={(e) => {
                const nextDist = e.target.value;
                setCustomMunicipality(false);
                setCoreForm((prev) => ({
                  ...prev,
                  district: nextDist,
                  municipality: '',
                }));
              }}
              className="bg-white h-10 disabled:opacity-60"
            >
              <option value="">
                {coreForm.province
                  ? lang === 'ne'
                    ? 'जिल्ला छान्नुहोस्'
                    : 'Select District'
                  : lang === 'ne'
                  ? 'पहिले प्रदेश छान्नुहोस्'
                  : 'Select Province first'}
              </option>
              {districts.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label className="block text-sm font-medium text-[#18181B]">
                {lang === 'ne' ? 'पालिका *' : 'Municipality *'}
              </label>
              {coreForm.district && (
                <button
                  type="button"
                  onClick={() => {
                    setCustomMunicipality((v) => !v);
                    setCoreForm((prev) => ({ ...prev, municipality: '' }));
                  }}
                  className="text-xs font-medium text-[#0F6B46] hover:underline cursor-pointer"
                >
                  {customMunicipality
                    ? lang === 'ne'
                      ? 'सूचीबाट छान्नुहोस्'
                      : 'Choose from list'
                    : lang === 'ne'
                    ? 'आफैं लेख्नुहोस्'
                    : 'Type manually'}
                </button>
              )}
            </div>
            {customMunicipality ? (
              <NepaliInput
                required
                defaultAutoNepali={lang === 'ne'}
                showHelper={false}
                value={coreForm.municipality}
                onValueChange={(val) => setCoreForm((prev) => ({ ...prev, municipality: val }))}
                placeholder={lang === 'ne' ? 'पालिकाको नाम लेख्नुहोस्' : 'Enter municipality name'}
                className="bg-white h-10"
              />
            ) : (
              <Select
                required
                disabled={!coreForm.district}
                value={coreForm.municipality}
                onChange={(e) => setCoreForm((prev) => ({ ...prev, municipality: e.target.value }))}
                className="bg-white h-10 disabled:opacity-60"
              >
                <option value="">
                  {coreForm.district
                    ? lang === 'ne'
                      ? 'पालिका छान्नुहोस्'
                      : 'Select Municipality'
                    : lang === 'ne'
                    ? 'पहिले जिल्ला छान्नुहोस्'
                    : 'Select District first'}
                </option>
                {munList.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </Select>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-[#18181B] mb-1.5">
              {lang === 'ne' ? 'वडा नं. (ऐच्छिक)' : 'Ward No. (Optional)'}
            </label>
            <Input
              value={coreForm.wardNumber}
              onChange={(e) => setCoreForm((prev) => ({ ...prev, wardNumber: e.target.value }))}
              placeholder={lang === 'ne' ? 'उदा: ४' : 'e.g. 4'}
              className="bg-white h-10 tabular-nums"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-sm font-medium text-[#18181B] mb-1.5">
              {lang === 'ne' ? 'टोल / गाउँ / चोक (ऐच्छिक)' : 'Tole / Village / Area (Optional)'}
            </label>
            <NepaliInput
              defaultAutoNepali={lang === 'ne'}
              showHelper={false}
              value={coreForm.toleAddress}
              onValueChange={(val) => setCoreForm((prev) => ({ ...prev, toleAddress: val }))}
              placeholder={lang === 'ne' ? 'जस्तै: फिक्कल चोक' : 'e.g. Fikkal Chowk'}
              className="bg-white h-10"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-sm font-medium text-[#18181B] mb-1.5">
              {lang === 'ne' ? 'अधिकृत सम्पर्क व्यक्तिको नाम *' : 'Authorized Contact Person *'}
            </label>
            <NepaliInput
              required
              defaultAutoNepali={lang === 'ne'}
              showHelper={false}
              value={coreForm.authorizedRepName}
              onValueChange={(val) => setCoreForm((prev) => ({ ...prev, authorizedRepName: val }))}
              placeholder={lang === 'ne' ? 'जस्तै: रामबहादुर तामाङ' : 'e.g. Ram Bahadur Tamang'}
              className="bg-white h-10"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-[#18181B] mb-1.5">
              {lang === 'ne' ? 'पद / भूमिका' : 'Role / Designation'}
            </label>
            <NepaliInput
              defaultAutoNepali={lang === 'ne'}
              showHelper={false}
              value={coreForm.authorizedRepDesignation}
              onValueChange={(val) => setCoreForm((prev) => ({ ...prev, authorizedRepDesignation: val }))}
              placeholder={lang === 'ne' ? coreOrgDef.repTitleNe : coreOrgDef.repTitleEn}
              className="bg-white h-10"
            />
          </div>
        </div>

        {/* Sticky/Bottom Save Bar for Step 1 */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-[#F3F4F6]">
          <p className="text-xs text-[#4B5563]">
            {lang === 'ne'
              ? '* चिन्ह भएका विवरण मात्र अनिवार्य छन्।'
              : 'Only fields marked * are required.'}
          </p>
          <div className="flex items-center gap-2">
            {coreComplete && (
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditingCore(false)}
                className="whitespace-nowrap"
              >
                {lang === 'ne' ? 'रद्द गर्नुहोस्' : 'Cancel'}
              </Button>
            )}
            <Button type="submit" disabled={savingCore} className="w-full sm:w-auto whitespace-nowrap">
              {savingCore ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              {savingCore
                ? lang === 'ne'
                  ? 'सुरक्षित हुँदैछ...'
                  : 'Saving...'
                : lang === 'ne'
                ? 'चरण १ सुरक्षित गर्नुहोस्'
                : 'Save Step 1 Profile'}
            </Button>
          </div>
        </div>
        </>
        )}
      </form>

      {/* STEP 2: Legal Registration, Store URL & Verification Documents */}
      <div
        id="org-verification-docs"
        className="bg-white rounded-xl border border-[#E5E7EB] p-5 sm:p-6 space-y-5 scroll-mt-20"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
          <button
            type="button"
            onClick={() => setShowLegalSection((v) => !v)}
            className="flex items-start gap-2 text-left min-w-0 flex-1 cursor-pointer"
          >
            <FileCheck2 className="w-4 h-4 text-[#0F6B46] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <h3 className="text-base font-bold text-[#18181B]">
                {lang === 'ne'
                  ? 'चरण २: दर्ता विवरण, पसल URL र कागजात'
                  : 'Step 2: Registration, Store URL & Documents'}
              </h3>
              <p className="text-xs sm:text-sm text-[#4B5563] mt-0.5 truncate font-mono">
                sahakaribazar.com/store/{normalizedSlugPreview || 'your-shop'}
                {legalForm.registrationNumber ? ` · #${legalForm.registrationNumber}` : ''}
              </p>
            </div>
          </button>
          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`text-xs font-semibold px-2.5 py-1 rounded-md border ${
                docsComplete
                  ? 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]'
                  : isHomeSeller
                  ? 'bg-[#FAFAFA] text-[#4B5563] border-[#E5E7EB]'
                  : 'bg-[#EFF6FF] text-[#1D4E89] border-[#BFDBFE]'
              }`}
            >
              {docsComplete
                ? lang === 'ne'
                  ? 'अपलोड भयो'
                  : 'Uploaded'
                : coreOrgDef.requiresFormalReg
                ? lang === 'ne'
                  ? 'सिफारिस गरिएको'
                  : 'Recommended'
                : lang === 'ne'
                ? 'ऐच्छिक'
                : 'Optional'}
            </span>
            {!editingLegal && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setShowLegalSection(true);
                  setEditingLegal(true);
                  setShowIdentityNames(true);
                }}
                className="h-8 text-xs gap-1"
              >
                <Pencil className="w-3.5 h-3.5" />
                {lang === 'ne' ? 'सच्याउनुहोस्' : 'Edit'}
              </Button>
            )}
            <button
              type="button"
              onClick={() => setShowLegalSection((v) => !v)}
              aria-label={showLegalSection ? 'Collapse section' : 'Expand section'}
              className="h-8 w-8 rounded-lg border border-[#E5E7EB] inline-flex items-center justify-center text-[#4B5563] hover:bg-[#F3F4F6] cursor-pointer"
            >
              {showLegalSection ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {showLegalSection && (
        <>

        {/* Document Upload + AI OCR FIRST so certificate scan can prefill fields below! */}
        <div className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-4 space-y-3">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-[#18181B]">
              {lang === 'ne'
                ? 'कागजात अपलोड (सजिलो: फोटो स्क्यान गर्दा तलको विवरण आफैं भरिन्छ)'
                : 'Upload Document (Tip: Photo scan auto-fills details below)'}
            </p>
            <p className="text-xs text-[#4B5563]">
              {lang === 'ne'
                ? '१. पहिले कागजातको प्रकार छान्नुहोस् → २. JPG/PNG फोटो भए AI स्क्यान गर्नुहोस्, वा PDF भए "फाइल अपलोड" थिच्नुहोस् (अधिकतम ४ MB)।'
                : '1. Select document type → 2. Use AI Scan for JPG/PNG photos, or "Upload File" for PDF/images (max 4MB).'}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <Select
              value={docType}
              onChange={(e) => setDocType(e.target.value)}
              className="w-full sm:w-64 h-10 bg-white text-sm"
            >
              {Object.entries(DOC_TYPE_LABELS).map(([k, labels]) => (
                <option key={k} value={k}>
                  {lang === 'ne' ? labels.ne : labels.en}
                </option>
              ))}
            </Select>

            <label className="inline-flex items-center justify-center gap-1.5 h-10 px-3.5 rounded-lg border border-[#0F6B46]/40 bg-[#0F6B46]/10 hover:bg-[#0F6B46]/15 text-xs sm:text-sm font-semibold text-[#0F6B46] cursor-pointer whitespace-nowrap">
              {ocrScanning ? <Loader2 className="w-4 h-4 animate-spin" /> : <ScanLine className="w-4 h-4" />}
              <span>
                {ocrScanning
                  ? lang === 'ne'
                    ? 'स्क्यान हुँदैछ...'
                    : 'Scanning...'
                  : lang === 'ne'
                  ? 'फोटो स्क्यान (JPG/PNG)'
                  : 'Photo Scan (OCR)'}
              </span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                disabled={uploadingDoc || ocrScanning}
                className="hidden"
                onChange={(e) => {
                  handleFileUpload(e.target.files?.[0], true);
                  e.target.value = '';
                }}
              />
            </label>

            <label className="inline-flex items-center justify-center gap-1.5 h-10 px-3.5 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#F3F4F6] text-xs sm:text-sm font-medium text-[#18181B] cursor-pointer whitespace-nowrap">
              {uploadingDoc ? <Loader2 className="w-4 h-4 animate-spin text-[#0F6B46]" /> : <Upload className="w-4 h-4" />}
              <span>{lang === 'ne' ? 'PDF / फाइल अपलोड' : 'Upload PDF / File'}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,application/pdf"
                disabled={uploadingDoc || ocrScanning}
                className="hidden"
                onChange={(e) => {
                  handleFileUpload(e.target.files?.[0], false);
                  e.target.value = '';
                }}
              />
            </label>
          </div>

          {loadingDocs ? (
            <p className="text-xs text-[#4B5563]">{lang === 'ne' ? 'कागजात लोड हुँदैछ...' : 'Loading documents...'}</p>
          ) : documents.length === 0 ? (
            <p className="text-xs text-[#4B5563]">
              {lang === 'ne' ? 'अहिलेसम्म कुनै कागजात अपलोड गरिएको छैन।' : 'No documents uploaded yet.'}
            </p>
          ) : (
            <div className="divide-y divide-[#E5E7EB] rounded-lg border border-[#E5E7EB] bg-white">
              {documents.map((doc) => {
                const docLabel = DOC_TYPE_LABELS[doc.document_type] || DOC_TYPE_LABELS.other;
                return (
                  <div key={doc.id} className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-[#18181B] break-words">
                        {lang === 'ne' ? docLabel.ne : docLabel.en}{' '}
                        <span className="font-normal text-[#4B5563]">— {doc.file_name}</span>
                      </p>
                      <p
                        className={`text-xs font-medium mt-0.5 ${
                          doc.verified_status === 'verified'
                            ? 'text-[#065F46]'
                            : doc.verified_status === 'rejected'
                            ? 'text-[#B91C1C]'
                            : 'text-[#9A3412]'
                        }`}
                      >
                        {doc.verified_status === 'verified'
                          ? lang === 'ne'
                            ? 'प्रमाणित'
                            : 'Verified'
                          : doc.verified_status === 'rejected'
                          ? lang === 'ne'
                            ? 'अस्वीकृत — पुनः अपलोड गर्नुहोस्'
                            : 'Rejected — please re-upload'
                          : lang === 'ne'
                          ? 'समीक्षा प्रतीक्षारत'
                          : 'Pending Review'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {doc.file_url && (
                        <a
                          href={doc.file_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F6B46] hover:underline whitespace-nowrap"
                        >
                          <span>{lang === 'ne' ? 'हेर्नुहोस्' : 'View'}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      {doc.verified_status !== 'verified' && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={deletingDocId === doc.id}
                          onClick={() => void handleDeleteDoc(doc.id)}
                          className="h-8 px-2.5 text-[#B91C1C]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Read-only Legal Summary when not editing */}
        {!editingLegal ? (
          <dl className="grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-3 pt-3 border-t border-[#F3F4F6] text-xs">
            <div>
              <dt className="text-[#4B5563]">{lang === 'ne' ? 'संस्थाको नाम (नेपाली)' : 'Name (Nepali)'}</dt>
              <dd className="font-semibold text-[#18181B] mt-0.5">{legalForm.nameNe || '—'}</dd>
            </div>
            <div>
              <dt className="text-[#4B5563]">{lang === 'ne' ? 'संस्थाको नाम (English)' : 'Name (English)'}</dt>
              <dd className="font-semibold text-[#18181B] mt-0.5">{legalForm.nameEn || '—'}</dd>
            </div>
            <div>
              <dt className="text-[#4B5563]">{lang === 'ne' ? 'पसल लिङ्क (URL)' : 'Store Link (URL)'}</dt>
              <dd className="font-mono font-semibold text-[#0F6B46] mt-0.5 break-all">
                sahakaribazar.com/store/{normalizedSlugPreview || 'your-shop'}
              </dd>
            </div>
            <div>
              <dt className="text-[#4B5563]">{lang === 'ne' ? coreOrgDef.regNoLabelNe : coreOrgDef.regNoLabelEn}</dt>
              <dd className="font-semibold text-[#18181B] mt-0.5 tabular-nums">{legalForm.registrationNumber || '—'}</dd>
            </div>
            <div>
              <dt className="text-[#4B5563]">{lang === 'ne' ? coreOrgDef.regAuthorityLabelNe : coreOrgDef.regAuthorityLabelEn}</dt>
              <dd className="font-semibold text-[#18181B] mt-0.5">{legalForm.registrationAuthority || '—'}</dd>
            </div>
            <div>
              <dt className="text-[#4B5563]">{lang === 'ne' ? 'PAN / VAT नम्बर' : 'PAN / VAT'}</dt>
              <dd className="font-semibold text-[#18181B] mt-0.5 tabular-nums">{legalForm.panVatNumber || '—'}</dd>
            </div>
          </dl>
        ) : (
        <form onSubmit={handleSaveLegalDetails} className="space-y-4 pt-3 border-t border-[#F3F4F6]">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-[#18181B] mb-1.5">
                {lang === 'ne' ? coreOrgDef.regNoLabelNe : coreOrgDef.regNoLabelEn}
              </label>
              <Input
                value={legalForm.registrationNumber}
                onChange={(e) => setLegalForm((prev) => ({ ...prev, registrationNumber: e.target.value }))}
                placeholder={coreOrgDef.regNoPlaceholder}
                className="tabular-nums h-10"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-[#18181B] mb-1.5">
                {lang === 'ne' ? coreOrgDef.regAuthorityLabelNe : coreOrgDef.regAuthorityLabelEn}
              </label>
              <NepaliInput
                defaultAutoNepali={lang === 'ne'}
                showHelper={false}
                value={legalForm.registrationAuthority}
                onValueChange={(val) => setLegalForm((prev) => ({ ...prev, registrationAuthority: val }))}
                placeholder={lang === 'ne' ? coreOrgDef.regAuthorityPlaceholderNe : coreOrgDef.regAuthorityPlaceholderEn}
                className="h-10"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-[#18181B] mb-1.5">
                {lang === 'ne' ? 'PAN / VAT नम्बर' : 'PAN / VAT Number'}
              </label>
              <Input
                value={legalForm.panVatNumber}
                onChange={(e) => setLegalForm((prev) => ({ ...prev, panVatNumber: e.target.value }))}
                placeholder="601234567"
                className="tabular-nums h-10"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-[#18181B] mb-1.5">
                {lang === 'ne'
                  ? `${coreOrgDef.regDateLabelNe} — बि.सं. (YYYY-MM-DD)`
                  : `${coreOrgDef.regDateLabelEn} — BS (YYYY-MM-DD)`}
              </label>
              <Input
                value={legalForm.registrationDateBs}
                onChange={(e) => {
                  const nextBs = e.target.value;
                  const nextAd = bsStringToAdString(nextBs);
                  setLegalForm((prev) => ({
                    ...prev,
                    registrationDateBs: nextBs,
                    ...(nextAd ? { registrationDateAd: nextAd } : {}),
                  }));
                }}
                placeholder="२०७९-०२-०१"
                className="h-10 tabular-nums"
              />
              {parseBsDateInput(legalForm.registrationDateBs) && legalForm.registrationDateAd && (
                <p className="text-xs text-[#0F6B46] mt-1 font-medium">
                  {formatDateBS(legalForm.registrationDateAd, lang)}
                </p>
              )}
            </div>
            <div>
              <label className="block text-sm font-medium text-[#18181B] mb-1.5">
                {lang === 'ne' ? 'मिति — ई.सं. (AD, स्वतः मिल्छ)' : 'Date — AD (Auto-synced)'}
              </label>
              <Input
                type="date"
                value={legalForm.registrationDateAd}
                onChange={(e) => {
                  const nextAd = e.target.value;
                  const nextBs = nextAd ? adStringToBsString(nextAd, true) : '';
                  setLegalForm((prev) => ({
                    ...prev,
                    registrationDateAd: nextAd,
                    ...(nextBs ? { registrationDateBs: nextBs } : {}),
                  }));
                }}
                className="h-10"
              />
            </div>
          </div>

          {/* Collapsible Bilingual Name & Store URL Slug (avoids repeating what was already set at signup) */}
          <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-4 py-3 space-y-3">
            <button
              type="button"
              onClick={() => setShowIdentityNames((v) => !v)}
              className="w-full flex items-center justify-between gap-2 text-left text-xs sm:text-sm font-semibold text-[#18181B] cursor-pointer"
            >
              <span className="min-w-0 break-words">
                {lang === 'ne'
                  ? `पसलको नाम र URL सच्याउनुहोस् (${legalForm.nameNe || legalForm.nameEn || '—'})`
                  : `Edit Store Name & URL (${legalForm.nameEn || legalForm.nameNe || '—'})`}
              </span>
              {showIdentityNames ? (
                <ChevronUp className="w-4 h-4 shrink-0 text-[#4B5563]" />
              ) : (
                <ChevronDown className="w-4 h-4 shrink-0 text-[#4B5563]" />
              )}
            </button>

            {showIdentityNames && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#E5E7EB]">
                <div>
                  <label className="block text-xs font-medium text-[#18181B] mb-1">
                    {lang === 'ne' ? 'संस्थाको नाम (नेपाली)' : 'Organization Name (Nepali)'}
                  </label>
                  <NepaliInput
                    required
                    defaultAutoNepali={true}
                    showHelper={false}
                    value={legalForm.nameNe}
                    onValueChange={(val) => setLegalForm((prev) => ({ ...prev, nameNe: val }))}
                    className="bg-white h-10"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#18181B] mb-1">
                    {lang === 'ne' ? 'संस्थाको नाम (English)' : 'Organization Name (English)'}
                  </label>
                  <Input
                    required
                    value={legalForm.nameEn}
                    onChange={(e) => setLegalForm({ ...legalForm, nameEn: e.target.value })}
                    className="bg-white h-10"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#18181B] mb-1">
                    {lang === 'ne' ? 'पसल URL Slug (साना अंग्रेजी अक्षर र - मात्र)' : 'Storefront URL Slug (lowercase a-z, 0-9, -)'}
                  </label>
                  <Input
                    value={legalForm.slug}
                    onChange={(e) => setLegalForm({ ...legalForm, slug: e.target.value })}
                    className="bg-white font-mono text-xs h-10"
                    placeholder="sagarmatha-agro-coop"
                  />
                  <p className="text-xs text-[#4B5563] mt-1 font-mono break-all">
                    {lang === 'ne' ? 'तपाईंको पसल लिंक: ' : 'Your store link: '}
                    <span className="text-[#0F6B46]">
                      sahakaribazar.com/store/{normalizedSlugPreview || 'your-shop'}
                    </span>
                  </p>
                  <p className="text-[11px] text-[#4B5563] mt-0.5">
                    {lang === 'ne'
                      ? 'नाम/हिज्जे मिलाउन बदल्न मिल्छ — पुरानो लिङ्क स्वतः नयाँ लिङ्कमा रिडाइरेक्ट हुन्छ।'
                      : 'Safe to update anytime — your previous link will automatically redirect (301) to the new one.'}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Bottom Save Bar for Step 2 + Skip CTA */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-[#F3F4F6]">
            {onSkipToProducts ? (
              <Button
                type="button"
                variant="outline"
                onClick={onSkipToProducts}
                className="w-full sm:w-auto whitespace-nowrap"
              >
                <span>
                  {isHomeSeller
                    ? lang === 'ne'
                      ? 'पछि गर्नुहोस् — पहिलो उत्पादन थप्नुहोस्'
                      : 'Skip for Now — Add First Product'
                    : lang === 'ne'
                    ? 'अर्को: उत्पादन थप्नुहोस्'
                    : 'Next: Add Products'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </Button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditingLegal(false)}
                className="whitespace-nowrap"
              >
                {lang === 'ne' ? 'रद्द गर्नुहोस्' : 'Cancel'}
              </Button>
              <Button type="submit" disabled={savingLegal} className="w-full sm:w-auto whitespace-nowrap">
                {savingLegal ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                {savingLegal
                  ? lang === 'ne'
                    ? 'सुरक्षित हुँदैछ...'
                    : 'Saving...'
                  : lang === 'ne'
                  ? 'दर्ता विवरण सुरक्षित गर्नुहोस्'
                  : 'Save Legal Details'}
              </Button>
            </div>
          </div>
        </form>
        )}
        </>
        )}
      </div>

      {/* Separate Collapsed Account Security / Password Card */}
      <div className="bg-white rounded-xl border border-[#E5E7EB] p-4 sm:p-5">
        <button
          type="button"
          onClick={() => setShowSecurityBox((v) => !v)}
          className="w-full flex items-center justify-between gap-3 text-left cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <KeyRound className="w-4 h-4 text-[#4B5563] shrink-0" />
            <div>
              <p className="text-sm font-semibold text-[#18181B]">
                {lang === 'ne' ? 'लगइन पासवर्ड सेट गर्नुहोस् (ऐच्छिक)' : 'Set Login Password (Optional)'}
              </p>
              <p className="text-xs text-[#4B5563]">
                {lang === 'ne'
                  ? 'मोबाइल OTP बाट लगइन सधैं उपलब्ध छ — पासवर्ड चाहनुहुन्छ भने मात्र राख्नुहोस्।'
                  : 'Mobile OTP sign-in always works — add a password only if you prefer.'}
              </p>
            </div>
          </div>
          {showSecurityBox ? (
            <ChevronUp className="w-4 h-4 shrink-0 text-[#4B5563]" />
          ) : (
            <ChevronDown className="w-4 h-4 shrink-0 text-[#4B5563]" />
          )}
        </button>

        {showSecurityBox && (
          <form onSubmit={handleSavePassword} className="mt-4 pt-4 border-t border-[#F3F4F6] flex flex-col sm:flex-row gap-3 sm:items-end">
            <div className="flex-1">
              <label className="block text-xs font-medium text-[#18181B] mb-1">
                {lang === 'ne' ? 'नयाँ पासवर्ड (कम्तीमा ८ अक्षर)' : 'New Password (min 8 characters)'}
              </label>
              <Input
                type="password"
                minLength={8}
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="••••••••"
                className="bg-white h-10"
              />
            </div>
            <Button type="submit" disabled={savingPassword} className="w-full sm:w-auto whitespace-nowrap">
              {savingPassword ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              {savingPassword
                ? lang === 'ne'
                  ? 'सुरक्षित हुँदैछ...'
                  : 'Saving...'
                : lang === 'ne'
                ? 'पासवर्ड सुरक्षित गर्नुहोस्'
                : 'Save Password'}
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
