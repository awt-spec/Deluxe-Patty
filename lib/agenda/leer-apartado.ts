import type { FilaBloqueo } from "./guardar-bloqueos";
import { conPunto, diaConAnio, diaLargo, etiquetaCorta, horaCorta, rangoBloqueo } from "./formato";
import { aUtc, diasEntreFechas, esHora, fechaDeIso, fechaIso, fechaLocal, minutosDe, sumarDias } from "./tiempo";
import { LIMITES, textoLibre } from "../panel/texto-libre";

// "Apartar tiempo" con botones: lo que se eligió → los ratos que se guardan, y cómo se le cuenta. Nunca supone un día ni un rato:
// quien escribía «el viernes tengo dentista» y tocaba el botón de abajo terminaba con el día de hoy apartado entero.

/** Todo el día no lleva horas: se aparta de medianoche a medianoche. */
const RATOS = {
  todo: null,
  manana: ["07:00", "12:00"],
  tarde: ["12:00", "18:00"],
  noche: ["18:00", "22:00"],
} as const;

/** Con horas se guarda un apartado por día: más de dos meses de una vez casi siempre es un año mal escrito. */
const MAX_DIAS = 62;

export type Apartado =
  | { ok: true; filas: FilaBloqueo[]; /** Lo que conviene preguntar antes de guardarlo. */ duda: string | null }
  | { ok: false; error: string; campo: string };

const no = (campo: string, error: string): Apartado => ({ ok: false, error, campo });
const miles = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");

/** Campos: `fecha`, `fecha_hasta` (vacía = un solo día), `rato` (todo, manana, tarde, noche u horas), `hora_desde`, `hora_hasta` y `motivo`. */
export function leerApartado(f: { get(nombre: string): unknown }, zona: string, ahora: Date): Apartado {
  const campo = (k: string) => String(f.get(k) ?? "").trim();
  const [fecha, fechaHasta, rato] = [campo("fecha"), campo("fecha_hasta") || campo("fecha"), campo("rato")];
  if (!fecha) return no("fecha", "Elige el día que quieres apartar.");
  const [primero, ultimo] = [fechaDeIso(fecha), fechaDeIso(fechaHasta)];
  if (!primero) return no("fecha", "Esa fecha no existe: elige un día del calendario.");
  if (!ultimo) return no("fecha_hasta", "Esa fecha no existe: elige un día del calendario.");
  const dias = diasEntreFechas(fecha, fechaHasta) + 1;
  if (dias < 1) return no("fecha_hasta", `Es antes del ${diaLargo(aUtc(primero, 0, zona), zona)}, el día que elegiste arriba.`);

  let horas: readonly [string, string] | null;
  if (rato === "horas") {
    horas = [campo("hora_desde"), campo("hora_hasta")];
    if (!esHora(horas[0])) return no("hora_desde", "Elige desde qué hora.");
    if (!esHora(horas[1])) return no("hora_hasta", "Elige hasta qué hora.");
    if (minutosDe(horas[1]) <= minutosDe(horas[0])) return no("hora_hasta", "La hora de fin tiene que ser después del inicio.");
  } else {
    if (!Object.hasOwn(RATOS, rato)) return no("rato", "Elige qué parte del día.");
    horas = RATOS[rato as keyof typeof RATOS];
  }
  if (horas && dias > MAX_DIAS) return no("fecha_hasta", `Con horas se pueden apartar hasta ${MAX_DIAS} días de una vez, y estos son ${miles(dias)}. ¿Está bien el año?`);
  const motivo = textoLibre(campo("motivo"), LIMITES.motivo, "El motivo");
  if (!motivo.ok) return no("motivo", motivo.motivo);

  const tramos = horas
    ? Array.from({ length: dias }, (_, i) => sumarDias(primero, i)).map((d) => [aUtc(d, minutosDe(horas[0]), zona), aUtc(d, minutosDe(horas[1]), zona)])
    : [[aUtc(primero, 0, zona), aUtc(sumarDias(ultimo, 1), 0, zona)]];
  const filas = tramos.filter(([, fin]) => fin > ahora).map(([inicio, fin]) => ({ inicio: inicio.toISOString(), fin: fin.toISOString(), motivo: motivo.valor }));
  if (filas.length === 0) {
    if (fechaHasta < fechaIso(fechaLocal(ahora, zona))) return no("fecha", dias > 1 ? "Esos días ya pasaron." : "Ese día ya pasó.");
    return no(rato === "horas" ? "hora_hasta" : "rato", "Ese rato de hoy ya pasó.");
  }
  const duda = dias > MAX_DIAS ? `Son ${miles(dias)} días seguidos, hasta el ${diaConAnio(aUtc(ultimo, 0, zona), zona)}.` : null;
  return { ok: true, filas, duda };
}

const enLista = (partes: string[]) => (partes.length < 2 ? partes.join("") : `${partes.slice(0, -1).join(", ")} y ${partes.at(-1)}`);
const EN_EL_AVISO = 3;

/** "Tiempo apartado: …" con lo que quedó guardado y, si ahí ya tiene visitas, cuántas y cuándo (nadie las cancela). */
export function avisoDeApartado(filas: FilaBloqueo[], visitas: { inicio: string; fin: string; cliente: string | null }[], zona: string): string {
  const [primera, ultima] = [filas[0]!, filas.at(-1)!];
  const dia = (iso: string) => diaLargo(new Date(iso), zona);
  const cuando =
    filas.length === 1
      ? rangoBloqueo(primera, zona)
      : `${dia(primera.inicio)} al ${dia(ultima.inicio)}, de ${horaCorta(new Date(primera.inicio), zona)} a ${horaCorta(new Date(primera.fin), zona)} cada día`;
  const listo = `Tiempo apartado: ${cuando}`;

  const encima = visitas
    .filter((v) => filas.some((b) => Date.parse(v.inicio) < Date.parse(b.fin) && Date.parse(v.fin) > Date.parse(b.inicio)))
    .sort((a, b) => Date.parse(a.inicio) - Date.parse(b.inicio));
  if (encima.length === 0) return conPunto(listo);
  // De un solo día basta la hora: el día ya se dijo.
  const unDia = dia(primera.inicio) === dia(new Date(Date.parse(ultima.fin) - 1).toISOString());
  const cuales = encima.slice(0, EN_EL_AVISO).map((v) => {
    const inicio = new Date(v.inicio);
    return `${unDia ? horaCorta(inicio, zona) : etiquetaCorta(inicio, zona)}${v.cliente ? ` con ${v.cliente}` : ""}`;
  });
  if (encima.length > EN_EL_AVISO) cuales.push(`${encima.length - EN_EL_AVISO} más`);
  const n = encima.length;
  return `${conPunto(listo)} Ojo: ya tienes ${n} ${n === 1 ? "visita ahí y sigue" : "visitas ahí y siguen"} en pie: ${conPunto(enLista(cuales))}`;
}
