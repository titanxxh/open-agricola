const CARD_ACTION_ID = /^card_(Major_Irrigation_[A-Za-z0-9]+|[A-Za-z0-9]+_[A-Za-z0-9]+)_[A-Za-z0-9_-]+$/

export const cardActionSourceCardId = (actionId: string): string | undefined => CARD_ACTION_ID.exec(actionId)?.[1]
