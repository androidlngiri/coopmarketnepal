import { ArrowRight, Building2, FileText, Handshake, MessageSquare, PackageCheck, ShieldCheck, Users } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Button } from '../components/ui/button';

export function BusinessBuyersPage() {
  const { lang, navigate, user } = useApp();
  const b2bTarget = !user
    ? `/login?redirect=${encodeURIComponent('/account?tab=b2b')}`
    : user.role === 'cooperative_admin' || user.role === 'cooperative_staff'
    ? '/cooperative?tab=b2b'
    : '/account?tab=b2b';
  const accountTarget = !user
    ? `/login?redirect=${encodeURIComponent('/account')}`
    : user.role === 'super_admin'
    ? '/super-admin'
    : user.role === 'cooperative_admin' || user.role === 'cooperative_staff'
    ? '/cooperative'
    : '/account';

  const capabilities = [
    {
      icon: FileText,
      titleNe: 'आधिकारिक कोटेशन (RFQ)',
      titleEn: 'Formal Quotations (RFQ)',
      descNe: 'आवश्यक परिमाण, डेलिभरी स्थान र समयसीमा खुलाएर एक वा बढी सहकारीसँग मूल्य प्रस्ताव माग्नुहोस्।',
      descEn: 'Request structured quotes specifying volume, delivery location, and schedule from verified cooperatives.',
      ctaNe: 'कोटेशन सुरु गर्नुहोस्',
      ctaEn: 'Start RFQ',
      href: b2bTarget,
    },
    {
      icon: PackageCheck,
      titleNe: 'थोक अर्डर र आपूर्ति क्षमता',
      titleEn: 'Bulk Orders & Capacity',
      descNe: 'होटल, मार्ट, वितरक र संस्थाहरूका लागि न्यूनतम अर्डर परिमाण (MOQ) र नियमित आपूर्ति क्षमता तुलना गर्नुहोस्।',
      descEn: 'Compare MOQ and recurring supply capacity tailored for hotels, marts, distributors, and institutions.',
      ctaNe: 'थोक सूची हेर्नुहोस्',
      ctaEn: 'Browse Wholesale',
      href: '/marketplace?b2bOnly=1',
    },
    {
      icon: Handshake,
      titleNe: 'प्रत्यक्ष दरभाउ र सर्त वार्ता',
      titleEn: 'Direct Price Negotiation',
      descNe: 'बिचौलिया बिना उत्पादक संस्थासँग सिधै दरभाउ, प्याकेजिङ र भुक्तानी सर्तमा सहमति गर्नुहोस्।',
      descEn: 'Negotiate rates, packaging, and delivery terms directly with producers without intermediaries.',
      ctaNe: 'वार्ता प्यानल खोल्नुहोस्',
      ctaEn: 'Open Negotiations',
      href: b2bTarget,
    },
    {
      icon: Users,
      titleNe: 'सामूहिक अर्डर (Group Orders)',
      titleEn: 'Collaborative Group Orders',
      descNe: 'ठूलो परिमाण पूरा गर्न धेरै सहकारी वा कृषक समूहको उत्पादन एकै ठाउँमा जोडेर खरिद गर्नुहोस्।',
      descEn: 'Pool supply across multiple cooperatives or producer groups to fulfill large wholesale orders.',
      ctaNe: 'सामूहिक अर्डर हेर्नुहोस्',
      ctaEn: 'View Group Orders',
      href: b2bTarget,
    },
  ];

  return (
    <div className="space-y-12 pb-12">
      <section className="bg-gradient-to-br from-[#0C2E22] via-[#103D2D] to-[#1D4E89] text-white border-b border-[#144433]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-6">
          <div className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-[#F0B44C]">
            <Building2 className="w-4 h-4 shrink-0" />
            <span>{lang === 'ne' ? 'व्यवसायी तथा संस्थागत खरिदकर्ताका लागि' : 'For Business & Institutional Buyers'}</span>
          </div>
          <h1 className="font-display text-3xl sm:text-4xl lg:text-[2.75rem] font-bold leading-tight max-w-3xl text-white">
            {lang === 'ne'
              ? 'नेपालभरका प्रमाणित सहकारी र उत्पादकसँग सिधै थोक व्यापार गर्नुहोस्'
              : 'Source Directly in Bulk from Verified Nepali Cooperatives & Producers'}
          </h1>
          <p className="text-base sm:text-lg text-[#DCE8E2] max-w-2xl leading-relaxed">
            {lang === 'ne'
              ? 'होटल, किराना मार्ट, रेस्टुरेन्ट, निर्यातकर्ता र संस्थाहरूका लागि पारदर्शी थोक मूल्य, आधिकारिक कोटेशन (RFQ) र प्रत्यक्ष १:१ वार्ता सुविधा।'
              : 'Transparent wholesale pricing, formal RFQ quotations, and direct 1:1 seller negotiations for hotels, marts, restaurants, exporters, and institutions.'}
          </p>
          <div className="flex flex-wrap gap-3 pt-1">
            <Button
              size="lg"
              className="bg-[#0F6B46] hover:bg-[#158A5B] text-white border border-white/20"
              onClick={() => navigate('/marketplace?b2bOnly=1')}
            >
              <span>{lang === 'ne' ? 'थोक उत्पादनहरू हेर्नुहोस्' : 'Browse Wholesale Catalog'}</span>
              <ArrowRight className="w-4 h-4" />
            </Button>
            <Button
              size="lg"
              variant="outline"
              className="bg-white/10 hover:bg-white/20 text-white border-white/30"
              onClick={() => navigate(b2bTarget)}
            >
              <MessageSquare className="w-4 h-4" />
              <span>{lang === 'ne' ? 'मेरो कोटेशन र वार्ता' : 'My RFQs & Negotiations'}</span>
            </Button>
          </div>
        </div>
      </section>

      <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6">
        <div className="border-b border-[#E5E7EB] pb-3">
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#18181B]">
            {lang === 'ne' ? 'थोक खरिदका मुख्य सुविधाहरू' : 'Key Wholesale Capabilities'}
          </h2>
          <p className="text-sm sm:text-base text-[#1F2937] mt-1">
            {lang === 'ne'
              ? 'खुद्रा बजारभन्दा छुट्टै, व्यावसायिक खरिद प्रक्रियालाई छिटो र भरपर्दो बनाउने प्रणाली।'
              : 'Purpose-built workflows that streamline institutional sourcing beyond retail checkout.'}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {capabilities.map((cap) => {
            const Icon = cap.icon;
            return (
              <a
                key={cap.titleEn}
                href={cap.href}
                onClick={(e) => {
                  e.preventDefault();
                  navigate(cap.href);
                }}
                className="group bg-white border border-[#E5E7EB] hover:border-[#1D4E89]/60 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4E89] rounded-xl p-5 flex flex-col justify-between gap-4 transition-all duration-150 cursor-pointer"
              >
                <div className="space-y-3">
                  <span className="w-10 h-10 rounded-xl bg-[#EBF2FA] text-[#1D4E89] flex items-center justify-center">
                    <Icon className="w-5 h-5" />
                  </span>
                  <h3 className="text-base sm:text-lg font-bold text-[#18181B] group-hover:text-[#1D4E89] transition-colors">
                    {lang === 'ne' ? cap.titleNe : cap.titleEn}
                  </h3>
                  <p className="text-sm text-[#1F2937] leading-relaxed">{lang === 'ne' ? cap.descNe : cap.descEn}</p>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D4E89] group-hover:underline">
                  <span>{lang === 'ne' ? cap.ctaNe : cap.ctaEn}</span>
                  <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                </span>
              </a>
            );
          })}
        </div>
      </section>

      <section className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="bg-[#EAF4EE] border border-[#C6DCCE] rounded-xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F6B46]">
              <ShieldCheck className="w-4 h-4" />
              <span>{lang === 'ne' ? 'प्रत्यक्ष र सुरक्षित प्रक्रिया' : 'Direct & Transparent Sourcing'}</span>
            </div>
            <h2 className="font-display text-2xl font-bold text-[#18181B]">
              {lang === 'ne' ? '३ सरल चरणमा थोक अर्डर सुरु गर्नुहोस्' : 'Start Wholesale Sourcing in 3 Simple Steps'}
            </h2>
            <p className="text-sm sm:text-base text-[#1F2937]">
              {lang === 'ne'
                ? '१. प्रमाणित सहकारी वा उत्पादन छान्नुहोस् → २. कोटेशन माग वा १:१ संवाद पठाउनुहोस् → ३. सहमति भएपछि सिधै आपूर्ति लिनुहोस्।'
                : '1. Select a verified supplier or listing → 2. Send an RFQ or 1:1 chat message → 3. Confirm terms and arrange direct fulfillment.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0">
            <Button size="lg" onClick={() => navigate('/cooperatives')}>
              {lang === 'ne' ? 'साझेदार निर्देशिका' : 'Supplier Directory'}
            </Button>
            <Button size="lg" variant="outline" className="bg-white" onClick={() => navigate(accountTarget)}>
              {user
                ? lang === 'ne'
                  ? 'मेरो खाता / ड्यासबोर्ड'
                  : 'My Dashboard'
                : lang === 'ne'
                ? 'प्रवेश / खाता'
                : 'Sign In'}
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}
