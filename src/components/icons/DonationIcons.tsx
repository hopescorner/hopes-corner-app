import React from 'react';

interface DonationIconProps {
    size?: number;
    className?: string;
}

/**
 * Colored produce/lunch icons for the donations quick-add row. These are
 * intentionally filled (unlike the mostly-outline lucide set) so the
 * items stay distinguishable at a glance during a busy distribution.
 */

export function AppleIcon({ size = 24, className = '' }: DonationIconProps) {
    return (
        <svg
            xmlns="http://www.w3.org/2000/svg"
            width={size}
            height={size}
            viewBox="0 0 24 24"
            className={className}
            aria-hidden="true"
            data-testid="apple-icon"
        >
            <defs>
                <linearGradient id="lasd-apple-body" x1="12%" y1="0%" x2="88%" y2="100%">
                    <stop offset="0%" stopColor="#FF7468" />
                    <stop offset="48%" stopColor="#EB3F45" />
                    <stop offset="100%" stopColor="#B91832" />
                </linearGradient>
                <linearGradient id="lasd-apple-leaf" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#83C95C" />
                    <stop offset="100%" stopColor="#2F8347" />
                </linearGradient>
            </defs>
            <path
                d="M12 7.4c-1.3-1.4-3.6-1.8-5.3-.6C3.9 8.6 3.6 12 4.8 15.3c1.1 3 3.1 5.8 5 6.1.9.1 1.5-.5 2.2-.5s1.3.6 2.2.5c1.9-.3 3.9-3.1 5-6.1 1.2-3.3.9-6.7-1.9-8.5-1.7-1.2-4-.8-5.3.6Z"
                fill="url(#lasd-apple-body)"
                stroke="#B92335"
                strokeWidth="0.55"
                strokeLinejoin="round"
            />
            <path
                d="M7.2 9.3c-.9.9-1.3 2.2-1.1 3.6"
                stroke="#FFFFFF"
                strokeOpacity="0.58"
                strokeWidth="1.35"
                strokeLinecap="round"
                fill="none"
            />
            <path
                d="M12 7.5c-.1-2 .5-3.6 1.9-4.8"
                stroke="#76502F"
                strokeWidth="1.55"
                strokeLinecap="round"
                fill="none"
            />
            <path
                d="M13.5 3.5c1.3-1.8 4.1-2.1 5.9-1.1-.2 2.3-1.9 4.2-4.5 4.1-.5-.9-.8-1.9-1.4-3Z"
                fill="url(#lasd-apple-leaf)"
            />
            <path
                d="M14.7 5.6c1.2-1.1 2.5-1.9 3.9-2.4"
                stroke="#D8F0B5"
                strokeOpacity="0.65"
                strokeWidth="0.65"
                strokeLinecap="round"
                fill="none"
            />
        </svg>
    );
}

export function BananaIcon({ size = 24, className = '' }: DonationIconProps) {
    return (
        <svg
            xmlns="http://www.w3.org/2000/svg"
            width={size}
            height={size}
            viewBox="0 0 24 24"
            className={className}
            aria-hidden="true"
            data-testid="banana-icon"
        >
            <defs>
                <linearGradient id="lasd-banana-body" x1="70%" y1="0%" x2="25%" y2="100%">
                    <stop offset="0%" stopColor="#FFF08A" />
                    <stop offset="45%" stopColor="#F8CD45" />
                    <stop offset="100%" stopColor="#D99A22" />
                </linearGradient>
            </defs>
            {/* Silhouette adapted from Lucide's banana icon (ISC license, lucide.dev) */}
            <path
                d="M5.15 17.89c5.52-1.52 8.65-6.89 7-12C11.55 4 11.5 2 13 2c3.22 0 5 5.5 5 8 0 6.5-4.2 12-10.49 12C5.11 22 2 22 2 20c0-1.5 1.14-1.55 3.15-2.11Z"
                fill="url(#lasd-banana-body)"
                stroke="#CE941F"
                strokeWidth="0.55"
                strokeLinejoin="round"
            />
            <path
                d="M6.85 16.7c5.4-1.5 8.35-6.6 7-11.1"
                stroke="#C58A20"
                strokeWidth="1.15"
                strokeLinecap="round"
                fill="none"
                opacity="0.72"
            />
            <path
                d="M8.1 17.6c4.3-1.8 7.1-5.4 7.2-9.2"
                stroke="#FFF7BA"
                strokeWidth="0.85"
                strokeLinecap="round"
                fill="none"
                opacity="0.62"
            />
            <path
                d="M12.1 3.1c.3-.9 1.2-1.2 1.9-.7"
                stroke="#76502F"
                strokeWidth="1.25"
                strokeLinecap="round"
                fill="none"
            />
            <path d="M2.3 19.2c.5-.3 1.1-.2 1.5.2" stroke="#76502F" strokeWidth="1.1" strokeLinecap="round" />
        </svg>
    );
}

export function PearIcon({ size = 24, className = '' }: DonationIconProps) {
    return (
        <svg
            xmlns="http://www.w3.org/2000/svg"
            width={size}
            height={size}
            viewBox="0 0 24 24"
            className={className}
            aria-hidden="true"
            data-testid="pear-icon"
        >
            <defs>
                <linearGradient id="lasd-pear-body" x1="15%" y1="0%" x2="85%" y2="100%">
                    <stop offset="0%" stopColor="#DCEB78" />
                    <stop offset="50%" stopColor="#A9CA4B" />
                    <stop offset="100%" stopColor="#709B38" />
                </linearGradient>
                <linearGradient id="lasd-pear-leaf" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#7CC65B" />
                    <stop offset="100%" stopColor="#347F45" />
                </linearGradient>
            </defs>
            <path
                d="M12 6.1c-1.2 0-2 1-2 2.4 0 1 .4 1.9.3 2.7-2.2 1-3.8 3.2-3.8 5.7 0 3.4 2.4 5.5 5.5 5.5s5.5-2.1 5.5-5.5c0-2.5-1.6-4.7-3.8-5.7-.1-.8.3-1.7.3-2.7 0-1.4-.8-2.4-2-2.4Z"
                fill="url(#lasd-pear-body)"
                stroke="#759B3B"
                strokeWidth="0.55"
                strokeLinejoin="round"
            />
            <path
                d="M8.8 13.6c-.9 1.1-1.3 2.6-1 4"
                stroke="#FFFFFF"
                strokeOpacity="0.5"
                strokeWidth="1.25"
                strokeLinecap="round"
                fill="none"
            />
            <circle cx="13.9" cy="16.2" r="0.35" fill="#668C34" opacity="0.38" />
            <circle cx="11.8" cy="19.1" r="0.28" fill="#668C34" opacity="0.32" />
            <circle cx="15.2" cy="18.6" r="0.24" fill="#668C34" opacity="0.3" />
            <path
                d="M12 6.3c0-1.5.4-2.7 1.3-3.7"
                stroke="#76502F"
                strokeWidth="1.5"
                strokeLinecap="round"
                fill="none"
            />
            <path
                d="M13.2 3.7c1.1-1.7 3.7-2.1 5.4-1.3-.1 2.1-1.6 3.9-4 4-.5-.8-.8-1.7-1.4-2.7Z"
                fill="url(#lasd-pear-leaf)"
            />
            <path
                d="M14.2 5.5c1.1-1 2.3-1.8 3.6-2.3"
                stroke="#D8F0B5"
                strokeOpacity="0.6"
                strokeWidth="0.6"
                strokeLinecap="round"
                fill="none"
            />
        </svg>
    );
}

export function PeachIcon({ size = 24, className = '' }: DonationIconProps) {
    return (
        <svg
            xmlns="http://www.w3.org/2000/svg"
            width={size}
            height={size}
            viewBox="0 0 24 24"
            className={className}
            aria-hidden="true"
            data-testid="peach-icon"
        >
            <defs>
                <radialGradient id="lasd-peach-body" cx="30%" cy="22%" r="85%">
                    <stop offset="0%" stopColor="#FFD09D" />
                    <stop offset="48%" stopColor="#FA9274" />
                    <stop offset="100%" stopColor="#DF5660" />
                </radialGradient>
                <linearGradient id="lasd-peach-leaf" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#82C95C" />
                    <stop offset="100%" stopColor="#347F45" />
                </linearGradient>
            </defs>
            <path
                d="M12 7.1c-1.5-1.5-4-1.6-5.6-.1-2.2 1.9-2.3 5.5-1 8.3 1.1 2.5 3.2 5.2 5.2 5.5.7.1 1.1-.5 1.4-.5s.7.6 1.4.5c2-.3 4.1-3 5.2-5.5 1.3-2.8 1.2-6.4-1-8.3-1.6-1.5-4.1-1.4-5.6.1Z"
                fill="url(#lasd-peach-body)"
                stroke="#DB6260"
                strokeWidth="0.55"
                strokeLinejoin="round"
            />
            <path
                d="M12.2 8.4c.9 2.7 1 5.8.1 8.8"
                stroke="#C84F59"
                strokeWidth="1.15"
                strokeLinecap="round"
                fill="none"
                opacity="0.62"
            />
            <path
                d="M7.2 9.8c-.7.8-1 1.9-.9 3"
                stroke="#FFFFFF"
                strokeOpacity="0.5"
                strokeWidth="1.2"
                strokeLinecap="round"
                fill="none"
            />
            <path
                d="M12 7.2c0-1.5.3-2.8 1.1-3.9"
                stroke="#76502F"
                strokeWidth="1.45"
                strokeLinecap="round"
                fill="none"
            />
            <path
                d="M13.1 3.9c1.1-1.7 3.7-2.1 5.4-1.3-.1 2.1-1.6 3.9-4 4-.5-.8-.8-1.7-1.4-2.7Z"
                fill="url(#lasd-peach-leaf)"
            />
            <path
                d="M14.1 5.7c1.1-1 2.3-1.8 3.6-2.3"
                stroke="#D8F0B5"
                strokeOpacity="0.6"
                strokeWidth="0.6"
                strokeLinecap="round"
                fill="none"
            />
        </svg>
    );
}

export function OrangeIcon({ size = 24, className = '' }: DonationIconProps) {
    return (
        <svg
            xmlns="http://www.w3.org/2000/svg"
            width={size}
            height={size}
            viewBox="0 0 24 24"
            className={className}
            aria-hidden="true"
            data-testid="orange-icon"
        >
            <defs>
                <radialGradient id="lasd-orange-body" cx="30%" cy="24%" r="82%">
                    <stop offset="0%" stopColor="#FFC95F" />
                    <stop offset="52%" stopColor="#F7941D" />
                    <stop offset="100%" stopColor="#DF6714" />
                </radialGradient>
                <linearGradient id="lasd-orange-leaf" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#80C75A" />
                    <stop offset="100%" stopColor="#337E44" />
                </linearGradient>
            </defs>
            <circle
                cx="12"
                cy="13.6"
                r="7.1"
                fill="url(#lasd-orange-body)"
                stroke="#DC7718"
                strokeWidth="0.55"
            />
            <path
                d="M7.7 10.2c.6-1.1 1.6-1.9 2.8-2.3"
                stroke="#FFF1BC"
                strokeOpacity="0.7"
                strokeWidth="1.25"
                strokeLinecap="round"
                fill="none"
            />
            <circle cx="8.7" cy="15.8" r="0.34" fill="#C85D14" opacity="0.35" />
            <circle cx="12.9" cy="18.2" r="0.3" fill="#C85D14" opacity="0.3" />
            <circle cx="15.8" cy="15.9" r="0.26" fill="#C85D14" opacity="0.3" />
            <circle cx="11.1" cy="12.8" r="0.22" fill="#C85D14" opacity="0.22" />
            <path
                d="M12 6.6c0-1.4.3-2.5 1-3.4"
                stroke="#76502F"
                strokeWidth="1.45"
                strokeLinecap="round"
                fill="none"
            />
            <path
                d="M13 3.8c1.1-1.6 3.6-1.9 5.2-1.1-.1 2-1.6 3.7-3.9 3.8-.5-.8-.8-1.7-1.3-2.7Z"
                fill="url(#lasd-orange-leaf)"
            />
            <path
                d="M14 5.6c1.1-.9 2.2-1.7 3.4-2.1"
                stroke="#D8F0B5"
                strokeOpacity="0.6"
                strokeWidth="0.6"
                strokeLinecap="round"
                fill="none"
            />
        </svg>
    );
}

export function CarrotIcon({ size = 24, className = '' }: DonationIconProps) {
    return (
        <svg
            xmlns="http://www.w3.org/2000/svg"
            width={size}
            height={size}
            viewBox="0 0 24 24"
            className={className}
            aria-hidden="true"
            data-testid="carrot-icon"
        >
            <defs>
                <linearGradient id="lasd-carrot-body" x1="85%" y1="5%" x2="10%" y2="95%">
                    <stop offset="0%" stopColor="#FFB14F" />
                    <stop offset="48%" stopColor="#F58224" />
                    <stop offset="100%" stopColor="#D95316" />
                </linearGradient>
                <linearGradient id="lasd-carrot-leaf" x1="20%" y1="0%" x2="80%" y2="100%">
                    <stop offset="0%" stopColor="#7AC65A" />
                    <stop offset="100%" stopColor="#2F8247" />
                </linearGradient>
            </defs>
            {/* Cone silhouette adapted from Lucide's carrot icon (ISC license, lucide.dev) */}
            <path
                d="M2.27 21.7s9.87-3.5 12.73-6.36a4.5 4.5 0 0 0-6.36-6.37C5.77 11.84 2.27 21.7 2.27 21.7z"
                fill="url(#lasd-carrot-body)"
                stroke="#D65D18"
                strokeWidth="0.55"
                strokeLinejoin="round"
            />
            <path
                d="M5.2 18.1c.9-2.2 2-4 3.4-5.6"
                stroke="#FFD49B"
                strokeWidth="0.85"
                strokeLinecap="round"
                fill="none"
                opacity="0.65"
            />
            <path
                d="M8.64 14l-2.05-2.04M15.34 15l-2.46-2.46M10.7 17.6l-1.8-1.8"
                stroke="#C75318"
                strokeWidth="1"
                strokeLinecap="round"
                fill="none"
                opacity="0.72"
            />
            <path
                d="M15.2 8.9c-2.1-1.1-2.8-3.4-2-5.6 1.9.7 3.1 2.5 2.8 4.7M15.5 8.7c-1.1-2.4-.4-5.1 1.5-6.5 1.3 2.1 1 4.7-1.5 6.5ZM15.7 8.9c1-2.5 3.2-3.7 5.6-3.2-.3 2.3-2.2 4-5.6 3.2Z"
                fill="url(#lasd-carrot-leaf)"
            />
            <path
                d="M15.4 7.6c.2-1.7.7-3.1 1.5-4.4M16.5 7.9c1.2-1 2.4-1.6 3.7-1.8"
                stroke="#C9EBA5"
                strokeOpacity="0.55"
                strokeWidth="0.55"
                strokeLinecap="round"
                fill="none"
            />
        </svg>
    );
}

export function MixedVeggiesIcon({ size = 24, className = '' }: DonationIconProps) {
    return (
        <svg
            xmlns="http://www.w3.org/2000/svg"
            width={size}
            height={size}
            viewBox="0 0 24 24"
            className={className}
            aria-hidden="true"
            data-testid="mixed-veggies-icon"
        >
            <defs>
                <linearGradient id="lasd-mixed-carrot" x1="85%" y1="5%" x2="10%" y2="95%">
                    <stop offset="0%" stopColor="#FFB14F" />
                    <stop offset="50%" stopColor="#F58224" />
                    <stop offset="100%" stopColor="#D95316" />
                </linearGradient>
                <linearGradient id="lasd-mixed-pod" x1="20%" y1="0%" x2="80%" y2="100%">
                    <stop offset="0%" stopColor="#82C95D" />
                    <stop offset="100%" stopColor="#2F8247" />
                </linearGradient>
                <linearGradient id="lasd-mixed-pea" x1="20%" y1="0%" x2="80%" y2="100%">
                    <stop offset="0%" stopColor="#D5F3A5" />
                    <stop offset="100%" stopColor="#86CA62" />
                </linearGradient>
            </defs>
            {/* Carrot silhouette adapted from Lucide's carrot icon (ISC license, lucide.dev) */}
            <g transform="translate(-0.5 2) scale(0.68)">
                <path
                    d="M2.27 21.7s9.87-3.5 12.73-6.36a4.5 4.5 0 0 0-6.36-6.37C5.77 11.84 2.27 21.7 2.27 21.7z"
                    fill="url(#lasd-mixed-carrot)"
                    stroke="#D65D18"
                    strokeWidth="0.7"
                    strokeLinejoin="round"
                />
                <path
                    d="M5.2 18.1c.9-2.2 2-4 3.4-5.6"
                    stroke="#FFD49B"
                    strokeWidth="1"
                    strokeLinecap="round"
                    fill="none"
                    opacity="0.68"
                />
                <path
                    d="M8.64 14l-2.05-2.04M15.34 15l-2.46-2.46M10.7 17.6l-1.8-1.8"
                    stroke="#C75318"
                    strokeWidth="1.15"
                    strokeLinecap="round"
                    fill="none"
                    opacity="0.72"
                />
                <path
                    d="M15.2 8.9c-2.1-1.1-2.8-3.4-2-5.6 1.9.7 3.1 2.5 2.8 4.7M15.5 8.7c-1.1-2.4-.4-5.1 1.5-6.5 1.3 2.1 1 4.7-1.5 6.5ZM15.7 8.9c1-2.5 3.2-3.7 5.6-3.2-.3 2.3-2.2 4-5.6 3.2Z"
                    fill="#43954D"
                />
            </g>
            <path
                d="M13.2 14.3l6-5.5a2.2 2.2 0 0 1 2.6 1.1 2.2 2.2 0 0 1-1.1 2.6l-6 5.5a2.2 2.2 0 0 1-2.6-1.1 2.2 2.2 0 0 1 1.1-2.6Z"
                fill="url(#lasd-mixed-pod)"
                stroke="#2C743D"
                strokeWidth="0.75"
                strokeLinejoin="round"
            />
            <path
                d="M13.5 16.4c2.1-1.5 4.5-4.3 6.4-5.8"
                stroke="#C4EAA0"
                strokeOpacity="0.38"
                strokeWidth="2.1"
                strokeLinecap="round"
                fill="none"
            />
            <circle cx="14.6" cy="15.1" r="0.85" fill="url(#lasd-mixed-pea)" />
            <circle cx="16.9" cy="13.2" r="0.85" fill="url(#lasd-mixed-pea)" />
            <circle cx="19.2" cy="11.3" r="0.68" fill="url(#lasd-mixed-pea)" />
            <circle cx="14.35" cy="14.85" r="0.2" fill="#FFFFFF" opacity="0.65" />
            <circle cx="16.65" cy="12.95" r="0.2" fill="#FFFFFF" opacity="0.65" />
        </svg>
    );
}

export function MilkIcon({ size = 24, className = '' }: DonationIconProps) {
    return (
        <svg
            xmlns="http://www.w3.org/2000/svg"
            width={size}
            height={size}
            viewBox="0 0 24 24"
            className={className}
            aria-hidden="true"
            data-testid="milk-icon"
        >
            {/* Half-pint school milk carton with a folded gable top */}
            <path
                d="M4.5 8.5 8 3h7.5l4 5.5V21h-15Z"
                fill="#F8FCFF"
                stroke="#397EAA"
                strokeWidth="1.2"
                strokeLinejoin="round"
            />
            <path d="M15.5 8.5h4V21h-4Z" fill="#B9DDF2" />
            <path d="M15.5 3l4 5.5h-4Z" fill="#80BFE2" />
            <path
                d="M4.5 8.5h15M15.5 8.5V21M8 3l7.5 5.5"
                stroke="#397EAA"
                strokeWidth="1.2"
                strokeLinejoin="round"
                fill="none"
            />
            <path
                d="M8 3V1.8h7.5V3"
                fill="#DCEEF8"
                stroke="#397EAA"
                strokeWidth="1.2"
                strokeLinejoin="round"
            />
            <path
                d="M10 11.2c-.9 1.5-2.1 3.1-2.1 4.5a2.1 2.1 0 0 0 4.2 0c0-1.4-1.2-3-2.1-4.5Z"
                fill="#4E8FD1"
            />
            <path
                d="M8.7 15.6a1.3 1.3 0 0 0 1.3 1.3"
                stroke="#FFFFFF"
                strokeWidth="0.8"
                strokeLinecap="round"
                fill="none"
                opacity="0.8"
            />
        </svg>
    );
}

export function SchoolLunchIcon({ size = 24, className = '' }: DonationIconProps) {
    return (
        <svg
            xmlns="http://www.w3.org/2000/svg"
            width={size}
            height={size}
            viewBox="0 0 24 24"
            className={className}
            aria-hidden="true"
            data-testid="school-lunch-icon"
        >
            <defs>
                <linearGradient id="lasd-lunchbox-body" x1="15%" y1="0%" x2="85%" y2="100%">
                    <stop offset="0%" stopColor="#72B9E8" />
                    <stop offset="52%" stopColor="#438CC9" />
                    <stop offset="100%" stopColor="#2B629D" />
                </linearGradient>
                <linearGradient id="lasd-lunchbox-latch" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#FFE58A" />
                    <stop offset="100%" stopColor="#E7AC32" />
                </linearGradient>
            </defs>
            <path
                d="M8.5 8.3V6.9a3.5 3.5 0 0 1 7 0v1.4"
                stroke="#2E6296"
                strokeWidth="1.65"
                strokeLinecap="round"
                fill="none"
            />
            <path
                d="M10.2 7.9V6.9a1.8 1.8 0 0 1 3.6 0v1"
                stroke="#B9DCF2"
                strokeWidth="0.75"
                strokeLinecap="round"
                fill="none"
                opacity="0.7"
            />
            <rect
                x="3.1"
                y="8"
                width="17.8"
                height="12.5"
                rx="3"
                fill="url(#lasd-lunchbox-body)"
                stroke="#2E669D"
                strokeWidth="0.65"
            />
            <path
                d="M3.5 11.4h17"
                stroke="#275C91"
                strokeWidth="1"
                opacity="0.72"
            />
            <path
                d="M5.3 12.8v4.1c0 1.2.6 1.9 1.4 2.2"
                stroke="#DDF2FF"
                strokeOpacity="0.42"
                strokeWidth="0.85"
                strokeLinecap="round"
                fill="none"
            />
            <rect x="10.4" y="10.2" width="3.2" height="3.5" rx="0.9" fill="url(#lasd-lunchbox-latch)" />
            <path d="M11.2 11.2h1.6" stroke="#FFF4C5" strokeWidth="0.65" strokeLinecap="round" opacity="0.85" />
            <path
                d="M7 15.3h2.2M7 17.3h1.5"
                stroke="#DCEBFA"
                strokeWidth="1.05"
                strokeLinecap="round"
                opacity="0.82"
            />
            <circle cx="16.2" cy="16.1" r="2" fill="#F5B33F" />
            <path
                d="M15.2 15.2c.3-.5.7-.8 1.2-1"
                stroke="#FFE4A0"
                strokeWidth="0.65"
                strokeLinecap="round"
                fill="none"
            />
            <path
                d="M16.2 14.1c.1-.6.5-1.1 1.1-1.4M16.8 13.2c.7-.5 1.4-.4 1.9-.1-.2.7-.8 1.1-1.6 1"
                stroke="#4C9A4F"
                strokeWidth="0.85"
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
            />
        </svg>
    );
}
