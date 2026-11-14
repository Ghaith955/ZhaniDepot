import { useEffect, useRef, useState } from 'react';

export default function CountUp({ value, format = (v) => Math.round(v) }) {
  const [v, setV] = useState(0);
  const from = useRef(0);

  useEffect(() => {
    const start = performance.now(), a = from.current, b = value, dur = 800;
    let raf;
    const tick = (now) => {
      const p = Math.min((now - start) / dur, 1);
      const e = 1 - Math.pow(1 - p, 3);
      setV(a + (b - a) * e);
      if (p < 1) raf = requestAnimationFrame(tick);
      else from.current = b;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);

  return <>{format(v)}</>;
}
