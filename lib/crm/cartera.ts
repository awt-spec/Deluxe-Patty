import { diasEntreFechas, fechaIso, fechaLocal } from "../agenda/tiempo";
import { comisionEstimada, monedaDe, sumar, type Moneda, type Montos } from "./dinero";
import { ETAPAS, type Busca, type Etapa } from "./perfil";

// La cartera: cada cliente con lo que se necesita saber de él (en qué va, cuánto vale el negocio, hace cuánto no pasa nada, qué
// toca hacer). Es la cuenta única de Inicio, Clientes, Resultados y la ficha de cada casa: el mismo cliente nunca sale con un
// número en una pantalla y otro en otra. Puro; se lee en lib/panel/cartera.ts.

export interface FilaCliente {
  id: string;
  nombre: string | null;
  telefono: string;
  etapa: Etapa;
  etapa_at: string;
  created_at: string;
  busca: Busca | null;
  origen: string | null;
  seguimiento_fecha: string | null;
  seguimiento_nota: string | null;
  motivo_perdida: string | null;
  ultima_actividad_at: string | null;
  oferta_monto: number | string | null;
  oferta_moneda: string | null;
  propiedad_interes_id: string | null;
  cierre_propiedad_id?: string | null;
  cierre_precio: number | string | null;
  cierre_comision: number | string | null;
  cierre_moneda: string | null;
  cierre_at: string | null;
}

export interface FilaCasa {
  id: string;
  titulo: string;
  codigo: string;
  zona: string | null;
  precio: number | string | null;
  moneda: string | null;
  operacion: string;
  estado: string;
}

export interface FilaVisita {
  id?: string;
  contacto_id: string;
  propiedad_id: string | null;
  inicio: string;
  fin?: string;
  estado: string;
}

/** El último mensaje de verdad (sin borradores) del chat de un cliente. */
export interface FilaUltimo {
  contacto_id: string;
  conversacion_id: string;
  ultimo: { created_at: string; direccion: "entrante" | "saliente" } | null;
  /** Lo que ese chat espera del corredor (lib/panel/bandeja-reglas.ts); null si nada. */
  espera?: "hablar" | "respuesta" | "sin_contestar" | null;
  /** Cuándo escribió el cliente por última vez. */
  escribio?: string | null;
}

export type Atraso = "atrasado" | "hoy" | "futuro";

/**
 * Lo próximo que toca con un cliente, de lo más urgente a lo menos: contestarle, anotar cómo salió la visita, el recordatorio que
 * venció, la visita que viene, el recordatorio de más adelante. "enfriado" y "ninguno" son los que se olvidan: hay que ponerles uno.
 */
export type Paso =
  | { tipo: "contestar"; que: "hablar" | "respuesta" | "sin_contestar"; desde: string }
  | { tipo: "resultado"; visita: string | null; inicio: string }
  | { tipo: "recordatorio"; cuando: Atraso; dias: number; fecha: string; nota: string | null }
  | { tipo: "visita"; visita: string | null; inicio: string; confirmada: boolean }
  | { tipo: "enfriado"; dias: number }
  | { tipo: "ninguno" };

export interface Interes {
  /** De 0 a 100: sirve para ordenar dentro de un grupo, nunca para esconder a nadie. */
  puntos: number;
  nivel: "caliente" | "tibio" | "frio";
  /** Por qué, en palabras: "Ofertó", "2 visitas", "Escribió hoy". */
  razones: string[];
}

export interface Cliente extends Omit<FilaCliente, "busca"> {
  busca: Busca;
  activo: boolean;
  /** Compra o alquiler: lo que dijo que busca o, si no, lo que se ofrece de la casa que le interesa. */
  operacion: "venta" | "alquiler" | null;
  /** La casa que le interesa: la anotada o, si no hay, la última que fue (o va) a ver. */
  casa: Pick<FilaCasa, "id" | "titulo" | "codigo" | "estado"> | null;
  /** Otros clientes activos que quieren esa misma casa. */
  compiten: { id: string; nombre: string | null }[];
  /** Lo que vale el negocio: su oferta o el precio de esa casa. 0 si no se sabe. */
  valor: { monto: number; moneda: Moneda };
  comision: { monto: number; moneda: Moneda };
  /** Días sin que pase nada: ni mensajes, ni notas, ni cambio de etapa. */
  quieto: number;
  /** Lleva demasiado quieto para su etapa y no hay un recordatorio puesto para después. */
  estancado: boolean;
  /** Días desde que se le escribió y no contesta; null si lo último lo dijo él o no hay chat. */
  silencio: number | null;
  recordatorio: { cuando: Atraso; dias: number; nota: string | null } | null;
  /** Pide algo del corredor: recordatorio vencido o de hoy, o estancado. */
  atencion: boolean;
  chat: string | null;
  /** Citas no canceladas. */
  visitas: number;
  /** Las que sí hizo. */
  visitasHechas: number;
  /** null en los que ya cerraron o se perdieron. */
  paso: Paso | null;
  interes: Interes | null;
  ultimoMovimiento: string;
}

/** Días quieto a partir de los cuales un cliente pide atención. Un alquiler se decide en días: se avisa antes. */
export const ESTANCADO: Record<"venta" | "alquiler", Partial<Record<Etapa, number>>> = {
  venta: { nuevo: 2, interesado: 7, visita: 5, negociando: 7 },
  alquiler: { nuevo: 1, interesado: 3, visita: 2, negociando: 3 },
};

export const esActivo = (etapa: string) => etapa !== "cerrado" && etapa !== "perdido";

const PUNTOS_ETAPA: Partial<Record<Etapa, number>> = { nuevo: 5, interesado: 15, visita: 25, negociando: 35 };

/** Qué tan en serio va, con sus razones. Cuenta de código: lo que ha hecho pesa más que lo que dice. */
export function interesDe(c: {
  etapa: Etapa;
  busca: Busca;
  ofrecio: boolean;
  casaDisponible: boolean;
  visitasHechas: number;
  /** Tiene otra agendada. */
  vaAVer: boolean;
  /** A la última que le tocaba no llegó. */
  falto: boolean;
  /** Días desde que escribió él; null si nunca. */
  escribioHace: number | null;
}): Interes {
  let puntos = PUNTOS_ETAPA[c.etapa] ?? 0;
  const razones: string[] = [];
  if (c.ofrecio) {
    puntos += 10;
    razones.push("Ofertó");
  }
  if (c.visitasHechas > 0) razones.push(c.visitasHechas === 1 ? "Hizo 1 visita" : `Hizo ${c.visitasHechas} visitas`);
  if (c.vaAVer) razones.push("Tiene visita");
  puntos += Math.min(20, (c.visitasHechas >= 2 ? 15 : c.visitasHechas === 1 ? 10 : 0) + (c.vaAVer ? 5 : 0));
  if (c.falto && !c.vaAVer) {
    puntos -= 10;
    razones.push("No llegó a la última visita");
  }
  // Sin esto, «Frío: escribió hoy» no dice por qué.
  if (!c.visitasHechas && !c.vaAVer && !c.falto && !c.ofrecio) razones.push("Todavía no ha visto ninguna casa");
  if (c.escribioHace !== null) {
    puntos += c.escribioHace <= 2 ? 20 : c.escribioHace <= 7 ? 14 : c.escribioHace <= 14 ? 7 : 0;
    razones.push(c.escribioHace === 0 ? "Escribió hoy" : c.escribioHace === 1 ? "Escribió ayer" : `Escribió hace ${c.escribioHace} días`);
  }
  puntos += (c.busca.operacion ? 2 : 0) + (c.busca.zonas?.length ? 3 : 0) + (c.busca.presupuesto_max ? 5 : 0) + (c.casaDisponible ? 5 : 0);
  if (!c.busca.presupuesto_max && !c.ofrecio) razones.push("No sabemos cuánto puede pagar");
  puntos = Math.max(0, Math.min(100, puntos));
  return { puntos, nivel: puntos >= 75 ? "caliente" : puntos >= 45 ? "tibio" : "frio", razones };
}

export function armarCartera(d: {
  clientes: FilaCliente[];
  casas: FilaCasa[];
  /** De la más reciente a la más vieja. */
  visitas: FilaVisita[];
  chats: FilaUltimo[];
  comisionPct: number | null | undefined;
  /** La del corredor: "ayer" es el día de ayer en su calendario, no hace más de 24 horas. */
  zona: string;
  ahora: Date;
}): Cliente[] {
  const casas = new Map(d.casas.map((c) => [c.id, c]));
  const ahora = d.ahora.getTime();
  const hoy = fechaIso(fechaLocal(d.ahora, d.zona));
  const diasDesde = (instante: string | number) => Math.max(0, diasEntreFechas(fechaIso(fechaLocal(new Date(instante), d.zona)), hoy));
  const casaVista = new Map<string, string>();
  const deCliente = new Map<string, { total: number; hechas: number; proxima: FilaVisita | null; sinResultado: FilaVisita | null; ultima: string | null }>();
  for (const v of d.visitas) {
    const suyas = deCliente.get(v.contacto_id) ?? { total: 0, hechas: 0, proxima: null, sinResultado: null, ultima: null };
    deCliente.set(v.contacto_id, suyas);
    if (v.estado === "cancelada") continue;
    // Si no llegó, tampoco la vio.
    if (v.propiedad_id && v.estado !== "no_asistio" && !casaVista.has(v.contacto_id)) casaVista.set(v.contacto_id, v.propiedad_id);
    suyas.total++;
    if (v.estado === "realizada") suyas.hechas++;
    const viva = v.estado === "agendada" || v.estado === "confirmada";
    // Vienen de la más nueva a la más vieja: la última que se ve por delante es la más próxima.
    if (viva && Date.parse(v.inicio) > ahora) suyas.proxima = v;
    else if (viva && Date.parse(v.fin ?? v.inicio) <= ahora) suyas.sinResultado ??= v;
    if (Date.parse(v.inicio) <= ahora) suyas.ultima ??= v.estado;
  }
  // Quién más quiere cada casa.
  const quieren = new Map<string, { id: string; nombre: string | null }[]>();
  for (const c of d.clientes) {
    if (!c.propiedad_interes_id || !esActivo(c.etapa)) continue;
    quieren.set(c.propiedad_interes_id, [...(quieren.get(c.propiedad_interes_id) ?? []), { id: c.id, nombre: c.nombre }]);
  }
  const chats = new Map<string, FilaUltimo>();
  for (const c of d.chats) {
    const antes = chats.get(c.contacto_id);
    if (!antes || (c.ultimo?.created_at ?? "") > (antes.ultimo?.created_at ?? "")) chats.set(c.contacto_id, c);
  }

  return d.clientes.map((c) => {
    const busca = c.busca ?? {};
    const casa = casas.get(c.propiedad_interes_id ?? "") ?? casas.get(casaVista.get(c.id) ?? "") ?? null;
    // Solo cuenta para la operación y el valor la casa anotada: haber visitado una no dice que sea la del negocio.
    const interes = casas.get(c.propiedad_interes_id ?? "") ?? null;
    const operacion = (busca.operacion ?? interes?.operacion ?? null) as Cliente["operacion"];
    const oferta = Number(c.oferta_monto ?? 0);
    const valor = oferta > 0 ? { monto: oferta, moneda: monedaDe(c.oferta_moneda) } : { monto: Number(interes?.precio ?? 0), moneda: monedaDe(interes?.moneda) };
    const chat = chats.get(c.id) ?? null;
    const ultimo = Math.max(Date.parse(c.etapa_at), Date.parse(c.ultima_actividad_at ?? "") || 0, Date.parse(chat?.ultimo?.created_at ?? "") || 0);
    const quieto = diasDesde(ultimo);
    const activo = esActivo(c.etapa);
    const dias = c.seguimiento_fecha ? diasEntreFechas(c.seguimiento_fecha, hoy) : null;
    const recordatorio = dias === null ? null : { cuando: (dias > 0 ? "atrasado" : dias === 0 ? "hoy" : "futuro") as Atraso, dias: Math.abs(dias), nota: c.seguimiento_nota };
    const suyas = deCliente.get(c.id);
    const proxima = suyas?.proxima ?? null;
    const estancado = activo && quieto >= (ESTANCADO[operacion ?? "venta"][c.etapa] ?? 99) && recordatorio?.cuando !== "futuro" && !proxima;
    const paso = ((): Paso | null => {
      // También a quien ya cerró o se perdió: Inicio, Chats y la campana lo cuentan entre los que esperan.
      if (chat?.espera) return { tipo: "contestar", que: chat.espera, desde: chat.escribio ?? chat.ultimo?.created_at ?? c.created_at };
      if (!activo) return null;
      if (suyas?.sinResultado) return { tipo: "resultado", visita: suyas.sinResultado.id ?? null, inicio: suyas.sinResultado.inicio };
      const deRecordatorio = recordatorio && { tipo: "recordatorio" as const, ...recordatorio, fecha: c.seguimiento_fecha! };
      if (deRecordatorio && deRecordatorio.cuando !== "futuro") return deRecordatorio;
      if (proxima) return { tipo: "visita", visita: proxima.id ?? null, inicio: proxima.inicio, confirmada: proxima.estado === "confirmada" };
      if (deRecordatorio) return deRecordatorio;
      return estancado ? { tipo: "enfriado", dias: quieto } : { tipo: "ninguno" };
    })();
    const escribio = chat?.escribio ?? (chat?.ultimo?.direccion === "entrante" ? chat.ultimo.created_at : null);
    return {
      ...c,
      busca,
      activo,
      operacion,
      casa: casa && { id: casa.id, titulo: casa.titulo, codigo: casa.codigo, estado: casa.estado },
      compiten: (quieren.get(c.propiedad_interes_id ?? "") ?? []).filter((x) => x.id !== c.id),
      valor,
      comision: { monto: comisionEstimada(valor.monto, d.comisionPct, operacion), moneda: valor.moneda },
      quieto,
      estancado,
      silencio: chat?.ultimo?.direccion === "saliente" ? diasDesde(chat.ultimo.created_at) : null,
      recordatorio,
      atencion: estancado || (recordatorio !== null && recordatorio.cuando !== "futuro"),
      chat: chat?.conversacion_id ?? null,
      visitas: suyas?.total ?? 0,
      visitasHechas: suyas?.hechas ?? 0,
      paso,
      interes: activo
        ? interesDe({
            etapa: c.etapa,
            busca,
            ofrecio: oferta > 0,
            casaDisponible: interes?.estado === "activa",
            visitasHechas: suyas?.hechas ?? 0,
            vaAVer: !!proxima,
            falto: suyas?.ultima === "no_asistio",
            escribioHace: escribio ? diasDesde(escribio) : null,
          })
        : null,
      ultimoMovimiento: new Date(ultimo).toISOString(),
    };
  });
}

/** El negocio de una casa se cuenta una sola vez aunque la quieran varios: el de quien va más adelante; luego, el que más ofreció. */
export function unoPorCasa(clientes: Cliente[]): Cliente[] {
  const mejor = new Map<string, Cliente>();
  for (const c of clientes) {
    const clave = c.propiedad_interes_id ?? c.id;
    const otro = mejor.get(clave);
    if (!otro || va(c, otro) > 0) mejor.set(clave, c);
  }
  return [...mejor.values()];
}
// Una oferta es dinero de verdad: gana al precio de lista de quien todavía no ofrece, aunque sea menor.
const va = (a: Cliente, b: Cliente) =>
  ETAPAS.indexOf(a.etapa) - ETAPAS.indexOf(b.etapa) || Number(a.oferta_monto ?? 0) - Number(b.oferta_monto ?? 0) || a.valor.monto - b.valor.monto;

/** La casa que quería ya se vendió o se alquiló: sin otra casa anotada, ese negocio no puede dejar nada. */
export const casaYaCerrada = (c: Pick<Cliente, "propiedad_interes_id" | "casa">) =>
  !!c.propiedad_interes_id && c.casa?.id === c.propiedad_interes_id && (c.casa.estado === "vendida" || c.casa.estado === "alquilada");

/** Los negocios que todavía pueden dar dinero: sin las casas que ya se vendieron o se alquilaron, y cada casa una vez. */
export const enJuego = (clientes: Cliente[]) => unoPorCasa(clientes.filter((c) => !casaYaCerrada(c)));

/** Las ventas y las rentas no se suman: una es el precio de la casa y la otra, lo de un mes. */
export interface Valores {
  ventas: Montos;
  rentas: Montos;
}
export const valoresDe = (clientes: Cliente[]): Valores => ({
  ventas: sumar(clientes.filter((c) => c.operacion !== "alquiler").map((c) => c.valor)),
  rentas: sumar(clientes.filter((c) => c.operacion === "alquiler").map((c) => c.valor)),
});

export interface TotalesCartera {
  activos: number;
  atencion: number;
  /** Activos sin nada por delante: se están olvidando. */
  sinPaso: number;
  /** Por etapa: cuántos y cuánto valen los que siguen `enJuego`. En Cerró no va dinero: eso es lo ganado (`ganado`). */
  etapas: Record<Etapa, { n: number } & Valores>;
  /** Comisión que dejarían los que están negociando y siguen `enJuego`. */
  comisionPosible: Montos;
}

export const estaSinPaso = (c: Cliente) => c.paso?.tipo === "ninguno" || c.paso?.tipo === "enfriado";

export function totalesCartera(clientes: Cliente[]): TotalesCartera {
  return {
    activos: clientes.filter((c) => c.activo).length,
    atencion: clientes.filter((c) => c.atencion).length,
    sinPaso: clientes.filter(estaSinPaso).length,
    etapas: Object.fromEntries(
      ETAPAS.map((e) => {
        const lista = clientes.filter((c) => c.etapa === e);
        return [e, { n: lista.length, ...valoresDe(e === "cerrado" || e === "perdido" ? [] : enJuego(lista)) }];
      }),
    ) as TotalesCartera["etapas"],
    comisionPosible: sumar(enJuego(clientes.filter((c) => c.etapa === "negociando")).map((c) => c.comision)),
  };
}

/** Cuándo cerró: la fecha del cierre o, en los viejos que no la tienen, cuando pasó a esa etapa. */
export const fechaCierre = (c: Pick<FilaCliente, "etapa" | "cierre_at" | "etapa_at">) => (c.etapa === "cerrado" ? (c.cierre_at ?? c.etapa_at) : null);

/** Lo ganado (comisiones) por moneda. */
export const ganado = (clientes: Pick<FilaCliente, "cierre_comision" | "cierre_moneda">[]): Montos =>
  sumar(clientes.map((c) => ({ monto: Number(c.cierre_comision ?? 0), moneda: monedaDe(c.cierre_moneda) })));

/** "Atrasado 3 días", "Hoy", "En 2 días". */
export function textoRecordatorio(r: NonNullable<Cliente["recordatorio"]>): string {
  if (r.cuando === "hoy") return "Hoy";
  if (r.cuando === "atrasado") return r.dias === 1 ? "Era para ayer" : `Atrasado ${r.dias} días`;
  return r.dias === 1 ? "Mañana" : `En ${r.dias} días`;
}
