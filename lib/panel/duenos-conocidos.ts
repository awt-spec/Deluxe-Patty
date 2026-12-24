import { telefonoBonito } from "../crm/perfil";
import { nombreDistingue } from "../encuentra24/conocidos";
import { paraBuscar } from "./formato-panel";

// La lista de Corredores conocidos: cómo se llama cada uno y con qué lo reconoce la búsqueda, para que se vea a quién le falta algo
// antes de que un anuncio suyo se cuele. Sigue las reglas de `esConocido` (lib/encuentra24/conocidos.ts). Puro.

export interface Conocido {
  id: string;
  nombre: string | null;
  telefono: string | null;
  empresa: string | null;
  anunciante_e24_id: string | null;
  created_at: string;
}

/** Cómo se le llama en la lista y lo demás que se sabe de él, sin repetir. */
export function comoSeLlama(c: Pick<Conocido, "nombre" | "telefono" | "empresa">): { nombre: string; empresa: string | null; telefono: string | null } {
  const empresa = c.empresa?.trim() || null;
  const telefono = c.telefono ? telefonoBonito(c.telefono) : null;
  const nombre = c.nombre?.trim();
  // «Gerardo (Casas del Oeste)» ya dice su empresa.
  if (nombre) return { nombre, empresa: empresa && !paraBuscar(nombre).includes(paraBuscar(empresa)) ? empresa : null, telefono };
  if (empresa) return { nombre: empresa, empresa: null, telefono };
  return { nombre: telefono ?? "Cuenta de Encuentra24", empresa: null, telefono: null };
}

/** Con qué se reconoce: "Por su teléfono y su nombre", "Por su cuenta de Encuentra24"… null si con lo que hay no alcanza. */
export function seReconocePor(c: Pick<Conocido, "nombre" | "telefono" | "anunciante_e24_id">): string | null {
  const cuenta = !!c.anunciante_e24_id;
  const con = [
    cuenta && "su cuenta de Encuentra24",
    (c.telefono ?? "").replace(/\D/g, "").length >= 8 && "su teléfono",
    // Con cuenta, el nombre no se mira: lo puede tener otra persona.
    !cuenta && !!c.nombre && nombreDistingue(c.nombre) && "su nombre",
  ].filter((x): x is string => !!x);
  return con.length ? `Por ${con.join(" y ")}` : null;
}
