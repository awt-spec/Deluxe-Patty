import { diasEntreFechas, fechaIso, fechaLocal } from "../agenda/tiempo";
import { enTramo, nombreMes, rangoDe, type Periodo, type Rango, type Tramo } from "../panel/periodos";
import { casaYaCerrada, enJuego, fechaCierre, ganado, totalesCartera, type Cliente, type FilaCasa, type FilaVisita } from "./cartera";
import { listaComparable } from "./cierre";
import { redondear } from "./contable";
import { monedaDe, sumar, type Moneda, type Montos } from "./dinero";
import { delMes, ultimosMeses } from "./ganado";
import { DE_DONDE_VINO } from "./perfil";

// "Resultados": lo ganado, lo que puede entrar, hasta dónde llegan los clientes, de dónde vienen y por qué se pierden. Sale de la
// misma cartera y de las mismas funciones que Inicio y Clientes, para que ningún número cambie de una pantalla a otra. Dólares y
// colones nunca se suman. Puro: recibe filas, no consulta.

/** Los periodos de esta pantalla, en su orden. */
export const PERIODOS_RESULTADOS = ["mes", "mes_pasado", "trimestre", "anio", "anio_pasado", "todo"] as const satisfies readonly Periodo[];

export type Tipo = "todos" | "ventas" | "alquileres";
/** El de la dirección (`?tipo=`). */
export const leerTipo = (v: string | string[] | undefined): Tipo => (v === "ventas" || v === "alquileres" ? v : "todos");

type Operacion = "venta" | "alquiler";

export interface FilaCierre {
  cliente: Cliente;
  fecha: string;
  operacion: Operacion;
  casa: FilaCasa | null;
  moneda: Moneda;
  /** Precio final o renta de un mes; null si se pasó a Cerró sin anotarlo. */
  precio: number | null;
  /** Lo que pide la casa hoy (el del día del cierre no se guarda), solo si está en la misma moneda. */
  lista: number | null;
  /** Contra la lista, en %: −3,38. */
  diferencia: number | null;
  comision: number | null;
  /** La comisión sobre el precio, en %. En un alquiler, 100 es un mes de renta. */
  comisionPct: number | null;
  /** Días desde que llegó. null si se le agregó el mismo día o después de cerrar: entonces no se sabe cuánto tardó. */
  dias: number | null;
}

export interface Trato {
  cliente: Cliente;
  casa: FilaCasa | null;
  moneda: Moneda;
  /** Lo que ofreció; null si negocia sin oferta anotada: entonces cuenta lo que pide la casa. */
  oferta: number | null;
  lista: number | null;
  diferencia: number | null;
  /** Negocia una casa que ya está reservada: casi seguro. */
  reservada: boolean;
}

export const PASOS = ["llego", "vio", "negocio", "cerro"] as const;
export type PasoLogrado = (typeof PASOS)[number];
const NOMBRE_PASO: Record<PasoLogrado, string> = { llego: "Llegaron", vio: "Vieron una casa", negocio: "Negociaron", cerro: "Cerraron" };

/** Los de cada origen, juntos. `sitio` no lo guarda la base: sirve si quien llama separa a los que llegaron por el sitio web. */
export const NOMBRE_ORIGEN: Record<string, string> = {
  ...DE_DONDE_VINO,
  sitio: "Tu sitio web",
  // De un anuncio también se escribe por WhatsApp.
  whatsapp: "WhatsApp directo",
  referido: "Recomendados",
};

/** Con menos anotados, el motivo más repetido es casualidad. */
const MINIMO_MOTIVOS = 5;
/** Con menos casos no se dice una mediana: se dicen los días de cada uno. */
const MINIMO_MEDIANA = 3;

export interface Resultados {
  rango: Rango;
  /**
   * Comisiones anotadas de lo que cerró, no cobradas: eso la base no lo sabe. `antes`: los mismos días del periodo anterior
   * (`rango.contra`). `completo`: el mes o el año anterior enteros, para ver cuánto falta.
   */
  ganado: { montos: Montos; antes: Montos | null; completo: { nombre: string; montos: Montos } | null };
  /** Del más reciente al más viejo. `vendido`: precio final de las ventas; las rentas no se suman ahí. */
  cierres: { filas: FilaCierre[]; antes: number | null; ventas: number; alquileres: number; vendido: Montos };
  /** De los que terminaron en el periodo (cerraron o se perdieron), cuántos cerraron. */
  terminaron: { cerraron: number; de: number; antes: { cerraron: number; de: number } | null };
  /** Hoy, sin importar el periodo. */
  puedeEntrar: {
    /** Uno por casa, del más seguro al menos. Sin los de `casaCerrada`. */
    tratos: Trato[];
    /** Siguen en Negociando con una casa que ya se vendió o se alquiló: no suman; falta cerrarlos, perderlos o anotarles otra. */
    casaCerrada: Cliente[];
    /** Comisión si cierran todos. */
    todo: Montos;
    casiSeguro: Montos;
    /** De todos los que negociaron y ya terminaron, cuántos cerraron. */
    historia: { cerraron: number; de: number };
  };
  /** Comisiones del trimestre de hoy: lo ganado más lo que puede entrar. */
  trimestre: { ganado: Montos; casiSeguro: Montos; negociando: Montos; total: Montos };
  /** Los últimos 12, del más viejo al de hoy (`enCurso`). */
  meses: { clave: string; nombre: string; ganado: Montos; cierres: number; enCurso: boolean }[];
  /** De los que llegaron en el periodo, cuántos alcanzaron cada paso y quiénes no pasaron de ahí. */
  pasos: { paso: PasoLogrado; nombre: string; n: number; siguen: Cliente[]; perdidos: Cliente[] }[];
  /** Lo que pasó en el periodo con los de cada origen: `cerraron` y `ganado` suman lo mismo que arriba. */
  origenes: { origen: string; nombre: string; llegaron: number; vieron: number; cerraron: number; ganado: Montos }[];
  /** Los que se perdieron en el periodo. `enPaso`: hasta dónde habían llegado. */
  perdidos: { clientes: Cliente[]; motivos: { motivo: string | null; clientes: Cliente[]; enPaso: Record<Exclude<PasoLogrado, "cerro">, number> }[]; principal: string | null };
  esfuerzo: {
    /** Días hasta cerrar de cada cierre del periodo, de menos a más. */
    dias: Record<"ventas" | "alquileres", { casos: number[]; mediana: number | null }>;
    /** Las visitas que hicieron los que cerraron. */
    visitas: { hechas: number; cierres: number };
    noLlegaron: { n: number; de: number };
  };
  /** Para completar: cierres sin comisión y perdidos sin motivo, del periodo. */
  sinComision: FilaCierre[];
  sinMotivo: Cliente[];
}

const numero = (v: number | string | null) => (v === null ? null : Number(v));
/** −12 = 12 % por debajo de la lista. */
const contraLista = (monto: number | null, lista: number | null) => (monto === null || lista === null ? null : redondear(((monto - lista) / lista) * 100));

function mediana(ordenados: number[]): number {
  const m = Math.floor(ordenados.length / 2);
  return ordenados.length % 2 ? ordenados[m]! : Math.round((ordenados[m - 1]! + ordenados[m]!) / 2);
}

/** Los cierres de esos clientes, del más reciente al más viejo (también para "Cerrados" en Clientes). */
export function filasDeCierre(clientes: Cliente[], casas: Map<string, FilaCasa>, zona: string): FilaCierre[] {
  const dia = (instante: string) => fechaIso(fechaLocal(new Date(instante), zona));
  return clientes
    .flatMap((c): FilaCierre[] => {
      const fecha = fechaCierre(c);
      if (!fecha) return [];
      const casa = casas.get(c.cierre_propiedad_id ?? "") ?? null;
      const moneda = monedaDe(c.cierre_moneda);
      const precio = numero(c.cierre_precio);
      const comision = numero(c.cierre_comision);
      const lista = listaComparable(moneda, casa);
      const dias = diasEntreFechas(dia(c.created_at), dia(fecha));
      return [
        {
          cliente: c,
          fecha,
          operacion: operacionDe(c, casas),
          casa,
          moneda,
          precio,
          lista,
          diferencia: contraLista(precio, lista),
          comision,
          comisionPct: precio && comision !== null ? redondear((comision / precio) * 100) : null,
          dias: dias > 0 ? dias : null,
        },
      ];
    })
    .sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha));
}

/** Al que cerró, por la casa que cerró. Quien no ha dicho si compra o alquila cuenta en ventas, como en Clientes. */
const operacionDe = (c: Cliente, casas: Map<string, FilaCasa>): Operacion =>
  ((c.etapa === "cerrado" && casas.get(c.cierre_propiedad_id ?? "")?.operacion) || c.operacion) === "alquiler" ? "alquiler" : "venta";

/** Lo que negocian hoy, una vez por casa: primero lo reservado, después lo que tiene oferta y, entre iguales, el más interesado. */
function tratosDe(clientes: Cliente[], casas: Map<string, FilaCasa>): Trato[] {
  const interes = (t: Trato) => t.cliente.interes?.puntos ?? 0;
  return enJuego(clientes.filter((c) => c.etapa === "negociando"))
    .map((c): Trato => {
      const casa = casas.get(c.propiedad_interes_id ?? "") ?? null;
      const { moneda } = c.valor;
      const oferta = Number(c.oferta_monto ?? 0) || null;
      const lista = listaComparable(moneda, casa);
      return { cliente: c, casa, moneda, oferta, lista, diferencia: contraLista(oferta, lista), reservada: casa?.estado === "reservada" };
    })
    .sort((a, b) => Number(b.reservada) - Number(a.reservada) || Number(b.oferta !== null) - Number(a.oferta !== null) || interes(b) - interes(a));
}

export function armarResultados(d: {
  /** `clientes`, `casas` y `visitas`: los de `carteraDe` (lib/panel/cartera.ts). */
  clientes: Cliente[];
  casas: Map<string, FilaCasa>;
  visitas: FilaVisita[];
  /** `actividades` de tipo "oferta": quien ofreció cuenta aunque su oferta ya no esté anotada. */
  ofertas: { contacto_id: string }[];
  periodo: Periodo;
  tipo: Tipo;
  ahora: Date;
  zona: string;
}): Resultados {
  const { casas, ahora, zona } = d;
  const rango = rangoDe(d.periodo, ahora, zona);
  const clientes = d.tipo === "todos" ? d.clientes : d.clientes.filter((c) => operacionDe(c, casas) === (d.tipo === "ventas" ? "venta" : "alquiler"));
  const cerrados = clientes.filter((c) => c.etapa === "cerrado");
  const cerraronEn = (t: Tramo) => cerrados.filter((c) => enTramo(fechaCierre(c), t));
  const perdidosEn = (t: Tramo) => clientes.filter((c) => c.etapa === "perdido" && enTramo(c.etapa_at, t));
  const terminaronEn = (t: Tramo) => {
    const cerraron = cerraronEn(t).length;
    return { cerraron, de: cerraron + perdidosEn(t).length };
  };

  const filas = filasDeCierre(cerraronEn(rango), casas, zona);
  const ventas = filas.filter((f) => f.operacion === "venta");
  const anterior = d.periodo === "mes" ? rangoDe("mes_pasado", ahora, zona) : d.periodo === "anio" ? rangoDe("anio_pasado", ahora, zona) : null;

  const tratos = tratosDe(clientes, casas);
  const comisionDe = (lista: Trato[]) => sumar(lista.map((t) => t.cliente.comision));
  const casiSeguro = comisionDe(tratos.filter((t) => t.reservada));
  const negociando = comisionDe(tratos.filter((t) => !t.reservada));
  const delTrimestre = ganado(cerraronEn(rangoDe("trimestre", ahora, zona)));
  const juntos = (k: Moneda) => delTrimestre[k] + casiSeguro[k] + negociando[k];

  // Por lo que pasó, no por la etapa de hoy: quien se perdió cuenta hasta donde llegó, y quien llegó más lejos pasó por los de antes.
  const ofrecieron = new Set(d.ofertas.map((o) => o.contacto_id));
  const hasta = (c: Cliente): number =>
    c.etapa === "cerrado" ? 3 : c.etapa === "negociando" || Number(c.oferta_monto ?? 0) > 0 || ofrecieron.has(c.id) ? 2 : c.visitasHechas > 0 ? 1 : 0;
  const llegaron = clientes.filter((c) => enTramo(c.created_at, rango));
  const negociaronYTerminaron = clientes.filter((c) => !c.activo && hasta(c) >= 2);

  const suyos = new Set(clientes.map((c) => c.id));
  const visitas = d.visitas.filter((v) => suyos.has(v.contacto_id) && enTramo(v.inicio, rango));
  const hechas = visitas.filter((v) => v.estado === "realizada");
  const noLlegaron = visitas.filter((v) => v.estado === "no_asistio").length;
  const vieron = new Set(hechas.map((v) => v.contacto_id));

  const origenDe = (c: Cliente) => c.origen ?? "otro";
  const origenes = [...new Set(clientes.map(origenDe))]
    .map((origen) => {
      const cerraron = filas.filter((f) => origenDe(f.cliente) === origen).map((f) => f.cliente);
      return {
        origen,
        nombre: NOMBRE_ORIGEN[origen] ?? NOMBRE_ORIGEN.otro!,
        llegaron: llegaron.filter((c) => origenDe(c) === origen).length,
        vieron: clientes.filter((c) => origenDe(c) === origen && vieron.has(c.id)).length,
        cerraron: cerraron.length,
        ganado: ganado(cerraron),
      };
    })
    .filter((o) => o.llegaron || o.vieron || o.cerraron)
    .sort((a, b) => b.cerraron - a.cerraron || b.llegaron - a.llegaron);

  const perdidos = perdidosEn(rango);
  const motivoDe = (c: Cliente) => c.motivo_perdida?.trim() || null;
  const motivos = [...new Set(perdidos.map(motivoDe))]
    .map((motivo) => {
      const lista = perdidos.filter((c) => motivoDe(c) === motivo);
      const en = (i: number) => lista.filter((c) => hasta(c) === i).length;
      return { motivo, clientes: lista, enPaso: { llego: en(0), vio: en(1), negocio: en(2) } };
    })
    .sort((a, b) => Number(a.motivo === null) - Number(b.motivo === null) || b.clientes.length - a.clientes.length);
  const anotados = perdidos.filter(motivoDe).length;
  const primero = motivos[0];

  const diasDe = (operacion: Operacion) => {
    const casos = filas.flatMap((f) => (f.operacion === operacion && f.dias !== null ? [f.dias] : [])).sort((a, b) => a - b);
    return { casos, mediana: casos.length < MINIMO_MEDIANA ? null : mediana(casos) };
  };

  return {
    rango,
    ganado: {
      montos: ganado(filas.map((f) => f.cliente)),
      antes: rango.antes && ganado(cerraronEn(rango.antes)),
      completo: anterior && { nombre: anterior.nombre, montos: ganado(cerraronEn(anterior)) },
    },
    cierres: {
      filas,
      antes: rango.antes && cerraronEn(rango.antes).length,
      ventas: ventas.length,
      alquileres: filas.length - ventas.length,
      vendido: sumar(ventas.map((f) => ({ monto: f.precio ?? 0, moneda: f.moneda }))),
    },
    terminaron: { ...terminaronEn(rango), antes: rango.antes && terminaronEn(rango.antes) },
    puedeEntrar: {
      tratos,
      casaCerrada: clientes.filter((c) => c.etapa === "negociando" && casaYaCerrada(c)),
      todo: totalesCartera(clientes).comisionPosible,
      casiSeguro,
      historia: { cerraron: negociaronYTerminaron.filter((c) => c.etapa === "cerrado").length, de: negociaronYTerminaron.length },
    },
    trimestre: { ganado: delTrimestre, casiSeguro, negociando, total: { USD: juntos("USD"), CRC: juntos("CRC") } },
    meses: ultimosMeses(ahora, zona, 12).map((clave, i, todos) => {
      const del = delMes(cerrados, clave, zona, fechaCierre);
      return { clave, nombre: nombreMes(Number(clave.slice(5))), ganado: ganado(del), cierres: del.length, enCurso: i === todos.length - 1 };
    }),
    pasos: PASOS.map((paso, i) => {
      const aqui = llegaron.filter((c) => hasta(c) === i);
      return { paso, nombre: NOMBRE_PASO[paso], n: llegaron.filter((c) => hasta(c) >= i).length, siguen: aqui.filter((c) => c.activo), perdidos: aqui.filter((c) => c.etapa === "perdido") };
    }),
    origenes,
    perdidos: { clientes: perdidos, motivos, principal: primero && anotados >= MINIMO_MOTIVOS && primero.clientes.length * 2 >= anotados ? primero.motivo : null },
    esfuerzo: {
      dias: { ventas: diasDe("venta"), alquileres: diasDe("alquiler") },
      visitas: { hechas: filas.reduce((n, f) => n + f.cliente.visitasHechas, 0), cierres: filas.length },
      noLlegaron: { n: noLlegaron, de: noLlegaron + hechas.length },
    },
    sinComision: filas.filter((f) => f.comision === null),
    sinMotivo: perdidos.filter((c) => !motivoDe(c)),
  };
}
