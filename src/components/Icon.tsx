import type { ReactNode } from 'react'

const iconShapes: Record<string, ReactNode> = {
"alert-triangle": <><path d="M10.3 4.4 2.8 18a1.7 1.7 0 0 0 1.5 2.5h15.4a1.7 1.7 0 0 0 1.5-2.5L13.7 4.4a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4m0 3v.2"/></>,
"x-circle": <><circle cx="12" cy="12" r="9"/><path d="m8 8 8 8m0-8-8 8"/></>,
"scale": <><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M7 11a5 5 0 0 1 10 0M12 11l2-3"/></>,
"pencil": <><path d="m15 5 4 4M4 20l4.5-1 12-12-3.5-3.5-12 12L4 20Z"/></>,
"clipboard-list": <><rect x="8" y="4" width="12" height="17" rx="2"/><path d="M8 7H5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11"/><rect x="10" y="2" width="8" height="5" rx="1"/><path d="M11 12h6M11 16h6"/></>,
"copy": <><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a3 3 0 0 0-3-3H6a3 3 0 0 0-3 3v7a3 3 0 0 0 3 3h2"/></>,
"download": <><path d="M12 3v12m-4-4 4 4 4-4M4 17v3h16v-3"/></>,
"file-text": <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 12h8M8 16h8"/></>,
"calendar-off": <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18M4 4l16 16"/></>,
"plane": <><path d="M17.5 21.5 12.4 13 4 8.5l-2 2 8.3 5.5 5.7 8.3 2-2-4.5-8.4 8.5-5.1a2.2 2.2 0 0 0 0-3.1 2.2 2.2 0 0 0-3.1 0L13 12"/><path d="M3.5 3.5 9 9"/></>,

"thermometer": <><path d="M14 14.8V5a4 4 0 0 0-8 0v9.8a6 6 0 1 0 8 0Z"/><path d="M10 9v9"/><circle cx="10" cy="18" r="2"/></>,
"droplets": <><path d="M12 3c-3 5-6 8-6 12a6 6 0 0 0 12 0c0-4-3-7-6-12Z"/><path d="M9 16a3 3 0 0 0 3 3"/></>,
"wind": <><path d="M3 8h12a3 3 0 1 0-3-3M2 12h17a3 3 0 1 1-3 3M3 17h7a3 3 0 1 1-3 3"/></>,
"share-2": <><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.7 10.6 6.6-4.2m-6.6 7.7 6.6 4.1"/></>,
"folder-open": <><path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v2"/><path d="M3 17V9m0 8a2 2 0 0 0 2 2h13a2 2 0 0 0 2-1l2-5a2 2 0 0 0-2-3H7a2 2 0 0 0-2 1l-2 6Z"/></>,
"check-circle": <><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></>,
"chevron-down": <><path d="m6 9 6 6 6-6"/></>,
"target": <><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/></>,
"calendar-range": <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18M8 14h3m3 0h3M8 18h3"/></>,
"info": <><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.3v.7"/></>,
"calendar-days": <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18"/><path d="M8 14h2m4 0h2m-8 4h2"/></>,
"more-horizontal": <><circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/></>,
"refresh-cw": <><path d="M20 7a9 9 0 0 0-15-2L3 7m0-4v4h4M4 17a9 9 0 0 0 15 2l2-2m0 4v-4h-4"/></>,
"activity": <><path d="M22 12h-4l-3 9-6-18-3 9H2" /></>,
"layout-dashboard": <><rect x="3" y="3" width="7" height="9" rx="1" /><rect x="14" y="3" width="7" height="5" rx="1" /><rect x="14" y="12" width="7" height="9" rx="1" /><rect x="3" y="16" width="7" height="5" rx="1" /></>,
"flag": <><path d="M4 22V4m0 0c4-3 7 3 11 0s6 0 6 0v11c-4-3-7 3-11 0s-6 0-6 0" /></>,
"footprints": <><path d="M4 16.5c1.5-1.3 4-.9 5 1.3.7 1.7.3 3.2-1.3 3.9-1.9.9-5.2.2-5.7-1.6-.3-1.2.5-2.5 2-3.6ZM6 13a1 1 0 1 0-1-1 1 1 0 0 0 1 1Zm3-1a1 1 0 1 0-1-1 1 1 0 0 0 1 1Zm2-3a1 1 0 1 0-1-1 1 1 0 0 0 1 1Zm7 1.5c-1.5-1.3-4-.9-5 1.3-.7 1.7-.3 3.2 1.3 3.9 1.9.9 5.2.2 5.7-1.6.3-1.2-.5-2.5-2-3.6ZM16 7a1 1 0 1 0 1-1 1 1 0 0 0-1 1Zm-3-1a1 1 0 1 0 1-1 1 1 0 0 0-1 1Zm-2-3a1 1 0 1 0 1-1 1 1 0 0 0-1 1Z" /></>,
"settings": <><path d="M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4" /><circle cx="12" cy="12" r="4" /></>,
"bell": <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></>,
"sparkles": <><path d="m12 3 1.5 5.5L19 10l-5.5 1.5L12 17l-1.5-5.5L5 10l5.5-1.5L12 3ZM19 17l.6 1.4L21 19l-1.4.6L19 21l-.6-1.4L17 19l1.4-.6L19 17Z" /></>,
"arrow-up-right": <><path d="M7 17 17 7M7 7h10v10" /></>,
"heart-pulse": <><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8ZM2 12h6l2-4 3 8 2-4h7" /></>,
"battery-charging": <><rect x="2" y="6" width="18" height="12" rx="2"/><path d="M22 10v4m-10-6-3 4h5l-3 4"/></>,
"gauge": <><path d="M4 17a8 8 0 1 1 16 0M12 14l4-4M7 17h10"/><circle cx="12" cy="14" r="1.3"/></>,
"chart-no-axes-combined": <><path d="M3 19V5m0 14h18M7 16v-4m5 4V8m5 8v-6M6 9l5-4 5 2 5-4"/></>,
"library": <><rect x="3" y="4" width="4" height="16" rx="1"/><rect x="9" y="4" width="4" height="16" rx="1"/><path d="m15 5 4-1 3 15-4 1zM4 8h2m4 0h2"/></>,
"chevron-left": <><path d="m15 18-6-6 6-6"/></>,
"dumbbell": <><path d="M6 12h12"/><rect x="3" y="7" width="3" height="10" rx="1"/><rect x="6" y="5" width="3" height="14" rx="1"/><rect x="15" y="5" width="3" height="14" rx="1"/><rect x="18" y="7" width="3" height="10" rx="1"/></>,
"moon": <><path d="M20.5 13A8.5 8.5 0 0 1 11 3.5 8.5 8.5 0 1 0 20.5 13Z" /></>,
"waves": <><path d="M2 8c3-4 5 4 8 0s5-4 8 0 3 1 4 0M2 16c3-4 5 4 8 0s5-4 8 0 3 1 4 0" /></>,
"trash-2": <><path d="M3 6h18M8 6V4h8v2M6 6l1 15h10l1-15M10 10v7M14 10v7"/></>,
"x": <><path d="M18 6 6 18M6 6l12 12" /></>,
"check": <><path d="m5 12 4 4L19 6" /></>
}

export function Icon({name,className = ''}: {name: string; className?: string}) {
  return <svg className={`ic ${className}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{iconShapes[name] ?? iconShapes.activity}</svg>
}
