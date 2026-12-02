"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Map as DispatchMap, Marker, LngLatBounds, NavigationControl } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { ActiveJob } from "./today";

type Point = { lat: number; lng: number };
type Result = Point | "missing" | "unavailable";
type Stop = { visit: ActiveJob; number: number };

function detail(visit: ActiveJob) {
  const when = visit.at && new Date(visit.at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  return [visit.status.replaceAll("_", " "), when, visit.technician].filter(Boolean).join(" · ");
}

function fitBoard(map: DispatchMap, bounds: LngLatBounds) {
  map.fitBounds(bounds, {
    padding: { top: 86, bottom: 46, left: 68, right: 68 }, maxZoom: 15,
    duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 280,
  });
}

export default function VisitMap({ visits, available }: { visits: ActiveJob[]; available: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const mapRef = useRef<DispatchMap | null>(null);
  const boardBounds = useRef<LngLatBounds | null>(null);
  const [results, setResults] = useState<Record<string, Result>>({});
  const [selectedSite, setSelectedSite] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [tileError, setTileError] = useState(false);
  const ids = visits.map(v => v.id).join(",");
  useEffect(() => {
    const controller = new AbortController();
    const queue = ids.split(",").filter(Boolean);
    async function locate() {
      while (queue.length && !controller.signal.aborted) {
        const id = queue.shift()!;
        let result: Result;
        try {
          const res = await fetch(`/api/visit-location/${id}`, { signal: controller.signal });
          result = res.ok ? (await res.json() ?? "missing") : "unavailable";
        } catch { result = "unavailable"; }
        if (!controller.signal.aborted) setResults(prev => ({ ...prev, [id]: result }));
      }
    }
    void Promise.all(Array.from({ length: Math.min(4, queue.length) }, locate));
    return () => controller.abort();
  }, [ids, retry]);

  const stops = visits.map((visit, i) => ({ visit, number: i + 1 }));
  const located = stops.filter(({ visit }) => typeof results[visit.id] === "object");
  const missing = stops.filter(({ visit }) => results[visit.id] === "missing");
  const unavailable = stops.filter(({ visit }) => results[visit.id] === "unavailable");
  const pending = stops.length - located.length - missing.length - unavailable.length;

  useEffect(() => {
    if (!host.current) return;
    let map: DispatchMap;
    try {
      map = new DispatchMap({
        container: host.current, style: "https://tiles.openfreemap.org/styles/positron",
        center: [-98, 39], zoom: 3, maxZoom: 19, scrollZoom: true,
        dragRotate: false, pitchWithRotate: false, attributionControl: { compact: true },
      });
    } catch {
      setTileError(true);
      return;
    }
    mapRef.current = map;
    map.addControl(new NavigationControl({ showCompass: false }), "top-right");
    map.on("click", () => setSelectedSite(null));
    map.on("error", () => setTileError(true));
    const observer = new ResizeObserver(() => map.resize());
    observer.observe(host.current);
    return () => { observer.disconnect(); map.remove(); mapRef.current = null; };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const groups = new Map<string, { point: Point; stops: Stop[] }>();
    visits.forEach((visit, index) => {
      const point = results[visit.id];
      if (!point || typeof point !== "object") return;
      const key = `${point.lat},${point.lng}`;
      const group = groups.get(key) ?? { point, stops: [] };
      group.stops.push({ visit, number: index + 1 });
      groups.set(key, group);
    });
    boardBounds.current = null;
    if (!groups.size) return;
    const markers: Marker[] = [];
    const bounds = new LngLatBounds();
    for (const [site, { point, stops }] of groups) {
      const position: [number, number] = [point.lng, point.lat];
      bounds.extend(position);
      const pin = document.createElement("button");
      pin.type = "button";
      pin.className = "dispatch-pin";
      pin.dataset.site = site;
      const label = document.createElement("span");
      label.textContent = stops.length > 1 ? `${stops.length} jobs` : stops[0]!.visit.customer;
      const dot = document.createElement("i");
      dot.setAttribute("aria-hidden", "true");
      pin.append(label, dot);
      pin.setAttribute("aria-label", stops.map(s => s.visit.customer).join(", "));
      pin.onclick = event => {
        event.stopPropagation();
        setSelectedSite(site);
        map.easeTo({ center: position, offset: [0, -32], duration: 260 });
      };
      markers.push(new Marker({ element: pin, anchor: "bottom" }).setLngLat(position).addTo(map));
    }
    boardBounds.current = bounds;
    if (!pending) fitBoard(map, bounds);
    return () => { for (const marker of markers) marker.remove(); };
  }, [visits, results, pending]);

  useEffect(() => {
    host.current?.querySelectorAll<HTMLButtonElement>(".dispatch-pin").forEach(pin => {
      pin.setAttribute("aria-pressed", String(pin.dataset.site === selectedSite));
    });
  }, [selectedSite, results, visits]);

  const selected = located.filter(({ visit }) => {
    const point = results[visit.id];
    return typeof point === "object" && selectedSite === `${point.lat},${point.lng}`;
  });
  return <div className="visit-map-view">
    <div className="street-frame" onKeyDown={event => { if (event.key === "Escape") setSelectedSite(null); }}>
      <div className="visit-map" ref={host} tabIndex={0} aria-label="Street map of active jobs" />
      <div className="dispatch-caption"><h2 id="active-map-title">Dispatch map</h2>
        {available && <span>{visits.length} active {visits.length === 1 ? "job" : "jobs"}</span>}
      </div>
      {located.length > 0 && !tileError && <button className="fit-board" aria-label="Show all job locations" title="Show all job locations"
        onClick={() => { setSelectedSite(null); if (mapRef.current && boardBounds.current) fitBoard(mapRef.current, boardBounds.current); }}>⌖</button>}
      {selected.length > 0 && <div className="site-detail" aria-label="Selected job location">
        <button className="site-close" aria-label="Close job details" onClick={() => setSelectedSite(null)}>×</button>
        {selected.map(({visit}) => <div key={visit.id}>
          <strong>{visit.customer}</strong>
          <small>{detail(visit)}</small>
          <Link href={`/jobs/${visit.id}`}>Open job ↗</Link>
        </div>)}
      </div>}
    </div>
    {!available && <small role="status">Active job data is unavailable.</small>}
    {available && !visits.length && <small>No active jobs.</small>}
    {pending > 0 && <small role="status">Locating {pending} {pending === 1 ? "job" : "jobs"}…</small>}
    {tileError && <small>Street tiles are unavailable. Job details are listed below.</small>}
    {tileError && located.map(({ visit, number }) => <Link key={visit.id} href={`/jobs/${visit.id}`}>{number}. {visit.customer} · {detail(visit)}</Link>)}
    {missing.length > 0 && <section><strong>{missing.length} {missing.length === 1 ? "job missing" : "jobs missing"} a map location</strong>
      {missing.map(({ visit, number }) => <Link key={visit.id} href={`/jobs/${visit.id}`}>{number}. {visit.customer} · {detail(visit)} ↗</Link>)}</section>}
    {unavailable.length > 0 && <section><strong>Location lookup unavailable</strong>
      {unavailable.map(({ visit, number }) => <Link key={visit.id} href={`/jobs/${visit.id}`}>{number}. {visit.customer} · {detail(visit)} ↗</Link>)}
      <button className="text-action" onClick={() => { setResults({}); setTileError(false); setRetry(n => n + 1); }}>Retry lookup</button></section>}
  </div>;
}


