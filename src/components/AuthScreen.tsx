import { useState, type FormEvent } from 'react';
import { ArrowRight, CheckCircle2, KeyRound, ShieldCheck } from 'lucide-react';
import { api, ApiError } from '../services/mockApi';
import type { AuthSession } from '../types';

interface AuthScreenProps {
  onAuthenticated: (session: AuthSession) => void;
}

type AuthTab = 'login' | 'register' | 'otp';

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [tab, setTab] = useState<AuthTab>('login');
  const [email, setEmail] = useState('maya.okello@acme.org');
  const [password, setPassword] = useState('demo-password');
  const [name, setName] = useState('');
  const [department, setDepartment] = useState('');
  const [otpEmail, setOtpEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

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
      <section className="af-auth-hero">
        <div className="af-auth-logo">
          <div className="af-brand-mark">
            <ShieldCheck size={20} />
          </div>
          <div>
            <div className="af-brand-name">AssetFlow</div>
            <div className="af-brand-sub">Kampala Operations Workspace</div>
          </div>
        </div>

        <div>
          <h1 className="af-auth-headline">
            Track every reservation, checkout, and return in one ledger.
          </h1>
          <p className="af-auth-lead">
            Coordinate shared workstations, media kits, field connectivity units, and survey
            instruments with overlap protection, turnaround tracking, and role-based approvals.
          </p>
        </div>

        <div className="af-auth-highlights">
          <div className="af-auth-stat">
            <div className="af-auth-stat-val">409</div>
            <div className="af-auth-stat-lbl">Conflict-checked date reservations</div>
          </div>
          <div className="af-auth-stat">
            <div className="af-auth-stat-val">5-stage</div>
            <div className="af-auth-stat-lbl">Approval to return lifecycle</div>
          </div>
          <div className="af-auth-stat">
            <div className="af-auth-stat-val">Audit</div>
            <div className="af-auth-stat-lbl">Full custody & decision trail</div>
          </div>
        </div>
      </section>

      <section className="af-auth-panel-wrap">
        <div className="af-auth-card">
          <div>
            <h2 style={{ fontSize: '1.35rem', fontWeight: 700 }}>
              {tab === 'otp'
                ? 'Verify workspace account'
                : tab === 'register'
                  ? 'Request workspace access'
                  : 'Sign in to AssetFlow'}
            </h2>
            <p className="af-cell-sub" style={{ fontSize: '0.875rem', marginTop: 4 }}>
              {tab === 'otp'
                ? `Enter the 6-digit activation code for ${otpEmail || email}.`
                : tab === 'register'
                  ? 'Register with your work email to receive a 6-digit OTP activation code.'
                  : 'Use your organization credentials or open the seeded IT Admin demo.'}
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
                Register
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
                  <input
                    id="login-email"
                    type="email"
                    className="af-input"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="maya.okello@acme.org"
                    required
                  />
                </div>

                <div className="af-field">
                  <label className="af-label" htmlFor="login-password">
                    Password
                  </label>
                  <input
                    id="login-password"
                    type="password"
                    className="af-input"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    required
                  />
                </div>

                <button type="submit" className="af-btn af-btn-primary" disabled={loading}>
                  <span>{loading ? 'Signing in...' : 'Sign in'}</span>
                  <ArrowRight size={16} />
                </button>
              </form>

              <div className="af-auth-divider">or</div>

              <div className="af-demo-box">
                <div>
                  <strong>Seeded IT Admin:</strong> Maya Okello (<code>maya.okello@acme.org</code> /{' '}
                  <code>demo-password</code>)
                </div>
                <button
                  type="button"
                  className="af-btn af-btn-teal"
                  onClick={handleDemoLogin}
                  disabled={loading}
                >
                  <CheckCircle2 size={16} />
                  <span>Continue with seeded demo account</span>
                </button>
              </div>
            </>
          )}

          {tab === 'register' && (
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

              <div className="af-field">
                <label className="af-label" htmlFor="reg-pass">
                  Password
                </label>
                <input
                  id="reg-pass"
                  type="password"
                  className="af-input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  minLength={6}
                  required
                />
              </div>

              <button type="submit" className="af-btn af-btn-primary" disabled={loading}>
                <span>{loading ? 'Sending verification code...' : 'Create account'}</span>
                <ArrowRight size={16} />
              </button>
            </form>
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

              <button type="submit" className="af-btn af-btn-teal" disabled={loading}>
                <CheckCircle2 size={16} />
                <span>{loading ? 'Activating...' : 'Activate & enter workspace'}</span>
              </button>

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
      </section>
    </div>
  );
}
