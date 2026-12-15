import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="af-offline-banner" role="status" aria-live="polite">
      <WifiOff size={15} />
      <span>Offline mode — showing cached hospital workspace data until connection returns.</span>
    </div>
  );
}
