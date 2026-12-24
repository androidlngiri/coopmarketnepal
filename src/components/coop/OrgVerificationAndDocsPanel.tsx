import { useEffect, useState } from 'react';
import { Building2, ExternalLink, FileCheck2, KeyRound, Loader2, ScanLine, Trash2, Upload } from 'lucide-react';
import { getOrgTypeDef, isHomeProducerType, PRIMARY_ORG_TYPES } from '../../../shared/organization-types';
import { adStringToBsString, bsStringToAdString, formatDateBS, getMunicipalitiesForDistrict, NEPAL_PROVINCES, parseBsDateInput } from '../../lib/bs-date';
import { COOP_TYPES } from '../../lib/i18n';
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
}

const DOC_TYPE_LABELS: Record<string, { ne: string; en: string }> = {
  registration_certificate: { ne: 'संस्था / समूह दर्ता प्रमाणपत्र', en: 'Registration Certificate' },
  pan_vat_certificate: { ne: 'PAN / VAT प्रमाणपत्र', en: 'PAN / VAT Certificate' },
  authorized_id: { ne: 'प्रतिनिधि परिचयपत्र', en: 'Representative ID' },
  tax_clearance: { ne: 'कर चुक्ता प्रमाणपत्र', en: 'Tax Clearance' },
  other: { ne: 'अन्य कागजात', en: 'Other Document' },
};

const DEFAULT_PROVINCE = Object.keys(NEPAL_PROVINCES)[2] || 'बागमती प्रदेश';

export function OrgVerificationAndDocsPanel({
  lang,
  coop,
  isStorePublished,
  onUpdated,
}: OrgVerificationAndDocsPanelProps) {
  const initialProv = String(coop.province || '').trim() || DEFAULT_PROVINCE;
  const initialDist =
    String(coop.district || '').trim() || NEPAL_PROVINCES[initialProv]?.districts[0] || '';
  const initialType = String(coop.cooperative_type || 'other');
  const orgDef = getOrgTypeDef(initialType);

  const [coreForm, setCoreForm] = useState({
    cooperativeType: initialType,
    province: initialProv,
    district: initialDist,
    municipality: String(coop.municipality || ''),
    wardNumber: String(coop.ward_number || ''),
    toleAddress: String(coop.tole_address || ''),
    authorizedRepName: String(coop.authorized_rep_name || ''),
    authorizedRepDesignation: String(coop.authorized_rep_designation || ''),
    newPassword: '',
  });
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
  const [savingLegal, setSavingLegal] = useState(false);

  const [documents, setDocuments] = useState<CoopDocumentRecord[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(true);
  const [docType, setDocType] = useState('registration_certificate');
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [ocrScanning, setOcrScanning] = useState(false);
  const [deletingDocId, setDeletingDocId] = useState<string | null>(null);

  useEffect(() => {
    const prov = String(coop.province || '').trim() || DEFAULT_PROVINCE;
    const dist = String(coop.district || '').trim() || NEPAL_PROVINCES[prov]?.districts[0] || '';
    const nextType = String(coop.cooperative_type || 'other');
    const nextDef = getOrgTypeDef(nextType);

    setCoreForm((prev) => ({
      cooperativeType: nextType,
      province: prov,
      district: dist,
      municipality: String(coop.municipality || ''),
      wardNumber: String(coop.ward_number || ''),
      toleAddress: String(coop.tole_address || ''),
      authorizedRepName: String(coop.authorized_rep_name || ''),
      authorizedRepDesignation:
        String(coop.authorized_rep_designation || '').trim() || (lang === 'ne' ? nextDef.repTitleNe : nextDef.repTitleEn),
      newPassword: prev.newPassword,
    }));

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

  const districts = NEPAL_PROVINCES[coreForm.province]?.districts || [];
  const coreOrgDef = getOrgTypeDef(coreForm.cooperativeType);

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
    if (!coreForm.province || !coreForm.district || !coreForm.municipality.trim() || !coreForm.authorizedRepName.trim()) {
      toast.error(
        lang === 'ne'
          ? 'कृपया संस्थाको प्रकार, प्रदेश, जिल्ला, पालिका र सम्पर्क व्यक्तिको नाम भर्नुहोस्।'
          : 'Please complete Category, Province, District, Municipality, and Contact Person.'
      );
      return;
    }
    if (coreForm.newPassword && coreForm.newPassword.length < 6) {
      toast.error(lang === 'ne' ? 'नयाँ पासवर्ड कम्तीमा ६ अक्षरको हुनुपर्छ।' : 'Password must be at least 6 characters.');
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
        wardNumber: coreForm.wardNumber.trim() || '1',
        toleAddress: coreForm.toleAddress.trim() || coreForm.municipality.trim(),
        authorizedRepName: coreForm.authorizedRepName.trim(),
        authorizedRepDesignation:
          coreForm.authorizedRepDesignation.trim() || (lang === 'ne' ? coreOrgDef.repTitleNe : coreOrgDef.repTitleEn),
        ...(coreForm.newPassword ? { newPassword: coreForm.newPassword } : {}),
      }),
    });
    setSavingCore(false);

    if (!res.ok) {
      toast.error(res.error || (lang === 'ne' ? 'विवरण सुरक्षित गर्न सकिएन।' : 'Failed to save core details.'));
      return;
    }

    setCoreForm((prev) => ({ ...prev, newPassword: '' }));
    toast.success(
      lang === 'ne'
        ? 'संस्थाको वर्ग, ठेगाना र सम्पर्क व्यक्ति सुरक्षित भयो!'
        : 'Category, address, and contact person saved!'
    );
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
    if (!isStorePublished && legalForm.slug.trim() && legalForm.slug.trim() !== String(coop.slug || '')) {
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
    toast.success(lang === 'ne' ? 'संस्थाको दर्ता तथा परिचय विवरण सुरक्षित भयो!' : 'Legal & identity details saved!');
    await onUpdated();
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
              ? 'प्रमाणपत्र स्क्यान गरी उपलब्ध विवरण भरियो — जाँच गरी सुरक्षित गर्नुहोस्!'
              : 'Certificate scanned and fields prefilled — please review and save!'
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

  const needsCoreCompletion =
    !String(coop.province || '').trim() ||
    !String(coop.district || '').trim() ||
    !String(coop.municipality || '').trim() ||
    !String(coop.authorized_rep_name || '').trim();

  return (
    <div className="space-y-6">
      {/* Core Identity: Category, Nepal Location & Contact Person */}
      <form
        id="org-core-identity"
        onSubmit={handleSaveCoreIdentity}
        className={`pt-5 border-t border-[#D2DFD7] space-y-4 ${
          needsCoreCompletion ? 'rounded-xl border border-[#0F6B46]/30 bg-[#F4F7F5] p-4 sm:p-5' : ''
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[#0C2A1E] flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#0F6B46]" />
              <span>
                {lang === 'ne'
                  ? 'संस्थाको वर्ग, ठेगाना र सम्पर्क व्यक्ति (अनिवार्य प्रोफाइल)'
                  : 'Organization Category, Address & Contact Person (Required)'}
              </span>
            </h3>
            <p className="text-xs text-[#284035] mt-0.5">
              {lang === 'ne'
                ? 'सुपर एडमिन स्वीकृति र सार्वजनिक निर्देशिकामा देखिन यी आधारभूत विवरण पूरा गर्नुहोस्।'
                : 'Complete your category, Nepal location, and contact person for Super Admin approval.'}
            </p>
          </div>
          <Button type="submit" size="sm" disabled={savingCore} className="whitespace-nowrap shrink-0">
            {savingCore ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
            {savingCore
              ? lang === 'ne'
                ? 'सुरक्षित हुँदै...'
                : 'Saving...'
              : lang === 'ne'
              ? 'आधारभूत विवरण सुरक्षित गर्नुहोस्'
              : 'Save Core Profile'}
          </Button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-3">
            <label className="block text-xs font-medium mb-1">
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
              className="bg-white"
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
            <label className="block text-xs font-medium mb-1">{lang === 'ne' ? 'प्रदेश *' : 'Province *'}</label>
            <Select
              value={coreForm.province}
              onChange={(e) => {
                const nextProv = e.target.value;
                const nextDists = NEPAL_PROVINCES[nextProv]?.districts || [];
                const firstDist = nextDists[0] || '';
                const munList = getMunicipalitiesForDistrict(firstDist);
                setCoreForm((prev) => ({
                  ...prev,
                  province: nextProv,
                  district: firstDist,
                  municipality: munList[0] || '',
                }));
              }}
              className="bg-white"
            >
              {Object.entries(NEPAL_PROVINCES).map(([k, p]) => (
                <option key={k} value={k}>
                  {lang === 'ne' ? p.ne : p.en}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">{lang === 'ne' ? 'जिल्ला *' : 'District *'}</label>
            <Select
              value={coreForm.district}
              onChange={(e) => {
                const nextDist = e.target.value;
                const munList = getMunicipalitiesForDistrict(nextDist);
                setCoreForm((prev) => ({
                  ...prev,
                  district: nextDist,
                  municipality: munList[0] || '',
                }));
              }}
              className="bg-white"
            >
              {districts.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">
              {lang === 'ne' ? 'नगरपालिका / गाउँपालिका *' : 'Municipality / Rural Mun. *'}
            </label>
            <Select
              value={coreForm.municipality}
              onChange={(e) => setCoreForm((prev) => ({ ...prev, municipality: e.target.value }))}
              className="bg-white"
            >
              {(() => {
                const munList = getMunicipalitiesForDistrict(coreForm.district);
                const hasSaved = coreForm.municipality && !munList.includes(coreForm.municipality);
                return (
                  <>
                    {!coreForm.municipality && <option value="">{lang === 'ne' ? 'पालिका छान्नुहोस्' : 'Select Municipality'}</option>}
                    {hasSaved && <option value={coreForm.municipality}>{coreForm.municipality}</option>}
                    {munList.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </>
                );
              })()}
            </Select>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">{lang === 'ne' ? 'वडा नं.' : 'Ward No.'}</label>
            <Input
              value={coreForm.wardNumber}
              onChange={(e) => setCoreForm((prev) => ({ ...prev, wardNumber: e.target.value }))}
              placeholder="१"
              className="bg-white tabular-nums"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium mb-1">{lang === 'ne' ? 'टोल / गाउँ' : 'Tole / Area'}</label>
            <NepaliInput
              defaultAutoNepali={lang === 'ne'}
              showHelper={false}
              value={coreForm.toleAddress}
              onValueChange={(val) => setCoreForm((prev) => ({ ...prev, toleAddress: val }))}
              placeholder={lang === 'ne' ? 'जस्तै: फिक्कल चोक' : 'e.g. Fikkal Chowk'}
              className="bg-white"
            />
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">
              {lang === 'ne' ? 'अधिकृत सम्पर्क व्यक्तिको नाम *' : 'Authorized Contact Person *'}
            </label>
            <NepaliInput
              required
              defaultAutoNepali={lang === 'ne'}
              showHelper={false}
              value={coreForm.authorizedRepName}
              onValueChange={(val) => setCoreForm((prev) => ({ ...prev, authorizedRepName: val }))}
              placeholder={lang === 'ne' ? 'जस्तै: रामबहादुर तामाङ' : 'e.g. Ram Bahadur Tamang'}
              className="bg-white"
            />
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">
              {lang === 'ne' ? 'पद / भूमिका' : 'Designation / Role'}
            </label>
            <NepaliInput
              defaultAutoNepali={lang === 'ne'}
              showHelper={false}
              value={coreForm.authorizedRepDesignation}
              onValueChange={(val) => setCoreForm((prev) => ({ ...prev, authorizedRepDesignation: val }))}
              placeholder={lang === 'ne' ? coreOrgDef.repTitleNe : coreOrgDef.repTitleEn}
              className="bg-white"
            />
          </div>

          <div>
            <label className="block text-xs font-medium mb-1 flex items-center gap-1">
              <KeyRound className="w-3 h-3 text-[#496257]" />
              <span>{lang === 'ne' ? 'लगइन पासवर्ड राख्नुहोस् (ऐच्छिक)' : 'Set Login Password (Optional)'}</span>
            </label>
            <Input
              type="password"
              minLength={6}
              value={coreForm.newPassword}
              onChange={(e) => setCoreForm((prev) => ({ ...prev, newPassword: e.target.value }))}
              placeholder={lang === 'ne' ? 'OTP बाट लगइन सधैं उपलब्ध छ' : 'Optional (OTP login always works)'}
              className="bg-white"
            />
          </div>
        </div>
      </form>

      {/* Legal Registration & Verification Documents */}
      <div id="org-verification-docs" className="pt-5 border-t border-[#D2DFD7] space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[#0C2A1E] flex items-center gap-2">
              <FileCheck2 className="w-4 h-4 text-[#0F6B46]" />
              <span>
                {lang === 'ne'
                  ? 'संस्थाको दर्ता विवरण, पसल URL र प्रमाणपत्र कागजात'
                  : 'Legal Registration, Store Slug & Verification Documents'}
              </span>
            </h3>
            <p className="text-xs text-[#284035] mt-0.5">
              {coreOrgDef.requiresFormalReg
                ? lang === 'ne'
                  ? 'सुपर एडमिन स्वीकृतिको लागि आधिकारिक दर्ता नम्बर, मिति र प्रमाणपत्र अपलोड गर्नुहोस्।'
                  : 'Complete your formal registration number, date, and certificate upload for Super Admin review.'
                : isHomeProducerType(coreForm.cooperativeType)
                ? lang === 'ne'
                  ? 'घरैबाट सुरु गर्दा दर्ता र PAN ऐच्छिक हुन्। पछि घरेलु उद्योग वा फर्म दर्ता भएपछि यही खातामा कागजात थपेर "प्रमाणित संस्था" मा स्तरोन्नति गर्न सक्नुहुन्छ।'
                  : 'Registration and PAN are optional when selling from home. Later, upload your cottage industry or farm certificate on this same account to upgrade to Verified Organization.'
                : lang === 'ne'
                ? 'ऐच्छिक: PAN, वडा वा समूह प्रमाणपत्र थप्दा क्रेताको विश्वास र B2B प्राथमिकता बढ्छ।'
                : 'Optional: Add PAN or group proof to increase marketplace credibility.'}
            </p>
          </div>
        </div>

        {/* Legal Details & Bilingual Name / Slug Form */}
        <form onSubmit={handleSaveLegalDetails} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">
                {lang === 'ne' ? 'संस्थाको नाम (नेपाली)' : 'Organization Name (Nepali)'}
              </label>
              <NepaliInput
                required
                defaultAutoNepali={true}
                showHelper={false}
                value={legalForm.nameNe}
                onValueChange={(val) => setLegalForm((prev) => ({ ...prev, nameNe: val }))}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                {lang === 'ne' ? 'संस्थाको नाम (English)' : 'Organization Name (English)'}
              </label>
              <Input
                required
                value={legalForm.nameEn}
                onChange={(e) => setLegalForm({ ...legalForm, nameEn: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                {lang === 'ne' ? 'पसल URL Slug' : 'Storefront URL Slug'}
              </label>
              <Input
                disabled={isStorePublished}
                value={legalForm.slug}
                onChange={(e) => setLegalForm({ ...legalForm, slug: e.target.value })}
                className="font-mono text-xs"
              />
              {isStorePublished && (
                <p className="text-xs text-[#496257] mt-0.5">
                  {lang === 'ne' ? 'प्रकाशित पसलको URL सुरक्षित रहन्छ।' : 'Published store slug is locked.'}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">
                {lang === 'ne' ? coreOrgDef.regNoLabelNe : coreOrgDef.regNoLabelEn}
              </label>
              <Input
                value={legalForm.registrationNumber}
                onChange={(e) => setLegalForm({ ...legalForm, registrationNumber: e.target.value })}
                placeholder={coreOrgDef.regNoPlaceholder}
                className="tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                {lang === 'ne' ? coreOrgDef.regAuthorityLabelNe : coreOrgDef.regAuthorityLabelEn}
              </label>
              <NepaliInput
                defaultAutoNepali={lang === 'ne'}
                showHelper={false}
                value={legalForm.registrationAuthority}
                onValueChange={(val) => setLegalForm((prev) => ({ ...prev, registrationAuthority: val }))}
                placeholder={lang === 'ne' ? coreOrgDef.regAuthorityPlaceholderNe : coreOrgDef.regAuthorityPlaceholderEn}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                {lang === 'ne' ? 'PAN / VAT नम्बर' : 'PAN / VAT Number'}
              </label>
              <Input
                value={legalForm.panVatNumber}
                onChange={(e) => setLegalForm({ ...legalForm, panVatNumber: e.target.value })}
                placeholder="601234567"
                className="tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label className="block text-xs font-medium mb-1">
                {lang === 'ne' ? coreOrgDef.regDateLabelNe : coreOrgDef.regDateLabelEn}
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
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                {lang === 'ne' ? 'मिति (बि.सं. YYYY-MM-DD)' : 'Date (BS YYYY-MM-DD)'}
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
              />
              {parseBsDateInput(legalForm.registrationDateBs) && legalForm.registrationDateAd && (
                <p className="text-xs text-[#284035] mt-0.5">
                  {formatDateBS(legalForm.registrationDateAd, lang)}
                </p>
              )}
            </div>
            <div className="flex justify-end">
              <Button type="submit" size="sm" disabled={savingLegal} className="whitespace-nowrap shrink-0">
                {savingLegal ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                {savingLegal
                  ? lang === 'ne'
                    ? 'सुरक्षित हुँदै...'
                    : 'Saving...'
                  : lang === 'ne'
                  ? 'दर्ता विवरण सुरक्षित गर्नुहोस्'
                  : 'Save Legal Details'}
              </Button>
            </div>
          </div>
        </form>

        {/* Document Upload + AI OCR */}
        <div className="rounded-xl border border-[#D2DFD7] bg-[#F4F7F5] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#0C2A1E]">
              {lang === 'ne' ? 'कागजात अपलोड (दर्ता प्रमाणपत्र / PAN / परिचयपत्र)' : 'Upload Verification Documents'}
            </p>
            <span className="text-xs text-[#496257]">PDF / PNG / JPG / WebP (max 4MB)</span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Select value={docType} onChange={(e) => setDocType(e.target.value)} className="w-full sm:w-64 h-9 bg-white text-xs">
              {Object.entries(DOC_TYPE_LABELS).map(([k, labels]) => (
                <option key={k} value={k}>
                  {lang === 'ne' ? labels.ne : labels.en}
                </option>
              ))}
            </Select>

            <label className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-[#D2DFD7] bg-white hover:bg-[#E8EFEA] text-xs font-medium text-[#0C2A1E] cursor-pointer whitespace-nowrap">
              {uploadingDoc ? <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0F6B46]" /> : <Upload className="w-3.5 h-3.5" />}
              <span>{lang === 'ne' ? 'फाइल अपलोड गर्नुहोस्' : 'Upload File'}</span>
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

            <label className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-[#0F6B46]/30 bg-[#0F6B46]/10 hover:bg-[#0F6B46]/15 text-xs font-medium text-[#0F6B46] cursor-pointer whitespace-nowrap">
              {ocrScanning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ScanLine className="w-3.5 h-3.5" />}
              <span>
                {ocrScanning
                  ? lang === 'ne'
                    ? 'स्क्यान हुँदैछ...'
                    : 'Scanning...'
                  : lang === 'ne'
                  ? 'फोटो अपलोड र AI स्क्यान'
                  : 'Upload & Auto-Fill (OCR)'}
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
          </div>

          {/* Uploaded Documents List */}
          {loadingDocs ? (
            <p className="text-xs text-[#496257]">{lang === 'ne' ? 'कागजात लोड हुँदैछ...' : 'Loading documents...'}</p>
          ) : documents.length === 0 ? (
            <p className="text-xs text-[#496257]">
              {lang === 'ne' ? 'अहिलेसम्म कुनै कागजात अपलोड गरिएको छैन।' : 'No documents uploaded yet.'}
            </p>
          ) : (
            <div className="divide-y divide-[#D2DFD7] rounded-lg border border-[#D2DFD7] bg-white">
              {documents.map((doc) => {
                const docLabel = DOC_TYPE_LABELS[doc.document_type] || DOC_TYPE_LABELS.other;
                return (
                  <div key={doc.id} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-medium text-[#0C2A1E] truncate">
                        {lang === 'ne' ? docLabel.ne : docLabel.en} — <span className="text-[#284035]">{doc.file_name}</span>
                      </p>
                      <p className="text-xs text-[#496257]">
                        {doc.verified_status === 'verified'
                          ? lang === 'ne'
                            ? 'प्रमाणित'
                            : 'Verified'
                          : doc.verified_status === 'rejected'
                          ? lang === 'ne'
                            ? 'अस्वीकृत'
                            : 'Rejected'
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
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#0F6B46] hover:underline whitespace-nowrap"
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
                          className="h-7 px-2 text-[#B91C1C]"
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
      </div>
    </div>
  );
}
