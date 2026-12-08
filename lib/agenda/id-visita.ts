// Id de cada fila de la lista de horarios que se le manda al cliente por WhatsApp.
//
//   vis:<casa o "-">:<inicio en minutos desde 1970>[:<cita que se reemplaza>]
//
// No lleva datos personales y no guarda estado: al tocarlo, el servidor vuelve a comprobar que la casa es del corredor
// y que ese horario sigue libre en la agenda real. El cliente puede escribirse un id a mano, pero lo peor que logra es
// agendarse una hora que de todos modos estaba libre, para una casa activa de este corredor.

export const PREFIJO_VISITA = "vis:";

export interface IdVisita {
  /** Casa de la visita (null: no se sabía cuál). */
  propiedadId: string | null;
  inicio: Date;
  /** Visita del cliente que esta reemplaza (reprogramar). */
  reemplazaCitaId: string | null;
}

const SEGMENTO = /^[A-Za-z0-9_-]{1,64}$/;

export function crearIdVisita(p: { propiedadId: string | null; inicio: Date; reemplazaCitaId?: string | null }): string {
  const minutos = Math.round(p.inicio.getTime() / 60_000);
  const base = `${PREFIJO_VISITA}${p.propiedadId && SEGMENTO.test(p.propiedadId) ? p.propiedadId : "-"}:${minutos}`;
  return p.reemplazaCitaId && SEGMENTO.test(p.reemplazaCitaId) ? `${base}:${p.reemplazaCitaId}` : base;
}

/** null si no es un id de visita bien formado. */
export function leerIdVisita(id: string | null | undefined): IdVisita | null {
  if (typeof id !== "string" || id.length > 256 || !id.startsWith(PREFIJO_VISITA)) return null;
  const partes = id.slice(PREFIJO_VISITA.length).split(":");
  if (partes.length < 2 || partes.length > 3) return null;
  const [casa, minutos, cita] = partes;
  if (casa !== "-" && !SEGMENTO.test(casa)) return null;
  if (!/^\d{1,9}$/.test(minutos)) return null;
  if (cita !== undefined && !SEGMENTO.test(cita)) return null;
  const inicio = new Date(Number(minutos) * 60_000);
  if (Number.isNaN(inicio.getTime())) return null;
  return { propiedadId: casa === "-" ? null : casa, inicio, reemplazaCitaId: cita ?? null };
}
