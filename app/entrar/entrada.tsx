"use client";

import { useEffect, useRef, useState } from "react";
import { BotonEnviar } from "@/app/panel/boton-enviar";
import { CampoTexto } from "@/app/panel/ui/campos";
import { Formulario } from "@/app/panel/ui/formulario";
import { Nota } from "@/app/panel/ui/piezas";
import { entrarDemo, iniciarSesion, pedirEnlace } from "./acciones";
import { CampoContrasena } from "./campo-contrasena";

// Las dos caras de la entrada: el correo con su contraseña, y "Revisa tu correo" cuando se pidió un enlace. Los avisos del
// navegador quedan apagados (salen en su idioma): lo que falta lo dice cada campo.

/** `volver`: la pantalla del panel que se abre al entrar. `aviso`: por qué se está aquí, si no vino por su cuenta. */
export function Entrada({ volver, demo, aviso }: { volver: string | null; demo: boolean; aviso: { texto: string; tono: "azul" | "ambar" } | null }) {
  const [correo, setCorreo] = useState("");
  const [enviado, setEnviado] = useState(false);
  const deVuelta = volver && <input type="hidden" name="volver" value={volver} />;

  if (enviado) return <Enviado correo={correo} deVuelta={deVuelta} alCambiar={() => setEnviado(false)} />;

  const entrar = async (f: FormData) => {
    if (f.get("hacer") !== "enlace") return iniciarSesion(f);
    const r = await pedirEnlace(f);
    if (r.ok) {
      setCorreo(String(f.get("correo") ?? "").trim());
      setEnviado(true);
    }
    return r;
  };
  return (
    <>
      <h1 className="u-entrar-titulo">Entra a tu panel</h1>
      {aviso && (
        <Nota tono={aviso.tono} rol="status">
          {aviso.texto}
        </Nota>
      )}
      <Formulario accion={entrar} etiqueta="Entrar" className="u-entrar-forma">
        {deVuelta}
        <CampoTexto nombre="correo" etiqueta="Tu correo" tipo="email" valor={correo} marcador="nombre@correo.com" autoComplete="username" />
        <CampoContrasena nombre="contrasena" etiqueta="Tu contraseña" />
        <BotonEnviar tipo="primario" ancho="todo" texto="Entrar" pendiente="Entrando…" name="hacer" value="entrar" formNoValidate />
        <div className="u-entrar-olvido">
          <span className="u-suave">¿Olvidaste tu contraseña?</span>
          <BotonEnviar tipo="liso" texto="Mándame un enlace" pendiente="Mandando el enlace…" name="hacer" value="enlace" formNoValidate />
        </div>
      </Formulario>
      {demo && (
        <Formulario accion={entrarDemo} etiqueta="Ver la demo" className="u-entrar-demo">
          <BotonEnviar tipo="normal" ancho="todo" texto="Ver la demo" pendiente="Abriendo la demo…" />
          <p className="u-suave u-chico">Casas y clientes de prueba. Nada se manda a nadie.</p>
        </Formulario>
      )}
    </>
  );
}

function Enviado({ correo, deVuelta, alCambiar }: { correo: string; deVuelta: React.ReactNode; alCambiar: () => void }) {
  const titulo = useRef<HTMLHeadingElement>(null);
  const [vez, setVez] = useState(1);
  useEffect(() => titulo.current?.focus(), []);
  return (
    <>
      <h1 ref={titulo} tabIndex={-1} className="u-entrar-titulo">
        Revisa tu correo
      </h1>
      <p className="u-entrar-texto" role="status">
        Si <strong>{correo}</strong> tiene acceso, {vez > 1 ? "va otro enlace en camino" : "ya va en camino un enlace para entrar"}. Ábrelo en{" "}
        <span className="u-solo-tel">este mismo teléfono</span>
        <span className="u-solo-pc">esta misma computadora</span>.
      </p>
      <p className="u-entrar-texto">
        ¿No lo ves en un par de minutos? Busca en Spam o en Promociones. Ya adentro, puedes poner otra contraseña en Ajustes, en «Tu cuenta».
      </p>
      <Formulario accion={pedirEnlace} alListo={() => setVez((v) => v + 1)} etiqueta="Pedir otro enlace" className="u-entrar-forma">
        <input type="hidden" name="correo" value={correo} />
        {deVuelta}
        <OtroEnlace key={vez} />
      </Formulario>
      <button type="button" className="u-boton" data-tipo="liso" onClick={alCambiar}>
        Usar otro correo o mi contraseña
      </button>
    </>
  );
}

const ESPERA = 60;

/** Otro enlace, pasado un minuto: hay un límite de correos por hora y el primero puede venir en camino. */
function OtroEnlace() {
  const [faltan, setFaltan] = useState(ESPERA);
  useEffect(() => {
    if (faltan <= 0) return;
    const t = setTimeout(() => setFaltan((f) => f - 1), 1000);
    return () => clearTimeout(t);
  }, [faltan]);
  if (faltan <= 0) return <BotonEnviar tipo="normal" ancho="todo" texto="Mandarme otro enlace" pendiente="Mandando el enlace…" />;
  return (
    <p className="u-suave">
      Puedes pedir otro en {Math.floor(faltan / 60)}:{String(faltan % 60).padStart(2, "0")}
    </p>
  );
}
