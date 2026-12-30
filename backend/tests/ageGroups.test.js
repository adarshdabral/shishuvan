import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AGE_GROUP_LABEL_MAX_LENGTH,
  ALL_AGES_LABEL,
  getAdditionalAgeGroupLabels,
  normalizeAgeGroupSelection,
  parseAgeGroupList,
} from '../src/lib/ageGroups.js';

test('age group selections keep custom labels and de-duplicate without regard to case', () => {
  assert.deepEqual(normalizeAgeGroupSelection(['Preemie', ' preemie ', 'Toddler 2+']), ['Preemie', 'Toddler 2+']);
  assert.deepEqual(normalizeAgeGroupSelection(['all ages', 'Preemie']), [ALL_AGES_LABEL]);
});

test('CSV age group parsing accepts custom labels and reports malformed or duplicate labels', () => {
  assert.deepEqual(parseAgeGroupList('Preemie|Toddler 2+'), {
    labels: ['Preemie', 'Toddler 2+'],
    invalid: [],
  });
  assert.deepEqual(parseAgeGroupList('Preemie|preemie|'), {
    labels: ['Preemie'],
    invalid: ['preemie', '(empty)'],
  });
  assert.deepEqual(parseAgeGroupList('x'.repeat(AGE_GROUP_LABEL_MAX_LENGTH + 1)), {
    labels: [],
    invalid: ['x'.repeat(AGE_GROUP_LABEL_MAX_LENGTH + 1)],
  });
});

test('age filter suggestions include used custom labels but not case duplicates', () => {
  assert.deepEqual(
    getAdditionalAgeGroupLabels(['Newborn', ' newborn ', 'All Ages', '0–3M', 'Preemie']),
    ['Newborn', 'Preemie'],
  );
});
