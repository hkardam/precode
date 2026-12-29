import { rhythmDescriptions, rhythmLabels, rhythmSchema } from '@cadence/contracts';
import type { SelectHTMLAttributes } from 'react';

export function RhythmSelect(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className="pc-select pc-select--md pc-select--full" {...props}>
      {rhythmSchema.options.map((rhythm) => (
        <option key={rhythm} value={rhythm}>
          {rhythmLabels[rhythm]} · {rhythmDescriptions[rhythm]}
        </option>
      ))}
    </select>
  );
}
