import { DIAS_SEMANA, type Franja } from "../panel/formularios";
import { limpiarTexto } from "../panel/texto-libre";
import { horaDeReloj } from "./formato";
import { esHora, minutosDe } from "./tiempo";
import { zonaNombrada, zonaParecida } from "./zonas";

// Mi horario: lo que se escribe en la pantalla → lo que se guarda, con cada error en su campo.

interface Campos {
  get(nombre: string): unknown;
}
type No = { ok: false; error: string; campo: string };

const no = (campo: string, error: string): No => ({ ok: false, error, campo });
const texto = (f: Campos, k: string) => limpiarTexto(f.get(k)).trim();

/** "el lunes de 8:00 a. m. a 5:00 p. m." */
export const textoFranja = (f: Franja) => `${DIAS_SEMANA[f.dia_semana].toLowerCase()} de ${horaDeReloj(f.hora_inicio)} a ${horaDeReloj(f.hora_fin)}`;

/** Campos: `dia` (0 domingo … 6 sábado), `desde` y `hasta` ("08:00"). */
export function leerFranjaNueva(f: Campos, existentes: Franja[]): { ok: true; franja: Franja } | No {
  const [dia, desde, hasta] = [texto(f, "dia"), texto(f, "desde"), texto(f, "hasta")];
  if (!/^[0-6]$/.test(dia)) return no("dia", "Elige el día.");
  if (!esHora(desde)) return no("desde", "Elige desde qué hora.");
  if (!esHora(hasta)) return no("hasta", "Elige hasta qué hora.");
  if (minutosDe(hasta) <= minutosDe(desde)) return no("hasta", "La hora de fin tiene que ser después del inicio.");
  const franja = { dia_semana: Number(dia), hora_inicio: desde, hora_fin: hasta };
  const otra = existentes.find((e) => e.dia_semana === franja.dia_semana && minutosDe(desde) < minutosDe(e.hora_fin) && minutosDe(e.hora_inicio) < minutosDe(hasta));
  if (otra) return no("desde", `Se encima con otra franja del ${textoFranja(otra).replace(" de ", ", de ")}`);
  return { ok: true, franja };
}

/** Las franjas que vuelven del navegador al deshacer: solo las que podrían ser de un horario. null si algo no cuadra. */
export function leerFranjasGuardadas(json: string): Franja[] | null {
  try {
    const franjas = (JSON.parse(json) as Record<string, unknown>[]).map((x) => {
      const r = leerFranjaNueva(new Map([["dia", x.dia_semana], ["desde", String(x.hora_inicio).slice(0, 5)], ["hasta", String(x.hora_fin).slice(0, 5)]]), []);
      if (!r.ok) throw new Error("franja mala");
      return r.franja;
    });
    return franjas.length > 0 && franjas.length <= 100 ? franjas : null;
  } catch {
    return null;
  }
}

/**
 * De dónde sale cada día. Tiene que ser una zona conocida: con otra no se puede calcular ningún traslado, y las horas de salida
 * desaparecían sin decir por qué. Se guarda con su nombre de la lista; vacía, sin punto de salida.
 */
export function leerZonaBase(escrita: string): { ok: true; zona: string | null } | { ok: false; error: string } {
  const lugar = limpiarTexto(escrita).replace(/\s+/g, " ").trim();
  if (!lugar) return { ok: true, zona: null };
  const nombrada = zonaNombrada(lugar);
  if (nombrada?.ambigua) return { ok: false, error: `Hay más de una: escribe ${nombrada.ambigua.join(" o ")}.` };
  if (nombrada) return { ok: true, zona: nombrada.zona.nombre };
  const parecida = zonaParecida(lugar);
  return { ok: false, error: `No conozco «${lugar.length > 40 ? `${lugar.slice(0, 40)}…` : lugar}». ${parecida ? `¿Es ${parecida}?` : "Escribe un lugar de la lista, como Escazú o Santa Ana."}` };
}

export interface ReglasVisitas {
  zona_base: string | null;
  duracion_visita_min: number;
  margen_visitas_min: number;
  anticipacion_min_horas: number;
  horizonte_agenda_dias: number;
}

/** Campo del formulario → columna, lo que se acepta y cómo se dice. */
const NUMEROS = [
  ["duracion", "duracion_visita_min", 15, 240, "Entre 15 y 240 minutos."],
  ["margen", "margen_visitas_min", 0, 180, "Entre 0 y 180 minutos."],
  ["anticipacion", "anticipacion_min_horas", 0, 72, "Entre 0 y 72 horas."],
  ["horizonte", "horizonte_agenda_dias", 1, 60, "Entre 1 y 60 días."],
] as const;

/** Campos: `zona_base`, `duracion`, `margen`, `anticipacion` y `horizonte`. */
export function leerReglasVisitas(f: Campos): { ok: true; reglas: ReglasVisitas } | No {
  const zona = leerZonaBase(texto(f, "zona_base"));
  if (!zona.ok) return no("zona_base", zona.error);
  const numeros: Record<string, number> = {};
  for (const [campo, columna, min, max, error] of NUMEROS) {
    const v = texto(f, campo);
    if (!/^\d{1,4}$/.test(v) || Number(v) < min || Number(v) > max) return no(campo, error);
    numeros[columna] = Number(v);
  }
  return { ok: true, reglas: { zona_base: zona.zona, ...numeros } as ReglasVisitas };
}

/** Las reglas de ahora, con los nombres del formulario: lo que hay que mandar para volver a ellas. */
export const reglasComoCampos = (r: { [K in keyof ReglasVisitas]?: ReglasVisitas[K] }): Record<string, string> => ({
  zona_base: r.zona_base ?? "",
  ...Object.fromEntries(NUMEROS.map(([campo, columna]) => [campo, String(r[columna] ?? "")])),
});
