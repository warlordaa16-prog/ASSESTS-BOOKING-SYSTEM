import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';

// ---------------------------------------------------------------------------
// Manual .env loader (no external dotenv dependency required)
// ---------------------------------------------------------------------------
function loadEnvFile(): void {
  const envPath = path.resolve(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) {
    return;
  }
  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = value;
    }
  }
}

loadEnvFile();

// ---------------------------------------------------------------------------
// Domain Types
// ---------------------------------------------------------------------------
export type UserRole = 'admin' | 'user';
export type UserStatus = 'Active' | 'Pending' | 'Inactive';
export type AssetStatus = 'Available' | 'Reserved' | 'In use' | 'Maintenance';
export type AssetCondition = 'Excellent' | 'Good' | 'Fair';
export type AssetIcon =
  | 'laptop'
  | 'camera'
  | 'projector'
  | 'audio'
  | 'kit'
  | 'tablet'
  | 'drone'
  | 'monitor';
export type BookingStatus =
  | 'Pending approval'
  | 'Approved'
  | 'Issued'
  | 'Returned'
  | 'Rejected';

export interface StoredUser {
  id: string;
  name: string;
  email: string;
  phone?: string;
  passwordHash: string;
  role: UserRole;
  department: string;
  status: UserStatus;
  avatarInitials: string;
  createdAt: string;
}

export type PublicUser = Omit<StoredUser, 'passwordHash'>;

export interface StoredSession {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: string;
  createdAt: string;
}

export interface StoredOtp {
  email: string;
  otpHash: string;
  expiresAt: string;
  createdAt: string;
}

export interface AssetRecord {
  id: string;
  name: string;
  category: string;
  tag: string;
  location: string;
  condition: AssetCondition;
  icon: AssetIcon;
  status: AssetStatus;
  serialNumber?: string;
  notes?: string;
  createdAt: string;
}

export interface BookingRecord {
  id: string;
  assetId: string;
  assetName: string;
  assetTag: string;
  requesterId: string;
  requesterName: string;
  requesterEmail: string;
  requesterPhone?: string;
  department: string;
  start: string;
  startTime?: string;
  end: string;
  endTime?: string;
  purpose: string;
  status: BookingStatus;
  notes?: string;
  returnRemarks?: string;
  createdAt: string;
  approvedAt?: string;
  issuedAt?: string;
  returnedAt?: string;
  rejectedAt?: string;
  decisionBy?: string;
}

export interface NotificationRecord {
  id: string;
  userId?: string;
  title: string;
  message: string;
  type: 'booking' | 'approval' | 'return' | 'system';
  read: boolean;
  createdAt: string;
  relatedBookingId?: string;
}

export interface DepartmentRecord {
  id: string;
  name: string;
  code?: string;
  createdAt: string;
}

export interface AuditEventRecord {
  id: string;
  action:
    | 'user.login'
    | 'user.registered'
    | 'user.activated'
    | 'user.invited'
    | 'user.updated'
    | 'user.deleted'
    | 'department.created'
    | 'department.deleted'
    | 'asset.created'
    | 'asset.updated'
    | 'asset.deleted'
    | 'booking.created'
    | 'booking.status_changed';
  actorId: string;
  actorName: string;
  actorEmail: string;
  targetType: 'user' | 'asset' | 'booking' | 'session' | 'department';
  targetId: string;
  details: string;
  createdAt: string;
}

interface DataStore {
  users: StoredUser[];
  departments: DepartmentRecord[];
  sessions: StoredSession[];
  otps: StoredOtp[];
  assets: AssetRecord[];
  bookings: BookingRecord[];
  notifications: NotificationRecord[];
  auditEvents: AuditEventRecord[];
}

interface AuthenticatedRequest extends Request {
  user?: PublicUser;
  sessionTokenHash?: string;
}

// ---------------------------------------------------------------------------
// Security & Date Helpers
// ---------------------------------------------------------------------------
const DEV_OTP_CODE = '482910';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const OTP_TTL_MS = 15 * 60 * 1000;
const CONFIRMED_BOOKING_STATUSES: BookingStatus[] = ['Approved', 'Issued'];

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

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const expected = Buffer.from(keyHex, 'hex');
  const actual = crypto.scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function makeInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'AF';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function sanitizeUser(user: StoredUser): PublicUser {
  const { passwordHash: _ignored, ...rest } = user;
  return rest;
}

function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed);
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

// ---------------------------------------------------------------------------
// Store Persistence & Seed Data (cleanly abstracted for future SQL swap)
// ---------------------------------------------------------------------------
function resolveDataDir(customDir?: string): string {
  const baseRoot = process.cwd();
  const target = customDir || process.env.DATA_DIR || path.join('server', 'data');
  return path.isAbsolute(target) ? path.resolve(target) : path.resolve(baseRoot, target);
}

function createDefaultAdminUser(): StoredUser {
  return {
    id: 'usr-ict-admin',
    name: 'ICT Support Admin',
    email: 'ict@support.org',
    passwordHash: hashPassword('HNITAdmin'),
    role: 'admin',
    department: 'ICT Support',
    status: 'Active',
    avatarInitials: 'IS',
    createdAt: new Date().toISOString(),
  };
}

function createSeedStore(): DataStore {
  return {
    users: [createDefaultAdminUser()],
    departments: [],
    sessions: [],
    otps: [],
    assets: [],
    bookings: [],
    notifications: [],
    auditEvents: [],
  };
}

class StoreRepository {
  private readonly storePath: string;
  private cache: DataStore | null = null;

  constructor(dataDir?: string) {
    const resolvedDir = resolveDataDir(dataDir);
    fs.mkdirSync(resolvedDir, { recursive: true });
    this.storePath = path.join(resolvedDir, 'store.json');
    this.ensureInitialized();
  }

  private ensureInitialized(): void {
    if (!fs.existsSync(this.storePath)) {
      const seeded = createSeedStore();
      this.writeAtomic(seeded);
      this.cache = seeded;
      return;
    }
    this.load();
  }

  private writeAtomic(data: DataStore): void {
    const tmpPath = `${this.storePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.storePath);
  }

  load(): DataStore {
    if (this.cache) return this.cache;
    const raw = fs.readFileSync(this.storePath, 'utf8');
    const parsed = JSON.parse(raw) as DataStore;
    let mutated = false;
    if (!Array.isArray(parsed.departments)) {
      parsed.departments = [];
      mutated = true;
    }
    if (!Array.isArray(parsed.users) || parsed.users.length === 0) {
      parsed.users = [createDefaultAdminUser()];
      mutated = true;
    }
    if (mutated) {
      this.writeAtomic(parsed);
    }
    this.cache = parsed;
    return this.cache;
  }

  save(data: DataStore): void {
    this.cache = data;
    this.writeAtomic(data);
  }

  getStorePath(): string {
    return this.storePath;
  }
}

// ---------------------------------------------------------------------------
// Express App Factory
// ---------------------------------------------------------------------------
export function createApp(options?: { dataDir?: string }): express.Express {
  const repo = new StoreRepository(options?.dataDir);
  const app = express();
  const isProd = process.env.NODE_ENV === 'production';

  const allowedOrigins = new Set<string>(
    [
      'http://localhost:3000',
      'http://127.0.0.1:3000',
      'http://localhost:5173',
      'http://127.0.0.1:5173',
      ...(process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',').map((s) => s.trim()) : []),
      ...(process.env.APP_URL ? [process.env.APP_URL.trim()] : []),
    ].filter(Boolean),
  );

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.has(origin)) {
          callback(null, true);
          return;
        }
        callback(new Error('Origin not allowed by CORS'));
      },
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    }),
  );

  app.use(express.json({ limit: '1mb' }));

  // Clean data-access helpers
  const appendAudit = (
    store: DataStore,
    event: Omit<AuditEventRecord, 'id' | 'createdAt'>,
  ): void => {
    store.auditEvents.unshift({
      ...event,
      id: `aud-${crypto.randomUUID().slice(0, 8)}`,
      createdAt: new Date().toISOString(),
    });
  };

  const createSessionForUser = (store: DataStore, user: StoredUser) => {
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = sha256(rawToken);
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
    const nowIso = new Date().toISOString();

    // Prune expired sessions opportunistically
    store.sessions = store.sessions.filter((s) => Date.parse(s.expiresAt) > Date.now());
    store.sessions.push({
      id: `ses-${crypto.randomUUID().slice(0, 8)}`,
      userId: user.id,
      tokenHash,
      expiresAt,
      createdAt: nowIso,
    });

    return { token: rawToken, expiresAt };
  };

  const recomputeAssetStatus = (store: DataStore, asset: AssetRecord): void => {
    if (asset.status === 'Maintenance') return;
    const activeForAsset = store.bookings.filter((b) => b.assetId === asset.id);
    if (activeForAsset.some((b) => b.status === 'Issued')) {
      asset.status = 'In use';
    } else if (activeForAsset.some((b) => b.status === 'Approved')) {
      asset.status = 'Reserved';
    } else {
      asset.status = 'Available';
    }
  };

  const canAccessNotification = (user: PublicUser, item: NotificationRecord): boolean => {
    if (user.role === 'admin') {
      return !item.userId || item.userId === user.id;
    }
    return item.userId === user.id;
  };

  const redactBookingForUser = (booking: BookingRecord, user: PublicUser): BookingRecord => {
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
  };

  // Auth middleware
  const requireAuth = (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      res.status(401).json({ error: 'Invalid bearer token' });
      return;
    }

    const tokenHash = sha256(token);
    const store = repo.load();
    const session = store.sessions.find((s) => s.tokenHash === tokenHash);
    if (!session || Date.parse(session.expiresAt) <= Date.now()) {
      res.status(401).json({ error: 'Session expired or invalid' });
      return;
    }

    const user = store.users.find((u) => u.id === session.userId);
    if (!user || user.status !== 'Active') {
      res.status(401).json({ error: 'User account is not active' });
      return;
    }

    req.user = sanitizeUser(user);
    req.sessionTokenHash = tokenHash;
    next();
  };

  const requireAdmin = (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (req.user.role !== 'admin') {
      res.status(403).json({ error: 'Administrator access required' });
      return;
    }
    next();
  };

  // -------------------------------------------------------------------------
  // Health
  // -------------------------------------------------------------------------
  app.get('/api/health', (_req: Request, res: Response) => {
    const store = repo.load();
    res.json({
      status: 'ok',
      service: 'assetflow-api',
      timestamp: new Date().toISOString(),
      counts: {
        users: store.users.length,
        assets: store.assets.length,
        bookings: store.bookings.length,
      },
    });
  });

  // -------------------------------------------------------------------------
  // Authentication, First-Run Setup & OTP Activation
  // -------------------------------------------------------------------------
  app.get('/api/auth/bootstrap-status', (_req: Request, res: Response) => {
    const store = repo.load();
    res.json({
      hasAdmin: store.users.some((u) => u.role === 'admin' && u.status === 'Active'),
      hasUsers: store.users.length > 0,
    });
  });

  app.post('/api/auth/setup-admin', (req: Request, res: Response) => {
    const { name, department, phone, email, password } = req.body as Partial<{
      name: string;
      department: string;
      phone: string;
      email: string;
      password: string;
    }>;

    const store = repo.load();
    if (store.users.some((u) => u.role === 'admin' && u.status === 'Active')) {
      res.status(409).json({
        error: 'An administrator account already exists. Please sign in or ask an existing admin to invite you.',
      });
      return;
    }

    const cleanName = typeof name === 'string' ? name.trim() : '';
    const cleanDept = typeof department === 'string' ? department.trim() : '';
    const cleanPhone = normalizePhone(phone);
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const cleanPass = typeof password === 'string' ? password : '';

    if (cleanName.length < 2 || cleanDept.length < 2 || !cleanEmail.includes('@') || cleanPass.length < 6) {
      res.status(400).json({
        error: 'Provide full name, department, valid work email, and a password of at least 6 characters.',
      });
      return;
    }
    if (cleanPhone && !isValidPhone(cleanPhone)) {
      res.status(400).json({ error: 'Enter a valid contact phone number (at least 7 digits).' });
      return;
    }
    if (store.users.some((u) => u.email.toLowerCase() === cleanEmail)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const adminUser: StoredUser = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      name: cleanName,
      email: cleanEmail,
      phone: cleanPhone || undefined,
      passwordHash: hashPassword(cleanPass),
      role: 'admin',
      department: cleanDept,
      status: 'Active',
      avatarInitials: makeInitials(cleanName),
      createdAt: nowIso,
    };

    store.users.push(adminUser);
    if (!store.departments.some((d) => d.name.toLowerCase() === cleanDept.toLowerCase())) {
      store.departments.push({
        id: `dep-${crypto.randomUUID().slice(0, 8)}`,
        name: cleanDept,
        createdAt: nowIso,
      });
    }

    const session = createSessionForUser(store, adminUser);
    appendAudit(store, {
      action: 'user.activated',
      actorId: adminUser.id,
      actorName: adminUser.name,
      actorEmail: adminUser.email,
      targetType: 'user',
      targetId: adminUser.id,
      details: `Initialized primary administrator account for ${adminUser.email} (${cleanDept}).`,
    });

    repo.save(store);
    res.status(201).json({
      token: session.token,
      expiresAt: session.expiresAt,
      user: sanitizeUser(adminUser),
      portal: 'admin',
    });
  });

  app.post('/api/auth/register', (req: Request, res: Response) => {
    const { name, department, phone, email, password } = req.body as Partial<{
      name: string;
      department: string;
      phone: string;
      email: string;
      password: string;
    }>;

    const cleanName = typeof name === 'string' ? name.trim() : '';
    const cleanDept = typeof department === 'string' ? department.trim() : '';
    const cleanPhone = normalizePhone(phone);
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const cleanPass = typeof password === 'string' ? password : '';

    if (cleanName.length < 2 || cleanDept.length < 2 || !cleanEmail.includes('@') || cleanPass.length < 6) {
      res.status(400).json({
        error: 'Provide full name, department, valid work email, and a password of at least 6 characters.',
      });
      return;
    }
    if (cleanPhone && !isValidPhone(cleanPhone)) {
      res.status(400).json({ error: 'Enter a valid contact phone number (at least 7 digits).' });
      return;
    }

    const store = repo.load();
    const existing = store.users.find((u) => u.email.toLowerCase() === cleanEmail);
    if (existing && existing.status === 'Active') {
      res.status(409).json({ error: 'An active account with this email already exists.' });
      return;
    }

    const otpCode = isProd ? String(crypto.randomInt(100000, 1000000)) : DEV_OTP_CODE;
    const passwordHash = hashPassword(cleanPass);
    const nowIso = new Date().toISOString();

    let userId: string;
    if (existing) {
      existing.name = cleanName;
      existing.department = cleanDept;
      if (cleanPhone) existing.phone = cleanPhone;
      existing.passwordHash = passwordHash;
      existing.status = 'Pending';
      existing.avatarInitials = makeInitials(cleanName);
      userId = existing.id;
    } else {
      userId = `usr-${crypto.randomUUID().slice(0, 8)}`;
      store.users.push({
        id: userId,
        name: cleanName,
        email: cleanEmail,
        phone: cleanPhone || undefined,
        passwordHash,
        role: 'user',
        department: cleanDept,
        status: 'Pending',
        avatarInitials: makeInitials(cleanName),
        createdAt: nowIso,
      });
    }

    store.otps = store.otps.filter((o) => o.email !== cleanEmail);
    store.otps.push({
      email: cleanEmail,
      otpHash: sha256(otpCode),
      expiresAt: new Date(Date.now() + OTP_TTL_MS).toISOString(),
      createdAt: nowIso,
    });

    appendAudit(store, {
      action: 'user.registered',
      actorId: userId,
      actorName: cleanName,
      actorEmail: cleanEmail,
      targetType: 'user',
      targetId: userId,
      details: `Registered account for ${cleanEmail} (${cleanDept}), awaiting OTP activation.`,
    });

    repo.save(store);

    res.status(201).json({
      message: 'Verification code generated. Enter the 6-digit OTP to activate your workspace account.',
      email: cleanEmail,
      ...(!process.env.SMTP_HOST ? { devOtp: otpCode } : isProd ? {} : { devOtp: otpCode }),
    });
  });

  app.post('/api/auth/activate', (req: Request, res: Response) => {
    const { email, otp } = req.body as Partial<{ email: string; otp: string }>;
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const cleanOtp = typeof otp === 'string' ? otp.trim() : '';

    if (!cleanEmail || !/^\d{6}$/.test(cleanOtp)) {
      res.status(400).json({ error: 'Enter a valid email and 6-digit verification code.' });
      return;
    }

    const store = repo.load();
    const otpEntry = store.otps.find((o) => o.email === cleanEmail);
    if (!otpEntry) {
      res.status(400).json({ error: 'No pending verification code found for this email.' });
      return;
    }

    if (Date.parse(otpEntry.expiresAt) <= Date.now()) {
      store.otps = store.otps.filter((o) => o.email !== cleanEmail);
      repo.save(store);
      res.status(400).json({ error: 'Verification code has expired. Please register again.' });
      return;
    }

    if (otpEntry.otpHash !== sha256(cleanOtp)) {
      res.status(400).json({ error: 'Invalid verification code. Please check and try again.' });
      return;
    }

    const user = store.users.find((u) => u.email.toLowerCase() === cleanEmail);
    if (!user) {
      res.status(404).json({ error: 'User account not found.' });
      return;
    }

    user.status = 'Active';
    store.otps = store.otps.filter((o) => o.email !== cleanEmail);
    const session = createSessionForUser(store, user);

    appendAudit(store, {
      action: 'user.activated',
      actorId: user.id,
      actorName: user.name,
      actorEmail: user.email,
      targetType: 'user',
      targetId: user.id,
      details: `Activated workspace access for ${user.email} via 6-digit OTP.`,
    });

    repo.save(store);
    res.json({
      token: session.token,
      expiresAt: session.expiresAt,
      user: sanitizeUser(user),
    });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const { email, password, portal, phone } = req.body as Partial<{
      email: string;
      password: string;
      portal: 'admin' | 'user';
      phone: string;
    }>;
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const cleanPassword = typeof password === 'string' ? password : '';
    const cleanPhone = normalizePhone(phone);

    if (!cleanEmail || !cleanPassword) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }
    if (cleanPhone && !isValidPhone(cleanPhone)) {
      res.status(400).json({ error: 'Enter a valid phone number (at least 7 digits).' });
      return;
    }

    const store = repo.load();
    const user = store.users.find((u) => u.email.toLowerCase() === cleanEmail);
    if (!user || !verifyPassword(cleanPassword, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid work email or password.' });
      return;
    }

    if (user.status === 'Pending') {
      res.status(403).json({ error: 'Account pending OTP activation. Verify your 6-digit code first.' });
      return;
    }
    if (user.status === 'Inactive') {
      res.status(403).json({ error: 'This account has been deactivated by an administrator.' });
      return;
    }

    if (portal === 'admin' && user.role !== 'admin') {
      res.status(403).json({
        error: 'This account does not have Admin Portal access. Sign in through the User Portal.',
      });
      return;
    }
    if (portal === 'user' && user.role !== 'user') {
      res.status(403).json({
        error: 'Administrator accounts must sign in through the Admin Portal.',
      });
      return;
    }

    if (cleanPhone) {
      user.phone = cleanPhone;
    }

    const session = createSessionForUser(store, user);
    const activePortal = portal || (user.role === 'admin' ? 'admin' : 'user');
    appendAudit(store, {
      action: 'user.login',
      actorId: user.id,
      actorName: user.name,
      actorEmail: user.email,
      targetType: 'session',
      targetId: user.id,
      details: `${user.name} signed in to ${activePortal === 'admin' ? 'Admin Portal' : 'User Portal'}${user.phone ? ` (${user.phone})` : ''}.`,
    });

    repo.save(store);
    res.json({
      token: session.token,
      expiresAt: session.expiresAt,
      user: sanitizeUser(user),
      portal: activePortal,
    });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const store = repo.load();
    store.sessions = store.sessions.filter((s) => s.tokenHash !== req.sessionTokenHash);
    repo.save(store);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ user: req.user });
  });

  // -------------------------------------------------------------------------
  // Users & Access
  // -------------------------------------------------------------------------
  app.get('/api/users', requireAuth, requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    const store = repo.load();
    res.json({ users: store.users.map(sanitizeUser) });
  });

  app.post('/api/users/invite', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const { name, email, phone, password, role, department } = req.body as Partial<{
      name: string;
      email: string;
      phone: string;
      password: string;
      role: UserRole;
      department: string;
    }>;

    const cleanName = typeof name === 'string' ? name.trim() : '';
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const cleanPhone = normalizePhone(phone);
    const cleanPass = typeof password === 'string' ? password.trim() : '';
    const cleanDept = typeof department === 'string' ? department.trim() : '';
    const cleanRole: UserRole = role === 'admin' ? 'admin' : 'user';

    if (cleanName.length < 2 || !cleanEmail.includes('@') || cleanDept.length < 2) {
      res.status(400).json({ error: 'Provide full name, valid email, role, and department.' });
      return;
    }
    if (cleanPass && cleanPass.length < 6) {
      res.status(400).json({ error: 'Initial password must be at least 6 characters.' });
      return;
    }
    if (cleanPhone && !isValidPhone(cleanPhone)) {
      res.status(400).json({ error: 'Enter a valid phone number (at least 7 digits).' });
      return;
    }

    const store = repo.load();
    if (store.users.some((u) => u.email.toLowerCase() === cleanEmail)) {
      res.status(409).json({ error: 'A team member with that email already exists.' });
      return;
    }

    const secretToHash = cleanPass || crypto.randomBytes(16).toString('hex');
    const created: StoredUser = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      name: cleanName,
      email: cleanEmail,
      phone: cleanPhone || undefined,
      passwordHash: hashPassword(secretToHash),
      role: cleanRole,
      department: cleanDept,
      status: 'Active',
      avatarInitials: makeInitials(cleanName),
      createdAt: new Date().toISOString(),
    };

    store.users.push(created);
    appendAudit(store, {
      action: 'user.invited',
      actorId: req.user!.id,
      actorName: req.user!.name,
      actorEmail: req.user!.email,
      targetType: 'user',
      targetId: created.id,
      details: `Invited ${created.name} (${created.email}) as ${created.role} in ${created.department}.`,
    });

    repo.save(store);
    res.status(201).json({ user: sanitizeUser(created) });
  });

  // -------------------------------------------------------------------------
  // Departments
  // -------------------------------------------------------------------------
  app.get('/api/departments', (_req: Request, res: Response) => {
    const store = repo.load();
    const sorted = [...store.departments].sort((a, b) => a.name.localeCompare(b.name));
    res.json({ departments: sorted });
  });

  app.post('/api/departments', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const { name, code } = req.body as Partial<{ name: string; code: string }>;
    const cleanName = typeof name === 'string' ? name.trim().replace(/\s+/g, ' ') : '';
    const cleanCode =
      typeof code === 'string' && code.trim()
        ? code.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 12)
        : undefined;

    if (cleanName.length < 2 || cleanName.length > 80) {
      res.status(400).json({ error: 'Department name must be between 2 and 80 characters.' });
      return;
    }

    const store = repo.load();
    if (store.departments.some((d) => d.name.toLowerCase() === cleanName.toLowerCase())) {
      res.status(409).json({ error: `Department "${cleanName}" already exists.` });
      return;
    }

    const department: DepartmentRecord = {
      id: `dep-${crypto.randomUUID().slice(0, 8)}`,
      name: cleanName,
      ...(cleanCode ? { code: cleanCode } : {}),
      createdAt: new Date().toISOString(),
    };
    store.departments.push(department);

    appendAudit(store, {
      action: 'department.created',
      actorId: req.user!.id,
      actorName: req.user!.name,
      actorEmail: req.user!.email,
      targetType: 'department',
      targetId: department.id,
      details: `Added department "${department.name}"${department.code ? ` (${department.code})` : ''}.`,
    });

    repo.save(store);
    res.status(201).json({ department });
  });

  app.delete('/api/departments/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const depId = String(req.params.id);
    const store = repo.load();
    const idx = store.departments.findIndex((d) => d.id === depId);
    if (idx === -1) {
      res.status(404).json({ error: 'Department not found.' });
      return;
    }

    const [removed] = store.departments.splice(idx, 1);
    appendAudit(store, {
      action: 'department.deleted',
      actorId: req.user!.id,
      actorName: req.user!.name,
      actorEmail: req.user!.email,
      targetType: 'department',
      targetId: removed.id,
      details: `Deleted department "${removed.name}".`,
    });

    repo.save(store);
    res.json({ ok: true, id: removed.id });
  });

  app.patch('/api/users/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const userId = String(req.params.id);
    const { name, email, phone, password, role, status, department } = req.body as Partial<{
      name: string;
      email: string;
      phone: string;
      password: string;
      role: UserRole;
      status: UserStatus;
      department: string;
    }>;

    const store = repo.load();
    const target = store.users.find((u) => u.id === userId);
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    if (target.id === req.user!.id && (role === 'user' || status === 'Inactive')) {
      res.status(400).json({ error: 'You cannot demote or deactivate your own active administrator account.' });
      return;
    }

    const activeAdmins = store.users.filter((u) => u.role === 'admin' && u.status === 'Active');
    const isLastActiveAdmin =
      target.role === 'admin' && target.status === 'Active' && activeAdmins.length <= 1;

    if (isLastActiveAdmin && (role === 'user' || status === 'Inactive')) {
      res.status(400).json({ error: 'At least one active administrator is required.' });
      return;
    }

    const changes: string[] = [];

    if (typeof name === 'string') {
      const cleanName = name.trim();
      if (cleanName.length < 2) {
        res.status(400).json({ error: 'Full name must be at least 2 characters.' });
        return;
      }
      if (target.name !== cleanName) {
        target.name = cleanName;
        target.avatarInitials = makeInitials(cleanName);
        changes.push(`name=${cleanName}`);
      }
    }

    if (typeof email === 'string') {
      const cleanEmail = email.trim().toLowerCase();
      if (!cleanEmail.includes('@')) {
        res.status(400).json({ error: 'Enter a valid work email address.' });
        return;
      }
      if (
        store.users.some((u) => u.id !== target.id && u.email.toLowerCase() === cleanEmail)
      ) {
        res.status(409).json({ error: 'Another account already uses that work email.' });
        return;
      }
      if (target.email !== cleanEmail) {
        target.email = cleanEmail;
        changes.push(`email=${cleanEmail}`);
      }
    }

    if (phone !== undefined) {
      const cleanPhone = normalizePhone(phone);
      if (cleanPhone && !isValidPhone(cleanPhone)) {
        res.status(400).json({ error: 'Enter a valid phone number (at least 7 digits).' });
        return;
      }
      const nextPhone = cleanPhone || undefined;
      if (target.phone !== nextPhone) {
        target.phone = nextPhone;
        changes.push(`phone=${nextPhone || 'cleared'}`);
      }
    }

    if (typeof password === 'string' && password.trim()) {
      const cleanPass = password.trim();
      if (cleanPass.length < 6) {
        res.status(400).json({ error: 'Password must be at least 6 characters.' });
        return;
      }
      target.passwordHash = hashPassword(cleanPass);
      changes.push('password=reset');
      if (target.id !== req.user!.id) {
        store.sessions = store.sessions.filter((s) => s.userId !== target.id);
      }
    }

    if (role === 'admin' || role === 'user') {
      if (target.role !== role) changes.push(`role=${role}`);
      target.role = role;
    }
    if (status === 'Active' || status === 'Pending' || status === 'Inactive') {
      if (target.status !== status) changes.push(`status=${status}`);
      target.status = status;
      if (status !== 'Active') {
        store.sessions = store.sessions.filter((s) => s.userId !== target.id);
      }
    }
    if (typeof department === 'string') {
      const cleanDept = department.trim();
      if (cleanDept.length < 2) {
        res.status(400).json({ error: 'Department must be at least 2 characters.' });
        return;
      }
      if (target.department !== cleanDept) {
        target.department = cleanDept;
        changes.push(`department=${cleanDept}`);
      }
    }

    appendAudit(store, {
      action: 'user.updated',
      actorId: req.user!.id,
      actorName: req.user!.name,
      actorEmail: req.user!.email,
      targetType: 'user',
      targetId: target.id,
      details: `Updated ${target.name} (${changes.join(', ') || 'no changes'}).`,
    });

    repo.save(store);
    res.json({ user: sanitizeUser(target) });
  });

  app.delete('/api/users/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const userId = String(req.params.id);
    const store = repo.load();
    const idx = store.users.findIndex((u) => u.id === userId);
    if (idx === -1) {
      res.status(404).json({ error: 'User account not found.' });
      return;
    }

    const target = store.users[idx];
    if (target.id === req.user!.id) {
      res.status(400).json({ error: 'You cannot delete your own active administrator account.' });
      return;
    }

    const activeAdmins = store.users.filter((u) => u.role === 'admin' && u.status === 'Active');
    if (target.role === 'admin' && target.status === 'Active' && activeAdmins.length <= 1) {
      res.status(400).json({ error: 'Cannot delete the last active administrator account.' });
      return;
    }

    const holdingEquipment = store.bookings.some(
      (b) => b.requesterId === target.id && (b.status === 'Approved' || b.status === 'Issued'),
    );
    if (holdingEquipment) {
      res.status(409).json({
        error: 'Cannot delete account while user holds approved or issued equipment reservations.',
      });
      return;
    }

    store.users.splice(idx, 1);
    store.sessions = store.sessions.filter((s) => s.userId !== target.id);
    store.otps = store.otps.filter((o) => o.email !== target.email.toLowerCase());
    store.notifications = store.notifications.filter((n) => n.userId !== target.id);

    appendAudit(store, {
      action: 'user.deleted',
      actorId: req.user!.id,
      actorName: req.user!.name,
      actorEmail: req.user!.email,
      targetType: 'user',
      targetId: target.id,
      details: `Deleted account for ${target.name} (${target.email}, ${target.department}).`,
    });

    repo.save(store);
    res.json({ ok: true, id: target.id });
  });

  // -------------------------------------------------------------------------
  // Assets
  // -------------------------------------------------------------------------
  app.get('/api/assets', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
    const store = repo.load();
    res.json({ assets: store.assets });
  });

  app.post('/api/assets', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const {
      name,
      category,
      tag,
      location,
      condition,
      icon,
      status,
      serialNumber,
      notes,
    } = req.body as Partial<AssetRecord>;

    const cleanName = typeof name === 'string' ? name.trim() : '';
    const cleanCategory = typeof category === 'string' ? category.trim() : '';
    const cleanTag = typeof tag === 'string' ? tag.trim().toUpperCase() : '';
    const cleanLocation = typeof location === 'string' ? location.trim() : '';

    if (!cleanName || !cleanCategory || !cleanTag || !cleanLocation) {
      res.status(400).json({ error: 'Asset name, category, unique tag, and location are required.' });
      return;
    }

    const store = repo.load();
    if (store.assets.some((a) => a.tag.toUpperCase() === cleanTag)) {
      res.status(409).json({ error: `Asset tag ${cleanTag} already exists.` });
      return;
    }

    const validCondition: AssetCondition =
      condition === 'Excellent' || condition === 'Good' || condition === 'Fair'
        ? condition
        : 'Excellent';
    const validIcon: AssetIcon =
      icon &&
      ['laptop', 'camera', 'projector', 'audio', 'kit', 'tablet', 'drone', 'monitor'].includes(icon)
        ? icon
        : 'kit';
    const validStatus: AssetStatus =
      status && ['Available', 'Reserved', 'In use', 'Maintenance'].includes(status)
        ? status
        : 'Available';

    const asset: AssetRecord = {
      id: `ast-${crypto.randomUUID().slice(0, 8)}`,
      name: cleanName,
      category: cleanCategory,
      tag: cleanTag,
      location: cleanLocation,
      condition: validCondition,
      icon: validIcon,
      status: validStatus,
      serialNumber: typeof serialNumber === 'string' ? serialNumber.trim() : undefined,
      notes: typeof notes === 'string' ? notes.trim() : undefined,
      createdAt: new Date().toISOString(),
    };

    store.assets.unshift(asset);
    appendAudit(store, {
      action: 'asset.created',
      actorId: req.user!.id,
      actorName: req.user!.name,
      actorEmail: req.user!.email,
      targetType: 'asset',
      targetId: asset.id,
      details: `Added asset ${asset.name} (${asset.tag}) in ${asset.location}.`,
    });

    repo.save(store);
    res.status(201).json({ asset });
  });

  app.patch('/api/assets/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const assetId = String(req.params.id);
    const { status, condition, location, notes } = req.body as Partial<AssetRecord>;

    const store = repo.load();
    const asset = store.assets.find((a) => a.id === assetId);
    if (!asset) {
      res.status(404).json({ error: 'Asset not found.' });
      return;
    }

    if (status && ['Available', 'Reserved', 'In use', 'Maintenance'].includes(status)) {
      const hasIssued = store.bookings.some((b) => b.assetId === asset.id && b.status === 'Issued');
      if (status === 'Available' && hasIssued) {
        res.status(409).json({
          error: 'Cannot mark asset Available while an issued booking is still checked out.',
        });
        return;
      }
      asset.status = status;
      if (status !== 'Maintenance') {
        recomputeAssetStatus(store, asset);
      }
    }

    if (condition && ['Excellent', 'Good', 'Fair'].includes(condition)) {
      asset.condition = condition;
    }
    if (typeof location === 'string' && location.trim()) {
      asset.location = location.trim();
    }
    if (typeof notes === 'string') {
      asset.notes = notes.trim();
    }

    appendAudit(store, {
      action: 'asset.updated',
      actorId: req.user!.id,
      actorName: req.user!.name,
      actorEmail: req.user!.email,
      targetType: 'asset',
      targetId: asset.id,
      details: `Updated ${asset.name} (${asset.tag}) status to ${asset.status}.`,
    });

    repo.save(store);
    res.json({ asset });
  });

  app.delete('/api/assets/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const assetId = String(req.params.id);
    const store = repo.load();
    const idx = store.assets.findIndex((a) => a.id === assetId);
    if (idx === -1) {
      res.status(404).json({ error: 'Asset not found.' });
      return;
    }

    const asset = store.assets[idx];
    const hasBlockingBooking = store.bookings.some(
      (b) =>
        b.assetId === asset.id &&
        (b.status === 'Pending approval' || b.status === 'Approved' || b.status === 'Issued'),
    );
    if (hasBlockingBooking) {
      res.status(409).json({
        error: 'Cannot delete asset while it has pending, approved, or issued bookings.',
      });
      return;
    }

    store.assets.splice(idx, 1);
    appendAudit(store, {
      action: 'asset.deleted',
      actorId: req.user!.id,
      actorName: req.user!.name,
      actorEmail: req.user!.email,
      targetType: 'asset',
      targetId: asset.id,
      details: `Removed asset ${asset.name} (${asset.tag}) from inventory.`,
    });

    repo.save(store);
    res.json({ ok: true, id: asset.id });
  });

  // -------------------------------------------------------------------------
  // Bookings
  // -------------------------------------------------------------------------
  app.get('/api/bookings', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const store = repo.load();
    const sorted = [...store.bookings]
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map((b) => redactBookingForUser(b, req.user!));
    res.json({ bookings: sorted });
  });

  app.post('/api/bookings', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const { assetId, start, startTime, end, endTime, purpose, notes } = req.body as Partial<{
      assetId: string;
      start: string;
      startTime: string;
      end: string;
      endTime: string;
      purpose: string;
      notes: string;
    }>;

    const cleanAssetId = typeof assetId === 'string' ? assetId.trim() : '';
    const cleanStart = typeof start === 'string' ? start.trim() : '';
    const cleanEnd = typeof end === 'string' ? end.trim() : '';
    const cleanStartTime =
      typeof startTime === 'string' && startTime.trim() ? startTime.trim() : '08:00';
    const cleanEndTime =
      typeof endTime === 'string' && endTime.trim() ? endTime.trim() : '17:00';
    const cleanPurpose = typeof purpose === 'string' ? purpose.trim() : '';

    if (!cleanAssetId || !isValidIsoDate(cleanStart) || !isValidIsoDate(cleanEnd)) {
      res.status(400).json({ error: 'Select an asset and valid start and return dates.' });
      return;
    }
    if (!isValidTimeStr(cleanStartTime) || !isValidTimeStr(cleanEndTime)) {
      res.status(400).json({ error: 'Provide valid start and return times (HH:MM).' });
      return;
    }
    if (toWindowMs(cleanEnd, cleanEndTime, '17:00') <= toWindowMs(cleanStart, cleanStartTime, '08:00')) {
      res.status(400).json({ error: 'Return date & time must be after the start date & time.' });
      return;
    }
    if (cleanPurpose.length < 3) {
      res.status(400).json({ error: 'Purpose must be provided (at least 3 characters).' });
      return;
    }

    const store = repo.load();
    const asset = store.assets.find((a) => a.id === cleanAssetId);
    if (!asset) {
      res.status(404).json({ error: 'Selected asset was not found.' });
      return;
    }
    if (asset.status === 'Maintenance') {
      res.status(409).json({
        error: `${asset.name} is currently under maintenance and cannot be booked.`,
      });
      return;
    }

    const conflict = store.bookings.find(
      (b) =>
        b.assetId === asset.id &&
        CONFIRMED_BOOKING_STATUSES.includes(b.status) &&
        bookingWindowsOverlap(
          cleanStart,
          cleanStartTime,
          cleanEnd,
          cleanEndTime,
          b.start,
          b.startTime,
          b.end,
          b.endTime,
        ),
    );
    if (conflict) {
      res.status(409).json({
        error: `Schedule conflict with ${conflict.id} (${conflict.start} ${conflict.startTime || '08:00'} to ${conflict.end} ${conflict.endTime || '17:00'}, ${conflict.status}).`,
      });
      return;
    }

    const maxBookingNum = store.bookings.reduce((max, b) => {
      const match = /^BK-(\d+)$/.exec(b.id);
      return match ? Math.max(max, Number(match[1])) : max;
    }, 1000);
    const nextNum = maxBookingNum + 1;
    const booking: BookingRecord = {
      id: `BK-${nextNum}`,
      assetId: asset.id,
      assetName: asset.name,
      assetTag: asset.tag,
      requesterId: req.user!.id,
      requesterName: req.user!.name,
      requesterEmail: req.user!.email,
      requesterPhone: req.user!.phone,
      department: req.user!.department,
      start: cleanStart,
      startTime: cleanStartTime,
      end: cleanEnd,
      endTime: cleanEndTime,
      purpose: cleanPurpose,
      status: 'Pending approval',
      notes: typeof notes === 'string' ? notes.trim() : undefined,
      createdAt: new Date().toISOString(),
    };

    store.bookings.unshift(booking);
    store.notifications.unshift({
      id: `ntf-${crypto.randomUUID().slice(0, 8)}`,
      title: 'New booking awaits approval',
      message: `${req.user!.name} requested ${asset.name} (${booking.id}) for ${cleanStart} ${cleanStartTime}–${cleanEndTime}.`,
      type: 'booking',
      read: false,
      createdAt: booking.createdAt,
      relatedBookingId: booking.id,
    });

    appendAudit(store, {
      action: 'booking.created',
      actorId: req.user!.id,
      actorName: req.user!.name,
      actorEmail: req.user!.email,
      targetType: 'booking',
      targetId: booking.id,
      details: `Requested ${asset.name} (${asset.tag}) from ${cleanStart} ${cleanStartTime} to ${cleanEnd} ${cleanEndTime}.`,
    });

    repo.save(store);
    res.status(201).json({ booking });
  });

  app.patch('/api/bookings/:id/status', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const bookingId = String(req.params.id);
    const { status, remarks, notes } = req.body as Partial<{
      status: BookingStatus;
      remarks: string;
      notes: string;
    }>;

    const store = repo.load();
    const booking = store.bookings.find((b) => b.id === bookingId);
    if (!booking) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }

    const nextStatus = status;
    const allowedTransitions: Record<BookingStatus, BookingStatus[]> = {
      'Pending approval': ['Approved', 'Rejected'],
      Approved: ['Issued', 'Rejected'],
      Issued: ['Returned'],
      Returned: [],
      Rejected: [],
    };

    if (!nextStatus || !allowedTransitions[booking.status].includes(nextStatus)) {
      res.status(400).json({
        error: `Transition from "${booking.status}" to "${String(nextStatus)}" is not allowed.`,
      });
      return;
    }

    const isAdmin = req.user!.role === 'admin';
    const isRequester = booking.requesterId === req.user!.id;

    if (nextStatus === 'Returned') {
      if (!isAdmin && !isRequester) {
        res.status(403).json({ error: 'Only an admin or the booking requester can mark an asset returned.' });
        return;
      }
    } else if (!isAdmin) {
      res.status(403).json({ error: 'Administrator access required for booking approvals and checkouts.' });
      return;
    }

    if (nextStatus === 'Approved') {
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
        res.status(409).json({
          error: `Cannot approve: overlaps ${conflict.id} (${conflict.start} ${conflict.startTime || '08:00'} to ${conflict.end} ${conflict.endTime || '17:00'}, ${conflict.status}).`,
        });
        return;
      }
    }

    const cleanRemarks =
      typeof remarks === 'string' && remarks.trim()
        ? remarks.trim()
        : typeof notes === 'string' && notes.trim()
          ? notes.trim()
          : '';

    const previousStatus = booking.status;
    const nowIso = new Date().toISOString();
    booking.status = nextStatus;
    booking.decisionBy = req.user!.name;

    if (nextStatus === 'Returned') {
      if (cleanRemarks) booking.returnRemarks = cleanRemarks;
      booking.returnedAt = nowIso;
    } else {
      if (cleanRemarks) booking.notes = cleanRemarks;
      if (nextStatus === 'Approved') booking.approvedAt = nowIso;
      if (nextStatus === 'Issued') booking.issuedAt = nowIso;
      if (nextStatus === 'Rejected') booking.rejectedAt = nowIso;
    }

    const asset = store.assets.find((a) => a.id === booking.assetId);
    if (asset) {
      recomputeAssetStatus(store, asset);
    }

    const targetUserId =
      nextStatus === 'Returned' && booking.requesterId === req.user!.id
        ? undefined
        : booking.requesterId;

    store.notifications.unshift({
      id: `ntf-${crypto.randomUUID().slice(0, 8)}`,
      ...(targetUserId ? { userId: targetUserId } : {}),
      title: `Booking ${nextStatus.toLowerCase()}`,
      message: `${booking.assetName} (${booking.id}) updated to ${nextStatus} by ${req.user!.name}${cleanRemarks ? ` — "${cleanRemarks}"` : '.'}`,
      type: nextStatus === 'Returned' ? 'return' : 'approval',
      read: false,
      createdAt: nowIso,
      relatedBookingId: booking.id,
    });

    appendAudit(store, {
      action: 'booking.status_changed',
      actorId: req.user!.id,
      actorName: req.user!.name,
      actorEmail: req.user!.email,
      targetType: 'booking',
      targetId: booking.id,
      details: `Changed ${booking.id} (${booking.assetTag}) from ${previousStatus} to ${nextStatus}${cleanRemarks ? ` · Remarks: ${cleanRemarks}` : '.'}`,
    });

    repo.save(store);
    res.json({ booking, asset });
  });

  // -------------------------------------------------------------------------
  // Notifications
  // -------------------------------------------------------------------------
  app.get('/api/notifications', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const store = repo.load();
    const scoped = store.notifications
      .filter((n) => canAccessNotification(req.user!, n))
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    res.json({ notifications: scoped });
  });

  app.patch('/api/notifications/read-all', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const store = repo.load();
    for (const item of store.notifications) {
      if (canAccessNotification(req.user!, item)) {
        item.read = true;
      }
    }
    repo.save(store);
    res.json({ ok: true });
  });

  app.patch('/api/notifications/:id/read', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const notifId = String(req.params.id);
    const store = repo.load();
    const notification = store.notifications.find((n) => n.id === notifId);
    if (!notification) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }
    if (!canAccessNotification(req.user!, notification)) {
      res.status(403).json({ error: 'You are not allowed to update this notification.' });
      return;
    }
    notification.read = true;
    repo.save(store);
    res.json({ notification });
  });

  // -------------------------------------------------------------------------
  // Audit Events
  // -------------------------------------------------------------------------
  app.get('/api/audit-events', requireAuth, requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    const store = repo.load();
    const sorted = [...store.auditEvents].sort(
      (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
    );
    res.json({ auditEvents: sorted });
  });

  // -------------------------------------------------------------------------
  // Reports
  // -------------------------------------------------------------------------
  app.get('/api/reports', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const periodParam = String(req.query.period || '8w') === 'all' ? 'all' : '8w';
    const store = repo.load();
    const now = new Date();
    const eightWeeksAgoMs = now.getTime() - 56 * 24 * 60 * 60 * 1000;

    const scopedBookings =
      periodParam === '8w'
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
      return b.returnedAt.slice(0, 10) <= b.end;
    }).length;
    const onTimeReturnRate = returned.length > 0 ? Math.round((onTimeCount / returned.length) * 100) : 100;

    // 8 weekly buckets
    const weeklyTrend: Array<{ weekLabel: string; count: number; returnedOnTime: number }> = [];
    for (let i = 7; i >= 0; i--) {
      const bucketEnd = new Date(now.getTime() - i * 7 * 24 * 60 * 60 * 1000);
      const bucketStart = new Date(bucketEnd.getTime() - 7 * 24 * 60 * 60 * 1000);
      const label = bucketEnd.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      const matches = scopedBookings.filter((b) => {
        const ts = Date.parse(b.createdAt);
        return ts > bucketStart.getTime() && ts <= bucketEnd.getTime();
      });
      const onTime = matches.filter(
        (b) => b.status === 'Returned' && (!b.returnedAt || b.returnedAt.slice(0, 10) <= b.end),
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

    res.json({
      report: {
        period: periodParam,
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
      },
    });
  });

  // -------------------------------------------------------------------------
  // 404 Handler (safe Express 4/5 pattern, no '*' wildcard)
  // -------------------------------------------------------------------------
  app.use((_req: Request, res: Response) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  return app;
}

// Start standalone HTTP server when executed directly
const currentFile = fileURLToPath(import.meta.url);
const invokedFile = process.argv[1] ? path.resolve(process.argv[1]) : '';

if (invokedFile && path.resolve(currentFile) === invokedFile) {
  const port = Number(process.env.PORT || 4000);
  const app = createApp();
  app.listen(port, () => {
    console.log(`AssetFlow API listening on http://localhost:${port}`);
  });
}
