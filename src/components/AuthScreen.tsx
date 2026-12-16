import { useEffect, useState, type FormEvent } from 'react';
import {
  Building2,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Info,
  Layers,
  Lock,
  Mail,
  Moon,
  Phone,
  RefreshCw,
  ShieldCheck,
  Sun,
  Type,
  User as UserIcon,
} from 'lucide-react';
import { api, ApiError } from '../services/mockApi';
import { useAppearance } from '../services/preferences';
import type { AuthSession, BootstrapStatus, Department, PortalType } from '../types';
import { OrgLogo } from './AssetIcons';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthScreenProps {
  onAuthenticated: (session: AuthSession) => void;
}

type AuthTab = 'login' | 'register' | 'otp';

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const { theme, setTheme, fontId, setFontId, fontFeed } = useAppearance();
  const [portal, setPortal] = useState<PortalType>('user');
  const [tab, setTab] = useState<AuthTab>('login');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [name, setName] = useState('');
  const [serviceElement, setServiceElement] = useState('');
  const [department, setDepartment] = useState('');
  const [departments, setDepartments] = useState<Department[]>([]);
  const [bootstrapStatus, setBootstrapStatus] = useState<BootstrapStatus | null>(null);
  const [otpEmail, setOtpEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpPassword, setOtpPassword] = useState('');
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      api.auth.getBootstrapStatus().catch(() => ({ hasAdmin: false, hasUsers: false })),
      api.departments.list().catch(() => [] as Department[]),
    ]).then(([status, list]) => {
      if (!active) return;
      const safeStatus: BootstrapStatus =
        status && typeof status.hasAdmin === 'boolean'
          ? { hasAdmin: status.hasAdmin, hasUsers: Boolean(status.hasUsers) }
          : { hasAdmin: false, hasUsers: false };
      const safeList = Array.isArray(list) ? list : [];
      setBootstrapStatus(safeStatus);
      setDepartments(safeList);
      if (safeList.length > 0) {
        const firstElement = safeList[0].serviceElement;
        setServiceElement((prev) => prev || firstElement);
        setDepartment((prev) => prev || safeList[0].name);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const serviceElements = Array.from(new Set(departments.map((d) => d.serviceElement)));
  const departmentsForElement = serviceElement
    ? departments.filter((d) => d.serviceElement === serviceElement)
    : departments;

  const handleServiceElementChange = (nextElement: string) => {
    setServiceElement(nextElement);
    const matches = departments.filter((d) => d.serviceElement === nextElement);
    setDepartment(matches[0]?.name || '');
  };

  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const trimmedPhone = phone.trim();
  const phoneDigits = trimmedPhone.replace(/\D/g, '');
  const phoneValid =
    /^[\d+\s()-]{7,24}$/.test(trimmedPhone) && phoneDigits.length >= 7 && phoneDigits.length <= 15;
  const optionalPhoneValid = !trimmedPhone || phoneValid;
  const passwordValid = password.length >= 6;
  const isFirstAdminSetup = portal === 'admin' && bootstrapStatus !== null && !bootstrapStatus.hasAdmin;
  const loginReady = emailValid && passwordValid && (portal === 'admin' || phoneValid);
  const setupAdminReady =
    name.trim().length >= 2 &&
    department.trim().length >= 2 &&
    emailValid &&
    passwordValid &&
    optionalPhoneValid;

  const switchPortal = (nextPortal: PortalType) => {
    setPortal(nextPortal);
    setTab('login');
    setError(null);
    setErrorCode(null);
    setSuccessMsg(null);
    setPassword('');
    if (nextPortal === 'admin') {
      setPhone('');
    }
  };

  const openOtpTab = (prefillEmail?: string) => {
    setPortal('user');
    setTab('otp');
    setError(null);
    setErrorCode(null);
    setSuccessMsg(null);
    if (prefillEmail) setOtpEmail(prefillEmail.trim());
    else if (email.trim()) setOtpEmail(email.trim());
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setErrorCode(null);
    setSuccessMsg(null);
    if (portal === 'user' && !phoneValid) {
      setError('Enter a valid contact phone number (at least 7 digits).');
      return;
    }
    setLoading(true);
    try {
      const session = await api.auth.login(
        email,
        password,
        portal,
        portal === 'user' ? phone : undefined,
      );
      onAuthenticated(session);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setErrorCode(err.code || null);
      } else {
        setError('Unable to sign in right now.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSetupAdmin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setErrorCode(null);
    setSuccessMsg(null);
    if (name.trim().length < 2 || department.trim().length < 2) {
      setError('Enter your full name and primary department or unit.');
      return;
    }
    if (!optionalPhoneValid) {
      setError('Enter a valid phone number (at least 7 digits) or leave it blank.');
      return;
    }
    if (!emailValid || !passwordValid) {
      setError('Enter a valid work email and a password of at least 6 characters.');
      return;
    }
    setLoading(true);
    try {
      const session = await api.auth.setupAdmin({
        name: name.trim(),
        serviceElement: serviceElement.trim() || undefined,
        department: department.trim(),
        phone: trimmedPhone || undefined,
        email: email.trim(),
        password,
      });
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to initialize administrator.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setErrorCode(null);
    setSuccessMsg(null);
    if (name.trim().length < 2 || serviceElement.trim().length < 2 || department.trim().length < 2) {
      setError('Enter your full name, service element, and hospital department.');
      return;
    }
    if (!phoneValid) {
      setError('Enter a valid contact phone number (at least 7 digits).');
      return;
    }
    if (!emailValid || !passwordValid) {
      setError('Enter a valid work email and a password of at least 6 characters.');
      return;
    }
    setLoading(true);
    try {
      const res = await api.auth.register({
        name,
        serviceElement,
        department,
        phone: phone.trim(),
        email,
        password,
      });
      setOtpEmail(res.email);
      setOtpCode('');
      setOtpPassword('');
      setSuccessMsg(res.message);
      setTab('otp');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    const targetEmail = (otpEmail || email).trim();
    if (!targetEmail || !targetEmail.includes('@')) {
      setError('Enter your registered work email address first.');
      return;
    }
    setError(null);
    setErrorCode(null);
    setSuccessMsg(null);
    setResending(true);
    try {
      const res = await api.auth.resendVerification(targetEmail);
      setOtpEmail(res.email);
      setOtpCode('');
      setSuccessMsg(res.message);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to resend verification code.');
    } finally {
      setResending(false);
    }
  };

  const handleActivate = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setErrorCode(null);
    setLoading(true);
    try {
      const activatedEmail = (otpEmail || email).trim();
      const res = await api.auth.activate(activatedEmail, otpCode, otpPassword.trim() || undefined);
      setPortal('user');
      setTab('login');
      setEmail(activatedEmail);
      setPassword('');
      setOtpCode('');
      setOtpPassword('');
      setSuccessMsg(res.message);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Email verification failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="af-auth-page">
      <div className="af-auth-appearance-bar" aria-label="Appearance preferences">
        <div className="af-theme-pill" role="group" aria-label="Color theme">
          <button
            type="button"
            className={`af-theme-pill-btn ${theme === 'dark' ? 'active' : ''}`}
            onClick={() => setTheme('dark')}
          >
            <Moon size={14} />
            <span>Dark</span>
          </button>
          <button
            type="button"
            className={`af-theme-pill-btn ${theme === 'light' ? 'active' : ''}`}
            onClick={() => setTheme('light')}
          >
            <Sun size={14} />
            <span>Light</span>
          </button>
        </div>

        <label className="af-auth-appearance-group" aria-label="Choose font">
          <Type size={15} />
          <select
            className="af-font-compact-select"
            value={fontId}
            onChange={(e) => setFontId(e.target.value)}
            aria-label="Font feed selector"
          >
            {fontFeed.map((font) => (
              <option key={font.id} value={font.id}>
                {font.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="af-auth-hero-head">
        <div className="af-auth-kicker">Uganda Martyrs</div>
        <h1 className="af-auth-headline">
          Lubaga
          <span>Hospital</span>
        </h1>
      </div>

      <div className="af-auth-card">
        <div
          className="af-auth-brand-row"
          style={{ justifyContent: 'space-between', width: '100%' }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
            <OrgLogo size={36} />
            <span className="af-auth-brand-label">Uganda Martyrs Lubaga Hospital</span>
          </span>
          <PWAInstallButton compact />
        </div>

        <div className="af-portal-switcher" role="group" aria-label="Select portal">
          <button
            type="button"
            className={`af-portal-btn ${portal === 'user' ? 'active-user' : ''}`}
            onClick={() => switchPortal('user')}
          >
            <UserIcon size={15} />
            <span>User Portal</span>
          </button>

          <button
            type="button"
            className={`af-portal-btn ${portal === 'admin' ? 'active-admin' : ''}`}
            onClick={() => switchPortal('admin')}
          >
            <ShieldCheck size={15} />
            <span>Admin Portal</span>
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span className={`af-portal-mode-tag ${portal}`}>
            {isFirstAdminSetup
              ? 'Admin Portal · Initial System Setup'
              : portal === 'admin'
                ? 'Admin Portal · Restricted Control'
                : 'User Portal · Staff & Requesters'}
          </span>

          <h2 style={{ fontSize: '1.35rem', fontWeight: 700, marginTop: 2 }}>
            {tab === 'otp'
              ? 'Verify email address'
              : isFirstAdminSetup
                ? 'Set up primary administrator'
                : tab === 'register'
                  ? 'Create user account'
                  : portal === 'admin'
                    ? 'Administrator sign in'
                    : 'Staff sign in'}
          </h2>

          <p className="af-cell-sub" style={{ fontSize: '0.85rem', marginTop: 0 }}>
            {tab === 'otp'
              ? `Enter the 6-digit verification code emailed to ${otpEmail || email || 'your work email'}.`
              : isFirstAdminSetup
                ? 'Create the primary administrator account to set up departments, inventory, and approve staff access.'
                : tab === 'register'
                  ? 'Select your hospital Service Element and Department. Accounts require email verification and administrator approval.'
                  : portal === 'admin'
                    ? 'Sign in with an administrator account to approve registrations, manage inventory, and export reports.'
                    : 'Sign in with your verified and approved staff account to reserve equipment.'}
          </p>
        </div>

        {portal === 'user' && bootstrapStatus !== null && !bootstrapStatus.hasAdmin && tab !== 'otp' && (
          <div className="af-alert af-alert-info" role="status">
            <Info size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>
              Fresh system detected. Switch to{' '}
              <button
                type="button"
                className="af-inline-action"
                onClick={() => switchPortal('admin')}
              >
                Admin Portal
              </button>{' '}
              first to create the primary hospital administrator.
            </span>
          </div>
        )}

        {portal === 'user' && tab !== 'otp' && (
          <div className="af-auth-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'login'}
              className={`af-auth-tab ${tab === 'login' ? 'active' : ''}`}
              onClick={() => {
                setTab('login');
                setError(null);
                setErrorCode(null);
              }}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'register'}
              className={`af-auth-tab ${tab === 'register' ? 'active' : ''}`}
              onClick={() => {
                setTab('register');
                setError(null);
                setErrorCode(null);
                setSuccessMsg(null);
                setEmail('');
                setPhone('');
                setPassword('');
              }}
            >
              Create account
            </button>
          </div>
        )}

        {successMsg && (
          <div className="af-alert af-alert-info" role="status">
            <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{successMsg}</span>
          </div>
        )}

        {error && (
          <div className="af-alert af-alert-error" role="alert">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span>{error}</span>
              {errorCode === 'EMAIL_VERIFICATION_REQUIRED' && (
                <div>
                  <button
                    type="button"
                    className="af-inline-action"
                    onClick={() => openOtpTab(email)}
                  >
                    Enter 6-digit email verification code →
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {isFirstAdminSetup && (
          <form className="af-auth-form" onSubmit={handleSetupAdmin}>
            <div className="af-field">
              <label className="af-label" htmlFor="setup-admin-name">
                Full name
              </label>
              <div className={`af-input-shell ${name.trim().length >= 2 ? 'valid' : ''}`}>
                <span className="af-input-leading">
                  <UserIcon size={16} />
                </span>
                <input
                  id="setup-admin-name"
                  type="text"
                  className="af-input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Enter administrator full name"
                  required
                />
              </div>
            </div>

            <div className="af-field">
              <label className="af-label" htmlFor="setup-admin-dept">
                Primary department / unit
              </label>
              <div className={`af-input-shell ${department.trim().length >= 2 ? 'valid' : ''}`}>
                <span className="af-input-leading">
                  <Building2 size={16} />
                </span>
                <input
                  id="setup-admin-dept"
                  type="text"
                  className="af-input"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  placeholder="e.g. ICT Office"
                  required
                />
              </div>
            </div>

            <div className="af-field">
              <label className="af-label" htmlFor="setup-admin-phone">
                Phone number (optional)
              </label>
              <div className={`af-input-shell ${trimmedPhone && phoneValid ? 'valid' : ''}`}>
                <span className="af-input-leading">
                  <Phone size={16} />
                </span>
                <input
                  id="setup-admin-phone"
                  type="tel"
                  className="af-input"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+256 7XX XXX XXX"
                />
              </div>
            </div>

            <div className="af-field">
              <label className="af-label" htmlFor="setup-admin-email">
                Administrator email
              </label>
              <div className={`af-input-shell ${emailValid ? 'valid' : ''}`}>
                <span className="af-input-leading">
                  <Mail size={16} />
                </span>
                <input
                  id="setup-admin-email"
                  type="email"
                  className="af-input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ict@support.org"
                  required
                />
                {emailValid && (
                  <span className="af-input-trailing">
                    <span className="af-valid-check" aria-label="Valid email">
                      <Check size={13} strokeWidth={3} />
                    </span>
                  </span>
                )}
              </div>
            </div>

            <div className="af-field">
              <label className="af-label" htmlFor="setup-admin-pass">
                Password
              </label>
              <div className={`af-input-shell ${passwordValid ? 'valid' : ''}`}>
                <span className="af-input-leading">
                  <Lock size={16} />
                </span>
                <input
                  id="setup-admin-pass"
                  type={showPassword ? 'text' : 'password'}
                  className="af-input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  minLength={6}
                  required
                />
                <span className="af-input-trailing">
                  <button
                    type="button"
                    className="af-eye-btn"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </span>
              </div>
            </div>

            <div className="af-submit-well">
              <button
                type="submit"
                className={`af-submit-pill ${setupAdminReady ? 'ready' : ''}`}
                disabled={loading}
              >
                {loading ? 'Initializing...' : 'Create administrator & launch workspace'}
              </button>
            </div>
          </form>
        )}

        {!isFirstAdminSetup && tab === 'login' && (
          <>
            <form className="af-auth-form" onSubmit={handleLogin}>
              <div className="af-field">
                <label className="af-label" htmlFor="login-email">
                  {portal === 'admin' ? 'Administrator email' : 'Staff work email'}
                </label>
                <div className={`af-input-shell ${emailValid ? 'valid' : ''}`}>
                  <span className="af-input-leading">
                    <Mail size={16} />
                  </span>
                  <input
                    id="login-email"
                    type="email"
                    className="af-input"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={
                      portal === 'admin' ? 'ict@support.org' : 'staff@lubagahospital.org'
                    }
                    required
                  />
                  {emailValid && (
                    <span className="af-input-trailing">
                      <span className="af-valid-check" aria-label="Valid email">
                        <Check size={13} strokeWidth={3} />
                      </span>
                    </span>
                  )}
                </div>
              </div>

              {portal === 'user' && (
                <div className="af-field">
                  <label className="af-label" htmlFor="login-phone">
                    Phone number
                  </label>
                  <div className={`af-input-shell ${phoneValid ? 'valid' : ''}`}>
                    <span className="af-input-leading">
                      <Phone size={16} />
                    </span>
                    <input
                      id="login-phone"
                      type="tel"
                      className="af-input"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+256 7XX XXX XXX"
                      required
                    />
                    {phoneValid && (
                      <span className="af-input-trailing">
                        <span className="af-valid-check" aria-label="Valid phone number">
                          <Check size={13} strokeWidth={3} />
                        </span>
                      </span>
                    )}
                  </div>
                </div>
              )}

              <div className="af-field">
                <label className="af-label" htmlFor="login-password">
                  Password
                </label>

                <div className={`af-input-shell ${passwordValid ? 'valid' : ''}`}>
                  <span className="af-input-leading">
                    <Lock size={16} />
                  </span>
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    className="af-input"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min. 6 characters"
                    required
                  />
                  <span className="af-input-trailing">
                    <button
                      type="button"
                      className="af-eye-btn"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </span>
                </div>
              </div>

              <div className="af-submit-well">
                <button
                  type="submit"
                  className={`af-submit-pill ${loginReady ? 'ready' : ''}`}
                  disabled={loading}
                >
                  {loading
                    ? 'Signing in...'
                    : portal === 'admin'
                      ? 'Sign in to Admin Portal'
                      : 'Sign in to User Portal'}
                </button>
              </div>
            </form>

            {portal === 'user' && (
              <div className="af-auth-footer-link">
                Invited by an admin or verifying your email?{' '}
                <button
                  type="button"
                  className="af-inline-action"
                  onClick={() => openOtpTab(email)}
                >
                  Enter verification code
                </button>
              </div>
            )}
          </>
        )}

        {portal === 'user' && tab === 'register' && (
          <>
            <form className="af-auth-form" onSubmit={handleRegister}>
              <div className="af-field">
                <label className="af-label" htmlFor="reg-name">
                  Full name
                </label>
                <input
                  id="reg-name"
                  type="text"
                  className="af-input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Enter your full name"
                  required
                />
              </div>

              <div className="af-field">
                <label className="af-label" htmlFor="reg-service-element">
                  Service element
                </label>
                <div className={`af-input-shell ${serviceElement ? 'valid' : ''}`}>
                  <span className="af-input-leading">
                    <Layers size={16} />
                  </span>
                  <select
                    id="reg-service-element"
                    className="af-input"
                    value={serviceElement}
                    onChange={(e) => handleServiceElementChange(e.target.value)}
                    required
                  >
                    <option value="" disabled>
                      Select service element...
                    </option>
                    {serviceElements.map((se) => (
                      <option key={se} value={se}>
                        {se}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="af-field">
                <label className="af-label" htmlFor="reg-dept">
                  Department
                </label>
                <div className={`af-input-shell ${department ? 'valid' : ''}`}>
                  <span className="af-input-leading">
                    <Building2 size={16} />
                  </span>
                  <select
                    id="reg-dept"
                    className="af-input"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    disabled={departmentsForElement.length === 0}
                    required
                  >
                    <option value="" disabled>
                      Select department...
                    </option>
                    {departmentsForElement.map((dep) => (
                      <option key={dep.id} value={dep.name}>
                        {dep.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="af-field">
                <label className="af-label" htmlFor="reg-phone">
                  Phone number
                </label>
                <div className={`af-input-shell ${phoneValid ? 'valid' : ''}`}>
                  <span className="af-input-leading">
                    <Phone size={16} />
                  </span>
                  <input
                    id="reg-phone"
                    type="tel"
                    className="af-input"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+256 7XX XXX XXX"
                    required
                  />
                </div>
              </div>

              <div className="af-field">
                <label className="af-label" htmlFor="reg-email">
                  Work email
                </label>
                <div className={`af-input-shell ${emailValid ? 'valid' : ''}`}>
                  <span className="af-input-leading">
                    <Mail size={16} />
                  </span>
                  <input
                    id="reg-email"
                    type="email"
                    className="af-input"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="staff@lubagahospital.org"
                    required
                  />
                </div>
              </div>

              <div className="af-field">
                <label className="af-label" htmlFor="reg-pass">
                  Password
                </label>
                <div className={`af-input-shell ${passwordValid ? 'valid' : ''}`}>
                  <span className="af-input-leading">
                    <Lock size={16} />
                  </span>
                  <input
                    id="reg-pass"
                    type={showPassword ? 'text' : 'password'}
                    className="af-input"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    minLength={6}
                    required
                  />
                  <span className="af-input-trailing">
                    <button
                      type="button"
                      className="af-eye-btn"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </span>
                </div>
              </div>

              <div className="af-alert af-alert-info">
                <Info size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>
                  After verifying your email, a hospital administrator will approve your registration
                  before you can sign in.
                </span>
              </div>

              <div className="af-submit-well">
                <button
                  type="submit"
                  className={`af-submit-pill ${
                    emailValid &&
                    passwordValid &&
                    phoneValid &&
                    name.trim().length >= 2 &&
                    serviceElement.trim().length >= 2 &&
                    department.trim().length >= 2
                      ? 'ready'
                      : ''
                  }`}
                  disabled={loading}
                >
                  {loading ? 'Sending verification email...' : 'Create account'}
                </button>
              </div>
            </form>

            <div className="af-auth-footer-link">
              Already have an account?{' '}
              <button
                type="button"
                className="af-inline-action"
                onClick={() => {
                  setTab('login');
                  setError(null);
                  setErrorCode(null);
                }}
              >
                Sign in
              </button>
            </div>
          </>
        )}

        {tab === 'otp' && (
          <form className="af-auth-form" onSubmit={handleActivate}>
            <div className="af-field">
              <label className="af-label" htmlFor="otp-email">
                Work email
              </label>
              <div className="af-input-shell">
                <span className="af-input-leading">
                  <Mail size={16} />
                </span>
                <input
                  id="otp-email"
                  type="email"
                  className="af-input"
                  value={otpEmail}
                  onChange={(e) => setOtpEmail(e.target.value)}
                  placeholder="staff@lubagahospital.org"
                  required
                />
              </div>
            </div>

            <div className="af-field">
              <label className="af-label" htmlFor="otp-code">
                6-digit verification code from your email
              </label>
              <input
                id="otp-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                className="af-input af-otp-input tabular-nums"
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="••••••"
                required
              />
            </div>

            <div className="af-field">
              <label className="af-label" htmlFor="otp-password">
                Set / confirm password (optional for invited users)
              </label>
              <div className="af-input-shell">
                <span className="af-input-leading">
                  <Lock size={16} />
                </span>
                <input
                  id="otp-password"
                  type={showPassword ? 'text' : 'password'}
                  className="af-input"
                  value={otpPassword}
                  onChange={(e) => setOtpPassword(e.target.value)}
                  placeholder="Min. 6 characters (if setting new password)"
                  minLength={6}
                />
                <span className="af-input-trailing">
                  <button
                    type="button"
                    className="af-eye-btn"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </span>
              </div>
            </div>

            <div className="af-submit-well">
              <button
                type="submit"
                className={`af-submit-pill ${
                  otpCode.length === 6 && otpEmail.includes('@') ? 'ready' : ''
                }`}
                disabled={loading || resending}
              >
                {loading ? 'Verifying...' : 'Verify email & continue'}
              </button>
            </div>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="af-btn af-btn-secondary"
                style={{ flex: 1 }}
                disabled={loading || resending}
                onClick={handleResendVerification}
              >
                <RefreshCw size={14} />
                <span>{resending ? 'Sending code...' : 'Resend verification code'}</span>
              </button>

              <button
                type="button"
                className="af-btn af-btn-ghost"
                style={{ flex: 1 }}
                disabled={loading || resending}
                onClick={() => {
                  setTab('login');
                  setError(null);
                  setErrorCode(null);
                }}
              >
                Back to sign in
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
