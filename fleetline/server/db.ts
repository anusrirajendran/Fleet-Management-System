import Database from 'better-sqlite3';
import path from 'node:path';
import fs from 'node:fs';

const dataDir = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'fleet.db');
export const db = new Database(dbPath);

// Enable WAL mode and enforce foreign key constraints
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS vehicles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      vehicle_code TEXT UNIQUE NOT NULL,
      registration_number TEXT UNIQUE NOT NULL COLLATE NOCASE,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      brand TEXT NOT NULL,
      model TEXT NOT NULL,
      year INTEGER NOT NULL,
      fuel_type TEXT NOT NULL,
      mileage INTEGER NOT NULL DEFAULT 0,
      current_location TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Available'
        CHECK(status IN ('Available', 'In Use', 'Under Maintenance', 'Inactive')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS drivers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      driver_code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      address TEXT NOT NULL,
      license_number TEXT UNIQUE NOT NULL COLLATE NOCASE,
      license_expiry TEXT NOT NULL,
      experience_years REAL NOT NULL DEFAULT 0,
      assigned_vehicle_id INTEGER NULL REFERENCES vehicles(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'Available'
        CHECK(status IN ('Available', 'On Trip', 'Inactive')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS maintenance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      maintenance_code TEXT UNIQUE NOT NULL,
      vehicle_id INTEGER NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
      type TEXT NOT NULL
        CHECK(type IN ('Regular Service', 'Oil Change', 'Tire Replacement', 'Engine Repair', 'General Repair')),
      description TEXT NOT NULL,
      service_date TEXT NOT NULL,
      next_service_date TEXT NOT NULL,
      cost REAL NOT NULL DEFAULT 0,
      service_center TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Scheduled'
        CHECK(status IN ('Scheduled', 'In Progress', 'Completed')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS trips (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      trip_code TEXT UNIQUE NOT NULL,
      vehicle_id INTEGER NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
      driver_id INTEGER NOT NULL REFERENCES drivers(id) ON DELETE CASCADE,
      origin TEXT NOT NULL,
      destination TEXT NOT NULL,
      departure_date TEXT NOT NULL,
      expected_arrival_date TEXT NOT NULL,
      distance REAL NOT NULL,
      fuel_cost REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Scheduled'
        CHECK(status IN ('Scheduled', 'In Progress', 'Completed', 'Cancelled')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_drivers_assigned_vehicle ON drivers(assigned_vehicle_id);
    CREATE INDEX IF NOT EXISTS idx_maintenance_vehicle ON maintenance(vehicle_id);
    CREATE INDEX IF NOT EXISTS idx_maintenance_status ON maintenance(status);
    CREATE INDEX IF NOT EXISTS idx_trips_vehicle ON trips(vehicle_id);
    CREATE INDEX IF NOT EXISTS idx_trips_driver ON trips(driver_id);
    CREATE INDEX IF NOT EXISTS idx_trips_status ON trips(status);
  `);

  const countRow = db.prepare('SELECT COUNT(*) as count FROM vehicles').get() as { count: number };
  if (countRow.count === 0) {
    seedDatabase();
  }
}

export function formatCode(prefix: string, id: number): string {
  return `${prefix}-${String(id).padStart(3, '0')}`;
}

export function nextCode(table: 'vehicles' | 'drivers' | 'maintenance' | 'trips', prefix: string): string {
  const row = db
    .prepare(`SELECT COALESCE(MAX(id), 0) as max_id FROM ${table}`)
    .get() as { max_id: number };
  return formatCode(prefix, row.max_id + 1);
}

/**
 * Recompute and update a vehicle's status based on active maintenance and trips.
 * Preserves manual 'Inactive' status if no active maintenance/trip exists.
 */
export function syncVehicleStatus(vehicleId: number, fallbackStatus?: string): void {
  const vehicle = db
    .prepare('SELECT id, status FROM vehicles WHERE id = ?')
    .get(vehicleId) as { id: number; status: string } | undefined;
  if (!vehicle) return;

  const activeMaint = db
    .prepare(
      `SELECT COUNT(*) as count FROM maintenance WHERE vehicle_id = ? AND status = 'In Progress'`
    )
    .get(vehicleId) as { count: number };

  if (activeMaint.count > 0) {
    db.prepare(
      `UPDATE vehicles SET status = 'Under Maintenance', updated_at = datetime('now') WHERE id = ?`
    ).run(vehicleId);
    return;
  }

  const activeTrip = db
    .prepare(`SELECT COUNT(*) as count FROM trips WHERE vehicle_id = ? AND status = 'In Progress'`)
    .get(vehicleId) as { count: number };

  if (activeTrip.count > 0) {
    db.prepare(
      `UPDATE vehicles SET status = 'In Use', updated_at = datetime('now') WHERE id = ?`
    ).run(vehicleId);
    return;
  }

  const desired =
    fallbackStatus ?? (vehicle.status === 'Inactive' ? 'Inactive' : 'Available');
  const nextStatus =
    desired === 'In Use' || desired === 'Under Maintenance' ? 'Available' : desired;

  db.prepare(`UPDATE vehicles SET status = ?, updated_at = datetime('now') WHERE id = ?`).run(
    nextStatus,
    vehicleId
  );
}

/**
 * Recompute and update a driver's status and assigned vehicle based on active/scheduled trips.
 * Preserves manual 'Inactive' status if no active trip exists.
 */
export function syncDriverStatus(driverId: number, fallbackStatus?: string): void {
  const driver = db
    .prepare('SELECT id, status, assigned_vehicle_id FROM drivers WHERE id = ?')
    .get(driverId) as { id: number; status: string; assigned_vehicle_id: number | null } | undefined;
  if (!driver) return;

  const activeTrip = db
    .prepare(
      `SELECT vehicle_id FROM trips WHERE driver_id = ? AND status = 'In Progress' ORDER BY id DESC LIMIT 1`
    )
    .get(driverId) as { vehicle_id: number } | undefined;

  if (activeTrip) {
    db.prepare(
      `UPDATE drivers SET status = 'On Trip', assigned_vehicle_id = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(activeTrip.vehicle_id, driverId);
    return;
  }

  const scheduledTrip = db
    .prepare(
      `SELECT vehicle_id FROM trips WHERE driver_id = ? AND status = 'Scheduled' ORDER BY departure_date ASC, id DESC LIMIT 1`
    )
    .get(driverId) as { vehicle_id: number } | undefined;

  const desired = fallbackStatus ?? (driver.status === 'Inactive' ? 'Inactive' : 'Available');
  const nextStatus = desired === 'On Trip' ? 'Available' : desired;
  const nextVehicleId = scheduledTrip ? scheduledTrip.vehicle_id : null;

  db.prepare(
    `UPDATE drivers SET status = ?, assigned_vehicle_id = ?, updated_at = datetime('now') WHERE id = ?`
  ).run(nextStatus, nextVehicleId, driverId);
}

function seedDatabase(): void {
  const insertVehicle = db.prepare(`
    INSERT INTO vehicles (
      vehicle_code, registration_number, name, type, brand, model,
      year, fuel_type, mileage, current_location, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertDriver = db.prepare(`
    INSERT INTO drivers (
      driver_code, name, email, phone, address, license_number,
      license_expiry, experience_years, assigned_vehicle_id, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertMaintenance = db.prepare(`
    INSERT INTO maintenance (
      maintenance_code, vehicle_id, type, description, service_date,
      next_service_date, cost, service_center, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertTrip = db.prepare(`
    INSERT INTO trips (
      trip_code, vehicle_id, driver_id, origin, destination,
      departure_date, expected_arrival_date, distance, fuel_cost, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const seedTx = db.transaction(() => {
    const vehicles = [
      ['VEH-001', 'TX-4821-FR', 'Freight Hauler 01', 'Truck', 'Volvo', 'FH16', 2023, 'Diesel', 64200, 'Houston Hub', 'In Use'],
      ['VEH-002', 'CA-9034-LT', 'Metro Sprinter 02', 'Van', 'Mercedes-Benz', 'Sprinter 3500', 2022, 'Diesel', 48900, 'Los Angeles Depot', 'Available'],
      ['VEH-003', 'IL-2278-BT', 'Midwest Box 03', 'Box Truck', 'Isuzu', 'NPR-HD', 2024, 'Diesel', 19450, 'Chicago Yard', 'In Use'],
      ['VEH-004', 'FL-6612-EX', 'Coastal Runner 04', 'Van', 'Ford', 'Transit 250', 2021, 'Petrol', 82300, 'Miami Terminal', 'Under Maintenance'],
      ['VEH-005', 'OH-1145-EV', 'City Courier 05', 'Van', 'Rivian', 'EDV-500', 2024, 'Electric', 11800, 'Columbus Hub', 'Available'],
      ['VEH-006', 'WA-7739-PK', 'Field Utility 06', 'Pickup', 'Toyota', 'Tundra Hybrid', 2023, 'Hybrid', 31200, 'Seattle Garage', 'Available'],
      ['VEH-007', 'NY-5408-SD', 'Dispatch Sedan 07', 'Sedan', 'Honda', 'Accord Hybrid', 2022, 'Hybrid', 39750, 'Newark Office', 'Available'],
      ['VEH-008', 'GA-3390-TK', 'Southern Line 08', 'Truck', 'Kenworth', 'T680', 2020, 'Diesel', 142600, 'Atlanta Annex', 'Inactive'],
    ] as const;

    const vehicleIds: number[] = [];
    for (const v of vehicles) {
      const info = insertVehicle.run(...v);
      vehicleIds.push(Number(info.lastInsertRowid));
    }

    const drivers = [
      ['DRV-001', 'Marcus Vance', 'm.vance@fleetline.co', '+1 (555) 234-8910', '412 Oak Ridge Rd, Houston, TX', 'TX-CDL-884210', '2028-05-14', 9, vehicleIds[0], 'On Trip'],
      ['DRV-002', 'Elena Rostova', 'e.rostova@fleetline.co', '+1 (555) 391-4420', '1880 Harbor Blvd, Los Angeles, CA', 'CA-CDL-771094', '2027-11-30', 7, null, 'Available'],
      ['DRV-003', 'David Kim', 'd.kim@fleetline.co', '+1 (555) 608-1934', '742 W Fulton St, Chicago, IL', 'IL-CDL-552319', '2029-02-22', 11, vehicleIds[2], 'On Trip'],
      ['DRV-004', 'Priya Nair', 'p.nair@fleetline.co', '+1 (555) 745-2281', '955 Biscayne Way, Miami, FL', 'FL-DL-903421', '2027-08-19', 5, vehicleIds[4], 'Available'],
      ['DRV-005', 'Carlos Mendez', 'c.mendez@fleetline.co', '+1 (555) 812-6650', '2140 Pine Ave, Seattle, WA', 'WA-CDL-334890', '2028-01-12', 8, null, 'Available'],
      ['DRV-006', 'Hannah Brooks', 'h.brooks@fleetline.co', '+1 (555) 429-7103', '310 Market St, Newark, NJ', 'NJ-DL-668142', '2027-04-05', 4, null, 'Available'],
      ['DRV-007', 'Samuel Okafor', 's.okafor@fleetline.co', '+1 (555) 950-3817', '120 Peachtree St, Atlanta, GA', 'GA-CDL-119044', '2026-10-28', 12, null, 'Inactive'],
    ] as const;

    const driverIds: number[] = [];
    for (const d of drivers) {
      const info = insertDriver.run(...d);
      driverIds.push(Number(info.lastInsertRowid));
    }

    const maintenanceRecords = [
      ['MNT-001', vehicleIds[3], 'Engine Repair', 'Turbocharger actuator replacement and coolant flush', '2026-12-23', '2027-03-23', 1840.0, 'Bayside Heavy Service', 'In Progress'],
      ['MNT-002', vehicleIds[0], 'Regular Service', '60,000-mile brake inspection, filter pack, and fluid top-off', '2026-12-05', '2027-03-05', 620.5, 'Lone Star Truck Care', 'Completed'],
      ['MNT-003', vehicleIds[1], 'Tire Replacement', 'Replace rear dual tires and perform wheel alignment', '2026-12-29', '2027-06-29', 980.0, 'Pacific Fleet Tires', 'Scheduled'],
      ['MNT-004', vehicleIds[2], 'Oil Change', 'Full synthetic diesel oil and fuel filter replacement', '2027-01-04', '2027-04-04', 295.0, 'Great Lakes Auto Hub', 'Scheduled'],
      ['MNT-005', vehicleIds[5], 'General Repair', 'Front suspension bushing inspection and wiper swap', '2026-11-18', '2027-05-18', 415.75, 'Cascade Service Center', 'Completed'],
      ['MNT-006', vehicleIds[4], 'Regular Service', 'Battery thermal diagnostic and regenerative brake check', '2027-01-12', '2027-07-12', 350.0, 'Midwest EV Fleet Lab', 'Scheduled'],
    ] as const;

    for (const m of maintenanceRecords) {
      insertMaintenance.run(...m);
    }

    const trips = [
      ['TRP-001', vehicleIds[0], driverIds[0], 'Houston Hub', 'Dallas Distribution', '2026-12-24', '2026-12-26', 240, 148.5, 'In Progress'],
      ['TRP-002', vehicleIds[2], driverIds[2], 'Chicago Yard', 'Indianapolis Center', '2026-12-25', '2026-12-26', 184, 96.2, 'In Progress'],
      ['TRP-003', vehicleIds[4], driverIds[3], 'Columbus Hub', 'Cleveland Warehouse', '2026-12-28', '2026-12-28', 142, 24.0, 'Scheduled'],
      ['TRP-004', vehicleIds[1], driverIds[1], 'Los Angeles Depot', 'San Diego Port', '2026-12-18', '2026-12-19', 121, 68.4, 'Completed'],
      ['TRP-005', vehicleIds[5], driverIds[4], 'Seattle Garage', 'Portland Station', '2026-12-15', '2026-12-16', 174, 52.8, 'Completed'],
      ['TRP-006', vehicleIds[6], driverIds[5], 'Newark Office', 'Philadelphia Annex', '2026-12-12', '2026-12-12', 88, 29.5, 'Completed'],
      ['TRP-007', vehicleIds[0], driverIds[0], 'Austin Terminal', 'Houston Hub', '2026-12-08', '2026-12-09', 165, 102.0, 'Completed'],
      ['TRP-008', vehicleIds[1], driverIds[1], 'Los Angeles Depot', 'Phoenix Yard', '2026-12-10', '2026-12-11', 372, 210.0, 'Cancelled'],
    ] as const;

    for (const t of trips) {
      insertTrip.run(...t);
    }
  });

  seedTx();
}
