import { ramasDelMapa } from "@/lib/panel/cerebro-mapa";
import type { datosMapa } from "@/lib/panel/cerebro-datos";
import { IconoIdea } from "../iconos";
import { BotonEnlace, Cabecera, Vacio } from "../ui/piezas";
import { MapaInteractivo } from "./mapa-interactivo";
import { NOMBRE_CEREBRO } from "./nombre";

/** El mapa de lo que sabe, a toda la pantalla en la computadora. */
export function VistaMapa({ datos, asistente, temas }: { datos: Awaited<ReturnType<typeof datosMapa>>; asistente: string; temas: string[] }) {
  const ramas = ramasDelMapa({ ...datos, temas });
  const cuantos = ramas.reduce((n, r) => n + r.hojas.length, 0);
  return (
    <div className="u-pagina u-cerebro-mapa-todo u-lienzo">
      <Cabecera
        titulo={`El mapa de ${asistente}`}
        apoyo={
          cuantos > 0 && (
            <>
              {cuantos} {cuantos === 1 ? "cosa" : "cosas"} de {ramas.length === 1 ? "1 fuente" : `${ramas.length} fuentes`}
              <span className="u-solo-pc">; en ámbar, lo que todavía no sabe</span>
            </>
          )
        }
        migas={[{ texto: NOMBRE_CEREBRO, href: "/panel/cerebro" }, { texto: "Enseñarle", href: "/panel/cerebro?ver=sabe" }, { texto: "Mapa" }]}
        acciones={
          <BotonEnlace href="/panel/cerebro?ver=sabe" dataPatty="cerebro-cerrar-mapa">
            <span>
              Cerrar<span className="u-solo-pc"> el mapa</span>
            </span>
          </BotonEnlace>
        }
      />
      {ramas.length ? (
        <MapaInteractivo ramas={ramas} asistente={asistente} />
      ) : (
        <Vacio Icono={IconoIdea} titulo={`${asistente} todavía no sabe nada tuyo`} accion={<BotonEnlace href="/panel/cerebro?ver=sabe#ensenar">Enseñarle algo</BotonEnlace>}>
          Cuando agregues casas o le enseñes algo, aparece aquí.
        </Vacio>
      )}
    </div>
  );
}
