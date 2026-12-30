import type { CropStack, Field, PlayerState } from '../contract/types'

export const fieldIsEmpty = (f: Field): boolean => f.stacks.length === 0

export const fieldTopStack = (f: Field): CropStack | undefined =>
  f.stacks[f.stacks.length - 1]

export const fieldBottomStack = (f: Field): CropStack | undefined => f.stacks[0]

export const fieldHasCrop = (f: Field, kind: CropStack['kind']): boolean =>
  f.stacks.some((s) => s.kind === kind)

export const fieldTotalRemaining = (f: Field): number =>
  f.stacks.reduce((acc, s) => acc + s.remaining, 0)

export const fieldPopIfDepleted = (f: Field): void => {
  while (
    f.stacks.length > 0 &&
    (f.stacks[f.stacks.length - 1]?.remaining ?? 0) <= 0
  ) {
    f.stacks.pop()
  }
}

export const fieldDecrementTop = (f: Field): void => {
  const top = f.stacks[f.stacks.length - 1]
  if (!top) return
  top.remaining -= 1
  fieldPopIfDepleted(f)
}

const removeFieldFood = (field: Field, amount: number): number => {
  const removed = Math.min(field.food ?? 0, amount)
  if (removed <= 0) return 0
  const left = field.food! - removed
  if (left > 0) field.food = left
  else delete field.food
  return removed
}

const takeFieldFood = (player: PlayerState, field: Field, amount: number): number => {
  const taken = removeFieldFood(field, amount)
  player.resources.food += taken
  return taken
}

export const harvestFieldFood = (player: PlayerState, field: Field): number =>
  takeFieldFood(player, field, 1)

export const takeFoodFromEmptiedField = (player: PlayerState, field: Field): number =>
  field.stacks.length > 0 ? 0 : takeFieldFood(player, field, Infinity)

export const discardFoodFromEmptiedField = (field: Field): number =>
  field.stacks.length > 0 ? 0 : removeFieldFood(field, Infinity)

export const fieldFindStackOfKind = (
  f: Field,
  kind: CropStack['kind'],
): CropStack | undefined => f.stacks.find((s) => s.kind === kind)

export const countFieldsWithCrop = (
  fields: Field[],
  kind: CropStack['kind'],
): number => fields.filter((f) => fieldHasCrop(f, kind)).length

export const countEmptyFields = (fields: Field[]): number =>
  fields.filter(fieldIsEmpty).length
