'use client';

import { useId } from 'react';

interface VibratingBellIconProps {
    size?: number;
    className?: string;
    'aria-label'?: string;
}

export function VibratingBellIcon({
    size = 24,
    className = '',
    'aria-label': ariaLabel,
}: VibratingBellIconProps) {
    const uid = useId().replace(/:/g, '');
    const gradientId = `bell-gold-${uid}`;

    return (
        <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 36 36"
            width={size}
            height={size}
            className={className}
            data-testid="vibrating-bell-icon"
            {...(ariaLabel ? { role: 'img', 'aria-label': ariaLabel } : { 'aria-hidden': true })}
        >
            <defs>
                <linearGradient id={gradientId} x1="25%" y1="10%" x2="80%" y2="90%">
                    <stop offset="0%" stopColor="#fde047" />
                    <stop offset="55%" stopColor="#f59e0b" />
                    <stop offset="100%" stopColor="#d97706" />
                </linearGradient>
            </defs>

            <g className="reminder-bell-waves" fill="none" strokeLinecap="round">
                <path
                    d="M7.5 11.8a11 11 0 0 0-1.5 9.2"
                    stroke="#ea580c"
                    strokeWidth="2"
                />
                <path
                    d="M4.3 9.7a14.5 14.5 0 0 0-1.8 13.1"
                    stroke="#f59e0b"
                    strokeWidth="1.8"
                />
                <path
                    d="M28.5 11.8a11 11 0 0 1 1.5 9.2"
                    stroke="#ea580c"
                    strokeWidth="2"
                />
                <path
                    d="M31.7 9.7a14.5 14.5 0 0 1 1.8 13.1"
                    stroke="#f59e0b"
                    strokeWidth="1.8"
                />
            </g>

            <g className="reminder-bell-swing">
                <circle
                    cx="18"
                    cy="6.5"
                    r="2"
                    fill="#fef08a"
                    stroke="#92400e"
                    strokeWidth="1.6"
                />

                <g className="reminder-bell-clapper">
                    <circle
                        cx="18"
                        cy="28.5"
                        r="2.7"
                        fill="#b45309"
                        stroke="#92400e"
                        strokeWidth="1.2"
                    />
                    <circle cx="17.2" cy="27.7" r="0.8" fill="#fde68a" />
                </g>

                <path
                    d="M18 8.3c-4.7 0-7.8 3.3-8.4 8.3l-.9 6c-.2 1.3-.9 2.3-1.8 3.1-.4.3-.2 1 .4 1h21.4c.6 0 .8-.7.4-1-.9-.8-1.6-1.8-1.8-3.1l-.9-6c-.6-5-3.7-8.3-8.4-8.3z"
                    fill={`url(#${gradientId})`}
                    stroke="#92400e"
                    strokeWidth="1.6"
                    strokeLinejoin="round"
                />

                <path
                    d="M9.6 24.4h16.8"
                    stroke="#b45309"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                    opacity="0.5"
                />

                <path
                    d="M13 12.2c-1 1.3-1.6 3.3-1.8 5.8"
                    fill="none"
                    stroke="#fef9c3"
                    strokeWidth="1.7"
                    strokeLinecap="round"
                    opacity="0.9"
                />
            </g>
        </svg>
    );
}

export default VibratingBellIcon;
