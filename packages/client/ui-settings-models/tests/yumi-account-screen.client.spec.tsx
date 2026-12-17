// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  YUMI_ACCOUNT_CHECK_EVENT, YUMI_ACCOUNT_KEY_PATH, YUMI_ACCOUNT_LOGIN_PATH, YUMI_ACCOUNT_PATH, type YumiAccountState,
} from '@deepseek-ai/dsh-client-store'
import { YumiAccountScreen, type YumiAccountScreenProps } from '../src/client/YumiAccountScreen.tsx'
import { en } from '../src/client/locales.ts'

const SIGNUP_URL = 'https://issuer.example/accounts/signup/'
/** The Host's answer while no account is signed in. */
const REQUIRED: YumiAccountState = { state: 'required', message: 'No Yumi Code account.', signupUrl: SIGNUP_URL }
const READY: YumiAccountState = { state: 'ready', fromEnvironment: false, email: 'person@example.com' }

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

/**
 * Answer the account routes from a script: each GET takes the next state of `reads` (the last one repeats), the POST
 * answers `login`.
 */
function host(reads: YumiAccountState[], login?: YumiAccountState, bodies: unknown[] = []) {
  const calls: string[] = []
  const fetch = vi.fn((input: URL, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    calls.push(`${method} ${input.pathname}`)
    if (typeof init?.body === 'string') bodies.push(JSON.parse(init.body))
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
  it('offers exactly Create a Yumi account and Sign in while the harness needs an account', async () => {
    const calls = host([REQUIRED])
    mount()
    await screen.findByText(en.accountTitle)
    expect(calls).toEqual([`GET ${YUMI_ACCOUNT_PATH}`])
    expect(screen.getAllByRole('button').map(button => button.textContent))
      .toEqual([en.accountKeyOpen, en.accountCreate, en.accountSignIn])
  })

  it('opens the sign-up page in a new tab from Create a Yumi account, without starting a sign-in', async () => {
    const calls = host([REQUIRED])
    const open = vi.fn()
    vi.stubGlobal('open', open)
    mount()
    fireEvent.click(await screen.findByRole('button', { name: en.accountCreate }))
    expect(open).toHaveBeenCalledWith(SIGNUP_URL, '_blank', 'noopener')
    expect(calls).toEqual([`GET ${YUMI_ACCOUNT_PATH}`])
  })

  it('says why the harness cannot be asked, and asks again on Retry', async () => {
    const calls = host([{ state: 'unavailable', message: 'spawn yumi-code ENOENT' }, READY])
    mount()
    expect((await screen.findByRole('alert')).textContent).toBe(`${en.accountUnavailable} spawn yumi-code ENOENT`)
    fireEvent.click(screen.getByRole('button', { name: en.retry }))
    await vi.waitFor(() => { expect(screen.queryByText(en.accountTitle)).toBeNull() })
    expect(calls).toEqual([`GET ${YUMI_ACCOUNT_PATH}`, `GET ${YUMI_ACCOUNT_PATH}`])
  })

  it.each<YumiAccountState>([
    READY,
    { state: 'not-required' },
  ])('stays hidden when the Host answers $state', async (state) => {
    const calls = host([state])
    mount()
    await vi.waitFor(() => { expect(calls).toHaveLength(1) })
    expect(screen.queryByText(en.accountTitle)).toBeNull()
  })

  it('starts the sign-in from Sign in, links the browser page, and closes once the account is ready', async () => {
    const url = 'http://127.0.0.1:1/authorize'
    const calls = host([REQUIRED, READY], { state: 'signing-in', url })
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      mount()
      fireEvent.click(await screen.findByRole('button', { name: en.accountSignIn }))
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
    host([{ ...REQUIRED, message: 'first' }], { ...REQUIRED, message: 'The sign-in timed out.' })
    mount()
    fireEvent.click(await screen.findByRole('button', { name: en.accountSignIn }))
    expect((await screen.findByRole('alert')).textContent).toBe(`${en.accountFailed} The sign-in timed out.`)
  })

  it('appears when a turn reports the refusal mid-session', async () => {
    host([READY, { ...REQUIRED, message: 'Signed out.' }])
    mount()
    await act(async () => { await Promise.resolve() })
    expect(screen.queryByText(en.accountTitle)).toBeNull()
    act(() => { globalThis.dispatchEvent(new Event(YUMI_ACCOUNT_CHECK_EVENT)) })
    await screen.findByText(en.accountTitle)
  })

  it('sends a pasted key once, and says why the harness refused it', async () => {
    const bodies: unknown[] = []
    const calls = host([REQUIRED], { ...REQUIRED, message: 'The gateway refused the key.' }, bodies)
    mount()
    fireEvent.click(await screen.findByRole('button', { name: en.accountKeyOpen }))
    fireEvent.change(screen.getByLabelText(en.accountKeyLabel), { target: { value: ' pasted-key ' } })
    fireEvent.click(screen.getByRole('button', { name: en.accountKeyUse }))
    expect((await screen.findByRole('alert')).textContent).toBe(`${en.accountFailed} The gateway refused the key.`)
    expect(calls).toEqual([`GET ${YUMI_ACCOUNT_PATH}`, `POST ${YUMI_ACCOUNT_KEY_PATH}`])
    expect(bodies).toEqual([{ key: ' pasted-key ' }])
  })

  it('closes once the harness took the pasted key', async () => {
    host([REQUIRED], READY)
    mount()
    fireEvent.click(await screen.findByRole('button', { name: en.accountKeyOpen }))
    fireEvent.change(screen.getByLabelText(en.accountKeyLabel), { target: { value: 'pasted-key' } })
    fireEvent.click(screen.getByRole('button', { name: en.accountKeyUse }))
    await vi.waitFor(() => { expect(screen.queryByText(en.accountTitle)).toBeNull() })
  })
})
