/** "01  PAINTING" over a rule, with an optional note on the right. */
export function SectionHeader({
  number,
  label,
  note,
}: {
  number: number;
  label: string;
  note?: string;
}) {
  return (
    <div className="flex items-baseline gap-4 border-t border-ink pt-3.5 text-[13px] text-subtle">
      <span className="font-display text-[22px] font-semibold text-ink">
        {String(number).padStart(2, "0")}
      </span>
      <span className="tracking-[0.1em] uppercase">{label}</span>
      <span className="flex-1" />
      {note && <span>{note}</span>}
    </div>
  );
}
