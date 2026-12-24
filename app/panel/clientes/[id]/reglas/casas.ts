import { diasEntreFechas, fechaIso, fechaLocal } from "@/lib/agenda/tiempo";
import type { Cliente } from "@/lib/crm/cartera";
import { leerDeCasa } from "@/lib/crm/casas-historia";
import { montoClaro } from "@/lib/crm/contable";
import { monedaDe } from "@/lib/crm/dinero";
import { sinPartirHora } from "@/lib/crm/lista-clientes";
import { encaja, type Busca } from "@/lib/crm/perfil";
import { porQueEncaja, puntajeEncaje } from "@/lib/crm/propuestas";
import { numeroBanos } from "@/lib/formato";
import { mayuscula } from "@/lib/panel/agenda-vista";
import { haceDias } from "@/lib/panel/atencion-reglas";
import { contraLista, cuandoCorto } from "@/lib/panel/inicio-reglas";
import { textoPaso } from "@/lib/panel/paso";
import { precioEnTexto, precioPorMetro } from "@/lib/propiedades/datos-casa";
import type { CasaParaComparar } from "./comparar";
import type { CasaCompleta, FilaActividad, VisitaSuya } from "./filas";
import { haceTiempo } from "./palabras";
import { repartirVisitas } from "./visitas";

// Las casas de un cliente en una sola lista: cada una una vez, con lo más avanzado que pasó entre los dos. Puro.

/** De lo más avanzado a lo menos: así se ordenan. */
export const RELACIONES = ["cerro", "oferto", "interesa", "va", "vio", "tenia", "pregunto", "propuesta", "sirve", "no"] as const;
export type Relacion = (typeof RELACIONES)[number];

type TonoRelacion = "verde" | "ambar" | "morado" | "azul" | "gris";
const COMO: Record<Relacion, { nombre: string; tono: TonoRelacion }> = {
  cerro: { nombre: "La compró", tono: "verde" },
  oferto: { nombre: "Ofertó", tono: "ambar" },
  interesa: { nombre: "Le interesa", tono: "verde" },
  va: { nombre: "La va a ver", tono: "morado" },
  vio: { nombre: "La vio", tono: "morado" },
  tenia: { nombre: "Tenía visita", tono: "ambar" },
  pregunto: { nombre: "Preguntó por ella", tono: "azul" },
  propuesta: { nombre: "Se la propusiste", tono: "azul" },
  sirve: { nombre: "Le sirve", tono: "gris" },
  no: { nombre: "No le gustó", tono: "gris" },
};
/** Cómo está la casa, si ya no se le puede ofrecer como cualquiera. */
const COMO_ESTA: Record<string, string> = { reservada: "Está reservada", vendida: "Ya se vendió", alquilada: "Ya se alquiló", inactiva: "Está pausada" };

export interface CasaConCliente {
  id: string;
  titulo: string;
  codigo: string;
  foto: string | null;
  /** "$1.250.000", "$2.800 al mes"; null si la ficha no lo trae. */
  precio: string | null;
  zona: string | null;
  relacion: Relacion;
  chip: { nombre: string; tono: TonoRelacion };
  /** Lo que ha pasado con ella, en una línea. */
  detalle: string | null;
  /** Lo que él contó al verla. */
  dijo: string | null;
  aviso: string | null;
  /** Se le puede mandar y agendar. */
  activa: boolean;
  /** Es la anotada como «la que le interesa». */
  suya: boolean;
}

export interface CasasDelCliente {
  /** Con las que ya pasó algo. */
  suyas: CasaConCliente[];
  /** Las que tienes y calzan con lo que busca, de la que mejor calza a la que menos. */
  sirven: CasaConCliente[];
  no: CasaConCliente[];
}

export const casaParaReglas = (c: CasaCompleta) => ({ ...c, precio: c.precio === null ? null : Number(c.precio), moneda: monedaDe(c.moneda) as string });
export const precioDeCasa = (c: Pick<CasaCompleta, "precio" | "moneda" | "operacion">): string | null => (Number(c.precio ?? 0) > 0 ? precioEnTexto(Number(c.precio), c.moneda, c.operacion) : null);

/** La casa con la que cerró: la anotada en el cierre y, mientras no se anote en cuánto, la que le interesaba. */
export const casaQueCerro = (c: Pick<Cliente, "etapa" | "cierre_propiedad_id" | "cierre_precio" | "propiedad_interes_id">): string | null =>
  c.etapa === "cerrado" ? (c.cierre_propiedad_id ?? (c.cierre_precio === null ? c.propiedad_interes_id : null)) : null;

export function casasDelCliente(e: {
  cliente: Pick<Cliente, "activo" | "etapa" | "busca" | "propiedad_interes_id" | "cierre_propiedad_id" | "cierre_precio" | "oferta_monto" | "oferta_moneda">;
  casas: CasaCompleta[];
  visitas: VisitaSuya[];
  /** Sus renglones de la Historia: ahí quedan las casas que se le propusieron. */
  actividades: FilaActividad[];
  /** La casa del anuncio por el que escribió. */
  anuncio: string | null;
  /** Lo que quedó marcado, por casa: cuándo se le propuso y cuáles no son para él. */
  marcas: { propuestas: ReadonlyMap<string, string>; descartadas: ReadonlySet<string> };
  ofrecio: string | null;
  ahora: Date;
  zona: string;
}): CasasDelCliente {
  const { cliente: c, ahora, zona } = e;
  /** "hoy", "hace 9 días" y, pasado el mes, "el 14 ago". */
  const cuando = (iso: string) => {
    const dias = diasEntreFechas(fechaIso(fechaLocal(new Date(iso), zona)), fechaIso(fechaLocal(ahora, zona)));
    return dias > 30 ? `el ${cuandoCorto(iso, ahora, zona, () => "")}` : haceDias(dias);
  };
  const { vienen, pasadas } = repartirVisitas(e.visitas, ahora);
  const interes = c.activo ? c.propiedad_interes_id : null;
  const cerro = casaQueCerro(c);

  // Las propuestas viejas quedaron solo en la Historia, con el código de la casa.
  const porCodigo = new Map(e.casas.map((x) => [x.codigo.trim().toUpperCase(), x.id]));
  const propuestas = new Map(e.marcas.propuestas);
  for (const a of e.actividades) {
    const l = leerDeCasa(a.texto);
    const id = l?.que === "propuesta" ? porCodigo.get(l.codigo) : undefined;
    if (id && !propuestas.has(id)) propuestas.set(id, a.created_at);
  }

  const listas: Record<"suyas" | "sirven" | "no", { casa: CasaConCliente; orden: number; peso: number }[]> = { suyas: [], sirven: [], no: [] };
  for (const casa of e.casas) {
    const va = vienen.find((v) => v.casa === casa.id) ?? null;
    const vio = pasadas.find((v) => v.casa === casa.id && v.estado === "realizada") ?? null;
    // Ya pasó la hora y nadie anotó si fue: no se puede decir que la vio.
    const tenia = pasadas.find((v) => v.casa === casa.id && v.falta) ?? null;
    const oferta = casa.id === interes && Number(c.oferta_monto ?? 0) > 0;
    const propuesta = propuestas.get(casa.id) ?? null;
    const sirve = casa.estado === "activa" && c.activo && encaja(c.busca, casaParaReglas(casa));
    const dijoNo = e.marcas.descartadas.has(casa.id) && casa.id !== interes && casa.id !== cerro && !va;
    const relacion: Relacion | null = dijoNo
      ? "no"
      : casa.id === cerro
        ? "cerro"
        : oferta
          ? "oferto"
          : casa.id === interes
            ? "interesa"
            : va
              ? "va"
              : vio
                ? "vio"
                : tenia
                  ? "tenia"
                  : casa.id === e.anuncio
                    ? "pregunto"
                    : propuesta
                      ? "propuesta"
                      : sirve
                        ? "sirve"
                        : null;
    if (!relacion) continue;

    const visita = va && textoPaso({ tipo: "visita", visita: va.id, inicio: va.inicio, confirmada: va.estado === "confirmada" }, ahora, zona);
    const partes = [
      oferta ? enPalabrasLaOferta(c, casa, e.ofrecio && cuando(e.ofrecio)) : null,
      // La que ya es suya no «va a verla»: es la entrega de llaves o un pendiente.
      visita && `${relacion === "va" ? "" : relacion === "cerro" ? "Visita " : "Va a verla "}${visita.texto.replace(/^Visita /u, "")}`,
      vio && `${relacion === "vio" ? "" : "La vio "}${cuando(vio.inicio)}`,
      tenia && `${relacion === "tenia" ? "" : "Tenía visita "}${cuando(tenia.inicio)}, falta anotar cómo salió`,
      relacion === "pregunto" ? "Escribió por su anuncio" : null,
      propuesta && relacion === "propuesta" ? cuando(propuesta) : null,
      sirve && (relacion === "sirve" || relacion === "propuesta" || relacion === "pregunto") ? porQueEncaja(c.busca, casaParaReglas(casa)).join(" · ") : null,
    ].filter((p): p is string => !!p);
    const fila: CasaConCliente = {
      id: casa.id,
      titulo: casa.titulo.trim(),
      codigo: casa.codigo,
      foto: casa.foto,
      precio: precioDeCasa(casa),
      zona: casa.zona ?? casa.canton,
      relacion,
      chip: relacion === "cerro" && casa.operacion === "alquiler" ? { ...COMO.cerro, nombre: "La alquiló" } : COMO[relacion],
      detalle: partes.length ? sinPartirHora(mayuscula(partes.join(" · "))) : null,
      dijo: vio?.comoFue ?? null,
      aviso: relacion === "cerro" ? null : (COMO_ESTA[casa.estado] ?? null),
      activa: casa.estado === "activa",
      suya: casa.id === c.propiedad_interes_id,
    };
    const peso = relacion === "sirve" || relacion === "no" ? puntajeEncaje(c.busca, { ...casaParaReglas(casa), foto: null }) * 1e14 + Date.parse(casa.created_at) : Date.parse(va?.inicio ?? vio?.inicio ?? tenia?.inicio ?? propuesta ?? casa.created_at);
    listas[relacion === "sirve" ? "sirven" : relacion === "no" ? "no" : "suyas"].push({ casa: fila, orden: RELACIONES.indexOf(relacion), peso });
  }
  const enOrden = (l: (typeof listas)["suyas"]) => l.sort((a, b) => a.orden - b.orden || b.peso - a.peso).map((x) => x.casa);
  return { suyas: enOrden(listas.suyas), sirven: enOrden(listas.sirven), no: enOrden(listas.no) };
}

/** "Ofreció $1.100.000 (12 % menos) hace 3 días". */
function enPalabrasLaOferta(c: { oferta_monto: number | string | null; oferta_moneda: string | null }, casa: CasaCompleta, cuando: string | null): string {
  const monto = Number(c.oferta_monto);
  const moneda = monedaDe(c.oferta_moneda);
  const lista = Number(casa.precio ?? 0);
  const contra = lista > 0 && moneda === monedaDe(casa.moneda) ? contraLista((monto - lista) / lista) : null;
  return `Ofreció ${montoClaro(monto, moneda)}${contra ? ` (${contra})` : ""}${cuando ? ` ${cuando}` : ""}`;
}

const numero = (v: number | string | null) => Number(v ?? 0) || 0;
const metros = (v: number | null) => (numero(v) > 0 ? `${String(Math.round(numero(v))).replace(/\B(?=(\d{3})+(?!\d))/g, ".")} m²` : null);

/** Los datos de una casa para ponerla al lado de otras (comparar.ts). */
export function paraComparar(c: CasaCompleta, busca: Busca, ahora: Date, zona: string): CasaParaComparar {
  const area = c.tipo === "lote" || c.tipo === "finca" ? numero(c.m2_terreno) : numero(c.m2_construccion);
  const precio = numero(c.precio);
  const dia = (d: Date) => fechaIso(fechaLocal(d, zona));
  return {
    id: c.id,
    titulo: c.titulo.trim(),
    codigo: c.codigo,
    foto: c.foto,
    precio: precioDeCasa(c),
    metro: precioPorMetro({ ...c, precio: precio || null, moneda: monedaDe(c.moneda) })?.replace(" por m²", "") ?? null,
    cuartos: c.habitaciones,
    banos: c.banos === null ? null : numeroBanos(numero(c.banos)),
    construccion: metros(c.m2_construccion),
    terreno: metros(c.m2_terreno),
    zona: c.zona ?? c.canton,
    entro: haceTiempo(diasEntreFechas(dia(new Date(c.created_at)), dia(ahora))),
    cumple: porQueEncaja(busca, casaParaReglas(c)),
    aviso: COMO_ESTA[c.estado] ?? null,
    activa: c.estado === "activa",
    n: { negocio: `${c.operacion} ${monedaDe(c.moneda)}`, precio, metro: area > 0 ? precio / area : 0, cuartos: numero(c.habitaciones), banos: numero(c.banos), construccion: numero(c.m2_construccion), terreno: numero(c.m2_terreno) },
  };
}
