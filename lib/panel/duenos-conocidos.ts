import { telefonoBonito } from "../crm/perfil";
import { nombreDistingue } from "../encuentra24/conocidos";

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

export const nombreConocido = (c: Pick<Conocido, "nombre" | "telefono">) => c.nombre?.trim() || (c.telefono ? telefonoBonito(c.telefono) : "Cuenta de Encuentra24");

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
