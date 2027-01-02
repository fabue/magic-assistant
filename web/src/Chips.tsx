/** Chosen values that go away with a click. */
export function Chips({ items, onRemove }: { items: { id: string; label: string }[]; onRemove: (id: string) => void }) {
  if (items.length === 0) return null;
  return (
    <div className="tags">
      {items.map(({ id, label }) => (
        <button key={id} type="button" className="tag" aria-label={`Remove ${label}`} onClick={() => onRemove(id)}>{label} ×</button>
      ))}
    </div>
  );
}
