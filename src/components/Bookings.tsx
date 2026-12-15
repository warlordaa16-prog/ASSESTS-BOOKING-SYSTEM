import { useEffect, useState } from 'react';
import { Download, Plus, Search } from 'lucide-react';
import type { Booking, BookingStatus, PortalType, User } from '../types';
import { bookingBadgeClass, isBookingOverdue } from './AssetIcons';

interface BookingsProps {
  bookings: Booking[];
  currentUser: User;
  portal?: PortalType;
  initialStatusFilter?: string;
  initialDateFilter?: 'all' | 'month' | 'overdue';
  onOpenNewBooking: () => void;
  onUpdateStatus: (id: string, status: BookingStatus) => Promise<void>;
}

function escapeCsvCell(value: string): string {
  const safe = value.replace(/"/g, '""');
  return `"${safe}"`;
}

export function Bookings({
  bookings,
  currentUser,
  portal = 'admin',
  initialStatusFilter = 'all',
  initialDateFilter = 'all',
  onOpenNewBooking,
  onUpdateStatus,
}: BookingsProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>(initialStatusFilter);
  const [dateFilter, setDateFilter] = useState<'all' | 'month' | 'overdue'>(initialDateFilter);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    setStatusFilter(initialStatusFilter);
  }, [initialStatusFilter]);

  useEffect(() => {
    setDateFilter(initialDateFilter);
  }, [initialDateFilter]);

  const now = new Date();
  const todayIso = now.toISOString().slice(0, 10);
  const currentMonth = now.toISOString().slice(0, 7);
  const isUserPortal = portal === 'user';
  const portalBookings = isUserPortal
    ? bookings.filter((b) => b.requesterId === currentUser.id)
    : bookings;

  const filtered = portalBookings.filter((b) => {
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      b.id.toLowerCase().includes(q) ||
      b.assetName.toLowerCase().includes(q) ||
      b.assetTag.toLowerCase().includes(q) ||
      b.requesterName.toLowerCase().includes(q) ||
      b.department.toLowerCase().includes(q) ||
      b.purpose.toLowerCase().includes(q);

    const matchesStatus = statusFilter === 'all' || b.status === statusFilter;

    let matchesDate = true;
    if (dateFilter === 'month') {
      matchesDate =
        b.start.startsWith(currentMonth) ||
        b.end.startsWith(currentMonth) ||
        b.createdAt.startsWith(currentMonth);
    } else if (dateFilter === 'overdue') {
      matchesDate = isBookingOverdue(b, todayIso);
    }

    return matchesSearch && matchesStatus && matchesDate;
  });

  const handleAction = async (id: string, nextStatus: BookingStatus) => {
    setBusyId(id);
    try {
      await onUpdateStatus(id, nextStatus);
    } finally {
      setBusyId(null);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Booking ID',
      'Asset Name',
      'Asset Tag',
      'Requester',
      'Email',
      'Department',
      'Start Date',
      'Return Date',
      'Status',
      'Purpose',
    ];
    const rows = filtered.map((b) =>
      [
        b.id,
        b.assetName,
        b.assetTag,
        b.requesterName,
        b.requesterEmail,
        b.department,
        b.start,
        b.end,
        b.status,
        b.purpose,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
    const csvContent = [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `assetflow-bookings-${todayIso}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const isAdmin = currentUser.role === 'admin';

  return (
    <>
      <div className="af-page-header">
        <div>
          <h1 className="af-page-title">{isUserPortal ? 'My Bookings' : 'All Bookings'}</h1>
          <p className="af-page-subtitle">
            {isUserPortal
              ? 'Track your equipment requests, approved pickups, and returns.'
              : 'Manage approvals, physical checkouts, active loans, and equipment returns.'}
          </p>
        </div>

        <div className="af-actions-row">
          <button
            type="button"
            className="af-btn af-btn-secondary"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
          >
            <Download size={16} />
            <span>Export CSV</span>
          </button>
          <button type="button" className="af-btn af-btn-teal" onClick={onOpenNewBooking}>
            <Plus size={16} />
            <span>New booking</span>
          </button>
        </div>
      </div>

      <section className="af-card">
        <div className="af-toolbar">
          <div className="af-filter-group">
            <div className="af-search-wrap">
              <Search size={16} className="af-search-icon" />
              <input
                type="search"
                className="af-input af-input-search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search ID, asset, requester, department..."
                aria-label="Search bookings"
              />
            </div>

            <select
              className="af-select af-select-auto"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by booking status"
            >
              <option value="all">All statuses</option>
              <option value="Pending approval">Pending approval</option>
              <option value="Approved">Approved</option>
              <option value="Issued">Issued</option>
              <option value="Returned">Returned</option>
              <option value="Rejected">Rejected</option>
            </select>

            <select
              className="af-select af-select-auto"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value as 'all' | 'month' | 'overdue')}
              aria-label="Filter by date range"
            >
              <option value="all">All time</option>
              <option value="month">This month</option>
              <option value="overdue">Overdue</option>
            </select>
          </div>

          <div className="af-cell-sub tabular-nums">
            Showing {filtered.length} of {portalBookings.length} bookings
          </div>
        </div>

        <div className="af-table-wrap af-desktop-only-table">
          {filtered.length === 0 ? (
            <div className="af-empty">
              <p style={{ margin: 0, fontWeight: 600, color: 'var(--ink)' }}>
                No matching bookings found
              </p>
              <p style={{ margin: 0, fontSize: '0.875rem' }}>
                Adjust your filters or submit a new asset reservation.
              </p>
            </div>
          ) : (
            <table className="af-table">
              <thead>
                <tr>
                  <th>Booking</th>
                  <th>Asset</th>
                  <th>Requester</th>
                  <th>Dates</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((booking) => {
                  const overdue = isBookingOverdue(booking, todayIso);
                  const canReturn = isAdmin || booking.requesterId === currentUser.id;
                  const isBusy = busyId === booking.id;

                  return (
                    <tr key={booking.id}>
                      <td>
                        <div className="af-cell-title tabular-nums">{booking.id}</div>
                        <div className="af-cell-sub" style={{ maxWidth: 240 }}>
                          {booking.purpose}
                        </div>
                      </td>
                      <td>
                        <div className="af-cell-title">{booking.assetName}</div>
                        <div className="af-cell-sub tabular-nums">{booking.assetTag}</div>
                      </td>
                      <td>
                        <div className="af-cell-title">{booking.requesterName}</div>
                        <div className="af-cell-sub">{booking.department}</div>
                      </td>
                      <td>
                        <div className="af-cell-title tabular-nums">
                          {booking.start} to {booking.end}
                        </div>
                        {overdue && (
                          <div className="af-cell-sub" style={{ color: '#f87171', fontWeight: 600 }}>
                            Overdue return
                          </div>
                        )}
                      </td>
                      <td>
                        <span className={`af-badge ${bookingBadgeClass(booking.status)}`}>
                          {booking.status}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div className="af-actions-row" style={{ justifyContent: 'flex-end' }}>
                          {booking.status === 'Pending approval' && isAdmin && (
                            <>
                              <button
                                type="button"
                                className="af-btn af-btn-teal af-btn-sm"
                                disabled={isBusy}
                                onClick={() => handleAction(booking.id, 'Approved')}
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                className="af-btn af-btn-danger af-btn-sm"
                                disabled={isBusy}
                                onClick={() => handleAction(booking.id, 'Rejected')}
                              >
                                Reject
                              </button>
                            </>
                          )}

                          {booking.status === 'Approved' && isAdmin && (
                            <>
                              <button
                                type="button"
                                className="af-btn af-btn-primary af-btn-sm"
                                disabled={isBusy}
                                onClick={() => handleAction(booking.id, 'Issued')}
                              >
                                Issue asset
                              </button>
                              <button
                                type="button"
                                className="af-btn af-btn-danger af-btn-sm"
                                disabled={isBusy}
                                onClick={() => handleAction(booking.id, 'Rejected')}
                              >
                                Reject
                              </button>
                            </>
                          )}

                          {booking.status === 'Issued' && canReturn && (
                            <button
                              type="button"
                              className="af-btn af-btn-secondary af-btn-sm"
                              disabled={isBusy}
                              onClick={() => handleAction(booking.id, 'Returned')}
                            >
                              Mark returned
                            </button>
                          )}

                          {(booking.status === 'Returned' ||
                            booking.status === 'Rejected' ||
                            (!isAdmin &&
                              (booking.status === 'Pending approval' ||
                                booking.status === 'Approved')) ||
                            (booking.status === 'Issued' && !canReturn)) && (
                            <span className="af-cell-sub">
                              {booking.decisionBy ? `By ${booking.decisionBy}` : 'Awaiting admin'}
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <div className="af-mobile-card-list">
          {filtered.length === 0 ? (
            <div className="af-empty">
              <p style={{ margin: 0, fontWeight: 600, color: 'var(--ink)' }}>
                No matching bookings found
              </p>
              <p style={{ margin: 0, fontSize: '0.875rem' }}>
                Adjust your filters or submit a new asset reservation.
              </p>
            </div>
          ) : (
            filtered.map((booking) => {
              const overdue = isBookingOverdue(booking, todayIso);
              const canReturn = isAdmin || booking.requesterId === currentUser.id;
              const isBusy = busyId === booking.id;

              return (
                <article key={booking.id} className="af-mobile-record-card">
                  <div className="af-mobile-record-top">
                    <div>
                      <div className="af-cell-title">{booking.assetName}</div>
                      <div className="af-cell-sub tabular-nums">
                        {booking.id} · {booking.assetTag}
                      </div>
                    </div>
                    <span className={`af-badge ${bookingBadgeClass(booking.status)}`}>
                      {booking.status}
                    </span>
                  </div>

                  <div className="af-cell-sub" style={{ color: 'var(--ink-secondary)', marginTop: 0 }}>
                    {booking.purpose}
                  </div>

                  <div className="af-mobile-record-meta">
                    <span>
                      {booking.requesterName} · {booking.department}
                    </span>
                    <span className="tabular-nums">
                      {booking.start} to {booking.end}
                    </span>
                  </div>

                  {overdue && (
                    <div className="af-cell-sub" style={{ color: '#f87171', fontWeight: 600 }}>
                      Overdue return
                    </div>
                  )}

                  <div className="af-mobile-record-actions">
                    {booking.status === 'Pending approval' && isAdmin && (
                      <>
                        <button
                          type="button"
                          className="af-btn af-btn-teal af-btn-touch"
                          disabled={isBusy}
                          onClick={() => handleAction(booking.id, 'Approved')}
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          className="af-btn af-btn-danger af-btn-touch"
                          disabled={isBusy}
                          onClick={() => handleAction(booking.id, 'Rejected')}
                        >
                          Reject
                        </button>
                      </>
                    )}

                    {booking.status === 'Approved' && isAdmin && (
                      <>
                        <button
                          type="button"
                          className="af-btn af-btn-primary af-btn-touch"
                          disabled={isBusy}
                          onClick={() => handleAction(booking.id, 'Issued')}
                        >
                          Issue asset
                        </button>
                        <button
                          type="button"
                          className="af-btn af-btn-danger af-btn-touch"
                          disabled={isBusy}
                          onClick={() => handleAction(booking.id, 'Rejected')}
                        >
                          Reject
                        </button>
                      </>
                    )}

                    {booking.status === 'Issued' && canReturn && (
                      <button
                        type="button"
                        className="af-btn af-btn-secondary af-btn-touch"
                        disabled={isBusy}
                        onClick={() => handleAction(booking.id, 'Returned')}
                      >
                        Mark returned
                      </button>
                    )}

                    {(booking.status === 'Returned' ||
                      booking.status === 'Rejected' ||
                      (!isAdmin &&
                        (booking.status === 'Pending approval' ||
                          booking.status === 'Approved')) ||
                      (booking.status === 'Issued' && !canReturn)) && (
                      <span className="af-cell-sub">
                        {booking.decisionBy ? `Processed by ${booking.decisionBy}` : 'Awaiting admin review'}
                      </span>
                    )}
                  </div>
                </article>
              );
            })
          )}
        </div>
      </section>
    </>
  );
}
