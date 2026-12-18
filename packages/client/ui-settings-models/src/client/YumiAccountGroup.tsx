/**
 * The Yumi account group of General Settings: which account the harness runs on, and the way out of it. A stored
 * account signs out here (the harness's `account logout`); a key in `YUMI_ACCOUNT_KEY` is named instead, since no
 * sign-out removes it. After a sign-out the account screen asks the Host again and covers the app. An account whose plan
 * leaves some Yumi models out is still signed in: a line points to the gateway's offers, and the person's own API keys
 * keep working.
 */

import { useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import {
  YUMI_ACCOUNT_CHECK_EVENT, YUMI_ACCOUNT_LOGOUT_PATH, YUMI_ACCOUNT_OFFERS_PATH, YUMI_ACCOUNT_PATH, type YumiAccountOffers,
  type YumiAccountState,
} from '@deepseek-ai/dsh-client-store'
import type { InjectFace, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { YumiAccountScreenInjected } from './YumiAccountScreen.tsx'
import { askHost } from './YumiAccountScreen.tsx'
import css from './YumiAccountGroup.module.css'

/** Group owner props plus the screen copy. */
export type YumiAccountGroupProps = PropsRuntime<'settings.general.group'> & InjectFace<YumiAccountScreenInjected>

/**
 * Render the signed-in account and its sign-out.
 * @param props - group owner props and the screen copy.
 * @returns the account row, or null while the account screen owns the state.
 */
export function YumiAccountGroup({ t }: YumiAccountGroupProps): ReactNode {
  const [account, setAccount] = useState<YumiAccountState | undefined>()
  const [failed, setFailed] = useState<string | undefined>()
  const [signingOut, setSigningOut] = useState(false)
  const [offers, setOffers] = useState<YumiAccountOffers | undefined>()

  const check = useCallback((): void => {
    askHost(YUMI_ACCOUNT_PATH, 'GET').then(setAccount, (error: unknown) => { console.error(error) })
  }, [])

  useEffect(() => {
    check()
    globalThis.addEventListener(YUMI_ACCOUNT_CHECK_EVENT, check)
    return () => { globalThis.removeEventListener(YUMI_ACCOUNT_CHECK_EVENT, check) }
  }, [check])

  // The plan is read once the account is in: the harness asks the gateway's catalog with the account's key.
  const ready = account?.state === 'ready'
  useEffect(() => {
    if (!ready) return
    askHost<YumiAccountOffers>(YUMI_ACCOUNT_OFFERS_PATH, 'GET').then(setOffers, (error: unknown) => { setOffers({ error: String(error) }) })
  }, [ready])

  const signOut = useCallback((): void => {
    setFailed(undefined)
    setSigningOut(true)
    askHost(YUMI_ACCOUNT_LOGOUT_PATH, 'POST').then((next) => {
      setAccount(next)
      // The account screen keeps its own state: it asks the Host again and covers the app.
      globalThis.dispatchEvent(new Event(YUMI_ACCOUNT_CHECK_EVENT))
    }, (error: unknown) => { setFailed(String(error)) }).finally(() => { setSigningOut(false) })
  }, [])

  if (account?.state !== 'ready') return null
  const { email } = account
  const label = account.fromEnvironment
    ? t('accountFromEnvironment')
    : email === null ? t('accountReady') : t('accountSignedInAs').replace('{email}', () => email)
  return (
    <>
      <div className={css.row}>
        <span className={css.state}>{label}</span>
        {account.fromEnvironment
          ? null
          : <Button variant="outline" size="sm" disabled={signingOut} onClick={signOut}>{t('accountSignOut')}</Button>}
      </div>
      {offers !== undefined && 'url' in offers && offers.url !== null
        ? <p className={css.note}>{t('accountOffers')} <a href={offers.url} target="_blank" rel="noreferrer">{t('accountOffersLink')}</a></p>
        : null}
      {offers !== undefined && 'error' in offers ? <p className={css.error}>{t('accountOffersFailed')} {offers.error}</p> : null}
      {failed === undefined ? null : <p className={css.error} role="alert">{t('accountSignOutFailed')} {failed}</p>}
    </>
  )
}
