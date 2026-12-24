import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Corredor } from "@/lib/datos/tipos";
import { todas } from "@/lib/datos/todas";
import { haceRato } from "@/lib/panel/atencion-reglas";
import { cuerpoDe, resumenCuerpo, type FilaMensaje } from "@/lib/panel/chat-reglas";
import { VISITA_DE_AGENDA } from "../(lista)/datos";

/** Algo que se dijeron o que ella anotó: "Te escribió", "hace 2 h", "¿Todavía está disponible?". */
export interface Dicho {
  quien: string;
  hace: string;
  texto: string;
}

const ANOTADO: Record<string, string> = { llamada: "Llamaste", mensaje: "Le escribiste", visita: "Se vieron", nota: "Anotaste" };
/** Las direcciones muy largas se rechazan: se pregunta por grupos. */
const POR_GRUPO = 80;

/** De cada uno, los dos últimos mensajes y lo último que ella anotó, de lo más viejo a lo más nuevo. Con la sesión (RLS). */
export async function loUltimoQueSeDijo(supabase: SupabaseClient, corredor: Corredor, ids: string[], ahora: Date): Promise<Map<string, Dicho[]>> {
  type Mensaje = Pick<FilaMensaje, "tipo" | "direccion" | "contenido" | "created_at"> & { autor: string };
  type Chat = { contacto_id: string; mensajes: Mensaje[] | null };
  type Ficha = { id: string; actividades: { tipo: string; texto: string; created_at: string }[] | null };
  const grupos = Array.from({ length: Math.ceil(ids.length / POR_GRUPO) }, (_, i) => ids.slice(i * POR_GRUPO, (i + 1) * POR_GRUPO));
  const [chats, fichas] = await Promise.all([
    Promise.all(
      grupos.map((grupo) =>
        todas<Chat>("ronda_chats", (desde, hasta) =>
          supabase
            .from("conversaciones")
            .select("contacto_id, mensajes(tipo, direccion, autor, contenido, created_at)")
            .eq("corredor_id", corredor.id)
            .in("contacto_id", grupo)
            // Lo que espera el visto bueno todavía no se dijo.
            .or("estado_borrador.is.null,estado_borrador.in.(aprobado,corregido)", { referencedTable: "mensajes" })
            .order("created_at", { referencedTable: "mensajes", ascending: false })
            .limit(2, { referencedTable: "mensajes" })
            .order("id")
            .range(desde, hasta),
        ),
      ),
    ),
    Promise.all(
      grupos.map((grupo) =>
        todas<Ficha>("ronda_notas", (desde, hasta) =>
          supabase
            .from("contactos")
            .select("id, actividades(tipo, texto, created_at)")
            .eq("corredor_id", corredor.id)
            .in("id", grupo)
            .eq("actividades.autor", "corredor")
            .or(`tipo.in.(llamada,mensaje,nota),and(tipo.eq.visita,texto.not.imatch."${VISITA_DE_AGENDA}")`, { referencedTable: "actividades" })
            .order("created_at", { referencedTable: "actividades", ascending: false })
            .limit(1, { referencedTable: "actividades" })
            .order("id")
            .range(desde, hasta),
        ),
      ),
    ),
  ]);
  const asistente = corredor.nombre_asistente ?? "Patty";
  const dichos = new Map<string, { cuando: string; quien: string; texto: string }[]>(ids.map((id) => [id, []]));
  for (const c of chats.flat())
    for (const m of c.mensajes ?? [])
      dichos.get(c.contacto_id)?.push({
        cuando: m.created_at,
        quien: m.direccion === "entrante" ? "Te escribió" : m.autor === "corredor" ? "Le escribiste" : `${asistente} le escribió`,
        texto: resumenCuerpo(cuerpoDe(m)),
      });
  for (const f of fichas.flat()) for (const a of f.actividades ?? []) dichos.get(f.id)?.push({ cuando: a.created_at, quien: ANOTADO[a.tipo]!, texto: a.texto });
  return new Map(
    [...dichos].map(([id, suyos]) => [
      id,
      suyos.sort((a, b) => Date.parse(a.cuando) - Date.parse(b.cuando)).map(({ cuando, quien, texto }) => ({ quien, texto, hace: haceRato(cuando, ahora, corredor.zona_horaria) })),
    ]),
  );
}
