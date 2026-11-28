import { useRef } from 'react';

interface TouchSteerPadProps {
  onSteer: (val: number) => void;
  onPush: (active: boolean) => void;
}

/**
 * Full-screen invisible mobile touch carving layer (sits beneath HUD buttons).
 * Slide horizontally anywhere to carve smoothly (-1..+1) and pump S-curves on phones!
 * Slide slightly upward while carving to push-accelerate.
 */
export function TouchSteerPad({ onSteer, onPush }: TouchSteerPadProps) {
  const activePointer = useRef<number | null>(null);
  const startX = useRef(0);
  const startY = useRef(0);

  return (
    <div
      className="touch-steer-pad"
      onPointerDown={(e) => {
        if (e.pointerType === 'mouse') return; // Desktop uses A/D keys; touch/pen uses fluid slide carving
        activePointer.current = e.pointerId;
        startX.current = e.clientX;
        startY.current = e.clientY;
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (activePointer.current !== e.pointerId) return;
        const dx = e.clientX - startX.current;
        const dy = e.clientY - startY.current;
        const steer = Math.max(-1, Math.min(1, dx / 72));
        onSteer(steer);
        onPush(dy < -55);
      }}
      onPointerUp={(e) => {
        if (activePointer.current !== e.pointerId) return;
        activePointer.current = null;
        onSteer(0);
        onPush(false);
      }}
      onPointerCancel={(e) => {
        if (activePointer.current !== e.pointerId) return;
        activePointer.current = null;
        onSteer(0);
        onPush(false);
      }}
    />
  );
}
