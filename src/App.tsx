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
const SocialImpactPage = lazy(() => import('./pages/SocialImpactPage').then((m) => ({ default: m.SocialImpactPage })));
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
  const lowerPathname = pathname.toLowerCase();

  useEffect(() => {
    const brandSuffix = 'सहकारी बजार नेपाल — Sahakari Bazar Nepal';
    const routeMeta: Record<string, { title: string; description: string; noindex?: boolean }> = {
      '/': {
        title: 'सहकारी बजार नेपाल — Sahakari Bazar | Cooperative & Local Producer Marketplace Nepal',
        description:
          'Sahakari Bazar Nepal — cooperative marketplace in Nepal connecting Nepal cooperatives, farmers, women entrepreneurs, producer groups, and local producers for agricultural products and B2B wholesale.',
      },
      '/marketplace': {
        title: 'स्थानीय र कृषि उत्पादन बजार — Marketplace Nepal | Sahakari Bazar Nepal',
        description:
          'नेपालभरका सहकारी संस्था, किसान, महिला उद्यमी र उत्पादक समूहहरूका कृषि तथा स्थानीय उत्पादनहरू। Browse local products, agricultural products in Nepal, and cooperative goods.',
      },
      '/cooperatives': {
        title: 'सहकारी र उत्पादक निर्देशिका — Cooperatives Directory Nepal | Sahakari Bazar',
        description:
          'प्रदेश र जिल्लाअनुसार नेपालका सहकारी, किसान समूह, महिला उद्यमी र उत्पादकहरूको निर्देशिका। Directory of Nepal cooperatives, cooperative product suppliers, and producer groups.',
      },
      '/social-impact': {
        title: 'सहकारी सामाजिक योगदान अभिलेख — Social Impact Registry | Sahakari Bazar Nepal',
        description:
          'नेपालभरका सहकारी संस्था र उत्पादक समूहहरूले समुदायमा गरेका रक्तदान, स्वास्थ्य शिविर, छात्रवृत्ति, विपद् राहत, सरसफाइ र तालिमका स्व-घोषित सामाजिक योगदानहरू।',
      },
      '/register-cooperative': {
        title: 'पसल तथा उत्पादक दर्ता — Sell on Sahakari Bazar Nepal',
        description:
          'सहकारी संस्था, किसान समूह, महिला उद्यमी वा घरेलु उत्पादकले मोबाइल OTP बाट निःशुल्क अनलाइन पसल खोल्नुहोस्। Register your cooperative or producer shop in Nepal.',
      },
      '/checkout': {
        title: `चेकआउट — ${brandSuffix}`,
        description: 'सहकारी बजार नेपालमा तपाईंको खुद्रा अर्डर सुरक्षित रूपमा पूरा गर्नुहोस्।',
        noindex: true,
      },
      '/track-order': {
        title: `अर्डर ट्र्याक — ${brandSuffix}`,
        description: 'अर्डर नम्बर र सुरक्षा टोकन प्रयोग गरी आफ्नो अर्डरको ताजा स्थिति हेर्नुहोस्।',
        noindex: true,
      },
      '/login': {
        title: `प्रवेश तथा खाता — ${brandSuffix}`,
        description: 'क्रेता, सहकारी, उत्पादक वा एडमिन खातामा प्रवेश गर्नुहोस् वा नयाँ क्रेता खाता खोल्नुहोस्।',
        noindex: true,
      },
      '/account': {
        title: `मेरो खाता र B2B — ${brandSuffix}`,
        description: 'तपाईंका अर्डर, कोटेशन (RFQ), सामूहिक अर्डर र १:१ संवाद व्यवस्थापन गर्नुहोस्।',
        noindex: true,
      },
      '/cooperative': {
        title: `संस्था / विक्रेता ड्यासबोर्ड — ${brandSuffix}`,
        description: 'सहकारी पसल, उत्पादन सूची, अर्डर, सदस्यता र थोक B2B कारोबार व्यवस्थापन गर्नुहोस्।',
        noindex: true,
      },
      '/super-admin': {
        title: `सुपर एडमिन — ${brandSuffix}`,
        description: 'सहकारी बजार नेपाल प्लेटफर्म प्रशासन तथा स्वीकृति प्यानल।',
        noindex: true,
      },
      '/about': {
        title: 'हाम्रो बारेमा — About Sahakari Bazar Nepal',
        description:
          'Sahakari Bazar Nepal (सहकारी बजार नेपाल) — cooperative & local producer marketplace in Nepal for farmers, women entrepreneurs, cooperatives, and B2B wholesale trade.',
      },
      '/faq': {
        title: 'बारम्बार सोधिने प्रश्न (FAQ) — Sahakari Bazar Nepal',
        description:
          'खाता नखोली खरिद, अर्डर ट्र्याक, सहकारी/उत्पादक दर्ता, र थोक B2B कोटेशन सम्बन्धी प्रश्नहरूको उत्तर। FAQs on buying and selling on Sahakari Bazar Nepal.',
      },
      '/terms': {
        title: 'प्रयोगका सर्तहरू — Terms of Service | Sahakari Bazar Nepal',
        description: 'सहकारी बजार नेपाल प्रयोग तथा विक्रेता/क्रेता आचारसंहिता र सर्तहरू।',
      },
      '/privacy': {
        title: 'गोपनीयता नीति — Privacy Policy | Sahakari Bazar Nepal',
        description: 'सहकारी बजार नेपालमा प्रयोगकर्ताको व्यक्तिगत विवरण, कुकी र डेटा सुरक्षा नीति।',
      },
      '/business': {
        title: 'थोक कृषि तथा B2B बजार — Wholesale B2B Marketplace Nepal | Sahakari Bazar',
        description:
          'होटल, मार्ट र वितरकका लागि सहकारी र उत्पादकसँग सिधै थोक अर्डर र कोटेशन (RFQ)। B2B marketplace in Nepal for wholesale agricultural products and cooperative suppliers.',
      },
      '/member-portal': {
        title: `सदस्य उत्पादन पोर्टल — ${brandSuffix}`,
        description: 'सहकारी सदस्यहरूले आफ्ना उत्पादन अपलोड गर्ने र अनुमोदन स्थिति हेर्ने मोबाइल-मैत्री पोर्टल।',
        noindex: true,
      },
    };

    const meta = routeMeta[pathname];
    const isPrivateDynamic = pathname.startsWith('/member-join/');
    const canonicalUrl = `${window.location.origin}${pathname || '/'}`;

    if (
      !lowerPathname.startsWith('/product/') &&
      !lowerPathname.startsWith('/store/') &&
      !lowerPathname.startsWith('/social-impact/') &&
      !lowerPathname.startsWith('/si/')
    ) {
      const pageTitle = meta ? meta.title : `पृष्ठ फेला परेन — ${brandSuffix}`;
      const pageDesc = meta ? meta.description : routeMeta['/'].description;
      document.title = pageTitle;
      setMetaTag('name', 'description', pageDesc);
      setMetaTag('property', 'og:title', pageTitle);
      setMetaTag('property', 'og:description', pageDesc);
      setMetaTag('property', 'og:url', canonicalUrl);
      setMetaTag('name', 'twitter:title', pageTitle);
      setMetaTag('name', 'twitter:description', pageDesc);
    }

    const shouldNoindex = Boolean(meta?.noindex || isPrivateDynamic);
    if (
      !lowerPathname.startsWith('/product/') &&
      !lowerPathname.startsWith('/store/') &&
      !lowerPathname.startsWith('/social-impact/') &&
      !lowerPathname.startsWith('/si/')
    ) {
      if (shouldNoindex) {
        setMetaTag('name', 'robots', 'noindex, nofollow');
      } else if (meta) {
        setMetaTag('name', 'robots', 'index, follow');
      } else {
        setMetaTag('name', 'robots', 'noindex, follow');
      }
    }

    const canonical = document.querySelector('link[rel="canonical"]');
    if (canonical) {
      canonical.setAttribute('href', canonicalUrl);
    }
  }, [pathname]);

  if (pathname === '/' || pathname === '') return <HomePage />;
  if (pathname === '/marketplace') return <MarketplacePage />;
  if (pathname === '/cooperatives') return <CooperativesPage />;
  if (lowerPathname === '/social-impact') return <SocialImpactPage />;
  if (lowerPathname.startsWith('/social-impact/')) {
    const rawId = pathname.slice('/social-impact/'.length).split('/')[0];
    const itemId = safeDecodeSlug(rawId).replace(/[^\w-]/g, '');
    if (!itemId) return <SocialImpactPage />;
    return <SocialImpactPage initialItemId={itemId} />;
  }
  if (lowerPathname.startsWith('/si/')) {
    const rawCode = pathname.slice('/si/'.length).split('/')[0];
    const code = safeDecodeSlug(rawCode).replace(/[^\w-]/g, '');
    if (!code) return <SocialImpactPage />;
    return <SocialImpactPage initialItemId={code} />;
  }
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
