import assert from 'node:assert/strict';
import { resolveRegistrationCourseSlug } from '../../src/lib/registrationSelection.ts';

// Tech Makers: each track resolves to its own published course.
assert.equal(resolveRegistrationCourseSlug('tech-makers', 'explorers'), 'tech-makers-explorers');
assert.equal(resolveRegistrationCourseSlug('tech-makers', 'builders'), 'tech-makers-builders');
assert.equal(resolveRegistrationCourseSlug('tech-makers', 'innovators'), 'tech-makers-innovators');
// No track chosen yet: ask normally, never guess.
assert.equal(resolveRegistrationCourseSlug('tech-makers', ''), '');
assert.equal(resolveRegistrationCourseSlug('tech-makers', null), '');
// Single-course visible programmes preselect themselves.
assert.equal(resolveRegistrationCourseSlug('techno-math', ''), 'techno-math');
assert.equal(resolveRegistrationCourseSlug('tech-english', ''), 'tech-english');
// Hidden / unknown programmes never preselect.
assert.equal(resolveRegistrationCourseSlug('digitalization', ''), '');
assert.equal(resolveRegistrationCourseSlug('free-courses', ''), '');
assert.equal(resolveRegistrationCourseSlug('nope', 'builders'), '');
assert.equal(resolveRegistrationCourseSlug('tech-makers', 'nope'), '');
assert.equal(resolveRegistrationCourseSlug('', ''), '');
// Direct track course slug is accepted.
assert.equal(resolveRegistrationCourseSlug('tech-makers-builders', ''), 'tech-makers-builders');

console.log('registrationSelection: all assertions passed');
