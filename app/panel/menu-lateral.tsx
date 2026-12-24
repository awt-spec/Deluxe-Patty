"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, use, useEffect, useRef, useState } from "react";
import { AYUDA_ATAJOS, CLAVE_ATAJOS, atajoDe, esCampo } from "@/lib/panel/atajos";
import { salir } from "./acciones";
import { IconoAsistente, IconoContraer, IconoMas, IconoSalir, IconoSelector } from "./iconos";
import { abrirPatty } from "./abrir-patty";
import { EnergiaMenu } from "./energia";
import { MascotaInterruptor } from "./mascota-interruptor";
import { Contador } from "./ui/contadores";
import { GRUPOS_SECCIONES } from "./ui/secciones";
import { seccionDe } from "@/lib/panel/secciones";
import type { EstadoEnergia } from "@/lib/ia/energia";

const CLAVE_PLEGADO = "menu-plegado";

const iniciales = (t: string, n = 2) =>
  t
    .replace(/\(.*?\)/g, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, n)
    .map((p) => p[0]!.toUpperCase())
    .join("");

const Energia = ({ promesa, asistente }: { promesa: Promise<EstadoEnergia | null>; asistente: string }) => <EnergiaMenu estado={use(promesa)} asistente={asistente} />;
const SoloSi = ({ promesa, children }: { promesa: Promise<boolean>; children: React.ReactNode }) => (use(promesa) ? children : null);

/**
 * Menú de la izquierda (solo computadora): claro como WhatsApp, igual para todos los corredores (de su marca solo va el logo;
 * la paleta está en `lib/panel/colores-menu.ts` y en globals.css), alto completo y fijo: la asistente arriba, las secciones
 * por trabajo (`ui/secciones.tsx`) con sus números y la cuenta abajo. Se contrae a un riel de íconos (se recuerda en este
 * navegador) y tiene atajos de teclado ("g" y una letra, y "/"; Ctrl/⌘+K es del buscador general).
 */
export function MenuLateral({
  marca,
  logo,
  fondoLogo,
  demo,
  correo,
  nombre,
  asistente,
  superadmin,
  energia,
}: {
  marca: string;
  /** Dirección del logo del corredor (o null: van las iniciales). */
  logo: string | null;
  fondoLogo: string | null;
  demo: boolean;
  correo: string;
  /** Nombre de la persona (corredor) para la tarjeta de la cuenta. */
  nombre: string;
  asistente: string;
  /** Esto y la energía llegan después: el marco no los espera, y así la pantalla empieza antes a leer lo suyo. */
  superadmin: Promise<boolean>;
  /** Energía de la asistente en el mes (lib/ia/energia.ts), o null si no se pudo leer: sin barra. */
  energia: Promise<EstadoEnergia | null>;
}) {
  const ruta = usePathname();
  const router = useRouter();
  const [plegado, setPlegado] = useState(false);
  const [tip, setTip] = useState<{ texto: string; top: number } | null>(null);
  const [atajos, setAtajos] = useState(true);
  const cuenta = useRef<HTMLDetailsElement>(null);

  // El estado contraído se recuerda en este navegador; la clase va en .marco para que la página corra al lado.
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage solo existe en el navegador: se lee al montar para no romper la hidratación.
      setPlegado(localStorage.getItem(CLAVE_PLEGADO) === "1");
      setAtajos(localStorage.getItem(CLAVE_ATAJOS) !== "no");
    } catch {
      // Sin almacén: el menú abre desplegado (solo no se recuerda la preferencia).
    }
  }, []);
  useEffect(() => {
    document.querySelector(".marco")?.classList.toggle("plegado", plegado);
  }, [plegado]);
  const alternar = () => {
    const nuevo = !plegado;
    setPlegado(nuevo);
    setTip(null);
    try {
      localStorage.setItem(CLAVE_PLEGADO, nuevo ? "1" : "0");
    } catch {
      // Sin almacén: se pliega ahora, pero no se recuerda para la próxima vez.
    }
  };

  const alternarAtajos = () => {
    const nuevo = !atajos;
    setAtajos(nuevo);
    try {
      localStorage.setItem(CLAVE_ATAJOS, nuevo ? "si" : "no");
    } catch {
      // Sin almacén: vale para esta visita.
    }
  };

  // Al cambiar de pantalla se cierra el menú de la cuenta.
  useEffect(() => {
    if (cuenta.current) cuenta.current.open = false;
  }, [ruta]);

  // Menú de la cuenta: se cierra con Escape o tocando fuera.
  useEffect(() => {
    const fuera = (e: MouseEvent) => {
      const d = cuenta.current;
      if (d?.open && !d.contains(e.target as Node)) d.open = false;
    };
    const escape = (e: KeyboardEvent) => {
      const d = cuenta.current;
      if (e.key === "Escape" && d?.open) {
        d.open = false;
        d.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("mousedown", fuera);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", fuera);
      document.removeEventListener("keydown", escape);
    };
  }, []);

  // Atajos de teclado, solo en computadora y nunca mientras se escribe en un campo.
  useEffect(() => {
    if (!atajos) return;
    let gEn: number | null = null;
    let enCampoEn = -Infinity;
    const tecla = (e: KeyboardEvent) => {
      if (!window.matchMedia("(min-width: 900px)").matches) return;
      const enCampo = esCampo(e.target);
      const ahora = Date.now();
      const a = atajoDe({ key: e.key, ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey, enCampo, desdeCampo: ahora - enCampoEn }, gEn, ahora);
      if (enCampo) enCampoEn = ahora;
      gEn = a?.tipo === "esperar-g" ? Date.now() : null;
      if (!a || a.tipo === "esperar-g") return;
      e.preventDefault();
      if (a.tipo === "asistente") abrirPatty();
      else router.push(a.ruta);
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [router, atajos]);

  // Contraído: el nombre de cada botón sale en un globo al pasar o enfocar (fijo, para que el scroll no lo corte).
  const mostrarTip = (e: React.SyntheticEvent) => {
    if (!plegado) return;
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-tip]");
    if (!el || el.closest("details[open]")) return setTip(null);
    const r = el.getBoundingClientRect();
    setTip({ texto: el.dataset.tip ?? "", top: r.top + r.height / 2 });
  };

  const nombreMarca = marca.replace(/\s*\(demo\)\s*$/i, "");
  const nombreCuenta = nombre.trim() || nombreMarca;
  const actual = seccionDe(ruta);

  return (
    <aside
      className={`lateral${plegado ? " plegado" : ""}`}
      aria-label="Menú"
      onMouseOver={mostrarTip}
      onFocus={mostrarTip}
      onMouseLeave={() => setTip(null)}
      onBlur={() => setTip(null)}
    >
      <div className="lat-cabeza">
        <Link href="/panel" className="lat-marca" data-tip={nombreMarca}>
          <span className="u-oculto">{nombreMarca}: ir a Inicio</span>
          <span className="lat-logo" style={logo && fondoLogo ? { background: fondoLogo } : undefined} aria-hidden>
            {logo ? (
              // lazy: en el teléfono este menú no se ve y el logo no se descarga.
              // eslint-disable-next-line @next/next/no-img-element -- logo servido por /marca/<slug>/logo (o la URL de la marca): imagen chica y fija.
              <img src={logo} alt="" width={40} height={40} loading="lazy" />
            ) : (
              iniciales(nombreMarca) || "A"
            )}
          </span>
          <span className="lat-marca-texto lat-ocultable" aria-hidden>
            <strong>{nombreMarca}</strong>
            {demo ? <span className="lat-demo">Demo</span> : <small>Asistente {asistente}</small>}
          </span>
        </Link>
        <button
          type="button"
          className="lat-plegar"
          onClick={alternar}
          aria-expanded={!plegado}
          aria-controls="lat-secciones"
          aria-label={plegado ? "Abrir el menú" : "Contraer el menú"}
          data-tip={plegado ? "Abrir el menú" : undefined}
        >
          <IconoContraer tamano={16} />
        </button>
      </div>

      <button type="button" className="lat-patty" onClick={() => abrirPatty()} data-patty="nav-preguntar" data-tip={`Pregúntale a ${asistente}`} aria-keyshortcuts="/">
        <span className="lat-icono" aria-hidden>
          <IconoAsistente tamano={20} />
        </span>
        <span className="lat-nombre">Pregúntale a {asistente}</span>
        <kbd className="lat-ocultable" aria-hidden>
          /
        </kbd>
      </button>

      <nav className="lat-medio" id="lat-secciones" aria-label="Secciones">
        {GRUPOS_SECCIONES.map((g, i) => (
          <div className="lat-grupo" key={g.titulo} role="group" aria-labelledby={`lat-g${i}`}>
            <h2 className="lat-titulo" id={`lat-g${i}`}>
              <span className="lat-nombre">{g.titulo}</span>
            </h2>
            <ul>
              {g.secciones.map((e) => (
                <li key={e.ruta}>
                  <Link href={e.ruta} className="lat-enlace" aria-current={actual === e.clave ? "page" : undefined} data-patty={e.lugar} data-tip={e.nombre}>
                    <span className="lat-icono" aria-hidden>
                      <e.Icono tamano={20} />
                    </span>
                    <span className="lat-nombre">{e.nombre}</span>
                    <Contador clave={e.clave} className="lat-contador" suave="lat-contador-suave" />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <div className="lat-pie">
        <Suspense fallback={<span className="tk-menu tk-espera" aria-hidden />}>
          <Energia promesa={energia} asistente={asistente} />
        </Suspense>
        <details
          className="lat-cuenta"
          ref={cuenta}
          onToggle={() => setTip(null)}
          onBlur={(e) => {
            // Al salir con Tab también se cierra: abierto taparía las secciones.
            if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false;
          }}
        >
          <summary data-patty="nav-cuenta" data-tip={nombreCuenta}>
            <span className="u-oculto">
              Tu cuenta: {nombreCuenta}, {correo}
            </span>
            <span className="lat-avatar" aria-hidden>
              {iniciales(nombreCuenta, 1) || "?"}
            </span>
            <span className="lat-cuenta-texto lat-ocultable" aria-hidden>
              <strong>{nombreCuenta}</strong>
              <small title={correo}>{correo}</small>
            </span>
            <span className="lat-cuenta-flecha lat-ocultable" aria-hidden>
              <IconoSelector tamano={16} />
            </span>
          </summary>
          <div className="lat-cuenta-menu">
            <MascotaInterruptor asistente={asistente} />
            <Suspense fallback={null}>
              <SoloSi promesa={superadmin}>
                <Link href="/admin" className="lat-enlace">
                  <span className="lat-icono" aria-hidden>
                    <IconoMas tamano={20} />
                  </span>
                  <span className="lat-nombre">Administración</span>
                </Link>
              </SoloSi>
            </Suspense>
            <form action={salir}>
              <button type="submit" className="lat-enlace lat-salir">
                <span className="lat-icono" aria-hidden>
                  <IconoSalir tamano={20} />
                </span>
                <span className="lat-nombre">Salir</span>
              </button>
            </form>
            <div className="lat-atajos">
              <p>
                Atajos de teclado
                <button type="button" className="u-enlace lat-atajos-boton" onClick={alternarAtajos} aria-pressed={atajos}>
                  {atajos ? "Apagar" : "Prender"}
                </button>
              </p>
              <dl data-apagados={atajos ? undefined : "si"}>
                <div className="lat-atajo-ancho">
                  <dt>
                    <kbd>g</kbd> y luego
                  </dt>
                </div>
                {AYUDA_ATAJOS.map(([tecla, que]) => (
                  <div key={que}>
                    <dt>
                      <kbd>{tecla}</kbd>
                    </dt>
                    <dd>{que}</dd>
                  </div>
                ))}
                <div className="lat-atajo-ancho">
                  <dt>
                    <kbd>/</kbd>
                  </dt>
                  <dd>{asistente}</dd>
                </div>
                <div className="lat-atajo-ancho">
                  <dt>
                    <kbd>Ctrl</kbd> <kbd>K</kbd>
                  </dt>
                  <dd>Buscar</dd>
                </div>
              </dl>
            </div>
          </div>
        </details>
      </div>

      {plegado && tip && (
        <span className="lat-tip" style={{ top: tip.top }} aria-hidden>
          {tip.texto}
        </span>
      )}
    </aside>
  );
}
