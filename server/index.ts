import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import nodemailer from 'nodemailer';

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
export type ApprovalStatus = 'Pending' | 'Approved' | 'Rejected';
export type RegistrationSource = 'self' | 'invited' | 'system';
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
  serviceElement?: string;
  department: string;
  status: UserStatus;
  emailVerified?: boolean;
  approvalStatus?: ApprovalStatus;
  registrationSource?: RegistrationSource;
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
  serviceElement: string;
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
    | 'user.verification_resent'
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
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const OTP_TTL_MS = 30 * 60 * 1000;
const INVITE_OTP_TTL_MS = 24 * 60 * 60 * 1000;
const CONFIRMED_BOOKING_STATUSES: BookingStatus[] = ['Approved', 'Issued'];

const SERVICE_ELEMENTS_AND_DEPARTMENTS: ReadonlyArray<{
  serviceElement: string;
  departments: ReadonlyArray<string>;
}> = [
  {
    serviceElement: 'Leadership and Management',
    departments: [
      'Finance',
      "MD's Office",
      "ED's Office",
      "PNO's Office",
      'Student Coordinators Office',
      'Research',
      'Internal Auditor',
      'Pastoral',
    ],
  },
  {
    serviceElement: 'Human Resource',
    departments: ['HR Office', 'St Kizito Day Care'],
  },
  {
    serviceElement: 'Administrative Support',
    departments: [
      "Hospital Admin's Office",
      'Procurement',
      'Central Store',
      'Transport',
      'Internal Security Office',
      'Records Office',
    ],
  },
  {
    serviceElement: 'Access to Care and Patients Rights',
    departments: ['Access to Care and Patients Rights'],
  },
  {
    serviceElement: 'Risk Management',
    departments: ['Risk Management'],
  },
  {
    serviceElement: 'Resuscitation',
    departments: ['Resuscitation'],
  },
  {
    serviceElement: 'Information Management, QA & QI',
    departments: ['ICT Office', 'Quality Assurance'],
  },
  {
    serviceElement: 'Infection Prevention and Control',
    departments: ['Infection Prevention and Control'],
  },
  {
    serviceElement: 'Inpatient Care',
    departments: [
      'Medical Care',
      'Surgical Care',
      'Paediatric Care',
      'Obstetrics and Maternity Care',
      'IPD Specialist Center',
      'ICU',
    ],
  },
  {
    serviceElement: 'Ambulatory Care',
    departments: [
      'Medical OPD',
      'Specialist Center OPD',
      'Public Health Dept',
      'Emergency Care',
      'Dialysis',
      'Eye Clinic',
      'Dental Clinic',
    ],
  },
  {
    serviceElement: 'Operating Theatre and Anaesthetic Care',
    departments: [
      'General Operating Theatre',
      'Transplant Theatre',
      'Specialist Center Theatre',
    ],
  },
  {
    serviceElement: 'Laboratory',
    departments: ['Laboratory'],
  },
  {
    serviceElement: 'Radiology and Diagnostic Imaging',
    departments: ['Radiology and Diagnostic Imaging'],
  },
  {
    serviceElement: 'Pharmacy',
    departments: [
      'Main Pharmacy',
      'Maternity Pharmacy',
      'IPD Pharmacy',
      'OPD Pharmacy',
      'PHD Pharmacy',
      'Specialist Center Pharmacy',
    ],
  },
  {
    serviceElement: 'Therapeutic Support',
    departments: ['Physiotherapy', 'Social Worker', 'Psychiatry', 'Others'],
  },
  {
    serviceElement: 'Central Sterile Supply Department',
    departments: ['CSSD'],
  },
  {
    serviceElement: 'Food Service',
    departments: ['Food Service'],
  },
  {
    serviceElement: 'Linen Management',
    departments: ['Linen Management'],
  },
  {
    serviceElement: 'House Keeping',
    departments: ['House Keeping'],
  },
  {
    serviceElement: 'Maintenance',
    departments: [
      'Plumbing',
      'Electrical',
      'Estates/Building',
      'Carpentry',
      'Waste Collection',
    ],
  },
  {
    serviceElement: 'Medical Equipment Management',
    departments: ['Medical Equipment Management'],
  },
];

function buildSeedDepartments(): DepartmentRecord[] {
  const nowIso = '2026-01-01T00:00:00.000Z';
  const result: DepartmentRecord[] = [];
  let idx = 1;
  for (const group of SERVICE_ELEMENTS_AND_DEPARTMENTS) {
    for (const name of group.departments) {
      result.push({
        id: `dep-${String(idx).padStart(3, '0')}`,
        serviceElement: group.serviceElement,
        name,
        createdAt: nowIso,
      });
      idx += 1;
    }
  }
  return result;
}

function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export type EmailDeliveryChannel = 'smtp' | 'resend' | 'unconfigured';

const DEFAULT_SMTP_HOST = 'mail.lubagahospital.org';
const DEFAULT_SMTP_PORT = 465;
const DEFAULT_FROM_ADDRESS = 'customercare@lubagahospital.org';
const HOSPITAL_EMAIL_FOOTER =
  'Uganda Martyrs Lubaga Hospital · Mutesa Road, Lubaga Hill, P.O. Box 14130, Kampala · customercare@lubagahospital.org · +256 200 244 800';

interface ResolvedEmailConfig {
  channel: EmailDeliveryChannel;
  smtpHost: string;
  smtpHostExplicit: boolean;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  smtpPass: string;
  smtpFrom: string;
  domainMismatch: boolean;
  resendApiKey: string;
  resendFrom: string;
}

function resolveEmailConfig(): ResolvedEmailConfig {
  const explicitHost = process.env.SMTP_HOST?.trim() || '';
  const smtpHost = explicitHost || DEFAULT_SMTP_HOST;
  const rawPort = Number(process.env.SMTP_PORT || DEFAULT_SMTP_PORT);
  const smtpPort = Number.isFinite(rawPort) && rawPort > 0 ? rawPort : DEFAULT_SMTP_PORT;
  const smtpSecureEnv = process.env.SMTP_SECURE?.trim().toLowerCase();
  const smtpSecure =
    smtpSecureEnv === 'true' ? true : smtpSecureEnv === 'false' ? false : smtpPort === 465;
  const smtpUser = process.env.SMTP_USER?.trim() || '';
  const smtpPass = process.env.SMTP_PASS?.trim() || '';
  const configuredFrom = process.env.SMTP_FROM?.trim() || '';
  const smtpFrom =
    configuredFrom ||
    (smtpUser
      ? `Uganda Martyrs Lubaga Hospital <${smtpUser}>`
      : `Uganda Martyrs Lubaga Hospital <${DEFAULT_FROM_ADDRESS}>`);
  const resendApiKey = process.env.RESEND_API_KEY?.trim() || '';
  const resendFrom =
    configuredFrom || 'Uganda Martyrs Lubaga Hospital <onboarding@resend.dev>';

  const userDomain = smtpUser.includes('@') ? smtpUser.split('@').pop()!.toLowerCase() : '';
  const domainMismatch = Boolean(
    !explicitHost &&
      userDomain &&
      userDomain !== 'lubagahospital.org' &&
      smtpHost.toLowerCase() === DEFAULT_SMTP_HOST,
  );

  let channel: EmailDeliveryChannel = 'unconfigured';
  if (smtpHost && smtpUser && smtpPass) {
    channel = 'smtp';
  } else if (resendApiKey) {
    channel = 'resend';
  }

  return {
    channel,
    smtpHost,
    smtpHostExplicit: Boolean(explicitHost),
    smtpPort,
    smtpSecure,
    smtpUser,
    smtpPass,
    smtpFrom,
    domainMismatch,
    resendApiKey,
    resendFrom,
  };
}

function isEmailTransportConfigured(): boolean {
  return resolveEmailConfig().channel !== 'unconfigured';
}

async function dispatchEmailMessage(params: {
  to: string;
  subject: string;
  text: string;
  html: string;
}): Promise<{ sentVia: EmailDeliveryChannel; messageId?: string }> {
  const cfg = resolveEmailConfig();

  if (cfg.channel === 'smtp') {
    const transporter = nodemailer.createTransport({
      host: cfg.smtpHost,
      port: cfg.smtpPort,
      secure: cfg.smtpSecure,
      auth: {
        user: cfg.smtpUser,
        pass: cfg.smtpPass,
      },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
    });

    const info = await transporter.sendMail({
      from: cfg.smtpFrom,
      to: params.to,
      subject: params.subject,
      text: params.text,
      html: params.html,
    });
    return { sentVia: 'smtp', messageId: typeof info?.messageId === 'string' ? info.messageId : undefined };
  }

  if (cfg.channel === 'resend') {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: cfg.resendFrom,
        to: [params.to],
        subject: params.subject,
        text: params.text,
        html: params.html,
      }),
    });

    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      throw new Error(`Resend API returned ${response.status}: ${errBody}`);
    }
    const payload = (await response.json().catch(() => ({}))) as { id?: string };
    return { sentVia: 'resend', messageId: payload?.id };
  }

  console.warn(
    `[Email] Outbound email credentials missing for ${cfg.smtpHost}:${cfg.smtpPort} (set SMTP_USER and SMTP_PASS, or RESEND_API_KEY). Could not send email to ${params.to}.`,
  );
  return { sentVia: 'unconfigured' };
}

async function sendVerificationEmail(params: {
  to: string;
  name: string;
  otp: string;
  kind: 'invite' | 'register';
}): Promise<{ sentVia: EmailDeliveryChannel }> {
  const subject =
    params.kind === 'invite'
      ? 'Uganda Martyrs Lubaga Hospital — Verify your invited account'
      : 'Uganda Martyrs Lubaga Hospital — Verify your email address';

  const intro =
    params.kind === 'invite'
      ? `Hello ${params.name}, you have been invited to the Uganda Martyrs Lubaga Hospital Operations Portal.`
      : `Hello ${params.name}, thank you for creating an account on the Uganda Martyrs Lubaga Hospital Operations Portal.`;

  const nextStep =
    params.kind === 'invite'
      ? 'Open the User Portal and click "Enter verification code" to verify your email and activate your account.'
      : 'Enter this 6-digit code in the verification portal to verify your email address. An administrator will then approve your registration before sign-in.';

  const text = `${intro}\n\nYour 6-digit verification code is: ${params.otp}\n\nThis code expires in 30 minutes.\n${nextStep}\n\n--\n${HOSPITAL_EMAIL_FOOTER}\n`;
  const html = `
      <div style="font-family: Arial, sans-serif; color: #0f172a; line-height: 1.5; max-width: 540px;">
        <h2 style="margin-bottom: 8px;">Uganda Martyrs Lubaga Hospital</h2>
        <p>${escapeHtmlText(intro)}</p>
        <p style="font-size: 14px; color: #475569;">Your 6-digit verification code:</p>
        <div style="font-size: 28px; font-weight: 700; letter-spacing: 6px; padding: 14px 18px; background: #f1f5f9; border-radius: 10px; display: inline-block; margin: 8px 0;">
          ${escapeHtmlText(params.otp)}
        </div>
        <p>${escapeHtmlText(nextStep)}</p>
        <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 20px 0 12px;" />
        <p style="font-size: 12px; color: #64748b; margin: 0;">${escapeHtmlText(HOSPITAL_EMAIL_FOOTER)}</p>
      </div>
    `;

  const result = await dispatchEmailMessage({
    to: params.to,
    subject,
    text,
    html,
  });
  return { sentVia: result.sentVia };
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

function createSeedStore(): DataStore {
  return {
    users: [createDefaultAdminUser()],
    departments: buildSeedDepartments(),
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
    if (
      !Array.isArray(parsed.departments) ||
      parsed.departments.length === 0 ||
      parsed.departments.some((d) => !d.serviceElement)
    ) {
      const existingCustom = Array.isArray(parsed.departments)
        ? parsed.departments.filter((d) => Boolean(d.serviceElement))
        : [];
      const seeded = buildSeedDepartments();
      const existingKeys = new Set(
        seeded.map((d) => `${d.serviceElement.toLowerCase()}::${d.name.toLowerCase()}`),
      );
      for (const item of existingCustom) {
        const key = `${item.serviceElement.toLowerCase()}::${item.name.toLowerCase()}`;
        if (!existingKeys.has(key)) {
          seeded.push(item);
          existingKeys.add(key);
        }
      }
      parsed.departments = seeded;
      mutated = true;
    }
    if (!Array.isArray(parsed.users) || parsed.users.length === 0) {
      parsed.users = [createDefaultAdminUser()];
      mutated = true;
    } else {
      if (!parsed.users.some((u) => u.email.toLowerCase() === 'ict@support.org')) {
        parsed.users.unshift(createDefaultAdminUser());
        mutated = true;
      }
      for (const u of parsed.users) {
        if (u.email.toLowerCase() === 'ict@support.org') {
          if (u.role !== 'admin') {
            u.role = 'admin';
            mutated = true;
          }
          if (u.status !== 'Active') {
            u.status = 'Active';
            mutated = true;
          }
          if (u.emailVerified !== true) {
            u.emailVerified = true;
            mutated = true;
          }
          if (u.approvalStatus !== 'Approved') {
            u.approvalStatus = 'Approved';
            mutated = true;
          }
          if (!u.serviceElement) {
            u.serviceElement = 'Information Management, QA & QI';
            mutated = true;
          }
          if (u.department === 'ICT Support') {
            u.department = 'ICT Office';
            mutated = true;
          }
        }
        if (u.emailVerified === undefined) {
          u.emailVerified = u.status === 'Active';
          mutated = true;
        }
        if (!u.approvalStatus) {
          u.approvalStatus =
            u.status === 'Active' ? 'Approved' : u.status === 'Inactive' ? 'Rejected' : 'Pending';
          mutated = true;
        }
        if (!u.registrationSource) {
          u.registrationSource = u.role === 'admin' ? 'system' : 'self';
          mutated = true;
        }
      }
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

  const rawAppUrl = process.env.APP_URL?.trim();
  const appUrlVariants: string[] = [];
  if (rawAppUrl) {
    try {
      const parsed = new URL(rawAppUrl);
      appUrlVariants.push(parsed.origin);
      if (parsed.hostname.startsWith('ais-dev-')) {
        appUrlVariants.push(`${parsed.protocol}//${parsed.hostname.replace(/^ais-dev-/, 'ais-pre-')}`);
      } else if (parsed.hostname.startsWith('ais-pre-')) {
        appUrlVariants.push(`${parsed.protocol}//${parsed.hostname.replace(/^ais-pre-/, 'ais-dev-')}`);
      }
    } catch {
      appUrlVariants.push(rawAppUrl.replace(/\/+$/, ''));
    }
  }

  const allowedOrigins = new Set<string>(
    [
      'http://localhost:3000',
      'http://127.0.0.1:3000',
      'http://localhost:5173',
      'http://127.0.0.1:5173',
      ...(process.env.CORS_ORIGIN
        ? process.env.CORS_ORIGIN.split(',').map((s) => s.trim().replace(/\/+$/, ''))
        : []),
      ...appUrlVariants,
    ].filter(Boolean),
  );

  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0]
      .trim();
    const rawProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http')
      .split(',')[0]
      .trim();
    const requestHostOrigins = new Set<string>();
    if (rawHost) {
      requestHostOrigins.add(`https://${rawHost}`);
      requestHostOrigins.add(`http://${rawHost}`);
      requestHostOrigins.add(`${rawProto}://${rawHost}`);
    }
    const isSameOriginFetch = req.headers['sec-fetch-site'] === 'same-origin';

    cors({
      origin: (origin, callback) => {
        if (
          !origin ||
          isSameOriginFetch ||
          allowedOrigins.has(origin) ||
          requestHostOrigins.has(origin)
        ) {
          callback(null, true);
          return;
        }
        callback(new Error('Origin not allowed by CORS'));
      },
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    })(req, res, next);
  });

  const formatEmailSendError = (err: unknown): string => {
    const cfg = resolveEmailConfig();
    const detail = err instanceof Error ? err.message : 'SMTP connection failed';
    if (cfg.channel === 'smtp' && /535|auth|login/i.test(detail)) {
      if (cfg.domainMismatch) {
        return `Email server login failed (${cfg.smtpHost}:${cfg.smtpPort}). The saved SMTP_USER does not match lubagahospital.org — update SMTP_USER & SMTP_PASS in Secrets to a valid @lubagahospital.org mailbox, or set SMTP_HOST to match your email provider.`;
      }
      return `Email server login failed (${cfg.smtpHost}:${cfg.smtpPort}). Verify SMTP_USER and SMTP_PASS match a valid mailbox password on this server.`;
    }
    return `Unable to send email via ${cfg.channel.toUpperCase()} (${cfg.smtpHost}:${cfg.smtpPort}): ${detail}`;
  };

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
      emailConfigured: isEmailTransportConfigured(),
    });
  });

  app.post('/api/auth/setup-admin', (req: Request, res: Response) => {
    const { name, serviceElement, department, phone, email, password } = req.body as Partial<{
      name: string;
      serviceElement: string;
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
    const cleanServiceElement =
      typeof serviceElement === 'string' && serviceElement.trim()
        ? serviceElement.trim()
        : 'Information Management, QA & QI';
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
    const matchedDept = store.departments.find(
      (d) =>
        d.name.toLowerCase() === cleanDept.toLowerCase() &&
        (!serviceElement || d.serviceElement.toLowerCase() === cleanServiceElement.toLowerCase()),
    );

    const adminUser: StoredUser = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      name: cleanName,
      email: cleanEmail,
      phone: cleanPhone || undefined,
      passwordHash: hashPassword(cleanPass),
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
        id: `dep-${crypto.randomUUID().slice(0, 8)}`,
        serviceElement: cleanServiceElement,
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
      details: `Initialized primary administrator account for ${adminUser.email} (${adminUser.department}).`,
    });

    repo.save(store);
    res.status(201).json({
      token: session.token,
      expiresAt: session.expiresAt,
      user: sanitizeUser(adminUser),
      portal: 'admin',
    });
  });

  app.post('/api/auth/register', async (req: Request, res: Response) => {
    const { name, serviceElement, department, phone, email, password } = req.body as Partial<{
      name: string;
      serviceElement: string;
      department: string;
      phone: string;
      email: string;
      password: string;
    }>;

    const cleanName = typeof name === 'string' ? name.trim() : '';
    const cleanServiceElement = typeof serviceElement === 'string' ? serviceElement.trim() : '';
    const cleanDept = typeof department === 'string' ? department.trim() : '';
    const cleanPhone = normalizePhone(phone);
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const cleanPass = typeof password === 'string' ? password : '';

    if (
      cleanName.length < 2 ||
      cleanServiceElement.length < 2 ||
      cleanDept.length < 2 ||
      !cleanEmail.includes('@') ||
      cleanPass.length < 6
    ) {
      res.status(400).json({
        error:
          'Provide full name, service element, department, valid work email, and a password of at least 6 characters.',
      });
      return;
    }
    if (cleanPhone && !isValidPhone(cleanPhone)) {
      res.status(400).json({ error: 'Enter a valid contact phone number (at least 7 digits).' });
      return;
    }

    const store = repo.load();
    const matchedDept = store.departments.find(
      (d) =>
        d.serviceElement.toLowerCase() === cleanServiceElement.toLowerCase() &&
        d.name.toLowerCase() === cleanDept.toLowerCase(),
    );
    if (!matchedDept) {
      res.status(400).json({
        error: 'Select a valid Service Element and matching Department from the hospital directory.',
      });
      return;
    }

    const existing = store.users.find((u) => u.email.toLowerCase() === cleanEmail);
    if (existing && existing.status === 'Active') {
      res.status(409).json({ error: 'An active account with this email already exists.' });
      return;
    }

    const otpCode = String(crypto.randomInt(100000, 1000000));
    const passwordHash = hashPassword(cleanPass);
    const nowIso = new Date().toISOString();

    let userId: string;
    if (existing) {
      existing.name = cleanName;
      existing.serviceElement = matchedDept.serviceElement;
      existing.department = matchedDept.name;
      if (cleanPhone) existing.phone = cleanPhone;
      existing.passwordHash = passwordHash;
      existing.status = 'Pending';
      existing.emailVerified = false;
      existing.approvalStatus = 'Pending';
      existing.registrationSource = 'self';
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
      details: `Registered account for ${cleanEmail} (${matchedDept.serviceElement} · ${matchedDept.name}), awaiting email verification and admin approval.`,
    });

    let mailResult: { sentVia: EmailDeliveryChannel };
    try {
      mailResult = await sendVerificationEmail({
        to: cleanEmail,
        name: cleanName,
        otp: otpCode,
        kind: 'register',
      });
    } catch (err) {
      console.error('Failed to send registration verification email:', err);
      res.status(502).json({
        error: formatEmailSendError(err),
      });
      return;
    }

    repo.save(store);

    res.status(201).json({
      message:
        mailResult.sentVia === 'unconfigured'
          ? `Account created for ${cleanEmail}. Outbound email transport is not yet configured on the server; ask your administrator to configure SMTP or Resend, then click "Resend verification code".`
          : `A 6-digit verification code has been sent to ${cleanEmail}. Check your email inbox (including spam) and enter it below.`,
      email: cleanEmail,
      emailSentVia: mailResult.sentVia,
    });
  });

  app.post('/api/auth/resend-verification', async (req: Request, res: Response) => {
    const { email } = req.body as Partial<{ email: string }>;
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (!cleanEmail || !cleanEmail.includes('@')) {
      res.status(400).json({ error: 'Enter a valid registered work email address.' });
      return;
    }

    const store = repo.load();
    const user = store.users.find((u) => u.email.toLowerCase() === cleanEmail);
    if (!user) {
      res.status(404).json({ error: 'No pending registration found for this email address.' });
      return;
    }
    if (user.emailVerified !== false) {
      res.status(400).json({ error: 'This email address is already verified. Sign in below.' });
      return;
    }
    if (user.status === 'Inactive' || user.approvalStatus === 'Rejected') {
      res.status(403).json({ error: 'This account is inactive or was rejected by an administrator.' });
      return;
    }

    const otpCode = String(crypto.randomInt(100000, 1000000));
    const nowIso = new Date().toISOString();
    store.otps = store.otps.filter((o) => o.email !== cleanEmail);
    store.otps.push({
      email: cleanEmail,
      otpHash: sha256(otpCode),
      expiresAt: new Date(Date.now() + OTP_TTL_MS).toISOString(),
      createdAt: nowIso,
    });

    appendAudit(store, {
      action: 'user.verification_resent',
      actorId: user.id,
      actorName: user.name,
      actorEmail: user.email,
      targetType: 'user',
      targetId: user.id,
      details: `Requested a new email verification code for ${cleanEmail}.`,
    });

    let mailResult: { sentVia: EmailDeliveryChannel };
    try {
      mailResult = await sendVerificationEmail({
        to: cleanEmail,
        name: user.name,
        otp: otpCode,
        kind: user.registrationSource === 'invited' ? 'invite' : 'register',
      });
    } catch (err) {
      console.error('Failed to resend registration verification email:', err);
      res.status(502).json({
        error: formatEmailSendError(err),
      });
      return;
    }

    repo.save(store);

    res.json({
      message:
        mailResult.sentVia === 'unconfigured'
          ? `New verification code prepared for ${cleanEmail}, but outbound email delivery is not configured yet on the server.`
          : `A new 6-digit verification code has been sent to ${cleanEmail}. Check your email inbox.`,
      email: cleanEmail,
      emailSentVia: mailResult.sentVia,
    });
  });

  app.post('/api/auth/activate', (req: Request, res: Response) => {
    const { email, otp, password } = req.body as Partial<{
      email: string;
      otp: string;
      password: string;
    }>;
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const cleanOtp = typeof otp === 'string' ? otp.trim() : '';
    const cleanPass = typeof password === 'string' ? password.trim() : '';

    if (!cleanEmail || !/^\d{6}$/.test(cleanOtp)) {
      res.status(400).json({ error: 'Enter a valid email and 6-digit verification code.' });
      return;
    }
    if (cleanPass && cleanPass.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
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
      res.status(400).json({ error: 'Verification code has expired. Request a new code or register again.' });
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

    if (cleanPass) {
      user.passwordHash = hashPassword(cleanPass);
    }

    user.emailVerified = true;
    store.otps = store.otps.filter((o) => o.email !== cleanEmail);
    const nowIso = new Date().toISOString();

    if (user.approvalStatus === 'Approved') {
      user.status = 'Active';
      appendAudit(store, {
        action: 'user.activated',
        actorId: user.id,
        actorName: user.name,
        actorEmail: user.email,
        targetType: 'user',
        targetId: user.id,
        details: `Verified email and activated invited account for ${user.email}.`,
      });
      repo.save(store);
      res.json({
        requiresAdminApproval: false,
        message: 'Email verified! Your account is now active — sign in below.',
        user: sanitizeUser(user),
      });
      return;
    }

    user.status = 'Pending';
    user.approvalStatus = 'Pending';
    store.notifications.unshift({
      id: `ntf-${crypto.randomUUID().slice(0, 8)}`,
      title: 'New registration awaiting approval',
      message: `${user.name} (${user.email}, ${user.department}) verified their email and is waiting for administrator approval.`,
      type: 'system',
      read: false,
      createdAt: nowIso,
    });

    appendAudit(store, {
      action: 'user.activated',
      actorId: user.id,
      actorName: user.name,
      actorEmail: user.email,
      targetType: 'user',
      targetId: user.id,
      details: `Verified email for ${user.email}; registration now awaits administrator approval.`,
    });

    repo.save(store);
    res.json({
      requiresAdminApproval: true,
      message:
        'Email verified! Your registration now awaits administrator approval before you can sign in.',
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

    if (user.emailVerified === false) {
      res.status(403).json({
        error: 'Email address not verified yet. Enter the 6-digit verification code sent to your email first.',
        code: 'EMAIL_VERIFICATION_REQUIRED',
      });
      return;
    }
    if (user.approvalStatus === 'Rejected') {
      res.status(403).json({
        error: 'This registration request was rejected by an administrator.',
        code: 'REGISTRATION_REJECTED',
      });
      return;
    }
    if (user.approvalStatus === 'Pending' || user.status === 'Pending') {
      res.status(403).json({
        error:
          'Your account registration is awaiting administrator approval. You can sign in once an administrator approves it.',
        code: 'ADMIN_APPROVAL_PENDING',
      });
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

  app.post('/api/users/invite', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const { name, email, phone, password, role, serviceElement, department } = req.body as Partial<{
      name: string;
      email: string;
      phone: string;
      password: string;
      role: UserRole;
      serviceElement: string;
      department: string;
    }>;

    const cleanName = typeof name === 'string' ? name.trim() : '';
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const cleanPhone = normalizePhone(phone);
    const cleanPass = typeof password === 'string' ? password.trim() : '';
    const cleanServiceElement = typeof serviceElement === 'string' ? serviceElement.trim() : '';
    const cleanDept = typeof department === 'string' ? department.trim() : '';
    const cleanRole: UserRole = role === 'admin' ? 'admin' : 'user';

    if (
      cleanName.length < 2 ||
      !cleanEmail.includes('@') ||
      cleanServiceElement.length < 2 ||
      cleanDept.length < 2
    ) {
      res.status(400).json({
        error: 'Provide full name, valid email, role, service element, and department.',
      });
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

    const matchedDept = store.departments.find(
      (d) =>
        d.serviceElement.toLowerCase() === cleanServiceElement.toLowerCase() &&
        d.name.toLowerCase() === cleanDept.toLowerCase(),
    );
    if (!matchedDept) {
      res.status(400).json({
        error: 'Select a valid Service Element and matching Department from the hospital directory.',
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const otpCode = String(crypto.randomInt(100000, 1000000));
    const secretToHash = cleanPass || crypto.randomBytes(16).toString('hex');
    const created: StoredUser = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      name: cleanName,
      email: cleanEmail,
      phone: cleanPhone || undefined,
      passwordHash: hashPassword(secretToHash),
      role: cleanRole,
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
      otpHash: sha256(otpCode),
      expiresAt: new Date(Date.now() + INVITE_OTP_TTL_MS).toISOString(),
      createdAt: nowIso,
    });

    appendAudit(store, {
      action: 'user.invited',
      actorId: req.user!.id,
      actorName: req.user!.name,
      actorEmail: req.user!.email,
      targetType: 'user',
      targetId: created.id,
      details: `Invited ${created.name} (${created.email}) as ${created.role} in ${matchedDept.serviceElement} · ${matchedDept.name}; verification email sent.`,
    });

    let mailResult: { sentVia: EmailDeliveryChannel };
    try {
      mailResult = await sendVerificationEmail({
        to: cleanEmail,
        name: cleanName,
        otp: otpCode,
        kind: 'invite',
      });
    } catch (err) {
      console.error('Failed to send invitation verification email:', err);
      res.status(502).json({
        error: formatEmailSendError(err),
      });
      return;
    }

    repo.save(store);

    res.status(201).json({
      user: sanitizeUser(created),
      message:
        mailResult.sentVia === 'unconfigured'
          ? `Invited ${cleanName}, but outbound email transport is not configured yet on the server (set SMTP or Resend credentials).`
          : `Invitation & 6-digit verification email sent to ${cleanEmail}.`,
      emailSentVia: mailResult.sentVia,
    });
  });

  app.post(
    '/api/users/:id/resend-verification',
    requireAuth,
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const userId = String(req.params.id);
      const store = repo.load();
      const target = store.users.find((u) => u.id === userId);
      if (!target) {
        res.status(404).json({ error: 'User account not found.' });
        return;
      }
      if (target.emailVerified) {
        res.status(400).json({ error: 'This user has already verified their email address.' });
        return;
      }
      if (target.status === 'Inactive' || target.approvalStatus === 'Rejected') {
        res.status(400).json({ error: 'Cannot resend verification to an inactive or rejected account.' });
        return;
      }

      const otpCode = String(crypto.randomInt(100000, 1000000));
      const nowIso = new Date().toISOString();
      store.otps = store.otps.filter((o) => o.email !== target.email.toLowerCase());
      store.otps.push({
        email: target.email.toLowerCase(),
        otpHash: sha256(otpCode),
        expiresAt: new Date(Date.now() + INVITE_OTP_TTL_MS).toISOString(),
        createdAt: nowIso,
      });

      appendAudit(store, {
        action: 'user.verification_resent',
        actorId: req.user!.id,
        actorName: req.user!.name,
        actorEmail: req.user!.email,
        targetType: 'user',
        targetId: target.id,
        details: `Resent email verification code to ${target.email}.`,
      });
      let mailResult: { sentVia: EmailDeliveryChannel };
      try {
        mailResult = await sendVerificationEmail({
          to: target.email,
          name: target.name,
          otp: otpCode,
          kind: target.registrationSource === 'invited' ? 'invite' : 'register',
        });
      } catch (err) {
        console.error('Failed to resend verification email:', err);
        res.status(502).json({
          error: formatEmailSendError(err),
        });
        return;
      }

      repo.save(store);

      res.json({
        user: sanitizeUser(target),
        message:
          mailResult.sentVia === 'unconfigured'
            ? `Outbound email transport is not configured yet on the server (set SMTP or Resend credentials) to email ${target.email}.`
            : `Verification email resent to ${target.email}.`,
        emailSentVia: mailResult.sentVia,
      });
    },
  );

  // -------------------------------------------------------------------------
  // Departments
  // -------------------------------------------------------------------------
  app.get('/api/departments', (_req: Request, res: Response) => {
    const store = repo.load();
    const sorted = [...store.departments].sort(
      (a, b) => a.serviceElement.localeCompare(b.serviceElement) || a.name.localeCompare(b.name),
    );
    res.json({ departments: sorted });
  });

  app.post('/api/departments', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const { serviceElement, name, code } = req.body as Partial<{
      serviceElement: string;
      name: string;
      code: string;
    }>;
    const cleanServiceElement =
      typeof serviceElement === 'string' ? serviceElement.trim().replace(/\s+/g, ' ') : '';
    const cleanName = typeof name === 'string' ? name.trim().replace(/\s+/g, ' ') : '';
    const cleanCode =
      typeof code === 'string' && code.trim()
        ? code.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 12)
        : undefined;

    if (cleanServiceElement.length < 2 || cleanServiceElement.length > 80) {
      res.status(400).json({ error: 'Service Element must be between 2 and 80 characters.' });
      return;
    }
    if (cleanName.length < 2 || cleanName.length > 80) {
      res.status(400).json({ error: 'Department name must be between 2 and 80 characters.' });
      return;
    }

    const store = repo.load();
    if (
      store.departments.some(
        (d) =>
          d.serviceElement.toLowerCase() === cleanServiceElement.toLowerCase() &&
          d.name.toLowerCase() === cleanName.toLowerCase(),
      )
    ) {
      res.status(409).json({
        error: `Department "${cleanName}" already exists under "${cleanServiceElement}".`,
      });
      return;
    }

    const department: DepartmentRecord = {
      id: `dep-${crypto.randomUUID().slice(0, 8)}`,
      serviceElement: cleanServiceElement,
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
      details: `Added department "${department.name}" under ${department.serviceElement}${department.code ? ` (${department.code})` : ''}.`,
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
      details: `Deleted department "${removed.name}" (${removed.serviceElement}).`,
    });

    repo.save(store);
    res.json({ ok: true, id: removed.id });
  });

  app.patch('/api/users/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const userId = String(req.params.id);
    const { name, email, phone, password, role, status, approvalStatus, serviceElement, department } =
      req.body as Partial<{
        name: string;
        email: string;
        phone: string;
        password: string;
        role: UserRole;
        status: UserStatus;
        approvalStatus: ApprovalStatus;
        serviceElement: string;
        department: string;
      }>;

    const store = repo.load();
    const target = store.users.find((u) => u.id === userId);
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    if (
      target.id === req.user!.id &&
      (role === 'user' || status === 'Inactive' || approvalStatus === 'Rejected')
    ) {
      res.status(400).json({ error: 'You cannot demote or deactivate your own active administrator account.' });
      return;
    }

    const activeAdmins = store.users.filter((u) => u.role === 'admin' && u.status === 'Active');
    const isLastActiveAdmin =
      target.role === 'admin' && target.status === 'Active' && activeAdmins.length <= 1;

    if (
      isLastActiveAdmin &&
      (role === 'user' || status === 'Inactive' || approvalStatus === 'Rejected')
    ) {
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

    if (approvalStatus === 'Approved') {
      if (target.emailVerified === false) {
        res.status(409).json({
          error: 'This user must verify their email address before their registration can be approved.',
        });
        return;
      }
      if (target.approvalStatus !== 'Approved') changes.push('approvalStatus=Approved');
      if (target.status !== 'Active') changes.push('status=Active');
      target.approvalStatus = 'Approved';
      target.status = 'Active';
      store.notifications.unshift({
        id: `ntf-${crypto.randomUUID().slice(0, 8)}`,
        userId: target.id,
        title: 'Account approved',
        message: `Your Uganda Martyrs Lubaga Hospital account was approved by ${req.user!.name}.`,
        type: 'approval',
        read: false,
        createdAt: new Date().toISOString(),
      });
    } else if (approvalStatus === 'Rejected') {
      if (target.approvalStatus !== 'Rejected') changes.push('approvalStatus=Rejected');
      if (target.status !== 'Inactive') changes.push('status=Inactive');
      target.approvalStatus = 'Rejected';
      target.status = 'Inactive';
      store.sessions = store.sessions.filter((s) => s.userId !== target.id);
      store.otps = store.otps.filter((o) => o.email !== target.email.toLowerCase());
    } else if (approvalStatus === 'Pending') {
      if (target.approvalStatus !== 'Pending') changes.push('approvalStatus=Pending');
      target.approvalStatus = 'Pending';
      target.status = 'Pending';
      store.sessions = store.sessions.filter((s) => s.userId !== target.id);
    }

    if (status === 'Active' || status === 'Pending' || status === 'Inactive') {
      if (status === 'Active' && target.emailVerified === false) {
        res.status(409).json({
          error: 'This user must verify their email address before their account can be activated.',
        });
        return;
      }
      if (status === 'Active' && target.approvalStatus !== 'Approved') {
        target.approvalStatus = 'Approved';
        changes.push('approvalStatus=Approved');
      }
      if (target.status !== status) changes.push(`status=${status}`);
      target.status = status;
      if (status !== 'Active') {
        store.sessions = store.sessions.filter((s) => s.userId !== target.id);
      }
    }

    if (typeof serviceElement === 'string' && serviceElement.trim()) {
      const cleanSe = serviceElement.trim();
      if (target.serviceElement !== cleanSe) {
        target.serviceElement = cleanSe;
        changes.push(`serviceElement=${cleanSe}`);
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
    const { assetId, department, start, startTime, end, endTime, purpose, notes } = req.body as Partial<{
      assetId: string;
      department: string;
      start: string;
      startTime: string;
      end: string;
      endTime: string;
      purpose: string;
      notes: string;
    }>;

    const cleanAssetId = typeof assetId === 'string' ? assetId.trim() : '';
    const cleanRequestedDept = typeof department === 'string' ? department.trim() : '';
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

    const matchedDept = cleanRequestedDept
      ? store.departments.find((d) => d.name.toLowerCase() === cleanRequestedDept.toLowerCase())
      : undefined;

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
      department: matchedDept?.name || req.user!.department,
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
  // Admin Email Status & Test Delivery
  // -------------------------------------------------------------------------
  app.get('/api/admin/email-status', requireAuth, requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    const cfg = resolveEmailConfig();
    res.json({
      configured: cfg.channel !== 'unconfigured',
      channel: cfg.channel,
      smtpHost: cfg.smtpHost,
      smtpHostExplicit: cfg.smtpHostExplicit,
      smtpPort: cfg.smtpPort,
      smtpSecure: cfg.smtpSecure,
      fromAddress: cfg.channel === 'resend' ? cfg.resendFrom : cfg.smtpFrom,
      userConfigured: Boolean(cfg.smtpUser),
      passConfigured: Boolean(cfg.smtpPass),
      domainMismatch: cfg.domainMismatch,
      resendConfigured: Boolean(cfg.resendApiKey),
    });
  });

  app.post('/api/admin/email-test', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const { to } = req.body as Partial<{ to: string }>;
    const recipient = typeof to === 'string' && to.trim() ? to.trim().toLowerCase() : req.user!.email;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
      res.status(400).json({ error: 'Enter a valid recipient email address.' });
      return;
    }

    const cfg = resolveEmailConfig();
    if (cfg.channel === 'unconfigured') {
      res.status(400).json({
        error: `Mailbox credentials are missing for ${cfg.smtpHost}:${cfg.smtpPort}. Add SMTP_USER and SMTP_PASS (or RESEND_API_KEY) in Secrets / .env, then restart the server.`,
      });
      return;
    }

    try {
      const sent = await dispatchEmailMessage({
        to: recipient,
        subject: 'Uganda Martyrs Lubaga Hospital — Email delivery test',
        text: `This is a test email from the Uganda Martyrs Lubaga Hospital Operations Portal confirming that outbound email delivery (${cfg.channel.toUpperCase()}) is working.\n\n--\n${HOSPITAL_EMAIL_FOOTER}\n`,
        html: `
          <div style="font-family: Arial, sans-serif; color: #0f172a; line-height: 1.5; max-width: 540px;">
            <h2 style="margin-bottom: 8px;">Email Delivery Verified</h2>
            <p>This test message confirms that outbound email delivery via <strong>${escapeHtmlText(cfg.channel.toUpperCase())}</strong> (${escapeHtmlText(cfg.smtpHost)}:${cfg.smtpPort}) is working correctly for the Uganda Martyrs Lubaga Hospital Operations Portal.</p>
            <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 20px 0 12px;" />
            <p style="font-size: 12px; color: #64748b; margin: 0;">${escapeHtmlText(HOSPITAL_EMAIL_FOOTER)}</p>
          </div>
        `,
      });
      res.json({
        ok: true,
        channel: sent.sentVia,
        messageId: sent.messageId,
        message: `Test email sent successfully to ${recipient} via ${sent.sentVia.toUpperCase()}.`,
      });
    } catch (err) {
      const detail = err instanceof Error ? err.message : 'SMTP connection failed';
      console.error('Admin test email failed:', err);
      const hint =
        cfg.channel === 'smtp' && /535|auth|login/i.test(detail)
          ? cfg.domainMismatch
            ? ' Your configured SMTP_USER belongs to a different domain than mail.lubagahospital.org — update SMTP_USER & SMTP_PASS to a @lubagahospital.org mailbox, or set SMTP_HOST to match your email provider.'
            : ' Check that SMTP_USER and SMTP_PASS match a valid mailbox password on this server.'
          : '';
      res.status(502).json({
        error: `Failed to send test email via ${cfg.channel.toUpperCase()} (${cfg.smtpHost}:${cfg.smtpPort}): ${detail}.${hint}`,
      });
    }
  });

  // -------------------------------------------------------------------------
  // 404 & JSON Error Handlers scoped to /api so frontend/Vite routes pass through
  // -------------------------------------------------------------------------
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = err instanceof Error ? err.message : 'Unexpected API error.';
    const status = /CORS/i.test(message) ? 403 : 500;
    res.status(status).json({ error: message });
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
