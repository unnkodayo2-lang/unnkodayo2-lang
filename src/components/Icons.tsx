import type { VehicleKey } from '../sim/types';

export function BrandLogoSvg({ className = 'w-8 h-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} fill="none" aria-hidden="true">
      <path d="M5 28L9 14C10 11 12.5 9 15.8 9H24.2C27.5 9 30 11 31 14L35 28" stroke="#e2e8f0" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M4 28H36" stroke="#38bdf8" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M12 19L20 13L28 19" stroke="#f97316" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="11.5" cy="28" r="3.5" fill="#0f172a" stroke="#e2e8f0" strokeWidth="2" />
      <circle cx="28.5" cy="28" r="3.5" fill="#0f172a" stroke="#e2e8f0" strokeWidth="2" />
      <path d="M20 4V9" stroke="#f97316" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M15 6L17.5 8.5" stroke="#f97316" strokeWidth="2" strokeLinecap="round" />
      <path d="M25 6L22.5 8.5" stroke="#f97316" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function VehicleSilhouetteSvg({ type, className = 'w-12 h-6' }: { type: VehicleKey; className?: string }) {
  switch (type) {
    case 'keitruck':
      return (
        <svg viewBox="0 0 64 28" className={className} fill="none" aria-hidden="true">
          <path d="M8 21V9C8 7 9.5 6 12 6H23V21H8Z" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M23 14H56V21H23V14Z" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M25 6V14" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="16" cy="21" r="4" fill="#0b1220" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="46" cy="21" r="4" fill="#0b1220" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      );
    case 'sports':
      return (
        <svg viewBox="0 0 64 28" className={className} fill="none" aria-hidden="true">
          <path d="M6 20L10 15L22 13L33 8H45L53 13L58 16V20H6Z" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M51 11H57V9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="18" cy="20" r="4.2" fill="#0b1220" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="47" cy="20" r="4.2" fill="#0b1220" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      );
    case 'suv':
      return (
        <svg viewBox="0 0 64 28" className={className} fill="none" aria-hidden="true">
          <path d="M7 20V13L13 11L20 6H49L55 12L57 20H7Z" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M23 4H46" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          <circle cx="18" cy="20" r="4.8" fill="#0b1220" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="46" cy="20" r="4.8" fill="#0b1220" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      );
    case 'ambulance':
      return (
        <svg viewBox="0 0 64 28" className={className} fill="none" aria-hidden="true">
          <path d="M8 21V12L14 10L19 5H55V21H8Z" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M36 9V15M33 12H39" stroke="#ef4444" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="19" cy="21" r="4.2" fill="#0b1220" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="46" cy="21" r="4.2" fill="#0b1220" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      );
    case 'truck':
      return (
        <svg viewBox="0 0 64 28" className={className} fill="none" aria-hidden="true">
          <path d="M5 21V10L9 6H18V21H5Z" fill="currentColor" fillOpacity="0.25" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
          <rect x="20" y="4" width="39" height="17" rx="1" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="12" cy="21" r="4.2" fill="#0b1220" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="42" cy="21" r="4.2" fill="#0b1220" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="51" cy="21" r="4.2" fill="#0b1220" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      );
    case 'bus':
      return (
        <svg viewBox="0 0 64 28" className={className} fill="none" aria-hidden="true">
          <rect x="5" y="5" width="54" height="16" rx="3" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="1.8" />
          <path d="M9 9H55V14H9V9Z" fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeWidth="1.2" />
          <circle cx="16" cy="21" r="4" fill="#0b1220" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="48" cy="21" r="4" fill="#0b1220" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 64 28" className={className} fill="none" aria-hidden="true">
          <path d="M6 20V14L15 12L23 7H42L50 12L58 14V20H6Z" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
          <circle cx="18" cy="20" r="4.2" fill="#0b1220" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="47" cy="20" r="4.2" fill="#0b1220" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      );
  }
}

export function CameraIconSvg({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
      <circle cx="12" cy="13" r="3" />
    </svg>
  );
}

export function SunMoonIconSvg({ mode, className = 'w-4 h-4' }: { mode: 'day' | 'evening' | 'night'; className?: string }) {
  if (mode === 'night') {
    return (
      <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
      </svg>
    );
  }
  if (mode === 'evening') {
    return (
      <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 3v3" />
        <path d="M5 17h14" />
        <path d="M7 17a5 5 0 0 1 10 0" />
        <path d="M3 20h18" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
    </svg>
  );
}

export function VolumeIconSvg({ muted, className = 'w-4 h-4' }: { muted: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
      {muted ? (
        <>
          <line x1="23" y1="9" x2="17" y2="15" />
          <line x1="17" y1="9" x2="23" y2="15" />
        </>
      ) : (
        <>
          <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
          <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
        </>
      )}
    </svg>
  );
}

export function MapPinIconSvg({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6" />
      <line x1="8" y1="2" x2="8" y2="18" />
      <line x1="16" y1="6" x2="16" y2="22" />
    </svg>
  );
}

export function ResetIconSvg({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5" />
    </svg>
  );
}

export function PauseIconSvg({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <line x1="9" y1="5" x2="9" y2="19" />
      <line x1="15" y1="5" x2="15" y2="19" />
    </svg>
  );
}

export function SlidersIconSvg({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <line x1="4" y1="21" x2="4" y2="14" />
      <line x1="4" y1="10" x2="4" y2="3" />
      <line x1="12" y1="21" x2="12" y2="12" />
      <line x1="12" y1="8" x2="12" y2="3" />
      <line x1="20" y1="21" x2="20" y2="16" />
      <line x1="20" y1="12" x2="20" y2="3" />
      <line x1="1" y1="14" x2="7" y2="14" />
      <line x1="9" y1="8" x2="15" y2="8" />
      <line x1="17" y1="16" x2="23" y2="16" />
    </svg>
  );
}

export function ShieldIconSvg({ className = 'w-3.5 h-3.5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    </svg>
  );
}

export function WarningIconSvg({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
      <line x1="12" y1="9" x2="12" y2="13" />
      <line x1="12" y1="17" x2="12.01" y2="17" />
    </svg>
  );
}

export function ChevronSvg({ up, className = 'w-3.5 h-3.5' }: { up: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {up ? <polyline points="18 15 12 9 6 15" /> : <polyline points="6 9 12 15 18 9" />}
    </svg>
  );
}

export function ArrowIconSvg({ dir, className = 'w-5 h-5' }: { dir: 'left' | 'right' | 'up' | 'down'; className?: string }) {
  const rot = dir === 'left' ? 180 : dir === 'up' ? -90 : dir === 'down' ? 90 : 0;
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" style={{ transform: `rotate(${rot}deg)` }} aria-hidden="true">
      <line x1="5" y1="12" x2="19" y2="12" />
      <polyline points="12 5 19 12 12 19" />
    </svg>
  );
}

export function CloseIconSvg({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  );
}

export function SearchIconSvg({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="11" cy="11" r="8" />
      <line x1="21" y1="21" x2="16.65" y2="16.65" />
    </svg>
  );
}
