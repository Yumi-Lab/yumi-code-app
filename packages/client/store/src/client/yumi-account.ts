/**
 * The Yumi account contract between the Host and the page. A Yumi Code harness built for the public release starts no
 * agent without a signed-in Yumi account: the Host asks it, and runs its own sign-in (`account login`), on the routes
 * below; the page shows the account screen while the answer is `required`. The key itself never reaches the page.
 */

/** Owner-only Host route answering the account's {@link YumiAccountState}. */
export const YUMI_ACCOUNT_PATH = '/api/yumi-account'

/** Owner-only Host route (POST) that starts the harness's sign-in, or joins the one running. */
export const YUMI_ACCOUNT_LOGIN_PATH = `${YUMI_ACCOUNT_PATH}/login`

/** Owner-only Host route (POST) that signs the harness's stored account out of this computer. */
export const YUMI_ACCOUNT_LOGOUT_PATH = `${YUMI_ACCOUNT_PATH}/logout`

/** Owner-only Host route (POST, JSON `{"key": "..."}`) that hands an account key to the harness's own vault. */
export const YUMI_ACCOUNT_KEY_PATH = `${YUMI_ACCOUNT_PATH}/key`

/** Window event a page dispatches when a turn was refused for want of an account, so the account screen asks again. */
export const YUMI_ACCOUNT_CHECK_EVENT = 'yumi-account:check'

/**
 * What the Host knows of the account.
 * - `not-required`: turns do not run on the Yumi Code harness, so no account is asked for.
 * - `ready`: the harness took the account; `email` names it when the harness knows it (null for a pasted key), and
 *   `fromEnvironment` says the key is the one in `YUMI_ACCOUNT_KEY`, which no sign-out removes.
 * - `required`: no account, or one the gateway refuses; `message` is the harness's own explanation, `signupUrl` the
 *   issuer's sign-up page the harness names.
 * - `signing-in`: the harness's sign-in waits for the browser at `url`.
 * - `unavailable`: the harness could not be asked (not installed, did not start); `message` says why.
 */
export type YumiAccountState =
  | { state: 'not-required' }
  | { state: 'ready'; fromEnvironment: boolean; email: string | null }
  | { state: 'required'; message: string; signupUrl: string }
  | { state: 'signing-in'; url: string }
  | { state: 'unavailable'; message: string }

/** Owner-only Host route answering the signed-in account's {@link YumiAccountOffers}. */
export const YUMI_ACCOUNT_OFFERS_PATH = `${YUMI_ACCOUNT_PATH}/offers`

/**
 * Where the signed-in account's plan stops, as the harness reads the gateway's catalog for it (`models --json`). An
 * account without a paid plan is still signed in: the harness runs, and the person's own API keys work.
 * - `url`: the gateway's subscribe address when some Yumi model is outside the account's plan; null when none is.
 * - `error`: the harness could not read the catalog; its own words.
 */
export type YumiAccountOffers = { url: string | null } | { error: string }

/**
 * Owner-only Host route (POST) that starts the Yumi Code harness's providers editor, or joins the one running, and
 * answers its {@link YumiProvidersEditor}. The harness's `~/.yumi/config.env` is the one source of providers: the page
 * links to the editor and keeps no provider of its own.
 */
export const YUMI_PROVIDERS_EDITOR_PATH = '/api/yumi-code/providers-editor'

/**
 * The harness's providers editor, as the Host knows it.
 * - `not-harness`: turns do not run on the Yumi Code harness; the Models page keeps its own provider cards.
 * - `open`: the editor serves its page at `url` (loopback, with the editor's token).
 * - `unavailable`: the editor did not start; `message` is the harness's own words.
 */
export type YumiProvidersEditor =
  | { state: 'not-harness' }
  | { state: 'open'; url: string }
  | { state: 'unavailable'; message: string }
