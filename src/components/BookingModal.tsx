import { useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, CalendarPlus, CheckCircle2, Clock, X } from 'lucide-react';
import type { Asset, Booking, CreateBookingPayload, Department, User } from '../types';
import { ApiError } from '../services/mockApi';
import {
  bookingWindowsOverlap,
  formatBookingDuration,
  getLocalIsoDate,
  toDateTimeMs,
} from './AssetIcons';

interface BookingModalProps {
  assets: Asset[];
  bookings: Booking[];
  departments?: Department[];
  currentUser?: User;
  initialAssetId?: string;
  onClose: () => void;
  onCreate: (payload: CreateBookingPayload) => Promise<void>;
}

export function BookingModal({
  assets,
  bookings,
  departments = [],
  currentUser,
  initialAssetId,
  onClose,
  onCreate,
}: BookingModalProps) {
  const bookableAssets = assets.filter((a) => a.status !== 'Maintenance');
  const today = getLocalIsoDate();

  const [assetId, setAssetId] = useState(
    initialAssetId && bookableAssets.some((a) => a.id === initialAssetId)
      ? initialAssetId
      : bookableAssets[0]?.id || '',
  );
  const [department, setDepartment] = useState(
    currentUser?.department || departments[0]?.name || '',
  );
  const [start, setStart] = useState(today);
  const [startTime, setStartTime] = useState('08:00');
  const [end, setEnd] = useState(today);
  const [endTime, setEndTime] = useState('17:00');
  const [purpose, setPurpose] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const serviceElements = Array.from(new Set(departments.map((d) => d.serviceElement)));

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, submitting]);

  const validWindow =
    Boolean(start && end && startTime && endTime) &&
    toDateTimeMs(end, endTime, '17:00') > toDateTimeMs(start, startTime, '08:00');

  const durationLabel = validWindow ? formatBookingDuration(start, startTime, end, endTime) : 'Invalid range';

  const activeAssetBookings = bookings.filter(
    (b) =>
      b.assetId === assetId &&
      (b.status === 'Pending approval' || b.status === 'Approved' || b.status === 'Issued'),
  );

  const confirmedConflict = validWindow
    ? activeAssetBookings.find(
        (b) =>
          (b.status === 'Approved' || b.status === 'Issued') &&
          bookingWindowsOverlap(start, startTime, end, endTime, b.start, b.startTime, b.end, b.endTime),
      )
    : undefined;

  const pendingOverlap = validWindow
    ? activeAssetBookings.find(
        (b) =>
          b.status === 'Pending approval' &&
          bookingWindowsOverlap(start, startTime, end, endTime, b.start, b.startTime, b.end, b.endTime),
      )
    : undefined;

  const applyTimePreset = (sTime: string, eTime: string, nextEndOffsetDays = 0) => {
    const baseDate = start || today;
    if (nextEndOffsetDays === 0) {
      setEnd(baseDate);
    } else {
      const next = new Date(`${baseDate}T00:00:00Z`);
      next.setUTCDate(next.getUTCDate() + nextEndOffsetDays);
      setEnd(next.toISOString().slice(0, 10));
    }
    setStartTime(sTime);
    setEndTime(eTime);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!assetId) {
      setError('Please choose an available asset.');
      return;
    }
    if (!validWindow) {
      setError('Return date and time must be strictly after the start date and time.');
      return;
    }
    if (confirmedConflict) {
      setError(
        `Requested time overlaps ${confirmedConflict.id} (${confirmedConflict.start} ${confirmedConflict.startTime || '08:00'}–${confirmedConflict.endTime || '17:00'}). Choose another time slot.`,
      );
      return;
    }
    if (purpose.trim().length < 3) {
      setError('Please describe the operational purpose (at least 3 characters).');
      return;
    }

    setSubmitting(true);
    try {
      await onCreate({
        assetId,
        department: department.trim() || undefined,
        start,
        startTime,
        end,
        endTime,
        purpose: purpose.trim(),
        notes: notes.trim() || undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to create booking.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="af-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-booking-title"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div className="af-modal" onClick={(e) => e.stopPropagation()}>
        <div className="af-modal-header">
          <div>
            <h2 id="new-booking-title" className="af-card-title">
              New asset requisition
            </h2>
            <p className="af-card-subtitle">
              Date & time-slot conflicts against active custody windows are checked live
            </p>
          </div>
          <button
            type="button"
            className="af-icon-btn"
            onClick={onClose}
            aria-label="Close booking modal"
          >
            <X size={17} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="af-modal-body">
            {error && (
              <div className="af-alert af-alert-error" role="alert">
                {error}
              </div>
            )}

            <div className="af-field">
              <label className="af-label" htmlFor="bk-asset">
                Equipment / Asset
              </label>
              <select
                id="bk-asset"
                className="af-select"
                value={assetId}
                onChange={(e) => setAssetId(e.target.value)}
                required
              >
                {bookableAssets.length === 0 ? (
                  <option value="">No bookable assets available</option>
                ) : (
                  bookableAssets.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.tag}) — {a.status}
                    </option>
                  ))
                )}
              </select>
            </div>

            {departments.length > 0 && (
              <div className="af-field">
                <label className="af-label" htmlFor="bk-dept">
                  Requesting department
                </label>
                <select
                  id="bk-dept"
                  className="af-select"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                >
                  {currentUser?.department &&
                    !departments.some((d) => d.name === currentUser.department) && (
                      <option value={currentUser.department}>{currentUser.department}</option>
                    )}
                  {serviceElements.map((se) => (
                    <optgroup key={se} label={se}>
                      {departments
                        .filter((d) => d.serviceElement === se)
                        .map((dep) => (
                          <option key={dep.id} value={dep.name}>
                            {dep.name}
                          </option>
                        ))}
                    </optgroup>
                  ))}
                </select>
              </div>
            )}

            <div className="af-field">
              <span className="af-label">Shift / time preset</span>
              <div className="af-preset-row">
                <button
                  type="button"
                  className="af-btn af-btn-secondary af-btn-sm"
                  onClick={() => applyTimePreset('08:00', '13:00', 0)}
                >
                  Morning (08:00–13:00)
                </button>
                <button
                  type="button"
                  className="af-btn af-btn-secondary af-btn-sm"
                  onClick={() => applyTimePreset('13:00', '18:00', 0)}
                >
                  Afternoon (13:00–18:00)
                </button>
                <button
                  type="button"
                  className="af-btn af-btn-secondary af-btn-sm"
                  onClick={() => applyTimePreset('08:00', '17:00', 0)}
                >
                  Full day (08:00–17:00)
                </button>
              </div>
            </div>

            <div className="af-field-row">
              <div className="af-field">
                <label className="af-label" htmlFor="bk-start">
                  Pickup date
                </label>
                <input
                  id="bk-start"
                  type="date"
                  className="af-input tabular-nums"
                  value={start}
                  onChange={(e) => {
                    const nextStart = e.target.value;
                    setStart(nextStart);
                    if (end < nextStart) setEnd(nextStart);
                  }}
                  required
                />
              </div>

              <div className="af-field">
                <label className="af-label" htmlFor="bk-start-time">
                  Pickup time
                </label>
                <input
                  id="bk-start-time"
                  type="time"
                  className="af-input tabular-nums"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="af-field-row">
              <div className="af-field">
                <label className="af-label" htmlFor="bk-end">
                  Return date
                </label>
                <input
                  id="bk-end"
                  type="date"
                  className="af-input tabular-nums"
                  value={end}
                  min={start}
                  onChange={(e) => setEnd(e.target.value)}
                  required
                />
              </div>

              <div className="af-field">
                <label className="af-label" htmlFor="bk-end-time">
                  Return time
                </label>
                <input
                  id="bk-end-time"
                  type="time"
                  className="af-input tabular-nums"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  required
                />
              </div>
            </div>

            <div
              className={`af-alert ${
                !validWindow || confirmedConflict
                  ? 'af-alert-error'
                  : pendingOverlap
                    ? 'af-alert-warn'
                    : 'af-alert-info'
              }`}
            >
              {confirmedConflict || !validWindow ? (
                <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              ) : pendingOverlap ? (
                <Clock size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              ) : (
                <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              )}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <strong>
                  <Clock size={12} style={{ display: 'inline', marginRight: 4, verticalAlign: '-1px' }} />
                  Duration: <span className="tabular-nums">{durationLabel}</span>
                </strong>
                <span style={{ fontSize: '0.8rem' }}>
                  {!validWindow
                    ? 'Return date & time must be later than pickup date & time.'
                    : confirmedConflict
                      ? `Conflicts with ${confirmedConflict.id} (${confirmedConflict.start} ${confirmedConflict.startTime || '08:00'} to ${confirmedConflict.end} ${confirmedConflict.endTime || '17:00'}, ${confirmedConflict.status}).`
                      : pendingOverlap
                        ? `Heads up: competes with pending request ${pendingOverlap.id} (${pendingOverlap.startTime || '08:00'}–${pendingOverlap.endTime || '17:00'}). Admin will review priority.`
                        : 'Selected time slot is clear with no active conflicts.'}
                </span>
              </div>
            </div>

            <div className="af-field">
              <label className="af-label" htmlFor="bk-purpose">
                Operational purpose
              </label>
              <textarea
                id="bk-purpose"
                className="af-textarea"
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                placeholder="e.g. Maternal ward round documentation or outreach clinic diagnostics"
                required
              />
            </div>

            <div className="af-field">
              <label className="af-label" htmlFor="bk-notes">
                Handover notes (optional)
              </label>
              <input
                id="bk-notes"
                type="text"
                className="af-input"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Accessory requests or pickup instructions"
              />
            </div>
          </div>

          <div className="af-modal-footer">
            <button type="button" className="af-btn af-btn-secondary af-btn-touch" onClick={onClose}>
              Cancel
            </button>
            <button
              type="submit"
              className="af-btn af-btn-teal af-btn-touch"
              disabled={submitting || bookableAssets.length === 0 || !validWindow || Boolean(confirmedConflict)}
            >
              <CalendarPlus size={16} />
              <span>{submitting ? 'Submitting...' : 'Submit request'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
