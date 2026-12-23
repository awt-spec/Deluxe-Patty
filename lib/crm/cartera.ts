import { diasEntreFechas } from "../agenda/tiempo";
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
  contacto_id: string;
  propiedad_id: string | null;
  inicio: string;
  estado: string;
}

/** El último mensaje de verdad (sin borradores) del chat de un cliente. */
export interface FilaUltimo {
  contacto_id: string;
  conversacion_id: string;
  ultimo: { created_at: string; direccion: "entrante" | "saliente" } | null;
}

export type Atraso = "atrasado" | "hoy" | "futuro";

export interface Cliente extends Omit<FilaCliente, "busca"> {
  busca: Busca;
  activo: boolean;
  /** Compra o alquiler: lo que dijo que busca o, si no, lo que se ofrece de la casa que le interesa. */
  operacion: "venta" | "alquiler" | null;
  /** La casa que le interesa: la anotada o, si no hay, la última que fue (o va) a ver. */
  casa: Pick<FilaCasa, "id" | "titulo" | "codigo"> | null;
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
  visitas: number;
  ultimoMovimiento: string;
}

const DIA = 24 * 60 * 60_000;
/** Días quieto a partir de los cuales un cliente pide atención. Un alquiler se decide en días: se avisa antes. */
export const ESTANCADO: Record<"venta" | "alquiler", Partial<Record<Etapa, number>>> = {
  venta: { nuevo: 2, interesado: 7, visita: 5, negociando: 7 },
  alquiler: { nuevo: 1, interesado: 3, visita: 2, negociando: 3 },
};

export const esActivo = (etapa: string) => etapa !== "cerrado" && etapa !== "perdido";

export function armarCartera(d: {
  clientes: FilaCliente[];
  casas: FilaCasa[];
  /** De la más reciente a la más vieja. */
  visitas: FilaVisita[];
  chats: FilaUltimo[];
  comisionPct: number | null | undefined;
  /** Hoy en la zona del corredor, AAAA-MM-DD. */
  hoy: string;
  ahora: Date;
}): Cliente[] {
  const casas = new Map(d.casas.map((c) => [c.id, c]));
  const casaVista = new Map<string, string>();
  const cuantasVisitas = new Map<string, number>();
  for (const v of d.visitas) {
    if (v.propiedad_id && !casaVista.has(v.contacto_id)) casaVista.set(v.contacto_id, v.propiedad_id);
    if (v.estado !== "cancelada") cuantasVisitas.set(v.contacto_id, (cuantasVisitas.get(v.contacto_id) ?? 0) + 1);
  }
  const chats = new Map<string, FilaUltimo>();
  for (const c of d.chats) {
    const antes = chats.get(c.contacto_id);
    if (!antes || (c.ultimo?.created_at ?? "") > (antes.ultimo?.created_at ?? "")) chats.set(c.contacto_id, c);
  }
  const ahora = d.ahora.getTime();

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
    const quieto = Math.max(0, Math.floor((ahora - ultimo) / DIA));
    const activo = esActivo(c.etapa);
    const dias = c.seguimiento_fecha ? diasEntreFechas(c.seguimiento_fecha, d.hoy) : null;
    const recordatorio = dias === null ? null : { cuando: (dias > 0 ? "atrasado" : dias === 0 ? "hoy" : "futuro") as Atraso, dias: Math.abs(dias), nota: c.seguimiento_nota };
    const estancado = activo && quieto >= (ESTANCADO[operacion ?? "venta"][c.etapa] ?? 99) && recordatorio?.cuando !== "futuro";
    return {
      ...c,
      busca,
      activo,
      operacion,
      casa: casa && { id: casa.id, titulo: casa.titulo, codigo: casa.codigo },
      valor,
      comision: { monto: comisionEstimada(valor.monto, d.comisionPct, operacion), moneda: valor.moneda },
      quieto,
      estancado,
      silencio: chat?.ultimo?.direccion === "saliente" ? Math.max(0, Math.floor((ahora - Date.parse(chat.ultimo.created_at)) / DIA)) : null,
      recordatorio,
      atencion: estancado || (recordatorio !== null && recordatorio.cuando !== "futuro"),
      chat: chat?.conversacion_id ?? null,
      visitas: cuantasVisitas.get(c.id) ?? 0,
      ultimoMovimiento: new Date(ultimo).toISOString(),
    };
  });
}

export interface TotalesCartera {
  activos: number;
  atencion: number;
  /** Por etapa: cuántos y cuánto suman (en Cerró, el precio final). Dólares y colones por separado. */
  etapas: Record<Etapa, { n: number; valor: Montos }>;
  /** Comisión que dejarían los que están negociando. */
  comisionPosible: Montos;
}

export function totalesCartera(clientes: Cliente[]): TotalesCartera {
  const valorDe = (c: Cliente) => (c.etapa === "cerrado" ? { monto: Number(c.cierre_precio ?? 0), moneda: monedaDe(c.cierre_moneda) } : c.valor);
  return {
    activos: clientes.filter((c) => c.activo).length,
    atencion: clientes.filter((c) => c.atencion).length,
    etapas: Object.fromEntries(
      ETAPAS.map((e) => {
        const lista = clientes.filter((c) => c.etapa === e);
        return [e, { n: lista.length, valor: sumar(lista.map(valorDe)) }];
      }),
    ) as TotalesCartera["etapas"],
    comisionPosible: sumar(clientes.filter((c) => c.etapa === "negociando").map((c) => c.comision)),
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
