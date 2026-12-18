/**
 * The Yumi account screen. While the Host says the harness needs a Yumi account, it covers the app with two choices
 * and nothing to skip: Create a Yumi account opens the sign-up page the harness names in a new tab, and Sign in runs the
 * harness's own sign-in in the browser (where an unknown e-mail address also creates the account at its first code). An
 * account key can be pasted instead; the harness checks it and keeps it, the page only sends it once.
 * When the harness cannot be asked at all, the screen says why and offers to ask again. The screen asks the Host again
 * when a turn reports the refusal (`YUMI_ACCOUNT_CHECK_EVENT`).
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent, ReactNode } from 'react'
import {
  YUMI_ACCOUNT_CHECK_EVENT, YUMI_ACCOUNT_KEY_PATH, YUMI_ACCOUNT_LOGIN_PATH, YUMI_ACCOUNT_PATH, fetchHostRoute,
  type YumiAccountState,
} from '@deepseek-ai/dsh-client-store'
import type { InjectFace, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { ApiKeyInput } from './ApiKeyInput.tsx'
import type { en } from './locales.ts'
import { OnboardingModal } from './OnboardingModal.tsx'
import css from './WelcomeNotice.module.css'

/** How often the screen asks the Host while the browser sign-in runs. */
const SIGN_IN_POLL_MS = 2000

/** Registration-side dependencies of {@link YumiAccountScreen}. */
export interface YumiAccountScreenInjected {
  /** Screen copy. */
  t: (key: keyof typeof en) => string
}

/** Overlay owner props plus this screen's injected face. */
export type YumiAccountScreenProps = PropsRuntime<'shell.overlay'> & InjectFace<YumiAccountScreenInjected>

/**
 * Ask the Host one account route.
 * @param path - the route.
 * @param method - GET reads the state (or the offers), POST starts the sign-in, the key sign-in or the sign-out.
 * @param body - the JSON body of a POST that takes one.
 * @returns the route's answer: the account state unless `T` names another (the offers).
 * @throws {Error} When the Host refuses or cannot be reached.
 */
export async function askHost<T = YumiAccountState>(path: string, method: 'GET' | 'POST', body?: unknown): Promise<T> {
  const response = await fetchHostRoute(path, body === undefined
    ? { method }
    : { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  if (!response.ok) throw new Error(`Yumi account: ${method} ${path} answered ${response.status}: ${await response.text()}`)
  return await response.json() as T
}

/**
 * Render the account screen while an account is required or its sign-in runs.
 * @param props - overlay owner props and the screen copy.
 * @returns the blocking screen, or null when no account is needed or the account is ready.
 */
export function YumiAccountScreen({ t }: YumiAccountScreenProps): ReactNode {
  const [account, setAccount] = useState<YumiAccountState | undefined>()
  const [failed, setFailed] = useState<string | undefined>()
  const previous = useRef<YumiAccountState['state'] | undefined>(undefined)
  /** The pasted key while its field is open; undefined while it is closed. */
  const [key, setKey] = useState<string | undefined>()
  const [sendingKey, setSendingKey] = useState(false)

  // A sign-in that ends without an account says why under the two choices.
  useEffect(() => {
    if (previous.current === 'signing-in' && account?.state === 'required') setFailed(account.message)
    previous.current = account?.state
  }, [account])

  const check = useCallback((): void => {
    askHost(YUMI_ACCOUNT_PATH, 'GET').then(setAccount, (error: unknown) => { console.error(error) })
  }, [])

  useEffect(() => {
    check()
    globalThis.addEventListener(YUMI_ACCOUNT_CHECK_EVENT, check)
    return () => { globalThis.removeEventListener(YUMI_ACCOUNT_CHECK_EVENT, check) }
  }, [check])

  // The browser sign-in ends outside this page; its end shows up in the Host's state.
  useEffect(() => {
    if (account?.state !== 'signing-in') return
    const timer = setInterval(check, SIGN_IN_POLL_MS)
    return () => { clearInterval(timer) }
  }, [account?.state, check])

  const signIn = useCallback((): void => {
    setFailed(undefined)
    askHost(YUMI_ACCOUNT_LOGIN_PATH, 'POST').then((next) => {
      if (next.state === 'required') setFailed(next.message)
      setAccount(next)
    }, (error: unknown) => { setFailed(String(error)) })
  }, [])

  const sendKey = useCallback((pasted: string): void => {
    setFailed(undefined)
    setSendingKey(true)
    askHost(YUMI_ACCOUNT_KEY_PATH, 'POST', { key: pasted }).then((next) => {
      if (next.state === 'required') setFailed(next.message)
      else setKey(undefined)
      setAccount(next)
    }, (error: unknown) => { setFailed(String(error)) }).finally(() => { setSendingKey(false) })
  }, [])

  const openKey = useCallback((): void => { setKey('') }, [])
  const changeKey = useCallback((event: ChangeEvent<HTMLInputElement>): void => { setKey(event.target.value) }, [])
  const submitKey = useCallback((event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    if (key !== undefined && key.trim() !== '') sendKey(key)
  }, [key, sendKey])
  const signupUrl = account?.state === 'required' ? account.signupUrl : undefined
  const signUp = useCallback((): void => {
    if (signupUrl !== undefined) globalThis.open(signupUrl, '_blank', 'noopener')
  }, [signupUrl])

  if (account?.state === 'unavailable') {
    return (
      <OnboardingModal title={t('accountTitle')} focusTitle>
        <p className={css.error} role="alert">{t('accountUnavailable')} {account.message}</p>
        <div className={css.actions}>
          <Button variant="primary" className={css.primary} onClick={check}>{t('retry')}</Button>
        </div>
      </OnboardingModal>
    )
  }
  if (account?.state !== 'required' && account?.state !== 'signing-in') return null

  return (
    <OnboardingModal title={t('accountTitle')} focusTitle>
      <div className={css.copy}>
        <p>{t('accountBody')}</p>
        {account.state === 'signing-in'
          ? <p>{t('accountWaiting')} <a href={account.url} target="_blank" rel="noreferrer">{t('accountLink')}</a></p>
          : null}
      </div>
      {key === undefined
        ? (
          <Button variant="ghost" size="sm" className={css.keyToggle} disabled={account.state === 'signing-in'} onClick={openKey}>
            {t('accountKeyOpen')}
          </Button>
        )
        : <form className={css.keyForm} onSubmit={submitKey}>
          <ApiKeyInput
            value={key}
            t={t}
            aria-label={t('accountKeyLabel')}
            placeholder={t('accountKeyLabel')}
            disabled={sendingKey}
            onChange={changeKey}
          />
          <Button type="submit" variant="outline" size="sm" disabled={sendingKey || key.trim() === ''}>
            {t('accountKeyUse')}
          </Button>
        </form>}
      {failed === undefined ? null : <p className={css.error} role="alert">{t('accountFailed')} {failed}</p>}
      <div className={css.actions}>
        <Button
          variant="outline"
          disabled={account.state === 'signing-in'}
          onClick={signUp}
        >
          {t('accountCreate')}
        </Button>
        <Button variant="primary" className={css.primary} disabled={account.state === 'signing-in'} onClick={signIn}>
          {t('accountSignIn')}
        </Button>
      </div>
    </OnboardingModal>
  )
}
