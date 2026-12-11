import test from 'node:test';
import assert from 'node:assert/strict';
import {
  annotateInlineJapaneseWithRomaji,
  containsJapanese,
  japaneseToRomaji,
} from './romajiHelper';

test('japaneseToRomaji converts standalone particles accurately for learners', () => {
  assert.equal(japaneseToRomaji('を'), 'o');
  assert.equal(japaneseToRomaji('は'), 'wa');
  assert.equal(japaneseToRomaji('へ'), 'e');
  assert.equal(japaneseToRomaji('が'), 'ga');
  assert.equal(japaneseToRomaji('か'), 'ka');
  assert.equal(japaneseToRomaji('と'), 'to');
  assert.equal(japaneseToRomaji('で'), 'de');
});

test('japaneseToRomaji converts full beginner sentences and usage options cleanly', () => {
  assert.equal(
    japaneseToRomaji('つめたいみずをください。'),
    'Tsumetai mizu o kudasai.'
  );
  assert.equal(
    japaneseToRomaji('こんにちはつめたい。'),
    'Konnichiwa tsumetai.'
  );
  assert.equal(
    japaneseToRomaji('みずつめたいをください。'),
    'Mizu tsumetai o kudasai.'
  );
  assert.equal(
    japaneseToRomaji('みず [ ___ ] ください'),
    'Mizu [ ___ ] kudasai'
  );
  assert.equal(
    japaneseToRomaji('つめたい みず'),
    'Tsumetai mizu'
  );
});

test('japaneseToRomaji handles Kanji discovery words, Katakana, digraphs, and gemination', () => {
  assert.equal(japaneseToRomaji('冷たい'), 'Tsumetai');
  assert.equal(japaneseToRomaji('コーヒーをください。'), 'Kōhī o kudasai.');
  assert.equal(japaneseToRomaji('おちゃ'), 'Ocha');
  assert.equal(japaneseToRomaji('ちょっと'), 'Chotto');
  assert.equal(containsJapanese('Hello'), false);
  assert.equal(containsJapanese('みず'), true);
});

test('annotateInlineJapaneseWithRomaji adds Romaji to bare Japanese words without double-annotating', () => {
  assert.equal(
    annotateInlineJapaneseWithRomaji(
      'In this sunny café moment, what does つめたい (tsumetai) describe about the みず?'
    ),
    'In this sunny café moment, what does つめたい (tsumetai) describe about the みず (mizu)?'
  );

  // Already annotated text stays untouched, and parenthesized bare Japanese avoids nested parens
  assert.equal(
    annotateInlineJapaneseWithRomaji(
      'を (o) links the item you want (みず) directly to ください (please).'
    ),
    'を (o) links the item you want (みず · mizu) directly to ください (please).'
  );
});
