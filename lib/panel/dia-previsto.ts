import { conPunto, diaLargo, horaConArticulo, horaCorta, rangoBloqueo } from "../agenda/formato";
import { dudasDeVisita, visitaEncima, yaPaso } from "../agenda/revisar-hora";
import { rutaDelDia, zonaDeCasa, type VisitaRuta } from "../agenda/ruta";
import { activa } from "../agenda/estado-visita";
import { fechaIso, fechaLocal } from "../agenda/tiempo";
import { sinPartirHora } from "../crm/lista-clientes";
import type { Corredor } from "../datos/tipos";
import type { Agenda } from "./agenda-datos";
import { comoSeLlama, sinPartir } from "./visita-reglas";

// Cómo queda el día con la visita que se está por agendar o mover ya puesta: la misma ruta de la agenda (lib/agenda/ruta.ts) y las
// mismas dudas que se van a preguntar al guardar (lib/agenda/revisar-hora.ts). Puro; se pide con `comoQuedaElDia`.

interface ParadaPrevista {
  id: string;
  /** La que se está agendando o moviendo. */
  esta: boolean;
  hora: string;
  /** "la 1:00 p. m.", "las 2:00 p. m." */
  hasta: string;
  /** null en la nueva: la pantalla ya sabe de quién es. */
  quien: string | null;
  donde: string | null;
  /** "Sal de Lindora a las 9:35 a. m. (25 min)". null si no se sabe, ya pasó o las dos visitas se enciman: ahí no hay camino que decir. */
  salida: string | null;
  tarde: boolean;
}

export interface DiaPrevisto {
  /** "jueves 24 de diciembre" */
  dia: string;
  paradas: ParadaPrevista[];
  /** Lo que apartó ese día: "jueves 24 de diciembre, de 1:00 p. m. a 5:00 p. m." */
  apartado: string[];
  /** Encima de otra visita, o a una hora que ya pasó: así no se puede guardar. */
  problema: string | null;
  /** Lo que se le va a preguntar antes de guardar. */
  dudas: string[];
  /** "Vuelves a Lindora cerca de las 5:15 p. m." */
  vuelta: string | null;
}

const NUEVA = "nueva";

interface Puesta extends VisitaRuta {
  quien: string | null;
}

export function diaPrevisto({
  agenda,
  corredor,
  inicio,
  minutos,
  casa,
  mover,
  ahora,
}: {
  /** Lo que ya hay ese día (`leerAgenda`). */
  agenda: Agenda;
  corredor: Corredor;
  inicio: Date;
  minutos: number;
  casa: { zona: string | null; canton: string | null } | null;
  /** La visita que se mueve: la de antes no cuenta. */
  mover?: string;
  ahora: Date;
}): DiaPrevisto {
  const zona = corredor.zona_horaria;
  const fin = new Date(inicio.getTime() + minutos * 60_000);
  const visitas: Puesta[] = agenda.visitas
    .filter((v) => v.id !== mover)
    .map((v) => ({ id: v.id, inicio: v.inicio, fin: v.fin, estado: v.estado, casa: v.casa, quien: comoSeLlama(v.cliente) }));
  const nueva: Puesta = { id: NUEVA, inicio: inicio.toISOString(), fin: fin.toISOString(), estado: "agendada", casa, quien: null };
  const enPie = visitas.filter((v) => activa(v.estado));
  const encima = visitaEncima({ inicio, fin }, enPie);
  const { paradas, vuelta } = rutaDelDia({ fecha: fechaIso(fechaLocal(inicio, zona)), visitas: [...visitas, nueva], horarios: agenda.horarios, apartado: agenda.apartado, corredor, ahora });
  const reloj = (cuando: string) => sinPartirHora(horaCorta(new Date(cuando), zona));
  const deHasta = (v: { inicio: string; fin: string }) => `de ${reloj(v.inicio)} a ${reloj(v.fin)}`;
  return {
    dia: diaLargo(inicio, zona),
    paradas: paradas.map((p) => {
      const llegaTarde = (p.traslado?.tarde ?? 0) > 0;
      const salida = encima && llegaTarde ? null : p.salida;
      return {
        id: p.visita.id,
        esta: p.visita.id === NUEVA,
        hora: reloj(p.visita.inicio),
        hasta: sinPartirHora(horaConArticulo(new Date(p.visita.fin), zona)),
        quien: p.visita.quien,
        donde: p.zona,
        salida: salida && sinPartir(salida),
        tarde: llegaTarde && salida !== null,
      };
    }),
    apartado: agenda.apartado.map((b) => sinPartirHora(rangoBloqueo(b, zona))),
    problema: yaPaso(inicio, ahora) ? "Esa hora ya pasó. Elige una más tarde." : encima ? conPunto(`A esa hora ya tienes la visita de ${encima.quien}, ${deHasta(encima)}`) : null,
    dudas: encima
      ? []
      : dudasDeVisita({ inicio, fin, ahora, zona, franjas: agenda.horarios, bloqueos: agenda.apartado, zonaCasa: zonaDeCasa(casa), otras: enPie.map((v) => ({ inicio: v.inicio, fin: v.fin, zona: zonaDeCasa(v.casa) })) }).map(sinPartir),
    vuelta: vuelta ? conPunto(sinPartirHora(`Vuelves a ${vuelta.a} cerca de ${horaConArticulo(vuelta.hora, zona)}`)) : null,
  };
}
