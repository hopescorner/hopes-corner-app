import styles from './ReportLoader.module.css';

export function ReportLoader({ title, detail }: { title: string; detail?: string }) {
    return (
        <div role="status" className={styles.panel}>
            <svg aria-hidden="true" viewBox="0 0 320 196" className={styles.scene}
                fill="none" stroke="#084c46" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
                <ellipse cx="160" cy="176" rx="79" ry="7" fill="#b0e9d8" stroke="none" />

                <g className={styles.sparkles}>
                    <path fill="#ffcf52" d="M75 48Q77 62 89 63Q77 65 75 78Q73 65 61 63Q73 62 75 48Z" />
                    <path fill="#ffcf52" d="M254 107Q256 117 265 119Q256 121 254 131Q252 121 243 119Q252 117 254 107Z" />
                    <path stroke="#10967d" d="M92 28v10m-5-5h10M49 118v10m-5-5h10M245 75v10m-5-5h10" />
                </g>
                <path className={styles.heart} fill="#ff837b"
                    d="M230 60C220 51 214 46 218 39C221 34 227 35 230 40C234 35 240 36 242 41C244 48 235 56 230 60Z" />

                <g className={styles.printer}>
                    <rect x="106" y="154" width="24" height="21" rx="7" fill="#147569" />
                    <rect x="190" y="154" width="24" height="21" rx="7" fill="#147569" />
                    <rect x="98" y="89" width="124" height="45" rx="15" fill="#39c8a3" />
                    <path d="M108 104h104" strokeWidth="9" />

                    <g className={styles.paper}>
                        <path fill="#fffef8" d="M116 111V29q0-7 7-7h62l19 19v70Z" />
                        <path fill="#c7f4e7" d="M185 22v14q0 5 5 5h14Z" />
                        <path d="M130 38h32" strokeWidth="5" />
                        <path d="M130 48h20" stroke="#9fcfc6" />
                        <g stroke="none">
                            <rect x="129" y="74" width="11" height="17" rx="3" fill="#ffad50" />
                            <rect x="146" y="62" width="11" height="29" rx="3" fill="#20b896" />
                            <rect x="163" y="68" width="11" height="23" rx="3" fill="#ff837b" />
                            <rect x="180" y="53" width="11" height="38" rx="3" fill="#137466" />
                        </g>
                    </g>

                    <rect x="90" y="104" width="140" height="62" rx="20" fill="#49d6b2" />
                    <rect x="90" y="104" width="140" height="53" rx="20" fill="#91f1ce" />
                    <path d="M100 120q3-8 12-8h18" stroke="#e1fff3" strokeWidth="5" />
                    <circle cx="215" cy="118" r="5" fill="#ffcf52" strokeWidth="2.5" />
                    <g className={styles.eyes} fill="#073e3a" stroke="none">
                        <rect x="130" y="124" width="9" height="14" rx="4.5" />
                        <rect x="181" y="124" width="9" height="14" rx="4.5" />
                    </g>
                    <path stroke="#ff9085" strokeWidth="7" d="M120 141h7m66 0h7" />
                    <path d="M151 135q9 13 18 0" strokeWidth="4" />
                </g>
            </svg>
            <h3 className="text-balance text-xl font-extrabold tracking-tight text-slate-900 md:text-2xl">{title}</h3>
            {detail && <p className="mt-2 text-balance text-sm font-medium text-slate-600 md:text-base">{detail}</p>}
        </div>
    );
}
