import test from 'node:test';
import assert from 'node:assert/strict';
import { normalize } from '../src/index.js';

const en = (t) => normalize(t, { lang: 'en' });
const D = 'one eight zero zero, one two three, four five six seven';

test('toll-free numbers with spaces or hyphens are read digit by digit', () => {
  assert.equal(en('Call 1800 123 4567.'), `Call ${D}.`);
  assert.equal(en('Call 1800-123-4567.'), `Call ${D}.`);
  assert.equal(en('1800-11-4000'), 'one eight zero zero, one one, four zero zero zero');
  assert.equal(en('1860 266 2666'), 'one eight six zero, two six six, two six six six');
  assert.equal(normalize('1800 123 4567 पर कॉल करें।', { lang: 'hi' }), 'एक आठ शून्य शून्य, एक दो तीन, चार पाँच छह सात पर कॉल करें।');
  assert.equal(normalize('1800 123 4567 वर कॉल करा.', { lang: 'mr' }), 'एक आठ शून्य शून्य, एक दोन तीन, चार पाच सहा सात वर कॉल करा.');
});

test('short bank toll-free numbers need a helpline word', () => {
  assert.equal(en('Call 1800 1234 now'), 'Call one eight zero zero, one two three four now');
  assert.doesNotMatch(en('Sizes 1800 1234'), /one eight zero zero/);
});

test('amounts, ranges, dates, years and mobiles are not affected', () => {
  assert.equal(en('₹1800'), 'one thousand eight hundred rupees');
  assert.equal(en('1800-2000'), 'one thousand eight hundred to two thousand');
  assert.equal(en('in 1860'), 'in eighteen sixty');
  assert.doesNotMatch(en('1800-12-25'), /one eight zero zero/);
  assert.equal(en('98765 43210'), 'nine eight seven six five, four three two one zero');
});
