import { useEffect, useState, type FormEvent } from 'react';
import { CalendarPlus, Plus, Search, Trash2, Wrench, X } from 'lucide-react';
import type {
  Asset,
  AssetCondition,
  AssetIcon,
  AssetStatus,
  Booking,
  CreateAssetPayload,
  User,
} from '../types';
import { ApiError } from '../services/mockApi';
import { assetBadgeClass, AssetTypeIcon, bookingBadgeClass, formatBookingWindow } from './AssetIcons';

interface AssetsProps {
  assets: Asset[];
  bookings: Booking[];
  currentUser: User;
  onCreateAsset: (payload: CreateAssetPayload) => Promise<void>;
  onUpdateAsset: (id: string, patch: { status: AssetStatus }) => Promise<void>;
  onDeleteAsset: (id: string) => Promise<boolean>;
  onBookAsset: (assetId: string) => void;
}

export function Assets({
  assets,
  bookings,
  currentUser,
  onCreateAsset,
  onUpdateAsset,
  onDeleteAsset,
  onBookAsset,
}: AssetsProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | AssetStatus>('all');
  const [showAddModal, setShowAddModal] = useState(false);
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Add modal form state
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [tag, setTag] = useState('');
  const [location, setLocation] = useState('');
  const [condition, setCondition] = useState<AssetCondition>('Excellent');
  const [icon, setIcon] = useState<AssetIcon>('laptop');
  const [status, setStatus] = useState<AssetStatus>('Available');
  const [serialNumber, setSerialNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const selectedAsset = selectedAssetId ? assets.find((a) => a.id === selectedAssetId) ?? null : null;

  useEffect(() => {
    if (!showAddModal && !selectedAssetId) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (selectedAssetId) setSelectedAssetId(null);
        else if (showAddModal && !submitting) setShowAddModal(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showAddModal, selectedAssetId, submitting]);

  const isAdmin = currentUser.role === 'admin';
  const total = assets.length;
  const availableCount = assets.filter((a) => a.status === 'Available').length;
  const inUseCount = assets.filter((a) => a.status === 'In use').length;
  const maintenanceCount = assets.filter((a) => a.status === 'Maintenance').length;

  const pct = (count: number) => (total > 0 ? Math.round((count / total) * 100) : 0);

  const filtered = assets.filter((a) => {
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      a.name.toLowerCase().includes(q) ||
      a.tag.toLowerCase().includes(q) ||
      a.category.toLowerCase().includes(q) ||
      a.location.toLowerCase().includes(q) ||
      (a.serialNumber || '').toLowerCase().includes(q);
    const matchesStatus = statusFilter === 'all' || a.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const handleAddSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      await onCreateAsset({
        name,
        category,
        tag,
        location,
        condition,
        icon,
        status,
        serialNumber: serialNumber.trim() || undefined,
        notes: notes.trim() || undefined,
      });
      setShowAddModal(false);
      setName('');
      setCategory('');
      setTag('');
      setLocation('');
      setSerialNumber('');
      setNotes('');
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Unable to add asset.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleMaintenance = async (asset: Asset) => {
    setBusyId(asset.id);
    try {
      const nextStatus: AssetStatus = asset.status === 'Maintenance' ? 'Available' : 'Maintenance';
      await onUpdateAsset(asset.id, { status: nextStatus });
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDeleteAsset = async (asset: Asset) => {
    setBusyId(asset.id);
    try {
      const deleted = await onDeleteAsset(asset.id);
      if (deleted) {
        setConfirmDeleteId(null);
        setSelectedAssetId(null);
      }
    } finally {
      setBusyId(null);
    }
  };

  const selectedAssetBookings = selectedAsset
    ? bookings.filter((b) => b.assetId === selectedAsset.id)
    : [];

  return (
    <>
      <div className="af-page-header">
        <div>
          <h1 className="af-page-title">Asset Library</h1>
          <p className="af-page-subtitle">
            Browse hardware inventory, inspect booking schedules, and manage maintenance availability.
          </p>
        </div>

        {isAdmin && (
          <button
            type="button"
            className="af-btn af-btn-teal"
            onClick={() => {
              setFormError(null);
              setShowAddModal(true);
            }}
          >
            <Plus size={16} />
            <span>Add asset</span>
          </button>
        )}
      </div>

      <section className="af-kpi-grid af-kpi-grid-3">
        <article className="af-kpi-card">
          <div className="af-kpi-label">Available now</div>
          <div className="af-kpi-value">{availableCount}</div>
          <div className="af-kpi-foot tabular-nums">{pct(availableCount)}% of fleet ready</div>
        </article>

        <article className="af-kpi-card">
          <div className="af-kpi-label">In use</div>
          <div className="af-kpi-value">{inUseCount}</div>
          <div className="af-kpi-foot tabular-nums">{pct(inUseCount)}% actively checked out</div>
        </article>

        <article className="af-kpi-card">
          <div className="af-kpi-label">Maintenance</div>
          <div className="af-kpi-value">{maintenanceCount}</div>
          <div className="af-kpi-foot tabular-nums">{pct(maintenanceCount)}% offline for service</div>
        </article>
      </section>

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
                placeholder="Search asset name, tag, category, location..."
                aria-label="Search assets"
              />
            </div>

            <select
              className="af-select af-select-auto"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | AssetStatus)}
              aria-label="Filter assets by status"
            >
              <option value="all">All statuses</option>
              <option value="Available">Available</option>
              <option value="Reserved">Reserved</option>
              <option value="In use">In use</option>
              <option value="Maintenance">Maintenance</option>
            </select>
          </div>
          <div className="af-cell-sub tabular-nums">
            {filtered.length} of {assets.length} assets
          </div>
        </div>

        <div className="af-card-body">
          {filtered.length === 0 ? (
            <div className="af-empty">
              {assets.length === 0
                ? isAdmin
                  ? 'No equipment registered in inventory yet. Click "Add asset" to enter your first item.'
                  : 'No hospital equipment is registered in the catalog yet.'
                : 'No matching assets in inventory.'}
            </div>
          ) : (
            <div className="af-asset-grid">
              {filtered.map((asset) => (
                <article key={asset.id} className="af-asset-card">
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <div className="af-asset-top">
                      <div style={{ display: 'flex', gap: 12, alignItems: 'center', minWidth: 0 }}>
                        <div className="af-asset-icon">
                          <AssetTypeIcon icon={asset.icon} size={20} />
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div className="af-cell-title">{asset.name}</div>
                          <div className="af-cell-sub tabular-nums">
                            {asset.tag} · {asset.category}
                          </div>
                        </div>
                      </div>
                      <span className={`af-badge ${assetBadgeClass(asset.status)}`}>
                        {asset.status}
                      </span>
                    </div>

                    <div className="af-asset-meta">
                      <div className="af-asset-meta-row">
                        <span>Location</span>
                        <strong style={{ color: 'var(--ink)' }}>{asset.location}</strong>
                      </div>
                      <div className="af-asset-meta-row">
                        <span>Condition</span>
                        <strong style={{ color: 'var(--ink)' }}>{asset.condition}</strong>
                      </div>
                    </div>
                  </div>

                  <div className="af-asset-footer">
                    <button
                      type="button"
                      className="af-btn af-btn-secondary af-btn-sm"
                      onClick={() => {
                        setConfirmDeleteId(null);
                        setSelectedAssetId(asset.id);
                      }}
                    >
                      Details
                    </button>
                    <button
                      type="button"
                      className="af-btn af-btn-primary af-btn-sm"
                      disabled={asset.status === 'Maintenance'}
                      onClick={() => onBookAsset(asset.id)}
                    >
                      <CalendarPlus size={14} />
                      <span>Book</span>
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>

      {showAddModal && (
        <div
          className="af-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-asset-title"
          onClick={() => {
            if (!submitting) setShowAddModal(false);
          }}
        >
          <div className="af-modal" onClick={(e) => e.stopPropagation()}>
            <div className="af-modal-header">
              <div>
                <h2 id="add-asset-title" className="af-card-title">
                  Add inventory asset
                </h2>
                <p className="af-card-subtitle">Register new trackable equipment for Uganda Martyrs Lubaga Hospital</p>
              </div>
              <button
                type="button"
                className="af-icon-btn"
                onClick={() => setShowAddModal(false)}
                aria-label="Close add asset modal"
              >
                <X size={17} />
              </button>
            </div>

            <form onSubmit={handleAddSubmit}>
              <div className="af-modal-body">
                {formError && (
                  <div className="af-alert af-alert-error" role="alert">
                    {formError}
                  </div>
                )}

                <div className="af-field">
                  <label className="af-label" htmlFor="ast-name">
                    Asset name
                  </label>
                  <input
                    id="ast-name"
                    type="text"
                    className="af-input"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Portable Ultrasound Unit"
                    required
                  />
                </div>

                <div className="af-field-row">
                  <div className="af-field">
                    <label className="af-label" htmlFor="ast-tag">
                      Unique asset tag
                    </label>
                    <input
                      id="ast-tag"
                      type="text"
                      className="af-input tabular-nums"
                      value={tag}
                      onChange={(e) => setTag(e.target.value.toUpperCase())}
                      placeholder="ULH-DEV-001"
                      required
                    />
                  </div>

                  <div className="af-field">
                    <label className="af-label" htmlFor="ast-category">
                      Category
                    </label>
                    <input
                      id="ast-category"
                      type="text"
                      className="af-input"
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      placeholder="e.g. Diagnostic Equipment"
                      required
                    />
                  </div>
                </div>

                <div className="af-field">
                  <label className="af-label" htmlFor="ast-location">
                    Storage location
                  </label>
                  <input
                    id="ast-location"
                    type="text"
                    className="af-input"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="e.g. Biomedical Store · Ward A"
                    required
                  />
                </div>

                <div className="af-field-row">
                  <div className="af-field">
                    <label className="af-label" htmlFor="ast-condition">
                      Condition
                    </label>
                    <select
                      id="ast-condition"
                      className="af-select"
                      value={condition}
                      onChange={(e) => setCondition(e.target.value as AssetCondition)}
                    >
                      <option value="Excellent">Excellent</option>
                      <option value="Good">Good</option>
                      <option value="Fair">Fair</option>
                    </select>
                  </div>

                  <div className="af-field">
                    <label className="af-label" htmlFor="ast-icon">
                      Equipment icon
                    </label>
                    <select
                      id="ast-icon"
                      className="af-select"
                      value={icon}
                      onChange={(e) => setIcon(e.target.value as AssetIcon)}
                    >
                      <option value="laptop">Laptop / Workstation</option>
                      <option value="camera">Camera / Media</option>
                      <option value="projector">Projector</option>
                      <option value="audio">Audio Kit</option>
                      <option value="kit">Field Connectivity Kit</option>
                      <option value="tablet">Tablet</option>
                      <option value="drone">Drone / Survey</option>
                      <option value="monitor">Reference Monitor</option>
                    </select>
                  </div>
                </div>

                <div className="af-field-row">
                  <div className="af-field">
                    <label className="af-label" htmlFor="ast-status">
                      Initial status
                    </label>
                    <select
                      id="ast-status"
                      className="af-select"
                      value={status}
                      onChange={(e) => setStatus(e.target.value as AssetStatus)}
                    >
                      <option value="Available">Available</option>
                      <option value="Maintenance">Maintenance</option>
                    </select>
                  </div>

                  <div className="af-field">
                    <label className="af-label" htmlFor="ast-serial">
                      Serial number (optional)
                    </label>
                    <input
                      id="ast-serial"
                      type="text"
                      className="af-input"
                      value={serialNumber}
                      onChange={(e) => setSerialNumber(e.target.value)}
                      placeholder="SN-001928"
                    />
                  </div>
                </div>

                <div className="af-field">
                  <label className="af-label" htmlFor="ast-notes">
                    Notes (optional)
                  </label>
                  <input
                    id="ast-notes"
                    type="text"
                    className="af-input"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Included cables, case, or calibration details"
                  />
                </div>
              </div>

              <div className="af-modal-footer">
                <button
                  type="button"
                  className="af-btn af-btn-secondary"
                  onClick={() => setShowAddModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="af-btn af-btn-teal" disabled={submitting}>
                  <Plus size={16} />
                  <span>{submitting ? 'Saving...' : 'Add asset'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {selectedAsset && (
        <div
          className="af-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="asset-detail-title"
          onClick={() => setSelectedAssetId(null)}
        >
          <div className="af-modal af-modal-lg" onClick={(e) => e.stopPropagation()}>
            <div className="af-modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div className="af-asset-icon">
                  <AssetTypeIcon icon={selectedAsset.icon} size={20} />
                </div>
                <div>
                  <h2 id="asset-detail-title" className="af-card-title">
                    {selectedAsset.name}
                  </h2>
                  <p className="af-card-subtitle tabular-nums">
                    {selectedAsset.tag} · {selectedAsset.category}
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="af-icon-btn"
                onClick={() => setSelectedAssetId(null)}
                aria-label="Close asset details"
              >
                <X size={17} />
              </button>
            </div>

            <div className="af-modal-body">
              <div className="af-field-row">
                <div className="af-attention-card">
                  <div>
                    <div className="af-cell-sub">Status</div>
                    <div style={{ marginTop: 4 }}>
                      <span className={`af-badge ${assetBadgeClass(selectedAsset.status)}`}>
                        {selectedAsset.status}
                      </span>
                    </div>
                  </div>
                  <div>
                    <div className="af-cell-sub">Condition</div>
                    <div className="af-cell-title" style={{ marginTop: 4 }}>
                      {selectedAsset.condition}
                    </div>
                  </div>
                </div>

                <div className="af-attention-card">
                  <div>
                    <div className="af-cell-sub">Location</div>
                    <div className="af-cell-title" style={{ marginTop: 4 }}>
                      {selectedAsset.location}
                    </div>
                    {selectedAsset.serialNumber && (
                      <div className="af-cell-sub tabular-nums">
                        Serial: {selectedAsset.serialNumber}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {selectedAsset.notes && (
                <div className="af-alert af-alert-info">{selectedAsset.notes}</div>
              )}

              <div>
                <h3 className="af-card-title" style={{ fontSize: '0.95rem', marginBottom: 10 }}>
                  Bookings for this asset ({selectedAssetBookings.length})
                </h3>
                {selectedAssetBookings.length === 0 ? (
                  <div className="af-cell-sub">No reservation history recorded yet.</div>
                ) : (
                  <div className="af-card">
                    <div className="af-list-stack">
                      {selectedAssetBookings.slice(0, 6).map((b) => (
                        <div key={b.id} className="af-list-row" style={{ padding: '10px 14px' }}>
                          <div>
                            <div className="af-cell-title tabular-nums">
                              {b.id} · {b.requesterName}
                            </div>
                            <div className="af-cell-sub tabular-nums">
                              {formatBookingWindow(b)} · {b.purpose}
                            </div>
                          </div>
                          <span className={`af-badge ${bookingBadgeClass(b.status)}`}>
                            {b.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="af-modal-footer" style={{ flexWrap: 'wrap', justifyContent: 'space-between' }}>
              {isAdmin && confirmDeleteId === selectedAsset.id ? (
                <div
                  style={{
                    width: '100%',
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                  }}
                >
                  <span className="af-alert af-alert-error" style={{ margin: 0, padding: '8px 12px' }}>
                    Delete {selectedAsset.name} ({selectedAsset.tag}) from inventory?
                  </span>
                  <div className="af-actions-row">
                    <button
                      type="button"
                      className="af-btn af-btn-secondary af-btn-sm"
                      disabled={busyId === selectedAsset.id}
                      onClick={() => setConfirmDeleteId(null)}
                    >
                      Keep asset
                    </button>
                    <button
                      type="button"
                      className="af-btn af-btn-danger af-btn-sm"
                      disabled={busyId === selectedAsset.id}
                      onClick={() => handleConfirmDeleteAsset(selectedAsset)}
                    >
                      <Trash2 size={14} />
                      <span>{busyId === selectedAsset.id ? 'Deleting...' : 'Confirm delete'}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="af-actions-row">
                    {isAdmin && (
                      <>
                        <button
                          type="button"
                          className="af-btn af-btn-secondary"
                          disabled={busyId === selectedAsset.id}
                          onClick={() => handleToggleMaintenance(selectedAsset)}
                        >
                          <Wrench size={15} />
                          <span>
                            {selectedAsset.status === 'Maintenance'
                              ? 'Clear maintenance'
                              : 'Flag maintenance'}
                          </span>
                        </button>
                        <button
                          type="button"
                          className="af-btn af-btn-danger"
                          disabled={busyId === selectedAsset.id}
                          onClick={() => setConfirmDeleteId(selectedAsset.id)}
                        >
                          <Trash2 size={15} />
                          <span>Delete asset</span>
                        </button>
                      </>
                    )}
                  </div>

                  <button
                    type="button"
                    className="af-btn af-btn-teal"
                    disabled={selectedAsset.status === 'Maintenance'}
                    onClick={() => {
                      const id = selectedAsset.id;
                      setSelectedAssetId(null);
                      onBookAsset(id);
                    }}
                  >
                    <CalendarPlus size={16} />
                    <span>Book this asset</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
