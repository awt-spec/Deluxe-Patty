import type { AvisoPanel } from "@/lib/panel/atencion-reglas";
import { aQuien } from "@/lib/panel/chat-reglas";
import { anclaDeCasa, CHATS_QUE_ESPERAN, loQueSigue, type CasaDeRevisar } from "@/lib/panel/revisar-reglas";
import { IconoCasa, IconoChats, IconoCheck } from "../iconos";
import { Miniatura } from "../miniatura";
import { BotonEnlace, Columna, Enlace, Fila, Lista, Rejilla, Tarjeta, Vacio } from "../ui/piezas";
import { Tareas } from "../ui/tareas";

// Ya no queda nadie por revisar. Lo dice tal cual está —si hay clientes sin contestar, no está al día— y deja a mano lo que sigue.

const CASAS_A_LA_VISTA = 3;

export function Nada({ avisos, casas }: { avisos: AvisoPanel[]; casas: CasaDeRevisar[] }) {
  const sinContestar = avisos.filter((a) => a.tipo === "sin_contestar").length;
  const sigue = loQueSigue(avisos);
  const hayMas = sigue.length > 0 || casas.length > 0;
  return (
    <>
      <Tarjeta sinRelleno>
        {sinContestar ? (
          <Vacio
            Icono={IconoChats}
            titulo={sinContestar === 1 ? "Queda 1 cliente sin contestar" : `Quedan ${sinContestar} clientes sin contestar`}
            accion={
              <BotonEnlace href={CHATS_QUE_ESPERAN} tipo="primario">
                Contestarles
              </BotonEnlace>
            }
          >
            No hay respuestas listas para ellos.
          </Vacio>
        ) : (
          <Vacio Icono={IconoCheck} titulo="Estás al día" accion={hayMas ? undefined : <BotonEnlace href="/panel/conversaciones">Ver los chats</BotonEnlace>}>
            Nadie espera tu respuesta.
          </Vacio>
        )}
      </Tarjeta>
      {hayMas && (
        <Rejilla columnas={sigue.length > 0 && casas.length > 0 ? "2" : "ancha"}>
          {sigue.length > 0 && (
            <Columna>
              {/* Sin número, como en Inicio: cada grupo de adentro trae el suyo, el mismo de la campana. */}
              <Tarjeta titulo="Lo que sigue" sinRelleno>
                <Tareas avisos={sigue} />
              </Tarjeta>
            </Columna>
          )}
          {casas.length > 0 && (
            <Columna>
              <Tarjeta titulo="Casas para tus clientes" numero={casas.length} sinRelleno accion={<Enlace href="/panel/revisar?ver=casas">Ver todas</Enlace>}>
                <Lista>
                  {casas.slice(0, CASAS_A_LA_VISTA).map(({ casa, precio, clientes }) => (
                    <Fila
                      key={casa.id}
                      href={`/panel/revisar?ver=casas#${anclaDeCasa(casa.id)}`}
                      izquierda={<span className="u-revisar-nada-foto">{casa.foto ? <Miniatura src={casa.foto} ancho={160} loading="lazy" /> : <IconoCasa tamano={20} />}</span>}
                      titulo={casa.titulo}
                      detalle={`${precio} · ${clientes.length === 1 ? `Le sirve a ${aQuien(clientes[0]!)}` : `Le sirve a ${clientes.length} clientes`}`}
                    />
                  ))}
                </Lista>
              </Tarjeta>
            </Columna>
          )}
        </Rejilla>
      )}
    </>
  );
}
