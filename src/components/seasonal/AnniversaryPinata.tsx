'use client';

import {
    useCallback,
    useEffect,
    useId,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
    useSyncExternalStore,
    type CSSProperties,
    type PointerEvent,
} from 'react';
import { PartyPopper, X } from 'lucide-react';
import {
    ANNIVERSARY_OPEN_EVENT,
    APP_LAUNCH_DATE,
    getAnniversaryDetails,
    getAnniversaryForYear,
    subscribeToPacificDate,
} from '@/lib/seasonal';
import { todayPacificDateString } from '@/lib/utils/date';
import styles from './AnniversaryPinata.module.css';

const MAX_HITS = 3;
const PARTICLE_COUNT = 44;
const SCRAP_COUNT = 10;
const PALETTE = ['#10b981', '#f59e0b', '#ec4899', '#06b6d4', '#8b5cf6', '#f43f5e'] as const;

const seenListeners = new Set<() => void>();

function subscribeSeenToKey(storageKey: string, notify: () => void) {
    seenListeners.add(notify);
    const onStorage = (event: StorageEvent) => {
        if (event.key === null || event.key === storageKey) notify();
    };
    window.addEventListener('storage', onStorage);
    return () => {
        seenListeners.delete(notify);
        window.removeEventListener('storage', onStorage);
    };
}

function readPinataSeenForKey(storageKey: string): boolean {
    try {
        return window.localStorage.getItem(storageKey) === 'seen';
    } catch {
        return false;
    }
}

function markPinataSeenForKey(storageKey: string) {
    try {
        window.localStorage.setItem(storageKey, 'seen');
    } catch {
        return;
    }
    for (const listener of seenListeners) listener();
}

function pseudoUnit(index: number, seed: number, offset: number): number {
    const raw = Math.sin((index + 1) * 127.1 + (seed + 1) * 311.7 + offset * 74.7) * 43758.5453123;
    return raw - Math.floor(raw);
}

type ParticleKind = 'candy' | 'lollipop' | 'star' | 'heart' | 'confetti';

interface BurstParticle {
    id: number;
    kind: ParticleKind;
    color: string;
    tx: number;
    ty: number;
    sx: number;
    sy: number;
    rot: number;
    delay: number;
    size: number;
}

function buildParticles(seed: number): BurstParticle[] {
    const kinds: ParticleKind[] = ['candy', 'confetti', 'star', 'lollipop', 'heart', 'confetti'];
    return Array.from({ length: PARTICLE_COUNT }, (_, index) => {
        const angle = (Math.PI * 2 * index) / PARTICLE_COUNT + (pseudoUnit(index, seed, 1) - 0.5) * 0.25;
        const speed = 95 + pseudoUnit(index, seed, 2) * 135;
        const tx = Math.round(Math.cos(angle) * speed * 1.15);
        const ty = Math.round(Math.sin(angle) * speed - 95);
        const staticRadius = 112 + (index % 3) * 28;
        const sx = Math.round(Math.cos(angle) * staticRadius * 1.18);
        const sy = Math.round(Math.sin(angle) * (staticRadius * 0.62));
        return {
            id: index,
            kind: kinds[index % kinds.length],
            color: PALETTE[(index + seed) % PALETTE.length],
            tx,
            ty,
            sx,
            sy,
            rot: Math.round((pseudoUnit(index, seed, 3) - 0.5) * 540),
            delay: Math.round(pseudoUnit(index, seed, 4) * 220),
            size: 16 + Math.round(pseudoUnit(index, seed, 5) * 12),
        };
    });
}

function buildScraps(hits: number) {
    return Array.from({ length: SCRAP_COUNT }, (_, index) => {
        const angle = (Math.PI * 2 * index) / SCRAP_COUNT + hits * 0.4;
        const distance = 68 + pseudoUnit(index, hits, 8) * 62;
        return {
            id: index,
            color: PALETTE[(index + hits * 2) % PALETTE.length],
            tx: Math.round(Math.cos(angle) * distance),
            ty: Math.round(Math.sin(angle) * distance - 18),
            rot: Math.round((pseudoUnit(index, hits, 9) - 0.5) * 320),
        };
    });
}

function ParticleIcon({ particle }: { particle: BurstParticle }) {
    if (particle.kind === 'candy') {
        return (
            <svg width={particle.size + 6} height={particle.size} viewBox="0 0 28 20" aria-hidden="true">
                <polygon points="1,4 8,10 1,16" fill={particle.color} />
                <polygon points="27,4 20,10 27,16" fill={particle.color} />
                <rect x="7" y="4" width="14" height="12" rx="6" fill={particle.color} stroke="#ffffff" strokeWidth="1.5" />
                <path d="M11 7 L17 13" stroke="#ffffff" strokeWidth="1.6" strokeLinecap="round" opacity="0.8" />
            </svg>
        );
    }
    if (particle.kind === 'lollipop') {
        return (
            <svg width={particle.size} height={particle.size + 8} viewBox="0 0 20 28" aria-hidden="true">
                <rect x="9" y="15" width="2.4" height="12" rx="1.2" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="0.6" />
                <circle cx="10" cy="9" r="8" fill={particle.color} stroke="#ffffff" strokeWidth="1.4" />
                <path d="M10 9 m-4 0 a4 4 0 1 1 8 0 a2.2 2.2 0 1 1 -4.4 0" fill="none" stroke="#ffffff" strokeWidth="1.4" strokeLinecap="round" />
            </svg>
        );
    }
    if (particle.kind === 'star') {
        return (
            <svg width={particle.size} height={particle.size} viewBox="0 0 24 24" aria-hidden="true">
                <path
                    d="M12 2.2l2.9 6.1 6.7.9-4.9 4.7 1.2 6.6L12 17.3 6.1 20.5l1.2-6.6-4.9-4.7 6.7-.9z"
                    fill={particle.color}
                    stroke="#ffffff"
                    strokeWidth="1.2"
                />
            </svg>
        );
    }
    if (particle.kind === 'heart') {
        return (
            <svg width={particle.size} height={particle.size} viewBox="0 0 24 24" aria-hidden="true">
                <path
                    d="M12 20.5C7 16.5 3.5 13.1 3.5 9.1A4.6 4.6 0 0 1 12 6.5a4.6 4.6 0 0 1 8.5 2.6c0 4-3.5 7.4-8.5 11.4z"
                    fill={particle.color}
                    stroke="#ffffff"
                    strokeWidth="1.2"
                />
            </svg>
        );
    }
    return (
        <span
            aria-hidden="true"
            className="block rounded-sm"
            style={{ width: Math.max(8, particle.size * 0.65), height: Math.max(4, particle.size * 0.34), backgroundColor: particle.color }}
        />
    );
}

function PinataStickSvg() {
    return (
        <svg viewBox="0 0 80 80" className={styles.stickVisual} aria-hidden="true">
            <g transform="rotate(-42 40 40)">
                <rect x="33" y="6" width="14" height="68" rx="7" fill="#b45309" stroke="#451a03" strokeWidth="3" />
                <rect x="34.5" y="13" width="11" height="8" fill="#10b981" />
                <rect x="34.5" y="25" width="11" height="8" fill="#fbbf24" />
                <rect x="34.5" y="37" width="11" height="8" fill="#ec4899" />
                <rect x="34.5" y="49" width="11" height="8" fill="#06b6d4" />
                <rect x="34.5" y="60" width="11" height="5" rx="2" fill="#fde68a" opacity="0.7" />
                <circle cx="40" cy="11" r="3.5" fill="#fef3c7" opacity="0.55" />
            </g>
        </svg>
    );
}

export function AnniversaryPinata({ active }: { active?: boolean }) {
    const date = useSyncExternalStore(subscribeToPacificDate, todayPacificDateString, () => '');
    const windowDetails = getAnniversaryDetails(date);
    const details =
        windowDetails ??
        getAnniversaryForYear(Number(date.slice(0, 4))) ??
        getAnniversaryForYear(Number(APP_LAUNCH_DATE.slice(0, 4)) + 1)!;
    const storageKey = details.storageKey;
    const isActive = active ?? windowDetails !== null;

    const subscribeSeen = useCallback(
        (notify: () => void) => subscribeSeenToKey(storageKey, notify),
        [storageKey],
    );
    const readSeen = useCallback(() => readPinataSeenForKey(storageKey), [storageKey]);
    const markSeen = useCallback(() => markPinataSeenForKey(storageKey), [storageKey]);
    const hasSeen = useSyncExternalStore(subscribeSeen, readSeen, () => true);

    const [sessionMode, setSessionMode] = useState<'auto' | 'open' | 'closed'>('auto');
    const [hits, setHits] = useState(0);
    const [swingDirection, setSwingDirection] = useState<'left' | 'right' | null>(null);
    const [stickSwinging, setStickSwinging] = useState(false);
    const [burstSeed, setBurstSeed] = useState(0);
    const [stickCursorActive, setStickCursorActive] = useState(false);
    const [stickVisible, setStickVisible] = useState(false);

    const titleId = useId();
    const dialogRef = useRef<HTMLDialogElement>(null);
    const arenaRef = useRef<HTMLDivElement>(null);
    const stickRef = useRef<HTMLDivElement>(null);
    const swingTimerRef = useRef<number | null>(null);
    const touchHideTimerRef = useRef<number | null>(null);

    const isOpen = isActive && (sessionMode === 'open' || (sessionMode === 'auto' && !hasSeen));
    const isBroken = hits >= MAX_HITS;

    const particles = useMemo(() => buildParticles(burstSeed), [burstSeed]);
    const scraps = useMemo(() => buildScraps(hits), [hits]);

    const clearAnimationTimers = useCallback(() => {
        if (swingTimerRef.current !== null) {
            window.clearTimeout(swingTimerRef.current);
            swingTimerRef.current = null;
        }
        if (touchHideTimerRef.current !== null) {
            window.clearTimeout(touchHideTimerRef.current);
            touchHideTimerRef.current = null;
        }
    }, []);

    // Adjust state during render when the calendar rolls into a new anniversary year
    // so an always-open tab auto-opens fresh with that year's count.
    const [lastStorageKey, setLastStorageKey] = useState(storageKey);
    if (lastStorageKey !== storageKey) {
        setLastStorageKey(storageKey);
        setSessionMode('auto');
        setHits(0);
        setSwingDirection(null);
        setStickSwinging(false);
        setBurstSeed(0);
        setStickCursorActive(false);
        setStickVisible(false);
    }

    const handleClose = useCallback(() => {
        markSeen();
        clearAnimationTimers();
        setStickCursorActive(false);
        setStickVisible(false);
        setSessionMode('closed');
    }, [clearAnimationTimers, markSeen]);

    useEffect(() => {
        const onOpen = () => {
            if (!isActive) return;
            clearAnimationTimers();
            setHits(0);
            setSwingDirection(null);
            setStickSwinging(false);
            setBurstSeed(0);
            setStickCursorActive(false);
            setStickVisible(false);
            setSessionMode('open');
        };
        window.addEventListener(ANNIVERSARY_OPEN_EVENT, onOpen);
        return () => window.removeEventListener(ANNIVERSARY_OPEN_EVENT, onOpen);
    }, [clearAnimationTimers, isActive]);

    useEffect(() => clearAnimationTimers, [clearAnimationTimers]);

    useLayoutEffect(() => {
        if (!isOpen) return;
        const dialog = dialogRef.current;
        if (!dialog) return;
        const previousFocus = document.activeElement as HTMLElement | null;
        if (typeof dialog.showModal === 'function') {
            if (!dialog.open) dialog.showModal();
        } else {
            dialog.setAttribute('open', '');
        }

        const needsLightDismissFallback = !('closedBy' in HTMLDialogElement.prototype);
        let pressedOutside = false;
        const isOutside = (event: globalThis.PointerEvent) => {
            const rect = dialog.getBoundingClientRect();
            return (
                event.clientX < rect.left ||
                event.clientX > rect.right ||
                event.clientY < rect.top ||
                event.clientY > rect.bottom
            );
        };
        const onPointerDown = (event: globalThis.PointerEvent) => {
            pressedOutside = isOutside(event);
        };
        const onPointerUp = (event: globalThis.PointerEvent) => {
            if (!pressedOutside || !isOutside(event)) return;
            if (typeof dialog.close === 'function') dialog.close();
            else handleClose();
        };

        if (needsLightDismissFallback) {
            dialog.addEventListener('pointerdown', onPointerDown);
            dialog.addEventListener('pointerup', onPointerUp);
        }

        return () => {
            if (needsLightDismissFallback) {
                dialog.removeEventListener('pointerdown', onPointerDown);
                dialog.removeEventListener('pointerup', onPointerUp);
            }
            if (typeof dialog.close === 'function') dialog.close();
            else dialog.removeAttribute('open');
            if (previousFocus?.isConnected) previousFocus.focus();
        };
    }, [handleClose, isOpen]);

    const positionStick = useCallback((x: number, y: number) => {
        if (stickRef.current) {
            stickRef.current.style.transform = `translate3d(${x}px, ${y}px, 0)`;
        }
    }, []);

    const isReducedMotion = () =>
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const handleArenaPointerMove = (event: PointerEvent<HTMLDivElement>) => {
        if (event.pointerType !== 'mouse' || isBroken || isReducedMotion()) return;
        const arena = arenaRef.current;
        if (!arena) return;
        const rect = arena.getBoundingClientRect();
        positionStick(event.clientX - rect.left - 18, event.clientY - rect.top - 18);
        if (!stickCursorActive) setStickCursorActive(true);
        if (!stickVisible) setStickVisible(true);
    };

    const handleArenaPointerLeave = () => {
        setStickCursorActive(false);
        setStickVisible(false);
    };

    const triggerStickSwing = (fromMouse: boolean) => {
        if (isReducedMotion()) return;
        if (!fromMouse && arenaRef.current) {
            const rect = arenaRef.current.getBoundingClientRect();
            positionStick(rect.width * 0.54, rect.height * 0.34);
            setStickVisible(true);
            if (touchHideTimerRef.current !== null) window.clearTimeout(touchHideTimerRef.current);
            touchHideTimerRef.current = window.setTimeout(() => {
                setStickVisible(false);
            }, 340);
        }
        setStickSwinging(false);
        if (swingTimerRef.current !== null) window.clearTimeout(swingTimerRef.current);
        swingTimerRef.current = window.setTimeout(() => {
            setStickSwinging(true);
            swingTimerRef.current = window.setTimeout(() => {
                setStickSwinging(false);
            }, 300);
        }, 0);
    };

    const handleHit = () => {
        if (isBroken) return;
        const nextHits = hits + 1;
        setHits(nextHits);
        setSwingDirection((prev) => (prev === 'left' ? 'right' : 'left'));
        triggerStickSwing(stickCursorActive);

        if (nextHits >= MAX_HITS) {
            markSeen();
            setSessionMode('open');
            setBurstSeed((prev) => prev + 1);
            setStickCursorActive(false);
            setStickVisible(false);
        }
    };


    if (!isOpen) return null;

    const subtitle =
        hits === 0
            ? 'Grab the stick and whack the piñata 3 times to break open the treats!'
            : hits === 1
                ? 'Whack! Great swing — 2 more hits to break it open!'
                : hits === 2
                    ? "Crack! It's splitting — 1 big swing left!"
                    : details.message;

    const remainingHits = Math.max(0, MAX_HITS - hits);
    const hitLabel =
        remainingHits === 1
            ? 'Hit the anniversary piñata (1 swing left)'
            : `Hit the anniversary piñata (${remainingHits} swings left)`;

    return (
        <dialog
            ref={dialogRef}
            aria-labelledby={titleId}
            {...({ closedby: 'any' } as Record<string, string>)}
            onCancel={(event) => {
                event.preventDefault();
                handleClose();
            }}
            onClose={() => {
                if (!dialogRef.current?.open) handleClose();
            }}
            className={`${styles.dialog} m-auto w-[calc(100%-1.5rem)] max-w-lg max-h-[92dvh] overflow-hidden rounded-3xl border border-amber-200/80 bg-gradient-to-b from-amber-50 via-white to-emerald-50 p-0 shadow-2xl open:flex open:flex-col`}
        >
            <div className="flex shrink-0 items-center justify-between gap-2 px-5 pt-4 pb-2 short:px-4 short:pt-2.5 short:pb-1">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">
                    <PartyPopper size={14} aria-hidden="true" />
                    {details.badgeLabel}
                </span>
                <button
                    type="button"
                    onClick={handleClose}
                    aria-label="Close anniversary celebration"
                    className="flex min-h-11 min-w-11 items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-amber-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-emerald-600"
                >
                    <X size={20} aria-hidden="true" />
                </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-3 short:px-4 short:pb-2">
                <div className="mb-3 text-center short:mb-1.5">
                    <h1 id={titleId} className="font-heading text-2xl font-extrabold tracking-tight text-emerald-950 sm:text-3xl short:text-xl">
                        {details.heading}
                    </h1>
                    <p aria-live="polite" className="mt-1 text-sm font-medium text-slate-700 short:mt-0.5 short:text-xs">
                        {subtitle}
                    </p>
                </div>

                <div
                    ref={arenaRef}
                    data-testid="pinata-arena"
                    data-stick-cursor={stickCursorActive && !isBroken ? 'true' : 'false'}
                    onPointerMove={handleArenaPointerMove}
                    onPointerLeave={handleArenaPointerLeave}
                    className={styles.arena}
                >
                    {!isBroken ? (
                        <>
                            <div
                                data-swing={swingDirection ?? 'idle'}
                                className={styles.pinataRig}
                            >
                                <svg width="24" height="36" viewBox="0 0 24 36" className="shrink-0 short:h-5" aria-hidden="true">
                                    <path d="M12 0V36" stroke="#92400e" strokeWidth="4" strokeDasharray="5 3" strokeLinecap="round" />
                                </svg>
                                <button
                                    type="button"
                                    data-testid="pinata-target"
                                    onClick={handleHit}
                                    aria-label={hitLabel}
                                    className={styles.pinataTarget}
                                >
                                    <img
                                        src="/anniversary-pinata.webp"
                                        alt={details.imageAlt}
                                        width={224}
                                        height={224}
                                        draggable={false}
                                        className={styles.pinataImage}
                                    />
                                    {hits > 0 && (
                                        <svg
                                            viewBox="0 0 200 200"
                                            aria-hidden="true"
                                            className="pointer-events-none absolute inset-0 h-full w-full"
                                        >
                                            <path
                                                d="M96 58 L108 82 L94 102 L111 124"
                                                fill="none"
                                                stroke="#fef3c7"
                                                strokeWidth={hits >= 2 ? 7 : 4}
                                                strokeLinecap="round"
                                                strokeLinejoin="round"
                                            />
                                            <path
                                                d="M96 58 L108 82 L94 102 L111 124"
                                                fill="none"
                                                stroke="#451a03"
                                                strokeWidth={hits >= 2 ? 3 : 2}
                                                strokeLinecap="round"
                                                strokeLinejoin="round"
                                            />
                                            {hits >= 2 && (
                                                <>
                                                    <path
                                                        d="M108 82 L134 96 M94 102 L68 116"
                                                        fill="none"
                                                        stroke="#fef3c7"
                                                        strokeWidth="6"
                                                        strokeLinecap="round"
                                                    />
                                                    <path
                                                        d="M108 82 L134 96 M94 102 L68 116"
                                                        fill="none"
                                                        stroke="#451a03"
                                                        strokeWidth="2.5"
                                                        strokeLinecap="round"
                                                    />
                                                </>
                                            )}
                                        </svg>
                                    )}
                                </button>
                            </div>

                            {hits > 0 && (
                                <div key={`pop-${hits}`} aria-hidden="true" className={styles.comicPop}>
                                    {hits === 1 ? 'WHACK!' : 'CRACK!'}
                                </div>
                            )}

                            {hits > 0 && (
                                <div key={`scraps-${hits}`} aria-hidden="true" className={styles.scrapLayer}>
                                    {scraps.map((scrap) => (
                                        <span
                                            key={scrap.id}
                                            className={`${styles.scrap} h-2.5 w-4 rounded-sm`}
                                            style={
                                                {
                                                    backgroundColor: scrap.color,
                                                    '--tx': `${scrap.tx}px`,
                                                    '--ty': `${scrap.ty}px`,
                                                    '--rot': `${scrap.rot}deg`,
                                                } as CSSProperties
                                            }
                                        />
                                    ))}
                                </div>
                            )}

                            <div
                                ref={stickRef}
                                data-testid="pinata-stick"
                                data-visible={stickVisible ? 'true' : 'false'}
                                data-swinging={stickSwinging ? 'true' : 'false'}
                                aria-hidden="true"
                                className={styles.stickOverlay}
                            >
                                <PinataStickSvg />
                            </div>
                        </>
                    ) : (
                        <div data-testid="pinata-broken" className={styles.brokenStage}>
                            <div className={`${styles.halfWrap} ${styles.leftHalf}`} aria-hidden="true">
                                <img
                                    src="/anniversary-pinata.webp"
                                    alt=""
                                    width={216}
                                    height={216}
                                    draggable={false}
                                    className="h-full w-full object-contain"
                                />
                            </div>
                            <div className={`${styles.halfWrap} ${styles.rightHalf}`} aria-hidden="true">
                                <img
                                    src="/anniversary-pinata.webp"
                                    alt=""
                                    width={216}
                                    height={216}
                                    draggable={false}
                                    className="h-full w-full object-contain"
                                />
                            </div>

                            <div className={styles.badgeCard}>
                                <span className="text-xs font-bold uppercase tracking-widest text-amber-200">
                                    Happy Anniversary
                                </span>
                                <span className="font-heading text-4xl font-black leading-none text-white short:text-3xl">
                                    {details.yearsLabel}
                                </span>
                                <span className="text-xs font-semibold text-emerald-100">
                                    Thank you, Hope&apos;s Corner team!
                                </span>
                            </div>

                            <div
                                key={burstSeed}
                                data-testid="pinata-candy-burst"
                                aria-hidden="true"
                                className={styles.burstLayer}
                            >
                                {particles.map((particle) => (
                                    <span
                                        key={particle.id}
                                        className={`${styles.particle} ${styles.staticCandy}`}
                                        style={
                                            {
                                                '--tx': `${particle.tx}px`,
                                                '--ty': `${particle.ty}px`,
                                                '--sx': `${particle.sx}px`,
                                                '--sy': `${particle.sy}px`,
                                                '--rot': `${particle.rot}deg`,
                                                '--delay': `${particle.delay}ms`,
                                            } as CSSProperties
                                        }
                                    >
                                        <ParticleIcon particle={particle} />
                                    </span>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {!isBroken && (
                <div className="flex shrink-0 items-center justify-between gap-3 border-t border-amber-100 bg-white/85 px-5 py-3 short:px-4 short:py-2">
                    <div
                        data-testid="pinata-hit-meter"
                        aria-label={`${hits} of ${MAX_HITS} hits landed`}
                        className="flex items-center gap-2"
                    >
                        {Array.from({ length: MAX_HITS }, (_, index) => {
                            const hit = index < hits;
                            return (
                                <span
                                    key={index}
                                    className={`h-3 w-7 rounded-full transition-colors ${hit ? 'bg-emerald-600' : 'bg-amber-200'}`}
                                />
                            );
                        })}
                        <span className="ml-1 text-xs font-bold text-slate-600">
                            {hits}/{MAX_HITS}
                        </span>
                    </div>
                    <button
                        type="button"
                        onClick={handleClose}
                        className="min-h-11 rounded-xl px-4 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-emerald-600"
                    >
                        Skip
                    </button>
                </div>
            )}
        </dialog>
    );
}
