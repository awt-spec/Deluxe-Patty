"use client";

import { useMemo, useState } from "react";
import { almacenLocal, almacenSesion, leerAlmacen } from "@/lib/panel/almacen";
import { hora, miles } from "@/lib/panel/formato-panel";
import { cuandoCorto } from "@/lib/panel/inicio-reglas";
import { corregirConFicha, fraseDiferencia } from "@/lib/redes/comparar-ficha";
import { MAX_POST } from "@/lib/redes/estratega";
import { SIN_CASA, claveEstratega, guardarEnNavegador } from "@/lib/redes/en-navegador";
import { postsGuardados, sumarPost, type PostGuardado } from "@/lib/redes/guardado-estratega";
import { IconoAlerta, IconoCheck, IconoIdea, IconoInfo } from "../iconos";
import { Enlace, Nota, Numero, Rejilla, Tarjeta, Vacio } from "../ui/piezas";
import { mejorarPost } from "./acciones";
import { BotonCompartir, BotonCopiar, usePuedeCompartir } from "./copiar-compartir";
import { IconoVarita } from "./iconos";
import { useEnNavegador } from "./navegador";
import { usePedido } from "./pedido";
import type { CasaElegida } from "./tipos";

// Mejorar un post: se pega el texto y salen lo que ya funciona, lo que le falta y dos o tres versiones. Con la casa elegida, lo que no
// coincide con la ficha se ve antes de pedirlo. Las últimas veces quedan guardadas para volver a copiarlas.

export function MejorarPost(p: { casa: CasaElegida | null; corredorId: string; zona: string }) {
  if (!useEnNavegador()) return <span className="u-hueso u-redes-espera" role="status" aria-label="Cargando" />;
  return <Post key={p.casa?.id ?? SIN_CASA} {...p} />;
}

/** Lo escrito, por si se recarga: el texto tal cual. */
function escritoAntes(clave: string): string {
  try {
    const t = almacenSesion()?.getItem(clave) ?? "";
    return t.length <= MAX_POST ? t : "";
  } catch {
    // Sin permiso para leer: se empieza en blanco.
    return "";
  }
}

function Post({ casa, corredorId, zona }: { casa: CasaElegida | null; corredorId: string; zona: string }) {
  const claveEscrito = `redes-estratega:${corredorId}:post`;
  const clave = claveEstratega(corredorId, casa?.id ?? SIN_CASA, "posts");
  const [texto, setTexto] = useState(() => escritoAntes(claveEscrito));
  const [lista, setLista] = useState(() => leerAlmacen(almacenLocal(), clave, postsGuardados) ?? []);
  const [cual, setCual] = useState(0);
  // Lo que el servidor corrigió y aquí no se veía: la ficha cambió después de abrir la pantalla.
  const [corregido, setCorregido] = useState<string[]>([]);
  const { trabajando, error, aviso, pedir } = usePedido();
  const conFicha = useMemo(() => (casa ? corregirConFicha(texto, casa) : null), [texto, casa]);
  const avisadas = conFicha ? [...conFicha.corregidas, ...conFicha.quedan].map(fraseDiferencia) : [];

  const escribir = (t: string) => {
    setTexto(t);
    try {
      almacenSesion()?.setItem(claveEscrito, t);
    } catch {
      // Sin espacio o sin permiso: sigue en pantalla, solo no sobrevive a recargar.
    }
  };

  const mejorar = () =>
    pedir(
      () => mejorarPost(casa?.id ?? null, texto),
      "revisar tu post",
      (r) => {
        const nueva = sumarPost(lista, { fecha: new Date().toISOString(), original: texto, versiones: r.post.versiones, fuerte: r.post.fuerte, mejorar: r.post.mejorar, demo: r.demo });
        setLista(nueva);
        setCual(0);
        setCorregido(r.corregido.filter((c) => !avisadas.includes(c)));
        guardarEnNavegador(almacenLocal(), clave, nueva);
      },
    );

  const visto = lista[cual];
  return (
    <Rejilla columnas="2">
      <Tarjeta
        className="u-redes-fija"
        titulo="Tu publicación"
        accion={
          <span className="u-num u-suave u-chico">
            {miles(texto.length)} de {miles(MAX_POST)} letras
          </span>
        }
      >
        <textarea
          className="u-entrada u-redes-escribir"
          value={texto}
          onChange={(e) => escribir(e.target.value)}
          maxLength={MAX_POST}
          readOnly={trabajando}
          placeholder="Pega aquí el texto de tu publicación, como salió o como lo ibas a subir."
          aria-label="Texto de tu publicación"
          aria-busy={trabajando}
          data-patty="estratega-post-texto"
        />
        {casa && conFicha && avisadas.length > 0 && (
          <Nota tono="ambar" Icono={IconoAlerta} rol="status">
            <span className="u-redes-renglones">
              <span>{avisadas.join(" ")} Las versiones salen con lo de la ficha.</span>
              <span className="u-campos-pie">
                {conFicha.corregidas.length > 0 && (
                  <button type="button" className="u-boton" data-tamano="chico" onClick={() => escribir(conFicha.texto)}>
                    Corregir mi texto
                  </button>
                )}
                {!casa.delSitio && <Enlace href={`/panel/propiedades/${casa.id}`}>Cambiar la ficha</Enlace>}
              </span>
            </span>
          </Nota>
        )}
        {error && (
          <Nota tono="rojo" Icono={IconoAlerta} rol="alert">
            {error}
          </Nota>
        )}
        <div className="u-campos-pie">
          <button type="button" className="u-boton" data-tipo="primario" onClick={mejorar} disabled={trabajando || !texto.trim()} aria-busy={trabajando} data-patty="estratega-post-mejorar">
            <IconoVarita tamano={18} />
            {trabajando ? "Revisando…" : "Mejorar mi post"}
          </button>
          {texto && !trabajando && (
            <button type="button" className="u-boton" data-tipo="liso" onClick={() => escribir("")}>
              Borrar el texto
            </button>
          )}
        </div>
        <p className="u-campo-ayuda">{casa ? "Uso los datos de la ficha y nunca invento cifras." : "Uso lo que dice tu texto y nunca invento cifras."}</p>
      </Tarjeta>

      {visto ? (
        <Resultado post={visto} corregido={cual === 0 ? corregido : []} aviso={cual === 0 ? aviso : null}>
          {lista.length > 1 && (
            <div className="u-redes-antes" role="group" aria-label="Las últimas veces">
              {lista.map((p, i) => (
                <button key={p.fecha} type="button" className="u-redes-antes-uno" aria-pressed={i === cual} onClick={() => setCual(i)}>
                  <span className="u-num">{cuandoCorto(p.fecha, new Date(), zona, (d) => hora(d, zona))}</span>
                  <span className="u-corto">{p.original.trim().split("\n")[0]}</span>
                </button>
              ))}
            </div>
          )}
        </Resultado>
      ) : (
        <Tarjeta titulo="Lo que vas a recibir">
          <Vacio Icono={IconoIdea} titulo="Dos o tres versiones listas para copiar">
            Además te digo qué ya funciona y qué le falta: la primera línea, los datos, a dónde escribirte y los hashtags.
          </Vacio>
        </Tarjeta>
      )}
    </Rejilla>
  );
}

function Resultado({ post, corregido, aviso, children }: { post: PostGuardado; corregido: string[]; aviso: string | null; children: React.ReactNode }) {
  const puede = usePuedeCompartir("texto");
  const conEnlace = post.versiones.every((v) => v.texto.includes("wa.me/"));
  return (
    <Tarjeta
      titulo="Versiones listas"
      numero={post.versiones.length}
      dataPatty="estratega-post-resultado"
      pie={conEnlace ? "Léelas antes de publicar: el enlace a tu WhatsApp ya va puesto." : "Léelas antes de publicar."}
    >
      {children}
      {post.demo && (
        <Nota tono="azul" Icono={IconoInfo}>
          Demostración: lo arma el código con los datos de la casa, sin IA de verdad.
        </Nota>
      )}
      {(corregido.length > 0 || aviso) && (
        <Nota tono="ambar" Icono={IconoAlerta} rol="status">
          {[...corregido, corregido.length ? "Usé lo de la ficha." : "", aviso ?? ""].filter(Boolean).join(" ")}
        </Nota>
      )}
      <div className="u-redes-critica">
        <Puntos titulo="Lo que ya funciona" Icono={IconoCheck} tono="bien" puntos={post.fuerte} />
        <Puntos titulo="Lo que le falta" Icono={IconoIdea} tono="falta" puntos={post.mejorar} />
      </div>
      <ol className="u-redes-versiones">
        {post.versiones.map((v, i) => (
          <li key={i} className="u-redes-version">
            <h3 className="u-redes-version-nombre">
              <Numero>{i + 1}</Numero>
              {v.nombre}
            </h3>
            <p className="u-redes-texto">{v.texto}</p>
            <span className="u-campos-pie">
              <BotonCopiar texto={v.texto} chico etiqueta={`Copiar el texto de la versión ${i + 1}`} />
              {puede && <BotonCompartir que={v.texto} chico alternativa="Usa «Copiar el texto»." etiqueta={`Compartir la versión ${i + 1}`} />}
            </span>
          </li>
        ))}
      </ol>
    </Tarjeta>
  );
}

function Puntos({ titulo, Icono, tono, puntos }: { titulo: string; Icono: (p: { tamano?: number }) => React.ReactNode; tono: "bien" | "falta"; puntos: string[] }) {
  if (!puntos.length) return null;
  return (
    <div className="u-redes-puntos">
      <h3 className="u-redes-subtitulo">{titulo}</h3>
      <ul className="u-redes-lista" data-tono={tono}>
        {puntos.map((t) => (
          <li key={t} className="u-redes-lista-punto">
            <Icono tamano={16} />
            <span>{t}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
