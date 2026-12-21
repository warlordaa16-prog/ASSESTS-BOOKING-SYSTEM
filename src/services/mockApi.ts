import { buildSeedDepartments } from '../data/serviceCatalog';
import type {
  ActivateResponse,
  AppNotification,
  Asset,
  AssetStatus,
  AuditEvent,
  AuthSession,
  Booking,
  BookingStatus,
  BootstrapStatus,
  CreateAssetPayload,
  CreateBookingPayload,
  CreateDepartmentPayload,
  Department,
  EmailStatusResponse,
  EmailTestResponse,
  InviteUserPayload,
  InviteUserResponse,
  PortalType,
  RegisterPayload,
  RegisterResponse,
  ReportSummary,
  SetupAdminPayload,
  UpdateUserPayload,
  User,
} from '../types';

const API_BASE = (import.meta.env.VITE_API_URL ?? '').trim().replace(/\/+$/, '');
const STORAGE_KEY = 'lubaga_ops_store_v3';
const LEGACY_STORAGE_KEYS = [
  'lubaga_ops_store_v2',
  'lubaga_ops_store_v1',
  'assetflow_preview_store_v2',
];
const CONFIRMED_BOOKING_STATUSES: BookingStatus[] = ['Approved', 'Issued'];

let memorySession: AuthSession | null = null;

interface LocalUserRecord extends User {
  password: string;
}

interface LocalOtpRecord {
  email: string;
  otp: string;
  expiresAt: string;
}

interface LocalStore {
  users: LocalUserRecord[];
  departments: Department[];
  otps: LocalOtpRecord[];
  assets: Asset[];
  bookings: Booking[];
  notifications: AppNotification[];
  auditEvents: AuditEvent[];
}

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status = 400, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

function generateOtpCode(): string {
  return String(100000 + Math.floor(Math.random() * 900000));
}

function makeInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'AF';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function stripPassword(user: LocalUserRecord): User {
  const { password: _ignored, ...rest } = user;
  return rest;
}

function isValidTimeStr(value: string): boolean {
  if (!/^\d{2}:\d{2}$/.test(value)) return false;
  const [hh, mm] = value.split(':').map(Number);
  return hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59;
}

function normalizePhone(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/\s+/g, ' ');
}

function isValidPhone(value: string): boolean {
  const digits = value.replace(/\D/g, '');
  return /^[\d+\s()-]{7,24}$/.test(value) && digits.length >= 7 && digits.length <= 15;
}

function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed);
}

function getLocalIsoDateFromIso(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso.slice(0, 10);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function toWindowMs(dateStr: string, timeStr: string | undefined, fallbackTime: string): number {
  const safeTime = timeStr && isValidTimeStr(timeStr) ? timeStr : fallbackTime;
  return Date.parse(`${dateStr}T${safeTime}:00Z`);
}

function bookingWindowsOverlap(
  aStart: string,
  aStartTime: string | undefined,
  aEnd: string,
  aEndTime: string | undefined,
  bStart: string,
  bStartTime: string | undefined,
  bEnd: string,
  bEndTime: string | undefined,
): boolean {
  const aS = toWindowMs(aStart, aStartTime, '08:00');
  const aE = toWindowMs(aEnd, aEndTime, '17:00');
  const bS = toWindowMs(bStart, bStartTime, '08:00');
  const bE = toWindowMs(bEnd, bEndTime, '17:00');
  return aS < bE && bS < aE;
}

function createDefaultLocalAdmin(): LocalUserRecord {
  return {
    id: 'usr-ict-admin',
    name: 'ICT Support Admin',
    email: 'ict@support.org',
    password: 'HNITAdmin',
    role: 'admin',
    serviceElement: 'Information Management, QA & QI',
    department: 'ICT Office',
    status: 'Active',
    emailVerified: true,
    approvalStatus: 'Approved',
    registrationSource: 'system',
    avatarInitials: 'IS',
    createdAt: new Date().toISOString(),
  };
}

function createInitialLocalStore(): LocalStore {
  return {
    departments: buildSeedDepartments(),
    users: [createDefaultLocalAdmin()],
    otps: [],
    assets: [],
    bookings: [],
    notifications: [],
    auditEvents: [],
  };
}

function loadLocalStore(): LocalStore {
  try {
    for (const oldKey of LEGACY_STORAGE_KEYS) {
      if (window.localStorage.getItem(oldKey) !== null) {
        window.localStorage.removeItem(oldKey);
      }
    }
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalStore> | null;
      if (parsed && typeof parsed === 'object') {
        let changed = false;
        let depts: Department[] = Array.isArray(parsed.departments) ? parsed.departments : [];
        if (depts.length === 0 || depts.some((d) => !d.serviceElement)) {
          const custom = depts.filter((d) => Boolean(d.serviceElement));
          const seeded = buildSeedDepartments();
          const keys = new Set(
            seeded.map((d) => `${d.serviceElement.toLowerCase()}::${d.name.toLowerCase()}`),
          );
          for (const item of custom) {
            const key = `${item.serviceElement.toLowerCase()}::${item.name.toLowerCase()}`;
            if (!keys.has(key)) {
              seeded.push(item);
              keys.add(key);
            }
          }
          depts = seeded;
          changed = true;
        }

        const usersList =
          Array.isArray(parsed.users) && parsed.users.length > 0
            ? parsed.users
            : [createDefaultLocalAdmin()];
        if (!usersList.some((u) => u.email.toLowerCase() === 'ict@support.org')) {
          usersList.unshift(createDefaultLocalAdmin());
          changed = true;
        }
        for (const u of usersList) {
          if (u.email.toLowerCase() === 'ict@support.org') {
            if (u.role !== 'admin') {
              u.role = 'admin';
              changed = true;
            }
            if (u.status !== 'Active') {
              u.status = 'Active';
              changed = true;
            }
            if (u.emailVerified !== true) {
              u.emailVerified = true;
              changed = true;
            }
            if (u.approvalStatus !== 'Approved') {
              u.approvalStatus = 'Approved';
              changed = true;
            }
            if (!u.serviceElement) {
              u.serviceElement = 'Information Management, QA & QI';
              changed = true;
            }
            if (u.department === 'ICT Support') {
              u.department = 'ICT Office';
              changed = true;
            }
          }
          if (u.emailVerified === undefined) {
            u.emailVerified = u.status === 'Active';
            changed = true;
          }
          if (!u.approvalStatus) {
            u.approvalStatus =
              u.status === 'Active' ? 'Approved' : u.status === 'Inactive' ? 'Rejected' : 'Pending';
            changed = true;
          }
          if (!u.registrationSource) {
            u.registrationSource = u.role === 'admin' ? 'system' : 'self';
            changed = true;
          }
        }

        const normalized: LocalStore = {
          departments: depts,
          users: usersList,
          otps: Array.isArray(parsed.otps) ? parsed.otps : [],
          assets: Array.isArray(parsed.assets) ? parsed.assets : [],
          bookings: Array.isArray(parsed.bookings) ? parsed.bookings : [],
          notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
          auditEvents: Array.isArray(parsed.auditEvents) ? parsed.auditEvents : [],
        };
        if (
          changed ||
          !Array.isArray(parsed.departments) ||
          !Array.isArray(parsed.users) ||
          parsed.users.length === 0 ||
          !Array.isArray(parsed.otps) ||
          !Array.isArray(parsed.assets) ||
          !Array.isArray(parsed.bookings) ||
          !Array.isArray(parsed.notifications) ||
          !Array.isArray(parsed.auditEvents)
        ) {
          saveLocalStore(normalized);
        }
        return normalized;
      }
    }
  } catch {
    // Ignore storage read errors and fall back to clean initial store
  }
  const initial = createInitialLocalStore();
  saveLocalStore(initial);
  return initial;
}

function saveLocalStore(store: LocalStore): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota errors in restricted preview contexts
  }
}

function requireLocalSession(): User {
  if (!memorySession) {
    throw new ApiError('Authentication required.', 401);
  }
  const store = loadLocalStore();
  const freshUser = store.users.find((u) => u.id === memorySession!.user.id);
  if (!freshUser || freshUser.status !== 'Active') {
    memorySession = null;
    throw new ApiError('User account is no longer active.', 401);
  }
  const publicUser = stripPassword(freshUser);
  memorySession.user = publicUser;
  return publicUser;
}

function requireLocalAdmin(): User {
  const user = requireLocalSession();
  if (user.role !== 'admin') {
    throw new ApiError('Administrator access required.', 403);
  }
  return user;
}

function recomputeLocalAssetStatus(store: LocalStore, asset: Asset): void {
  if (asset.status === 'Maintenance') return;
  const assetBookings = store.bookings.filter((b) => b.assetId === asset.id);
  if (assetBookings.some((b) => b.status === 'Issued')) {
    asset.status = 'In use';
  } else if (assetBookings.some((b) => b.status === 'Approved')) {
    asset.status = 'Reserved';
  } else {
    asset.status = 'Available';
  }
}

function canAccessLocalNotification(user: User, item: AppNotification): boolean {
  if (user.role === 'admin') {
    return !item.userId || item.userId === user.id;
  }
  return item.userId === user.id;
}

function redactLocalBookingForUser(booking: Booking, user: User): Booking {
  if (user.role === 'admin' || booking.requesterId === user.id) {
    return booking;
  }
  return {
    ...booking,
    requesterEmail: '',
    requesterPhone: undefined,
    purpose: 'Scheduled equipment reservation',
    notes: undefined,
    returnRemarks: undefined,
  };
}

function computeLocalReport(store: LocalStore, period: '8w' | 'all'): ReportSummary {
  const now = new Date();
  const eightWeeksAgoMs = now.getTime() - 56 * 24 * 60 * 60 * 1000;
  const scopedBookings =
    period === '8w'
      ? store.bookings.filter((b) => Date.parse(b.createdAt) >= eightWeeksAgoMs)
      : store.bookings;

  const currentMonthPrefix = now.toISOString().slice(0, 7);
  const bookingsThisMonth = store.bookings.filter(
    (b) => b.createdAt.slice(0, 7) === currentMonthPrefix || b.start.slice(0, 7) === currentMonthPrefix,
  ).length;

  const tatDurations = scopedBookings
    .map((b) => {
      const decisionTime = b.approvedAt || b.rejectedAt;
      if (!decisionTime) return null;
      return Math.max(0.5, (Date.parse(decisionTime) - Date.parse(b.createdAt)) / 3600000);
    })
    .filter((v): v is number => v !== null);

  const averageTatHours =
    tatDurations.length > 0
      ? Number((tatDurations.reduce((a, b) => a + b, 0) / tatDurations.length).toFixed(1))
      : 0;

  const under24hCount = tatDurations.filter((h) => h <= 24).length;
  const over24hCount = tatDurations.filter((h) => h > 24).length;

  const decided = scopedBookings.filter((b) => b.status !== 'Pending approval');
  const approvedCount = decided.filter((b) => b.status !== 'Rejected').length;
  const approvalRate = decided.length > 0 ? Math.round((approvedCount / decided.length) * 100) : 100;

  const returned = scopedBookings.filter((b) => b.status === 'Returned');
  const onTimeCount = returned.filter((b) => {
    if (!b.returnedAt) return true;
    return getLocalIsoDateFromIso(b.returnedAt) <= b.end;
  }).length;
  const onTimeReturnRate = returned.length > 0 ? Math.round((onTimeCount / returned.length) * 100) : 100;

  const weeklyTrend: ReportSummary['weeklyTrend'] = [];
  for (let i = 7; i >= 0; i--) {
    const bucketEnd = new Date(now.getTime() - i * 7 * 24 * 60 * 60 * 1000);
    const bucketStart = new Date(bucketEnd.getTime() - 7 * 24 * 60 * 60 * 1000);
    const label = bucketEnd.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const matches = scopedBookings.filter((b) => {
      const ts = Date.parse(b.createdAt);
      return ts > bucketStart.getTime() && ts <= bucketEnd.getTime();
    });
    const onTime = matches.filter(
      (b) => b.status === 'Returned' && (!b.returnedAt || getLocalIsoDateFromIso(b.returnedAt) <= b.end),
    ).length;
    weeklyTrend.push({ weekLabel: label, count: matches.length, returnedOnTime: onTime });
  }

  const deptCounts = new Map<string, number>();
  for (const b of scopedBookings) {
    deptCounts.set(b.department, (deptCounts.get(b.department) || 0) + 1);
  }

  const catCounts = new Map<string, number>();
  for (const b of scopedBookings) {
    const asset = store.assets.find((a) => a.id === b.assetId);
    const cat = asset?.category || 'Other';
    catCounts.set(cat, (catCounts.get(cat) || 0) + 1);
  }

  return {
    period,
    bookingsThisMonth,
    totalBookings: scopedBookings.length,
    decidedCount: decided.length,
    returnedCount: returned.length,
    averageTatHours,
    approvalRate,
    under24hCount,
    over24hCount,
    onTimeReturnRate,
    weeklyTrend,
    byDepartment: Array.from(deptCounts.entries())
      .map(([department, count]) => ({ department, count }))
      .sort((a, b) => b.count - a.count),
    byCategory: Array.from(catCounts.entries())
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count),
  };
}

// ---------------------------------------------------------------------------
// Remote HTTP helper with seamless local fallback when VITE_API_URL is unset
// or unreachable
// ---------------------------------------------------------------------------
async function requestWithFallback<T>(
  path: string,
  init: RequestInit | undefined,
  localFallback: () => T,
): Promise<T> {
  try {
    const headers = new Headers(init?.headers);
    if (!headers.has('Content-Type') && init?.body) {
      headers.set('Content-Type', 'application/json');
    }
    if (memorySession?.token && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${memorySession.token}`);
    }

    const res = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers,
    });

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      if (!res.ok) {
        throw new ApiError(`Server error (${res.status}). Please check backend configuration.`, res.status);
      }
      throw new Error('Unexpected non-JSON API response');
    }

    const data = (await res.json()) as { error?: string; code?: string } & T;
    if (!res.ok) {
      throw new ApiError(data?.error || `Request failed (${res.status})`, res.status, data?.code);
    }
    if (!data || typeof data !== 'object') {
      throw new Error('Invalid JSON response payload');
    }
    return data;
  } catch (err) {
    if (err instanceof ApiError) {
      throw err;
    }
    // Network / unreachable API server / HTML fallback -> fall back to local store
    return localFallback();
  }
}

export const api = {
  getMode(): 'api' | 'local' {
    if (memorySession) return memorySession.mode;
    return 'api';
  },

  auth: {
    async login(
      email: string,
      password: string,
      portal: PortalType = 'user',
      phone?: string,
    ): Promise<AuthSession> {
      const cleanEmail = email.trim().toLowerCase();
      const cleanPhone = normalizePhone(phone);
      if (!cleanEmail || !password) {
        throw new ApiError('Work email and password are required.', 400);
      }
      if (cleanPhone && !isValidPhone(cleanPhone)) {
        throw new ApiError('Enter a valid phone number (at least 7 digits).', 400);
      }

      try {
        const res = await fetch(`${API_BASE}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: cleanEmail,
            password,
            portal,
            ...(cleanPhone ? { phone: cleanPhone } : {}),
          }),
        });
        const contentType = res.headers.get('content-type') || '';
        if (contentType.includes('application/json')) {
          const data = (await res.json()) as {
            error?: string;
            code?: string;
            token?: string;
            expiresAt?: string;
            user?: User;
            portal?: PortalType;
          };
          if (!res.ok) {
            throw new ApiError(data.error || 'Unable to sign in.', res.status, data.code);
          }
          if (data.token && data.user && data.expiresAt) {
            memorySession = {
              token: data.token,
              user: data.user,
              expiresAt: data.expiresAt,
              mode: 'api',
              portal: data.portal || portal,
            };
            return memorySession;
          }
        }
      } catch (err) {
        if (err instanceof ApiError) throw err;
      }

      const store = loadLocalStore();
      const user = store.users.find((u) => u.email.toLowerCase() === cleanEmail);
      if (!user || user.password !== password) {
        throw new ApiError('Invalid work email or password.', 401);
      }
      if (user.emailVerified === false) {
        throw new ApiError(
          'Email address not verified yet. Enter the 6-digit verification code sent to your email first.',
          403,
          'EMAIL_VERIFICATION_REQUIRED',
        );
      }
      if (user.approvalStatus === 'Rejected') {
        throw new ApiError(
          'This registration request was rejected by an administrator.',
          403,
          'REGISTRATION_REJECTED',
        );
      }
      if (user.approvalStatus === 'Pending' || user.status === 'Pending') {
        throw new ApiError(
          'Your account registration is awaiting administrator approval. You can sign in once an administrator approves it.',
          403,
          'ADMIN_APPROVAL_PENDING',
        );
      }
      if (user.status === 'Inactive') {
        throw new ApiError('This account has been deactivated by an administrator.', 403);
      }
      if (portal === 'admin' && user.role !== 'admin') {
        throw new ApiError(
          'This account does not have Admin Portal access. Sign in through the User Portal.',
          403,
        );
      }
      if (portal === 'user' && user.role !== 'user') {
        throw new ApiError('Administrator accounts must sign in through the Admin Portal.', 403);
      }

      if (cleanPhone) {
        user.phone = cleanPhone;
      }

      const publicUser = stripPassword(user);
      store.auditEvents.unshift({
        id: `aud-${Date.now().toString(36)}`,
        action: 'user.login',
        actorId: publicUser.id,
        actorName: publicUser.name,
        actorEmail: publicUser.email,
        targetType: 'session',
        targetId: publicUser.id,
        details: `${publicUser.name} signed in to ${portal === 'admin' ? 'Admin Portal' : 'User Portal'}${publicUser.phone ? ` (${publicUser.phone})` : ''}.`,
        createdAt: new Date().toISOString(),
      });
      saveLocalStore(store);

      memorySession = {
        token: `local-${Math.random().toString(36).slice(2)}`,
        user: publicUser,
        expiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString(),
        mode: 'local',
        portal,
      };
      return memorySession;
    },

    async getBootstrapStatus(): Promise<BootstrapStatus> {
      const data = await requestWithFallback<Partial<BootstrapStatus>>(
        '/api/auth/bootstrap-status',
        { method: 'GET' },
        () => {
          const store = loadLocalStore();
          return {
            hasAdmin: store.users.some((u) => u.role === 'admin' && u.status === 'Active'),
            hasUsers: store.users.length > 0,
            emailConfigured: false,
          };
        },
      );
      if (typeof data?.hasAdmin === 'boolean') {
        return {
          hasAdmin: data.hasAdmin,
          hasUsers: Boolean(data.hasUsers),
          emailConfigured: Boolean(data.emailConfigured),
        };
      }
      const store = loadLocalStore();
      return {
        hasAdmin: store.users.some((u) => u.role === 'admin' && u.status === 'Active'),
        hasUsers: store.users.length > 0,
        emailConfigured: false,
      };
    },

    async setupAdmin(payload: SetupAdminPayload): Promise<AuthSession> {
      const cleanName = payload.name.trim();
      const cleanServiceElement =
        payload.serviceElement?.trim() || 'Information Management, QA & QI';
      const cleanDept = payload.department.trim();
      const cleanPhone = normalizePhone(payload.phone);
      const cleanEmail = payload.email.trim().toLowerCase();
      const cleanPass = payload.password;

      if (cleanName.length < 2 || cleanDept.length < 2 || !cleanEmail.includes('@') || cleanPass.length < 6) {
        throw new ApiError(
          'Enter full name, department, valid work email, and a password of at least 6 characters.',
          400,
        );
      }
      if (cleanPhone && !isValidPhone(cleanPhone)) {
        throw new ApiError('Enter a valid phone number (at least 7 digits).', 400);
      }

      try {
        const res = await fetch(`${API_BASE}/api/auth/setup-admin`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: cleanName,
            serviceElement: cleanServiceElement,
            department: cleanDept,
            ...(cleanPhone ? { phone: cleanPhone } : {}),
            email: cleanEmail,
            password: cleanPass,
          }),
        });
        const contentType = res.headers.get('content-type') || '';
        if (contentType.includes('application/json')) {
          const data = (await res.json()) as {
            error?: string;
            token?: string;
            expiresAt?: string;
            user?: User;
            portal?: PortalType;
          };
          if (!res.ok) {
            throw new ApiError(data.error || 'Unable to set up administrator.', res.status);
          }
          if (data.token && data.user && data.expiresAt) {
            memorySession = {
              token: data.token,
              user: data.user,
              expiresAt: data.expiresAt,
              mode: 'api',
              portal: data.portal || 'admin',
            };
            return memorySession;
          }
        }
      } catch (err) {
        if (err instanceof ApiError) throw err;
      }

      const store = loadLocalStore();
      if (store.users.some((u) => u.role === 'admin' && u.status === 'Active')) {
        throw new ApiError(
          'An active administrator account already exists. Please sign in normally.',
          409,
        );
      }
      if (store.users.some((u) => u.email.toLowerCase() === cleanEmail)) {
        throw new ApiError('An account with this email already exists.', 409);
      }

      const nowIso = new Date().toISOString();
      const matchedDept = store.departments.find(
        (d) =>
          d.name.toLowerCase() === cleanDept.toLowerCase() &&
          (!payload.serviceElement ||
            d.serviceElement.toLowerCase() === cleanServiceElement.toLowerCase()),
      );

      const adminUser: LocalUserRecord = {
        id: `usr-${Date.now().toString(36)}`,
        name: cleanName,
        email: cleanEmail,
        phone: cleanPhone || undefined,
        password: cleanPass,
        role: 'admin',
        serviceElement: matchedDept?.serviceElement || cleanServiceElement,
        department: matchedDept?.name || cleanDept,
        status: 'Active',
        emailVerified: true,
        approvalStatus: 'Approved',
        registrationSource: 'system',
        avatarInitials: makeInitials(cleanName),
        createdAt: nowIso,
      };

      store.users.push(adminUser);
      if (!matchedDept) {
        store.departments.push({
          id: `dep-${Date.now().toString(36)}`,
          serviceElement: cleanServiceElement,
          name: cleanDept,
          createdAt: nowIso,
        });
      }

      const publicUser = stripPassword(adminUser);
      store.auditEvents.unshift({
        id: `aud-${Date.now().toString(36)}`,
        action: 'user.activated',
        actorId: publicUser.id,
        actorName: publicUser.name,
        actorEmail: publicUser.email,
        targetType: 'user',
        targetId: publicUser.id,
        details: `Initialized primary administrator account for ${publicUser.email} (${adminUser.department}).`,
        createdAt: nowIso,
      });
      saveLocalStore(store);

      memorySession = {
        token: `local-${Math.random().toString(36).slice(2)}`,
        user: publicUser,
        expiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString(),
        mode: 'local',
        portal: 'admin',
      };
      return memorySession;
    },

    async register(payload: RegisterPayload): Promise<RegisterResponse> {
      const cleanName = payload.name.trim();
      const cleanServiceElement = payload.serviceElement.trim();
      const cleanDept = payload.department.trim();
      const cleanPhone = normalizePhone(payload.phone);
      const cleanEmail = payload.email.trim().toLowerCase();
      if (
        cleanName.length < 2 ||
        cleanServiceElement.length < 2 ||
        cleanDept.length < 2 ||
        !cleanEmail.includes('@') ||
        payload.password.length < 6
      ) {
        throw new ApiError(
          'Enter full name, service element, department, valid work email, and a password of at least 6 characters.',
          400,
        );
      }
      if (cleanPhone && !isValidPhone(cleanPhone)) {
        throw new ApiError('Enter a valid phone number (at least 7 digits).', 400);
      }

      return requestWithFallback<RegisterResponse>(
        '/api/auth/register',
        {
          method: 'POST',
          body: JSON.stringify({
            name: cleanName,
            serviceElement: cleanServiceElement,
            department: cleanDept,
            ...(cleanPhone ? { phone: cleanPhone } : {}),
            email: cleanEmail,
            password: payload.password,
          }),
        },
        () => {
          const store = loadLocalStore();
          const matchedDept = store.departments.find(
            (d) =>
              d.serviceElement.toLowerCase() === cleanServiceElement.toLowerCase() &&
              d.name.toLowerCase() === cleanDept.toLowerCase(),
          );
          if (!matchedDept) {
            throw new ApiError(
              'Select a valid Service Element and matching Department from the hospital directory.',
              400,
            );
          }

          const existing = store.users.find((u) => u.email.toLowerCase() === cleanEmail);
          if (existing && existing.status === 'Active') {
            throw new ApiError('An active account with this email already exists.', 409);
          }

          const nowIso = new Date().toISOString();
          const otpCode = generateOtpCode();
          let userId: string;
          if (existing) {
            existing.name = cleanName;
            existing.serviceElement = matchedDept.serviceElement;
            existing.department = matchedDept.name;
            if (cleanPhone) existing.phone = cleanPhone;
            existing.password = payload.password;
            existing.status = 'Pending';
            existing.emailVerified = false;
            existing.approvalStatus = 'Pending';
            existing.registrationSource = 'self';
            existing.avatarInitials = makeInitials(cleanName);
            userId = existing.id;
          } else {
            userId = `usr-${Date.now().toString(36)}`;
            store.users.push({
              id: userId,
              name: cleanName,
              email: cleanEmail,
              phone: cleanPhone || undefined,
              password: payload.password,
              role: 'user',
              serviceElement: matchedDept.serviceElement,
              department: matchedDept.name,
              status: 'Pending',
              emailVerified: false,
              approvalStatus: 'Pending',
              registrationSource: 'self',
              avatarInitials: makeInitials(cleanName),
              createdAt: nowIso,
            });
          }

          store.otps = store.otps.filter((o) => o.email !== cleanEmail);
          store.otps.push({
            email: cleanEmail,
            otp: otpCode,
            expiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
          });

          store.auditEvents.unshift({
            id: `aud-${Date.now().toString(36)}`,
            action: 'user.registered',
            actorId: userId,
            actorName: cleanName,
            actorEmail: cleanEmail,
            targetType: 'user',
            targetId: userId,
            details: `Registered account for ${cleanEmail} (${matchedDept.serviceElement} · ${matchedDept.name}), awaiting email verification and admin approval.`,
            createdAt: nowIso,
          });
          saveLocalStore(store);

          return {
            message:
              `Account created for ${cleanEmail}. Outbound email transport is not configured yet in local preview mode; ask your administrator to configure SMTP or Resend.`,
            email: cleanEmail,
            emailSentVia: 'unconfigured',
          };
        },
      );
    },

    async resendVerification(email: string): Promise<RegisterResponse> {
      const cleanEmail = email.trim().toLowerCase();
      if (!cleanEmail || !cleanEmail.includes('@')) {
        throw new ApiError('Enter a valid registered work email address.', 400);
      }

      return requestWithFallback<RegisterResponse>(
        '/api/auth/resend-verification',
        {
          method: 'POST',
          body: JSON.stringify({ email: cleanEmail }),
        },
        () => {
          const store = loadLocalStore();
          const user = store.users.find((u) => u.email.toLowerCase() === cleanEmail);
          if (!user) {
            throw new ApiError('No pending registration found for this email address.', 404);
          }
          if (user.emailVerified !== false) {
            throw new ApiError('This email address is already verified. Sign in below.', 400);
          }
          if (user.status === 'Inactive' || user.approvalStatus === 'Rejected') {
            throw new ApiError('This account is inactive or was rejected by an administrator.', 403);
          }
          const otpCode = generateOtpCode();
          store.otps = store.otps.filter((o) => o.email !== cleanEmail);
          store.otps.push({
            email: cleanEmail,
            otp: otpCode,
            expiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
          });
          store.auditEvents.unshift({
            id: `aud-${Date.now().toString(36)}`,
            action: 'user.verification_resent',
            actorId: user.id,
            actorName: user.name,
            actorEmail: user.email,
            targetType: 'user',
            targetId: user.id,
            details: `Requested a new email verification code for ${cleanEmail}.`,
            createdAt: new Date().toISOString(),
          });
          saveLocalStore(store);
          return {
            message: `New verification code prepared for ${cleanEmail}, but outbound email transport is not configured yet on this server.`,
            email: cleanEmail,
            emailSentVia: 'unconfigured',
          };
        },
      );
    },

    async activate(email: string, otp: string, password?: string): Promise<ActivateResponse> {
      const cleanEmail = email.trim().toLowerCase();
      const cleanOtp = otp.trim();
      const cleanPass = typeof password === 'string' ? password.trim() : '';
      if (!cleanEmail || !/^\d{6}$/.test(cleanOtp)) {
        throw new ApiError('Enter a valid email and 6-digit verification code.', 400);
      }
      if (cleanPass && cleanPass.length < 6) {
        throw new ApiError('Password must be at least 6 characters.', 400);
      }

      return requestWithFallback<ActivateResponse>(
        '/api/auth/activate',
        {
          method: 'POST',
          body: JSON.stringify({
            email: cleanEmail,
            otp: cleanOtp,
            ...(cleanPass ? { password: cleanPass } : {}),
          }),
        },
        () => {
          const store = loadLocalStore();
          const otpEntry = store.otps.find((o) => o.email === cleanEmail);
          if (!otpEntry) {
            throw new ApiError('No pending verification code found for this email.', 400);
          }
          if (Date.parse(otpEntry.expiresAt) <= Date.now()) {
            store.otps = store.otps.filter((o) => o.email !== cleanEmail);
            saveLocalStore(store);
            throw new ApiError(
              'Verification code expired. Request a new code or register again.',
              400,
            );
          }
          if (otpEntry.otp !== cleanOtp) {
            throw new ApiError('Invalid verification code. Please check and try again.', 400);
          }

          const user = store.users.find((u) => u.email.toLowerCase() === cleanEmail);
          if (!user) {
            throw new ApiError('Account not found.', 404);
          }

          if (cleanPass) {
            user.password = cleanPass;
          }

          user.emailVerified = true;
          store.otps = store.otps.filter((o) => o.email !== cleanEmail);
          const nowIso = new Date().toISOString();

          if (user.approvalStatus === 'Approved') {
            user.status = 'Active';
            const publicUser = stripPassword(user);
            store.auditEvents.unshift({
              id: `aud-${Date.now().toString(36)}`,
              action: 'user.activated',
              actorId: publicUser.id,
              actorName: publicUser.name,
              actorEmail: publicUser.email,
              targetType: 'user',
              targetId: publicUser.id,
              details: `Verified email and activated invited account for ${publicUser.email}.`,
              createdAt: nowIso,
            });
            saveLocalStore(store);
            return {
              requiresAdminApproval: false,
              message: 'Email verified! Your account is now active — sign in below.',
              user: publicUser,
            };
          }

          user.status = 'Pending';
          user.approvalStatus = 'Pending';
          const publicUser = stripPassword(user);
          store.notifications.unshift({
            id: `ntf-${Date.now().toString(36)}`,
            title: 'New registration awaiting approval',
            message: `${publicUser.name} (${publicUser.email}, ${publicUser.department}) verified their email and is waiting for administrator approval.`,
            type: 'system',
            read: false,
            createdAt: nowIso,
          });
          store.auditEvents.unshift({
            id: `aud-${Date.now().toString(36)}`,
            action: 'user.activated',
            actorId: publicUser.id,
            actorName: publicUser.name,
            actorEmail: publicUser.email,
            targetType: 'user',
            targetId: publicUser.id,
            details: `Verified email for ${publicUser.email}; registration now awaits administrator approval.`,
            createdAt: nowIso,
          });
          saveLocalStore(store);

          return {
            requiresAdminApproval: true,
            message:
              'Email verified! Your registration now awaits administrator approval before you can sign in.',
            user: publicUser,
          };
        },
      );
    },

    async logout(): Promise<void> {
      if (memorySession?.mode === 'api') {
        try {
          await fetch(`${API_BASE}/api/auth/logout`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${memorySession.token}` },
          });
        } catch {
          // Always clear local session regardless of network errors
        }
      }
      memorySession = null;
    },

    getSession(): AuthSession | null {
      return memorySession;
    },
  },

  users: {
    async list(): Promise<User[]> {
      const data = await requestWithFallback<{ users: User[] }>(
        '/api/users',
        { method: 'GET' },
        () => {
          requireLocalAdmin();
          const store = loadLocalStore();
          return { users: store.users.map(stripPassword) };
        },
      );
      return Array.isArray(data?.users) ? data.users : [];
    },

    async invite(payload: InviteUserPayload): Promise<InviteUserResponse> {
      return requestWithFallback<InviteUserResponse>(
        '/api/users/invite',
        { method: 'POST', body: JSON.stringify(payload) },
        () => {
          const actor = requireLocalAdmin();
          const cleanName = payload.name.trim();
          const cleanEmail = payload.email.trim().toLowerCase();
          const cleanPhone = normalizePhone(payload.phone);
          const cleanPass = typeof payload.password === 'string' ? payload.password.trim() : '';
          const cleanServiceElement = payload.serviceElement.trim();
          const cleanDept = payload.department.trim();
          if (
            cleanName.length < 2 ||
            !cleanEmail.includes('@') ||
            cleanServiceElement.length < 2 ||
            cleanDept.length < 2
          ) {
            throw new ApiError(
              'Provide full name, valid email, role, service element, and department.',
              400,
            );
          }
          if (cleanPass && cleanPass.length < 6) {
            throw new ApiError('Initial password must be at least 6 characters.', 400);
          }
          if (cleanPhone && !isValidPhone(cleanPhone)) {
            throw new ApiError('Enter a valid phone number (at least 7 digits).', 400);
          }

          const store = loadLocalStore();
          if (store.users.some((u) => u.email.toLowerCase() === cleanEmail)) {
            throw new ApiError('A team member with that email already exists.', 409);
          }

          const matchedDept = store.departments.find(
            (d) =>
              d.serviceElement.toLowerCase() === cleanServiceElement.toLowerCase() &&
              d.name.toLowerCase() === cleanDept.toLowerCase(),
          );
          if (!matchedDept) {
            throw new ApiError(
              'Select a valid Service Element and matching Department from the hospital directory.',
              400,
            );
          }

          const nowIso = new Date().toISOString();
          const otpCode = generateOtpCode();
          const created: LocalUserRecord = {
            id: `usr-${Date.now().toString(36)}`,
            name: cleanName,
            email: cleanEmail,
            phone: cleanPhone || undefined,
            password: cleanPass || `${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
            role: payload.role === 'admin' ? 'admin' : 'user',
            serviceElement: matchedDept.serviceElement,
            department: matchedDept.name,
            status: 'Pending',
            emailVerified: false,
            approvalStatus: 'Approved',
            registrationSource: 'invited',
            avatarInitials: makeInitials(cleanName),
            createdAt: nowIso,
          };
          store.users.push(created);
          store.otps = store.otps.filter((o) => o.email !== cleanEmail);
          store.otps.push({
            email: cleanEmail,
            otp: otpCode,
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
          });
          store.auditEvents.unshift({
            id: `aud-${Date.now().toString(36)}`,
            action: 'user.invited',
            actorId: actor.id,
            actorName: actor.name,
            actorEmail: actor.email,
            targetType: 'user',
            targetId: created.id,
            details: `Invited ${created.name} (${created.email}) as ${created.role} in ${matchedDept.serviceElement} · ${matchedDept.name}; verification email sent.`,
            createdAt: nowIso,
          });
          saveLocalStore(store);
          return {
            user: stripPassword(created),
            message: `Invited ${cleanName}, but outbound email transport is not configured yet on the server (set SMTP or Resend credentials).`,
            emailSentVia: 'unconfigured',
          };
        },
      );
    },

    async resendVerification(id: string): Promise<InviteUserResponse> {
      return requestWithFallback<InviteUserResponse>(
        `/api/users/${encodeURIComponent(id)}/resend-verification`,
        { method: 'POST' },
        () => {
          const actor = requireLocalAdmin();
          const store = loadLocalStore();
          const target = store.users.find((u) => u.id === id);
          if (!target) throw new ApiError('User account not found.', 404);
          if (target.emailVerified) {
            throw new ApiError('This user has already verified their email address.', 400);
          }
          if (target.status === 'Inactive' || target.approvalStatus === 'Rejected') {
            throw new ApiError('Cannot resend verification to an inactive or rejected account.', 400);
          }

          const otpCode = generateOtpCode();
          const nowIso = new Date().toISOString();
          store.otps = store.otps.filter((o) => o.email !== target.email.toLowerCase());
          store.otps.push({
            email: target.email.toLowerCase(),
            otp: otpCode,
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
          });
          store.auditEvents.unshift({
            id: `aud-${Date.now().toString(36)}`,
            action: 'user.verification_resent',
            actorId: actor.id,
            actorName: actor.name,
            actorEmail: actor.email,
            targetType: 'user',
            targetId: target.id,
            details: `Resent email verification code to ${target.email}.`,
            createdAt: nowIso,
          });
          saveLocalStore(store);
          return {
            user: stripPassword(target),
            message: `Outbound email transport is not configured yet on the server (set SMTP or Resend credentials) to email ${target.email}.`,
            emailSentVia: 'unconfigured',
          };
        },
      );
    },

    async update(id: string, patch: UpdateUserPayload): Promise<User> {
      const data = await requestWithFallback<{ user: User }>(
        `/api/users/${encodeURIComponent(id)}`,
        { method: 'PATCH', body: JSON.stringify(patch) },
        () => {
          const actor = requireLocalAdmin();
          const store = loadLocalStore();
          const target = store.users.find((u) => u.id === id);
          if (!target) throw new ApiError('User not found.', 404);

          if (
            target.id === actor.id &&
            (patch.role === 'user' || patch.status === 'Inactive' || patch.approvalStatus === 'Rejected')
          ) {
            throw new ApiError(
              'You cannot demote or deactivate your own active administrator account.',
              400,
            );
          }

          const activeAdmins = store.users.filter((u) => u.role === 'admin' && u.status === 'Active');
          const isLastActiveAdmin =
            target.role === 'admin' && target.status === 'Active' && activeAdmins.length <= 1;

          if (
            isLastActiveAdmin &&
            (patch.role === 'user' || patch.status === 'Inactive' || patch.approvalStatus === 'Rejected')
          ) {
            throw new ApiError('At least one active administrator is required.', 400);
          }

          const changes: string[] = [];

          if (typeof patch.name === 'string') {
            const cleanName = patch.name.trim();
            if (cleanName.length < 2) {
              throw new ApiError('Full name must be at least 2 characters.', 400);
            }
            if (target.name !== cleanName) {
              target.name = cleanName;
              target.avatarInitials = makeInitials(cleanName);
              changes.push(`name=${cleanName}`);
            }
          }

          if (typeof patch.email === 'string') {
            const cleanEmail = patch.email.trim().toLowerCase();
            if (!cleanEmail.includes('@')) {
              throw new ApiError('Enter a valid work email address.', 400);
            }
            if (store.users.some((u) => u.id !== target.id && u.email.toLowerCase() === cleanEmail)) {
              throw new ApiError('Another account already uses that work email.', 409);
            }
            if (target.email !== cleanEmail) {
              target.email = cleanEmail;
              changes.push(`email=${cleanEmail}`);
            }
          }

          if (patch.phone !== undefined) {
            const cleanPhone = normalizePhone(patch.phone);
            if (cleanPhone && !isValidPhone(cleanPhone)) {
              throw new ApiError('Enter a valid phone number (at least 7 digits).', 400);
            }
            const nextPhone = cleanPhone || undefined;
            if (target.phone !== nextPhone) {
              target.phone = nextPhone;
              changes.push(`phone=${nextPhone || 'cleared'}`);
            }
          }

          if (typeof patch.password === 'string' && patch.password.trim()) {
            const cleanPass = patch.password.trim();
            if (cleanPass.length < 6) {
              throw new ApiError('Password must be at least 6 characters.', 400);
            }
            target.password = cleanPass;
            changes.push('password=reset');
          }

          if (patch.role) {
            if (target.role !== patch.role) changes.push(`role=${patch.role}`);
            target.role = patch.role;
          }

          if (patch.approvalStatus === 'Approved') {
            if (target.emailVerified === false) {
              throw new ApiError(
                'This user must verify their email address before their registration can be approved.',
                409,
              );
            }
            if (target.approvalStatus !== 'Approved') changes.push('approvalStatus=Approved');
            if (target.status !== 'Active') changes.push('status=Active');
            target.approvalStatus = 'Approved';
            target.status = 'Active';
            store.notifications.unshift({
              id: `ntf-${Date.now().toString(36)}`,
              userId: target.id,
              title: 'Account approved',
              message: `Your Uganda Martyrs Lubaga Hospital account was approved by ${actor.name}.`,
              type: 'approval',
              read: false,
              createdAt: new Date().toISOString(),
            });
          } else if (patch.approvalStatus === 'Rejected') {
            if (target.approvalStatus !== 'Rejected') changes.push('approvalStatus=Rejected');
            if (target.status !== 'Inactive') changes.push('status=Inactive');
            target.approvalStatus = 'Rejected';
            target.status = 'Inactive';
            store.otps = store.otps.filter((o) => o.email !== target.email.toLowerCase());
          } else if (patch.approvalStatus === 'Pending') {
            if (target.approvalStatus !== 'Pending') changes.push('approvalStatus=Pending');
            target.approvalStatus = 'Pending';
            target.status = 'Pending';
          }

          if (patch.status) {
            if (patch.status === 'Active' && target.emailVerified === false) {
              throw new ApiError(
                'This user must verify their email address before their account can be activated.',
                409,
              );
            }
            if (patch.status === 'Active' && target.approvalStatus !== 'Approved') {
              target.approvalStatus = 'Approved';
              changes.push('approvalStatus=Approved');
            }
            if (target.status !== patch.status) changes.push(`status=${patch.status}`);
            target.status = patch.status;
          }

          if (typeof patch.serviceElement === 'string' && patch.serviceElement.trim()) {
            const cleanSe = patch.serviceElement.trim();
            if (target.serviceElement !== cleanSe) {
              target.serviceElement = cleanSe;
              changes.push(`serviceElement=${cleanSe}`);
            }
          }

          if (typeof patch.department === 'string') {
            const cleanDept = patch.department.trim();
            if (cleanDept.length < 2) {
              throw new ApiError('Department must be at least 2 characters.', 400);
            }
            if (target.department !== cleanDept) {
              target.department = cleanDept;
              changes.push(`department=${cleanDept}`);
            }
          }

          store.auditEvents.unshift({
            id: `aud-${Date.now().toString(36)}`,
            action: 'user.updated',
            actorId: actor.id,
            actorName: actor.name,
            actorEmail: actor.email,
            targetType: 'user',
            targetId: target.id,
            details: `Updated ${target.name} (${changes.join(', ') || 'no changes'}).`,
            createdAt: new Date().toISOString(),
          });
          saveLocalStore(store);
          return { user: stripPassword(target) };
        },
      );
      return data.user;
    },

    async delete(id: string): Promise<void> {
      await requestWithFallback<{ ok: boolean; id: string }>(
        `/api/users/${encodeURIComponent(id)}`,
        { method: 'DELETE' },
        () => {
          const actor = requireLocalAdmin();
          const store = loadLocalStore();
          const idx = store.users.findIndex((u) => u.id === id);
          if (idx === -1) throw new ApiError('User account not found.', 404);

          const target = store.users[idx];
          if (target.id === actor.id) {
            throw new ApiError('You cannot delete your own active administrator account.', 400);
          }

          const activeAdmins = store.users.filter((u) => u.role === 'admin' && u.status === 'Active');
          if (target.role === 'admin' && target.status === 'Active' && activeAdmins.length <= 1) {
            throw new ApiError('Cannot delete the last active administrator account.', 400);
          }

          const holdingEquipment = store.bookings.some(
            (b) => b.requesterId === target.id && (b.status === 'Approved' || b.status === 'Issued'),
          );
          if (holdingEquipment) {
            throw new ApiError(
              'Cannot delete account while user holds approved or issued equipment reservations.',
              409,
            );
          }

          store.users.splice(idx, 1);
          store.otps = store.otps.filter((o) => o.email !== target.email.toLowerCase());
          store.notifications = store.notifications.filter((n) => n.userId !== target.id);
          store.auditEvents.unshift({
            id: `aud-${Date.now().toString(36)}`,
            action: 'user.deleted',
            actorId: actor.id,
            actorName: actor.name,
            actorEmail: actor.email,
            targetType: 'user',
            targetId: target.id,
            details: `Deleted account for ${target.name} (${target.email}, ${target.department}).`,
            createdAt: new Date().toISOString(),
          });
          saveLocalStore(store);
          return { ok: true, id: target.id };
        },
      );
    },
  },

  departments: {
    async list(): Promise<Department[]> {
      const data = await requestWithFallback<{ departments: Department[] }>(
        '/api/departments',
        { method: 'GET' },
        () => {
          const sorted = [...loadLocalStore().departments].sort(
            (a, b) => a.serviceElement.localeCompare(b.serviceElement) || a.name.localeCompare(b.name),
          );
          return { departments: sorted };
        },
      );
      return Array.isArray(data?.departments) ? data.departments : [];
    },

    async create(payload: CreateDepartmentPayload): Promise<Department> {
      const data = await requestWithFallback<{ department: Department }>(
        '/api/departments',
        { method: 'POST', body: JSON.stringify(payload) },
        () => {
          const actor = requireLocalAdmin();
          const cleanServiceElement = payload.serviceElement.trim().replace(/\s+/g, ' ');
          const cleanName = payload.name.trim().replace(/\s+/g, ' ');
          const cleanCode = payload.code?.trim()
            ? payload.code
                .trim()
                .toUpperCase()
                .replace(/[^A-Z0-9-]/g, '')
                .slice(0, 12)
            : undefined;

          if (cleanServiceElement.length < 2 || cleanServiceElement.length > 80) {
            throw new ApiError('Service Element must be between 2 and 80 characters.', 400);
          }
          if (cleanName.length < 2 || cleanName.length > 80) {
            throw new ApiError('Department name must be between 2 and 80 characters.', 400);
          }

          const store = loadLocalStore();
          if (
            store.departments.some(
              (d) =>
                d.serviceElement.toLowerCase() === cleanServiceElement.toLowerCase() &&
                d.name.toLowerCase() === cleanName.toLowerCase(),
            )
          ) {
            throw new ApiError(
              `Department "${cleanName}" already exists under "${cleanServiceElement}".`,
              409,
            );
          }

          const department: Department = {
            id: `dep-${Date.now().toString(36)}`,
            serviceElement: cleanServiceElement,
            name: cleanName,
            ...(cleanCode ? { code: cleanCode } : {}),
            createdAt: new Date().toISOString(),
          };
          store.departments.push(department);
          store.auditEvents.unshift({
            id: `aud-${Date.now().toString(36)}`,
            action: 'department.created',
            actorId: actor.id,
            actorName: actor.name,
            actorEmail: actor.email,
            targetType: 'department',
            targetId: department.id,
            details: `Added department "${department.name}" under ${department.serviceElement}${department.code ? ` (${department.code})` : ''}.`,
            createdAt: new Date().toISOString(),
          });
          saveLocalStore(store);
          return { department };
        },
      );
      return data.department;
    },

    async delete(id: string): Promise<void> {
      await requestWithFallback<{ ok: boolean; id: string }>(
        `/api/departments/${encodeURIComponent(id)}`,
        { method: 'DELETE' },
        () => {
          const actor = requireLocalAdmin();
          const store = loadLocalStore();
          const idx = store.departments.findIndex((d) => d.id === id);
          if (idx === -1) throw new ApiError('Department not found.', 404);

          const [removed] = store.departments.splice(idx, 1);
          store.auditEvents.unshift({
            id: `aud-${Date.now().toString(36)}`,
            action: 'department.deleted',
            actorId: actor.id,
            actorName: actor.name,
            actorEmail: actor.email,
            targetType: 'department',
            targetId: removed.id,
            details: `Deleted department "${removed.name}".`,
            createdAt: new Date().toISOString(),
          });
          saveLocalStore(store);
          return { ok: true, id: removed.id };
        },
      );
    },
  },

  assets: {
    async list(): Promise<Asset[]> {
      const data = await requestWithFallback<{ assets: Asset[] }>(
        '/api/assets',
        { method: 'GET' },
        () => {
          requireLocalSession();
          return { assets: loadLocalStore().assets };
        },
      );
      return Array.isArray(data?.assets) ? data.assets : [];
    },

    async create(payload: CreateAssetPayload): Promise<Asset> {
      const data = await requestWithFallback<{ asset: Asset }>(
        '/api/assets',
        { method: 'POST', body: JSON.stringify(payload) },
        () => {
          const actor = requireLocalAdmin();
          const cleanName = payload.name.trim();
          const cleanCategory = payload.category.trim();
          const cleanTag = payload.tag.trim().toUpperCase();
          const cleanLocation = payload.location.trim();

          if (!cleanName || !cleanCategory || !cleanTag || !cleanLocation) {
            throw new ApiError('Asset name, category, unique tag, and location are required.', 400);
          }

          const store = loadLocalStore();
          if (store.assets.some((a) => a.tag.toUpperCase() === cleanTag)) {
            throw new ApiError(`Asset tag ${cleanTag} already exists.`, 409);
          }

          const asset: Asset = {
            id: `ast-${Date.now().toString(36)}`,
            name: cleanName,
            category: cleanCategory,
            tag: cleanTag,
            location: cleanLocation,
            condition: payload.condition,
            icon: payload.icon,
            status: payload.status,
            serialNumber: payload.serialNumber?.trim() || undefined,
            notes: payload.notes?.trim() || undefined,
            createdAt: new Date().toISOString(),
          };
          store.assets.unshift(asset);
          store.auditEvents.unshift({
            id: `aud-${Date.now().toString(36)}`,
            action: 'asset.created',
            actorId: actor.id,
            actorName: actor.name,
            actorEmail: actor.email,
            targetType: 'asset',
            targetId: asset.id,
            details: `Added asset ${asset.name} (${asset.tag}) in ${asset.location}.`,
            createdAt: new Date().toISOString(),
          });
          saveLocalStore(store);
          return { asset };
        },
      );
      return data.asset;
    },

    async update(
      id: string,
      patch: Partial<{ status: AssetStatus; condition: Asset['condition']; location: string; notes: string }>,
    ): Promise<Asset> {
      const data = await requestWithFallback<{ asset: Asset }>(
        `/api/assets/${encodeURIComponent(id)}`,
        { method: 'PATCH', body: JSON.stringify(patch) },
        () => {
          const actor = requireLocalAdmin();
          const store = loadLocalStore();
          const asset = store.assets.find((a) => a.id === id);
          if (!asset) throw new ApiError('Asset not found.', 404);

          if (patch.status) {
            const hasIssued = store.bookings.some((b) => b.assetId === asset.id && b.status === 'Issued');
            if (patch.status === 'Available' && hasIssued) {
              throw new ApiError(
                'Cannot mark asset Available while an issued booking is still checked out.',
                409,
              );
            }
            asset.status = patch.status;
            if (patch.status !== 'Maintenance') {
              recomputeLocalAssetStatus(store, asset);
            }
          }
          if (patch.condition) asset.condition = patch.condition;
          if (patch.location?.trim()) asset.location = patch.location.trim();
          if (patch.notes !== undefined) asset.notes = patch.notes.trim();

          store.auditEvents.unshift({
            id: `aud-${Date.now().toString(36)}`,
            action: 'asset.updated',
            actorId: actor.id,
            actorName: actor.name,
            actorEmail: actor.email,
            targetType: 'asset',
            targetId: asset.id,
            details: `Updated ${asset.name} (${asset.tag}) status to ${asset.status}.`,
            createdAt: new Date().toISOString(),
          });
          saveLocalStore(store);
          return { asset };
        },
      );
      return data.asset;
    },

    async delete(id: string): Promise<void> {
      await requestWithFallback<{ ok: boolean; id: string }>(
        `/api/assets/${encodeURIComponent(id)}`,
        { method: 'DELETE' },
        () => {
          const actor = requireLocalAdmin();
          const store = loadLocalStore();
          const idx = store.assets.findIndex((a) => a.id === id);
          if (idx === -1) throw new ApiError('Asset not found.', 404);

          const asset = store.assets[idx];
          const hasBlockingBooking = store.bookings.some(
            (b) =>
              b.assetId === asset.id &&
              (b.status === 'Pending approval' ||
                b.status === 'Approved' ||
                b.status === 'Issued'),
          );
          if (hasBlockingBooking) {
            throw new ApiError(
              'Cannot delete asset while it has pending, approved, or issued bookings.',
              409,
            );
          }

          store.assets.splice(idx, 1);
          store.auditEvents.unshift({
            id: `aud-${Date.now().toString(36)}`,
            action: 'asset.deleted',
            actorId: actor.id,
            actorName: actor.name,
            actorEmail: actor.email,
            targetType: 'asset',
            targetId: asset.id,
            details: `Removed asset ${asset.name} (${asset.tag}) from inventory.`,
            createdAt: new Date().toISOString(),
          });
          saveLocalStore(store);
          return { ok: true, id: asset.id };
        },
      );
    },
  },

  bookings: {
    async list(): Promise<Booking[]> {
      const data = await requestWithFallback<{ bookings: Booking[] }>(
        '/api/bookings',
        { method: 'GET' },
        () => {
          const actor = requireLocalSession();
          const bookings = [...loadLocalStore().bookings]
            .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
            .map((b) => redactLocalBookingForUser(b, actor));
          return { bookings };
        },
      );
      return Array.isArray(data?.bookings) ? data.bookings : [];
    },

    async create(payload: CreateBookingPayload): Promise<Booking> {
      const data = await requestWithFallback<{ booking: Booking }>(
        '/api/bookings',
        { method: 'POST', body: JSON.stringify(payload) },
        () => {
          const actor = requireLocalSession();
          const cleanPurpose = payload.purpose.trim();
          const startTime =
            payload.startTime && isValidTimeStr(payload.startTime) ? payload.startTime : '08:00';
          const endTime =
            payload.endTime && isValidTimeStr(payload.endTime) ? payload.endTime : '17:00';

          if (!payload.assetId || !isValidIsoDate(payload.start) || !isValidIsoDate(payload.end)) {
            throw new ApiError('Select an asset and valid start and return dates.', 400);
          }
          if (payload.startTime && !isValidTimeStr(payload.startTime)) {
            throw new ApiError('Provide a valid start time (HH:MM).', 400);
          }
          if (payload.endTime && !isValidTimeStr(payload.endTime)) {
            throw new ApiError('Provide a valid return time (HH:MM).', 400);
          }
          if (toWindowMs(payload.end, endTime, '17:00') <= toWindowMs(payload.start, startTime, '08:00')) {
            throw new ApiError('Return date & time must be after the start date & time.', 400);
          }
          if (cleanPurpose.length < 3) {
            throw new ApiError('Purpose must be at least 3 characters.', 400);
          }

          const store = loadLocalStore();
          const asset = store.assets.find((a) => a.id === payload.assetId);
          if (!asset) throw new ApiError('Selected asset was not found.', 404);
          if (asset.status === 'Maintenance') {
            throw new ApiError(`${asset.name} is under maintenance and cannot be booked.`, 409);
          }

          const conflict = store.bookings.find(
            (b) =>
              b.assetId === asset.id &&
              CONFIRMED_BOOKING_STATUSES.includes(b.status) &&
              bookingWindowsOverlap(
                payload.start,
                startTime,
                payload.end,
                endTime,
                b.start,
                b.startTime,
                b.end,
                b.endTime,
              ),
          );
          if (conflict) {
            throw new ApiError(
              `Schedule conflict with ${conflict.id} (${conflict.start} ${conflict.startTime || '08:00'} to ${conflict.end} ${conflict.endTime || '17:00'}, ${conflict.status}).`,
              409,
            );
          }

          const maxBookingNum = store.bookings.reduce((max, b) => {
            const match = /^BK-(\d+)$/.exec(b.id);
            return match ? Math.max(max, Number(match[1])) : max;
          }, 1000);

          const requestedDept = payload.department?.trim() || '';
          const matchedDept = requestedDept
            ? store.departments.find((d) => d.name.toLowerCase() === requestedDept.toLowerCase())
            : undefined;

          const booking: Booking = {
            id: `BK-${maxBookingNum + 1}`,
            assetId: asset.id,
            assetName: asset.name,
            assetTag: asset.tag,
            requesterId: actor.id,
            requesterName: actor.name,
            requesterEmail: actor.email,
            requesterPhone: actor.phone,
            department: matchedDept?.name || actor.department,
            start: payload.start,
            startTime,
            end: payload.end,
            endTime,
            purpose: cleanPurpose,
            status: 'Pending approval',
            notes: payload.notes?.trim() || undefined,
            createdAt: new Date().toISOString(),
          };
          store.bookings.unshift(booking);
          store.notifications.unshift({
            id: `ntf-${Date.now().toString(36)}`,
            title: 'New booking awaits approval',
            message: `${actor.name} requested ${asset.name} (${booking.id}) for ${payload.start} ${startTime}–${endTime}.`,
            type: 'booking',
            read: false,
            createdAt: booking.createdAt,
            relatedBookingId: booking.id,
          });
          store.auditEvents.unshift({
            id: `aud-${Date.now().toString(36)}`,
            action: 'booking.created',
            actorId: actor.id,
            actorName: actor.name,
            actorEmail: actor.email,
            targetType: 'booking',
            targetId: booking.id,
            details: `Requested ${asset.name} (${asset.tag}) from ${payload.start} ${startTime} to ${payload.end} ${endTime}.`,
            createdAt: booking.createdAt,
          });
          saveLocalStore(store);
          return { booking };
        },
      );
      return data.booking;
    },

    async updateStatus(
      id: string,
      status: BookingStatus,
      remarks?: string,
    ): Promise<{ booking: Booking; asset?: Asset }> {
      return requestWithFallback<{ booking: Booking; asset?: Asset }>(
        `/api/bookings/${encodeURIComponent(id)}/status`,
        { method: 'PATCH', body: JSON.stringify({ status, remarks, notes: remarks }) },
        () => {
          const actor = requireLocalSession();
          const store = loadLocalStore();
          const booking = store.bookings.find((b) => b.id === id);
          if (!booking) throw new ApiError('Booking not found.', 404);

          const allowedTransitions: Record<BookingStatus, BookingStatus[]> = {
            'Pending approval': ['Approved', 'Rejected'],
            Approved: ['Issued', 'Rejected'],
            Issued: ['Returned'],
            Returned: [],
            Rejected: [],
          };
          if (!allowedTransitions[booking.status].includes(status)) {
            throw new ApiError(`Cannot change status from ${booking.status} to ${status}.`, 400);
          }

          const isAdmin = actor.role === 'admin';
          const isRequester = booking.requesterId === actor.id;
          if (status === 'Returned') {
            if (!isAdmin && !isRequester) {
              throw new ApiError('Only an administrator or requester can mark an asset returned.', 403);
            }
          } else if (!isAdmin) {
            throw new ApiError('Administrator access required for booking approvals and checkouts.', 403);
          }

          if (status === 'Approved') {
            const conflict = store.bookings.find(
              (b) =>
                b.id !== booking.id &&
                b.assetId === booking.assetId &&
                CONFIRMED_BOOKING_STATUSES.includes(b.status) &&
                bookingWindowsOverlap(
                  booking.start,
                  booking.startTime,
                  booking.end,
                  booking.endTime,
                  b.start,
                  b.startTime,
                  b.end,
                  b.endTime,
                ),
            );
            if (conflict) {
              throw new ApiError(
                `Cannot approve: overlaps ${conflict.id} (${conflict.start} ${conflict.startTime || '08:00'} to ${conflict.end} ${conflict.endTime || '17:00'}, ${conflict.status}).`,
                409,
              );
            }
          }

          const cleanRemarks = remarks?.trim() || '';
          const prevStatus = booking.status;
          const nowIso = new Date().toISOString();
          booking.status = status;
          booking.decisionBy = actor.name;

          if (status === 'Returned') {
            if (cleanRemarks) booking.returnRemarks = cleanRemarks;
            booking.returnedAt = nowIso;
          } else {
            if (cleanRemarks) booking.notes = cleanRemarks;
            if (status === 'Approved') booking.approvedAt = nowIso;
            if (status === 'Issued') booking.issuedAt = nowIso;
            if (status === 'Rejected') booking.rejectedAt = nowIso;
          }

          const asset = store.assets.find((a) => a.id === booking.assetId);
          if (asset) {
            recomputeLocalAssetStatus(store, asset);
          }

          const targetUserId =
            status === 'Returned' && booking.requesterId === actor.id
              ? undefined
              : booking.requesterId;

          store.notifications.unshift({
            id: `ntf-${Date.now().toString(36)}`,
            ...(targetUserId ? { userId: targetUserId } : {}),
            title: `Booking ${status.toLowerCase()}`,
            message: `${booking.assetName} (${booking.id}) updated to ${status} by ${actor.name}${cleanRemarks ? ` — "${cleanRemarks}"` : '.'}`,
            type: status === 'Returned' ? 'return' : 'approval',
            read: false,
            createdAt: nowIso,
            relatedBookingId: booking.id,
          });
          store.auditEvents.unshift({
            id: `aud-${Date.now().toString(36)}`,
            action: 'booking.status_changed',
            actorId: actor.id,
            actorName: actor.name,
            actorEmail: actor.email,
            targetType: 'booking',
            targetId: booking.id,
            details: `Changed ${booking.id} (${booking.assetTag}) from ${prevStatus} to ${status}${cleanRemarks ? ` · Remarks: ${cleanRemarks}` : '.'}`,
            createdAt: nowIso,
          });
          saveLocalStore(store);
          return { booking, asset };
        },
      );
    },
  },

  notifications: {
    async list(): Promise<AppNotification[]> {
      const data = await requestWithFallback<{ notifications: AppNotification[] }>(
        '/api/notifications',
        { method: 'GET' },
        () => {
          const actor = requireLocalSession();
          const list = [...loadLocalStore().notifications]
            .filter((n) => canAccessLocalNotification(actor, n))
            .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
          return { notifications: list };
        },
      );
      return Array.isArray(data?.notifications) ? data.notifications : [];
    },

    async markRead(id: string): Promise<AppNotification> {
      const data = await requestWithFallback<{ notification: AppNotification }>(
        `/api/notifications/${encodeURIComponent(id)}/read`,
        { method: 'PATCH' },
        () => {
          const actor = requireLocalSession();
          const store = loadLocalStore();
          const item = store.notifications.find((n) => n.id === id);
          if (!item) throw new ApiError('Notification not found.', 404);
          if (!canAccessLocalNotification(actor, item)) {
            throw new ApiError('You are not allowed to update this notification.', 403);
          }
          item.read = true;
          saveLocalStore(store);
          return { notification: item };
        },
      );
      return data.notification;
    },

    async markAllRead(): Promise<void> {
      await requestWithFallback<{ ok: boolean }>(
        '/api/notifications/read-all',
        { method: 'PATCH' },
        () => {
          const actor = requireLocalSession();
          const store = loadLocalStore();
          for (const item of store.notifications) {
            if (canAccessLocalNotification(actor, item)) {
              item.read = true;
            }
          }
          saveLocalStore(store);
          return { ok: true };
        },
      );
    },
  },

  auditEvents: {
    async list(): Promise<AuditEvent[]> {
      const data = await requestWithFallback<{ auditEvents: AuditEvent[] }>(
        '/api/audit-events',
        { method: 'GET' },
        () => {
          requireLocalAdmin();
          const list = [...loadLocalStore().auditEvents].sort(
            (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
          );
          return { auditEvents: list };
        },
      );
      return Array.isArray(data?.auditEvents) ? data.auditEvents : [];
    },
  },

  reports: {
    async getSummary(period: '8w' | 'all'): Promise<ReportSummary> {
      const data = await requestWithFallback<{ report: ReportSummary }>(
        `/api/reports?period=${period}`,
        { method: 'GET' },
        () => {
          requireLocalAdmin();
          return { report: computeLocalReport(loadLocalStore(), period) };
        },
      );
      return data.report;
    },
  },

  adminEmail: {
    async getStatus(): Promise<EmailStatusResponse> {
      return requestWithFallback<EmailStatusResponse>(
        '/api/admin/email-status',
        { method: 'GET' },
        () => {
          requireLocalAdmin();
          return {
            configured: false,
            channel: 'unconfigured',
            smtpHost: 'mail.lubagahospital.org',
            smtpPort: 465,
            smtpSecure: true,
            fromAddress: 'Uganda Martyrs Lubaga Hospital <customercare@lubagahospital.org>',
            userConfigured: false,
            passConfigured: false,
            resendConfigured: false,
          };
        },
      );
    },

    async sendTest(to: string): Promise<EmailTestResponse> {
      return requestWithFallback<EmailTestResponse>(
        '/api/admin/email-test',
        {
          method: 'POST',
          body: JSON.stringify({ to }),
        },
        () => {
          requireLocalAdmin();
          throw new ApiError(
            'Email delivery test requires the backend server with SMTP_USER and SMTP_PASS (or RESEND_API_KEY).',
            400,
          );
        },
      );
    },
  },
};
