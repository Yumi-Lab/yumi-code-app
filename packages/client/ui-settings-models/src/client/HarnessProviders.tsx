/**
 * The Models page when turns run on the Yumi Code harness: the harness's `~/.yumi/config.env` is the one source of
 * providers, so the page links to the harness's own providers editor instead of showing the app's provider cards. The
 * Host starts the editor (or joins the one running) when the page opens; the link is a plain one, so the browser opens
 * it on the person's click.
 */

import { useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { YUMI_PROVIDERS_EDITOR_PATH, type YumiProvidersEditor } from '@deepseek-ai/dsh-client-store'
import { askHost } from './YumiAccountScreen.tsx'
import type { ModelsKey } from './locales.ts'
import { ModelsSection, type ModelsSectionProps } from './ModelsSection.tsx'
import styles from './ModelsSection.module.css'

/**
 * Show the harness's providers editor in place of `children` (the app's provider cards) when the harness runs turns.
 * @param props - the page copy and the app's own Models page.
 * @param props.t - the page copy.
 * @param props.children - the app's own Models page, shown when turns do not run on the harness.
 * @returns the editor link, the editor's refusal, the app's page, or nothing while the Host answers.
 */
export function HarnessProviders({ t, children }: { t: (key: ModelsKey) => string; children: ReactNode }): ReactNode {
  const [editor, setEditor] = useState<YumiProvidersEditor | undefined>()

  const ask = useCallback((): void => {
    askHost<YumiProvidersEditor>(YUMI_PROVIDERS_EDITOR_PATH, 'POST')
      .then(setEditor, (error: unknown) => { setEditor({ state: 'unavailable', message: String(error) }) })
  }, [])
  useEffect(ask, [ask])

  if (editor === undefined) return null
  if (editor.state === 'not-harness') return children
  return (
    <div className={styles['section']}>
      <div className={styles['sectionHeader']}>
        <h2 className={styles['title']}>{t('title')}</h2>
        <p className={styles['intro']}>{t('harnessProvidersIntro')}</p>
      </div>
      {editor.state === 'open'
        ? <a className={`${styles['secondaryButton']} ${styles['linkButton']}`} href={editor.url} target="_blank" rel="noreferrer">{t('harnessProvidersOpen')}</a>
        : (
          <>
            <p role="alert" className={styles['error']}>{t('harnessProvidersUnavailable')} {editor.message}</p>
            <button type="button" className={`${styles['secondaryButton']} ${styles['linkButton']}`} onClick={ask}>{t('retry')}</button>
          </>
        )}
    </div>
  )
}

/**
 * The Models settings section: the harness's providers editor when the harness runs turns, else the app's own page.
 * @param props - the section's slot props.
 * @returns the section, or null while the shell has not injected the copy yet.
 */
export function HarnessModelsSection(props: ModelsSectionProps): ReactNode {
  if (props.t === undefined) return null
  return <HarnessProviders t={props.t}><ModelsSection {...props} /></HarnessProviders>
}
