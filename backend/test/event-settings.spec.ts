import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { eventSettingError, toPublicEventInfo } from '../src/common/constants/event-settings';

describe('event settings', () => {
  it('publishes the event name, race day and expo days only', () => {
    const info = toPublicEventInfo([
      { key: 'event_name', value: 'Rajgir Marathon 2027' },
      { key: 'race_date', value: '2027-11-21' },
      { key: 'expo_venue', value: 'Town Hall' },
      { key: 'expo_day1_date', value: '2027-11-19' },
      { key: 'expo_day1_hours', value: '9 AM - 5 PM' },
      { key: 'group_max_quota', value: '50' },
    ]);
    assert.deepEqual(info, {
      name: 'Rajgir Marathon 2027',
      raceDate: '2027-11-21',
      bibPrintCutoffDate: null,
      expo: { venue: 'Town Hall', days: [{ date: '2027-11-19', hours: '9 AM - 5 PM' }, { date: null, hours: null }] },
    });
  });

  it('refuses dates that are not real calendar dates', () => {
    for (const bad of ['19 Nov', '2027-02-30', '2027-13-01']) assert.match(eventSettingError('expo_day1_date', bad)!, /YYYY-MM-DD/);
    assert.equal(eventSettingError('expo_day1_date', '2027-11-19'), null);
    assert.equal(eventSettingError('expo_venue', 'Anywhere'), null);
    assert.equal(toPublicEventInfo([{ key: 'race_date', value: 'soon' }]).raceDate, null);
  });
});
