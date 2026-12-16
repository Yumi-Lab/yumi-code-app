/**
 * The Yumi account contract between the Host and the page. A Yumi Code harness built for the public release starts no
 * agent without a signed-in Yumi account: the Host asks it, and runs its own sign-in (`account login`), on the routes
 * below; the page shows the account screen while the answer is `required`. The key itself never reaches the page.
 */

/** Owner-only Host route answering the account's {@link YumiAccountState}. */
export const YUMI_ACCOUNT_PATH = '/api/yumi-account'

/** Owner-only Host route (POST) that starts the harness's sign-in, or joins the one running. */
export const YUMI_ACCOUNT_LOGIN_PATH = `${YUMI_ACCOUNT_PATH}/login`

/** Window event a page dispatches when a turn was refused for want of an account, so the account screen asks again. */
export const YUMI_ACCOUNT_CHECK_EVENT = 'yumi-account:check'

/**
 * What the Host knows of the account.
 * - `not-required`: turns do not run on the Yumi Code harness, so no account is asked for.
 * - `ready`: the harness took the account.
 * - `required`: no account, or one the gateway refuses; `message` is the harness's own explanation.
 * - `signing-in`: the harness's sign-in waits for the browser at `url`.
 * - `unavailable`: the harness could not be asked (not installed, did not start); `message` says why.
 */
export type YumiAccountState =
  | { state: 'not-required' }
  | { state: 'ready' }
  | { state: 'required'; message: string }
  | { state: 'signing-in'; url: string }
  | { state: 'unavailable'; message: string }
