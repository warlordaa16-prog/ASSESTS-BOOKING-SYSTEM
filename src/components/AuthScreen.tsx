import { useState, type FormEvent } from 'react';
import { Check, CheckCircle2, Eye, EyeOff, KeyRound, Lock, Mail } from 'lucide-react';
import { api, ApiError } from '../services/mockApi';
import type { AuthSession } from '../types';
import { OrgLogo } from './AssetIcons';

interface AuthScreenProps {
  onAuthenticated: (session: AuthSession) => void;
}

type AuthTab = 'login' | 'register' | 'otp';

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [tab, setTab] = useState<AuthTab>('login');
  const [email, setEmail] = useState('maya.okello@acme.org');
  const [password, setPassword] = useState('demo-password');
  const [showPassword, setShowPassword] = useState(false);
  const [name, setName] = useState('');
  const [department, setDepartment] = useState('');
  const [otpEmail, setOtpEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const passwordValid = password.length >= 6;
  const loginReady = emailValid && passwordValid;

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const session = await api.auth.login(email, password);
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to sign in right now.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemoLogin = async () => {
    setError(null);
    setLoading(true);
    try {
      const session = await api.auth.loginDemo();
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to open demo account.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await api.auth.register({
        name,
        department,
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
      const session = await api.auth.activate(otpEmail || email, otpCode);
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Activation failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="af-auth-page">
      <div className="af-auth-hero-head">
        <div className="af-auth-kicker">Kampala Operations · Ledger</div>
        <h1 className="af-auth-headline">
          Asset
          <span>Flow</span>
        </h1>
      </div>

      <div className="af-auth-card">
        <div className="af-auth-brand-row">
          <OrgLogo size={36} />
          <span className="af-auth-brand-label">Lubaga Hospital · AssetFlow</span>
        </div>

        <div>
          <h2 style={{ fontSize: '1.35rem', fontWeight: 700 }}>
            {tab === 'otp'
              ? 'Verify account'
              : tab === 'register'
                ? 'Create account'
                : 'Welcome back'}
          </h2>
          <p className="af-cell-sub" style={{ fontSize: '0.85rem', marginTop: 4 }}>
            {tab === 'otp'
              ? `Enter the 6-digit activation code sent for ${otpEmail || email}.`
              : tab === 'register'
                ? 'Register with your work email to receive an activation OTP.'
                : 'Sign in to manage bookings, inventory checkouts, and operational SLA.'}
          </p>
        </div>

        {tab !== 'otp' && (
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
                setEmail('');
                setPassword('');
              }}
            >
              Create account
            </button>
          </div>
        )}

        {error && (
          <div className="af-alert af-alert-error" role="alert">
            <span>{error}</span>
          </div>
        )}

        {tab === 'login' && (
          <>
            <form className="af-auth-form" onSubmit={handleLogin}>
              <div className="af-field">
                <label className="af-label" htmlFor="login-email">
                  Work email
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
                    placeholder="maya.okello@acme.org"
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
                <div className="af-field-label-row">
                  <label className="af-label" htmlFor="login-password">
                    Password
                  </label>
                  <button
                    type="button"
                    className="af-inline-action"
                    onClick={() => {
                      setEmail('maya.okello@acme.org');
                      setPassword('demo-password');
                      setError(null);
                    }}
                  >
                    Fill demo
                  </button>
                </div>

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
                  {loading ? 'Signing in...' : 'Sign in'}
                </button>
              </div>
            </form>

            <div className="af-kbd-hints">
              <span className="af-kbd">Tab</span>
              <span>focuses</span>
              <span>·</span>
              <span className="af-kbd">Enter</span>
              <span>sends</span>
            </div>

            <button
              type="button"
              className="af-btn af-btn-secondary"
              style={{ width: '100%' }}
              onClick={handleDemoLogin}
              disabled={loading}
            >
              <CheckCircle2 size={16} style={{ color: 'var(--teal)' }} />
              <span>Continue with seeded demo account</span>
            </button>

            <div className="af-auth-footer-link">
              New here?{' '}
              <button
                type="button"
                className="af-inline-action"
                onClick={() => {
                  setTab('register');
                  setError(null);
                  setEmail('');
                  setPassword('');
                }}
              >
                Create account
              </button>
            </div>
          </>
        )}

        {tab === 'register' && (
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
                  placeholder="e.g. Sarah Nakirya"
                  required
                />
              </div>

              <div className="af-field">
                <label className="af-label" htmlFor="reg-dept">
                  Department
                </label>
                <input
                  id="reg-dept"
                  type="text"
                  className="af-input"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  placeholder="e.g. Field Engineering"
                  required
                />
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
                    placeholder="name@acme.org"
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
                  className={`af-submit-pill ${emailValid && passwordValid && name.trim().length >= 2 ? 'ready' : ''}`}
                  disabled={loading}
                >
                  {loading ? 'Sending code...' : 'Create account'}
                </button>
              </div>
            </form>

            <div className="af-auth-footer-link">
              Already verified?{' '}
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
                  Development OTP code: <strong className="tabular-nums">{devOtpHint}</strong>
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
                {loading ? 'Activating...' : 'Activate account'}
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

      <div className="af-auth-caption">
        Conflict-checked reservations · 5-stage custody lifecycle · Full audit trail
      </div>
    </div>
  );
}
