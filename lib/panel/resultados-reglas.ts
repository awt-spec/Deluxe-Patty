import { fechaIso, fechaLocal, minutosLocales } from "../agenda/tiempo";
import { fechaCierre, ganado, type Cliente, type FilaCasa, type FilaVisita } from "../crm/cartera";
import type { Casa } from "../crm/casas";
import { porcentaje } from "../crm/contable";
import { hayMonto, montoExacto, type Moneda, type Montos } from "../crm/dinero";
import { telefonoBonito, type Etapa } from "../crm/perfil";
import { filasDeCierre, NOMBRE_ORIGEN, type FilaCierre, type Resultados, type Tipo, type Trato } from "../crm/resultados";
import { compacto, miles } from "./formato-panel";
import { contraLista } from "./inicio-reglas";
import type { CeldaExcel } from "./lista-excel";
import { cambioEntre, enTramo, nombreMes, tramoCorto, type CambioEntre, type Periodo, type Rango, type Tramo } from "./periodos";
import { MINIMO_REVISADAS } from "./puesta";

// "Resultados" en palabras y en listas: el periodo dicho en una frase, quiénes forman cada cifra, la conclusión de cada bloque y lo
// que hizo la asistente. Las cuentas salen de lib/crm/resultados.ts; aquí ninguna cifra se calcula de otra manera, y las pruebas
// revisan que cada lista tenga justo a los que cuenta su cifra. Puro. Dólares y colones nunca se suman.

/** "1 cierre", "4 cierres". `ninguno`: cómo se dice el cero donde "0 cerraron" suena a máquina. */
export const cuantos = (n: number, uno: string, varios: string, ninguno?: string) => (n === 0 && ninguno ? ninguno : `${miles(n)} ${n === 1 ? uno : varios}`);
/** "a, b y c". */
export const enLista = (partes: string[]) => (partes.length < 2 ? partes.join("") : `${partes.slice(0, -1).join(", ")} y ${partes.at(-1)!}`);
export const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
export const nombreDe = (c: { nombre: string | null; telefono: string }) => c.nombre?.trim() || telefonoBonito(c.telefono);

// --- Dinero ------------------------------------------------------------------------------------------------------

export const NOMBRE_MONEDA: Record<Moneda, string> = { USD: "dólares", CRC: "colones" };
const MONEDAS: Moneda[] = ["USD", "CRC"];
export const monedasCon = (m: Montos): Moneda[] => MONEDAS.filter((k) => m[k] > 0);

/** Un renglón por moneda, sin las que están en cero. Sin nada, "$0". */
export function lineasDeDinero(m: Montos): string[] {
  const lineas = monedasCon(m).map((k) => montoExacto(m[k], k));
  return lineas.length ? lineas : [montoExacto(0, "USD")];
}
/** "$34.400 y ₡4.800.000". */
export const dineroEnFrase = (m: Montos) => lineasDeDinero(m).join(" y ");

/** Para poner encima de una barra angosta: exacto mientras cabe ("$18.600") y después "$125 mil", "₡4,8 M". */
export const montoCorto = (n: number, moneda: Moneda) => (n < 100_000 ? montoExacto(n, moneda) : `${montoExacto(0, moneda).slice(0, 1)}${compacto(n)}`);

// --- Fechas ------------------------------------------------------------------------------------------------------

/** "21 dic", con el año si no es el de hoy. */
export function diaCorto(instante: string, ahora: Date, zona: string): string {
  const f = fechaLocal(new Date(instante), zona);
  return `${f.dia} ${nombreMes(f.mes).slice(0, 3)}${f.anio === fechaLocal(ahora, zona).anio ? "" : ` ${f.anio}`}`;
}

/** El periodo dicho en palabras: "Del 1 al 23 de diciembre de 2026", "Noviembre de 2026". `primero`: lo más viejo que hay, para "todo". */
export function periodoEnPalabras(r: Rango, zona: string, primero: string | null): string {
  const a = fechaLocal(r.periodo === "todo" && primero ? new Date(primero) : r.desde, zona);
  const b = fechaLocal(new Date(r.hasta.getTime() - 1), zona);
  if (r.periodo === "todo") return primero ? `Desde el ${a.dia} de ${nombreMes(a.mes)} de ${a.anio}` : "Desde que empezaste";
  if (r.periodo === "anio_pasado") return `Todo ${a.anio}`;
  if (r.periodo === "mes_pasado") return `${mayuscula(nombreMes(a.mes))} de ${a.anio}`;
  const fin = `${b.dia} de ${nombreMes(b.mes)} de ${b.anio}`;
  if (a.mes !== b.mes) return `Del ${a.dia} de ${nombreMes(a.mes)} al ${fin}`;
  return a.dia === b.dia ? `Solo el ${fin}` : `Del ${a.dia} al ${fin}`;
}

/** Al lado de una diferencia: "$9.000 menos que 1–23 nov" (como en Inicio), "que en octubre", "que a esta fecha en 2025". */
export function contraQue(r: Rango, zona: string): string | undefined {
  if (!r.antes) return undefined;
  const b = fechaLocal(new Date(r.antes.hasta.getTime() - 1), zona);
  if (r.periodo === "mes_pasado") return `que en ${nombreMes(b.mes)}`;
  if (r.periodo === "anio_pasado") return `que en ${b.anio}`;
  if (r.periodo === "anio") return `que a esta fecha en ${b.anio}`;
  return `que ${tramoCorto(r.antes, zona)}`;
}

/** "Octubre, noviembre y diciembre". */
export function trimestreEnPalabras(ahora: Date, zona: string): string {
  const inicio = Math.floor((fechaLocal(ahora, zona).mes - 1) / 3) * 3 + 1;
  return mayuscula(enLista([0, 1, 2].map((i) => nombreMes(inicio + i))));
}

/** Para el nombre de los archivos: "diciembre de 2026", "octubre a diciembre de 2026", "2026", "todo". */
export function periodoCorto(r: Rango, zona: string): string {
  if (r.periodo === "todo") return "todo";
  const a = fechaLocal(r.desde, zona);
  const b = fechaLocal(new Date(r.hasta.getTime() - 1), zona);
  if (r.periodo === "anio" || r.periodo === "anio_pasado") return String(a.anio);
  return a.mes === b.mes ? `${nombreMes(a.mes)} de ${a.anio}` : `${nombreMes(a.mes)} a ${nombreMes(b.mes)} de ${b.anio}`;
}

/** "13 min", "1 h 38 min", "2 días". */
export function duracion(minutos: number): string {
  const m = Math.max(1, Math.round(minutos));
  if (m < 60) return `${m} min`;
  if (m < 48 * 60) return [`${Math.floor(m / 60)} h`, m % 60 && m < 10 * 60 ? `${m % 60} min` : ""].filter(Boolean).join(" ");
  return cuantos(Math.round(m / 1440), "día", "días");
}

// --- A quiénes cuenta cada cifra ---------------------------------------------------------------------------------

export interface Renglon {
  /** Único en su lista. */
  id: string;
  /** Una pantalla del panel o, dentro de la hoja, otra lista ("#lista-anuncio-…"). */
  href: string;
  titulo: string;
  detalle?: string;
  derecha?: string;
  etapa?: Etapa;
  /** Con teléfono, sale la foto redonda del cliente; sin él, es un anuncio. */
  telefono?: string;
}
export interface ListaDe {
  /** Sin «lista-»: va en la dirección como "#lista-<clave>". */
  clave: string;
  titulo: string;
  /** Qué cuenta esta lista, si el título no alcanza. */
  apoyo?: string;
  /** Todos los que son, aunque `renglones` traiga solo los primeros. */
  total: number;
  renglones: Renglon[];
}
/** Más que esto no se revisa de a uno: para eso está Clientes, con su búsqueda. */
export const MAXIMO_RENGLONES = 100;

const lista = (clave: string, titulo: string, renglones: Renglon[], apoyo?: string): ListaDe => ({
  clave,
  titulo,
  ...(apoyo ? { apoyo } : {}),
  total: renglones.length,
  renglones: renglones.slice(0, MAXIMO_RENGLONES),
});
export const enlaceLista = (clave: string) => `#lista-${clave}`;

export interface Base {
  r: Resultados;
  /** Los de `carteraDe`, sin filtrar: aquí se aplica el mismo filtro de venta o alquiler que en las cuentas. */
  clientes: Cliente[];
  casas: Map<string, FilaCasa>;
  /** De la más nueva a la más vieja. */
  visitas: FilaVisita[];
  tipo: Tipo;
  ahora: Date;
  zona: string;
  /** El primer cliente o cierre que hay: desde cuándo es "Todo" y si el periodo anterior tenía algo que comparar. */
  primero: string | null;
}

/** "De 11 que llegaron, ninguno ha cerrado": con la tarjeta plegada no puede sonar a que en el periodo no hubo cierres. */
export function llegaronYCerraron(llegaron: number, cerraron: number): string {
  if (llegaron === 0) return "Nadie llegó en este periodo";
  if (llegaron === 1) return cerraron ? "Llegó 1 y cerró" : "Llegó 1 y no ha cerrado";
  return `De ${miles(llegaron)} que llegaron, ${cerraron === 0 ? "ninguno ha cerrado" : cerraron === 1 ? "cerró 1" : `cerraron ${miles(cerraron)}`}`;
}

/** Los que entran en las cuentas de ese tipo: quien cerró, por la casa que cerró; los demás, por lo que buscan. */
export function delTipo(clientes: Cliente[], casas: Map<string, FilaCasa>, tipo: Tipo, zona: string): Cliente[] {
  if (tipo === "todos") return clientes;
  const cerro = new Map(filasDeCierre(clientes, casas, zona).map((f) => [f.cliente.id, f.operacion]));
  return clientes.filter((c) => ((cerro.get(c.id) ?? c.operacion) === "alquiler") === (tipo === "alquileres"));
}

/** De un periodo sin cierres, a cuál ir para ver alguno: este año o todo. Si todavía no ha cerrado nada, a ninguno. */
export function periodoConCierres({ r, clientes, casas, tipo, ahora, zona }: Base): Periodo | null {
  const anios = filasDeCierre(delTipo(clientes, casas, tipo, zona), casas, zona).map((f) => fechaLocal(new Date(f.fecha), zona).anio);
  if (!anios.length || r.rango.periodo === "todo") return null;
  return r.rango.periodo !== "anio" && anios.includes(fechaLocal(ahora, zona).anio) ? "anio" : "todo";
}

const fichaDe = (c: Cliente) => `/panel/clientes/${c.id}`;
const quien = (c: Cliente) => ({ id: c.id, href: fichaDe(c), titulo: nombreDe(c), telefono: c.telefono });
const llegada = (a: Cliente, b: Cliente) => Date.parse(b.created_at) - Date.parse(a.created_at);

const HASTA: Record<"llego" | "vio" | "negocio", { quedaron: string; lejos: string }> = {
  llego: { quedaron: "No han visto una casa", lejos: "sin ver una casa" },
  vio: { quedaron: "Vieron una casa y no han ofertado", lejos: "después de ver una casa" },
  negocio: { quedaron: "Negociaron y no han cerrado", lejos: "negociando" },
};

const textoComision = (f: FilaCierre) => (f.comision === null ? "Falta la comisión" : montoExacto(f.comision, f.moneda));
/** Abre la ficha en el cierre, que es lo que se corrige desde estas listas. */
const deCierre = (f: FilaCierre, ahora: Date, zona: string): Renglon => ({
  ...quien(f.cliente),
  href: `${fichaDe(f.cliente)}#cierre`,
  detalle: [diaCorto(f.fecha, ahora, zona), f.casa?.titulo ?? "Sin casa anotada"].join(" · "),
  derecha: textoComision(f),
});

/** Lo que ofrece y cuánto menos es, por separado; sin oferta, lo que pide la casa. "al mes": es una renta. */
export function partesDeOferta(t: Trato): { dato: string; abajo: string | null } {
  const alMes = t.cliente.operacion === "alquiler" ? " al mes" : "";
  const pide = t.lista ? `pide ${montoExacto(t.lista, t.moneda)}${alMes}` : null;
  if (t.oferta === null) return { dato: "Sin oferta todavía", abajo: pide };
  return { dato: `Ofrece ${montoExacto(t.oferta, t.moneda)}${alMes}`, abajo: t.diferencia === null ? pide : contraLista(t.diferencia / 100) };
}

/** "Ofrece $1.100.000 · 12 % menos" */
export function textoOferta(t: Trato): string {
  const { dato, abajo } = partesDeOferta(t);
  return [dato, abajo].filter(Boolean).join(" · ");
}

/** Lo que hay que saber de la casa que negocia antes de contar con ese dinero. (La que ya se vendió ni suma: ver `sigueNegociando`.) */
export const avisoDeCasa = (t: Trato): string | null => (t.casa?.estado === "inactiva" ? "Esa casa está pausada" : null);

const yaCerro = (c: Cliente) => (c.casa?.estado === "alquilada" ? "ya se alquiló" : "ya se vendió");
/** De los de `casaCerrada`, después de su nombre: "sigue negociando Casa Los Laureles, que ya se vendió". */
export const sigueNegociando = (c: Cliente) => `sigue negociando ${c.casa?.titulo ?? "una casa"}, que ${yaCerro(c)}`;
/** Lo que falta hacer con ellos para que las cuentas digan la verdad. */
export const queHacerSinCasa = (n: number) => `${n === 1 ? "No suma aquí. Abre su ficha" : "No suman aquí. Abre cada ficha"} y di si cerró, si se perdió o cuál otra casa quiere.`;

/** Los que cuentan en la fila de su origen (o de su anuncio), con lo que hicieron en el periodo: por eso están en esa cuenta. */
function losDelPeriodo({ r, clientes, casas, visitas, tipo, ahora, zona }: Base) {
  const vieron = new Set(visitas.filter((v) => v.estado === "realizada" && enTramo(v.inicio, r.rango)).map((v) => v.contacto_id));
  const cerraron = new Map(r.cierres.filas.map((f) => [f.cliente.id, f.fecha]));
  return delTipo(clientes, casas, tipo, zona)
    .map((c) => ({ c, llego: enTramo(c.created_at, r.rango), vio: vieron.has(c.id), cerro: cerraron.get(c.id) ?? null }))
    .filter((x) => x.llego || x.vio || x.cerro)
    .sort((a, b) => llegada(a.c, b.c))
    .map((x) => {
      const hechos = [x.llego && `llegó el ${diaCorto(x.c.created_at, ahora, zona)}`, x.vio && "vio una casa", x.cerro && `cerró el ${diaCorto(x.cerro, ahora, zona)}`];
      return { ...x, renglon: { ...quien(x.c), detalle: mayuscula(enLista(hechos.filter((h): h is string => !!h))), etapa: x.c.etapa } satisfies Renglon };
    });
}

/** Todas las listas que abren las cifras de la pantalla. Las que quedarían vacías no salen: su cifra es cero y no lleva a nada. */
export function listasDeResultados(b: Base): ListaDe[] {
  const { r, casas, ahora, zona } = b;
  const suyos = delTipo(b.clientes, casas, b.tipo, zona);
  const dia = (iso: string) => diaCorto(iso, ahora, zona);
  const cierre = (f: FilaCierre) => deCierre(f, ahora, zona);
  const llego = (c: Cliente): Renglon => ({ ...quien(c), detalle: `Llegó el ${dia(c.created_at)}`, etapa: c.etapa });
  const sePerdio = (c: Cliente): Renglon => ({ ...quien(c), detalle: `${dia(c.etapa_at)} · ${c.motivo_perdida?.trim() || "Sin motivo anotado"}` });

  const llegaron = suyos.filter((c) => enTramo(c.created_at, r.rango)).sort(llegada);
  const yaCerraron = llegaron.filter((c) => c.etapa === "cerrado");
  // Hasta qué paso llegó cada uno lo dice `pasos`: los que no pasaron de cada paso y, al final, los que cerraron.
  const alMenos = (i: number) => new Set([...r.pasos.slice(i).flatMap((p) => [...p.siguen, ...p.perdidos]), ...yaCerraron].map((c) => c.id));

  const pasos = r.pasos.flatMap((p, i): ListaDe[] => {
    const estos = alMenos(i);
    const quedaron = [...p.siguen, ...p.perdidos];
    return [
      lista(`paso-${p.paso}`, p.nombre, llegaron.filter((c) => estos.has(c.id)).map(llego), "De los que llegaron en este periodo."),
      ...(p.paso === "cerro"
        ? []
        : [
            lista(
              `quedaron-${p.paso}`,
              HASTA[p.paso].quedaron,
              quedaron.map((c) => ({ ...llego(c), detalle: c.activo ? `Llegó el ${dia(c.created_at)} · ${c.quieto ? `${cuantos(c.quieto, "día", "días")} sin movimiento` : "se movió hoy"}` : `Se perdió el ${dia(c.etapa_at)}` })),
              p.perdidos.length ? `${cuantos(p.siguen.length, "sigue", "siguen")} en eso y ${cuantos(p.perdidos.length, "se perdió", "se perdieron")}.` : undefined,
            ),
          ]),
    ];
  });

  const contados = losDelPeriodo(b);
  const noLlegaron = b.visitas.filter((v) => v.estado === "no_asistio" && enTramo(v.inicio, r.rango));
  const porId = new Map(suyos.map((c) => [c.id, c]));

  // Ya pasaron y nadie dijo si se hicieron: mientras tanto, a «Vieron una casa» le falta gente.
  const sinAnotar = b.visitas.filter((v) => (v.estado === "agendada" || v.estado === "confirmada") && Date.parse(v.fin ?? v.inicio) < ahora.getTime() && enTramo(v.inicio, r.rango));
  const deVisita = (v: FilaVisita): Renglon[] => {
    const c = porId.get(v.contacto_id);
    const casa = casas.get(v.propiedad_id ?? "")?.titulo;
    return c ? [{ ...quien(c), id: v.id ?? `${v.contacto_id}-${v.inicio}`, href: v.id ? `/panel/agenda/visita/${v.id}` : fichaDe(c), detalle: [dia(v.inicio), casa].filter(Boolean).join(" · ") }] : [];
  };

  const todas: ListaDe[] = [
    lista("cierres", "Tus cierres", r.cierres.filas.map(cierre), hayMonto(r.ganado.montos) ? `Suman ${dineroEnFrase(r.ganado.montos)} en comisiones que anotaste.` : undefined),
    lista(
      "vendido",
      "En cuánto cerraron",
      r.cierres.filas.map((f) => ({ ...cierre(f), derecha: f.precio === null ? "Falta el precio" : `${montoExacto(f.precio, f.moneda)}${f.operacion === "alquiler" ? " al mes" : ""}` })),
      hayMonto(r.cierres.vendido) ? `Vendiste ${dineroEnFrase(r.cierres.vendido)}${r.cierres.alquileres ? ", sin contar los alquileres" : ""}.` : undefined,
    ),
    lista(
      "negocian",
      "Lo que puede entrar",
      r.puedeEntrar.tratos.map((t) => ({
        ...quien(t.cliente),
        detalle: [t.casa?.titulo ?? "Falta anotar por cuál casa", avisoDeCasa(t) ?? (t.reservada ? "Casi seguro: la casa ya está reservada" : textoOferta(t))].join(" · "),
        derecha: t.cliente.comision.monto > 0 ? montoExacto(t.cliente.comision.monto, t.cliente.comision.moneda) : "Falta el precio",
      })),
      hayMonto(r.puedeEntrar.todo) ? `Tu comisión si cierran todos: ${dineroEnFrase(r.puedeEntrar.todo)}. Es de hoy y cuenta uno por casa.` : undefined,
    ),
    lista(
      "casa-cerrada",
      "Negocian una casa ya vendida o alquilada",
      r.puedeEntrar.casaCerrada.map((c) => ({ ...quien(c), detalle: `${c.casa?.titulo ?? "Una casa"} · ${yaCerro(c)}` })),
      queHacerSinCasa(r.puedeEntrar.casaCerrada.length),
    ),
    lista(
      "terminaron",
      `Terminaron: ${r.terminaron.cerraron} de ${r.terminaron.de} cerraron`,
      [...r.cierres.filas.map((f) => ({ cuando: f.fecha, renglon: { ...cierre(f), derecha: undefined, etapa: f.cliente.etapa } })), ...r.perdidos.clientes.map((c) => ({ cuando: c.etapa_at, renglon: { ...sePerdio(c), etapa: c.etapa } }))]
        .sort((x, y) => Date.parse(y.cuando) - Date.parse(x.cuando))
        .map((x) => x.renglon),
    ),
    ...pasos,
    ...r.origenes.map((o) => lista(`origen-${o.origen}`, o.nombre, contados.filter(({ c }) => (c.origen ?? "otro") === o.origen).map((x) => x.renglon), "Los que llegaron, vieron una casa o cerraron en este periodo.")),
    ...r.perdidos.motivos.map((m, i) => lista(m.motivo ? `motivo-${i}` : "sin-motivo", m.motivo ?? "Perdidos sin motivo anotado", m.clientes.map((c) => ({ ...sePerdio(c), detalle: `Se perdió el ${dia(c.etapa_at)}` })), m.motivo ? undefined : "Ábrelos y anota por qué: así sabes qué mejorar.")),
    lista("sin-comision", "Cierres sin tu comisión anotada", r.sinComision.map((f) => ({ ...cierre(f), derecha: f.precio === null ? "Falta el precio" : montoExacto(f.precio, f.moneda) })), "Ábrelos, toca «Cambiar el cierre» y anótala: mientras tanto cuentan como cero."),
    lista("no-llegaron", "No llegaron a la visita", noLlegaron.flatMap(deVisita)),
    lista("sin-anotar", "Visitas sin anotar", sinAnotar.flatMap(deVisita), "Ya pasaron y no dicen si el cliente llegó. Ábrelas, anótalo y estas cuentas salen completas."),
    ...cierresPorMes(suyos, casas, r.meses, zona).map((m) => lista(`mes-${m.clave}`, `Cierres de ${m.nombre} de ${m.clave.slice(0, 4)}`, m.filas.map(cierre))),
  ];
  return todas.filter((l) => l.total > 0);
}

function cierresPorMes(clientes: Cliente[], casas: Map<string, FilaCasa>, meses: Resultados["meses"], zona: string) {
  const filas = filasDeCierre(clientes, casas, zona);
  return meses.map((m) => ({ ...m, filas: filas.filter((f) => fechaIso(fechaLocal(new Date(f.fecha), zona)).startsWith(m.clave)) }));
}

// --- Lo que dicen las cifras de arriba (en la pantalla y en el PDF) ------------------------------------------------

/** Si el periodo anterior es de antes del primer dato no hay con qué comparar: «$34.400 más que en 2025» sería contra nada. */
export const seCompara = ({ r: { rango }, primero }: Base): boolean => !!rango.antes && !!primero && Date.parse(primero) < rango.antes.hasta.getTime();
/** Cuándo fue lo de antes, para empezar un renglón: "1–23 nov", "En octubre", "A esta fecha en 2025". */
export const cuandoAntes = (b: Base): string => mayuscula((contraQue(b.r.rango, b.zona) ?? "").replace(/^que /, ""));
/** Lo ganado contra los mismos días del periodo anterior, un cambio por moneda. Contra qué, una sola vez: en el último. */
export function cambiosDeGanado(b: Base): CambioEntre[] {
  const { montos, antes } = b.r.ganado;
  if (!antes || !seCompara(b)) return [];
  const monedas = MONEDAS.filter((k) => montos[k] || antes[k]);
  return monedas.map((k, i) => {
    const cambio = cambioEntre(montos[k], antes[k], { dinero: k, contra: i === monedas.length - 1 ? contraQue(b.r.rango, b.zona) : undefined });
    return monedas.length > 1 && cambio.tono === "igual" ? { ...cambio, texto: `${cambio.texto} en ${NOMBRE_MONEDA[k]}` } : cambio;
  });
}
export function cambioDeCierres(b: Base): CambioEntre | null {
  const { filas, antes } = b.r.cierres;
  return antes === null || (!antes && !filas.length) || !seCompara(b) ? null : cambioEntre(filas.length, antes, { contra: contraQue(b.r.rango, b.zona) });
}
/** De qué depende lo que puede entrar. Cuenta negocios, no clientes: si dos quieren la misma casa es uno solo. */
export function siCierran({ tratos, casaCerrada }: Resultados["puedeEntrar"]): string {
  const n = tratos.length;
  if (!n) return casaCerrada.length ? "Lo que negocian ya se vendió o se alquiló" : "Nadie está negociando hoy";
  // Sin precio no hay comisión que sumar: si no se dice, la cifra promete menos de lo que es.
  const sinPrecio = tratos.filter((t) => t.cliente.comision.monto <= 0).length;
  if (sinPrecio === n) return n === 1 ? "Al único negocio abierto le falta el precio" : `A los ${n} negocios abiertos les falta el precio`;
  return `${n === 1 ? "Si cierra el único negocio abierto" : `Si cierran los ${n} negocios abiertos`}${sinPrecio ? ` (${sinPrecio} sin precio)` : ""}`;
}
export function sePerdieron({ cerraron, de }: { cerraron: number; de: number }): string {
  return de === cerraron ? "Ninguno se perdió" : cuantos(de - cerraron, "se perdió", "se perdieron");
}
/** Contra lo que pide la casa hoy: "3,38 % menos". */
export const contraLoQuePide = (diferencia: number | null) => (diferencia === null ? null : diferencia === 0 ? "lo que pedía" : `${porcentaje(Math.abs(diferencia))} ${diferencia < 0 ? "menos" : "más"}`);

// --- Encuentra24, anuncio por anuncio ----------------------------------------------------------------------------

export interface FilaDeAnuncio {
  id: string;
  titulo: string | null;
  referencia: string | null;
  propiedad_id: string | null;
}
export interface OrigenAnuncio {
  /** null: llegó de Encuentra24, pero no se sabe por cuál anuncio. */
  id: string | null;
  nombre: string;
  llegaron: number;
  vieron: number;
  cerraron: number;
  ganado: Montos;
}

/**
 * La fila de Encuentra24 abierta por anuncio, con las mismas reglas que `origenes` (en el periodo: llegaron, vieron una casa y
 * cerraron), así que entre todos suman lo mismo. Con sus listas.
 */
export function porAnuncio(b: Base, anuncioDe: ReadonlyMap<string, string>, anuncios: readonly FilaDeAnuncio[]): { filas: OrigenAnuncio[]; listas: ListaDe[] } {
  const conocidos = new Map(anuncios.map((a) => [a.id, a]));
  const grupos = new Map<string | null, ReturnType<typeof losDelPeriodo>>();
  for (const x of losDelPeriodo(b)) {
    if (x.c.origen !== "anuncio") continue;
    const id = anuncioDe.get(x.c.id) ?? null;
    const clave = id && conocidos.has(id) ? id : null;
    const grupo = grupos.get(clave);
    if (grupo) grupo.push(x);
    else grupos.set(clave, [x]);
  }
  const nombre = (id: string | null) => {
    const a = id ? conocidos.get(id) : undefined;
    if (!a) return "Sin saber por cuál anuncio";
    return b.casas.get(a.propiedad_id ?? "")?.titulo ?? (a.titulo?.trim() || `Anuncio ${a.referencia ?? ""}`.trim());
  };
  const filas = [...grupos]
    .map(([id, suyos]): OrigenAnuncio => {
      const cerraron = suyos.filter((x) => x.cerro).map((x) => x.c);
      return { id, nombre: nombre(id), llegaron: suyos.filter((x) => x.llego).length, vieron: suyos.filter((x) => x.vio).length, cerraron: cerraron.length, ganado: ganado(cerraron) };
    })
    .sort((x, y) => Number(x.id === null) - Number(y.id === null) || y.cerraron - x.cerraron || y.llegaron - x.llegaron || x.nombre.localeCompare(y.nombre, "es"));
  // Si de ninguno se sabe el anuncio, abrirlo por anuncio no diría nada.
  if (!filas.some((f) => f.id)) return { filas, listas: [] };
  const claveDe = (f: OrigenAnuncio) => `anuncio-${f.id ?? "ninguno"}`;
  return {
    filas,
    listas: [
      lista(
        "anuncios",
        "Encuentra24, por anuncio",
        filas.map((f) => ({
          id: claveDe(f),
          href: enlaceLista(claveDe(f)),
          titulo: f.nombre,
          detalle: enLista([cuantos(f.llegaron, "llegó", "llegaron"), cuantos(f.vieron, "vio una casa", "vieron una casa"), cuantos(f.cerraron, "cerró", "cerraron")]),
          ...(monedasCon(f.ganado).length ? { derecha: dineroEnFrase(f.ganado) } : {}),
        })),
        "Solo cuenta a quien escribió por WhatsApp desde el enlace del anuncio.",
      ),
      ...filas.map((f) => lista(claveDe(f), f.nombre, (grupos.get(f.id) ?? []).map((x) => x.renglon))),
    ],
  };
}

// --- Una conclusión por bloque ------------------------------------------------------------------------------------
// Solo cuando los números alcanzan: con dos cierres, "tu mejor mes" es una casualidad y se calla.

const MINIMO_MESES = 3;
const MINIMO_CIERRES = 3;
const MINIMO_LLEGARON = 10;
const MINIMO_QUEDARON = 5;
const MINIMO_VISITAS = 10;

const delMedio = (valores: number[]) => {
  const v = [...valores].sort((a, b) => a - b);
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m]! : (v[m - 1]! + v[m]!) / 2;
};

export function fraseMeses(meses: Resultados["meses"]): string | null {
  const frases = MONEDAS.flatMap((k) => {
    const con = meses.filter((m) => m.ganado[k] > 0);
    if (con.length < MINIMO_MESES) return [];
    const mejor = con.reduce((a, b) => (b.ganado[k] > a.ganado[k] ? b : a));
    return [`en ${NOMBRE_MONEDA[k]} fue ${mejor.nombre}: ${montoExacto(mejor.ganado[k], k)}`];
  });
  return frases.length ? `Tu mejor mes ${enLista(frases)}.` : null;
}

export function fraseTrimestre(t: Resultados["trimestre"]): string | null {
  if (!monedasCon(t.casiSeguro).length) return null;
  const queda = { USD: t.ganado.USD + t.casiSeguro.USD, CRC: t.ganado.CRC + t.casiSeguro.CRC };
  return `Si solo cierra lo casi seguro, el trimestre queda en ${dineroEnFrase(queda)}.`;
}

/** Cuánto baja el precio de lo que piden a lo que se cierra, en ventas. */
export function fraseCierres(filas: FilaCierre[]): string | null {
  const bajas = filas.flatMap((f) => (f.operacion === "venta" && f.diferencia !== null ? [f.diferencia] : []));
  if (bajas.length < MINIMO_CIERRES) return null;
  const medio = delMedio(bajas);
  // Se redondea sin el signo: Math.round lleva los medios hacia arriba, y −2,75 quedaría en 2,7.
  const cuanto = Math.round(Math.abs(medio) * 10) / 10;
  if (cuanto === 0) return "Tus ventas cierran más o menos en lo que piden.";
  return `Tus ventas cierran cerca de ${porcentaje(cuanto)} por ${medio < 0 ? "debajo" : "encima"} de lo que piden.`;
}

export function frasePasos(pasos: Resultados["pasos"]): string | null {
  const llegaron = pasos[0]?.n ?? 0;
  if (llegaron < MINIMO_LLEGARON) return null;
  const quedados = pasos.flatMap((p) => (p.paso === "cerro" ? [] : [{ paso: p.paso, quedaron: p.siguen.length + p.perdidos.length, de: p.n }]));
  const mas = quedados.reduce((a, b) => (b.quedaron > a.quedaron ? b : a));
  if (mas.quedaron < MINIMO_QUEDARON) return null;
  const DONDE = { llego: "antes de ver una casa", vio: "después de ver una casa, sin ofertar", negocio: "negociando, sin cerrar" };
  return `Donde más se quedan es ${DONDE[mas.paso]}: ${mas.quedaron} de ${mas.de}.`;
}

const TRAJERON: Record<string, string> = {
  anuncio: "Encuentra24 trajo",
  sitio: "Tu sitio web trajo",
  whatsapp: "Los que te escriben directo trajeron",
  referido: "Tus recomendados trajeron",
  correo: "Los que llegan por correo trajeron",
  busqueda: "La búsqueda de dueños trajo",
};

export function fraseOrigenes(origenes: Resultados["origenes"], filas: FilaCierre[]): string | null {
  const frases = MONEDAS.flatMap((k) => {
    const pagados = filas.filter((f) => f.moneda === k && (f.comision ?? 0) > 0).length;
    const total = origenes.reduce((n, o) => n + o.ganado[k], 0);
    const mejor = origenes.reduce<Resultados["origenes"][number] | null>((a, o) => (o.ganado[k] > (a?.ganado[k] ?? 0) ? o : a), null);
    const texto = mejor && TRAJERON[mejor.origen];
    if (!texto || pagados < MINIMO_CIERRES || mejor.ganado[k] * 2 < total) return [];
    const parte = Math.floor((mejor.ganado[k] / total) * 100);
    return [`${texto} ${parte === 100 ? "todo" : `el ${parte}\u00a0% de`} lo ganado en ${NOMBRE_MONEDA[k]}.`];
  });
  return frases[0] ?? null;
}

export function frasePerdidos(p: Resultados["perdidos"]): string | null {
  const primero = p.motivos.find((m) => m.motivo === p.principal);
  if (!p.principal || !primero) return null;
  const anotados = p.motivos.reduce((n, m) => n + (m.motivo ? m.clientes.length : 0), 0);
  return `Lo que más se repite es «${p.principal}»: ${primero.clientes.length} de ${anotados}.`;
}

export function fraseVisitas(noLlegaron: { n: number; de: number }): string | null {
  const { n, de } = noLlegaron;
  if (de < MINIMO_VISITAS || n / de < 0.15) return null;
  return `No llegó 1 de cada ${Math.round(de / n)}: confirmar el día antes ayuda.`;
}

/** Los días hasta cerrar: la mediana con tres casos o más; con menos, los de cada uno. */
export function diasHastaCerrar({ casos, mediana }: { casos: number[]; mediana: number | null }): { valor: string; nota: string } | null {
  if (!casos.length) return null;
  if (mediana !== null) return { valor: cuantos(mediana, "día", "días"), nota: `El del medio de ${casos.length}; van de ${casos[0]} a ${casos.at(-1)!}` };
  return { valor: `${enLista(casos.map(String))} ${casos.length === 1 && casos[0] === 1 ? "día" : "días"}`, nota: casos.length === 1 ? "Un solo cierre" : `${casos.length} cierres` };
}

/** Hasta dónde habían llegado los que se perdieron por ese motivo: "2 sin ver una casa y 1 negociando". */
export function dondeSePerdieron(enPaso: Resultados["perdidos"]["motivos"][number]["enPaso"]): string {
  const partes = (["llego", "vio", "negocio"] as const).filter((p) => enPaso[p] > 0);
  return partes.length === 1 ? mayuscula(HASTA[partes[0]!].lejos) : mayuscula(enLista(partes.map((p) => `${enPaso[p]} ${HASTA[p].lejos}`)));
}

// --- Lo que hizo la asistente -------------------------------------------------------------------------------------

export interface MensajeCorto {
  conversacion_id: string;
  direccion: "entrante" | "saliente";
  autor: string;
  created_at: string;
  estado_borrador: string | null;
  estado_entrega: string | null;
}
export interface ChatCorto {
  id: string;
  contacto_id: string;
  /** Cuándo escribió el cliente por primera vez en ese chat. */
  primero: string | null;
}
export interface CuentasAsistente {
  /** Los que mandó ella y los que escribieron los clientes. */
  enviados: number;
  recibidos: number;
  sinCambios: number;
  corregidas: number;
  descartadas: number;
  esperando: number;
  /** Las que mandó sin que nadie las revisara. */
  solas: number;
  /** % de las que salieron tal cual, solo con bastantes revisadas. */
  pctSinCambios: number | null;
  /** Clientes que escribieron por primera vez en el tramo. */
  primera: { nuevos: number; contestados: number; enUnaHora: number; mediana: number | null; masLenta: number | null; sinRespuesta: string[] };
  /** Chats en que escribieron de noche, de madrugada o en domingo (uno por chat y día), y cuántos contestó en la hora. */
  fuera: { veces: number; contestadas: number };
}

/** Con menos contestados, una mediana engaña: se dice cuántos en la primera hora. */
const MINIMO_CONTESTADOS = 5;
const HORA = 60 * 60_000;
const salio = (m: MensajeCorto) => (m.estado_borrador === null || m.estado_borrador === "aprobado" || m.estado_borrador === "corregido") && m.estado_entrega !== "fallido";
/** Domingo, antes de las 7 a. m. o desde las 7 p. m., en la zona del corredor. */
function fueraDeHora(instante: Date, zona: string): boolean {
  const minutos = minutosLocales(instante, zona);
  return fechaLocal(instante, zona).diaSemana === 0 || minutos < 7 * 60 || minutos >= 19 * 60;
}

/**
 * `mensajes`: los de clientes (nunca los del chat del propio corredor), con unos días de más al final para alcanzar a ver la
 * respuesta de los que escribieron el último día.
 */
export function cuentasDeLaAsistente(d: { mensajes: MensajeCorto[]; chats: ChatCorto[]; tramo: Tramo; zona: string }): CuentasAsistente {
  const { tramo, zona } = d;
  const enTiempo = (m: MensajeCorto) => enTramo(m.created_at, tramo);
  const suyos = d.mensajes.filter((m) => m.autor === "asistente" && m.direccion === "saliente" && enTiempo(m));
  // Lo que WhatsApp no entregó no se cuenta como revisado, igual que en Ajustes y en Cerebro de IA: el cliente nunca lo leyó.
  const con = (estado: string) => suyos.filter((m) => m.estado_borrador === estado && m.estado_entrega !== "fallido").length;
  const [sinCambios, corregidas, descartadas] = [con("aprobado"), con("corregido"), con("descartado")];
  const revisadas = sinCambios + corregidas + descartadas;

  const reales = d.mensajes.filter(salio).sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  const porChat = new Map<string, MensajeCorto[]>();
  for (const m of reales) {
    const chat = porChat.get(m.conversacion_id);
    if (chat) chat.push(m);
    else porChat.set(m.conversacion_id, [m]);
  }

  // La primera vez de cada cliente, aunque tenga dos chats.
  const nuevos = new Map<string, { desde: number; chats: string[] }>();
  for (const c of d.chats) {
    if (!c.primero) continue;
    const cuando = Date.parse(c.primero);
    const ya = nuevos.get(c.contacto_id);
    nuevos.set(c.contacto_id, { desde: Math.min(cuando, ya?.desde ?? cuando), chats: [...(ya?.chats ?? []), c.id] });
  }
  const demoras: number[] = [];
  const sinRespuesta: string[] = [];
  for (const [contacto, { desde, chats }] of nuevos) {
    if (desde < tramo.desde.getTime() || desde >= tramo.hasta.getTime()) continue;
    const respuestas = chats.flatMap((id) => porChat.get(id) ?? []).filter((m) => m.direccion === "saliente" && m.autor !== "sistema" && Date.parse(m.created_at) > desde);
    if (respuestas.length) demoras.push(Math.min(...respuestas.map((m) => Date.parse(m.created_at))) - desde);
    else sinRespuesta.push(contacto);
  }

  let veces = 0;
  let contestadas = 0;
  for (const mensajes of porChat.values()) {
    const dias = new Set<string>();
    for (const m of mensajes) {
      if (m.direccion !== "entrante" || !enTiempo(m)) continue;
      const cuando = new Date(m.created_at);
      const dia = fechaIso(fechaLocal(cuando, zona));
      if (dias.has(dia) || !fueraDeHora(cuando, zona)) continue;
      dias.add(dia);
      veces++;
      const t0 = cuando.getTime();
      if (mensajes.some((x) => x.direccion === "saliente" && x.autor === "asistente" && Date.parse(x.created_at) > t0 && Date.parse(x.created_at) <= t0 + HORA)) contestadas++;
    }
  }

  const minutos = demoras.map((ms) => ms / 60_000);
  return {
    enviados: suyos.filter(salio).length,
    recibidos: reales.filter((m) => m.direccion === "entrante" && enTiempo(m)).length,
    sinCambios,
    corregidas,
    descartadas,
    esperando: con("pendiente"),
    solas: suyos.filter((m) => m.estado_borrador === null && salio(m)).length,
    pctSinCambios: revisadas >= MINIMO_REVISADAS ? Math.round((sinCambios / revisadas) * 100) : null,
    primera: {
      nuevos: demoras.length + sinRespuesta.length,
      contestados: demoras.length,
      enUnaHora: demoras.filter((ms) => ms <= HORA).length,
      mediana: demoras.length >= MINIMO_CONTESTADOS ? Math.round(delMedio(minutos)) : null,
      masLenta: minutos.length ? Math.round(Math.max(...minutos)) : null,
      sinRespuesta,
    },
    fuera: { veces, contestadas },
  };
}

export function fraseAsistente(a: CuentasAsistente, nombre: string): string | null {
  if (a.pctSinCambios === null) return null;
  const deDiez = Math.round(a.pctSinCambios / 10);
  if (deDiez === 10) return `Casi todo lo que escribió ${nombre} salió sin cambios.`;
  return `De cada 10 respuestas de ${nombre} que revisaste, ${deDiez} ${deDiez === 1 ? "salió" : "salieron"} sin cambios.`;
}

// --- Las casas ----------------------------------------------------------------------------------------------------

type CasaConRitmo = Pick<Casa, "id" | "titulo" | "operacion" | "enOferta" | "ritmo" | "movimiento" | "interesados" | "ofertas" | "visitas">;

const visitasDe = (c: CasaConRitmo) => c.visitas.hechas30 + c.visitas.vienen;

/** Las que más visitas tienen (las de los últimos 30 días y las que vienen) y las que llevan más tiempo quietas. */
export function movidasYQuietas<T extends CasaConRitmo>(casas: T[], tipo: Tipo): { movidas: T[]; quietas: T[]; enOferta: number } {
  const suyas = casas.filter((c) => c.enOferta && (tipo === "todos" || (c.operacion === "alquiler") === (tipo === "alquileres")));
  return {
    movidas: suyas.filter((c) => visitasDe(c) > 0 || c.ofertas.length > 0).sort((a, b) => visitasDe(b) - visitasDe(a) || b.ofertas.length - a.ofertas.length || b.interesados.length - a.interesados.length || a.titulo.localeCompare(b.titulo, "es")),
    quietas: suyas.filter((c) => c.ritmo === "fria").sort((a, b) => b.movimiento.dias - a.movimiento.dias),
    enOferta: suyas.length,
  };
}

/** "3 visitas en 30 días, 2 por venir y 1 oferta". */
export function loQuePasaCon(c: CasaConRitmo): string {
  const partes = [
    c.visitas.hechas30 > 0 && `${cuantos(c.visitas.hechas30, "visita", "visitas")} en 30 días`,
    c.visitas.vienen > 0 && `${c.visitas.vienen} por venir`,
    c.ofertas.length > 0 && cuantos(c.ofertas.length, "oferta", "ofertas"),
    c.interesados.length > 0 && cuantos(c.interesados.length, "interesado", "interesados"),
  ].filter((x): x is string => !!x);
  return enLista(partes);
}

// --- Para el contador ---------------------------------------------------------------------------------------------

/** Excel en español lee «3400,5» como número y «3400.5» como otra cosa. */
const cifra = (n: number | null): CeldaExcel => (n === null ? null : String(n).replace(".", ","));

export function cierresParaExcel(filas: FilaCierre[], zona: string): { titulos: string[]; filas: CeldaExcel[][] } {
  const fecha = (iso: string) => {
    const f = fechaLocal(new Date(iso), zona);
    return `${String(f.dia).padStart(2, "0")}/${String(f.mes).padStart(2, "0")}/${f.anio}`;
  };
  return {
    titulos: ["Fecha", "Cliente", "Teléfono", "Casa", "Código", "Venta o alquiler", "Moneda", "Precio de lista (hoy)", "Precio final", "Diferencia %", "Comisión anotada", "Comisión %", "Días hasta cerrar", "De dónde vino"],
    filas: filas.map((f) => [
      fecha(f.fecha),
      f.cliente.nombre,
      telefonoBonito(f.cliente.telefono),
      f.casa?.titulo,
      f.casa?.codigo,
      f.operacion === "venta" ? "Venta" : "Alquiler",
      f.moneda === "USD" ? "Dólares" : "Colones",
      cifra(f.lista),
      cifra(f.precio),
      cifra(f.diferencia),
      cifra(f.comision),
      cifra(f.comisionPct),
      f.dias,
      nombreOrigen(f.cliente),
    ]),
  };
}

export const nombreOrigen = (c: Pick<Cliente, "origen">) => NOMBRE_ORIGEN[c.origen ?? "otro"] ?? NOMBRE_ORIGEN.otro!;

interface TotalDeCierres {
  moneda: Moneda;
  cierres: number;
  vendido: number;
  rentas: number;
  comision: number;
  sinComision: number;
}
/** Cuántos renglones de cada moneda y cuánto suman, para el pie de los cierres. */
export function totalesDeCierres(filas: FilaCierre[]): TotalDeCierres[] {
  return MONEDAS.flatMap((moneda) => {
    const suyas = filas.filter((f) => f.moneda === moneda);
    if (!suyas.length) return [];
    const suma = (operacion: "venta" | "alquiler") => suyas.reduce((n, f) => n + (f.operacion === operacion ? (f.precio ?? 0) : 0), 0);
    return [{ moneda, cierres: suyas.length, vendido: suma("venta"), rentas: suma("alquiler"), comision: suyas.reduce((n, f) => n + (f.comision ?? 0), 0), sinComision: suyas.filter((f) => f.comision === null).length }];
  });
}

/** Lo que va después de la comisión: "3 cierres", "$620.000 vendidos", "$3.400 al mes en alquileres". */
export const detalleDelTotal = (t: TotalDeCierres): string[] =>
  [
    cuantos(t.cierres, "cierre", "cierres"),
    t.vendido > 0 && `${montoExacto(t.vendido, t.moneda)} vendidos`,
    t.rentas > 0 && `${montoExacto(t.rentas, t.moneda)} al mes en alquileres`,
    t.comision > 0 && t.sinComision > 0 && `${t.sinComision} sin comisión anotada`,
  ].filter((x): x is string => !!x);

/** El primer cliente o el primer cierre, para decir desde cuándo hay datos. */
export const loMasViejo = (clientes: Cliente[]): string | null =>
  clientes.reduce<string | null>((viejo, c) => [c.created_at, fechaCierre(c)].reduce<string | null>((a, b) => (b && (!a || Date.parse(b) < Date.parse(a)) ? b : a), viejo), null);
