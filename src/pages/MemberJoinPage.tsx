import { useEffect, useState } from 'react';
import { CheckCircle2, Clock, LogIn, ShieldCheck, Store } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../lib/utils';
import { SafeImage } from '../components/SafeImage';
import { Button } from '../components/ui/button';
import { Input, Textarea } from '../components/ui/input';
import { toast } from 'sonner';

interface InvitePreview {
  cooperative: {
    id: string;
    slug: string;
    name_ne: string;
    name_en: string;
    cooperative_type?: string | null;
    district?: string | null;
    province?: string | null;
    logo_url?: string | null;
  };
  requireJoinApproval: boolean;
}

export function MemberJoinPage({ code }: { code: string }) {
  const { lang, user, navigate } = useApp();
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [joinedStatus, setJoinedStatus] = useState<'pending' | 'active' | null>(null);

  const [nameNe, setNameNe] = useState('');
  const [wardOrVillage, setWardOrVillage] = useState('');
  const [phone, setPhone] = useState('');
  const [bioNe, setBioNe] = useState('');

  useEffect(() => {
    if (user) {
      setNameNe((prev) => prev || user.full_name_ne || user.full_name || '');
      setPhone((prev) => prev || user.phone || '');
    }
  }, [user]);

  useEffect(() => {
    setLoading(true);
    setError('');
    apiFetch<InvitePreview>(`/api/member-portal/invite/${encodeURIComponent(code)}`)
      .then((res) => {
        if (res.ok) setPreview(res.data);
        else setError(res.error || (lang === 'ne' ? 'आमन्त्रण लिङ्क मान्य छैन।' : 'Invalid invite link.'));
      })
      .finally(() => setLoading(false));
  }, [code, lang]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameNe.trim()) {
      toast.error(lang === 'ne' ? 'कृपया पूरा नाम लेख्नुहोस्।' : 'Please enter your full name.');
      return;
    }
    setSubmitting(true);
    const res = await apiFetch<{ ok: boolean; status: 'pending' | 'active'; alreadyMember?: boolean }>(
      '/api/member-portal/join',
      {
        method: 'POST',
        body: JSON.stringify({
          code,
          nameNe: nameNe.trim(),
          wardOrVillage: wardOrVillage.trim(),
          phone: phone.trim(),
          bioNe: bioNe.trim(),
        }),
      }
    );
    setSubmitting(false);
    if (!res.ok) {
      toast.error(res.error || (lang === 'ne' ? 'जोडिन सकिएन।' : 'Could not join.'));
      return;
    }
    setJoinedStatus(res.data.status);
    toast.success(
      res.data.status === 'active'
        ? lang === 'ne'
          ? 'तपाईं सहकारीमा सफलतापूर्वक जोडिनुभयो!'
          : 'Joined successfully!'
        : lang === 'ne'
        ? 'अनुरोध पठाइयो! सहकारीले स्वीकृत गरेपछि अपलोड सुरु गर्न सक्नुहुन्छ।'
        : 'Request sent! Waiting for cooperative approval.'
    );
  };

  if (loading) {
    return (
      <div className="max-w-lg mx-auto px-4 py-16">
        <div className="h-64 rounded-2xl bg-[#F3F4F6] animate-pulse" />
      </div>
    );
  }

  if (error || !preview) {
    return (
      <div className="max-w-lg mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="font-display text-2xl font-bold text-[#18181B]">
          {lang === 'ne' ? 'आमन्त्रण लिङ्क भेटिएन' : 'Invite Link Unavailable'}
        </h1>
        <p className="text-sm text-[#4B5563]">{error}</p>
        <Button onClick={() => navigate('/')}>{lang === 'ne' ? 'गृहपृष्ठमा जानुहोस्' : 'Go Home'}</Button>
      </div>
    );
  }

  const coopName = lang === 'ne' ? preview.cooperative.name_ne : preview.cooperative.name_en;

  if (joinedStatus) {
    return (
      <div className="max-w-lg mx-auto px-4 py-12">
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-6 text-center space-y-4 shadow-sm">
          {joinedStatus === 'active' ? (
            <CheckCircle2 className="w-12 h-12 text-[#0F6B46] mx-auto" />
          ) : (
            <Clock className="w-12 h-12 text-[#C27D0E] mx-auto" />
          )}
          <h1 className="font-display text-xl font-bold text-[#18181B]">
            {joinedStatus === 'active'
              ? lang === 'ne'
                ? 'स्वागत छ! अब उत्पादन अपलोड गर्नुहोस्'
                : 'Welcome! Ready to Upload'
              : lang === 'ne'
              ? 'अनुरोध सहकारीमा पठाइयो'
              : 'Request Sent for Approval'}
          </h1>
          <p className="text-sm text-[#1F2937] leading-relaxed">
            {joinedStatus === 'active'
              ? lang === 'ne'
                ? `तपाईं "${coopName}" मा सदस्यको रूपमा जोडिनुभएको छ। अब मोबाइलबाटै आफ्ना उत्पादन अपलोड गर्न सक्नुहुन्छ।`
                : `You are linked with ${coopName}. Start uploading your products from the Member Portal.`
              : lang === 'ne'
              ? `"${coopName}" ले तपाईंको सदस्यता स्वीकृत गरेपछि सदस्य पोर्टलबाट आफ्ना उत्पादनहरू अपलोड गर्न सक्नुहुन्छ।`
              : `Once ${coopName} approves your access, you can submit your products directly from the Member Portal.`}
          </p>
          <div className="flex flex-wrap justify-center gap-2 pt-2">
            <Button onClick={() => navigate('/member-portal')}>
              {lang === 'ne' ? 'सदस्य पोर्टल खोल्नुहोस्' : 'Open Member Portal'}
            </Button>
            <Button variant="outline" onClick={() => navigate(`/store/${preview.cooperative.slug}`)}>
              {lang === 'ne' ? 'सहकारी पसल हेर्नुहोस्' : 'View Cooperative Store'}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-lg mx-auto px-4 py-10 space-y-5">
      <div className="bg-white border border-[#E5E7EB] rounded-2xl p-6 space-y-5 shadow-sm">
        <div className="flex items-center gap-3.5 border-b border-[#F3F4F6] pb-4">
          <div className="w-14 h-14 rounded-xl border border-[#E5E7EB] overflow-hidden bg-[#FAFAFA] shrink-0">
            <SafeImage
              src={preview.cooperative.logo_url}
              alt={coopName}
              variant="store"
              compact
              lang={lang}
              className="w-full h-full"
            />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#0F6B46] flex items-center gap-1">
              <Store className="w-3.5 h-3.5" />
              <span>{lang === 'ne' ? 'सदस्य आमन्त्रण' : 'Member Invitation'}</span>
            </p>
            <h1 className="font-display text-lg font-bold text-[#18181B] leading-snug">{coopName}</h1>
            {(preview.cooperative.district || preview.cooperative.province) && (
              <p className="text-xs text-[#4B5563]">
                {[preview.cooperative.district, preview.cooperative.province].filter(Boolean).join(', ')}
              </p>
            )}
          </div>
        </div>

        <p className="text-sm text-[#1F2937] leading-relaxed">
          {lang === 'ne'
            ? 'यस सहकारीअन्तर्गत आफ्ना उत्पादनको फोटो, मूल्य र स्टक मोबाइलबाटै अपलोड गर्न तलको विवरण भर्नुहोस्। तपाईंले पठाएका सामान सहकारीले १ क्लिकमा स्वीकृत गरेपछि पसलमा प्रकाशित हुनेछन्।'
            : 'Join as a member producer to upload your own product photos, pricing, and stock. Your cooperative reviews and publishes them with one click.'}
        </p>

        {!user ? (
          <div className="rounded-xl bg-[#EAF4EE] border border-[#C6DCCE] p-4 space-y-3 text-center">
            <p className="text-xs sm:text-sm text-[#0C2E22] font-medium">
              {lang === 'ne'
                ? 'अगाडि बढ्न पहिले आफ्नो मोबाइल/इमेल खाताबाट लगइन वा नयाँ खाता खोल्नुहोस्।'
                : 'Please sign in or create an account first to join this cooperative.'}
            </p>
            <Button
              className="w-full min-h-[44px]"
              onClick={() => navigate(`/login?redirect=${encodeURIComponent(`/member-join/${code}`)}`)}
            >
              <LogIn className="w-4 h-4 mr-1.5" />
              {lang === 'ne' ? 'लगइन / खाता खोल्नुहोस्' : 'Sign In / Create Account'}
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-[#18181B] mb-1">
                {lang === 'ne' ? 'पूरा नाम *' : 'Full Name *'}
              </label>
              <Input
                required
                value={nameNe}
                onChange={(e) => setNameNe(e.target.value)}
                placeholder={lang === 'ne' ? 'जस्तै: सीता गुरुङ' : 'e.g., Sita Gurung'}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#18181B] mb-1">
                {lang === 'ne' ? 'वडा / गाउँ / टोल' : 'Ward / Village / Area'}
              </label>
              <Input
                value={wardOrVillage}
                onChange={(e) => setWardOrVillage(e.target.value)}
                placeholder={lang === 'ne' ? 'जस्तै: सूर्योदय-४, कन्याम' : 'e.g., Suryodaya-4, Kanyam'}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#18181B] mb-1">
                {lang === 'ne' ? 'सम्पर्क मोबाइल नम्बर (गोप्य रहन्छ)' : 'Phone Number (Kept Private)'}
              </label>
              <Input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="98XXXXXXXX"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#18181B] mb-1">
                {lang === 'ne' ? 'छोटो परिचय (के उत्पादन गर्नुहुन्छ?)' : 'Short Intro (What do you produce?)'}
              </label>
              <Textarea
                rows={2}
                value={bioNe}
                onChange={(e) => setBioNe(e.target.value)}
                placeholder={lang === 'ne' ? 'जस्तै: अर्ग्यानिक चिया, मह र घरायसी अचार' : 'e.g., Organic tea, honey, homemade pickles'}
              />
            </div>
            <p className="text-xs text-[#4B5563] flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#0F6B46] shrink-0" />
              <span>
                {lang === 'ne'
                  ? 'तपाईंको फोन नम्बर सार्वजनिक वेबसाइटमा कहिल्यै देखाइने छैन।'
                  : 'Your phone number is never shown publicly on the storefront.'}
              </span>
            </p>
            <Button type="submit" disabled={submitting} className="w-full min-h-[44px]">
              {submitting
                ? lang === 'ne'
                  ? 'पठाइँदैछ...'
                  : 'Submitting...'
                : preview.requireJoinApproval
                ? lang === 'ne'
                  ? 'सदस्य बन्न अनुरोध पठाउनुहोस्'
                  : 'Request Member Access'
                : lang === 'ne'
                ? 'सहकारीमा जोडिनुहोस्'
                : 'Join Cooperative'}
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
