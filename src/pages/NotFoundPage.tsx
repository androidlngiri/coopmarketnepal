import { useEffect } from 'react';
import { Home, Search, Store, PackageCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Button } from '../components/ui/button';

export function NotFoundPage() {
  const { lang, navigate } = useApp();

  useEffect(() => {
    document.documentElement.setAttribute('data-route-404', '1');
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistrations().then((regs) => {
        regs.forEach((r) => {
          void r.update();
        });
      }).catch(() => {});
    }
    let robotsMeta = document.querySelector('meta[name="robots"]') as HTMLMetaElement | null;
    const existed = Boolean(robotsMeta);
    const prevContent = robotsMeta?.content || '';
    if (!robotsMeta) {
      robotsMeta = document.createElement('meta');
      robotsMeta.name = 'robots';
      document.head.appendChild(robotsMeta);
    }
    robotsMeta.content = 'noindex, follow';
    return () => {
      document.documentElement.removeAttribute('data-route-404');
      if (!robotsMeta) return;
      if (existed) robotsMeta.content = prevContent;
      else robotsMeta.remove();
    };
  }, []);

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-16 sm:py-24 text-center">
      <div className="bg-white border border-[#E5E7EB] rounded-2xl p-8 sm:p-12 shadow-sm space-y-6">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-[#E8F4EE] text-[#0F6B46] font-mono text-2xl font-bold border border-[#E5E7EB]">
          404
        </div>
        <div className="space-y-2">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#18181B]">
            {lang === 'ne' ? 'यो पृष्ठ फेला परेन' : 'Page Not Found'}
          </h1>
          <p className="text-sm sm:text-base text-[#1F2937] leading-relaxed">
            {lang === 'ne'
              ? 'तपाईंले खोज्नुभएको लिङ्क हटेको, बदलिएको वा गलत टाइप भएको हुन सक्छ। तलका विकल्पबाट सहजै अघि बढ्नुहोस्।'
              : 'The page you are looking for may have moved, been removed, or the address may be mistyped. Choose a quick link below to continue.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Button onClick={() => navigate('/')}>
            <Home className="w-4 h-4" />
            {lang === 'ne' ? 'गृहपृष्ठमा जानुहोस्' : 'Go to Home'}
          </Button>
          <Button variant="outline" onClick={() => navigate('/marketplace')}>
            <Search className="w-4 h-4" />
            {lang === 'ne' ? 'बजार हेर्नुहोस्' : 'Browse Marketplace'}
          </Button>
          <Button variant="outline" onClick={() => navigate('/cooperatives')}>
            <Store className="w-4 h-4" />
            {lang === 'ne' ? 'सहकारी निर्देशिका' : 'Cooperatives'}
          </Button>
          <Button variant="ghost" onClick={() => navigate('/track-order')}>
            <PackageCheck className="w-4 h-4" />
            {lang === 'ne' ? 'अर्डर ट्र्याक' : 'Track Order'}
          </Button>
        </div>
      </div>
    </div>
  );
}
