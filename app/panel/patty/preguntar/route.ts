import { NextResponse, type NextRequest } from "next/server";
import { preguntarAPatty } from "../../patty-acciones";

// Preguntarle a la asistente desde el chat del panel. Es una ruta y no una acción del servidor porque las acciones salen de una
// en una: con una respuesta en camino (puede tardar un minuto), guardar un cliente o mover una visita tendría que esperarla.

export const maxDuration = 300;

const contestar = (cuerpo: { ok: boolean }, status = 200) => NextResponse.json(cuerpo, { status, headers: { "Cache-Control": "private, no-store" } });
const NO_SE_ENTIENDE = { ok: false, motivo: "No se pudo mandar. Inténtalo de nuevo en un momento." };

export async function POST(req: NextRequest) {
  // Otra página no puede mandar JSON sin permiso del navegador: así nadie gasta su energía desde afuera.
  if (!/^application\/json\b/i.test(req.headers.get("content-type") ?? "")) return contestar(NO_SE_ENTIENDE, 415);
  let pedido: unknown;
  try {
    pedido = await req.json();
  } catch {
    return contestar(NO_SE_ENTIENDE, 400); // Llegó cortado o no es JSON.
  }
  if (!pedido || typeof pedido !== "object" || Array.isArray(pedido)) return contestar(NO_SE_ENTIENDE, 400);
  const { historial, mensaje, ruta, adjuntos } = pedido as Record<string, unknown>;
  return contestar(await preguntarAPatty(historial, mensaje, ruta, adjuntos));
}
