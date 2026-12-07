import { NextResponse } from "next/server";
import { demoHeaders, hostedDemoAccess, registrationDemoConfig } from "./lib/demo-access";

export async function proxy(request: Request) {
  try {
    const { denial } = await hostedDemoAccess(request, registrationDemoConfig());
    if (denial) return denial;
    const response = NextResponse.next();
    for (const [name, value] of Object.entries(demoHeaders)) response.headers.set(name, value);
    return response;
  } catch {
    return new Response(null, { status: 503, headers: demoHeaders });
  }
}

export const config = { matcher: "/((?!_next/static|_next/image|api/|.*\\.(?:png|jpg|jpeg|webp|svg|ico|woff2)$).*)" };
