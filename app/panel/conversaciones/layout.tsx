import { Suspense, type ReactNode } from "react";
import { Lista, ListaCargando } from "./lista-servidor";
import "./chats.css";

// La lista va aquí y no en cada página: al pasar de un chat a otro no se vuelve a pedir ni pierde su lugar.
// Ojo: nada de Suspense ni de loading.tsx alrededor de `children`. Un chat que no existe tiene que contestar 404, y un esqueleto empieza a
// mandar la respuesta (con 200) antes de saberlo (ver app/panel/not-found.tsx).
export default function LayoutChats({ children }: { children: ReactNode }) {
  return (
    <div className="u-lienzo u-chat">
      <Suspense fallback={<ListaCargando />}>
        <Lista />
      </Suspense>
      {children}
    </div>
  );
}
