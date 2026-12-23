import { IconoAlerta, IconoIdea, IconoMegafono } from "@/app/panel/iconos";
import { BotonEnlace, Cabecera, Chip, Enlace, Nota } from "@/app/panel/ui/piezas";
import { ETIQUETA_ESTADO } from "@/lib/panel/formularios";
import { etiquetaCasa, precioCasa } from "@/lib/redes/texto";
import { textoCorto } from "@/lib/redes/video";
import { PestanasEstudio } from "./pestanas-estudio";
import type { CasaEstudio } from "./tipos";

/** El nombre de la casa para volver a su ficha: que quepa en un renglón del teléfono. */
const paraVolver = (titulo: string) => (titulo.length <= 38 ? titulo : `${textoCorto(titulo, 36)}…`);

/** La estrategia y la pauta de esta casa, en Redes sociales. */
const DeRedes = ({ casaId }: { casaId: string }) => (
  <>
    <BotonEnlace href={`/panel/redes?casa=${casaId}&ver=estrategia`} Icono={IconoIdea}>
      Estrategia
    </BotonEnlace>
    <BotonEnlace href={`/panel/redes?casa=${casaId}&ver=pautas`} Icono={IconoMegafono}>
      Pauta
    </BotonEnlace>
  </>
);

/** Lo de arriba del estudio y de la guía para subirlo: de qué casa es, en qué está y sus partes. */
export function CabeceraRedes({ casa, subir = false }: { casa: Pick<CasaEstudio, "id" | "codigo" | "titulo" | "tipo" | "operacion" | "estado" | "precio" | "moneda" | "zona" | "canton">; subir?: boolean }) {
  const cerrada = casa.estado === "vendida" || casa.estado === "alquilada";
  return (
    <>
      <Cabecera
        titulo="Para redes"
        junto={casa.estado !== "activa" && <Chip tono={casa.estado === "reservada" ? "ambar" : "gris"}>{ETIQUETA_ESTADO[casa.estado]}</Chip>}
        apoyo={[casa.codigo, etiquetaCasa(casa), precioCasa(casa) ?? "Sin precio"].join(" · ")}
        migas={[
          { texto: "Redes sociales", href: "/panel/redes" },
          { texto: paraVolver(casa.titulo), href: `/panel/propiedades/${casa.id}` },
        ]}
        acciones={
          !cerrada && (
            <span className="u-solo-pc u-cabecera-acciones">
              <DeRedes casaId={casa.id} />
            </span>
          )
        }
      >
        <PestanasEstudio casaId={casa.id} subir={subir} />
      </Cabecera>
      {cerrada && (
        <Nota tono="ambar" Icono={IconoAlerta}>
          Esta casa ya se {casa.estado === "vendida" ? "vendió" : "alquiló"}, y lo de aquí dice que está en {casa.operacion === "alquiler" ? "alquiler" : "venta"}. <Enlace href="/panel/redes">Elegir otra casa</Enlace>
        </Nota>
      )}
    </>
  );
}

/** En el teléfono van al final: arriba no caben sin empujar la imagen. */
export function MasDeEstaCasa({ casa }: { casa: Pick<CasaEstudio, "id" | "estado"> }) {
  if (casa.estado === "vendida" || casa.estado === "alquilada") return null;
  return (
    <nav className="u-solo-tel u-campos-pie" aria-label="Más de esta casa para redes">
      <DeRedes casaId={casa.id} />
    </nav>
  );
}
