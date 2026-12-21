export type UserRole = 'admin' | 'user';

export type UserStatus = 'Active' | 'Pending' | 'Inactive';

export type ApprovalStatus = 'Pending' | 'Approved' | 'Rejected';

export type RegistrationSource = 'self' | 'invited' | 'system';

export interface User {
  id: string;
  name: string;
  email: string;
  phone?: string;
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

export interface Asset {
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

export type BookingStatus =
  | 'Pending approval'
  | 'Approved'
  | 'Issued'
  | 'Returned'
  | 'Rejected';

export interface Booking {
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

export interface AppNotification {
  id: string;
  userId?: string;
  title: string;
  message: string;
  type: 'booking' | 'approval' | 'return' | 'system';
  read: boolean;
  createdAt: string;
  relatedBookingId?: string;
}

export interface Department {
  id: string;
  serviceElement: string;
  name: string;
  code?: string;
  createdAt: string;
}

export type AuditAction =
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

export interface AuditEvent {
  id: string;
  action: AuditAction;
  actorId: string;
  actorName: string;
  actorEmail: string;
  targetType: 'user' | 'asset' | 'booking' | 'session' | 'department';
  targetId: string;
  details: string;
  createdAt: string;
}

export interface WeeklyBookingPoint {
  weekLabel: string;
  count: number;
  returnedOnTime: number;
}

export interface ReportSummary {
  period: '8w' | 'all';
  bookingsThisMonth: number;
  totalBookings: number;
  decidedCount: number;
  returnedCount: number;
  averageTatHours: number;
  approvalRate: number;
  under24hCount: number;
  over24hCount: number;
  onTimeReturnRate: number;
  weeklyTrend: WeeklyBookingPoint[];
  byDepartment: Array<{ department: string; count: number }>;
  byCategory: Array<{ category: string; count: number }>;
}

export type PortalType = 'user' | 'admin';

export interface AuthSession {
  token: string;
  user: User;
  expiresAt: string;
  mode: 'api' | 'local';
  portal: PortalType;
}

export type EmailDeliveryChannel = 'smtp' | 'resend' | 'unconfigured';

export interface BootstrapStatus {
  hasAdmin: boolean;
  hasUsers: boolean;
  emailConfigured?: boolean;
}

export interface EmailStatusResponse {
  configured: boolean;
  channel: EmailDeliveryChannel;
  smtpHost: string;
  smtpHostExplicit?: boolean;
  smtpPort: number;
  smtpSecure: boolean;
  fromAddress: string;
  userConfigured: boolean;
  passConfigured: boolean;
  domainMismatch?: boolean;
  resendConfigured: boolean;
}

export interface EmailTestResponse {
  ok: boolean;
  channel: EmailDeliveryChannel;
  messageId?: string;
  message: string;
}

export interface SetupAdminPayload {
  name: string;
  serviceElement?: string;
  department: string;
  phone?: string;
  email: string;
  password: string;
}

export interface RegisterPayload {
  name: string;
  serviceElement: string;
  department: string;
  phone?: string;
  email: string;
  password: string;
}

export interface RegisterResponse {
  message: string;
  email: string;
  emailSentVia?: EmailDeliveryChannel;
}

export interface ActivateResponse {
  message: string;
  requiresAdminApproval: boolean;
  user: User;
  token?: string;
  expiresAt?: string;
}

export interface CreateBookingPayload {
  assetId: string;
  department?: string;
  start: string;
  startTime?: string;
  end: string;
  endTime?: string;
  purpose: string;
  notes?: string;
}

export interface CreateAssetPayload {
  name: string;
  category: string;
  tag: string;
  location: string;
  condition: AssetCondition;
  icon: AssetIcon;
  status: AssetStatus;
  serialNumber?: string;
  notes?: string;
}

export interface InviteUserPayload {
  name: string;
  email: string;
  phone?: string;
  password?: string;
  role: UserRole;
  serviceElement: string;
  department: string;
}

export interface InviteUserResponse {
  user: User;
  message: string;
  emailSentVia: EmailDeliveryChannel;
}

export interface UpdateUserPayload {
  name?: string;
  email?: string;
  phone?: string;
  password?: string;
  serviceElement?: string;
  department?: string;
  role?: UserRole;
  status?: UserStatus;
  approvalStatus?: ApprovalStatus;
}

export interface CreateDepartmentPayload {
  serviceElement: string;
  name: string;
  code?: string;
}
