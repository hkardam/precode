import { z } from 'zod';

export const tagNameSchema = z.string().trim().min(1).max(40);
const color = z
  .string()
  .regex(/^#[0-9a-f]{6}$/i, 'Use a colour like #3b82f6')
  .toLowerCase();

export const tagSchema = z.object({ name: z.string(), color: z.string() });
export type Tag = z.infer<typeof tagSchema>;

/** Offered first. Any other colour works too, because tags only use it for a dot and a light tint. */
export const tagPalette = [
  { name: 'Grey', color: '#8b8d98' },
  { name: 'Red', color: '#e5484d' },
  { name: 'Orange', color: '#f0802c' },
  { name: 'Yellow', color: '#e2b203' },
  { name: 'Green', color: '#30a46c' },
  { name: 'Teal', color: '#12a594' },
  { name: 'Blue', color: '#3b82f6' },
  { name: 'Purple', color: '#8e4ec6' },
  { name: 'Pink', color: '#e0559d' },
  { name: 'Brown', color: '#a07553' },
] as const;

export const defaultTagColor: string = tagPalette[0].color;

/** Gives new tags different colours, for when nobody chose one. */
export const nextTagColor = (count: number): string => tagPalette[(count + 1) % tagPalette.length]!.color;

export const addTagSchema = z.object({ name: tagNameSchema, color: color.optional() });
export type AddTagInput = z.input<typeof addTagSchema>;

export const updateTagSchema = z.object({
  name: tagNameSchema,
  newName: tagNameSchema.optional(),
  color: color.optional(),
});
export type UpdateTagInput = z.input<typeof updateTagSchema>;

export const removeTagSchema = z.object({ name: tagNameSchema });
export type RemoveTagInput = z.input<typeof removeTagSchema>;
