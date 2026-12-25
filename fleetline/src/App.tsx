import { useCallback, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Menu,
  Moon,
  Plus,
  Route,
  Sun,
  Truck,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import type { DashboardSummary, ModuleKey } from './types';
import { api, ApiRequestError } from './lib/api';
import { DashboardView } from './components/DashboardView';
import { VehiclesView } from './components/VehiclesView';
import { DriversView } from './components/DriversView';
import { MaintenanceView } from './components/MaintenanceView';
import { TripsView } from './components/TripsView';
import { ToastContainer, type ToastMessage } from './components/Toast';

const NAV_ITEMS: Array<{
  key: ModuleKey;
  label: string;
  title: string;
  subtitle: string;
  ctaLabel?: string;
  icon: typeof LayoutDashboard;
}> = [
  {
    key: 'dashboard',
    label: 'Dashboard',
    title: 'Fleet Dashboard',
    subtitle: 'Monitor fleet capacity, trips, and upcoming maintenance.',
    ctaLabel: 'Create Trip',
    icon: LayoutDashboard,
  },
  {
    key: 'vehicles',
    label: 'Vehicles',
    title: 'Vehicle Management',
    subtitle: 'Add, update, and track availability across all fleet vehicles.',
    ctaLabel: 'Add Vehicle',
    icon: Truck,
  },
  {
    key: 'drivers',
    label: 'Drivers',
    title: 'Driver Management',
    subtitle: 'Maintain licensed driver records and vehicle assignments.',
    ctaLabel: 'Add Driver',
    icon: Users,
  },
  {
    key: 'maintenance',
    label: 'Maintenance',
    title: 'Maintenance Management',
    subtitle: 'Schedule vehicle servicing, repairs, and track maintenance costs.',
    ctaLabel: 'Schedule Service',
    icon: Wrench,
  },
  {
    key: 'trips',
    label: 'Trips',
    title: 'Trip Management',
    subtitle: 'Assign available vehicles and drivers and track trip status.',
    ctaLabel: 'Create Trip',
    icon: Route,
  },
];

export default function App() {
  const [activeModule, setActiveModule] = useState<ModuleKey>('dashboard');
  const [presetFilter, setPresetFilter] = useState<string | undefined>(undefined);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('fleetline-theme');
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
    } catch {
      return false;
    }
  });

  const [dashboard, setDashboard] = useState<DashboardSummary | null>(null);
  const [dashboardLoading, setDashboardLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);

  const [createTriggers, setCreateTriggers] = useState<Record<ModuleKey, number>>({
    dashboard: 0,
    vehicles: 0,
    drivers: 0,
    maintenance: 0,
    trips: 0,
  });

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem('fleetline-theme', darkMode ? 'dark' : 'light');
    } catch {
      // Ignore storage errors
    }
  }, [darkMode]);

  const addToast = useCallback((type: 'success' | 'error', text: string) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const loadDashboard = useCallback(async () => {
    setDashboardLoading(true);
    try {
      const summary = await api.dashboard();
      setDashboard(summary);
    } catch {
      addToast('error', 'Unable to load dashboard summary.');
    } finally {
      setDashboardLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard, refreshKey]);

  const triggerRefresh = useCallback(() => {
    setRefreshKey((k) => k + 1);
  }, []);

  const handleNavigate = useCallback((module: ModuleKey, statusFilter?: string) => {
    setActiveModule(module);
    setPresetFilter(statusFilter);
    setMobileMenuOpen(false);
  }, []);

  const handlePrimaryCta = useCallback(() => {
    if (activeModule === 'dashboard') {
      setActiveModule('trips');
      setPresetFilter(undefined);
      setCreateTriggers((prev) => ({ ...prev, trips: prev.trips + 1 }));
      return;
    }
    setCreateTriggers((prev) => ({ ...prev, [activeModule]: prev[activeModule] + 1 }));
  }, [activeModule]);

  const handleQuickCompleteTrip = useCallback(
    async (tripId: number) => {
      try {
        const trip = await api.trips.get(tripId);
        await api.trips.update(tripId, {
          vehicle_id: trip.vehicle_id,
          driver_id: trip.driver_id,
          origin: trip.origin,
          destination: trip.destination,
          departure_date: trip.departure_date,
          expected_arrival_date: trip.expected_arrival_date,
          distance: trip.distance,
          fuel_cost: trip.fuel_cost,
          status: 'Completed',
        });
        addToast('success', 'Trip completed. Vehicle and driver are now available.');
        triggerRefresh();
      } catch (err) {
        const msg = err instanceof ApiRequestError ? err.message : 'Unable to complete trip.';
        addToast('error', msg);
      }
    },
    [addToast, triggerRefresh]
  );

  const handleQuickCompleteMaintenance = useCallback(
    async (maintId: number) => {
      try {
        const record = await api.maintenance.get(maintId);
        await api.maintenance.update(maintId, {
          vehicle_id: record.vehicle_id,
          type: record.type,
          description: record.description,
          service_date: record.service_date,
          next_service_date: record.next_service_date,
          cost: record.cost,
          service_center: record.service_center,
          status: 'Completed',
        });
        addToast('success', 'Maintenance completed and vehicle status updated.');
        triggerRefresh();
      } catch (err) {
        const msg =
          err instanceof ApiRequestError ? err.message : 'Unable to update maintenance record.';
        addToast('error', msg);
      }
    },
    [addToast, triggerRefresh]
  );

  const currentNav = NAV_ITEMS.find((i) => i.key === activeModule) ?? NAV_ITEMS[0];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-[1px] lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      <div className="flex min-h-screen">
        {/* Sidebar Navigation */}
        <aside
          className={`fixed inset-y-0 left-0 z-50 flex w-60 flex-col border-r border-slate-200 bg-white transition-transform duration-200 lg:sticky lg:top-0 lg:z-20 lg:h-screen lg:translate-x-0 dark:border-slate-800 dark:bg-slate-900 ${
            mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5 dark:border-slate-800">
            <button
              type="button"
              onClick={() => handleNavigate('dashboard')}
              className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-700 text-white dark:bg-blue-600">
                <Truck className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
                FleetLine
              </span>
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden dark:text-slate-400 dark:hover:bg-slate-800"
              aria-label="Close navigation menu"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <nav className="flex-1 space-y-1 px-3 py-4" aria-label="Primary navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeModule === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => handleNavigate(item.key)}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-blue-50 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
                  }`}
                  aria-current={isActive ? 'page' : undefined}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive ? 'text-blue-700 dark:text-blue-400' : 'text-slate-400 dark:text-slate-500'
                    }`}
                    aria-hidden="true"
                  />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Theme Toggle in Sidebar Footer */}
          <div className="border-t border-slate-200 p-3 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setDarkMode((prev) => !prev)}
              className="flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 whitespace-nowrap shrink-0"
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              <span className="inline-flex items-center gap-2.5">
                {darkMode ? (
                  <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
                ) : (
                  <Moon className="h-4 w-4 text-slate-500" aria-hidden="true" />
                )}
                <span>{darkMode ? 'Light Mode' : 'Dark Mode'}</span>
              </span>
            </button>
          </div>
        </aside>

        {/* Main Workspace */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Single-Row Top Header */}
          <header className="sticky top-0 z-10 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-6 lg:px-8 dark:border-slate-800 dark:bg-slate-900/95">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden dark:text-slate-300 dark:hover:bg-slate-800"
                aria-label="Open navigation menu"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <h1 className="truncate font-display text-lg font-semibold text-slate-900 sm:text-xl dark:text-slate-100">
                  {currentNav.title}
                </h1>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              {currentNav.ctaLabel && (
                <button
                  type="button"
                  onClick={handlePrimaryCta}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>{currentNav.ctaLabel}</span>
                </button>
              )}
            </div>
          </header>

          {/* Module Content */}
          <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
            <p className="mb-5 text-sm text-slate-600 dark:text-slate-400">
              {currentNav.subtitle}
            </p>

            {activeModule === 'dashboard' && (
              <DashboardView
                data={dashboard}
                loading={dashboardLoading}
                onNavigate={handleNavigate}
                onQuickCompleteTrip={handleQuickCompleteTrip}
                onQuickCompleteMaintenance={handleQuickCompleteMaintenance}
              />
            )}

            {activeModule === 'vehicles' && (
              <VehiclesView
                refreshKey={refreshKey}
                initialStatusFilter={presetFilter}
                openCreateTrigger={createTriggers.vehicles}
                onChanged={triggerRefresh}
                onToast={addToast}
              />
            )}

            {activeModule === 'drivers' && (
              <DriversView
                refreshKey={refreshKey}
                initialStatusFilter={presetFilter}
                openCreateTrigger={createTriggers.drivers}
                onChanged={triggerRefresh}
                onToast={addToast}
              />
            )}

            {activeModule === 'maintenance' && (
              <MaintenanceView
                refreshKey={refreshKey}
                initialStatusFilter={presetFilter}
                openCreateTrigger={createTriggers.maintenance}
                onChanged={triggerRefresh}
                onToast={addToast}
              />
            )}

            {activeModule === 'trips' && (
              <TripsView
                refreshKey={refreshKey}
                initialStatusFilter={presetFilter}
                openCreateTrigger={createTriggers.trips}
                onChanged={triggerRefresh}
                onToast={addToast}
              />
            )}
          </main>
        </div>
      </div>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
