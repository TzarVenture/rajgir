import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  arrivalVerdict,
  checkInWindow,
  distanceMetres,
  isGoogleMapsUrl,
  isShortMapsLink,
  mapsDirectionsUrl,
  parseMapsCoordinates,
  windowState,
} from '../src/modules/race-day/race-day.rules';

const venue = { latitude: 25.0321, longitude: 85.4199, checkInRadiusM: 300 };

describe('race day rules: Google Maps coordinates', () => {
  it('reads plain "lat, lng" text, as Google Maps shows it for a pin', () => {
    assert.deepEqual(parseMapsCoordinates('25.0321, 85.4199'), { latitude: 25.0321, longitude: 85.4199 });
    assert.deepEqual(parseMapsCoordinates(' 25.0321,85.4199 '), { latitude: 25.0321, longitude: 85.4199 });
  });

  it('prefers the dropped pin over the map centre in a full link', () => {
    const link = 'https://www.google.com/maps/place/Rajgir+Stadium/@25.0300,85.4100,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d25.0321!4d85.4199!16s';
    assert.deepEqual(parseMapsCoordinates(link), { latitude: 25.0321, longitude: 85.4199 });
    assert.deepEqual(parseMapsCoordinates('https://www.google.com/maps/@25.03,85.41,15z'), { latitude: 25.03, longitude: 85.41 });
  });

  it('reads query, destination and search links', () => {
    assert.deepEqual(parseMapsCoordinates('https://www.google.com/maps/search/?api=1&query=25.0321%2C85.4199'), { latitude: 25.0321, longitude: 85.4199 });
    assert.deepEqual(parseMapsCoordinates('https://www.google.com/maps/dir/?api=1&destination=25.0321,85.4199'), { latitude: 25.0321, longitude: 85.4199 });
    assert.deepEqual(parseMapsCoordinates('https://maps.google.com/?q=25.0321,85.4199'), { latitude: 25.0321, longitude: 85.4199 });
    assert.deepEqual(parseMapsCoordinates('https://www.google.com/maps/search/25.0321,+85.4199'), { latitude: 25.0321, longitude: 85.4199 });
  });

  it('returns null when there are no coordinates or they are impossible', () => {
    assert.equal(parseMapsCoordinates('https://maps.app.goo.gl/AbCdEf123'), null);
    assert.equal(parseMapsCoordinates('Rajgir Stadium'), null);
    assert.equal(parseMapsCoordinates('95.1, 85.4'), null);
    assert.equal(parseMapsCoordinates('0, 0'), null);
    assert.equal(parseMapsCoordinates(''), null);
  });

  it('knows Google Maps hosts and short links, and nothing else', () => {
    assert.ok(isShortMapsLink('https://maps.app.goo.gl/AbCdEf123'));
    assert.ok(isShortMapsLink('https://goo.gl/maps/AbCdEf123'));
    assert.ok(!isShortMapsLink('https://goo.gl/other'));
    assert.ok(isGoogleMapsUrl('https://www.google.co.in/maps/place/x'));
    assert.ok(!isGoogleMapsUrl('http://maps.app.goo.gl/AbC'), 'https only');
    assert.ok(!isGoogleMapsUrl('https://maps.app.goo.gl.evil.example/x'));
    assert.ok(!isGoogleMapsUrl('https://example.com/?q=google.com'));
  });

  it('builds a directions link that opens the Maps app on phones', () => {
    assert.equal(mapsDirectionsUrl(venue), 'https://www.google.com/maps/dir/?api=1&destination=25.0321,85.4199');
  });
});

describe('race day rules: arrival', () => {
  it('measures distance in metres', () => {
    assert.equal(distanceMetres(venue, venue), 0);
    // 0.01 degree of latitude is about 1.11 km.
    const d = distanceMetres(venue, { latitude: 25.0421, longitude: 85.4199 });
    assert.ok(d > 1100 && d < 1120, `got ${d}`);
  });

  it('accepts runners inside the radius, tolerating up to 100 m of GPS error', () => {
    assert.equal(arrivalVerdict({ latitude: 25.0322, longitude: 85.42, accuracyM: 15 }, venue).status, 'ARRIVED');
    // ~334 m north: outside 300 m, but inside 300 + 50 m of reported accuracy.
    const near = { latitude: 25.0351, longitude: 85.4199 };
    assert.equal(arrivalVerdict({ ...near, accuracyM: 5 }, venue).status, 'TOO_FAR');
    assert.equal(arrivalVerdict({ ...near, accuracyM: 50 }, venue).status, 'ARRIVED');
    // A 900 m accuracy only buys the 100 m cap.
    const far = arrivalVerdict({ latitude: 25.0371, longitude: 85.4199, accuracyM: 900 }, venue);
    assert.equal(far.status, 'TOO_FAR');
  });

  it('refuses a fix too imprecise to tell the venue from the town', () => {
    assert.deepEqual(arrivalVerdict({ ...venue, accuracyM: 2500 }, venue), { status: 'IMPRECISE', accuracyM: 2500 });
  });

  it('opens check-in 3 hours before the start (IST) and closes at the cut-off', () => {
    const w = checkInWindow('2027-11-21', '05:30', 210);
    assert.equal(w.opensAt.toISOString(), '2027-11-20T21:00:00.000Z'); // 02:30 IST
    assert.equal(w.closesAt.toISOString(), '2027-11-21T03:30:00.000Z'); // 09:00 IST
    assert.equal(windowState(w, new Date('2027-11-20T20:59:00Z')), 'NOT_YET_OPEN');
    assert.equal(windowState(w, new Date('2027-11-21T00:00:00Z')), 'OPEN');
    assert.equal(windowState(w, new Date('2027-11-21T03:31:00Z')), 'CLOSED');
    assert.equal(windowState(w, new Date('2020-01-01T00:00:00Z'), true), 'OPEN');
  });
});
