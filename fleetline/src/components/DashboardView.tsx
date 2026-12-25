import { ArrowRight, Calendar, Route, Wrench } from 'lucide-react';
import type { DashboardSummary, ModuleKey } from '../types';
import { formatCurrency, formatDate, formatNumber } from '../lib/format';
import { StatusText } from './StatusText';

interface DashboardViewProps {
  data: DashboardSummary | null;
  loading: boolean;
  onNavigate: (module: ModuleKey, presetStatus?: string) => void;
  onQuickCompleteTrip: (tripId: number) => void;
  onQuickCompleteMaintenance: (id: number) => void;
}

export function DashboardView({
  data,
  loading,
  onNavigate,
  onQuickCompleteTrip,
  onQuickCompleteMaintenance,
}: DashboardViewProps) {
  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200 sm:grid-cols-2 xl:grid-cols-3 dark:border-slate-800 dark:bg-slate-800">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="bg-white p-6 dark:bg-slate-900">
              <div className="h-3.5 w-32 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
              <div className="mt-4 h-9 w-20 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
              <div className="mt-3 h-3 w-40 animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
            </div>
          ))}
        </div>
        <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
      </div>
    );
  }

  if (!data) {
    return null;
  }

  const { stats, recentTrips, upcomingMaintenance } = data;

  const kpis: Array<{
    label: string;
    value: number;
    caption: string;
    target: ModuleKey;
    presetStatus?: string;
    accent?: 'blue' | 'emerald' | 'amber' | 'neutral';
  }> = [
    {
      label: 'Total Vehicles',
      value: stats.totalVehicles,
      caption: `${stats.inUseVehicles} in use · ${stats.inactiveVehicles} inactive`,
      target: 'vehicles',
      accent: 'blue',
    },
    {
      label: 'Available Vehicles',
      value: stats.availableVehicles,
      caption: 'Ready for trip assignment',
      target: 'vehicles',
      presetStatus: 'Available',
      accent: 'emerald',
    },
    {
      label: 'Total Drivers',
      value: stats.totalDrivers,
      caption: `${stats.availableDrivers} available · ${stats.onTripDrivers} on trip`,
      target: 'drivers',
      accent: 'neutral',
    },
    {
      label: 'Vehicles Under Maintenance',
      value: stats.vehiclesUnderMaintenance,
      caption: `${stats.scheduledMaintenance} scheduled service`,
      target: 'maintenance',
      presetStatus: 'In Progress',
      accent: 'amber',
    },
    {
      label: 'Total Trips',
      value: stats.totalTrips,
      caption: `${stats.inProgressTrips} in progress · ${stats.scheduledTrips} scheduled`,
      target: 'trips',
      accent: 'blue',
    },
    {
      label: 'Completed Trips',
      value: stats.completedTrips,
      caption: `${formatNumber(Math.round(stats.totalDistance))} mi total logged`,
      target: 'trips',
      presetStatus: 'Completed',
      accent: 'emerald',
    },
  ];

  const vehicleBars = [
    { label: 'Available', count: stats.availableVehicles, color: 'bg-emerald-600 dark:bg-emerald-500' },
    { label: 'In Use', count: stats.inUseVehicles, color: 'bg-blue-600 dark:bg-blue-500' },
    { label: 'Under Maintenance', count: stats.vehiclesUnderMaintenance, color: 'bg-amber-500 dark:bg-amber-400' },
    { label: 'Inactive', count: stats.inactiveVehicles, color: 'bg-slate-400 dark:bg-slate-600' },
  ];

  const tripBars = [
    { label: 'Completed', count: stats.completedTrips, color: 'bg-emerald-600 dark:bg-emerald-500' },
    { label: 'In Progress', count: stats.inProgressTrips, color: 'bg-blue-600 dark:bg-blue-500' },
    { label: 'Scheduled', count: stats.scheduledTrips, color: 'bg-amber-500 dark:bg-amber-400' },
    { label: 'Cancelled', count: stats.cancelledTrips, color: 'bg-rose-500 dark:bg-rose-400' },
  ];

  return (
    <div className="space-y-6">
      {/* 6 Required Fleet KPIs in a unified hairline grid (single elevation, no nested cards) */}
      <section aria-label="Fleet key metrics">
        <div className="grid grid-cols-1 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200 sm:grid-cols-2 xl:grid-cols-3 dark:border-slate-800 dark:bg-slate-800">
          {kpis.map((kpi) => (
            <button
              key={kpi.label}
              type="button"
              onClick={() => onNavigate(kpi.target, kpi.presetStatus)}
              className="group flex flex-col items-start justify-between bg-white px-6 py-5 text-left transition-colors hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800/70"
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="text-sm font-medium text-slate-600 dark:text-slate-400">
                  {kpi.label}
                </span>
                <ArrowRight
                  className="h-4 w-4 text-slate-400 opacity-0 transition-all group-hover:translate-x-0.5 group-hover:text-blue-700 group-hover:opacity-100 dark:group-hover:text-blue-400"
                  aria-hidden="true"
                />
              </div>
              <p
                className={`mt-2.5 font-mono text-3xl font-semibold tracking-tight tabular-nums ${
                  kpi.accent === 'blue'
                    ? 'text-blue-700 dark:text-blue-400'
                    : kpi.accent === 'emerald'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : kpi.accent === 'amber'
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-slate-900 dark:text-slate-100'
                }`}
              >
                {formatNumber(kpi.value)}
              </p>
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {kpi.caption}
              </p>
            </button>
          ))}
        </div>
      </section>

      {/* Fleet Breakdown & Operational Totals */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-baseline justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Vehicle Availability Breakdown
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Current distribution across {stats.totalVehicles} fleet vehicles
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('vehicles')}
              className="text-xs font-medium text-blue-700 hover:underline dark:text-blue-400 whitespace-nowrap shrink-0"
            >
              Manage Vehicles
            </button>
          </div>
          <div className="mt-5 space-y-4">
            {vehicleBars.map((bar) => {
              const pct = stats.totalVehicles > 0 ? Math.round((bar.count / stats.totalVehicles) * 100) : 0;
              return (
                <div key={bar.label} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-300">{bar.label}</span>
                    <span className="font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                      {bar.count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className={`h-full rounded-full ${bar.color}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-baseline justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Trip Status & Cost Summary
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Cumulative operating totals across all records
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('trips')}
              className="text-xs font-medium text-blue-700 hover:underline dark:text-blue-400 whitespace-nowrap shrink-0"
            >
              View Trips
            </button>
          </div>
          <div className="mt-5 space-y-4">
            {tripBars.map((bar) => {
              const pct = stats.totalTrips > 0 ? Math.round((bar.count / stats.totalTrips) * 100) : 0;
              return (
                <div key={bar.label} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-300">{bar.label}</span>
                    <span className="font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                      {bar.count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className={`h-full rounded-full ${bar.color}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-5 grid grid-cols-2 gap-4 border-t border-slate-100 pt-4 dark:border-slate-800">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Maintenance Spend</p>
              <p className="mt-1 font-mono text-lg font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {formatCurrency(stats.totalMaintenanceCost)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Trip Fuel Spend</p>
              <p className="mt-1 font-mono text-lg font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {formatCurrency(stats.totalFuelCost)}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Active & Recent Trips */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <Route className="h-4 w-4 text-blue-700 dark:text-blue-400" aria-hidden="true" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Recent & Active Trips
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('trips')}
            className="text-xs font-medium text-blue-700 hover:underline dark:text-blue-400 whitespace-nowrap shrink-0"
          >
            All Trips
          </button>
        </div>
        {recentTrips.length === 0 ? (
          <p className="px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
            No trips recorded yet. Create a trip to track vehicle and driver assignments.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                  <th className="px-6 py-3 whitespace-nowrap">Trip ID</th>
                  <th className="px-4 py-3 whitespace-nowrap">Route</th>
                  <th className="px-4 py-3 whitespace-nowrap">Vehicle</th>
                  <th className="px-4 py-3 whitespace-nowrap">Driver</th>
                  <th className="px-4 py-3 whitespace-nowrap">Departure</th>
                  <th className="px-4 py-3 whitespace-nowrap">Status</th>
                  <th className="px-6 py-3 text-right whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {recentTrips.map((trip) => (
                  <tr
                    key={trip.id}
                    className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-6 py-3 font-mono text-xs font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {trip.trip_code}
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {trip.origin} <span className="text-slate-400">→</span> {trip.destination}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {trip.vehicle_reg}
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {trip.driver_name}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap tabular-nums">
                      {formatDate(trip.departure_date)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <StatusText status={trip.status} />
                    </td>
                    <td className="px-6 py-3 text-right whitespace-nowrap">
                      {trip.status === 'In Progress' || trip.status === 'Scheduled' ? (
                        <button
                          type="button"
                          onClick={() => onQuickCompleteTrip(trip.id)}
                          className="text-xs font-medium text-blue-700 hover:underline dark:text-blue-400"
                        >
                          Mark Completed
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Upcoming & Active Maintenance */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <Wrench className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Maintenance Schedule
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('maintenance')}
            className="text-xs font-medium text-blue-700 hover:underline dark:text-blue-400 whitespace-nowrap shrink-0"
          >
            All Maintenance
          </button>
        </div>
        {upcomingMaintenance.length === 0 ? (
          <p className="px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
            No scheduled or active maintenance right now. All serviced vehicles are up to date.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                  <th className="px-6 py-3 whitespace-nowrap">ID</th>
                  <th className="px-4 py-3 whitespace-nowrap">Vehicle</th>
                  <th className="px-4 py-3 whitespace-nowrap">Service Type</th>
                  <th className="px-4 py-3 whitespace-nowrap">Service Date</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">Est. Cost</th>
                  <th className="px-4 py-3 whitespace-nowrap">Status</th>
                  <th className="px-6 py-3 text-right whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {upcomingMaintenance.map((m) => (
                  <tr
                    key={m.id}
                    className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-6 py-3 font-mono text-xs font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {m.maintenance_code}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="font-mono text-xs font-medium text-slate-900 dark:text-slate-100">
                        {m.vehicle_reg}
                      </span>
                      <span className="mx-1.5 text-slate-300 dark:text-slate-600">·</span>
                      <span className="text-xs text-slate-600 dark:text-slate-400">
                        {m.vehicle_name}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {m.type}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap tabular-nums">
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                        {formatDate(m.service_date)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap tabular-nums">
                      {formatCurrency(m.cost)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <StatusText status={m.status} />
                    </td>
                    <td className="px-6 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onQuickCompleteMaintenance(m.id)}
                        className="text-xs font-medium text-blue-700 hover:underline dark:text-blue-400"
                      >
                        Mark Completed
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
