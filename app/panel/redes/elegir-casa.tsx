"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { rutaPieza, rutaRedes, type ParteRedes } from "@/lib/redes/rutas";
import { Miniatura } from "../miniatura";
import { CampoElegir, type OpcionElegir } from "../ui/elegir";
import { EnlaceRapido } from "../ui/enlace-rapido";
import { BotonEnlace, Tarjeta } from "../ui/piezas";
import type { CasaElegida } from "./tipos";

/** De qué casa es lo que se va a hacer, con sus datos y sus piezas a un toque. Al cambiarla, se abre lo de la otra. */
export function ElegirCasa({ parte, casa, opciones, children }: { parte: Exclude<ParteRedes, "casas">; casa: CasaElegida | null; opciones: OpcionElegir[]; children: React.ReactNode }) {
  const router = useRouter();
  const [abriendo, abrir] = useTransition();
  return (
    <>
      <section className="u-tarjeta u-redes-de" aria-label="La casa">
        <CampoElegir
          nombre="casa"
          etiqueta={parte === "post" ? "¿De qué casa es?" : "¿Para qué casa?"}
          opcional={parte === "post"}
          opciones={opciones}
          valor={casa?.id ?? ""}
          marcador={parte === "post" ? "Ninguna, solo mi texto" : "Escribe el nombre, el código o la zona"}
          sinResultados="Ninguna de tus casas en oferta o pausadas se llama así."
          alCambiar={(id) => {
            if (id !== (casa?.id ?? "")) abrir(() => router.push(rutaRedes(parte, id || null), { scroll: false }));
          }}
          dataPatty="estratega-casa"
        />
        {casa && (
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
              <BotonEnlace href={`/panel/propiedades/${casa.id}`} chico tipo="liso">
                Ver la casa
              </BotonEnlace>
            </span>
          </div>
        )}
      </section>
      <div className="u-redes-trabajo" aria-busy={abriendo} data-abriendo={abriendo ? "si" : undefined}>
        {children}
      </div>
    </>
  );
}

/** Sin casa todavía: las que conviene hacer primero, para empezar de un toque. */
export function EmpezarCon({ parte, titulo, children, sugeridas }: { parte: Exclude<ParteRedes, "casas">; titulo: string; children: React.ReactNode; sugeridas: { id: string; titulo: string; detalle: string; portada: string | null }[] }) {
  return (
    <Tarjeta titulo={titulo}>
      <p className="u-suave u-redes-ancho">{children}</p>
      {sugeridas.length > 0 && (
        <ul className="u-redes-empezar" aria-label="Empezar con una de tus casas">
          {sugeridas.map((s) => (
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
      )}
    </Tarjeta>
  );
}
