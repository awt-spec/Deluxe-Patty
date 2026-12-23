"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { startTransition, useSyncExternalStore } from "react";
import { clasificarFalla, codigoDeFalla, type Falla } from "@/lib/panel/fallas";
import { IconoAlerta, IconoCandado } from "./iconos";
import { SinPantalla } from "./salidas";

// Error en una pantalla del panel: se muestra dentro del panel (con la barra y el menú), así Patty y las demás secciones siguen a
// mano. En palabras de todos los días: nada de "TypeError: Failed to fetch"; para soporte, un código corto.

const DICE: Record<Exclude<Falla, "grande">, [titulo: string, texto: string]> = {
  "sin-conexion": ["Parece que no hay conexión", "Lo que escribiste sigue aquí cuando vuelva. Revisa el wifi o los datos y toca «Reintentar»."],
  sesion: ["Puede que tu sesión se haya cerrado", "Entra de nuevo y sigues donde estabas. Lo que escribiste queda guardado en esta pestaña."],
  generica: ["Esta pantalla no abrió bien", "Vuelve a intentarlo. Si sigue pasando, dale a soporte el código de abajo."],
};

const alCambiarLaRed = (avisar: () => void) => {
  window.addEventListener("online", avisar);
  window.addEventListener("offline", avisar);
  return () => {
    window.removeEventListener("online", avisar);
    window.removeEventListener("offline", avisar);
  };
};

export default function ErrorPanel({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const router = useRouter();
  const ruta = usePathname();
  const busqueda = useSearchParams().toString();
  const enLinea = useSyncExternalStore(alCambiarLaRed, () => navigator.onLine, () => true);
  const falla = clasificarFalla(error, { enLinea });
  const [titulo, texto] = DICE[falla === "grande" ? "generica" : falla];
  // Vuelve a pedir los datos al servidor y a pintar la pantalla (reset solo no los pide de nuevo).
  const reintentar = () =>
    startTransition(() => {
      router.refresh();
      reset();
    });
  return (
    <SinPantalla
      icono={falla === "sesion" ? <IconoCandado tamano={22} /> : <IconoAlerta tamano={22} />}
      titulo={titulo}
      nota={falla === "generica" ? `Código para soporte: ${codigoDeFalla(error)}` : undefined}
      accion={
        <>
          {falla === "sesion" && (
            <a href={`/entrar?aviso=sesion&volver=${encodeURIComponent(busqueda ? `${ruta}?${busqueda}` : ruta)}`} className="u-boton" data-tipo="primario">
              Entrar de nuevo
            </a>
          )}
          <button type="button" className="u-boton" data-tipo={falla === "sesion" ? undefined : "primario"} onClick={reintentar}>
            Reintentar
          </button>
        </>
      }
    >
      {texto}
    </SinPantalla>
  );
}
