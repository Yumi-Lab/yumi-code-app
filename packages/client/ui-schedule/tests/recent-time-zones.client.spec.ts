// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { loadRecentTimeZones, rememberTimeZone } from '../src/client/recent-time-zones.ts'
import { clientState } from '@deepseek-ai/dsh-client-store'

afterEach(() => { clientState.clear() })

describe('recent time zones', () => {
  it('seeds the device zone and UTC without inferring location from language', () => {
    expect(loadRecentTimeZones('Asia/Shanghai')).toEqual(['Asia/Shanghai', 'UTC'])
    expect(loadRecentTimeZones('UTC')).toEqual(['UTC'])
  })

  it('promotes exact IANA ids, de-duplicates them, and keeps five', () => {
    let recent: readonly string[] = ['UTC']
    for (const zone of ['Asia/Shanghai', 'Europe/Berlin', 'America/New_York', 'Asia/Tokyo', 'Africa/Lagos', 'UTC']) {
      recent = rememberTimeZone(recent, zone)
    }
    expect(recent).toEqual(['UTC', 'Africa/Lagos', 'Asia/Tokyo', 'America/New_York', 'Europe/Berlin'])
    expect(loadRecentTimeZones('Asia/Shanghai')).toEqual(recent)
  })

  it('falls back safely when persisted data is invalid', () => {
    clientState.setItem('dsh.schedule.recent-time-zones.v1', '{')
    expect(loadRecentTimeZones('Europe/Paris')).toEqual(['Europe/Paris', 'UTC'])
  })

  it('falls back when persisted data is not an array or holds no usable zone', () => {
    clientState.setItem('dsh.schedule.recent-time-zones.v1', '42')
    expect(loadRecentTimeZones('Europe/Paris')).toEqual(['Europe/Paris', 'UTC'])
    clientState.setItem('dsh.schedule.recent-time-zones.v1', '["", 7]')
    expect(loadRecentTimeZones('Europe/Paris')).toEqual(['Europe/Paris', 'UTC'])
  })
})
