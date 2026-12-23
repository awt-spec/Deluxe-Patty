import "server-only";
import { horariosLibres, visitaCercana, type Intervalo } from "../agenda/disponibilidad";
import { diaLargo, horaCorta } from "../agenda/formato";
import { fechaIso, fechaLocal, minutosLocales } from "../agenda/tiempo";
import { cerca } from "../agenda/zonas";
import { crearRepositorioSupabase } from "../datos/repositorio";
import type { Corredor, DatosAgenda } from "../datos/tipos";
import { createAdminClient } from "../supabase/admin";

// Las horas que conviene ofrecer para enseñar una casa, para elegirlas con un toque al agendar o al mover: las mismas que ofrece la
// asistente (horariosLibres, con lo ocupado en Google), primero las de los días en que ya se va a estar cerca.

export interface DiaConHoras {
  /** AAAA-MM-DD, tal cual para el campo del día. */
  fecha: string;
  /** "jueves 24 de diciembre" */
  dia: string;
  /** La zona de otra visita de ese día que queda cerca de esta casa; null si no hay. */
  cerca: string | null;
  horas: { /** "09:00", tal cual para el campo de la hora. */ hora: string; /** "9:00 a. m." */ texto: string }[];
}

export interface PedidoHoras {
  casa: { zona: string | null; canton: string | null } | null;
  /** Lo que dura; sin decirlo, la visita de siempre (o la que se mueve). */
  minutos?: number;
  /** La visita que se está moviendo: que no se estorbe a sí misma. */
  mover?: { inicio: string; fin: string };
  /** Cuántos días y cuántas horas de cada uno. */
  dias?: number;
  porDia?: number;
  ahora?: Date;
}

const DIA = 24 * 60 * 60_000;
const MIN = 60_000;

/** `corredor` y `casa` salen de la sesión: aquí se lee con el backend, que es quien ve lo ocupado en Google. */
export async function horasBuenas(corredor: Corredor, pedido: PedidoHoras): Promise<DiaConHoras[]> {
  const ahora = pedido.ahora ?? new Date();
  const datos = await crearRepositorioSupabase(createAdminClient()).datosAgenda(corredor.id, ahora, new Date(ahora.getTime() + (corredor.horizonte_agenda_dias + 1) * DIA));
  return elegirHoras(corredor, datos, { ...pedido, ahora });
}

export function elegirHoras(
  corredor: Pick<Corredor, "zona_horaria" | "zona_base" | "duracion_visita_min" | "margen_visitas_min" | "anticipacion_min_horas" | "horizonte_agenda_dias">,
  datos: DatosAgenda,
  { casa, minutos, mover, dias = 4, porDia = 4, ahora }: PedidoHoras & { ahora: Date },
): DiaConHoras[] {
  const zona = corredor.zona_horaria;
  const zonaVisita = casa?.zona || casa?.canton || null;
  // Dos visitas en pie no pueden estar a la misma hora: por su inicio se sabe cuál es la que se mueve.
  const citas = mover ? datos.citas.filter((c) => c.inicio.getTime() !== Date.parse(mover.inicio)) : datos.citas;
  const libres = horariosLibres({
    ahora,
    zona,
    horarios: datos.horarios,
    bloqueos: datos.bloqueos,
    citas,
    duracionMin: minutos ?? (mover ? (Date.parse(mover.fin) - Date.parse(mover.inicio)) / MIN : corredor.duracion_visita_min),
    margenMin: corredor.margen_visitas_min,
    anticipacionHoras: corredor.anticipacion_min_horas,
    horizonteDias: corredor.horizonte_agenda_dias,
    zonaVisita,
    zonaBase: corredor.zona_base ?? null,
    // La hora que ya tiene no es una opción para moverla.
  }).filter((l) => l.inicio.getTime() !== Date.parse(mover?.inicio ?? ""));

  const porFecha = new Map<string, Intervalo[]>();
  for (const l of libres) {
    const fecha = fechaIso(fechaLocal(l.inicio, zona));
    porFecha.set(fecha, [...(porFecha.get(fecha) ?? []), l]);
  }
  const todos = [...porFecha].map(([fecha, horas]) => ({ fecha, horas, junto: visitaCercana(horas[0]!, citas, zonaVisita, zona) }));
  // El orden es estable: dentro de cada grupo siguen del más próximo al más lejano.
  return [...todos.filter((d) => d.junto), ...todos.filter((d) => !d.junto)].slice(0, dias).map(({ fecha, horas, junto }) => ({
    fecha,
    dia: diaLargo(horas[0]!.inicio, zona),
    cerca: junto,
    horas: (junto ? pegadas(horas, delDia(citas, fecha, zona).filter((c) => cerca(c.zona, zonaVisita)), porDia) : repartidas(horas, porDia)).map(({ inicio }) => ({
      hora: reloj(minutosLocales(inicio, zona)),
      texto: horaCorta(inicio, zona),
    })),
  }));
}

const reloj = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
const delDia = (citas: Intervalo[], fecha: string, zona: string) => citas.filter((c) => fechaIso(fechaLocal(c.inicio, zona)) === fecha);

/** Las más pegadas a la otra visita, en orden de reloj: así se enseñan las dos en un solo viaje. */
function pegadas(horas: Intervalo[], cercanas: Intervalo[], cuantas: number): Intervalo[] {
  const lejania = (h: Intervalo) => Math.min(...cercanas.map((c) => Math.max(c.inicio.getTime() - h.fin.getTime(), h.inicio.getTime() - c.fin.getTime())));
  return [...horas].sort((a, b) => lejania(a) - lejania(b)).slice(0, cuantas).sort((a, b) => a.inicio.getTime() - b.inicio.getTime());
}

/** Un día sin nada cerca: horas de la mañana y de la tarde, no las cuatro primeras. */
function repartidas(horas: Intervalo[], cuantas: number): Intervalo[] {
  if (horas.length <= cuantas) return horas;
  if (cuantas <= 1) return horas.slice(0, cuantas);
  return Array.from({ length: cuantas }, (_, i) => horas[Math.round((i * (horas.length - 1)) / (cuantas - 1))]!);
}
