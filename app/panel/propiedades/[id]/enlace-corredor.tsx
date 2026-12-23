"use client";

import { useEffect, useId, useState } from "react";
import { puedeCompartir } from "@/lib/redes/compartir";
import { IconoAlerta } from "../../iconos";
import { BotonCompartir, BotonCopiar } from "../../redes/copiar-compartir";
import { Dialogo } from "../../ui/dialogo";
import { BotonEnlace, Nota } from "../../ui/piezas";
import { useFicha } from "./contexto";
import type { EnlacesDeCasa } from "./enlaces/route";
import { Esperando } from "./informe";

/** «Modo corredor»: el enlace de la casa en el sitio, sin los datos de contacto, para pasárselo a otro corredor. */
export function EnlaceCorredor({ abierto, alCerrar }: { abierto: boolean; alCerrar: () => void }) {
  return (
    <Dialogo abierto={abierto} alCerrar={alCerrar} titulo="Modo corredor">
      <Enlace />
    </Dialogo>
  );
}

function Enlace() {
  const { f } = useFicha();
  /** undefined: el sitio todavía no contesta; null: no la tiene o no contestó. */
  const [enlace, setEnlace] = useState<string | null | undefined>(undefined);
  const id = useId();
  useEffect(() => {
    const cortar = new AbortController();
    fetch(`/panel/propiedades/${encodeURIComponent(f.id)}/enlaces`, { cache: "no-store", signal: cortar.signal })
      .then(async (r) => {
        if (!r.ok || r.redirected) throw new Error(String(r.status));
        setEnlace(((await r.json()) as EnlacesDeCasa).corredor);
      })
      .catch(() => {
        if (!cortar.signal.aborted) setEnlace(null);
      });
    return () => cortar.abort();
  }, [f.id]);

  if (enlace === undefined) return <Esperando texto="Buscando el enlace en tu sitio…" />;
  if (enlace === null)
    return (
      <Nota tono="ambar" Icono={IconoAlerta}>
        No encontré esta casa en tu sitio web. Si la acabas de publicar, espera unos minutos y vuelve a intentarlo.
      </Nota>
    );
  return (
    <div className="u-casa-informe-forma">
      <p className="u-casa-texto">Enlace de esta casa sin tus datos de contacto, para pasárselo a otro corredor.</p>
      <label className="u-campo" htmlFor={id}>
        <span className="u-oculto">Enlace en modo corredor</span>
        <input id={id} readOnly value={enlace} className="u-entrada" onFocus={(e) => e.currentTarget.select()} />
      </label>
      <div className="u-dialogo-botones">
        <BotonEnlace href={enlace} fuera>
          Abrir
        </BotonEnlace>
        {puedeCompartir(navigator, enlace) && <BotonCompartir que={enlace} alternativa="Copia el enlace." />}
        <BotonCopiar texto={enlace} tipo="primario">
          Copiar
        </BotonCopiar>
      </div>
    </div>
  );
}
