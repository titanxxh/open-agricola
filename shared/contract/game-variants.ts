export const isMoorBalanceRulesEnabled = (configuration?: {
  enableFarmersOfTheMoor?: unknown
  enableMoorBalanceRules?: unknown
}): boolean => configuration?.enableFarmersOfTheMoor === true
  && configuration.enableMoorBalanceRules === true
