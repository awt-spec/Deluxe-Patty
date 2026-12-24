"use client";

import { unstable_rethrow } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { clasificarFalla, mensajeDeFalla } from "@/lib/panel/fallas";
import { puedeCompartir } from "@/lib/redes/compartir";
import { bajarArchivo } from "../../conversaciones/adjuntos";
import { IconoAlerta, IconoDocumento } from "../../iconos";
import { fichaDeCasaPatty } from "../../patty-herramientas-acciones";
import { IconoDescargar } from "../../patty-iconos";
import { BotonCompartir } from "../../redes/copiar-compartir";
import { Dialogo } from "../../ui/dialogo";
import { Nota } from "../../ui/piezas";
import { useFicha } from "./contexto";
import { Esperando } from "./informe";

/** La ficha de la casa en PDF, con la marca de la corredora: se arma, se ve y se descarga sin salir de aquí. */
export function FichaEnPdf({ abierta, alCerrar }: { abierta: boolean; alCerrar: () => void }) {
  return (
    <Dialogo abierto={abierta} alCerrar={alCerrar} titulo="Ficha en PDF" ancho="grande">
      <Armarla alCerrar={alCerrar} />
    </Dialogo>
  );
}

/** `direccion`: del archivo ya bajado, que se descarga; si no se pudo bajar, la pública, que se abre aparte. */
type Lista = { direccion: string; nombre: string; archivo: File | null };

function Armarla({ alCerrar }: { alCerrar: () => void }) {
  const { f, mandar } = useFicha();
  const [lista, setLista] = useState<Lista | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pedida = useRef(false);
  useEffect(() => {
    if (pedida.current) return;
    pedida.current = true;
    const armar = async () => {
      try {
        const r = await fichaDeCasaPatty(f.id);
        if (!r.ok) return setError(r.motivo);
        const archivo = await bajarArchivo(r.url, r.nombre);
        setLista({ nombre: r.nombre, archivo, direccion: archivo ? URL.createObjectURL(archivo) : r.url });
      } catch (e) {
        unstable_rethrow(e);
        setError(clasificarFalla(e) === "vieja" ? mensajeDeFalla("vieja") : "No pude armar la ficha. Revisa tu conexión y vuelve a intentarlo.");
      }
    };
    void armar();
  }, [f.id]);

  if (error)
    return (
      <Nota tono="rojo" rol="alert" Icono={IconoAlerta}>
        {error}
      </Nota>
    );
  if (!lista) return <Esperando texto="Armando la ficha con sus fotos y tu marca…" />;
  const { archivo, direccion, nombre } = lista;
  return (
    <div className="u-casa-informe-forma">
      <iframe src={direccion} title={nombre} className="u-casa-pdf u-solo-pc" />
      <Nota tono="verde" Icono={IconoDocumento}>
        La ficha está lista: {nombre}
      </Nota>
      {f.sinFotosPropias && <p className="u-suave">Esta casa no tiene fotos subidas aquí: la ficha salió sin fotos.</p>}
      <div className="u-dialogo-botones u-casa-pegados">
        {f.casa.estado === "activa" && (
          <button
            type="button"
            className="u-boton"
            onClick={() => {
              alCerrar();
              mandar(null, "ficha");
            }}
          >
            Mandársela a un cliente
          </button>
        )}
        {archivo && puedeCompartir(navigator, archivo) && <BotonCompartir que={archivo} alternativa="Usa «Descargar»." />}
        <a href={direccion} download={archivo ? nombre : undefined} target={archivo ? undefined : "_blank"} rel="noreferrer" className="u-boton" data-tipo="primario">
          <IconoDescargar tamano={18} />
          Descargar
        </a>
      </div>
    </div>
  );
}
