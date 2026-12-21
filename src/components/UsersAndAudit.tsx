import { useEffect, useState, type FormEvent } from 'react';
import {
  Building2,
  Check,
  CheckCircle2,
  Download,
  Mail,
  MoreVertical,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { api, ApiError } from '../services/mockApi';
import type {
  ApprovalStatus,
  AuditEvent,
  CreateDepartmentPayload,
  Department,
  EmailStatusResponse,
  InviteUserPayload,
  InviteUserResponse,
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
  onInviteUser: (payload: InviteUserPayload) => Promise<InviteUserResponse>;
  onResendVerification: (id: string) => Promise<InviteUserResponse>;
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
  onResendVerification,
  onUpdateUser,
  onDeleteUser,
  onCreateDepartment,
  onDeleteDepartment,
}: UsersPageProps) {
  const [search, setSearch] = useState('');
  const [showInvite, setShowInvite] = useState(false);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [verificationNotice, setVerificationNotice] = useState<InviteUserResponse | null>(null);
  const [busyActionUserId, setBusyActionUserId] = useState<string | null>(null);

  // Admin email delivery status & test state
  const [emailStatus, setEmailStatus] = useState<EmailStatusResponse | null>(null);
  const [testEmailTo, setTestEmailTo] = useState(currentUser.email);
  const [testEmailBusy, setTestEmailBusy] = useState(false);
  const [testEmailMsg, setTestEmailMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(
    null,
  );

  const serviceElements = Array.from(new Set(departments.map((d) => d.serviceElement)));

  // Invite form state
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [invitePassword, setInvitePassword] = useState('');
  const [inviteServiceElement, setInviteServiceElement] = useState(
    departments[0]?.serviceElement || '',
  );
  const [department, setDepartment] = useState(departments[0]?.name || '');
  const [role, setRole] = useState<UserRole>('user');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Department management state
  const [deptServiceElementFilter, setDeptServiceElementFilter] = useState('all');
  const [deptServiceElement, setDeptServiceElement] = useState(
    departments[0]?.serviceElement || '',
  );
  const [customServiceElement, setCustomServiceElement] = useState('');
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
  const [editServiceElement, setEditServiceElement] = useState('');
  const [editDept, setEditDept] = useState('');
  const [editRole, setEditRole] = useState<UserRole>('user');
  const [editStatus, setEditStatus] = useState<UserStatus>('Active');
  const [editApprovalStatus, setEditApprovalStatus] = useState<ApprovalStatus>('Approved');
  const [editError, setEditError] = useState<string | null>(null);
  const [editSubmitting, setEditSubmitting] = useState(false);

  // Delete account modal state
  const [deleteTarget, setDeleteTarget] = useState<User | null>(null);
  const [deleteSubmitting, setDeleteSubmitting] = useState(false);

  useEffect(() => {
    if (departments.length === 0) return;
    if (!inviteServiceElement || !serviceElements.includes(inviteServiceElement)) {
      const firstSe = departments[0].serviceElement;
      setInviteServiceElement(firstSe);
      setDepartment(departments.find((d) => d.serviceElement === firstSe)?.name || '');
    } else {
      const matching = departments.filter((d) => d.serviceElement === inviteServiceElement);
      if (matching.length > 0 && !matching.some((d) => d.name === department)) {
        setDepartment(matching[0].name);
      }
    }
    if (!deptServiceElement) {
      setDeptServiceElement(departments[0].serviceElement);
    }
  }, [departments, inviteServiceElement, department, deptServiceElement, serviceElements]);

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
  const pendingQueue = users.filter(
    (u) => u.status === 'Pending' || u.approvalStatus === 'Pending' || u.emailVerified === false,
  );

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    api.adminEmail
      .getStatus()
      .then((status) => {
        if (active) setEmailStatus(status);
      })
      .catch(() => {
        // Keep status hidden if unavailable
      });
    return () => {
      active = false;
    };
  }, [isAdmin]);

  const handleSendTestEmail = async (e: FormEvent) => {
    e.preventDefault();
    setTestEmailMsg(null);
    setTestEmailBusy(true);
    try {
      const res = await api.adminEmail.sendTest(testEmailTo.trim() || currentUser.email);
      setTestEmailMsg({ kind: 'ok', text: res.message });
    } catch (err) {
      setTestEmailMsg({
        kind: 'error',
        text: err instanceof ApiError ? err.message : 'Failed to send test email.',
      });
    } finally {
      setTestEmailBusy(false);
    }
  };

  const filtered = users.filter((u) => {
    const q = search.trim().toLowerCase();
    return (
      !q ||
      u.name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (u.phone || '').toLowerCase().includes(q) ||
      (u.serviceElement || '').toLowerCase().includes(q) ||
      u.department.toLowerCase().includes(q)
    );
  });

  const filteredDepartments =
    deptServiceElementFilter === 'all'
      ? departments
      : departments.filter((d) => d.serviceElement === deptServiceElementFilter);

  const inviteDepartments = inviteServiceElement
    ? departments.filter((d) => d.serviceElement === inviteServiceElement)
    : departments;

  const editServiceElementOptions = Array.from(
    new Set([
      ...serviceElements,
      ...(editTarget?.serviceElement ? [editTarget.serviceElement] : []),
    ]),
  );

  const editDepartmentsForElement = editServiceElement
    ? departments.filter((d) => d.serviceElement === editServiceElement)
    : departments;
  const editDeptOptionNames = Array.from(
    new Set([
      ...editDepartmentsForElement.map((d) => d.name),
      ...(editTarget?.department && editTarget.serviceElement === editServiceElement
        ? [editTarget.department]
        : []),
    ]),
  );

  const handleInvite = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (invitePassword.trim() && invitePassword.trim().length < 6) {
      setError('Initial password must be at least 6 characters (or leave blank).');
      return;
    }
    setSubmitting(true);
    try {
      const res = await onInviteUser({
        name,
        email,
        phone: phone.trim() || undefined,
        password: invitePassword.trim() || undefined,
        role,
        serviceElement: inviteServiceElement,
        department,
      });
      setVerificationNotice(res);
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

  const handleResendCode = async (userId: string) => {
    setOpenMenuId(null);
    setBusyActionUserId(userId);
    try {
      const res = await onResendVerification(userId);
      setVerificationNotice(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to resend verification email.');
    } finally {
      setBusyActionUserId(null);
    }
  };

  const handleApproveUser = async (userId: string) => {
    setOpenMenuId(null);
    setBusyActionUserId(userId);
    try {
      await onUpdateUser(userId, { approvalStatus: 'Approved' });
    } finally {
      setBusyActionUserId(null);
    }
  };

  const handleRejectUser = async (userId: string) => {
    setOpenMenuId(null);
    setBusyActionUserId(userId);
    try {
      await onUpdateUser(userId, { approvalStatus: 'Rejected' });
    } finally {
      setBusyActionUserId(null);
    }
  };

  const handleAddDepartment = async (e: FormEvent) => {
    e.preventDefault();
    setDeptError(null);
    const resolvedServiceElement =
      deptServiceElement === '__custom__' ? customServiceElement.trim() : deptServiceElement.trim();
    if (resolvedServiceElement.length < 2) {
      setDeptError('Select or enter a Service Element (at least 2 characters).');
      return;
    }
    if (deptName.trim().length < 2) {
      setDeptError('Enter a department name (at least 2 characters).');
      return;
    }
    setDeptSubmitting(true);
    try {
      await onCreateDepartment({
        serviceElement: resolvedServiceElement,
        name: deptName.trim(),
        code: deptCode.trim() || undefined,
      });
      setDeptName('');
      setDeptCode('');
      setCustomServiceElement('');
      if (deptServiceElement === '__custom__') {
        setDeptServiceElement(resolvedServiceElement);
      }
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
    const matchedDept = departments.find(
      (d) => d.name.toLowerCase() === user.department.toLowerCase(),
    );
    setEditServiceElement(user.serviceElement || matchedDept?.serviceElement || serviceElements[0] || '');
    setEditDept(user.department);
    setEditRole(user.role);
    setEditStatus(user.status);
    setEditApprovalStatus(
      user.approvalStatus ||
        (user.status === 'Active' ? 'Approved' : user.status === 'Inactive' ? 'Rejected' : 'Pending'),
    );
    setEditError(null);
  };

  const handleEditServiceElementChange = (nextSe: string) => {
    setEditServiceElement(nextSe);
    const matching = departments.filter((d) => d.serviceElement === nextSe);
    if (matching.length > 0 && !matching.some((d) => d.name === editDept)) {
      setEditDept(matching[0].name);
    }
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
        serviceElement: editServiceElement.trim(),
        department: editDept.trim(),
        role: editRole,
        status: editStatus,
        approvalStatus: editApprovalStatus,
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

  return (
    <>
      <div className="af-page-header">
        <div>
          <h1 className="af-page-title">People, departments & access</h1>
          <p className="af-page-subtitle">
            Approve staff registrations, invite verified users, manage hospital Service Elements & Departments, and correct accounts.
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

      {verificationNotice && (
        <div className="af-alert af-alert-info" role="status" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
            <Mail size={17} style={{ flexShrink: 0, marginTop: 2 }} />
            <div style={{ fontWeight: 600 }}>{verificationNotice.message}</div>
          </div>
          <button
            type="button"
            className="af-icon-btn"
            style={{ width: 30, height: 30 }}
            aria-label="Dismiss verification notice"
            onClick={() => setVerificationNotice(null)}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {isAdmin && emailStatus && (
        <section className="af-card" aria-label="Outbound email delivery settings">
          <div className="af-card-header" style={{ flexWrap: 'wrap', gap: 12 }}>
            <div>
              <h2 className="af-card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Mail size={17} color="#ff772c" />
                <span>Outbound email delivery</span>
                <span
                  className={`af-badge ${
                    emailStatus.configured && !emailStatus.domainMismatch
                      ? 'af-badge-available'
                      : 'af-badge-reserved'
                  }`}
                >
                  {!emailStatus.configured
                    ? 'Mailbox credentials needed'
                    : emailStatus.domainMismatch
                      ? 'SMTP host/user mismatch'
                      : `Active (${emailStatus.channel.toUpperCase()})`}
                </span>
              </h2>
              <p className="af-card-subtitle">
                Default host: <strong>{emailStatus.smtpHost}:{emailStatus.smtpPort}</strong> (
                {emailStatus.smtpSecure ? 'SSL/TLS' : 'STARTTLS'}) · Sender:{' '}
                <strong>{emailStatus.fromAddress}</strong>
              </p>
            </div>
          </div>

          <div className="af-card-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {!emailStatus.configured && (
              <div className="af-alert af-alert-info" role="status">
                <span>
                  The public Lubaga Hospital mail server (<strong>{emailStatus.smtpHost}:{emailStatus.smtpPort}</strong>) is pre-configured. Add your private mailbox credentials (<strong>SMTP_USER</strong> and <strong>SMTP_PASS</strong>, or <strong>RESEND_API_KEY</strong>) in Secrets / <code>.env</code> and restart to send live verification emails.
                </span>
              </div>
            )}

            {emailStatus.configured && emailStatus.domainMismatch && (
              <div className="af-alert af-alert-error" role="alert">
                <span>
                  Your configured <strong>SMTP_USER</strong> does not belong to <strong>lubagahospital.org</strong>, while the default server is <strong>{emailStatus.smtpHost}:{emailStatus.smtpPort}</strong>. Update <strong>SMTP_USER</strong> &amp; <strong>SMTP_PASS</strong> to a valid <strong>@lubagahospital.org</strong> mailbox, or set <strong>SMTP_HOST</strong> to match your email provider.
                </span>
              </div>
            )}

            {testEmailMsg && (
              <div
                className={`af-alert ${
                  testEmailMsg.kind === 'ok' ? 'af-alert-info' : 'af-alert-error'
                }`}
                role={testEmailMsg.kind === 'error' ? 'alert' : 'status'}
              >
                {testEmailMsg.text}
              </div>
            )}

            <form
              onSubmit={handleSendTestEmail}
              style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}
            >
              <div className="af-field" style={{ flex: '1 1 260px', marginBottom: 0 }}>
                <label className="af-label" htmlFor="test-email-to">
                  Send test email to
                </label>
                <input
                  id="test-email-to"
                  type="email"
                  className="af-input"
                  value={testEmailTo}
                  onChange={(e) => setTestEmailTo(e.target.value)}
                  placeholder="ict@support.org"
                  required
                />
              </div>

              <button
                type="submit"
                className="af-btn af-btn-teal af-btn-touch"
                disabled={testEmailBusy}
              >
                <Mail size={15} />
                <span>{testEmailBusy ? 'Sending test...' : 'Send test email'}</span>
              </button>
            </form>
          </div>
        </section>
      )}

      {isAdmin && pendingQueue.length > 0 && (
        <section className="af-card" aria-label="Pending registrations and email verifications">
          <div className="af-card-header">
            <div>
              <h2 className="af-card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <ShieldAlert size={17} color="#ff772c" />
                <span>Pending approvals & email verifications ({pendingQueue.length})</span>
              </h2>
              <p className="af-card-subtitle">
                Invited staff must verify their email first; self-registered accounts require email verification plus administrator approval.
              </p>
            </div>
          </div>

          <div className="af-list-stack">
            {pendingQueue.map((pendingUser) => {
              const verified = pendingUser.emailVerified !== false;
              const isBusy = busyActionUserId === pendingUser.id;
              return (
                <div key={pendingUser.id} className="af-list-row" style={{ flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                    <div className="af-avatar">{pendingUser.avatarInitials}</div>
                    <div style={{ minWidth: 0 }}>
                      <div className="af-cell-title">
                        {pendingUser.name}{' '}
                        <span
                          className={`af-badge ${
                            verified ? 'af-badge-reserved' : 'af-badge-pending'
                          }`}
                          style={{ marginLeft: 6 }}
                        >
                          {verified ? 'Email verified · Needs approval' : 'Awaiting email verification'}
                        </span>
                      </div>
                      <div className="af-cell-sub">
                        {pendingUser.email}
                        {pendingUser.phone ? ` · ${pendingUser.phone}` : ''} ·{' '}
                        {pendingUser.serviceElement
                          ? `${pendingUser.serviceElement} → ${pendingUser.department}`
                          : pendingUser.department}{' '}
                        · {pendingUser.registrationSource === 'invited' ? 'Invited' : 'Self-registered'}
                      </div>
                    </div>
                  </div>

                  <div className="af-actions-row">
                    {!verified ? (
                      <button
                        type="button"
                        className="af-btn af-btn-secondary af-btn-sm"
                        disabled={isBusy}
                        onClick={() => handleResendCode(pendingUser.id)}
                      >
                        <RefreshCw size={13} />
                        <span>{isBusy ? 'Sending...' : 'Resend verification'}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="af-btn af-btn-teal af-btn-sm"
                        disabled={isBusy}
                        onClick={() => handleApproveUser(pendingUser.id)}
                      >
                        <Check size={14} />
                        <span>{isBusy ? 'Saving...' : 'Approve account'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      className="af-btn af-btn-danger af-btn-sm"
                      disabled={isBusy}
                      onClick={() => handleRejectUser(pendingUser.id)}
                    >
                      <X size={14} />
                      <span>Reject</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {isAdmin && (
        <section className="af-card" aria-label="Hospital service elements and departments">
          <div className="af-card-header" style={{ flexWrap: 'wrap', gap: 12 }}>
            <div>
              <h2 className="af-card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Building2 size={17} color="#ff772c" />
                <span>
                  Service Elements ({serviceElements.length}) & Departments ({departments.length})
                </span>
              </h2>
              <p className="af-card-subtitle">
                Pre-loaded hospital Service Elements and Departments available during account creation and booking.
              </p>
            </div>

            <select
              className="af-select af-select-auto"
              value={deptServiceElementFilter}
              onChange={(e) => setDeptServiceElementFilter(e.target.value)}
              aria-label="Filter departments by service element"
            >
              <option value="all">All Service Elements ({serviceElements.length})</option>
              {serviceElements.map((se) => (
                <option key={se} value={se}>
                  {se} ({departments.filter((d) => d.serviceElement === se).length})
                </option>
              ))}
            </select>
          </div>

          <div className="af-card-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {deptError && (
              <div className="af-alert af-alert-error" role="alert">
                {deptError}
              </div>
            )}

            <form className="af-dept-form" onSubmit={handleAddDepartment}>
              <div className="af-field" style={{ flex: '1 1 220px' }}>
                <label className="af-label" htmlFor="new-dept-se">
                  Service element
                </label>
                <select
                  id="new-dept-se"
                  className="af-select"
                  value={deptServiceElement}
                  onChange={(e) => {
                    setDeptServiceElement(e.target.value);
                    if (deptError) setDeptError(null);
                  }}
                  required
                >
                  {serviceElements.map((se) => (
                    <option key={se} value={se}>
                      {se}
                    </option>
                  ))}
                  <option value="__custom__">+ New Service Element...</option>
                </select>
              </div>

              {deptServiceElement === '__custom__' && (
                <div className="af-field" style={{ flex: '1 1 200px' }}>
                  <label className="af-label" htmlFor="new-dept-se-custom">
                    New service element name
                  </label>
                  <input
                    id="new-dept-se-custom"
                    type="text"
                    className="af-input"
                    value={customServiceElement}
                    onChange={(e) => setCustomServiceElement(e.target.value)}
                    placeholder="e.g. Oncology Services"
                    required
                  />
                </div>
              )}

              <div className="af-field" style={{ flex: '1 1 220px' }}>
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

              <div className="af-field" style={{ width: 130 }}>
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

            {filteredDepartments.length === 0 ? (
              <div className="af-empty">
                No departments registered for this filter. Add a department above.
              </div>
            ) : (
              <div className="af-dept-grid">
                {filteredDepartments.map((dep) => {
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
                          {dep.serviceElement} · {memberCount} member{memberCount === 1 ? '' : 's'}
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
              placeholder="Search name, email, phone, service element, department..."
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
                <th>Service Element & Department</th>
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
                filtered.map((user) => {
                  const verified = user.emailVerified !== false;
                  return (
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
                      <td>
                        <div className="af-cell-title" style={{ fontSize: '0.86rem' }}>
                          {user.department}
                        </div>
                        {user.serviceElement && (
                          <div className="af-cell-sub">{user.serviceElement}</div>
                        )}
                      </td>
                      <td style={{ textTransform: 'capitalize', fontWeight: 600 }}>{user.role}</td>
                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-start' }}>
                          <span className={`af-badge ${userBadgeClass(user.status)}`}>
                            {user.status}
                          </span>
                          {!verified && (
                            <span className="af-cell-sub" style={{ marginTop: 0 }}>
                              Email unverified
                            </span>
                          )}
                          {verified && user.approvalStatus === 'Pending' && (
                            <span className="af-cell-sub" style={{ marginTop: 0 }}>
                              Awaiting approval
                            </span>
                          )}
                          {user.approvalStatus === 'Rejected' && (
                            <span className="af-cell-sub" style={{ marginTop: 0 }}>
                              Rejected
                            </span>
                          )}
                        </div>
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
                                  {user.id !== currentUser.id && verified && user.approvalStatus === 'Pending' && (
                                    <button
                                      type="button"
                                      className="af-menu-item"
                                      onClick={() => handleApproveUser(user.id)}
                                    >
                                      <CheckCircle2 size={14} />
                                      <span>Approve registration</span>
                                    </button>
                                  )}

                                  {!verified && user.status !== 'Inactive' && (
                                    <button
                                      type="button"
                                      className="af-menu-item"
                                      onClick={() => handleResendCode(user.id)}
                                    >
                                      <Mail size={14} />
                                      <span>Resend verification email</span>
                                    </button>
                                  )}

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
                                      {verified && (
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
                                      )}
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
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="af-mobile-card-list">
          {filtered.length === 0 ? (
            <div className="af-empty">No staff accounts match your filter.</div>
          ) : (
            filtered.map((user) => {
              const verified = user.emailVerified !== false;
              return (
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
                    <span>
                      {user.serviceElement
                        ? `${user.serviceElement} · ${user.department}`
                        : user.department}
                    </span>
                    <span style={{ textTransform: 'capitalize', fontWeight: 600 }}>{user.role}</span>
                  </div>

                  {isAdmin && (
                    <div className="af-mobile-record-actions">
                      {!verified && user.status !== 'Inactive' && (
                        <button
                          type="button"
                          className="af-btn af-btn-secondary af-btn-touch"
                          onClick={() => handleResendCode(user.id)}
                        >
                          <Mail size={14} />
                          <span>Resend email</span>
                        </button>
                      )}
                      {user.id !== currentUser.id && verified && user.approvalStatus === 'Pending' && (
                        <button
                          type="button"
                          className="af-btn af-btn-teal af-btn-touch"
                          onClick={() => handleApproveUser(user.id)}
                        >
                          <Check size={14} />
                          <span>Approve</span>
                        </button>
                      )}
                      <button
                        type="button"
                        className="af-btn af-btn-secondary af-btn-touch"
                        onClick={() => openEditModal(user)}
                      >
                        <Pencil size={14} />
                        <span>Edit</span>
                      </button>

                      {user.id !== currentUser.id && (
                        <button
                          type="button"
                          className="af-btn af-btn-danger af-btn-touch"
                          onClick={() => setDeleteTarget(user)}
                        >
                          <Trash2 size={14} />
                          <span>Delete</span>
                        </button>
                      )}
                    </div>
                  )}
                </article>
              );
            })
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
                <p className="af-card-subtitle">
                  A verification email will be sent before the invited account can sign in
                </p>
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
                      placeholder="Min. 6 characters (optional)"
                      minLength={6}
                    />
                  </div>
                </div>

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

                <div className="af-field-row">
                  <div className="af-field">
                    <label className="af-label" htmlFor="inv-service-element">
                      Service element
                    </label>
                    <select
                      id="inv-service-element"
                      className="af-select"
                      value={inviteServiceElement}
                      onChange={(e) => {
                        const nextSe = e.target.value;
                        setInviteServiceElement(nextSe);
                        const matching = departments.filter((d) => d.serviceElement === nextSe);
                        setDepartment(matching[0]?.name || '');
                      }}
                      required
                    >
                      {serviceElements.map((se) => (
                        <option key={se} value={se}>
                          {se}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="af-field">
                    <label className="af-label" htmlFor="inv-dept">
                      Department
                    </label>
                    <select
                      id="inv-dept"
                      className="af-select"
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      required
                    >
                      {inviteDepartments.map((dep) => (
                        <option key={dep.id} value={dep.name}>
                          {dep.name}
                        </option>
                      ))}
                    </select>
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
                  <span>{submitting ? 'Sending email...' : 'Send invite & verify email'}</span>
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
                <p className="af-card-subtitle">
                  Update name, contact details, service element, department, or approval status
                </p>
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

                <div className="af-field-row">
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
                </div>

                <div className="af-field-row">
                  <div className="af-field">
                    <label className="af-label" htmlFor="edit-user-se">
                      Service element
                    </label>
                    <select
                      id="edit-user-se"
                      className="af-select"
                      value={editServiceElement}
                      onChange={(e) => handleEditServiceElementChange(e.target.value)}
                      required
                    >
                      {editServiceElementOptions.map((se) => (
                        <option key={se} value={se}>
                          {se}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="af-field">
                    <label className="af-label" htmlFor="edit-user-dept">
                      Department
                    </label>
                    <select
                      id="edit-user-dept"
                      className="af-select"
                      value={editDept}
                      onChange={(e) => setEditDept(e.target.value)}
                      required
                    >
                      {editDeptOptionNames.map((dName) => (
                        <option key={dName} value={dName}>
                          {dName}
                        </option>
                      ))}
                    </select>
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
                    <label className="af-label" htmlFor="edit-user-approval">
                      Registration approval
                    </label>
                    <select
                      id="edit-user-approval"
                      className="af-select"
                      value={editApprovalStatus}
                      disabled={editTarget.id === currentUser.id}
                      onChange={(e) => {
                        const next = e.target.value as ApprovalStatus;
                        setEditApprovalStatus(next);
                        if (next === 'Approved') setEditStatus('Active');
                        if (next === 'Rejected') setEditStatus('Inactive');
                        if (next === 'Pending') setEditStatus('Pending');
                      }}
                    >
                      <option value="Approved">Approved</option>
                      <option value="Pending">Pending approval</option>
                      <option value="Rejected">Rejected</option>
                    </select>
                  </div>
                </div>

                <div className="af-field-row">
                  <div className="af-field">
                    <label className="af-label" htmlFor="edit-user-status">
                      Account status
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
                      placeholder="Leave blank to keep current"
                      minLength={6}
                    />
                  </div>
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
              <option value="user.verification_resent">user.verification_resent</option>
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
