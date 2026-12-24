"use client";

import { unstable_rethrow } from "next/navigation";
import { useState } from "react";
import type { Tipo } from "@/lib/crm/resultados";
import type { Periodo } from "@/lib/panel/periodos";
import { cuantos } from "@/lib/panel/resultados-reglas";
import { IconoDesplegar, IconoDocumento, IconoMas, IconoResumen } from "../iconos";
import { avisar, avisarFalla } from "../ui/aviso-flotante";
import { Menu, OpcionMenu } from "../ui/menu";
import { pdfResultados } from "./acciones";

/** El PDF con la marca del corredor y la lista de cierres para el contador. `filtro`: lo que va detrás de la dirección ("?periodo=anio"). */
export function Descargas({ periodo, tipo, filtro, cierres }: { periodo: Periodo; tipo: Tipo; filtro: string; cierres: number }) {
  const [armando, setArmando] = useState(false);

  const bajarPdf = async () => {
    if (armando) return;
    setArmando(true);
    avisar({ texto: "Armando el PDF…" });
    try {
      const r = await pdfResultados(periodo, tipo);
      if (!r.ok) return avisar({ texto: r.motivo, tono: "mal" });
      const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(r.datos), (c) => c.charCodeAt(0))], { type: "application/pdf" }));
      const enlace = document.createElement("a");
      enlace.href = url;
      enlace.download = r.nombre;
      enlace.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      avisar({ texto: "Listo: el PDF quedó en tus descargas." });
    } catch (e) {
      unstable_rethrow(e);
      avisarFalla(e, "No pude armar el PDF. Revisa la conexión y vuelve a intentarlo.");
    } finally {
      setArmando(false);
    }
  };

  // Un enlace de siempre, no uno de la app: lo que contesta es un archivo, no una pantalla.
  const lista = cierres > 0 && (
    <a href={`/panel/negocio/cierres${filtro}`} download className="u-menu-opcion" data-patty="resultados-excel">
      <IconoResumen tamano={19} />
      <span className="u-menu-texto">
        Descargar los cierres
        <small>{cuantos(cierres, "cierre", "cierres")}, para Excel o tu contador</small>
      </span>
    </a>
  );

  return (
    <>
      <span className="u-solo-pc u-resultados-descargas">
        <button type="button" className="u-boton" data-tipo="primario" aria-busy={armando || undefined} disabled={armando} onClick={() => void bajarPdf()} data-patty="resultados-pdf">
          <IconoDocumento tamano={18} />
          {armando ? "Armando el PDF…" : "Descargar PDF"}
        </button>
        {lista && (
          <Menu
            boton={
              <>
                Más
                <IconoDesplegar tamano={16} />
              </>
            }
            etiqueta="Más para descargar"
            dataPatty="resultados-mas"
          >
            {lista}
          </Menu>
        )}
      </span>
      <span className="u-solo-tel">
        <Menu boton={<IconoMas tamano={22} />} etiqueta="Descargar los resultados" className="u-boton u-resultados-mas" dataPatty="resultados-mas">
          <OpcionMenu Icono={IconoDocumento} alTocar={() => void bajarPdf()} detalle="Con tu marca, para guardar o imprimir">
            Descargar PDF
          </OpcionMenu>
          {lista}
        </Menu>
      </span>
    </>
  );
}
