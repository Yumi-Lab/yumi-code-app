// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  YUMI_ACCOUNT_CHECK_EVENT, YUMI_ACCOUNT_LOGOUT_PATH, YUMI_ACCOUNT_OFFERS_PATH, YUMI_ACCOUNT_PATH, type YumiAccountOffers,
  type YumiAccountState,
} from '@deepseek-ai/dsh-client-store'
import { YumiAccountGroup, type YumiAccountGroupProps } from '../src/client/YumiAccountGroup.tsx'
import { en } from '../src/client/locales.ts'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const EMAIL = 'person@example.com'
const SIGNED_IN_AS = `Signed in as ${EMAIL}.`
const STORED: YumiAccountState = { state: 'ready', fromEnvironment: false, email: EMAIL }
const REQUIRED: YumiAccountState = { state: 'required', message: 'No Yumi account.', signupUrl: 'https://issuer.example/accounts/signup/' }

/** Answer GET with `read` until a POST succeeds, then with what the POST answered; record each call. */
function host(read: YumiAccountState, logout: YumiAccountState | Response, offers: YumiAccountOffers = { url: null }) {
  const calls: string[] = []
  let current = read
  vi.stubGlobal('fetch', vi.fn((input: URL, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    calls.push(`${method} ${input.pathname}`)
    if (input.pathname === YUMI_ACCOUNT_OFFERS_PATH) return Promise.resolve(new Response(JSON.stringify(offers), { status: 200 }))
    if (method === 'POST' && logout instanceof Response) return Promise.resolve(logout)
    if (method === 'POST') current = logout as YumiAccountState
    return Promise.resolve(new Response(JSON.stringify(current), { status: 200 }))
  }))
  return calls
}

function mount() {
  const t = (key: keyof typeof en) => en[key]
  return render(<YumiAccountGroup {...({ t } as unknown as YumiAccountGroupProps)} />)
}

describe('the Yumi account settings group', () => {
  it('signs a stored account out, then has the account screen ask again', async () => {
    const calls = host(STORED, REQUIRED)
    const checks = vi.fn()
    globalThis.addEventListener(YUMI_ACCOUNT_CHECK_EVENT, checks)
    try {
      mount()
      expect(await screen.findByText(SIGNED_IN_AS)).toBeTruthy()
      fireEvent.click(screen.getByRole('button', { name: en.accountSignOut }))
      await vi.waitFor(() => { expect(screen.queryByText(SIGNED_IN_AS)).toBeNull() })
      expect(calls.filter(call => !call.endsWith(YUMI_ACCOUNT_OFFERS_PATH)).slice(0, 2))
        .toEqual([`GET ${YUMI_ACCOUNT_PATH}`, `POST ${YUMI_ACCOUNT_LOGOUT_PATH}`])
      expect(checks).toHaveBeenCalledTimes(1)
    } finally {
      globalThis.removeEventListener(YUMI_ACCOUNT_CHECK_EVENT, checks)
    }
  })

  it('says the account is signed in without naming it when the harness knows no e-mail (a pasted key)', async () => {
    host({ state: 'ready', fromEnvironment: false, email: null }, { state: 'not-required' })
    mount()
    expect(await screen.findByText(en.accountReady)).toBeTruthy()
  })

  it('names the environment key and offers no sign-out it could not perform', async () => {
    host({ state: 'ready', fromEnvironment: true, email: null }, { state: 'not-required' })
    mount()
    expect(await screen.findByText(en.accountFromEnvironment)).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('says why a sign-out failed and keeps the account shown', async () => {
    host(STORED, new Response('harness refused', { status: 500 }))
    mount()
    fireEvent.click(await screen.findByRole('button', { name: en.accountSignOut }))
    expect((await screen.findByRole('alert')).textContent).toContain(en.accountSignOutFailed)
    expect(screen.getByText(SIGNED_IN_AS)).toBeTruthy()
  })

  it('keeps an account without a plan signed in, with a link to the gateway offers', async () => {
    host(STORED, REQUIRED, { url: 'https://offers.example/' })
    mount()
    expect(await screen.findByText(SIGNED_IN_AS)).toBeTruthy()
    const link = await screen.findByRole('link', { name: en.accountOffersLink })
    expect(link.getAttribute('href')).toBe('https://offers.example/')
    expect(link.getAttribute('target')).toBe('_blank')
  })

  it('shows no offers line when the plan includes every model, and the harness words when the catalog is unreadable', async () => {
    host(STORED, REQUIRED)
    mount()
    expect(await screen.findByText(SIGNED_IN_AS)).toBeTruthy()
    await vi.waitFor(() => { expect(screen.queryByRole('link')).toBeNull() })
    cleanup()
    host(STORED, REQUIRED, { error: 'catalog: connection refused' })
    mount()
    expect((await screen.findByText(/catalog: connection refused/u)).textContent).toContain(en.accountOffersFailed)
    expect(screen.getByText(SIGNED_IN_AS)).toBeTruthy()
  })
})
