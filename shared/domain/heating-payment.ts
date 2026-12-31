import type { CardProvidedPaymentResourceProvider, PaymentResourceMap } from '../contract/types'

export type HeatingCardPayment = Pick<CardProvidedPaymentResourceProvider, 'key' | 'consume'> & {
  paid: number
  maximum: number
}

export const projectHeatingPayment = ({
  required, requiredWithWoodConversion, convertedWood, availableFuel, fuelUsed,
  separateFuel = 0, paymentResourceProviders = [], providerPayments = {},
}: {
  required: number
  requiredWithWoodConversion: number
  convertedWood: number
  availableFuel: number
  fuelUsed?: number
  separateFuel?: number
  paymentResourceProviders?: readonly CardProvidedPaymentResourceProvider[]
  providerPayments?: PaymentResourceMap
}) => {
  const canHeatWithWood = convertedWood > 0 && availableFuel > 0
  const effectiveRequired = canHeatWithWood ? requiredWithWoodConversion : required
  const activationFuel = canHeatWithWood && effectiveRequired < required ? 1 : 0
  const maximumBeside = (cardFuel: number) =>
    Math.min(Math.max(effectiveRequired - cardFuel, activationFuel), Math.max(0, availableFuel))
  const minimum = Math.min(convertedWood, maximumBeside(0))
  const openToCards = Math.max(0, effectiveRequired - Math.max(minimum, separateFuel))
  const missingInSupply = effectiveRequired - maximumBeside(0)
  let cardFuelUsed = 0
  const paidByCards = paymentResourceProviders.map(({ key, available }) => {
    const wanted = providerPayments[key] ?? missingInSupply - cardFuelUsed
    const paid = Math.max(0, Math.min(available, openToCards - cardFuelUsed, wanted))
    cardFuelUsed += paid
    return paid
  })
  const cardPayments = paymentResourceProviders.map(({ key, consume, available }, index): HeatingCardPayment => {
    const paid = paidByCards[index]!
    return { key, consume, paid, maximum: Math.min(available, paid + openToCards - cardFuelUsed) }
  })
  const maximum = maximumBeside(cardFuelUsed)
  const paid = Math.min(maximum, Math.max(minimum, fuelUsed ?? maximum))
  return {
    required: effectiveRequired, minimum, maximum, fuelUsed: paid, woodToFuel: minimum,
    cardPayments, cardFuelUsed, missing: Math.max(0, effectiveRequired - paid - cardFuelUsed),
  }
}
