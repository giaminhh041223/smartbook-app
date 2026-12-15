import "server-only";
import { dbQuery, withTransaction } from "../db";
import { TransportError } from "../transport";

// UC-11: the admin manages transport partners, their routes and fixed prices; a partner
// manages its own vehicles and drivers (UC-07 precondition).

export type PartnerStatus = "ACTIVE" | "INACTIVE" | "TERMINATED";

export type PartnerRecord = {
  id: string;
  name: string;
  licenceNo: string | null;
  contractNo: string | null;
  slaResponseMinutes: number;
  status: PartnerStatus;
  violationCount: number;
  accounts: string[];
  vehicles: number;
  drivers: number;
  fares: number;
};

export type FareRecord = {
  id: string;
  partnerId: string;
  partnerName: string;
  destinationId: string | null;
  destinationName: string | null;
  direction: "to_property" | "from_property";
  origin: string;
  destination: string;
  vehicleType: string;
  capacity: number;
  luggageLimit: number;
  price: number;
  active: boolean;
};

export async function listPartners(): Promise<PartnerRecord[]> {
  const rows = await dbQuery<{
    id: string;
    name: string;
    licence_no: string | null;
    contract_no: string | null;
    sla_response_minutes: number;
    status: PartnerStatus;
    violation_count: number;
    accounts: string[] | null;
    vehicles: number;
    drivers: number;
    fares: number;
  }>(
    `select p.id, p.name, p.licence_no, p.contract_no, p.sla_response_minutes, p.status, p.violation_count,
            (select array_agg(u.email order by u.email) from users u where u.partner_id = p.id) as accounts,
            (select count(*)::int from vehicles v where v.partner_id = p.id) as vehicles,
            (select count(*)::int from drivers d where d.partner_id = p.id) as drivers,
            (select count(*)::int from route_fares f where f.partner_id = p.id) as fares
     from partners p
     order by p.created_at, p.name`,
  );
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    licenceNo: row.licence_no,
    contractNo: row.contract_no,
    slaResponseMinutes: row.sla_response_minutes,
    status: row.status,
    violationCount: row.violation_count,
    accounts: row.accounts ?? [],
    vehicles: row.vehicles,
    drivers: row.drivers,
    fares: row.fares,
  }));
}

export async function listFares(): Promise<FareRecord[]> {
  const rows = await dbQuery<{
    id: string;
    partner_id: string;
    partner_name: string;
    destination_id: string | null;
    destination_name: string | null;
    direction: "to_property" | "from_property";
    origin: string;
    destination: string;
    vehicle_type: string;
    capacity: number;
    luggage_limit: number;
    fixed_price: number;
    active: boolean;
  }>(
    `select f.id, f.partner_id, p.name as partner_name, f.destination_id, d.name as destination_name,
            f.direction, f.origin, f.destination, f.vehicle_type, f.capacity, f.luggage_limit,
            f.fixed_price, f.active
     from route_fares f
     join partners p on p.id = f.partner_id
     left join destinations d on d.id = f.destination_id
     order by d.name nulls last, f.direction, f.vehicle_type, f.fixed_price
     limit 500`,
  );
  return rows.map((row) => ({
    id: row.id,
    partnerId: row.partner_id,
    partnerName: row.partner_name,
    destinationId: row.destination_id,
    destinationName: row.destination_name,
    direction: row.direction,
    origin: row.origin,
    destination: row.destination,
    vehicleType: row.vehicle_type,
    capacity: row.capacity,
    luggageLimit: row.luggage_limit,
    price: row.fixed_price,
    active: row.active,
  }));
}

function clean(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function uniqueViolation(error: unknown, code: string) {
  if ((error as { code?: string }).code === "23505") throw new TransportError(code, 409);
  throw error;
}

export type PartnerInput = {
  name?: unknown;
  licenceNo?: unknown;
  contractNo?: unknown;
  slaResponseMinutes?: unknown;
  status?: unknown;
};

async function audit(client: { query: (sql: string, args: unknown[]) => Promise<unknown> }, actorId: string, action: string, entity: string, id: string, metadata: unknown) {
  await client.query(
    `insert into admin_audit_log (actor_id, action, entity_type, entity_id, metadata)
     values ($1, $2, $3, $4, $5::jsonb)`,
    [actorId, action, entity, id, JSON.stringify(metadata)],
  );
}

/** UC-11 step 1. A partner without a licence and contract stays INACTIVE (alternative 1a). */
export async function createPartner(actorId: string, input: PartnerInput) {
  const name = clean(input.name, 150);
  if (name.length < 2) throw new TransportError("invalid_partner_name", 400);
  const licence = clean(input.licenceNo, 100) || null;
  const contract = clean(input.contractNo, 100) || null;
  const sla = Number(input.slaResponseMinutes ?? 30);
  if (!Number.isInteger(sla) || sla < 1 || sla > 1440) throw new TransportError("invalid_sla", 400);
  const wantsActive = input.status === "ACTIVE";
  if (wantsActive && (!licence || !contract)) throw new TransportError("partner_incomplete", 409);

  return withTransaction(async (client) => {
    try {
      const created = await client.query<{ id: string; status: PartnerStatus }>(
        `insert into partners (name, licence_no, contract_no, sla_response_minutes, status)
         values ($1, $2, $3, $4, $5) returning id, status`,
        [name, licence, contract, sla, wantsActive ? "ACTIVE" : "INACTIVE"],
      );
      await audit(client, actorId, "partner_created", "partner", created.rows[0].id, { name, status: created.rows[0].status });
      return created.rows[0];
    } catch (error) {
      return uniqueViolation(error, "duplicate_partner");
    }
  });
}

/** Updates the partner; activation needs a licence and a contract, termination is final. */
export async function updatePartner(actorId: string, partnerId: string, input: PartnerInput) {
  return withTransaction(async (client) => {
    const found = await client.query<{
      name: string;
      licence_no: string | null;
      contract_no: string | null;
      sla_response_minutes: number;
      status: PartnerStatus;
    }>("select name, licence_no, contract_no, sla_response_minutes, status from partners where id = $1 for update", [partnerId]);
    const current = found.rows[0];
    if (!current) throw new TransportError("partner_not_found", 404);
    if (current.status === "TERMINATED") throw new TransportError("partner_terminated", 409);

    const name = input.name === undefined ? current.name : clean(input.name, 150);
    const licence = input.licenceNo === undefined ? current.licence_no : clean(input.licenceNo, 100) || null;
    const contract = input.contractNo === undefined ? current.contract_no : clean(input.contractNo, 100) || null;
    const sla = input.slaResponseMinutes === undefined ? current.sla_response_minutes : Number(input.slaResponseMinutes);
    const status = input.status === undefined ? current.status : String(input.status);
    if (name.length < 2) throw new TransportError("invalid_partner_name", 400);
    if (!Number.isInteger(sla) || sla < 1 || sla > 1440) throw new TransportError("invalid_sla", 400);
    if (!["ACTIVE", "INACTIVE", "TERMINATED"].includes(status)) throw new TransportError("invalid_status", 400);
    if (status === "ACTIVE" && (!licence || !contract)) throw new TransportError("partner_incomplete", 409);

    try {
      await client.query(
        `update partners set name = $2, licence_no = $3, contract_no = $4, sla_response_minutes = $5, status = $6
         where id = $1`,
        [partnerId, name, licence, contract, sla, status],
      );
    } catch (error) {
      return uniqueViolation(error, "duplicate_partner");
    }
    // A partner that ends or pauses its contract receives no new trips; fares stay on file.
    await audit(client, actorId, "partner_updated", "partner", partnerId, { from: current.status, to: status });
    return { id: partnerId, status: status as PartnerStatus, changed: status !== current.status };
  });
}

/** Links an existing account to the partner so its owner can log in to the partner portal. */
export async function attachPartnerAccount(actorId: string, partnerId: string, email: string) {
  const address = clean(email, 255).toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(address)) throw new TransportError("invalid_email", 400);
  return withTransaction(async (client) => {
    const partner = await client.query("select id from partners where id = $1 for share", [partnerId]);
    if (!partner.rows[0]) throw new TransportError("partner_not_found", 404);
    const user = await client.query<{ id: string; role: string }>(
      "select id, role from users where lower(email) = $1 for update",
      [address],
    );
    if (!user.rows[0]) throw new TransportError("user_not_found", 404);
    if (user.rows[0].role === "admin") throw new TransportError("cannot_change_admin", 409);
    await client.query("update users set role = 'partner', partner_id = $2 where id = $1", [user.rows[0].id, partnerId]);
    await client.query("delete from sessions where user_id = $1", [user.rows[0].id]);
    await audit(client, actorId, "partner_account_attached", "partner", partnerId, { userId: user.rows[0].id, from: user.rows[0].role });
    return { userId: user.rows[0].id };
  });
}

export type FareInput = {
  partnerId?: unknown;
  destinationId?: unknown;
  direction?: unknown;
  origin?: unknown;
  destination?: unknown;
  vehicleType?: unknown;
  capacity?: unknown;
  luggageLimit?: unknown;
  price?: unknown;
  active?: unknown;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** UC-11 steps 2 to 4: a route with a vehicle type and a fixed price. */
export async function createFare(actorId: string, input: FareInput) {
  const partnerId = clean(input.partnerId, 36);
  const destinationId = clean(input.destinationId, 36);
  const direction = input.direction === "from_property" ? "from_property" : input.direction === "to_property" ? "to_property" : "";
  const origin = clean(input.origin, 150);
  const destination = clean(input.destination, 150);
  const vehicleType = clean(input.vehicleType, 50);
  const capacity = Number(input.capacity);
  const luggage = Number(input.luggageLimit);
  const price = Number(input.price);
  if (!UUID.test(partnerId) || !UUID.test(destinationId) || !direction) throw new TransportError("invalid_route", 400);
  if (!origin || !destination || !vehicleType || origin === destination) throw new TransportError("invalid_route", 400);
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 60) throw new TransportError("invalid_capacity", 400);
  if (!Number.isInteger(luggage) || luggage < 0 || luggage > 100) throw new TransportError("invalid_capacity", 400);
  if (!Number.isInteger(price) || price < 1000 || price > 50_000_000) throw new TransportError("invalid_price", 400);

  return withTransaction(async (client) => {
    const refs = await client.query<{ partner: string | null; destination: string | null }>(
      `select (select id::text from partners where id = $1) as partner,
              (select id::text from destinations where id = $2) as destination`,
      [partnerId, destinationId],
    );
    if (!refs.rows[0]?.partner) throw new TransportError("partner_not_found", 404);
    if (!refs.rows[0]?.destination) throw new TransportError("destination_not_found", 404);
    try {
      const created = await client.query<{ id: string }>(
        `insert into route_fares
          (partner_id, destination_id, direction, origin, destination, vehicle_type, capacity, luggage_limit, fixed_price)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id`,
        [partnerId, destinationId, direction, origin, destination, vehicleType, capacity, luggage, price],
      );
      await audit(client, actorId, "route_fare_created", "route_fare", created.rows[0].id, { origin, destination, vehicleType, price });
      return created.rows[0];
    } catch (error) {
      return uniqueViolation(error, "duplicate_route");
    }
  });
}

export async function updateFare(actorId: string, fareId: string, input: FareInput) {
  return withTransaction(async (client) => {
    const found = await client.query<{ fixed_price: number; capacity: number; luggage_limit: number; active: boolean }>(
      "select fixed_price, capacity, luggage_limit, active from route_fares where id = $1 for update",
      [fareId],
    );
    const current = found.rows[0];
    if (!current) throw new TransportError("route_not_found", 404);
    const price = input.price === undefined ? current.fixed_price : Number(input.price);
    const capacity = input.capacity === undefined ? current.capacity : Number(input.capacity);
    const luggage = input.luggageLimit === undefined ? current.luggage_limit : Number(input.luggageLimit);
    const active = input.active === undefined ? current.active : Boolean(input.active);
    if (!Number.isInteger(price) || price < 1000 || price > 50_000_000) throw new TransportError("invalid_price", 400);
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 60) throw new TransportError("invalid_capacity", 400);
    if (!Number.isInteger(luggage) || luggage < 0 || luggage > 100) throw new TransportError("invalid_capacity", 400);
    // Items already booked keep the price they locked; only new bookings see the new fare.
    await client.query(
      "update route_fares set fixed_price = $2, capacity = $3, luggage_limit = $4, active = $5 where id = $1",
      [fareId, price, capacity, luggage, active],
    );
    await audit(client, actorId, "route_fare_updated", "route_fare", fareId, { price, capacity, luggage, active });
    return { id: fareId, price, active };
  });
}

// ---- the partner's own fleet

export type FleetVehicle = { id: string; plateNumber: string; vehicleType: string; capacity: number };
export type FleetDriver = { id: string; name: string; phone: string };

export async function loadFleet(partnerId: string) {
  const [vehicles, drivers] = await Promise.all([
    dbQuery<{ id: string; plate_number: string; vehicle_type: string; capacity: number }>(
      "select id, plate_number, vehicle_type, capacity from vehicles where partner_id = $1 order by vehicle_type, plate_number",
      [partnerId],
    ),
    dbQuery<{ id: string; name: string; phone: string }>(
      "select id, name, phone from drivers where partner_id = $1 order by name",
      [partnerId],
    ),
  ]);
  return {
    vehicles: vehicles.map<FleetVehicle>((row) => ({
      id: row.id,
      plateNumber: row.plate_number,
      vehicleType: row.vehicle_type,
      capacity: row.capacity,
    })),
    drivers: drivers.map<FleetDriver>((row) => ({ id: row.id, name: row.name, phone: row.phone })),
  };
}

export async function addVehicle(partnerId: string, input: { plateNumber?: unknown; vehicleType?: unknown; capacity?: unknown }) {
  const plate = clean(input.plateNumber, 20).toUpperCase();
  const type = clean(input.vehicleType, 50);
  const capacity = Number(input.capacity);
  if (!plate || !type || !Number.isInteger(capacity) || capacity < 1 || capacity > 60) {
    throw new TransportError("invalid_vehicle", 400);
  }
  try {
    const rows = await dbQuery<{ id: string }>(
      "insert into vehicles (partner_id, plate_number, vehicle_type, capacity) values ($1, $2, $3, $4) returning id",
      [partnerId, plate, type, capacity],
    );
    return rows[0];
  } catch (error) {
    return uniqueViolation(error, "duplicate_plate");
  }
}

export async function addDriver(partnerId: string, input: { name?: unknown; phone?: unknown }) {
  const name = clean(input.name, 100);
  const phone = clean(input.phone, 20);
  if (!name || !/^[0-9+() .-]{8,20}$/.test(phone)) throw new TransportError("invalid_driver", 400);
  const rows = await dbQuery<{ id: string }>(
    "insert into drivers (partner_id, name, phone) values ($1, $2, $3) returning id",
    [partnerId, name, phone],
  );
  return rows[0];
}

/** Removes a vehicle or driver that has no trips. One that has trips stays for the record. */
export async function removeFleetItem(partnerId: string, kind: "vehicle" | "driver", id: string) {
  const table = kind === "vehicle" ? "vehicles" : "drivers";
  try {
    const rows = await dbQuery<{ id: string }>(
      `delete from ${table} where id = $1 and partner_id = $2 returning id`,
      [id, partnerId],
    );
    if (!rows[0]) throw new TransportError("not_found", 404);
  } catch (error) {
    // RESTRICT reports 23001, other foreign key violations 23503.
    const code = (error as { code?: string }).code;
    if (code === "23001" || code === "23503") throw new TransportError("in_use", 409);
    throw error;
  }
}

export type PartnerProfile = {
  id: string;
  name: string;
  status: PartnerStatus;
  slaResponseMinutes: number;
  violationCount: number;
};

/** The company of a partner account, or null when the account has none. */
export async function getPartnerOfUser(userId: string): Promise<PartnerProfile | null> {
  const rows = await dbQuery<{
    id: string;
    name: string;
    status: PartnerStatus;
    sla_response_minutes: number;
    violation_count: number;
  }>(
    `select p.id, p.name, p.status, p.sla_response_minutes, p.violation_count
     from users u join partners p on p.id = u.partner_id
     where u.id = $1`,
    [userId],
  );
  const row = rows[0];
  return row
    ? { id: row.id, name: row.name, status: row.status, slaResponseMinutes: row.sla_response_minutes, violationCount: row.violation_count }
    : null;
}
