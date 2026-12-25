import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  Loader2,
  Pencil,
  Search,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import {
  MAINTENANCE_STATUSES,
  MAINTENANCE_TYPES,
  type MaintenanceRecord,
  type MaintenanceStatus,
  type MaintenanceType,
  type Vehicle,
} from '../types';
import { api, ApiRequestError } from '../lib/api';
import { addDaysISO, formatCurrency, formatDate, todayISO } from '../lib/format';
import { StatusText } from './StatusText';
import { Modal } from './Modal';
import { ConfirmModal } from './ConfirmModal';
import { EmptyState, FieldError, TableSkeleton } from './TableStates';

interface MaintenanceViewProps {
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
    type: 'Regular Service' as MaintenanceType,
    description: '',
    service_date: today,
    next_service_date: addDaysISO(today, 90),
    cost: '',
    service_center: '',
    status: 'Scheduled' as MaintenanceStatus,
  };
}

export function MaintenanceView({
  refreshKey,
  initialStatusFilter,
  openCreateTrigger,
  onChanged,
  onToast,
}: MaintenanceViewProps) {
  const [records, setRecords] = useState<MaintenanceRecord[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState(initialStatusFilter || 'All');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<MaintenanceRecord | null>(null);
  const [form, setForm] = useState(defaultForm);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  const [detailRecord, setDetailRecord] = useState<MaintenanceRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MaintenanceRecord | null>(null);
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
      api.maintenance
        .list({ search, type: typeFilter, status: statusFilter })
        .then((rows) => {
          if (!cancelled) setRecords(rows);
        })
        .catch(() => {
          if (!cancelled) onToast('error', 'Unable to load maintenance records.');
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [search, typeFilter, statusFilter, refreshKey, onToast]);

  function openAdd() {
    setEditing(null);
    setForm(defaultForm());
    setFieldErrors({});
    setFormOpen(true);
  }

  function openEdit(m: MaintenanceRecord) {
    setEditing(m);
    setForm({
      vehicle_id: String(m.vehicle_id),
      type: m.type,
      description: m.description,
      service_date: m.service_date,
      next_service_date: m.next_service_date,
      cost: String(m.cost),
      service_center: m.service_center,
      status: m.status,
    });
    setFieldErrors({});
    setFormOpen(true);
  }

  function validateClient(): Record<string, string> {
    const errors: Record<string, string> = {};
    if (!form.vehicle_id) errors.vehicle_id = 'Please select a vehicle.';
    if (!form.description.trim()) errors.description = 'Please enter a service description.';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.service_date)) {
      errors.service_date = 'Please enter a valid service date.';
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.next_service_date)) {
      errors.next_service_date = 'Please enter a valid next service date.';
    } else if (form.next_service_date < form.service_date) {
      errors.next_service_date = 'Next service date must be on or after the service date.';
    }
    const cost = Number(form.cost);
    if (form.cost.trim() === '' || Number.isNaN(cost) || cost < 0) {
      errors.cost = 'Maintenance cost must be a valid number.';
    }
    if (!form.service_center.trim()) {
      errors.service_center = 'Please enter the service center name.';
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
        description: form.description.trim(),
        cost: Number(form.cost),
        service_center: form.service_center.trim(),
      };
      if (editing) {
        await api.maintenance.update(editing.id, payload);
        onToast('success', 'Maintenance record updated successfully.');
      } else {
        await api.maintenance.create(payload);
        onToast('success', 'Maintenance scheduled successfully.');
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

  async function handleMarkCompleted(m: MaintenanceRecord) {
    try {
      await api.maintenance.update(m.id, {
        vehicle_id: m.vehicle_id,
        type: m.type,
        description: m.description,
        service_date: m.service_date,
        next_service_date: m.next_service_date,
        cost: m.cost,
        service_center: m.service_center,
        status: 'Completed',
      });
      onToast('success', 'Maintenance completed and vehicle status updated.');
      onChanged();
    } catch (err) {
      const msg = err instanceof ApiRequestError ? err.message : 'Unable to update maintenance.';
      onToast('error', msg);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.maintenance.remove(deleteTarget.id);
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

  const totalCost = records.reduce((acc, r) => acc + Number(r.cost || 0), 0);
  const hasActiveFilters =
    search.trim() !== '' || typeFilter !== 'All' || statusFilter !== 'All';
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
            placeholder="Search vehicle number or service type..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
            aria-label="Search maintenance records"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            aria-label="Filter by maintenance type"
          >
            <option value="All">All Types</option>
            {MAINTENANCE_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            aria-label="Filter by maintenance status"
          >
            <option value="All">All Statuses</option>
            {MAINTENANCE_STATUSES.map((s) => (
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
                setTypeFilter('All');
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
        ) : records.length === 0 ? (
          <EmptyState
            icon={Wrench}
            title={hasActiveFilters ? 'No matching maintenance records' : 'No maintenance scheduled'}
            description={
              hasActiveFilters
                ? 'Try clearing your search or changing the type and status filters.'
                : 'Schedule regular service, oil changes, or repairs to keep vehicles road-ready.'
            }
            actionLabel={hasActiveFilters ? undefined : 'Schedule Maintenance'}
            onAction={hasActiveFilters ? undefined : openAdd}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                  <th className="px-5 py-3 whitespace-nowrap">ID</th>
                  <th className="px-4 py-3 whitespace-nowrap">Vehicle</th>
                  <th className="px-4 py-3 whitespace-nowrap">Type / Center</th>
                  <th className="px-4 py-3 whitespace-nowrap">Service Date</th>
                  <th className="px-4 py-3 whitespace-nowrap">Next Service</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">Cost</th>
                  <th className="px-4 py-3 whitespace-nowrap">Status</th>
                  <th className="px-5 py-3 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {records.map((m) => (
                  <tr
                    key={m.id}
                    className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-5 py-3 font-mono text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {m.maintenance_code}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {m.vehicle_reg}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {m.vehicle_name}
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="font-medium text-slate-800 dark:text-slate-200">{m.type}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {m.service_center}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap tabular-nums">
                      {formatDate(m.service_date)}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap tabular-nums">
                      {formatDate(m.next_service_date)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap tabular-nums">
                      {formatCurrency(m.cost)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <StatusText status={m.status} />
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {m.status !== 'Completed' && (
                          <button
                            type="button"
                            onClick={() => handleMarkCompleted(m)}
                            className="rounded-md p-1.5 text-emerald-600 transition-colors hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/50"
                            title="Mark Completed"
                            aria-label={`Mark ${m.maintenance_code} as completed`}
                          >
                            <CheckCircle2 className="h-4 w-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setDetailRecord(m)}
                          className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-blue-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                          title="View Details"
                          aria-label={`View details for ${m.maintenance_code}`}
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(m)}
                          className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                          title="Edit Maintenance"
                          aria-label={`Edit ${m.maintenance_code}`}
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(m)}
                          className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
                          title="Delete Maintenance"
                          aria-label={`Delete ${m.maintenance_code}`}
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
        {!loading && records.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-5 py-2.5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400 tabular-nums">
            <span>
              Showing {records.length} maintenance record{records.length === 1 ? '' : 's'}
            </span>
            <span>
              Total cost: <strong className="font-mono text-slate-900 dark:text-slate-100">{formatCurrency(totalCost)}</strong>
            </span>
          </div>
        )}
      </div>

      {/* Add / Edit Maintenance Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit Maintenance Record' : 'Schedule Maintenance'}
        subtitle={
          editing
            ? `Updating ${editing.maintenance_code}`
            : 'Setting status to In Progress automatically marks the vehicle Under Maintenance.'
        }
      >
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="mnt-vehicle" className={labelClass}>
                Vehicle *
              </label>
              <select
                id="mnt-vehicle"
                value={form.vehicle_id}
                onChange={(e) => setForm({ ...form, vehicle_id: e.target.value })}
                className={inputClass}
              >
                <option value="">Select vehicle...</option>
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.registration_number} — {v.name} ({v.status})
                  </option>
                ))}
              </select>
              <FieldError message={fieldErrors.vehicle_id} />
            </div>
            <div>
              <label htmlFor="mnt-type" className={labelClass}>
                Maintenance Type *
              </label>
              <select
                id="mnt-type"
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value as MaintenanceType })}
                className={inputClass}
              >
                {MAINTENANCE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <FieldError message={fieldErrors.type} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="mnt-desc" className={labelClass}>
                Service Description *
              </label>
              <textarea
                id="mnt-desc"
                rows={2}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Describe inspection, parts replaced, or repair work..."
                className={inputClass}
              />
              <FieldError message={fieldErrors.description} />
            </div>
            <div>
              <label htmlFor="mnt-date" className={labelClass}>
                Service Date *
              </label>
              <input
                id="mnt-date"
                type="date"
                value={form.service_date}
                onChange={(e) => setForm({ ...form, service_date: e.target.value })}
                className={`${inputClass} font-mono`}
              />
              <FieldError message={fieldErrors.service_date} />
            </div>
            <div>
              <label htmlFor="mnt-next-date" className={labelClass}>
                Next Service Date *
              </label>
              <input
                id="mnt-next-date"
                type="date"
                value={form.next_service_date}
                onChange={(e) => setForm({ ...form, next_service_date: e.target.value })}
                className={`${inputClass} font-mono`}
              />
              <FieldError message={fieldErrors.next_service_date} />
            </div>
            <div>
              <label htmlFor="mnt-cost" className={labelClass}>
                Maintenance Cost ($) *
              </label>
              <input
                id="mnt-cost"
                type="number"
                step="0.01"
                min="0"
                value={form.cost}
                onChange={(e) => setForm({ ...form, cost: e.target.value })}
                placeholder="0.00"
                className={`${inputClass} font-mono`}
              />
              <FieldError message={fieldErrors.cost} />
            </div>
            <div>
              <label htmlFor="mnt-center" className={labelClass}>
                Service Center *
              </label>
              <input
                id="mnt-center"
                type="text"
                value={form.service_center}
                onChange={(e) => setForm({ ...form, service_center: e.target.value })}
                placeholder="e.g. Bayside Heavy Service"
                className={inputClass}
              />
              <FieldError message={fieldErrors.service_center} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="mnt-status" className={labelClass}>
                Maintenance Status *
              </label>
              <select
                id="mnt-status"
                value={form.status}
                onChange={(e) =>
                  setForm({ ...form, status: e.target.value as MaintenanceStatus })
                }
                className={inputClass}
              >
                {MAINTENANCE_STATUSES.map((s) => (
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
              {editing ? 'Save Changes' : 'Schedule Maintenance'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Details Modal */}
      <Modal
        open={Boolean(detailRecord)}
        onClose={() => setDetailRecord(null)}
        title={detailRecord ? `${detailRecord.type}` : ''}
        subtitle={
          detailRecord
            ? `${detailRecord.maintenance_code} · ${detailRecord.vehicle_reg} (${detailRecord.vehicle_name})`
            : undefined
        }
      >
        {detailRecord && (
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4">
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">Status</dt>
              <dd className="mt-1">
                <StatusText status={detailRecord.status} />
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">Maintenance Cost</dt>
              <dd className="mt-1 font-mono text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {formatCurrency(detailRecord.cost)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">Service Date</dt>
              <dd className="mt-1 font-mono text-sm text-slate-900 dark:text-slate-100 tabular-nums">
                {formatDate(detailRecord.service_date)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">Next Service Date</dt>
              <dd className="mt-1 font-mono text-sm text-slate-900 dark:text-slate-100 tabular-nums">
                {formatDate(detailRecord.next_service_date)}
              </dd>
            </div>
            <div className="col-span-2">
              <dt className="text-xs text-slate-500 dark:text-slate-400">Service Center</dt>
              <dd className="mt-1 text-sm text-slate-900 dark:text-slate-100">
                {detailRecord.service_center}
              </dd>
            </div>
            <div className="col-span-2">
              <dt className="text-xs text-slate-500 dark:text-slate-400">Service Description</dt>
              <dd className="mt-1 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                {detailRecord.description}
              </dd>
            </div>
          </dl>
        )}
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Maintenance Record"
        itemLabel={
          deleteTarget
            ? `${deleteTarget.maintenance_code} (${deleteTarget.vehicle_reg})`
            : undefined
        }
        loading={deleting}
      />
    </div>
  );
}
