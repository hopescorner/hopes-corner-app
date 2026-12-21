'use client';

import { useEffect, useRef, useState } from 'react';
import { Eraser, PenTool } from 'lucide-react';
import { cn } from '@/lib/utils/cn';

interface SignaturePadProps {
    onChange: (dataUrl: string | null) => void;
    disabled?: boolean;
    label?: string;
}

export function SignaturePad({
    onChange,
    disabled = false,
    label = 'Guest digital signature',
}: SignaturePadProps) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const logicalSizeRef = useRef({ width: 480, height: 160 });
    const isDrawingRef = useRef(false);
    const hasDrawnRef = useRef(false);
    const [hasSignature, setHasSignature] = useState(false);

    const initCanvas = () => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const rect = canvas.getBoundingClientRect();
        const width = Math.max(300, Math.round(rect.width || 480));
        const height = Math.max(140, Math.round(rect.height || 160));
        const ratio = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;

        logicalSizeRef.current = { width, height };
        canvas.width = width * ratio;
        canvas.height = height * ratio;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.strokeStyle = '#111827';
        ctx.lineWidth = 2.4;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
    };

    useEffect(() => {
        initCanvas();
        const canvas = canvasRef.current;
        if (!canvas || typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver((entries) => {
            if (hasDrawnRef.current) return;
            const entry = entries[0];
            if (!entry) return;
            const { width, height } = entry.contentRect;
            if (width > 0 && height > 0 && (Math.round(width) !== logicalSizeRef.current.width || Math.round(height) !== logicalSizeRef.current.height)) {
                initCanvas();
            }
        });
        observer.observe(canvas);
        return () => observer.disconnect();
    }, []);

    const getPoint = (event: React.PointerEvent<HTMLCanvasElement>) => {
        const canvas = canvasRef.current;
        if (!canvas) return { x: 0, y: 0 };
        const rect = canvas.getBoundingClientRect();
        const scaleX = rect.width > 0 ? logicalSizeRef.current.width / rect.width : 1;
        const scaleY = rect.height > 0 ? logicalSizeRef.current.height / rect.height : 1;
        return {
            x: (event.clientX - rect.left) * scaleX,
            y: (event.clientY - rect.top) * scaleY,
        };
    };

    const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
        if (disabled) return;
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (!canvas || !ctx) return;

        event.preventDefault();
        canvas.setPointerCapture?.(event.pointerId);
        const { x, y } = getPoint(event);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + 0.01, y + 0.01);
        ctx.stroke();
        isDrawingRef.current = true;
        hasDrawnRef.current = true;
        setHasSignature(true);
    };

    const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
        if (disabled || !isDrawingRef.current) return;
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (!canvas || !ctx) return;

        event.preventDefault();
        const { x, y } = getPoint(event);
        ctx.lineTo(x, y);
        ctx.stroke();
    };

    const finishStroke = (event: React.PointerEvent<HTMLCanvasElement>) => {
        if (!isDrawingRef.current) return;
        isDrawingRef.current = false;
        const canvas = canvasRef.current;
        canvas?.releasePointerCapture?.(event.pointerId);
        if (canvas && hasDrawnRef.current) {
            onChange(canvas.toDataURL('image/png'));
        }
    };

    const handleClear = () => {
        hasDrawnRef.current = false;
        isDrawingRef.current = false;
        setHasSignature(false);
        initCanvas();
        onChange(null);
    };

    return (
        <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                    <PenTool size={13} className="text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                    {label}
                </span>
                <button
                    type="button"
                    onClick={handleClear}
                    disabled={disabled || !hasSignature}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                    <Eraser size={13} aria-hidden="true" />
                    Clear
                </button>
            </div>

            <div className="relative overflow-hidden rounded-xl border-2 border-dashed border-slate-300 bg-white dark:border-slate-600">
                <canvas
                    ref={canvasRef}
                    aria-label={label}
                    role="img"
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={finishStroke}
                    onPointerCancel={finishStroke}
                    className={cn(
                        'block h-40 w-full touch-none select-none',
                        disabled ? 'cursor-not-allowed opacity-60' : 'cursor-crosshair',
                    )}
                />
                {!hasSignature && (
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                        <span className="text-sm font-medium text-slate-600">
                            Sign here with finger, stylus, or mouse
                        </span>
                    </div>
                )}
                <div className="pointer-events-none absolute inset-x-6 bottom-5 border-b border-slate-200" />
            </div>
        </div>
    );
}
