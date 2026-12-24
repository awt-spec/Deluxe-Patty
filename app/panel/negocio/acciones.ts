"use server";

import { leerTipo, PERIODOS_RESULTADOS } from "@/lib/crm/resultados";
import { errorSeguro } from "@/lib/monitoreo/errores";
import { reportarFalla } from "@/lib/monitoreo/fallas";
import { generarInformeResultados } from "@/lib/panel/informe-resultados";
import { nombreArchivo } from "@/lib/panel/nombre-archivo";
import { leerPeriodo } from "@/lib/panel/periodos";
import { resultadosDe } from "@/lib/panel/resultados-datos";
import { periodoCorto } from "@/lib/panel/resultados-reglas";
import { sesionConCorredor } from "@/lib/panel/sesion";

const texto = (v: unknown) => (typeof v === "string" ? v : undefined);

/** El informe en PDF con la marca del corredor. De la pantalla solo llegan los filtros: los números se vuelven a leer con su sesión. */
export async function pdfResultados(periodo: unknown, tipo: unknown): Promise<{ ok: true; datos: string; nombre: string } | { ok: false; motivo: string }> {
  const { supabase, corredor } = await sesionConCorredor();
  try {
    const d = await resultadosDe(supabase, corredor, { periodo: leerPeriodo(texto(periodo), PERIODOS_RESULTADOS), tipo: leerTipo(texto(tipo)), ahora: new Date() });
    const pdf = await generarInformeResultados(d, { nombre: corredor.nombre, marca: corredor.marca ?? null });
    const { r, zona } = d.base;
    return { ok: true, datos: pdf.toString("base64"), nombre: nombreArchivo(`Resultados ${periodoCorto(r.rango, zona)}`, "pdf") };
  } catch (e) {
    reportarFalla("error_pdf_resultados", { corredorId: corredor.id, error: errorSeguro(e) });
    return { ok: false, motivo: "No pude armar el PDF. Inténtalo de nuevo." };
  }
}
