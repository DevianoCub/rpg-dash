import type { AttributeView, DayView } from '../../shared/api.ts';

export function Radar({ attributes }: { attributes: AttributeView[] }) {
  const size = 280;
  const center = size / 2;
  const radius = 98;
  const count = attributes.length;

  const angleFor = (index: number) => (Math.PI * 2 * index) / count - Math.PI / 2;
  const pointFor = (index: number, distance: number): [number, number] => [
    center + Math.cos(angleFor(index)) * distance,
    center + Math.sin(angleFor(index)) * distance,
  ];
  const polygonFor = (distance: (index: number) => number) =>
    attributes.map((_, index) => pointFor(index, distance(index)).join(',')).join(' ');

  const shape = polygonFor((index) => radius * ((attributes[index]?.score ?? 0) / 100));

  return (
    <svg className="radar" viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Attribute radar">
      {[0.25, 0.5, 0.75, 1].map((ring) => (
        <polygon key={ring} className="radar-ring" points={polygonFor(() => radius * ring)} />
      ))}

      {attributes.map((attribute, index) => {
        const [x, y] = pointFor(index, radius);
        return <line key={attribute.id} className="radar-axis" x1={center} y1={center} x2={x} y2={y} />;
      })}

      <polygon className="radar-shape" points={shape} />

      {attributes.map((attribute, index) => {
        const [x, y] = pointFor(index, radius * (attribute.score / 100));
        return <circle key={attribute.id} className="radar-point" cx={x} cy={y} r={4} />;
      })}

      {attributes.map((attribute, index) => {
        const [x, y] = pointFor(index, radius + 20);
        return (
          <text key={attribute.id} className="radar-label" x={x} y={y} textAnchor="middle" dominantBaseline="middle">
            {attribute.id}
          </text>
        );
      })}
    </svg>
  );
}

export function Heatmap({ days }: { days: DayView[] }) {
  const max = Math.max(1, ...days.map((day) => day.xp));

  return (
    <div className="heatmap" role="img" aria-label="XP heatmap for the last 28 days">
      {days.map((day) => {
        const level = day.xp <= 0 ? 0 : Math.min(4, Math.max(1, Math.ceil((day.xp / max) * 4)));
        return (
          <div
            key={day.day}
            className={`heat-cell level-${level}`}
            title={`${day.day} · ${Math.round(day.xp)} XP · ${Math.round(day.minutes)} min`}
          />
        );
      })}
    </div>
  );
}
