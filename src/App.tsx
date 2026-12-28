import { Suspense, lazy, useEffect } from 'react';
import { Toaster } from 'sonner';
import { AppProvider, useApp } from './context/AppContext';
import { safeDecodeSlug } from './lib/utils';
import { Header } from './components/Header';
import { CartDrawer } from './components/CartDrawer';
import { Footer } from './components/Footer';
import { MobileBottomNav } from './components/MobileBottomNav';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAMobileBanner } from './components/PWAMobileBanner';
import { CookieConsentBanner } from './components/CookieConsentBanner';
import { HomePage } from './pages/HomePage';

// Lazy-load secondary and dashboard routes so mobile homepage loads fast
const MarketplacePage = lazy(() => import('./pages/MarketplacePage').then((m) => ({ default: m.MarketplacePage })));
const CooperativesPage = lazy(() => import('./pages/CooperativesPage').then((m) => ({ default: m.CooperativesPage })));
const StorefrontPage = lazy(() => import('./pages/StorefrontPage').then((m) => ({ default: m.StorefrontPage })));
const ProductDetailPage = lazy(() => import('./pages/ProductDetailPage').then((m) => ({ default: m.ProductDetailPage })));
const RegisterCooperativePage = lazy(() => import('./pages/RegisterCooperativePage').then((m) => ({ default: m.RegisterCooperativePage })));
const CheckoutPage = lazy(() => import('./pages/CheckoutPage').then((m) => ({ default: m.CheckoutPage })));
const TrackOrderPage = lazy(() => import('./pages/TrackOrderPage').then((m) => ({ default: m.TrackOrderPage })));
const AuthPage = lazy(() => import('./pages/AuthPage').then((m) => ({ default: m.AuthPage })));
const BuyerAccountPage = lazy(() => import('./pages/BuyerAccountPage').then((m) => ({ default: m.BuyerAccountPage })));
const CooperativeDashboardPage = lazy(() => import('./pages/CooperativeDashboardPage').then((m) => ({ default: m.CooperativeDashboardPage })));
const SuperAdminDashboardPage = lazy(() => import('./pages/SuperAdminDashboardPage').then((m) => ({ default: m.SuperAdminDashboardPage })));
const LegalPage = lazy(() => import('./pages/LegalPage').then((m) => ({ default: m.LegalPage })));
const BusinessBuyersPage = lazy(() => import('./pages/BusinessBuyersPage').then((m) => ({ default: m.BusinessBuyersPage })));
const MemberJoinPage = lazy(() => import('./pages/MemberJoinPage').then((m) => ({ default: m.MemberJoinPage })));
const MemberPortalPage = lazy(() => import('./pages/MemberPortalPage').then((m) => ({ default: m.MemberPortalPage })));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })));

function RouteLoadingFallback() {
  const { lang } = useApp();
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16 flex items-center justify-center">
      <div
        className="w-7 h-7 rounded-full border-2 border-[#E5E7EB] border-t-[#0F6B46] animate-spin"
        role="status"
        aria-label={lang === 'ne' ? 'लोड हुँदैछ' : 'Loading'}
      />
    </div>
  );
}

function setMetaTag(attr: 'name' | 'property', key: string, content: string) {
  let el = document.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function RouterView() {
  const { currentPath } = useApp();
  const rawPathname = currentPath.split('?')[0] || '/';
  const pathname = rawPathname.length > 1 ? rawPathname.replace(/\/+$/, '') || '/' : '/';

  useEffect(() => {
    const brandSuffix = 'सहकारी बजार नेपाल — Sahakari Bazar Nepal';
    const routeMeta: Record<string, { title: string; description: string }> = {
      '/': {
        title: brandSuffix,
        description:
          'सहकारी बजार नेपाल — नेपालभरका सहकारी संस्था, कृषि उत्पादक, किसान, महिला उद्यमी तथा उत्पादक समूहहरूको अनलाइन बजार र थोक B2B प्लेटफर्म।',
      },
      '/marketplace': {
        title: `बजार — ${brandSuffix}`,
        description: 'नेपालभरका सहकारी तथा स्थानीय उत्पादकहरूका शुद्ध कृषि, दुग्ध, चिया, मह, हस्तकला र अन्य उत्पादनहरू ब्राउज गर्नुहोस्।',
      },
      '/cooperatives': {
        title: `संस्था तथा समूह निर्देशिका — ${brandSuffix}`,
        description: 'प्रदेश र जिल्ला अनुसार नेपालका दर्ता भएका सहकारी, किसान समूह र महिला उद्यमी पसलहरूको निर्देशिका हेर्नुहोस्।',
      },
      '/register-cooperative': {
        title: `संस्था तथा समूह दर्ता — ${brandSuffix}`,
        description: 'आफ्नो सहकारी, किसान समूह, महिला उद्यमी वा घरेलु उद्योगलाई मोबाइल OTP मार्फत छिटो अनलाइन पसल खोल्नुहोस्।',
      },
      '/checkout': {
        title: `चेकआउट — ${brandSuffix}`,
        description: 'सहकारी बजार नेपालमा तपाईंको खुद्रा अर्डर सुरक्षित रूपमा पूरा गर्नुहोस्।',
      },
      '/track-order': {
        title: `अर्डर ट्र्याक — ${brandSuffix}`,
        description: 'अर्डर नम्बर र सुरक्षा टोकन प्रयोग गरी आफ्नो अर्डरको ताजा स्थिति हेर्नुहोस्।',
      },
      '/login': {
        title: `प्रवेश तथा खाता — ${brandSuffix}`,
        description: 'क्रेता, सहकारी, उत्पादक वा एडमिन खातामा प्रवेश गर्नुहोस् वा नयाँ क्रेता खाता खोल्नुहोस्।',
      },
      '/account': {
        title: `मेरो खाता र B2B — ${brandSuffix}`,
        description: 'तपाईंका अर्डर, कोटेशन (RFQ), सामूहिक अर्डर र १:१ संवाद व्यवस्थापन गर्नुहोस्।',
      },
      '/cooperative': {
        title: `संस्था / विक्रेता ड्यासबोर्ड — ${brandSuffix}`,
        description: 'सहकारी पसल, उत्पादन सूची, अर्डर, सदस्यता र थोक B2B कारोबार व्यवस्थापन गर्नुहोस्।',
      },
      '/super-admin': {
        title: `सुपर एडमिन — ${brandSuffix}`,
        description: 'सहकारी बजार नेपाल प्लेटफर्म प्रशासन तथा स्वीकृति प्यानल।',
      },
      '/about': {
        title: `हाम्रो बारेमा — ${brandSuffix}`,
        description: 'सहकारी बजार नेपालको उद्देश्य, सेवाहरू र डिजिटल B2B/खुद्रा व्यापार प्रणालीको बारेमा जानकारी।',
      },
      '/faq': {
        title: `बारम्बार सोधिने प्रश्न — ${brandSuffix}`,
        description: 'खरिद, दर्ता, थोक अर्डर, कोटेशन र डेलिभरी सम्बन्धी सामान्य प्रश्नहरूको उत्तर।',
      },
      '/terms': {
        title: `प्रयोगका सर्तहरू — ${brandSuffix}`,
        description: 'सहकारी बजार नेपाल प्रयोग तथा विक्रेता/क्रेता आचारसंहिता र सर्तहरू।',
      },
      '/privacy': {
        title: `गोपनीयता नीति — ${brandSuffix}`,
        description: 'सहकारी बजार नेपालमा प्रयोगकर्ताको व्यक्तिगत विवरण, कुकी र डेटा सुरक्षा नीति।',
      },
      '/business': {
        title: `थोक खरिद तथा व्यवसायी (B2B) — ${brandSuffix}`,
        description: 'होटल, मार्ट, वितरक र संस्थाहरूका लागि प्रमाणित सहकारी र उत्पादकसँग सिधै थोक अर्डर, कोटेशन (RFQ) र वार्ता।',
      },
      '/member-portal': {
        title: `सदस्य उत्पादन पोर्टल — ${brandSuffix}`,
        description: 'सहकारी सदस्यहरूले आफ्ना उत्पादन अपलोड गर्ने र अनुमोदन स्थिति हेर्ने मोबाइल-मैत्री पोर्टल।',
      },
    };

    const meta = routeMeta[pathname];
    if (!pathname.startsWith('/product/') && !pathname.startsWith('/store/')) {
      const pageTitle = meta ? meta.title : `पृष्ठ फेला परेन — ${brandSuffix}`;
      const pageDesc = meta ? meta.description : routeMeta['/'].description;
      document.title = pageTitle;
      setMetaTag('name', 'description', pageDesc);
      setMetaTag('property', 'og:title', pageTitle);
      setMetaTag('property', 'og:description', pageDesc);
      setMetaTag('name', 'twitter:title', pageTitle);
      setMetaTag('name', 'twitter:description', pageDesc);
    }

    const canonical = document.querySelector('link[rel="canonical"]');
    if (canonical) {
      canonical.setAttribute('href', `${window.location.origin}${pathname || '/'}`);
    }
  }, [pathname]);

  if (pathname === '/' || pathname === '') return <HomePage />;
  if (pathname === '/marketplace') return <MarketplacePage />;
  if (pathname === '/cooperatives') return <CooperativesPage />;
  if (pathname.startsWith('/store/')) {
    const rawSlug = pathname.replace('/store/', '').split('/')[0];
    const slug = safeDecodeSlug(rawSlug);
    if (!slug) return <NotFoundPage />;
    return <StorefrontPage slug={slug} />;
  }
  if (pathname.startsWith('/product/')) {
    const rawSlug = pathname.replace('/product/', '').split('/')[0];
    const slug = safeDecodeSlug(rawSlug);
    if (!slug) return <NotFoundPage />;
    return <ProductDetailPage slug={slug} />;
  }
  if (pathname === '/register-cooperative') return <RegisterCooperativePage />;
  if (pathname === '/checkout') return <CheckoutPage />;
  if (pathname === '/track-order') return <TrackOrderPage />;
  if (pathname === '/login') return <AuthPage />;
  if (pathname === '/account') return <BuyerAccountPage />;
  if (pathname === '/cooperative') return <CooperativeDashboardPage />;
  if (pathname === '/super-admin') return <SuperAdminDashboardPage />;
  if (pathname === '/about') return <LegalPage doc="about" />;
  if (pathname === '/faq') return <LegalPage doc="faq" />;
  if (pathname === '/terms') return <LegalPage doc="terms" />;
  if (pathname === '/privacy') return <LegalPage doc="privacy" />;
  if (pathname === '/business') return <BusinessBuyersPage />;
  if (pathname === '/member-portal') return <MemberPortalPage />;
  if (pathname.startsWith('/member-join/')) {
    const rawCode = pathname.replace('/member-join/', '').split('/')[0];
    const code = safeDecodeSlug(rawCode);
    if (!code) return <NotFoundPage />;
    return <MemberJoinPage code={code} />;
  }

  return <NotFoundPage />;
}

export default function App() {
  return (
    <AppProvider>
      <div className="min-h-screen flex flex-col bg-[#FAFAFA] text-[#18181B]">
        <Header />
        <main className="flex-1 pb-[68px] md:pb-0">
          <Suspense fallback={<RouteLoadingFallback />}>
            <RouterView />
          </Suspense>
        </main>
        <Footer />
        <MobileBottomNav />
        <PWAMobileBanner />
        <CookieConsentBanner />
        <OfflineIndicator />
        <CartDrawer />
        <Toaster position="bottom-right" richColors />
      </div>
    </AppProvider>
  );
}
