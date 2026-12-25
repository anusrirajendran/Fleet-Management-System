import express from 'express';
import type { Request, Response } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import {
  db,
  initDatabase,
  nextCode,
  syncDriverStatus,
  syncVehicleStatus,
} from './server/db.ts';
import {
  validateDriver,
  validateMaintenance,
  validateTrip,
  validateVehicle,
} from './server/validators.ts';

initDatabase();

const app = express();
app.use(express.json({ limit: '1mb' }));

function parseId(raw: string | string[] | undefined): number | null {
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (!val || !/^\d+$/.test(val)) return null;
  const num = Number(val);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

function getQueryString(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim() : '';
}

function handleDbError(res: Response, err: unknown, fallback: string): void {
  const message = err instanceof Error ? err.message : '';
  if (message.includes('UNIQUE constraint failed: vehicles.registration_number')) {
    res.status(409).json({
      error: 'A vehicle with this registration number already exists.',
      fieldErrors: {
        registration_number: 'This registration number is already registered.',
      },
    });
    return;
  }
  if (message.includes('UNIQUE constraint failed: drivers.license_number')) {
    res.status(409).json({
      error: 'A driver with this license number already exists.',
      fieldErrors: {
        license_number: 'This driving license number is already registered.',
      },
    });
    return;
  }
  console.error(fallback, err);
  res.status(500).json({ error: fallback });
}

// ---------------------------------------------------------------------------
// Dashboard Summary
// ---------------------------------------------------------------------------
app.get('/api/dashboard', (_req: Request, res: Response) => {
  try {
    const vehicleCounts = db
      .prepare(
        `SELECT
          COUNT(*) as totalVehicles,
          SUM(CASE WHEN status = 'Available' THEN 1 ELSE 0 END) as availableVehicles,
          SUM(CASE WHEN status = 'In Use' THEN 1 ELSE 0 END) as inUseVehicles,
          SUM(CASE WHEN status = 'Under Maintenance' THEN 1 ELSE 0 END) as vehiclesUnderMaintenance,
          SUM(CASE WHEN status = 'Inactive' THEN 1 ELSE 0 END) as inactiveVehicles
         FROM vehicles`
      )
      .get() as Record<string, number | null>;

    const driverCounts = db
      .prepare(
        `SELECT
          COUNT(*) as totalDrivers,
          SUM(CASE WHEN status = 'Available' THEN 1 ELSE 0 END) as availableDrivers,
          SUM(CASE WHEN status = 'On Trip' THEN 1 ELSE 0 END) as onTripDrivers
         FROM drivers`
      )
      .get() as Record<string, number | null>;

    const tripCounts = db
      .prepare(
        `SELECT
          COUNT(*) as totalTrips,
          SUM(CASE WHEN status = 'Scheduled' THEN 1 ELSE 0 END) as scheduledTrips,
          SUM(CASE WHEN status = 'In Progress' THEN 1 ELSE 0 END) as inProgressTrips,
          SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) as completedTrips,
          SUM(CASE WHEN status = 'Cancelled' THEN 1 ELSE 0 END) as cancelledTrips,
          COALESCE(SUM(fuel_cost), 0) as totalFuelCost,
          COALESCE(SUM(CASE WHEN status != 'Cancelled' THEN distance ELSE 0 END), 0) as totalDistance
         FROM trips`
      )
      .get() as Record<string, number | null>;

    const maintCounts = db
      .prepare(
        `SELECT
          SUM(CASE WHEN status = 'Scheduled' THEN 1 ELSE 0 END) as scheduledMaintenance,
          SUM(CASE WHEN status = 'In Progress' THEN 1 ELSE 0 END) as inProgressMaintenance,
          SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) as completedMaintenance,
          COALESCE(SUM(cost), 0) as totalMaintenanceCost
         FROM maintenance`
      )
      .get() as Record<string, number | null>;

    const recentTrips = db
      .prepare(
        `SELECT t.*, v.registration_number as vehicle_reg, v.name as vehicle_name, d.name as driver_name
         FROM trips t
         JOIN vehicles v ON v.id = t.vehicle_id
         JOIN drivers d ON d.id = t.driver_id
         ORDER BY
           CASE t.status WHEN 'In Progress' THEN 1 WHEN 'Scheduled' THEN 2 WHEN 'Completed' THEN 3 ELSE 4 END,
           t.departure_date DESC,
           t.id DESC
         LIMIT 6`
      )
      .all();

    const upcomingMaintenance = db
      .prepare(
        `SELECT m.*, v.registration_number as vehicle_reg, v.name as vehicle_name
         FROM maintenance m
         JOIN vehicles v ON v.id = m.vehicle_id
         WHERE m.status IN ('In Progress', 'Scheduled')
         ORDER BY
           CASE m.status WHEN 'In Progress' THEN 1 ELSE 2 END,
           m.service_date ASC,
           m.id DESC
         LIMIT 6`
      )
      .all();

    res.json({
      stats: {
        totalVehicles: Number(vehicleCounts.totalVehicles ?? 0),
        availableVehicles: Number(vehicleCounts.availableVehicles ?? 0),
        inUseVehicles: Number(vehicleCounts.inUseVehicles ?? 0),
        vehiclesUnderMaintenance: Number(vehicleCounts.vehiclesUnderMaintenance ?? 0),
        inactiveVehicles: Number(vehicleCounts.inactiveVehicles ?? 0),
        totalDrivers: Number(driverCounts.totalDrivers ?? 0),
        availableDrivers: Number(driverCounts.availableDrivers ?? 0),
        onTripDrivers: Number(driverCounts.onTripDrivers ?? 0),
        totalTrips: Number(tripCounts.totalTrips ?? 0),
        scheduledTrips: Number(tripCounts.scheduledTrips ?? 0),
        inProgressTrips: Number(tripCounts.inProgressTrips ?? 0),
        completedTrips: Number(tripCounts.completedTrips ?? 0),
        cancelledTrips: Number(tripCounts.cancelledTrips ?? 0),
        scheduledMaintenance: Number(maintCounts.scheduledMaintenance ?? 0),
        inProgressMaintenance: Number(maintCounts.inProgressMaintenance ?? 0),
        completedMaintenance: Number(maintCounts.completedMaintenance ?? 0),
        totalMaintenanceCost: Number(maintCounts.totalMaintenanceCost ?? 0),
        totalFuelCost: Number(tripCounts.totalFuelCost ?? 0),
        totalDistance: Number(tripCounts.totalDistance ?? 0),
      },
      recentTrips,
      upcomingMaintenance,
    });
  } catch (err) {
    handleDbError(res, err, 'Unable to load dashboard summary.');
  }
});

// ---------------------------------------------------------------------------
// Vehicles CRUD
// ---------------------------------------------------------------------------
app.get('/api/vehicles', (req: Request, res: Response) => {
  try {
    const search = getQueryString(req.query.search);
    const status = getQueryString(req.query.status);
    const type = getQueryString(req.query.type);

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (search) {
      conditions.push(
        '(v.registration_number LIKE ? OR v.name LIKE ? OR v.vehicle_code LIKE ? OR v.brand LIKE ? OR v.model LIKE ?)'
      );
      const pattern = `%${search}%`;
      params.push(pattern, pattern, pattern, pattern, pattern);
    }
    if (status && status !== 'All') {
      conditions.push('v.status = ?');
      params.push(status);
    }
    if (type && type !== 'All') {
      conditions.push('v.type = ?');
      params.push(type);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = db
      .prepare(
        `SELECT v.*,
          (SELECT COUNT(*) FROM trips t WHERE t.vehicle_id = v.id) as linked_trips,
          (SELECT COUNT(*) FROM maintenance m WHERE m.vehicle_id = v.id) as linked_maintenance,
          (SELECT d.name FROM drivers d WHERE d.assigned_vehicle_id = v.id LIMIT 1) as assigned_driver_name
         FROM vehicles v
         ${whereClause}
         ORDER BY v.id DESC`
      )
      .all(...params);

    res.json(rows);
  } catch (err) {
    handleDbError(res, err, 'Unable to load vehicles.');
  }
});

app.get('/api/vehicles/:id', (req: Request, res: Response) => {
  const id = parseId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid vehicle ID.' });
    return;
  }
  const vehicle = db
    .prepare(
      `SELECT v.*,
        (SELECT COUNT(*) FROM trips t WHERE t.vehicle_id = v.id) as linked_trips,
        (SELECT COUNT(*) FROM maintenance m WHERE m.vehicle_id = v.id) as linked_maintenance,
        (SELECT d.name FROM drivers d WHERE d.assigned_vehicle_id = v.id LIMIT 1) as assigned_driver_name
       FROM vehicles v WHERE v.id = ?`
    )
    .get(id);

  if (!vehicle) {
    res.status(404).json({ error: 'Vehicle not found.' });
    return;
  }
  const trips = db
    .prepare(
      `SELECT t.*, d.name as driver_name FROM trips t JOIN drivers d ON d.id = t.driver_id WHERE t.vehicle_id = ? ORDER BY t.departure_date DESC, t.id DESC LIMIT 10`
    )
    .all(id);
  const maintenance = db
    .prepare(
      `SELECT * FROM maintenance WHERE vehicle_id = ? ORDER BY service_date DESC, id DESC LIMIT 10`
    )
    .all(id);

  res.json({ ...vehicle, trips, maintenance });
});

app.post('/api/vehicles', (req: Request, res: Response) => {
  const validation = validateVehicle(req.body ?? {});
  if (!validation.data) {
    res.status(400).json({ error: validation.error, fieldErrors: validation.fieldErrors });
    return;
  }

  try {
    const d = validation.data;
    const vehicleCode = nextCode('vehicles', 'VEH');
    const result = db
      .prepare(
        `INSERT INTO vehicles (
          vehicle_code, registration_number, name, type, brand, model,
          year, fuel_type, mileage, current_location, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        vehicleCode,
        d.registration_number,
        d.name,
        d.type,
        d.brand,
        d.model,
        d.year,
        d.fuel_type,
        d.mileage,
        d.current_location,
        d.status
      );

    const created = db
      .prepare('SELECT * FROM vehicles WHERE id = ?')
      .get(Number(result.lastInsertRowid));
    res.status(201).json(created);
  } catch (err) {
    handleDbError(res, err, 'Unable to save the record. Please try again.');
  }
});

app.put('/api/vehicles/:id', (req: Request, res: Response) => {
  const id = parseId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid vehicle ID.' });
    return;
  }

  const existing = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(id);
  if (!existing) {
    res.status(404).json({ error: 'Vehicle not found.' });
    return;
  }

  const validation = validateVehicle(req.body ?? {});
  if (!validation.data) {
    res.status(400).json({ error: validation.error, fieldErrors: validation.fieldErrors });
    return;
  }

  try {
    const d = validation.data;
    const activeTrip = db
      .prepare(`SELECT COUNT(*) as count FROM trips WHERE vehicle_id = ? AND status = 'In Progress'`)
      .get(id) as { count: number };
    const activeMaint = db
      .prepare(
        `SELECT COUNT(*) as count FROM maintenance WHERE vehicle_id = ? AND status = 'In Progress'`
      )
      .get(id) as { count: number };

    if (d.status === 'Inactive' && activeTrip.count > 0) {
      res.status(400).json({
        error: 'Cannot mark vehicle Inactive while it is assigned to an active trip.',
        fieldErrors: { status: 'Complete or cancel the active trip first.' },
      });
      return;
    }
    if (d.status === 'Available' && activeTrip.count > 0) {
      res.status(400).json({
        error: 'Vehicle has an active trip In Progress. Complete or cancel the trip to free it.',
        fieldErrors: { status: 'Cannot set to Available while a trip is In Progress.' },
      });
      return;
    }
    if (d.status === 'Available' && activeMaint.count > 0) {
      res.status(400).json({
        error: 'Vehicle has maintenance In Progress. Complete the maintenance record first.',
        fieldErrors: { status: 'Cannot set to Available during active maintenance.' },
      });
      return;
    }

    db.prepare(
      `UPDATE vehicles SET
        registration_number = ?, name = ?, type = ?, brand = ?, model = ?,
        year = ?, fuel_type = ?, mileage = ?, current_location = ?, status = ?,
        updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      d.registration_number,
      d.name,
      d.type,
      d.brand,
      d.model,
      d.year,
      d.fuel_type,
      d.mileage,
      d.current_location,
      d.status,
      id
    );

    const updated = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(id);
    res.json(updated);
  } catch (err) {
    handleDbError(res, err, 'Unable to update the vehicle. Please try again.');
  }
});

app.delete('/api/vehicles/:id', (req: Request, res: Response) => {
  const id = parseId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid vehicle ID.' });
    return;
  }

  try {
    const deleteTx = db.transaction(() => {
      const existing = db.prepare('SELECT id FROM vehicles WHERE id = ?').get(id);
      if (!existing) return false;

      const affectedDrivers = db
        .prepare('SELECT DISTINCT driver_id FROM trips WHERE vehicle_id = ?')
        .all(id) as Array<{ driver_id: number }>;

      db.prepare('DELETE FROM vehicles WHERE id = ?').run(id);

      for (const row of affectedDrivers) {
        syncDriverStatus(row.driver_id);
      }
      return true;
    });

    const deleted = deleteTx();
    if (!deleted) {
      res.status(404).json({ error: 'Vehicle not found.' });
      return;
    }
    res.json({ message: 'Record deleted successfully.' });
  } catch (err) {
    handleDbError(res, err, 'Unable to delete the vehicle.');
  }
});

// ---------------------------------------------------------------------------
// Drivers CRUD
// ---------------------------------------------------------------------------
app.get('/api/drivers', (req: Request, res: Response) => {
  try {
    const search = getQueryString(req.query.search);
    const status = getQueryString(req.query.status);

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (search) {
      conditions.push(
        '(d.name LIKE ? OR d.phone LIKE ? OR d.license_number LIKE ? OR d.driver_code LIKE ? OR d.email LIKE ?)'
      );
      const pattern = `%${search}%`;
      params.push(pattern, pattern, pattern, pattern, pattern);
    }
    if (status && status !== 'All') {
      conditions.push('d.status = ?');
      params.push(status);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = db
      .prepare(
        `SELECT d.*,
          v.registration_number as assigned_vehicle_reg,
          v.name as assigned_vehicle_name,
          (SELECT COUNT(*) FROM trips t WHERE t.driver_id = d.id) as linked_trips
         FROM drivers d
         LEFT JOIN vehicles v ON v.id = d.assigned_vehicle_id
         ${whereClause}
         ORDER BY d.id DESC`
      )
      .all(...params);

    res.json(rows);
  } catch (err) {
    handleDbError(res, err, 'Unable to load drivers.');
  }
});

app.get('/api/drivers/:id', (req: Request, res: Response) => {
  const id = parseId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid driver ID.' });
    return;
  }
  const driver = db
    .prepare(
      `SELECT d.*,
        v.registration_number as assigned_vehicle_reg,
        v.name as assigned_vehicle_name,
        (SELECT COUNT(*) FROM trips t WHERE t.driver_id = d.id) as linked_trips
       FROM drivers d
       LEFT JOIN vehicles v ON v.id = d.assigned_vehicle_id
       WHERE d.id = ?`
    )
    .get(id);

  if (!driver) {
    res.status(404).json({ error: 'Driver not found.' });
    return;
  }

  const trips = db
    .prepare(
      `SELECT t.*, v.registration_number as vehicle_reg, v.name as vehicle_name
       FROM trips t JOIN vehicles v ON v.id = t.vehicle_id
       WHERE t.driver_id = ? ORDER BY t.departure_date DESC, t.id DESC LIMIT 10`
    )
    .all(id);

  res.json({ ...driver, trips });
});

app.post('/api/drivers', (req: Request, res: Response) => {
  const validation = validateDriver(req.body ?? {});
  if (!validation.data) {
    res.status(400).json({ error: validation.error, fieldErrors: validation.fieldErrors });
    return;
  }

  try {
    const d = validation.data;
    if (d.assigned_vehicle_id !== null) {
      const vExists = db
        .prepare('SELECT id FROM vehicles WHERE id = ?')
        .get(d.assigned_vehicle_id);
      if (!vExists) {
        res.status(400).json({
          error: 'Selected assigned vehicle does not exist.',
          fieldErrors: { assigned_vehicle_id: 'Please select a valid vehicle.' },
        });
        return;
      }
    }

    const driverCode = nextCode('drivers', 'DRV');
    const result = db
      .prepare(
        `INSERT INTO drivers (
          driver_code, name, email, phone, address, license_number,
          license_expiry, experience_years, assigned_vehicle_id, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        driverCode,
        d.name,
        d.email,
        d.phone,
        d.address,
        d.license_number,
        d.license_expiry,
        d.experience_years,
        d.assigned_vehicle_id,
        d.status
      );

    const created = db
      .prepare(
        `SELECT d.*, v.registration_number as assigned_vehicle_reg, v.name as assigned_vehicle_name
         FROM drivers d LEFT JOIN vehicles v ON v.id = d.assigned_vehicle_id
         WHERE d.id = ?`
      )
      .get(Number(result.lastInsertRowid));
    res.status(201).json(created);
  } catch (err) {
    handleDbError(res, err, 'Unable to save the record. Please try again.');
  }
});

app.put('/api/drivers/:id', (req: Request, res: Response) => {
  const id = parseId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid driver ID.' });
    return;
  }
  const existing = db.prepare('SELECT * FROM drivers WHERE id = ?').get(id);
  if (!existing) {
    res.status(404).json({ error: 'Driver not found.' });
    return;
  }

  const validation = validateDriver(req.body ?? {});
  if (!validation.data) {
    res.status(400).json({ error: validation.error, fieldErrors: validation.fieldErrors });
    return;
  }

  try {
    const d = validation.data;
    if (d.assigned_vehicle_id !== null) {
      const vExists = db
        .prepare('SELECT id FROM vehicles WHERE id = ?')
        .get(d.assigned_vehicle_id);
      if (!vExists) {
        res.status(400).json({
          error: 'Selected assigned vehicle does not exist.',
          fieldErrors: { assigned_vehicle_id: 'Please select a valid vehicle.' },
        });
        return;
      }
    }

    const activeTrip = db
      .prepare(`SELECT COUNT(*) as count FROM trips WHERE driver_id = ? AND status = 'In Progress'`)
      .get(id) as { count: number };

    if (d.status !== 'On Trip' && activeTrip.count > 0) {
      res.status(400).json({
        error: 'Driver is currently On Trip. Complete or cancel the active trip first.',
        fieldErrors: { status: 'Cannot change availability while on an active trip.' },
      });
      return;
    }

    db.prepare(
      `UPDATE drivers SET
        name = ?, email = ?, phone = ?, address = ?, license_number = ?,
        license_expiry = ?, experience_years = ?, assigned_vehicle_id = ?, status = ?,
        updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      d.name,
      d.email,
      d.phone,
      d.address,
      d.license_number,
      d.license_expiry,
      d.experience_years,
      d.assigned_vehicle_id,
      d.status,
      id
    );

    const updated = db
      .prepare(
        `SELECT d.*, v.registration_number as assigned_vehicle_reg, v.name as assigned_vehicle_name
         FROM drivers d LEFT JOIN vehicles v ON v.id = d.assigned_vehicle_id
         WHERE d.id = ?`
      )
      .get(id);
    res.json(updated);
  } catch (err) {
    handleDbError(res, err, 'Unable to update driver details. Please try again.');
  }
});

app.delete('/api/drivers/:id', (req: Request, res: Response) => {
  const id = parseId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid driver ID.' });
    return;
  }

  try {
    const deleteTx = db.transaction(() => {
      const existing = db.prepare('SELECT id FROM drivers WHERE id = ?').get(id);
      if (!existing) return false;

      const affectedVehicles = db
        .prepare('SELECT DISTINCT vehicle_id FROM trips WHERE driver_id = ?')
        .all(id) as Array<{ vehicle_id: number }>;

      db.prepare('DELETE FROM drivers WHERE id = ?').run(id);

      for (const row of affectedVehicles) {
        syncVehicleStatus(row.vehicle_id);
      }
      return true;
    });

    const deleted = deleteTx();
    if (!deleted) {
      res.status(404).json({ error: 'Driver not found.' });
      return;
    }
    res.json({ message: 'Record deleted successfully.' });
  } catch (err) {
    handleDbError(res, err, 'Unable to delete the driver.');
  }
});

// ---------------------------------------------------------------------------
// Maintenance CRUD
// ---------------------------------------------------------------------------
app.get('/api/maintenance', (req: Request, res: Response) => {
  try {
    const search = getQueryString(req.query.search);
    const type = getQueryString(req.query.type);
    const status = getQueryString(req.query.status);

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (search) {
      conditions.push(
        '(v.registration_number LIKE ? OR v.name LIKE ? OR m.type LIKE ? OR m.service_center LIKE ? OR m.maintenance_code LIKE ?)'
      );
      const pattern = `%${search}%`;
      params.push(pattern, pattern, pattern, pattern, pattern);
    }
    if (type && type !== 'All') {
      conditions.push('m.type = ?');
      params.push(type);
    }
    if (status && status !== 'All') {
      conditions.push('m.status = ?');
      params.push(status);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = db
      .prepare(
        `SELECT m.*, v.registration_number as vehicle_reg, v.name as vehicle_name
         FROM maintenance m
         JOIN vehicles v ON v.id = m.vehicle_id
         ${whereClause}
         ORDER BY
           CASE m.status WHEN 'In Progress' THEN 1 WHEN 'Scheduled' THEN 2 ELSE 3 END,
           m.service_date DESC,
           m.id DESC`
      )
      .all(...params);

    res.json(rows);
  } catch (err) {
    handleDbError(res, err, 'Unable to load maintenance records.');
  }
});

app.get('/api/maintenance/:id', (req: Request, res: Response) => {
  const id = parseId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid maintenance ID.' });
    return;
  }
  const record = db
    .prepare(
      `SELECT m.*, v.registration_number as vehicle_reg, v.name as vehicle_name
       FROM maintenance m JOIN vehicles v ON v.id = m.vehicle_id
       WHERE m.id = ?`
    )
    .get(id);

  if (!record) {
    res.status(404).json({ error: 'Maintenance record not found.' });
    return;
  }
  res.json(record);
});

app.post('/api/maintenance', (req: Request, res: Response) => {
  const validation = validateMaintenance(req.body ?? {});
  if (!validation.data) {
    res.status(400).json({ error: validation.error, fieldErrors: validation.fieldErrors });
    return;
  }

  try {
    const d = validation.data;
    const tx = db.transaction(() => {
      const vehicle = db
        .prepare('SELECT id, status FROM vehicles WHERE id = ?')
        .get(d.vehicle_id) as { id: number; status: string } | undefined;
      if (!vehicle) {
        return { error: 'Please select a valid vehicle.', field: 'vehicle_id', code: 400 };
      }

      if (d.status === 'In Progress') {
        const activeTrip = db
          .prepare(
            `SELECT COUNT(*) as count FROM trips WHERE vehicle_id = ? AND status = 'In Progress'`
          )
          .get(d.vehicle_id) as { count: number };
        if (activeTrip.count > 0) {
          return {
            error: 'This vehicle is currently In Use on an active trip. Complete or cancel the trip before starting maintenance.',
            field: 'vehicle_id',
            code: 400,
          };
        }
      }

      const maintCode = nextCode('maintenance', 'MNT');
      const result = db
        .prepare(
          `INSERT INTO maintenance (
            maintenance_code, vehicle_id, type, description, service_date,
            next_service_date, cost, service_center, status
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          maintCode,
          d.vehicle_id,
          d.type,
          d.description,
          d.service_date,
          d.next_service_date,
          d.cost,
          d.service_center,
          d.status
        );

      syncVehicleStatus(d.vehicle_id);

      const created = db
        .prepare(
          `SELECT m.*, v.registration_number as vehicle_reg, v.name as vehicle_name
           FROM maintenance m JOIN vehicles v ON v.id = m.vehicle_id
           WHERE m.id = ?`
        )
        .get(Number(result.lastInsertRowid));
      return { created };
    });

    const outcome = tx();
    if ('error' in outcome) {
      res.status(outcome.code ?? 400).json({
        error: outcome.error,
        fieldErrors: outcome.field ? { [outcome.field]: outcome.error } : undefined,
      });
      return;
    }
    res.status(201).json(outcome.created);
  } catch (err) {
    handleDbError(res, err, 'Unable to schedule maintenance. Please try again.');
  }
});

app.put('/api/maintenance/:id', (req: Request, res: Response) => {
  const id = parseId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid maintenance ID.' });
    return;
  }

  const validation = validateMaintenance(req.body ?? {});
  if (!validation.data) {
    res.status(400).json({ error: validation.error, fieldErrors: validation.fieldErrors });
    return;
  }

  try {
    const d = validation.data;
    const tx = db.transaction(() => {
      const existing = db
        .prepare('SELECT id, vehicle_id FROM maintenance WHERE id = ?')
        .get(id) as { id: number; vehicle_id: number } | undefined;
      if (!existing) {
        return { error: 'Maintenance record not found.', code: 404 };
      }

      const vehicle = db
        .prepare('SELECT id FROM vehicles WHERE id = ?')
        .get(d.vehicle_id);
      if (!vehicle) {
        return { error: 'Please select a valid vehicle.', field: 'vehicle_id', code: 400 };
      }

      if (d.status === 'In Progress') {
        const activeTrip = db
          .prepare(
            `SELECT COUNT(*) as count FROM trips WHERE vehicle_id = ? AND status = 'In Progress'`
          )
          .get(d.vehicle_id) as { count: number };
        if (activeTrip.count > 0) {
          return {
            error: 'This vehicle is currently In Use on an active trip. Complete or cancel the trip before starting maintenance.',
            field: 'vehicle_id',
            code: 400,
          };
        }
      }

      db.prepare(
        `UPDATE maintenance SET
          vehicle_id = ?, type = ?, description = ?, service_date = ?,
          next_service_date = ?, cost = ?, service_center = ?, status = ?,
          updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        d.vehicle_id,
        d.type,
        d.description,
        d.service_date,
        d.next_service_date,
        d.cost,
        d.service_center,
        d.status,
        id
      );

      syncVehicleStatus(existing.vehicle_id);
      if (existing.vehicle_id !== d.vehicle_id) {
        syncVehicleStatus(d.vehicle_id);
      }

      const updated = db
        .prepare(
          `SELECT m.*, v.registration_number as vehicle_reg, v.name as vehicle_name
           FROM maintenance m JOIN vehicles v ON v.id = m.vehicle_id
           WHERE m.id = ?`
        )
        .get(id);
      return { updated };
    });

    const outcome = tx();
    if ('error' in outcome) {
      res.status(outcome.code ?? 400).json({
        error: outcome.error,
        fieldErrors: outcome.field ? { [outcome.field]: outcome.error } : undefined,
      });
      return;
    }
    res.json(outcome.updated);
  } catch (err) {
    handleDbError(res, err, 'Unable to update maintenance record.');
  }
});

app.delete('/api/maintenance/:id', (req: Request, res: Response) => {
  const id = parseId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid maintenance ID.' });
    return;
  }

  try {
    const deleteTx = db.transaction(() => {
      const existing = db
        .prepare('SELECT id, vehicle_id FROM maintenance WHERE id = ?')
        .get(id) as { id: number; vehicle_id: number } | undefined;
      if (!existing) return false;

      db.prepare('DELETE FROM maintenance WHERE id = ?').run(id);
      syncVehicleStatus(existing.vehicle_id);
      return true;
    });

    const deleted = deleteTx();
    if (!deleted) {
      res.status(404).json({ error: 'Maintenance record not found.' });
      return;
    }
    res.json({ message: 'Record deleted successfully.' });
  } catch (err) {
    handleDbError(res, err, 'Unable to delete maintenance record.');
  }
});

// ---------------------------------------------------------------------------
// Trips CRUD (with automatic Vehicle & Driver availability updates)
// ---------------------------------------------------------------------------
app.get('/api/trips', (req: Request, res: Response) => {
  try {
    const search = getQueryString(req.query.search);
    const status = getQueryString(req.query.status);

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (search) {
      conditions.push(
        '(t.trip_code LIKE ? OR d.name LIKE ? OR v.registration_number LIKE ? OR t.destination LIKE ? OR t.origin LIKE ?)'
      );
      const pattern = `%${search}%`;
      params.push(pattern, pattern, pattern, pattern, pattern);
    }
    if (status && status !== 'All') {
      conditions.push('t.status = ?');
      params.push(status);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = db
      .prepare(
        `SELECT t.*,
          v.registration_number as vehicle_reg,
          v.name as vehicle_name,
          d.name as driver_name
         FROM trips t
         JOIN vehicles v ON v.id = t.vehicle_id
         JOIN drivers d ON d.id = t.driver_id
         ${whereClause}
         ORDER BY
           CASE t.status WHEN 'In Progress' THEN 1 WHEN 'Scheduled' THEN 2 WHEN 'Completed' THEN 3 ELSE 4 END,
           t.departure_date DESC,
           t.id DESC`
      )
      .all(...params);

    res.json(rows);
  } catch (err) {
    handleDbError(res, err, 'Unable to load trips.');
  }
});

app.get('/api/trips/:id', (req: Request, res: Response) => {
  const id = parseId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid trip ID.' });
    return;
  }
  const trip = db
    .prepare(
      `SELECT t.*,
        v.registration_number as vehicle_reg,
        v.name as vehicle_name,
        d.name as driver_name
       FROM trips t
       JOIN vehicles v ON v.id = t.vehicle_id
       JOIN drivers d ON d.id = t.driver_id
       WHERE t.id = ?`
    )
    .get(id);

  if (!trip) {
    res.status(404).json({ error: 'Trip not found.' });
    return;
  }
  res.json(trip);
});

app.post('/api/trips', (req: Request, res: Response) => {
  const validation = validateTrip(req.body ?? {});
  if (!validation.data) {
    res.status(400).json({ error: validation.error, fieldErrors: validation.fieldErrors });
    return;
  }

  try {
    const d = validation.data;
    const tx = db.transaction(() => {
      const vehicle = db
        .prepare('SELECT id, status FROM vehicles WHERE id = ?')
        .get(d.vehicle_id) as { id: number; status: string } | undefined;
      if (!vehicle) {
        return { error: 'Please select an available vehicle.', field: 'vehicle_id', code: 400 };
      }
      const driver = db
        .prepare('SELECT id, status FROM drivers WHERE id = ?')
        .get(d.driver_id) as { id: number; status: string } | undefined;
      if (!driver) {
        return { error: 'Please select an available driver.', field: 'driver_id', code: 400 };
      }

      if (d.status === 'Scheduled' || d.status === 'In Progress') {
        if (vehicle.status !== 'Available') {
          return {
            error: 'Please select an available vehicle.',
            field: 'vehicle_id',
            code: 400,
          };
        }
        if (driver.status !== 'Available') {
          return {
            error: 'Please select an available driver.',
            field: 'driver_id',
            code: 400,
          };
        }
      }

      const tripCode = nextCode('trips', 'TRP');
      const result = db
        .prepare(
          `INSERT INTO trips (
            trip_code, vehicle_id, driver_id, origin, destination,
            departure_date, expected_arrival_date, distance, fuel_cost, status
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          tripCode,
          d.vehicle_id,
          d.driver_id,
          d.origin,
          d.destination,
          d.departure_date,
          d.expected_arrival_date,
          d.distance,
          d.fuel_cost,
          d.status
        );

      syncVehicleStatus(d.vehicle_id);
      syncDriverStatus(d.driver_id);

      const created = db
        .prepare(
          `SELECT t.*,
            v.registration_number as vehicle_reg,
            v.name as vehicle_name,
            d.name as driver_name
           FROM trips t
           JOIN vehicles v ON v.id = t.vehicle_id
           JOIN drivers d ON d.id = t.driver_id
           WHERE t.id = ?`
        )
        .get(Number(result.lastInsertRowid));
      return { created };
    });

    const outcome = tx();
    if ('error' in outcome) {
      res.status(outcome.code ?? 400).json({
        error: outcome.error,
        fieldErrors: outcome.field ? { [outcome.field]: outcome.error } : undefined,
      });
      return;
    }
    res.status(201).json(outcome.created);
  } catch (err) {
    handleDbError(res, err, 'Unable to create trip. Please try again.');
  }
});

app.put('/api/trips/:id', (req: Request, res: Response) => {
  const id = parseId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid trip ID.' });
    return;
  }

  const validation = validateTrip(req.body ?? {});
  if (!validation.data) {
    res.status(400).json({ error: validation.error, fieldErrors: validation.fieldErrors });
    return;
  }

  try {
    const d = validation.data;
    const tx = db.transaction(() => {
      const existing = db
        .prepare('SELECT id, vehicle_id, driver_id, status FROM trips WHERE id = ?')
        .get(id) as
        | { id: number; vehicle_id: number; driver_id: number; status: string }
        | undefined;
      if (!existing) {
        return { error: 'Trip not found.', code: 404 };
      }

      const vehicle = db
        .prepare('SELECT id, status FROM vehicles WHERE id = ?')
        .get(d.vehicle_id) as { id: number; status: string } | undefined;
      if (!vehicle) {
        return { error: 'Please select an available vehicle.', field: 'vehicle_id', code: 400 };
      }
      const driver = db
        .prepare('SELECT id, status FROM drivers WHERE id = ?')
        .get(d.driver_id) as { id: number; status: string } | undefined;
      if (!driver) {
        return { error: 'Please select an available driver.', field: 'driver_id', code: 400 };
      }

      // Check availability if newly activating or reassigning vehicle/driver
      const isActiveStatus = d.status === 'Scheduled' || d.status === 'In Progress';
      if (isActiveStatus) {
        const vehicleChanged = existing.vehicle_id !== d.vehicle_id;
        const driverChanged = existing.driver_id !== d.driver_id;
        const reactivating = existing.status === 'Completed' || existing.status === 'Cancelled';

        if ((vehicleChanged || reactivating || d.status === 'In Progress') && vehicle.status !== 'Available') {
          const otherActiveTrip = db
            .prepare(
              `SELECT COUNT(*) as count FROM trips WHERE vehicle_id = ? AND status = 'In Progress' AND id != ?`
            )
            .get(d.vehicle_id, id) as { count: number };
          const activeMaint = db
            .prepare(
              `SELECT COUNT(*) as count FROM maintenance WHERE vehicle_id = ? AND status = 'In Progress'`
            )
            .get(d.vehicle_id) as { count: number };
          const allowSameTrip = !vehicleChanged && !reactivating && otherActiveTrip.count === 0 && activeMaint.count === 0;
          if (!allowSameTrip) {
            return {
              error: 'Please select an available vehicle.',
              field: 'vehicle_id',
              code: 400,
            };
          }
        }

        if ((driverChanged || reactivating || d.status === 'In Progress') && driver.status !== 'Available') {
          const otherActiveTrip = db
            .prepare(
              `SELECT COUNT(*) as count FROM trips WHERE driver_id = ? AND status = 'In Progress' AND id != ?`
            )
            .get(d.driver_id, id) as { count: number };
          const allowSameTrip = !driverChanged && !reactivating && otherActiveTrip.count === 0;
          if (!allowSameTrip) {
            return {
              error: 'Please select an available driver.',
              field: 'driver_id',
              code: 400,
            };
          }
        }
      }

      db.prepare(
        `UPDATE trips SET
          vehicle_id = ?, driver_id = ?, origin = ?, destination = ?,
          departure_date = ?, expected_arrival_date = ?, distance = ?, fuel_cost = ?, status = ?,
          updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        d.vehicle_id,
        d.driver_id,
        d.origin,
        d.destination,
        d.departure_date,
        d.expected_arrival_date,
        d.distance,
        d.fuel_cost,
        d.status,
        id
      );

      syncVehicleStatus(existing.vehicle_id);
      syncDriverStatus(existing.driver_id);
      if (existing.vehicle_id !== d.vehicle_id) syncVehicleStatus(d.vehicle_id);
      if (existing.driver_id !== d.driver_id) syncDriverStatus(d.driver_id);

      const updated = db
        .prepare(
          `SELECT t.*,
            v.registration_number as vehicle_reg,
            v.name as vehicle_name,
            d.name as driver_name
           FROM trips t
           JOIN vehicles v ON v.id = t.vehicle_id
           JOIN drivers d ON d.id = t.driver_id
           WHERE t.id = ?`
        )
        .get(id);
      return { updated };
    });

    const outcome = tx();
    if ('error' in outcome) {
      res.status(outcome.code ?? 400).json({
        error: outcome.error,
        fieldErrors: outcome.field ? { [outcome.field]: outcome.error } : undefined,
      });
      return;
    }
    res.json(outcome.updated);
  } catch (err) {
    handleDbError(res, err, 'Unable to update trip. Please try again.');
  }
});

app.delete('/api/trips/:id', (req: Request, res: Response) => {
  const id = parseId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid trip ID.' });
    return;
  }

  try {
    const deleteTx = db.transaction(() => {
      const existing = db
        .prepare('SELECT id, vehicle_id, driver_id FROM trips WHERE id = ?')
        .get(id) as { id: number; vehicle_id: number; driver_id: number } | undefined;
      if (!existing) return false;

      db.prepare('DELETE FROM trips WHERE id = ?').run(id);
      syncVehicleStatus(existing.vehicle_id);
      syncDriverStatus(existing.driver_id);
      return true;
    });

    const deleted = deleteTx();
    if (!deleted) {
      res.status(404).json({ error: 'Trip not found.' });
      return;
    }
    res.json({ message: 'Record deleted successfully.' });
  } catch (err) {
    handleDbError(res, err, 'Unable to delete trip.');
  }
});

// Unknown API routes return JSON 404
app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

async function startServer(): Promise<void> {
  const PORT = Number(process.env.PORT ?? 3000);
  const distDir = path.resolve(process.cwd(), 'dist');
  const isProduction = process.env.NODE_ENV === 'production' && fs.existsSync(distDir);

  if (isProduction) {
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FleetLine server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
