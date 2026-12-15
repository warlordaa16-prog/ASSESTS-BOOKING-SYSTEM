import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Boxes,
  CheckCircle2,
  Clock,
  PackageCheck,
  Plus,
} from 'lucide-react';
import type { AppNotification, Asset, Booking, User } from '../types';
import { bookingBadgeClass, formatRelativeDate, isBookingOverdue } from './AssetIcons';

interface OverviewProps {
  currentUser: User;
  assets: Asset[];
  bookings: Booking[];
  notifications: AppNotification[];
  onNavigate: (tab: 'bookings' | 'assets' | 'reports', filterPreset?: 'pending' | 'overdue') => void;
  onNewBooking: () => void;
  onMarkNotificationRead: (id: string) => void;
}

export function Overview({
  currentUser,
  assets,
  bookings,
  notifications,
  onNavigate,
  onNewBooking,
  onMarkNotificationRead,
}: OverviewProps) {
  const now = new Date();
  const todayIso = now.toISOString().slice(0, 10);
  const formattedDate = now.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  const pendingBookings = bookings.filter((b) => b.status === 'Pending approval');
  const issuedBookings = bookings.filter((b) => b.status === 'Issued');
  const overdueBookings = bookings.filter((b) => isBookingOverdue(b, todayIso));
  const returnedBookings = bookings.filter((b) => b.status === 'Returned');
  const onTimeReturned = returnedBookings.filter(
    (b) => !b.returnedAt || b.returnedAt.slice(0, 10) <= b.end,
  );
  const onTimeRate =
    returnedBookings.length > 0
      ? Math.round((onTimeReturned.length / returnedBookings.length) * 100)
      : 100;
  const availableAssetsCount = assets.filter((a) => a.status === 'Available').length;
  const unreadNotifications = notifications.filter((n) => !n.read);

  const recentBookings = bookings.slice(0, 5);
  const firstName = currentUser.name.split(' ')[0] || currentUser.name;

  return (
    <>
      <div className="af-page-header">
        <div>
          <div className="af-eyebrow">{formattedDate}</div>
          <h1 className="af-page-title">Welcome back, {firstName}</h1>
          <p className="af-page-subtitle">
            {currentUser.department} · Live overview across {assets.length} tracked assets and{' '}
            {bookings.length} reservations.
          </p>
        </div>

        <div className="af-actions-row">
          <button
            type="button"
            className="af-btn af-btn-secondary"
            onClick={() => onNavigate('assets')}
          >
            Browse inventory
          </button>
          <button type="button" className="af-btn af-btn-teal" onClick={onNewBooking}>
            <Plus size={16} />
            <span>New booking</span>
          </button>
        </div>
      </div>

      <section className="af-kpi-grid" aria-label="Operational metrics">
        <article className="af-kpi-card">
          <div className="af-kpi-top">
            <span className="af-kpi-label">Total assets</span>
            <span className="af-kpi-icon">
              <Boxes size={17} />
            </span>
          </div>
          <div className="af-kpi-value">{assets.length}</div>
          <div className="af-kpi-foot">
            <strong className="tabular-nums">{availableAssetsCount}</strong> available right now
          </div>
        </article>

        <article className="af-kpi-card">
          <div className="af-kpi-top">
            <span className="af-kpi-label">Pending approval</span>
            <span className="af-kpi-icon">
              <Clock size={17} />
            </span>
          </div>
          <div className="af-kpi-value">{pendingBookings.length}</div>
          <div className="af-kpi-foot">
            {pendingBookings.length > 0 ? 'Awaiting admin review' : 'Approval queue clear'}
          </div>
        </article>

        <article className="af-kpi-card">
          <div className="af-kpi-top">
            <span className="af-kpi-label">Currently issued</span>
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
            <span className="af-kpi-label">On-time return rate</span>
            <span className="af-kpi-icon">
              <CheckCircle2 size={17} />
            </span>
          </div>
          <div className="af-kpi-value">{onTimeRate}%</div>
          <div className="af-kpi-foot">
            Based on <span className="tabular-nums">{returnedBookings.length}</span> completed
            returns
          </div>
        </article>
      </section>

      <section className="af-split-grid">
        <article className="af-card">
          <div className="af-card-header">
            <div>
              <h2 className="af-card-title">Recent booking activity</h2>
              <p className="af-card-subtitle">Latest reservation requests, checkouts, and returns</p>
            </div>
            <button
              type="button"
              className="af-btn af-btn-secondary af-btn-sm"
              onClick={() => onNavigate('bookings')}
            >
              <span>View all</span>
              <ArrowRight size={14} />
            </button>
          </div>

          <div className="af-list-stack">
            {recentBookings.length === 0 ? (
              <div className="af-empty">No bookings recorded yet.</div>
            ) : (
              recentBookings.map((booking) => (
                <div key={booking.id} className="af-list-row">
                  <div style={{ minWidth: 0 }}>
                    <div className="af-cell-title">
                      <span className="tabular-nums">{booking.id}</span> · {booking.assetName}
                    </div>
                    <div className="af-cell-sub">
                      {booking.requesterName} ({booking.department}) ·{' '}
                      <span className="tabular-nums">
                        {booking.start} to {booking.end}
                      </span>
                    </div>
                  </div>
                  <span className={`af-badge ${bookingBadgeClass(booking.status)}`}>
                    {booking.status}
                  </span>
                </div>
              ))
            )}
          </div>
        </article>

        <article className="af-card">
          <div className="af-card-header">
            <div>
              <h2 className="af-card-title">Needs attention</h2>
              <p className="af-card-subtitle">Queue items, overdue equipment, and alerts</p>
            </div>
          </div>

          <div className="af-attention-stack">
            <div className="af-attention-card">
              <div>
                <div className="af-cell-title">
                  <span className="tabular-nums">{pendingBookings.length}</span> pending approval
                  {pendingBookings.length === 1 ? '' : 's'}
                </div>
                <div className="af-cell-sub">Review and authorize upcoming asset requests</div>
              </div>
              <button
                type="button"
                className="af-btn af-btn-secondary af-btn-sm"
                onClick={() => onNavigate('bookings', 'pending')}
              >
                Review
              </button>
            </div>

            <div className="af-attention-card">
              <div>
                <div className="af-cell-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <AlertTriangle
                    size={15}
                    color={overdueBookings.length > 0 ? '#dc2626' : '#64748b'}
                  />
                  <span>
                    <span className="tabular-nums">{overdueBookings.length}</span> overdue return
                    {overdueBookings.length === 1 ? '' : 's'}
                  </span>
                </div>
                <div className="af-cell-sub">
                  {overdueBookings.length > 0
                    ? `${overdueBookings[0].assetName} (${overdueBookings[0].id}) past ${overdueBookings[0].end}`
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
                  <Bell size={15} color="#0f766e" />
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
