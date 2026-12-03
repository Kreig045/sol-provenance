import { z } from 'zod';
import { accountTypeDefinitions, type AnchorIdl, idlFieldSchema, idlTypeSchema,
  nameSchema, uniqueNames, type IdlType,
} from './idl-model.js';

interface Field {
  name: string;
  layout: Layout;
}
interface Variant {
  name: string;
  fields: Field[];
}
type Layout = { kind: 'scalar'; type: string }
  | { kind: 'array'; length: number; item: Layout }
  | { kind: 'vec' | 'option'; item: Layout }
  | { kind: 'struct'; fields: Field[] }
  | { kind: 'enum'; variants: Variant[] };

type AccountLayout = { status: 'available'; layout: Layout } | { status: 'unavailable'; reason: string };

const fieldsSchema = z.union([z.array(idlFieldSchema).refine(uniqueNames), z.array(idlTypeSchema)]).optional();
const definitionSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('struct'), fields: fieldsSchema }),
  z.object({ kind: z.literal('enum'), variants: z.array(z.object({ name: nameSchema, fields: fieldsSchema }))
    .min(1).max(256).refine(uniqueNames) }),
  z.object({ kind: z.literal('type'), alias: idlTypeSchema }),
]);

export function resolveAccountLayouts(idl: AnchorIdl): Map<string, AccountLayout> {
  const definitions = new Map(idl.types.map((type) => [type.name, type]));
  const cache = new Map<string, Layout>();
  const active = new Set<string>();

  function resolveType(type: IdlType): Layout {
    if (type === 'bytes') return { kind: 'vec', item: { kind: 'scalar', type: 'u8' } };
    if (typeof type === 'string') return { kind: 'scalar', type };
    if ('option' in type) return { kind: 'option', item: resolveType(type.option) };
    if ('vec' in type) return { kind: 'vec', item: resolveType(type.vec) };
    if ('array' in type && typeof type.array[1] === 'number') {
      return { kind: 'array', item: resolveType(type.array[0]), length: type.array[1] };
    }
    if ('defined' in type && !type.defined.generics?.length) return resolveDefinition(type.defined.name);
    throw new Error('Unresolved generic Borsh type');
  }

  function fields(entries: z.infer<typeof fieldsSchema>): Field[] {
    return (entries ?? []).map((entry, index) => {
      if (typeof entry === 'object' && 'name' in entry) return { name: entry.name, layout: resolveType(entry.type) };
      return { name: String(index), layout: resolveType(entry) };
    });
  }

  function resolveDefinition(name: string): Layout {
    const saved = cache.get(name);
    if (saved) return saved;
    if (active.has(name)) throw new Error('Recursive type: ' + name);
    const definition = definitions.get(name);
    if (!definition) throw new Error('Missing type definition: ' + name);
    if (definition.serialization !== undefined && definition.serialization !== 'borsh') {
      throw new Error('Unsupported serialization: ' + name);
    }
    if (definition.generics?.length) throw new Error('Unresolved generic type: ' + name);
    const parsed = definitionSchema.safeParse(definition.type);
    if (!parsed.success) throw new Error('Unsupported type definition: ' + name);
    const type = parsed.data;
    active.add(name);
    try {
      let layout: Layout;
      switch (type.kind) {
        case 'struct': layout = { kind: 'struct', fields: fields(type.fields) }; break;
        case 'enum': layout = { kind: 'enum', variants: type.variants.map((variant) =>
          ({ name: variant.name, fields: fields(variant.fields) })) }; break;
        case 'type': layout = resolveType(type.alias); break;
      }
      cache.set(name, layout);
      return layout;
    } finally {
      active.delete(name);
    }
  }

  return new Map([...accountTypeDefinitions(idl)].map(([name]): [string, AccountLayout] => {
    try {
      return [name, { status: 'available', layout: resolveDefinition(name) }];
    } catch (failure) {
      if (!(failure instanceof Error)) throw failure;
      return [name, { status: 'unavailable', reason: failure.message }];
    }
  }));
}

interface LayoutChange {
  kind: 'field-type' | 'array-length' | `${'field' | 'variant'}-${'added' | 'removed' | 'order'}`;
  path: string[];
  before?: string[] | string | number;
  after?: string[] | string | number;
}

function compareMemberNames(
  before: { name: string }[], after: { name: string }[], path: string[], changes: LayoutChange[], member: 'field' | 'variant',
) {
  const beforeNames = before.map(({ name }) => name);
  const afterNames = after.map(({ name }) => name);
  const oldNames = new Set(beforeNames);
  const newNames = new Set(afterNames);
  for (const name of beforeNames) {
    if (!newNames.has(name)) changes.push({ kind: `${member}-removed`, path: [...path, name] });
  }
  for (const name of afterNames) {
    if (!oldNames.has(name)) changes.push({ kind: `${member}-added`, path: [...path, name] });
  }
  const previousOrder = beforeNames.filter((name) => newNames.has(name));
  const proposedOrder = afterNames.filter((name) => oldNames.has(name));
  const orderChanged = member === 'variant'
    ? beforeNames.some((name, index) => newNames.has(name) && afterNames.indexOf(name) !== index)
    : previousOrder.some((name, index) => name !== proposedOrder[index]);
  if (orderChanged) {
    changes.push({ kind: `${member}-order`, path, before: member === 'variant' ? beforeNames : previousOrder,
      after: member === 'variant' ? afterNames : proposedOrder });
  }
}

function compareFields(before: Field[], after: Field[], path: string[], changes: LayoutChange[]) {
  compareMemberNames(before, after, path, changes, 'field');
  const previous = new Map(before.map((field) => [field.name, field.layout]));
  for (const field of after) {
    const layout = previous.get(field.name);
    if (layout) compareLayout(layout, field.layout, [...path, field.name], changes);
  }
}

function compareVariants(before: Variant[], after: Variant[], path: string[], changes: LayoutChange[]) {
  compareMemberNames(before, after, path, changes, 'variant');
  const previous = new Map(before.map((variant) => [variant.name, variant.fields]));
  for (const variant of after) {
    const fields = previous.get(variant.name);
    if (fields) compareFields(fields, variant.fields, [...path, variant.name], changes);
  }
}

function compareLayout(before: Layout, after: Layout, path: string[], changes: LayoutChange[]) {
  const previousType = before.kind === 'scalar' ? before.type : before.kind;
  const proposedType = after.kind === 'scalar' ? after.type : after.kind;
  if (previousType !== proposedType) {
    changes.push({ kind: 'field-type', path, before: previousType, after: proposedType });
    return;
  }
  if (before.kind === 'array' && after.kind === 'array' && before.length !== after.length) {
    changes.push({ kind: 'array-length', path, before: before.length, after: after.length });
  }
  if (before.kind === 'struct' && after.kind === 'struct') {
    compareFields(before.fields, after.fields, path, changes);
  }
  if (before.kind === 'enum' && after.kind === 'enum') {
    compareVariants(before.variants, after.variants, path, changes);
  }
  if ('item' in before && 'item' in after && before.kind === after.kind) {
    compareLayout(before.item, after.item, [...path, 'item'], changes);
  }
}

export function compareAccountLayouts(before: AnchorIdl, after: AnchorIdl) {
  const current = resolveAccountLayouts(before);
  const proposed = resolveAccountLayouts(after);
  const accounts = [...new Set([...current.keys(), ...proposed.keys()])].sort();
  return accounts.map((account) => {
    const previous = current.get(account);
    const next = proposed.get(account);
    if (!previous || !next) return { account, status: previous ? 'removed' : 'added' };
    if (previous.status === 'unavailable' || next.status === 'unavailable') {
      return {
        account, status: 'unavailable',
        current: previous.status === 'unavailable' ? previous.reason : null,
        proposed: next.status === 'unavailable' ? next.reason : null,
      };
    }
    const changes: LayoutChange[] = [];
    compareLayout(previous.layout, next.layout, [], changes);
    return { account, status: 'compared', changes };
  });
}
