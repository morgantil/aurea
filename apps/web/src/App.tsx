import { useEffect, useState } from "react";
import { Admin } from "./admin/Admin.tsx";
import { type Branch, sucursales } from "./api.ts";
import { guardarToken, leerToken } from "./api-portal.ts";
import { type SesionDeSoporte, sesionDeSoporteActiva } from "./api-soporte.ts";
import { Marco, type Vista } from "./componentes/Marco.tsx";
import { ActualizarPrecios } from "./paginas/ActualizarPrecios.tsx";
import { Agenda } from "./paginas/Agenda.tsx";
import { Ajustes } from "./paginas/Ajustes.tsx";
import { Auditoria } from "./paginas/Auditoria.tsx";
import { Caja } from "./paginas/Caja.tsx";
import { Cobros } from "./paginas/Cobros.tsx";
import { Comisiones } from "./paginas/Comisiones.tsx";
import { Comunicacion } from "./paginas/Comunicacion.tsx";
import { Copiloto } from "./paginas/Copiloto.tsx";
import { Fichas } from "./paginas/Fichas.tsx";
import { Inventario } from "./paginas/Inventario.tsx";
import { Login } from "./paginas/Login.tsx";
import { Pacientes } from "./paginas/Pacientes.tsx";
import { Panel } from "./paginas/Panel.tsx";
import { PantallaLlamado } from "./paginas/PantallaLlamado.tsx";
import { Paquetes } from "./paginas/Paquetes.tsx";
import { Portal } from "./paginas/Portal.tsx";
import { Reportes } from "./paginas/Reportes.tsx";
import { Suscripcion } from "./paginas/Suscripcion.tsx";
import { Tratamientos } from "./paginas/Tratamientos.tsx";
import { Venta } from "./paginas/Venta.tsx";
import { borrarSesion, guardarSesion, leerSesion, type Sesion } from "./sesion.ts";

/**
 * Raíz de la aplicación: sesión, sucursal activa y vista.
 *
 * La sucursal se carga una sola vez acá y se pasa a las pantallas: si cada una la pidiera, habría
 * tres selecciones distintas conviviendo.
 */
/** Las vistas válidas viajan en el hash: `#/agenda`. */
const VISTAS: Vista[] = [
  "panel",
  "agenda",
  "pacientes",
  "venta",
  "cobros",
  "fichas",
  "reportes",
  "inventario",
  "comisiones",
  "comunicacion",
  "plan",
  "auditoria",
  "copiloto",
  "ajustes",
  "caja",
  "tratamientos",
  "paquetes",
  "actualizarPrecios",
];

function vistaDelHash(): Vista {
  const crudo = window.location.hash.replace(/^#\/?/, "");
  return (VISTAS as string[]).includes(crudo) ? (crudo as Vista) : "panel";
}

export function App() {
  const [sesion, setSesion] = useState<Sesion | null>(null);
  const [vista, setVistaState] = useState<Vista>(vistaDelHash());
  const [branches, setBranches] = useState<Branch[]>([]);
  const [cargandoSucursales, setCargandoSucursales] = useState(true);
  const [branchId, setBranchId] = useState("");
  const [refrescoSucursales, setRefrescoSucursales] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [soporte, setSoporte] = useState<SesionDeSoporte | null>(null);

  useEffect(() => {
    setSesion(leerSesion());
  }, []);

  // aviso de sesión de soporte (HU-005.4): una consulta periódica, no un empuje — si no se
  // tiene permiso para preguntar (no es el administrador), simplemente no se muestra nada
  useEffect(() => {
    if (!sesion) return;
    let cancelado = false;
    const consultar = () => {
      sesionDeSoporteActiva(sesion)
        .then((activa) => {
          if (!cancelado) setSoporte(activa);
        })
        .catch(() => {
          if (!cancelado) setSoporte(null);
        });
    };
    consultar();
    const intervalo = setInterval(consultar, 30_000);
    return () => {
      cancelado = true;
      clearInterval(intervalo);
    };
  }, [sesion]);

  // la vista se refleja en la URL para poder compartir un enlace a una pantalla
  useEffect(() => {
    const alCambiar = () => setVistaState(vistaDelHash());
    // `pushState` no dispara hashchange: el botón atrás avisa por popstate
    window.addEventListener("hashchange", alCambiar);
    window.addEventListener("popstate", alCambiar);
    return () => {
      window.removeEventListener("hashchange", alCambiar);
      window.removeEventListener("popstate", alCambiar);
    };
  }, []);

  const setVista = (siguiente: Vista) => {
    setVistaState(siguiente);
    const destino = `#/${siguiente}`;
    if (window.location.hash !== destino) window.history.pushState(null, "", destino);
  };

  useEffect(() => {
    if (!sesion) return;
    // `refrescoSucursales` es el disparador explícito tras crear/desactivar una (HU-124): sin
    // esto, el selector del Panel quedaba desactualizado hasta recargar la página entera.
    void refrescoSucursales;
    let cancelado = false;
    sucursales(sesion)
      .then((datos) => {
        if (cancelado) return;
        const activas = datos.branches.filter((rama) => rama.active);
        setBranches(activas);
        const primera = activas[0];
        if (primera)
          setBranchId((actual) => (activas.some((r) => r.id === actual) ? actual : primera.id));
      })
      .catch((fallo: unknown) => {
        if (!cancelado) {
          setError(fallo instanceof Error ? fallo.message : "No pudimos cargar las sucursales.");
        }
      })
      .finally(() => {
        if (!cancelado) setCargandoSucursales(false);
      });
    return () => {
      cancelado = true;
    };
  }, [sesion, refrescoSucursales]);

  function onIngreso(nueva: Sesion) {
    guardarSesion(nueva);
    setSesion(nueva);
  }

  function onSalir() {
    borrarSesion();
    setSesion(null);
    setVista("panel");
  }

  if (!sesion) return <Login onIngreso={onIngreso} />;

  return (
    <Marco sesion={sesion} vista={vista} onVista={setVista} onSalir={onSalir}>
      {soporte ? (
        <p className="aviso-soporte" role="status">
          Hay una sesión de soporte abierta en esta cuenta, hasta las{" "}
          {new Date(soporte.expiresAt).toLocaleTimeString("es-AR", {
            hour: "2-digit",
            minute: "2-digit",
          })}
          .
        </p>
      ) : null}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}

      {vista === "panel" ? (
        <Panel
          sesion={sesion}
          branches={branches}
          cargandoSucursales={cargandoSucursales}
          branchId={branchId}
          onBranch={setBranchId}
          onVista={setVista}
        />
      ) : null}
      {vista === "agenda" ? <Agenda sesion={sesion} branchId={branchId} /> : null}
      {vista === "pacientes" ? <Pacientes sesion={sesion} /> : null}
      {vista === "venta" ? <Venta sesion={sesion} branchId={branchId} /> : null}
      {vista === "cobros" ? <Cobros sesion={sesion} branchId={branchId} /> : null}
      {vista === "fichas" ? <Fichas sesion={sesion} branchId={branchId} /> : null}
      {vista === "reportes" ? <Reportes sesion={sesion} /> : null}
      {vista === "inventario" ? <Inventario sesion={sesion} branchId={branchId} /> : null}
      {vista === "comisiones" ? <Comisiones sesion={sesion} branchId={branchId} /> : null}
      {vista === "comunicacion" ? <Comunicacion sesion={sesion} /> : null}
      {vista === "plan" ? <Suscripcion sesion={sesion} /> : null}
      {vista === "auditoria" ? <Auditoria sesion={sesion} /> : null}
      {vista === "copiloto" ? <Copiloto sesion={sesion} /> : null}
      {vista === "ajustes" ? (
        <Ajustes
          sesion={sesion}
          branchId={branchId}
          onSucursalesCambiaron={() => setRefrescoSucursales((valor) => valor + 1)}
        />
      ) : null}
      {vista === "caja" ? <Caja sesion={sesion} branchId={branchId} /> : null}
      {vista === "tratamientos" ? <Tratamientos sesion={sesion} /> : null}
      {vista === "paquetes" ? <Paquetes sesion={sesion} /> : null}
      {vista === "actualizarPrecios" ? <ActualizarPrecios sesion={sesion} /> : null}
    </Marco>
  );
}

/**
 * Raíz de la aplicación.
 *
 * Decide entre el portal público y la aplicación interna **antes** de montar cualquiera de las dos:
 * así cada componente mantiene sus hooks en orden propio.
 */
export function Raiz() {
  // la consola del superadmin es otra herramienta: se entra por /admin, no por la app del cliente
  if (window.location.pathname.replace(/\/+$/, "") === "/admin") return <Admin />;

  // pantalla pública de llamado (AGE-11): un televisor en la sala de espera, sin sesión
  if (window.location.pathname.replace(/\/+$/, "") === "/llamado") {
    const parametros = new URLSearchParams(window.location.search);
    const tenantId = parametros.get("tenant");
    const branchId = parametros.get("branch");
    if (tenantId && branchId) {
      return <PantallaLlamado tenantId={tenantId} branchId={branchId} />;
    }
    return <p className="error">Faltan los parámetros "tenant" y "branch" en la URL.</p>;
  }

  const parametro = new URLSearchParams(window.location.search).get("portal");
  if (parametro) guardarToken(parametro);
  const token = parametro ?? leerToken();

  if (token) return <Portal token={token} />;
  return <App />;
}
