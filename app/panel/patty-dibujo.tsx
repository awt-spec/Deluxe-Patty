import type { EstadoMascota } from "@/lib/panel/mascota";
import "./patty-dibujo.css";

// Dibujo propio de Patty flotante: una asistente de caricatura (busto, proporciones algo chibi) con pelo largo
// castaño claro con luces rubias, blusa blanca de lino, cadena fina con gota dorada y la insignia verde de la
// marca con una casita. Es ilustración nuestra (SVG en línea, sin fotos); la cara cambia con el estado (patty-dibujo.css) y
// las animaciones son de la flotante (patty-mascota.css).

const PIEL = "#E8B48F";
const PIEL_SOMBRA = "#D39A75";
const PELO = "#C9A274";
const PELO_LUZ = "#E3C79A";
const PELO_CLARO = "#F1DEB8";
const CEJA = "#5B3A26";
const LABIO = "#D9858A";
const ORO = "#D9B25F";

/** Un mechón del lado izquierdo; el derecho es su espejo. */
function Mechon({ espejo }: { espejo?: boolean }) {
  return (
    <g transform={espejo ? "translate(100 0) scale(-1 1)" : undefined}>
      <path d="M50 10 C34 10 25 23 25 44 C25 58 22 68 20 84 L33 86 C33 73 34 62 34 52 C34 42 36 33 42 26 C46 22 49 18 50 10Z" fill={PELO} />
      <path d="M43 14 C33 18 28 28 28 42 C28 54 26 64 24 78" fill="none" stroke={PELO_LUZ} strokeWidth="2.2" strokeLinecap="round" />
      <path d="M36 17 C30 24 27 34 27 46" fill="none" stroke={PELO_CLARO} strokeWidth="1.6" strokeLinecap="round" />
      <path d="M31 58 C30 68 28 76 26 84" fill="none" stroke={PELO_CLARO} strokeWidth="1.8" strokeLinecap="round" />
      <path d="M47 14 C41 18 38 24 37 31" fill="none" stroke={PELO_LUZ} strokeWidth="1.4" strokeLinecap="round" />
    </g>
  );
}

function Ojo({ x }: { x: number }) {
  return (
    <g className="pd-ojo" transform={`translate(${x} 44.5) scale(1.18)`}>
      {/* Abierto: blanco, iris color miel con verde, pupila, brillo y pestañas. */}
      <g className="pd-ojo-abierto">
        <ellipse cx="0" cy="0" rx="4" ry="3.6" fill="#fff" />
        <g className="pd-iris">
          <circle cx="0" cy="0.2" r="2.7" fill="#A58A3F" />
          <circle cx="0" cy="0.2" r="2.7" fill="none" stroke="#6E7A3C" strokeWidth="0.7" />
          <circle cx="0" cy="0.2" r="1.25" fill="#2B1B12" />
          <circle cx="-0.9" cy="-0.9" r="0.8" fill="#fff" />
        </g>
        <path d="M-4.4 0.4 C-3.6 -3.6 3.6 -3.6 4.4 0.4" fill="none" stroke="#2B1B12" strokeWidth="1.3" strokeLinecap="round" />
        <path d={x < 50 ? "M-4.4 0.4 L-5.6 -0.6" : "M4.4 0.4 L5.6 -0.6"} stroke="#2B1B12" strokeWidth="1" strokeLinecap="round" />
      </g>
      {/* Cerrado hacia abajo: dormida. */}
      <path className="pd-ojo-dormido" d="M-4 -0.4 C-2.6 2.8 2.6 2.8 4 -0.4" fill="none" stroke="#2B1B12" strokeWidth="1.4" strokeLinecap="round" />
      {/* Curvado hacia arriba: contenta. */}
      <path className="pd-ojo-feliz" d="M-4 1.2 C-2.6 -2.6 2.6 -2.6 4 1.2" fill="none" stroke="#2B1B12" strokeWidth="1.5" strokeLinecap="round" />
    </g>
  );
}

export function PattyDibujo({ estado, nombre }: { estado: EstadoMascota; nombre?: string }) {
  return (
    <svg className={`pd pd-${estado}`} viewBox="0 0 100 100" role="img" aria-label={nombre ? `${nombre}, tu asistente` : "Tu asistente"} focusable="false">
      {/* Pelo largo por detrás */}
      <path d="M50 8 C27 8 20 27 21 50 C21 68 17 80 13 94 L87 94 C83 80 79 68 79 50 C80 27 73 8 50 8Z" fill={PELO} />
      {/* Blusa blanca de lino, escote abierto */}
      <path d="M16 101 C16 84 30 75 50 75 C70 75 84 84 84 101Z" fill="#FCFBF7" stroke="#E2DCCF" strokeWidth="0.8" />
      <path d="M44 62 L44 77 C47 81 53 81 56 77 L56 62Z" fill={PIEL} />
      <path d="M38 76 L50 96 L62 76 C56 82 44 82 38 76Z" fill={PIEL} />
      <path d="M44 66 C47 70 53 70 56 66 L56 64 L44 64Z" fill={PIEL_SOMBRA} opacity="0.55" />
      <path d="M38 76 L48 98 L40 99 L30 80Z" fill="#fff" stroke="#E2DCCF" strokeWidth="0.8" strokeLinejoin="round" />
      <path d="M62 76 L52 98 L60 99 L70 80Z" fill="#fff" stroke="#E2DCCF" strokeWidth="0.8" strokeLinejoin="round" />
      {/* Cadena fina con gota dorada */}
      <path d="M42 77.5 C45 88 55 88 58 77.5" fill="none" stroke={ORO} strokeWidth="0.9" strokeLinecap="round" />
      <path d="M50 86.5 C53 90 53 93 50 94.5 C47 93 47 90 50 86.5Z" fill={ORO} stroke="#B98F3E" strokeWidth="0.4" />
      {/* Cara */}
      <ellipse cx="50" cy="43" rx="17.5" ry="20.5" fill={PIEL} />
      <path d="M36 52 C38 60 44 64 50 64 C56 64 62 60 64 52 C62 61 56 66 50 66 C44 66 38 61 36 52Z" fill={PIEL_SOMBRA} opacity="0.45" />
      {/* Pelo del frente, raya al medio */}
      <Mechon />
      <Mechon espejo />
      <path d="M50 11 L50 17" stroke={PELO_LUZ} strokeWidth="0.8" strokeLinecap="round" />
      {/* Rubor, cejas, ojos, nariz y boca */}
      <circle cx="39" cy="51.5" r="3.2" fill="#F08C80" opacity="0.32" />
      <circle cx="61" cy="51.5" r="3.2" fill="#F08C80" opacity="0.32" />
      <g className="pd-cejas" fill="none" stroke={CEJA} strokeWidth="1.7" strokeLinecap="round">
        <path d="M37.5 38 C40 35.8 44 35.6 46.5 37" />
        <path d="M53.5 37 C56 35.6 60 35.8 62.5 38" />
      </g>
      <Ojo x={42.5} />
      <Ojo x={57.5} />
      <path d="M49 49 C48.4 50.6 49 51.4 50.6 51.2" fill="none" stroke={PIEL_SOMBRA} strokeWidth="1" strokeLinecap="round" />
      <path className="pd-boca-suave" d="M45 55.6 C47.6 58 52.4 58 55 55.6" fill="none" stroke={LABIO} strokeWidth="2" strokeLinecap="round" />
      <path className="pd-boca-grande" d="M43.8 54.6 C46 61 54 61 56.2 54.6 C52.6 56 47.4 56 43.8 54.6Z" fill="#fff" stroke={LABIO} strokeWidth="1.6" strokeLinejoin="round" />
      <path className="pd-boca-grande" d="M46.6 58.6 C48.6 60 51.4 60 53.4 58.6" fill="none" stroke={LABIO} strokeWidth="1.2" strokeLinecap="round" opacity="0.8" />
      <ellipse className="pd-boca-o" cx="50" cy="57" rx="2" ry="1.6" fill={LABIO} />
      {/* Perlas */}
      <circle cx="33.6" cy="55.6" r="1.7" fill="#FFFDF8" stroke="#D8D2C6" strokeWidth="0.5" />
      <circle cx="66.4" cy="55.6" r="1.7" fill="#FFFDF8" stroke="#D8D2C6" strokeWidth="0.5" />
      {/* Mano que saluda (avisando) */}
      <g className="pd-mano">
        <path d="M80 88 L88 62" stroke="#FCFBF7" strokeWidth="8" strokeLinecap="round" />
        <path d="M80 88 L88 62" stroke="#E2DCCF" strokeWidth="0.8" strokeLinecap="round" transform="translate(-4 0)" opacity="0.7" />
        <ellipse cx="89" cy="56" rx="4.6" ry="5.8" fill={PIEL} stroke={PIEL_SOMBRA} strokeWidth="0.8" />
        <path d="M85.6 52.4 L85 48.6 M88 51.2 L88 47 M90.6 51.4 L91.4 47.6 M92.8 53 L94.4 50" stroke={PIEL} strokeWidth="2" strokeLinecap="round" />
      </g>
      {/* Insignia verde de la marca con una casita */}
      <g className="pd-insignia">
        <circle cx="20" cy="86" r="10" fill="var(--m-verde, #008069)" stroke="#fff" strokeWidth="2" />
        <path d="M14.6 86.4 L20 81.4 L25.4 86.4 L24 86.4 L24 91 L16 91 L16 86.4Z" fill="#fff" />
        <rect x="18.6" y="87.6" width="2.8" height="3.4" fill="var(--m-verde, #008069)" />
      </g>
      {/* "…" cuando piensa y zZ cuando duerme */}
      <g className="pd-pensar" fill="#54656f">
        <circle cx="70" cy="14" r="2.1" />
        <circle cx="78" cy="10" r="2.1" />
        <circle cx="86" cy="6.5" r="2.1" />
      </g>
      <g className="pd-zz" fill="#54656f" fontFamily="system-ui, sans-serif" fontWeight="700">
        <text className="pd-z1" x="72" y="22" fontSize="13">
          z
        </text>
        <text className="pd-z2" x="82" y="12" fontSize="10">
          Z
        </text>
      </g>
    </svg>
  );
}
