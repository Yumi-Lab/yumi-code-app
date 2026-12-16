/**
 * The Yumi account screen. While the Host says the harness needs a Yumi account, it covers the app with two choices
 * and nothing to skip: Create account and Sign in. Both run the harness's own sign-in in the browser, where an unknown
 * e-mail address creates the account at its first code; the issuer offers no separate sign-up page, so both open the
 * same address. The screen asks the Host again when a turn reports the refusal (`YUMI_ACCOUNT_CHECK_EVENT`).
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import {
  YUMI_ACCOUNT_CHECK_EVENT, YUMI_ACCOUNT_LOGIN_PATH, YUMI_ACCOUNT_PATH, fetchHostRoute, type YumiAccountState,
} from '@deepseek-ai/dsh-client-store'
import type { InjectFace, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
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
 * @param method - GET reads the state, POST starts the sign-in.
 * @returns the Host's account state.
 * @throws {Error} When the Host refuses or cannot be reached.
 */
async function askHost(path: string, method: 'GET' | 'POST'): Promise<YumiAccountState> {
  const response = await fetchHostRoute(path, { method })
  if (!response.ok) throw new Error(`Yumi account: ${method} ${path} answered ${response.status}: ${await response.text()}`)
  return await response.json() as YumiAccountState
}

/**
 * Render the account screen while an account is required or its sign-in runs.
 * @param props - overlay owner props and the screen copy.
 * @returns the blocking screen, or null when no account is needed.
 */
export function YumiAccountScreen({ t }: YumiAccountScreenProps): ReactNode {
  const [account, setAccount] = useState<YumiAccountState | undefined>()
  const [failed, setFailed] = useState<string | undefined>()
  const previous = useRef<YumiAccountState['state'] | undefined>(undefined)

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

  if (account?.state !== 'required' && account?.state !== 'signing-in') return null

  return (
    <OnboardingModal title={t('accountTitle')} focusTitle>
      <div className={css.copy}>
        <p>{t('accountBody')}</p>
        {account.state === 'signing-in'
          ? <p>{t('accountWaiting')} <a href={account.url} target="_blank" rel="noreferrer">{t('accountLink')}</a></p>
          : null}
      </div>
      {failed === undefined ? null : <p className={css.error} role="alert">{t('accountFailed')} {failed}</p>}
      <div className={css.actions}>
        <Button variant="outline" disabled={account.state === 'signing-in'} onClick={signIn}>{t('accountSignIn')}</Button>
        <Button variant="primary" className={css.primary} disabled={account.state === 'signing-in'} onClick={signIn}>
          {t('accountCreate')}
        </Button>
      </div>
    </OnboardingModal>
  )
}
