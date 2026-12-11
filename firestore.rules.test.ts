import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(
  process.cwd(),
  fs.existsSync(path.resolve(process.cwd(), 'firestore.rules'))
    ? 'firestore.rules'
    : 'DRAFT_firestore.rules'
);
const rulesSource = fs.readFileSync(rulesPath, 'utf8');
const blueprint = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8')
);

test('Firestore rules enforce default-deny safety net and rules_version 2', () => {
  assert.match(rulesSource, /rules_version\s*=\s*'2'/);
  assert.match(
    rulesSource,
    /match\s+\/\{document=\*\*\}\s*\{\s*allow\s+read,\s*write:\s*if\s+false;\s*\}/
  );
});

test('Firestore rules block collection listing and cross-user PII reads (Dirty Dozen #1-#5)', () => {
  assert.match(rulesSource, /request\.auth\s*!=\s*null/);
  assert.match(rulesSource, /request\.auth\.token\.email_verified\s*==\s*true/);
  assert.match(rulesSource, /request\.auth\.uid\s*==\s*userId/);
  assert.match(rulesSource, /allow\s+list:\s*if\s+false;/);
  assert.doesNotMatch(rulesSource, /allow\s+read:\s*if\s+isSignedIn\(\)/);
});

test('Firestore rules enforce validation blueprints, key allowlists, immutability, and server timestamps (Dirty Dozen #6-#11)', () => {
  assert.match(rulesSource, /function\s+isValidUserAccount\(/);
  assert.match(rulesSource, /function\s+isValidLearnerProfile\(/);
  assert.match(rulesSource, /function\s+isValidSentenceKnowledge\(/);
  assert.match(rulesSource, /function\s+isValidLearnerIntelligence\(/);
  assert.match(rulesSource, /function\s+isValidLearnerGamification\(/);
  assert.match(rulesSource, /data\.keys\(\)\.hasOnly\(/);
  assert.match(rulesSource, /affectedKeys\(\)\.hasOnly\(/);
  assert.match(rulesSource, /incoming\(\)\.userId\s*==\s*existing\(\)\.userId/);
  assert.match(rulesSource, /incoming\(\)\.createdAt\s*==\s*existing\(\)\.createdAt/);
  assert.match(rulesSource, /incoming\(\)\.createdAt\s*==\s*request\.time/);
  assert.match(rulesSource, /incoming\(\)\.updatedAt\s*==\s*request\.time/);
  assert.match(rulesSource, /profileId\s*==\s*'profile'/);
  assert.match(rulesSource, /profileId\s*==\s*'sentence_knowledge'/);
  assert.match(rulesSource, /profileId\s*==\s*'intelligence'/);
  assert.match(rulesSource, /profileId\s*==\s*'gamification'/);
});

test('Firestore rules enforce Master Gate parent existence on learning subcollection (Dirty Dozen #12)', () => {
  assert.match(
    rulesSource,
    /existsAfter\(\/databases\/\$\(database\)\/documents\/users\/\$\(userId\)\)/
  );
  assert.match(
    rulesSource,
    /exists\(\/databases\/\$\(database\)\/documents\/users\/\$\(userId\)\)/
  );
});

test('Blueprint entities stay synchronized with Firestore rules required keys', () => {
  const userRequired: string[] = blueprint.entities.UserAccount.required;
  const profileRequired: string[] = blueprint.entities.LearnerProfileDoc.required;
  const sentenceKnowledgeRequired: string[] =
    blueprint.entities.SentenceKnowledgeDoc.required;
  const intelligenceRequired: string[] =
    blueprint.entities.LearnerIntelligenceDoc.required;
  const gamificationRequired: string[] =
    blueprint.entities.LearnerGamificationDoc.required;

  for (const key of userRequired) {
    assert.ok(
      rulesSource.includes(`'${key}'`),
      `Missing UserAccount field '${key}' in rules`
    );
  }
  for (const key of profileRequired) {
    assert.ok(
      rulesSource.includes(`'${key}'`),
      `Missing LearnerProfileDoc field '${key}' in rules`
    );
  }
  for (const key of sentenceKnowledgeRequired) {
    assert.ok(
      rulesSource.includes(`'${key}'`),
      `Missing SentenceKnowledgeDoc field '${key}' in rules`
    );
  }
  for (const key of intelligenceRequired) {
    assert.ok(
      rulesSource.includes(`'${key}'`),
      `Missing LearnerIntelligenceDoc field '${key}' in rules`
    );
  }
  for (const key of gamificationRequired) {
    assert.ok(
      rulesSource.includes(`'${key}'`),
      `Missing LearnerGamificationDoc field '${key}' in rules`
    );
  }
});
