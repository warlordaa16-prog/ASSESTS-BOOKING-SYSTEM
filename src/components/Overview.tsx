import {
  AlertTriangle,
  ArrowRight,
  Bell,
  BellRing,
  Boxes,
  CheckCircle2,
  Clock,
  PackageCheck,
  Plus,
} from 'lucide-react';
import type { DevicePermissionState } from '../services/deviceNotifications';
import type { AppNotification, Asset, Booking, PortalType, User } from '../types';
import {
  bookingBadgeClass,
  formatBookingWindow,
  formatRelativeDate,
  getAdminRequestFlag,
  getLocalIsoDate,
  isBookingOverdue,
} from './AssetIcons';

interface OverviewProps {
  currentUser: User;
  portal: PortalType;
  assets: Asset[];
  bookings: Booking[];
  notifications: AppNotification[];
  deviceAlertPermission: DevicePermissionState;
  deviceAlertsEnabled: boolean;
  onEnableDeviceAlerts: () => Promise<void>;
  onNavigate: (tab: 'bookings' | 'assets' | 'reports', filterPreset?: 'pending' | 'overdue') => void;
  onNewBooking: () => void;
  onMarkNotificationRead: (id: string) => void;
}

export function Overview({
  currentUser,
  portal,
  assets,
  bookings,
  notifications,
  deviceAlertPermission,
  deviceAlertsEnabled,
  onEnableDeviceAlerts,
  onNavigate,
  onNewBooking,
  onMarkNotificationRead,
}: OverviewProps) {
  const now = new Date();
  const todayIso = getLocalIsoDate(now);
  const formattedDate = now.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  const isAdminPortal = portal === 'admin';
  const scopedBookings = isAdminPortal
    ? bookings
    : bookings.filter((b) => b.requesterId === currentUser.id);

  const pendingBookings = scopedBookings.filter((b) => b.status === 'Pending approval');
  const issuedBookings = scopedBookings.filter((b) => b.status === 'Issued');
  const overdueBookings = scopedBookings.filter((b) => isBookingOverdue(b, todayIso));
  const returnedBookings = scopedBookings.filter((b) => b.status === 'Returned');
  const onTimeReturned = returnedBookings.filter(
    (b) => !b.returnedAt || getLocalIsoDate(new Date(b.returnedAt)) <= b.end,
  );
  const onTimeRate =
    returnedBookings.length > 0
      ? Math.round((onTimeReturned.length / returnedBookings.length) * 100)
      : null;
  const availableAssetsCount = assets.filter((a) => a.status === 'Available').length;
  const unreadNotifications = notifications.filter((n) => !n.read);

  const recentBookings = scopedBookings.slice(0, 5);
  const firstName = currentUser.name.split(' ')[0] || currentUser.name;
  const longWaitingCount = isAdminPortal
    ? pendingBookings.filter((b) => getAdminRequestFlag(b)?.tone === 'red').length
    : 0;
  const showPhoneAlertPrompt =
    deviceAlertPermission !== 'unsupported' &&
    deviceAlertPermission !== 'denied' &&
    !deviceAlertsEnabled;

  return (
    <>
      <div className="af-page-header">
        <div>
          <div className="af-eyebrow">
            {formattedDate} · {isAdminPortal ? 'Admin Portal' : 'User Portal'}
          </div>
          <h1 className="af-page-title">Welcome back, {firstName}</h1>
          <p className="af-page-subtitle">
            {isAdminPortal
              ? `${currentUser.department} · Hospital-wide overview across ${assets.length} tracked assets and ${bookings.length} reservations.`
              : `${currentUser.department} · ${availableAssetsCount} equipment units available and ${scopedBookings.length} personal reservations.`}
          </p>
        </div>

        <div className="af-actions-row">
          <button
            type="button"
            className="af-btn af-btn-secondary"
            onClick={() => onNavigate('assets')}
          >
            {isAdminPortal ? 'Browse inventory' : 'Browse catalog'}
          </button>
          <button type="button" className="af-btn af-btn-teal" onClick={onNewBooking}>
            <Plus size={16} />
            <span>New booking</span>
          </button>
        </div>
      </div>

      {showPhoneAlertPrompt && (
        <div className="af-phone-alert-banner" role="region" aria-label="Phone notification pop-ups">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
            <div className="af-kpi-icon">
              <BellRing size={17} />
            </div>
            <div>
              <div className="af-cell-title">Enable phone & device notification pop-ups</div>
              <div className="af-cell-sub" style={{ marginTop: 1 }}>
                Receive instant alerts on your phone when requests are approved, issued, or returned.
              </div>
            </div>
          </div>
          <button
            type="button"
            className="af-btn af-btn-teal af-btn-sm"
            onClick={() => {
              void onEnableDeviceAlerts();
            }}
          >
            <BellRing size={14} />
            <span>Turn on phone alerts</span>
          </button>
        </div>
      )}

      <section className="af-kpi-grid" aria-label="Operational metrics">
        <article className="af-kpi-card">
          <div className="af-kpi-top">
            <span className="af-kpi-label">
              {isAdminPortal ? 'Total assets' : 'Available equipment'}
            </span>
            <span className="af-kpi-icon">
              <Boxes size={17} />
            </span>
          </div>
          <div className="af-kpi-value">
            {isAdminPortal ? assets.length : availableAssetsCount}
          </div>
          <div className="af-kpi-foot">
            {isAdminPortal ? (
              <>
                <strong className="tabular-nums">{availableAssetsCount}</strong> available right now
              </>
            ) : (
              <>
                Out of <strong className="tabular-nums">{assets.length}</strong> hospital assets
              </>
            )}
          </div>
        </article>

        <article className="af-kpi-card">
          <div className="af-kpi-top">
            <span className="af-kpi-label">
              {isAdminPortal ? 'Pending approval' : 'My pending requests'}
            </span>
            <span className="af-kpi-icon">
              <Clock size={17} />
            </span>
          </div>
          <div className="af-kpi-value">{pendingBookings.length}</div>
          <div className="af-kpi-foot">
            {pendingBookings.length > 0 ? 'Awaiting admin review' : 'No pending requests'}
          </div>
        </article>

        <article className="af-kpi-card">
          <div className="af-kpi-top">
            <span className="af-kpi-label">
              {isAdminPortal ? 'Currently issued' : 'My active loans'}
            </span>
            <span className="af-kpi-icon">
              <PackageCheck size={17} />
            </span>
          </div>
          <div className="af-kpi-value">{issuedBookings.length}</div>
          <div className="af-kpi-foot">
            <strong className="tabular-nums">{overdueBookings.length}</strong> overdue return
            {overdueBookings.length === 1 ? '' : 's'}
          </div>
        </article>

        <article className="af-kpi-card">
          <div className="af-kpi-top">
            <span className="af-kpi-label">
              {isAdminPortal ? 'On-time return rate' : 'My returned items'}
            </span>
            <span className="af-kpi-icon">
              <CheckCircle2 size={17} />
            </span>
          </div>
          <div className="af-kpi-value">
            {isAdminPortal ? (onTimeRate !== null ? `${onTimeRate}%` : '—') : returnedBookings.length}
          </div>
          <div className="af-kpi-foot">
            {isAdminPortal ? (
              returnedBookings.length > 0 ? (
                <>
                  Based on <span className="tabular-nums">{returnedBookings.length}</span> completed
                  returns
                </>
              ) : (
                'No completed returns yet'
              )
            ) : onTimeRate !== null ? (
              <>
                <span className="tabular-nums">{onTimeRate}%</span> returned on schedule
              </>
            ) : (
              'No completed returns yet'
            )}
          </div>
        </article>
      </section>

      <section className="af-split-grid">
        <article className="af-card">
          <div className="af-card-header">
            <div>
              <h2 className="af-card-title">
                {isAdminPortal ? 'Recent booking activity' : 'My recent bookings'}
              </h2>
              <p className="af-card-subtitle">
                {isAdminPortal
                  ? 'Latest reservation requests, checkouts, and returns'
                  : 'Your latest equipment reservations and custody status'}
              </p>
            </div>
            <button
              type="button"
              className="af-btn af-btn-secondary af-btn-sm"
              onClick={() => onNavigate('bookings')}
            >
              <span>{isAdminPortal ? 'View all' : 'View my bookings'}</span>
              <ArrowRight size={14} />
            </button>
          </div>

          <div className="af-list-stack">
            {recentBookings.length === 0 ? (
              <div className="af-empty">No bookings recorded yet.</div>
            ) : (
              recentBookings.map((booking) => {
                const adminFlag = isAdminPortal ? getAdminRequestFlag(booking) : null;
                return (
                  <div key={booking.id} className="af-list-row">
                    <div style={{ minWidth: 0 }}>
                      <div className="af-cell-title">
                        <span className="tabular-nums">{booking.id}</span> · {booking.assetName}
                      </div>
                      <div className="af-cell-sub">
                        {booking.requesterName} ({booking.department}) ·{' '}
                        <span className="tabular-nums">{formatBookingWindow(booking)}</span>
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                      {adminFlag && (
                        <span className={`af-admin-flag af-admin-flag-${adminFlag.tone}`}>
                          <span className="af-admin-flag-dot" />
                          <span>{adminFlag.label}</span>
                        </span>
                      )}
                      <span className={`af-badge ${bookingBadgeClass(booking.status)}`}>
                        {booking.status}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </article>

        <article className="af-card">
          <div className="af-card-header">
            <div>
              <h2 className="af-card-title">
                {isAdminPortal ? 'Needs attention' : 'My action items'}
              </h2>
              <p className="af-card-subtitle">Queue items, overdue equipment, and alerts</p>
            </div>
          </div>

          <div className="af-attention-stack">
            <div className="af-attention-card">
              <div>
                <div className="af-cell-title" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span>
                    <span className="tabular-nums">{pendingBookings.length}</span> pending{' '}
                    {isAdminPortal ? 'approval' : 'request'}
                    {pendingBookings.length === 1 ? '' : 's'}
                  </span>
                  {isAdminPortal && longWaitingCount > 0 && (
                    <span className="af-admin-flag af-admin-flag-red">
                      <span className="af-admin-flag-dot" />
                      <span>{longWaitingCount} waited long</span>
                    </span>
                  )}
                </div>
                <div className="af-cell-sub">
                  {isAdminPortal
                    ? 'Review and authorize upcoming asset requests'
                    : 'Requests awaiting administrator review'}
                </div>
              </div>
              <button
                type="button"
                className="af-btn af-btn-secondary af-btn-sm"
                onClick={() => onNavigate('bookings', 'pending')}
              >
                {isAdminPortal ? 'Review' : 'View'}
              </button>
            </div>

            <div className="af-attention-card">
              <div>
                <div className="af-cell-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <AlertTriangle
                    size={15}
                    color={overdueBookings.length > 0 ? '#f87171' : '#9b887f'}
                  />
                  <span>
                    <span className="tabular-nums">{overdueBookings.length}</span> overdue return
                    {overdueBookings.length === 1 ? '' : 's'}
                  </span>
                </div>
                <div className="af-cell-sub">
                  {overdueBookings.length > 0
                    ? `${overdueBookings[0].assetName} (${overdueBookings[0].id}) past ${overdueBookings[0].end}${overdueBookings[0].endTime ? ` ${overdueBookings[0].endTime}` : ''}`
                    : 'All issued equipment is within schedule'}
                </div>
              </div>
              <button
                type="button"
                className="af-btn af-btn-secondary af-btn-sm"
                onClick={() => onNavigate('bookings', 'overdue')}
              >
                Inspect
              </button>
            </div>

            <div className="af-attention-card">
              <div>
                <div className="af-cell-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Bell size={15} color="#ff772c" />
                  <span>
                    <span className="tabular-nums">{unreadNotifications.length}</span> unread
                    notification{unreadNotifications.length === 1 ? '' : 's'}
                  </span>
                </div>
                <div className="af-cell-sub">
                  {unreadNotifications[0]
                    ? `${unreadNotifications[0].title} · ${formatRelativeDate(unreadNotifications[0].createdAt)}`
                    : 'All workspace notifications acknowledged'}
                </div>
              </div>
              {unreadNotifications[0] && (
                <button
                  type="button"
                  className="af-btn af-btn-secondary af-btn-sm"
                  onClick={() => onMarkNotificationRead(unreadNotifications[0].id)}
                >
                  Mark read
                </button>
              )}
            </div>
          </div>
        </article>
      </section>
    </>
  );
}
