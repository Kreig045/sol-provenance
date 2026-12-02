import { z } from 'zod';
import { addressSchema } from './model.js';

export const nameSchema = z.string().min(1);
const primitiveSchema = z.enum([
  'bool', 'u8', 'i8', 'u16', 'i16', 'u32', 'i32', 'f32', 'u64', 'i64', 'f64',
  'u128', 'i128', 'u256', 'i256', 'bytes', 'string', 'pubkey',
]);
type GenericArgument = { kind: 'type'; type: IdlType } | { kind: 'const'; value: string };
export type IdlType = z.infer<typeof primitiveSchema>
  | { option: IdlType } | { vec: IdlType } | { array: [IdlType, number | { generic: string }] }
  | { defined: { name: string; generics?: GenericArgument[] } } | { generic: string };

export const idlTypeSchema: z.ZodType<IdlType> = z.lazy(() => z.union([
  primitiveSchema,
  z.strictObject({ option: idlTypeSchema }),
  z.strictObject({ vec: idlTypeSchema }),
  z.strictObject({ array: z.tuple([idlTypeSchema, z.union([z.int().nonnegative(), z.strictObject({ generic: nameSchema })])]) }),
  z.strictObject({ defined: z.strictObject({
    name: nameSchema,
    generics: z.array(z.discriminatedUnion('kind', [
      z.strictObject({ kind: z.literal('type'), type: idlTypeSchema }),
      z.strictObject({ kind: z.literal('const'), value: z.string() }),
    ])).optional(),
  }) }),
  z.strictObject({ generic: nameSchema }),
]));

export const idlFieldSchema = z.object({ name: nameSchema, type: idlTypeSchema });

export type InstructionAccount = {
  name: string; signer?: boolean; writable?: boolean; optional?: boolean; accounts?: InstructionAccount[];
};
const instructionAccountSchema: z.ZodType<InstructionAccount> = z.lazy(() => z.object({
  name: nameSchema, signer: z.boolean().optional(), writable: z.boolean().optional(),
  optional: z.boolean().optional(), accounts: z.array(instructionAccountSchema).optional(),
}));
const discriminatorSchema = z.array(z.int().min(0).max(255));
export function uniqueNames(items: { name: string }[]): boolean {
  return new Set(items.map(({ name }) => name)).size === items.length;
}
const typeDefinitionSchema = z.object({
  name: nameSchema,
  serialization: z.unknown().optional(),
  generics: z.array(z.unknown()).optional(),
  type: z.unknown(),
});

export const idlSchema = z.object({
  address: addressSchema,
  metadata: z.object({ spec: z.literal('0.1.0') }),
  accounts: z.array(z.object({ name: nameSchema, discriminator: discriminatorSchema })).refine(uniqueNames).default([]),
  types: z.array(typeDefinitionSchema).refine(uniqueNames).default([]),
  instructions: z.array(z.object({
    name: nameSchema,
    discriminator: discriminatorSchema,
    args: z.array(idlFieldSchema).refine(uniqueNames),
    accounts: z.array(instructionAccountSchema).refine(uniqueNames),
  })).refine(uniqueNames),
});

export type AnchorIdl = z.infer<typeof idlSchema>;

export function accountTypeDefinitions(idl: AnchorIdl) {
  const types = new Map(idl.types.map((type) => [type.name, type]));
  return new Map(idl.accounts.map(({ name }) => [name, types.get(name)]));
}
