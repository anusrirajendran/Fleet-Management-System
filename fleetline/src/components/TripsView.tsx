import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  Loader2,
  Pencil,
  Play,
  Route,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  TRIP_STATUSES,
  type Driver,
  type Trip,
  type TripStatus,
  type Vehicle,
} from '../types';
import { api, ApiRequestError } from '../lib/api';
import { addDaysISO, formatCurrency, formatDate, formatNumber, todayISO } from '../lib/format';
import { StatusText } from './StatusText';
import { Modal } from './Modal';
import { ConfirmModal } from './ConfirmModal';
import { EmptyState, FieldError, TableSkeleton } from './TableStates';

interface TripsViewProps {
  refreshKey: number;
  initialStatusFilter?: string;
  openCreateTrigger: number;
  onChanged: () => void;
  onToast: (type: 'success' | 'error', text: string) => void;
}

function defaultForm() {
  const today = todayISO();
  return {
    vehicle_id: '',
    driver_id: '',
    origin: '',
    destination: '',
    departure_date: today,
    expected_arrival_date: addDaysISO(today, 1),
    distance: '',
    fuel_cost: '0',
    status: 'Scheduled' as TripStatus,
  };
}

export function TripsView({
  refreshKey,
  initialStatusFilter,
  openCreateTrigger,
  onChanged,
  onToast,
}: TripsViewProps) {
  const [trips, setTrips] = useState<Trip[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState(initialStatusFilter || 'All');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Trip | null>(null);
  const [form, setForm] = useState(defaultForm);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  const [detailTrip, setDetailTrip] = useState<Trip | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Trip | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (initialStatusFilter) setStatusFilter(initialStatusFilter);
  }, [initialStatusFilter]);

  useEffect(() => {
    if (openCreateTrigger > 0) openAdd();
  }, [openCreateTrigger]);

  useEffect(() => {
    Promise.all([api.vehicles.list(), api.drivers.list()])
      .then(([vRows, dRows]) => {
        setVehicles(vRows);
        setDrivers(dRows);
      })
      .catch(() => {});
  }, [refreshKey]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(() => {
      api.trips
        .list({ search, status: statusFilter })
        .then((rows) => {
          if (!cancelled) setTrips(rows);
        })
        .catch(() => {
          if (!cancelled) onToast('error', 'Unable to load trips.');
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [search, statusFilter, refreshKey, onToast]);

  function openAdd() {
    setEditing(null);
    setForm(defaultForm());
    setFieldErrors({});
    setFormOpen(true);
  }

  function openEdit(t: Trip) {
    setEditing(t);
    setForm({
      vehicle_id: String(t.vehicle_id),
      driver_id: String(t.driver_id),
      origin: t.origin,
      destination: t.destination,
      departure_date: t.departure_date,
      expected_arrival_date: t.expected_arrival_date,
      distance: String(t.distance),
      fuel_cost: String(t.fuel_cost),
      status: t.status,
    });
    setFieldErrors({});
    setFormOpen(true);
  }

  function validateClient(): Record<string, string> {
    const errors: Record<string, string> = {};
    if (!form.vehicle_id) errors.vehicle_id = 'Please select an available vehicle.';
    if (!form.driver_id) errors.driver_id = 'Please select an available driver.';
    if (!form.origin.trim()) errors.origin = 'Please enter the starting location.';
    if (!form.destination.trim()) errors.destination = 'Please enter the destination.';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.departure_date)) {
      errors.departure_date = 'Please enter a valid departure date.';
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.expected_arrival_date)) {
      errors.expected_arrival_date = 'Please enter a valid expected arrival date.';
    } else if (form.expected_arrival_date < form.departure_date) {
      errors.expected_arrival_date = 'Expected arrival date must be on or after the departure date.';
    }
    const dist = Number(form.distance);
    if (form.distance.trim() === '' || Number.isNaN(dist) || dist <= 0) {
      errors.distance = 'Distance must be greater than zero.';
    }
    const fuel = Number(form.fuel_cost);
    if (form.fuel_cost.trim() === '' || Number.isNaN(fuel) || fuel < 0) {
      errors.fuel_cost = 'Fuel cost must be a valid number.';
    }
    return errors;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const clientErrors = validateClient();
    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors);
      return;
    }

    setSubmitting(true);
    setFieldErrors({});
    try {
      const payload = {
        ...form,
        vehicle_id: Number(form.vehicle_id),
        driver_id: Number(form.driver_id),
        origin: form.origin.trim(),
        destination: form.destination.trim(),
        distance: Number(form.distance),
        fuel_cost: Number(form.fuel_cost),
      };
      if (editing) {
        await api.trips.update(editing.id, payload);
        onToast('success', 'Trip updated and availability synced.');
      } else {
        await api.trips.create(payload);
        onToast('success', 'Trip created successfully.');
      }
      setFormOpen(false);
      onChanged();
    } catch (err) {
      if (err instanceof ApiRequestError) {
        if (err.fieldErrors) setFieldErrors(err.fieldErrors);
        onToast('error', err.message);
      } else {
        onToast('error', 'Unable to save the record. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleQuickStatus(trip: Trip, nextStatus: TripStatus) {
    try {
      await api.trips.update(trip.id, {
        vehicle_id: trip.vehicle_id,
        driver_id: trip.driver_id,
        origin: trip.origin,
        destination: trip.destination,
        departure_date: trip.departure_date,
        expected_arrival_date: trip.expected_arrival_date,
        distance: trip.distance,
        fuel_cost: trip.fuel_cost,
        status: nextStatus,
      });
      const label =
        nextStatus === 'In Progress'
          ? 'Trip started. Vehicle and driver marked unavailable.'
          : 'Trip completed. Vehicle and driver are now available.';
      onToast('success', label);
      onChanged();
    } catch (err) {
      const msg = err instanceof ApiRequestError ? err.message : 'Unable to update trip status.';
      onToast('error', msg);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.trips.remove(deleteTarget.id);
      onToast('success', 'Record deleted successfully.');
      setDeleteTarget(null);
      onChanged();
    } catch (err) {
      const msg = err instanceof ApiRequestError ? err.message : 'Unable to delete record.';
      onToast('error', msg);
    } finally {
      setDeleting(false);
    }
  }

  const hasActiveFilters = search.trim() !== '' || statusFilter !== 'All';
  const availableVehiclesCount = vehicles.filter((v) => v.status === 'Available').length;
  const availableDriversCount = drivers.filter((d) => d.status === 'Available').length;
  const inputClass =
    'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500';
  const labelClass = 'mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300';

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 md:flex-row md:items-center md:justify-between dark:border-slate-800 dark:bg-slate-900">
        <div className="relative flex-1 md:max-w-sm">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search trip ID, driver, vehicle, or destination..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
            aria-label="Search trips"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            aria-label="Filter by trip status"
          >
            <option value="All">All Statuses</option>
            {TRIP_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setStatusFilter('All');
              }}
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {loading ? (
          <TableSkeleton rows={6} columns={8} />
        ) : trips.length === 0 ? (
          <EmptyState
            icon={Route}
            title={hasActiveFilters ? 'No matching trips' : 'No trips recorded yet'}
            description={
              hasActiveFilters
                ? 'Try clearing your search or changing the status filter.'
                : 'Create a trip to assign an available vehicle and driver.'
            }
            actionLabel={hasActiveFilters ? undefined : 'Create Trip'}
            onAction={hasActiveFilters ? undefined : openAdd}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                  <th className="px-5 py-3 whitespace-nowrap">Trip ID</th>
                  <th className="px-4 py-3 whitespace-nowrap">Route</th>
                  <th className="px-4 py-3 whitespace-nowrap">Vehicle</th>
                  <th className="px-4 py-3 whitespace-nowrap">Driver</th>
                  <th className="px-4 py-3 whitespace-nowrap">Schedule</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">Distance</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">Fuel Cost</th>
                  <th className="px-4 py-3 whitespace-nowrap">Status</th>
                  <th className="px-5 py-3 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {trips.map((t) => (
                  <tr
                    key={t.id}
                    className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-5 py-3 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {t.trip_code}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {t.origin} <span className="text-slate-400">→</span> {t.destination}
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="font-mono text-xs font-medium text-slate-800 dark:text-slate-200">
                        {t.vehicle_reg}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {t.vehicle_name}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {t.driver_name}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap tabular-nums">
                      <div>{formatDate(t.departure_date)}</div>
                      <div className="text-[11px] text-slate-400 dark:text-slate-500">
                        ETA {formatDate(t.expected_arrival_date)}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap tabular-nums">
                      {formatNumber(t.distance)} mi
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap tabular-nums">
                      {formatCurrency(t.fuel_cost)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <StatusText status={t.status} />
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {t.status === 'Scheduled' && (
                          <button
                            type="button"
                            onClick={() => handleQuickStatus(t, 'In Progress')}
                            className="rounded-md p-1.5 text-blue-700 transition-colors hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/50"
                            title="Start Trip"
                            aria-label={`Start trip ${t.trip_code}`}
                          >
                            <Play className="h-4 w-4" />
                          </button>
                        )}
                        {(t.status === 'Scheduled' || t.status === 'In Progress') && (
                          <button
                            type="button"
                            onClick={() => handleQuickStatus(t, 'Completed')}
                            className="rounded-md p-1.5 text-emerald-600 transition-colors hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/50"
                            title="Complete Trip"
                            aria-label={`Complete trip ${t.trip_code}`}
                          >
                            <CheckCircle2 className="h-4 w-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setDetailTrip(t)}
                          className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-blue-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                          title="View Details"
                          aria-label={`View details for ${t.trip_code}`}
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(t)}
                          className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                          title="Edit Trip"
                          aria-label={`Edit ${t.trip_code}`}
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(t)}
                          className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
                          title="Delete Trip"
                          aria-label={`Delete ${t.trip_code}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {!loading && trips.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-5 py-2.5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400 tabular-nums">
            <span>
              Showing {trips.length} trip{trips.length === 1 ? '' : 's'}
            </span>
            <span>
              {availableVehiclesCount} available vehicle{availableVehiclesCount === 1 ? '' : 's'} ·{' '}
              {availableDriversCount} available driver{availableDriversCount === 1 ? '' : 's'}
            </span>
          </div>
        )}
      </div>

      {/* Add / Edit Trip Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit Trip' : 'Create Trip'}
        subtitle="Vehicle and driver availability updates automatically when a trip starts, completes, or is cancelled."
      >
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="trp-vehicle" className={labelClass}>
                Vehicle *
              </label>
              <select
                id="trp-vehicle"
                value={form.vehicle_id}
                onChange={(e) => setForm({ ...form, vehicle_id: e.target.value })}
                className={inputClass}
              >
                <option value="">Select available vehicle...</option>
                {vehicles.map((v) => {
                  const isCurrent = editing && editing.vehicle_id === v.id;
                  const unavailable = v.status !== 'Available' && !isCurrent;
                  return (
                    <option
                      key={v.id}
                      value={v.id}
                      disabled={unavailable && (form.status === 'Scheduled' || form.status === 'In Progress')}
                    >
                      {v.registration_number} — {v.name} ({v.status})
                    </option>
                  );
                })}
              </select>
              <FieldError message={fieldErrors.vehicle_id} />
            </div>
            <div>
              <label htmlFor="trp-driver" className={labelClass}>
                Driver *
              </label>
              <select
                id="trp-driver"
                value={form.driver_id}
                onChange={(e) => setForm({ ...form, driver_id: e.target.value })}
                className={inputClass}
              >
                <option value="">Select available driver...</option>
                {drivers.map((d) => {
                  const isCurrent = editing && editing.driver_id === d.id;
                  const unavailable = d.status !== 'Available' && !isCurrent;
                  return (
                    <option
                      key={d.id}
                      value={d.id}
                      disabled={unavailable && (form.status === 'Scheduled' || form.status === 'In Progress')}
                    >
                      {d.name} ({d.status})
                    </option>
                  );
                })}
              </select>
              <FieldError message={fieldErrors.driver_id} />
            </div>
            <div>
              <label htmlFor="trp-origin" className={labelClass}>
                Starting Location *
              </label>
              <input
                id="trp-origin"
                type="text"
                value={form.origin}
                onChange={(e) => setForm({ ...form, origin: e.target.value })}
                placeholder="e.g. Houston Hub"
                className={inputClass}
              />
              <FieldError message={fieldErrors.origin} />
            </div>
            <div>
              <label htmlFor="trp-dest" className={labelClass}>
                Destination *
              </label>
              <input
                id="trp-dest"
                type="text"
                value={form.destination}
                onChange={(e) => setForm({ ...form, destination: e.target.value })}
                placeholder="e.g. Austin Terminal"
                className={inputClass}
              />
              <FieldError message={fieldErrors.destination} />
            </div>
            <div>
              <label htmlFor="trp-dep" className={labelClass}>
                Departure Date *
              </label>
              <input
                id="trp-dep"
                type="date"
                value={form.departure_date}
                onChange={(e) => setForm({ ...form, departure_date: e.target.value })}
                className={`${inputClass} font-mono`}
              />
              <FieldError message={fieldErrors.departure_date} />
            </div>
            <div>
              <label htmlFor="trp-arr" className={labelClass}>
                Expected Arrival Date *
              </label>
              <input
                id="trp-arr"
                type="date"
                value={form.expected_arrival_date}
                onChange={(e) => setForm({ ...form, expected_arrival_date: e.target.value })}
                className={`${inputClass} font-mono`}
              />
              <FieldError message={fieldErrors.expected_arrival_date} />
            </div>
            <div>
              <label htmlFor="trp-dist" className={labelClass}>
                Distance (mi) *
              </label>
              <input
                id="trp-dist"
                type="number"
                step="0.1"
                min="0.1"
                value={form.distance}
                onChange={(e) => setForm({ ...form, distance: e.target.value })}
                placeholder="e.g. 165"
                className={`${inputClass} font-mono`}
              />
              <FieldError message={fieldErrors.distance} />
            </div>
            <div>
              <label htmlFor="trp-fuel" className={labelClass}>
                Fuel Cost ($) *
              </label>
              <input
                id="trp-fuel"
                type="number"
                step="0.01"
                min="0"
                value={form.fuel_cost}
                onChange={(e) => setForm({ ...form, fuel_cost: e.target.value })}
                placeholder="0.00"
                className={`${inputClass} font-mono`}
              />
              <FieldError message={fieldErrors.fuel_cost} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="trp-status" className={labelClass}>
                Trip Status *
              </label>
              <select
                id="trp-status"
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as TripStatus })}
                className={inputClass}
              >
                {TRIP_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <FieldError message={fieldErrors.status} />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-800 disabled:opacity-60 dark:bg-blue-600 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {editing ? 'Save Changes' : 'Create Trip'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Detail Modal */}
      <Modal
        open={Boolean(detailTrip)}
        onClose={() => setDetailTrip(null)}
        title={detailTrip ? `${detailTrip.origin} → ${detailTrip.destination}` : ''}
        subtitle={detailTrip ? `${detailTrip.trip_code}` : undefined}
      >
        {detailTrip && (
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4">
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">Trip Status</dt>
              <dd className="mt-1">
                <StatusText status={detailTrip.status} />
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">Distance</dt>
              <dd className="mt-1 font-mono text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {formatNumber(detailTrip.distance)} mi
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">Assigned Vehicle</dt>
              <dd className="mt-1 text-sm text-slate-900 dark:text-slate-100">
                <span className="font-mono font-medium">{detailTrip.vehicle_reg}</span> ·{' '}
                {detailTrip.vehicle_name}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">Assigned Driver</dt>
              <dd className="mt-1 text-sm font-medium text-slate-900 dark:text-slate-100">
                {detailTrip.driver_name}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">Departure Date</dt>
              <dd className="mt-1 font-mono text-sm text-slate-900 dark:text-slate-100 tabular-nums">
                {formatDate(detailTrip.departure_date)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">Expected Arrival</dt>
              <dd className="mt-1 font-mono text-sm text-slate-900 dark:text-slate-100 tabular-nums">
                {formatDate(detailTrip.expected_arrival_date)}
              </dd>
            </div>
            <div className="col-span-2">
              <dt className="text-xs text-slate-500 dark:text-slate-400">Fuel Cost</dt>
              <dd className="mt-1 font-mono text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {formatCurrency(detailTrip.fuel_cost)}
              </dd>
            </div>
          </dl>
        )}
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Trip"
        itemLabel={
          deleteTarget
            ? `${deleteTarget.trip_code} (${deleteTarget.origin} → ${deleteTarget.destination})`
            : undefined
        }
        warningNote={
          deleteTarget && deleteTarget.status === 'In Progress'
            ? 'Deleting this active trip will automatically restore the assigned vehicle and driver to Available.'
            : undefined
        }
        loading={deleting}
      />
    </div>
  );
}
