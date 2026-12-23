import { fechaIso, fechaLocal } from "@/lib/agenda/tiempo";
import { resumenBusca, telefonoBonito, type Busca, type Etapa } from "@/lib/crm/perfil";
import { nombreDelDia } from "@/lib/crm/seguimiento";
import { planDeUnir, type CasasDeUnir, type ClienteParaUnir, type RenglonUnion } from "@/lib/crm/unir";

// Lo que enseña la ventana de unir dos clientes (unir.tsx): con cuál, qué tiene cada uno y qué queda según cuál ficha se deje. Puro.

export interface Candidato {
  id: string;
  nombre: string;
  /** Teléfono y qué busca, para reconocerlo. */
  detalle: string;
  /** Por qué puede ser la misma persona; null si solo está en la lista. */
  por: "correo" | "nombre" | null;
}

export type ComoQueda = { puede: false; motivo: string } | { puede: true; pregunta: string; renglones: RenglonUnion[] };

export interface ParUnir {
  /** Las dos fichas; la primera es la que conviene dejar. */
  fichas: [FichaUnir, FichaUnir];
  /** Qué queda si la que se deja es esa. */
  siQueda: Record<string, ComoQueda>;
}

export interface FichaUnir {
  id: string;
  nombre: string;
  telefono: string;
  email: string | null;
  etapa: Etapa;
  /** Desde cuándo es cliente: "el martes 4 de noviembre". */
  desde: string;
}

const comoSeLlama = (c: { nombre: string | null; telefono: string }) => c.nombre?.trim() || telefonoBonito(c.telefono);

/** Los demás clientes, con los que se parecen por delante. */
export function candidatosDe(
  id: string,
  clientes: { id: string; nombre: string | null; telefono: string; busca: Busca }[],
  parecidos: { a: string; b: string; por: "correo" | "nombre" }[],
): Candidato[] {
  const porque = new Map(parecidos.flatMap((p) => (p.a === id ? [[p.b, p.por] as const] : p.b === id ? [[p.a, p.por] as const] : [])));
  return clientes
    .filter((c) => c.id !== id)
    .map((c) => ({
      id: c.id,
      nombre: comoSeLlama(c),
      detalle: [c.nombre?.trim() && telefonoBonito(c.telefono), resumenBusca(c.busca)].filter(Boolean).join(" · "),
      por: porque.get(c.id) ?? null,
    }))
    .sort((a, b) => Number(!a.por) - Number(!b.por) || a.nombre.localeCompare(b.nombre, "es"));
}

const VA: Etapa[] = ["perdido", "nuevo", "interesado", "visita", "negociando", "cerrado"];

/** Conviene dejar la que va más adelante y, si van igual, la que llegó primero. */
export function parDe(a: ClienteParaUnir, b: ClienteParaUnir, e: { ahora: Date; zona: string; casas: CasasDeUnir }): ParUnir {
  const hoy = fechaIso(fechaLocal(e.ahora, e.zona));
  const mejor = VA.indexOf(b.etapa) - VA.indexOf(a.etapa) || Date.parse(a.created_at) - Date.parse(b.created_at);
  const [primera, segunda] = mejor > 0 ? [b, a] : [a, b];
  const ficha = (c: ClienteParaUnir): FichaUnir => ({
    id: c.id,
    nombre: comoSeLlama(c),
    telefono: telefonoBonito(c.telefono),
    email: c.email,
    etapa: c.etapa,
    desde: `el ${nombreDelDia(fechaIso(fechaLocal(new Date(c.created_at), e.zona)), hoy)}`,
  });
  const queda = (x: ClienteParaUnir, y: ClienteParaUnir): ComoQueda => {
    const plan = planDeUnir(x, y, { hoy, zona: e.zona, casas: e.casas });
    // Lo que no tiene ninguno de los dos no dice nada.
    return plan.puede ? { puede: true, pregunta: plan.pregunta, renglones: plan.renglones.filter((r) => r.queda !== null || r.ojo) } : plan;
  };
  return { fichas: [ficha(primera), ficha(segunda)], siQueda: { [a.id]: queda(a, b), [b.id]: queda(b, a) } };
}
