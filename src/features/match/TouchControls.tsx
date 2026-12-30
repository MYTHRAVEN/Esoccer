import { useEffect, useRef, useState } from "react";
import type { Controls } from "../../game/match/matchView";

interface Props { controls: Controls; rotated: boolean; hasBall: boolean }

/** Floating left-thumb joystick plus context-sensitive action buttons. */
export default function TouchControls({ controls, rotated, hasBall }: Props) {
  const [stick, setStick] = useState<{ ox: number; oy: number; x: number; y: number } | null>(null);
  const origin = useRef<{ id: number; cx: number; cy: number; ox: number; oy: number } | null>(null);
  const [power, setPower] = useState(0);
  const charge = useRef<{ start: number; raf: number } | null>(null);
  const R = 52;

  // the pad disappears for replays and set pieces: never leave a direction stuck
  useEffect(() => () => {
    controls.jx = controls.jy = 0;
    controls.sprint = false;
    if (charge.current) cancelAnimationFrame(charge.current.raf);
  }, [controls]);

  const down = (e: React.PointerEvent<HTMLDivElement>) => {
    if (origin.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const r = e.currentTarget.getBoundingClientRect();
    // element-local origin, also when the whole stage is rotated by 90°
    const ox = rotated ? e.clientY - r.top : e.clientX - r.left;
    const oy = rotated ? r.right - e.clientX : e.clientY - r.top;
    origin.current = { id: e.pointerId, cx: e.clientX, cy: e.clientY, ox, oy };
    setStick({ ox, oy, x: 0, y: 0 });
  };
  const move = (e: React.PointerEvent) => {
    const o = origin.current;
    if (!o || o.id !== e.pointerId) return;
    let dx = e.clientX - o.cx, dy = e.clientY - o.cy;
    if (rotated) [dx, dy] = [dy, -dx];
    const l = Math.hypot(dx, dy);
    if (l > R) { dx = (dx / l) * R; dy = (dy / l) * R; }
    controls.jx = dx / R;
    controls.jy = -dy / R;
    setStick({ ox: o.ox, oy: o.oy, x: dx, y: dy });
  };
  const up = (e: React.PointerEvent) => {
    if (origin.current?.id !== e.pointerId) return;
    origin.current = null;
    controls.jx = controls.jy = 0;
    setStick(null);
  };

  const startShot = () => {
    if (!hasBall) { controls.shoot = 0.5; return; }
    const start = performance.now();
    const tick = () => {
      setPower(Math.min(1, (performance.now() - start) / 800));
      charge.current!.raf = requestAnimationFrame(tick);
    };
    charge.current = { start, raf: requestAnimationFrame(tick) };
  };
  const endShot = (fire: boolean) => {
    const c = charge.current;
    if (!c) return;
    cancelAnimationFrame(c.raf);
    charge.current = null;
    if (fire) controls.shoot = Math.max(0.2, Math.min(1, (performance.now() - c.start) / 800));
    setPower(0);
  };

  const btn = "absolute flex select-none items-center justify-center rounded-full border-2 text-center font-black uppercase leading-tight shadow-lg shadow-black/50 backdrop-blur-sm active:scale-90 transition-transform touch-none";
  const press = (fn: () => void) => ({ onPointerDown: (e: React.PointerEvent) => { e.currentTarget.setPointerCapture(e.pointerId); fn(); } });

  return (
    <>
      <div className="absolute bottom-0 left-0 top-16 w-[42%] touch-none" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <div className="pointer-events-none absolute h-28 w-28 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white/30 bg-black/20" style={stick ? { left: stick.ox, top: stick.oy } : { left: "max(6rem, calc(env(safe-area-inset-left) + 5rem))", top: "calc(100% - 5rem)" }}>
          <div className="absolute left-1/2 top-1/2 h-12 w-12 rounded-full bg-white/70" style={{ transform: `translate(calc(-50% + ${stick?.x ?? 0}px), calc(-50% + ${stick?.y ?? 0}px))` }} />
        </div>
      </div>
      <div className="absolute bottom-[max(0.5rem,env(safe-area-inset-bottom))] right-[max(0.5rem,env(safe-area-inset-right))] h-48 w-52">
        <button className={`${btn} bottom-2 right-2 h-[5.2rem] w-[5.2rem] border-rose-300 bg-rose-600/70 text-xs`} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); startShot(); }} onPointerUp={() => endShot(true)} onPointerCancel={() => endShot(false)}>
          {hasBall ? "Shoot" : "Tackle"}
        </button>
        <button className={`${btn} bottom-1 right-[6.4rem] h-[4.6rem] w-[4.6rem] border-sky-300 bg-sky-600/70 text-xs`} {...press(() => (controls.pass = true))}>{hasBall ? "Pass" : "Switch"}</button>
        {hasBall && <button className={`${btn} bottom-[6.2rem] right-1 h-16 w-16 border-amber-200 bg-amber-500/70 text-[10px]`} {...press(() => (controls.through = true))}>Through</button>}
        <button className={`${btn} bottom-[5.6rem] right-[5.6rem] h-16 w-16 border-lime-200 bg-lime-500/60 text-[10px]`} {...press(() => (controls.sprint = true))} onPointerUp={() => (controls.sprint = false)} onPointerCancel={() => (controls.sprint = false)}>Sprint</button>
        {power > 0 && <div className="absolute -top-3 right-2 h-3 w-40 overflow-hidden rounded-full border border-white/40 bg-black/60"><div className="h-full bg-gradient-to-r from-lime-300 via-amber-300 to-rose-500" style={{ width: `${power * 100}%` }} /></div>}
      </div>
    </>
  );
}
