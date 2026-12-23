"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { rutaPieza, rutaRedes, type ParteRedes } from "@/lib/redes/rutas";
import { Miniatura } from "../miniatura";
import { CampoElegir, type OpcionElegir } from "../ui/elegir";
import { EnlaceRapido } from "../ui/enlace-rapido";
import { BotonEnlace } from "../ui/piezas";
import type { CasaElegida } from "./tipos";

/** Antes de elegir: qué se obtiene y las casas con las que conviene empezar, de un toque. */
export interface SinElegir {
  titulo: string;
  texto: string;
  sugeridas: { id: string; titulo: string; detalle: string; portada: string | null }[];
}

/**
 * De qué casa es lo que se va a hacer, con sus datos y sus piezas a un toque. Al cambiarla, se abre lo de la otra. Con `sinElegir`, lo de
 * abajo no sale hasta que haya casa.
 */
export function ElegirCasa({
  parte,
  casa,
  opciones,
  sinElegir,
  children,
}: {
  parte: Exclude<ParteRedes, "casas">;
  casa: CasaElegida | null;
  opciones: OpcionElegir[];
  sinElegir: SinElegir | null;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [abriendo, abrir] = useTransition();
  return (
    <>
      <section className="u-tarjeta u-redes-de" aria-label="La casa">
        {sinElegir && (
          <div className="u-redes-de-todo">
            <h2 className="u-tarjeta-titulo">{sinElegir.titulo}</h2>
            <p className="u-suave u-redes-ancho">{sinElegir.texto}</p>
          </div>
        )}
        <CampoElegir
          nombre="casa"
          etiqueta={parte === "post" ? "¿De qué casa es?" : "¿Para qué casa?"}
          opcional={parte === "post"}
          opciones={opciones}
          valor={casa?.id ?? ""}
          marcador={parte === "post" ? "Ninguna, solo mi texto" : "Nombre, código o zona"}
          sinResultados="Ninguna de tus casas en oferta o pausadas se llama así."
          alCambiar={(id) => {
            if (id !== (casa?.id ?? "")) abrir(() => router.push(rutaRedes(parte, id || null), { scroll: false }));
          }}
          dataPatty="estratega-casa"
        />
        {casa ? (
          <div className="u-redes-de-datos">
            <span className="u-suave">{[casa.codigo, casa.etiqueta, casa.precioTexto ?? "Sin precio", casa.totalFotos === 1 ? "1 foto" : `${casa.totalFotos} fotos`].join(" · ")}</span>
            <span className="u-campos-pie">
              <BotonEnlace href={rutaPieza(casa.id, "post")} chico etiqueta={`Post e historia de ${casa.titulo}`}>
                Post e historia
              </BotonEnlace>
              <BotonEnlace href={rutaPieza(casa.id, "video")} chico etiqueta={`Video de ${casa.titulo}`}>
                Video
              </BotonEnlace>
              <BotonEnlace href={rutaPieza(casa.id, "texto")} chico etiqueta={`Texto de ${casa.titulo}`}>
                Texto
              </BotonEnlace>
              <BotonEnlace href={`/panel/propiedades/${casa.id}`} chico tipo="liso" className="u-solo-pc">
                Ver la casa
              </BotonEnlace>
            </span>
          </div>
        ) : !sinElegir ? (
          <p className="u-suave">Con la casa elegida comparo tu texto con su ficha: precio, cuartos, baños y metros.</p>
        ) : (
          sinElegir.sugeridas.length > 0 && (
            <ul className="u-redes-empezar u-redes-de-todo" aria-label="Empezar con una de tus casas">
              {sinElegir.sugeridas.map((s) => (
                <li key={s.id} className="u-redes-empezar-casa">
                  <EnlaceRapido href={rutaRedes(parte, s.id)} className="u-fila" scroll={false}>
                    {s.portada && <Miniatura src={s.portada} ancho={160} className="u-miniatura" loading="lazy" />}
                    <span className="u-fila-texto">
                      <span className="u-fila-titulo">{s.titulo}</span>
                      <span className="u-fila-detalle">{s.detalle}</span>
                    </span>
                  </EnlaceRapido>
                </li>
              ))}
            </ul>
          )
        )}
      </section>
      {!sinElegir && (
        <div className="u-redes-trabajo" aria-busy={abriendo} data-abriendo={abriendo ? "si" : undefined}>
          {children}
        </div>
      )}
    </>
  );
}
