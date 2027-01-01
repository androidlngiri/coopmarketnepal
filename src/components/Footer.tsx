import { useApp } from '../context/AppContext';
import { formatDateBS } from '../lib/bs-date';
import { t } from '../lib/i18n';
import { PWAInstallButton } from './PWAInstallButton';
import { BrandLogo } from './BrandLogo';

export function Footer() {
  const { lang, navigate, user } = useApp();
  const todayBs = formatDateBS(new Date(), lang);
  const isExistingCoopOrAdmin = Boolean(user && user.role !== 'buyer');
  const workspacePath = user?.role === 'super_admin' ? '/super-admin' : '/cooperative';
  const workspaceLabel =
    user?.role === 'super_admin'
      ? lang === 'ne'
        ? 'सुपर एडमिन प्यानल'
        : 'Super Admin Panel'
      : lang === 'ne'
      ? 'सहकारी ड्यासबोर्ड'
      : 'Cooperative Dashboard';

  return (
    <footer className="mt-16 bg-[#0C2E22] text-[#E6F0EB] pb-[calc(64px+env(safe-area-inset-bottom))] md:pb-0">
      <div className="h-[3px] w-full bg-gradient-to-r from-[#0F6B46] via-[#C27D0E] to-[#1D4E89]" aria-hidden="true" />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 grid grid-cols-1 md:grid-cols-4 gap-8">
        <div className="md:col-span-2 space-y-3">
          <div className="flex items-center gap-3">
            <BrandLogo variant="dark" size={40} title={t('fullPlatformTitle', lang)} />
            <p className="font-display text-lg sm:text-xl font-bold text-white leading-snug">{t('fullPlatformTitle', lang)}</p>
          </div>
          <p className="text-[15px] text-[#F3F4F6] max-w-md leading-relaxed">
            {lang === 'ne'
              ? 'नेपालभरका सहकारी संस्था, कृषि उत्पादक, किसान, महिला उद्यमी, घरेलु उद्योग तथा उत्पादक समूहहरूलाई स्वतन्त्र अनलाइन पसल, थोक B2B कारोबार, कोटेशन र प्रत्यक्ष वार्ता प्रणाली प्रदान गर्ने सहकारी बजार नेपाल।'
              : "Sahakari Bazar Nepal connects cooperatives, agricultural producers, farmers, women's producer groups, marketing organizations, and cottage industries with retail and B2B digital commerce."}
          </p>
          <p className="text-xs sm:text-sm text-[#E5E7EB] tabular-nums">
            {lang === 'ne' ? `आज मिति: ${todayBs}` : `Date: ${todayBs}`}
          </p>
          <div className="pt-1">
            <PWAInstallButton variant="footer" />
          </div>
        </div>

        <div className="space-y-2.5 text-sm">
          <p className="font-semibold text-[#F0B44C]">{lang === 'ne' ? 'प्लेटफर्म' : 'Platform'}</p>
          <ul className="space-y-2 text-[#F3F4F6]">
            <li>
              <a
                href="/marketplace"
                onClick={(e) => {
                  e.preventDefault();
                  navigate('/marketplace');
                }}
                className="hover:text-white transition-colors"
              >
                {t('navMarketplace', lang)}
              </a>
            </li>
            <li>
              <a
                href="/cooperatives"
                onClick={(e) => {
                  e.preventDefault();
                  navigate('/cooperatives');
                }}
                className="hover:text-white transition-colors"
              >
                {t('navCooperatives', lang)}
              </a>
            </li>
            <li>
              <a
                href="/social-impact"
                onClick={(e) => {
                  e.preventDefault();
                  navigate('/social-impact');
                }}
                className="hover:text-white transition-colors"
              >
                {t('navSocialImpact', lang)}
              </a>
            </li>
            <li>
              {isExistingCoopOrAdmin ? (
                <a
                  href={workspacePath}
                  onClick={(e) => {
                    e.preventDefault();
                    navigate(workspacePath);
                  }}
                  className="hover:text-white transition-colors"
                >
                  {workspaceLabel}
                </a>
              ) : (
                <a
                  href="/register-cooperative"
                  onClick={(e) => {
                    e.preventDefault();
                    navigate('/register-cooperative');
                  }}
                  className="hover:text-white transition-colors"
                >
                  {t('navRegisterCoop', lang)}
                </a>
              )}
            </li>
            <li>
              <a
                href="/business"
                onClick={(e) => {
                  e.preventDefault();
                  navigate('/business');
                }}
                className="hover:text-white transition-colors"
              >
                {lang === 'ne' ? 'व्यवसायी / थोक खरिद (B2B)' : 'For Business Buyers (B2B)'}
              </a>
            </li>
            <li>
              <a
                href="/track-order"
                onClick={(e) => {
                  e.preventDefault();
                  navigate('/track-order');
                }}
                className="hover:text-white transition-colors"
              >
                {t('navTrackOrder', lang)}
              </a>
            </li>
          </ul>
        </div>

        <div className="space-y-2.5 text-sm">
          <p className="font-semibold text-[#F0B44C]">{lang === 'ne' ? 'जानकारी तथा नीति' : 'Legal & Help'}</p>
          <ul className="space-y-2 text-[#F3F4F6]">
            <li>
              <a
                href="/about"
                onClick={(e) => {
                  e.preventDefault();
                  navigate('/about');
                }}
                className="hover:text-white transition-colors"
              >
                {lang === 'ne' ? 'हाम्रो बारेमा' : 'About Platform'}
              </a>
            </li>
            <li>
              <a
                href="/faq"
                onClick={(e) => {
                  e.preventDefault();
                  navigate('/faq');
                }}
                className="hover:text-white transition-colors"
              >
                {lang === 'ne' ? 'बारम्बार सोधिने प्रश्न' : 'FAQ'}
              </a>
            </li>
            <li>
              <a
                href="/terms"
                onClick={(e) => {
                  e.preventDefault();
                  navigate('/terms');
                }}
                className="hover:text-white transition-colors"
              >
                {lang === 'ne' ? 'प्रयोगका सर्तहरू' : 'Terms of Service'}
              </a>
            </li>
            <li>
              <a
                href="/privacy"
                onClick={(e) => {
                  e.preventDefault();
                  navigate('/privacy');
                }}
                className="hover:text-white transition-colors"
              >
                {lang === 'ne' ? 'गोपनीयता नीति' : 'Privacy Policy'}
              </a>
            </li>
          </ul>
        </div>
      </div>

      <div className="border-t border-white/10 py-4 px-4 sm:px-6">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#E5E7EB]">
          <span>
            {lang === 'ne'
              ? '© २०८३ सहकारी बजार नेपाल। सर्वाधिकार सुरक्षित।'
              : '© 2026 Sahakari Bazar Nepal (sahakaribazar.com). All rights reserved.'}
          </span>
          <span>
            {lang === 'ne'
              ? 'नेपाली उत्पादनको प्रवर्द्धन — सिधै उत्पादकबाट तपाईंको घरमा'
              : 'Made in Nepal · Direct from local producers to your home'}
          </span>
        </div>
      </div>
    </footer>
  );
}
