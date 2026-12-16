// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  YUMI_ACCOUNT_CHECK_EVENT, YUMI_ACCOUNT_LOGIN_PATH, YUMI_ACCOUNT_PATH, type YumiAccountState,
} from '@deepseek-ai/dsh-client-store'
import { YumiAccountScreen, type YumiAccountScreenProps } from '../src/client/YumiAccountScreen.tsx'
import { en } from '../src/client/locales.ts'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

/**
 * Answer the account routes from a script: each GET takes the next state of `reads` (the last one repeats), the POST
 * answers `login`.
 */
function host(reads: YumiAccountState[], login?: YumiAccountState) {
  const calls: string[] = []
  const fetch = vi.fn((input: URL, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    calls.push(`${method} ${input.pathname}`)
    const body = method === 'POST' ? login : (reads.length > 1 ? reads.shift() : reads[0])
    return Promise.resolve(new Response(JSON.stringify(body), { status: 200 }))
  })
  vi.stubGlobal('fetch', fetch)
  return calls
}

function mount() {
  const t = (key: keyof typeof en) => en[key]
  return render(<YumiAccountScreen {...({ t } as unknown as YumiAccountScreenProps)} />)
}

describe('the Yumi account screen', () => {
  it('offers exactly Create account and Sign in while the harness needs an account', async () => {
    const calls = host([{ state: 'required', message: 'No Yumi Code account.' }])
    mount()
    await screen.findByText(en.accountTitle)
    expect(calls).toEqual([`GET ${YUMI_ACCOUNT_PATH}`])
    expect(screen.getAllByRole('button').map(button => button.textContent)).toEqual([en.accountSignIn, en.accountCreate])
  })

  it.each<YumiAccountState>([
    { state: 'ready' },
    { state: 'not-required' },
    { state: 'unavailable', message: 'not installed' },
  ])('stays hidden when the Host answers $state', async (state) => {
    const calls = host([state])
    mount()
    await vi.waitFor(() => { expect(calls).toHaveLength(1) })
    expect(screen.queryByText(en.accountTitle)).toBeNull()
  })

  it('starts the sign-in from Create account, links the browser page, and closes once the account is ready', async () => {
    const url = 'http://127.0.0.1:1/authorize'
    const calls = host([{ state: 'required', message: 'No Yumi Code account.' }, { state: 'ready' }], { state: 'signing-in', url })
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      mount()
      fireEvent.click(await screen.findByRole('button', { name: en.accountCreate }))
      const link = await screen.findByRole('link', { name: en.accountLink })
      expect(link.getAttribute('href')).toBe(url)
      expect(screen.getAllByRole('button').every(button => (button as HTMLButtonElement).disabled)).toBe(true)
      await act(async () => { await vi.advanceTimersByTimeAsync(2000) })
      await vi.waitFor(() => { expect(screen.queryByText(en.accountTitle)).toBeNull() })
      expect(calls.slice(0, 3)).toEqual([`GET ${YUMI_ACCOUNT_PATH}`, `POST ${YUMI_ACCOUNT_LOGIN_PATH}`, `GET ${YUMI_ACCOUNT_PATH}`])
    } finally {
      vi.useRealTimers()
    }
  })

  it('says why a sign-in ended without an account', async () => {
    host([{ state: 'required', message: 'first' }], { state: 'required', message: 'The sign-in timed out.' })
    mount()
    fireEvent.click(await screen.findByRole('button', { name: en.accountSignIn }))
    expect((await screen.findByRole('alert')).textContent).toBe(`${en.accountFailed} The sign-in timed out.`)
  })

  it('appears when a turn reports the refusal mid-session', async () => {
    host([{ state: 'ready' }, { state: 'required', message: 'Signed out.' }])
    mount()
    await act(async () => { await Promise.resolve() })
    expect(screen.queryByText(en.accountTitle)).toBeNull()
    act(() => { globalThis.dispatchEvent(new Event(YUMI_ACCOUNT_CHECK_EVENT)) })
    await screen.findByText(en.accountTitle)
  })
})
