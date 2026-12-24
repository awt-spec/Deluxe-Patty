import { Aviso } from "../../aviso";
import { IconoAgenda, IconoAgregar, IconoCandado, IconoReloj } from "../../iconos";
import { BotonEnlace, Cabecera, Pagina, Segmento } from "../../ui/piezas";
import { Preguntar } from "../../ui/preguntar";
import { comoMoverse, enlaceAgenda, VISTAS } from "@/lib/panel/agenda-vista";
import { MenuAgenda } from "./acciones-visita";
import { VistaMes } from "./mes";
import { VistaMiDia } from "./mi-dia";
import { Moverse, type PropsVista } from "./piezas";
import { VistaSemana } from "./semana";
import { VistaTodas } from "./todas";
import "./agenda.css";

const CADA_VISTA = { dia: VistaMiDia, semana: VistaSemana, mes: VistaMes, lista: VistaTodas };

/** La agenda: la cabecera y las cuatro vistas quedan siempre en el mismo sitio; debajo, la que se eligió. */
export function Pantalla({ aviso, ...props }: PropsVista & { aviso?: string }) {
  const { corredor, pedido, hoy } = props;
  const { vista, fecha } = pedido;
  const mover = comoMoverse(pedido, hoy, corredor.zona_horaria);
  const Vista = CADA_VISTA[vista];
  // Lo que se agenda o se aparta desde aquí abre en el día que se está viendo, si no ha pasado.
  const q = new URLSearchParams();
  if (vista !== "lista" && fecha > hoy) q.set("fecha", fecha);
  const conDia = q.size ? `?${q}` : "";
  if (pedido.casa) q.set("casa", pedido.casa);
  const conCasa = q.size ? `?${q}` : "";
  return (
    <Pagina className="u-agenda">
      <Cabecera
        titulo="Agenda"
        apoyo={mover.titulo}
        acciones={
          <>
            <BotonEnlace href={`/panel/agenda/bloquear${conDia}`} Icono={IconoCandado} className="u-solo-pc" dataPatty="agenda-bloquear">
              Apartar tiempo
            </BotonEnlace>
            <BotonEnlace href={`/panel/agenda/nueva${conCasa}`} tipo="primario" Icono={IconoAgregar} dataPatty="agenda-agendar">
              Agendar visita
            </BotonEnlace>
            <MenuAgenda />
          </>
        }
      >
        <div className="u-agenda-barra">
          <Segmento etiqueta="Cómo ver la agenda" actual={vista} items={VISTAS.map((v) => ({ ...v, href: enlaceAgenda({ vista: v.id, fecha: v.id === "lista" ? undefined : fecha }), dataPatty: `agenda-vista-${v.id}` }))} />
          <Moverse {...mover} />
        </div>
      </Cabecera>
      <Aviso texto={aviso ?? (pedido.fechaMala ? "Esa fecha no existe: te muestro hoy." : undefined)} />
      <Vista {...props} />
      <nav className="u-agenda-pie" aria-label="Más de la agenda">
        <BotonEnlace href={`/panel/agenda/bloquear${conDia}`} tipo="liso" chico Icono={IconoCandado} className="u-solo-tel" dataPatty="agenda-bloquear">
          Apartar tiempo
        </BotonEnlace>
        <BotonEnlace href="/panel/agenda/horario" tipo="liso" chico Icono={IconoReloj} dataPatty="agenda-horario">
          Mi horario
        </BotonEnlace>
        <BotonEnlace href="/panel/agenda/calendario" tipo="liso" chico Icono={IconoAgenda} dataPatty="agenda-calendario-guia">
          Verla en mi calendario
        </BotonEnlace>
        <Preguntar pregunta="¿Qué visitas tengo esta semana?" />
        <Preguntar pregunta="¿Qué horas tengo libres esta semana?" />
      </nav>
    </Pagina>
  );
}
