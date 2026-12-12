import { NextResponse } from "next/server";
import { demoHeaders, hostedDemoAccess, registrationDemoConfig } from "./lib/demo-access";

export async function proxy(request: Request) {
  try {
    const config = registrationDemoConfig();
    if (config.official && request.headers.get("host")!==new URL(config.site).host) return new Response(null,{ status:404,headers:demoHeaders });
    const denial = config.official ? undefined : (await hostedDemoAccess(request,config)).denial;
    if (denial) return denial;
    const response = NextResponse.next();
    for (const [name, value] of Object.entries(demoHeaders)) response.headers.set(name, value);
    return response;
  } catch {
    return new Response(null, { status: 503, headers: demoHeaders });
  }
}

export const config = { matcher: "/((?!_next/static|_next/image|api/|.*\\.(?:png|jpg|jpeg|webp|svg|ico|woff2)$).*)" };
