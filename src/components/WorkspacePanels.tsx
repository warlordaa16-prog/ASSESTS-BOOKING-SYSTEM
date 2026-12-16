import {
  BellOff,
  BellRing,
  BookOpen,
  Check,
  CheckCircle2,
  Moon,
  Palette,
  Shield,
  Smartphone,
  Sun,
  Type,
} from 'lucide-react';
import type { DevicePermissionState } from '../services/deviceNotifications';
import { useAppearance } from '../services/preferences';
import type { User } from '../types';
import { OrgLogo } from './AssetIcons';
import { PWAInstallButton } from './PWAInstallButton';

export function SettingsPage({
  currentUser,
  mode,
  portal,
  deviceAlertPermission,
  deviceAlertsEnabled,
  onEnableDeviceAlerts,
  onDisableDeviceAlerts,
  onTestDeviceAlert,
}: {
  currentUser: User;
  mode: 'api' | 'local';
  portal: 'user' | 'admin';
  deviceAlertPermission: DevicePermissionState;
  deviceAlertsEnabled: boolean;
  onEnableDeviceAlerts: () => Promise<void>;
  onDisableDeviceAlerts: () => void;
  onTestDeviceAlert: () => Promise<void>;
}) {
  const { theme, setTheme, fontId, setFontId, activeFont, fontFeed } = useAppearance();

  return (
    <>
      <div className="af-page-header">
        <div>
          <h1 className="af-page-title">Account & Workspace Settings</h1>
          <p className="af-page-subtitle">
            Customize your Dark/Light display mode, typography font feed, and mobile alert preferences.
          </p>
        </div>
      </div>

      <section className="af-split-grid">
        <article className="af-card">
          <div className="af-card-header">
            <div>
              <h2 className="af-card-title">Operator profile</h2>
              <p className="af-card-subtitle">Active session credentials and access tier</p>
            </div>
          </div>
          <div className="af-card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <div className="af-avatar" style={{ width: 46, height: 46, fontSize: '0.95rem' }}>
                {currentUser.avatarInitials}
              </div>
              <div>
                <div className="af-cell-title" style={{ fontSize: '1.05rem' }}>
                  {currentUser.name}
                </div>
                <div className="af-cell-sub">{currentUser.email}</div>
              </div>
            </div>

            <div className="af-attention-card">
              <span>Active Portal</span>
              <strong>{portal === 'admin' ? 'Admin Portal' : 'User Portal'}</strong>
            </div>
            <div className="af-attention-card">
              <span>Contact phone</span>
              <strong className="tabular-nums">{currentUser.phone || 'Not provided'}</strong>
            </div>
            <div className="af-attention-card">
              <span>Service element</span>
              <strong>{currentUser.serviceElement || '—'}</strong>
            </div>
            <div className="af-attention-card">
              <span>Department</span>
              <strong>{currentUser.department}</strong>
            </div>
            <div className="af-attention-card">
              <span>Workspace role</span>
              <strong style={{ textTransform: 'capitalize' }}>{currentUser.role}</strong>
            </div>
            <div className="af-attention-card">
              <span>Account status</span>
              <strong>{currentUser.status}</strong>
            </div>
          </div>
        </article>

        <article className="af-card">
          <div className="af-card-header">
            <div>
              <h2 className="af-card-title">Workspace & App Access</h2>
              <p className="af-card-subtitle">Hospital hub, mobile alerts, and app installation</p>
            </div>
          </div>
          <div className="af-card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="af-attention-card">
              <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <OrgLogo size={32} />
                <span>Operations Hub</span>
              </span>
              <strong>Uganda Martyrs Lubaga Hospital</strong>
            </div>
            <div className="af-attention-card">
              <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Shield size={16} />
                <span>Data Transport</span>
              </span>
              <strong>{mode === 'api' ? 'Express REST API' : 'Local Browser Store'}</strong>
            </div>
            <div className="af-attention-card">
              <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Smartphone size={16} />
                <span>Mobile & Desktop App</span>
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <PWAInstallButton />
                <span className="af-cell-sub" style={{ marginTop: 0 }}>
                  PWA Ready
                </span>
              </div>
            </div>

            <div className="af-attention-card" style={{ flexWrap: 'wrap' }}>
              <div>
                <div className="af-cell-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {deviceAlertsEnabled ? (
                    <BellRing size={16} color="#ff772c" />
                  ) : (
                    <BellOff size={16} color="#93a7c7" />
                  )}
                  <span>Mobile Notification Pop-ups</span>
                </div>
                <div className="af-cell-sub">
                  {deviceAlertPermission === 'unsupported'
                    ? 'Browser does not support OS notification pop-ups'
                    : deviceAlertPermission === 'denied'
                      ? 'Notifications blocked in browser/device settings'
                      : deviceAlertsEnabled
                        ? 'Active — phone & desktop pop-ups trigger on booking updates'
                        : 'Enable pop-ups for approvals, handovers, and returns'}
                </div>
              </div>

              <div className="af-actions-row">
                {deviceAlertPermission !== 'unsupported' && deviceAlertPermission !== 'denied' && (
                  <>
                    {deviceAlertsEnabled ? (
                      <>
                        <button
                          type="button"
                          className="af-btn af-btn-secondary af-btn-sm"
                          onClick={() => {
                            void onTestDeviceAlert();
                          }}
                        >
                          Send test alert
                        </button>
                        <button
                          type="button"
                          className="af-btn af-btn-danger af-btn-sm"
                          onClick={onDisableDeviceAlerts}
                        >
                          Disable
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="af-btn af-btn-teal af-btn-sm"
                        onClick={() => {
                          void onEnableDeviceAlerts();
                        }}
                      >
                        <BellRing size={14} />
                        <span>Enable phone alerts</span>
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>

            <div className="af-alert af-alert-info">
              <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>
                Overlap conflict protection and 5-stage lifecycle transitions are enforced across
                every booking action.
              </span>
            </div>
          </div>
        </article>
      </section>

      <article className="af-card">
        <div className="af-card-header">
          <div>
            <h2 className="af-card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Palette size={18} />
              <span>Appearance, Theme Mode & Font Feed</span>
            </h2>
            <p className="af-card-subtitle">
              Switch between Dark and Light mode or select a typeface from the hospital font feed.
            </p>
          </div>

          <div className="af-theme-pill" role="group" aria-label="Select color mode">
            <button
              type="button"
              className={`af-theme-pill-btn ${theme === 'dark' ? 'active' : ''}`}
              onClick={() => setTheme('dark')}
            >
              <Moon size={15} />
              <span>Dark mode</span>
            </button>
            <button
              type="button"
              className={`af-theme-pill-btn ${theme === 'light' ? 'active' : ''}`}
              onClick={() => setTheme('light')}
            >
              <Sun size={15} />
              <span>Light mode</span>
            </button>
          </div>
        </div>

        <div className="af-card-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="af-attention-card" style={{ flexWrap: 'wrap' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Type size={16} />
              <span>Active Font Selection</span>
            </span>
            <strong>
              {activeFont.name} · {theme === 'dark' ? 'Dark Mode' : 'Light Mode'}
            </strong>
          </div>

          <div className="af-font-feed-grid" role="radiogroup" aria-label="Font feed selection">
            {fontFeed.map((font) => {
              const selected = font.id === fontId;
              return (
                <button
                  key={font.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={`af-font-option ${selected ? 'active' : ''}`}
                  onClick={() => setFontId(font.id)}
                >
                  <div className="af-font-option-head">
                    <span className="af-cell-title" style={{ fontFamily: font.displayStack }}>
                      {font.name}
                    </span>
                    <span className="af-font-category">{font.category}</span>
                  </div>
                  <div className="af-cell-sub" style={{ marginTop: 0 }}>
                    {font.tagline}
                  </div>
                  <div className="af-font-sample" style={{ fontFamily: font.sansStack }}>
                    {font.previewSample}
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      fontSize: '0.75rem',
                      fontWeight: 600,
                      color: selected ? 'var(--teal)' : 'var(--ink-muted)',
                    }}
                  >
                    <span>{selected ? 'Active across workspace' : 'Tap to apply font'}</span>
                    {selected && <Check size={14} />}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </article>
    </>
  );
}

export function HelpPage({ onNavigate }: { onNavigate: (tab: 'bookings' | 'assets') => void }) {
  return (
    <>
      <div className="af-page-header">
        <div>
          <h1 className="af-page-title">Help centre</h1>
          <p className="af-page-subtitle">
            Quick-start guide for Uganda Martyrs Lubaga Hospital equipment reservations, checkouts, and returns.
          </p>
        </div>
      </div>

      <section className="af-kpi-grid af-kpi-grid-3">
        <article className="af-kpi-card">
          <div className="af-kpi-top">
            <span className="af-kpi-label">01. Request equipment</span>
            <BookOpen size={17} />
          </div>
          <p className="af-page-subtitle" style={{ margin: 0 }}>
            Open Asset Library or New booking, pick an active asset not in maintenance, choose
            non-overlapping start and return dates, and state your operational purpose.
          </p>
          <div>
            <button
              type="button"
              className="af-btn af-btn-secondary af-btn-sm"
              onClick={() => onNavigate('assets')}
            >
              Open Asset Library
            </button>
          </div>
        </article>

        <article className="af-kpi-card">
          <div className="af-kpi-top">
            <span className="af-kpi-label">02. Approve & issue</span>
            <Shield size={17} />
          </div>
          <p className="af-page-subtitle" style={{ margin: 0 }}>
            IT and Facilities Admins review pending requests in Bookings, approve valid dates, and
            mark equipment Issued when handed over at the store cage.
          </p>
          <div>
            <button
              type="button"
              className="af-btn af-btn-secondary af-btn-sm"
              onClick={() => onNavigate('bookings')}
            >
              Go to Bookings
            </button>
          </div>
        </article>

        <article className="af-kpi-card">
          <div className="af-kpi-top">
            <span className="af-kpi-label">03. Return & audit</span>
            <CheckCircle2 size={17} />
          </div>
          <p className="af-page-subtitle" style={{ margin: 0 }}>
            Once returned, either the requester or an admin marks the booking Returned. Asset
            availability updates immediately and turnaround metrics refresh in Reports.
          </p>
        </article>
      </section>
    </>
  );
}
