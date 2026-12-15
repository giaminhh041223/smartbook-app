import "server-only";
import { dbQuery } from "./db";

// BR-10: a guest's name, e-mail and phone are kept for the next booking only when the guest
// agrees. Turning the consent off deletes them.

export type GuestProfile = { fullName: string; email: string; phone: string | null; consentAt: string };

const EMAIL = /^\S+@\S+\.\S+$/;

export class ProfileError extends Error {
  constructor(readonly code: string, readonly status = 400) {
    super(code);
  }
}

export async function getGuestProfile(userId: string): Promise<GuestProfile | null> {
  const rows = await dbQuery<{ full_name: string; email: string; phone: string | null; consent_at: Date }>(
    "select full_name, email, phone, consent_at from guest_profiles where user_id = $1",
    [userId],
  );
  const row = rows[0];
  return row
    ? { fullName: row.full_name, email: row.email, phone: row.phone, consentAt: new Date(row.consent_at).toISOString() }
    : null;
}

export function cleanProfile(input: { fullName?: unknown; email?: unknown; phone?: unknown }) {
  const fullName = typeof input.fullName === "string" ? input.fullName.trim() : "";
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  const phone = typeof input.phone === "string" ? input.phone.trim() : "";
  if (fullName.length < 2 || fullName.length > 120) throw new ProfileError("invalid_guest_name");
  if (!EMAIL.test(email)) throw new ProfileError("invalid_email");
  if (phone.length > 30 || (phone && !/^[0-9+()\s.-]{6,30}$/.test(phone))) throw new ProfileError("invalid_phone");
  return { fullName, email, phone: phone || null };
}

/** Saves or replaces the details. The consent time is kept from the first time the guest agreed. */
export async function saveGuestProfile(userId: string, input: { fullName?: unknown; email?: unknown; phone?: unknown }) {
  const profile = cleanProfile(input);
  await dbQuery(
    `insert into guest_profiles (user_id, full_name, email, phone)
     values ($1, $2, $3, $4)
     on conflict (user_id) do update
       set full_name = excluded.full_name, email = excluded.email, phone = excluded.phone, updated_at = now()`,
    [userId, profile.fullName, profile.email, profile.phone],
  );
  return profile;
}

/** Withdrawing consent: the saved details are deleted, not just hidden. */
export async function deleteGuestProfile(userId: string) {
  const rows = await dbQuery<{ user_id: string }>("delete from guest_profiles where user_id = $1 returning user_id", [userId]);
  return rows.length > 0;
}
