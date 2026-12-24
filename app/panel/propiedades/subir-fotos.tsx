"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { MAX_FOTOS_PROPIEDAD } from "@/lib/panel/formularios";
import { avisoIlegibles, avisoNoCaben, avisoSinSubir, esFoto, subirFotos, type EstadoFoto } from "@/lib/propiedades/subir-fotos";
import { IconoAlerta, IconoCamara, IconoCheck } from "../iconos";
import { Miniatura } from "../miniatura";
import { IconoImagen } from "../redes/iconos";
import { Nota } from "../ui/piezas";
import { pedirSubidas, registrarFotos } from "./acciones";
import "./nueva/nueva.css";

// Las fotos van directo del teléfono al almacén con un permiso por archivo. Antes se achican a 2400 px de lado (sobra para Encuentra24 y
// para la ficha), y al volver a dibujarlas se les quitan los datos ocultos, como la ubicación. Nunca se sube el original sin pasar por ahí.
const LADO_MAXIMO = 2400;

async function achicar(archivo: File): Promise<Blob | null> {
  let imagen: ImageBitmap;
  try {
    imagen = await createImageBitmap(archivo);
  } catch {
    // El navegador no abre ese formato: se le dice cuál fue y que la mande como JPG.
    return null;
  }
  const escala = Math.min(1, LADO_MAXIMO / Math.max(imagen.width, imagen.height));
  const lienzo = document.createElement("canvas");
  lienzo.width = Math.round(imagen.width * escala);
  lienzo.height = Math.round(imagen.height * escala);
  lienzo.getContext("2d")?.drawImage(imagen, 0, 0, lienzo.width, lienzo.height);
  imagen.close();
  return new Promise((listo) => lienzo.toBlob(listo, "image/jpeg", 0.88));
}

const elAlmacen = async () => {
  const { createClient } = await import("@supabase/supabase-js");
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } }).storage.from("fotos");
};

interface Nueva {
  id: number;
  archivo: File;
  /** La foto tal como está en el aparato, para verla mientras sube. Vacía si el navegador no la abre. */
  vista: string;
  estado: EstadoFoto;
}
const COMO_VA: Record<EstadoFoto, string> = { espera: "En espera", subiendo: "Subiendo…", lista: "Lista", ilegible: "No se leyó", fallo: "No subió" };

/**
 * Agregar fotos a una casa: se eligen o se arrastran, cada una dice cómo va y la que falla se reintenta, sin salir de la pantalla.
 * `actuales`: cuántas tiene ya. `fotos`: las que tiene, para verlas juntas (si la pantalla no las muestra por su lado).
 */
export function SubirFotos({ propiedadId, actuales = 0, fotos = [], demo = false }: { propiedadId: string; actuales?: number; fotos?: string[]; /** En la demostración se ven, pero no se guardan. */ demo?: boolean }) {
  const router = useRouter();
  const entrada = useRef<HTMLInputElement>(null);
  const [nuevas, setNuevas] = useState<Nueva[]>([]);
  const [subiendo, setSubiendo] = useState(false);
  const [refrescando, refrescar] = useTransition();
  const [motivo, setMotivo] = useState<string | null>(null);
  const [porFuera, setPorFuera] = useState(0);
  const [encima, setEncima] = useState(false);
  const numero = useRef(0);
  const todas = useRef(nuevas);
  useEffect(() => {
    todas.current = nuevas;
  }, [nuevas]);
  useEffect(() => () => todas.current.forEach((n) => URL.revokeObjectURL(n.vista)), []);

  // Mientras suben, cerrar la pestaña pregunta antes: lo que falta se perdería.
  useEffect(() => {
    if (!subiendo) return;
    const preguntar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", preguntar);
    return () => window.removeEventListener("beforeunload", preguntar);
  }, [subiendo]);

  const quitar = (cuales: (n: Nueva) => boolean) => {
    nuevas.filter(cuales).forEach((n) => URL.revokeObjectURL(n.vista));
    setNuevas((t) => t.filter((n) => !cuales(n)));
  };

  const subir = async (cuales: Nueva[]) => {
    if (cuales.length === 0) return;
    setSubiendo(true);
    setMotivo(null);
    const archivos = new Map(cuales.map((n) => [n.id, n.archivo]));
    const alCambiar = (id: number, estado: EstadoFoto) => setNuevas((t) => t.map((n) => (n.id === id ? { ...n, estado } : n)));
    // El cliente del almacén se descarga al subir la primera: la pantalla no lo carga antes.
    let almacen: ReturnType<typeof elAlmacen> | undefined;
    const r = await subirFotos(
      cuales.map((n) => n.id),
      {
        pedir: async (cuantas) => (demo ? Array.from({ length: cuantas }, () => ({ camino: "demo", token: "" })) : pedirSubidas(propiedadId, Array.from({ length: cuantas }, () => "foto.jpg"))),
        preparar: (id) => achicar(archivos.get(id)!),
        subir: async (camino, token, foto) => {
          if (demo) return true;
          almacen ??= elAlmacen();
          return !(await (await almacen).uploadToSignedUrl(camino, token, foto, { contentType: "image/jpeg" })).error;
        },
        registrar: async (caminos) => (demo ? {} : registrarFotos(propiedadId, caminos)),
        alCambiar,
      },
    );
    setMotivo(r.motivo);
    setPorFuera((p) => p + r.descartadas);
    setSubiendo(false);
    if (demo) return;
    // La página trae las guardadas: hasta que lleguen se siguen viendo las de aquí.
    refrescar(() => router.refresh());
  };
  // Las guardadas ya llegaron con la página: las de aquí sobran.
  const enLaPagina = !demo && !subiendo && !refrescando;
  const aLaVista = enLaPagina ? nuevas.filter((n) => n.estado !== "lista") : nuevas;

  const agregar = (elegidos: File[]) => {
    const cupo = Math.max(0, MAX_FOTOS_PROPIEDAD - actuales - aLaVista.filter((n) => n.estado !== "ilegible").length);
    const archivos = elegidos.filter(esFoto);
    const caben = archivos.slice(0, cupo).map((archivo): Nueva => ({ id: numero.current++, archivo, vista: URL.createObjectURL(archivo), estado: "espera" }));
    setPorFuera(archivos.length - caben.length);
    // Las que no se pudieron leer ya se dijeron, y las guardadas ya están en la página.
    quitar((n) => n.estado === "ilegible" || (enLaPagina && n.estado === "lista"));
    setNuevas((t) => [...t, ...caben]);
    void subir(caben);
  };

  const ilegibles = nuevas.filter((n) => n.estado === "ilegible");
  const fallidas = nuevas.filter((n) => n.estado === "fallo");
  const enCurso = nuevas.filter((n) => n.estado !== "ilegible" && n.estado !== "fallo");
  const hechas = enCurso.filter((n) => n.estado === "lista").length;
  const cuantas = Math.min(MAX_FOTOS_PROPIEDAD, actuales + (enLaPagina ? 0 : hechas));
  const lleno = actuales >= MAX_FOTOS_PROPIEDAD;
  return (
    <div
      className="u-casanueva-fotos"
      data-encima={encima ? "si" : undefined}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setEncima(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setEncima(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setEncima(false);
        if (!subiendo && !lleno) agregar([...e.dataTransfer.files]);
      }}
    >
      {fotos.length + aLaVista.length > 0 && (
        <ul className="u-casanueva-album" aria-label="Fotos de la casa">
          {fotos.map((url, i) => (
            <li key={url} className="u-casanueva-foto">
              <Miniatura src={url} ancho={360} alt={`Foto ${i + 1}`} loading="lazy" />
              {i === 0 && <span className="u-casanueva-foto-marca">Portada</span>}
            </li>
          ))}
          {aLaVista.map((n) => (
            <li key={n.id} className="u-casanueva-foto" data-estado={n.estado}>
              {n.estado === "ilegible" || !n.vista ? (
                <span className="u-casanueva-foto-hueca">
                  <IconoImagen tamano={22} />
                  <span className="u-oculto">{n.archivo.name}</span>
                </span>
              ) : (
                // eslint-disable-next-line @next/next/no-img-element -- es la foto del aparato, antes de subirla
                <img
                  src={n.vista}
                  alt={n.archivo.name}
                  onError={() => {
                    URL.revokeObjectURL(n.vista);
                    setNuevas((t) => t.map((x) => (x.id === n.id ? { ...x, vista: "" } : x)));
                  }}
                />
              )}
              <span className="u-casanueva-foto-estado">
                {n.estado === "lista" ? <IconoCheck tamano={14} /> : null}
                {COMO_VA[n.estado]}
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="u-casanueva-soltar" data-chico={fotos.length + aLaVista.length > 0 ? "si" : undefined}>
        <button type="button" className="u-boton" data-tipo="primario" disabled={subiendo || lleno} onClick={() => entrada.current?.click()} data-patty="casa-fotos-elegir">
          <IconoCamara tamano={18} />
          {actuales + aLaVista.length > 0 ? "Agregar fotos" : "Elegir fotos"}
        </button>
        <input
          ref={entrada}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            const archivos = [...(e.target.files ?? [])];
            e.target.value = "";
            agregar(archivos);
          }}
        />
        <p className="u-suave u-chico" role="status">
          {subiendo ? (
            `Subiendo ${Math.min(hechas + 1, enCurso.length)} de ${enCurso.length}…`
          ) : (
            <>
              <span className="u-solo-pc">o arrástralas aquí · </span>
              {cuantas > 0 ? `Lleva ${cuantas} de ${MAX_FOTOS_PROPIEDAD}` : `Hasta ${MAX_FOTOS_PROPIEDAD} por casa`}
            </>
          )}
        </p>
      </div>
      {!subiendo && (motivo || fallidas.length > 0) && (
        <Nota tono="rojo" Icono={IconoAlerta} rol="alert">
          <div className="u-casanueva-nota">
            <p className="u-casanueva-dice">{motivo ?? avisoSinSubir(fallidas.length)}</p>
            {fallidas.length > 0 && (
              <p className="u-casanueva-nota-botones">
                <button type="button" className="u-boton" data-tamano="chico" onClick={() => void subir(fallidas)}>
                  Volver a intentar
                </button>
                <button type="button" className="u-boton" data-tipo="liso" data-tamano="chico" onClick={() => quitar((n) => n.estado === "fallo")}>
                  Dejarlas así
                </button>
              </p>
            )}
          </div>
        </Nota>
      )}
      {!subiendo && (ilegibles.length > 0 || porFuera > 0) && (
        <Nota tono="ambar" Icono={IconoAlerta} rol="status">
          {[avisoIlegibles(ilegibles.map((n) => n.archivo.name)), avisoNoCaben(porFuera, MAX_FOTOS_PROPIEDAD)].filter(Boolean).map((t) => (
            <p key={t} className="u-casanueva-dice">
              {t}
            </p>
          ))}
        </Nota>
      )}
      {demo && hechas > 0 && !subiendo && <p className="u-suave u-chico">En la demostración las fotos no se guardan.</p>}
    </div>
  );
}
