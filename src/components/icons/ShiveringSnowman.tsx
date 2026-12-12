export function ShiveringSnowman() {
    return (
        <svg
            width="32"
            height="36"
            viewBox="0 0 32 36"
            fill="#fff"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            data-testid="shivering-snowman"
        >
            <ellipse cx="16" cy="33.5" rx="11" ry="1.8" fill="#b9dfe8"/>
            <path d="M7 26Q7 17 16 17T25 26Q25 34 16 34T7 26" stroke="#497b9e" strokeWidth="1.5"/>
            <path d="M9 29Q19 34 23 24Q25 33 16 33Q11 33 9 29" fill="#c7e7fb"/>
            <path d="M16 25h.1M16 29h.1" stroke="#274964" strokeWidth="2.4"/>
            <g className="snowman-shiver">
                <path d="M11 26 4 22 2 19m2 3-2 1m19 3 7-4 2-3m-2 3 2 1" fill="none" stroke="#805039" strokeWidth="1.9"/>
                <circle cx="16" cy="14" r="7.7" stroke="#497b9e" strokeWidth="1.5"/>
                <path d="M12.6 13.7h.1m6.6 0h.1" stroke="#173955" strokeWidth="2.3"/>
                <path d="m16 15 5 1-5 1.7q-2-1.3 0-2.7" fill="#f47b21"/>
                <path d="M10 19Q16 21 22 19M20 21l2 6" stroke="#b83247" strokeWidth="4"/>
                <path d="M10 18.5q6 2 12 0m-1.4 4.6.9 3" stroke="#fa5861" strokeWidth="2.5"/>
                <path d="M8 10Q10 0 19 4Q23 5 24 10" fill="#087b80"/>
                <path d="M8 10q8-2 16 0" stroke="#075569" strokeWidth="4"/>
                <circle cx="12" cy="3.5" r="2.7" fill="#14b8a6"/>
            </g>
        </svg>
    );
}
