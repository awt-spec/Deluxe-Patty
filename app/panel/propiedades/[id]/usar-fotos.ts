import { unstable_rethrow } from "next/navigation";
import { useCallback, useMemo, useRef, useState } from "react";
import type { Foto } from "@/lib/datos/tipos";
import { clasificarFalla, mensajeDeFalla } from "@/lib/panel/fallas";
import { aFormulario } from "@/lib/panel/resultado";
import { ordenarSegun } from "@/lib/propiedades/orden-fotos";
import { avisar, avisarFalla } from "../../ui/aviso-flotante";
import { ordenarFotosCasa } from "./acciones";
import { editarFotoRedes, mejorarFotoRedes } from "./redes/acciones";

/**
 * Las fotos en el orden que se ve. Al soltar una queda en su lugar de una vez y se guarda detrás; si se mueve otra mientras tanto, se
 * guarda después, solo el último orden. Si no se pudo guardar, vuelven a como estaban.
 */
export function useOrden(id: string, guardadas: Foto[]) {
  const [orden, setOrden] = useState<string[] | null>(null);
  const cola = useRef<{ siguiente: string[] | null; guardando: boolean }>({ siguiente: null, guardando: false });
  const fotos = useMemo(() => (orden && ordenarSegun(guardadas, orden)) ?? guardadas, [orden, guardadas]);

  const ordenar = useCallback(
    async (urls: string[]) => {
      setOrden(urls);
      cola.current.siguiente = urls;
      if (cola.current.guardando) return;
      cola.current.guardando = true;
      try {
        while (cola.current.siguiente) {
          const este: string[] = cola.current.siguiente;
          cola.current.siguiente = null;
          const r = await ordenarFotosCasa(aFormulario({ id, orden: JSON.stringify(este) }));
          if (cola.current.siguiente) continue;
          if (!r.ok) {
            setOrden(null);
            avisar({ texto: r.error, tono: "mal" });
          } else if (r.aviso) {
            const vuelta = r.deshacer;
            avisar({
              texto: r.aviso,
              deshacer:
                vuelta &&
                (() => {
                  setOrden(null);
                  return ordenarFotosCasa(aFormulario(vuelta));
                }),
            });
          }
        }
      } catch (e) {
        unstable_rethrow(e);
        cola.current.siguiente = null;
        setOrden(null);
        avisarFalla(e, "No se pudo guardar el orden. Revisa la conexión y vuelve a intentarlo.");
      } finally {
        cola.current.guardando = false;
      }
    },
    [id],
  );
  return { fotos, ordenar };
}

/** Lo que se le puede pedir a la IA sobre una foto. Siempre sale otra imagen: la original no se toca. */
export type PedidoIA = { tipo: "mejorar" } | { tipo: "quitar_objetos"; que: string } | { tipo: "amueblar"; estilo: string; cuarto: string };

const pedirla = (id: string, url: string, pedido: PedidoIA) => (pedido.tipo === "mejorar" ? mejorarFotoRedes(id, url) : editarFotoRedes(id, url, pedido));
const LISTA: Record<PedidoIA["tipo"], string> = {
  mejorar: "Lista la foto mejorada. Compárala con la original antes de publicarla.",
  quitar_objetos: "Lista la imagen. Es ilustrativa: tu foto sigue igual.",
  amueblar: "Lista la imagen. Es ilustrativa: tu foto sigue igual.",
};
const SIN_RED = "No se pudo hacer la imagen. Revisa la conexión y vuelve a intentarlo.";

/** Las imágenes con IA tardan un minuto o más: lo que está en curso se recuerda aunque se cierre la foto. */
export function useFotosConIA(id: string) {
  const [enCurso, setEnCurso] = useState<readonly string[]>([]);
  const [avance, setAvance] = useState<{ van: number; total: number } | null>(null);
  const parar = useRef(false);

  /** La dirección de la imagen nueva, o null si no salió (ya se dijo por qué). */
  const conIA = useCallback(
    async (url: string, pedido: PedidoIA): Promise<string | null> => {
      setEnCurso((c) => [...c, url]);
      try {
        const r = await pedirla(id, url, pedido);
        avisar(r.ok ? { texto: LISTA[pedido.tipo] } : { texto: r.motivo, tono: "mal" });
        return r.ok ? r.url : null;
      } catch (e) {
        unstable_rethrow(e);
        avisarFalla(e, SIN_RED);
        return null;
      } finally {
        setEnCurso((c) => c.filter((u) => u !== url));
      }
    },
    [id],
  );

  /** Mejora las elegidas de a una. Se detiene si una falla (casi siempre es el tope o la conexión) o si ella lo pide. */
  const mejorarVarias = useCallback(
    async (urls: string[]) => {
      parar.current = false;
      let van = 0;
      let motivo: string | null = null;
      setAvance({ van, total: urls.length });
      try {
        for (const url of urls) {
          if (parar.current) break;
          setEnCurso((c) => [...c, url]);
          const r = await pedirla(id, url, { tipo: "mejorar" }).finally(() => setEnCurso((c) => c.filter((u) => u !== url)));
          if (!r.ok) {
            motivo = r.motivo;
            break;
          }
          setAvance({ van: ++van, total: urls.length });
        }
      } catch (e) {
        unstable_rethrow(e);
        motivo = clasificarFalla(e) === "vieja" ? mensajeDeFalla("vieja") : SIN_RED;
      } finally {
        setAvance(null);
      }
      const hechas = `Mejoré ${van} de ${urls.length}.`;
      if (motivo) avisar({ texto: van ? `${hechas} Me detuve: ${motivo}` : motivo, tono: "mal" });
      else avisar({ texto: van === urls.length ? (van === 1 ? LISTA.mejorar : `Listas las ${van} mejoradas. Compáralas con las originales antes de publicarlas.`) : `${hechas} Me detuve.` });
    },
    [id],
  );
  const detener = useCallback(() => {
    parar.current = true;
  }, []);
  return { enCurso, avance, conIA, mejorarVarias, detener };
}
