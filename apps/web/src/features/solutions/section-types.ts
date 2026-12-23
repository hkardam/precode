import type { SectionType } from '@precode/contracts';
import type { IconName } from '@precode/ui';

export const sectionTypes: Record<SectionType, { icon: IconName; description: string }> = {
  text: { icon: 'text', description: 'Plain writing' },
  checklist: { icon: 'checklist', description: 'Steps or acceptance criteria to tick off' },
  callout: { icon: 'callout', description: 'A note or warning that should stand out' },
  code: { icon: 'code', description: 'A snippet with a language' },
  diagram: { icon: 'diagram', description: 'Boxes and arrows from simple lines' },
};
