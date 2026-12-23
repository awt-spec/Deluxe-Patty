import { horasDeSalida } from "../asistente/plan";
import type { Corredor, EstadoCita } from "../datos/tipos";
import { horariosLibres, type Franja, type Intervalo } from "./disponibilidad";
import { activa, faltaAnotar, faltaConfirmar } from "./estado-visita";
import { aUtc, fechaDeIso, sumarDias } from "./tiempo";
import { minutosEntre, zonaConocida } from "./zonas";

// La ruta de un día: de dónde y a qué hora salir a cada visita, si da tiempo, cuándo se vuelve y dónde cabe otra. Puro.
// Las horas de salida son las del plan de la mañana y de Inicio (horasDeSalida) y los huecos, las horas que la asistente les
// ofrece a los clientes (horariosLibres): si aquí se calcularan aparte, cada pantalla diría otra cosa.
// Los traslados son por zona (lib/agenda/zonas.ts). Si falta una zona no se sabe cuánto se tarda, y se dice: nunca es 0.

export interface VisitaRuta {
  id: string;
  inicio: string;
  fin: string;
  estado: EstadoCita;
  casa: { zona: string | null; canton?: string | null } | null;
}

export type CorredorRuta = Pick<Corredor, "zona_horaria" | "zona_base" | "duracion_visita_min" | "margen_visitas_min" | "anticipacion_min_horas">;

export interface Traslado {
  /** De dónde sale: la zona base o la de la visita de antes. */
  desde: string;
  desdeLaAnterior: boolean;
  minutos: number;
  /** A qué hora sale: la que hace falta para llegar o, si no da, cuando termina la de antes. */
  salir: Date;
  /** Minutos tarde con que llegaría; 0 si da tiempo. */
  tarde: number;
}

export interface Parada<V extends VisitaRuta = VisitaRuta> {
  visita: V;
  /** La zona de la casa (o su cantón); null si no se sabe. */
  zona: string | null;
  /** Empezó el día anterior y termina en este: ya se estaba ahí, no tiene traslado. */
  vieneDeAyer: boolean;
  /** Termina al día siguiente. */
  sigueManana: boolean;
  traslado: Traslado | null;
  /** Por qué no se sabe el traslado, para decirlo en la pantalla. null si se sabe. */
  sinTraslado: string | null;
  /** "Sal de Lindora a las 9:35 a. m. (25 min)", con las palabras de Inicio. null si no se sabe o si la visita ya empezó. */
  salida: string | null;
}

export interface Hueco {
  desde: Date;
  hasta: Date;
  /** Las horas a las que puede empezar una visita y para qué zonas alcanza el tiempo de ir y de volver. */
  horas: { inicio: Date; zonas: string[] }[];
  /** La visita de antes o la de después no dice en qué zona es: puede que el tiempo no alcance. */
  faltaZona: boolean;
}

export interface RutaDelDia<V extends VisitaRuta = VisitaRuta> {
  fecha: string;
  /** Las que llevan camino (agendadas, confirmadas y hechas), en orden. */
  paradas: Parada<V>[];
  /** Visitas que empiezan este día (la que viene de ayer se muestra, pero ya se contó ayer). */
  cuantas: number;
  /** Canceladas y a las que no llegaron: se muestran, pero no cuentan en el camino. */
  otras: V[];
  enCurso: Parada<V> | null;
  siguiente: Parada<V> | null;
  /** Las que vienen y a las que no llegaría a tiempo. */
  tarde: Parada<V>[];
  /** "Vuelves cerca de las…": el final de la última más el camino a la zona base. */
  vuelta: { hora: Date; minutos: number; desde: string; a: string } | null;
  /** Por qué no se sabe la vuelta; null si se sabe o si no hay visitas. */
  sinVuelta: string | null;
  /** Minutos de carro del día, con la ida y el regreso. `completo: false`: falta algún tramo, son "al menos" esos. */
  carro: { minutos: number; completo: boolean } | null;
  huecos: Hueco[];
  sinAnotar: V[];
  sinConfirmar: V[];
}

export interface DatosRuta<V extends VisitaRuta> {
  /** "2026-12-23", en la zona del corredor. */
  fecha: string;
  /** Pueden venir las de otros días: se usan las que tocan este (y las vecinas, para los huecos). */
  visitas: V[];
  horarios: Franja[];
  apartado: { inicio: string; fin: string }[];
  corredor: CorredorRuta;
  ahora: Date;
}

const MIN = 60_000;
/** Cada cuánto ofrece horas la asistente (el paso de siempre de horariosLibres). */
const PASO_MIN = 60;
const ms = (iso: string) => Date.parse(iso);
export const zonaDeCasa = (casa: VisitaRuta["casa"]): string | null => casa?.zona || casa?.canton || null;

export function rutaDelDia<V extends VisitaRuta>({ fecha, visitas, horarios, apartado, corredor, ahora }: DatosRuta<V>): RutaDelDia<V> {
  const zonaHoraria = corredor.zona_horaria;
  const base = corredor.zona_base || null;
  const dia = fechaDeIso(fecha);
  if (!dia) throw new Error("rutaDelDia: la fecha no existe");
  const desde = aUtc(dia, 0, zonaHoraria);
  const hasta = aUtc(sumarDias(dia, 1), 0, zonaHoraria);
  const hoy = visitas.filter((v) => ms(v.inicio) < hasta.getTime() && ms(v.fin) > desde.getTime()).sort((a, b) => ms(a.inicio) - ms(b.inicio));
  const conCamino = hoy.filter((v) => activa(v.estado) || v.estado === "realizada");
  const deAyer = conCamino.filter((v) => ms(v.inicio) < desde.getTime());
  const propias = conCamino.filter((v) => ms(v.inicio) >= desde.getTime());

  // Las mismas frases que Inicio y el plan: con las visitas que empiezan hoy.
  const frases = horasDeSalida(propias.map((v) => ({ inicio: new Date(v.inicio), fin: new Date(v.fin), zona: zonaDeCasa(v.casa) })), base, zonaHoraria, ahora);

  const paradas: Parada<V>[] = [
    ...deAyer.map((visita): Parada<V> => ({ visita, zona: zonaDeCasa(visita.casa), vieneDeAyer: true, sigueManana: ms(visita.fin) > hasta.getTime(), traslado: null, sinTraslado: null, salida: null })),
    ...propias.map((visita, i): Parada<V> => {
      const antes = propias[i - 1];
      const zona = zonaDeCasa(visita.casa);
      const origen = antes ? zonaDeCasa(antes.casa) : base;
      const minutos = minutosEntre(origen, zona);
      const porVenir = activa(visita.estado) && ms(visita.inicio) > ahora.getTime();
      return {
        visita,
        zona,
        vieneDeAyer: false,
        sigueManana: ms(visita.fin) > hasta.getTime(),
        traslado: minutos !== null && origen ? traslado(origen, minutos, visita, antes) : null,
        sinTraslado: minutos === null ? `No sé cuánto se tarda: ${porQueNo(visita, antes ?? null, base)}.` : null,
        salida: porVenir ? (frases[i] ?? null) : null,
      };
    }),
  ];

  const ultima = propias.reduce<V | null>((u, v) => (!u || ms(v.fin) > ms(u.fin) ? v : u), null);
  const zonaUltima = ultima ? zonaDeCasa(ultima.casa) : null;
  const regreso = ultima ? minutosEntre(zonaUltima, base) : null;
  const tramos = [...paradas.filter((p) => !p.vieneDeAyer).map((p) => p.traslado?.minutos ?? null), ...(ultima ? [regreso] : [])];
  const sabidos = tramos.filter((t): t is number => t !== null);
  const porVenir = paradas.filter((p) => activa(p.visita.estado) && ms(p.visita.inicio) > ahora.getTime());

  return {
    fecha,
    paradas,
    cuantas: propias.length,
    otras: hoy.filter((v) => !conCamino.includes(v)),
    enCurso: paradas.find((p) => activa(p.visita.estado) && ms(p.visita.inicio) <= ahora.getTime() && ms(p.visita.fin) > ahora.getTime()) ?? null,
    siguiente: porVenir[0] ?? null,
    tarde: porVenir.filter((p) => (p.traslado?.tarde ?? 0) > 0),
    vuelta: ultima && regreso !== null ? { hora: new Date(ms(ultima.fin) + regreso * MIN), minutos: regreso, desde: zonaUltima!, a: base! } : null,
    sinVuelta: ultima && regreso === null ? `No sé a qué hora vuelves: ${porQueNoVuelve(ultima, base)}.` : null,
    carro: sabidos.length ? { minutos: sabidos.reduce((s, t) => s + t, 0), completo: sabidos.length === tramos.length } : null,
    huecos: huecosDelDia({ desde, hasta, visitas, delDia: propias, horarios, apartado, corredor, ahora }),
    sinAnotar: hoy.filter((v) => faltaAnotar(v, ahora)),
    sinConfirmar: hoy.filter((v) => faltaConfirmar(v, ahora)),
  };
}

function traslado(desde: string, minutos: number, visita: VisitaRuta, antes: VisitaRuta | undefined): Traslado {
  const ideal = ms(visita.inicio) - minutos * MIN;
  const libre = antes ? ms(antes.fin) : -Infinity;
  return { desde, desdeLaAnterior: !!antes, minutos, salir: new Date(Math.max(ideal, libre)), tarde: libre > ideal ? Math.ceil((libre - ideal) / MIN) : 0 };
}

/** Qué falta para saber el camino a una visita. Primero lo de ella, que es lo que se puede arreglar ahí mismo. */
function porQueNo(visita: VisitaRuta, antes: VisitaRuta | null, base: string | null): string {
  if (!visita.casa) return "la visita no tiene casa";
  const zona = zonaDeCasa(visita.casa);
  if (!zona) return "falta la zona de la casa";
  if (!zonaConocida(zona)) return `no conozco la zona de la casa (${zona})`;
  return antes ? "falta la zona de la visita de antes" : sinBase(base);
}

function porQueNoVuelve(ultima: VisitaRuta, base: string | null): string {
  if (!ultima.casa) return "la última visita no tiene casa";
  return zonaConocida(zonaDeCasa(ultima.casa)) ? sinBase(base) : "falta la zona de la última casa";
}

const sinBase = (base: string | null) => (base ? `no conozco el lugar de donde sales (${base})` : "falta de dónde sales (se pone en Mi horario)");

/**
 * Dónde cabe una visita más. La zona de la casa nueva no se sabe todavía: se prueba con la zona base y con las de las visitas
 * de ese día, y cada hora dice para cuáles alcanza. Las horas seguidas se juntan en un solo rato.
 */
function huecosDelDia(d: {
  desde: Date;
  hasta: Date;
  visitas: VisitaRuta[];
  delDia: VisitaRuta[];
  horarios: Franja[];
  apartado: { inicio: string; fin: string }[];
  corredor: CorredorRuta;
  ahora: Date;
}): Hueco[] {
  if (d.hasta <= d.ahora) return [];
  const { corredor } = d;
  const activas = d.visitas.filter((v) => activa(v.estado));
  const citas: Intervalo[] = activas.map((v) => ({ inicio: new Date(v.inicio), fin: new Date(v.fin), zona: zonaDeCasa(v.casa) }));
  const bloqueos: Intervalo[] = d.apartado.map((b) => ({ inicio: new Date(b.inicio), fin: new Date(b.fin) }));
  const conocidas = [...new Set([corredor.zona_base, ...d.delDia.filter((v) => activa(v.estado)).map((v) => zonaDeCasa(v.casa))])].filter((z): z is string => zonaConocida(z));
  // Un día que viene se mira desde su primera hora, sin perder la anticipación que se cuenta desde ahora.
  const inicio = d.desde > d.ahora ? d.desde : d.ahora;
  const primera = d.ahora.getTime() + corredor.anticipacion_min_horas * 60 * MIN;

  const zonasDe = new Map<number, string[]>();
  for (const zonaVisita of conocidas.length ? conocidas : [null]) {
    const libres = horariosLibres({
      ahora: inicio,
      zona: corredor.zona_horaria,
      horarios: d.horarios,
      bloqueos,
      citas,
      duracionMin: corredor.duracion_visita_min,
      margenMin: corredor.margen_visitas_min,
      anticipacionHoras: Math.max(0, primera - inicio.getTime()) / (60 * MIN),
      horizonteDias: 0,
      pasoMin: PASO_MIN,
      zonaVisita,
      zonaBase: corredor.zona_base ?? null,
    });
    for (const l of libres) zonasDe.set(l.inicio.getTime(), [...(zonasDe.get(l.inicio.getTime()) ?? []), ...(zonaVisita ? [zonaVisita] : [])]);
  }

  const dura = corredor.duracion_visita_min * MIN;
  const ocupado = [...bloqueos, ...citas];
  const huecos: Hueco[] = [];
  for (const [t, zonas] of [...zonasDe].sort(([a], [b]) => a - b)) {
    const ultimo = huecos.at(-1);
    const hora = { inicio: new Date(t), zonas };
    const sigue = ultimo && t - ultimo.horas.at(-1)!.inicio.getTime() <= PASO_MIN * MIN && !ocupado.some((o) => o.inicio.getTime() < t && o.fin.getTime() > ultimo.hasta.getTime());
    if (sigue) {
      ultimo.horas.push(hora);
      ultimo.hasta = new Date(Math.max(ultimo.hasta.getTime(), t + dura));
    } else huecos.push({ desde: new Date(t), hasta: new Date(t + dura), horas: [hora], faltaZona: false });
  }
  const enOrden = d.delDia.filter((v) => activa(v.estado));
  for (const h of huecos) {
    const antes = enOrden.filter((v) => ms(v.fin) <= h.desde.getTime()).at(-1);
    const despues = enOrden.find((v) => ms(v.inicio) >= h.hasta.getTime());
    h.faltaZona = [antes, despues].some((v) => v && !zonaConocida(zonaDeCasa(v.casa)));
  }
  return huecos;
}
