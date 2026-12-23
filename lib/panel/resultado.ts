// Lo que contesta una acción del servidor a su formulario (app/panel/ui/formulario.tsx). La pantalla no salta ni pierde lo
// escrito: si salió bien, un aviso flotante (con "Deshacer" si se puede); si no, el motivo al lado del campo.

export type Resultado =
  | { ok: true; aviso?: string; deshacer?: Record<string, string>; ir?: string }
  | { ok: false; error: string; campo?: string };

/** `deshacer`: lo que hay que mandar para volver atrás. `ir`: pantalla del panel a la que se pasa. */
export function bien(aviso?: string, extra: { deshacer?: Record<string, string>; ir?: string } = {}): Resultado {
  return { ok: true, ...(aviso ? { aviso } : {}), ...extra };
}

/** `campo`: el `name` del campo con el problema; sin él, el motivo sale al pie del formulario. */
export function mal(error: string, campo?: string): Resultado {
  return { ok: false, error, ...(campo ? { campo } : {}) };
}

export function aFormulario(datos: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(datos)) f.set(k, v);
  return f;
}
