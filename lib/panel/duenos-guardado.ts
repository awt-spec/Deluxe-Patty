import { almacenSesion, esObjeto, esTexto, leerAlmacen, type Validador } from "./almacen";
import { claveBorrador, VIDA_BORRADOR_MS } from "./borrador";
import { MAX_NOTAS_DUENO } from "./duenos";
import { CANALES_MENSAJE, MAX_MENSAJE_DUENO, type MensajeDueno } from "./mensaje-dueno";

// Lo que hay en la ficha de un dueño y todavía no está en la base: sus datos sin guardar y los mensajes que preparó la asistente, con lo
// que el corredor les cambió. Se queda en esta pestaña un día, como los demás formularios del panel: cerrar la ficha no lo pierde, y
// recargar la página tampoco (el teléfono la recarga solo al volver de WhatsApp, y el panel cuando se publica una versión nueva).

export type DatosDueno = Record<"telefono" | "nombre" | "notas", string>;

export interface Preparados {
  mensajes: MensajeDueno[];
  /** Los de antes de pedir otra versión, con lo que el corredor les cambió: se puede volver a ellos. */
  antes: MensajeDueno[] | null;
  aviso: string | null;
}

export function validarDatosDueno(v: unknown): DatosDueno | null {
  if (!esObjeto(v) || !esTexto(v.telefono) || !esTexto(v.nombre) || !esTexto(v.notas)) return null;
  return { telefono: v.telefono.slice(0, 40), nombre: v.nombre.slice(0, 120), notas: v.notas.slice(0, MAX_NOTAS_DUENO) };
}

/** Los tres, en su orden; si falta uno no sirven. */
function losTres(v: unknown): MensajeDueno[] | null {
  if (!Array.isArray(v)) return null;
  const tres = CANALES_MENSAJE.flatMap(({ clave }): MensajeDueno[] => {
    const m = v.find((x) => esObjeto(x) && x.canal === clave && esTexto(x.texto)) as MensajeDueno | undefined;
    return m ? [{ canal: clave, texto: m.texto.slice(0, MAX_MENSAJE_DUENO) }] : [];
  });
  return tres.length === CANALES_MENSAJE.length ? tres : null;
}

export function validarPreparados(v: unknown): Preparados | null {
  if (!esObjeto(v)) return null;
  const mensajes = losTres(v.mensajes);
  return mensajes && { mensajes, antes: losTres(v.antes), aviso: esTexto(v.aviso) ? v.aviso.slice(0, 300) : null };
}

/** Un valor por dueño. Solo en el navegador: en el servidor nadie lo llama. */
export function porDueno<T>(nombre: string, validar: Validador<T>, almacen: () => Pick<Storage, "getItem" | "setItem" | "removeItem"> | null = almacenSesion) {
  // Si el navegador no deja guardar (almacén lleno o bloqueado), al menos aguanta cerrar la ficha.
  const memoria = new Map<string, T>();
  const clave = (id: string) => claveBorrador("/panel/duenos", `${nombre}-${id}`);
  return {
    leer(id: string): T | null {
      const vigente = (x: unknown) => {
        if (!esObjeto(x) || typeof x.t !== "number") return null;
        const hace = Date.now() - x.t;
        return hace > VIDA_BORRADOR_MS || hace < -60_000 ? null : validar(x.v);
      };
      return memoria.get(id) ?? leerAlmacen(almacen(), clave(id), vigente);
    },
    /** `null` lo borra. */
    guardar(id: string, valor: T | null) {
      if (valor === null) memoria.delete(id);
      else memoria.set(id, valor);
      try {
        if (valor === null) almacen()?.removeItem(clave(id));
        else almacen()?.setItem(clave(id), JSON.stringify({ t: Date.now(), v: valor }));
      } catch {
        // Lleno o bloqueado: queda en memoria hasta que se recargue la página.
      }
    },
  };
}
