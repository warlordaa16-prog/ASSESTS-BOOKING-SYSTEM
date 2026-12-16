import type {
  AppNotification,
  Asset,
  AssetStatus,
  AuditEvent,
  AuthSession,
  Booking,
  BookingStatus,
  CreateAssetPayload,
  CreateBookingPayload,
  CreateDepartmentPayload,
  Department,
  InviteUserPayload,
  PortalType,
  RegisterPayload,
  RegisterResponse,
  ReportSummary,
  UpdateUserPayload,
  User,
} from '../types';

const API_BASE = (import.meta.env.VITE_API_URL ?? '').trim().replace(/\/+$/, '');
const STORAGE_KEY = 'assetflow_preview_store_v2';
const DEV_OTP_CODE = '482910';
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
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

function addDaysIsoDate(base: Date, offsetDays: number): string {
  const d = new Date(base);
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

function addHoursIso(base: Date, offsetHours: number): string {
  return new Date(base.getTime() + offsetHours * 3600 * 1000).toISOString();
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

const DEFAULT_DEPARTMENTS: Array<{ id: string; name: string; code: string }> = [
  { id: 'dep-it', name: 'IT Operations', code: 'IT-OPS' },
  { id: 'dep-eng', name: 'Field Engineering', code: 'FLD-ENG' },
  { id: 'dep-comms', name: 'Communications', code: 'COMMS' },
  { id: 'dep-fac', name: 'Facilities & Logistics', code: 'FAC-LOG' },
  { id: 'dep-res', name: 'Research & M&E', code: 'RES-ME' },
  { id: 'dep-ped', name: 'Pediatrics', code: 'PED' },
  { id: 'dep-mat', name: 'Maternal & Obstetrics', code: 'MAT-OBS' },
  { id: 'dep-diag', name: 'Diagnostics & Imaging', code: 'DIAG' },
];

function createInitialLocalStore(): LocalStore {
  const now = new Date();
  return {
    departments: DEFAULT_DEPARTMENTS.map((dep, idx) => ({
      id: dep.id,
      name: dep.name,
      code: dep.code,
      createdAt: addHoursIso(now, -24 * (95 - idx)),
    })),
    users: [
      {
        id: 'usr-maya',
        name: 'Maya Okello',
        email: 'maya.okello@acme.org',
        phone: '+256 701 334 110',
        password: 'demo-password',
        role: 'admin',
        department: 'IT Operations',
        status: 'Active',
        avatarInitials: 'MO',
        createdAt: addHoursIso(now, -24 * 60),
      },
      {
        id: 'usr-samuel',
        name: 'Samuel Kigozi',
        email: 'samuel.kigozi@acme.org',
        phone: '+256 772 418 920',
        password: 'demo-password',
        role: 'user',
        department: 'Field Engineering',
        status: 'Active',
        avatarInitials: 'SK',
        createdAt: addHoursIso(now, -24 * 48),
      },
      {
        id: 'usr-grace',
        name: 'Grace Namuli',
        email: 'grace.namuli@acme.org',
        phone: '+256 752 619 402',
        password: 'demo-password',
        role: 'user',
        department: 'Communications',
        status: 'Active',
        avatarInitials: 'GN',
        createdAt: addHoursIso(now, -24 * 40),
      },
      {
        id: 'usr-david',
        name: 'David Ochieng',
        email: 'david.ochieng@acme.org',
        phone: '+256 774 209 815',
        password: 'demo-password',
        role: 'admin',
        department: 'Facilities & Logistics',
        status: 'Active',
        avatarInitials: 'DO',
        createdAt: addHoursIso(now, -24 * 35),
      },
      {
        id: 'usr-amina',
        name: 'Amina Nakato',
        email: 'amina.nakato@acme.org',
        phone: '+256 782 553 190',
        password: 'demo-password',
        role: 'user',
        department: 'Research & M&E',
        status: 'Active',
        avatarInitials: 'AN',
        createdAt: addHoursIso(now, -24 * 22),
      },
    ],
    otps: [],
    assets: [
      {
        id: 'ast-mbp-01',
        name: 'MacBook Pro 16" M3 Max',
        category: 'Workstations',
        tag: 'KLA-LPT-014',
        location: 'Kampala HQ · Store A',
        condition: 'Excellent',
        icon: 'laptop',
        status: 'In use',
        serialNumber: 'C02YM4K8MD6R',
        notes: '36GB RAM, calibrated display for field editing.',
        createdAt: addHoursIso(now, -24 * 90),
      },
      {
        id: 'ast-sony-02',
        name: 'Sony FX3 Cinema Camera Kit',
        category: 'AV & Media',
        tag: 'KLA-CAM-008',
        location: 'Kampala HQ · Media Cage',
        condition: 'Excellent',
        icon: 'camera',
        status: 'Reserved',
        serialNumber: 'SNY-FX3-8821',
        notes: 'Includes 24-70mm GM II lens and dual NP-FZ100 batteries.',
        createdAt: addHoursIso(now, -24 * 85),
      },
      {
        id: 'ast-proj-03',
        name: 'Epson EB-L530U Laser Projector',
        category: 'Presentation',
        tag: 'KLA-PRJ-003',
        location: 'Boardroom Annex · Floor 2',
        condition: 'Good',
        icon: 'projector',
        status: 'Available',
        serialNumber: 'EPS-530U-4410',
        notes: '5,200 lumens WUXGA projector with HDMI & USB-C kit.',
        createdAt: addHoursIso(now, -24 * 75),
      },
      {
        id: 'ast-rode-04',
        name: 'Rode Wireless PRO Interview Kit',
        category: 'Audio',
        tag: 'KLA-AUD-019',
        location: 'Kampala HQ · Media Cage',
        condition: 'Excellent',
        icon: 'audio',
        status: 'In use',
        serialNumber: 'RD-WPRO-912',
        notes: 'Dual lavalier transmitters + charging case.',
        createdAt: addHoursIso(now, -24 * 70),
      },
      {
        id: 'ast-star-05',
        name: 'Starlink Flat High-Performance Kit',
        category: 'Field Connectivity',
        tag: 'KLA-NET-004',
        location: 'Logistics Bay · Shelf B2',
        condition: 'Good',
        icon: 'kit',
        status: 'Available',
        serialNumber: 'SLK-HP-3019',
        notes: 'Ruggedized Pelican case with DC inverter.',
        createdAt: addHoursIso(now, -24 * 60),
      },
      {
        id: 'ast-ipad-06',
        name: 'iPad Pro 13" Survey Tablet',
        category: 'Field Tablets',
        tag: 'KLA-TAB-021',
        location: 'Kampala HQ · Store A',
        condition: 'Good',
        icon: 'tablet',
        status: 'Available',
        serialNumber: 'DLX-IPD-7741',
        notes: 'Loaded with offline GIS maps and OtterBox case.',
        createdAt: addHoursIso(now, -24 * 50),
      },
      {
        id: 'ast-drone-07',
        name: 'DJI Mavic 3 Enterprise Mapping Drone',
        category: 'Survey & Aerial',
        tag: 'KLA-UAV-002',
        location: 'Maintenance Bench · Bay 1',
        condition: 'Fair',
        icon: 'drone',
        status: 'Maintenance',
        serialNumber: 'DJI-M3E-5582',
        notes: 'Gimbal calibration and propeller inspection scheduled.',
        createdAt: addHoursIso(now, -24 * 45),
      },
      {
        id: 'ast-mon-08',
        name: 'Dell UltraSharp 27" 4K Reference Monitor',
        category: 'Displays',
        tag: 'KLA-MON-011',
        location: 'Kampala HQ · Store B',
        condition: 'Excellent',
        icon: 'monitor',
        status: 'Available',
        serialNumber: 'DL-U2723-6104',
        notes: 'USB-C 90W hub monitor in padded flight case.',
        createdAt: addHoursIso(now, -24 * 38),
      },
    ],
    bookings: [
      {
        id: 'BK-2408',
        assetId: 'ast-mbp-01',
        assetName: 'MacBook Pro 16" M3 Max',
        assetTag: 'KLA-LPT-014',
        requesterId: 'usr-samuel',
        requesterName: 'Samuel Kigozi',
        requesterEmail: 'samuel.kigozi@acme.org',
        requesterPhone: '+256 772 418 920',
        department: 'Field Engineering',
        start: addDaysIsoDate(now, -6),
        startTime: '08:00',
        end: addDaysIsoDate(now, -1),
        endTime: '17:00',
        purpose: 'Jinja solar telemetry firmware calibration and data export.',
        status: 'Issued',
        createdAt: addHoursIso(now, -24 * 7),
        approvedAt: addHoursIso(now, -24 * 7 + 4),
        issuedAt: addHoursIso(now, -24 * 6),
        decisionBy: 'Maya Okello',
      },
      {
        id: 'BK-2409',
        assetId: 'ast-rode-04',
        assetName: 'Rode Wireless PRO Interview Kit',
        assetTag: 'KLA-AUD-019',
        requesterId: 'usr-grace',
        requesterName: 'Grace Namuli',
        requesterEmail: 'grace.namuli@acme.org',
        requesterPhone: '+256 752 619 402',
        department: 'Communications',
        start: addDaysIsoDate(now, -2),
        startTime: '08:30',
        end: addDaysIsoDate(now, 2),
        endTime: '16:30',
        purpose: 'Stakeholder documentary interviews across Wakiso district.',
        status: 'Issued',
        createdAt: addHoursIso(now, -24 * 3),
        approvedAt: addHoursIso(now, -24 * 3 + 6),
        issuedAt: addHoursIso(now, -24 * 2),
        decisionBy: 'Maya Okello',
      },
      {
        id: 'BK-2410',
        assetId: 'ast-sony-02',
        assetName: 'Sony FX3 Cinema Camera Kit',
        assetTag: 'KLA-CAM-008',
        requesterId: 'usr-grace',
        requesterName: 'Grace Namuli',
        requesterEmail: 'grace.namuli@acme.org',
        requesterPhone: '+256 752 619 402',
        department: 'Communications',
        start: addDaysIsoDate(now, 1),
        startTime: '08:00',
        end: addDaysIsoDate(now, 4),
        endTime: '17:00',
        purpose: 'Annual impact film production at Lubaga Hospital.',
        status: 'Approved',
        createdAt: addHoursIso(now, -32),
        approvedAt: addHoursIso(now, -24),
        decisionBy: 'Maya Okello',
      },
      {
        id: 'BK-2411',
        assetId: 'ast-star-05',
        assetName: 'Starlink Flat High-Performance Kit',
        assetTag: 'KLA-NET-004',
        requesterId: 'usr-amina',
        requesterName: 'Amina Nakato',
        requesterEmail: 'amina.nakato@acme.org',
        requesterPhone: '+256 782 553 190',
        department: 'Research & M&E',
        start: addDaysIsoDate(now, 2),
        startTime: '07:30',
        end: addDaysIsoDate(now, 5),
        endTime: '18:00',
        purpose: 'Remote baseline survey uplink in outreach cluster.',
        status: 'Pending approval',
        createdAt: addHoursIso(now, -6),
      },
      {
        id: 'BK-2412',
        assetId: 'ast-proj-03',
        assetName: 'Epson EB-L530U Laser Projector',
        assetTag: 'KLA-PRJ-003',
        requesterId: 'usr-samuel',
        requesterName: 'Samuel Kigozi',
        requesterEmail: 'samuel.kigozi@acme.org',
        requesterPhone: '+256 772 418 920',
        department: 'Field Engineering',
        start: addDaysIsoDate(now, 3),
        startTime: '09:00',
        end: addDaysIsoDate(now, 3),
        endTime: '13:00',
        purpose: 'Morning clinical operations briefing & engineering review.',
        status: 'Pending approval',
        createdAt: addHoursIso(now, -3),
      },
      {
        id: 'BK-2405',
        assetId: 'ast-ipad-06',
        assetName: 'iPad Pro 13" Survey Tablet',
        assetTag: 'KLA-TAB-021',
        requesterId: 'usr-amina',
        requesterName: 'Amina Nakato',
        requesterEmail: 'amina.nakato@acme.org',
        requesterPhone: '+256 782 553 190',
        department: 'Research & M&E',
        start: addDaysIsoDate(now, -16),
        startTime: '08:00',
        end: addDaysIsoDate(now, -12),
        endTime: '17:00',
        purpose: 'Household GIS parcel verification in Mbale.',
        status: 'Returned',
        returnRemarks: 'Tablet screen clean, protective case and charger verified.',
        createdAt: addHoursIso(now, -24 * 17),
        approvedAt: addHoursIso(now, -24 * 17 + 5),
        issuedAt: addHoursIso(now, -24 * 16),
        returnedAt: addHoursIso(now, -24 * 12),
        decisionBy: 'David Ochieng',
      },
      {
        id: 'BK-2404',
        assetId: 'ast-mon-08',
        assetName: 'Dell UltraSharp 27" 4K Reference Monitor',
        assetTag: 'KLA-MON-011',
        requesterId: 'usr-grace',
        requesterName: 'Grace Namuli',
        requesterEmail: 'grace.namuli@acme.org',
        requesterPhone: '+256 752 619 402',
        department: 'Communications',
        start: addDaysIsoDate(now, -23),
        startTime: '08:00',
        end: addDaysIsoDate(now, -19),
        endTime: '17:00',
        purpose: 'Color grading for regional partner showcase.',
        status: 'Returned',
        returnRemarks: 'Flight case latches intact, USB-C hub cable included.',
        createdAt: addHoursIso(now, -24 * 25),
        approvedAt: addHoursIso(now, -24 * 24 + 8),
        issuedAt: addHoursIso(now, -24 * 23),
        returnedAt: addHoursIso(now, -24 * 19),
        decisionBy: 'Maya Okello',
      },
      {
        id: 'BK-2403',
        assetId: 'ast-star-05',
        assetName: 'Starlink Flat High-Performance Kit',
        assetTag: 'KLA-NET-004',
        requesterId: 'usr-samuel',
        requesterName: 'Samuel Kigozi',
        requesterEmail: 'samuel.kigozi@acme.org',
        requesterPhone: '+256 772 418 920',
        department: 'Field Engineering',
        start: addDaysIsoDate(now, -32),
        startTime: '08:00',
        end: addDaysIsoDate(now, -28),
        endTime: '17:00',
        purpose: 'Backup connectivity for outreach clinic audit.',
        status: 'Returned',
        returnRemarks: 'DC inverter tested after return; ready for next deployment.',
        createdAt: addHoursIso(now, -24 * 34),
        approvedAt: addHoursIso(now, -24 * 34 + 30),
        issuedAt: addHoursIso(now, -24 * 32),
        returnedAt: addHoursIso(now, -24 * 28),
        decisionBy: 'Maya Okello',
      },
      {
        id: 'BK-2402',
        assetId: 'ast-drone-07',
        assetName: 'DJI Mavic 3 Enterprise Mapping Drone',
        assetTag: 'KLA-UAV-002',
        requesterId: 'usr-amina',
        requesterName: 'Amina Nakato',
        requesterEmail: 'amina.nakato@acme.org',
        requesterPhone: '+256 782 553 190',
        department: 'Research & M&E',
        start: addDaysIsoDate(now, -10),
        startTime: '09:00',
        end: addDaysIsoDate(now, -8),
        endTime: '16:00',
        purpose: 'Wetland boundary orthomosaic capture.',
        status: 'Rejected',
        createdAt: addHoursIso(now, -24 * 12),
        rejectedAt: addHoursIso(now, -24 * 11),
        decisionBy: 'David Ochieng',
        notes: 'Deferred pending scheduled gimbal maintenance.',
      },
    ],
    notifications: [
      {
        id: 'ntf-1',
        title: 'New booking awaits approval',
        message: 'Samuel Kigozi requested Epson EB-L530U Laser Projector (BK-2412).',
        type: 'booking',
        read: false,
        createdAt: addHoursIso(now, -3),
        relatedBookingId: 'BK-2412',
      },
      {
        id: 'ntf-2',
        title: 'Field connectivity request',
        message: 'Amina Nakato requested Starlink Flat High-Performance Kit (BK-2411).',
        type: 'booking',
        read: false,
        createdAt: addHoursIso(now, -6),
        relatedBookingId: 'BK-2411',
      },
      {
        id: 'ntf-3',
        title: 'Overdue return alert',
        message: 'MacBook Pro 16" M3 Max (BK-2408) passed its scheduled return date.',
        type: 'return',
        read: false,
        createdAt: addHoursIso(now, -12),
        relatedBookingId: 'BK-2408',
      },
      {
        id: 'ntf-4',
        userId: 'usr-grace',
        title: 'Booking approved',
        message: 'Sony FX3 Cinema Camera Kit (BK-2410) was approved for Grace Namuli.',
        type: 'approval',
        read: true,
        createdAt: addHoursIso(now, -24),
        relatedBookingId: 'BK-2410',
      },
    ],
    auditEvents: [
      {
        id: 'aud-1',
        action: 'booking.created',
        actorId: 'usr-samuel',
        actorName: 'Samuel Kigozi',
        actorEmail: 'samuel.kigozi@acme.org',
        targetType: 'booking',
        targetId: 'BK-2412',
        details: 'Requested Epson EB-L530U Laser Projector for Morning clinical operations briefing & engineering review.',
        createdAt: addHoursIso(now, -3),
      },
      {
        id: 'aud-2',
        action: 'booking.created',
        actorId: 'usr-amina',
        actorName: 'Amina Nakato',
        actorEmail: 'amina.nakato@acme.org',
        targetType: 'booking',
        targetId: 'BK-2411',
        details: 'Requested Starlink Flat High-Performance Kit for Remote baseline survey uplink in outreach cluster.',
        createdAt: addHoursIso(now, -6),
      },
      {
        id: 'aud-3',
        action: 'booking.status_changed',
        actorId: 'usr-maya',
        actorName: 'Maya Okello',
        actorEmail: 'maya.okello@acme.org',
        targetType: 'booking',
        targetId: 'BK-2410',
        details: 'Changed BK-2410 status from Pending approval to Approved.',
        createdAt: addHoursIso(now, -24),
      },
      {
        id: 'aud-4',
        action: 'booking.status_changed',
        actorId: 'usr-maya',
        actorName: 'Maya Okello',
        actorEmail: 'maya.okello@acme.org',
        targetType: 'booking',
        targetId: 'BK-2409',
        details: 'Issued Rode Wireless PRO Interview Kit (BK-2409) to Grace Namuli.',
        createdAt: addHoursIso(now, -48),
      },
      {
        id: 'aud-5',
        action: 'asset.updated',
        actorId: 'usr-david',
        actorName: 'David Ochieng',
        actorEmail: 'david.ochieng@acme.org',
        targetType: 'asset',
        targetId: 'ast-drone-07',
        details: 'Flagged DJI Mavic 3 Enterprise Mapping Drone as Maintenance.',
        createdAt: addHoursIso(now, -24 * 11),
      },
    ],
  };
}

function loadLocalStore(): LocalStore {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as LocalStore;
      let changed = false;
      const ntf4 = parsed.notifications?.find((n) => n.id === 'ntf-4');
      if (ntf4 && !ntf4.userId) {
        ntf4.userId = 'usr-grace';
        changed = true;
      }
      if (!Array.isArray(parsed.departments) || parsed.departments.length === 0) {
        const nowIso = new Date().toISOString();
        const map = new Map<string, Department>();
        for (const dep of DEFAULT_DEPARTMENTS) {
          map.set(dep.name.toLowerCase(), { ...dep, createdAt: nowIso });
        }
        for (const u of parsed.users || []) {
          const clean = u.department?.trim();
          if (clean && !map.has(clean.toLowerCase())) {
            map.set(clean.toLowerCase(), {
              id: `dep-${Date.now().toString(36)}-${map.size}`,
              name: clean,
              createdAt: nowIso,
            });
          }
        }
        parsed.departments = Array.from(map.values());
        changed = true;
      }
      if (changed) {
        saveLocalStore(parsed);
      }
      return parsed;
    }
  } catch {
    // Ignore storage read errors and fall back to fresh seed
  }
  const seeded = createInitialLocalStore();
  saveLocalStore(seeded);
  return seeded;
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
  return memorySession.user;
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
    return b.returnedAt.slice(0, 10) <= b.end;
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

  return {
    period,
    bookingsThisMonth,
    totalBookings: scopedBookings.length,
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
  if (!API_BASE) {
    return localFallback();
  }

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

    const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
    if (!res.ok) {
      throw new ApiError(data.error || `Request failed (${res.status})`, res.status);
    }
    return data;
  } catch (err) {
    if (err instanceof ApiError) {
      throw err;
    }
    // Network / unreachable API server -> fall back to preview local store
    return localFallback();
  }
}

export const api = {
  getMode(): 'api' | 'local' {
    if (memorySession) return memorySession.mode;
    return API_BASE ? 'api' : 'local';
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

      if (API_BASE) {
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
          const data = (await res.json().catch(() => ({}))) as {
            error?: string;
            token?: string;
            expiresAt?: string;
            user?: User;
            portal?: PortalType;
          };
          if (!res.ok) {
            throw new ApiError(data.error || 'Unable to sign in.', res.status);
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
        } catch (err) {
          if (err instanceof ApiError) throw err;
        }
      }

      const store = loadLocalStore();
      const user = store.users.find((u) => u.email.toLowerCase() === cleanEmail);
      if (!user || user.password !== password) {
        throw new ApiError('Invalid work email or password.', 401);
      }
      if (user.status === 'Pending') {
        throw new ApiError('Account pending OTP activation. Enter your 6-digit code first.', 403);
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

    async loginDemo(portal: PortalType = 'admin'): Promise<AuthSession> {
      if (portal === 'admin') {
        return api.auth.login('maya.okello@acme.org', 'demo-password', 'admin');
      }
      return api.auth.login('samuel.kigozi@acme.org', 'demo-password', 'user', '+256 772 418 920');
    },

    async register(payload: RegisterPayload): Promise<RegisterResponse> {
      const cleanName = payload.name.trim();
      const cleanDept = payload.department.trim();
      const cleanPhone = normalizePhone(payload.phone);
      const cleanEmail = payload.email.trim().toLowerCase();
      if (cleanName.length < 2 || cleanDept.length < 2 || !cleanEmail.includes('@') || payload.password.length < 6) {
        throw new ApiError(
          'Enter full name, department, valid work email, and a password of at least 6 characters.',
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
            department: cleanDept,
            ...(cleanPhone ? { phone: cleanPhone } : {}),
            email: cleanEmail,
            password: payload.password,
          }),
        },
        () => {
          const store = loadLocalStore();
          const existing = store.users.find((u) => u.email.toLowerCase() === cleanEmail);
          if (existing && existing.status === 'Active') {
            throw new ApiError('An active account with this email already exists.', 409);
          }

          const nowIso = new Date().toISOString();
          let userId: string;
          if (existing) {
            existing.name = cleanName;
            existing.department = cleanDept;
            if (cleanPhone) existing.phone = cleanPhone;
            existing.password = payload.password;
            existing.status = 'Pending';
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
              department: cleanDept,
              status: 'Pending',
              avatarInitials: makeInitials(cleanName),
              createdAt: nowIso,
            });
          }

          store.otps = store.otps.filter((o) => o.email !== cleanEmail);
          store.otps.push({
            email: cleanEmail,
            otp: DEV_OTP_CODE,
            expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
          });

          store.auditEvents.unshift({
            id: `aud-${Date.now().toString(36)}`,
            action: 'user.registered',
            actorId: userId,
            actorName: cleanName,
            actorEmail: cleanEmail,
            targetType: 'user',
            targetId: userId,
            details: `Registered account for ${cleanEmail} (${cleanDept}), awaiting OTP activation.`,
            createdAt: nowIso,
          });
          saveLocalStore(store);

          return {
            message: 'Verification code generated. Enter 482910 to activate your workspace account.',
            email: cleanEmail,
            devOtp: DEV_OTP_CODE,
          };
        },
      );
    },

    async activate(email: string, otp: string): Promise<AuthSession> {
      const cleanEmail = email.trim().toLowerCase();
      const cleanOtp = otp.trim();
      if (!cleanEmail || !/^\d{6}$/.test(cleanOtp)) {
        throw new ApiError('Enter a valid 6-digit verification code.', 400);
      }

      if (API_BASE) {
        try {
          const res = await fetch(`${API_BASE}/api/auth/activate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: cleanEmail, otp: cleanOtp }),
          });
          const data = (await res.json().catch(() => ({}))) as {
            error?: string;
            token?: string;
            expiresAt?: string;
            user?: User;
          };
          if (!res.ok) {
            throw new ApiError(data.error || 'OTP activation failed.', res.status);
          }
          if (data.token && data.user && data.expiresAt) {
            memorySession = {
              token: data.token,
              user: data.user,
              expiresAt: data.expiresAt,
              mode: 'api',
              portal: data.user.role === 'admin' ? 'admin' : 'user',
            };
            return memorySession;
          }
        } catch (err) {
          if (err instanceof ApiError) throw err;
        }
      }

      const store = loadLocalStore();
      const otpEntry = store.otps.find((o) => o.email === cleanEmail);
      if (!otpEntry) {
        throw new ApiError('No pending verification code found for this email.', 400);
      }
      if (Date.parse(otpEntry.expiresAt) <= Date.now()) {
        store.otps = store.otps.filter((o) => o.email !== cleanEmail);
        saveLocalStore(store);
        throw new ApiError('Verification code expired. Please register again.', 400);
      }
      if (otpEntry.otp !== cleanOtp) {
        throw new ApiError('Invalid verification code. Please check and try again.', 400);
      }

      const user = store.users.find((u) => u.email.toLowerCase() === cleanEmail);
      if (!user) {
        throw new ApiError('Account not found.', 404);
      }

      user.status = 'Active';
      store.otps = store.otps.filter((o) => o.email !== cleanEmail);
      const publicUser = stripPassword(user);

      store.auditEvents.unshift({
        id: `aud-${Date.now().toString(36)}`,
        action: 'user.activated',
        actorId: publicUser.id,
        actorName: publicUser.name,
        actorEmail: publicUser.email,
        targetType: 'user',
        targetId: publicUser.id,
        details: `Activated workspace access for ${publicUser.email} via 6-digit OTP.`,
        createdAt: new Date().toISOString(),
      });
      saveLocalStore(store);

      memorySession = {
        token: `local-${Math.random().toString(36).slice(2)}`,
        user: publicUser,
        expiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString(),
        mode: 'local',
        portal: publicUser.role === 'admin' ? 'admin' : 'user',
      };
      return memorySession;
    },

    async logout(): Promise<void> {
      if (API_BASE && memorySession?.mode === 'api') {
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
      return data.users;
    },

    async invite(payload: InviteUserPayload): Promise<User> {
      const data = await requestWithFallback<{ user: User }>(
        '/api/users/invite',
        { method: 'POST', body: JSON.stringify(payload) },
        () => {
          const actor = requireLocalAdmin();
          const cleanName = payload.name.trim();
          const cleanEmail = payload.email.trim().toLowerCase();
          const cleanPhone = normalizePhone(payload.phone);
          const cleanDept = payload.department.trim();
          if (cleanName.length < 2 || !cleanEmail.includes('@') || cleanDept.length < 2) {
            throw new ApiError('Provide full name, valid email, role, and department.', 400);
          }
          if (cleanPhone && !isValidPhone(cleanPhone)) {
            throw new ApiError('Enter a valid phone number (at least 7 digits).', 400);
          }

          const store = loadLocalStore();
          if (store.users.some((u) => u.email.toLowerCase() === cleanEmail)) {
            throw new ApiError('A team member with that email already exists.', 409);
          }

          const created: LocalUserRecord = {
            id: `usr-${Date.now().toString(36)}`,
            name: cleanName,
            email: cleanEmail,
            phone: cleanPhone || undefined,
            password: 'demo-password',
            role: payload.role === 'admin' ? 'admin' : 'user',
            department: cleanDept,
            status: 'Active',
            avatarInitials: makeInitials(cleanName),
            createdAt: new Date().toISOString(),
          };
          store.users.push(created);
          store.auditEvents.unshift({
            id: `aud-${Date.now().toString(36)}`,
            action: 'user.invited',
            actorId: actor.id,
            actorName: actor.name,
            actorEmail: actor.email,
            targetType: 'user',
            targetId: created.id,
            details: `Invited ${created.name} (${created.email}) as ${created.role} in ${created.department}.`,
            createdAt: new Date().toISOString(),
          });
          saveLocalStore(store);
          return { user: stripPassword(created) };
        },
      );
      return data.user;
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

          if (target.id === actor.id && (patch.role === 'user' || patch.status === 'Inactive')) {
            throw new ApiError(
              'You cannot demote or deactivate your own active administrator account.',
              400,
            );
          }

          const activeAdmins = store.users.filter((u) => u.role === 'admin' && u.status === 'Active');
          const isLastActiveAdmin =
            target.role === 'admin' && target.status === 'Active' && activeAdmins.length <= 1;

          if (isLastActiveAdmin && (patch.role === 'user' || patch.status === 'Inactive')) {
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

          if (patch.role) {
            if (target.role !== patch.role) changes.push(`role=${patch.role}`);
            target.role = patch.role;
          }
          if (patch.status) {
            if (target.status !== patch.status) changes.push(`status=${patch.status}`);
            target.status = patch.status;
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
          const sorted = [...loadLocalStore().departments].sort((a, b) =>
            a.name.localeCompare(b.name),
          );
          return { departments: sorted };
        },
      );
      return data.departments;
    },

    async create(payload: CreateDepartmentPayload): Promise<Department> {
      const data = await requestWithFallback<{ department: Department }>(
        '/api/departments',
        { method: 'POST', body: JSON.stringify(payload) },
        () => {
          const actor = requireLocalAdmin();
          const cleanName = payload.name.trim().replace(/\s+/g, ' ');
          const cleanCode = payload.code?.trim()
            ? payload.code
                .trim()
                .toUpperCase()
                .replace(/[^A-Z0-9-]/g, '')
                .slice(0, 12)
            : undefined;

          if (cleanName.length < 2 || cleanName.length > 80) {
            throw new ApiError('Department name must be between 2 and 80 characters.', 400);
          }

          const store = loadLocalStore();
          if (store.departments.some((d) => d.name.toLowerCase() === cleanName.toLowerCase())) {
            throw new ApiError(`Department "${cleanName}" already exists.`, 409);
          }

          const department: Department = {
            id: `dep-${Date.now().toString(36)}`,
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
            details: `Added department "${department.name}"${department.code ? ` (${department.code})` : ''}.`,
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
          if (store.departments.length <= 1) {
            throw new ApiError('At least one hospital department must remain.', 400);
          }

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
      return data.assets;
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
      return data.bookings;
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

          if (!payload.assetId || !payload.start || !payload.end) {
            throw new ApiError('Select an asset and valid start and return dates.', 400);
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
          }, 2412);

          const booking: Booking = {
            id: `BK-${maxBookingNum + 1}`,
            assetId: asset.id,
            assetName: asset.name,
            assetTag: asset.tag,
            requesterId: actor.id,
            requesterName: actor.name,
            requesterEmail: actor.email,
            requesterPhone: actor.phone,
            department: actor.department,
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
      return data.notifications;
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
      return data.auditEvents;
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
};
