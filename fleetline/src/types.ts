export type VehicleStatus = 'Available' | 'In Use' | 'Under Maintenance' | 'Inactive';
export type VehicleType = 'Truck' | 'Van' | 'Sedan' | 'SUV' | 'Box Truck' | 'Pickup';
export type FuelType = 'Diesel' | 'Petrol' | 'Electric' | 'Hybrid' | 'CNG';

export type DriverStatus = 'Available' | 'On Trip' | 'Inactive';

export type MaintenanceType =
  | 'Regular Service'
  | 'Oil Change'
  | 'Tire Replacement'
  | 'Engine Repair'
  | 'General Repair';
export type MaintenanceStatus = 'Scheduled' | 'In Progress' | 'Completed';

export type TripStatus = 'Scheduled' | 'In Progress' | 'Completed' | 'Cancelled';

export type ModuleKey = 'dashboard' | 'vehicles' | 'drivers' | 'maintenance' | 'trips';

export interface Vehicle {
  id: number;
  vehicle_code: string;
  registration_number: string;
  name: string;
  type: VehicleType;
  brand: string;
  model: string;
  year: number;
  fuel_type: FuelType;
  mileage: number;
  current_location: string;
  status: VehicleStatus;
  created_at: string;
  updated_at: string;
  linked_trips?: number;
  linked_maintenance?: number;
  assigned_driver_name?: string | null;
}

export interface Driver {
  id: number;
  driver_code: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  license_number: string;
  license_expiry: string;
  experience_years: number;
  assigned_vehicle_id: number | null;
  assigned_vehicle_reg?: string | null;
  assigned_vehicle_name?: string | null;
  status: DriverStatus;
  created_at: string;
  updated_at: string;
  linked_trips?: number;
}

export interface MaintenanceRecord {
  id: number;
  maintenance_code: string;
  vehicle_id: number;
  vehicle_reg?: string;
  vehicle_name?: string;
  type: MaintenanceType;
  description: string;
  service_date: string;
  next_service_date: string;
  cost: number;
  service_center: string;
  status: MaintenanceStatus;
  created_at: string;
  updated_at: string;
}

export interface Trip {
  id: number;
  trip_code: string;
  vehicle_id: number;
  vehicle_reg?: string;
  vehicle_name?: string;
  driver_id: number;
  driver_name?: string;
  origin: string;
  destination: string;
  departure_date: string;
  expected_arrival_date: string;
  distance: number;
  fuel_cost: number;
  status: TripStatus;
  created_at: string;
  updated_at: string;
}

export interface DashboardSummary {
  stats: {
    totalVehicles: number;
    availableVehicles: number;
    inUseVehicles: number;
    vehiclesUnderMaintenance: number;
    inactiveVehicles: number;
    totalDrivers: number;
    availableDrivers: number;
    onTripDrivers: number;
    totalTrips: number;
    scheduledTrips: number;
    inProgressTrips: number;
    completedTrips: number;
    cancelledTrips: number;
    scheduledMaintenance: number;
    inProgressMaintenance: number;
    completedMaintenance: number;
    totalMaintenanceCost: number;
    totalFuelCost: number;
    totalDistance: number;
  };
  recentTrips: Trip[];
  upcomingMaintenance: MaintenanceRecord[];
}

export interface ApiErrorResponse {
  error: string;
  fieldErrors?: Record<string, string>;
}

export const VEHICLE_TYPES: VehicleType[] = [
  'Truck',
  'Box Truck',
  'Van',
  'Pickup',
  'SUV',
  'Sedan',
];

export const FUEL_TYPES: FuelType[] = ['Diesel', 'Petrol', 'Hybrid', 'Electric', 'CNG'];

export const VEHICLE_STATUSES: VehicleStatus[] = [
  'Available',
  'In Use',
  'Under Maintenance',
  'Inactive',
];

export const DRIVER_STATUSES: DriverStatus[] = ['Available', 'On Trip', 'Inactive'];

export const MAINTENANCE_TYPES: MaintenanceType[] = [
  'Regular Service',
  'Oil Change',
  'Tire Replacement',
  'Engine Repair',
  'General Repair',
];

export const MAINTENANCE_STATUSES: MaintenanceStatus[] = [
  'Scheduled',
  'In Progress',
  'Completed',
];

export const TRIP_STATUSES: TripStatus[] = [
  'Scheduled',
  'In Progress',
  'Completed',
  'Cancelled',
];
