"use client";

import { useEffect, useState } from "react";
import "./ventanas.css";

/**
 * Lo que una ventana pide al abrirse cuando la pantalla que la abre no lo tiene a mano: mientras llega lo dice y, si falla, deja
 * volver a intentarlo. Para pedir otra cosa va con otra `key`.
 */
export function Pedido<T>({ url, alLlegar, children }: { url: string; alLlegar?: (d: T) => void; children: (d: T) => React.ReactNode }) {
  const [datos, setDatos] = useState<T | null>(null);
  const [fallo, setFallo] = useState(false);
  const [intento, setIntento] = useState(0);
  useEffect(() => {
    const corte = new AbortController();
    const pedir = async () => {
      try {
        const r = await fetch(url, { cache: "no-store", signal: corte.signal });
        // Con la sesión vencida el servidor manda a la entrada: eso llega bien, pero no es lo que se pidió.
        if (!r.ok || r.redirected) throw new Error(String(r.status));
        const d = (await r.json()) as T;
        if (corte.signal.aborted) return;
        setDatos(d);
        alLlegar?.(d);
      } catch {
        if (!corte.signal.aborted) setFallo(true);
      }
    };
    void pedir();
    return () => corte.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `alLlegar` es otra en cada dibujo: no hay que volver a pedir por eso
  }, [url, intento]);

  if (datos) return children(datos);
  if (!fallo) {
    return (
      <p className="u-cliente-espera" role="status">
        Un momento…
      </p>
    );
  }
  return (
    <div className="u-nota" data-tono="rojo" role="alert">
      <span>No pude traer sus datos. Revisa tu conexión.</span>
      <button
        type="button"
        className="u-boton"
        data-tamano="chico"
        onClick={() => {
          setFallo(false);
          setIntento((n) => n + 1);
        }}
      >
        Volver a intentarlo
      </button>
    </div>
  );
}
