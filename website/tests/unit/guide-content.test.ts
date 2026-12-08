import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import {
  GUIDE_CATEGORIES,
  GUIDE_FAQ_ITEMS,
  filterGuideItems,
} from '../../src/lib/guide-content';

test('GUIDE_FAQ_ITEMS covers all categories with bilingual instructions and valid screenshots where referenced', () => {
  const expectedCategories = GUIDE_CATEGORIES.filter((c) => c.id !== 'all').map((c) => c.id);
  for (const cat of expectedCategories) {
    const matches = GUIDE_FAQ_ITEMS.filter((item) => item.category === cat);
    assert.ok(matches.length >= 1, `Expected at least one FAQ item in category ${cat}`);
  }

  for (const item of GUIDE_FAQ_ITEMS) {
    assert.ok(item.questionAr.length > 5);
    assert.ok(item.questionEn.length > 5);
    assert.ok(item.stepsAr.length >= 3);
    assert.ok(item.stepsEn.length >= 3);
    for (const shot of item.screenshots ?? []) {
      for (const src of [shot.src, shot.srcAr].filter(Boolean)) {
        assert.ok(src?.startsWith('/guide/'));
        assert.ok(existsSync(new URL(`../../public${src}`, import.meta.url)));
      }
      if (shot.step !== undefined) {
        assert.ok(shot.step >= 1 && shot.step <= Math.min(item.stepsAr.length, item.stepsEn.length));
      }
    }
  }
});

test('filterGuideItems filters by category and Arabic/English search queries', () => {
  const all = filterGuideItems(GUIDE_FAQ_ITEMS, 'all', '');
  assert.equal(all.length, GUIDE_FAQ_ITEMS.length);

  const paymentAr = filterGuideItems(GUIDE_FAQ_ITEMS, 'all', 'تسجيل دفعة');
  assert.ok(paymentAr.some((i) => i.id === 'customer-record-payment'));

  const paymentExample = filterGuideItems(GUIDE_FAQ_ITEMS, 'customers-debts', '800');
  assert.equal(paymentExample.length, 1);
  assert.equal(paymentExample[0].id, 'customer-record-payment');

  const androidEn = filterGuideItems(GUIDE_FAQ_ITEMS, 'android-app', 'auto-update');
  assert.equal(androidEn.length, 1);
  assert.equal(androidEn[0].id, 'android-apk-and-auto-update');

  const noMatch = filterGuideItems(GUIDE_FAQ_ITEMS, 'inventory', 'xyznonexistent');
  assert.equal(noMatch.length, 0);

  for (const query of ['استايل', 'style']) {
    assert.equal(filterGuideItems(GUIDE_FAQ_ITEMS, 'all', query)[0]?.id, 'appearance');
  }
});


test('supplier help links to the screens where workflows start and finds the payment example', () => {
  const guides = filterGuideItems(GUIDE_FAQ_ITEMS, 'suppliers', '');
  assert.deepEqual(guides.map((item) => item.href), ['/suppliers', '/suppliers', '/suppliers/payables']);
  const results = filterGuideItems(GUIDE_FAQ_ITEMS, 'suppliers', '400');
  assert.deepEqual(results.map((item) => item.id), ['supplier-payables-and-payment']);
});
