/**
 * Validation of one client-state save body, kept out of the plugin entry so the entry exports only the plugin surface.
 * @module
 */

import { CLIENT_STATE_MAX_CHARS, CLIENT_STATE_PATH, type ClientStateChange } from '@deepseek-ai/dsh-client-store'

/** Where the Host serves the save route's documentation, which every error answer links to. */
export const CLIENT_STATE_DOC_PATH = `${CLIENT_STATE_PATH}/docs`

/** Every error code the save route answers, with what it means and how to retry; the documentation page lists them. */
export const CLIENT_STATE_ERRORS = {
  'client-state/invalid-body': 'The body is not `{ "set": { key: value }, "remove": [key] }` with string values and keys. `location` names the faulty field or index; fix it and send the save again.',
  'client-state/too-large': `The body exceeds ${CLIENT_STATE_MAX_CHARS} characters. Send fewer or shorter entries.`,
  'client-state/write-failed': 'The Host kept the change but could not write its file (status 500). The change is written with the next save; check the Host log and disk.',
} as const

/** A stable error code of the save route. */
export type ClientStateErrorCode = keyof typeof CLIENT_STATE_ERRORS

/** One refused save: stable code, actionable message and the failing location. */
export interface Refusal {
  code: Exclude<ClientStateErrorCode, 'client-state/write-failed'>
  message: string
  location: (string | number)[]
}

/** A parsed save body or the reason it was refused. */
export type ParsedClientStateChange = { ok: true; change: ClientStateChange } | { ok: false; refusal: Refusal }

/** Fields a save body may carry. */
const CHANGE_FIELDS: readonly (keyof ClientStateChange)[] = ['set', 'remove']

/**
 * Check that a value is an object of string values.
 * @param value - candidate entries.
 * @param location - where the value sits, for the refusal.
 * @returns the refusal, or undefined when the value is valid.
 */
export function entriesRefusal(value: unknown, location: (string | number)[]): Refusal | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return { code: 'client-state/invalid-body', message: 'expected an object of string values', location }
  }
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry !== 'string') {
      return { code: 'client-state/invalid-body', message: `entry "${key}" must be a string`, location: [...location, key] }
    }
  }
  return undefined
}

/**
 * Validate one save body: `{ "set": { key: value }, "remove": [key] }`.
 * @param text - request body.
 * @returns the change, or the refusal that names the faulty field.
 */
export function parseClientStateChange(text: string): ParsedClientStateChange {
  const refused = (refusal: Refusal): ParsedClientStateChange => ({ ok: false, refusal })
  if (text.length > CLIENT_STATE_MAX_CHARS) {
    return refused({ code: 'client-state/too-large', message: `the body exceeds ${CLIENT_STATE_MAX_CHARS} characters`, location: ['body'] })
  }
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return refused({ code: 'client-state/invalid-body', message: 'the body is not JSON', location: ['body'] })
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return refused({ code: 'client-state/invalid-body', message: 'the body must be an object with "set" and "remove"', location: ['body'] })
  }
  for (const field of Object.keys(value)) {
    if (!(CHANGE_FIELDS as readonly string[]).includes(field)) {
      return refused({ code: 'client-state/invalid-body', message: `unknown field "${field}"; expected "set" and "remove"`, location: ['body', field] })
    }
  }
  const { set, remove } = value as Record<string, unknown>
  const setRefusal = entriesRefusal(set, ['body', 'set'])
  if (setRefusal !== undefined) return refused(setRefusal)
  if (!Array.isArray(remove)) {
    return refused({ code: 'client-state/invalid-body', message: '"remove" must be an array of keys', location: ['body', 'remove'] })
  }
  const index = remove.findIndex(key => typeof key !== 'string')
  if (index !== -1) {
    return refused({ code: 'client-state/invalid-body', message: 'each removed key must be a string', location: ['body', 'remove', index] })
  }
  return { ok: true, change: { set: set as Record<string, string>, remove: remove as string[] } }
}
