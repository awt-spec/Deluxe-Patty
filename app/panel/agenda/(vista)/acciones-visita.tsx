"use client";

import { useEffect, useState } from "react";
import type { VisitaPorAnotar } from "@/lib/panel/como-te-fue";
import { minutosLocales } from "@/lib/agenda/tiempo";
import { BotonEnviar } from "../../boton-enviar";
import { IconoAgenda, IconoCandado, IconoCasa, IconoCerrar, IconoChats, IconoCheck, IconoDocumento, IconoLapiz, IconoMas, IconoPersonas, IconoReloj } from "../../iconos";
import { IconoDescargar } from "../../redes/iconos";
import { Casilla } from "../../ui/campos";
import { Dialogo } from "../../ui/dialogo";
import { Formulario } from "../../ui/formulario";
import { Menu, OpcionMenu } from "../../ui/menu";
import { useAccion } from "../../ui/usar-accion";
import { cambiarLaVisita, deshacerVisita } from "../acciones";
import { HojaComoTeFue } from "../como-te-fue";

// Lo que se hace con una visita sin salir de la agenda: confirmarla, contar cómo salió, cancelarla. La pantalla se queda donde está.

const confirmada = (id: string) => ({ id, estado: "confirmada", avisar: "1" });

export function BotonConfirmar({ id, nombre }: { id: string; nombre: string }) {
  const { ocupado, hacer } = useAccion();
  return (
    <button
      type="button"
      className="u-boton u-agenda-confirmar"
      data-tipo="suave"
      data-tamano="chico"
      disabled={ocupado}
      aria-busy={ocupado}
      aria-label={`Confirmar y avisarle a ${nombre}`}
      onClick={() => hacer(cambiarLaVisita, confirmada(id), { alDeshacer: deshacerVisita })}
    >
      {ocupado ? "Confirmando…" : "Confirmar y avisarle"}
    </button>
  );
}

export interface OpcionesDeVisita {
  id: string;
  nombre: string;
  /** "jueves 24 de diciembre, 9:00 a. m." */
  cuando: string;
  /** Lo que admite a esta hora. */
  confirmar: boolean;
  /** Todavía no empieza: se puede mover o cancelar. */
  porVenir: boolean;
  /** Ya empezó, o ya tiene resultado: contar cómo salió. */
  anotar: VisitaPorAnotar | null;
  yaTiene: boolean;
  cliente: string;
  casa: string | null;
  chat: string | null;
  mover: string;
}

/** Los tres puntos de una visita. `ver`: con el enlace a la visita (sobra si ya se está en ella). */
export function MenuVisita({ v, ver = true }: { v: OpcionesDeVisita; ver?: boolean }) {
  const [abierta, setAbierta] = useState<"como" | "cancelar" | null>(null);
  const { ocupado, hacer } = useAccion();
  const cerrar = () => setAbierta(null);
  return (
    <>
      <Menu boton={<IconoMas tamano={20} />} etiqueta={`Más de la visita con ${v.nombre}`} className="u-boton-icono">
        {ver && (
          <OpcionMenu href={`/panel/agenda/visita/${v.id}`} Icono={IconoDocumento}>
            Ver la visita
          </OpcionMenu>
        )}
        {v.confirmar && (
          <OpcionMenu Icono={IconoCheck} alTocar={() => !ocupado && hacer(cambiarLaVisita, confirmada(v.id), { alDeshacer: deshacerVisita })}>
            Confirmar y avisarle
          </OpcionMenu>
        )}
        {v.anotar && (
          <OpcionMenu Icono={IconoLapiz} alTocar={() => setAbierta("como")}>
            {v.yaTiene ? "Cambiar el resultado" : "¿Cómo te fue?"}
          </OpcionMenu>
        )}
        {v.porVenir && (
          <OpcionMenu href={v.mover} Icono={IconoReloj}>
            Buscar otra hora
          </OpcionMenu>
        )}
        {v.chat && (
          <OpcionMenu href={`/panel/conversaciones/${v.chat}`} Icono={IconoChats}>
            Abrir el chat
          </OpcionMenu>
        )}
        <OpcionMenu href={`/panel/clientes/${v.cliente}`} Icono={IconoPersonas}>
          Ver al cliente
        </OpcionMenu>
        {v.casa && (
          <OpcionMenu href={`/panel/propiedades/${v.casa}`} Icono={IconoCasa}>
            Ver la casa
          </OpcionMenu>
        )}
        {v.porVenir && (
          <OpcionMenu Icono={IconoCerrar} tono="rojo" alTocar={() => setAbierta("cancelar")}>
            Cancelar la visita
          </OpcionMenu>
        )}
      </Menu>
      {/* Se dibujan solo al abrirlas: en una lista de cincuenta visitas serían cien ventanas de más. */}
      {abierta === "como" && v.anotar && <HojaComoTeFue visita={v.anotar} abierta alCerrar={cerrar} />}
      {abierta === "cancelar" && (
        <Dialogo abierto alCerrar={cerrar} titulo={`¿Cancelar la visita con ${v.nombre}?`}>
          <Formulario accion={cambiarLaVisita} alDeshacer={deshacerVisita} alListo={cerrar} className="u-agenda-cancelar">
            <input type="hidden" name="id" value={v.id} />
            <input type="hidden" name="estado" value="cancelada" />
            <p className="u-dialogo-texto">Es el {v.cuando}</p>
            <Casilla nombre="avisar" valor="1" etiqueta="Avisarle por WhatsApp que queda cancelada" marcada />
            <div className="u-dialogo-botones">
              <button type="button" className="u-boton" onClick={cerrar}>
                Mejor no
              </button>
              <BotonEnviar tipo="peligro" texto="Cancelar la visita" pendiente="Cancelando…" />
            </div>
          </Formulario>
        </Dialogo>
      )}
    </>
  );
}

/** Lo de vez en cuando: el horario, el calendario del teléfono y bajar la lista de lo que se está viendo. */
export function MenuAgenda() {
  return (
    <Menu boton={<IconoMas tamano={20} />} etiqueta="Más de la agenda" className="u-boton u-agenda-mas">
      <span className="u-solo-tel">
        <OpcionMenu href="/panel/agenda/bloquear" Icono={IconoCandado}>
          Apartar tiempo
        </OpcionMenu>
      </span>
      <OpcionMenu href="/panel/agenda/horario" Icono={IconoReloj} detalle="Los días y las horas en que recibes visitas">
        Mi horario
      </OpcionMenu>
      <OpcionMenu href="/panel/agenda/calendario" Icono={IconoAgenda} detalle="En el de tu teléfono o en Google">
        Verla en mi calendario
      </OpcionMenu>
      <DescargarLista />
    </Menu>
  );
}

/** Con lo mismo que se está viendo: la vista, el día, la pestaña y lo escrito arriba de la tabla, que solo está en la dirección. */
function DescargarLista() {
  // Esta opción solo se dibuja al abrir el menú: aquí siempre hay navegador.
  const [busca] = useState(() => window.location.search);
  return (
    <a href={`/panel/agenda/descargar${busca}`} download className="u-menu-opcion">
      <IconoDescargar tamano={19} />
      <span className="u-menu-texto">
        Descargar la lista
        <small>Lo que estás viendo, para Excel</small>
      </span>
    </a>
  );
}

/** La raya de la hora que es, en la columna de hoy. Se corre sola mientras la pantalla está abierta. */
export function RayaDeAhora({ zona, desde, hasta }: { zona: string; desde: number; hasta: number }) {
  const [minutos, setMinutos] = useState<number | null>(null);
  useEffect(() => {
    const poner = () => setMinutos(minutosLocales(new Date(), zona));
    poner();
    const reloj = setInterval(poner, 60_000);
    return () => clearInterval(reloj);
  }, [zona]);
  if (minutos === null || minutos < desde || minutos > hasta) return null;
  return <span className="u-agenda-ahora" style={{ "--a": minutos } as React.CSSProperties} aria-hidden />;
}
