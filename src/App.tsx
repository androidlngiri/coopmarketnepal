import { useEffect } from 'react';
import { Toaster } from 'sonner';
import { AppProvider, useApp } from './context/AppContext';
import { Header } from './components/Header';
import { CartDrawer } from './components/CartDrawer';
import { Footer } from './components/Footer';
import { MobileBottomNav } from './components/MobileBottomNav';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAMobileBanner } from './components/PWAMobileBanner';
import { HomePage } from './pages/HomePage';
import { MarketplacePage } from './pages/MarketplacePage';
import { CooperativesPage } from './pages/CooperativesPage';
import { StorefrontPage } from './pages/StorefrontPage';
import { ProductDetailPage } from './pages/ProductDetailPage';
import { RegisterCooperativePage } from './pages/RegisterCooperativePage';
import { CheckoutPage } from './pages/CheckoutPage';
import { TrackOrderPage } from './pages/TrackOrderPage';
import { AuthPage } from './pages/AuthPage';
import { BuyerAccountPage } from './pages/BuyerAccountPage';
import { CooperativeDashboardPage } from './pages/CooperativeDashboardPage';
import { SuperAdminDashboardPage } from './pages/SuperAdminDashboardPage';
import { LegalPage } from './pages/LegalPage';

function RouterView() {
  const { currentPath } = useApp();
  const pathname = currentPath.split('?')[0];

  useEffect(() => {
    const brandSuffix = 'सहकारी, उत्पादक, किसान तथा समूहहरूको राष्ट्रिय साझा बजार';
    const routeTitles: Record<string, string> = {
      '/': brandSuffix,
      '/marketplace': `बजार — ${brandSuffix}`,
      '/cooperatives': `संस्था तथा समूह निर्देशिका — ${brandSuffix}`,
      '/register-cooperative': `संस्था तथा समूह दर्ता — ${brandSuffix}`,
      '/checkout': `चेकआउट — ${brandSuffix}`,
      '/track-order': `अर्डर ट्र्याक — ${brandSuffix}`,
      '/login': `प्रवेश तथा खाता — ${brandSuffix}`,
      '/account': `मेरो खाता र B2B — ${brandSuffix}`,
      '/cooperative': `संस्था / विक्रेता ड्यासबोर्ड — ${brandSuffix}`,
      '/super-admin': `सुपर एडमिन — ${brandSuffix}`,
      '/about': `हाम्रो बारेमा — ${brandSuffix}`,
      '/faq': `बारम्बार सोधिने प्रश्न — ${brandSuffix}`,
      '/terms': `प्रयोगका सर्तहरू — ${brandSuffix}`,
      '/privacy': `गोपनीयता नीति — ${brandSuffix}`,
    };
    if (!pathname.startsWith('/product/')) {
      document.title = routeTitles[pathname] || routeTitles['/'];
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
    const slug = decodeURIComponent(pathname.replace('/store/', '').split('/')[0]);
    return <StorefrontPage slug={slug} />;
  }
  if (pathname.startsWith('/product/')) {
    const slug = decodeURIComponent(pathname.replace('/product/', '').split('/')[0]);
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

  return <HomePage />;
}

export default function App() {
  return (
    <AppProvider>
      <div className="min-h-screen flex flex-col bg-[#F4F7F5] text-[#0C2A1E]">
        <Header />
        <main className="flex-1 pb-[68px] md:pb-0">
          <RouterView />
        </main>
        <Footer />
        <MobileBottomNav />
        <PWAMobileBanner />
        <OfflineIndicator />
        <CartDrawer />
        <Toaster position="bottom-right" richColors />
      </div>
    </AppProvider>
  );
}
