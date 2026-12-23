"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { desdeLaFicha, hayAlgo } from "@/lib/propiedades/contar-casa";
import { enPalabras, esencialesQueFaltan, progresoDe, type Escrito } from "@/lib/propiedades/datos-casa";
import { IconoFlecha } from "../../iconos";
import { avisar } from "../../ui/aviso-flotante";
import { Hoja } from "../../ui/hoja";
import { Rejilla, Tarjeta } from "../../ui/piezas";
import { bien } from "@/lib/panel/resultado";
import { Conversacion, useCharla } from "./conversacion";
import { guardarAlta, leerEnCurso, olvidarAlta, useAlta, type EnCurso } from "./en-curso";
import { LaFicha } from "./ficha-viva";
import { LlenarFicha } from "./llenar";
import { Pegar } from "./pegar";

export type ModoAlta = "contar" | "pegar" | "llenar";
export const RUTA_CONTAR = "/panel/propiedades/nueva";

/** Agregar una casa: contarla, pegar su texto o llenar la ficha. Las tres llenan la misma casa, que se recuerda en este navegador. */
export function Alta({ corredorId, asistente, codigo, zonas, modo, envio, demo }: { corredorId: string; asistente: string; codigo: string; zonas: string[]; modo: ModoAlta; envio: string; demo: boolean }) {
  const router = useRouter();
  const { enCurso, cambiar } = useAlta(corredorId);
  // Ya se guardó: mientras abre lo que sigue se queda como estaba, y lo escrito se olvida (la próxima casa empieza en blanco).
  const [guardada, setGuardada] = useState<EnCurso | null>(null);
  const cerrada = useRef(false);
  useEffect(() => {
    if (guardada) olvidarAlta(corredorId);
  }, [guardada, corredorId]);
  const { alta, vez, casa } = guardada ?? enCurso;
  const charla = useCharla(corredorId, cambiar);
  const [hoja, setHoja] = useState(false);

  const alGuardar = () => {
    cerrada.current = true;
    setGuardada(enCurso);
  };
  const apuntar = (e: Escrito) => {
    // Lo último que se escribió, solo si sigue siendo la misma casa: no la que ya se guardó ni la que se acaba de borrar.
    if (!cerrada.current && leerEnCurso(corredorId).vez === vez) guardarAlta(corredorId, desdeLaFicha(leerEnCurso(corredorId).alta, e), "campos");
  };
  const { van, total } = progresoDe(alta.casa);
  const faltan = esencialesQueFaltan(alta.casa);
  const ficha = () => <LaFicha key={casa} alta={alta} codigo={codigo} envio={envio} asistente={asistente} cambiar={cambiar} alGuardar={alGuardar} />;

  if (modo === "llenar") {
    return (
      <div inert={!!guardada}>
        <LlenarFicha key={vez} alta={alta} codigo={codigo} envio={envio} asistente={asistente} apuntar={apuntar} alGuardar={alGuardar} />
        <p className="u-casanueva-otra u-solo-tel">
          <EmpezarDeNuevo corredorId={corredorId} />
        </p>
      </div>
    );
  }
  return (
    <div className="u-casanueva-alta" inert={!!guardada}>
      {hayAlgo(alta) && (
        <button type="button" className="u-casanueva-barra u-solo-tel" onClick={() => setHoja(true)} aria-haspopup="dialog" data-lista={faltan.length ? undefined : "si"} data-patty="casa-nueva-ficha">
          <span className="u-casanueva-barra-texto">
            <strong>
              Llevas {van} de {total} datos
            </strong>
            <span>{faltan.length > 2 ? `Faltan ${faltan.length} para ofrecerla` : faltan.length ? `Falta ${enPalabras(faltan)}` : "Ya la puedes guardar"}</span>
          </span>
          <span className="u-casanueva-barra-accion">
            Ver la ficha <IconoFlecha tamano={14} />
          </span>
          <span className="u-casanueva-barra-avance" style={{ width: `${(van / total) * 100}%` }} aria-hidden />
        </button>
      )}
      <Rejilla columnas="lateral">
        {modo === "contar" ? (
          <Conversacion alta={alta} charla={charla} zonas={zonas} asistente={asistente} demo={demo} alRevisar={() => setHoja(true)} />
        ) : (
          <Pegar
            corredorId={corredorId}
            cambiar={cambiar}
            demo={demo}
            alLeer={() => router.push(RUTA_CONTAR, { scroll: false })}
          />
        )}
        <aside className="u-casanueva-lado u-solo-pc" aria-label="Así va la ficha">
          <Tarjeta titulo="Así va la ficha" className="u-casanueva-asi-va" dataPatty="casa-nueva-ficha">
            {ficha()}
          </Tarjeta>
        </aside>
      </Rejilla>
      <Hoja abierta={hoja} alCerrar={() => setHoja(false)} titulo="Así va la ficha">
        <div className="u-casanueva-hoja">
          {ficha()}
          <EmpezarDeNuevo corredorId={corredorId} alEmpezar={() => setHoja(false)} />
        </div>
      </Hoja>
    </div>
  );
}

/** Borra lo que va de esta casa, con vuelta atrás. Solo sale si hay algo que borrar. */
export function EmpezarDeNuevo({ corredorId, alEmpezar }: { corredorId: string; alEmpezar?: () => void }) {
  const { enCurso } = useAlta(corredorId);
  if (!hayAlgo(enCurso.alta)) return null;
  return (
    <button
      type="button"
      className="u-boton"
      onClick={() => {
        const antes = enCurso.alta;
        olvidarAlta(corredorId);
        alEmpezar?.();
        avisar({
          texto: "Listo: empieza con otra casa.",
          deshacer: async () => {
            guardarAlta(corredorId, antes, "otra");
            return bien();
          },
        });
      }}
      data-patty="casa-nueva-otra"
    >
      Empezar de nuevo
    </button>
  );
}
