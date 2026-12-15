import { useState, type FormEvent } from 'react';
import { CalendarPlus, X } from 'lucide-react';
import type { Asset, CreateBookingPayload } from '../types';
import { ApiError } from '../services/mockApi';

interface BookingModalProps {
  assets: Asset[];
  initialAssetId?: string;
  onClose: () => void;
  onCreate: (payload: CreateBookingPayload) => Promise<void>;
}

export function BookingModal({
  assets,
  initialAssetId,
  onClose,
  onCreate,
}: BookingModalProps) {
  const bookableAssets = assets.filter((a) => a.status !== 'Maintenance');
  const today = new Date().toISOString().slice(0, 10);
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);

  const [assetId, setAssetId] = useState(
    initialAssetId && bookableAssets.some((a) => a.id === initialAssetId)
      ? initialAssetId
      : bookableAssets[0]?.id || '',
  );
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(tomorrow);
  const [purpose, setPurpose] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!assetId) {
      setError('Please choose an available asset.');
      return;
    }
    if (!start || !end || end < start) {
      setError('Return date must be on or after the start date.');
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
        start,
        end,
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
    <div className="af-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="new-booking-title">
      <div className="af-modal">
        <div className="af-modal-header">
          <div>
            <h2 id="new-booking-title" className="af-card-title">
              New asset booking
            </h2>
            <p className="af-card-subtitle">
              Overlap dates against active bookings are blocked automatically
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

            <div className="af-field-row">
              <div className="af-field">
                <label className="af-label" htmlFor="bk-start">
                  Start date
                </label>
                <input
                  id="bk-start"
                  type="date"
                  className="af-input tabular-nums"
                  value={start}
                  onChange={(e) => setStart(e.target.value)}
                  required
                />
              </div>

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
                placeholder="e.g. Field baseline survey in Mbale district"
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
                placeholder="Accessory requests or pickup window"
              />
            </div>
          </div>

          <div className="af-modal-footer">
            <button type="button" className="af-btn af-btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button
              type="submit"
              className="af-btn af-btn-teal"
              disabled={submitting || bookableAssets.length === 0}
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
