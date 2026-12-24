import type { ReactNode } from 'react';
import { cn } from '@/lib/utils/cn';

interface TabIconProps {
    size?: number;
    className?: string;
    /** Plays the icon's little scene each time this turns on (see tab-icons.css). */
    active?: boolean;
    'data-testid'?: string;
}

// Geometry comes from Lucide (ISC). It is inlined so each moving part can carry
// its own `ti-*` class. `extras` only exist for the animation, so they are
// rendered only while active and are invisible at rest.
function createTabIcon(name: string, parts: ReactNode, extras?: ReactNode) {
    function TabIcon({ size = 24, className, active = false, 'data-testid': testId }: TabIconProps) {
        return (
            <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                width={size}
                height={size}
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                data-tab-icon={name}
                data-testid={testId}
                className={cn('tab-icon shrink-0 pointer-events-none', active && 'tab-icon-active', className)}
            >
                {parts}
                {active && extras}
            </svg>
        );
    }
    TabIcon.displayName = `TabIcon(${name})`;
    return TabIcon;
}

/** Bars bounce like an equalizer. */
export const BarsTabIcon = createTabIcon('bars', <>
    <path d="M3 3v16a2 2 0 0 0 2 2h16" />
    <path className="ti-bar" d="M8 17v-3" />
    <path className="ti-bar ti-d1" d="M13 17V5" />
    <path className="ti-bar ti-d2" d="M18 17V9" />
</>);

/** The hands race backwards through time. */
export const HistoryTabIcon = createTabIcon('history', <>
    <g className="ti-rewind">
        <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
        <path d="M3 3v5h5" />
    </g>
    <path className="ti-minute-hand" d="M12 7v5" />
    <path className="ti-hour-hand" d="m12 12 4 2" />
</>);

/** Fork and knife clink together, twice. */
export const UtensilsTabIcon = createTabIcon('utensils', <>
    <g className="ti-fork">
        <path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2" />
        <path d="M7 2v20" />
    </g>
    <path className="ti-knife" d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7" />
</>);

/** Water drops rain out of the shower head. */
export const ShowerTabIcon = createTabIcon('shower', <>
    <path d="m4 4 2.5 2.5" />
    <path d="M13.5 6.5a4.95 4.95 0 0 0-7 7" />
    <path d="M15 5 5 15" />
    <path className="ti-drop" d="M10 16v.01M13 13v.01M16 10v.01" />
    <path className="ti-drop ti-d1" d="M14 17v.01M17 14v.01" />
    <path className="ti-drop ti-d2" d="M11 20v.01M20 11v.01" />
</>);

/** The machine rumbles through a spin cycle. */
export const WasherTabIcon = createTabIcon('washer', <g className="ti-rumble">
    <path d="M3 6h3" />
    <path d="M17 6h.01" />
    <rect width="18" height="20" x="3" y="2" rx="2" />
    <circle cx="12" cy="13" r="5" />
    <path className="ti-drum" d="M12 18a2.5 2.5 0 0 0 0-5 2.5 2.5 0 0 1 0-5" />
</g>);

/** Snip, snip, snip. */
export const ScissorsTabIcon = createTabIcon('scissors', <>
    <g className="ti-blade-a">
        <circle cx="6" cy="6" r="3" />
        <path d="M8.12 8.12 12 12" />
        <path d="M14.8 14.8 20 20" />
    </g>
    <g className="ti-blade-b">
        <circle cx="6" cy="18" r="3" />
        <path d="M20 4 8.12 15.88" />
    </g>
</>);

/** The cyclist rides off one side and back in from the other. */
export const BikeTabIcon = createTabIcon('bike', <g className="ti-ride">
    <circle cx="18.5" cy="17.5" r="3.5" />
    <circle cx="5.5" cy="17.5" r="3.5" />
    <g className="ti-rider">
        <circle cx="15" cy="5" r="1" />
        <path d="M12 17.5V14l-3-3 4-3 2 3h2" />
    </g>
</g>, <path className="ti-extra ti-wind" d="M1 8h5M2 12h3" />);

/** The lid pops off and confetti flies out. */
export const GiftTabIcon = createTabIcon('gift', <>
    <path d="M12 12v9" />
    <path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7" />
    <g className="ti-lid">
        <rect x="3" y="8" width="18" height="4" rx="1" />
        <path d="M12 8v4" />
        <path d="M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5" />
    </g>
</>, <>
    <path className="ti-extra ti-confetti-left" d="M7 10v.01" />
    <path className="ti-extra ti-confetti-mid" d="M12 10v.01" />
    <path className="ti-extra ti-confetti-right" d="M17 10v.01" />
</>);

const HEART = 'M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5';
const SMALL_HEART = 'M12 8 9.8 5.8a1.4 1.4 0 0 1 2.2-1.7 1.4 1.4 0 0 1 2.2 1.7Z';

/** The heart draws itself, glows, and sends little hearts floating up. */
export const HeartTabIcon = createTabIcon('heart',
    <path className="ti-draw ti-draw-slow" pathLength={1} d={HEART} />,
    <>
        <path className="ti-extra ti-glow" d={HEART} fill="currentColor" stroke="none" />
        <path className="ti-extra ti-float-left" d={SMALL_HEART} fill="currentColor" stroke="none" />
        <path className="ti-extra ti-float-right" d={SMALL_HEART} fill="currentColor" stroke="none" />
    </>);

/** A guest hops in and the plus sign is drawn beside them. */
export const GuestTabIcon = createTabIcon('guest', <>
    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
    <circle className="ti-nod" cx="9" cy="7" r="4" />
    <path className="ti-draw ti-d2" pathLength={1} d="M19 8v6" />
    <path className="ti-draw ti-d3" pathLength={1} d="M16 11h6" />
</>);

/** The list writes itself, line by line. */
export const ClipboardTabIcon = createTabIcon('clipboard', <>
    <rect width="8" height="4" x="8" y="2" rx="1" ry="1" />
    <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
    <path className="ti-draw" pathLength={1} d="M8 11h.01" />
    <path className="ti-draw ti-d1" pathLength={1} d="M12 11h4" />
    <path className="ti-draw ti-d2" pathLength={1} d="M8 16h.01" />
    <path className="ti-draw ti-d3" pathLength={1} d="M12 16h4" />
</>);

/** A heartbeat trace sweeps across the monitor. */
export const PulseTabIcon = createTabIcon('pulse',
    <path className="ti-trace" pathLength={1} d="M2 12h2.49a2 2 0 0 0 1.92-1.46l2.35-8.36a.25.25 0 0 1 .48 0l5.52 19.64a.25.25 0 0 0 .48 0l2.35-8.36A2 2 0 0 1 19.52 12H22" />);

/** The two arrows dart past each other. */
export const CompareTabIcon = createTabIcon('compare', <>
    <path className="ti-dart-left" d="M8 3 4 7l4 4M4 7h16" />
    <path className="ti-dart-right" d="m16 21 4-4-4-4M20 17H4" />
</>);

/** The page types itself. */
export const DocumentTabIcon = createTabIcon('document', <>
    <path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" />
    <path d="M14 2v5a1 1 0 0 0 1 1h5" />
    <path className="ti-draw" pathLength={1} d="M8 9h2" />
    <path className="ti-draw ti-d2" pathLength={1} d="M8 13h8" />
    <path className="ti-draw ti-d4" pathLength={1} d="M8 17h8" />
</>);

/** The arrow drops into the tray, which gives under the weight. */
export const DownloadTabIcon = createTabIcon('download', <>
    <path className="ti-parcel" d="M12 15V3m-5 7 5 5 5-5" />
    <path className="ti-tray" d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
</>);

export const ClockTabIcon = createTabIcon('clock', <g className="ti-clock-face">
    <circle cx="12" cy="12" r="10" />
    <path className="ti-clock-minute" d="M12 6v6" />
    <path className="ti-clock-hour" d="m12 12 4 2" />
</g>);

export const WindTabIcon = createTabIcon('wind', <>
    <path className="ti-gust" pathLength={1} d="M9.8 4.4A2 2 0 1 1 11 8H2" />
    <path className="ti-gust ti-d1" pathLength={1} d="M17.5 8a2.5 2.5 0 1 1 2 4H2" />
    <path className="ti-gust ti-d2" pathLength={1} d="M12.8 19.6A2 2 0 1 0 14 16H2" />
</>);

export const PackageTabIcon = createTabIcon('package', <g className="ti-box-pop">
    <path d="M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z" />
    <path d="M12 22V12" />
    <polyline points="3.29 7 12 12 20.71 7" />
    <path d="m7.5 4.27 9 5.15" />
</g>, <>
    <path className="ti-extra ti-spark-left" d="M5 4v.01" />
    <path className="ti-extra ti-spark-right" d="M19 4v.01" />
</>);

export const CheckCircleTabIcon = createTabIcon('check-circle', <>
    <circle className="ti-check-ring" cx="12" cy="12" r="10" />
    <path className="ti-check-mark" pathLength={1} d="m9 12 2 2 4-4" />
</>);

export const TruckTabIcon = createTabIcon('truck', <g className="ti-truck-drive">
    <g className="ti-truck-body">
        <path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2" />
        <path d="M15 18H9" />
        <path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14" />
    </g>
    <circle cx="17" cy="18" r="2" />
    <circle cx="7" cy="18" r="2" />
</g>, <path className="ti-extra ti-wind" d="M1 8h4M1 12h3" />);

export const PackageCheckTabIcon = createTabIcon('package-check', <>
    <g className="ti-box-pop">
        <path d="M21 10V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l2-1.14" />
        <path d="m7.5 4.27 9 5.15" />
        <polyline points="3.29 7 12 12 20.71 7" />
        <line x1="12" x2="12" y1="22" y2="12" />
    </g>
    <path className="ti-package-check" pathLength={1} d="m16 16 2 2 4-4" />
</>);
