/** Arc the nearest free edge around the pickup point. Geometry is sampled
 * once at pickup, never in the pointermove handler. Coordinates are local. */
export function pickupArc(u: number, v: number, w: number, h: number) {
  const edges = [v*h, (1-u)*w, (1-v)*h, u*w];
  const side = edges.indexOf(Math.min(...edges));
  const across = side % 2 === 0;
  const length = across ? w : h;
  const center = across ? u : v;
  const radius = Math.max(34,Math.min(138,length*.42));
  const depth = Math.min(13,Math.min(w,h)*.068);
  const polygon = (amount: number) => {
    const points: string[] = [];
    for (let edge=0; edge<4; edge++) {
      const samples = edge === side ? 24 : 1;
      for (let i=0;i<samples;i++) {
        const t = edge < 2 ? i/samples : 1-i/samples;
        const distance = (t-center)*length/radius;
        const bow = edge === side ? amount*depth*Math.exp(-distance*distance*2.6)*Math.sin(Math.PI*t)**.4 : 0;
        const x = edge === 1 ? w-bow : edge === 3 ? bow : w*t;
        const y = edge === 0 ? bow : edge === 2 ? h-bow : h*t;
        points.push(x.toFixed(2)+'px '+y.toFixed(2)+'px');
      }
    }
    return 'polygon('+points.join(',')+')';
  };
  return [polygon(0), polygon(1), polygon(.58)];
}
