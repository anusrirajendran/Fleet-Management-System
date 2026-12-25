import { useEffect, useState } from 'react';
import { Eye, Loader2, Pencil, Search, Trash2, Truck, X } from 'lucide-react';
import {
  FUEL_TYPES,
  VEHICLE_STATUSES,
  VEHICLE_TYPES,
  type Vehicle,
  type VehicleStatus,
} from '../types';
import { api, ApiRequestError, type VehicleDetail } from '../lib/api';
import { formatCurrency, formatDate, formatNumber } from '../lib/format';
import { StatusText } from './StatusText';
import { Modal } from './Modal';
import { ConfirmModal } from './ConfirmModal';
import { EmptyState, FieldError, TableSkeleton } from './TableStates';

interface VehiclesViewProps {
  refreshKey: number;
  initialStatusFilter?: string;
  openCreateTrigger: number;
  onChanged: () => void;
  onToast: (type: 'success' | 'error', text: string) => void;
}

const emptyForm = {
  registration_number: '',
  name: '',
  type: 'Truck',
  brand: '',
  model: '',
  year: String(new Date().getFullYear()),
  fuel_type: 'Diesel',
  mileage: '0',
  current_location: '',
  status: 'Available' as VehicleStatus,
};

export function VehiclesView({
  refreshKey,
  initialStatusFilter,
  openCreateTrigger,
  onChanged,
  onToast,
}: VehiclesViewProps) {
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState(initialStatusFilter || 'All');
  const [typeFilter, setTypeFilter] = useState('All');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Vehicle | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  const [detailVehicle, setDetailVehicle] = useState<VehicleDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Vehicle | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (initialStatusFilter) {
      setStatusFilter(initialStatusFilter);
    }
  }, [initialStatusFilter]);

  useEffect(() => {
    if (openCreateTrigger > 0) {
      openAdd();
    }
  }, [openCreateTrigger]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(() => {
      api.vehicles
        .list({ search, status: statusFilter, type: typeFilter })
        .then((rows) => {
          if (!cancelled) setVehicles(rows);
        })
        .catch(() => {
          if (!cancelled) onToast('error', 'Unable to load vehicles.');
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [search, statusFilter, typeFilter, refreshKey, onToast]);

  function openAdd() {
    setEditing(null);
    setForm(emptyForm);
    setFieldErrors({});
    setFormOpen(true);
  }

  function openEdit(v: Vehicle) {
    setEditing(v);
    setForm({
      registration_number: v.registration_number,
      name: v.name,
      type: v.type,
      brand: v.brand,
      model: v.model,
      year: String(v.year),
      fuel_type: v.fuel_type,
      mileage: String(v.mileage),
      current_location: v.current_location,
      status: v.status,
    });
    setFieldErrors({});
    setFormOpen(true);
  }

  async function openDetail(id: number) {
    setDetailLoading(true);
    setDetailVehicle(null);
    try {
      const detail = await api.vehicles.get(id);
      setDetailVehicle(detail);
    } catch {
      onToast('error', 'Unable to load vehicle details.');
    } finally {
      setDetailLoading(false);
    }
  }

  function validateClient(): Record<string, string> {
    const errors: Record<string, string> = {};
    const maxYear = new Date().getFullYear() + 1;
    if (!form.registration_number.trim()) {
      errors.registration_number = 'Please enter the vehicle registration number.';
    }
    if (!form.name.trim()) errors.name = 'Please enter the vehicle name.';
    if (!form.brand.trim()) errors.brand = 'Please enter the vehicle brand.';
    if (!form.model.trim()) errors.model = 'Please enter the vehicle model.';
    const yr = Number(form.year);
    if (!Number.isInteger(yr) || yr < 1980 || yr > maxYear) {
      errors.year = `Manufacturing year must be between 1980 and ${maxYear}.`;
    }
    const miles = Number(form.mileage);
    if (form.mileage.trim() === '' || Number.isNaN(miles) || miles < 0) {
      errors.mileage = 'Mileage must be a valid non-negative number.';
    }
    if (!form.current_location.trim()) {
      errors.current_location = 'Please enter the current location.';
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
        registration_number: form.registration_number.trim().toUpperCase(),
        name: form.name.trim(),
        brand: form.brand.trim(),
        model: form.model.trim(),
        year: Number(form.year),
        mileage: Number(form.mileage),
        current_location: form.current_location.trim(),
      };
      if (editing) {
        await api.vehicles.update(editing.id, payload);
        onToast('success', 'Vehicle details updated successfully.');
      } else {
        await api.vehicles.create(payload);
        onToast('success', 'Vehicle added successfully.');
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

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.vehicles.remove(deleteTarget.id);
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

  const hasActiveFilters = search.trim() !== '' || statusFilter !== 'All' || typeFilter !== 'All';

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
            placeholder="Search registration number or name..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
            aria-label="Search vehicles"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            aria-label="Filter by vehicle type"
          >
            <option value="All">All Types</option>
            {VEHICLE_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            aria-label="Filter by vehicle status"
          >
            <option value="All">All Statuses</option>
            {VEHICLE_STATUSES.map((s) => (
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
                setTypeFilter('All');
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
          <TableSkeleton rows={6} columns={7} />
        ) : vehicles.length === 0 ? (
          <EmptyState
            icon={Truck}
            title={hasActiveFilters ? 'No matching vehicles' : 'No vehicles in fleet yet'}
            description={
              hasActiveFilters
                ? 'Try clearing your search or adjusting the type and status filters.'
                : 'Add your first vehicle to begin tracking assignments, trips, and maintenance.'
            }
            actionLabel={hasActiveFilters ? undefined : 'Add Vehicle'}
            onAction={hasActiveFilters ? undefined : openAdd}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                  <th className="px-5 py-3 whitespace-nowrap">ID</th>
                  <th className="px-4 py-3 whitespace-nowrap">Registration</th>
                  <th className="px-4 py-3 whitespace-nowrap">Vehicle</th>
                  <th className="px-4 py-3 whitespace-nowrap">Type / Fuel</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">Mileage</th>
                  <th className="px-4 py-3 whitespace-nowrap">Location</th>
                  <th className="px-4 py-3 whitespace-nowrap">Status</th>
                  <th className="px-5 py-3 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {vehicles.map((v) => (
                  <tr
                    key={v.id}
                    className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-5 py-3 font-mono text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {v.vehicle_code}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {v.registration_number}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{v.name}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {v.brand} {v.model} · {v.year}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {v.type} · {v.fuel_type}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap tabular-nums">
                      {formatNumber(v.mileage)} mi
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {v.current_location}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <StatusText status={v.status} />
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openDetail(v.id)}
                          className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-blue-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                          title="View Details"
                          aria-label={`View details for ${v.registration_number}`}
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(v)}
                          className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                          title="Edit Vehicle"
                          aria-label={`Edit ${v.registration_number}`}
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(v)}
                          className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
                          title="Delete Vehicle"
                          aria-label={`Delete ${v.registration_number}`}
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
        {!loading && vehicles.length > 0 && (
          <div className="border-t border-slate-100 px-5 py-2.5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400 tabular-nums">
            Showing {vehicles.length} vehicle{vehicles.length === 1 ? '' : 's'}
          </div>
        )}
      </div>

      {/* Add / Edit Vehicle Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit Vehicle' : 'Add Vehicle'}
        subtitle={
          editing
            ? `Updating ${editing.vehicle_code} (${editing.registration_number})`
            : 'Register a new vehicle in the fleet inventory.'
        }
      >
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="veh-reg" className={labelClass}>
                Registration Number *
              </label>
              <input
                id="veh-reg"
                type="text"
                value={form.registration_number}
                onChange={(e) => setForm({ ...form, registration_number: e.target.value })}
                placeholder="e.g. TX-4821-FR"
                className={`${inputClass} font-mono uppercase`}
              />
              <FieldError message={fieldErrors.registration_number} />
            </div>
            <div>
              <label htmlFor="veh-name" className={labelClass}>
                Vehicle Name *
              </label>
              <input
                id="veh-name"
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Freight Hauler 09"
                className={inputClass}
              />
              <FieldError message={fieldErrors.name} />
            </div>
            <div>
              <label htmlFor="veh-type" className={labelClass}>
                Vehicle Type *
              </label>
              <select
                id="veh-type"
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value })}
                className={inputClass}
              >
                {VEHICLE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <FieldError message={fieldErrors.type} />
            </div>
            <div>
              <label htmlFor="veh-fuel" className={labelClass}>
                Fuel Type *
              </label>
              <select
                id="veh-fuel"
                value={form.fuel_type}
                onChange={(e) => setForm({ ...form, fuel_type: e.target.value })}
                className={inputClass}
              >
                {FUEL_TYPES.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
              <FieldError message={fieldErrors.fuel_type} />
            </div>
            <div>
              <label htmlFor="veh-brand" className={labelClass}>
                Brand *
              </label>
              <input
                id="veh-brand"
                type="text"
                value={form.brand}
                onChange={(e) => setForm({ ...form, brand: e.target.value })}
                placeholder="e.g. Volvo"
                className={inputClass}
              />
              <FieldError message={fieldErrors.brand} />
            </div>
            <div>
              <label htmlFor="veh-model" className={labelClass}>
                Model *
              </label>
              <input
                id="veh-model"
                type="text"
                value={form.model}
                onChange={(e) => setForm({ ...form, model: e.target.value })}
                placeholder="e.g. FH16"
                className={inputClass}
              />
              <FieldError message={fieldErrors.model} />
            </div>
            <div>
              <label htmlFor="veh-year" className={labelClass}>
                Manufacturing Year *
              </label>
              <input
                id="veh-year"
                type="number"
                value={form.year}
                onChange={(e) => setForm({ ...form, year: e.target.value })}
                className={`${inputClass} font-mono`}
              />
              <FieldError message={fieldErrors.year} />
            </div>
            <div>
              <label htmlFor="veh-mileage" className={labelClass}>
                Mileage (mi) *
              </label>
              <input
                id="veh-mileage"
                type="number"
                min="0"
                value={form.mileage}
                onChange={(e) => setForm({ ...form, mileage: e.target.value })}
                className={`${inputClass} font-mono`}
              />
              <FieldError message={fieldErrors.mileage} />
            </div>
            <div>
              <label htmlFor="veh-loc" className={labelClass}>
                Current Location *
              </label>
              <input
                id="veh-loc"
                type="text"
                value={form.current_location}
                onChange={(e) => setForm({ ...form, current_location: e.target.value })}
                placeholder="e.g. Houston Hub"
                className={inputClass}
              />
              <FieldError message={fieldErrors.current_location} />
            </div>
            <div>
              <label htmlFor="veh-status" className={labelClass}>
                Vehicle Status *
              </label>
              <select
                id="veh-status"
                value={form.status}
                onChange={(e) =>
                  setForm({ ...form, status: e.target.value as VehicleStatus })
                }
                className={inputClass}
              >
                {VEHICLE_STATUSES.map((s) => (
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
              {editing ? 'Save Changes' : 'Add Vehicle'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Detail Modal */}
      <Modal
        open={detailLoading || Boolean(detailVehicle)}
        onClose={() => {
          setDetailVehicle(null);
          setDetailLoading(false);
        }}
        title={detailVehicle ? `${detailVehicle.name}` : 'Loading Vehicle Details'}
        subtitle={
          detailVehicle
            ? `${detailVehicle.vehicle_code} · ${detailVehicle.registration_number}`
            : undefined
        }
        size="xl"
      >
        {detailLoading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-blue-700 dark:text-blue-400" />
          </div>
        ) : detailVehicle ? (
          <div className="space-y-6">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Status</dt>
                <dd className="mt-1">
                  <StatusText status={detailVehicle.status} />
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Brand / Model</dt>
                <dd className="mt-1 text-sm font-medium text-slate-900 dark:text-slate-100">
                  {detailVehicle.brand} {detailVehicle.model}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Type / Fuel</dt>
                <dd className="mt-1 text-sm text-slate-900 dark:text-slate-100">
                  {detailVehicle.type} · {detailVehicle.fuel_type}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Manufacturing Year</dt>
                <dd className="mt-1 font-mono text-sm text-slate-900 dark:text-slate-100 tabular-nums">
                  {detailVehicle.year}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Mileage</dt>
                <dd className="mt-1 font-mono text-sm text-slate-900 dark:text-slate-100 tabular-nums">
                  {formatNumber(detailVehicle.mileage)} mi
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Current Location</dt>
                <dd className="mt-1 text-sm text-slate-900 dark:text-slate-100">
                  {detailVehicle.current_location}
                </dd>
              </div>
            </dl>

            <div className="border-t border-slate-200 pt-5 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Recent Trips ({detailVehicle.trips.length})
              </h3>
              {detailVehicle.trips.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                  No trips linked to this vehicle.
                </p>
              ) : (
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                        <th className="py-2 pr-3">Trip ID</th>
                        <th className="py-2 pr-3">Route</th>
                        <th className="py-2 pr-3">Driver</th>
                        <th className="py-2 pr-3">Date</th>
                        <th className="py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {detailVehicle.trips.map((t) => (
                        <tr key={t.id}>
                          <td className="py-2 pr-3 font-mono font-medium">{t.trip_code}</td>
                          <td className="py-2 pr-3">
                            {t.origin} → {t.destination}
                          </td>
                          <td className="py-2 pr-3">{t.driver_name}</td>
                          <td className="py-2 pr-3 font-mono tabular-nums">
                            {formatDate(t.departure_date)}
                          </td>
                          <td className="py-2">
                            <StatusText status={t.status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="border-t border-slate-200 pt-5 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Maintenance History ({detailVehicle.maintenance.length})
              </h3>
              {detailVehicle.maintenance.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                  No maintenance records logged for this vehicle.
                </p>
              ) : (
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                        <th className="py-2 pr-3">ID</th>
                        <th className="py-2 pr-3">Type</th>
                        <th className="py-2 pr-3">Date</th>
                        <th className="py-2 pr-3 text-right">Cost</th>
                        <th className="py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {detailVehicle.maintenance.map((m) => (
                        <tr key={m.id}>
                          <td className="py-2 pr-3 font-mono font-medium">{m.maintenance_code}</td>
                          <td className="py-2 pr-3">{m.type}</td>
                          <td className="py-2 pr-3 font-mono tabular-nums">
                            {formatDate(m.service_date)}
                          </td>
                          <td className="py-2 pr-3 text-right font-mono tabular-nums">
                            {formatCurrency(m.cost)}
                          </td>
                          <td className="py-2">
                            <StatusText status={m.status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        ) : null}
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Vehicle"
        itemLabel={
          deleteTarget
            ? `${deleteTarget.vehicle_code} (${deleteTarget.registration_number})`
            : undefined
        }
        warningNote={
          deleteTarget && ((deleteTarget.linked_trips ?? 0) > 0 || (deleteTarget.linked_maintenance ?? 0) > 0)
            ? `This will also remove ${deleteTarget.linked_trips ?? 0} linked trip record(s) and ${deleteTarget.linked_maintenance ?? 0} maintenance record(s).`
            : undefined
        }
        loading={deleting}
      />
    </div>
  );
}
