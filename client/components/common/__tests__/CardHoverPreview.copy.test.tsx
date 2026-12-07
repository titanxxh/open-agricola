// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { t } from '../../../../shared/i18n'
import { CardHoverPreview } from '../CardHoverPreview'

const renderPreview = () => render(
  <CardHoverPreview locale="en" cardId="A001_Test" devMode anchor={new DOMRect(10, 10, 50, 80)} card={<div />}
    onPreviewEnter={() => undefined} onPreviewLeave={() => undefined} />,
)

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('CardHoverPreview copy', () => {
  it('reports a failed copy instead of claiming the ID was copied', async () => {
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: () => Promise.reject(new Error('denied')) } })
    document.execCommand = vi.fn(() => false)
    renderPreview()
    fireEvent.click(screen.getByRole('button', { name: t('en', 'ui.cardCopy') }))
    expect(await screen.findByRole('alert')).toHaveTextContent(t('en', 'ui.cardCopyFailed'))
    expect(screen.getByRole('button')).toHaveTextContent(t('en', 'ui.cardCopy'))
  })

  it('falls back to a selection copy when the Clipboard API is absent', async () => {
    vi.stubGlobal('navigator', { ...navigator, clipboard: undefined })
    const execCommand = vi.fn(() => true)
    document.execCommand = execCommand
    renderPreview()
    fireEvent.click(screen.getByRole('button', { name: t('en', 'ui.cardCopy') }))
    expect(await screen.findByRole('button', { name: t('en', 'ui.cardCopied') })).toBeTruthy()
    expect(execCommand).toHaveBeenCalledWith('copy')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('confirms a copy that reached the clipboard', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    renderPreview()
    fireEvent.click(screen.getByRole('button', { name: t('en', 'ui.cardCopy') }))
    expect(await screen.findByRole('button', { name: t('en', 'ui.cardCopied') })).toBeTruthy()
    expect(writeText).toHaveBeenCalledWith('A001_Test')
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
