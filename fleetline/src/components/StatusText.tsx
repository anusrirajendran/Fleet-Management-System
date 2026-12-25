import {
  CheckCircle2,
  Clock,
  MinusCircle,
  Navigation,
  Wrench,
  XCircle,
} from 'lucide-react';
import type {
  DriverStatus,
  MaintenanceStatus,
  TripStatus,
  VehicleStatus,
} from '../types';

type AnyStatus = VehicleStatus | DriverStatus | MaintenanceStatus | TripStatus;

const STATUS_STYLE: Record<AnyStatus, { className: string; icon: 'check' | 'nav' | 'wrench' | 'clock' | 'minus' | 'cancel' }> = {
  Available: {
    className: 'text-emerald-700 dark:text-emerald-400',
    icon: 'check',
  },
  Completed: {
    className: 'text-emerald-700 dark:text-emerald-400',
    icon: 'check',
  },
  'In Use': {
    className: 'text-blue-700 dark:text-blue-400',
    icon: 'nav',
  },
  'On Trip': {
    className: 'text-blue-700 dark:text-blue-400',
    icon: 'nav',
  },
  'In Progress': {
    className: 'text-blue-700 dark:text-blue-400',
    icon: 'nav',
  },
  'Under Maintenance': {
    className: 'text-amber-700 dark:text-amber-400',
    icon: 'wrench',
  },
  Scheduled: {
    className: 'text-amber-700 dark:text-amber-400',
    icon: 'clock',
  },
  Inactive: {
    className: 'text-slate-500 dark:text-slate-400',
    icon: 'minus',
  },
  Cancelled: {
    className: 'text-rose-700 dark:text-rose-400',
    icon: 'cancel',
  },
};

export function StatusText({ status }: { status: AnyStatus }) {
  const cfg = STATUS_STYLE[status] ?? {
    className: 'text-slate-600 dark:text-slate-400',
    icon: 'minus',
  };

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${cfg.className}`}>
      {cfg.icon === 'check' && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
      {cfg.icon === 'nav' && <Navigation className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
      {cfg.icon === 'wrench' && <Wrench className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
      {cfg.icon === 'clock' && <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
      {cfg.icon === 'minus' && <MinusCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
      {cfg.icon === 'cancel' && <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
      <span>{status}</span>
    </span>
  );
}
