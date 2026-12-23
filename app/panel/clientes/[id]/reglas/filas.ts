import type { FilaCasa } from "@/lib/crm/cartera";
import type { EstadoCita } from "@/lib/datos/tipos";
import type { FilaMensaje } from "@/lib/panel/chat-reglas";

// Lo que la ficha de un cliente lee de la base además de la cartera (leer.ts), con la forma en que lo usan las reglas de esta carpeta.

/** Un renglón de la Historia. */
export interface FilaActividad {
  id: string;
  tipo: string;
  texto: string;
  autor: string;
  created_at: string;
}

export interface FilaCorreo {
  gmail_id: string;
  asunto: string | null;
  resumen: string | null;
  created_at: string;
}

export type MensajeDelChat = Pick<FilaMensaje, "direccion" | "autor" | "tipo" | "contenido" | "created_at">;

export interface FilaChat {
  id: string;
  /** Lo que Patty resumió de la conversación. */
  resumen: string | null;
  /** Los últimos, del más nuevo al más viejo; sin los que esperan aprobación ni los que no se mandaron. */
  mensajes: MensajeDelChat[];
}

export interface CasaCompleta extends FilaCasa {
  tipo: string;
  canton: string | null;
  habitaciones: number | null;
  banos: number | null;
  m2_construccion: number | null;
  m2_terreno: number | null;
  created_at: string;
  foto: string | null;
}

/** Una visita suya con lo que se sabe de ella. */
export interface VisitaSuya {
  id: string;
  /** La casa: id y título. */
  casa: string | null;
  titulo: string | null;
  inicio: string;
  fin: string;
  estado: EstadoCita;
  /** Lo que Patricia contó al anotar cómo salió. */
  comoFue: string | null;
}
