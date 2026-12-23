import { diasDelHorario, type DiaHorario } from "../cerebro/resumen";

const SEMANA = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];

/** Los días con las mismas horas en un solo renglón («Lunes a viernes»), y al final los que no recibe a nadie. */
export function horarioJunto(dias: DiaHorario[]): DiaHorario[] {
  const porHoras = new Map<string, DiaHorario[]>();
  for (const d of dias) porHoras.set(d.texto, [...(porHoras.get(d.texto) ?? []), d]);
  const juntos = [...porHoras].map(([texto, d]) => ({ dia: diasDelHorario(d), texto }));
  const sin = SEMANA.filter((n) => !dias.some((d) => d.dia === n)).map((dia) => ({ dia, texto: "" }));
  return sin.length && dias.length ? [...juntos, { dia: diasDelHorario(sin), texto: "Sin visitas" }] : juntos;
}
