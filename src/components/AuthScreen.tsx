import { useEffect, useState, type FormEvent } from 'react';
import {
  Building2,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Lock,
  Mail,
  Moon,
  Phone,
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
  const [department, setDepartment] = useState('');
  const [departments, setDepartments] = useState<Department[]>([]);
  const [bootstrapStatus, setBootstrapStatus] = useState<BootstrapStatus | null>(null);
  const [otpEmail, setOtpEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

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
        setDepartment((prev) => prev || safeList[0].name);
      }
    });
    return () => {
      active = false;
    };
  }, []);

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
    setSuccessMsg(null);
    setPassword('');
    if (nextPortal === 'admin') {
      setPhone('');
    }
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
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
      setError(err instanceof ApiError ? err.message : 'Unable to sign in right now.');
    } finally {
      setLoading(false);
    }
  };

  const handleSetupAdmin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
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
    setSuccessMsg(null);
    if (name.trim().length < 2 || department.trim().length < 2) {
      setError('Enter your full name and hospital department or ward.');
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
        department,
        phone: phone.trim(),
        email,
        password,
      });
      setOtpEmail(res.email);
      setDevOtpHint(res.devOtp ?? null);
      setOtpCode(res.devOtp ?? '');
      setTab('otp');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleActivate = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const activatedEmail = otpEmail || email;
      await api.auth.activate(activatedEmail, otpCode);
      // Log out the temporary activation token so the newly verified user signs in explicitly
      await api.auth.logout();
      setPortal('user');
      setTab('login');
      setEmail(activatedEmail);
      setPassword('');
      setDevOtpHint(null);
      setOtpCode('');
      setSuccessMsg(
        `Account activated for ${activatedEmail}. Enter your password below to sign in to the User Portal.`,
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Activation failed.');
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
              ? 'Verify staff account'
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
              ? `Enter the 6-digit activation code sent for ${otpEmail || email}.`
              : isFirstAdminSetup
                ? 'The system is ready for use. Create the first administrator account to set up departments, inventory, and staff access.'
                : tab === 'register'
                  ? 'Create a staff account to request equipment and track your bookings.'
                  : portal === 'admin'
                    ? 'Sign in with an administrator account to approve requests, manage inventory, and export reports.'
                    : 'Sign in with your staff account to reserve equipment and manage your loans.'}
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
            <span>{error}</span>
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
                  placeholder="e.g. Biomedical & Operations"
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
                <label className="af-label" htmlFor="reg-dept">
                  Department / Ward
                </label>
                {departments.length > 0 ? (
                  <select
                    id="reg-dept"
                    className="af-select"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    required
                  >
                    <option value="" disabled>
                      Select hospital department...
                    </option>
                    {departments.map((dep) => (
                      <option key={dep.id} value={dep.name}>
                        {dep.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    id="reg-dept"
                    type="text"
                    className="af-input"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="e.g. Pediatrics or Diagnostics"
                    required
                  />
                )}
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

              <div className="af-submit-well">
                <button
                  type="submit"
                  className={`af-submit-pill ${
                    emailValid &&
                    passwordValid &&
                    phoneValid &&
                    name.trim().length >= 2 &&
                    department.trim().length >= 2
                      ? 'ready'
                      : ''
                  }`}
                  disabled={loading}
                >
                  {loading ? 'Sending code...' : 'Create account'}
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
                }}
              >
                Sign in
              </button>
            </div>
          </>
        )}

        {tab === 'otp' && (
          <form className="af-auth-form" onSubmit={handleActivate}>
            {devOtpHint && (
              <div className="af-alert af-alert-info">
                <KeyRound size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>
                  Verification OTP code: <strong className="tabular-nums">{devOtpHint}</strong>
                </span>
              </div>
            )}

            <div className="af-field">
              <label className="af-label" htmlFor="otp-code">
                6-digit verification code
              </label>
              <input
                id="otp-code"
                type="text"
                inputMode="numeric"
                maxLength={6}
                className="af-input af-otp-input tabular-nums"
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="482910"
                required
              />
            </div>

            <div className="af-submit-well">
              <button
                type="submit"
                className={`af-submit-pill ${otpCode.length === 6 ? 'ready' : ''}`}
                disabled={loading}
              >
                {loading ? 'Activating...' : 'Verify & continue to sign in'}
              </button>
            </div>

            <button
              type="button"
              className="af-btn af-btn-ghost"
              onClick={() => {
                setTab('register');
                setError(null);
              }}
            >
              Back to registration
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
