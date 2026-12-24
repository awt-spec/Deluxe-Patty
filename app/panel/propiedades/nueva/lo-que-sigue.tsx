"use client";

import { useState, useTransition } from "react";
import { enPalabras, type CasaEditable, type Esencial } from "@/lib/propiedades/datos-casa";
import { IconoDocumento } from "../../iconos";
import { fichaDeCasaPatty } from "../../patty-herramientas-acciones";
import { avisar } from "../../ui/aviso-flotante";
import { CajaIcono, Fila } from "../../ui/piezas";
import { EditarBloque } from "../formulario-bloques";
import { completarCasa } from "./acciones";

/** De una casa que quedó pausada: poner aquí mismo lo que le falta. Al ponerlo, pasa a estar en oferta. */
export function CompletarCasa({ casa, faltan }: { casa: CasaEditable; faltan: Esencial[] }) {
  const [abierto, setAbierto] = useState(false);
  const unico = faltan.length === 1 && (faltan[0] === "zona" || faltan[0] === "precio") ? faltan[0] : undefined;
  if (!abierto) {
    return (
      <button type="button" className="u-boton" data-tamano="chico" onClick={() => setAbierto(true)} data-patty="casa-nueva-completar">
        Poner {enPalabras(faltan)}
      </button>
    );
  }
  return (
    <div className="u-casanueva-aqui">
      <EditarBloque casa={casa} bloque="precio" solo={unico} accion={completarCasa} boton="Guardar y ofrecerla" alListo={() => setAbierto(false)} alCancelar={() => setAbierto(false)} />
    </div>
  );
}

/** La ficha en PDF: se arma al tocarla y queda el enlace para abrirla. */
export function FichaEnPdf({ id }: { id: string }) {
  const [armando, empezar] = useTransition();
  const [url, setUrl] = useState<string | null>(null);
  const icono = <CajaIcono Icono={IconoDocumento} tono="azul" />;
  if (url) return <Fila href={url} fuera izquierda={icono} titulo="Abrir la ficha en PDF" detalle="Lista para mandarla por WhatsApp" />;
  return (
    <li className="u-lista-item">
      <button
        type="button"
        className="u-fila u-casanueva-fila"
        disabled={armando}
        onClick={() =>
          empezar(async () => {
            const r = await fichaDeCasaPatty(id).catch(() => ({ ok: false as const, motivo: "No se pudo armar la ficha. Revisa la conexión y vuelve a intentarlo." }));
            if (r.ok) setUrl(r.url);
            else avisar({ texto: r.motivo, tono: "mal" });
          })
        }
        data-patty="casa-nueva-ficha-pdf"
      >
        {icono}
        <span className="u-fila-texto">
          <span className="u-fila-titulo">Ficha en PDF</span>
          <span className="u-fila-detalle" aria-live="polite">
            {armando ? "Armándola…" : "Con tu marca, para mandarla a un cliente"}
          </span>
        </span>
      </button>
    </li>
  );
}
