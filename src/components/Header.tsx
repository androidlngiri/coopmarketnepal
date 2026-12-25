import { useEffect, useState } from 'react';
import { LogIn, LogOut, Menu, Search, ShoppingBag, Store, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { t } from '../lib/i18n';
import { toNepaliDigits } from '../lib/bs-date';
import { NotificationBell } from './NotificationBell';
import { HeaderSearch } from './HeaderSearch';
import { PWAInstallButton } from './PWAInstallButton';

export function Header() {
  const { lang, setLang, user, logout, navigate, currentPath, cartCount, setCartOpen } = useApp();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);

  const dashboardPath =
    user?.role === 'super_admin'
      ? '/super-admin'
      : user?.role === 'cooperative_admin' || user?.role === 'cooperative_staff'
      ? '/cooperative'
      : '/account';

  const canRegisterCoop = !user || user.role === 'buyer';

  const navItems = [
    { path: '/marketplace', label: t('navMarketplace', lang) },
    { path: '/cooperatives', label: t('navCooperatives', lang) },
    { path: '/track-order', label: t('navTrackOrder', lang) },
    ...(user?.role === 'buyer' ? [{ path: '/register-cooperative', label: t('navRegisterCoop', lang) }] : []),
  ];

  useEffect(() => {
    setMobileMenuOpen(false);
    setMobileSearchOpen(false);
  }, [currentPath]);

  const handleNav = (path: string) => {
    navigate(path);
    setMobileMenuOpen(false);
  };

  const isDashboardActive =
    currentPath.startsWith('/account') ||
    currentPath.startsWith('/cooperative') ||
    currentPath.startsWith('/super-admin');

  const isLoginActive = !user && currentPath.startsWith('/login');
  const isRegisterCoopActive = currentPath.startsWith('/register-cooperative');
  const isMarketplace = currentPath.split('?')[0] === '/marketplace';

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-[#D2DFD7]">
      <div className="h-[3px] w-full bg-gradient-to-r from-[#0F6B46] via-[#1D4E89] to-[#C27D0E]" aria-hidden="true" />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3 sm:gap-8">
        {/* Zone 1: Single-line Wordmark */}
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            handleNav('/');
          }}
          className="font-display text-lg sm:text-xl font-bold tracking-tight text-[#0C2E22] whitespace-nowrap shrink-0 hover:text-[#0F6B46] transition-colors"
        >
          {t('brandShort', lang)}
        </a>

        {/* Zone 2: Concise single-line nav links */}
        <nav className="hidden md:flex items-center gap-5 lg:gap-6 text-sm font-medium text-[#284035] shrink-0">
          {navItems.map((item) => {
            const active = currentPath.startsWith(item.path);
            return (
              <a
                key={item.path}
                href={item.path}
                onClick={(e) => {
                  e.preventDefault();
                  handleNav(item.path);
                }}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                  active
                    ? 'border-[#0F6B46] text-[#0C2E22] font-semibold'
                    : 'border-transparent hover:text-[#0F6B46] hover:border-[#B6C8BE]'
                }`}
              >
                {item.label}
              </a>
            );
          })}
        </nav>

        {/* Desktop Live Search */}
        <HeaderSearch className="hidden lg:block flex-1 max-w-xs xl:max-w-sm min-w-[210px]" />

        {/* Zone 3: Search toggle (<lg, hidden on Marketplace where primary search is visible), Language toggle, Bell, Cart, Auth */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          {!isMarketplace && (
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setMobileSearchOpen((v) => !v);
              }}
              className={`lg:hidden h-9 w-9 inline-flex items-center justify-center rounded-lg border transition-colors shrink-0 cursor-pointer ${
                mobileSearchOpen
                  ? 'border-[#0C2E22] bg-[#0C2E22] text-white'
                  : 'border-[#D2DFD7] text-[#0C2A1E] hover:bg-[#E8EFEA]'
              }`}
              aria-label={lang === 'ne' ? 'खोज पट्टी खोल्नुहोस्' : 'Toggle search'}
              aria-expanded={mobileSearchOpen}
            >
              {mobileSearchOpen ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
            </button>
          )}

          <button
            type="button"
            onClick={() => setLang(lang === 'ne' ? 'en' : 'ne')}
            className="h-9 px-2.5 text-xs font-medium rounded-lg border border-[#D2DFD7] text-[#0C2A1E] hover:bg-[#E8EFEA] hover:border-[#B6C8BE] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            aria-label="Switch language"
          >
            {lang === 'ne' ? 'EN' : 'नेपाली'}
          </button>

          <PWAInstallButton className="hidden md:inline-flex" />

          {user && <NotificationBell />}

          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="relative h-9 px-3 rounded-lg border border-[#D2DFD7] text-[#0C2A1E] hover:bg-[#E8EFEA] hover:border-[#B6C8BE] transition-colors inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
            aria-label={t('cart', lang)}
          >
            <ShoppingBag className="w-4 h-4 text-[#0F6B46]" />
            <span className="tabular-nums">
              {lang === 'ne' ? toNepaliDigits(cartCount) : cartCount}
            </span>
          </button>

          {user ? (
            <>
              <button
                type="button"
                onClick={() => handleNav(dashboardPath)}
                className={`hidden sm:inline-flex h-9 px-4 rounded-lg text-white transition-colors items-center text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  isDashboardActive ? 'bg-[#0C2E22] ring-2 ring-[#0F6B46]/30' : 'bg-[#0F6B46] hover:bg-[#0B5235]'
                }`}
              >
                {user.role === 'buyer' ? t('navAccount', lang) : t('navDashboard', lang)}
              </button>
              <button
                type="button"
                onClick={logout}
                title={lang === 'ne' ? 'बाहिर निस्कनुहोस् (Sign Out)' : 'Sign Out'}
                aria-label={lang === 'ne' ? 'बाहिर निस्कनुहोस्' : 'Sign Out'}
                className="hidden sm:inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#D2DFD7] text-[#284035] hover:text-[#DC2626] hover:bg-[#FEF2F2] hover:border-[#FECACA] transition-colors shrink-0 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => handleNav('/login')}
                className={`hidden sm:inline-flex h-9 px-3.5 rounded-lg border transition-colors items-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  isLoginActive
                    ? 'border-[#0C2E22] bg-[#0C2E22] text-white'
                    : 'border-[#B6C8BE] bg-white text-[#0C2A1E] hover:bg-[#E8EFEA]'
                }`}
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>{lang === 'ne' ? 'साइन इन' : 'Sign In'}</span>
              </button>
              {canRegisterCoop && (
                <button
                  type="button"
                  onClick={() => handleNav('/register-cooperative')}
                  className={`hidden sm:inline-flex h-9 px-3.5 rounded-lg text-white transition-colors items-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    isRegisterCoopActive ? 'bg-[#0C2E22]' : 'bg-[#0F6B46] hover:bg-[#0B5235]'
                  }`}
                >
                  <Store className="w-3.5 h-3.5" />
                  <span>{t('navRegisterCoop', lang)}</span>
                </button>
              )}
            </>
          )}

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="md:hidden h-10 w-10 inline-flex items-center justify-center rounded-lg border border-[#D2DFD7] text-[#0C2A1E] hover:bg-[#E8EFEA] cursor-pointer"
            aria-label="Toggle navigation menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile / Tablet Expandable Search Bar */}
      {mobileSearchOpen && (
        <div className="lg:hidden border-t border-[#D2DFD7] bg-white px-4 py-2.5">
          <HeaderSearch autoFocus onResultSelect={() => setMobileSearchOpen(false)} />
        </div>
      )}

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-[#D2DFD7] bg-white px-4 py-4 space-y-2">
          {navItems.map((item) => {
            const active = currentPath.startsWith(item.path);
            return (
              <button
                key={item.path}
                type="button"
                onClick={() => handleNav(item.path)}
                className={`block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium ${
                  active ? 'bg-[#E8F4EE] text-[#0F6B46] font-semibold' : 'text-[#0C2A1E] hover:bg-[#E8EFEA]'
                }`}
              >
                {item.label}
              </button>
            );
          })}

          {user ? (
            <>
              <button
                type="button"
                onClick={() => handleNav(dashboardPath)}
                className="block w-full text-center px-3 py-2.5 rounded-lg text-sm font-medium bg-[#0F6B46] text-white"
              >
                {user.role === 'buyer' ? t('navAccount', lang) : t('navDashboard', lang)}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  logout();
                }}
                className="flex w-full items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-sm font-medium border border-[#D2DFD7] text-[#284035] hover:text-[#DC2626]"
              >
                <LogOut className="w-4 h-4" />
                <span>{lang === 'ne' ? 'बाहिर निस्कनुहोस् (Sign Out)' : 'Sign Out'}</span>
              </button>
            </>
          ) : (
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => handleNav('/login')}
                className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg text-sm font-semibold border border-[#B6C8BE] text-[#0C2A1E] bg-white"
              >
                <LogIn className="w-4 h-4" />
                <span>{lang === 'ne' ? 'साइन इन' : 'Sign In'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleNav('/register-cooperative')}
                className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg text-sm font-semibold bg-[#0F6B46] text-white"
              >
                <Store className="w-4 h-4" />
                <span>{t('navRegisterCoop', lang)}</span>
              </button>
            </div>
          )}

          <PWAInstallButton variant="menu" className="mt-2" />
        </div>
      )}
    </header>
  );
}

