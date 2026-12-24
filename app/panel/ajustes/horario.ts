import { sinPartirHora } from "@/lib/crm/lista-clientes";
import type { Franja } from "@/lib/panel/formularios";
import { horasDelDia, nombreDeDias, ratosDelDia, SEMANA } from "@/lib/panel/horario-reglas";

/**
 * Los días con las mismas horas en un solo renglón («Lunes a viernes» y «8 a. m. a mediodía y 1 a 5 p. m.»), con las mismas palabras de
 * Mi horario, y al final los que no recibe a nadie. Sin ningún día con horas, nada.
 */
export function horarioJunto(franjas: Franja[]): { dia: string; texto: string }[] {
  const porHoras = new Map<string, number[]>();
  for (const d of SEMANA) {
    const horas = horasDelDia(ratosDelDia(franjas, d));
    porHoras.set(horas, [...(porHoras.get(horas) ?? []), d]);
  }
  const sin = porHoras.get("");
  porHoras.delete("");
  if (!porHoras.size) return [];
  const juntos = [...porHoras].map(([horas, dias]) => ({ dia: nombreDeDias(dias), texto: sinPartirHora(horas) }));
  return sin ? [...juntos, { dia: nombreDeDias(sin), texto: "Sin visitas" }] : juntos;
}
