import { NextResponse } from "next/server";
import { destroySession } from "@/lib/auth-server";
import { originAllowed } from "@/lib/request";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!originAllowed(request)) {
    return NextResponse.json({ error: "invalid_origin" }, { status: 403 });
  }

  await destroySession();

  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("application/x-www-form-urlencoded")) {
    return NextResponse.redirect(new URL("/", request.url), 303);
  }
  return new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
