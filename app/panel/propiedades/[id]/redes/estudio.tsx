"use client";

import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { IconoAlerta } from "@/app/panel/iconos";
import { useEnNavegador } from "@/app/panel/redes/navegador";
import { Nota } from "@/app/panel/ui/piezas";
import { almacenLocal, leerAlmacen } from "@/lib/panel/almacen";
import { mejoresReales, type OpcionFoto } from "@/lib/redes/fotos";
import { claveEstratega, guardarEnNavegador } from "@/lib/redes/en-navegador";
import { imagenGuardada, textoGuardado } from "@/lib/redes/guardado-estratega";
import { useImagenes } from "./imagenes";
import { PanelImagen, SinFotos, type AjustesFoto } from "./panel-imagen";
import { PanelTexto } from "./panel-texto";
import { PanelVideo } from "./panel-video";
import { pestanaDe } from "./pestanas-estudio";
import type { DatosEstudio, Guardar, Pestana } from "./tipos";

// Estudio de una casa: Imagen, Video y Texto, cada uno con la vista previa a un lado y los ajustes al otro. Lo que se arma queda
// guardado en este navegador, por casa, y pasar de una parte a otra no pierde nada: la que ya se abrió se queda, escondida.

export function Estudio({ d }: { d: DatosEstudio }) {
  // Lo guardado y el tamaño de la pantalla solo se saben en el navegador.
  if (!useEnNavegador())
    return (
      <div className="u-estudio" role="status" aria-label="Cargando">
        <span className="u-hueso u-estudio-espera" />
        <span className="u-hueso u-estudio-espera" />
      </div>
    );
  return <Partes key={d.casa.id} d={d} />;
}

function Partes({ d }: { d: DatosEstudio }) {
  const q = useSearchParams();
  const actual = pestanaDe(q.get("ver"));
  const [vistas, setVistas] = useState<Pestana[]>([actual]);
  if (!vistas.includes(actual)) setVistas([...vistas, actual]);
  const imagenes = useImagenes();
  const [sinGuardar, setSinGuardar] = useState(false);
  const clave = (tipo: Pestana) => claveEstratega(d.corredorId, d.casa.id, tipo);
  const guardar: Guardar = (tipo, valor) => {
    if (valor) setSinGuardar(!guardarEnNavegador(almacenLocal(), clave(tipo), { fecha: new Date().toISOString(), ...valor }));
    else almacenLocal()?.removeItem(clave(tipo));
  };

  // Las versiones que la IA acaba de hacer, mientras la página se pone al día con ellas.
  const [nuevas, setNuevas] = useState<OpcionFoto[]>([]);
  const opciones = useMemo(() => [...d.opciones, ...nuevas.filter((n) => !d.opciones.some((o) => o.url === n.url))], [d.opciones, nuevas]);
  const existe = (url: string | null | undefined) => !!url && opciones.some((o) => o.url === url);

  // La foto que viene en la dirección (?img=) manda sobre la guardada; al elegir otra, sale de la dirección.
  const enDireccion = q.get("img");
  const deSiempre: AjustesFoto | null = opciones.length ? { foto: (mejoresReales(opciones)[0] ?? opciones[0]).url, titulo: "", conPrecio: true } : null;
  const [pedida, setPedida] = useState(enDireccion);
  const [propios, setPropios] = useState<AjustesFoto | null>(() => {
    const g = leerAlmacen(almacenLocal(), clave("imagen"), (v) => imagenGuardada(v, opciones));
    const previos = g && { foto: g.foto, titulo: g.titulo, conPrecio: g.conPrecio };
    return existe(enDireccion) && deSiempre ? { ...(previos ?? deSiempre), foto: enDireccion! } : previos;
  });
  if (enDireccion !== pedida) {
    setPedida(enDireccion);
    if (existe(enDireccion) && deSiempre) setPropios({ ...(propios ?? deSiempre), foto: enDireccion! });
  }
  const ajustes = propios && existe(propios.foto) ? propios : deSiempre;
  const cambiarImagen = (a: AjustesFoto) => {
    setPropios(a);
    const igual = a.foto === deSiempre?.foto && !a.titulo.trim() && a.conPrecio;
    guardar("imagen", igual ? null : a);
    const u = new URL(window.location.href);
    if (!u.searchParams.has("img")) return;
    u.searchParams.delete("img");
    window.history.replaceState(null, "", u);
  };

  // null: el texto es el de la ficha, y si la ficha cambia, cambia con ella.
  const [propio, setPropio] = useState<{ texto: string; base: string } | null>(() => leerAlmacen(almacenLocal(), clave("texto"), textoGuardado));
  const texto = propio?.texto ?? d.texto;
  const cambiarTexto = (nuevo: string, base = propio?.base ?? d.texto) => {
    const suyo = nuevo === d.texto ? null : { texto: nuevo, base };
    setPropio(suyo);
    guardar("texto", suyo);
  };

  return (
    <>
      {sinGuardar && (
        <Nota tono="ambar" Icono={IconoAlerta} rol="status">
          Este navegador no deja guardar: descarga o copia lo que armes antes de salir.
        </Nota>
      )}
      {vistas.map((p) => (
        <div key={p} className="u-estudio" data-parte={p} hidden={p !== actual}>
          {p === "imagen" ? (
            <PanelImagen
              d={d}
              opciones={opciones}
              sumarFoto={(o) => setNuevas((n) => [...n.filter((x) => x.url !== o.url), o])}
              ajustes={ajustes}
              cambiar={cambiarImagen}
              imagenes={imagenes}
              texto={texto}
              activa={actual === "imagen"}
            />
          ) : p === "texto" ? (
            <PanelTexto d={d} texto={texto} base={propio?.base ?? d.texto} cambiar={cambiarTexto} ajustes={ajustes} imagenes={imagenes} activa={actual === "texto"} />
          ) : opciones.length ? (
            <PanelVideo d={d} opciones={opciones} activa={actual === "video"} guardar={guardar} />
          ) : (
            <SinFotos d={d} />
          )}
        </div>
      ))}
    </>
  );
}
