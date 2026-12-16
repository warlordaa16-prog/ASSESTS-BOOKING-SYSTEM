import { useEffect, useState, type FormEvent } from 'react';
import {
  Building2,
  Download,
  MoreVertical,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { ApiError } from '../services/mockApi';
import type {
  AuditEvent,
  CreateDepartmentPayload,
  Department,
  InviteUserPayload,
  UpdateUserPayload,
  User,
  UserRole,
  UserStatus,
} from '../types';
import {
  downloadCsvFile,
  formatRelativeDate,
  getLocalIsoDate,
  userBadgeClass,
} from './AssetIcons';

interface UsersPageProps {
  users: User[];
  departments: Department[];
  currentUser: User;
  onInviteUser: (payload: InviteUserPayload) => Promise<void>;
  onUpdateUser: (id: string, patch: UpdateUserPayload) => Promise<boolean>;
  onDeleteUser: (id: string) => Promise<boolean>;
  onCreateDepartment: (payload: CreateDepartmentPayload) => Promise<void>;
  onDeleteDepartment: (id: string) => Promise<void>;
}

export function UsersPage({
  users,
  departments,
  currentUser,
  onInviteUser,
  onUpdateUser,
  onDeleteUser,
  onCreateDepartment,
  onDeleteDepartment,
}: UsersPageProps) {
  const [search, setSearch] = useState('');
  const [showInvite, setShowInvite] = useState(false);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  // Invite form state
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [invitePassword, setInvitePassword] = useState('');
  const [department, setDepartment] = useState(departments[0]?.name || '');
  const [role, setRole] = useState<UserRole>('user');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Department management state
  const [deptName, setDeptName] = useState('');
  const [deptCode, setDeptCode] = useState('');
  const [deptError, setDeptError] = useState<string | null>(null);
  const [deptSubmitting, setDeptSubmitting] = useState(false);
  const [confirmDeptDeleteId, setConfirmDeptDeleteId] = useState<string | null>(null);
  const [deletingDeptId, setDeletingDeptId] = useState<string | null>(null);

  // Edit / Correct account modal state
  const [editTarget, setEditTarget] = useState<User | null>(null);
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editPassword, setEditPassword] = useState('');
  const [editDept, setEditDept] = useState('');
  const [editRole, setEditRole] = useState<UserRole>('user');
  const [editStatus, setEditStatus] = useState<UserStatus>('Active');
  const [editError, setEditError] = useState<string | null>(null);
  const [editSubmitting, setEditSubmitting] = useState(false);

  // Delete account modal state
  const [deleteTarget, setDeleteTarget] = useState<User | null>(null);
  const [deleteSubmitting, setDeleteSubmitting] = useState(false);

  useEffect(() => {
    if (departments.length > 0 && !departments.some((d) => d.name === department)) {
      setDepartment(departments[0].name);
    }
  }, [departments, department]);

  useEffect(() => {
    if (!openMenuId && !showInvite && !editTarget && !deleteTarget) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (openMenuId && target && !target.closest('[data-user-menu-anchor]')) {
        setOpenMenuId(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (openMenuId) setOpenMenuId(null);
        else if (deleteTarget && !deleteSubmitting) setDeleteTarget(null);
        else if (editTarget && !editSubmitting) setEditTarget(null);
        else if (showInvite && !submitting) setShowInvite(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenuId, showInvite, submitting, editTarget, editSubmitting, deleteTarget, deleteSubmitting]);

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
    if (invitePassword.trim() && invitePassword.trim().length < 6) {
      setError('Initial password must be at least 6 characters (or leave blank).');
      return;
    }
    setSubmitting(true);
    try {
      await onInviteUser({
        name,
        email,
        phone: phone.trim() || undefined,
        password: invitePassword.trim() || undefined,
        role,
        department,
      });
      setShowInvite(false);
      setName('');
      setEmail('');
      setPhone('');
      setInvitePassword('');
      setRole('user');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to invite member.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddDepartment = async (e: FormEvent) => {
    e.preventDefault();
    setDeptError(null);
    if (deptName.trim().length < 2) {
      setDeptError('Enter a department name (at least 2 characters).');
      return;
    }
    setDeptSubmitting(true);
    try {
      await onCreateDepartment({
        name: deptName.trim(),
        code: deptCode.trim() || undefined,
      });
      setDeptName('');
      setDeptCode('');
    } catch (err) {
      setDeptError(err instanceof ApiError ? err.message : 'Unable to create department.');
    } finally {
      setDeptSubmitting(false);
    }
  };

  const handleDeleteDept = async (id: string) => {
    setDeletingDeptId(id);
    setDeptError(null);
    try {
      await onDeleteDepartment(id);
      setConfirmDeptDeleteId(null);
    } catch (err) {
      setDeptError(err instanceof ApiError ? err.message : 'Unable to delete department.');
    } finally {
      setDeletingDeptId(null);
    }
  };

  const openEditModal = (user: User) => {
    setOpenMenuId(null);
    setEditTarget(user);
    setEditName(user.name);
    setEditEmail(user.email);
    setEditPhone(user.phone || '');
    setEditPassword('');
    setEditDept(user.department);
    setEditRole(user.role);
    setEditStatus(user.status);
    setEditError(null);
  };

  const handleEditSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    setEditError(null);
    if (editPassword.trim() && editPassword.trim().length < 6) {
      setEditError('Reset password must be at least 6 characters (or leave blank).');
      return;
    }
    setEditSubmitting(true);
    try {
      const ok = await onUpdateUser(editTarget.id, {
        name: editName.trim(),
        email: editEmail.trim(),
        phone: editPhone.trim(),
        ...(editPassword.trim() ? { password: editPassword.trim() } : {}),
        department: editDept.trim(),
        role: editRole,
        status: editStatus,
      });
      if (ok) {
        setEditTarget(null);
        setEditPassword('');
      }
    } catch (err) {
      setEditError(err instanceof ApiError ? err.message : 'Unable to update account.');
    } finally {
      setEditSubmitting(false);
    }
  };

  const handleConfirmDeleteUser = async () => {
    if (!deleteTarget) return;
    setDeleteSubmitting(true);
    try {
      const ok = await onDeleteUser(deleteTarget.id);
      if (ok) {
        setDeleteTarget(null);
      }
    } finally {
      setDeleteSubmitting(false);
    }
  };

  const deptOptionNames = Array.from(
    new Set([
      ...departments.map((d) => d.name),
      ...(editTarget?.department ? [editTarget.department] : []),
    ]),
  ).sort((a, b) => a.localeCompare(b));

  return (
    <>
      <div className="af-page-header">
        <div>
          <h1 className="af-page-title">People, departments & access</h1>
          <p className="af-page-subtitle">
            Manage hospital departments, correct or remove staff accounts, and control administrator access.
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

      {isAdmin && (
        <section className="af-card" aria-label="Hospital departments">
          <div className="af-card-header">
            <div>
              <h2 className="af-card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Building2 size={17} color="#ff772c" />
                <span>Hospital departments ({departments.length})</span>
              </h2>
              <p className="af-card-subtitle">
                Enter new clinical/operational departments or delete obsolete ones.
              </p>
            </div>
          </div>

          <div className="af-card-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {deptError && (
              <div className="af-alert af-alert-error" role="alert">
                {deptError}
              </div>
            )}

            <form className="af-dept-form" onSubmit={handleAddDepartment}>
              <div className="af-field" style={{ flex: '1 1 240px' }}>
                <label className="af-label" htmlFor="new-dept-name">
                  Department name
                </label>
                <input
                  id="new-dept-name"
                  type="text"
                  className="af-input"
                  value={deptName}
                  onChange={(e) => {
                    setDeptName(e.target.value);
                    if (deptError) setDeptError(null);
                  }}
                  placeholder="e.g. Surgical Ward B"
                  required
                />
              </div>

              <div className="af-field" style={{ width: 140 }}>
                <label className="af-label" htmlFor="new-dept-code">
                  Code (optional)
                </label>
                <input
                  id="new-dept-code"
                  type="text"
                  className="af-input tabular-nums"
                  value={deptCode}
                  onChange={(e) => {
                    setDeptCode(e.target.value.toUpperCase());
                    if (deptError) setDeptError(null);
                  }}
                  placeholder="SURG-B"
                  maxLength={12}
                />
              </div>

              <button
                type="submit"
                className="af-btn af-btn-teal af-btn-touch"
                disabled={deptSubmitting}
              >
                <Plus size={16} />
                <span>{deptSubmitting ? 'Adding...' : 'Add department'}</span>
              </button>
            </form>

            {departments.length === 0 ? (
              <div className="af-empty">
                No departments registered yet. Add your first hospital department above.
              </div>
            ) : (
              <div className="af-dept-grid">
                {departments.map((dep) => {
                  const memberCount = users.filter(
                    (u) => u.department.toLowerCase() === dep.name.toLowerCase(),
                  ).length;
                  const confirming = confirmDeptDeleteId === dep.id;

                  return (
                    <div key={dep.id} className="af-dept-chip">
                      <div style={{ minWidth: 0 }}>
                        <div className="af-cell-title" style={{ fontSize: '0.86rem' }}>
                          {dep.name}
                          {dep.code && <span className="af-dept-code">{dep.code}</span>}
                        </div>
                        <div className="af-cell-sub tabular-nums">
                          {memberCount} member{memberCount === 1 ? '' : 's'}
                        </div>
                      </div>

                      {confirming ? (
                        <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                          <button
                            type="button"
                            className="af-btn af-btn-secondary af-btn-sm"
                            disabled={deletingDeptId === dep.id}
                            onClick={() => setConfirmDeptDeleteId(null)}
                          >
                            No
                          </button>
                          <button
                            type="button"
                            className="af-btn af-btn-danger af-btn-sm"
                            disabled={deletingDeptId === dep.id}
                            onClick={() => handleDeleteDept(dep.id)}
                          >
                            {deletingDeptId === dep.id ? '...' : 'Delete'}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="af-icon-btn"
                          style={{ width: 34, height: 34 }}
                          aria-label={`Delete department ${dep.name}`}
                          onClick={() => setConfirmDeptDeleteId(dep.id)}
                        >
                          <Trash2 size={15} color="#fca5a5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}

      <section className="af-card" style={{ overflow: 'visible' }}>
        <div className="af-toolbar">
          <div className="af-search-wrap">
            <Search size={16} className="af-search-icon" />
            <input
              type="search"
              className="af-input af-input-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, phone, department..."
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
                {isAdmin && <th style={{ textAlign: 'right' }}>Actions</th>}
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 5 : 4}>
                    <div className="af-empty">No staff accounts match your filter.</div>
                  </td>
                </tr>
              ) : (
                filtered.map((user) => (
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
                                onClick={() => openEditModal(user)}
                              >
                                <Pencil size={14} />
                                <span>Correct / edit account</span>
                              </button>

                              {user.id !== currentUser.id && (
                                <>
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
                                    {user.role === 'admin'
                                      ? 'Change to standard user'
                                      : 'Promote to admin'}
                                  </button>
                                  <button
                                    type="button"
                                    className="af-menu-item"
                                    onClick={async () => {
                                      setOpenMenuId(null);
                                      await onUpdateUser(user.id, {
                                        status: user.status === 'Active' ? 'Inactive' : 'Active',
                                      });
                                    }}
                                  >
                                    {user.status === 'Active'
                                      ? 'Deactivate member'
                                      : 'Activate member'}
                                  </button>
                                  <button
                                    type="button"
                                    className="af-menu-item danger"
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      setDeleteTarget(user);
                                    }}
                                  >
                                    <Trash2 size={14} />
                                    <span>Delete account</span>
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))
              )}
            </tbody>
          </table>
        </div>

        <div className="af-mobile-card-list">
          {filtered.length === 0 ? (
            <div className="af-empty">No staff accounts match your filter.</div>
          ) : (
            filtered.map((user) => (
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

              {isAdmin && (
                <div className="af-mobile-record-actions">
                  <button
                    type="button"
                    className="af-btn af-btn-secondary af-btn-touch"
                    onClick={() => openEditModal(user)}
                  >
                    <Pencil size={14} />
                    <span>Edit account</span>
                  </button>

                  {user.id !== currentUser.id && (
                    <>
                      <button
                        type="button"
                        className="af-btn af-btn-secondary af-btn-touch"
                        onClick={async () => {
                          await onUpdateUser(user.id, {
                            status: user.status === 'Active' ? 'Inactive' : 'Active',
                          });
                        }}
                      >
                        {user.status === 'Active' ? 'Deactivate' : 'Activate'}
                      </button>
                      <button
                        type="button"
                        className="af-btn af-btn-danger af-btn-touch"
                        onClick={() => setDeleteTarget(user)}
                      >
                        <Trash2 size={14} />
                        <span>Delete</span>
                      </button>
                    </>
                  )}
                </div>
              )}
            </article>
          ))
          )}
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
                    placeholder="Enter full name"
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
                    placeholder="staff@lubagahospital.org"
                    required
                  />
                </div>

                <div className="af-field-row">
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
                      placeholder="+256 7XX XXX XXX"
                    />
                  </div>

                  <div className="af-field">
                    <label className="af-label" htmlFor="inv-password">
                      Initial password
                    </label>
                    <input
                      id="inv-password"
                      type="password"
                      className="af-input"
                      value={invitePassword}
                      onChange={(e) => setInvitePassword(e.target.value)}
                      placeholder="Min. 6 characters"
                      minLength={6}
                    />
                  </div>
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
                    {departments.length > 0 ? (
                      <select
                        id="inv-dept"
                        className="af-select"
                        value={department}
                        onChange={(e) => setDepartment(e.target.value)}
                        required
                      >
                        {departments.map((dep) => (
                          <option key={dep.id} value={dep.name}>
                            {dep.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        id="inv-dept"
                        type="text"
                        className="af-input"
                        value={department}
                        onChange={(e) => setDepartment(e.target.value)}
                        placeholder="e.g. Diagnostics & Imaging"
                        required
                      />
                    )}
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

      {editTarget && (
        <div
          className="af-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-user-title"
          onClick={() => {
            if (!editSubmitting) setEditTarget(null);
          }}
        >
          <div className="af-modal" onClick={(e) => e.stopPropagation()}>
            <div className="af-modal-header">
              <div>
                <h2 id="edit-user-title" className="af-card-title">
                  Correct account details
                </h2>
                <p className="af-card-subtitle">Update name, contact details, department, or status</p>
              </div>
              <button
                type="button"
                className="af-icon-btn"
                onClick={() => setEditTarget(null)}
                aria-label="Close edit account modal"
              >
                <X size={17} />
              </button>
            </div>

            <form onSubmit={handleEditSubmit}>
              <div className="af-modal-body">
                {editError && (
                  <div className="af-alert af-alert-error" role="alert">
                    {editError}
                  </div>
                )}

                <div className="af-field">
                  <label className="af-label" htmlFor="edit-user-name">
                    Full name
                  </label>
                  <input
                    id="edit-user-name"
                    type="text"
                    className="af-input"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    required
                  />
                </div>

                <div className="af-field">
                  <label className="af-label" htmlFor="edit-user-email">
                    Work email
                  </label>
                  <input
                    id="edit-user-email"
                    type="email"
                    className="af-input"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    required
                  />
                </div>

                <div className="af-field-row">
                  <div className="af-field">
                    <label className="af-label" htmlFor="edit-user-phone">
                      Phone number
                    </label>
                    <input
                      id="edit-user-phone"
                      type="tel"
                      className="af-input"
                      value={editPhone}
                      onChange={(e) => setEditPhone(e.target.value)}
                      placeholder="+256 772 000 000"
                    />
                  </div>

                  <div className="af-field">
                    <label className="af-label" htmlFor="edit-user-dept">
                      Department
                    </label>
                    {deptOptionNames.length > 0 ? (
                      <select
                        id="edit-user-dept"
                        className="af-select"
                        value={editDept}
                        onChange={(e) => setEditDept(e.target.value)}
                        required
                      >
                        {deptOptionNames.map((dName) => (
                          <option key={dName} value={dName}>
                            {dName}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        id="edit-user-dept"
                        type="text"
                        className="af-input"
                        value={editDept}
                        onChange={(e) => setEditDept(e.target.value)}
                        required
                      />
                    )}
                  </div>
                </div>

                <div className="af-field-row">
                  <div className="af-field">
                    <label className="af-label" htmlFor="edit-user-role">
                      Role
                    </label>
                    <select
                      id="edit-user-role"
                      className="af-select"
                      value={editRole}
                      disabled={editTarget.id === currentUser.id}
                      onChange={(e) => setEditRole(e.target.value as UserRole)}
                    >
                      <option value="user">User (Requester)</option>
                      <option value="admin">Admin (Approver)</option>
                    </select>
                  </div>

                  <div className="af-field">
                    <label className="af-label" htmlFor="edit-user-status">
                      Status
                    </label>
                    <select
                      id="edit-user-status"
                      className="af-select"
                      value={editStatus}
                      disabled={editTarget.id === currentUser.id}
                      onChange={(e) => setEditStatus(e.target.value as UserStatus)}
                    >
                      <option value="Active">Active</option>
                      <option value="Pending">Pending</option>
                      <option value="Inactive">Inactive</option>
                    </select>
                  </div>
                </div>

                <div className="af-field">
                  <label className="af-label" htmlFor="edit-user-password">
                    Reset password (optional)
                  </label>
                  <input
                    id="edit-user-password"
                    type="password"
                    className="af-input"
                    value={editPassword}
                    onChange={(e) => setEditPassword(e.target.value)}
                    placeholder="Leave blank to keep current password"
                    minLength={6}
                  />
                </div>
              </div>

              <div className="af-modal-footer">
                <button
                  type="button"
                  className="af-btn af-btn-secondary"
                  onClick={() => setEditTarget(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="af-btn af-btn-teal" disabled={editSubmitting}>
                  <Pencil size={15} />
                  <span>{editSubmitting ? 'Saving...' : 'Save corrections'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div
          className="af-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-user-title"
          onClick={() => {
            if (!deleteSubmitting) setDeleteTarget(null);
          }}
        >
          <div className="af-modal" onClick={(e) => e.stopPropagation()}>
            <div className="af-modal-header">
              <div>
                <h2 id="delete-user-title" className="af-card-title">
                  Delete user account
                </h2>
                <p className="af-card-subtitle">Remove obsolete or duplicate staff profile</p>
              </div>
              <button
                type="button"
                className="af-icon-btn"
                onClick={() => setDeleteTarget(null)}
                aria-label="Close delete account modal"
              >
                <X size={17} />
              </button>
            </div>

            <div className="af-modal-body">
              <div className="af-attention-card">
                <div>
                  <div className="af-cell-title">{deleteTarget.name}</div>
                  <div className="af-cell-sub">
                    {deleteTarget.email} · {deleteTarget.department}
                  </div>
                </div>
                <span className={`af-badge ${userBadgeClass(deleteTarget.status)}`}>
                  {deleteTarget.status}
                </span>
              </div>

              <div className="af-alert af-alert-warn">
                This removes the user account and clears its active sessions. Accounts holding
                approved or issued equipment cannot be deleted until items are returned.
              </div>
            </div>

            <div className="af-modal-footer">
              <button
                type="button"
                className="af-btn af-btn-secondary"
                disabled={deleteSubmitting}
                onClick={() => setDeleteTarget(null)}
              >
                Keep account
              </button>
              <button
                type="button"
                className="af-btn af-btn-danger"
                disabled={deleteSubmitting}
                onClick={handleConfirmDeleteUser}
              >
                <Trash2 size={15} />
                <span>{deleteSubmitting ? 'Deleting...' : 'Delete account'}</span>
              </button>
            </div>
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

  const handleExportAuditCsv = () => {
    const todayIso = getLocalIsoDate();
    const headers = [
      'Event ID',
      'Timestamp',
      'Action',
      'Actor Name',
      'Actor Email',
      'Target Type',
      'Target ID',
      'Details',
    ];
    const rows = filtered.map((ev) => [
      ev.id,
      ev.createdAt,
      ev.action,
      ev.actorName,
      ev.actorEmail,
      ev.targetType,
      ev.targetId,
      ev.details,
    ]);
    downloadCsvFile(`lubaga-hospital-audit-log-${todayIso}.csv`, [headers, ...rows]);
  };

  return (
    <>
      <div className="af-page-header">
        <div>
          <h1 className="af-page-title">Audit log</h1>
          <p className="af-page-subtitle">
            Immutable operational timeline of logins, accounts, departments, inventory, and bookings.
          </p>
        </div>

        <button
          type="button"
          className="af-btn af-btn-secondary"
          onClick={handleExportAuditCsv}
          disabled={filtered.length === 0}
        >
          <Download size={16} />
          <span>Export CSV</span>
        </button>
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
              <option value="user.deleted">user.deleted</option>
              <option value="department.created">department.created</option>
              <option value="department.deleted">department.deleted</option>
              <option value="asset.created">asset.created</option>
              <option value="asset.updated">asset.updated</option>
              <option value="asset.deleted">asset.deleted</option>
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
