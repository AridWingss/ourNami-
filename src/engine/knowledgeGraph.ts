import { JAPANESE_UNITS } from '../data/languageCatalog';
import { DISCOVERY_VOCABULARY_CATALOG } from './sentenceFormationCatalog';
import {
  GRAMMAR_CONTEXT_CARDS,
  UNIT_SENTENCE_FORMATION_DECK,
} from './learningEngine';
import { KnowledgeItemKind, LanguageSkillId } from '../types/learningIntelligence';

export interface KnowledgeGraphNode {
  id: string;
  label: string;
  romaji: string;
  meaning: string;
  kind: KnowledgeItemKind;
  unitNumber?: number;
  relatedIds: string[];
  confusableIds: string[];
  prerequisiteIds: string[];
  grammarRuleIds: string[];
  sentencePatternIds: string[];
  exampleSentences: Array<{
    japanese: string;
    romaji: string;
    english: string;
    contextId: string;
  }>;
  dependentSkills: LanguageSkillId[];
}

export interface SentencePrerequisiteMap {
  sentenceId: string;
  japanese: string;
  romaji: string;
  english: string;
  unitNumber: number;
  requiredWordIds: string[];
  requiredGrammarIds: string[];
}

const PARTICLE_NODES: Array<{
  id: string;
  label: string;
  romaji: string;
  meaning: string;
  confusableIds: string[];
  grammarRuleIds: string[];
}> = [
  {
    id: 'particle-o',
    label: 'を',
    romaji: 'o',
    meaning: 'marks the object of a request or action (e.g., mizu o kudasai)',
    confusableIds: ['particle-wa', 'particle-ga'],
    grammarRuleIds: ['gram-object-o'],
  },
  {
    id: 'particle-wa',
    label: 'は',
    romaji: 'wa',
    meaning: 'marks the topic you are talking about ("as for...")',
    confusableIds: ['particle-ga', 'particle-o'],
    grammarRuleIds: ['gram-topic-wa'],
  },
  {
    id: 'particle-ga',
    label: 'が',
    romaji: 'ga',
    meaning: 'marks what you like or the grammatical subject',
    confusableIds: ['particle-wa', 'particle-o'],
    grammarRuleIds: ['gram-like-ga'],
  },
  {
    id: 'particle-ka',
    label: 'か',
    romaji: 'ka',
    meaning: 'turns a polite statement into a question',
    confusableIds: ['particle-wa'],
    grammarRuleIds: ['gram-question-ka'],
  },
  {
    id: 'particle-to',
    label: 'と',
    romaji: 'to',
    meaning: 'connects nouns ("and")',
    confusableIds: ['particle-de', 'particle-o'],
    grammarRuleIds: ['gram-and-to'],
  },
  {
    id: 'particle-de',
    label: 'で',
    romaji: 'de',
    meaning: 'marks means/transport or location of action ("by / at")',
    confusableIds: ['particle-ni', 'particle-e'],
    grammarRuleIds: ['gram-transport-de'],
  },
  {
    id: 'particle-ni',
    label: 'に',
    romaji: 'ni',
    meaning: 'marks destination or specific time ("to / at")',
    confusableIds: ['particle-de', 'particle-e'],
    grammarRuleIds: ['gram-destination-ni'],
  },
  {
    id: 'particle-e',
    label: 'へ',
    romaji: 'e',
    meaning: 'marks direction toward a destination ("toward / to")',
    confusableIds: ['particle-ni', 'particle-de'],
    grammarRuleIds: ['gram-destination-ni'],
  },
];

// Semantically similar or frequently confused beginner word pairs
const SEMANTIC_CONFUSABLE_GROUPS: string[][] = [
  ['w-konnichiwa', 'w-arigato', 'w-sumimasen'],
  ['w-mizu', 'w-ocha', 'w-kohi'],
  ['w-kore', 'w-sore', 'w-koko', 'w-doko'],
  ['w-tabemasu', 'w-nomimasu', 'w-ikimasu', 'w-kimasu'],
  ['w-ima', 'w-kyo', 'w-ashita'],
  ['w-oishii', 'w-yasui', 'w-suki', 'w-ii'],
  ['sf-tsumetai', 'sf-atatakai', 'sf-atsui'],
  ['sf-ookii', 'sf-chiisai'],
  ['sf-amai', 'sf-karai'],
];

function buildKnowledgeGraph(): {
  nodes: Map<string, KnowledgeGraphNode>;
  byJapanese: Map<string, string>;
  sentences: SentencePrerequisiteMap[];
} {
  const nodes = new Map<string, KnowledgeGraphNode>();
  const byJapanese = new Map<string, string>();

  // 1. Register core particles as first-class foundational nodes
  for (const p of PARTICLE_NODES) {
    nodes.set(p.id, {
      id: p.id,
      label: p.label,
      romaji: p.romaji,
      meaning: p.meaning,
      kind: 'particle',
      relatedIds: [...p.grammarRuleIds],
      confusableIds: [...p.confusableIds],
      prerequisiteIds: [],
      grammarRuleIds: [...p.grammarRuleIds],
      sentencePatternIds: [],
      exampleSentences: [],
      dependentSkills: [
        'grammar',
        'sentence_construction',
        'independent_expression',
        'reading',
      ],
    });
    byJapanese.set(p.label, p.id);
  }

  // 2. Register Grammar Context Cards as grammar_rule nodes
  for (const card of GRAMMAR_CONTEXT_CARDS) {
    nodes.set(card.id, {
      id: card.id,
      label: card.highlightToken || card.title,
      romaji: card.title,
      meaning: card.plainNote,
      kind: 'grammar_rule',
      relatedIds: [],
      confusableIds: [],
      prerequisiteIds: [],
      grammarRuleIds: [card.id],
      sentencePatternIds: [],
      exampleSentences: (card.examples || []).map((ex, idx) => ({
        japanese: ex.japanese,
        romaji: ex.romaji,
        english: ex.english,
        contextId: `grammar-${card.id}-${idx}`,
      })),
      dependentSkills: [
        'grammar',
        'sentence_construction',
        'independent_expression',
        'contextual_understanding',
      ],
    });
  }

  // 3. Register all Curriculum Unit Vocabulary Words (Units 1-10)
  for (const unit of JAPANESE_UNITS) {
    for (const w of unit.wordsTaught) {
      const existing = nodes.get(w.id);
      if (existing) continue;
      nodes.set(w.id, {
        id: w.id,
        label: w.japanese,
        romaji: w.romaji,
        meaning: w.english,
        kind: 'vocabulary',
        unitNumber: unit.unitNumber,
        relatedIds: unit.wordsTaught
          .filter((other) => other.id !== w.id)
          .map((other) => other.id),
        confusableIds: [],
        prerequisiteIds: [],
        grammarRuleIds: [],
        sentencePatternIds: [],
        exampleSentences: [],
        dependentSkills: [
          'vocabulary',
          'listening',
          'reading',
          'sentence_construction',
          'speaking',
          'conversation',
        ],
      });
      byJapanese.set(w.japanese, w.id);
    }
  }

  // 4. Register Sentence Formation Discovery Vocabulary
  for (const entry of DISCOVERY_VOCABULARY_CATALOG) {
    const entryId = entry.wordId;
    if (!nodes.has(entryId)) {
      nodes.set(entryId, {
        id: entryId,
        label: entry.reading || entry.japanese,
        romaji: entry.romaji,
        meaning: entry.meaning,
        kind: 'vocabulary',
        relatedIds: [],
        confusableIds: [],
        prerequisiteIds: [...entry.requiredGrammarIds],
        grammarRuleIds: [...entry.requiredGrammarIds],
        sentencePatternIds: [],
        exampleSentences: (entry.contexts || []).slice(0, 2).map((s) => ({
          japanese: s.exampleSentenceJp,
          romaji: entry.romaji,
          english: s.translation,
          contextId: s.contextId,
        })),
        dependentSkills: [
          'vocabulary',
          'contextual_understanding',
          'sentence_construction',
          'independent_expression',
        ],
      });
    }
    byJapanese.set(entry.japanese, entryId);
    if (entry.reading) {
      byJapanese.set(entry.reading, entryId);
    }
  }

  // 5. Connect Sentence Patterns & Prerequisites from UNIT_SENTENCE_FORMATION_DECK
  const sentences: SentencePrerequisiteMap[] = [];
  for (const drill of UNIT_SENTENCE_FORMATION_DECK) {
    const reqWords: string[] = [];
    const reqGrammar: string[] = drill.grammarContextId ? [drill.grammarContextId] : [];
    const correctBlockSet = new Set(drill.correctBlockIds || []);
    const activeBlocks =
      correctBlockSet.size > 0
        ? drill.blocks.filter((b) => correctBlockSet.has(b.id))
        : drill.blocks;

    for (const block of activeBlocks) {
      const matchedId = byJapanese.get(block.jp);
      if (matchedId) {
        reqWords.push(matchedId);
        const node = nodes.get(matchedId);
        if (node && !node.sentencePatternIds.includes(drill.id)) {
          node.sentencePatternIds.push(drill.id);
          node.exampleSentences.push({
            japanese: drill.targetJapanese,
            romaji: drill.targetRomaji,
            english: drill.englishPrompt,
            contextId: drill.id,
          });
        }
      }
    }

    const patternId = `pattern-${drill.id}`;
    nodes.set(patternId, {
      id: patternId,
      label: drill.targetJapanese,
      romaji: drill.targetRomaji,
      meaning: drill.englishPrompt,
      kind: 'sentence_pattern',
      unitNumber: drill.unitNumber,
      relatedIds: Array.from(new Set(reqWords)),
      confusableIds: [],
      prerequisiteIds: Array.from(new Set([...reqWords, ...reqGrammar])),
      grammarRuleIds: reqGrammar,
      sentencePatternIds: [patternId],
      exampleSentences: [
        {
          japanese: drill.targetJapanese,
          romaji: drill.targetRomaji,
          english: drill.englishPrompt,
          contextId: drill.id,
        },
      ],
      dependentSkills: [
        'sentence_construction',
        'grammar',
        'independent_expression',
        'conversation',
      ],
    });

    sentences.push({
      sentenceId: drill.id,
      japanese: drill.targetJapanese,
      romaji: drill.targetRomaji,
      english: drill.englishPrompt,
      unitNumber: drill.unitNumber,
      requiredWordIds: Array.from(new Set(reqWords)),
      requiredGrammarIds: Array.from(new Set(reqGrammar)),
    });
  }

  // 6. Wire semantic confusable edges
  for (const group of SEMANTIC_CONFUSABLE_GROUPS) {
    for (const id of group) {
      const node = nodes.get(id);
      if (!node) continue;
      for (const peer of group) {
        if (peer !== id && nodes.has(peer) && !node.confusableIds.includes(peer)) {
          node.confusableIds.push(peer);
        }
      }
    }
  }

  return { nodes, byJapanese, sentences };
}

const GRAPH = buildKnowledgeGraph();

export function getKnowledgeGraphNode(itemId: string): KnowledgeGraphNode | undefined {
  return GRAPH.nodes.get(itemId);
}

export function resolveKnowledgeIdFromJapanese(japaneseText: string): string | undefined {
  const cleaned = japaneseText.trim().replace(/[。、？！?!.\s]/g, '');
  if (!cleaned) return undefined;
  const exact = GRAPH.byJapanese.get(cleaned);
  if (exact) return exact;
  // Longest contained match for particles/words inside a sentence
  let bestId: string | undefined;
  let bestLen = 0;
  for (const [jp, id] of GRAPH.byJapanese.entries()) {
    if (jp.length >= 2 && cleaned.includes(jp) && jp.length > bestLen) {
      bestLen = jp.length;
      bestId = id;
    }
  }
  return bestId;
}

export function extractKnowledgeIdsFromSentence(japaneseSentence: string): string[] {
  const cleaned = japaneseSentence.trim();
  if (!cleaned) return [];
  const found = new Set<string>();
  for (const [jp, id] of GRAPH.byJapanese.entries()) {
    if (cleaned.includes(jp)) {
      found.add(id);
    }
  }
  return Array.from(found);
}

export function getPrerequisitesForSentence(
  sentenceId: string
): SentencePrerequisiteMap | undefined {
  return GRAPH.sentences.find((s) => s.sentenceId === sentenceId);
}

export function getConnectedSentencesForKnownWords(
  knownWordIds: readonly string[]
): SentencePrerequisiteMap[] {
  const knownSet = new Set(knownWordIds);
  return GRAPH.sentences.filter(
    (s) =>
      s.requiredWordIds.length > 0 &&
      s.requiredWordIds.every((req) => knownSet.has(req))
  );
}

export function getDependentSkillsForKnowledge(itemId: string): LanguageSkillId[] {
  const node = GRAPH.nodes.get(itemId);
  return node?.dependentSkills || ['vocabulary'];
}

export function getRelatedConfusables(itemId: string): KnowledgeGraphNode[] {
  const node = GRAPH.nodes.get(itemId);
  if (!node) return [];
  return node.confusableIds
    .map((id) => GRAPH.nodes.get(id))
    .filter((n): n is KnowledgeGraphNode => Boolean(n));
}

export function getAllKnowledgeGraphNodes(): KnowledgeGraphNode[] {
  return Array.from(GRAPH.nodes.values());
}
