// Con internet lento se empieza a escribir antes de que la pantalla termine de cargar, y React no se entera de eso: aquí se recoge.
import { useEffect } from "react";

/** ¿El formulario ya tiene algo que no venía con la pantalla? */
export const yaTocado = (form: HTMLFormElement): boolean =>
  [...form.elements].some((c) => {
    if (c instanceof HTMLTextAreaElement) return c.value !== c.defaultValue;
    if (!(c instanceof HTMLInputElement) || c.type === "hidden") return false;
    return c.type === "radio" || c.type === "checkbox" ? c.checked !== c.defaultChecked : c.value !== c.defaultValue;
  });

/** Lo que ya se había escrito en una caja que lleva React. Si además se repuso algo de antes, quedan los dos. */
export function useLoYaEscrito(caja: React.RefObject<HTMLTextAreaElement | null>, poner: (cambio: (t: string) => string) => void) {
  useEffect(() => {
    const ya = caja.current?.value;
    if (!ya) return;
    // Un momento después: primero se repone lo de antes (useBorradorTexto).
    const reloj = setTimeout(() => poner((t) => (t.includes(ya) ? t : [t, ya].filter(Boolean).join("\n"))));
    return () => clearTimeout(reloj);
  }, [caja, poner]);
}
