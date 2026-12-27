import test from 'node:test';
import assert from 'node:assert/strict';
import { normalize } from '../src/index.js';

const en = (t) => normalize(t, { lang: 'en' });

test('landline numbers with an STD code are read digit by digit', () => {
  assert.equal(en('Call 022 4040 1234.'), 'Call zero two two, four zero four zero, one two three four.');
  assert.equal(en('0253-2345678'), 'zero two five three, two three four five six seven eight');
  assert.equal(en('(022) 24567890'), 'zero two two, two four five six seven eight nine zero');
  assert.equal(en('+91 22 4040 1234'), 'plus nine one, two two, four zero four zero, one two three four');
  assert.equal(normalize('022 4040 1234 पर कॉल करें।', { lang: 'hi' }), 'शून्य दो दो, चार शून्य चार शून्य, एक दो तीन चार पर कॉल करें।');
  assert.equal(normalize('0253-2345678 वर कॉल करा.', { lang: 'mr' }), 'शून्य दोन पाच तीन, दोन तीन चार पाच सहा सात आठ वर कॉल करा.');
});

test('mobiles, dates, amounts and plain numbers are not treated as landlines', () => {
  for (const t of ['+91 98765 43210', '09876543210', '05-12-2026', '₹1,25,000', '022 4040', '2500 3000 4000', '10-12', 'OTP 0482']) {
    const { changes } = normalize(t, { lang: 'en', explain: true });
    assert.ok(!changes.some((c) => c.rule === 'landline'), t);
  }
});
