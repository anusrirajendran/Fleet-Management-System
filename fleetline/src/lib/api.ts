import type {
  ApiErrorResponse,
  DashboardSummary,
  Driver,
  MaintenanceRecord,
  Trip,
  Vehicle,
} from '../types';

export class ApiRequestError extends Error {
  status: number;
  fieldErrors?: Record<string, string>;

  constructor(message: string, status: number, fieldErrors?: Record<string, string>) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers ?? {}),
    },
    ...options,
  });

  if (!response.ok) {
    let payload: ApiErrorResponse | null = null;
    try {
      payload = (await response.json()) as ApiErrorResponse;
    } catch {
      payload = null;
    }
    throw new ApiRequestError(
      payload?.error || 'Unable to save the record. Please try again.',
      response.status,
      payload?.fieldErrors
    );
  }

  return (await response.json()) as T;
}

function buildQuery(params: Record<string, string | undefined>): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v && v.trim() !== '' && v !== 'All') {
      qs.set(k, v.trim());
    }
  }
  const str = qs.toString();
  return str ? `?${str}` : '';
}

export interface VehicleDetail extends Vehicle {
  trips: Trip[];
  maintenance: MaintenanceRecord[];
}

export interface DriverDetail extends Driver {
  trips: Trip[];
}

export const api = {
  dashboard: () => request<DashboardSummary>('/api/dashboard/'),

  vehicles: {
    list: (filters?: { search?: string; status?: string; type?: string }) =>
      request<Vehicle[]>(`/api/vehicles/${buildQuery(filters ?? {})}`),
    get: (id: number) => request<VehicleDetail>(`/api/vehicles/${id}/`),
    create: (payload: Record<string, unknown>) =>
      request<Vehicle>('/api/vehicles/', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    update: (id: number, payload: Record<string, unknown>) =>
      request<Vehicle>(`/api/vehicles/${id}/`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),
    remove: (id: number) =>
      request<{ message: string }>(`/api/vehicles/${id}/`, { method: 'DELETE' }),
  },

  drivers: {
    list: (filters?: { search?: string; status?: string }) =>
      request<Driver[]>(`/api/drivers/${buildQuery(filters ?? {})}`),
    get: (id: number) => request<DriverDetail>(`/api/drivers/${id}/`),
    create: (payload: Record<string, unknown>) =>
      request<Driver>('/api/drivers/', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    update: (id: number, payload: Record<string, unknown>) =>
      request<Driver>(`/api/drivers/${id}/`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),
    remove: (id: number) =>
      request<{ message: string }>(`/api/drivers/${id}/`, { method: 'DELETE' }),
  },

  maintenance: {
    list: (filters?: { search?: string; type?: string; status?: string }) =>
      request<MaintenanceRecord[]>(`/api/maintenance/${buildQuery(filters ?? {})}`),
    get: (id: number) => request<MaintenanceRecord>(`/api/maintenance/${id}/`),
    create: (payload: Record<string, unknown>) =>
      request<MaintenanceRecord>('/api/maintenance/', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    update: (id: number, payload: Record<string, unknown>) =>
      request<MaintenanceRecord>(`/api/maintenance/${id}/`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),
    remove: (id: number) =>
      request<{ message: string }>(`/api/maintenance/${id}/`, { method: 'DELETE' }),
  },

  trips: {
    list: (filters?: { search?: string; status?: string }) =>
      request<Trip[]>(`/api/trips/${buildQuery(filters ?? {})}`),
    get: (id: number) => request<Trip>(`/api/trips/${id}/`),
    create: (payload: Record<string, unknown>) =>
      request<Trip>('/api/trips/', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    update: (id: number, payload: Record<string, unknown>) =>
      request<Trip>(`/api/trips/${id}/`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),
    remove: (id: number) =>
      request<{ message: string }>(`/api/trips/${id}/`, { method: 'DELETE' }),
  },
};
