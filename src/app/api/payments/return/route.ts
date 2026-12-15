import { NextResponse } from "next/server";
import { dbQuery } from "@/lib/db";
import { SITE_URL } from "@/lib/site";

export const runtime = "nodejs";

// Where the gateway sends the guest's browser afterwards. It decides nothing: the
// booking state comes only from the signed notification. This just finds the booking and
// opens its confirmation page, which only the owner can read.
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const txnRef = params.get("vnp_TxnRef") ?? params.get("ref") ?? "";
  let target = `${SITE_URL}/account`;
  if (/^[A-Za-z0-9_-]{1,100}$/.test(txnRef)) {
    const rows = await dbQuery<{ code: string }>(
      `select b.code from payments p join bookings b on b.id = p.booking_id where p.txn_ref = $1`,
      [txnRef],
    ).catch(() => []);
    if (rows[0]) target = `${SITE_URL}/booking/confirmation?code=${encodeURIComponent(rows[0].code)}`;
  }
  return NextResponse.redirect(target, 303);
}
