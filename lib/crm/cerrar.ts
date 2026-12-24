import { aUtc, fechaDeIso, fechaIso, fechaLocal } from "../agenda/tiempo";
import type { FilaCliente } from "./cartera";
import { comisionAlCorregir, comisionRara, montoRaro, SIN_RECORDATORIO, validarCierre } from "./cierre";
import { montoClaro, porcentaje } from "./contable";
import { comisionEstimada, monedaDe, type Moneda } from "./dinero";
import { nombreDelDia } from "./seguimiento";

// Anotar una venta (o alquiler) y corregirla: la misma cuenta desde la ficha, el tablero y "Cambiar el cierre". Puro; lo que
// escribe está en app/panel/clientes/acciones.ts.

export interface CasaDelCierre {
  id: string;
  codigo: string;
  titulo: string;
  precio: number | string | null;
  moneda: string | null;
  operacion: string;
  estado: string;
}

type ClienteQueCierra = Pick<
  FilaCliente,
  "etapa" | "etapa_at" | "busca" | "cierre_precio" | "cierre_comision" | "cierre_moneda" | "cierre_at" | "cierre_propiedad_id"
>;

export type PlanCierre =
  | { ok: false; motivo: string; campo: "precio" | "comision" | "fecha" }
  | {
      ok: true;
      tipo: "nuevo" | "corregido" | "igual";
      cambios: Record<string, unknown>;
      historia: string;
      aviso: string;
      /** Montos raros que hay que confirmar, todos juntos: un solo sí los cubre. */
      duda: string | null;
    };

/** Contra qué se compara un monto de este cliente: lo que pide la casa y si es venta o alquiler (sin casa, lo que él busca). */
export const contextoDe = (casa: CasaDelCierre | null, busca: FilaCliente["busca"]) => ({
  operacion: casa?.operacion ?? busca?.operacion ?? null,
  lista: casa && { precio: casa.precio === null ? null : Number(casa.precio), moneda: casa.moneda },
});

/** La venta ya no es de esa casa, pero la casa sigue fuera de oferta: no se cambia sola, se dice. */
export const avisoCasaSigue = (casa: CasaDelCierre | null): string | null =>
  casa?.estado === "vendida" || casa?.estado === "alquilada" ? `«${casa.titulo}» sigue como ${casa.estado}: si vuelve a estar en oferta, cámbiala en Mis casas.` : null;

/** Esa casa ya está en el cierre de otro cliente: con este, la venta y la comisión se cuentan dos veces. Puede ser cierto (se volvió a alquilar): se pregunta. */
export function dudaDeOtroCierre(
  casa: Pick<CasaDelCierre, "titulo" | "operacion">,
  otro: { nombre: string; precio: number | string | null; moneda: string | null; cuando: string },
  e: { hoy: string; zona: string },
): string {
  const monto = otro.precio === null ? "" : ` por ${montoClaro(Number(otro.precio), monedaDe(otro.moneda))}${casa.operacion === "alquiler" ? " al mes" : ""}`;
  const dia = nombreDelDia(fechaIso(fechaLocal(new Date(otro.cuando), e.zona)), e.hoy);
  return `«${casa.titulo}» ya está en el cierre de ${otro.nombre}, el ${dia}${monto}. Si guardas este también, se cuentan los dos.`;
}

/**
 * El día en que cerró, a mediodía en la zona del corredor (así ningún reporte lo corre de mes). Hoy, la hora de ahora; y el mismo
 * día que ya tenía, su hora: guardar sin cambiarlo no es corregirlo. Vacío → null.
 */
export function leerFechaCierre(escrita: string, e: { ahora: Date; zona: string; actual: string | null }): { ok: true; valor: string | null } | { ok: false; motivo: string } {
  if (!escrita) return { ok: true, valor: null };
  const dia = fechaDeIso(escrita);
  if (!dia) return { ok: false, motivo: "Elige el día en que cerró." };
  if (e.actual && fechaIso(fechaLocal(new Date(e.actual), e.zona)) === escrita) return { ok: true, valor: e.actual };
  const hoy = fechaLocal(e.ahora, e.zona);
  if (escrita > fechaIso(hoy)) return { ok: false, motivo: "Ese día todavía no llega. Elige el día en que cerró: hoy o antes." };
  if (escrita < fechaIso({ ...hoy, anio: hoy.anio - 1 })) return { ok: false, motivo: "Eso fue hace más de un año. Revisa el año." };
  return { ok: true, valor: (escrita === fechaIso(hoy) ? e.ahora : aUtc(dia, 12 * 60, e.zona)).toISOString() };
}

export function planearCierre(e: {
  escrito: { precio: string; moneda: Moneda; comision: string; fecha: string };
  cliente: ClienteQueCierra;
  casa: CasaDelCierre | null;
  /** Venta o alquiler de la casa que tenía el cierre, si se corrige uno. */
  operacionAntes: string | null;
  comisionPct: number | null | undefined;
  ahora: Date;
  zona: string;
}): PlanCierre {
  const { cliente: c, casa } = e;
  const { moneda } = e.escrito;
  const contexto = contextoDe(casa, c.busca);
  const { operacion } = contexto;
  const leido = validarCierre(e.escrito.precio, e.escrito.comision, moneda, contexto);
  if (!leido.ok) {
    // Si con la comisión vacía ya estaba mal, lo malo es el precio.
    return { ok: false, motivo: leido.motivo, campo: validarCierre(e.escrito.precio, "", moneda, contexto).ok ? "comision" : "precio" };
  }
  const { precio } = leido;
  const yaCerro = c.etapa === "cerrado";
  const antes =
    yaCerro && c.cierre_precio !== null
      ? { precio: Number(c.cierre_precio), moneda: c.cierre_moneda, comision: c.cierre_comision === null ? null : Number(c.cierre_comision), operacion: e.operacionAntes }
      : null;
  const fecha = leerFechaCierre(e.escrito.fecha, { ahora: e.ahora, zona: e.zona, actual: yaCerro ? c.cierre_at : null });
  if (!fecha.ok) return { ok: false, motivo: fecha.motivo, campo: "fecha" };

  // La escrita; al corregir sin tocar el precio, la que ya tenía; si no, la de siempre.
  const comision = leido.comision ?? (antes && comisionAlCorregir(antes, { precio, moneda, operacion })) ?? comisionEstimada(precio, e.comisionPct, operacion);
  // Corregir no vuelve a fechar. Tampoco ponerle el precio días después a quien ya estaba en Cerró: cerró cuando cerró.
  const cierreAt = fecha.valor ?? (yaCerro ? c.cierre_at : null) ?? e.ahora.toISOString();
  const cambioDeDia = cierreAt !== c.cierre_at;
  const mismaCasa = (casa?.id ?? null) === c.cierre_propiedad_id;
  const mismoPrecio = !!antes && antes.precio === precio && monedaDe(antes.moneda) === moneda && mismaCasa;
  const igual = mismoPrecio && antes.comision === comision && !cambioDeDia;

  const alMes = operacion === "alquiler" ? " al mes" : "";
  const dudas = [
    mismoPrecio ? null : montoRaro(precio, moneda, contexto),
    mismoPrecio && antes.comision === comision ? null : comisionRara(comision, precio, moneda, operacion, e.comisionPct),
  ].filter(Boolean);
  const pct = leido.porcentaje === null ? "" : ` (${porcentaje(leido.porcentaje)})`;
  const hoy = fechaIso(fechaLocal(e.ahora, e.zona));
  const dia = fechaIso(fechaLocal(new Date(cierreAt), e.zona));
  return {
    ok: true,
    tipo: igual ? "igual" : antes ? "corregido" : "nuevo",
    cambios: {
      etapa: "cerrado",
      etapa_at: yaCerro && !cambioDeDia ? c.etapa_at : cierreAt,
      motivo_perdida: null,
      cierre_propiedad_id: casa?.id ?? null,
      cierre_precio: precio,
      cierre_comision: comision,
      cierre_moneda: moneda,
      cierre_at: cierreAt,
      // Anotarle el precio después también termina lo que quedaba por hacer; corregir una cifra, no.
      ...(antes ? {} : SIN_RECORDATORIO),
    },
    historia: `${antes ? "Cierre corregido: " : ""}${operacion === "alquiler" ? "Alquiló" : "Cerró"}${casa ? ` ${casa.titulo}` : ""} en ${montoClaro(precio, moneda)}${alMes} · comisión ${montoClaro(comision, moneda)}${pct}${cambioDeDia && dia !== hoy ? ` · el ${nombreDelDia(dia, hoy)}` : ""}`,
    aviso: igual
      ? "Listo, el cierre ya estaba así."
      : `${antes ? "Listo, corregido: quedó" : "Felicidades: quedó"} en ${montoClaro(precio, moneda)}${alMes} y tu comisión es de ${montoClaro(comision, moneda)}.`,
    duda: dudas.length ? dudas.join(" ") : null,
  };
}
