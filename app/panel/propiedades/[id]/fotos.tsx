"use client";

import { useEffect, useRef, useState } from "react";
import type { Foto } from "@/lib/datos/tipos";
import { mover } from "@/lib/propiedades/orden-fotos";
import { MOTIVO_FOTOS_DEL_SITIO } from "@/lib/sitio/casa-del-sitio";
import { IconoCamara, IconoCheck } from "../../iconos";
import { Miniatura } from "../../miniatura";
import { IconoDescargar, IconoMover, IconoVarita } from "../../redes/iconos";
import { avisar } from "../../ui/aviso-flotante";
import { Chip, Nota, Tarjeta, Vacio } from "../../ui/piezas";
import { SubirFotos } from "../subir-fotos";
import { quitarFotosCasa, reponerFotosCasa } from "./acciones";
import { bajarFoto, guardarEnElAparato } from "./archivos";
import { useFicha } from "./contexto";
import { useArrastre } from "./usar-arrastre";

// El álbum de la casa: se ordena arrastrando (o con las flechas del teclado), se eligen varias para quitarlas, mejorarlas o bajarlas, y al
// tocar una se ve en grande. Siempre se ve la foto original; las de la IA se marcan y se ven adentro (visor.tsx).

/** Con las flechas se pueden dar varios pasos seguidos: se guarda al parar. */
const AL_PARAR = 900;

export function Fotos() {
  const { f, fotos, verFoto, ia, mandaElSitio } = useFicha();
  const [elegidas, setElegidas] = useState<readonly string[] | null>(null);
  const [portada] = fotos;
  const deAlla = mandaElSitio && fotos.some((x) => x.fuente);
  return (
    <Tarjeta
      titulo="Fotos de la casa"
      numero={fotos.length}
      apoyo={
        fotos.length > 1 && (
          <>
            La primera es la principal. <span className="u-solo-pc">Arrástralas para cambiar el orden.</span>
            <span className="u-solo-tel">Deja apretada una foto para moverla.</span>
          </>
        )
      }
      accion={
        portada &&
        !elegidas && (
          <div className="u-casa-fotos-acciones">
            <button type="button" className="u-boton" data-tamano="chico" aria-haspopup="dialog" data-patty="casa-foto-ia" title={f.sinIA ?? "Mejorarla, amueblarla o quitarle cosas"} onClick={() => verFoto(portada.url)}>
              <IconoVarita tamano={17} />
              Con IA
            </button>
            <button type="button" className="u-boton" data-tamano="chico" onClick={() => setElegidas([])}>
              <IconoCheck tamano={17} />
              Elegir varias
            </button>
          </div>
        )
      }
    >
      {deAlla && <Nota tono="azul">{MOTIVO_FOTOS_DEL_SITIO}</Nota>}
      {elegidas && fotos.length > 0 && <Elegidas elegidas={elegidas} alElegir={setElegidas} />}
      {ia.avance && !elegidas && <Mejorando />}
      {fotos.length > 0 ? (
        <Cuadricula elegidas={elegidas} alElegir={setElegidas} />
      ) : (
        <Vacio Icono={IconoCamara} titulo="Todavía no tiene fotos">
          {f.cerrada ? "Sirven para la ficha y para enseñar lo que has vendido." : "Con seis o más se entiende bien cómo es la casa. Súbelas desde tu teléfono o tu computadora."}
        </Vacio>
      )}
      <SubirFotos propiedadId={f.id} actuales={fotos.length} demo={f.demo} />
    </Tarjeta>
  );
}

function Cuadricula({ elegidas, alElegir }: { elegidas: readonly string[] | null; alElegir: (e: readonly string[]) => void }) {
  const { fotos, fijas, ordenar } = useFicha();
  const orden = fotos.map((x) => x.url);
  const { caja, copia, enElAire, empezar, alHacerClic } = useArrastre({ orden, fijas, alSoltar: ordenar });
  const teclas = useTeclas(orden, fijas, ordenar);
  const seVe = enElAire?.orden ?? teclas.orden;
  const lugar = (url: string) => (seVe ?? orden).indexOf(url);
  const alternar = (url: string) => elegidas && alElegir(elegidas.includes(url) ? elegidas.filter((u) => u !== url) : [...elegidas, url]);
  return (
    <>
      <ul ref={caja} className="u-casa-fotos" data-eligiendo={elegidas ? "si" : undefined} onClickCapture={alHacerClic} aria-label="Fotos, en el orden en que salen">
        {fotos.map((foto, i) => (
          <UnaFoto
            key={foto.url}
            foto={foto}
            lugar={lugar(foto.url)}
            movida={!!seVe}
            enElAire={enElAire?.url === foto.url}
            seMueve={i >= fijas && fotos.length - fijas > 1}
            elegida={elegidas ? elegidas.includes(foto.url) : null}
            alElegir={() => alternar(foto.url)}
            alAgarrar={empezar}
            alTeclear={(e) => teclas.alTeclear(e, foto.url)}
            alSalir={teclas.guardar}
          />
        ))}
      </ul>
      {enElAire && (
        <div ref={copia} className="u-casa-en-el-aire" style={{ width: enElAire.ancho, transform: `translate(${enElAire.x}px, ${enElAire.y}px) translate(-50%, -50%)` }} aria-hidden>
          <Miniatura src={enElAire.url} />
        </div>
      )}
      <p className="u-oculto" role="status">
        {teclas.dicho}
      </p>
    </>
  );
}

/** Mover una foto con el teclado desde su agarradera: flechas, Inicio y Fin. */
function useTeclas(guardado: string[], fijas: number, ordenar: (orden: string[]) => void) {
  const [orden, setOrden] = useState<string[] | null>(null);
  const [dicho, setDicho] = useState("");
  const pendiente = useRef<{ orden: string[]; reloj: ReturnType<typeof setTimeout> } | null>(null);
  const guardar = () => {
    if (!pendiente.current) return;
    clearTimeout(pendiente.current.reloj);
    const { orden: ultimo } = pendiente.current;
    pendiente.current = null;
    setOrden(null);
    ordenar(ultimo);
  };
  const alTeclear = (e: React.KeyboardEvent, url: string) => {
    // Alt y flecha es «Atrás» en el navegador.
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const ahora = orden ?? guardado;
    const de = ahora.indexOf(url);
    const a = { ArrowLeft: de - 1, ArrowUp: de - 1, ArrowRight: de + 1, ArrowDown: de + 1, Home: fijas, End: ahora.length - 1 }[e.key];
    if (a === undefined) return;
    e.preventDefault();
    const destino = Math.max(fijas, Math.min(ahora.length - 1, a));
    if (destino === de) return;
    const nuevo = mover(ahora, de, destino);
    if (pendiente.current) clearTimeout(pendiente.current.reloj);
    pendiente.current = { orden: nuevo, reloj: setTimeout(guardar, AL_PARAR) };
    setOrden(nuevo);
    setDicho(destino === 0 ? "Quedó de principal." : `Lugar ${destino + 1} de ${ahora.length}.`);
  };
  // Si se va a otra pantalla antes de que pare, el orden se guarda igual.
  const alIrse = useRef(guardar);
  useEffect(() => {
    alIrse.current = guardar;
  });
  useEffect(() => () => alIrse.current(), []);
  return { orden, dicho, alTeclear, guardar };
}

function UnaFoto({
  foto,
  lugar,
  movida,
  enElAire,
  seMueve,
  elegida,
  alElegir,
  alAgarrar,
  alTeclear,
  alSalir,
}: {
  foto: Foto;
  lugar: number;
  /** Se está cambiando el orden: cada una se ve en su lugar nuevo, sin moverla de verdad hasta soltar. */
  movida: boolean;
  enElAire: boolean;
  seMueve: boolean;
  /** null: no se están eligiendo. */
  elegida: boolean | null;
  alElegir: () => void;
  alAgarrar: (e: React.PointerEvent<HTMLElement>, url: string, desdeLaAgarradera?: boolean) => void;
  alTeclear: (e: React.KeyboardEvent) => void;
  alSalir: () => void;
}) {
  const { verFoto, ia } = useFicha();
  const agarradera = useRef<HTMLButtonElement>(null);
  const conTeclas = useRef(false);
  // Al guardarse el orden la casilla cambia de sitio en la página y el navegador suelta el foco: se le devuelve para seguir moviéndola.
  useEffect(() => {
    if (movida || !conTeclas.current) return;
    conTeclas.current = false;
    agarradera.current?.focus({ preventScroll: true });
  }, [movida]);
  const eligiendo = elegida !== null;
  const ilustrativas = foto.variantes?.length ?? 0;
  return (
    <li className="u-casa-foto" data-foto={foto.url} data-en-el-aire={enElAire ? "si" : undefined} data-elegida={elegida ? "si" : undefined} style={movida ? { order: lugar } : undefined}>
      <button
        type="button"
        className="u-casa-foto-boton"
        aria-label={eligiendo ? `Foto ${lugar + 1}` : `Ver en grande la foto ${lugar + 1}`}
        aria-pressed={eligiendo ? elegida : undefined}
        onPointerDown={(e) => !eligiendo && seMueve && alAgarrar(e, foto.url)}
        onContextMenu={(e) => {
          // El menú del teléfono («Guardar imagen») sale justo cuando se la deja apretada para moverla.
          if (seMueve && !eligiendo && window.matchMedia("(pointer: coarse)").matches) e.preventDefault();
        }}
        onClick={() => (eligiendo ? alElegir() : verFoto(foto.url))}
      >
        <Miniatura src={foto.url} loading="lazy" draggable={false} />
      </button>
      <span className="u-casa-foto-lugar u-num">{lugar === 0 ? "Principal" : lugar + 1}</span>
      <span className="u-casa-foto-marcas">
        {ia.enCurso.includes(foto.url) && <Chip tono="ambar">Haciendo otra…</Chip>}
        {foto.mejorada_url && <Chip tono="verde">Mejorada</Chip>}
        {ilustrativas > 0 && <Chip tono="morado">{ilustrativas === 1 ? "1 ilustrativa" : `${ilustrativas} ilustrativas`}</Chip>}
      </span>
      {eligiendo ? (
        <span className="u-casa-foto-elegida" aria-hidden>
          {elegida && <IconoCheck tamano={18} />}
        </span>
      ) : (
        seMueve && (
          <button
            ref={agarradera}
            type="button"
            className="u-casa-foto-agarradera"
            aria-label={`Mover la foto ${lugar + 1} con las flechas`}
            title="Arrástrala, o muévela con las flechas del teclado"
            onPointerDown={(e) => alAgarrar(e, foto.url, true)}
            onKeyDown={(e) => {
              conTeclas.current = true;
              alTeclear(e);
            }}
            onBlur={(e) => {
              // Sin destino, el foco lo soltó el navegador al acomodarla y no la persona.
              if (!e.relatedTarget) return;
              conTeclas.current = false;
              alSalir();
            }}
          >
            <IconoMover tamano={18} />
          </button>
        )
      )}
    </li>
  );
}

function Elegidas({ elegidas, alElegir }: { elegidas: readonly string[]; alElegir: (e: readonly string[] | null) => void }) {
  const { f, fotos, hacer, ocupado, ia, mandaElSitio } = useFicha();
  const [seguro, setSeguro] = useState(false);
  const [bajando, setBajando] = useState<number | null>(null);
  // Una que se quitó desde otra parte ya no cuenta.
  const suyas = fotos.filter((x) => elegidas.includes(x.url));
  const cuantas = suyas.length;
  const deAlla = mandaElSitio && suyas.some((x) => x.fuente);
  const porMejorar = suyas.filter((x) => !x.mejorada_url && f.propias.includes(x.url));
  const salir = () => alElegir(null);

  const quitar = () => hacer(quitarFotosCasa, { urls: JSON.stringify(suyas.map((x) => x.url)) }, { alDeshacer: reponerFotosCasa, alListo: salir });
  const bajar = async () => {
    let salieron = 0;
    for (const [i, foto] of suyas.entries()) {
      setBajando(i + 1);
      const archivo = await bajarFoto(foto.url, f.casa.codigo, `foto-${fotos.indexOf(foto) + 1}`);
      if (!archivo) continue;
      guardarEnElAparato(archivo);
      salieron++;
      // Seguidas, el navegador se queda solo con la última.
      await new Promise((listo) => setTimeout(listo, 350));
    }
    setBajando(null);
    if (salieron === cuantas) {
      avisar({ texto: salieron === 1 ? "Descargué la foto." : `Descargué ${salieron} fotos.` });
      salir();
    } else avisar({ texto: salieron ? `Descargué ${salieron} de ${cuantas}. Las otras no se pudieron bajar.` : "No pude bajar las fotos. Revisa tu conexión y vuelve a intentarlo.", tono: "mal" });
  };

  if (ia.avance) return <Mejorando />;
  if (seguro)
    return (
      <div className="u-casa-elegidas" data-pregunta="" role="group" aria-label="Mejorar con IA">
        <p className="u-casa-elegidas-texto">
          <b>¿Hacerlo?</b> {porMejorar.length === 1 ? "Mejora la luz y el color de 1 foto y tarda cerca de un minuto." : `Mejora la luz y el color de ${porMejorar.length} fotos y tarda cerca de un minuto por cada una.`} Tus originales no se tocan: revisa las mejoradas antes de usarlas.
        </p>
        <button type="button" className="u-boton" data-tamano="chico" onClick={() => setSeguro(false)}>
          No
        </button>
        <button
          type="button"
          className="u-boton"
          data-tamano="chico"
          data-tipo="primario"
          onClick={() => {
            setSeguro(false);
            void ia.mejorarVarias(porMejorar.map((x) => x.url));
          }}
        >
          {porMejorar.length === 1 ? "Sí, mejorarla" : "Sí, mejorarlas"}
        </button>
      </div>
    );
  return (
    <div className="u-casa-elegidas" role="group" aria-label="Con las fotos elegidas">
      <p className="u-casa-elegidas-texto" role="status">
        <b>{cuantas === 0 ? "Toca las fotos que quieras" : cuantas === 1 ? "1 foto elegida" : `${cuantas} fotos elegidas`}</b>
      </p>
      <button type="button" className="u-enlace" onClick={() => alElegir(cuantas === fotos.length ? [] : fotos.map((x) => x.url))}>
        {cuantas === fotos.length ? "Ninguna" : "Todas"}
      </button>
      <button type="button" className="u-boton" data-tamano="chico" disabled={!cuantas || bajando !== null} onClick={() => void bajar()}>
        <IconoDescargar tamano={17} />
        {bajando === null ? "Descargar" : `Bajando ${bajando} de ${cuantas}…`}
      </button>
      <button type="button" className="u-boton" data-tamano="chico" disabled={!porMejorar.length || !!f.sinIA} title={f.sinIA ?? (cuantas && !porMejorar.length ? "Ya están mejoradas" : undefined)} onClick={() => setSeguro(true)}>
        <IconoVarita tamano={17} />
        Mejorar
      </button>
      <button type="button" className="u-boton" data-tamano="chico" data-tipo="peligro" disabled={!cuantas || ocupado || deAlla} title={deAlla ? "Las que vienen de tu sitio se quitan allá" : undefined} onClick={quitar}>
        Quitar
      </button>
      <button type="button" className="u-boton" data-tamano="chico" data-tipo="liso" onClick={salir}>
        Listo
      </button>
      {f.sinIA && <p className="u-suave u-casa-elegidas-nota">{f.sinIA}</p>}
    </div>
  );
}

function Mejorando() {
  const { avance, detener } = useFicha().ia;
  const [paro, setParo] = useState(false);
  if (!avance) return null;
  return (
    <div className="u-casa-elegidas" role="group" aria-label="Mejorando fotos">
      <p className="u-casa-elegidas-texto" role="status">
        <b>
          Mejorando {Math.min(avance.van + 1, avance.total)} de {avance.total}…
        </b>{" "}
        Puedes seguir en otra parte de la ficha; no cierres el panel.
      </p>
      <button
        type="button"
        className="u-boton"
        data-tamano="chico"
        disabled={paro}
        onClick={() => {
          setParo(true);
          detener();
        }}
      >
        {paro ? "Terminando esta…" : "Detener"}
      </button>
    </div>
  );
}
