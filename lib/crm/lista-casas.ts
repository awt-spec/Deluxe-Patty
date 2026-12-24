import { diasEntreFechas, fechaIso, fechaLocal } from "../agenda/tiempo";
import { direccionDe } from "../anuncios/pantalla";
import { enLista, textoBanos } from "../formato";
import { haceDias } from "../panel/atencion-reglas";
import { ETIQUETA_ESTADO, ETIQUETA_TIPO } from "../panel/formularios";
import { comparar, miles, paraBuscar } from "../panel/formato-panel";
import { listaExcel, type CeldaExcel } from "../panel/lista-excel";
import type { EstadoCasa } from "../sitio/casa-del-sitio";
import { DIAS_FRIA, GRUPOS_CASAS, metrosDe, type Casa, type GrupoCasas, type TotalesCasas, type VisitaCorta } from "./casas";
import { cuandoEs, diasDesde, type Frase } from "./casas-reglas";
import { montoClaro, porcentaje } from "./contable";
import { hayMonto, monedaDe, montoExacto, sumar, type Moneda, type Montos } from "./dinero";
import { porMoneda, sinPartirHora } from "./lista-clientes";

// La lista de Mis casas: qué pide la dirección, qué casas pasan, en qué orden salen, qué dice cada columna, cuánto suman y qué lleva el
// archivo de Excel. La cuenta de cada casa viene hecha de casas.ts; aquí solo se arma para verla. Puro.

// ---- Lo que se elige y cómo va en la dirección

export const PESTANAS = [
  { ver: "oferta", nombre: "En oferta" },
  { ver: "cerradas", nombre: "Vendidas y alquiladas" },
  { ver: "pausadas", nombre: "Pausadas" },
  { ver: "todas", nombre: "Todas" },
] as const;
export type VerCasas = (typeof PESTANAS)[number]["ver"];

export type Atender = GrupoCasas | "ubicacion";
/** Lo que pide atención y en qué pestaña están esas casas. */
export const POR_ATENDER: { id: Atender; nombre: string; en: VerCasas; es: (c: Casa, porUbicar: ReadonlySet<string>) => boolean }[] = [
  ...GRUPOS_CASAS.map((g) => ({ ...g, en: g.id === "cierre" ? ("cerradas" as const) : ("oferta" as const) })),
  { id: "ubicacion", nombre: "Ubicación por confirmar", en: "todas", es: (c, porUbicar) => porUbicar.has(c.id) },
];

export const ORDENES_CASAS = [
  { orden: "", nombre: "Lo que toca primero" },
  { orden: "precio", nombre: "Precio, del más alto" },
  { orden: "precio-bajo", nombre: "Precio, del más bajo" },
  { orden: "dias", nombre: "Las que llevan más días" },
  { orden: "interesados", nombre: "Con más interesados" },
  { orden: "zona", nombre: "Por zona" },
  { orden: "cambio", nombre: "Las últimas que cambiaste" },
] as const;
export type OrdenCasas = (typeof ORDENES_CASAS)[number]["orden"];

export type VistaCasas = "fichas" | "tabla";
/** Recuerda con cuál de las dos vistas se quedó la última vez. */
export const COOKIE_VISTA_CASAS = "casas_vista";
/** «3 cuartos o más». */
export const CUARTOS = ["1", "2", "3", "4", "5"] as const;

export interface ElegidoCasas {
  /** Vacío: En oferta, y al buscar, todas. */
  ver: VerCasas | "";
  atender: Atender | "";
  operacion: Casa["operacion"] | "";
  zona: string;
  tipo: string;
  /** El precio, desde y hasta, en esa moneda: nunca se convierte. */
  moneda: Moneda;
  desde: number | null;
  hasta: number | null;
  cuartos: number | null;
  orden: OrdenCasas;
  q: string;
  /** Cuál de las ubicaciones por confirmar se está preguntando. */
  u: number;
  /** null: la que se usó la última vez. */
  vista: VistaCasas | null;
}

/** Sin nada elegido. */
export const SIN_FILTROS = { ver: "", atender: "", operacion: "", zona: "", tipo: "", moneda: "USD", desde: null, hasta: null, cuartos: null, q: "", u: 0 } as const satisfies Omit<ElegidoCasas, "orden" | "vista">;

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const estaEn = <T extends string>(lista: readonly T[], v: string | null): T | null => lista.find((x) => x === v) ?? null;
const positivo = (v: string | null) => (v && /^\d{1,12}$/.test(v) && Number(v) > 0 ? Number(v) : null);

/** Lo que pide la dirección. Las viejas (`?ver=alquiler`, `?u=1`) siguen valiendo. */
export function leerDireccionCasas(p: { get(clave: string): string | null }): ElegidoCasas {
  const ver = p.get("ver");
  const deAntes = estaEn(["venta", "alquiler"] as const, ver);
  const atender = estaEn(POR_ATENDER.map((g) => g.id), p.get("atender"));
  return {
    ver: atender ? "" : (estaEn(PESTANAS.map((x) => x.ver), ver) ?? (deAntes ? "oferta" : "")),
    atender: atender ?? (p.get("u") !== null && !ver ? "ubicacion" : ""),
    operacion: estaEn(["venta", "alquiler"] as const, p.get("operacion")) ?? deAntes ?? "",
    zona: p.get("zona")?.trim() ?? "",
    tipo: p.get("tipo")?.trim() ?? "",
    moneda: monedaDe(p.get("moneda")),
    desde: positivo(p.get("desde")),
    hasta: positivo(p.get("hasta")),
    cuartos: positivo(estaEn(CUARTOS, p.get("cuartos"))),
    orden: estaEn(ORDENES_CASAS.map((o) => o.orden), p.get("orden")) ?? "",
    q: p.get("q")?.trim() ?? "",
    u: Math.max(0, Math.trunc(Number(p.get("u")) || 0)),
    vista: estaEn(["fichas", "tabla"] as const, p.get("vista")),
  };
}

/** De cuántas en cuántas van las fichas: con 300 casas, dibujarlas todas de una vez se siente en el teléfono. */
export const FICHAS_POR_VEZ = 30;
/** Cuántas se piden con «Ver más»: la misma clave que escribe la tabla del kit, con el prefijo `t-` de esta pantalla. */
const HASTA = "t-hasta";
/** Cuántas fichas se ven: las primeras o, al volver de una casa, las que ya se habían pedido. */
export const cuantasFichas = (p: { get(clave: string): string | null }): number => Math.max(FICHAS_POR_VEZ, positivo(p.get(HASTA)) ?? 0);
/** La dirección con más fichas a la vista. */
export function direccionConMasFichas(actual: string): string {
  const p = new URLSearchParams(actual);
  p.set(HASTA, String(cuantasFichas(p) + FICHAS_POR_VEZ));
  return `/panel/propiedades?${p}`;
}

/** La dirección con esos cambios. Lo demás (el orden de los títulos de la tabla) se queda; con otras casas en la lista se empieza por las primeras. */
export function direccionConCasas(actual: string, cambios: Partial<ElegidoCasas>): string {
  const p = new URLSearchParams(actual);
  if (Object.keys(cambios).some((k) => k !== "vista" && k !== "u")) p.delete(HASTA);
  const e = { ...leerDireccionCasas(p), ...cambios };
  // La pestaña y lo que pide atención son el mismo lugar: una reemplaza a la otra.
  if (cambios.atender) e.ver = "";
  else if (cambios.ver !== undefined) e.atender = "";
  const conPrecio = e.desde !== null || e.hasta !== null;
  const escrito: Record<keyof ElegidoCasas, string> = {
    ver: e.ver,
    atender: e.atender,
    operacion: e.operacion,
    zona: e.zona,
    tipo: e.tipo,
    moneda: conPrecio && e.moneda === "CRC" ? "CRC" : "",
    desde: String(e.desde ?? ""),
    hasta: String(e.hasta ?? ""),
    cuartos: String(e.cuartos ?? ""),
    orden: e.orden,
    q: e.q,
    u: e.atender === "ubicacion" && e.u > 0 ? String(e.u) : "",
    vista: e.vista ?? "",
  };
  for (const [k, v] of Object.entries(escrito)) {
    if (v) p.set(k, v);
    else p.delete(k);
  }
  return `/panel/propiedades${p.size ? `?${p}` : ""}`;
}

/** La pestaña que queda marcada. Al buscar sin elegir una se mira en todas: una vendida también aparece. */
export function pestanaDe(e: Pick<ElegidoCasas, "ver" | "atender" | "q">): VerCasas {
  if (e.atender) return POR_ATENDER.find((g) => g.id === e.atender)!.en;
  return e.ver || (e.q.trim() ? "todas" : "oferta");
}

// ---- Qué casas pasan

export const cerrada = (c: Pick<Casa, "estado">) => c.estado === "vendida" || c.estado === "alquilada";
export const enPestana = (c: Casa, ver: VerCasas): boolean => (ver === "oferta" ? c.enOferta : ver === "cerradas" ? cerrada(c) : ver === "pausadas" ? c.estado === "inactiva" : true);

export const tipoDe = (tipo: string): string => (tipo === "otro" ? "Propiedad" : (ETIQUETA_TIPO[tipo as keyof typeof ETIQUETA_TIPO] ?? "Propiedad"));
/** Con qué se busca: la casa, dónde queda y las personas que están con ella. */
export const textoParaBuscar = (c: Casa): string =>
  paraBuscar(
    [c.titulo, c.codigo, c.zona, c.canton, tipoDe(c.tipo), c.operacion, c.cierre?.cliente, c.reserva?.cliente, c.dueno?.nombre, ...c.interesados.map((x) => x.nombre)].filter(Boolean).join(" "),
  );

/** Las zonas se comparan sin tildes ni mayúsculas: «Escazu» y «Escazú» son la misma. */
const mismaZona = (a: string | null, b: string) => paraBuscar(a ?? "") === paraBuscar(b);

/** Escrito al revés («de 300 mil a 200 mil») se entiende igual. */
const enOrden = ({ desde, hasta }: Pick<ElegidoCasas, "desde" | "hasta">) => (desde !== null && hasta !== null && desde > hasta ? { desde: hasta, hasta: desde } : { desde, hasta });
/** «$200.000 a $500.000»; null sin precio elegido. */
export function precioElegido(e: Pick<ElegidoCasas, "moneda" | "desde" | "hasta">): string | null {
  const { desde, hasta } = enOrden(e);
  if (desde !== null && hasta !== null) return `${montoClaro(desde, e.moneda)} a ${montoClaro(hasta, e.moneda)}`;
  return desde !== null ? `Desde ${montoClaro(desde, e.moneda)}` : hasta !== null ? `Hasta ${montoClaro(hasta, e.moneda)}` : null;
}

/** Todo menos la pestaña y la búsqueda. Una casa sin precio o en la otra moneda no entra en un filtro de precio. */
export function pasaFiltros(c: Casa, e: Pick<ElegidoCasas, "operacion" | "zona" | "tipo" | "moneda" | "desde" | "hasta" | "cuartos">): boolean {
  if (e.operacion && c.operacion !== e.operacion) return false;
  if (e.tipo && c.tipo !== e.tipo) return false;
  if (e.zona && !mismaZona(c.zona, e.zona)) return false;
  if (e.cuartos !== null && (c.habitaciones ?? 0) < e.cuartos) return false;
  const { desde, hasta } = enOrden(e);
  if (desde === null && hasta === null) return true;
  return c.precio !== null && c.moneda === e.moneda && c.precio >= (desde ?? 0) && c.precio <= (hasta ?? Infinity);
}

export const enAtencion = (c: Casa, atender: Atender, porUbicar: ReadonlySet<string>): boolean => POR_ATENDER.find((g) => g.id === atender)!.es(c, porUbicar);

/** Qué tienen esas casas, en pocas palabras: cuántas ofertas esperan, cuántos anuncios se vencieron, qué es lo que más falta. */
function pistaDe(id: Atender, suyas: Casa[]): string {
  switch (id) {
    case "oferta": {
      const esperan = suyas.filter((c) => c.ofertas.some((o) => o.pendiente)).length;
      return esperan ? `${esperan} por contestar` : "Ya contestadas";
    }
    case "fria":
      return `${DIAS_FRIA} días sin visitas`;
    case "anuncio": {
      // Lo que más urge de ellos; si a todas les falta, eso ya lo dice el nombre.
      const [vencidos, listos, pausados] = (["vencido", "preparado", "pausado"] as const).map((s) => suyas.filter((c) => c.anuncio.situacion === s).length) as [number, number, number];
      return vencidos ? plural(vencidos, "vencido", "vencidos") : listos ? `${listos} por publicar` : pausados ? plural(pausados, "pausado", "pausados") : suyas.length === 1 ? "Prepáralo" : "Prepáralos";
    }
    case "falta": {
      // Lo que más se repite primero; a la par, en el orden de importancia de cada casa.
      const veces = new Map<string, number>();
      for (const f of suyas.flatMap((c) => c.falta).map(queFalta)) veces.set(f, (veces.get(f) ?? 0) + 1);
      return conMayuscula([...veces].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([f]) => f).join(" o "));
    }
    case "reserva":
      return "Anota por quién";
    case "cierre":
      return "Anota a quién";
    case "ubicacion":
      return "Contéstala aquí";
  }
}
const queFalta = (f: string) => (/fotos?/i.test(f) ? "fotos" : f.replace(/^(Sin|Faltan los) /, "").replace(/^Descripción.*/, "descripción"));

export interface Pendiente {
  id: Atender;
  nombre: string;
  n: number;
  pista: string;
}
/** Cuántas casas pide atender cada cosa; solo las que no están en cero. */
export const contarAtencion = (casas: Casa[], porUbicar: ReadonlySet<string>): Pendiente[] =>
  POR_ATENDER.flatMap((g) => {
    const suyas = casas.filter((c) => g.es(c, porUbicar));
    return suyas.length ? [{ id: g.id, nombre: g.nombre, n: suyas.length, pista: pistaDe(g.id, suyas) }] : [];
  });

/** Cada zona una vez, con cuántas casas tiene, en orden alfabético. */
export function opcionesDe(casas: Casa[], de: (c: Casa) => string | null): { valor: string; n: number }[] {
  const vistas = new Map<string, { valor: string; n: number }>();
  for (const c of casas) {
    const valor = de(c)?.trim();
    if (!valor) continue;
    const clave = paraBuscar(valor);
    const suya = vistas.get(clave);
    if (suya) suya.n++;
    else vistas.set(clave, { valor, n: 1 });
  }
  return [...vistas.values()].sort((a, b) => a.valor.localeCompare(b.valor, "es"));
}

// ---- En qué orden

/** Las ventas antes que las rentas y los dólares antes que los colones: una moneda nunca queda en medio de la otra. */
const claveDinero = (monto: number | null | undefined, moneda: Moneda, alMes: boolean) =>
  monto === null || monto === undefined ? null : ((alMes ? 0 : 2) + (moneda === "USD" ? 1 : 0)) * 1e12 + monto;
export const clavePrecio = (c: Casa) => claveDinero(c.precio, c.moneda, c.operacion === "alquiler");

const ANUNCIO_URGE = ["vencido", "ninguno", "pausado", "preparado", "por_vencer", "solo_enlace", "publicado"];
const ESTADO_VA: EstadoCasa[] = ["activa", "reservada", "inactiva", "vendida", "alquilada"];

/** Con qué se ordena cada columna de la tabla. */
export function clavesDeOrden(c: Casa): Record<string, string | number | null> {
  const [oferta] = c.mejoresOfertas;
  return {
    casa: c.titulo,
    precio: clavePrecio(c),
    medidas: metrosDe(c),
    estado: ESTADO_VA.indexOf(c.estado),
    dias: diasDe(c)?.n ?? null,
    interesados: c.interesados.length || null,
    visitas: c.visitas.proxima ? Date.parse(c.visitas.proxima.inicio) : null,
    oferta: oferta ? claveDinero(oferta.monto, oferta.moneda, c.operacion === "alquiler") : null,
    anuncio: ANUNCIO_URGE.indexOf(c.anuncio.situacion) * 1000 + Math.min(999, Math.max(0, c.anuncio.faltan ?? 0)),
    falta: c.falta.length || null,
    cliente: c.cierre?.cliente ?? null,
    final: c.cierre ? claveDinero(c.cierre.precio, c.cierre.moneda, c.operacion === "alquiler") : null,
    cerro: c.cierre ? Date.parse(c.cierre.fecha) : null,
    comision: c.cierre?.comision ? claveDinero(c.cierre.comision, c.cierre.moneda, false) : null,
    tardo: c.cierre?.dias ?? null,
    pausa: c.pausa?.motivo ?? null,
    desde: c.pausa?.desde ?? null,
  };
}

/** Sin orden elegido, lo que toca primero: así vienen de casas-datos.ts. */
export function ordenarCasasPor(casas: Casa[], orden: OrdenCasas): Casa[] {
  const por = (clave: (c: Casa) => string | number | null, direccion: "asc" | "desc") => [...casas].sort((a, b) => comparar(clave(a), clave(b), direccion));
  switch (orden) {
    case "precio":
      return por(clavePrecio, "desc");
    case "precio-bajo":
      // Del más bajo, pero todavía las ventas antes que las rentas y los dólares antes que los colones.
      return por((c) => (c.precio === null ? null : ((c.operacion === "alquiler" ? 2 : 0) + (c.moneda === "USD" ? 0 : 1)) * 1e12 + c.precio), "asc");
    case "dias":
      return por((c) => diasDe(c)?.n ?? null, "desc");
    case "interesados":
      return por((c) => c.interesados.length || null, "desc");
    case "zona":
      return por((c) => c.zona, "asc");
    case "cambio":
      return por((c) => Date.parse(c.updated_at), "desc");
    default:
      return casas;
  }
}

// ---- Qué dice cada cosa

export const TONO_ESTADO = { activa: "verde", reservada: "ambar", inactiva: "gris", vendida: "azul", alquilada: "azul" } as const satisfies Record<EstadoCasa, string>;
export const nombreEstado = (estado: EstadoCasa): string => (estado === "activa" ? "Disponible" : ETIQUETA_ESTADO[estado]);

export const cuantasCasas = (n: number) => plural(n, "casa", "casas");

/** "$1.200.000 en venta" se dice una vez; lo de cada mes, siempre. null: todavía no tiene precio. */
export const precioDe = (c: Pick<Casa, "precio" | "moneda" | "operacion">): { monto: string; alMes: boolean } | null =>
  c.precio === null ? null : { monto: montoClaro(c.precio, c.moneda), alMes: c.operacion === "alquiler" };

/** Un número y su palabra no se separan al partirse el renglón. */
const juntos = (t: string) => t.replace(/ (?=cuarto|baño|m²)/g, "\u00a0");
/** Lo que se vive y lo que mide: dos renglones en la tabla, uno en la ficha. `corta`, donde los baños ya no caben. */
export function medidasCortas(c: Pick<Casa, "tipo" | "habitaciones" | "banos" | "m2_construccion" | "m2_terreno">): { cuartos: string | null; metros: string | null; corta: string | null } {
  const habitaciones = c.habitaciones ? juntos(plural(c.habitaciones, "cuarto", "cuartos")) : null;
  const banos = c.banos ? juntos(textoBanos(c.banos)) : null;
  // En un lote o una finca manda el terreno; en lo demás, lo construido. Si falta esa medida, sirve la otra y se dice cuál es.
  const deTerreno = ["lote", "finca"].includes(c.tipo) ? c.m2_terreno !== null : c.m2_construccion === null;
  const n = deTerreno ? c.m2_terreno : c.m2_construccion;
  const metros = n === null ? null : juntos(`${miles(n, Number.isInteger(n) ? 0 : 1)} m²${deTerreno ? " de terreno" : ""}`);
  const unir = (...partes: (string | null)[]) => partes.filter(Boolean).join(" · ") || null;
  return { cuartos: unir(habitaciones, banos), metros, corta: unir(habitaciones ?? banos, metros) };
}

const dondeQueda = (c: Casa) => c.zona ?? c.canton ?? "Sin zona";
/** "Escazú · 3 cuartos · 2½ baños · 210 m²". */
export const datosEnUnaLinea = (c: Casa): string => {
  const { cuartos, metros } = medidasCortas(c);
  return [dondeQueda(c), cuartos, metros].filter(Boolean).join(" · ");
};
/** "Escazú · 3 cuartos · 210 m²", para el renglón del teléfono. */
export const datosCortos = (c: Casa): string => [dondeQueda(c), medidasCortas(c).corta].filter(Boolean).join(" · ");

/**
 * Cuántos días lleva y de dónde se cuentan, que va siempre al lado porque no es «en venta desde»: los del anuncio, los que tiene en el
 * panel o, si ya cerró, los que tardó. null: se vendió y no se anotó cuándo.
 */
export function diasDe(c: Casa): { n: number; de: string } | null {
  if (cerrada(c)) return c.cierre && { n: c.cierre.dias, de: "en cerrar" };
  if (c.publicada.fuente === "panel") return { n: c.publicada.dias, de: "en el panel" };
  return { n: c.publicada.dias, de: ["publicado", "por_vencer", "vencido"].includes(c.anuncio.situacion) ? "anunciada" : "desde que se publicó" };
}

export interface Hoy {
  zona: string;
  /** Hoy en la zona del corredor, AAAA-MM-DD. */
  hoy: string;
}
export const hoyEn = (ahora: Date, zona: string): Hoy => ({ zona, hoy: fechaIso(fechaLocal(ahora, zona)) });

const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "set", "oct", "nov", "dic"];
/** "14 ago" y, si no fue este año, "14 ago 2025". */
export const fechaChica = (dia: string, hoy: string): string => `${Number(dia.slice(8, 10))} ${MES[Number(dia.slice(5, 7)) - 1]}${dia.slice(0, 4) === hoy.slice(0, 4) ? "" : ` ${dia.slice(0, 4)}`}`;
/** Lo que no se debe partir en dos renglones: «el 9» en uno y «dic» en otro. */
const junto = (t: string): string => t.replaceAll(" ", "\u00a0");
/** La misma, dentro de una frase. */
const fechaJunta = (dia: string, hoy: string): string => junto(fechaChica(dia, hoy));
export const diaDe = (iso: string, zona: string): string => fechaIso(fechaLocal(new Date(iso), zona));

const conMayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** Más allá de mañana, la fecha corta: «lunes 28 de diciembre, 10:00 a. m.» no cabe en una columna. */
function cuandoCorto(v: VisitaCorta, x: Hoy): string {
  const { dias, texto } = cuandoEs(v, x);
  if (dias <= 1) return sinPartirHora(texto);
  return `${fechaJunta(diaDe(v.inicio, x.zona), x.hoy)}, ${sinPartirHora(texto.slice(texto.lastIndexOf(",") + 2))}`;
}

export interface VisitaEnLista {
  texto: string;
  /** Con quién, y cuántas más. */
  detalle: string | null;
  tono: "ambar" | "morado" | null;
  visita: string | null;
}
/** La que viene y la que falta anotar o, si no hay, la última que se hizo. Vacío si nadie la ha visto. */
export function visitasDe(c: Casa, x: Hoy): VisitaEnLista[] {
  const { proxima, ultima, porAnotar, sinAnotar, vienen, hechas } = c.visitas;
  const van: VisitaEnLista[] = [];
  if (proxima) van.push({ texto: conMayuscula(cuandoCorto(proxima, x)), detalle: vienen > 1 ? `${proxima.cliente} y ${vienen - 1} más` : proxima.cliente, tono: "morado", visita: proxima.id });
  if (porAnotar) {
    const fue = haceDias(diasDesde(porAnotar.inicio, x));
    van.push({ texto: sinAnotar > 1 ? `Faltan ${sinAnotar} por anotar` : `Anota la de ${fue}`, detalle: sinAnotar > 1 ? `la última, ${fue}` : porAnotar.cliente, tono: "ambar", visita: porAnotar.id });
  }
  if (!van.length && ultima) van.push({ texto: plural(hechas, "hecha", "hechas"), detalle: `la última, ${haceDias(diasDesde(ultima.inicio, x))}`, tono: null, visita: null });
  return van;
}

/** Quiénes la quieren y, si nadie, a cuántos les podría servir. */
export function interesDe(c: Casa): { n: number; quienes: string | null; todos: string | null; leSirve: number } {
  const nombres = c.interesados.map((x) => x.nombre);
  const leSirve = c.enOferta ? (c.sirve.sinProponer ?? 0) : 0;
  if (!nombres.length) return { n: 0, quienes: null, todos: null, leSirve };
  return { n: nombres.length, quienes: nombres.length > 2 ? `${nombres[0]} y ${nombres.length - 1} más` : enLista(nombres), todos: enLista(nombres), leSirve };
}

/** "Solo 4 fotos" y "2 cosas más": lo primero que le falta y cuánto queda. `cada`: una por una, sin los consejos. null si está completa. */
export function faltaCorta(c: Casa): { primero: string; mas: string | null; todo: string; cada: string[] } | null {
  const [primero, ...mas] = c.falta;
  if (!primero) return null;
  return { primero: sinConsejo(primero), mas: mas.length ? `y ${plural(mas.length, "cosa", "cosas")} más` : null, todo: enSeguida(c.falta).join(", "), cada: c.falta.map(sinConsejo) };
}
/** Para ponerlas en una frase: solo la primera empieza con mayúscula. */
const enSeguida = (partes: string[]) => partes.map((p, i) => (i ? p.charAt(0).toLowerCase() + p.slice(1) : p));
/** "Solo 4 fotos (mejor 6 o más)": el consejo se da al completarla. */
const sinConsejo = (t: string) => t.replace(/ \(mejor \d+ o más\)/, "");

/** "12 % menos" al lado del monto. null si no se puede comparar. */
export function contraLaLista(pctDelPrecio: number | null): string | null {
  if (pctDelPrecio === null) return null;
  const dif = Math.round((100 - pctDelPrecio) * 10) / 10;
  return dif === 0 ? "lo que pide" : `${porcentaje(Math.abs(dif))} ${dif > 0 ? "menos" : "más"}`;
}

/** Lo que bajó del precio de lista al cerrar. */
export function rebajaEnTexto(rebaja: number | null): string | null {
  if (rebaja === null) return null;
  return rebaja === 0 ? "el de lista" : `${porcentaje(Math.abs(rebaja))} ${rebaja > 0 ? "menos" : "más"}`;
}

/** Cómo va el anuncio, con la fecha corta para que quepa en su columna. Ni la fecha ni «2 días» se parten en dos renglones. */
export function anuncioCorto({ anuncio }: Pick<Casa, "anuncio">, x: Hoy): string {
  const { situacion, vence_en, texto } = anuncio;
  if (!vence_en || (situacion !== "publicado" && situacion !== "vencido")) return texto.replace(/(\d) (?=\p{L})/gu, "$1\u00a0");
  return `${situacion === "vencido" && vence_en < x.hoy ? "Venció" : "Vence"} el ${fechaJunta(vence_en, x.hoy)}`;
}

export const TONO_ANUNCIO = { publicado: "verde", por_vencer: "ambar", vencido: "rojo", pausado: "gris", preparado: "gris", solo_enlace: "verde", ninguno: "gris" } as const satisfies Record<Casa["anuncio"]["situacion"], string>;
/** Adónde lleva el anuncio de esa casa: su página (o la guía, si falta publicarlo), el de Encuentra24 si se publicó sin pasar por el panel, o preparar uno. */
export const rutaDelAnuncio = ({ id, anuncio }: Pick<Casa, "id" | "anuncio">): string =>
  anuncio.id ? `/panel/anuncios/${anuncio.id}${anuncio.situacion === "preparado" ? "/publicar" : ""}` : anuncio.situacion === "solo_enlace" && anuncio.url ? anuncio.url : `/panel/anuncios?preparar=${id}`;

/** Por qué está pausada; si no se dijo, se dice. */
export const motivoDePausa = (c: Casa): string => c.pausa?.motivo ?? "No anotaste por qué";

/** Lo que quedó abierto en una pausada: visitas en la agenda y gente que la quería. */
export function quedoAbierto(c: Casa): string | null {
  const partes = [c.visitas.vienen && plural(c.visitas.vienen, "visita por venir", "visitas por venir"), c.interesados.length && plural(c.interesados.length, "interesado", "interesados")].filter(Boolean);
  return partes.join(" · ") || null;
}

export interface NumeroDeCasa {
  valor: string;
  nombre: string;
  /** En el teléfono van los tres en un renglón: más corto, o nada. */
  tel: string | null;
}
export interface EnFicha {
  /** En cuánto se ofrece o en cuánto cerró. null: sin precio. */
  precio: { monto: string; alMes: boolean } | null;
  /** El de lista, si cerró en otro. */
  lista: string | null;
  linea: LineaDeCasa;
  numeros: NumeroDeCasa[];
}
/** Una visita que viene va en su color, el mismo de la agenda. */
export interface LineaDeCasa {
  texto: string;
  tono: Frase["tono"] | "morado";
}
/** Lo que dice la ficha de una casa en la lista, según esté en oferta, cerrada o pausada. `atendiendo`: lo que se tocó en «Por atender». */
export function enFicha(c: Casa, x: Hoy, atendiendo: Atender | "" = ""): EnFicha {
  const cuantos = (n: number, uno: string, varios: string): NumeroDeCasa => ({ valor: String(n), nombre: n === 1 ? uno : varios, tel: plural(n, uno, varios) });
  const lleva = (n: number, nombre: string, tel: string): NumeroDeCasa => ({ valor: plural(n, "día", "días"), nombre, tel });
  const interesados = cuantos(c.interesados.length, "interesado", "interesados");
  const { cierre } = c;
  if (cierre) {
    const enOtro = cierre.precio !== null && cierre.rebaja !== null && cierre.rebaja !== 0;
    return {
      precio: cierre.precio === null ? precioDe(c) : precioDe({ precio: cierre.precio, moneda: cierre.moneda, operacion: c.operacion }),
      lista: enOtro && c.precio !== null ? montoClaro(c.precio, c.moneda) : null,
      linea: { texto: `A ${cierre.cliente}, el ${fechaJunta(diaDe(cierre.fecha, x.zona), x.hoy)}`, tono: "azul" },
      numeros: [
        ...(enOtro ? [{ valor: porcentaje(Math.abs(cierre.rebaja!)), nombre: `${cierre.rebaja! > 0 ? "menos" : "más"} que la lista`, tel: null }] : []),
        ...(cierre.comision ? [{ valor: montoClaro(cierre.comision, cierre.moneda), nombre: "de comisión", tel: `Comisión ${montoClaro(cierre.comision, cierre.moneda)}` }] : []),
        lleva(cierre.dias, "en cerrar", plural(cierre.dias, "día", "días")),
      ],
    };
  }
  const comun = { precio: precioDe(c), lista: null };
  const { visitas, pausa } = c;
  if (c.estado === "inactiva") {
    const dias = pausa?.desde ? Math.max(0, diasEntreFechas(pausa.desde, x.hoy)) : null;
    return {
      ...comun,
      linea: lineaDe(c, x),
      numeros: [interesados, cuantos(visitas.hechas, "visita hecha", "visitas hechas"), ...(dias === null ? [] : [lleva(dias, "pausada", `${plural(dias, "día", "días")} pausada`)])],
    };
  }
  const dias = diasDe(c);
  return {
    ...comun,
    linea: lineaAtendida(c, x, atendiendo) ?? lineaDe(c, x),
    numeros: [
      interesados,
      cuantos(visitas.hechas + visitas.vienen + visitas.sinAnotar, "visita", "visitas"),
      ...(dias ? [lleva(dias.n, dias.de, plural(dias.n, "día", "días"))] : []),
    ],
  };
}

/** "Oferta de $440.000 (12 % menos) por contestar". */
function laOferta(c: Casa): LineaDeCasa | null {
  const [mejor] = c.mejoresOfertas;
  if (!mejor) return null;
  const contra = contraLaLista(mejor.pctDelPrecio);
  const espera = c.ofertas.some((o) => o.pendiente);
  return { texto: `Oferta de ${montoExacto(mejor.monto, mejor.moneda)}${contra ? ` (${contra})` : ""}${espera ? " por contestar" : ""}`, tono: espera ? "rojo" : "verde" };
}

/** Si se tocó «Les falta algo», la línea dice qué le falta aunque mañana tenga visita. null: la de siempre ya habla de eso. */
function lineaAtendida(c: Casa, x: Hoy, atendiendo: Atender | ""): LineaDeCasa | null {
  if (!c.enOferta) return null;
  if (atendiendo === "oferta") return laOferta(c);
  if (atendiendo === "anuncio") return { texto: anuncioCorto(c, x), tono: c.anuncio.situacion === "vencido" ? "rojo" : "ambar" };
  const falta = atendiendo === "falta" && faltaCorta(c);
  return falta ? { texto: enLista(enSeguida(falta.cada)), tono: "ambar" } : null;
}

/** Lo que pasa con ella, en un renglón: la misma situación de casas-reglas.ts, sin repetir lo que la lista ya dice en otra parte. */
export function lineaDe(c: Casa, x: Hoy): LineaDeCasa {
  if (!c.situacion) return { texto: c.estado === "inactiva" ? "No anotaste por qué está pausada" : c.publicada.texto, tono: "gris" };
  const { texto, tono } = c.situacion;
  // Que está reservada lo dice la foto.
  if (texto.startsWith("Reservada; ")) return { texto: conMayuscula(texto.slice(11)), tono };
  if (texto.startsWith("Oferta de ")) return laOferta(c) ?? { texto, tono };
  const { proxima } = c.visitas;
  if (proxima && texto.startsWith("Visita ")) return { texto: texto.startsWith("Visita el ") ? `Visita el ${cuandoCorto(proxima, x)}` : sinPartirHora(texto), tono: "morado" };
  return { texto: sinConsejo(texto).replace(" más por completar", " más"), tono };
}

// ---- La cabecera y lo que suman

/** «9 en oferta: $4.800.000 y ₡185.000.000 en venta · 2 en alquiler». Las rentas se cuentan, pero nunca se suman con las ventas. */
export function resumenCartera(t: Pick<TotalesCasas, "total" | "enOferta" | "enVenta" | "sinPrecio">, enAlquiler: number): string {
  if (t.enOferta === 0) return t.total === 0 ? "" : "Ninguna en oferta";
  const enVenta = t.enOferta - enAlquiler;
  const sinPrecio = t.sinPrecio && junto(`${t.sinPrecio} sin precio`);
  if (!enVenta) return [`${t.enOferta} en oferta, en alquiler`, sinPrecio].filter(Boolean).join("\u00a0· ");
  const suman = hayMonto(t.enVenta) ? `: ${porMoneda(t.enVenta).join(" y ")}${enAlquiler ? " en venta" : ""}` : "";
  return [`${t.enOferta} en oferta${suman}`, enAlquiler && junto(`${enAlquiler} en alquiler`), sinPrecio].filter(Boolean).join("\u00a0· ");
}

export interface SumaCasas {
  /** Precios de lista de las ventas; en las cerradas, en cuánto cerraron. */
  ventas: Montos;
  /** Rentas de un mes. */
  rentas: Montos;
  /** Lo que dejarían al precio de lista; en las cerradas, lo que se ganó. */
  comision: Montos;
}
/** Cuánto suman las que se están viendo: cada moneda por su lado y las rentas aparte de las ventas. */
export function sumarCasas(casas: Casa[], cierres: boolean): SumaCasas {
  const montos = (operacion: Casa["operacion"]) =>
    sumar(casas.filter((c) => c.operacion === operacion).map((c) => (cierres ? { monto: c.cierre?.precio ?? 0, moneda: c.cierre?.moneda ?? c.moneda } : { monto: c.precio ?? 0, moneda: c.moneda })));
  return { ventas: montos("venta"), rentas: montos("alquiler"), comision: sumar(casas.map((c) => (cierres ? { monto: c.cierre?.comision ?? 0, moneda: c.cierre?.moneda ?? c.moneda } : c.comision))) };
}

// ---- El archivo de Excel

const enPalabras = (m: Moneda) => (m === "CRC" ? "Colones" : "Dólares");
/** Con la coma en los decimales, que es como los lee Excel en español. */
const numero = (n: number | null | undefined) => (n === null || n === undefined ? null : String(Math.round(n * 100) / 100).replace(".", ","));
const fechaDeExcel = (dia: string | null | undefined) => (dia ? dia.slice(0, 10).split("-").reverse().join("/") : null);

type Columna = { titulo: string; de: (c: Casa, x: Hoy) => CeldaExcel; solo?: (c: Casa) => boolean };
const COLUMNAS: Columna[] = [
  { titulo: "Código", de: (c) => c.codigo },
  { titulo: "Casa", de: (c) => c.titulo },
  { titulo: "Estado", de: (c) => nombreEstado(c.estado) },
  { titulo: "Venta o alquiler", de: (c) => (c.operacion === "alquiler" ? "Alquiler" : "Venta") },
  { titulo: "Tipo", de: (c) => tipoDe(c.tipo) },
  { titulo: "Zona", de: (c) => c.zona },
  { titulo: "Cantón", de: (c) => c.canton },
  { titulo: "Precio", de: (c) => numero(c.precio) },
  { titulo: "Moneda", de: (c) => (c.precio === null ? null : enPalabras(c.moneda)) },
  { titulo: "Precio por m²", de: (c) => numero(c.porM2.valor) },
  { titulo: "Cuartos", de: (c) => c.habitaciones },
  { titulo: "Baños", de: (c) => numero(c.banos) },
  { titulo: "Construcción, m²", de: (c) => numero(c.m2_construccion) },
  { titulo: "Terreno, m²", de: (c) => numero(c.m2_terreno) },
  { titulo: "Días", de: (c) => c.publicada.dias },
  { titulo: "Desde cuándo", de: (c) => c.publicada.texto },
  { titulo: "Interesados", de: (c) => c.interesados.map((i) => i.nombre).join(", ") },
  { titulo: "Visitas hechas", de: (c) => c.visitas.hechas },
  { titulo: "Próxima visita", de: (c, x) => c.visitas.proxima && fechaDeExcel(diaDe(c.visitas.proxima.inicio, x.zona)) },
  { titulo: "Mejor oferta", de: (c) => numero(c.mejoresOfertas[0]?.monto) },
  { titulo: "Moneda de la oferta", de: (c) => c.mejoresOfertas[0] && enPalabras(c.mejoresOfertas[0].moneda) },
  { titulo: "Quién ofreció", de: (c) => c.mejoresOfertas[0]?.cliente },
  { titulo: "Anuncio", de: (c) => c.anuncio.texto },
  { titulo: "El anuncio vence", de: (c) => fechaDeExcel(c.anuncio.vence_en) },
  { titulo: "Le falta", de: (c) => c.falta.join(", ") },
  { titulo: "Quién la reservó", solo: (c) => c.reserva !== null, de: (c) => c.reserva?.cliente },
  { titulo: "A quién se le vendió o alquiló", solo: cerrada, de: (c) => c.cierre?.cliente ?? (c.cerroOtro ? "La cerró otro corredor" : null) },
  { titulo: "Precio final", solo: cerrada, de: (c) => numero(c.cierre?.precio) },
  { titulo: "Tu comisión", solo: cerrada, de: (c) => numero(c.cierre?.comision) },
  { titulo: "Moneda del cierre", solo: cerrada, de: (c) => (c.cierre && (c.cierre.precio || c.cierre.comision) ? enPalabras(c.cierre.moneda) : null) },
  { titulo: "Cerró el", solo: cerrada, de: (c, x) => c.cierre && fechaDeExcel(diaDe(c.cierre.fecha, x.zona)) },
  { titulo: "Días que tardó", solo: cerrada, de: (c) => c.cierre?.dias },
  { titulo: "Por qué está pausada", solo: (c) => c.estado === "inactiva", de: (c) => (c.pausa ? motivoDePausa(c) : null) },
  { titulo: "Pausada desde", solo: (c) => c.estado === "inactiva", de: (c) => fechaDeExcel(c.pausa?.desde) },
  // El de su anuncio: la portada de Encuentra24, que queda cuando se publicó sin pegar el enlace, no es el de nadie.
  { titulo: "Enlace de Encuentra24", de: (c) => direccionDe(c.anuncio) ?? direccionDe({ url: c.url_e24 }) },
];

/** Las casas que se están viendo, para abrirlas en Excel. Solo lleva las columnas que aplican. */
export function casasParaExcel(casas: Casa[], x: Hoy): string {
  const columnas = COLUMNAS.filter((k) => !k.solo || casas.some(k.solo));
  return listaExcel(
    columnas.map((k) => k.titulo),
    casas.map((c) => columnas.map((k) => (k.solo && !k.solo(c) ? null : k.de(c, x)))),
  );
}

/** Días desde una fecha AAAA-MM-DD, dicho en palabras. */
export const haceCuanto = (dia: string, hoy: string): string => haceDias(diasEntreFechas(dia, hoy));
