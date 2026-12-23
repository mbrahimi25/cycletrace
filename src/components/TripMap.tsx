import { Fragment, useEffect } from 'react'
import { MapContainer, Marker, Polygon, Polyline, Popup, TileLayer, useMap } from 'react-leaflet'
import L from 'leaflet'
import { cellToBoundary, latLngToCell } from 'h3-js'
import type { GpsPoint } from '../types'

function FitRoute({ positions }: { positions: [number, number][] }) {
  const map = useMap()

  useEffect(() => {
    if (positions.length === 1) {
      map.setView(positions[0], 15, { animate: true })
    } else if (positions.length > 1) {
      map.fitBounds(L.latLngBounds(positions), { padding: [48, 48], maxZoom: 16, animate: true })
    }
  }, [map, positions])

  return null
}

export default function TripMap({ routes, showH3 = false, h3Resolution = 9 }: { routes: { trip: { id: number }; points: GpsPoint[] }[]; showH3?: boolean; h3Resolution?: number }) {
  const points = routes.flatMap((route) => route.points)
  const positions = points.map((point) => [point.latitude, point.longitude] as [number, number])
  const center: [number, number] = positions[0] ?? [43.6532, -79.3832]
  const cells = new Map<string, number>()
  if (showH3) {
    for (const point of points) {
      const cell = latLngToCell(point.latitude, point.longitude, h3Resolution)
      cells.set(cell, (cells.get(cell) ?? 0) + 1)
    }
  }

  return (
    <MapContainer center={center} zoom={positions.length ? 13 : 11} scrollWheelZoom className="map-canvas">
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; CARTO'
        url={`https://basemaps.cartocdn.com/rastertiles/light_all/{z}/{x}/{y}.png?key=${import.meta.env.CARTO_BASEMAPS_API_KEY}`}
      />
      {[...cells].map(([cell, count]) => {
        const boundary = cellToBoundary(cell) as [number, number][]
        return <Polygon key={cell} positions={boundary} pathOptions={{ color: '#426b52', weight: 1.5, opacity: 0.85, fillColor: '#72a37a', fillOpacity: 0.28 }}>
          <Popup>{count.toLocaleString()} GPS {count === 1 ? 'point' : 'points'} in this H3 cell<br />Resolution {h3Resolution}</Popup>
        </Polygon>
      })}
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
      {positions.length > 0 && <FitRoute positions={positions} />}
    </MapContainer>
  )
}
