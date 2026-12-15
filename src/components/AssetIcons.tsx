import {
  Camera,
  Headphones,
  Laptop,
  Monitor,
  Package,
  Plane,
  Projector,
  Tablet,
} from 'lucide-react';
import type { AssetIcon, AssetStatus, BookingStatus, UserStatus } from '../types';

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
