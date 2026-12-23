import type { Intencion } from "../datos/tipos";
import { claveDeTema } from "../panel/cerebro";

// Preguntas de verdad para repetir en una prueba: lo que no supo contestar y lo que han escrito los clientes. Puro.

export interface PreguntaDeVerdad {
  texto: string;
  de: "no_supo" | Intencion;
}

const MAX = 6;
const MAX_NO_SUPO = 2;
/** Se repite tal cual, así que nada que identifique a quien la escribió. */
const PERSONAL = /\d[\d\s().-]{6,}\d|[^\s@]+@[^\s@]+|https?:|www\./i;
/** «El martes 29 de diciembre a las 11:00»: ese día ya pasó. */
const FECHA = /\d{1,2}:\d{2}|\d{1,2} de (?:ene|feb|mar|abr|may|jun|jul|ago|se[pt]|oct|nov|dic)/i;
const PIDE = /[¿?]|^(?:quisiera|quiero|me gustar[ií]a|busco|necesito|me interesa|podr[ií]a)/iu;

const sirve = (t: string) => t.length >= 12 && t.length <= 160 && !t.includes("\n") && PIDE.test(t) && !PERSONAL.test(t) && !FECHA.test(t);

export function preguntasParaRepetir(mensajes: { texto: string; intencion: string | null }[], noSupo: string[]): PreguntaDeVerdad[] {
  const vistas = new Set<string>();
  const nueva = (texto: string) => {
    const clave = claveDeTema(texto);
    if (!sirve(texto) || vistas.has(clave)) return false;
    vistas.add(clave);
    return true;
  };
  const salida: PreguntaDeVerdad[] = noSupo
    .map((t) => t.trim())
    .filter(nueva)
    .slice(0, MAX_NO_SUPO)
    .map((texto) => ({ texto, de: "no_supo" }));

  // De todo un poco: una de casas, una de visitas y una de las que le tocan a la corredora, y así.
  const pilas: PreguntaDeVerdad[][] = (["consulta_propiedad", "agendar_visita", "pasar_a_corredor"] as const).map((de) =>
    mensajes
      .filter((m) => m.intencion === de)
      .map((m) => m.texto.replace(/^Nota de voz:\s*/i, "").trim())
      .filter(nueva)
      .map((texto) => ({ texto, de })),
  );
  for (let i = 0; salida.length < MAX && pilas.some((p) => p.length > i); i++) for (const p of pilas) if (p[i] && salida.length < MAX) salida.push(p[i]!);
  return salida;
}
