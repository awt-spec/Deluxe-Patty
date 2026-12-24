// Lo que contesta una acción del servidor a su formulario (app/panel/ui/formulario.tsx). La pantalla no salta ni pierde lo
// escrito: si salió bien, un aviso flotante (con "Deshacer" si se puede); si no, el motivo al lado del campo.

export type Resultado =
  | { ok: true; aviso?: string; deshacer?: Record<string, string>; ir?: string }
  | { ok: false; error: string; campo?: string; seguir?: string; enlace?: { href: string; texto: string } };

/** `deshacer`: lo que hay que mandar para volver atrás. `ir`: pantalla del panel a la que se pasa. */
export function bien(aviso?: string, extra: { deshacer?: Record<string, string>; ir?: string } = {}): Resultado {
  return { ok: true, ...(aviso ? { aviso } : {}), ...extra };
}

/**
 * `campo`: el `name` del campo con el problema; sin él, el motivo sale al pie del formulario.
 * `seguir`: no es un error sino una duda ("Llegarías 25 min tarde"): sale un botón con ese texto y, al tocarlo, se manda lo mismo
 * con `seguro=si` (ver `esSeguro`). `enlace`: adónde ir a arreglarlo ("Abrir su ficha").
 */
export function mal(error: string, campo?: string, extra: { seguir?: string; enlace?: { href: string; texto: string } } = {}): Resultado {
  return { ok: false, error, ...(campo ? { campo } : {}), ...extra };
}

/** La persona ya leyó la duda y dijo que sí. */
export const esSeguro = (f: FormData) => f.get("seguro") === "si";

/** ¿Es lo mismo que ya se mandó? Si después de una duda se cambió un campo, la duda era de otra cosa y hay que volver a revisar. */
export function mismosDatos(a: FormData, b: FormData): boolean {
  const lista = (f: FormData) =>
    JSON.stringify([...f].filter(([k]) => k !== "seguro" && k !== "envio").map(([k, v]) => [k, typeof v === "string" ? v : [v.name, v.size, v.lastModified]]));
  return lista(a) === lista(b);
}

export function aFormulario(datos: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(datos)) f.set(k, v);
  return f;
}
