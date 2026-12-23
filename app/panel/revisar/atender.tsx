"use client";

import { useEffect, useRef, useState } from "react";
import { sinPartirHora } from "@/lib/crm/lista-clientes";
import { telefonoBonito } from "@/lib/crm/perfil";
import { haceRato } from "@/lib/panel/atencion-reglas";
import { aQuien, citar } from "@/lib/panel/chat-reglas";
import type { Tarjeta as Espera } from "@/lib/panel/pendientes";
import { aFormulario, esSeguro } from "@/lib/panel/resultado";
import { altoDeCaja, desdeCual, hechosDe, loDeAntes, RENGLONES_DE_AVISO, type Escritos } from "@/lib/panel/revisar-reglas";
import { LIMITES } from "@/lib/panel/texto-libre";
import { mayuscula } from "@/lib/panel/visita-reglas";
import { telefonoE164 } from "@/lib/whatsapp/telefono";
import { BotonEnviar } from "../boton-enviar";
import { BotonAccion } from "../conversaciones/boton-accion";
import { EnlaceWhatsApp } from "../conversaciones/enlace-whatsapp";
import { Mensajes } from "../conversaciones/mensajes";
import { CajaRespuesta } from "../conversaciones/respuesta-patty";
import { IconoAlerta, IconoChats, IconoCheck, IconoEnviar, IconoMas, IconoTelefono } from "../iconos";
import { CampoArea, CampoFichas } from "../ui/campos";
import { ChipChat } from "../ui/chats";
import { Dialogo } from "../ui/dialogo";
import { EnlaceRapido } from "../ui/enlace-rapido";
import { Formulario } from "../ui/formulario";
import { Menu, OpcionMenu } from "../ui/menu";
import { BotonEnlace, ChipEtapa, FotoRedonda, Nota } from "../ui/piezas";
import { useDudaLeida, useUnaVez, type Accion } from "./envio";

// Una persona que espera: lo que dijo, la respuesta lista para corregirla (o la caja para escribirle) y qué hacer con ella.

export interface AccionesChat {
  aprobar: Accion;
  descartar: Accion;
  escribir: Accion;
  atendido: Accion;
  yoLeEscribo: Accion;
  deshacer: Accion;
}

/** La nota de «Ya lo atendí» es un renglón de su Historia. */
const LARGO_NOTA = 400;

export function Atender({
  t,
  ahora,
  zona,
  asistente,
  repetido,
  escritos,
  alEscribir,
  corregia,
  alCorregir,
  salio,
  alSalir,
  acciones,
}: {
  t: Espera;
  ahora: Date;
  zona: string;
  asistente: string;
  /** Otro cliente se llama igual: el teléfono va a la vista. */
  repetido: boolean;
  /** Lo que ella lleva escrito, por respuesta (o por chat, si le escribe ella). */
  escritos: Escritos;
  alEscribir: (clave: string, texto: string) => void;
  /** La última respuesta que ella corrigió en este chat, aunque haya pasado a otra persona o recargado. */
  corregia: string | undefined;
  alCorregir: (clave: string) => void;
  /** Se fue a su WhatsApp o a llamar, y falta saber si ya le contestó. */
  salio: boolean;
  alSalir: (si: boolean) => void;
  acciones: AccionesChat;
}) {
  const { cliente, propuesta, ventana } = t;
  const corto = aQuien(cliente);
  const nombre = cliente.nombre?.trim() || telefonoBonito(cliente.telefono);
  const [todo, setTodo] = useState(false);
  const [atendiendo, setAtendiendo] = useState(false);
  const escribir = useUnaVez(acciones.escribir);
  const atendido = useDudaLeida(acciones.atendido);

  // Si la hora de la visita que propuso ya pasó, esa respuesta no sirve ni corregida: se le escribe otra.
  const lista = t.tipo === "respuesta" && (!propuesta?.impedimento || !ventana.abierta) ? propuesta : null;
  const sugerida = t.tipo === "hablar" && !propuesta?.impedimento ? propuesta : null;
  const clave = lista?.mensaje ?? t.id;
  const [alAbrir] = useState(clave);
  // Mientras ella corregía, el cliente escribió otra vez y la respuesta cambió: se queda lo suyo y se le ofrece la nueva.
  const deAntes = loDeAntes(escritos, corregia ?? alAbrir, clave);
  const texto = escritos[clave] ?? deAntes ?? lista?.texto ?? "";
  const ponerTexto = (nuevo: string) => alEscribir(clave, nuevo);

  const mandar = useDudaLeida((f) => {
    // La que sugirió la asistente va tal cual; lo que ella lleve escrito en la caja se queda ahí.
    if (sugerida && f.get("que") === "sugerida") return acciones.aprobar(aFormulario({ mensaje: sugerida.mensaje, texto: sugerida.texto, ...(esSeguro(f) && { seguro: "si" }) }));
    return lista ? acciones.aprobar(f) : escribir(f);
  });

  const hechos = hechosDe(t, zona);
  // Lo que conviene saber antes de escribirle.
  const aviso =
    deAntes !== undefined && lista ? (
      <Nota tono="azul">
        {mayuscula(corto)} escribió otra vez y {asistente} cambió la respuesta. Aquí sigue lo que llevabas escrito.{" "}
        <button type="button" className="u-enlace" onClick={() => alCorregir(clave)}>
          Ver la nueva
        </button>
      </Nota>
    ) : !lista && (propuesta?.impedimento || !ventana.abierta) ? (
      <Nota tono="ambar" Icono={IconoAlerta}>
        {ventana.abierta ? propuesta?.impedimento : ventana.dice}
      </Nota>
    ) : null;
  const alto = altoDeCaja(lista, sugerida?.pasa ? 9 : aviso ? RENGLONES_DE_AVISO : 0);
  const dichos = t.mensajes.filter((m) => !m.descartado);
  // Lo último que se le dijo, si va delante de lo que escribió: donde hay poco sitio también se guarda (revisar.css).
  const { desde, previo } = todo ? { desde: 0, previo: false } : desdeCual(dichos, t.desde, alto === "mucho");
  const llamar = telefonoE164(cliente.telefono);
  const chat = `/panel/conversaciones/${t.id}`;
  // Después del toque: si el enlace desaparece antes, algún navegador no lo abre.
  const salir = () => setTimeout(() => alSalir(true));

  // Al cambiar los botones por la pregunta, o al revés, el foco no se pierde.
  const barra = useRef<HTMLDivElement>(null);
  const antes = useRef(salio);
  useEffect(() => {
    if (antes.current === salio) return;
    antes.current = salio;
    if (!document.activeElement || document.activeElement === document.body) barra.current?.focus({ preventScroll: true });
  }, [salio]);

  /** Con una respuesta lista, escribirle ella la retira. A quien quiere hablar no hay nada que retirarle: al volver se pregunta. */
  const suWhatsApp = (clase: string, dice: (texto: string) => React.ReactNode) =>
    t.tipo === "respuesta" ? (
      <EnlaceWhatsApp telefono={cliente.telefono} texto={texto} accion={acciones.yoLeEscribo} datos={{ conversacion: t.id }} alDeshacer={acciones.deshacer} className={clase}>
        {dice("Prefiero escribirle yo")}
      </EnlaceWhatsApp>
    ) : (
      <EnlaceWhatsApp telefono={cliente.telefono} texto={texto} alAbrir={salir} className={clase}>
        {dice("Abrir WhatsApp")}
      </EnlaceWhatsApp>
    );

  return (
    <>
      <Formulario accion={mandar} id={`atender-${t.id}`} className="u-tarjeta u-revisar-atender" etiqueta={`Contestarle a ${nombre}`}>
        <input type="hidden" name={lista ? "mensaje" : "conversacion"} value={lista?.mensaje ?? t.id} />
        <div className="u-revisar-persona">
          <FotoRedonda nombre={cliente.nombre} telefono={cliente.telefono} />
          <div className="u-revisar-persona-texto">
            <div className="u-revisar-persona-renglon">
              <h2 className="u-revisar-persona-nombre" tabIndex={-1} data-titulo>
                <EnlaceRapido href={`/panel/clientes/${cliente.id}`} className="u-revisar-persona-enlace">
                  <span className="u-revisar-dos-renglones">{nombre}</span>
                </EnlaceRapido>
              </h2>
              <span className="u-revisar-persona-cuando">
                <span className="u-solo-pc">Espera desde </span>
                {haceRato(t.desde, ahora, zona)}
              </span>
            </div>
            <p className="u-revisar-persona-estado">
              <ChipChat estado={t.tipo} />
              <ChipEtapa etapa={cliente.etapa} />
              {repetido && cliente.nombre && <span className="u-suave">{telefonoBonito(cliente.telefono)}</span>}
            </p>
            {hechos.length > 0 && (
              <ul className="u-revisar-hechos" aria-label={`Lo de ${corto}`}>
                {hechos.map((h) => (
                  <li key={h} className="u-revisar-hecho">
                    {h}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <BotonEnlace href={chat} tipo="liso" chico Icono={IconoChats} className="u-solo-pc" etiqueta={`Ver el chat con ${nombre}`}>
            Ver el chat
          </BotonEnlace>
        </div>

        <div className="u-revisar-dicho" data-previo={previo ? "si" : undefined}>
          {(desde > 0 || previo) && (
            <button type="button" className="u-enlace u-revisar-antes" data-corta={desde > 0 ? undefined : "si"} onClick={() => setTodo(true)}>
              Ver lo anterior
            </button>
          )}
          {todo && t.hayMas && (
            <EnlaceRapido href={chat} className="u-enlace u-revisar-antes">
              Ver todo el chat
            </EnlaceRapido>
          )}
          <Mensajes mensajes={dichos.slice(desde)} cliente={cliente} asistente={asistente} zona={zona} ahora={ahora.toISOString()} compacta />
        </div>

        <div className="u-revisar-pie" data-alto={salio ? undefined : alto}>
          {!salio && (
            <div className="u-revisar-responder">
              {aviso}
              {sugerida?.pasa && (
                <div className="u-revisar-sugerida">
                  <p className="u-revisar-sugerida-texto">
                    {asistente} le quería decir: {sinPartirHora(`${citar(sugerida.texto, 260)} ${sugerida.pasa}`)}
                  </p>
                  {ventana.abierta && <BotonEnviar tipo="suave" chico name="que" value="sugerida" texto={`Mandar la de ${asistente}`} pendiente="Mandando…" />}
                </div>
              )}
              {lista ? (
                <CajaRespuesta propuesta={lista} cliente={cliente} asistente={asistente} texto={texto} alEscribir={ponerTexto} />
              ) : (
                <div
                  className="u-revisar-escribir"
                  onInput={(e) => e.target instanceof HTMLTextAreaElement && ponerTexto(e.target.value)}
                  // Enter baja de renglón; con Ctrl o ⌘ se manda, igual que en la respuesta ya lista.
                  onKeyDown={(e) => {
                    if (!ventana.abierta || e.key !== "Enter" || !(e.ctrlKey || e.metaKey) || e.nativeEvent.isComposing || !(e.target instanceof HTMLTextAreaElement)) return;
                    e.preventDefault();
                    e.target.form?.requestSubmit();
                  }}
                >
                  <CampoArea nombre="texto" etiqueta={`Escríbele a ${corto}`} valor={texto} renglones={4} maximo={LIMITES.mensajeCliente} />
                  {sugerida && !sugerida.pasa && !texto.trim() && (
                    <button type="button" className="u-enlace u-revisar-usar" onClick={() => ponerTexto(sugerida.texto)}>
                      Usar la de {asistente}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="u-acciones-fijas u-revisar-acciones" role="group" aria-label={`Qué hacer con ${nombre}`} ref={barra} tabIndex={-1} data-pregunta={salio ? "si" : undefined}>
            {salio ? (
              <>
                <strong className="u-revisar-acciones-pregunta">¿Ya le contestaste a {corto}?</strong>
                <button type="button" className="u-boton" data-tipo="primario" onClick={() => setAtendiendo(true)}>
                  Sí, ya lo atendí
                </button>
                <button type="button" className="u-boton" onClick={() => alSalir(false)}>
                  Todavía no
                </button>
              </>
            ) : (
              <>
                {ventana.abierta ? (
                  <BotonEnviar tipo="primario" name="que" value="mandar" texto="Mandar" pendiente="Mandando…" ariaLabel={`Mandar a ${nombre}`} />
                ) : (
                  <EnlaceWhatsApp telefono={cliente.telefono} texto={texto} alAbrir={salir} className="u-boton u-revisar-boton-verde">
                    Abrir WhatsApp
                    <span className="u-oculto"> con {nombre}</span>
                  </EnlaceWhatsApp>
                )}
                {t.tipo === "respuesta" && propuesta ? (
                  <BotonAccion
                    accion={acciones.descartar}
                    datos={{ mensaje: propuesta.mensaje }}
                    alDeshacer={acciones.deshacer}
                    pendiente="Quitando…"
                    etiqueta={`No mandar esta respuesta a ${nombre}`}
                  >
                    No mandar
                  </BotonAccion>
                ) : (
                  llamar && (
                    <a href={`tel:${llamar}`} className="u-boton" onClick={salir}>
                      <IconoTelefono tamano={18} />
                      Llamar
                      <span className="u-oculto"> a {nombre}</span>
                    </a>
                  )
                )}
                {ventana.abierta &&
                  suWhatsApp("u-boton u-solo-pc", (dice) => (
                    <>
                      {dice}
                      <span className="u-oculto">: {nombre}</span>
                    </>
                  ))}
                <button type="button" className="u-boton u-solo-pc" onClick={() => setAtendiendo(true)}>
                  Ya lo atendí
                  <span className="u-oculto">: {nombre}</span>
                </button>
                <Menu boton={<IconoMas tamano={20} />} etiqueta={`Más para ${nombre}`} className="u-boton u-solo-tel u-revisar-mas-boton">
                  {ventana.abierta &&
                    suWhatsApp("u-menu-opcion", (dice) => (
                      <>
                        <IconoEnviar tamano={19} />
                        <span className="u-menu-texto">{dice}</span>
                      </>
                    ))}
                  {t.tipo === "respuesta" && llamar && (
                    <a href={`tel:${llamar}`} className="u-menu-opcion" onClick={salir}>
                      <IconoTelefono tamano={19} />
                      <span className="u-menu-texto">Llamar</span>
                    </a>
                  )}
                  <OpcionMenu Icono={IconoCheck} alTocar={() => setAtendiendo(true)}>
                    Ya lo atendí
                  </OpcionMenu>
                  <OpcionMenu Icono={IconoChats} href={chat}>
                    Ver el chat
                  </OpcionMenu>
                </Menu>
              </>
            )}
          </div>
        </div>
      </Formulario>

      <Dialogo abierto={atendiendo} alCerrar={() => setAtendiendo(false)} titulo={`¿Quién sigue con ${corto}?`}>
        <Formulario
          accion={atendido}
          alDeshacer={acciones.deshacer}
          alListo={() => setAtendiendo(false)}
          className="u-revisar-atendido"
          etiqueta={`Ya atendiste a ${nombre}`}
        >
          <input type="hidden" name="conversacion" value={t.id} />
          <CampoFichas
            nombre="sigue"
            etiqueta="Cuando vuelva a escribir"
            valor={salio ? "yo" : "patty"}
            opciones={[
              { valor: "patty", nombre: `Le contesta ${asistente}` },
              { valor: "yo", nombre: "Le contesto yo" },
            ]}
          />
          <CampoArea nombre="nota" etiqueta="¿En qué quedaron?" opcional renglones={2} maximo={LARGO_NOTA} />
          <div className="u-dialogo-botones">
            <button type="button" className="u-boton" onClick={() => setAtendiendo(false)}>
              Cancelar
            </button>
            <BotonEnviar tipo="primario" texto="Listo, ya lo atendí" pendiente="Guardando…" />
          </div>
        </Formulario>
      </Dialogo>
    </>
  );
}
