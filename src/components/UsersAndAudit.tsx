import { useEffect, useState, type FormEvent } from 'react';
import { MoreVertical, Search, UserPlus, X } from 'lucide-react';
import { ApiError } from '../services/mockApi';
import type { AuditEvent, InviteUserPayload, User, UserRole, UserStatus } from '../types';
import { formatRelativeDate, userBadgeClass } from './AssetIcons';

interface UsersPageProps {
  users: User[];
  currentUser: User;
  onInviteUser: (payload: InviteUserPayload) => Promise<void>;
  onUpdateUser: (id: string, patch: Partial<{ role: UserRole; status: UserStatus }>) => Promise<void>;
}

export function UsersPage({ users, currentUser, onInviteUser, onUpdateUser }: UsersPageProps) {
  const [search, setSearch] = useState('');
  const [showInvite, setShowInvite] = useState(false);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [department, setDepartment] = useState('Field Engineering');
  const [role, setRole] = useState<UserRole>('user');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!openMenuId && !showInvite) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (openMenuId && target && !target.closest('[data-user-menu-anchor]')) {
        setOpenMenuId(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (openMenuId) setOpenMenuId(null);
        else if (showInvite && !submitting) setShowInvite(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenuId, showInvite, submitting]);

  const isAdmin = currentUser.role === 'admin';
  const filtered = users.filter((u) => {
    const q = search.trim().toLowerCase();
    return (
      !q ||
      u.name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (u.phone || '').toLowerCase().includes(q) ||
      u.department.toLowerCase().includes(q)
    );
  });

  const handleInvite = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await onInviteUser({ name, email, phone: phone.trim() || undefined, role, department });
      setShowInvite(false);
      setName('');
      setEmail('');
      setPhone('');
      setRole('user');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to invite member.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <div className="af-page-header">
        <div>
          <h1 className="af-page-title">People & access</h1>
          <p className="af-page-subtitle">
            Manage workspace members, operational departments, and administrator permissions.
          </p>
        </div>

        {isAdmin && (
          <button
            type="button"
            className="af-btn af-btn-teal"
            onClick={() => {
              setError(null);
              setShowInvite(true);
            }}
          >
            <UserPlus size={16} />
            <span>Invite person</span>
          </button>
        )}
      </div>

      <section className="af-card" style={{ overflow: 'visible' }}>
        <div className="af-toolbar">
          <div className="af-search-wrap">
            <Search size={16} className="af-search-icon" />
            <input
              type="search"
              className="af-input af-input-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, department..."
              aria-label="Search workspace members"
            />
          </div>
          <div className="af-cell-sub tabular-nums">
            {filtered.length} member{filtered.length === 1 ? '' : 's'}
          </div>
        </div>

        <div className="af-table-wrap af-desktop-only-table" style={{ overflow: 'visible' }}>
          <table className="af-table">
            <thead>
              <tr>
                <th>Member</th>
                <th>Department</th>
                <th>Role</th>
                <th>Status</th>
                {isAdmin && <th style={{ textAlign: 'right' }}>Access</th>}
              </tr>
            </thead>
            <tbody>
              {filtered.map((user) => (
                <tr key={user.id}>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div className="af-avatar">{user.avatarInitials}</div>
                      <div>
                        <div className="af-cell-title">
                          {user.name}
                          {user.id === currentUser.id ? ' (You)' : ''}
                        </div>
                        <div className="af-cell-sub">
                          {user.email}
                          {user.phone ? ` · ${user.phone}` : ''}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td>{user.department}</td>
                  <td style={{ textTransform: 'capitalize', fontWeight: 600 }}>{user.role}</td>
                  <td>
                    <span className={`af-badge ${userBadgeClass(user.status)}`}>{user.status}</span>
                  </td>
                  {isAdmin && (
                    <td style={{ textAlign: 'right', position: 'relative' }}>
                      {user.id === currentUser.id ? (
                        <span className="af-cell-sub">Current session</span>
                      ) : (
                        <div
                          className="af-popover-anchor"
                          data-user-menu-anchor="true"
                          style={{ display: 'inline-block' }}
                        >
                          <button
                            type="button"
                            className="af-icon-btn"
                            aria-label={`Manage ${user.name}`}
                            onClick={() => setOpenMenuId((prev) => (prev === user.id ? null : user.id))}
                          >
                            <MoreVertical size={16} />
                          </button>

                          {openMenuId === user.id && (
                            <div className="af-popover af-popover-sm" style={{ zIndex: 70 }}>
                              <div className="af-menu-list">
                                <button
                                  type="button"
                                  className="af-menu-item"
                                  onClick={async () => {
                                    setOpenMenuId(null);
                                    await onUpdateUser(user.id, {
                                      role: user.role === 'admin' ? 'user' : 'admin',
                                    });
                                  }}
                                >
                                  {user.role === 'admin' ? 'Change to standard user' : 'Promote to admin'}
                                </button>
                                <button
                                  type="button"
                                  className={`af-menu-item ${user.status === 'Active' ? 'danger' : ''}`}
                                  onClick={async () => {
                                    setOpenMenuId(null);
                                    await onUpdateUser(user.id, {
                                      status: user.status === 'Active' ? 'Inactive' : 'Active',
                                    });
                                  }}
                                >
                                  {user.status === 'Active' ? 'Deactivate member' : 'Activate member'}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="af-mobile-card-list">
          {filtered.map((user) => (
            <article key={user.id} className="af-mobile-record-card">
              <div className="af-mobile-record-top">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div className="af-avatar">{user.avatarInitials}</div>
                  <div>
                    <div className="af-cell-title">
                      {user.name}
                      {user.id === currentUser.id ? ' (You)' : ''}
                    </div>
                    <div className="af-cell-sub">
                      {user.email}
                      {user.phone ? ` · ${user.phone}` : ''}
                    </div>
                  </div>
                </div>
                <span className={`af-badge ${userBadgeClass(user.status)}`}>{user.status}</span>
              </div>

              <div className="af-mobile-record-meta">
                <span>{user.department}</span>
                <span style={{ textTransform: 'capitalize', fontWeight: 600 }}>{user.role}</span>
              </div>

              {isAdmin && user.id !== currentUser.id && (
                <div className="af-mobile-record-actions">
                  <button
                    type="button"
                    className="af-btn af-btn-secondary af-btn-touch"
                    onClick={async () => {
                      await onUpdateUser(user.id, {
                        role: user.role === 'admin' ? 'user' : 'admin',
                      });
                    }}
                  >
                    {user.role === 'admin' ? 'Set standard user' : 'Promote admin'}
                  </button>
                  <button
                    type="button"
                    className={`af-btn af-btn-touch ${user.status === 'Active' ? 'af-btn-danger' : 'af-btn-teal'}`}
                    onClick={async () => {
                      await onUpdateUser(user.id, {
                        status: user.status === 'Active' ? 'Inactive' : 'Active',
                      });
                    }}
                  >
                    {user.status === 'Active' ? 'Deactivate' : 'Activate'}
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      </section>

      {showInvite && (
        <div
          className="af-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="invite-title"
          onClick={() => {
            if (!submitting) setShowInvite(false);
          }}
        >
          <div className="af-modal" onClick={(e) => e.stopPropagation()}>
            <div className="af-modal-header">
              <div>
                <h2 id="invite-title" className="af-card-title">
                  Invite workspace member
                </h2>
                <p className="af-card-subtitle">Grant asset booking or admin approval access</p>
              </div>
              <button
                type="button"
                className="af-icon-btn"
                onClick={() => setShowInvite(false)}
                aria-label="Close invite modal"
              >
                <X size={17} />
              </button>
            </div>

            <form onSubmit={handleInvite}>
              <div className="af-modal-body">
                {error && (
                  <div className="af-alert af-alert-error" role="alert">
                    {error}
                  </div>
                )}

                <div className="af-field">
                  <label className="af-label" htmlFor="inv-name">
                    Full name
                  </label>
                  <input
                    id="inv-name"
                    type="text"
                    className="af-input"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Peter Ssemakula"
                    required
                  />
                </div>

                <div className="af-field">
                  <label className="af-label" htmlFor="inv-email">
                    Work email
                  </label>
                  <input
                    id="inv-email"
                    type="email"
                    className="af-input"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="peter.ssemakula@acme.org"
                    required
                  />
                </div>

                <div className="af-field">
                  <label className="af-label" htmlFor="inv-phone">
                    Phone number (optional)
                  </label>
                  <input
                    id="inv-phone"
                    type="tel"
                    className="af-input"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+256 772 000 000"
                  />
                </div>

                <div className="af-field-row">
                  <div className="af-field">
                    <label className="af-label" htmlFor="inv-role">
                      Role
                    </label>
                    <select
                      id="inv-role"
                      className="af-select"
                      value={role}
                      onChange={(e) => setRole(e.target.value as UserRole)}
                    >
                      <option value="user">User (Requester)</option>
                      <option value="admin">Admin (Approver)</option>
                    </select>
                  </div>

                  <div className="af-field">
                    <label className="af-label" htmlFor="inv-dept">
                      Department
                    </label>
                    <input
                      id="inv-dept"
                      type="text"
                      className="af-input"
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      required
                    />
                  </div>
                </div>
              </div>

              <div className="af-modal-footer">
                <button
                  type="button"
                  className="af-btn af-btn-secondary"
                  onClick={() => setShowInvite(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="af-btn af-btn-teal" disabled={submitting}>
                  <UserPlus size={16} />
                  <span>{submitting ? 'Inviting...' : 'Send invite'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

interface AuditLogPageProps {
  events: AuditEvent[];
}

export function AuditLogPage({ events }: AuditLogPageProps) {
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('all');

  const filtered = events.filter((ev) => {
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      ev.actorName.toLowerCase().includes(q) ||
      ev.actorEmail.toLowerCase().includes(q) ||
      ev.targetId.toLowerCase().includes(q) ||
      ev.details.toLowerCase().includes(q) ||
      ev.action.toLowerCase().includes(q);
    const matchesAction = actionFilter === 'all' || ev.action === actionFilter;
    return matchesSearch && matchesAction;
  });

  return (
    <>
      <div className="af-page-header">
        <div>
          <h1 className="af-page-title">Audit log</h1>
          <p className="af-page-subtitle">
            Immutable operational timeline of logins, activations, inventory updates, and booking decisions.
          </p>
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
                placeholder="Search actor, target ID, or event details..."
                aria-label="Search audit events"
              />
            </div>

            <select
              className="af-select af-select-auto"
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              aria-label="Filter by audit event type"
            >
              <option value="all">All event types</option>
              <option value="user.login">user.login</option>
              <option value="user.registered">user.registered</option>
              <option value="user.activated">user.activated</option>
              <option value="user.invited">user.invited</option>
              <option value="user.updated">user.updated</option>
              <option value="asset.created">asset.created</option>
              <option value="asset.updated">asset.updated</option>
              <option value="booking.created">booking.created</option>
              <option value="booking.status_changed">booking.status_changed</option>
            </select>
          </div>
          <div className="af-cell-sub tabular-nums">{filtered.length} events</div>
        </div>

        <div className="af-list-stack">
          {filtered.length === 0 ? (
            <div className="af-empty">No audit events match your search.</div>
          ) : (
            filtered.map((ev) => (
              <div key={ev.id} className="af-list-row">
                <div style={{ minWidth: 0 }}>
                  <div className="af-cell-title">
                    <code style={{ fontSize: '0.82rem', color: 'var(--teal)' }}>{ev.action}</code>{' '}
                    · {ev.details}
                  </div>
                  <div className="af-cell-sub">
                    Actor: {ev.actorName} ({ev.actorEmail}) · Target:{' '}
                    <span className="tabular-nums">{ev.targetId}</span>
                  </div>
                </div>
                <div className="af-cell-sub tabular-nums" style={{ whiteSpace: 'nowrap' }}>
                  {formatRelativeDate(ev.createdAt)}
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </>
  );
}
