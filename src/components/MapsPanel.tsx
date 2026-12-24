import {
  AdvancedMarker,
  APIProvider,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { useCallback, useEffect, useRef, useState } from 'react';
import { buildTrackFromLatLng, type LatLngPoint, type TrackData } from '../sim/track';
import type { RoadKindKey } from '../sim/types';
import { CloseIconSvg, MapPinIconSvg, SearchIconSvg } from './Icons';

interface LatLng {
  lat: number;
  lng: number;
}

interface SearchHit {
  id: string;
  name: string;
  address: string;
  location: LatLng;
}

interface PresetCourse {
  id: string;
  label: string;
  shortLabel: string;
  subtitle: string;
  roadKind: RoadKindKey;
  origin: string;
  destination: string;
  intermediates: string[];
  forceClosed: boolean;
  avoidTolls?: boolean;
  avoidHighways?: boolean;
}

interface LoadedRouteData {
  name: string;
  subtitle: string;
  roadKind: RoadKindKey;
  distanceKm: number;
  durationMin: number;
  coords: LatLngPoint[];
  elevations?: number[];
  elevSpanM: number;
  forceClosed: boolean;
}

interface MapsPanelProps {
  onClose: () => void;
  onLoadTrack: (track: TrackData) => void;
}

const DEFAULT_CENTER: LatLng = { lat: 35.6762, lng: 139.75 };
const ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];

/**
 * Live preset course definitions resolved purely through Google Maps Routes & Elevation APIs.
 * Zero hardcoded coordinates — Google Maps returns the live road geometry, curves, and elevation.
 */
const EXPRESSWAY_PRESETS: readonly PresetCourse[] = [
  {
    id: 'shuto-c1',
    label: '首都高速都心環状線 (C1)',
    shortLabel: '首都高C1',
    subtitle: '都心環状線・実道路閉ループ',
    roadKind: 'expressway',
    origin: '竹橋JCT, 東京',
    destination: '竹橋JCT, 東京',
    intermediates: ['谷町JCT, 東京', '浜崎橋JCT, 東京', '銀座出口, 東京', '江戸橋JCT, 東京'],
    forceClosed: true,
    avoidTolls: false,
    avoidHighways: false,
  },
  {
    id: 'shuto-wangan',
    label: '首都高速湾岸線',
    shortLabel: '湾岸線',
    subtitle: 'お台場〜有明〜葛西 高速区間',
    roadKind: 'expressway',
    origin: '東京港トンネル, 東京',
    destination: '舞浜, 千葉',
    intermediates: ['お台場, 東京', '有明JCT, 東京', '葛西JCT, 東京'],
    forceClosed: false,
    avoidTolls: false,
    avoidHighways: false,
  },
  {
    id: 'hanshin-c1',
    label: '阪神高速1号環状線',
    shortLabel: '阪神環状',
    subtitle: '大阪都心環状線・実道路閉ループ',
    roadKind: 'expressway',
    origin: '梅田出口, 大阪',
    destination: '梅田出口, 大阪',
    intermediates: ['本町, 大阪市中央区', 'なんば, 大阪', '夕陽丘, 大阪', '長堀橋, 大阪'],
    forceClosed: true,
    avoidTolls: false,
    avoidHighways: false,
  },
  {
    id: 'tomei-ebina',
    label: '東名高速 海老名→横浜青葉',
    shortLabel: '東名高速',
    subtitle: '幹線高速カーブ区間',
    roadKind: 'expressway',
    origin: '海老名サービスエリア',
    destination: '横浜青葉IC',
    intermediates: ['横浜町田IC'],
    forceClosed: false,
    avoidTolls: false,
    avoidHighways: false,
  },
  {
    id: 'irohazaka',
    label: '日光いろは坂',
    shortLabel: 'いろは坂',
    subtitle: '連続ヘアピン山岳ワインディング',
    roadKind: 'expressway',
    origin: '第二いろは坂, 日光市',
    destination: '中禅寺湖, 日光市',
    intermediates: ['明智平ロープウェイ, 日光市'],
    forceClosed: false,
    avoidTolls: true,
    avoidHighways: true,
  },
] as const;

const LOCAL_PRESETS: readonly PresetCourse[] = [
  {
    id: 'omotesando-shibuya',
    label: '表参道〜渋谷 一般道',
    shortLabel: '表参道〜渋谷',
    subtitle: '歩道・信号・商業地区の市街地幹線',
    roadKind: 'local',
    origin: '表参道駅, 東京',
    destination: '渋谷スクランブル交差点, 東京',
    intermediates: ['青山学院大学, 東京'],
    forceClosed: false,
    avoidTolls: true,
    avoidHighways: true,
  },
  {
    id: 'ginza-chuo',
    label: '銀座中央通り 一般道',
    shortLabel: '銀座中央通り',
    subtitle: '新橋〜銀座〜日本橋の平坦大通り',
    roadKind: 'local',
    origin: '新橋駅, 東京',
    destination: '日本橋, 東京',
    intermediates: ['銀座四丁目交差点, 東京', '京橋, 東京'],
    forceClosed: false,
    avoidTolls: true,
    avoidHighways: true,
  },
  {
    id: 'minatomirai',
    label: '横浜みなとみらい 一般道',
    shortLabel: 'みなとみらい',
    subtitle: '桜木町〜赤レンガ〜山下公園',
    roadKind: 'local',
    origin: '桜木町駅, 横浜',
    destination: '山下公園, 横浜',
    intermediates: ['横浜赤レンガ倉庫, 横浜'],
    forceClosed: false,
    avoidTolls: true,
    avoidHighways: true,
  },
  {
    id: 'midosuji',
    label: '大阪 御堂筋 一般道',
    shortLabel: '御堂筋',
    subtitle: '梅田〜本町〜なんばの南北幹線',
    roadKind: 'local',
    origin: '梅田駅, 大阪',
    destination: 'なんば駅, 大阪',
    intermediates: ['本町駅, 大阪', '心斎橋駅, 大阪'],
    forceClosed: false,
    avoidTolls: true,
    avoidHighways: true,
  },
] as const;

function isQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('OverQuota') ||
    msg.includes('QuotaExceeded')
  );
}

function reportQuotaExceeded() {
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
}

function TrafficOverlay({ enabled }: { enabled: boolean }) {
  const map = useMap();
  const layerRef = useRef<google.maps.TrafficLayer | null>(null);

  useEffect(() => {
    if (!map) return;
    if (!layerRef.current) {
      layerRef.current = new google.maps.TrafficLayer();
    }
    layerRef.current.setMap(enabled ? map : null);
    return () => {
      layerRef.current?.setMap(null);
    };
  }, [map, enabled]);

  return null;
}

interface RouteControllerProps {
  requestId: number;
  originSpec: string | LatLng | null;
  destSpec: string | LatLng | null;
  intermediates: string[];
  routeName: string;
  routeSubtitle: string;
  roadKind: RoadKindKey;
  forceClosed: boolean;
  avoidTolls: boolean;
  avoidHighways: boolean;
  onLoaded: (data: LoadedRouteData | null) => void;
  onBusy: (busy: boolean) => void;
  onError: (msg: string) => void;
}

function RoutePolylineController({
  requestId,
  originSpec,
  destSpec,
  intermediates,
  routeName,
  routeSubtitle,
  roadKind,
  forceClosed,
  avoidTolls,
  avoidHighways,
  onLoaded,
  onBusy,
  onError,
}: RouteControllerProps) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const elevationLib = useMapsLibrary('elevation');
  const polyRef = useRef<google.maps.Polyline | null>(null);
  const inFlightRef = useRef(false);
  const reqOriginRef = useRef<string | LatLng | null>(null);
  const reqDestRef = useRef<string | LatLng | null>(null);
  const reqInterRef = useRef<string[]>([]);

  reqOriginRef.current = originSpec;
  reqDestRef.current = destSpec;
  reqInterRef.current = intermediates;

  useEffect(() => {
    if (requestId === 0 || !map || !routesLib) return;
    const orig = reqOriginRef.current;
    const dest = reqDestRef.current;
    if (!orig || !dest) return;
    if (inFlightRef.current) return;

    inFlightRef.current = true;
    onBusy(true);
    onError('');
    let cancelled = false;

    const run = async () => {
      try {
        const res = await routesLib.Route.computeRoutes({
          origin: orig,
          destination: dest,
          intermediates: reqInterRef.current.map((loc) => ({
            location: loc,
            via: true,
          })),
          travelMode: google.maps.TravelMode.DRIVING,
          routingPreference: google.maps.routes.RoutingPreference.TRAFFIC_AWARE,
          polylineQuality: google.maps.routes.PolylineQuality.HIGH_QUALITY,
          computeAlternativeRoutes: false,
          routeModifiers: {
            avoidTolls,
            avoidHighways,
          },
          language: 'ja',
          region: 'JP',
          internalUsageAttributionIds: ATTRIBUTION_IDS,
          fields: ['path', 'distanceMeters', 'durationMillis'],
        });

        if (cancelled) return;
        const route = res?.routes?.[0];
        const rawPath = route?.path ?? [];
        if (!route || rawPath.length < 3) {
          onLoaded(null);
          onError('この区間の道路線形を取得できませんでした。別の地点をお試しください。');
          return;
        }

        if (polyRef.current) polyRef.current.setMap(null);
        polyRef.current = new google.maps.Polyline({
          path: rawPath,
          geodesic: true,
          strokeColor: roadKind === 'local' ? '#10b981' : '#38bdf8',
          strokeOpacity: 0.95,
          strokeWeight: 5,
          map,
        });

        const bounds = new google.maps.LatLngBounds();
        const coords: LatLngPoint[] = [];
        for (let i = 0; i < rawPath.length; i++) {
          const p = rawPath[i];
          const lat = p.lat;
          const lng = p.lng;
          coords.push({ lat, lng });
          bounds.extend({ lat, lng });
        }
        map.fitBounds(bounds, 36);

        // Sample real terrain elevation via Google Maps ElevationService (optional graceful fallback)
        let elevations: number[] | undefined;
        let elevSpanM = 0;
        if (elevationLib && coords.length >= 2) {
          try {
            const maxReqPts = 48;
            const stride = Math.max(1, Math.ceil(coords.length / maxReqPts));
            const pathSample: google.maps.LatLngLiteral[] = [];
            for (let i = 0; i < coords.length; i += stride) {
              pathSample.push({ lat: coords[i].lat, lng: coords[i].lng });
            }
            const last = coords[coords.length - 1];
            const prev = pathSample[pathSample.length - 1];
            if (prev.lat !== last.lat || prev.lng !== last.lng) {
              pathSample.push({ lat: last.lat, lng: last.lng });
            }
            const elevator = new elevationLib.ElevationService();
            const elevRes = await elevator.getElevationAlongPath({
              path: pathSample,
              samples: 80,
            });
            if (!cancelled && elevRes?.results && elevRes.results.length >= 2) {
              const rawElev = elevRes.results.map((r) => r.elevation);
              let minE = Infinity;
              let maxE = -Infinity;
              for (const e of rawElev) {
                if (e < minE) minE = e;
                if (e > maxE) maxE = e;
              }
              elevSpanM = Math.max(0, Math.round(maxE - minE));
              // Resample elevations to match coords.length 1:1
              elevations = coords.map((_, i) => {
                const t = coords.length > 1 ? i / (coords.length - 1) : 0;
                const fi = t * (rawElev.length - 1);
                const i0 = Math.floor(fi);
                const i1 = Math.min(rawElev.length - 1, i0 + 1);
                const frac = fi - i0;
                return rawElev[i0] * (1 - frac) + rawElev[i1] * frac;
              });
            }
          } catch {
            // Gracefully continue without elevation if Elevation API is blocked or over quota
            elevations = undefined;
            elevSpanM = 0;
          }
        }

        if (cancelled) return;
        const distKm = typeof route.distanceMeters === 'number' ? route.distanceMeters / 1000 : 0;
        const durMin = typeof route.durationMillis === 'number' ? route.durationMillis / 60000 : 0;

        onLoaded({
          name: routeName,
          subtitle: routeSubtitle,
          roadKind,
          distanceKm: Math.round(distKm * 10) / 10,
          durationMin: Math.max(1, Math.round(durMin)),
          coords,
          elevations,
          elevSpanM,
          forceClosed,
        });
      } catch (err) {
        if (cancelled) return;
        if (isQuotaError(err)) {
          reportQuotaExceeded();
          onError('Google Maps APIの利用上限に達しました。');
        } else {
          onError('道路データの取得に失敗しました。地点名を変更してお試しください。');
        }
        onLoaded(null);
      } finally {
        inFlightRef.current = false;
        if (!cancelled) onBusy(false);
      }
    };

    run();
    return () => {
      cancelled = true;
    };
  }, [
    requestId,
    map,
    routesLib,
    elevationLib,
    avoidTolls,
    avoidHighways,
    roadKind,
    routeName,
    routeSubtitle,
    forceClosed,
    onLoaded,
    onBusy,
    onError,
  ]);

  useEffect(() => {
    return () => {
      polyRef.current?.setMap(null);
    };
  }, []);

  return null;
}

function PlacesSearchBar({
  onSelectPlace,
  onError,
}: {
  onSelectPlace: (hit: SearchHit) => void;
  onError: (msg: string) => void;
}) {
  const placesLib = useMapsLibrary('places');
  const map = useMap();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchHit[]>([]);
  const [busy, setBusy] = useState(false);

  const handleSearch = useCallback(async () => {
    const trimmed = query.trim();
    if (!trimmed || !placesLib || busy) return;
    setBusy(true);
    onError('');
    try {
      const { places } = await placesLib.Place.searchByText({
        textQuery: trimmed,
        fields: ['id', 'displayName', 'formattedAddress', 'location'],
        maxResultCount: 5,
        language: 'ja',
        region: 'JP',
      });
      const mapped: SearchHit[] = (places ?? [])
        .map((p) => {
          const loc = p.location;
          if (!loc) return null;
          return {
            id: p.id || String(Math.random()),
            name: p.displayName || '地点',
            address: p.formattedAddress || '',
            location: { lat: loc.lat(), lng: loc.lng() },
          };
        })
        .filter((x): x is SearchHit => x !== null);
      setResults(mapped);
      if (mapped.length === 0) {
        onError('一致する場所が見つかりませんでした。');
      } else if (map) {
        map.panTo(mapped[0].location);
        map.setZoom(13);
      }
    } catch (err) {
      if (isQuotaError(err)) {
        reportQuotaExceeded();
        onError('Google Maps APIの利用上限に達しました。');
      } else {
        onError('場所検索に失敗しました。');
      }
      setResults([]);
    } finally {
      setBusy(false);
    }
  }, [query, placesLib, busy, map, onError]);

  return (
    <div className="space-y-1.5">
      <div className="flex gap-1.5">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') handleSearch();
          }}
          placeholder="任意の場所を検索 (例: 首都高速, 渋谷, 横浜ベイブリッジ)"
          className="flex-1 px-2.5 py-1.5 rounded-md bg-slate-950/90 border border-slate-700/80 text-xs text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-sky-400"
        />
        <button
          type="button"
          onClick={handleSearch}
          disabled={busy || !placesLib}
          className="px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-sky-200 border border-slate-600/70 font-bold text-xs flex items-center gap-1 cursor-pointer shrink-0"
        >
          <SearchIconSvg className="w-3.5 h-3.5" />
          <span>検索</span>
        </button>
      </div>
      {results.length > 0 && (
        <div className="max-h-28 overflow-y-auto rounded-md border border-slate-700/80 bg-slate-950/95 divide-y divide-slate-800/90">
          {results.map((hit) => (
            <button
              key={hit.id}
              type="button"
              onClick={() => {
                onSelectPlace(hit);
                setResults([]);
                map?.panTo(hit.location);
              }}
              className="w-full text-left px-2.5 py-1.5 hover:bg-slate-800/90 transition cursor-pointer"
            >
              <div className="text-xs font-bold text-slate-100">{hit.name}</div>
              {hit.address && <div className="text-[10px] text-slate-400 truncate">{hit.address}</div>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function MapsPanel({ onClose, onLoadTrack }: MapsPanelProps) {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
  const [mapTypeId, setMapTypeId] = useState<'roadmap' | 'satellite'>('roadmap');
  const [showTraffic, setShowTraffic] = useState(true);
  const [roadKind, setRoadKind] = useState<RoadKindKey>('expressway');
  const [avoidTolls, setAvoidTolls] = useState(false);
  const [avoidHighways, setAvoidHighways] = useState(false);

  // Route selection state
  const [activePresetId, setActivePresetId] = useState<string>('shuto-c1');
  const [originPin, setOriginPin] = useState<LatLng | null>(null);
  const [destPin, setDestPin] = useState<LatLng | null>(null);
  const [clickMode, setClickMode] = useState<'origin' | 'dest'>('origin');
  const [originSpec, setOriginSpec] = useState<string | LatLng | null>(EXPRESSWAY_PRESETS[0].origin);
  const [destSpec, setDestSpec] = useState<string | LatLng | null>(EXPRESSWAY_PRESETS[0].destination);
  const [intermediates, setIntermediates] = useState<string[]>([...EXPRESSWAY_PRESETS[0].intermediates]);
  const [routeName, setRouteName] = useState(EXPRESSWAY_PRESETS[0].label);
  const [routeSubtitle, setRouteSubtitle] = useState(EXPRESSWAY_PRESETS[0].subtitle);
  const [forceClosed, setForceClosed] = useState(EXPRESSWAY_PRESETS[0].forceClosed);
  const [requestId, setRequestId] = useState(1);

  const [loadedRoute, setLoadedRoute] = useState<LoadedRouteData | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handlePickPreset = useCallback((preset: PresetCourse) => {
    setActivePresetId(preset.id);
    setRoadKind(preset.roadKind);
    setOriginPin(null);
    setDestPin(null);
    setOriginSpec(preset.origin);
    setDestSpec(preset.destination);
    setIntermediates([...preset.intermediates]);
    setRouteName(preset.label);
    setRouteSubtitle(preset.subtitle);
    setForceClosed(preset.forceClosed);
    setAvoidTolls(Boolean(preset.avoidTolls));
    setAvoidHighways(Boolean(preset.avoidHighways));
    setRequestId((n) => n + 1);
  }, []);

  const handleSwitchRoadKindTab = useCallback(
    (nextKind: RoadKindKey) => {
      if (nextKind === roadKind) return;
      const firstPreset = nextKind === 'local' ? LOCAL_PRESETS[0] : EXPRESSWAY_PRESETS[0];
      handlePickPreset(firstPreset);
    },
    [roadKind, handlePickPreset],
  );

  const triggerCustomRoute = useCallback(
    (o: LatLng, d: LatLng, oLabel?: string, dLabel?: string) => {
      setActivePresetId('custom');
      setOriginSpec(o);
      setDestSpec(d);
      setIntermediates([]);
      setRouteName(oLabel && dLabel ? `${oLabel} → ${dLabel}` : 'カスタム実道路コース');
      setRouteSubtitle(
        roadKind === 'local'
          ? 'Google Maps 一般道ルートから生成'
          : 'Google Maps ルートから生成',
      );
      setForceClosed(false);
      setRequestId((n) => n + 1);
    },
    [roadKind],
  );

  const handleMapClick = useCallback(
    (ev: { detail: { latLng: LatLng | null } }) => {
      const pt = ev.detail.latLng;
      if (!pt) return;
      const nextPt = { lat: pt.lat, lng: pt.lng };
      if (clickMode === 'origin') {
        setOriginPin(nextPt);
        setClickMode('dest');
        if (destPin) {
          triggerCustomRoute(nextPt, destPin);
        }
      } else {
        setDestPin(nextPt);
        setClickMode('origin');
        if (originPin) {
          triggerCustomRoute(originPin, nextPt);
        }
      }
    },
    [clickMode, originPin, destPin, triggerCustomRoute],
  );

  const handleSelectPlace = useCallback(
    (hit: SearchHit) => {
      if (clickMode === 'origin') {
        setOriginPin(hit.location);
        setClickMode('dest');
        if (destPin) {
          triggerCustomRoute(hit.location, destPin, hit.name, '目的地');
        }
      } else {
        setDestPin(hit.location);
        setClickMode('origin');
        if (originPin) {
          triggerCustomRoute(originPin, hit.location, '出発地', hit.name);
        }
      }
    },
    [clickMode, originPin, destPin, triggerCustomRoute],
  );

  const handleGenerate3D = useCallback(() => {
    if (!loadedRoute || loadedRoute.coords.length < 3) return;
    const track = buildTrackFromLatLng(
      `gmap-${activePresetId}-${Date.now()}`,
      loadedRoute.name,
      loadedRoute.subtitle,
      loadedRoute.coords,
      forceClosed,
      roadKind,
      loadedRoute.elevations,
    );
    onLoadTrack(track);
  }, [loadedRoute, activePresetId, forceClosed, roadKind, onLoadTrack]);

  const activePresets = roadKind === 'local' ? LOCAL_PRESETS : EXPRESSWAY_PRESETS;

  return (
    <div
      className="fixed top-14 right-3 z-40 w-[372px] sm:w-[476px] max-w-[95vw] max-h-[calc(100vh-70px)] overflow-y-auto hud-surface-strong rounded-xl border border-slate-500/45 shadow-2xl pointer-events-auto"
      style={{ marginTop: 'env(safe-area-inset-top)', marginRight: 'env(safe-area-inset-right)' }}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-slate-700/70">
        <div className="flex items-center gap-2 text-slate-100 font-bold text-xs">
          <MapPinIconSvg className="w-4 h-4 text-sky-400" />
          <span>実道路・実標高 3Dコース生成 (Google Maps)</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded hover:bg-slate-800 text-slate-300 cursor-pointer"
          title="閉じる"
        >
          <CloseIconSvg />
        </button>
      </div>

      {!apiKey ? (
        <div className="p-4 text-xs text-amber-200 bg-amber-950/60">
          Google Maps APIキーが未設定です。環境変数 VITE_GOOGLE_MAPS_API_KEY を設定すると実道路線形・標高を取得できます。
        </div>
      ) : (
        <APIProvider apiKey={apiKey} language="ja" region="JP">
          <div className="p-3 space-y-2.5">
            {/* Road kind selector: Expressway vs Local Surface Roads */}
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-slate-950/80 border border-slate-700/70">
              <button
                type="button"
                onClick={() => handleSwitchRoadKindTab('expressway')}
                className={`py-1.5 rounded-md text-[11px] font-bold transition cursor-pointer ${
                  roadKind === 'expressway'
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                高速道路 (高架・峠)
              </button>
              <button
                type="button"
                onClick={() => handleSwitchRoadKindTab('local')}
                className={`py-1.5 rounded-md text-[11px] font-bold transition cursor-pointer ${
                  roadKind === 'local'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                一般道 (市街地・歩道)
              </button>
            </div>

            {/* Quick Presets */}
            <div className="space-y-1">
              <div className="text-[10px] font-mono tracking-wider text-slate-400">
                {roadKind === 'local'
                  ? '一般道プリセット（信号・歩道・街路樹・実標高を取得）'
                  : '高速・山岳プリセット（実道路線形・実標高を取得）'}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {activePresets.map((preset) => {
                  const active = activePresetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handlePickPreset(preset)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold border transition cursor-pointer ${
                        active
                          ? roadKind === 'local'
                            ? 'bg-emerald-500 text-slate-950 border-emerald-300'
                            : 'bg-sky-500 text-slate-950 border-sky-300'
                          : 'bg-slate-900/90 text-slate-200 border-slate-700/80 hover:border-slate-500'
                      }`}
                    >
                      {preset.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            <PlacesSearchBar onSelectPlace={handleSelectPlace} onError={setErrorMsg} />

            {/* Map toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => setMapTypeId('roadmap')}
                  className={`px-2 py-1 rounded border font-bold cursor-pointer ${
                    mapTypeId === 'roadmap'
                      ? 'bg-sky-500 text-slate-950 border-sky-300'
                      : 'bg-slate-900 text-slate-300 border-slate-700'
                  }`}
                >
                  地図
                </button>
                <button
                  type="button"
                  onClick={() => setMapTypeId('satellite')}
                  className={`px-2 py-1 rounded border font-bold cursor-pointer ${
                    mapTypeId === 'satellite'
                      ? 'bg-sky-500 text-slate-950 border-sky-300'
                      : 'bg-slate-900 text-slate-300 border-slate-700'
                  }`}
                >
                  航空写真
                </button>
                <button
                  type="button"
                  onClick={() => setShowTraffic((v) => !v)}
                  className={`px-2 py-1 rounded border font-bold cursor-pointer ${
                    showTraffic
                      ? 'bg-emerald-500/25 text-emerald-200 border-emerald-400/60'
                      : 'bg-slate-900 text-slate-400 border-slate-700'
                  }`}
                >
                  渋滞
                </button>
              </div>
              <div className="flex items-center gap-2.5 text-slate-300">
                <label className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={avoidHighways}
                    onChange={(e) => {
                      const v = e.target.checked;
                      setAvoidHighways(v);
                      setRequestId((n) => n + 1);
                    }}
                    className="accent-emerald-500"
                  />
                  <span>高速回避</span>
                </label>
                <label className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={avoidTolls}
                    onChange={(e) => {
                      setAvoidTolls(e.target.checked);
                      setRequestId((n) => n + 1);
                    }}
                    className="accent-sky-500"
                  />
                  <span>有料回避</span>
                </label>
                <label className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={forceClosed}
                    onChange={(e) => setForceClosed(e.target.checked)}
                    className="accent-sky-500"
                  />
                  <span>周回</span>
                </label>
              </div>
            </div>

            {/* Map viewport */}
            <div className="w-full h-[236px] rounded-lg overflow-hidden border border-slate-700/80 relative bg-slate-900">
              <GoogleMap
                defaultCenter={DEFAULT_CENTER}
                defaultZoom={12}
                mapId="DEMO_MAP_ID"
                mapTypeId={mapTypeId}
                internalUsageAttributionIds={ATTRIBUTION_IDS}
                gestureHandling="greedy"
                mapTypeControl={false}
                streetViewControl={false}
                fullscreenControl={false}
                onClick={handleMapClick}
                className="w-full h-full"
              >
                <TrafficOverlay enabled={showTraffic} />
                {originPin && (
                  <AdvancedMarker position={originPin} title="出発地">
                    <Pin background="#22c55e" borderColor="#14532d" glyphColor="#052e16" />
                  </AdvancedMarker>
                )}
                {destPin && (
                  <AdvancedMarker position={destPin} title="目的地">
                    <Pin background="#ef4444" borderColor="#7f1d1d" glyphColor="#fff" />
                  </AdvancedMarker>
                )}
                <RoutePolylineController
                  requestId={requestId}
                  originSpec={originSpec}
                  destSpec={destSpec}
                  intermediates={intermediates}
                  routeName={routeName}
                  routeSubtitle={routeSubtitle}
                  roadKind={roadKind}
                  forceClosed={forceClosed}
                  avoidTolls={avoidTolls}
                  avoidHighways={avoidHighways}
                  onLoaded={setLoadedRoute}
                  onBusy={setBusy}
                  onError={setErrorMsg}
                />
              </GoogleMap>
              {busy && (
                <div className="absolute inset-0 bg-slate-950/55 flex items-center justify-center text-xs font-bold text-sky-200 pointer-events-none">
                  実道路線形・標高データを取得中...
                </div>
              )}
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>
                地図クリックで任意の{clickMode === 'origin' ? '出発地 (緑)' : '目的地 (赤)'}を指定可
              </span>
              {(originPin || destPin) && (
                <button
                  type="button"
                  onClick={() => {
                    setOriginPin(null);
                    setDestPin(null);
                    setClickMode('origin');
                  }}
                  className="text-sky-300 hover:underline font-bold cursor-pointer"
                >
                  ピン消去
                </button>
              )}
            </div>

            {/* Loaded route summary & Generate 3D course CTA */}
            {loadedRoute && (
              <div
                className={`p-2.5 rounded-lg bg-slate-950/90 border space-y-2 ${
                  roadKind === 'local' ? 'border-emerald-500/45' : 'border-sky-500/45'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold text-slate-100 truncate">
                        {loadedRoute.name}
                      </span>
                      <span
                        className={`text-[9px] font-mono px-1 py-0.5 rounded border shrink-0 ${
                          roadKind === 'local'
                            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
                            : 'bg-sky-500/20 text-sky-300 border-sky-400/40'
                        }`}
                      >
                        {roadKind === 'local' ? '一般道' : '高架高速'}
                      </span>
                    </div>
                    <div className="text-[10px] font-mono text-slate-400 tabular-nums mt-0.5">
                      延長 {loadedRoute.distanceKm} km ・ 高低差 {loadedRoute.elevSpanM} m ・ 目安{' '}
                      {loadedRoute.durationMin} 分 ・ 補間点 {loadedRoute.coords.length} ・{' '}
                      {forceClosed ? '閉ループ' : '区間'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleGenerate3D}
                  disabled={busy}
                  className={`w-full py-2.5 rounded-lg active:scale-[0.99] disabled:opacity-50 text-slate-950 font-black text-xs tracking-wide transition cursor-pointer flex items-center justify-center gap-1.5 ${
                    roadKind === 'local'
                      ? 'bg-emerald-500 hover:bg-emerald-400'
                      : 'bg-sky-500 hover:bg-sky-400'
                  }`}
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="w-4 h-4"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <polygon points="12 2 2 7 12 12 22 7 12 2" />
                    <polyline points="2 17 12 22 22 17" />
                    <polyline points="2 12 12 17 22 12" />
                  </svg>
                  <span>
                    この実道路 ({roadKind === 'local' ? '一般道' : '高架'}) で3Dコース生成
                  </span>
                </button>
              </div>
            )}

            {errorMsg && (
              <div className="text-[11px] text-amber-300 bg-amber-950/55 border border-amber-500/40 rounded-md px-2.5 py-1.5">
                {errorMsg}
              </div>
            )}
          </div>
        </APIProvider>
      )}
    </div>
  );
}
