import { useState } from 'react';
import {
  Camera,
  Headphones,
  Laptop,
  Monitor,
  Package,
  Plane,
  Projector,
  ShieldCheck,
  Tablet,
} from 'lucide-react';
import type { AssetIcon, AssetStatus, BookingStatus, UserStatus } from '../types';

const ORG_LOGO_SRC = '/assets/aistudio/Screenshot_2026-12-15_114524_cbd2ffff.png';

export function OrgLogo({ size = 38 }: { size?: number }) {
  const [failed, setFailed] = useState(false);

  return (
    <span
      className="af-org-logo-wrap"
      style={{ width: size, height: size }}
    >
      {failed ? (
        <ShieldCheck size={Math.round(size * 0.54)} color="#1b3c88" />
      ) : (
        <img
          src={ORG_LOGO_SRC}
          alt="Lubaga Hospital — Service With Love"
          referrerPolicy="no-referrer"
          className="af-org-logo-img"
          onError={() => setFailed(true)}
        />
      )}
    </span>
  );
}

export function AssetTypeIcon({ icon, size = 20 }: { icon: AssetIcon; size?: number }) {
  switch (icon) {
    case 'laptop':
      return <Laptop size={size} />;
    case 'camera':
      return <Camera size={size} />;
    case 'projector':
      return <Projector size={size} />;
    case 'audio':
      return <Headphones size={size} />;
    case 'tablet':
      return <Tablet size={size} />;
    case 'drone':
      return <Plane size={size} />;
    case 'monitor':
      return <Monitor size={size} />;
    case 'kit':
    default:
      return <Package size={size} />;
  }
}

export function bookingBadgeClass(status: BookingStatus): string {
  switch (status) {
    case 'Pending approval':
      return 'pending-approval';
    case 'Approved':
      return 'approved';
    case 'Issued':
      return 'issued';
    case 'Returned':
      return 'returned';
    case 'Rejected':
      return 'rejected';
  }
}

export function assetBadgeClass(status: AssetStatus): string {
  switch (status) {
    case 'Available':
      return 'available';
    case 'Reserved':
      return 'reserved';
    case 'In use':
      return 'in-use';
    case 'Maintenance':
      return 'maintenance';
  }
}

export function userBadgeClass(status: UserStatus): string {
  switch (status) {
    case 'Active':
      return 'active-user';
    case 'Pending':
      return 'pending-user';
    case 'Inactive':
      return 'inactive-user';
  }
}

export function formatRelativeDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function isBookingOverdue(booking: { status: BookingStatus; end: string }, todayIso: string): boolean {
  return booking.status === 'Issued' && booking.end < todayIso;
}
