// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { YUMI_PROVIDERS_EDITOR_PATH, type YumiProvidersEditor } from '@deepseek-ai/dsh-client-store'
import { HarnessProviders } from '../src/client/HarnessProviders.tsx'
import { en } from '../src/client/locales.ts'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const APP_CARDS = 'the app provider cards'

/** Answer the editor route with each answer in turn; record each call. */
function host(...answers: YumiProvidersEditor[]) {
  const calls: string[] = []
  vi.stubGlobal('fetch', vi.fn((input: URL, init?: RequestInit) => {
    calls.push(`${init?.method ?? 'GET'} ${input.pathname}`)
    return Promise.resolve(new Response(JSON.stringify(answers.shift()), { status: 200 }))
  }))
  return calls
}

function mount() {
  return render(<HarnessProviders t={key => en[key]}><p>{APP_CARDS}</p></HarnessProviders>)
}

it('keeps the app provider cards when turns do not run on the harness', async () => {
  const calls = host({ state: 'not-harness' })
  mount()
  expect(await screen.findByText(APP_CARDS)).toBeTruthy()
  expect(calls).toEqual([`POST ${YUMI_PROVIDERS_EDITOR_PATH}`])
})

it('links to the harness providers editor in place of the app cards', async () => {
  host({ state: 'open', url: 'http://127.0.0.1:61234/?t=token' })
  mount()
  const link = await screen.findByRole('link', { name: en.harnessProvidersOpen })
  expect(link.getAttribute('href')).toBe('http://127.0.0.1:61234/?t=token')
  expect(link.getAttribute('target')).toBe('_blank')
  expect(screen.queryByText(APP_CARDS)).toBeNull()
})

it('says why the editor did not start, and asks again on retry', async () => {
  const calls = host({ state: 'unavailable', message: 'config.env: line 3: unknown key' }, { state: 'open', url: 'http://127.0.0.1:61234/?t=token' })
  mount()
  expect((await screen.findByRole('alert')).textContent).toContain('config.env: line 3: unknown key')
  expect(screen.queryByText(APP_CARDS)).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: en.retry }))
  expect(await screen.findByRole('link', { name: en.harnessProvidersOpen })).toBeTruthy()
  expect(calls).toHaveLength(2)
})
