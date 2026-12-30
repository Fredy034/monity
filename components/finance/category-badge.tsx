type CategoryBadgeProps = {
  category?: { name: string; color: string | null };
  fallbackLabel: string;
};

export function CategoryBadge({ category, fallbackLabel }: CategoryBadgeProps) {
  return (
    <span className='inline-flex items-center gap-1 rounded-full border border-line bg-surface-muted px-2 py-0.5 text-xs font-medium text-content-muted'>
      <span className='h-1.5 w-1.5 rounded-full' style={{ backgroundColor: category?.color ?? '#94A3B8' }} />
      {category?.name ?? fallbackLabel}
    </span>
  );
}
