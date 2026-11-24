import { useEffect, useState } from "react";
import { Login } from "./paginas/Login.tsx";
import { Panel } from "./paginas/Panel.tsx";
import { borrarSesion, guardarSesion, leerSesion, type Sesion } from "./sesion.ts";

/**
 * Enrutado mínimo por estado: hay dos pantallas, así que un router todavía no se justifica.
 */
export function App() {
  const [sesion, setSesion] = useState<Sesion | null>(null);

  useEffect(() => {
    setSesion(leerSesion());
  }, []);

  function onIngreso(nueva: Sesion) {
    guardarSesion(nueva);
    setSesion(nueva);
  }

  function onSalir() {
    borrarSesion();
    setSesion(null);
  }

  if (!sesion) return <Login onIngreso={onIngreso} />;
  return <Panel sesion={sesion} onSalir={onSalir} />;
}
