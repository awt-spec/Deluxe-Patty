/** Tendencia chiquita, sin ejes: acompaña a una cifra que ya se lee al lado. El último punto va marcado. */
export function Mini({ valores, ancho = 72, alto = 26, color = "var(--u-serie-1)" }: { valores: number[]; ancho?: number; alto?: number; color?: string }) {
  const max = Math.max(...valores);
  const min = Math.min(...valores, 0);
  const rango = max - min || 1;
  const paso = (ancho - 6) / Math.max(1, valores.length - 1);
  const x = (i: number) => 3 + i * paso;
  const y = (v: number) => alto - 3 - ((v - min) / rango) * (alto - 6);
  const linea = valores.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join("");
  const ultimo = valores.length - 1;
  return (
    <svg width={ancho} height={alto} viewBox={`0 0 ${ancho} ${alto}`} aria-hidden focusable="false">
      <path d={`${linea}L${x(ultimo).toFixed(1)} ${alto}L${x(0).toFixed(1)} ${alto}Z`} fill={color} opacity={0.1} />
      <path d={linea} fill="none" stroke={color} strokeWidth={1.8} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(ultimo)} cy={y(valores[ultimo] ?? 0)} r={2.6} fill={color} stroke="#fff" strokeWidth={1.4} />
    </svg>
  );
}
