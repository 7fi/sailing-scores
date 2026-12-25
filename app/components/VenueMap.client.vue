<script setup lang="ts">
import 'leaflet/dist/leaflet.css'
import type { CircleMarker, Map as LeafletMap, TileLayer } from 'leaflet'

/**
 * A map with circle markers. The first marker marked `primary` is drawn solid;
 * markers with `to` open that page when clicked. Markers with `fit: false` are drawn but left out
 * of the initial view, e.g. Hawaii on a map of the whole country. Browser only (Leaflet needs the
 * DOM), so the parent reserves the height.
 *
 * ⌘ or Ctrl + scroll zooms (so does a trackpad pinch, which arrives as Ctrl + wheel). A plain
 * scroll keeps scrolling the page and briefly shows how to zoom.
 */
const props = withDefaults(
  defineProps<{
    center: { latitude: number; longitude: number }
    markers: { latitude: number; longitude: number; label: string; to?: string; primary?: boolean; fit?: boolean }[]
    zoom?: number
  }>(),
  { zoom: 12 },
)

const el = ref<HTMLElement>()
let map: LeafletMap | undefined
let layer: CircleMarker[] = []
let tiles: TileLayer[] = []
const { dark } = useTheme()

const zoomKey = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? '⌘' : 'Ctrl'
const hint = ref(false)
let hintTimer: ReturnType<typeof setTimeout> | undefined
// Runs in the capture phase, before Leaflet's own wheel handler on the map container.
function onWheel(e: WheelEvent) {
  if (e.ctrlKey || e.metaKey) return
  e.stopPropagation()
  hint.value = true
  clearTimeout(hintTimer)
  hintTimer = setTimeout(() => (hint.value = false), 1200)
}

function addTiles(L: typeof import('leaflet')) {
  // Esri's gray canvas (light or dark) plus its label layer: no API key, attribution required.
  // OSM's own tile servers block app traffic and CARTO's now want a key.
  const canvas = dark.value ? 'World_Dark_Gray' : 'World_Light_Gray'
  const esri = (part: string) => `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/${canvas}_${part}/MapServer/tile/{z}/{y}/{x}`
  const options = { maxZoom: 19, maxNativeZoom: 16 }
  tiles = [
    L.tileLayer(esri('Base'), {
      ...options,
      attribution: 'Tiles &copy; <a href="https://www.esri.com">Esri</a> &mdash; Esri, HERE, Garmin, &copy; OpenStreetMap contributors',
    }).addTo(map!),
    L.tileLayer(esri('Reference'), options).addTo(map!),
  ]
}

function drawMarkers(L: typeof import('leaflet')) {
  const line = dark.value ? '#96bdee' : '#1d3c66'
  for (const m of layer) m.remove()
  layer = props.markers.map((m) => {
    const marker = L.circleMarker([m.latitude, m.longitude], {
      radius: m.primary ? 8 : 6,
      color: line,
      weight: 2,
      fillColor: m.primary ? line : dark.value ? '#18181a' : '#ffffff',
      fillOpacity: 1,
    })
      .bindTooltip(m.label, { direction: 'top', offset: [0, -6] })
      .addTo(map!)
    if (m.to) marker.on('click', () => navigateTo(m.to!))
    return marker
  })
}

async function draw() {
  const L = await import('leaflet')
  if (!el.value) return
  if (!map) {
    map = L.map(el.value).setView([props.center.latitude, props.center.longitude], props.zoom)
    addTiles(L)
  }
  drawMarkers(L)
  const points: [number, number][] = [
    [props.center.latitude, props.center.longitude],
    ...props.markers.filter((m) => m.fit !== false).map((m): [number, number] => [m.latitude, m.longitude]),
  ]
  if (points.length > 2) map.fitBounds(L.latLngBounds(points), { padding: [24, 24], maxZoom: props.zoom })
  else map.setView([props.center.latitude, props.center.longitude], props.zoom)
}

onMounted(draw)
watch(() => [props.center, props.markers], draw, { deep: true })
// A new theme only swaps the tiles and marker colors, so the visitor's pan and zoom stay.
watch(dark, async () => {
  const L = await import('leaflet')
  if (!map) return
  for (const t of tiles) t.remove()
  addTiles(L)
  drawMarkers(L)
})
onBeforeUnmount(() => {
  clearTimeout(hintTimer)
  map?.remove()
})
</script>

<template>
  <div class="relative size-full" @wheel.capture.passive="onWheel">
    <div ref="el" class="size-full" role="region" aria-label="Map" />
    <div
      class="pointer-events-none absolute inset-0 z-[1001] flex items-center justify-center bg-black/50 text-sm font-medium text-white transition-opacity duration-200"
      :class="hint ? 'opacity-100' : 'opacity-0'"
      aria-hidden="true"
    >
      Use {{ zoomKey }} + scroll to zoom the map
    </div>
  </div>
</template>
