"use client";

import { useEffect, useMemo } from "react";
import { CircleMarker, MapContainer, Popup, TileLayer, Tooltip, useMap } from "react-leaflet";
import MarkerClusterGroup from "react-leaflet-cluster";
import L from "leaflet";

export type InteractiveMatchMapItem = {
  id: string;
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
  onOpenMatch: (match: InteractiveMatchMapItem) => void;
  className?: string;
  openMatchLabel: string;
};

function createClusterIcon(cluster: L.MarkerCluster) {
  const count = cluster.getChildCount();
  return L.divIcon({
    className: "match-cluster-icon",
    html: `<span>${count}</span>`,
    iconSize: L.point(50, 50, true),
  });
}

function FitMatchBounds({ bounds, count }: { bounds: [number, number][]; count: number }) {
  const map = useMap();

  useEffect(() => {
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
    if (!match) return;
    map.flyTo([match.latitude, match.longitude], Math.max(map.getZoom(), 13), { duration: 0.45 });
  }, [map, match]);

  return null;
}

export default function InteractiveMatchMap({ matches, focusedMatchId, onSelectMatch, onOpenMatch, className, openMatchLabel }: InteractiveMatchMapProps) {
  const bounds = useMemo<[number, number][]>(
    () => matches.map((match) => [match.latitude, match.longitude] as [number, number]),
    [matches],
  );
  const focusedMatch = matches.find((match) => match.id === focusedMatchId) ?? null;

  return (
    <MapContainer className={className} bounds={bounds} scrollWheelZoom zoomControl attributionControl>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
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
                  <b>{match.title}</b>
                  <span>{match.venue} · {match.area}</span>
                  <small>{match.time}</small>
                  <button type="button" onClick={(event) => { event.stopPropagation(); onOpenMatch(match); }}>{openMatchLabel} →</button>
                </div>
              </Popup>
            </CircleMarker>
          );
        })}
      </MarkerClusterGroup>
    </MapContainer>
  );
}
