import { useState } from 'react';
import { Download, PlusSquare, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { canInstallNatively, isIOS, isInstalled, promptInstall } = usePWAInstall();
  const [showInstructions, setShowInstructions] = useState(false);

  if (isInstalled) return null;
  if (!canInstallNatively && !isIOS) return null;

  const handleClick = async () => {
    if (canInstallNatively) {
      await promptInstall();
    } else if (isIOS) {
      setShowInstructions(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`af-btn af-btn-secondary ${compact ? 'af-btn-sm' : ''} af-install-btn`}
        aria-label="Install Lubaga Ops app"
        title="Install Lubaga Ops on your device"
      >
        {isIOS ? <Smartphone size={15} /> : <Download size={15} />}
        <span className={compact ? 'af-install-label-compact' : ''}>Install App</span>
      </button>

      {showInstructions && (
        <div
          className="af-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-title"
          onClick={() => setShowInstructions(false)}
        >
          <div className="af-modal" onClick={(e) => e.stopPropagation()}>
            <div className="af-modal-header">
              <div>
                <h2 id="ios-install-title" className="af-card-title">
                  Install Lubaga Ops App
                </h2>
                <p className="af-card-subtitle">
                  Add Uganda Martyrs Lubaga Hospital to your Home Screen
                </p>
              </div>
              <button
                type="button"
                className="af-icon-btn"
                onClick={() => setShowInstructions(false)}
                aria-label="Close install instructions"
              >
                <X size={17} />
              </button>
            </div>

            <div className="af-modal-body">
              <div className="af-attention-card">
                <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <Share size={18} style={{ color: 'var(--teal)', flexShrink: 0 }} />
                  <span>
                    1. Tap the <strong>Share</strong> button in your Safari toolbar.
                  </span>
                </span>
              </div>

              <div className="af-attention-card">
                <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <PlusSquare size={18} style={{ color: 'var(--teal)', flexShrink: 0 }} />
                  <span>
                    2. Scroll down and tap <strong>Add to Home Screen</strong>.
                  </span>
                </span>
              </div>

              <div className="af-alert af-alert-info">
                <span>
                  Once installed, Lubaga Ops opens full-screen like a native mobile app with quick
                  access from your Home Screen.
                </span>
              </div>
            </div>

            <div className="af-modal-footer">
              <button
                type="button"
                className="af-btn af-btn-teal"
                onClick={() => setShowInstructions(false)}
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
