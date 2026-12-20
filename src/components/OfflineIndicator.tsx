import { WifiOff } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useOnlineStatus } from '../hooks/usePWAInstall';

export function OfflineIndicator() {
  const { lang } = useApp();
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[76px] md:bottom-4 left-4 right-4 sm:right-auto z-50 flex items-center gap-2.5 rounded-xl bg-[#0C2E22] border border-[#F0B44C]/60 px-4 py-2.5 text-sm font-medium text-white shadow-lg"
    >
      <WifiOff className="w-4 h-4 text-[#F0B44C] shrink-0" />
      <span>
        {lang === 'ne'
          ? 'अफलाइन मोड — इन्टरनेट जडान नभएकाले सुरक्षित डाटा देखाइँदैछ।'
          : 'Offline mode — showing saved data until you reconnect.'}
      </span>
    </div>
  );
}
