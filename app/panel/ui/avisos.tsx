"use client";

import { useCallback, useEffect, useState } from "react";
import { telefonoBonito } from "@/lib/crm/perfil";
import { cuantosDelGrupo, GRUPOS_AVISOS, type AvisoPanel, type TipoAviso } from "@/lib/panel/atencion-reglas";
import { telefonoE164 } from "@/lib/whatsapp/telefono";
import { ComoTeFue } from "../agenda/como-te-fue";
import { avisosDelPanel } from "../avisos-acciones";
import {
  IconoAgenda,
  IconoAlerta,
  IconoAnuncio,
  IconoChats,
  IconoCheck,
  IconoCorreo,
  IconoEnlace,
  IconoIdea,
  IconoLlave,
  IconoReloj,
  IconoTelefono,
} from "../iconos";
import { AccionesRecordatorio } from "./acciones-recordatorio";
import { EVENTO } from "./aviso-flotante";
import { NOMBRE_ESTADO_CHAT } from "./chats";
import { EnlaceRapido } from "./enlace-rapido";
import { Hoja } from "./hoja";
import { CajaIcono, Numero, Vacio, type Icono, type Tono } from "./piezas";

const comoEnChats = (estado: "respuesta" | "hablar" | "sin_contestar") => NOMBRE_ESTADO_CHAT[estado]?.corto ?? NOMBRE_ESTADO_CHAT[estado]?.texto;

/** `breve`: en el teléfono el título es solo el nombre del cliente (`quien`) y esto va debajo, antes del detalle: cada aviso cabe en dos renglones. */
export const ICONO_AVISO: Record<TipoAviso, { Icono: Icono; tono: Tono; breve?: string }> = {
  respuesta: { Icono: IconoChats, tono: "verde", breve: comoEnChats("respuesta") },
  hablar: { Icono: IconoTelefono, tono: "rojo", breve: comoEnChats("hablar") },
  sin_contestar: { Icono: IconoReloj, tono: "rojo", breve: comoEnChats("sin_contestar") },
  no_llego: { Icono: IconoAlerta, tono: "rojo", breve: "No le llegó un mensaje" },
  visita_hoy: { Icono: IconoAgenda, tono: "morado" },
  visita_sin_confirmar: { Icono: IconoAgenda, tono: "ambar", breve: "Confirma su visita de hoy" },
  visita_manana: { Icono: IconoAgenda, tono: "ambar", breve: "Confirma su visita de mañana" },
  visita_sin_resultado: { Icono: IconoAgenda, tono: "morado" },
  seguimiento: { Icono: IconoTelefono, tono: "ambar", breve: "Llamar" },
  oferta_quieta: { Icono: IconoReloj, tono: "ambar", breve: "La negociación está quieta" },
  anuncio: { Icono: IconoAnuncio, tono: "ambar" },
  correo: { Icono: IconoCorreo, tono: "verde", breve: "Respuesta por correo lista" },
  duda: { Icono: IconoIdea, tono: "azul" },
  google: { Icono: IconoEnlace, tono: "rojo" },
  duenos: { Icono: IconoLlave, tono: "gris" },
};

/** Un aviso como fila (en la campana y en Inicio). Lo que se puede, se resuelve ahí mismo sin abrir otra pantalla: a quien hay que
    llamar, el teléfono de la izquierda lo llama. */
export function FilaAviso({ a, alTocar }: { a: AvisoPanel; alTocar?: () => void }) {
  const { Icono, tono, breve } = ICONO_AVISO[a.tipo];
  // La nota de un recordatorio ya dice qué hacer («Llamarla con la respuesta del dueño»): ahí basta con el nombre.
  const soloNombre = !!a.quien && !!breve;
  const enBreve = soloNombre && !(a.recordatorioDe && a.detalle) && breve;
  // En el teléfono, cuánto va atrasado un recordatorio se lee de corrido con su nota.
  const atraso = a.recordatorioDe && a.cuando;
  const dentro = (
    <>
      {!a.telefono && <CajaIcono Icono={Icono} tono={tono} />}
      <span className="u-fila-texto">
        <span className="u-aviso-titulo">
          {soloNombre ? (
            <>
              <span className="u-solo-pc">{a.titulo}</span>
              <span className="u-solo-tel">{a.quien}</span>
            </>
          ) : (
            a.titulo
          )}
        </span>
        {(a.detalle || enBreve) && (
          <span className="u-aviso-detalle">
            {(enBreve || atraso) && (
              <span className="u-solo-tel">
                {enBreve && (
                  <b className="u-aviso-breve" data-tono={tono}>
                    {enBreve}
                  </b>
                )}
                {enBreve && atraso && " · "}
                {atraso && <span className="u-aviso-cuando">{atraso}</span>}
                {a.detalle && " · "}
              </span>
            )}
            {a.detalle}
          </span>
        )}
      </span>
      <span className="u-aviso-derecha">
        {a.cuando && <span className="u-aviso-cuando">{a.cuando}</span>}
        <span className="u-aviso-accion">{a.accion}</span>
      </span>
    </>
  );
  return (
    <li className={`u-lista-item u-aviso-item${a.recordatorioDe ? " u-aviso-con-botones" : ""}`}>
      {a.telefono && (
        <a href={`tel:${telefonoE164(a.telefono)}`} className="u-aviso-llamar" title={telefonoBonito(a.telefono)} aria-label={`${a.titulo} por teléfono`}>
          <CajaIcono Icono={IconoTelefono} tono="verde" />
        </a>
      )}
      {a.visitaDe ? (
        <ComoTeFue visita={a.visitaDe} className="u-fila u-aviso-fila">
          {dentro}
        </ComoTeFue>
      ) : a.href.startsWith("https:") ? (
        <a href={a.href} className="u-fila u-aviso-fila" target="_blank" rel="noreferrer" onClick={alTocar}>
          {dentro}
        </a>
      ) : (
        <EnlaceRapido href={a.href} className="u-fila u-aviso-fila" onClick={alTocar}>
          {dentro}
        </EnlaceRapido>
      )}
      {a.recordatorioDe && <AccionesRecordatorio cliente={a.recordatorioDe.id} nombre={a.recordatorioDe.nombre} />}
    </li>
  );
}

/** La campana: todo lo que pide atención, sin salir de la pantalla en que se está (evento "abrir-avisos"). */
export function Avisos({ asistente }: { asistente: string }) {
  const [abierta, setAbierta] = useState(false);
  const [avisos, setAvisos] = useState<AvisoPanel[] | null>(null);
  const [falla, setFalla] = useState(false);

  const cargar = useCallback(async () => {
    setFalla(false);
    try {
      const r = await avisosDelPanel();
      if (r.ok) setAvisos(r.avisos);
      else setFalla(true);
    } catch {
      setFalla(true); // Sin conexión: se dice en la hoja y se puede reintentar.
    }
  }, []);

  useEffect(() => {
    const abrir = () => {
      setAbierta(true);
      void cargar();
    };
    window.addEventListener("abrir-avisos", abrir);
    return () => window.removeEventListener("abrir-avisos", abrir);
  }, [cargar]);

  // Lo que se resuelve aquí mismo (o se deshace) cambia la lista.
  useEffect(() => {
    if (!abierta) return;
    const otraVez = () => void cargar();
    window.addEventListener(EVENTO, otraVez);
    return () => window.removeEventListener(EVENTO, otraVez);
  }, [abierta, cargar]);

  const cerrar = useCallback(() => setAbierta(false), []);
  return (
    <Hoja abierta={abierta} alCerrar={cerrar} titulo="Lo que pide tu atención">
      {falla && (
        <Vacio
          Icono={IconoAlerta}
          titulo="No pude traer tus avisos"
          accion={
            <button type="button" className="u-boton" onClick={() => void cargar()}>
              Intentar otra vez
            </button>
          }
        >
          Revisa tu conexión.
        </Vacio>
      )}
      {!falla && !avisos && (
        <div className="u-avisos-cargando" role="status" aria-label="Cargando avisos">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className="u-hueso" style={{ height: 56 }} />
          ))}
        </div>
      )}
      {!falla && avisos?.length === 0 && (
        <Vacio Icono={IconoCheck} titulo="Estás al día">
          {asistente} te avisa aquí cuando alguien te necesite.
        </Vacio>
      )}
      {!falla &&
        avisos &&
        GRUPOS_AVISOS.map((g) => {
          const suyos = avisos.filter((a) => a.urgencia === g.urgencia);
          return suyos.length ? (
            <section key={g.urgencia} className="u-avisos-grupo" aria-label={g.nombre}>
              <h3 className="u-avisos-titulo">
                {g.nombre} <Numero tono={g.tono}>{cuantosDelGrupo(suyos)}</Numero>
              </h3>
              <ul className="u-lista">
                {suyos.map((a) => (
                  <FilaAviso key={a.clave} a={a} alTocar={cerrar} />
                ))}
              </ul>
            </section>
          ) : null;
        })}
    </Hoja>
  );
}

