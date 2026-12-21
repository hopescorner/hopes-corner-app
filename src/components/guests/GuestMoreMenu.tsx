'use client';

import React, { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { MoreHorizontal, Edit, Ban } from 'lucide-react';
import { cn } from '@/lib/utils/cn';

const subscribeNoop = () => () => {};
const getPopoverSupport = () => typeof HTMLElement !== 'undefined' && 'popover' in HTMLElement.prototype;
const getFocusGroupSupport = () => typeof HTMLElement !== 'undefined' && 'focusGroup' in HTMLElement.prototype;
const getFalse = () => false;

export interface GuestMoreMenuProps {
    displayName: string;
    isBanned: boolean;
    onEdit: () => void;
    onBan: () => void;
}

export function GuestMoreMenu({
    displayName,
    isBanned,
    onEdit,
    onBan,
}: GuestMoreMenuProps) {
    const triggerId = useId();
    const menuId = useId();
    const anchorName = `--more-${menuId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
    const [isOpen, setIsOpen] = useState(false);
    const supportsPopover = useSyncExternalStore(subscribeNoop, getPopoverSupport, getFalse);
    const supportsFocusGroup = useSyncExternalStore(subscribeNoop, getFocusGroupSupport, getFalse);
    const containerRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const popoverRef = useRef<HTMLDivElement>(null);
    const menuListRef = useRef<HTMLDivElement>(null);
    const pendingFocusTargetRef = useRef<'first' | 'last' | null>(null);

    const getMenuItems = useCallback((): HTMLButtonElement[] => {
        if (!menuListRef.current) return [];
        return Array.from(menuListRef.current.querySelectorAll<HTMLButtonElement>('button:not([disabled])'));
    }, []);

    const focusMenuItem = useCallback((which: 'first' | 'last') => {
        const items = getMenuItems();
        if (items.length === 0) return;
        const target = which === 'last' ? items[items.length - 1] : items[0];
        target.focus({ preventScroll: true });
    }, [getMenuItems]);

    const positionFallbackPopover = useCallback(() => {
        const trigger = triggerRef.current;
        const popover = popoverRef.current;
        if (!trigger || !popover) return;
        if (typeof CSS !== 'undefined' && CSS.supports?.('position-area: block-end')) {
            popover.style.top = '';
            popover.style.left = '';
            return;
        }
        const rect = trigger.getBoundingClientRect();
        const menuWidth = popover.offsetWidth || 192;
        const menuHeight = popover.offsetHeight || 104;
        const margin = 6;
        const fitsBelow = rect.bottom + margin + menuHeight <= window.innerHeight;
        const top = fitsBelow
            ? rect.bottom + margin
            : Math.max(8, rect.top - margin - menuHeight);
        const preferredLeft = rect.right - menuWidth;
        const left = Math.min(Math.max(8, preferredLeft), Math.max(8, window.innerWidth - menuWidth - 8));
        popover.style.top = `${Math.round(top)}px`;
        popover.style.left = `${Math.round(left)}px`;
    }, []);

    const openMenu = useCallback((focusTarget: 'first' | 'last' | null = null) => {
        pendingFocusTargetRef.current = focusTarget;
        if (supportsPopover && popoverRef.current) {
            const el = popoverRef.current as HTMLDivElement & {
                showPopover?: (options?: { source?: HTMLElement }) => void;
            };
            try {
                el.showPopover?.({ source: triggerRef.current ?? undefined });
            } catch {
                el.showPopover?.();
            }
            return;
        }
        setIsOpen(true);
    }, [supportsPopover]);

    const closeMenu = useCallback((restoreFocus = false) => {
        pendingFocusTargetRef.current = null;
        if (supportsPopover && popoverRef.current) {
            const el = popoverRef.current as HTMLDivElement & {
                hidePopover?: () => void;
                matches?: (selector: string) => boolean;
            };
            try {
                if (el.matches?.(':popover-open')) {
                    el.hidePopover?.();
                }
            } catch {
                setIsOpen(false);
            }
        } else {
            setIsOpen(false);
        }
        if (restoreFocus) {
            triggerRef.current?.focus({ preventScroll: true });
        }
    }, [supportsPopover]);

    useEffect(() => {
        if (!supportsPopover) return;
        const popover = popoverRef.current;
        if (!popover) return;

        const onToggle = (event: Event) => {
            const nextOpen = (event as ToggleEvent).newState === 'open';
            setIsOpen(nextOpen);
            if (nextOpen) {
                requestAnimationFrame(() => {
                    positionFallbackPopover();
                    if (pendingFocusTargetRef.current) {
                        focusMenuItem(pendingFocusTargetRef.current);
                        pendingFocusTargetRef.current = null;
                    }
                });
            }
        };

        popover.addEventListener('toggle', onToggle);
        return () => popover.removeEventListener('toggle', onToggle);
    }, [supportsPopover, focusMenuItem, positionFallbackPopover]);

    useEffect(() => {
        if (supportsPopover || !isOpen) return;

        if (pendingFocusTargetRef.current) {
            const target = pendingFocusTargetRef.current;
            pendingFocusTargetRef.current = null;
            requestAnimationFrame(() => focusMenuItem(target));
        }

        const handlePointerDown = (event: MouseEvent) => {
            if (!containerRef.current?.contains(event.target as Node)) {
                setIsOpen(false);
            }
        };

        document.addEventListener('mousedown', handlePointerDown);
        return () => document.removeEventListener('mousedown', handlePointerDown);
    }, [supportsPopover, isOpen, focusMenuItem]);

    const handleTriggerClick = (event: React.MouseEvent<HTMLButtonElement>) => {
        event.stopPropagation();
        if (isOpen) {
            closeMenu(false);
        } else {
            const viaKeyboard = event.detail === 0;
            openMenu(viaKeyboard ? 'first' : null);
        }
    };

    const handleTriggerKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
        if (event.key === 'ArrowDown') {
            event.preventDefault();
            event.stopPropagation();
            if (isOpen) {
                focusMenuItem('first');
            } else {
                openMenu('first');
            }
        } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            event.stopPropagation();
            if (isOpen) {
                focusMenuItem('last');
            } else {
                openMenu('last');
            }
        } else if (event.key === 'Escape' && isOpen) {
            event.preventDefault();
            event.stopPropagation();
            closeMenu(true);
        }
    };

    const handleMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            closeMenu(true);
            return;
        }
        if (event.key === 'Tab') {
            closeMenu(false);
            return;
        }
        if (supportsFocusGroup) return;

        if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
            const items = getMenuItems();
            if (items.length === 0) return;
            event.preventDefault();
            event.stopPropagation();
            const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
            let nextIndex = 0;
            if (event.key === 'Home') {
                nextIndex = 0;
            } else if (event.key === 'End') {
                nextIndex = items.length - 1;
            } else if (event.key === 'ArrowDown') {
                nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % items.length;
            } else if (event.key === 'ArrowUp') {
                nextIndex = currentIndex <= 0 ? items.length - 1 : currentIndex - 1;
            }
            items[nextIndex].focus({ preventScroll: true });
        }
    };

    const focusGroupProps = supportsFocusGroup
        ? ({ focusgroup: 'menu nomemory' } as Record<string, string>)
        : ({ role: 'menu' } as Record<string, string>);

    const menuContent = (
        <div
            ref={menuListRef}
            {...focusGroupProps}
            aria-labelledby={triggerId}
            onKeyDown={handleMenuKeyDown}
            className="flex min-w-44 flex-col gap-1 p-1.5"
        >
            <button
                type="button"
                role={supportsFocusGroup ? undefined : 'menuitem'}
                onClick={(e) => {
                    e.stopPropagation();
                    closeMenu(false);
                    onEdit();
                }}
                className="flex min-h-[44px] w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs sm:text-sm font-semibold text-slate-800 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-emerald-600 touch-manipulation dark:text-slate-100 dark:hover:bg-slate-800"
            >
                <Edit size={15} className="shrink-0 text-slate-600 dark:text-slate-300" aria-hidden="true" />
                <span>Edit Guest</span>
            </button>
            <button
                type="button"
                role={supportsFocusGroup ? undefined : 'menuitem'}
                onClick={(e) => {
                    e.stopPropagation();
                    closeMenu(false);
                    onBan();
                }}
                className={cn(
                    'flex min-h-[44px] w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs sm:text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-emerald-600 touch-manipulation',
                    isBanned
                        ? 'text-emerald-800 hover:bg-emerald-50 dark:text-emerald-200 dark:hover:bg-emerald-950/60'
                        : 'text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950/60'
                )}
            >
                <Ban size={15} className="shrink-0" aria-hidden="true" />
                <span>{isBanned ? 'Manage Ban' : 'Ban Guest'}</span>
            </button>
        </div>
    );

    return (
        <div ref={containerRef} className="relative inline-flex">
            <button
                ref={triggerRef}
                id={triggerId}
                type="button"
                aria-haspopup="menu"
                aria-expanded={isOpen}
                aria-controls={menuId}
                aria-label={`More options for ${displayName}`}
                title="More guest options"
                onClick={handleTriggerClick}
                onKeyDown={handleTriggerKeyDown}
                style={{ anchorName } as React.CSSProperties}
                className={cn(
                    'inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200 bg-white px-2.5 text-slate-700 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 active:scale-95 touch-manipulation dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700',
                    isOpen && 'bg-slate-100 border-slate-300 dark:bg-slate-700 dark:border-slate-600'
                )}
            >
                <MoreHorizontal size={18} aria-hidden="true" />
            </button>

            {supportsPopover ? (
                <div
                    ref={popoverRef}
                    id={menuId}
                    style={{ positionAnchor: anchorName } as React.CSSProperties}
                    {...({ popover: 'auto' } as Record<string, string>)}
                    className="guest-more-menu-popover rounded-xl border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900"
                >
                    {menuContent}
                </div>
            ) : (
                isOpen && (
                    <div
                        id={menuId}
                        className="absolute right-0 top-full z-40 mt-1.5 rounded-xl border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900"
                    >
                        {menuContent}
                    </div>
                )
            )}
        </div>
    );
}
