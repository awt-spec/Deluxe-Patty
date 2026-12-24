"use client";

import { createContext, Suspense, use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { EstadoPosible } from "@/lib/crm/casa-ficha";
import type { Foto } from "@/lib/datos/tipos";
import type { Resultado } from "@/lib/panel/resultado";
import type { AvisoDelSitio } from "@/lib/sitio/estado-portal";
import { useVentanas } from "../../anuncios/ventanas";
import { avisar } from "../../ui/aviso-flotante";
import { useAccion } from "../../ui/usar-accion";
import { DialogoPausar, DialogoReactivar, HojaReservar, HojaVender } from "../ciclo";
import { deshacerCiclo, quitarReserva, reactivarCasa } from "../ciclo-acciones";
import type { Ficha } from "./armar";
import { EnlaceCorredor } from "./enlace-corredor";
import { FichaEnPdf } from "./ficha-pdf";
import { InformeParaElDueno } from "./informe";
import { Mandarsela, type Forma } from "./mandar";
import type { Pedido, Ventana, Vista } from "./opciones";
import type { ParaMandarCasa } from "./para-mandar/route";
import { useFotosConIA, useOrden } from "./usar-fotos";
import { usePestanas } from "./usar-pestanas";
import { Visor } from "./visor";

// Lo que se puede hacer con la casa desde cualquier parte de su ficha: cambiarle el estado, mandársela a un cliente, abrir una ventana, ver
// una foto en grande o ir a otra parte. Las ventanas se dibujan una sola vez, aquí.

type Accion = (f: FormData) => Promise<Resultado>;

interface FichaViva {
  f: Ficha;
  ver: Vista;
  cambiar: (v: Vista) => void;
  /** Va a una parte de la ficha (`interesados`, `dueno`, `datos-precio`…), esté en la pestaña que esté. */
  irA: (ancla: string) => void;
  abrir: (v: Ventana) => void;
  /** Preparar el anuncio de esta casa, sin salir de aquí. */
  preparar: () => void;
  tocarEstado: (e: Pick<EstadoPosible, "hace">) => void;
  /** Una acción suelta, con su aviso y su Deshacer. */
  hacer: (accion: Accion, datos?: Record<string, string>, opciones?: { alDeshacer?: Accion; alListo?: () => void }) => void;
  ocupado: boolean;
  /** Abre «Mandársela a un cliente», con ese ya elegido. */
  mandar: (cliente?: string | null, forma?: Forma) => void;
  /** Mientras llega a quién se le puede mandar: el cliente que se tocó. */
  mandando: { cliente: string | null } | null;
  /** En el orden que se ve, aunque todavía se esté guardando. */
  fotos: Foto[];
  /** Las primeras tantas vienen del sitio, que las vuelve a poner en su orden: aquí no se mueven ni se quitan. */
  fijas: number;
  /** Guarda otro orden: todas las direcciones, la principal primero. */
  ordenar: (urls: string[]) => void;
  /** Abre el visor en esa foto. */
  verFoto: (url: string) => void;
  /** Las imágenes con IA: lo que está en curso y cómo pedir otra. */
  ia: ReturnType<typeof useFotosConIA>;
  /** El precio se está cambiando en la cabecera. */
  precio: boolean;
  cambiarPrecio: (abierto: boolean) => void;
  /** Los datos y el orden de las fotos los pone el sitio web: aquí no se cambian. */
  mandaElSitio: boolean;
  sitio: AvisoDelSitio | null;
  /** Tu sitio web la enseña: hay enlace para abrirla allá y para otro corredor. */
  enElSitio: boolean;
}

const Contexto = createContext<FichaViva | null>(null);

export function useFicha(): FichaViva {
  const ficha = use(Contexto);
  if (!ficha) throw new Error("useFicha va dentro de <FichaDeCasa>");
  return ficha;
}

/** El sitio puede tardar en contestar: la ficha ya se ve mientras tanto. */
function AlContestar({ sitio, anotar }: { sitio: Promise<AvisoDelSitio | null>; anotar: (s: AvisoDelSitio | null) => void }) {
  const s = use(sitio);
  useEffect(() => anotar(s), [s, anotar]);
  return null;
}

export function FichaDeCasa({ f, sitio: preguntado, children }: { f: Ficha; /** null: la casa no viene del sitio. */ sitio: Promise<AvisoDelSitio | null> | null; children: React.ReactNode }) {
  const { id, casa } = f;
  const [ventana, abrir] = useState<Ventana | null>(null);
  const [precio, cambiarPrecio] = useState(false);
  const [foto, verFoto] = useState<string | null>(null);
  const { fotos, ordenar } = useOrden(id, f.fotos);
  const { enCurso, avance, conIA, mejorarVarias, detener } = useFotosConIA(id);
  const [sitio, setSitio] = useState<AvisoDelSitio | null | undefined>(undefined);
  const cerrar = useCallback(() => abrir(null), []);

  const { hacer: correr, ocupado } = useAccion();
  const hacer = useCallback<FichaViva["hacer"]>((accion, datos, opciones) => correr(accion, { id, ...datos }, opciones), [correr, id]);

  const enAnuncios = useVentanas();
  const preparar = useCallback(() => enAnuncios({ ventana: "preparar", casa: id }), [enAnuncios, id]);

  const [envio, setEnvio] = useState<{ datos: ParaMandarCasa; cliente: string | null; forma: Forma; abierto: boolean } | null>(null);
  const [mandando, setMandando] = useState<FichaViva["mandando"]>(null);
  const pidiendo = useRef(false);
  const mandar = useCallback(
    async (cliente: string | null = null, forma: Forma = "fotos") => {
      if (pidiendo.current) return;
      pidiendo.current = true;
      setMandando({ cliente });
      try {
        const r = await fetch(`/panel/propiedades/${encodeURIComponent(id)}/para-mandar`, { cache: "no-store" });
        // Con la sesión vencida el servidor manda a la entrada: eso llega bien, pero no es lo que se pidió.
        if (!r.ok || r.redirected) throw new Error(String(r.status));
        setEnvio({ datos: (await r.json()) as ParaMandarCasa, cliente, forma, abierto: true });
      } catch {
        avisar({ texto: "No pude traer a tus clientes. Revisa tu conexión y vuelve a intentarlo.", tono: "mal" });
      } finally {
        pidiendo.current = false;
        setMandando(null);
      }
    },
    [id],
  );

  const mandaElSitio = casa.delSitio && (sitio === undefined || !!sitio?.mandaElSitio);
  const fijas = mandaElSitio ? fotos.filter((x) => x.fuente).length : 0;
  const enElSitio = casa.delSitio && casa.estado === "activa" && sitio?.enElSitio !== "no_esta";
  const [primeroQueSirve] = f.sirve.filter((c) => !c.propuesta);
  const pedir = useCallback(
    (p: Pedido, cliente: string | null = null) => {
      if (p === "proponer") void mandar(cliente ?? primeroQueSirve?.id);
      else if (p === "anunciar") preparar();
      else if (p === "precio") cambiarPrecio(true);
      else abrir(p);
    },
    [mandar, preparar, primeroQueSirve?.id],
  );
  const { ver, cambiar, irA, alTocar } = usePestanas(pedir);

  const ficha = useMemo<FichaViva>(
    () => ({
      f,
      ver,
      cambiar,
      irA,
      abrir,
      preparar,
      tocarEstado: ({ hace }) => {
        if (hace === "nada") return;
        if (hace === "volver") hacer(reactivarCasa, {}, { alDeshacer: deshacerCiclo });
        else if (hace === "quitar_reserva") hacer(quitarReserva, {}, { alDeshacer: deshacerCiclo });
        else abrir(hace);
      },
      hacer,
      ocupado,
      mandar: (c, forma) => void mandar(c, forma),
      mandando,
      fotos,
      fijas,
      ordenar: (urls) => void ordenar(urls),
      verFoto,
      ia: { enCurso, avance, conIA, mejorarVarias, detener },
      precio,
      cambiarPrecio,
      mandaElSitio,
      sitio: sitio ?? null,
      enElSitio,
    }),
    [f, ver, cambiar, irA, preparar, hacer, ocupado, mandar, mandando, fotos, fijas, ordenar, enCurso, avance, conIA, mejorarVarias, detener, precio, mandaElSitio, sitio, enElSitio],
  );

  return (
    <Contexto value={ficha}>
      {/* Con su caja (nada de `display: contents`): de ella saca Next si la ficha tiene que abrirse desde arriba. */}
      <div onClickCapture={alTocar}>{children}</div>
      {preguntado && (
        <Suspense fallback={null}>
          <AlContestar sitio={preguntado} anotar={setSitio} />
        </Suspense>
      )}

      <HojaVender casa={casa} abierta={ventana === "vender"} alCerrar={cerrar} zona={f.zona} />
      <HojaReservar casa={casa} abierta={ventana === "reservar"} alCerrar={cerrar} zona={f.zona} />
      <DialogoPausar casa={casa} abierta={ventana === "pausar"} alCerrar={cerrar} />
      <DialogoReactivar casa={casa} abierta={ventana === "reactivar"} alCerrar={cerrar} />
      <InformeParaElDueno abierto={ventana === "informe"} alCerrar={cerrar} casa={id} />
      <FichaEnPdf abierta={ventana === "pdf"} alCerrar={cerrar} />
      <EnlaceCorredor abierto={ventana === "corredor"} alCerrar={cerrar} />
      {envio && <Mandarsela {...envio.datos} cliente={envio.cliente} forma={envio.forma} abierto={envio.abierto} alCerrar={() => setEnvio((e) => e && { ...e, abierto: false })} />}
      <Visor foto={foto} alCerrar={() => verFoto(null)} alPasar={verFoto} />
    </Contexto>
  );
}
