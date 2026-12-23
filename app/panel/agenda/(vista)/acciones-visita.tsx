"use client";

import { useEffect, useState } from "react";
import { minutosLocales } from "@/lib/agenda/tiempo";
import type { VisitaPorAnotar } from "@/lib/panel/como-te-fue";
import type { Avisarle } from "@/lib/panel/visita-reglas";
import { IconoAgenda, IconoCandado, IconoCasa, IconoCerrar, IconoChats, IconoCheck, IconoDocumento, IconoLapiz, IconoMas, IconoPersonas, IconoReloj } from "../../iconos";
import { IconoDescargar } from "../../redes/iconos";
import { Menu, OpcionMenu } from "../../ui/menu";
import { HojaComoTeFue } from "../como-te-fue";
import { VentanaCancelar, VentanaConfirmar } from "../visita/ventanas";

// Lo que se hace con una visita sin salir de la agenda: confirmarla, contar cómo salió, cancelarla. La pantalla se queda donde está.

/** Si no se le puede escribir, no promete avisarle. */
const textoConfirmar = ({ como }: Avisarle) => (como.puede ? "Confirmar y avisarle" : "Confirmar");

/** Una ventana se dibuja la primera vez que se abre (en una lista de cincuenta visitas serían cien de más) y ahí se queda: al cerrarla, el foco vuelve a su botón. */
function useVentana<T extends string>() {
  const [cual, setCual] = useState<T | null>(null);
  const [abierta, setAbierta] = useState(false);
  return {
    cual,
    abierta,
    abrir: (v: T) => {
      setCual(v);
      setAbierta(true);
    },
    cerrar: () => setAbierta(false),
  };
}

export function BotonConfirmar({ id, nombre, avisarle }: { id: string; nombre: string; avisarle: Avisarle }) {
  const { cual, abierta, abrir, cerrar } = useVentana<"confirmar">();
  const texto = textoConfirmar(avisarle);
  return (
    <>
      <button
        type="button"
        className="u-boton u-agenda-confirmar"
        data-tipo="suave"
        data-tamano="chico"
        aria-haspopup="dialog"
        aria-label={avisarle.como.puede ? `${texto} a ${nombre}` : `Confirmar la visita con ${nombre}`}
        onClick={() => abrir("confirmar")}
      >
        {texto}
      </button>
      {cual && <VentanaConfirmar id={id} abierta={abierta} alCerrar={cerrar} {...avisarle} />}
    </>
  );
}

export interface OpcionesDeVisita {
  id: string;
  nombre: string;
  /** Lo que se le diría. null: ya está confirmada, o ya pasó. */
  confirmar: Avisarle | null;
  /** Todavía no empieza: se puede mover o cancelar. */
  cancelar: Avisarle | null;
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
  const { cual, abierta, abrir, cerrar } = useVentana<"como" | "confirmar" | "cancelar">();
  return (
    <>
      <Menu boton={<IconoMas tamano={20} />} etiqueta={`Más de la visita con ${v.nombre}`} className="u-boton-icono">
        {ver && (
          <OpcionMenu href={`/panel/agenda/visita/${v.id}`} Icono={IconoDocumento}>
            Ver la visita
          </OpcionMenu>
        )}
        {v.confirmar && (
          <OpcionMenu Icono={IconoCheck} alTocar={() => abrir("confirmar")}>
            {textoConfirmar(v.confirmar)}
          </OpcionMenu>
        )}
        {v.anotar && (
          <OpcionMenu Icono={IconoLapiz} alTocar={() => abrir("como")}>
            {v.yaTiene ? "Cambiar el resultado" : "¿Cómo te fue?"}
          </OpcionMenu>
        )}
        {v.cancelar && (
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
        {v.cancelar && (
          <OpcionMenu Icono={IconoCerrar} tono="rojo" alTocar={() => abrir("cancelar")}>
            Cancelar la visita
          </OpcionMenu>
        )}
      </Menu>
      {cual === "como" && v.anotar && <HojaComoTeFue visita={v.anotar} abierta={abierta} alCerrar={cerrar} />}
      {cual === "confirmar" && v.confirmar && <VentanaConfirmar id={v.id} abierta={abierta} alCerrar={cerrar} {...v.confirmar} />}
      {cual === "cancelar" && v.cancelar && <VentanaCancelar id={v.id} abierta={abierta} alCerrar={cerrar} {...v.cancelar} />}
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
