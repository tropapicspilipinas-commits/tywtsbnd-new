import s from "./voicemails.module.css";

export default function Wave({ peaks }: { peaks: number[] }) {
  const points = peaks.map((v, i) => `${i},${50 + (i % 2 ? 1 : -1) * Math.max(0.6, v * 0.46)}`).join(" ");
  return (
    <svg className={s.wave} viewBox={`0 0 ${peaks.length - 1} 100`} preserveAspectRatio="none" aria-hidden="true">
      <polyline points={points} fill="none" stroke="currentColor" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
