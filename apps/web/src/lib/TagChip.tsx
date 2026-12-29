import type { Tag } from '@cadence/contracts';
import { Icon } from '@cadence/ui';
import type { CSSProperties } from 'react';

export const tagStyle = (color: string) => ({ '--tag': color }) as CSSProperties;

export const TagDot = ({ color }: { color: string }) => (
  <span className="tag-dot" style={tagStyle(color)} aria-hidden="true" />
);

export function TagChip({ tag, onRemove }: { tag: Tag; onRemove?: () => void }) {
  return (
    <span className="pc-chip tag-chip" style={tagStyle(tag.color)}>
      <TagDot color={tag.color} />
      {tag.name}
      {onRemove && (
        <button type="button" className="tag-chip__remove" aria-label={`Remove tag ${tag.name}`} onClick={onRemove}>
          <Icon name="close" />
        </button>
      )}
    </span>
  );
}
