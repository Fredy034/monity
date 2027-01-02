type RadioCardProps = {
  name: string;
  label: string;
  help: string;
  checked: boolean;
  onSelect: () => void;
};

/** One option of a group. Wrap the group in a fieldset with a legend and give every option the same name. */
export function RadioCard({ name, label, help, checked, onSelect }: RadioCardProps) {
  return (
    <label className='flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-surface p-3 text-sm has-checked:border-action has-focus-visible:ring-4 has-focus-visible:ring-action/30'>
      <input
        type='radio'
        name={name}
        checked={checked}
        onChange={onSelect}
        className='mt-0.5 size-4 shrink-0 accent-action outline-none'
      />
      <span>
        <span className='block font-semibold text-content'>{label}</span>
        <span className='block text-content-muted'>{help}</span>
      </span>
    </label>
  );
}
