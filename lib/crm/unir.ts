import { fechaIso, fechaLocal } from "../agenda/tiempo";
import type { FilaCliente } from "./cartera";
import { SIN_RECORDATORIO } from "./cierre";
import { montoClaro, redondear } from "./contable";
import { monedaDe } from "./dinero";
import { nombreCorto } from "./etapas";
import { ETAPAS, fusionarBusca, NOMBRE_ETAPA, resumenBusca, telefonoBonito, type Busca } from "./perfil";
import { nombreDelDia } from "./seguimiento";

// Unir dos clientes que son la misma persona: `a` queda y `b` se le une. La función de la base (`unir_contactos`) junta chats, visitas
// e Historia y borra a `b`, pero no conoce la venta, el motivo ni desde cuándo es cliente: al unir se perdía lo ganado con `b`. Y lo que
// buscan, la casa y la oferta los completa columna por columna: quedaba la casa de uno con lo que ofreció el otro. Aquí se decide qué
// queda, para mostrarlo antes y para dejar a los dos listos antes de llamarla. Puro.

export interface ClienteParaUnir
  extends Pick<
    FilaCliente,
    | "id"
    | "nombre"
    | "telefono"
    | "etapa"
    | "etapa_at"
    | "created_at"
    | "origen"
    | "motivo_perdida"
    | "seguimiento_fecha"
    | "seguimiento_nota"
    | "busca"
    | "propiedad_interes_id"
    | "oferta_monto"
    | "oferta_moneda"
    | "cierre_precio"
    | "cierre_comision"
    | "cierre_moneda"
    | "cierre_at"
  > {
  email: string | null;
  notas: string | null;
  anuncio_id: string | null;
  cierre_propiedad_id: string | null;
}

/** La casa que le interesa a cada uno, por id. */
export type CasasDeUnir = ReadonlyMap<string, { titulo: string; operacion: string }>;

export interface RenglonUnion {
  dato: "Nombre" | "Teléfono" | "Correo" | "Etapa" | "Qué busca" | "Le interesa" | "Oferta" | "Venta" | "Notas" | "Recordatorio" | "Cliente desde";
  /** Lo que queda; null si ninguno de los dos lo tiene. */
  queda: string | null;
  /** De cuál de los dos sale. */
  de: "a" | "b" | "ambos" | null;
  /** Qué pasa con lo del otro, si era distinto: "+506 8800 0002 pasa a las notas". */
  ojo: string | null;
}

/** Las columnas que hay que leer de los dos para `previaDeUnir`. */
export const COLUMNAS_PARA_UNIR =
  "id, nombre, telefono, email, notas, origen, anuncio_id, etapa, etapa_at, created_at, motivo_perdida, seguimiento_fecha, seguimiento_nota, busca, propiedad_interes_id, oferta_monto, oferta_moneda, cierre_propiedad_id, cierre_precio, cierre_comision, cierre_moneda, cierre_at";

export type PlanUnion =
  | { puede: false; motivo: string }
  | {
      puede: true;
      /** Lo que se le pregunta antes de unirlos: no se puede deshacer. */
      pregunta: string;
      /** Lo que hay que escribir en cada uno antes de unirlos; vacío si nada. */
      a: Record<string, unknown>;
      b: Record<string, unknown>;
      renglones: RenglonUnion[];
    };

const CIERRE = ["cierre_precio", "cierre_comision", "cierre_moneda", "cierre_propiedad_id", "cierre_at"] as const;
const cerro = (c: ClienteParaUnir) => c.etapa === "cerrado";
const textoVenta = (c: ClienteParaUnir) => (c.cierre_precio === null ? "sin precio anotado" : montoClaro(Number(c.cierre_precio), monedaDe(c.cierre_moneda)));
/** La misma venta en los dos: es lo que deja una unión que se cortó a la mitad. Se puede terminar. */
const mismaVenta = (a: ClienteParaUnir, b: ClienteParaUnir) => a.cierre_at !== null && CIERRE.every((k) => (a[k] ?? null) === (b[k] ?? null));
const distinto = (a: string | null, b: string | null) => !!a && !!b && a.trim().toLowerCase() !== b.trim().toLowerCase();

const ofrecio = (c: ClienteParaUnir) => Number(c.oferta_monto ?? 0) > 0;
const textoOferta = (c: ClienteParaUnir) => montoClaro(Number(c.oferta_monto), monedaDe(c.oferta_moneda));
const mismaOferta = (a: ClienteParaUnir, b: ClienteParaUnir) =>
  redondear(Number(a.oferta_monto)) === redondear(Number(b.oferta_monto)) && monedaDe(a.oferta_moneda) === monedaDe(b.oferta_moneda) && a.propiedad_interes_id === b.propiedad_interes_id;
const igual = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y);

/**
 * Qué se está negociando después de unirlos. Queda entero lo de uno solo, y lo del otro pasa a las notas: la casa de uno con la oferta del
 * otro, o su presupuesto para alquilar con lo que el otro quiere comprar, daban un negocio que no existe.
 */
function negocioDe(a: ClienteParaUnir, b: ClienteParaUnir, gana: ClienteParaUnir, casas: CasasDeUnir) {
  const casaDe = (c: ClienteParaUnir) => (c.propiedad_interes_id ? casas.get(c.propiedad_interes_id) : undefined);
  const operacionDe = (c: ClienteParaUnir) => c.busca?.operacion ?? casaDe(c)?.operacion ?? null;
  const menor = gana === a ? b : a;
  // Manda quien va más adelante; si solo ofreció el otro, ese. Con una venta hecha, o de alguien que se dio por perdido, ya no cuenta.
  const suya = !cerro(gana) && (menor.etapa !== "perdido" || gana.etapa === "perdido") && ofrecio(menor) && !ofrecio(gana) ? menor : gana;
  const resto = suya === a ? b : a;
  const [una, otra] = [operacionDe(a), operacionDe(b)];
  const aparte = !!una && !!otra && una !== otra;

  const casa = suya.propiedad_interes_id ?? (aparte || cerro(gana) || ofrecio(suya) ? null : resto.propiedad_interes_id);
  const solo = (x: Busca | null) => fusionarBusca({}, x ?? {});
  const busca = aparte ? solo(suya.busca) : fusionarBusca(solo(b.busca), a.busca ?? {});
  const buscaba = igual(fusionarBusca(busca, resto.busca ?? {}), busca) ? null : resumenBusca(solo(resto.busca)) || null;
  const otraOferta = ofrecio(resto) && !(ofrecio(suya) && mismaOferta(a, b));
  const otraCasa = resto.propiedad_interes_id !== casa ? (casaDe(resto)?.titulo ?? null) : null;
  return {
    suya,
    busca,
    casa: casa ? { titulo: casas.get(casa)?.titulo ?? "La que ya tenía anotada", de: casa === suya.propiedad_interes_id ? suya : resto } : null,
    buscaba,
    otraCasa,
    otraOferta: otraOferta ? textoOferta(resto) : null,
    /** Para las notas. */
    extras: [
      buscaba && `También buscaba: ${buscaba}`,
      otraOferta ? `También ofreció ${textoOferta(resto)}${casaDe(resto) ? ` por ${casaDe(resto)!.titulo}` : ""}` : otraCasa && `También le interesaba: ${otraCasa}`,
    ],
    a: { busca: igual(solo(a.busca), busca) ? a.busca : busca, propiedad_interes_id: casa, oferta_monto: suya.oferta_monto, oferta_moneda: suya.oferta_moneda },
    // Lo que la base le completaría a `a` con lo de `b`, y no va.
    b: {
      ...(Object.keys(solo(b.busca)).every((k) => k in busca) ? {} : { busca: {} }),
      ...(casa === null ? { propiedad_interes_id: null } : {}),
      ...(ofrecio(suya) ? {} : { oferta_monto: null }),
    },
  };
}

export function planDeUnir(a: ClienteParaUnir, b: ClienteParaUnir, e: { hoy: string; zona: string; casas?: CasasDeUnir }): PlanUnion {
  if (cerro(a) && cerro(b) && !mismaVenta(a, b)) {
    return {
      puede: false,
      motivo: `Los dos tienen una venta (${textoVenta(a)} y ${textoVenta(b)}) y cada cliente guarda una sola: al unirlos se borraría la otra. Déjalos separados o, si es la misma venta repetida, saca a uno de Cerró y vuelve a unirlos.`,
    };
  }
  const dia = (instante: string) => nombreDelDia(fechaIso(fechaLocal(new Date(instante), e.zona)), e.hoy);
  const recordatorioDe = (c: ClienteParaUnir) => `${nombreDelDia(c.seguimiento_fecha!, e.hoy)}${c.seguimiento_nota ? `: ${c.seguimiento_nota}` : ""}`;

  // Una venta manda sobre todo; quien sigue activo, sobre el que se dio por perdido; entre activos, el que va más adelante.
  const peso = (c: ClienteParaUnir) => (cerro(c) ? 10 : c.etapa === "perdido" ? -1 : ETAPAS.indexOf(c.etapa));
  const gana = peso(b) > peso(a) ? b : a;
  const otro = gana === a ? b : a;
  const terminado = cerro(gana) || gana.etapa === "perdido";
  const primero = Date.parse(b.created_at) < Date.parse(a.created_at) ? b : a;

  // El segundo correo y el recordatorio que no queda irían a la basura: van a las notas, como el otro teléfono.
  const otroCorreo = distinto(a.email, b.email) ? b.email : null;
  const otroRecordatorio = !terminado && a.seguimiento_fecha && b.seguimiento_fecha ? recordatorioDe(b) : null;
  const negocio = negocioDe(a, b, gana, e.casas ?? new Map());
  const extras = [otroCorreo && `Otro correo: ${otroCorreo}`, otroRecordatorio && `Otro recordatorio: ${otroRecordatorio}`, ...negocio.extras].filter((x) => x && !b.notas?.includes(x));
  const notasB = [b.notas, ...extras].filter(Boolean).join("\n") || null;
  const recordatorio = terminado ? null : a.seguimiento_fecha ? a : b.seguimiento_fecha ? b : null;

  const cambios = (de: ClienteParaUnir, nuevos: Partial<ClienteParaUnir>) => Object.fromEntries(Object.entries(nuevos).filter(([k, v]) => v !== de[k as keyof ClienteParaUnir]));
  const renglon = (dato: RenglonUnion["dato"], queda: string | null, de: RenglonUnion["de"] | ClienteParaUnir | null, ojo: string | null = null): RenglonUnion => ({
    dato,
    queda,
    de: queda === null || de === null ? null : typeof de === "string" ? de : de === b ? "b" : "a",
    ojo,
  });
  return {
    puede: true,
    pregunta: `Todo queda en la ficha de ${a.nombre ? `${nombreCorto(a.nombre)} (${telefonoBonito(a.telefono)})` : telefonoBonito(a.telefono)}: los chats, las visitas y la Historia de los dos. La otra ficha se borra y no se puede deshacer.`,
    a: cambios(a, {
      etapa: gana.etapa,
      etapa_at: gana.etapa_at,
      motivo_perdida: gana.etapa === "perdido" ? (a.motivo_perdida ?? b.motivo_perdida) : null,
      ...(cerro(gana) ? Object.fromEntries(CIERRE.map((k) => [k, gana[k]])) : {}),
      ...(terminado ? SIN_RECORDATORIO : {}),
      ...(primero === b ? { created_at: b.created_at, origen: b.origen, anuncio_id: b.anuncio_id ?? a.anuncio_id } : {}),
      ...negocio.a,
    }),
    b: cambios(b, {
      ...negocio.b,
      // Para la base Perdido va más adelante que cualquier etapa activa: sin esto, `a` quedaba Perdido.
      ...(b.etapa === "perdido" && !terminado ? { etapa: gana.etapa } : {}),
      notas: notasB,
      ...(terminado ? SIN_RECORDATORIO : {}),
    }),
    renglones: [
      renglon("Nombre", a.nombre ?? b.nombre, a.nombre === null ? b : a, distinto(a.nombre, b.nombre) ? `«${b.nombre}» queda en la Historia` : null),
      renglon("Teléfono", telefonoBonito(a.telefono), a, `${telefonoBonito(b.telefono)} pasa a las notas`),
      renglon("Correo", a.email ?? b.email, a.email === null ? b : a, otroCorreo && `${otroCorreo} pasa a las notas`),
      renglon("Etapa", NOMBRE_ETAPA[gana.etapa], gana, a.etapa === b.etapa ? null : `el otro estaba en ${NOMBRE_ETAPA[otro.etapa]}`),
      // Solo si alguno de los dos lo tiene: la mayoría de los repetidos es alguien que acaba de escribir de otro número.
      ...(resumenBusca(negocio.busca) || negocio.buscaba
        ? [renglon("Qué busca", resumenBusca(negocio.busca) || null, a.busca && b.busca && !negocio.buscaba ? "ambos" : negocio.suya, negocio.buscaba && `«${negocio.buscaba}» pasa a las notas`)]
        : []),
      ...(negocio.casa || negocio.otraCasa ? [renglon("Le interesa", negocio.casa?.titulo ?? null, negocio.casa?.de ?? null, negocio.otraCasa && `«${negocio.otraCasa}» pasa a las notas`)] : []),
      ...(ofrecio(negocio.suya) || negocio.otraOferta
        ? [renglon("Oferta", ofrecio(negocio.suya) ? textoOferta(negocio.suya) : null, negocio.suya, negocio.otraOferta && `la de ${negocio.otraOferta} pasa a las notas`)]
        : []),
      renglon("Venta", cerro(gana) ? textoVenta(gana) : null, gana),
      renglon("Notas", a.notas && b.notas ? "Las de los dos" : a.notas || b.notas ? "Las que había" : null, a.notas && b.notas ? "ambos" : a.notas ? a : b),
      renglon(
        "Recordatorio",
        recordatorio && recordatorioDe(recordatorio),
        recordatorio,
        otroRecordatorio ? `el del ${otroRecordatorio} pasa a las notas` : terminado && (a.seguimiento_fecha || b.seguimiento_fecha) ? "se quita: ya terminó" : null,
      ),
      renglon("Cliente desde", dia(primero.created_at), primero),
    ],
  };
}

/** Para enseñar antes de unir qué queda de cada uno (`a` es el que queda). `hoy`: AAAA-MM-DD. */
export function previaDeUnir(a: ClienteParaUnir, b: ClienteParaUnir, e: { hoy: string; zona: string; casas?: CasasDeUnir }): { puede: false; motivo: string } | { puede: true; renglones: RenglonUnion[] } {
  const plan = planDeUnir(a, b, e);
  return plan.puede ? { puede: true, renglones: plan.renglones } : plan;
}
