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
import type { AssetIcon, AssetStatus, Booking, BookingStatus, UserStatus } from '../types';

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

export function getLocalIsoDate(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getLocalIsoMonth(date: Date = new Date()): string {
  return getLocalIsoDate(date).slice(0, 7);
}

export function toDateTimeMs(dateStr: string, timeStr: string | undefined, fallbackTime: string): number {
  const safeTime = timeStr && /^\d{2}:\d{2}$/.test(timeStr) ? timeStr : fallbackTime;
  return Date.parse(`${dateStr}T${safeTime}:00`);
}

export function bookingWindowsOverlap(
  aStart: string,
  aStartTime: string | undefined,
  aEnd: string,
  aEndTime: string | undefined,
  bStart: string,
  bStartTime: string | undefined,
  bEnd: string,
  bEndTime: string | undefined,
): boolean {
  const aS = toDateTimeMs(aStart, aStartTime, '08:00');
  const aE = toDateTimeMs(aEnd, aEndTime, '17:00');
  const bS = toDateTimeMs(bStart, bStartTime, '08:00');
  const bE = toDateTimeMs(bEnd, bEndTime, '17:00');
  if (Number.isNaN(aS) || Number.isNaN(aE) || Number.isNaN(bS) || Number.isNaN(bE)) {
    return aStart <= bEnd && bStart <= aEnd;
  }
  return aS < bE && bS < aE;
}

export function formatBookingDuration(
  start: string,
  startTime: string | undefined,
  end: string,
  endTime: string | undefined,
): string {
  const s = toDateTimeMs(start, startTime, '08:00');
  const e = toDateTimeMs(end, endTime, '17:00');
  if (Number.isNaN(s) || Number.isNaN(e) || e <= s) return '0h';
  const totalMins = Math.round((e - s) / 60000);
  const days = Math.floor(totalMins / (24 * 60));
  const remMins = totalMins % (24 * 60);
  const hours = Math.floor(remMins / 60);
  const mins = remMins % 60;

  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (mins > 0 && days === 0) parts.push(`${mins}m`);
  return parts.join(' ') || '0m';
}

export function formatBookingWindow(booking: {
  start: string;
  startTime?: string;
  end: string;
  endTime?: string;
}): string {
  const sTime = booking.startTime || '08:00';
  const eTime = booking.endTime || '17:00';
  if (booking.start === booking.end) {
    return `${booking.start} · ${sTime}–${eTime}`;
  }
  return `${booking.start} ${sTime} → ${booking.end} ${eTime}`;
}

export function analyzeBookingTiming(
  target: Booking,
  allBookings: Booking[],
): {
  durationLabel: string;
  leadLabel: string;
  advisoryTone: 'ok' | 'warn' | 'danger';
  advisoryLabel: string;
} {
  const durationLabel = formatBookingDuration(
    target.start,
    target.startTime,
    target.end,
    target.endTime,
  );
  const startMs = toDateTimeMs(target.start, target.startTime, '08:00');
  const endMs = toDateTimeMs(target.end, target.endTime, '17:00');
  const nowMs = Date.now();
  const diffHrs = Math.round((startMs - nowMs) / 3600000);

  let leadLabel = 'Scheduled';
  if (startMs <= nowMs) {
    leadLabel = 'Requested start passed';
  } else if (diffHrs <= 4) {
    leadLabel = `Urgent · starts in ${Math.max(1, diffHrs)}h`;
  } else if (diffHrs < 24) {
    leadLabel = `Starts in ${diffHrs}h`;
  } else {
    const days = Math.round(diffHrs / 24);
    leadLabel = `Starts in ${days}d`;
  }

  const others = allBookings.filter(
    (b) =>
      b.id !== target.id &&
      b.assetId === target.assetId &&
      (b.status === 'Pending approval' || b.status === 'Approved' || b.status === 'Issued'),
  );

  const confirmedConflict = others.find(
    (b) =>
      (b.status === 'Approved' || b.status === 'Issued') &&
      bookingWindowsOverlap(
        target.start,
        target.startTime,
        target.end,
        target.endTime,
        b.start,
        b.startTime,
        b.end,
        b.endTime,
      ),
  );
  if (confirmedConflict) {
    return {
      durationLabel,
      leadLabel,
      advisoryTone: 'danger',
      advisoryLabel: `Overlaps ${confirmedConflict.id} (${confirmedConflict.status})`,
    };
  }

  const pendingConflict = others.find(
    (b) =>
      b.status === 'Pending approval' &&
      bookingWindowsOverlap(
        target.start,
        target.startTime,
        target.end,
        target.endTime,
        b.start,
        b.startTime,
        b.end,
        b.endTime,
      ),
  );
  if (pendingConflict) {
    return {
      durationLabel,
      leadLabel,
      advisoryTone: 'warn',
      advisoryLabel: `Competes with pending ${pendingConflict.id}`,
    };
  }

  const tightTurnaround = others.find((b) => {
    const bS = toDateTimeMs(b.start, b.startTime, '08:00');
    const bE = toDateTimeMs(b.end, b.endTime, '17:00');
    const gapBefore = startMs - bE;
    const gapAfter = bS - endMs;
    return (gapBefore >= 0 && gapBefore < 2 * 3600000) || (gapAfter >= 0 && gapAfter < 2 * 3600000);
  });

  if (tightTurnaround) {
    return {
      durationLabel,
      leadLabel,
      advisoryTone: 'warn',
      advisoryLabel: `Tight turnaround (<2h from ${tightTurnaround.id})`,
    };
  }

  return {
    durationLabel,
    leadLabel,
    advisoryTone: 'ok',
    advisoryLabel: 'Time slot clear',
  };
}

export function isBookingOverdue(
  booking: { status: BookingStatus; end: string; endTime?: string },
  todayIso: string = getLocalIsoDate(),
): boolean {
  if (booking.status !== 'Issued') return false;
  const endMs = toDateTimeMs(booking.end, booking.endTime, '17:00');
  if (!Number.isNaN(endMs)) {
    return Date.now() > endMs;
  }
  return booking.end < todayIso;
}

export interface AdminRequestFlag {
  tone: 'orange' | 'red' | 'green';
  label: string;
  detail: string;
}

export const LONG_WAIT_THRESHOLD_HOURS = 4;

export function getAdminRequestFlag(
  booking: Pick<Booking, 'status' | 'createdAt'>,
  nowMs: number = Date.now(),
): AdminRequestFlag | null {
  if (booking.status === 'Approved') {
    return {
      tone: 'orange',
      label: 'Reserved',
      detail: 'Approved · Awaiting pickup',
    };
  }

  if (booking.status === 'Issued') {
    return {
      tone: 'green',
      label: 'In use',
      detail: 'Issued · Active custody',
    };
  }

  if (booking.status === 'Pending approval') {
    const createdMs = Date.parse(booking.createdAt);
    if (!Number.isNaN(createdMs)) {
      const waitHours = (nowMs - createdMs) / 3600000;
      if (waitHours >= LONG_WAIT_THRESHOLD_HOURS) {
        const rounded = Math.max(LONG_WAIT_THRESHOLD_HOURS, Math.round(waitHours));
        const waitText = rounded >= 24 ? `${Math.round(rounded / 24)}d` : `${rounded}h`;
        return {
          tone: 'red',
          label: `Waited ${waitText}`,
          detail: 'Waiting long for approval',
        };
      }
    }
  }

  return null;
}

export function escapeCsvCell(value: string | number | undefined | null): string {
  const str = value === undefined || value === null ? '' : String(value);
  const formulaSafe = /^[=@\t\r]/.test(str) ? `'${str}` : str;
  const safe = formulaSafe.replace(/"/g, '""');
  return `"${safe}"`;
}

export function downloadCsvFile(
  filename: string,
  rows: Array<Array<string | number | undefined | null>>,
): void {
  const csvContent = rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
