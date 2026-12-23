import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { configGoogle, urlConsentimiento } from "@/lib/google/google";
import { estadoGoogle, vueltaDeGoogle } from "@/lib/panel/ajustes-google";
import { sesionConCorredor } from "@/lib/panel/sesion";

export const runtime = "nodejs";

// "Conectar Google" desde Ajustes: con la sesión del corredor se arma el permiso que se le pide a
// Google. El estado (anti falsificación) va en una cookie corta y amarra la vuelta a este corredor; con `?volver=empezar`
// también recuerda que se pidió desde la puesta en marcha.
export async function GET(req: NextRequest) {
  const { corredor } = await sesionConCorredor();
  const base = process.env.NEXT_PUBLIC_URL_APP ?? req.nextUrl.origin;
  const c = configGoogle(base);
  const volver = req.nextUrl.searchParams.get("volver");
  if (!c) return NextResponse.redirect(new URL(vueltaDeGoogle(volver, "Conectar Google todavía no está activado. Habla con soporte."), base));
  const estado = estadoGoogle(randomBytes(24).toString("hex"), corredor.id, volver);
  (await cookies()).set("google_estado", estado, { httpOnly: true, secure: true, sameSite: "lax", maxAge: 600, path: "/" });
  return NextResponse.redirect(urlConsentimiento(c, estado));
}
