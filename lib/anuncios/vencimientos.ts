import { fechaIso, fechaLocal, sumarDias } from "../agenda/tiempo";
import type { Dependencias } from "../asistente/contexto";
import { conversacionDelCorredor, enviarAlCorredor } from "../asistente/corredor";
import type { AnuncioPorVencer, Corredor } from "../datos/tipos";
import { fechaCorta } from "../formato";
import { errorSeguro } from "../monitoreo/errores";
import { DIAS_AVISO_VENCIMIENTO, venceEn } from "./vigencia";

export { DIAS_AVISO_VENCIMIENTO };

async function avisar(deps: Dependencias, corredor: Corredor, anuncios: AnuncioPorVencer[], ahora: Date): Promise<void> {
  const base = (process.env.NEXT_PUBLIC_URL_APP ?? "").trim().replace(/\/+$/, "");
  const plural = anuncios.length > 1;
  // Varias líneas en WhatsApp; en la plantilla (ventana cerrada) `limpiarParametro` las une con " · ".
  const partes = anuncios.map((a) => `• ${a.titulo ?? `ref. ${a.referencia}`}: vence el ${fechaCorta(a.vence_en)}`);
  const texto = [
    plural ? `*Tienes ${anuncios.length} anuncios de Encuentra24 por vencer*` : "*Tu anuncio de Encuentra24 está por vencer*",
    ...partes,
    `Qué hacer: ${plural ? "renuévalos" : "renuévalo"} en Encuentra24 y luego toca «Ya lo renové» en tu panel: ${base}/panel/anuncios`,
  ].join("\n");
  const conversacion = await conversacionDelCorredor(deps, corredor);
  await enviarAlCorredor(deps, corredor, conversacion, texto, { plantillaSiCerrada: texto, ahora });
}

/**
 * Cada hora, por corredor y siempre con su `corredor_id`: (a) a los anuncios activos con fecha de publicación y sin
 * fecha de vencimiento se la pone (30 días después); (b) avisa, una sola vez por anuncio, los que vencen en los
 * próximos 3 días (un solo mensaje por corredor); (c) pasa a vencido los que ya pasaron su fecha. Repetirlo no cambia nada.
 */
export async function avisarVencimientos(deps: Dependencias): Promise<{ avisados: number; fallidos: number }> {
  const ahora = deps.ahora?.() ?? new Date();
  const log = deps.registrar ?? ((evento, datos) => console.info(JSON.stringify({ evento, ...datos })));
  const resumen = { avisados: 0, fallidos: 0 };

  for (const corredor of await deps.repo.corredoresActivos()) {
    try {
      const hoy = fechaLocal(ahora, corredor.zona_horaria);
      for (const a of await deps.repo.anunciosSinVencimiento(corredor.id)) {
        await deps.repo.fijarVencimiento(corredor.id, a.id, venceEn(a.publicado_en));
      }
      const candidatos = await deps.repo.anunciosPorVencer(
        corredor.id,
        fechaIso(hoy),
        fechaIso(sumarDias(hoy, DIAS_AVISO_VENCIMIENTO)),
      );
      const marcados = new Set(await deps.repo.marcarAvisoVencimiento(corredor.id, candidatos.map((a) => a.id)));
      const anuncios = candidatos.filter((a) => marcados.has(a.id));
      if (anuncios.length > 0) {
        await avisar(deps, corredor, anuncios, ahora);
        resumen.avisados += anuncios.length;
      }
      await deps.repo.marcarVencidos(corredor.id, fechaIso(hoy));
    } catch (error) {
      resumen.fallidos++;
      log("error_aviso_vencimiento", { corredorId: corredor.id, error: errorSeguro(error) });
    }
  }
  return resumen;
}
