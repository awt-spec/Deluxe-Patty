import { normalizarTelefono } from "../panel/formularios";
import { LIMITES, textoLibre } from "../panel/texto-libre";
import { leerBusca } from "./busca";
import type { Busca } from "./perfil";
import { enDias, leerDias } from "./seguimiento";

// Los datos de contacto de un cliente y el alta a mano de uno que no llegó por WhatsApp. Puro: cada error dice en qué campo es.

/** De dónde puede venir un cliente, con las palabras de la pantalla. Son los que admite la base. */
export const ORIGENES = [
  { valor: "referido", nombre: "Me lo recomendaron" },
  { valor: "whatsapp", nombre: "Me escribió por WhatsApp" },
  { valor: "anuncio", nombre: "Vio un anuncio de Encuentra24" },
  { valor: "correo", nombre: "Me escribió un correo" },
  { valor: "busqueda", nombre: "De la búsqueda de dueños" },
  { valor: "otro", nombre: "Me llamó o lo conocí en persona" },
] as const;
export type Origen = (typeof ORIGENES)[number]["valor"];

type Leido<T> = { ok: true; valor: T } | { ok: false; motivo: string };

const texto = (f: FormData, k: string) => String(f.get(k) ?? "");
/** En un nombre los saltos de línea son de haberlo pegado. */
export const leerNombre = (v: unknown) => textoLibre(String(v ?? "").replace(/\s+/g, " "), LIMITES.nombre, "El nombre");

/** En minúsculas; vacío → null. */
export function leerCorreo(v: unknown): Leido<string | null> {
  const leido = textoLibre(v, 254, "El correo");
  if (!leido.ok || !leido.valor) return leido;
  if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/.test(leido.valor)) return { ok: false, motivo: "Revisa el correo: tiene que ser como nombre@ejemplo.com." };
  return { ok: true, valor: leido.valor.toLowerCase() };
}

/** Con el código del país. Nadie se queda sin uno: por él se sabe quién escribe. */
export function leerTelefono(v: unknown): Leido<string> {
  const escrito = String(v ?? "").trim();
  if (!escrito) return { ok: false, motivo: "Escribe el teléfono." };
  const valor = normalizarTelefono(escrito);
  return valor ? { ok: true, valor } : { ok: false, motivo: "Revisa el teléfono: 8 números, o con + y el código si es de otro país, así: +1 305 555 0199." };
}

export interface ClienteNuevo {
  telefono: string;
  nombre: string | null;
  email: string | null;
  origen: Origen;
  notas: string | null;
  busca: Busca;
  seguimiento_fecha: string | null;
}

/** Campos: `telefono`, `nombre`, `email`, `origen`, `notas`, lo que busca (`leerBusca`) y `seguimiento_dias`. `hoy`: AAAA-MM-DD. */
export function leerClienteNuevo(
  f: FormData,
  hoy: string,
): { ok: true; cliente: ClienteNuevo; desconocidas: string[]; duda: string | null } | { ok: false; motivo: string; campo: string } {
  const mal = (campo: string, motivo: string) => ({ ok: false as const, motivo, campo });
  const telefono = leerTelefono(f.get("telefono"));
  if (!telefono.ok) return mal("telefono", telefono.motivo);
  const nombre = leerNombre(f.get("nombre"));
  if (!nombre.ok) return mal("nombre", nombre.motivo);
  const email = leerCorreo(f.get("email"));
  if (!email.ok) return mal("email", email.motivo);
  const notas = textoLibre(f.get("notas"), LIMITES.notas, "Las notas");
  if (!notas.ok) return mal("notas", notas.motivo);
  const busca = leerBusca(f, {});
  if (!busca.ok) return mal(busca.campo, busca.motivo);
  const dias = leerDias(f.get("seguimiento_dias"));
  return {
    ok: true,
    cliente: {
      telefono: telefono.valor,
      nombre: nombre.valor,
      email: email.valor,
      origen: ORIGENES.find((o) => o.valor === texto(f, "origen"))?.valor ?? "otro",
      notas: notas.valor,
      busca: busca.busca,
      seguimiento_fecha: dias ? enDias(hoy, dias) : null,
    },
    desconocidas: busca.desconocidas,
    duda: busca.duda,
  };
}
