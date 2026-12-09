import type { Foto } from "@/lib/datos/tipos";
import { ordenarFotos } from "@/lib/panel/formularios";
import { IconoCasa } from "../../../iconos";
import { Miniatura } from "../../../miniatura";

/** La primera foto de la casa o, si no tiene, el dibujo de una casa. */
export function FotoCasa({ fotos, tamano = 36 }: { fotos?: Foto[]; tamano?: number }) {
  const foto = ordenarFotos(fotos ?? [])[0]?.url;
  return foto ? (
    <Miniatura src={foto} ancho={160} loading="lazy" />
  ) : (
    <span className="fc-sin-foto" aria-hidden>
      <IconoCasa tamano={tamano} />
    </span>
  );
}
