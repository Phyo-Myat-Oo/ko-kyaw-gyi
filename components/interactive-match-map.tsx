"use client";

import "leaflet/dist/leaflet.css";
import "react-leaflet-cluster/dist/assets/MarkerCluster.css";
import "react-leaflet-cluster/dist/assets/MarkerCluster.Default.css";

import { useEffect, useMemo } from "react";
import { CircleMarker, MapContainer, Popup, TileLayer, Tooltip, useMap } from "react-leaflet";
import MarkerClusterGroup from "react-leaflet-cluster";
import L from "leaflet";

export type InteractiveMatchMapItem = {
  id: string;
  isDemo?: boolean;
  title: string;
  venue: string;
  area: string;
  time: string;
  latitude: number;
  longitude: number;
};

type InteractiveMatchMapProps = {
  matches: InteractiveMatchMapItem[];
  focusedMatchId: string | null;
  onSelectMatch: (match: InteractiveMatchMapItem) => void;
  className?: string;
};

function createClusterIcon(cluster: L.MarkerCluster) {
  const count = cluster.getChildCount();
  return L.divIcon({
    className: "match-cluster-icon",
    html: `<span>${count}</span>`,
    iconSize: L.point(50, 50, true),
  });
}

function canPositionMap(map: L.Map) {
  const container = map.getContainer();
  return container.isConnected && container.clientWidth > 0 && container.clientHeight > 0;
}

function FitMatchBounds({ bounds, count }: { bounds: [number, number][]; count: number }) {
  const map = useMap();

  useEffect(() => {
    if (!count || !canPositionMap(map)) return;
    map.invalidateSize({ animate: false });
    if (count === 1) {
      const point = bounds[0];
      map.setView(point, 13, { animate: false });
      return;
    }
    map.fitBounds(bounds, { padding: [28, 28], maxZoom: 13, animate: false });
  }, [bounds, count, map]);

  return null;
}

function FocusMatch({ match }: { match: InteractiveMatchMapItem | null }) {
  const map = useMap();

  useEffect(() => {
    if (!match || !canPositionMap(map)) return;
    const currentZoom = map.getZoom();
    const targetZoom = Number.isFinite(currentZoom) ? Math.max(currentZoom, 13) : 13;
    map.flyTo([match.latitude, match.longitude], targetZoom, { duration: 0.45 });
  }, [map, match]);

  return null;
}

export default function InteractiveMatchMap({ matches, focusedMatchId, onSelectMatch, className }: InteractiveMatchMapProps) {
  const bounds = useMemo<[number, number][]>(
    () => matches.map((match) => [match.latitude, match.longitude] as [number, number]),
    [matches],
  );
  const focusedMatch = matches.find((match) => match.id === focusedMatchId) ?? null;

  return (
    <MapContainer
      className={className}
      center={bounds[0] ?? [16.8409, 96.1735]}
      zoom={matches.length === 1 ? 13 : 11}
      scrollWheelZoom
      zoomControl
      attributionControl
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'
        url="https://basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png"
      />
      <FitMatchBounds bounds={bounds} count={matches.length} />
      <FocusMatch match={focusedMatch} />
      <MarkerClusterGroup
        chunkedLoading
        iconCreateFunction={createClusterIcon}
        maxClusterRadius={46}
        showCoverageOnHover={false}
        spiderfyOnMaxZoom
      >
        {matches.map((match, index) => {
          const active = match.id === focusedMatchId;
          return (
            <CircleMarker
              center={[match.latitude, match.longitude]}
              eventHandlers={{ click: () => onSelectMatch(match) }}
              key={match.id}
              pathOptions={{
                color: "#f3f5ec",
                fillColor: active ? "#ff6b2c" : "#c9ff32",
                fillOpacity: 1,
                weight: active ? 4 : 3,
              }}
              radius={active ? 18 : 15}
            >
              <Tooltip className="match-map-number" direction="center" permanent>{index + 1}</Tooltip>
              <Popup>
                <div className="match-map-popup">
                  {match.isDemo && <em>DEMO · JOINING DISABLED</em>}
                  <b>{match.title}</b>
                  <span>{match.venue} · {match.area}</span>
                  <small>{match.time}</small>
                </div>
              </Popup>
            </CircleMarker>
          );
        })}
      </MarkerClusterGroup>
    </MapContainer>
  );
}
