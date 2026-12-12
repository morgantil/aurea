import { useEffect, useMemo, useState } from "react";
import { instanteDesde, pesos } from "../api.ts";
import {
  actualizarPreferencia,
  cancelar,
  type DocumentoPortal,
  enlaceDocumento,
  type FotoPortal,
  misDocumentos,
  misFotos,
  misPreferencias,
  type PortalDatos,
  type Preferencia,
  type PreferenciaKind,
  perfil,
  reprogramar,
  reservar,
  setup,
  type TurnoPortal,
  textoEstado,
  turnos,
} from "../api-portal.ts";
import { Cargando } from "../componentes/Cargando.tsx";
import { ConsentimientosPortal } from "../componentes/ConsentimientosPortal.tsx";

const NOMBRE_CANAL: Record<PreferenciaKind, string> = {
  transactional: "Avisos del consultorio",
  marketing: "Promociones",
  clinical: "Novedades clínicas",
  whatsapp: "WhatsApp",
  email: "Correo",
};

/**
 * Portal del paciente.
 *
 * Página pública: no hay inicio de sesión, el enlace con token es la credencial. Muestra los turnos
 * propios, permite cancelar con la anticipación mínima y reservar uno nuevo.
 */
export function Portal({ token }: { token: string }) {
  const [datos, setDatos] = useState<PortalDatos | null>(null);
  const [saldo, setSaldo] = useState("0");
  const [proximos, setProximos] = useState<TurnoPortal[]>([]);
  const [servicio, setServicio] = useState("");
  const [profesional, setProfesional] = useState("");
  const [fecha, setFecha] = useState("");
  const [hora, setHora] = useState("10:00");
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [reprogramando, setReprogramando] = useState<string | null>(null);
  const [nuevaFecha, setNuevaFecha] = useState("");
  const [nuevaHora, setNuevaHora] = useState("10:00");
  const [documentos, setDocumentos] = useState<DocumentoPortal[]>([]);
  const [fotos, setFotos] = useState<FotoPortal[]>([]);
  const [urlsFotos, setUrlsFotos] = useState<Record<string, string>>({});
  const [preferencias, setPreferencias] = useState<Preferencia[]>([]);

  const sucursal = useMemo(() => datos?.branches[0] ?? null, [datos]);

  useEffect(() => {
    let cancelado = false;
    Promise.all([misDocumentos(token), misFotos(token), misPreferencias(token)])
      .then(async ([docs, fotosDatos, prefs]) => {
        if (cancelado) return;
        setDocumentos(docs.documents);
        setFotos(fotosDatos.photos);
        setPreferencias(prefs.consents);

        const entradas = await Promise.all(
          fotosDatos.photos.map(async (foto) => {
            try {
              const enlace = await enlaceDocumento(token, foto.id);
              return [foto.id, `/api${enlace.url.replace(/^\/?/, "/")}`] as const;
            } catch {
              return [foto.id, ""] as const;
            }
          }),
        );
        if (!cancelado) setUrlsFotos(Object.fromEntries(entradas));
      })
      .catch(() => {
        // estas secciones son complementarias: si fallan, el resto del portal sigue andando
      });
    return () => {
      cancelado = true;
    };
  }, [token]);

  async function abrirDocumento(documentId: string) {
    setError(null);
    try {
      const enlace = await enlaceDocumento(token, documentId);
      window.open(`/api${enlace.url.replace(/^\/?/, "/")}`, "_blank", "noopener");
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos abrir el documento.");
    }
  }

  async function cambiarPreferencia(kind: PreferenciaKind, granted: boolean) {
    setError(null);
    try {
      await actualizarPreferencia(token, kind, granted);
      setPreferencias((actual) => {
        const resto = actual.filter((item) => item.kind !== kind);
        return [...resto, { kind, granted, source: "portal" }];
      });
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos guardar la preferencia.");
    }
  }

  async function cargar() {
    setError(null);
    try {
      const [inicio, cuenta, agenda] = await Promise.all([
        setup(token),
        perfil(token),
        turnos(token),
      ]);
      setDatos(inicio);
      setSaldo(cuenta.balanceMinor);
      setProximos(agenda.upcoming);
      const primerServicio = inicio.services[0];
      if (primerServicio) setServicio(primerServicio.id);
      const primerProfesional = inicio.professionals[0];
      if (primerProfesional) setProfesional(primerProfesional.id);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos abrir el portal.");
    }
  }

  useEffect(() => {
    let cancelado = false;
    Promise.all([setup(token), perfil(token), turnos(token)])
      .then(([inicio, cuenta, agenda]) => {
        if (cancelado) return;
        setDatos(inicio);
        setSaldo(cuenta.balanceMinor);
        setProximos(agenda.upcoming);
        const primerServicio = inicio.services[0];
        if (primerServicio) setServicio(primerServicio.id);
        const primerProfesional = inicio.professionals[0];
        if (primerProfesional) setProfesional(primerProfesional.id);
      })
      .catch((fallo: unknown) => {
        if (!cancelado)
          setError(fallo instanceof Error ? fallo.message : "No pudimos abrir el portal.");
      });
    return () => {
      cancelado = true;
    };
  }, [token]);

  async function reservarTurno() {
    if (!sucursal || !servicio || !profesional || !fecha) return;
    setOcupado(true);
    setError(null);
    setAviso(null);
    try {
      const inicio = instanteDesde(fecha, hora);
      await reservar(token, {
        branchId: sucursal.id,
        serviceId: servicio,
        professionalId: profesional,
        startsAt: inicio,
      });
      setAviso("Turno reservado. Te esperamos.");
      await cargar();
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos reservar el turno.");
    } finally {
      setOcupado(false);
    }
  }

  async function cancelarTurno(id: string) {
    setOcupado(true);
    setError(null);
    setAviso(null);
    try {
      await cancelar(token, id, "cancelado desde el portal");
      setAviso("Turno cancelado.");
      await cargar();
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos cancelar el turno.");
    } finally {
      setOcupado(false);
    }
  }

  function abrirReprogramar(turno: TurnoPortal) {
    const inicio = new Date(turno.starts_at);
    setNuevaFecha(inicio.toISOString().slice(0, 10));
    setNuevaHora(inicio.toISOString().slice(11, 16));
    setReprogramando(turno.id);
    setError(null);
    setAviso(null);
  }

  async function confirmarReprogramar(id: string) {
    if (!nuevaFecha) return;
    setOcupado(true);
    setError(null);
    setAviso(null);
    try {
      const inicio = instanteDesde(nuevaFecha, nuevaHora);
      await reprogramar(token, id, inicio);
      setAviso("Turno reprogramado.");
      setReprogramando(null);
      await cargar();
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos reprogramar el turno.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <main className="portal">
      <h1>AUREA</h1>

      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      {aviso ? (
        <p className="exito" role="status">
          {aviso}
        </p>
      ) : null}

      {datos ? (
        <>
          <p className="ayuda">Hola, {datos.patient.full_name}.</p>

          <ConsentimientosPortal token={token} />

          <section className="tarjeta" aria-labelledby="portal-saldo">
            <h2 id="portal-saldo" className="titulo-seccion">
              Tu cuenta
            </h2>
            <dl className="datos">
              <div className="destacado">
                <dt>{Number(saldo) < 0 ? "Saldo a favor" : "Saldo"}</dt>
                <dd>{pesos(saldo.startsWith("-") ? saldo.slice(1) : saldo)}</dd>
              </div>
            </dl>
          </section>

          <section className="tarjeta" aria-labelledby="portal-turnos">
            <h2 id="portal-turnos" className="titulo-seccion">
              Tus próximos turnos
            </h2>
            {proximos.length === 0 ? (
              <p className="ayuda">No tenés turnos agendados.</p>
            ) : (
              <ul className="lista-simple">
                {proximos.map((turno) => (
                  <li key={turno.id}>
                    {new Date(turno.starts_at).toLocaleString("es-AR", {
                      dateStyle: "short",
                      timeStyle: "short",
                    })}{" "}
                    · {turno.service} · {turno.professional} · {textoEstado(turno.status)}{" "}
                    <button
                      type="button"
                      className="chico secundario"
                      disabled={ocupado}
                      onClick={() => abrirReprogramar(turno)}
                    >
                      Reprogramar
                    </button>{" "}
                    <button
                      type="button"
                      className="chico secundario"
                      disabled={ocupado}
                      onClick={() => void cancelarTurno(turno.id)}
                    >
                      Cancelar
                    </button>
                    {reprogramando === turno.id ? (
                      <div className="barra">
                        <div className="campo campo-inline">
                          <label htmlFor={`reprogramar-fecha-${turno.id}`}>Fecha nueva</label>
                          <input
                            id={`reprogramar-fecha-${turno.id}`}
                            type="date"
                            value={nuevaFecha}
                            onChange={(evento) => setNuevaFecha(evento.target.value)}
                          />
                        </div>
                        <div className="campo campo-inline">
                          <label htmlFor={`reprogramar-hora-${turno.id}`}>Hora nueva</label>
                          <input
                            id={`reprogramar-hora-${turno.id}`}
                            type="time"
                            value={nuevaHora}
                            onChange={(evento) => setNuevaHora(evento.target.value)}
                          />
                        </div>
                        <button
                          type="button"
                          disabled={ocupado || !nuevaFecha}
                          onClick={() => void confirmarReprogramar(turno.id)}
                        >
                          Confirmar
                        </button>
                        <button
                          type="button"
                          className="secundario"
                          onClick={() => setReprogramando(null)}
                        >
                          Volver
                        </button>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
            <p className="ayuda">
              Se puede cancelar o reprogramar hasta 24 horas antes. Después, llamá al consultorio.
            </p>
          </section>

          <section className="tarjeta" aria-labelledby="portal-reservar">
            <h2 id="portal-reservar" className="titulo-seccion">
              Reservar un turno
            </h2>

            <div className="campo">
              <label htmlFor="portal-servicio">Tratamiento</label>
              <select
                id="portal-servicio"
                value={servicio}
                onChange={(evento) => setServicio(evento.target.value)}
              >
                {datos.services.map((opcion) => (
                  <option key={opcion.id} value={opcion.id}>
                    {opcion.name} · {pesos(opcion.amountMinor)}
                  </option>
                ))}
              </select>
            </div>

            <div className="campo">
              <label htmlFor="portal-profesional">Profesional</label>
              <select
                id="portal-profesional"
                value={profesional}
                onChange={(evento) => setProfesional(evento.target.value)}
              >
                {datos.professionals.map((opcion) => (
                  <option key={opcion.id} value={opcion.id}>
                    {opcion.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="barra">
              <div className="campo campo-inline">
                <label htmlFor="portal-fecha">Fecha</label>
                <input
                  id="portal-fecha"
                  type="date"
                  value={fecha}
                  onChange={(evento) => setFecha(evento.target.value)}
                  required
                />
              </div>
              <div className="campo campo-inline">
                <label htmlFor="portal-hora">Hora</label>
                <input
                  id="portal-hora"
                  type="time"
                  value={hora}
                  onChange={(evento) => setHora(evento.target.value)}
                  required
                />
              </div>
            </div>

            <button type="button" onClick={() => void reservarTurno()} disabled={ocupado || !fecha}>
              Reservar
            </button>
            <p className="ayuda">Se puede reservar con al menos dos horas de anticipación.</p>
          </section>

          <section className="tarjeta" aria-labelledby="portal-documentos">
            <h2 id="portal-documentos" className="titulo-seccion">
              Tus documentos y recetas
            </h2>
            {documentos.length === 0 ? (
              <p className="ayuda">Todavía no hay documentos cargados.</p>
            ) : (
              <ul className="lista-simple">
                {documentos.map((documento) => (
                  <li key={documento.id}>
                    {documento.filename}{" "}
                    <button
                      type="button"
                      className="chico secundario"
                      onClick={() => void abrirDocumento(documento.id)}
                    >
                      Abrir
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {fotos.length > 0 ? (
            <section className="tarjeta" aria-labelledby="portal-fotos">
              <h2 id="portal-fotos" className="titulo-seccion">
                Tu evolución
              </h2>
              <div className="galeria-grid">
                {fotos.map((foto) => (
                  <figure key={foto.id} className="galeria-foto">
                    <div className="galeria-foto-boton">
                      {urlsFotos[foto.id] ? (
                        <img src={urlsFotos[foto.id]} alt={foto.doc_type} loading="lazy" />
                      ) : (
                        <span className="ayuda">Sin vista previa</span>
                      )}
                    </div>
                    <figcaption className="ayuda">
                      {new Date(foto.created_at).toLocaleDateString("es-AR")}
                    </figcaption>
                  </figure>
                ))}
              </div>
            </section>
          ) : null}

          <section className="tarjeta" aria-labelledby="portal-preferencias">
            <h2 id="portal-preferencias" className="titulo-seccion">
              Preferencias de contacto
            </h2>
            <ul className="lista-simple">
              {(Object.keys(NOMBRE_CANAL) as PreferenciaKind[]).map((kind) => {
                const actual = preferencias.find((item) => item.kind === kind);
                const otorgado = actual?.granted ?? false;
                return (
                  <li key={kind}>
                    <label className="campo-inline">
                      <input
                        type="checkbox"
                        checked={otorgado}
                        onChange={(evento) => void cambiarPreferencia(kind, evento.target.checked)}
                      />{" "}
                      {NOMBRE_CANAL[kind]}
                    </label>
                  </li>
                );
              })}
            </ul>
            <p className="ayuda">Retirar un canal es efectivo de inmediato.</p>
          </section>
        </>
      ) : (
        <Cargando grande>Cargando…</Cargando>
      )}
    </main>
  );
}
