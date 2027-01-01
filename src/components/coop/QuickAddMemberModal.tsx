import { useEffect, useState } from 'react';
import { Camera, Lock, Loader2, UserPlus, X } from 'lucide-react';
import { apiFetch } from '../../lib/utils';
import { Button } from '../ui/button';
import { Input, Textarea } from '../ui/input';
import { toast } from 'sonner';

export interface CoopMemberItem {
  id: string;
  member_code?: string | null;
  name_ne: string;
  name_en: string;
  ward_or_village?: string | null;
  district?: string | null;
  phone?: string | null;
  bio_ne?: string | null;
  bio_en?: string | null;
  photo_url?: string | null;
  is_active?: boolean;
  user_id?: string | null;
  account_status?: 'none' | 'pending' | 'active' | 'rejected';
  phone_verified_at?: string | null;
  product_count?: number;
}

interface QuickAddMemberModalProps {
  open: boolean;
  lang: 'ne' | 'en';
  defaultDistrict?: string;
  editingMember?: CoopMemberItem | null;
  onClose: () => void;
  onSaved: (member: CoopMemberItem) => void;
}

export function QuickAddMemberModal({
  open,
  lang,
  defaultDistrict = '',
  editingMember = null,
  onClose,
  onSaved,
}: QuickAddMemberModalProps) {
  const [nameNe, setNameNe] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [wardOrVillage, setWardOrVillage] = useState('');
  const [district, setDistrict] = useState(defaultDistrict);
  const [phone, setPhone] = useState('');
  const [memberCode, setMemberCode] = useState('');
  const [bioNe, setBioNe] = useState('');
  const [photoPreview, setPhotoPreview] = useState('');
  const [photoBase64, setPhotoBase64] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingMember) {
      setNameNe(editingMember.name_ne || '');
      setNameEn(editingMember.name_en || '');
      setWardOrVillage(editingMember.ward_or_village || '');
      setDistrict(editingMember.district || defaultDistrict || '');
      setPhone(editingMember.phone || '');
      setMemberCode(editingMember.member_code || '');
      setBioNe(editingMember.bio_ne || '');
      setPhotoPreview(editingMember.photo_url || '');
      setPhotoBase64('');
    } else {
      setNameNe('');
      setNameEn('');
      setWardOrVillage('');
      setDistrict(defaultDistrict || '');
      setPhone('');
      setMemberCode('');
      setBioNe('');
      setPhotoPreview('');
      setPhotoBase64('');
    }
  }, [open, editingMember, defaultDistrict]);

  if (!open) return null;

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast.error(lang === 'ne' ? 'फोटो २ MB भन्दा सानो हुनुपर्छ।' : 'Photo must be under 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      setPhotoPreview(dataUrl);
      setPhotoBase64(dataUrl);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNe = nameNe.trim() || nameEn.trim();
    if (!cleanNe) {
      toast.error(lang === 'ne' ? 'सदस्य / उत्पादकको नाम लेख्नुहोस्।' : 'Please enter the member / producer name.');
      return;
    }
    setSaving(true);
    const payload: Record<string, unknown> = {
      nameNe: cleanNe,
      nameEn: nameEn.trim() || cleanNe,
      wardOrVillage: wardOrVillage.trim(),
      district: district.trim(),
      phone: phone.trim(),
      memberCode: memberCode.trim(),
      bioNe: bioNe.trim(),
    };
    if (photoBase64) payload.photoBase64 = photoBase64;
    else if (!photoPreview && editingMember?.photo_url) payload.photoUrl = '';

    const res = editingMember
      ? await apiFetch<{ member: CoopMemberItem }>(`/api/coop-dashboard/members/${editingMember.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        })
      : await apiFetch<{ member: CoopMemberItem }>('/api/coop-dashboard/members', {
          method: 'POST',
          body: JSON.stringify(payload),
        });

    setSaving(false);
    if (!res.ok) {
      toast.error(res.error || (lang === 'ne' ? 'सुरक्षित गर्न सकिएन।' : 'Failed to save member.'));
      return;
    }
    toast.success(
      editingMember
        ? lang === 'ne'
          ? 'सदस्य विवरण अद्यावधिक भयो।'
          : 'Member updated.'
        : lang === 'ne'
        ? 'नयाँ सदस्य थपियो र छान्नको लागि तयार छ।'
        : 'Member added successfully.'
    );
    onSaved(res.data.member);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="bg-white border border-[#E5E7EB] rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#F3F4F6] sticky top-0 bg-white z-10">
          <div className="flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-[#0F6B46]" />
            <h3 className="font-semibold text-sm text-[#18181B]">
              {editingMember
                ? lang === 'ne'
                  ? 'सदस्य विवरण सम्पादन'
                  : 'Edit Member'
                : lang === 'ne'
                ? 'नयाँ सदस्य / उत्पादक थप्नुहोस्'
                : 'Add New Member / Producer'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[#4B5563] hover:bg-[#FAFAFA] cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="flex items-center gap-4">
            <label className="relative w-16 h-16 rounded-full border border-dashed border-[#0F6B46]/50 bg-[#FAFAFA] flex items-center justify-center overflow-hidden cursor-pointer shrink-0 hover:bg-[#F3F4F6] transition-colors">
              {photoPreview ? (
                <img src={photoPreview} alt="Member" className="w-full h-full object-cover" />
              ) : (
                <Camera className="w-5 h-5 text-[#0F6B46]" />
              )}
              <input type="file" accept="image/*" className="hidden" onChange={handlePhotoChange} />
            </label>
            <div className="text-xs text-[#4B5563] space-y-1">
              <p className="font-medium text-[#18181B]">
                {lang === 'ne' ? 'सदस्यको फोटो (ऐच्छिक)' : 'Member Photo (Optional)'}
              </p>
              <p>
                {lang === 'ne'
                  ? 'फोटो राख्दा ग्राहकले वास्तविक किसान/उद्यमी चिन्न सक्छन्।'
                  : 'Builds buyer trust by showing the real producer.'}
              </p>
              {photoPreview && (
                <button
                  type="button"
                  onClick={() => {
                    setPhotoPreview('');
                    setPhotoBase64('');
                  }}
                  className="text-[#DC2626] hover:underline cursor-pointer"
                >
                  {lang === 'ne' ? 'फोटो हटाउनुहोस्' : 'Remove photo'}
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#18181B]">
                {lang === 'ne' ? 'पूरा नाम (नेपाली) *' : 'Full Name (Nepali) *'}
              </label>
              <Input
                value={nameNe}
                onChange={(e) => setNameNe(e.target.value)}
                placeholder={lang === 'ne' ? 'जस्तै: सीता गुरुङ' : 'e.g. Sita Gurung'}
                required
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#1F2937]">
                {lang === 'ne' ? 'नाम (अङ्ग्रेजी - ऐच्छिक)' : 'Name (English - Optional)'}
              </label>
              <Input
                value={nameEn}
                onChange={(e) => setNameEn(e.target.value)}
                placeholder="Sita Gurung"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#18181B]">
                {lang === 'ne' ? 'गाउँ / टोल / वडा (पब्लिकमा देखिने)' : 'Village / Ward (Public)'}
              </label>
              <Input
                value={wardOrVillage}
                onChange={(e) => setWardOrVillage(e.target.value)}
                placeholder={lang === 'ne' ? 'जस्तै: सूर्योदय-४, कन्याम' : 'e.g. Ward 4, Kanyam'}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#18181B]">
                {lang === 'ne' ? 'जिल्ला' : 'District'}
              </label>
              <Input
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                placeholder={lang === 'ne' ? 'जस्तै: इलाम' : 'e.g. Ilam'}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#FAFAFA] border border-[#E5E7EB] rounded-xl p-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#18181B] inline-flex items-center gap-1">
                <Lock className="w-3 h-3 text-[#0F6B46]" />
                {lang === 'ne' ? 'फोन नं. (गोप्य)' : 'Phone (Private)'}
              </label>
              <Input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="98XXXXXXXX"
                className="bg-white"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#1F2937]">
                {lang === 'ne' ? 'सदस्य कोड / नं. (ऐच्छिक)' : 'Member Code (Optional)'}
              </label>
              <Input
                value={memberCode}
                onChange={(e) => setMemberCode(e.target.value)}
                placeholder="M-014"
                className="bg-white"
              />
            </div>
            <p className="sm:col-span-2 text-[13px] text-[#4B5563]">
              {lang === 'ne'
                ? 'सुरक्षा नोट: फोन नम्बर र सदस्य कोड ग्राहकलाई पब्लिक पेजमा कहिल्यै देखाइँदैन; सबै अर्डर सहकारीकै मार्फत आउनेछ।'
                : 'Privacy note: Phone number and member code are never shown publicly. All orders flow safely through your cooperative.'}
            </p>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-[#1F2937]">
              {lang === 'ne' ? '१ लाइन छोटो परिचय (ऐच्छिक - पब्लिक)' : '1-line Intro (Optional - Public)'}
            </label>
            <Textarea
              rows={2}
              value={bioNe}
              onChange={(e) => setBioNe(e.target.value)}
              placeholder={
                lang === 'ne'
                  ? 'जस्तै: १५ वर्षदेखि अर्ग्यानिक चिया खेती गर्दै आएकी किसान सदस्य।'
                  : 'e.g. Growing organic highland tea for 15 years.'
              }
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#F3F4F6]">
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
              {lang === 'ne' ? 'रद्द' : 'Cancel'}
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                  {lang === 'ne' ? 'सुरक्षित हुँदैछ...' : 'Saving...'}
                </>
              ) : editingMember ? (
                lang === 'ne' ? 'अपडेट गर्नुहोस्' : 'Update Member'
              ) : (
                lang === 'ne' ? 'सदस्य थप्नुहोस्' : 'Save Member'
              )}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
