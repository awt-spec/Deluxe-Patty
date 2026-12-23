"use client";

import { unstable_rethrow, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Resultado } from "@/lib/panel/resultado";
import { IconoCerrar, IconoCheck } from "../iconos";

// El resultado de lo que se acaba de hacer, abajo y sin mover la pantalla: "Laura pasó a Visita · Deshacer".

interface Aviso {
  texto: string;
  tono?: "bien" | "mal";
  deshacer?: () => Promise<Resultado | void>;
}

const EVENTO = "u-avisar";

export function avisar(aviso: Aviso) {
  window.dispatchEvent(new CustomEvent<Aviso>(EVENTO, { detail: aviso }));
}

const DURA = { bien: 6000, mal: 14000, deshacer: 12000 };

export function AvisosFlotantes() {
  const [aviso, setAviso] = useState<(Aviso & { n: number }) | null>(null);
  const [trabajando, setTrabajando] = useState(false);
  const router = useRouter();
  const cuenta = useRef(0);
  const reloj = useRef<ReturnType<typeof setTimeout> | null>(null);

  const parar = useCallback(() => {
    if (reloj.current) clearTimeout(reloj.current);
    reloj.current = null;
  }, []);
  const correr = useCallback(
    (a: Aviso) => {
      parar();
      reloj.current = setTimeout(() => setAviso(null), a.deshacer ? DURA.deshacer : DURA[a.tono ?? "bien"]);
    },
    [parar],
  );

  useEffect(() => {
    const llega = (e: Event) => {
      const a = (e as CustomEvent<Aviso>).detail;
      setTrabajando(false);
      setAviso({ ...a, n: ++cuenta.current });
      correr(a);
    };
    window.addEventListener(EVENTO, llega);
    return () => {
      window.removeEventListener(EVENTO, llega);
      parar();
    };
  }, [correr, parar]);

  const deshacer = async () => {
    if (!aviso?.deshacer || trabajando) return;
    parar();
    setTrabajando(true);
    try {
      const r = await aviso.deshacer();
      // Lo que se deshizo podía ser justo la página en que está (una casa recién creada): lo lleva de vuelta.
      if (r?.ok && r.ir) router.push(r.ir);
      avisar(r && !r.ok ? { texto: r.error, tono: "mal" } : { texto: r?.aviso ?? "Listo, quedó como estaba." });
    } catch (e) {
      unstable_rethrow(e);
      avisar({ texto: "No se pudo deshacer. Revisa la conexión y vuelve a intentarlo.", tono: "mal" });
    }
  };

  // La caja siempre está: así el lector de pantalla anuncia el texto cuando llega.
  return (
    <div className="u-flotante" role="status" aria-live="polite" data-patty="aviso-flotante">
      {aviso && (
        <div
          key={aviso.n}
          className="u-flotante-aviso"
          data-tono={aviso.tono ?? "bien"}
          onPointerEnter={parar}
          onPointerLeave={() => correr(aviso)}
          onFocus={parar}
          onBlur={() => correr(aviso)}
        >
          {aviso.tono !== "mal" && <IconoCheck tamano={18} />}
          <span className="u-flotante-texto">{aviso.texto}</span>
          {aviso.deshacer && (
            <button type="button" className="u-flotante-boton" onClick={deshacer} disabled={trabajando}>
              {trabajando ? "Un momento…" : "Deshacer"}
            </button>
          )}
          <button type="button" className="u-flotante-cerrar" aria-label="Cerrar el aviso" onClick={() => setAviso(null)}>
            <IconoCerrar tamano={16} />
          </button>
        </div>
      )}
    </div>
  );
}
