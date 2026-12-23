import { Fragment, useEffect, useMemo, useState } from 'react'
import { MapContainer, Marker, Polygon, Polyline, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet'
import L from 'leaflet'
import { cellToBoundary, latLngToCell, polygonToCells } from 'h3-js'
import type { GpsPoint } from '../types'

function FitRoute({ positions, positionsKey }: { positions: [number, number][]; positionsKey: string }) {
  const map = useMap()

  useEffect(() => {
    if (positions.length === 1) {
      map.setView(positions[0], 15, { animate: true })
    } else if (positions.length > 1) {
      map.fitBounds(L.latLngBounds(positions), { padding: [48, 48], maxZoom: 16, animate: true })
    }
  }, [map, positionsKey])

  return null
}

function VisibleBounds({ onBoundsChange }: { onBoundsChange: (bounds: L.LatLngBounds) => void }) {
  const map = useMapEvents({ moveend: () => onBoundsChange(map.getBounds()), zoomend: () => onBoundsChange(map.getBounds()) })
  useEffect(() => { onBoundsChange(map.getBounds()) }, [map, onBoundsChange])
  return null
}

function EmptyCellsZoomLimit({ active, resolution }: { active: boolean; resolution: number }) {
  const map = useMap()

  useEffect(() => {
    map.setMinZoom(active ? 12 + (resolution - 9) * 2 : 0)
  }, [active, map, resolution])

  return null
}

export default function TripMap({ routes, showH3 = false, showEmptyH3 = false, h3Resolution = 9 }: { routes: { trip: { id: number }; points: GpsPoint[] }[]; showH3?: boolean; showEmptyH3?: boolean; h3Resolution?: number }) {
  const [visibleBounds, setVisibleBounds] = useState<L.LatLngBounds | null>(null)
  const points = useMemo(() => routes.flatMap((route) => route.points), [routes])
  const positions = useMemo(() => points.map((point) => [point.latitude, point.longitude] as [number, number]), [points])
  const positionsKey = points.map((point) => `${point.latitude},${point.longitude}`).join(';')
  const center: [number, number] = positions[0] ?? [43.6532, -79.3832]
  const cells = new Map<string, number>()
  if (showH3) {
    for (const point of points) {
      const cell = latLngToCell(point.latitude, point.longitude, h3Resolution)
      cells.set(cell, (cells.get(cell) ?? 0) + 1)
    }
  }
  const cellColor = (count: number) => count >= 1800 ? '#315d43' : count >= 600 ? '#4d8059' : count >= 120 ? '#72a37a' : count >= 30 ? '#a9c6a4' : '#dce9d5'
  const emptyCellBoundaries = showH3 && showEmptyH3 && visibleBounds
    ? polygonToCells([[
      [visibleBounds.getWest(), visibleBounds.getSouth()],
      [visibleBounds.getEast(), visibleBounds.getSouth()],
      [visibleBounds.getEast(), visibleBounds.getNorth()],
      [visibleBounds.getWest(), visibleBounds.getNorth()],
      [visibleBounds.getWest(), visibleBounds.getSouth()],
    ]], h3Resolution, true).filter((cell) => !cells.has(cell)).map((cell) => cellToBoundary(cell) as [number, number][])
    : []

  return (
    <MapContainer center={center} zoom={positions.length ? 13 : 11} scrollWheelZoom className="map-canvas">
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; CARTO'
        url={`https://basemaps.cartocdn.com/rastertiles/light_all/{z}/{x}/{y}.png?key=${import.meta.env.CARTO_BASEMAPS_API_KEY}`}
      />
      <EmptyCellsZoomLimit active={showH3 && showEmptyH3} resolution={h3Resolution} />
      {showH3 && showEmptyH3 && <VisibleBounds onBoundsChange={setVisibleBounds} />}
      {emptyCellBoundaries.length > 0 && <Polygon positions={emptyCellBoundaries} pathOptions={{ color: '#426b52', weight: 1, opacity: 0.45, fillOpacity: 0, interactive: false }} />}
      {[...cells].map(([cell, count]) => {
        const boundary = cellToBoundary(cell) as [number, number][]
        return <Polygon key={cell} positions={boundary} pathOptions={{ color: '#426b52', weight: 1.5, opacity: 0.85, fillColor: cellColor(count), fillOpacity: 0.8 }}>
          <Popup>{count.toLocaleString()} GPS {count === 1 ? 'point' : 'points'} in this H3 cell<br />Resolution {h3Resolution}</Popup>
        </Polygon>
      })}
      {showH3 && <div className="h3-legend" aria-label="GPS points per H3 cell">
        <strong>GPS POINTS / CELL</strong>
        {[['#dce9d5', '1–29 (under 30 sec)'], ['#a9c6a4', '30–119 (30 sec–2 min)'], ['#72a37a', '120–599 (2–10 min)'], ['#4d8059', '600–1,799 (10–30 min)'], ['#315d43', '1,800+ (30+ min)']].map(([color, label]) => <span key={label}><i style={{ backgroundColor: color }} />{label}</span>)}
      </div>}
      {!showH3 && routes.map((route, index) => {
        const routePositions = route.points.map((point) => [point.latitude, point.longitude] as [number, number])
        const color = ['#d64a3b', '#2877a8', '#8a5aa8', '#bd7726', '#26866d', '#cb4f8b'][index % 6]
        const startIcon = L.divIcon({ className: 'route-pin', html: `<span style="background:${color}"></span>`, iconSize: [18, 18], iconAnchor: [9, 9] })
        const endIcon = L.divIcon({ className: 'route-pin route-pin-end', html: `<span style="background:${color}"></span>`, iconSize: [18, 18], iconAnchor: [9, 9] })
        return <Fragment key={route.trip.id}>
          {routePositions.length > 1 && <Polyline positions={routePositions} pathOptions={{ color, weight: 4, opacity: 0.85 }}><Popup>Ride #{route.trip.id}</Popup></Polyline>}
          {routePositions.length > 0 && <Marker position={routePositions[0]} icon={startIcon}><Popup>Ride #{route.trip.id} · start</Popup></Marker>}
          {routePositions.length > 1 && <Marker position={routePositions[routePositions.length - 1]} icon={endIcon}><Popup>Ride #{route.trip.id} · finish</Popup></Marker>}
        </Fragment>
      })}
      {positions.length > 0 && <FitRoute positions={positions} positionsKey={positionsKey} />}
    </MapContainer>
  )
}
