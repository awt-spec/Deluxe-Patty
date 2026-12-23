/** Un correo que, si no cabe, se parte antes de la arroba y no a media palabra. */
export function Correo({ correo }: { correo: string }) {
  const arroba = correo.lastIndexOf("@");
  if (arroba <= 0) return correo;
  return (
    <>
      {correo.slice(0, arroba)}
      <wbr />
      {correo.slice(arroba)}
    </>
  );
}
