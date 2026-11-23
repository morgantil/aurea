import {
  DndContext,
  type DragEndEvent,
  PointerSensor,
  useDraggable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  type Appointment,
  END_HOUR,
  generateAppointments,
  RESOURCES,
  SLOT_MINUTES,
  SLOTS,
  START_HOUR,
  slotLabel,
} from "./data.ts";

const SLOT_H = 44;
const COL_W = 110;
const HEADER_H = 40;
const VIEWPORT_H = 560;
const BUFFER = 6;

declare global {
  interface Window {
    __t0?: number;
    __spike?: Record<string, unknown>;
  }
}

function AppointmentCard({ appointment }: { appointment: Appointment }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: appointment.id,
  });

  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      data-testid="appointment"
      style={{
        position: "absolute",
        top: appointment.slot * SLOT_H + 2,
        left: 2,
        right: 2,
        height: appointment.durationSlots * SLOT_H - 4,
        background: appointment.color,
        color: "white",
        borderRadius: 6,
        padding: "4px 6px",
        fontSize: 11,
        lineHeight: 1.2,
        cursor: "grab",
        overflow: "hidden",
        opacity: isDragging ? 0.6 : 1,
        transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined,
        zIndex: isDragging ? 50 : 1,
        touchAction: "none",
      }}
    >
      <strong style={{ display: "block" }}>{appointment.patient}</strong>
      <span style={{ opacity: 0.85 }}>{appointment.service}</span>
    </div>
  );
}

export function App() {
  const [appointments, setAppointments] = useState<Appointment[]>(() => generateAppointments());
  const [scrollTop, setScrollTop] = useState(0);
  const [view, setView] = useState<"day" | "week">("day");
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const dragSampler = useRef<{
    frames: number;
    last: number;
    maxGap: number;
    start: number;
  } | null>(null);

  const first = Math.max(0, Math.floor(scrollTop / SLOT_H) - BUFFER);
  const last = Math.min(SLOTS, Math.ceil((scrollTop + VIEWPORT_H) / SLOT_H) + BUFFER);

  const visible = useMemo(
    () => appointments.filter((a) => a.slot + a.durationSlots > first && a.slot < last),
    [appointments, first, last],
  );

  const byResource = useMemo(() => {
    const map = new Map<string, Appointment[]>();
    for (const appointment of visible) {
      const list = map.get(appointment.resourceId) ?? [];
      list.push(appointment);
      map.set(appointment.resourceId, list);
    }
    return map;
  }, [visible]);

  useLayoutEffect(() => {
    const t0 = window.__t0 ?? 0;
    window.__spike = {
      ...(window.__spike ?? {}),
      appointments: appointments.length,
      resources: RESOURCES.length,
      slots: SLOTS,
      renderedSlots: last - first,
      renderedAppointments: visible.length,
      renderMs: Math.round((performance.now() - t0) * 10) / 10,
      mode: "day",
    };
  }, [appointments.length, last, first, visible.length]);

  useEffect(() => {
    if (!scrollRef.current) return;
    requestAnimationFrame(() => {
      const metrics = window.__spike as { paintedMs?: number } | undefined;
      const t0 = window.__t0 ?? 0;
      if (metrics) metrics.paintedMs = Math.round((performance.now() - t0) * 10) / 10;
    });
  }, []);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  function onDragStart() {
    const sampler = { frames: 0, last: performance.now(), maxGap: 0, start: performance.now() };
    dragSampler.current = sampler;
    const tick = () => {
      if (!dragSampler.current) return;
      const now = performance.now();
      const gap = now - dragSampler.current.last;
      dragSampler.current.last = now;
      dragSampler.current.frames += 1;
      if (gap > dragSampler.current.maxGap) dragSampler.current.maxGap = gap;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  function onDragEnd(event: DragEndEvent) {
    const sampler = dragSampler.current;
    dragSampler.current = null;
    const movedSlots = Math.round((event.delta?.y ?? 0) / SLOT_H);
    const movedColumns = Math.round((event.delta?.x ?? 0) / COL_W);

    setAppointments((prev) =>
      prev.map((appointment) => {
        if (appointment.id !== event.active.id) return appointment;
        const resourceIndex = RESOURCES.findIndex((r) => r.id === appointment.resourceId);
        const nextIndex = Math.min(RESOURCES.length - 1, Math.max(0, resourceIndex + movedColumns));
        return {
          ...appointment,
          slot: Math.min(
            SLOTS - appointment.durationSlots,
            Math.max(0, appointment.slot + movedSlots),
          ),
          resourceId: RESOURCES[nextIndex]?.id ?? appointment.resourceId,
        };
      }),
    );

    if (sampler) {
      const duration = performance.now() - sampler.start;
      const drag = {
        durationMs: Math.round(duration),
        frames: sampler.frames,
        fps: Math.round((sampler.frames / Math.max(duration, 1)) * 1000),
        maxGapMs: Math.round(sampler.maxGap * 10) / 10,
      };
      window.__spike = {
        ...(window.__spike ?? {}),
        drag: drag as unknown as Record<string, unknown>,
      };
    }
  }

  return (
    <div style={{ fontFamily: "Inter, system-ui, sans-serif", padding: 12 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 8 }}>
        <h1 style={{ fontSize: 16, margin: 0 }}>Agenda — 30 recursos</h1>
        <button type="button" onClick={() => setView("day")} data-testid="view-day">
          Día
        </button>
        <button type="button" onClick={() => setView("week")} data-testid="view-week">
          Semana
        </button>
        <span style={{ fontSize: 12, color: "#555" }}>
          {appointments.length} turnos · {view === "day" ? "día" : "semana"}
        </span>
        <button
          type="button"
          data-testid="move-button"
          onClick={() =>
            setAppointments((prev) =>
              prev.map((a) =>
                a.id === prev[0]?.id
                  ? { ...a, slot: Math.min(SLOTS - a.durationSlots, a.slot + 1) }
                  : a,
              ),
            )
          }
        >
          mover uno
        </button>
      </div>

      {view === "week" ? (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 6 }}>
          {["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map((day, index) => (
            <div
              key={day}
              data-testid="week-column"
              style={{ border: "1px solid #ddd", borderRadius: 8, padding: 8, minHeight: 400 }}
            >
              <strong style={{ fontSize: 12 }}>{day}</strong>
              <div style={{ fontSize: 11, color: "#666", marginTop: 4 }}>
                {index < 6 ? `${Math.round(appointments.length / 6)} turnos` : "cerrado"}
              </div>
              {index < 6 &&
                Array.from({ length: 12 }, (_, offset) => offset).map((hour) => (
                  <div
                    key={`${day}-${hour}`}
                    style={{
                      height: 24,
                      marginTop: 4,
                      borderRadius: 4,
                      background: hour % 3 === 0 ? "#e0e7ff" : "#f1f5f9",
                      fontSize: 10,
                      padding: "4px 6px",
                      overflow: "hidden",
                    }}
                  >
                    {slotLabel(hour * 4)} · ocupado
                  </div>
                ))}
            </div>
          ))}
        </div>
      ) : (
        <DndContext sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd}>
          <div
            style={{
              display: "flex",
              height: VIEWPORT_H,
              border: "1px solid #ddd",
              borderRadius: 8,
              overflow: "hidden",
            }}
          >
            <div
              style={{
                width: 56,
                flex: "0 0 56px",
                borderRight: "1px solid #eee",
                overflow: "hidden",
                position: "relative",
              }}
            >
              <div
                style={{ height: HEADER_H, background: "#fafafa", borderBottom: "1px solid #eee" }}
              />
              <div style={{ position: "relative", top: -((scrollTop % SLOT_H) + 0) }}>
                {Array.from({ length: last - first }, (_, offset) => first + offset).map((slot) => (
                  <div
                    key={`franja-${slot}`}
                    style={{
                      height: SLOT_H,
                      fontSize: 10,
                      color: "#888",
                      textAlign: "right",
                      paddingRight: 4,
                    }}
                  >
                    {slotLabel(slot)}
                  </div>
                ))}
              </div>
            </div>

            <div
              ref={scrollRef}
              data-testid="agenda-scroll"
              onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
              style={{ overflow: "auto", flex: 1, height: VIEWPORT_H }}
            >
              <div style={{ display: "flex", width: RESOURCES.length * COL_W }}>
                {RESOURCES.map((resource) => (
                  <div
                    key={resource.id}
                    data-resource={resource.id}
                    style={{
                      width: COL_W,
                      flex: `0 0 ${COL_W}px`,
                      borderRight: "1px solid #f1f1f1",
                    }}
                  >
                    <div
                      style={{
                        height: HEADER_H,
                        fontSize: 10,
                        padding: "4px 4px",
                        borderBottom: "1px solid #eee",
                        background: "#fafafa",
                        position: "sticky",
                        top: 0,
                        zIndex: 10,
                      }}
                    >
                      {resource.name}
                    </div>
                    <div style={{ position: "relative", height: SLOTS * SLOT_H }}>
                      {(byResource.get(resource.id) ?? []).map((appointment) => (
                        <AppointmentCard key={appointment.id} appointment={appointment} />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </DndContext>
      )}

      <p style={{ fontSize: 11, color: "#666", marginTop: 8 }}>
        Franjas de {SLOT_MINUTES} min · {START_HOUR}:00 a {END_HOUR}:00 · desplazá horizontal y
        verticalmente
      </p>
    </div>
  );
}
