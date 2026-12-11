import test from 'node:test';
import assert from 'node:assert/strict';
import { JAPANESE_UNITS } from '../data/languageCatalog';
import { getEnrichedUnitStepsForSession } from './learningEngine';
import {
  createLessonPerformanceLedger,
  finalizeUnitPerformance,
  isGradedLessonStep,
  normalizeBaseStepId,
  recordDiscoveryCardXp,
  recordGradedStepMistake,
  recordGradedStepSuccess,
} from './lessonPerformanceEngine';

test('normalizeBaseStepId strips -retry suffix and maps repair steps back to base step', () => {
  assert.equal(normalizeBaseStepId('u1-s2-retry'), 'u1-s2');
  assert.equal(normalizeBaseStepId('u1-s2'), 'u1-s2');
});

test('every one of the 10 enriched Japanese units has 4 discovery cards, 11 graded steps in Unit 1, and 12 graded steps (with Spiral Review warm-up) in Units 2–10', () => {
  assert.equal(JAPANESE_UNITS.length, 10);
  for (const unit of JAPANESE_UNITS) {
    const steps = getEnrichedUnitStepsForSession(unit);
    const expectedTotal = unit.unitNumber === 1 ? 15 : 16;
    const expectedGraded = unit.unitNumber === 1 ? 11 : 12;
    assert.equal(
      steps.length,
      expectedTotal,
      `Unit ${unit.unitNumber} should have ${expectedTotal} enriched steps`
    );
    const discoverySteps = steps.filter((s) => !isGradedLessonStep(s));
    const gradedSteps = steps.filter((s) => isGradedLessonStep(s));
    assert.equal(
      discoverySteps.length,
      4,
      `Unit ${unit.unitNumber} should have 4 discovery cards`
    );
    assert.equal(
      gradedSteps.length,
      expectedGraded,
      `Unit ${unit.unitNumber} should have ${expectedGraded} graded steps`
    );
    if (unit.unitNumber >= 2) {
      assert.ok(
        steps[0].stageBadge.includes('SPIRAL REVIEW'),
        `Unit ${unit.unitNumber} must open with a Spiral Review warm-up from an earlier unit`
      );
    }
  }
});

test('perfect 14-step unit yields exact 100% accuracy (10/10 first try), reconciled XP, and accurate level progression', () => {
  const unit1Steps = getEnrichedUnitStepsForSession(JAPANESE_UNITS[0]);
  let ledger = createLessonPerformanceLedger(0);
  let combo = 0;

  for (const step of unit1Steps) {
    if (!isGradedLessonStep(step)) {
      ledger = recordDiscoveryCardXp(ledger, 10);
    } else {
      combo += 1;
      const stepBonus =
        step.type === 'speak_mic'
          ? 0
          : step.type === 'match_pairs'
          ? combo >= 2
            ? 5
            : 0
          : combo >= 3
          ? 10
          : combo >= 2
          ? 5
          : 0;
      ledger = recordGradedStepSuccess(ledger, {
        stepId: step.id,
        earnedXp: 15 + stepBonus,
        countsForCombo: true,
      });
    }
  }

  const perf = finalizeUnitPerformance({ ledger, unitClearBonusXp: 20 });

  assert.equal(perf.gradedTotal, 11);
  assert.equal(perf.firstTryCorrectCount, 11);
  assert.equal(perf.mistakesCount, 0);
  assert.equal(perf.repairedCount, 0);
  assert.equal(perf.accuracyPercent, 100);
  assert.equal(perf.maxCombo, 11);
  assert.equal(perf.comboBonusXp, 25);
  assert.equal(perf.accuracyBonusXp, 20);
  assert.equal(perf.unitClearBonusXp, 20);
  assert.equal(perf.completionBonusXp, 65);
  assert.equal(perf.totalUnitXpEarned, perf.stepXpEarned + perf.completionBonusXp);
  assert.equal(perf.endingTotalXp, perf.startingTotalXp + perf.totalUnitXpEarned);
  assert.equal(perf.previousLevel, 1);
  assert.equal(perf.newLevel, Math.floor(perf.endingTotalXp / 100) + 1);
  assert.equal(perf.leveledUp, true);
  assert.equal(perf.currentLevelXp, perf.endingTotalXp % 100);
  assert.equal(perf.nextLevelXp, 100);
});

test('one missed MCQ followed by Retry and end-of-lesson Mistake Repair (-retry) reports 90% (9/10) without inflating denominator', () => {
  const unit1Steps = getEnrichedUnitStepsForSession(JAPANESE_UNITS[0]);
  let ledger = createLessonPerformanceLedger(40);
  const firstRecall = unit1Steps.find((s) => s.type === 'recall_pick')!;

  for (const step of unit1Steps) {
    if (!isGradedLessonStep(step)) {
      ledger = recordDiscoveryCardXp(ledger, 10);
    } else if (step.id === firstRecall.id) {
      // Deliberate first-try miss, then immediate retry pass
      ledger = recordGradedStepMistake(ledger, step.id);
      ledger = recordGradedStepSuccess(ledger, {
        stepId: step.id,
        earnedXp: 15,
      });
    } else {
      ledger = recordGradedStepSuccess(ledger, {
        stepId: step.id,
        earnedXp: 15,
      });
    }
  }

  // End-of-lesson Mistake Repair step for the missed MCQ
  ledger = recordGradedStepSuccess(ledger, {
    stepId: `${firstRecall.id}-retry`,
    earnedXp: 15,
  });

  const perf = finalizeUnitPerformance({ ledger, unitClearBonusXp: 20 });

  assert.equal(perf.gradedTotal, 11, 'Denominator must remain 11 even with retry & repair');
  assert.equal(perf.firstTryCorrectCount, 10);
  assert.equal(perf.mistakesCount, 1);
  assert.equal(perf.repairedCount, 1);
  assert.equal(perf.accuracyPercent, 91);
  assert.equal(perf.accuracyBonusXp, 10);
  assert.equal(perf.totalUnitXpEarned, perf.stepXpEarned + perf.completionBonusXp);
  assert.equal(perf.endingTotalXp, 40 + perf.totalUnitXpEarned);
});

test('wrong match_pairs tap records a mistake so match_pairs does not get first-try credit', () => {
  let ledger = createLessonPerformanceLedger(100);
  ledger = recordGradedStepSuccess(ledger, { stepId: 'u2-s2', earnedXp: 15 });
  ledger = recordGradedStepMistake(ledger, 'u2-s9-match');
  ledger = recordGradedStepSuccess(ledger, { stepId: 'u2-s9-match', earnedXp: 15 });

  const perf = finalizeUnitPerformance({ ledger, unitClearBonusXp: 20 });
  assert.equal(perf.gradedTotal, 2);
  assert.equal(perf.firstTryCorrectCount, 1);
  assert.equal(perf.mistakesCount, 1);
  assert.equal(perf.repairedCount, 1);
  assert.equal(perf.accuracyPercent, 50);
  assert.equal(perf.accuracyBonusXp, 0);
  assert.equal(perf.endingTotalXp, 100 + perf.totalUnitXpEarned);
});

test('level transition math crosses multiple 100-XP boundaries accurately', () => {
  let ledger = createLessonPerformanceLedger(85);
  ledger = recordDiscoveryCardXp(ledger, 40);
  for (let i = 1; i <= 5; i++) {
    ledger = recordGradedStepSuccess(ledger, {
      stepId: `step-${i}`,
      earnedXp: 15,
    });
  }
  // stepXpEarned = 40 + 75 = 115; maxCombo = 5 -> comboBonus 15; 100% -> accuracyBonus 20; unitClear 20 => completionBonus = 55; total = 170; ending = 255
  const perf = finalizeUnitPerformance({ ledger, unitClearBonusXp: 20 });

  assert.equal(perf.stepXpEarned, 115);
  assert.equal(perf.completionBonusXp, 55);
  assert.equal(perf.totalUnitXpEarned, 170);
  assert.equal(perf.endingTotalXp, 255);
  assert.equal(perf.previousLevel, 1);
  assert.equal(perf.newLevel, 3);
  assert.equal(perf.leveledUp, true);
  assert.equal(perf.currentLevelXp, 55);
  assert.equal(perf.nextLevelXp, 100);
  assert.equal(perf.levelProgressPercent, 55);
});
