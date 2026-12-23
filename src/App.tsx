import { useCallback, useEffect, useMemo, useState } from 'react'
import TripMap from './components/TripMap'
import { isSupabaseConfigured, supabase } from './lib/supabase'
import { formatDate, isValidCoordinate } from './types'
import type { GpsPoint, Trip } from './types'

const PAGE_SIZE = 1000

function formatDuration(milliseconds: number): string {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  return hours > 0
    ? `${hours}h ${minutes}m ${seconds}s`
    : `${minutes}m ${seconds}s`
}

async function fetchAllPoints(tripId: number): Promise<GpsPoint[]> {
  if (!supabase) throw new Error('Supabase is not configured.')
  const rows: GpsPoint[] = []
  let from = 0

  while (true) {
    const { data, error } = await supabase
      .from('gps_points')
      .select('id, trip_id, timestamp, latitude, longitude, speed')
      .eq('trip_id', tripId)
      .order('timestamp', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + PAGE_SIZE - 1)

    if (error) throw error
    const page = (data ?? []) as GpsPoint[]
    rows.push(...page)
    if (page.length < PAGE_SIZE) return rows
    from += PAGE_SIZE
  }
}

function downloadGeoJson(trip: Trip, points: GpsPoint[]) {
  const coordinates = points.map(({ longitude, latitude }) => [longitude, latitude])
  const geometry = coordinates.length > 1
    ? { type: 'LineString', coordinates }
    : coordinates.length === 1
      ? { type: 'Point', coordinates: coordinates[0] }
      : null

  const geoJson = {
    type: 'FeatureCollection',
    features: geometry ? [{
      type: 'Feature',
      properties: {
        trip_id: trip.id,
        start_time: trip.start_time,
        point_count: points.length,
        timestamps: points.map((point) => point.timestamp),
        speeds: points.map((point) => point.speed),
      },
      geometry,
    }] : [],
  }

  const blob = new Blob([JSON.stringify(geoJson, null, 2)], { type: 'application/geo+json' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `trip-${trip.id}.geojson`
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}

export default function App() {
  const [trips, setTrips] = useState<Trip[]>([])
  const [selectedTripIds, setSelectedTripIds] = useState<number[]>([])
  const [points, setPoints] = useState<GpsPoint[]>([])
  const [tripsLoading, setTripsLoading] = useState(true)
  const [pointsLoading, setPointsLoading] = useState(false)
  const [tripsError, setTripsError] = useState<string | null>(null)
  const [pointsError, setPointsError] = useState<string | null>(null)
  const [showH3, setShowH3] = useState(false)
  const [h3Resolution, setH3Resolution] = useState(9)
  const [showEmptyH3, setShowEmptyH3] = useState(false)

  const loadTrips = useCallback(async () => {
    if (!supabase) {
      setTripsLoading(false)
      return
    }
    setTripsLoading(true)
    setTripsError(null)
    const { data, error } = await supabase
      .from('trips')
      .select('id, start_time')
      .order('start_time', { ascending: false })
      .order('id', { ascending: false })

    if (error) {
      setTripsError(error.message)
      setTrips([])
      setSelectedTripIds([])
    } else {
      const results = (data ?? []) as Trip[]
      setTrips(results)
      setSelectedTripIds((current) => {
        const next = current.filter((id) => results.some((trip) => trip.id === id))
        const chosen = next.length ? next : results.slice(0, 1).map((trip) => trip.id)
        return chosen
      })
    }
    setTripsLoading(false)
  }, [])

  useEffect(() => { void loadTrips() }, [loadTrips])

  useEffect(() => {
    let cancelled = false
    setPoints([])
    setPointsError(null)
    if (selectedTripIds.length === 0) {
      setPointsLoading(false)
      return () => { cancelled = true }
    }
    setPointsLoading(true)
    void Promise.all(selectedTripIds.map((tripId) => fetchAllPoints(tripId))).then((results) => {
      if (!cancelled) setPoints(results.flat())
    }).catch((error: unknown) => {
      if (!cancelled) setPointsError(error instanceof Error ? error.message : 'Could not load GPS points.')
    }).finally(() => {
      if (!cancelled) setPointsLoading(false)
    })
    return () => { cancelled = true }
  }, [selectedTripIds])

  const selectedTrip = trips.find((trip) => trip.id === selectedTripIds[0]) ?? null
  const selectedTrips = trips.filter((trip) => selectedTripIds.includes(trip.id))
  const validPoints = useMemo(() => points.filter(isValidCoordinate), [points])
  const routes = selectedTrips.map((trip) => ({ trip, points: validPoints.filter((point) => point.trip_id === trip.id) }))
  const invalidPointCount = points.length - validPoints.length
  const averageSpeedKmh = useMemo(() => {
    const speeds = points
      .map((point) => point.speed)
      .filter((speed): speed is number => speed !== null && Number.isFinite(speed) && speed >= 0)
    return speeds.length > 0
      ? speeds.reduce((total, speed) => total + speed, 0) / speeds.length * 3.6
      : null
  }, [points])
  const tripDuration = useMemo(() => {
    const timestamps = points
      .map((point) => new Date(point.timestamp).getTime())
      .filter(Number.isFinite)
    if (timestamps.length < 2) return null
    return Math.max(...timestamps) - Math.min(...timestamps)
  }, [points])

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#home" aria-label="Cycletrace home">
          <span>Cycletrace - By Mohamed Brahimi</span>
        </a>

        <a className="brand" href="https://github.com/mbrahimi25/cycletrace" aria-label="Cycletrace home">
          <span>GitHub Repo Link</span>
        </a>

      </header>

      <section className="workspace" aria-label="Trip map and trip controls">
        <aside className="trip-panel">
          <div className="panel-heading">
            <div>
              <h2>Ride history</h2>
            </div>
            <span className="trip-count">{trips.length.toString().padStart(2, '0')} TRIPS</span>
          </div>

          <label className="field-label">SELECT RIDES TO MAP</label>
          {tripsLoading ? (
            <div className="state-card" role="status"><span className="spinner" /> Loading your trips…</div>
          ) : !isSupabaseConfigured ? (
            <div className="state-card state-error" role="status">
              <strong>Connect Supabase</strong><span>Copy .env.example to .env.local, add your project URL and publishable key, then restart the app.</span>
            </div>
          ) : tripsError ? (
            <div className="state-card state-error" role="alert">
              <strong>Couldn’t load trips</strong><span>{tripsError}</span>
              <button className="text-button" onClick={() => void loadTrips()}>Try again ↗</button>
            </div>
          ) : trips.length === 0 ? (
            <div className="state-card"><strong>No rides yet</strong><span>Trips will show up here after your first ride is recorded.</span></div>
          ) : (
            <>
            <div className="trip-picker-heading">
              <span>{selectedTripIds.length} of {trips.length} selected</span>
              <button className="text-button" type="button" onClick={() => setSelectedTripIds(selectedTripIds.length === trips.length ? [] : trips.map((trip) => trip.id))}>
                {selectedTripIds.length === trips.length ? 'Deselect all' : 'Select all'}
              </button>
            </div>
            <div className="trip-picker" aria-label="Select rides to map">
              {trips.map((trip) => <label className="trip-option" key={trip.id}>
                <input type="checkbox" checked={selectedTripIds.includes(trip.id)} onChange={(event) => {
                  const next = event.target.checked ? [...selectedTripIds, trip.id] : selectedTripIds.filter((id) => id !== trip.id)
                  setSelectedTripIds(next)
                }} />
                <span>{formatDate(trip.start_time)} · Ride #{trip.id}</span>
              </label>)}
            </div>
            </>
          )}

          {selectedTrip && !tripsError && (
            <>
              <div className="selected-trip">
                <p className="eyebrow">{selectedTrips.length > 1 ? `CURRENTLY EXPLORING · ${selectedTrips.length} RIDES` : 'CURRENTLY EXPLORING'}</p>
                {selectedTrips.length === 1 ? <>
                  <p className="selected-date">{formatDate(selectedTrip.start_time)}</p>
                  <p className="selected-id">RIDE #{selectedTrip.id}</p>
                </> : <div className="selected-rides">
                  {selectedTrips.map((trip) => <p className="selected-id" key={trip.id}>{formatDate(trip.start_time)} · RIDE #{trip.id}</p>)}
                </div>}
              </div>
              <div className="trip-stats">
                <div><span>GPS POINTS</span><strong>{validPoints.length.toLocaleString()}</strong></div>
                <div><span>ROUTE</span><strong>{validPoints.length > 1 ? 'Mapped' : validPoints.length === 1 ? '1 location' : '—'}</strong></div>
              </div>
              <div className="trip-summary" aria-live="polite">
                <div><span>AVERAGE SPEED</span><strong>{pointsLoading ? 'Loading…' : averageSpeedKmh === null ? '—' : `${averageSpeedKmh.toFixed(1)} km/h`}</strong></div>
                <div><span>TRIP DURATION</span><strong>{pointsLoading ? 'Loading…' : tripDuration === null ? '—' : formatDuration(tripDuration)}</strong></div>
              </div>
              <button
                className="export-button"
                onClick={() => downloadGeoJson(selectedTrip, validPoints)}
                disabled={pointsLoading || validPoints.length === 0}
                title={validPoints.length === 0 ? 'There are no valid GPS points to export' : 'Download this trip as GeoJSON'}
              >
                <span aria-hidden="true">⇩</span> Export GeoJSON
              </button>
            </>
          )}

        </aside>

        <div className="map-panel">
          <div className="map-topline">
            <span><span className="map-dot" /> {pointsLoading ? 'FETCHING ROUTE' : validPoints.length > 0 ? 'ROUTE PREVIEW' : 'MAP VIEW'}</span>
            {selectedTrip && <span>{validPoints.length.toLocaleString()} {validPoints.length === 1 ? 'POINT' : 'POINTS'}</span>}
          </div>
          <div className="map-frame">
            <TripMap routes={routes} showH3={showH3} showEmptyH3={showEmptyH3} h3Resolution={h3Resolution} />
            {!isSupabaseConfigured && (
              <div className="map-empty"><span className="map-empty-mark">⌁</span><strong>Connect Supabase to begin.</strong><span>Add your project URL and publishable key to .env.local.</span></div>
            )}
            {isSupabaseConfigured && !tripsLoading && !tripsError && trips.length === 0 && (
              <div className="map-empty"><span className="map-empty-mark">⌁</span><strong>Your map starts here.</strong><span>Record a ride to see your first route.</span></div>
            )}
            {selectedTripIds.length > 0 && !pointsLoading && !pointsError && points.length === 0 && (
              <div className="map-empty"><span className="map-empty-mark">⌁</span><strong>No GPS points yet.</strong><span>This trip doesn’t have a recorded route.</span></div>
            )}
            {selectedTrip && !pointsLoading && !pointsError && points.length > 0 && validPoints.length === 0 && (
              <div className="map-empty"><span className="map-empty-mark">⌁</span><strong>No mappable coordinates.</strong><span>The recorded locations are outside the valid latitude and longitude ranges.</span></div>
            )}
            {selectedTripIds.length > 0 && pointsLoading && <div className="map-message" role="status"><span className="spinner" /> Loading routes…</div>}
            {selectedTrip && pointsError && <div className="map-message state-error" role="alert"><strong>Couldn’t load route</strong><span>{pointsError}</span></div>}
            {invalidPointCount > 0 && validPoints.length > 0 && <div className="map-warning" role="status">{invalidPointCount} invalid {invalidPointCount === 1 ? 'location was' : 'locations were'} skipped.</div>}
          </div>
          <div className="map-caption"><span>GPS TRACE <i>·</i> {validPoints.length.toLocaleString()} LOCATIONS</span><div className="map-tools">
            {showH3 && <label className="resolution-control" htmlFor="h3-resolution">H3 RES {h3Resolution}<input id="h3-resolution" type="range" min="7" max="11" value={h3Resolution} onChange={(event) => setH3Resolution(Number(event.target.value))} aria-label={`H3 resolution ${h3Resolution}`} /></label>}
            {showH3 && <label className="empty-h3-control"><input type="checkbox" checked={showEmptyH3} onChange={(event) => setShowEmptyH3(event.target.checked)} /> SHOW EMPTY CELLS</label>}
            <button className={`h3-toggle${showH3 ? ' active' : ''}`} type="button" aria-pressed={showH3} onClick={() => setShowH3((enabled) => !enabled)}>H3 CELLS {showH3 ? 'ON' : 'OFF'}</button>
          </div></div>
        </div>
      </section>
    </main>
  )
}
