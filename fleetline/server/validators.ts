const VEHICLE_TYPES = ['Truck', 'Box Truck', 'Van', 'Pickup', 'SUV', 'Sedan'] as const;
const FUEL_TYPES = ['Diesel', 'Petrol', 'Hybrid', 'Electric', 'CNG'] as const;
const VEHICLE_STATUSES = ['Available', 'In Use', 'Under Maintenance', 'Inactive'] as const;
const DRIVER_STATUSES = ['Available', 'On Trip', 'Inactive'] as const;
const MAINTENANCE_TYPES = [
  'Regular Service',
  'Oil Change',
  'Tire Replacement',
  'Engine Repair',
  'General Repair',
] as const;
const MAINTENANCE_STATUSES = ['Scheduled', 'In Progress', 'Completed'] as const;
const TRIP_STATUSES = ['Scheduled', 'In Progress', 'Completed', 'Cancelled'] as const;

export interface ValidationResult<T> {
  data?: T;
  error?: string;
  fieldErrors?: Record<string, string>;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^[+\d()\-\s]{7,20}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidDate(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

function asTrimmedString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function asNumber(value: unknown): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && value.trim() !== '') return Number(value);
  return Number.NaN;
}

export interface VehicleInput {
  registration_number: string;
  name: string;
  type: string;
  brand: string;
  model: string;
  year: number;
  fuel_type: string;
  mileage: number;
  current_location: string;
  status: string;
}

export function validateVehicle(body: Record<string, unknown>): ValidationResult<VehicleInput> {
  const fieldErrors: Record<string, string> = {};

  const registration_number = asTrimmedString(body.registration_number).toUpperCase();
  const name = asTrimmedString(body.name);
  const type = asTrimmedString(body.type);
  const brand = asTrimmedString(body.brand);
  const model = asTrimmedString(body.model);
  const year = asNumber(body.year);
  const fuel_type = asTrimmedString(body.fuel_type);
  const mileage = asNumber(body.mileage);
  const current_location = asTrimmedString(body.current_location);
  const status = asTrimmedString(body.status) || 'Available';

  if (!registration_number) {
    fieldErrors.registration_number = 'Please enter the vehicle registration number.';
  } else if (registration_number.length > 32) {
    fieldErrors.registration_number = 'Registration number must be 32 characters or fewer.';
  }
  if (!name) fieldErrors.name = 'Please enter the vehicle name.';
  if (!VEHICLE_TYPES.includes(type as (typeof VEHICLE_TYPES)[number])) {
    fieldErrors.type = 'Please select a valid vehicle type.';
  }
  if (!brand) fieldErrors.brand = 'Please enter the vehicle brand.';
  if (!model) fieldErrors.model = 'Please enter the vehicle model.';
  const currentYear = new Date().getFullYear() + 1;
  if (!Number.isInteger(year) || year < 1980 || year > currentYear) {
    fieldErrors.year = `Manufacturing year must be between 1980 and ${currentYear}.`;
  }
  if (!FUEL_TYPES.includes(fuel_type as (typeof FUEL_TYPES)[number])) {
    fieldErrors.fuel_type = 'Please select a valid fuel type.';
  }
  if (Number.isNaN(mileage) || mileage < 0) {
    fieldErrors.mileage = 'Mileage must be a valid non-negative number.';
  }
  if (!current_location) fieldErrors.current_location = 'Please enter the current location.';
  if (!VEHICLE_STATUSES.includes(status as (typeof VEHICLE_STATUSES)[number])) {
    fieldErrors.status = 'Please select a valid vehicle status.';
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      error: Object.values(fieldErrors)[0],
      fieldErrors,
    };
  }

  return {
    data: {
      registration_number,
      name,
      type,
      brand,
      model,
      year,
      fuel_type,
      mileage: Math.round(mileage),
      current_location,
      status,
    },
  };
}

export interface DriverInput {
  name: string;
  email: string;
  phone: string;
  address: string;
  license_number: string;
  license_expiry: string;
  experience_years: number;
  assigned_vehicle_id: number | null;
  status: string;
}

export function validateDriver(body: Record<string, unknown>): ValidationResult<DriverInput> {
  const fieldErrors: Record<string, string> = {};

  const name = asTrimmedString(body.name);
  const email = asTrimmedString(body.email);
  const phone = asTrimmedString(body.phone);
  const address = asTrimmedString(body.address);
  const license_number = asTrimmedString(body.license_number).toUpperCase();
  const license_expiry = asTrimmedString(body.license_expiry);
  const experience_years = asNumber(body.experience_years);
  const status = asTrimmedString(body.status) || 'Available';

  let assigned_vehicle_id: number | null = null;
  if (body.assigned_vehicle_id !== null && body.assigned_vehicle_id !== undefined && body.assigned_vehicle_id !== '') {
    const parsedId = asNumber(body.assigned_vehicle_id);
    if (!Number.isInteger(parsedId) || parsedId <= 0) {
      fieldErrors.assigned_vehicle_id = 'Please select a valid vehicle.';
    } else {
      assigned_vehicle_id = parsedId;
    }
  }

  if (!name) fieldErrors.name = 'Please enter the driver name.';
  if (!email || !EMAIL_RE.test(email)) fieldErrors.email = 'Please enter a valid email address.';
  if (!phone || !PHONE_RE.test(phone) || phone.replace(/\D/g, '').length < 7) {
    fieldErrors.phone = 'Please enter a valid phone number.';
  }
  if (!address) fieldErrors.address = 'Please enter the driver address.';
  if (!license_number) fieldErrors.license_number = 'Please enter the driving license number.';
  if (!isValidDate(license_expiry)) {
    fieldErrors.license_expiry = 'Please enter a valid license expiry date.';
  }
  if (Number.isNaN(experience_years) || experience_years < 0 || experience_years > 70) {
    fieldErrors.experience_years = 'Experience must be a valid number of years.';
  }
  if (!DRIVER_STATUSES.includes(status as (typeof DRIVER_STATUSES)[number])) {
    fieldErrors.status = 'Please select a valid driver status.';
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      error: Object.values(fieldErrors)[0],
      fieldErrors,
    };
  }

  return {
    data: {
      name,
      email,
      phone,
      address,
      license_number,
      license_expiry,
      experience_years,
      assigned_vehicle_id,
      status,
    },
  };
}

export interface MaintenanceInput {
  vehicle_id: number;
  type: string;
  description: string;
  service_date: string;
  next_service_date: string;
  cost: number;
  service_center: string;
  status: string;
}

export function validateMaintenance(body: Record<string, unknown>): ValidationResult<MaintenanceInput> {
  const fieldErrors: Record<string, string> = {};

  const vehicle_id = asNumber(body.vehicle_id);
  const type = asTrimmedString(body.type);
  const description = asTrimmedString(body.description);
  const service_date = asTrimmedString(body.service_date);
  const next_service_date = asTrimmedString(body.next_service_date);
  const cost = asNumber(body.cost);
  const service_center = asTrimmedString(body.service_center);
  const status = asTrimmedString(body.status) || 'Scheduled';

  if (!Number.isInteger(vehicle_id) || vehicle_id <= 0) {
    fieldErrors.vehicle_id = 'Please select a vehicle.';
  }
  if (!MAINTENANCE_TYPES.includes(type as (typeof MAINTENANCE_TYPES)[number])) {
    fieldErrors.type = 'Please select a valid maintenance type.';
  }
  if (!description) fieldErrors.description = 'Please enter a service description.';
  if (!isValidDate(service_date)) fieldErrors.service_date = 'Please enter a valid service date.';
  if (!isValidDate(next_service_date)) {
    fieldErrors.next_service_date = 'Please enter a valid next service date.';
  } else if (isValidDate(service_date) && next_service_date < service_date) {
    fieldErrors.next_service_date = 'Next service date must be on or after the service date.';
  }
  if (Number.isNaN(cost) || cost < 0) {
    fieldErrors.cost = 'Maintenance cost must be a valid number.';
  }
  if (!service_center) fieldErrors.service_center = 'Please enter the service center name.';
  if (!MAINTENANCE_STATUSES.includes(status as (typeof MAINTENANCE_STATUSES)[number])) {
    fieldErrors.status = 'Please select a valid maintenance status.';
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      error: Object.values(fieldErrors)[0],
      fieldErrors,
    };
  }

  return {
    data: {
      vehicle_id,
      type,
      description,
      service_date,
      next_service_date,
      cost: Math.round(cost * 100) / 100,
      service_center,
      status,
    },
  };
}

export interface TripInput {
  vehicle_id: number;
  driver_id: number;
  origin: string;
  destination: string;
  departure_date: string;
  expected_arrival_date: string;
  distance: number;
  fuel_cost: number;
  status: string;
}

export function validateTrip(body: Record<string, unknown>): ValidationResult<TripInput> {
  const fieldErrors: Record<string, string> = {};

  const vehicle_id = asNumber(body.vehicle_id);
  const driver_id = asNumber(body.driver_id);
  const origin = asTrimmedString(body.origin);
  const destination = asTrimmedString(body.destination);
  const departure_date = asTrimmedString(body.departure_date);
  const expected_arrival_date = asTrimmedString(body.expected_arrival_date);
  const distance = asNumber(body.distance);
  const fuel_cost = asNumber(body.fuel_cost);
  const status = asTrimmedString(body.status) || 'Scheduled';

  if (!Number.isInteger(vehicle_id) || vehicle_id <= 0) {
    fieldErrors.vehicle_id = 'Please select an available vehicle.';
  }
  if (!Number.isInteger(driver_id) || driver_id <= 0) {
    fieldErrors.driver_id = 'Please select an available driver.';
  }
  if (!origin) fieldErrors.origin = 'Please enter the starting location.';
  if (!destination) fieldErrors.destination = 'Please enter the destination.';
  if (!isValidDate(departure_date)) {
    fieldErrors.departure_date = 'Please enter a valid departure date.';
  }
  if (!isValidDate(expected_arrival_date)) {
    fieldErrors.expected_arrival_date = 'Please enter a valid expected arrival date.';
  } else if (isValidDate(departure_date) && expected_arrival_date < departure_date) {
    fieldErrors.expected_arrival_date = 'Expected arrival date must be on or after the departure date.';
  }
  if (Number.isNaN(distance) || distance <= 0) {
    fieldErrors.distance = 'Distance must be greater than zero.';
  }
  if (Number.isNaN(fuel_cost) || fuel_cost < 0) {
    fieldErrors.fuel_cost = 'Fuel cost must be a valid number.';
  }
  if (!TRIP_STATUSES.includes(status as (typeof TRIP_STATUSES)[number])) {
    fieldErrors.status = 'Please select a valid trip status.';
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      error: Object.values(fieldErrors)[0],
      fieldErrors,
    };
  }

  return {
    data: {
      vehicle_id,
      driver_id,
      origin,
      destination,
      departure_date,
      expected_arrival_date,
      distance: Math.round(distance * 10) / 10,
      fuel_cost: Math.round(fuel_cost * 100) / 100,
      status,
    },
  };
}
