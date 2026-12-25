import { Home, LayoutDashboard, PackageSearch, Store, User, Users } from 'lucide-react';
import { useApp } from '../context/AppContext';

export function MobileBottomNav() {
  const { lang, currentPath, navigate, user } = useApp();
  const pathname = currentPath.split('?')[0];

  // Hide bottom tab bar inside full-screen seller/admin workspaces and checkout focus flow
  if (
    pathname.startsWith('/cooperative') ||
    pathname.startsWith('/super-admin') ||
    pathname.startsWith('/checkout')
  ) {
    return null;
  }

  const accountPath =
    user?.role === 'super_admin'
      ? '/super-admin'
      : user?.role === 'cooperative_admin' || user?.role === 'cooperative_staff'
      ? '/cooperative'
      : user
      ? '/account'
      : '/login';

  const accountLabel = user
    ? user.role === 'buyer'
      ? lang === 'ne'
        ? 'खाता'
        : 'Account'
      : lang === 'ne'
      ? 'ड्यासबोर्ड'
      : 'Dashboard'
    : lang === 'ne'
    ? 'प्रवेश'
    : 'Sign In';

  const AccountIcon = user && user.role !== 'buyer' ? LayoutDashboard : User;

  const tabs = [
    {
      path: '/',
      label: lang === 'ne' ? 'गृहपृष्ठ' : 'Home',
      icon: Home,
      active: pathname === '/' || pathname === '',
    },
    {
      path: '/marketplace',
      label: lang === 'ne' ? 'बजार' : 'Market',
      icon: Store,
      active: pathname.startsWith('/marketplace') || pathname.startsWith('/product/'),
    },
    {
      path: '/cooperatives',
      label: lang === 'ne' ? 'संस्थाहरू' : 'Orgs',
      icon: Users,
      active: pathname.startsWith('/cooperatives') || pathname.startsWith('/store/'),
    },
    {
      path: '/track-order',
      label: lang === 'ne' ? 'ट्र्याक' : 'Track',
      icon: PackageSearch,
      active: pathname.startsWith('/track-order'),
    },
    {
      path: accountPath,
      label: accountLabel,
      icon: AccountIcon,
      active:
        pathname.startsWith('/account') ||
        pathname.startsWith('/login') ||
        pathname.startsWith('/register-cooperative'),
    },
  ];

  return (
    <nav
      aria-label={lang === 'ne' ? 'मोबाइल मुख्य मेनु' : 'Mobile navigation'}
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur border-t border-[#E5E7EB] shadow-[0_-4px_16px_rgba(12,42,30,0.06)] pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-5 h-[62px]">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.path}
              type="button"
              onClick={() => navigate(tab.path)}
              aria-current={tab.active ? 'page' : undefined}
              className={`flex flex-col items-center justify-center gap-1 px-1 transition-colors cursor-pointer ${
                tab.active ? 'text-[#0F6B46]' : 'text-[#4B5563] hover:text-[#18181B]'
              }`}
            >
              <div
                className={`flex items-center justify-center w-9 h-6 rounded-full transition-colors ${
                  tab.active ? 'bg-[#E8F4EE]' : ''
                }`}
              >
                <Icon className="w-[19px] h-[19px]" strokeWidth={tab.active ? 2.4 : 1.9} />
              </div>
              <span
                className={`text-[13px] leading-snug py-0.5 whitespace-nowrap truncate max-w-full ${
                  tab.active ? 'font-bold' : 'font-medium'
                }`}
              >
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
