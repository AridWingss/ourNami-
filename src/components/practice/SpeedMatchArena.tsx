import React, { useState, useEffect, useRef } from 'react';
import {
  Volume2,
  Flame,
  CheckCircle2,
  ArrowRight,
  RotateCcw,
} from 'lucide-react';
import {
  SpeedMatchBoard,
  SpeedMatchPair,
} from '../../engine/practiceMasteryEngine';
import { speakTargetText } from '../../utils/audioController';

interface SpeedMatchArenaProps {
  board: SpeedMatchBoard;
  onPairResult: (params: {
    pair: SpeedMatchPair;
    isCorrect: boolean;
    responseTimeMs: number;
  }) => void;
  onBoardCleared: (params: {
    wordIds: string[];
    mistakes: number;
    elapsedSec: number;
  }) => void;
  onNextBoard: (previousWordIds: string[]) => void;
}

export const SpeedMatchArena: React.FC<SpeedMatchArenaProps> = ({
  board,
  onPairResult,
  onBoardCleared,
  onNextBoard,
}) => {
  const [selectedLeftId, setSelectedLeftId] = useState<string | null>(null);
  const [selectedRightId, setSelectedRightId] = useState<string | null>(null);
  const [matchedIds, setMatchedIds] = useState<string[]>([]);
  const [wrongPair, setWrongPair] = useState<{
    leftId: string;
    rightId: string;
  } | null>(null);
  const [combo, setCombo] = useState<number>(0);
  const [mistakes, setMistakes] = useState<number>(0);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [isCleared, setIsCleared] = useState<boolean>(false);

  const boardStartedAtRef = useRef<number>(Date.now());
  const pairStartedAtRef = useRef<number>(Date.now());

  useEffect(() => {
    setSelectedLeftId(null);
    setSelectedRightId(null);
    setMatchedIds([]);
    setWrongPair(null);
    setCombo(0);
    setMistakes(0);
    setElapsedSec(0);
    setIsCleared(false);
    boardStartedAtRef.current = Date.now();
    pairStartedAtRef.current = Date.now();
  }, [board.id]);

  const evaluatePair = (leftId: string, rightId: string) => {
    const leftItem = board.leftItems.find((i) => i.wordId === leftId);
    if (!leftItem) return;
    const responseTimeMs = Math.max(0, Date.now() - pairStartedAtRef.current);
    pairStartedAtRef.current = Date.now();

    if (leftId === rightId) {
      const nextMatched = [...matchedIds, leftId];
      setMatchedIds(nextMatched);
      setSelectedLeftId(null);
      setSelectedRightId(null);
      setWrongPair(null);
      setCombo((c) => c + 1);

      onPairResult({
        pair: leftItem,
        isCorrect: true,
        responseTimeMs,
      });

      speakTargetText({
        text: leftItem.japanese,
        languageCode: 'ja',
        rate: 1.0,
        forceReplay: true,
      });

      if (nextMatched.length >= board.leftItems.length) {
        const secs = Math.max(
          1,
          Math.round(((Date.now() - boardStartedAtRef.current) / 1000) * 10) /
            10
        );
        setElapsedSec(secs);
        setIsCleared(true);
        onBoardCleared({
          wordIds: board.leftItems.map((i) => i.wordId),
          mistakes,
          elapsedSec: secs,
        });
      }
    } else {
      setWrongPair({ leftId, rightId });
      setCombo(0);
      setMistakes((m) => m + 1);
      onPairResult({
        pair: leftItem,
        isCorrect: false,
        responseTimeMs,
      });
      setTimeout(() => {
        setWrongPair(null);
        setSelectedLeftId(null);
        setSelectedRightId(null);
      }, 480);
    }
  };

  const handleSelectLeft = (wordId: string) => {
    if (matchedIds.includes(wordId) || wrongPair) return;
    if (selectedRightId) {
      evaluatePair(wordId, selectedRightId);
    } else {
      setSelectedLeftId((prev) => (prev === wordId ? null : wordId));
    }
  };

  const handleSelectRight = (wordId: string) => {
    if (matchedIds.includes(wordId) || wrongPair) return;
    if (selectedLeftId) {
      evaluatePair(selectedLeftId, wordId);
    } else {
      setSelectedRightId((prev) => (prev === wordId ? null : wordId));
    }
  };

  const handleReplaySameBoard = () => {
    setSelectedLeftId(null);
    setSelectedRightId(null);
    setMatchedIds([]);
    setWrongPair(null);
    setCombo(0);
    setMistakes(0);
    setElapsedSec(0);
    setIsCleared(false);
    boardStartedAtRef.current = Date.now();
    pairStartedAtRef.current = Date.now();
  };

  return (
    <div data-testid="speed-match-arena" className="animate-step-enter space-y-5">
      {/* Unboxed Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="text-slate-600 font-semibold">
          <span className="font-extrabold text-indigo-700">
            Hard-Word Speed Match
          </span>{' '}
          <span aria-hidden="true">·</span> Pair Japanese + Romaji with meaning &
          sentence role
        </div>
        <div className="flex items-center gap-3 font-mono-tabular font-extrabold">
          {combo >= 2 && (
            <span className="inline-flex items-center gap-1 text-amber-600">
              <Flame className="w-3.5 h-3.5" />
              <span>{combo}x</span>
            </span>
          )}
          <span className="text-slate-500">
            {matchedIds.length}/{board.leftItems.length} cleared
          </span>
        </div>
      </div>

      {/* 2-Column Tactile Match Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
        {/* Left Column: Japanese + Always-On Romaji + Compact Speaker */}
        <div className="space-y-2.5">
          <div className="text-[11px] font-extrabold uppercase tracking-wide text-slate-400 px-1">
            Japanese & Romaji
          </div>
          {board.leftItems.map((item, idx) => {
            const isMatched = matchedIds.includes(item.wordId);
            const isSelected = selectedLeftId === item.wordId;
            const isWrong = wrongPair?.leftId === item.wordId;

            return (
              <div
                key={`left-${item.wordId}`}
                className={`btn-3d min-h-[68px] rounded-2xl border-2 border-b-4 flex items-center justify-between gap-1 transition-all ${
                  isMatched
                    ? 'border-emerald-300 border-b-emerald-400 bg-emerald-50/70 opacity-65'
                    : isWrong
                    ? 'border-rose-400 border-b-rose-500 bg-rose-50'
                    : isSelected
                    ? 'border-indigo-600 border-b-indigo-800 bg-indigo-50'
                    : 'border-slate-200 border-b-slate-300 hover:border-indigo-300 bg-white'
                }`}
              >
                <button
                  type="button"
                  data-testid={`match-left-${idx}`}
                  data-word-id={item.wordId}
                  disabled={isMatched}
                  onClick={() => handleSelectLeft(item.wordId)}
                  className="flex-1 min-w-0 px-4 py-3 text-left cursor-pointer disabled:cursor-default focus:outline-none"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-display font-extrabold text-lg text-slate-900">
                      {item.japanese}
                    </span>
                    {isMatched && (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    )}
                  </div>
                  <div className="text-xs font-mono-tabular font-bold text-indigo-600">
                    {item.romaji}
                  </div>
                </button>
                <button
                  type="button"
                  aria-label={`Listen to ${item.japanese}`}
                  title="Listen without selecting"
                  onClick={(e) => {
                    e.stopPropagation();
                    speakTargetText({
                      text: item.japanese,
                      languageCode: 'ja',
                      rate: 1.0,
                      forceReplay: true,
                    });
                  }}
                  className="shrink-0 mr-2.5 w-6 h-6 rounded-md text-indigo-400 hover:text-indigo-700 hover:bg-indigo-50 flex items-center justify-center cursor-pointer"
                >
                  <Volume2 className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>

        {/* Right Column: Meaning + Sentence Role */}
        <div className="space-y-2.5">
          <div className="text-[11px] font-extrabold uppercase tracking-wide text-slate-400 px-1">
            Meaning & Sentence Role
          </div>
          {board.rightItems.map((item, idx) => {
            const isMatched = matchedIds.includes(item.wordId);
            const isSelected = selectedRightId === item.wordId;
            const isWrong = wrongPair?.rightId === item.wordId;

            return (
              <button
                key={`right-${item.wordId}`}
                type="button"
                data-testid={`match-right-${idx}`}
                data-word-id={item.wordId}
                disabled={isMatched}
                onClick={() => handleSelectRight(item.wordId)}
                className={`btn-3d w-full min-h-[68px] px-4 py-3 rounded-2xl border-2 border-b-4 text-left flex flex-col justify-center transition-all cursor-pointer disabled:cursor-default ${
                  isMatched
                    ? 'border-emerald-300 border-b-emerald-400 bg-emerald-50/70 opacity-65'
                    : isWrong
                    ? 'border-rose-400 border-b-rose-500 bg-rose-50'
                    : isSelected
                    ? 'border-indigo-600 border-b-indigo-800 bg-indigo-50'
                    : 'border-slate-200 border-b-slate-300 hover:border-indigo-300 bg-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display font-extrabold text-base text-slate-900">
                    {item.english}
                  </span>
                  <span className="text-[11px] font-mono-tabular font-bold text-slate-400 shrink-0">
                    Unit {item.unitNumber}
                  </span>
                </div>
                <div className="text-xs font-semibold text-slate-500">
                  {item.roleTag}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Board Cleared Celebration */}
      {isCleared && (
        <div
          data-testid="speed-match-cleared"
          className="animate-tray-up rounded-2xl bg-emerald-50 border border-emerald-200 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="space-y-0.5">
            <div className="font-display font-extrabold text-base text-emerald-950 flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              <span>
                Board cleared in {elapsedSec}s
                {mistakes === 0 ? ' — Flawless!' : ` · ${mistakes} miss${mistakes === 1 ? '' : 'es'}`}
              </span>
            </div>
            <div className="text-xs font-semibold text-emerald-800 pl-7">
              {board.hardCount === board.leftItems.length
                ? `All ${board.leftItems.length} hard words warmed up — seal full mastery in Mastery Sprint.`
                : `All ${board.leftItems.length} words warmed up — recall them from memory in Mastery Sprint to seal mastery.`}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleReplaySameBoard}
              className="btn-3d min-h-[44px] px-4 py-2 rounded-2xl bg-white border-2 border-emerald-200 border-b-4 text-emerald-800 font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Beat Time</span>
            </button>
            <button
              type="button"
              data-testid="speed-match-next-btn"
              onClick={() =>
                onNextBoard(board.leftItems.map((i) => i.wordId))
              }
              className="btn-3d min-h-[44px] px-5 py-2 rounded-2xl bg-indigo-600 hover:bg-indigo-500 border-b-4 border-indigo-800 text-white font-extrabold text-sm inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <span>Next Hard Board</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
