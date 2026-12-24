"use client";

import { useEffect, useRef, useState } from "react";
import type { Foto } from "@/lib/datos/tipos";
import { compartir } from "@/lib/redes/compartir";
import { MOTIVO_FOTOS_DEL_SITIO } from "@/lib/sitio/casa-del-sitio";
import { mover } from "@/lib/propiedades/orden-fotos";
import { IconoAtras, IconoCerrar, IconoEstrella, IconoFlecha } from "../../iconos";
import { Miniatura } from "../../miniatura";
import { useTelefono } from "../../patty-medidas";
import { usePuedeCompartir } from "../../redes/copiar-compartir";
import { IconoCompartir, IconoDescargar, IconoVarita } from "../../redes/iconos";
import { avisar, LugarDelAviso } from "../../ui/aviso-flotante";
import { CampoFichas, CampoTexto } from "../../ui/campos";
import { Chip } from "../../ui/piezas";
import { quitarFotosCasa, quitarIlustrativa, reponerFotosCasa, reponerIlustrativa } from "./acciones";
import { bajarFoto, guardarEnElAparato } from "./archivos";
import { useFicha } from "./contexto";
import type { PedidoIA } from "./usar-fotos";

// Una foto en grande con todo lo que se le puede hacer: ver la mejorada y las ilustrativas, cambiarla de lugar, bajarla, quitarla o
// pedirle algo a la IA. La original nunca se cambia: lo de la IA es siempre otra imagen, y las ilustrativas lo dicen encima.

interface Version {
  url: string;
  nombre: string;
  nota: string | null;
  ilustrativa: boolean;
}

function versionesDe({ url, mejorada_url, variantes = [] }: Foto): Version[] {
  return [
    { url, nombre: "Original", nota: null, ilustrativa: false },
    ...(mejorada_url ? [{ url: mejorada_url, nombre: "Mejorada", nota: "Compárala con la original antes de publicarla: la IA puede cambiar algún detalle.", ilustrativa: false }] : []),
    ...variantes.map((v, i) => ({ url: v.url, nombre: variantes.length > 1 ? `Ilustrativa ${i + 1}` : "Ilustrativa", nota: `${v.detalle}. Al publicarla, di que es ilustrativa.`, ilustrativa: true })),
  ];
}

interface Props {
  alCerrar: () => void;
  /** Pasa a otra foto, por su dirección. */
  alPasar: (url: string) => void;
}

export function Visor({ foto, ...resto }: Props & { foto: string | null }) {
  const { fotos } = useFicha();
  const lugar = fotos.findIndex((x) => x.url === foto);
  return lugar < 0 ? null : <EnGrande lugar={lugar} {...resto} />;
}

const SE_ESCRIBE = "input, textarea, select";

function EnGrande({ lugar, alCerrar, alPasar }: Props & { lugar: number }) {
  const { f, fotos, fijas } = useFicha();
  const ref = useRef<HTMLDialogElement>(null);
  const toque = useRef<{ x: number; y: number } | null>(null);
  const foto = fotos[lugar];
  const versiones = versionesDe(foto);
  const [elegida, elegir] = useState(foto.url);
  // Al pasar de foto (o si ya no está esa imagen) se vuelve a la original.
  const version = versiones.find((v) => v.url === elegida) ?? versiones[0];
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  const cerrar = () => ref.current?.close();
  const pasar = (cuanto: number) => {
    const otra = fotos[lugar + cuanto];
    if (otra) alPasar(otra.url);
  };
  return (
    <dialog
      ref={ref}
      className="u-casa-visor"
      aria-label={`Fotos de ${f.casa.titulo}`}
      onClose={(e) => {
        if (e.target === ref.current) alCerrar();
      }}
      onKeyDown={(e) => {
        if ((e.target as Element).matches(SE_ESCRIBE)) return;
        if (e.key === "ArrowLeft") pasar(-1);
        if (e.key === "ArrowRight") pasar(1);
      }}
    >
      <div className="u-casa-visor-cabeza">
        <h2 className="u-casa-visor-cual u-num" aria-live="polite">
          Foto {lugar + 1} de {fotos.length}
        </h2>
        {lugar === 0 && <Chip tono="verde">Principal</Chip>}
        <button type="button" className="u-boton-icono u-casa-visor-cerrar" aria-label="Cerrar la foto" onClick={cerrar}>
          <IconoCerrar tamano={20} />
        </button>
      </div>
      <div
        className="u-casa-visor-foto"
        onTouchStart={(e) => {
          // Con dos dedos (o ya acercada) se está ampliando, no pasando de foto.
          const uno = e.touches.length === 1 && (window.visualViewport?.scale ?? 1) < 1.05;
          toque.current = uno ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
        }}
        onTouchEnd={(e) => {
          const desde = toque.current;
          toque.current = null;
          if (!desde) return;
          const dx = e.changedTouches[0].clientX - desde.x;
          if (Math.abs(dx) > 48 && Math.abs(dx) > 2 * Math.abs(e.changedTouches[0].clientY - desde.y)) pasar(dx < 0 ? 1 : -1);
        }}
      >
        <Miniatura key={version.url} src={version.url} ancho={1600} alt={`${version.nombre} de la foto ${lugar + 1} de ${f.casa.titulo}`} />
        {version.ilustrativa && <span className="u-casa-visor-ilustrativa">Imagen ilustrativa</span>}
        {lugar > 0 && (
          <button type="button" className="u-casa-visor-pasar" data-lado="antes" aria-label="Foto anterior" onClick={() => pasar(-1)}>
            <IconoAtras tamano={22} />
          </button>
        )}
        {lugar < fotos.length - 1 && (
          <button type="button" className="u-casa-visor-pasar" data-lado="despues" aria-label="Foto siguiente" onClick={() => pasar(1)}>
            <IconoFlecha tamano={22} />
          </button>
        )}
      </div>
      <div className="u-casa-visor-lado">
        {versiones.length > 1 && (
          <div className="u-casa-visor-parte">
            <div className="u-segmento" role="group" aria-label="Qué imagen ver">
              {versiones.map((v) => (
                <button key={v.url} type="button" className="u-segmento-opcion" aria-pressed={v.url === version.url} onClick={() => elegir(v.url)}>
                  {v.nombre}
                </button>
              ))}
            </div>
            <p className="u-suave">{version.nota ?? "La foto como la subiste."}</p>
          </div>
        )}
        <Acciones foto={foto} lugar={lugar} version={version} alQuitar={() => (fotos.length > 1 ? pasar(lugar < fotos.length - 1 ? 1 : -1) : cerrar())} />
        {lugar < fijas && <p className="u-suave">{MOTIVO_FOTOS_DEL_SITIO}</p>}
        <ConIA key={foto.url} foto={foto} alSalir={elegir} />
      </div>
      <LugarDelAviso />
    </dialog>
  );
}

function Acciones({ foto, lugar, version, alQuitar }: { foto: Foto; lugar: number; version: Version; alQuitar: () => void }) {
  const { f, fotos, fijas, ordenar, hacer, ocupado } = useFicha();
  const paraMandar = useTelefono();
  const comparte = usePuedeCompartir("image/png") && paraMandar;
  const [bajando, setBajando] = useState(false);
  const [bajada, setBajada] = useState<{ url: string; archivo: File } | null>(null);
  const orden = fotos.map((x) => x.url);
  const seMueve = lugar >= fijas;

  const traer = async () => {
    if (bajada?.url === version.url) return bajada.archivo;
    setBajando(true);
    const archivo = await bajarFoto(version.url, f.casa.codigo, `foto-${lugar + 1}${version.nombre === "Original" ? "" : `-${version.nombre.toLowerCase().replaceAll(" ", "-")}`}`);
    setBajando(false);
    if (archivo) setBajada({ url: version.url, archivo });
    else avisar({ texto: "No pude bajar la foto. Revisa tu conexión y vuelve a intentarlo.", tono: "mal" });
    return archivo;
  };
  const bajar = async () => {
    const archivo = await traer();
    if (archivo) guardarEnElAparato(archivo);
  };
  const mandarla = async () => {
    const archivo = await traer();
    // Si tardó en bajar, el teléfono ya no deja abrir su menú sin otro toque.
    if (archivo && (await compartir(navigator, archivo)) === "no_se_pudo") avisar({ texto: "La foto ya está lista: toca «Compartir» otra vez, o usa «Descargar».", tono: "mal" });
  };
  return (
    <div className="u-casa-visor-parte">
      <div className="u-casa-botones">
        {comparte && (
          <button type="button" className="u-boton" data-tamano="chico" data-tipo="primario" disabled={bajando} onClick={() => void mandarla()}>
            <IconoCompartir tamano={17} />
            Compartir
          </button>
        )}
        <button type="button" className="u-boton" data-tamano="chico" disabled={bajando} onClick={() => void bajar()}>
          <IconoDescargar tamano={17} />
          {bajando ? "Bajando…" : "Descargar"}
        </button>
        {version.ilustrativa ? (
          <button
            type="button"
            className="u-boton"
            data-tamano="chico"
            data-tipo="peligro"
            disabled={ocupado}
            onClick={() => hacer(quitarIlustrativa, { url: foto.url, variante: version.url }, { alDeshacer: reponerIlustrativa })}
          >
            Quitar esta imagen
          </button>
        ) : (
          seMueve && (
            <button type="button" className="u-boton" data-tamano="chico" data-tipo="peligro" disabled={ocupado} onClick={() => hacer(quitarFotosCasa, { urls: JSON.stringify([foto.url]) }, { alDeshacer: reponerFotosCasa, alListo: alQuitar })}>
              Quitar la foto
            </button>
          )
        )}
      </div>
      {seMueve && fotos.length - fijas > 1 && (
        <div className="u-casa-botones" role="group" aria-label="Lugar de la foto">
          {lugar > 0 && fijas === 0 && (
            <button type="button" className="u-boton" data-tamano="chico" onClick={() => ordenar(mover(orden, lugar, 0))}>
              <IconoEstrella tamano={16} />
              Ponerla de principal
            </button>
          )}
          <button type="button" className="u-boton" data-tamano="chico" disabled={lugar <= fijas} onClick={() => ordenar(mover(orden, lugar, lugar - 1))}>
            Moverla antes
          </button>
          <button type="button" className="u-boton" data-tamano="chico" disabled={lugar >= fotos.length - 1} onClick={() => ordenar(mover(orden, lugar, lugar + 1))}>
            Después
          </button>
        </div>
      )}
    </div>
  );
}

// Los mismos de lib/fotos/editor.ts, que no se trae aquí: arrastra al navegador lo que solo usa el servidor.
const ESTILOS = [
  { valor: "moderno", nombre: "Moderno" },
  { valor: "minimalista", nombre: "Minimalista" },
  { valor: "clasico", nombre: "Clásico" },
  { valor: "tropical", nombre: "Tropical" },
];

const QUE_HACE: Record<PedidoIA["tipo"], { boton: string; texto: string }> = {
  mejorar: { boton: "Mejorar luz y color", texto: "Mejora la luz y el color de la foto." },
  amueblar: { boton: "Amueblarla", texto: "Le pone muebles a un cuarto vacío." },
  quitar_objetos: { boton: "Quitarle cosas", texto: "Quita cosas sueltas. Los daños de la casa no se tapan." },
};

const leerPedido = (tipo: PedidoIA["tipo"], g: FormData): PedidoIA => {
  const dato = (k: string) => String(g.get(k) ?? "").trim();
  if (tipo === "quitar_objetos") return { tipo, que: dato("que") };
  return tipo === "amueblar" ? { tipo, estilo: dato("estilo"), cuarto: dato("cuarto") } : { tipo };
};

/** Mejorar, amueblar o quitar cosas: primero se escoge, después se pregunta «¿Hacerlo?» y solo entonces se pide. */
function ConIA({ foto, alSalir }: { foto: Foto; alSalir: (url: string) => void }) {
  const { f, ia } = useFicha();
  const [que, setQue] = useState<PedidoIA["tipo"] | null>(null);
  const llena = (foto.variantes?.length ?? 0) >= f.topeIlustrativas;
  const porQueNo = f.sinIA ?? (f.propias.includes(foto.url) ? null : "Esta foto no está guardada aquí: súbela para poder trabajarla.");
  const pedir = async (pedido: PedidoIA) => {
    setQue(null);
    const nueva = await ia.conIA(foto.url, pedido);
    if (nueva) alSalir(nueva);
  };
  const contenido = () => {
    if (porQueNo) return <p className="u-suave">{porQueNo}</p>;
    if (ia.enCurso.includes(foto.url))
      return (
        <p className="u-casa-texto" role="status">
          <b>Haciendo la imagen…</b> Tarda cerca de un minuto. Puedes cerrar la foto y seguir: te aviso cuando esté.
        </p>
      );
    if (!que)
      return (
        <>
          <p className="u-suave">Sale otra imagen y se guarda aparte: tu foto no cambia.</p>
          <div className="u-casa-botones">
            {(Object.keys(QUE_HACE) as PedidoIA["tipo"][])
              .filter((t) => t !== "mejorar" || !foto.mejorada_url)
              .map((t) => (
                <button key={t} type="button" className="u-boton" data-tamano="chico" onClick={() => setQue(t)}>
                  {QUE_HACE[t].boton}
                </button>
              ))}
          </div>
        </>
      );
    return (
      <form
        className="u-casa-visor-forma"
        onSubmit={(e) => {
          e.preventDefault();
          void pedir(leerPedido(que, new FormData(e.currentTarget)));
        }}
      >
        {que === "amueblar" && (
          <>
            <CampoFichas nombre="estilo" etiqueta="¿Con qué estilo?" opciones={ESTILOS} valor="moderno" />
            <CampoTexto nombre="cuarto" etiqueta="¿Qué cuarto es?" opcional marcador="Sala, cuarto principal…" maximo={60} />
          </>
        )}
        {que === "quitar_objetos" && <CampoTexto nombre="que" etiqueta="¿Qué le quito?" marcador="El carro rojo y los cables" maximo={120} obligatorio />}
        <p className="u-casa-texto">
          <b>¿Hacerlo?</b> {QUE_HACE[que].texto} Tarda cerca de un minuto y tu original no se toca.
          {que !== "mejorar" && " Al publicarla, di que es ilustrativa."}
          {que !== "mejorar" && llena && ` Se guardan ${f.topeIlustrativas} por foto: sale la más vieja.`}
        </p>
        <div className="u-casa-botones">
          <button type="submit" className="u-boton" data-tamano="chico" data-tipo="primario">
            Sí, hacerlo
          </button>
          <button type="button" className="u-boton" data-tamano="chico" onClick={() => setQue(null)}>
            No
          </button>
        </div>
      </form>
    );
  };
  return (
    <section className="u-casa-visor-parte" aria-labelledby="visor-ia">
      <h3 id="visor-ia" className="u-casa-visor-titulo">
        <IconoVarita tamano={18} />
        Con IA
      </h3>
      {contenido()}
    </section>
  );
}
