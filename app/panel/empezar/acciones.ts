"use server";

import { cookies } from "next/headers";
import { COOKIE_LUEGO } from "@/lib/panel/puesta";
import { bien, type Resultado } from "@/lib/panel/resultado";
import { sesionConCorredor } from "@/lib/panel/sesion";

const DIAS = 3;

/** «Más tarde»: esconde la tarjeta de Inicio unos días en este navegador (`vuelta=si` la trae de regreso). */
export async function dejarParaLuego(f: FormData): Promise<Resultado> {
  const { corredor } = await sesionConCorredor();
  const guardadas = await cookies();
  if (f.get("vuelta") === "si") {
    guardadas.delete(COOKIE_LUEGO);
    return bien();
  }
  guardadas.set(COOKIE_LUEGO, corredor.id, { maxAge: DIAS * 24 * 60 * 60, path: "/", httpOnly: true, sameSite: "lax", secure: true });
  return bien(`Te lo recuerdo en ${DIAS} días.`, { deshacer: { vuelta: "si" } });
}
