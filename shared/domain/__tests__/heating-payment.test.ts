import { expect, it } from 'vitest'
import type { CardProvidedPaymentResourceProvider } from '../../contract/types'
import { projectHeatingPayment } from '../heating-payment'

const upTo = (limit: number) => Array.from({ length: limit + 1 }, (_, value) => value)
const cardSource = (available: number, index: number): CardProvidedPaymentResourceProvider => ({
  key: `Test_Source${index}:fuel`, sourceCard: `Test_Source${index}`, available,
  covers: [{ resource: 'fuel', costAmount: 1, paymentAmount: 1 }],
  consume: { type: 'cardCounter', playerId: 'p1', cardId: `Test_Source${index}`, resource: 'fuel' },
})
const scenes = upTo(4).flatMap(required => [0, 1].flatMap(discount => upTo(required).flatMap(separateFuel => upTo(2).flatMap(convertedWood =>
  upTo(4).filter(availableFuel => availableFuel >= convertedWood).flatMap(availableFuel => [[], [1], [4], [1, 2], [2, 2]].map(stocks => ({
    required, requiredWithWoodConversion: Math.max(separateFuel, required - discount), separateFuel, convertedWood, availableFuel,
    paymentResourceProviders: stocks.map(cardSource),
  })))))))
const amounts = [undefined, 0, 1, 2, 5]
const choicesFor = (sources: readonly CardProvidedPaymentResourceProvider[]) => amounts.flatMap(fuelUsed =>
  sources.reduce<Record<string, number | undefined>[]>((choices, { key }) =>
    choices.flatMap(choice => amounts.map(amount => ({ ...choice, [key]: amount }))), [{}])
    .map(providerPayments => ({ fuelUsed, providerPayments })))

it('keeps every payment within the demand, what each source holds and what cards may heat', () => {
  const broken = scenes.flatMap(scene => choicesFor(scene.paymentResourceProviders).map(choice => ({ ...scene, ...choice }))).filter(input => {
    const paid = projectHeatingPayment(input)
    const demand = Math.max(paid.required, paid.required < input.required ? 1 : 0)
    const raised = paid.cardPayments.map(({ key, maximum }) => projectHeatingPayment({ ...input, providerPayments: {
      ...Object.fromEntries(paid.cardPayments.map(payment => [payment.key, payment.paid])), [key]: maximum,
    } }).cardPayments.find(payment => payment.key === key)!.paid)
    return paid.fuelUsed < Math.min(input.convertedWood, demand) || paid.fuelUsed > input.availableFuel
      || paid.fuelUsed + paid.cardFuelUsed > demand || paid.cardFuelUsed > paid.required - input.separateFuel
      || paid.cardFuelUsed !== paid.cardPayments.reduce((sum, payment) => sum + payment.paid, 0)
      || paid.cardPayments.some((payment, index) => payment.paid < 0 || payment.paid > payment.maximum
        || payment.maximum > input.paymentResourceProviders[index]!.available || raised[index] !== payment.maximum)
      || paid.missing !== Math.max(0, paid.required - paid.fuelUsed - paid.cardFuelUsed)
  })
  expect(broken).toEqual([])
})

it('heats as well as all sources allow and takes from cards only what the supply cannot pay, unless the player chooses', () => {
  const broken = scenes.filter(scene => {
    const { required, missing, fuelUsed, cardFuelUsed } = projectHeatingPayment(scene)
    const demand = Math.max(required, required < scene.required ? 1 : 0)
    const stock = scene.paymentResourceProviders.reduce((sum, { available }) => sum + available, 0)
    const possible = upTo(scene.availableFuel).filter(supply => supply >= Math.min(scene.convertedWood, demand))
      .flatMap(supply => upTo(stock).filter(cards => cards <= required - scene.separateFuel && supply + cards <= demand)
        .map(cards => Math.max(0, required - supply - cards)))
    return missing !== Math.min(...possible) || (cardFuelUsed > 0 && fuelUsed !== scene.availableFuel)
  })
  expect(broken).toEqual([])
})
