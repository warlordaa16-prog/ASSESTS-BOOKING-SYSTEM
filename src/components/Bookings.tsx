import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Clock, Download, MessageSquareText, Phone, Plus, Search, X } from 'lucide-react';
import type { Booking, BookingStatus, PortalType, User } from '../types';
import {
  analyzeBookingTiming,
  bookingBadgeClass,
  formatBookingDuration,
  formatBookingWindow,
  getLocalIsoDate,
  getLocalIsoMonth,
  isBookingOverdue,
} from './AssetIcons';

interface BookingsProps {
  bookings: Booking[];
  currentUser: User;
  portal?: PortalType;
  initialStatusFilter?: string;
  initialDateFilter?: 'all' | 'month' | 'overdue';
  filterVersion?: number;
  onOpenNewBooking: () => void;
  onUpdateStatus: (id: string, status: BookingStatus, remarks?: string) => Promise<boolean>;
}

function escapeCsvCell(value: string): string {
  const formulaSafe = /^[=@\t\r]/.test(value) ? `'${value}` : value;
  const safe = formulaSafe.replace(/"/g, '""');
  return `"${safe}"`;
}

export function Bookings({
  bookings,
  currentUser,
  portal = 'admin',
  initialStatusFilter = 'all',
  initialDateFilter = 'all',
  filterVersion = 0,
  onOpenNewBooking,
  onUpdateStatus,
}: BookingsProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>(initialStatusFilter);
  const [dateFilter, setDateFilter] = useState<'all' | 'month' | 'overdue'>(initialDateFilter);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Admin Return Approval Remarks Modal State
  const [returnTarget, setReturnTarget] = useState<Booking | null>(null);
  const [returnRemarks, setReturnRemarks] = useState('');
  const [returnSubmitting, setReturnSubmitting] = useState(false);

  useEffect(() => {
    setStatusFilter(initialStatusFilter);
    setDateFilter(initialDateFilter);
  }, [initialStatusFilter, initialDateFilter, filterVersion]);

  useEffect(() => {
    if (!returnTarget) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !returnSubmitting) {
        setReturnTarget(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [returnTarget, returnSubmitting]);

  const now = new Date();
  const todayIso = getLocalIsoDate(now);
  const currentMonth = getLocalIsoMonth(now);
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
      (b.requesterPhone || '').toLowerCase().includes(q) ||
      b.department.toLowerCase().includes(q) ||
      b.purpose.toLowerCase().includes(q) ||
      (b.returnRemarks || '').toLowerCase().includes(q);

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

  const handleAction = async (
    id: string,
    nextStatus: BookingStatus,
    remarks?: string,
  ): Promise<boolean> => {
    setBusyId(id);
    try {
      return await onUpdateStatus(id, nextStatus, remarks);
    } finally {
      setBusyId(null);
    }
  };

  const openReturnApproval = (booking: Booking) => {
    setReturnTarget(booking);
    setReturnRemarks('');
  };

  const submitReturnApproval = async (e: FormEvent) => {
    e.preventDefault();
    if (!returnTarget) return;
    setReturnSubmitting(true);
    try {
      const ok = await handleAction(returnTarget.id, 'Returned', returnRemarks.trim() || undefined);
      if (ok) {
        setReturnTarget(null);
        setReturnRemarks('');
      }
    } finally {
      setReturnSubmitting(false);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Booking ID',
      'Asset Name',
      'Asset Tag',
      'Requester',
      'Phone',
      'Email',
      'Department',
      'Start Date',
      'Start Time',
      'Return Date',
      'Return Time',
      'Status',
      'Purpose',
      'Return Remarks',
    ];
    const rows = filtered.map((b) =>
      [
        b.id,
        b.assetName,
        b.assetTag,
        b.requesterName,
        b.requesterPhone || '',
        b.requesterEmail,
        b.department,
        b.start,
        b.startTime || '08:00',
        b.end,
        b.endTime || '17:00',
        b.status,
        b.purpose,
        b.returnRemarks || '',
      ]
        .map(escapeCsvCell)
        .join(','),
    );
    const csvContent = [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `lubaga-hospital-bookings-${todayIso}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const isAdmin = currentUser.role === 'admin' && portal === 'admin';

  return (
    <>
      <div className="af-page-header">
        <div>
          <h1 className="af-page-title">{isUserPortal ? 'My Bookings' : 'All Bookings'}</h1>
          <p className="af-page-subtitle">
            {isUserPortal
              ? 'Track your equipment requisitions, scheduled time slots, pickups, and return remarks.'
              : 'Review time-slot schedules, approve or reject requests, issue gear, and record return inspection remarks.'}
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
                placeholder="Search ID, asset, requester, phone, remarks..."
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
                  <th>Schedule & Time</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((booking) => {
                  const overdue = isBookingOverdue(booking, todayIso);
                  const canReturn = isAdmin || booking.requesterId === currentUser.id;
                  const isBusy = busyId === booking.id;
                  const timing = analyzeBookingTiming(booking, bookings);
                  const durationLabel = formatBookingDuration(
                    booking.start,
                    booking.startTime,
                    booking.end,
                    booking.endTime,
                  );

                  return (
                    <tr key={booking.id}>
                      <td>
                        <div className="af-cell-title tabular-nums">{booking.id}</div>
                        <div className="af-cell-sub" style={{ maxWidth: 240 }}>
                          {booking.purpose}
                        </div>
                        {booking.returnRemarks && (
                          <div className="af-remarks-note">
                            <MessageSquareText size={12} style={{ flexShrink: 0, marginTop: 2 }} />
                            <span>Return remarks: {booking.returnRemarks}</span>
                          </div>
                        )}
                      </td>
                      <td>
                        <div className="af-cell-title">{booking.assetName}</div>
                        <div className="af-cell-sub tabular-nums">{booking.assetTag}</div>
                      </td>
                      <td>
                        <div className="af-cell-title">{booking.requesterName}</div>
                        <div className="af-cell-sub">{booking.department}</div>
                        {booking.requesterPhone && (
                          <div className="af-cell-sub tabular-nums" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                            <Phone size={11} />
                            <span>{booking.requesterPhone}</span>
                          </div>
                        )}
                      </td>
                      <td>
                        <div className="af-cell-title tabular-nums">
                          {formatBookingWindow(booking)}
                        </div>
                        <div className="af-cell-sub tabular-nums" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                          <span className="af-time-chip">
                            <Clock size={11} />
                            {durationLabel}
                          </span>
                          {booking.status === 'Pending approval' && (
                            <span className={`af-advisory-tag ${timing.advisoryTone}`}>
                              {timing.leadLabel} · {timing.advisoryLabel}
                            </span>
                          )}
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
                              onClick={() =>
                                isAdmin
                                  ? openReturnApproval(booking)
                                  : handleAction(booking.id, 'Returned')
                              }
                            >
                              {isAdmin ? 'Approve return' : 'Mark returned'}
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
              const timing = analyzeBookingTiming(booking, bookings);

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
                      {booking.requesterPhone ? ` (${booking.requesterPhone})` : ''}
                    </span>
                    <span className="tabular-nums">
                      {formatBookingWindow(booking)} ({timing.durationLabel})
                    </span>
                  </div>

                  {booking.status === 'Pending approval' && (
                    <div className={`af-advisory-tag ${timing.advisoryTone}`} style={{ alignSelf: 'flex-start' }}>
                      {timing.leadLabel} · {timing.advisoryLabel}
                    </div>
                  )}

                  {booking.returnRemarks && (
                    <div className="af-remarks-note">
                      <MessageSquareText size={13} style={{ flexShrink: 0, marginTop: 2 }} />
                      <span>Return remarks: {booking.returnRemarks}</span>
                    </div>
                  )}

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
                        onClick={() =>
                          isAdmin
                            ? openReturnApproval(booking)
                            : handleAction(booking.id, 'Returned')
                        }
                      >
                        {isAdmin ? 'Approve return' : 'Mark returned'}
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

      {returnTarget && (
        <div
          className="af-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="return-approval-title"
          onClick={() => setReturnTarget(null)}
        >
          <div className="af-modal" onClick={(e) => e.stopPropagation()}>
            <div className="af-modal-header">
              <div>
                <h2 id="return-approval-title" className="af-card-title">
                  Approve return · {returnTarget.id}
                </h2>
                <p className="af-card-subtitle">
                  {returnTarget.assetName} ({returnTarget.assetTag})
                </p>
              </div>
              <button
                type="button"
                className="af-icon-btn"
                onClick={() => setReturnTarget(null)}
                aria-label="Close return approval modal"
              >
                <X size={17} />
              </button>
            </div>

            <form onSubmit={submitReturnApproval}>
              <div className="af-modal-body">
                <div className="af-attention-card">
                  <div>
                    <div className="af-cell-title">{returnTarget.requesterName}</div>
                    <div className="af-cell-sub">
                      {returnTarget.department}
                      {returnTarget.requesterPhone ? ` · ${returnTarget.requesterPhone}` : ''}
                    </div>
                  </div>
                  <span className="af-cell-sub tabular-nums">
                    {formatBookingWindow(returnTarget)}
                  </span>
                </div>

                <div className="af-field">
                  <span className="af-label">Quick inspection note</span>
                  <div className="af-preset-row">
                    {[
                      'All equipment & accessories returned intact',
                      'Clean unit, battery charged',
                      'Minor wear noted on outer casing',
                    ].map((snippet) => (
                      <button
                        key={snippet}
                        type="button"
                        className="af-btn af-btn-secondary af-btn-sm"
                        onClick={() => setReturnRemarks(snippet)}
                      >
                        {snippet}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="af-field">
                  <label className="af-label" htmlFor="return-remarks-input">
                    Return approval remarks
                  </label>
                  <textarea
                    id="return-remarks-input"
                    className="af-textarea"
                    value={returnRemarks}
                    onChange={(e) => setReturnRemarks(e.target.value)}
                    placeholder="Record condition on return, accessories checked, or any late-return notes..."
                    rows={3}
                  />
                </div>
              </div>

              <div className="af-modal-footer">
                <button
                  type="button"
                  className="af-btn af-btn-secondary af-btn-touch"
                  onClick={() => setReturnTarget(null)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="af-btn af-btn-teal af-btn-touch"
                  disabled={returnSubmitting}
                >
                  <CheckCircle2 size={16} />
                  <span>{returnSubmitting ? 'Confirming...' : 'Confirm return'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
