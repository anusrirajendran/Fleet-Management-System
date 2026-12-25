import { useEffect, useState } from 'react';
import { Eye, Loader2, Pencil, Search, Trash2, Users, X } from 'lucide-react';
import {
  DRIVER_STATUSES,
  type Driver,
  type DriverStatus,
  type Vehicle,
} from '../types';
import { api, ApiRequestError, type DriverDetail } from '../lib/api';
import { formatDate, isExpiringSoon, todayISO, addDaysISO } from '../lib/format';
import { StatusText } from './StatusText';
import { Modal } from './Modal';
import { ConfirmModal } from './ConfirmModal';
import { EmptyState, FieldError, TableSkeleton } from './TableStates';

interface DriversViewProps {
  refreshKey: number;
  initialStatusFilter?: string;
  openCreateTrigger: number;
  onChanged: () => void;
  onToast: (type: 'success' | 'error', text: string) => void;
}

const emptyForm = {
  name: '',
  email: '',
  phone: '',
  address: '',
  license_number: '',
  license_expiry: addDaysISO(todayISO(), 365),
  experience_years: '3',
  assigned_vehicle_id: '',
  status: 'Available' as DriverStatus,
};

export function DriversView({
  refreshKey,
  initialStatusFilter,
  openCreateTrigger,
  onChanged,
  onToast,
}: DriversViewProps) {
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState(initialStatusFilter || 'All');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Driver | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  const [detailDriver, setDetailDriver] = useState<DriverDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Driver | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (initialStatusFilter) setStatusFilter(initialStatusFilter);
  }, [initialStatusFilter]);

  useEffect(() => {
    if (openCreateTrigger > 0) openAdd();
  }, [openCreateTrigger]);

  useEffect(() => {
    api.vehicles
      .list()
      .then(setVehicles)
      .catch(() => {});
  }, [refreshKey]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(() => {
      api.drivers
        .list({ search, status: statusFilter })
        .then((rows) => {
          if (!cancelled) setDrivers(rows);
        })
        .catch(() => {
          if (!cancelled) onToast('error', 'Unable to load drivers.');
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
    setForm(emptyForm);
    setFieldErrors({});
    setFormOpen(true);
  }

  function openEdit(d: Driver) {
    setEditing(d);
    setForm({
      name: d.name,
      email: d.email,
      phone: d.phone,
      address: d.address,
      license_number: d.license_number,
      license_expiry: d.license_expiry,
      experience_years: String(d.experience_years),
      assigned_vehicle_id: d.assigned_vehicle_id ? String(d.assigned_vehicle_id) : '',
      status: d.status,
    });
    setFieldErrors({});
    setFormOpen(true);
  }

  async function openDetail(id: number) {
    setDetailLoading(true);
    setDetailDriver(null);
    try {
      const detail = await api.drivers.get(id);
      setDetailDriver(detail);
    } catch {
      onToast('error', 'Unable to load driver details.');
    } finally {
      setDetailLoading(false);
    }
  }

  function validateClient(): Record<string, string> {
    const errors: Record<string, string> = {};
    if (!form.name.trim()) errors.name = 'Please enter the driver name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      errors.email = 'Please enter a valid email address.';
    }
    const digits = form.phone.replace(/\D/g, '');
    if (!/^[+\d()\-\s]{7,20}$/.test(form.phone.trim()) || digits.length < 7) {
      errors.phone = 'Please enter a valid phone number.';
    }
    if (!form.address.trim()) errors.address = 'Please enter the driver address.';
    if (!form.license_number.trim()) {
      errors.license_number = 'Please enter the driving license number.';
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.license_expiry)) {
      errors.license_expiry = 'Please enter a valid license expiry date.';
    }
    const exp = Number(form.experience_years);
    if (form.experience_years.trim() === '' || Number.isNaN(exp) || exp < 0 || exp > 70) {
      errors.experience_years = 'Experience must be a valid number of years.';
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
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        address: form.address.trim(),
        license_number: form.license_number.trim().toUpperCase(),
        experience_years: Number(form.experience_years),
        assigned_vehicle_id: form.assigned_vehicle_id ? Number(form.assigned_vehicle_id) : null,
      };
      if (editing) {
        await api.drivers.update(editing.id, payload);
        onToast('success', 'Driver details updated successfully.');
      } else {
        await api.drivers.create(payload);
        onToast('success', 'Driver added successfully.');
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
      await api.drivers.remove(deleteTarget.id);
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
            placeholder="Search name, phone, or license..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
            aria-label="Search drivers"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            aria-label="Filter by driver status"
          >
            <option value="All">All Statuses</option>
            {DRIVER_STATUSES.map((s) => (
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
          <TableSkeleton rows={6} columns={7} />
        ) : drivers.length === 0 ? (
          <EmptyState
            icon={Users}
            title={hasActiveFilters ? 'No matching drivers' : 'No drivers registered yet'}
            description={
              hasActiveFilters
                ? 'Try adjusting your search query or status filter.'
                : 'Add drivers with valid license details so you can assign them to trips.'
            }
            actionLabel={hasActiveFilters ? undefined : 'Add Driver'}
            onAction={hasActiveFilters ? undefined : openAdd}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                  <th className="px-5 py-3 whitespace-nowrap">ID</th>
                  <th className="px-4 py-3 whitespace-nowrap">Driver</th>
                  <th className="px-4 py-3 whitespace-nowrap">Phone</th>
                  <th className="px-4 py-3 whitespace-nowrap">License / Expiry</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">Exp.</th>
                  <th className="px-4 py-3 whitespace-nowrap">Assigned Vehicle</th>
                  <th className="px-4 py-3 whitespace-nowrap">Status</th>
                  <th className="px-5 py-3 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {drivers.map((d) => {
                  const expiring = isExpiringSoon(d.license_expiry);
                  return (
                    <tr
                      key={d.id}
                      className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-5 py-3 font-mono text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {d.driver_code}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-medium text-slate-900 dark:text-slate-100">{d.name}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">{d.email}</div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap tabular-nums">
                        {d.phone}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-mono text-xs font-medium text-slate-800 dark:text-slate-200">
                          {d.license_number}
                        </div>
                        <div
                          className={`font-mono text-xs tabular-nums ${
                            expiring
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          Exp. {formatDate(d.license_expiry)}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap tabular-nums">
                        {d.experience_years} yrs
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {d.assigned_vehicle_reg ? (
                          <span className="font-mono">{d.assigned_vehicle_reg}</span>
                        ) : (
                          <span className="text-slate-400">Unassigned</span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <StatusText status={d.status} />
                      </td>
                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openDetail(d.id)}
                            className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-blue-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                            title="View Details"
                            aria-label={`View details for ${d.name}`}
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(d)}
                            className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                            title="Edit Driver"
                            aria-label={`Edit ${d.name}`}
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(d)}
                            className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
                            title="Delete Driver"
                            aria-label={`Delete ${d.name}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {!loading && drivers.length > 0 && (
          <div className="border-t border-slate-100 px-5 py-2.5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400 tabular-nums">
            Showing {drivers.length} driver{drivers.length === 1 ? '' : 's'}
          </div>
        )}
      </div>

      {/* Add / Edit Driver Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit Driver' : 'Add Driver'}
        subtitle={
          editing
            ? `Updating ${editing.driver_code} (${editing.name})`
            : 'Add a licensed driver to your fleet roster.'
        }
      >
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="drv-name" className={labelClass}>
                Driver Name *
              </label>
              <input
                id="drv-name"
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Jordan Ellis"
                className={inputClass}
              />
              <FieldError message={fieldErrors.name} />
            </div>
            <div>
              <label htmlFor="drv-email" className={labelClass}>
                Email *
              </label>
              <input
                id="drv-email"
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="driver@fleetline.co"
                className={inputClass}
              />
              <FieldError message={fieldErrors.email} />
            </div>
            <div>
              <label htmlFor="drv-phone" className={labelClass}>
                Phone Number *
              </label>
              <input
                id="drv-phone"
                type="tel"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="+1 (555) 123-4567"
                className={`${inputClass} font-mono`}
              />
              <FieldError message={fieldErrors.phone} />
            </div>
            <div>
              <label htmlFor="drv-exp" className={labelClass}>
                Experience (Years) *
              </label>
              <input
                id="drv-exp"
                type="number"
                min="0"
                max="70"
                step="0.5"
                value={form.experience_years}
                onChange={(e) => setForm({ ...form, experience_years: e.target.value })}
                className={`${inputClass} font-mono`}
              />
              <FieldError message={fieldErrors.experience_years} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="drv-address" className={labelClass}>
                Address *
              </label>
              <input
                id="drv-address"
                type="text"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                placeholder="Street address, city, state"
                className={inputClass}
              />
              <FieldError message={fieldErrors.address} />
            </div>
            <div>
              <label htmlFor="drv-license" className={labelClass}>
                Driving License Number *
              </label>
              <input
                id="drv-license"
                type="text"
                value={form.license_number}
                onChange={(e) => setForm({ ...form, license_number: e.target.value })}
                placeholder="e.g. TX-CDL-994210"
                className={`${inputClass} font-mono uppercase`}
              />
              <FieldError message={fieldErrors.license_number} />
            </div>
            <div>
              <label htmlFor="drv-expiry" className={labelClass}>
                License Expiry Date *
              </label>
              <input
                id="drv-expiry"
                type="date"
                value={form.license_expiry}
                onChange={(e) => setForm({ ...form, license_expiry: e.target.value })}
                className={`${inputClass} font-mono`}
              />
              <FieldError message={fieldErrors.license_expiry} />
            </div>
            <div>
              <label htmlFor="drv-vehicle" className={labelClass}>
                Assigned Vehicle (Optional)
              </label>
              <select
                id="drv-vehicle"
                value={form.assigned_vehicle_id}
                onChange={(e) => setForm({ ...form, assigned_vehicle_id: e.target.value })}
                className={inputClass}
              >
                <option value="">None</option>
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.registration_number} — {v.name} ({v.status})
                  </option>
                ))}
              </select>
              <FieldError message={fieldErrors.assigned_vehicle_id} />
            </div>
            <div>
              <label htmlFor="drv-status" className={labelClass}>
                Driver Status *
              </label>
              <select
                id="drv-status"
                value={form.status}
                onChange={(e) =>
                  setForm({ ...form, status: e.target.value as DriverStatus })
                }
                className={inputClass}
              >
                {DRIVER_STATUSES.map((s) => (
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
              {editing ? 'Save Changes' : 'Add Driver'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Driver Details Modal */}
      <Modal
        open={detailLoading || Boolean(detailDriver)}
        onClose={() => {
          setDetailDriver(null);
          setDetailLoading(false);
        }}
        title={detailDriver ? detailDriver.name : 'Loading Driver Details'}
        subtitle={detailDriver ? `${detailDriver.driver_code} · ${detailDriver.email}` : undefined}
        size="xl"
      >
        {detailLoading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-blue-700 dark:text-blue-400" />
          </div>
        ) : detailDriver ? (
          <div className="space-y-6">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Status</dt>
                <dd className="mt-1">
                  <StatusText status={detailDriver.status} />
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Phone</dt>
                <dd className="mt-1 font-mono text-sm text-slate-900 dark:text-slate-100 tabular-nums">
                  {detailDriver.phone}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Experience</dt>
                <dd className="mt-1 font-mono text-sm text-slate-900 dark:text-slate-100 tabular-nums">
                  {detailDriver.experience_years} years
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">License Number</dt>
                <dd className="mt-1 font-mono text-sm font-medium text-slate-900 dark:text-slate-100">
                  {detailDriver.license_number}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">License Expiry</dt>
                <dd className="mt-1 font-mono text-sm text-slate-900 dark:text-slate-100 tabular-nums">
                  {formatDate(detailDriver.license_expiry)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Assigned Vehicle</dt>
                <dd className="mt-1 text-sm text-slate-900 dark:text-slate-100">
                  {detailDriver.assigned_vehicle_reg
                    ? `${detailDriver.assigned_vehicle_reg} (${detailDriver.assigned_vehicle_name})`
                    : 'Unassigned'}
                </dd>
              </div>
              <div className="col-span-2 sm:col-span-3">
                <dt className="text-xs text-slate-500 dark:text-slate-400">Address</dt>
                <dd className="mt-1 text-sm text-slate-900 dark:text-slate-100">
                  {detailDriver.address}
                </dd>
              </div>
            </dl>

            <div className="border-t border-slate-200 pt-5 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Trip History ({detailDriver.trips.length})
              </h3>
              {detailDriver.trips.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                  No trips assigned to this driver yet.
                </p>
              ) : (
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                        <th className="py-2 pr-3">Trip ID</th>
                        <th className="py-2 pr-3">Route</th>
                        <th className="py-2 pr-3">Vehicle</th>
                        <th className="py-2 pr-3">Departure</th>
                        <th className="py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {detailDriver.trips.map((t) => (
                        <tr key={t.id}>
                          <td className="py-2 pr-3 font-mono font-medium">{t.trip_code}</td>
                          <td className="py-2 pr-3">
                            {t.origin} → {t.destination}
                          </td>
                          <td className="py-2 pr-3 font-mono">{t.vehicle_reg}</td>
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
          </div>
        ) : null}
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Driver"
        itemLabel={deleteTarget ? `${deleteTarget.driver_code} (${deleteTarget.name})` : undefined}
        warningNote={
          deleteTarget && (deleteTarget.linked_trips ?? 0) > 0
            ? `This will also remove ${deleteTarget.linked_trips} linked trip record(s) and update affected vehicle availability.`
            : undefined
        }
        loading={deleting}
      />
    </div>
  );
}
