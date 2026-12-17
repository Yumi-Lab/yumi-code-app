// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  YUMI_ACCOUNT_CHECK_EVENT, YUMI_ACCOUNT_LOGOUT_PATH, YUMI_ACCOUNT_PATH, type YumiAccountState,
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
function host(read: YumiAccountState, logout: YumiAccountState | Response) {
  const calls: string[] = []
  let current = read
  vi.stubGlobal('fetch', vi.fn((input: URL, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    calls.push(`${method} ${input.pathname}`)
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
      expect(calls.slice(0, 2)).toEqual([`GET ${YUMI_ACCOUNT_PATH}`, `POST ${YUMI_ACCOUNT_LOGOUT_PATH}`])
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
})
