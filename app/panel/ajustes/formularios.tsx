"use client";

import { useEffect, useRef, useState } from "react";
import { comisionEstimada, montoExacto, type Moneda } from "@/lib/crm/dinero";
import { comisionTexto, horaEnQueLlega, horasDelPlan, leerComision, type RangoPrecios } from "@/lib/panel/ajustes-reglas";
import { MIN_CONTRASENA } from "@/lib/panel/ajustes-cuenta";
import { leerZona, zonaDeSlug, ZONAS_BUSQUEDA, type FichaZona } from "@/lib/panel/ajustes-zonas";
import { miles } from "@/lib/panel/formato-panel";
import { cambiarContrasena, salirDeTodos } from "../acciones";
import { BotonEnviar } from "../boton-enviar";
import { guardarMascota, leerMascota, useMascota } from "../mascota-almacen";
import { CampoLista, CampoTexto } from "../ui/campos";
import { Dialogo } from "../ui/dialogo";
import { Formulario } from "../ui/formulario";
import { guardarBusqueda, guardarComision, guardarContacto, guardarHoraPlan, guardarNombre, mandarPrueba, quitarGoogle } from "./acciones";
import { escribirEnCampo, PieGuardar } from "./guardar";
import "./ajustes.css";

// Los formularios de Ajustes que no se comparten con otras pantallas: cada uno guarda un solo tema y va dentro de una <Tarjeta>.
// Los de la asistente (tono, temas y si contesta sola) están en asistente-campos.tsx.

/** Un valor que se sigue mientras se escribe y vuelve a lo guardado cuando el servidor trae otro (al guardar o deshacer). */
function useEscrito(guardado: string) {
  const [escrito, setEscrito] = useState(guardado);
  const [de, setDe] = useState(guardado);
  if (guardado !== de) {
    setDe(guardado);
    setEscrito(guardado);
  }
  return [escrito, setEscrito] as const;
}

export function FormularioNombre({ nombre }: { nombre: string }) {
  return (
    <Formulario accion={guardarNombre} alDeshacer={guardarNombre} className="u-ajustes-forma" etiqueta="Cómo se llama tu asistente">
      <CampoTexto
        nombre="nombre_asistente"
        etiqueta="Cómo se llama"
        valor={nombre}
        ayuda="Es el nombre que ves tú en el panel, en su chat y en los avisos. A tus clientes les escribe en tu nombre."
        dataPatty="ajustes-nombre"
      />
      <PieGuardar nombre="nombre" de={nombre} />
    </Formulario>
  );
}

export function FormularioContacto({ nombre }: { nombre: string }) {
  const [escrito, setEscrito] = useEscrito(nombre);
  return (
    <Formulario accion={guardarContacto} alDeshacer={guardarContacto} className="u-ajustes-forma" etiqueta="Tu nombre con los clientes">
      <CampoTexto nombre="nombre_contacto" etiqueta="Cómo te llaman" valor={nombre} autoComplete="name" alCambiar={setEscrito} />
      <figure className="u-ajustes-muestra">
        <figcaption className="u-suave u-chico">Así lo lee un cliente al agendar</figcaption>
        <blockquote className="u-ajustes-burbuja">Listo, quedó agendada su visita. {escrito.trim() || "…"} le estará esperando.</blockquote>
      </figure>
      <PieGuardar nombre="contacto" de={nombre} />
    </Formulario>
  );
}

export interface CasaDeEjemplo {
  titulo: string;
  precio: number;
  moneda: Moneda;
}

export function FormularioComision({ pct, casa }: { pct: number; casa: CasaDeEjemplo | null }) {
  const [escrito, setEscrito] = useEscrito(comisionTexto(pct));
  const leida = leerComision(escrito);
  const ejemplo = casa ?? { precio: 500_000, moneda: "USD" as const };
  return (
    <Formulario accion={guardarComision} alDeshacer={guardarComision} className="u-ajustes-forma" etiqueta="Tu comisión en ventas">
      <div className="u-ajustes-par">
        <CampoTexto nombre="comision_pct" etiqueta="Del precio de venta" valor={comisionTexto(pct)} modo="decimal" despues="%" alCambiar={setEscrito} dataPatty="ajustes-comision" />
        <p className="u-ajustes-cuenta" role="status">
          {leida.ok ? (
            <>
              <strong className="u-ajustes-monto">{montoExacto(comisionEstimada(ejemplo.precio, leida.valor), ejemplo.moneda)}</strong>
              <span className="u-suave u-chico">
                {casa ? `al vender «${casa.titulo}», de ${montoExacto(casa.precio, casa.moneda)}` : `en una venta de ${montoExacto(ejemplo.precio, ejemplo.moneda)}`}
              </span>
            </>
          ) : (
            <span className="u-suave u-chico">Con el porcentaje completo te digo cuánto sería.</span>
          )}
        </p>
      </div>
      <PieGuardar nombre="comision" de={String(pct)} />
    </Formulario>
  );
}

export function FormularioHoraPlan({ hora }: { hora: string }) {
  return (
    <Formulario accion={guardarHoraPlan} alDeshacer={guardarHoraPlan} className="u-ajustes-forma" etiqueta="A qué hora llega el plan del día">
      <CampoLista nombre="hora_plan" etiqueta="Te llega a las" valor={horaEnQueLlega(hora)} opciones={horasDelPlan(hora)} dataPatty="ajustes-hora-plan" />
      <PieGuardar nombre="hora-plan" de={hora} />
    </Formulario>
  );
}

const LISTA_ZONAS = ZONAS_BUSQUEDA.map((z) => `${z.nombre}, ${z.provincia}`);
const precioTexto = (n: number | null) => (n === null ? "" : miles(n));

export function FormularioBusqueda({ fichas, rango }: { fichas: FichaZona[]; rango: RangoPrecios }) {
  const cuerpo = useRef<HTMLDivElement>(null);
  const de = JSON.stringify([fichas.filter((z) => z.marcada).map((z) => z.valor), rango]);
  const [guardado, setGuardado] = useState(de);
  const [agregadas, setAgregadas] = useState<string[]>([]);
  const [aviso, setAviso] = useState<{ texto: string; malo: boolean } | null>(null);
  // Se guardó o se deshizo: lo agregado ya está entre lo guardado, o ya no está.
  if (de !== guardado) {
    setGuardado(de);
    setAgregadas([]);
  }
  const caja = () => cuerpo.current?.querySelector<HTMLInputElement>('input[name="nueva"]') ?? null;
  const agregar = () => {
    const campo = caja();
    if (!campo?.value.trim()) return campo?.focus();
    const zona = leerZona(campo.value);
    if (!zona.ok) {
      setAviso({ texto: zona.motivo, malo: true });
      return campo.focus();
    }
    const nombre = zonaDeSlug(zona.valor)?.nombre ?? zona.valor;
    const ya = [...(cuerpo.current?.querySelectorAll<HTMLInputElement>('input[name="zona"]') ?? [])].find((c) => c.value === zona.valor);
    if (ya) ya.checked = true;
    else setAgregadas((a) => [...a, zona.valor]);
    escribirEnCampo(campo, "");
    setAviso({ texto: ya ? `${nombre} ya estaba: quedó marcada.` : `${nombre} agregada. Falta guardar.`, malo: false });
    campo.focus();
  };
  // La ficha nueva ya salió, marcada: el pie se entera de que hay algo por guardar.
  useEffect(() => {
    if (agregadas.length) cuerpo.current?.closest("form")?.dispatchEvent(new Event("change", { bubbles: true }));
  }, [agregadas.length]);
  const zonas = [...fichas, ...agregadas.map((valor) => ({ valor, nombre: zonaDeSlug(valor)?.nombre ?? valor, marcada: true, sirve: true }))];
  return (
    <Formulario
      accion={guardarBusqueda}
      alDeshacer={guardarBusqueda}
      alListo={() => {
        setAviso(null);
        const campo = caja();
        if (campo) campo.value = "";
      }}
      className="u-ajustes-forma"
      etiqueta="Dónde y de qué precio buscar dueños"
      dataPatty="ajustes-busqueda"
    >
      <div ref={cuerpo} className="u-ajustes-forma">
        <fieldset className="u-ajustes-zonas" data-patty="ajustes-zonas">
          <legend className="u-campo-nombre">Zonas</legend>
          {zonas.length ? (
            <span className="u-fichas-todas">
              {zonas.map((z) => (
                <label key={z.valor} className="u-ficha">
                  <input key={String(z.marcada)} type="checkbox" name="zona" value={z.valor} defaultChecked={z.marcada} className="u-ficha-marca" />
                  <span className="u-ficha-texto">
                    {z.nombre}
                    {!z.sirve && " · no se reconoce"}
                  </span>
                </label>
              ))}
            </span>
          ) : (
            <p className="u-suave u-chico">Todavía no hay ninguna.</p>
          )}
          {fichas.some((z) => !z.marcada && z.sirve) && <p className="u-suave u-chico">Con + van los cantones donde ya tienes casas.</p>}
        </fieldset>
        <div>
          <div
            className="u-ajustes-agregar"
            onKeyDown={(e) => {
              // Enter en la caja agrega la zona; no guarda todo.
              if (e.key !== "Enter" || !(e.target instanceof HTMLInputElement) || !e.target.value.trim()) return;
              e.preventDefault();
              agregar();
            }}
          >
            <CampoTexto nombre="nueva" etiqueta="Agregar una zona" marcador="Un cantón: Curridabat" opciones={LISTA_ZONAS} alCambiar={() => setAviso(null)} />
            <button type="button" className="u-boton" onClick={agregar}>
              Agregar
            </button>
          </div>
          <p className={aviso?.malo ? "u-campo-error" : "u-suave u-chico"} role={aviso?.malo ? "alert" : "status"}>
            {aviso?.texto}
          </p>
        </div>
        <div className="u-ajustes-dos">
          <CampoTexto nombre="precio_min" etiqueta="Precio desde" valor={precioTexto(rango.min)} modo="numeric" despues="USD" marcador="Sin mínimo" />
          <CampoTexto nombre="precio_max" etiqueta="Precio hasta" valor={precioTexto(rango.max)} modo="numeric" despues="USD" marcador="Sin máximo" />
        </div>
      </div>
      <PieGuardar
        nombre="busqueda"
        de={de}
        alPoner={(v) => setAgregadas((v.zona ?? []).filter((z) => !fichas.some((f) => f.valor === z)))}
      />
    </Formulario>
  );
}

/** Manda un mensaje de prueba para ver que WhatsApp funciona. */
export function ProbarWhatsApp({ celular }: { celular: string }) {
  const [abierto, setAbierto] = useState(false);
  const cerrar = () => setAbierto(false);
  return (
    <>
      <button type="button" className="u-boton" data-tamano="chico" onClick={() => setAbierto(true)}>
        Mandar una prueba
      </button>
      <Dialogo abierto={abierto} alCerrar={cerrar} titulo="Mandar un mensaje de prueba">
        <Formulario accion={mandarPrueba} alListo={cerrar} className="u-ajustes-forma" etiqueta="Mandar un mensaje de prueba">
          <CampoTexto
            nombre="telefono"
            etiqueta="A qué celular"
            tipo="tel"
            modo="tel"
            autoComplete="tel"
            valor={celular}
            ayuda="Sale desde el número de tu asistente. Es un mensaje de WhatsApp en inglés que dice «Hello World»."
          />
          <div className="u-dialogo-botones">
            <button type="button" className="u-boton" onClick={cerrar}>
              Mejor no
            </button>
            <BotonEnviar tipo="primario" texto="Mandar la prueba" pendiente="Mandando…" />
          </div>
        </Formulario>
      </Dialogo>
    </>
  );
}

export function DesconectarGoogle({ correo }: { correo: string }) {
  return (
    <Formulario
      accion={quitarGoogle}
      etiqueta="Desconectar Google"
      confirmar={{
        titulo: "¿Desconectar Google?",
        tono: "peligro",
        boton: "Desconectar",
        texto: (
          <>
            <p className="u-ajustes-parrafo">
              Se quita la conexión con <strong>{correo}</strong>. Tus visitas dejan de pasar a tu Google Calendar, no se preparan más respuestas en tu Gmail y el plan del día ya no te llega por
              correo.
            </p>
            <p className="u-ajustes-parrafo">Lo que ya está en tu calendario y en tu correo se queda ahí.</p>
          </>
        ),
      }}
    >
      <BotonEnviar tipo="normal" chico texto="Desconectar" pendiente="Desconectando…" />
    </Formulario>
  );
}

export function FormularioContrasena({ correo }: { correo: string }) {
  const [ver, setVer] = useState(false);
  const tipo = ver ? "text" : "password";
  return (
    <Formulario accion={cambiarContrasena} limpiar alListo={() => setVer(false)} className="u-ajustes-forma" etiqueta="Cambiar la contraseña">
      {/* Para que el navegador sepa de qué cuenta es la contraseña que ofrece guardar. */}
      <input type="email" name="usuario" autoComplete="username" value={correo} readOnly hidden />
      <CampoTexto
        nombre="nueva"
        etiqueta="Contraseña nueva"
        tipo={tipo}
        autoComplete="new-password"
        ayuda={`Al menos ${MIN_CONTRASENA} caracteres. Una frase que solo tú sepas es más segura y fácil de recordar.`}
      />
      <CampoTexto nombre="otra" etiqueta="Escríbela otra vez" tipo={tipo} autoComplete="new-password" />
      <label className="u-casilla">
        <input type="checkbox" className="u-casilla-marca" checked={ver} onChange={(e) => setVer(e.target.checked)} />
        <span className="u-casilla-texto">
          <span className="u-casilla-nombre">Mostrar lo que escribo</span>
        </span>
      </label>
      <div>
        <BotonEnviar tipo="primario" texto="Cambiar la contraseña" pendiente="Cambiando…" />
      </div>
    </Formulario>
  );
}

export function SalirDeTodos() {
  return (
    <Formulario
      accion={salirDeTodos}
      etiqueta="Salir de todos los aparatos"
      confirmar={{
        titulo: "¿Salir de todos los aparatos?",
        boton: "Salir de todos",
        tono: "peligro",
        texto: <p className="u-ajustes-parrafo">Se cierra tu sesión en este y en cualquier otro teléfono o computadora. Para volver a entrar hace falta tu correo y tu contraseña.</p>,
      }}
    >
      <BotonEnviar tipo="normal" texto="Salir de todos los aparatos" pendiente="Cerrando sesiones…" />
    </Formulario>
  );
}

/** Mostrar o esconder a la asistente flotando. Se recuerda en este navegador y solo existe en computadora. */
export function PattyFlotando({ asistente }: { asistente: string }) {
  const { oculta } = useMascota();
  return (
    <label className="u-casilla" data-forma="interruptor">
      <input type="checkbox" role="switch" className="u-casilla-marca" checked={!oculta} onChange={(e) => guardarMascota({ ...leerMascota(), oculta: !e.target.checked })} />
      <span className="u-casilla-texto">
        <span className="u-casilla-nombre">Ver a {asistente} flotando</span>
        <span className="u-suave">Te avisa quién te espera y abre su chat. Solo en este navegador.</span>
      </span>
    </label>
  );
}
