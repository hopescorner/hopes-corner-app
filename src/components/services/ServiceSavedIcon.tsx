import styles from './ServiceSavedIcon.module.css';

export function ServiceSavedIcon({ service }: { service: 'shower' | 'laundry' }) {
    return (
        <svg data-testid={`${service}-saved`} aria-hidden="true" className="pointer-events-none shrink-0" width="30" height="30" viewBox="0 0 32 32">
            {service === 'shower' ? (
                <path className={styles.drop} fill="#0369a1" d="M16 1C14 5 5 13 5 19a11 11 0 0 0 22 0C27 13 18 5 16 1Z" />
            ) : (
                <>
                    <circle cx="16" cy="16" r="14" fill="#047857" />
                    <circle className={styles.drum} cx="16" cy="16" r="11" fill="none"
                        stroke="#a7f3d0" strokeWidth="2" strokeLinecap="round" strokeDasharray="14 9.04" />
                </>
            )}
            <path className={styles.check} transform={service === 'shower' ? 'translate(0 3)' : undefined}
                d="m10.5 16 3.5 3.5 7.5-7.5" fill="none" pathLength="1"
                stroke="white" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
    );
}
