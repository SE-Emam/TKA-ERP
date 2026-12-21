import assert from 'node:assert/strict';
import { isClosedProgrammeSlug, resolveRegistrationCourseSlug } from '../../src/lib/registrationSelection.ts';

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
// A closed programme stays closed whatever case, spacing or track arrives with
// it, and the admissions form can ask the same question directly before it
// matches a raw course id from the live catalogue (owner decision 2026-12-21).
assert.equal(resolveRegistrationCourseSlug(' Digitalization ', ''), '');
assert.equal(resolveRegistrationCourseSlug('DIGITALIZATION', 'builders'), '');
assert.equal(resolveRegistrationCourseSlug('Free-Courses', ''), '');
assert.equal(isClosedProgrammeSlug('digitalization'), true);
assert.equal(isClosedProgrammeSlug(' free-courses '), true);
assert.equal(isClosedProgrammeSlug('tech-english'), false);
assert.equal(isClosedProgrammeSlug(''), false);
assert.equal(isClosedProgrammeSlug(null), false);
// Direct track course slug is accepted.
assert.equal(resolveRegistrationCourseSlug('tech-makers-builders', ''), 'tech-makers-builders');

console.log('registrationSelection: all assertions passed');
