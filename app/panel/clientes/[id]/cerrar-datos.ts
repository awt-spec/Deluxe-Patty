import { etiquetaHorario } from "@/lib/agenda/formato";
import { fechaIso, fechaLocal } from "@/lib/agenda/tiempo";
import { fechaCierre, type Cliente, type FilaCasa, type FilaVisita } from "@/lib/crm/cartera";
import { contextoDe } from "@/lib/crm/cerrar";
import { comisionAlCorregir, montoAlto, PARTE_MINIMA_LISTA, validarCierre } from "@/lib/crm/cierre";
import { liquidacionCierre, montoClaro, porcentaje, redondear, type FilaContable } from "@/lib/crm/contable";
import { cifraAmbigua, leerCifra, monedaDe, type Moneda } from "@/lib/crm/dinero";
import { telefonoBonito } from "@/lib/crm/perfil";
import { nombreDelDia } from "@/lib/crm/seguimiento";
import { precio as textoPrecio } from "@/lib/formato";
import { miles } from "@/lib/panel/formato-panel";
import { contraLista } from "@/lib/panel/inicio-reglas";
import type { OpcionElegir } from "../../ui/elegir";
import { corto } from "./reglas/palabras";

// Lo que necesita la ventana de cerrar una venta (cerrar.tsx), armado de la cartera (lib/panel/cartera.ts), y la cuenta que enseña
// mientras se escribe, con las mismas reglas que el servidor. Puro: sirve en el servidor y en el navegador.

export interface CasaParaCerrar {
  id: string;
  titulo: string;
  codigo: string;
  zona: string | null;
  precio: number | null;
  moneda: Moneda;
  operacion: string;
  estado: string;
  /** Lo que hay que saber antes de elegirla: "Reservada", "Ya está vendida". null si está en oferta. */
  aviso: string | null;
  /** La que le interesa o visitó: van primero. */
  suya: boolean;
  foto?: string | null;
}

export interface DatosCierre {
  cliente: string;
  nombre: string;
  /** Compra o alquila, cuando no se elige ninguna casa. */
  operacion: "venta" | "alquiler" | null;
  comisionPct: number;
  /** AAAA-MM-DD en la zona del corredor. */
  hoy: string;
  /** Con cuál se abre la ventana. */
  casa: string | null;
  oferta: { monto: number; moneda: Moneda } | null;
  /** Ya estaba en Cerró. Sin precio, todavía falta anotarlo; con precio, se está corrigiendo. */
  cierre: { casa: string | null; precio: number | null; comision: number | null; moneda: Moneda; dia: string } | null;
  /** "el viernes 26 de diciembre: Llamarla por la oferta". */
  recordatorio: string | null;
  /** Las que todavía no empiezan, de la más próxima a la última. */
  visitas: { casa: string | null; cuando: string }[];
  casas: CasaParaCerrar[];
  /** Por casa, los otros clientes activos que la quieren. */
  quieren: Record<string, string[]>;
}

const comoSeLlama = (c: { nombre: string | null; telefono: string }) => corto(c.nombre?.trim() ?? "", 40) || telefonoBonito(c.telefono);
const enOferta = (estado: string) => estado === "activa" || estado === "reservada";
const AVISO_CASA: Record<string, string> = { reservada: "Reservada", vendida: "Ya está vendida", alquilada: "Ya está alquilada", inactiva: "Pausada" };

export function datosDelCierre(e: {
  cliente: Cliente;
  clientes: Cliente[];
  casas: Iterable<FilaCasa & { foto?: string | null }>;
  /** De la más nueva a la más vieja (las de `carteraDe`). */
  visitas: FilaVisita[];
  comisionPct: number | null | undefined;
  zona: string;
  ahora: Date;
}): DatosCierre {
  const { cliente: c, zona } = e;
  const hoy = fechaIso(fechaLocal(e.ahora, zona));
  const suyas = e.visitas.filter((v) => v.contacto_id === c.id);
  const cerro = fechaCierre(c);
  const deEl = new Set([c.cierre_propiedad_id, c.propiedad_interes_id, ...suyas.filter((v) => v.estado !== "cancelada").map((v) => v.propiedad_id)].filter(Boolean));
  const casa = cerro && c.cierre_precio !== null ? (c.cierre_propiedad_id ?? null) : (c.cierre_propiedad_id ?? c.casa?.id ?? null);

  const casas = [...e.casas].map(
    (x): CasaParaCerrar => ({
      id: x.id,
      titulo: x.titulo,
      codigo: x.codigo,
      zona: x.zona,
      precio: x.precio === null ? null : Number(x.precio),
      moneda: monedaDe(x.moneda),
      operacion: x.operacion,
      estado: x.estado,
      aviso: AVISO_CASA[x.estado] ?? null,
      suya: deEl.has(x.id),
      ...(x.foto === undefined ? {} : { foto: x.foto }),
    }),
  );
  // Las suyas, las que están en oferta (primero las de lo que él quiere: comprar o alquilar) y al final las que ya no: a veces se marcó
  // vendida la casa antes que al cliente.
  const lugar = (x: CasaParaCerrar) => (x.id === casa ? 0 : x.suya ? 1 : !enOferta(x.estado) ? 4 : c.operacion && x.operacion !== c.operacion ? 3 : 2);
  casas.sort((a, b) => lugar(a) - lugar(b) || a.titulo.localeCompare(b.titulo, "es"));

  const quieren: Record<string, string[]> = {};
  for (const otro of e.clientes) {
    if (otro.id === c.id || !otro.activo || !otro.propiedad_interes_id) continue;
    (quieren[otro.propiedad_interes_id] ??= []).push(comoSeLlama(otro));
  }

  return {
    cliente: c.id,
    nombre: comoSeLlama(c),
    operacion: c.operacion,
    comisionPct: e.comisionPct ?? 5,
    hoy,
    casa,
    oferta: Number(c.oferta_monto ?? 0) > 0 ? { monto: Number(c.oferta_monto), moneda: monedaDe(c.oferta_moneda) } : null,
    cierre: cerro
      ? {
          casa: c.cierre_propiedad_id ?? null,
          precio: c.cierre_precio === null ? null : Number(c.cierre_precio),
          comision: c.cierre_comision === null ? null : Number(c.cierre_comision),
          moneda: monedaDe(c.cierre_moneda),
          dia: fechaIso(fechaLocal(new Date(cerro), zona)),
        }
      : null,
    recordatorio: c.seguimiento_fecha
      ? `${c.seguimiento_fecha === hoy ? "hoy" : `el ${nombreDelDia(c.seguimiento_fecha, hoy)}`}${c.seguimiento_nota ? `: ${c.seguimiento_nota}` : ""}`
      : null,
    visitas: suyas
      .filter((v) => (v.estado === "agendada" || v.estado === "confirmada") && Date.parse(v.inicio) > e.ahora.getTime())
      .map((v) => ({ casa: v.propiedad_id, cuando: etiquetaHorario(new Date(v.inicio), zona) }))
      .reverse(),
    casas,
    quieren,
  };
}

/** Una casa en el campo de elegirla. */
export const opcionDe = (c: CasaParaCerrar): OpcionElegir => ({
  valor: c.id,
  nombre: c.titulo,
  detalle: [c.aviso, c.precio && textoPrecio(c.precio, c.moneda), c.zona].filter(Boolean).join(" · "),
  buscar: c.codigo,
  grupo: c.suya ? "Le interesan o las visitó" : enOferta(c.estado) ? "Las demás" : "Ya no están en oferta",
  ...(c.foto === undefined ? {} : { foto: c.foto }),
});

/** Se corrige una venta ya anotada; si no, se está anotando. */
export const seCorrige = (d: DatosCierre) => d.cierre !== null && d.cierre.precio !== null;

/** 372000 → "372.000"; con centavos, "372.000,50": como se escribe en el campo. */
export const enElCampo = (n: number) => miles(n, Number.isInteger(n) ? 0 : 2);

/** El precio con el que se abre el campo al elegir una casa: el del cierre que se corrige, lo que ofreció por ella o el de lista. */
export function precioPropuesto(d: DatosCierre, casa: string | null): { precio: string; moneda: Moneda } {
  if (d.cierre && d.cierre.precio !== null && d.cierre.casa === casa) return { precio: enElCampo(d.cierre.precio), moneda: d.cierre.moneda };
  if (d.oferta && d.casa === casa) return { precio: enElCampo(d.oferta.monto), moneda: d.oferta.moneda };
  const c = d.casas.find((x) => x.id === casa);
  return c?.precio ? { precio: enElCampo(c.precio), moneda: c.moneda } : { precio: "", moneda: d.oferta?.moneda ?? d.cierre?.moneda ?? "USD" };
}

/** Venta o alquiler: lo dice la casa y, sin casa, lo que él busca. */
export const operacionDe = (d: DatosCierre, casa: string | null) => d.casas.find((x) => x.id === casa)?.operacion ?? d.operacion;

/**
 * Debajo de lo que ofreció: cuánto piden y cómo queda. A medio escribir no compara («100 % menos»), y con un cero de más lo pregunta
 * desde antes de guardar.
 */
export function pistaDeOferta(d: DatosCierre, casa: string | null, escrito: string, moneda: Moneda): string | undefined {
  const c = d.casas.find((x) => x.id === casa);
  if (!c?.precio) return undefined;
  const operacion = operacionDe(d, casa);
  const piden = `Piden ${textoPrecio(c.precio, c.moneda)}${operacion === "alquiler" ? " al mes" : ""}`;
  const monto = leerCifra(escrito);
  if (typeof monto !== "number" || cifraAmbigua(escrito)) return piden;
  if (montoAlto(monto, moneda, { operacion, lista: c })) return `${piden}. ¿No sobra un cero?`;
  return moneda === c.moneda && monto >= c.precio * PARTE_MINIMA_LISTA ? `${piden}: ofrece ${contraLista((monto - c.precio) / c.precio)}` : piden;
}

/** El cierre de ahora, para saber si la comisión vacía se queda igual o se vuelve a calcular. null si se está anotando. */
export const cierreActual = (d: DatosCierre) => (d.cierre && seCorrige(d) ? { ...d.cierre, operacion: operacionDe(d, d.cierre.casa) } : null);

/**
 * La comisión con la que se abre el campo al corregir: la que ya tenía, como se escribe. Vacío, un precio nuevo la calculaba otra vez con
 * la de siempre y quien había cobrado el 4 % aparecía con el 5 %. En un alquiler, el campo vacío ya quiere decir un mes de renta.
 */
export function comisionEnElCampo(d: DatosCierre): string {
  const c = cierreActual(d);
  if (!c || !c.precio || c.comision === null || (c.operacion === "alquiler" && c.comision === c.precio)) return "";
  // Un porcentaje solo si es redondo («4 %», «4,5 %») y da ese mismo monto: 14.500 no es «3,9 %».
  const pct = Math.round((c.comision / c.precio) * 1000) / 10;
  if (redondear((c.precio * pct) / 100) === redondear(c.comision)) return porcentaje(pct);
  return c.comision <= 100 ? montoClaro(c.comision, c.moneda) : enElCampo(c.comision);
}

/** La cuenta con lo que va escrito, o null mientras no se entienda. */
export function cuentaDelCierre(d: DatosCierre, e: { casa: string | null; precio: string; moneda: Moneda; comision: string }): FilaContable[] | null {
  const casa = d.casas.find((x) => x.id === e.casa) ?? null;
  const contexto = contextoDe(casa, d.operacion ? { operacion: d.operacion } : null);
  const leido = validarCierre(e.precio, e.comision, e.moneda, contexto);
  if (!leido.ok) return null;
  const actual = cierreActual(d);
  const comision = leido.comision ?? (actual && comisionAlCorregir(actual, { precio: leido.precio, moneda: e.moneda, operacion: contexto.operacion }));
  return liquidacionCierre({ precioFinal: leido.precio, moneda: e.moneda, comision, comisionPct: d.comisionPct, operacion: contexto.operacion, lista: contexto.lista }).filas;
}

/**
 * La cuenta para leer de un vistazo: sin las aclaraciones que ya se entienden («el anotado en la casa», «comisión + IVA»). El IVA dice
 * que es un estimado en su nombre.
 */
export const renglonesDeCuenta = (filas: FilaContable[]): FilaContable[] =>
  filas.map(({ detalle, ...f }) => {
    if (f.tipo === "suma" && f.concepto.startsWith("IVA")) return { ...f, concepto: `${f.concepto} (estimado)` };
    return detalle && (f.tipo === "suma" || f.tipo === "resta") ? { ...f, detalle: detalle.replace(/^estimada: /, "") } : f;
  });

/** Las que cancela `cerrarVenta`: las que vienen a esa casa o, sin casa, todas. */
export const visitasDelCierre = (d: DatosCierre, casa: string | null) => d.visitas.filter((v) => !casa || v.casa === casa);
