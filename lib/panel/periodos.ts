import { fechaIso, fechaLocal, limitesDia, minutosLocales, aUtc, sumarDias, type FechaLocal } from "../agenda/tiempo";
import { montoExacto, type Moneda } from "../crm/dinero";
import { miles } from "./formato-panel";

// Periodos de los reportes y del Inicio, siempre contra un tramo igual de largo: "este mes" va del 1 a hoy y se compara con los
// mismos días del mes pasado, no con el mes completo (a mitad de mes todo parecería haber caído). En la zona del corredor.

export type Periodo = "mes" | "mes_pasado" | "trimestre" | "30" | "90" | "anio" | "anio_pasado" | "todo";

export const PERIODOS: { valor: Periodo; nombre: string; corto: string }[] = [
  { valor: "mes", nombre: "Este mes", corto: "Mes" },
  { valor: "mes_pasado", nombre: "Mes pasado", corto: "Pasado" },
  { valor: "trimestre", nombre: "Este trimestre", corto: "Trimestre" },
  { valor: "30", nombre: "Últimos 30 días", corto: "30 días" },
  { valor: "90", nombre: "Últimos 90 días", corto: "90 días" },
  { valor: "anio", nombre: "Este año", corto: "Año" },
  { valor: "anio_pasado", nombre: "Año pasado", corto: "Año pasado" },
  { valor: "todo", nombre: "Todo", corto: "Todo" },
];

/** El de la dirección (`?periodo=`), o "este mes" si no viene, no existe o esa pantalla no lo ofrece. */
export const leerPeriodo = (v: string | string[] | undefined, ofrece?: readonly Periodo[]): Periodo =>
  PERIODOS.find((p) => p.valor === v && (!ofrece || ofrece.includes(p.valor)))?.valor ?? "mes";

export interface Tramo {
  desde: Date;
  hasta: Date;
}

export interface Rango extends Tramo {
  periodo: Periodo;
  nombre: string;
  /** El tramo contra el que se compara, igual de largo; "todo" no se compara con nada. */
  antes: Tramo | null;
  /** "los mismos días de noviembre", "los 30 días anteriores"; vacío en "todo". */
  contra: string;
}
/** Un periodo que sí tiene con qué compararse. */
export type RangoConAntes = Rango & { antes: Tramo };

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export const nombreMes = (mes: number) => MESES[(((mes - 1) % 12) + 12) % 12]!;

const primero = (f: { anio: number; mes: number }, mover = 0): FechaLocal => {
  const d = new Date(Date.UTC(f.anio, f.mes - 1 + mover, 1));
  return { anio: d.getUTCFullYear(), mes: d.getUTCMonth() + 1, dia: 1, diaSemana: d.getUTCDay() };
};
const diasDelMes = (f: FechaLocal) => new Date(Date.UTC(f.anio, f.mes, 0)).getUTCDate();
/** El mismo día en otro mes; si ese mes es más corto, su último día (31 de marzo → 28 de febrero). */
const mismoDia = (f: FechaLocal, mes: FechaLocal): FechaLocal => {
  const dia = Math.min(f.dia, diasDelMes(mes));
  return { ...mes, dia, diaSemana: new Date(Date.UTC(mes.anio, mes.mes - 1, dia)).getUTCDay() };
};

export function rangoDe(periodo: Exclude<Periodo, "todo">, ahora: Date, zona: string): RangoConAntes;
export function rangoDe(periodo: Periodo, ahora: Date, zona: string): Rango;
export function rangoDe(periodo: Periodo, ahora: Date, zona: string): Rango {
  const hoy = fechaLocal(ahora, zona);
  const minutos = minutosLocales(ahora, zona);
  const nombre = PERIODOS.find((p) => p.valor === periodo)!.nombre;
  // Desde antes de que hubiera nada guardado: para graficarlo, empieza en el primer dato.
  if (periodo === "todo") return { periodo, nombre, desde: aUtc(primero({ anio: 2000, mes: 1 }), 0, zona), hasta: ahora, antes: null, contra: "" };
  if (periodo === "trimestre") {
    // El del calendario: octubre, noviembre y diciembre son uno. Contra los mismos días del anterior.
    const inicio = primero(hoy, -((hoy.mes - 1) % 3));
    return {
      periodo,
      nombre,
      desde: aUtc(inicio, 0, zona),
      hasta: ahora,
      antes: { desde: aUtc(primero(inicio, -3), 0, zona), hasta: aUtc(mismoDia(hoy, primero(hoy, -3)), minutos, zona) },
      contra: "los mismos días del trimestre pasado",
    };
  }
  if (periodo === "anio_pasado") {
    const enero = primero({ anio: hoy.anio - 1, mes: 1 });
    return {
      periodo,
      nombre,
      desde: aUtc(enero, 0, zona),
      hasta: aUtc(primero({ anio: hoy.anio, mes: 1 }), 0, zona),
      antes: { desde: aUtc(primero({ anio: hoy.anio - 2, mes: 1 }), 0, zona), hasta: aUtc(enero, 0, zona) },
      contra: String(hoy.anio - 2),
    };
  }
  if (periodo === "30" || periodo === "90") {
    // Días completos: hoy cuenta como uno.
    const n = Number(periodo);
    const desde = aUtc(sumarDias(hoy, 1 - n), 0, zona);
    const antes = { desde: aUtc(sumarDias(hoy, 1 - 2 * n), 0, zona), hasta: aUtc(sumarDias(hoy, -n), minutos, zona) };
    return { periodo, nombre, desde, hasta: ahora, antes, contra: `los ${n} días anteriores` };
  }
  if (periodo === "mes_pasado") {
    const pasado = primero(hoy, -1);
    const anterior = primero(hoy, -2);
    const fin = aUtc(primero(hoy), 0, zona);
    return {
      periodo,
      nombre,
      desde: aUtc(pasado, 0, zona),
      hasta: fin,
      antes: { desde: aUtc(anterior, 0, zona), hasta: aUtc(pasado, 0, zona) },
      contra: nombreMes(anterior.mes),
    };
  }
  if (periodo === "anio") {
    const enero = primero({ anio: hoy.anio, mes: 1 });
    const eneroPasado = primero({ anio: hoy.anio - 1, mes: 1 });
    const mismo = mismoDia(hoy, primero({ anio: hoy.anio - 1, mes: hoy.mes }));
    return { periodo, nombre, desde: aUtc(enero, 0, zona), hasta: ahora, antes: { desde: aUtc(eneroPasado, 0, zona), hasta: aUtc(mismo, minutos, zona) }, contra: `los mismos meses de ${hoy.anio - 1}` };
  }
  const pasado = primero(hoy, -1);
  return {
    periodo,
    nombre,
    desde: aUtc(primero(hoy), 0, zona),
    hasta: ahora,
    antes: { desde: aUtc(pasado, 0, zona), hasta: aUtc(mismoDia(hoy, pasado), minutos, zona) },
    contra: `los mismos días de ${nombreMes(pasado.mes)}`,
  };
}

/** El tramo en pocas letras, para poner al lado de una cifra: "1–23 nov", "24 nov – 23 dic". */
export function tramoCorto(t: Tramo, zona: string): string {
  const a = fechaLocal(t.desde, zona);
  const b = fechaLocal(new Date(t.hasta.getTime() - 1), zona);
  const mes = (f: FechaLocal) => nombreMes(f.mes).slice(0, 3);
  if (a.mes !== b.mes || a.anio !== b.anio) return `${a.dia} ${mes(a)} – ${b.dia} ${mes(b)}`;
  return a.dia === b.dia ? `${a.dia} ${mes(a)}` : `${a.dia}–${b.dia} ${mes(a)}`;
}

/** Si un instante guardado cae en el tramo (el final no cuenta). */
export function enTramo(iso: string | null | undefined, t: Tramo): boolean {
  if (!iso) return false;
  const ms = Date.parse(iso);
  return ms >= t.desde.getTime() && ms < t.hasta.getTime();
}

export const cuantosEn = <T>(lista: T[], t: Tramo, fecha: (x: T) => string | null | undefined) => lista.filter((x) => enTramo(fecha(x), t)).length;

/** Lo que muestra una cifra al lado (`Cambio` en app/panel/ui/piezas.tsx). */
export interface CambioEntre {
  texto: string;
  /** Si es bueno para el negocio, no si sube o baja. */
  tono: "bien" | "mal" | "igual";
  sentido?: "sube" | "baja";
  /** Contra qué: `rango.contra`. */
  contra?: string;
}

/**
 * Cuánto cambió contra el tramo anterior. Con pocas unidades un porcentaje engaña ("+100 %" de 1 a 2), así que con menos de
 * 10 se dice la diferencia ("2 más"); sin nada antes, "antes 0". `menosEsMejor`: que baje es bueno (clientes perdidos). El dinero se dice en dinero ("$1.400 más"): con dos o tres cierres al
 * mes, un porcentaje no significa nada.
 */
export function cambioEntre(actual: number, antes: number, opciones: { menosEsMejor?: boolean; dinero?: Moneda; contra?: string } = {}): CambioEntre {
  const contra = opciones.contra;
  if (actual === antes) return { texto: "igual", tono: "igual", contra };
  const sube = actual > antes;
  const base = { sentido: sube ? ("sube" as const) : ("baja" as const), tono: sube === !opciones.menosEsMejor ? ("bien" as const) : ("mal" as const), contra };
  if (antes === 0) return { ...base, texto: "antes 0" };
  if (opciones.dinero) return { ...base, texto: `${montoExacto(Math.abs(actual - antes), opciones.dinero)} ${sube ? "más" : "menos"}` };
  if (Math.max(actual, antes) < 10) return { ...base, texto: `${miles(Math.abs(actual - antes))} ${sube ? "más" : "menos"}` };
  const pct = Math.round((Math.abs(actual - antes) / antes) * 100);
  return pct === 0 ? { texto: "casi igual", tono: "igual", contra } : { ...base, texto: `${miles(pct)} %` };
}

export interface Casilla {
  /** El día ("2026-12-23"), el lunes de la semana o el mes ("2026-12"). */
  clave: string;
  /** Para el eje: "23", "21 dic", "Dic". */
  corta: string;
  /** Para el globo: "miércoles 23 de diciembre", "semana del 21 de diciembre", "diciembre de 2026". */
  larga: string;
  valor: number;
}

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const lunesDe = (f: FechaLocal) => sumarDias(f, -((f.diaSemana + 6) % 7));

/**
 * Reparte lo ocurrido en casillas parejas para graficar: por día hasta 31 días, por semana hasta 120 y por mes desde ahí.
 * Las casillas vacías salen con 0 (un hueco también es un dato).
 */
export function enCasillas(fechas: { cuando: string | null | undefined; valor?: number }[], t: Tramo, zona: string): { paso: "dia" | "semana" | "mes"; casillas: Casilla[] } {
  const primeroDia = fechaLocal(t.desde, zona);
  const ultimoDia = fechaLocal(new Date(t.hasta.getTime() - 1), zona);
  const dias = Math.round((Date.parse(`${fechaIso(ultimoDia)}T00:00Z`) - Date.parse(`${fechaIso(primeroDia)}T00:00Z`)) / 86_400_000) + 1;
  const paso = dias <= 31 ? "dia" : dias <= 120 ? "semana" : "mes";
  const claveDe = (f: FechaLocal) => (paso === "dia" ? fechaIso(f) : paso === "semana" ? fechaIso(lunesDe(f)) : fechaIso(f).slice(0, 7));
  const casillas: Casilla[] = [];
  const porClave = new Map<string, Casilla>();
  for (let f = primeroDia; fechaIso(f) <= fechaIso(ultimoDia); f = sumarDias(f, 1)) {
    const clave = claveDe(f);
    if (porClave.has(clave)) continue;
    const l = paso === "semana" ? lunesDe(f) : f;
    const mes3 = nombreMes(l.mes).slice(0, 3);
    const c: Casilla = {
      clave,
      valor: 0,
      corta: paso === "dia" ? String(f.dia) : paso === "semana" ? `${l.dia} ${mes3}` : mes3.charAt(0).toUpperCase() + mes3.slice(1),
      larga: paso === "dia" ? `${DIAS[f.diaSemana]} ${f.dia} de ${nombreMes(f.mes)}` : paso === "semana" ? `semana del ${l.dia} de ${nombreMes(l.mes)}` : `${nombreMes(f.mes)} de ${f.anio}`,
    };
    porClave.set(clave, c);
    casillas.push(c);
  }
  for (const x of fechas) {
    if (!enTramo(x.cuando, t)) continue;
    const c = porClave.get(claveDe(fechaLocal(new Date(x.cuando!), zona)));
    if (c) c.valor += x.valor ?? 1;
  }
  return { paso, casillas };
}

/** Inicio y fin de hoy en la zona, para contar "hoy" igual en todas las pantallas. */
export const hoyEn = (ahora: Date, zona: string): Tramo => limitesDia(ahora, zona);
