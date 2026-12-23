import type { SupabaseClient } from "@supabase/supabase-js";
import { telefonoBonito } from "../crm/perfil";
import { errorSeguro } from "../monitoreo/errores";
import { reportarFalla } from "../monitoreo/fallas";
import { anotarError, type ConexionGoogle } from "./conexion";
import { borrarEvento, guardarEvento, idEvento, ocupado, type EventoVisita } from "./google";

// Las visitas del corredor en su Google Calendar: cada visita nueva se crea como evento (con el cliente
// invitado si tiene correo, y Google le manda la invitación), una visita movida se actualiza y una
// cancelada se borra. Corre al cambiar una visita y cada hora por si algo quedó pendiente.

const TOLERANCIA_MS = 10_000;

type Fila = {
  id: string;
  inicio: string;
  fin: string;
  estado: string;
  calendario_sincronizado_at: string | null;
  updated_at: string;
  contactos: { nombre: string | null; telefono: string | null; email: string | null } | null;
  propiedades: { titulo: string; zona: string | null; canton: string | null } | null;
};

const uno = <T,>(v: T | T[] | null): T | null => (Array.isArray(v) ? (v[0] ?? null) : v);

function evento(f: Fila, nombreCorredor: string): EventoVisita {
  const cliente = uno(f.contactos);
  const casa = uno(f.propiedades);
  const telefono = cliente?.telefono ? telefonoBonito(cliente.telefono) : null;
  const propio = cliente?.nombre?.trim() || null;
  const nombre = propio ?? telefono ?? "cliente";
  return {
    titulo: `Visita${casa ? `: ${casa.titulo}` : ""} · ${nombre}`,
    descripcion: [
      `Visita con ${nombre}${propio && telefono ? ` (${telefono})` : ""}.`,
      casa ? `Casa: ${casa.titulo}.` : null,
      `Agendada por la asistente de ${nombreCorredor}.`,
    ]
      .filter(Boolean)
      .join("\n"),
    lugar: casa ? [casa.zona, casa.canton, "Costa Rica"].filter(Boolean).join(", ") : null,
    inicio: new Date(f.inicio),
    fin: new Date(f.fin),
    invitado: cliente?.email ?? null,
  };
}

export async function sincronizarVisitas(
  db: SupabaseClient,
  conexion: ConexionGoogle,
  corredor: { id: string; nombre_contacto: string },
): Promise<{ creados: number; actualizados: number; borrados: number; fallidos: number }> {
  const r = { creados: 0, actualizados: 0, borrados: 0, fallidos: 0 };
  const desde = new Date(Date.now() - 24 * 60 * 60_000).toISOString();
  const { data, error } = await db
    .from("citas")
    .select("id, inicio, fin, estado, calendario_sincronizado_at, updated_at, contactos(nombre, telefono, email), propiedades(titulo, zona, canton)")
    .eq("corredor_id", corredor.id)
    .gte("inicio", desde)
    .limit(300);
  if (error) throw new Error(`citas_${error.code}`);

  let acceso: string;
  try {
    acceso = await conexion.acceso();
  } catch {
    return { ...r, fallidos: 1 };
  }
  for (const f of (data ?? []) as unknown as Fila[]) {
    const activa = f.estado === "agendada" || f.estado === "confirmada";
    // Con fecha de sincronizada, el evento ya está en Google (o ya se borró, si la visita se canceló).
    const yaEstaba = f.calendario_sincronizado_at !== null;
    const cambio = !yaEstaba || Date.parse(f.updated_at) - Date.parse(f.calendario_sincronizado_at!) > TOLERANCIA_MS;
    // Una que ya pasó y nunca estuvo en Google no se manda: al cliente le llegaría una invitación vieja.
    if (!cambio || (!yaEstaba && Date.parse(f.fin) < Date.now())) continue;
    try {
      if (activa) {
        await guardarEvento(acceso, conexion.calendario, idEvento(f.id), evento(f, corredor.nombre_contacto), yaEstaba);
        await marcar(db, corredor.id, f.id);
        r[yaEstaba ? "actualizados" : "creados"]++;
      } else if (f.estado === "cancelada" && yaEstaba) {
        await borrarEvento(acceso, conexion.calendario, idEvento(f.id));
        await marcar(db, corredor.id, f.id);
        r.borrados++;
      }
    } catch (e) {
      r.fallidos++;
      await anotarError(db, corredor.id, errorSeguro(e));
    }
  }
  return r;
}

async function marcar(db: SupabaseClient, corredorId: string, citaId: string) {
  const { error } = await db.from("citas").update({ calendario_sincronizado_at: new Date().toISOString() }).eq("corredor_id", corredorId).eq("id", citaId);
  if (error) throw new Error(`citas_${error.code}`);
}

/** Así empieza lo que se anota cuando Google no deja leer lo ocupado: solo se borra al volver a leerlo. */
export const SIN_OCUPADO = "No se pudo leer lo ocupado en Google Calendar";

/**
 * Lo que el corredor ya tiene ocupado en Google (sin contar las visitas que puso la asistente, que ya
 * están en la agenda). Si Google falla, la agenda sigue con lo propio (mejor ofrecer horarios que no
 * contestar), pero no en silencio: puede ofrecer una hora ocupada en Google, así que se registra, se
 * avisa a soporte y queda anotado para que el corredor lo vea en Ajustes.
 */
export async function ocupadoEnGoogle(
  conexion: ConexionGoogle,
  desde: Date,
  hasta: Date,
  db?: SupabaseClient,
): Promise<{ inicio: Date; fin: Date }[]> {
  try {
    const horas = await ocupado(await conexion.acceso(), conexion.calendario, desde, hasta);
    if (db && conexion.ultimoError?.startsWith(SIN_OCUPADO)) await anotarError(db, conexion.corredorId, null);
    return horas;
  } catch (e) {
    const error = errorSeguro(e);
    reportarFalla("error_google_ocupado", { corredorId: conexion.corredorId, error });
    if (db) await anotarError(db, conexion.corredorId, `${SIN_OCUPADO} (${error})`).catch(() => null);
    return [];
  }
}
