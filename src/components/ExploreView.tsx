import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Volume2,
  Turtle,
  Sparkles,
  CheckCircle2,
  ArrowRight,
  RotateCcw,
  Mic,
  MapPin,
  MessageCircle,
  Compass,
} from 'lucide-react';
import { LearnerProfile, LearningMode, ScenarioModule } from '../types/nami';
import { JAPANESE_UNITS, JapaneseUnit } from '../data/languageCatalog';
import {
  speakTargetText,
  subscribeNamiVoiceState,
  getNamiVoiceBroadcastState,
} from '../utils/audioController';
import { NamiMascot } from './NamiMascot';
import { CelebrationBurst } from './CelebrationBurst';
import { AudioWaveBars } from './MotionPrimitives';
import {
  LearningEventInput,
  ThreeLevelFeedback,
} from '../types/learningIntelligence';
import { extractKnowledgeIdsFromSentence } from '../engine/knowledgeGraph';

interface ExploreViewProps {
  profile: LearnerProfile;
  onUpdateProfile?: (updated: LearnerProfile) => void;
  onRecordLearningEvent?: (input: LearningEventInput) => ThreeLevelFeedback;
  onStartScenario: (
    mode: LearningMode,
    scenario: ScenarioModule,
    customUnit?: JapaneseUnit
  ) => void;
}

interface ScenarioChoice {
  id: string;
  japanese: string;
  romaji: string;
  english: string;
  registerBadge: 'Polite' | 'Natural' | 'Warm';
  nuanceTip: string;
  partnerReactionJp: string;
  partnerReactionRomaji: string;
  partnerReactionEn: string;
}

interface ScenarioSceneTurn {
  turnNumber: number;
  situationPrompt: string;
  speakerRole: string;
  speakerJapanese: string;
  speakerRomaji: string;
  speakerEnglish: string;
  choices: ScenarioChoice[];
}

interface InteractiveScenarioStory {
  unitId: string;
  badge: string;
  title: string;
  japaneseTitle: string;
  location: string;
  summary: string;
  culturalNote: string;
  turns: ScenarioSceneTurn[];
}

const INTERACTIVE_STORIES: InteractiveScenarioStory[] = [
  {
    unitId: 'unit-1-basics',
    badge: 'Scene 1 · Shibuya Café',
    title: 'Morning Coffee & Water in Tokyo',
    japaneseTitle: 'カフェで注文',
    location: 'Shibuya Crossing Roastery, 9:15 AM',
    summary:
      'Step up to a busy Tokyo counter, greet the barista naturally, and order a drink politely.',
    culturalNote:
      'In Japan, café staff greet every guest with "Irasshaimase!" You do not need to say "Irasshaimase" back — a warm "Konnichiwa" is the natural response.',
    turns: [
      {
        turnNumber: 1,
        situationPrompt:
          'You walk up to the wooden espresso bar. The barista smiles and welcomes you.',
        speakerRole: 'Café Barista',
        speakerJapanese: 'いらっしゃいませ！こんにちは。',
        speakerRomaji: 'Irasshaimase! Konnichiwa.',
        speakerEnglish: 'Welcome! Hello.',
        choices: [
          {
            id: 'u1-t1-c1',
            japanese: 'こんにちは！',
            romaji: 'Konnichiwa!',
            english: 'Hello!',
            registerBadge: 'Natural',
            nuanceTip:
              'Friendly and natural! Saying こんにちは (Konnichiwa) with a slight nod immediately sets a warm tone.',
            partnerReactionJp: 'ご注文はお決まりですか？',
            partnerReactionRomaji: 'Go-chuumon wa o-kimari desu ka?',
            partnerReactionEn: 'Are you ready to order?',
          },
          {
            id: 'u1-t1-c2',
            japanese: 'こんにちは！みずをください。',
            romaji: 'Konnichiwa! Mizu o kudasai.',
            english: 'Hello! Water, please.',
            registerBadge: 'Polite',
            nuanceTip:
              'Direct and polite! Adding ください (kudasai) turns any noun into a courteous request.',
            partnerReactionJp: 'はい、おみずですね！かしこまりました。',
            partnerReactionRomaji: 'Hai, o-mizu desu ne! Kashikomarimashita.',
            partnerReactionEn: 'Yes, water! Certainly.',
          },
          {
            id: 'u1-t1-c3',
            japanese: 'こんにちは！おちゃをください。',
            romaji: 'Konnichiwa! Ocha o kudasai.',
            english: 'Hello! Green tea, please.',
            registerBadge: 'Polite',
            nuanceTip:
              'Great choice! おちゃ (ocha) already includes the polite "o-" prefix used in everyday Japanese.',
            partnerReactionJp: 'はい、温かいおちゃですね！',
            partnerReactionRomaji: 'Hai, atatakai ocha desu ne!',
            partnerReactionEn: 'Yes, warm green tea!',
          },
        ],
      },
      {
        turnNumber: 2,
        situationPrompt:
          'The barista asks what you would like to drink with your breakfast pastry.',
        speakerRole: 'Café Barista',
        speakerJapanese: 'お飲み物はいかがですか？',
        speakerRomaji: 'O-nomimono wa ikaga desu ka?',
        speakerEnglish: 'How about a drink?',
        choices: [
          {
            id: 'u1-t2-c1',
            japanese: 'おちゃをください。',
            romaji: 'Ocha o kudasai.',
            english: 'Green tea, please.',
            registerBadge: 'Polite',
            nuanceTip:
              '「〜をください」(~ o kudasai) is your go-to phrase for ordering any item at cafés and restaurants.',
            partnerReactionJp: 'はい、おちゃですね。少々お待ちください。',
            partnerReactionRomaji: 'Hai, ocha desu ne. Shoushou o-machi kudasai.',
            partnerReactionEn: 'Got it, green tea. One moment please.',
          },
          {
            id: 'u1-t2-c2',
            japanese: 'みずをください。',
            romaji: 'Mizu o kudasai.',
            english: 'Water, please.',
            registerBadge: 'Polite',
            nuanceTip:
              'Clear and natural! Even though water is often free in Japan, asking with ください sounds polite.',
            partnerReactionJp: 'はい、冷たいおみずをお持ちします。',
            partnerReactionRomaji: 'Hai, tsumetai o-mizu o o-mochi shimasu.',
            partnerReactionEn: 'Yes, I will bring you cold water.',
          },
          {
            id: 'u1-t2-c3',
            japanese: 'おちゃとみずをください。',
            romaji: 'Ocha to mizu o kudasai.',
            english: 'Green tea and water, please.',
            registerBadge: 'Natural',
            nuanceTip:
              'Connecting two nouns with と (to = "and") lets you order multiple items in a single breath!',
            partnerReactionJp: 'おちゃとおみずですね！すぐご用意します。',
            partnerReactionRomaji: 'Ocha to o-mizu desu ne! Sugu go-youi shimasu.',
            partnerReactionEn: 'Green tea and water! Ready right away.',
          },
        ],
      },
      {
        turnNumber: 3,
        situationPrompt:
          'The barista hands your cup across the counter with both hands.',
        speakerRole: 'Café Barista',
        speakerJapanese: 'どうぞ！ごゆっくりどうぞ。',
        speakerRomaji: 'Douzo! Go-yukkuri douzo.',
        speakerEnglish: 'Here you go! Please take your time and enjoy.',
        choices: [
          {
            id: 'u1-t3-c1',
            japanese: 'ありがとう！',
            romaji: 'Arigatou!',
            english: 'Thanks!',
            registerBadge: 'Warm',
            nuanceTip:
              'Warm and friendly at a casual coffee counter! A smile makes ありがとう sound great.',
            partnerReactionJp: 'ありがとうございます！良い一日を！',
            partnerReactionRomaji: 'Arigatou gozaimasu! Yoi ichinichi o!',
            partnerReactionEn: 'Thank you very much! Have a great day!',
          },
          {
            id: 'u1-t3-c2',
            japanese: 'ありがとうございます！',
            romaji: 'Arigatou gozaimasu!',
            english: 'Thank you very much!',
            registerBadge: 'Polite',
            nuanceTip:
              'Adding ございます (gozaimasu) elevates "thanks" to polite everyday Japanese for staff and strangers.',
            partnerReactionJp: '恐れ入ります！いってらっしゃいませ！',
            partnerReactionRomaji: 'Osoreirimasu! Itterasshaimase!',
            partnerReactionEn: 'My pleasure! Have a wonderful outing!',
          },
        ],
      },
    ],
  },
  {
    unitId: 'unit-2-konbini',
    badge: 'Scene 2 · 7-Eleven / Lawson',
    title: 'Late-Night Konbini Checkout',
    japaneseTitle: 'コンビニでお買い物',
    location: 'Shinjuku Convenience Store, 8:40 PM',
    summary:
      'Pick out a fresh rice ball, ask the clerk the price, and complete checkout smoothly.',
    culturalNote:
      'Japanese convenience stores (konbini) have fresh bento and onigiri delivered multiple times a day. Clerks speak briskly, so catching keywords like "kore" and "ikura" is essential.',
    turns: [
      {
        turnNumber: 1,
        situationPrompt:
          'You bring a salmon rice ball and hot snack to the counter. You want to point to the item at the display case.',
        speakerRole: 'Konbini Clerk',
        speakerJapanese: 'いらっしゃいませ！レジ袋はご利用ですか？',
        speakerRomaji: 'Irasshaimase! Rejibukuro wa go-riyou desu ka?',
        speakerEnglish: 'Welcome! Would you like a shopping bag?',
        choices: [
          {
            id: 'u2-t1-c1',
            japanese: 'これをください。',
            romaji: 'Kore o kudasai.',
            english: 'This one, please.',
            registerBadge: 'Natural',
            nuanceTip:
              'これ (kore = "this one") is a lifesaver when ordering items behind a counter or on a menu!',
            partnerReactionJp: 'はい、こちらですね！温めますか？',
            partnerReactionRomaji: 'Hai, kochira desu ne! Atatamemasu ka?',
            partnerReactionEn: 'Yes, this one! Would you like it warmed up?',
          },
          {
            id: 'u2-t1-c2',
            japanese: 'すみません、これはいくらですか？',
            romaji: 'Sumimasen, kore wa ikura desu ka?',
            english: 'Excuse me, how much is this?',
            registerBadge: 'Polite',
            nuanceTip:
              'Combining すみません (Excuse me) + これはいくらですか (How much is this?) is polite and clear.',
            partnerReactionJp: 'こちらは百五十円（150円）です！',
            partnerReactionRomaji: 'Kochira wa hyaku-gojuu-en desu!',
            partnerReactionEn: 'This one is 150 yen!',
          },
        ],
      },
      {
        turnNumber: 2,
        situationPrompt:
          'You spot a freshly steamed item next to the register and want to ask its price.',
        speakerRole: 'Konbini Clerk',
        speakerJapanese: '他に何かございますか？',
        speakerRomaji: 'Hoka ni nanika gozaimasu ka?',
        speakerEnglish: 'Would you like anything else?',
        choices: [
          {
            id: 'u2-t2-c1',
            japanese: 'これはいくらですか？',
            romaji: 'Kore wa ikura desu ka?',
            english: 'How much is this?',
            registerBadge: 'Polite',
            nuanceTip:
              'いくら (ikura) means "how much". Pairing it with です (desu) and か (ka) creates a polite question.',
            partnerReactionJp: '二百円になります！ご一緒にいかがですか？',
            partnerReactionRomaji: 'Nihyaku-en ni narimasu! Go-issho ni ikaga desu ka?',
            partnerReactionEn: 'That comes to 200 yen! Would you like it together?',
          },
          {
            id: 'u2-t2-c2',
            japanese: 'はい、これもください。',
            romaji: 'Hai, kore mo kudasai.',
            english: 'Yes, this one too, please.',
            registerBadge: 'Natural',
            nuanceTip:
              'Replacing を with も (mo = "also/too") lets you add an extra item effortlessly!',
            partnerReactionJp: 'ありがとうございます！合計三百五十円です。',
            partnerReactionRomaji: 'Arigatou gozaimasu! Goukei sanbyaku-gojuu-en desu.',
            partnerReactionEn: 'Thank you! Your total is 350 yen.',
          },
        ],
      },
      {
        turnNumber: 3,
        situationPrompt:
          'You tap your IC card to pay and the clerk hands you your warm snack.',
        speakerRole: 'Konbini Clerk',
        speakerJapanese: 'レシートをお渡しします。ありがとうございました！',
        speakerRomaji: 'Reshiito o o-watashi shimasu. Arigatou gozaimashita!',
        speakerEnglish: 'Here is your receipt. Thank you very much!',
        choices: [
          {
            id: 'u2-t3-c1',
            japanese: 'はい、ありがとう！',
            romaji: 'Hai, arigatou!',
            english: 'Yes, thanks!',
            registerBadge: 'Warm',
            nuanceTip:
              'Quick and natural as you pick up your bag at the register.',
            partnerReactionJp: 'またお越しくださいませ！',
            partnerReactionRomaji: 'Mata o-koshi kudasaimase!',
            partnerReactionEn: 'Please come again!',
          },
          {
            id: 'u2-t3-c2',
            japanese: 'ありがとうございます！',
            romaji: 'Arigatou gozaimasu!',
            english: 'Thank you very much!',
            registerBadge: 'Polite',
            nuanceTip:
              'Polite and appreciative — always welcomed by service staff in Japan.',
            partnerReactionJp: 'お気をつけてお帰りください！',
            partnerReactionRomaji: 'O-ki o tsukete o-kaeri kudasai!',
            partnerReactionEn: 'Have a safe trip home!',
          },
        ],
      },
    ],
  },
  {
    unitId: 'unit-3-station',
    badge: 'Scene 3 · Tokyo Station',
    title: 'Finding the Shinkansen Platform',
    japaneseTitle: '東京駅で乗り換え',
    location: 'Tokyo Station Central Concourse, 10:05 AM',
    summary:
      'Get a station attendant’s attention politely and find your train and restroom before departure.',
    culturalNote:
      'Always start with "Sumimasen" before asking a question in public. Jumping straight into "Eki wa doko desu ka?" without "Sumimasen" can feel abrupt.',
    turns: [
      {
        turnNumber: 1,
        situationPrompt:
          'You are surrounded by crowds and need to ask the station attendant for help.',
        speakerRole: 'Station Attendant',
        speakerJapanese: 'はい、何かお困りですか？',
        speakerRomaji: 'Hai, nanika o-komari desu ka?',
        speakerEnglish: 'Yes, can I help you with something?',
        choices: [
          {
            id: 'u3-t1-c1',
            japanese: 'すみません、えきはどこですか？',
            romaji: 'Sumimasen, eki wa doko desu ka?',
            english: 'Excuse me, where is the station entrance?',
            registerBadge: 'Polite',
            nuanceTip:
              '「X は どこですか？」(Where is X?) is the single most useful navigation pattern in Japan.',
            partnerReactionJp: '中央改札はあちらの階段の上です。',
            partnerReactionRomaji: 'Chuuou kaisatsu wa achira no kaidan no ue desu.',
            partnerReactionEn: 'The central gate is up those stairs over there.',
          },
          {
            id: 'u3-t1-c2',
            japanese: 'すみません、トイレはどこですか？',
            romaji: 'Sumimasen, toire wa doko desu ka?',
            english: 'Excuse me, where is the restroom?',
            registerBadge: 'Polite',
            nuanceTip:
              'トイレ (toire) is the standard, polite word used on all signs and in conversation across Japan.',
            partnerReactionJp: 'トイレは右に曲がってすぐですよ。',
            partnerReactionRomaji: 'Toire wa migi ni magatte sugu desu yo.',
            partnerReactionEn: 'The restroom is right after you turn right.',
          },
        ],
      },
      {
        turnNumber: 2,
        situationPrompt:
          'The attendant points toward the Shinkansen transfer gate and asks if you see the sign.',
        speakerRole: 'Station Attendant',
        speakerJapanese: 'あちらの青い看板が見えますか？',
        speakerRomaji: 'Achira no aoi kanban ga miemasu ka?',
        speakerEnglish: 'Can you see that blue sign over there?',
        choices: [
          {
            id: 'u3-t2-c1',
            japanese: 'はい！ありがとうございます。',
            romaji: 'Hai! Arigatou gozaimasu.',
            english: 'Yes! Thank you very much.',
            registerBadge: 'Polite',
            nuanceTip:
              'Combining はい (Yes) with ありがとうございます confirms you understood and closes the exchange politely.',
            partnerReactionJp: 'いいえ！お気をつけていってらっしゃい！',
            partnerReactionRomaji: 'Iie! O-ki o tsukete itterasshai!',
            partnerReactionEn: 'You are welcome! Have a safe trip!',
          },
          {
            id: 'u3-t2-c2',
            japanese: 'はい、ありがとう！',
            romaji: 'Hai, arigatou!',
            english: 'Yes, thanks!',
            registerBadge: 'Warm',
            nuanceTip:
              'Clear and cheerful! A quick nod lets the attendant know you are all set.',
            partnerReactionJp: 'どうぞお気をつけて！',
            partnerReactionRomaji: 'Douzo o-ki o tsukete!',
            partnerReactionEn: 'Please take care!',
          },
        ],
      },
    ],
  },
  {
    unitId: 'unit-4-ramen',
    badge: 'Scene 4 · Shinjuku Ramen',
    title: 'Ordering at a Ramen Counter',
    japaneseTitle: 'ラーメン屋で夕食',
    location: 'Shinjuku Yokocho Ramen Bar, 7:30 PM',
    summary:
      'Take a seat at a steaming counter, order your ramen, and praise the chef’s broth.',
    culturalNote:
      'Telling the chef "Oishii desu!" while eating—or "Gochisousama deshita" when leaving—is deeply appreciated in Japanese dining culture.',
    turns: [
      {
        turnNumber: 1,
        situationPrompt:
          'You sit at the counter. The chef places a glass of ice water in front of you.',
        speakerRole: 'Ramen Chef',
        speakerJapanese: 'いらっしゃい！何にしますか？',
        speakerRomaji: 'Irasshai! Nani ni shimasu ka?',
        speakerEnglish: 'Welcome! What will you have?',
        choices: [
          {
            id: 'u4-t1-c1',
            japanese: 'ラーメンをください！',
            romaji: 'Raamen o kudasai!',
            english: 'Ramen, please!',
            registerBadge: 'Polite',
            nuanceTip:
              'Direct and energetic! In lively ramen shops, speaking clearly helps the kitchen hear your order.',
            partnerReactionJp: 'あいよ！特製ラーメン一丁！',
            partnerReactionRomaji: 'Aiyo! Tokusei raamen icchou!',
            partnerReactionEn: 'Got it! One house special ramen coming up!',
          },
          {
            id: 'u4-t1-c2',
            japanese: 'ラーメンとみずをください。',
            romaji: 'Raamen to mizu o kudasai.',
            english: 'Ramen and water, please.',
            registerBadge: 'Natural',
            nuanceTip:
              'Using と (to) to pair your meal and drink sounds smooth and natural.',
            partnerReactionJp: 'はいよ！すぐ作るからね！',
            partnerReactionRomaji: 'Hai yo! Sugu tsukuru kara ne!',
            partnerReactionEn: 'Sure thing! Making it right now!',
          },
        ],
      },
      {
        turnNumber: 2,
        situationPrompt:
          'You take your first sip of the rich broth. The chef glances over with a smile.',
        speakerRole: 'Ramen Chef',
        speakerJapanese: 'お味はどうですか？',
        speakerRomaji: 'O-aji wa dou desu ka?',
        speakerEnglish: 'How is the flavor?',
        choices: [
          {
            id: 'u4-t2-c1',
            japanese: 'おいしいです！',
            romaji: 'Oishii desu!',
            english: 'It is delicious!',
            registerBadge: 'Polite',
            nuanceTip:
              'Adding です (desu) after an adjective like おいしい makes your compliment polite and complete.',
            partnerReactionJp: 'よかった！ゆっくり食べてね！',
            partnerReactionRomaji: 'Yokatta! Yukkuri tabete ne!',
            partnerReactionEn: 'Glad to hear it! Enjoy your meal!',
          },
          {
            id: 'u4-t2-c2',
            japanese: 'おいしい！ありがとう！',
            romaji: 'Oishii! Arigatou!',
            english: 'Delicious! Thanks!',
            registerBadge: 'Warm',
            nuanceTip:
              'Spontaneous and enthusiastic — chefs love hearing a heartfelt "Oishii!"',
            partnerReactionJp: '嬉しいねえ！ありがとう！',
            partnerReactionRomaji: 'Ureshii nee! Arigatou!',
            partnerReactionEn: 'That makes me happy! Thank you!',
          },
        ],
      },
    ],
  },
  {
    unitId: 'unit-5-friends',
    badge: 'Scene 5 · Harajuku Lounge',
    title: 'Meeting New Friends in Tokyo',
    japaneseTitle: 'はじめまして！',
    location: 'Harajuku Creative Café, 3:00 PM',
    summary:
      'Introduce yourself for the first time and close with the classic Japanese phrase for new acquaintances.',
    culturalNote:
      '"Hajimemashite" is only said the very first time you meet someone, and "Yoroshiku onegaishimasu" seals the introduction with warmth and respect.',
    turns: [
      {
        turnNumber: 1,
        situationPrompt:
          'You join a language-exchange table in Harajuku. Kenji smiles and introduces himself.',
        speakerRole: 'Kenji (Local Designer)',
        speakerJapanese: 'はじめまして！けんじです。お名前は？',
        speakerRomaji: 'Hajimemashite! Kenji desu. O-namae wa?',
        speakerEnglish: 'Nice to meet you! I am Kenji. What is your name?',
        choices: [
          {
            id: 'u5-t1-c1',
            japanese: 'はじめまして！わたしはアレックスです。',
            romaji: 'Hajimemashite! Watashi wa Arekkusu desu.',
            english: 'Nice to meet you! I am Alex.',
            registerBadge: 'Polite',
            nuanceTip:
              '「はじめまして！わたしは [Name] です」is the classic, foolproof self-introduction in Japanese.',
            partnerReactionJp: 'アレックスさんですね！よろしくお願いします！',
            partnerReactionRomaji: 'Arekkusu-san desu ne! Yoroshiku onegaishimasu!',
            partnerReactionEn: 'Alex-san! Pleased to meet you!',
          },
          {
            id: 'u5-t1-c2',
            japanese: 'こんにちは！はじめまして。',
            romaji: 'Konnichiwa! Hajimemashite.',
            english: 'Hello! Nice to meet you.',
            registerBadge: 'Natural',
            nuanceTip:
              'Warm and approachable! Pairing こんにちは with はじめまして works in any casual or social setting.',
            partnerReactionJp: 'こんにちは！東京は楽しいですか？',
            partnerReactionRomaji: 'Konnichiwa! Toukyou wa tanoshii desu ka?',
            partnerReactionEn: 'Hello! Are you enjoying Tokyo?',
          },
        ],
      },
      {
        turnNumber: 2,
        situationPrompt:
          'Kenji bows slightly and says he looks forward to chatting with you today.',
        speakerRole: 'Kenji (Local Designer)',
        speakerJapanese: '今日はよろしくお願いします！',
        speakerRomaji: 'Kyou wa yoroshiku onegaishimasu!',
        speakerEnglish: 'I look forward to chatting with you today!',
        choices: [
          {
            id: 'u5-t2-c1',
            japanese: 'よろしくおねがいします！',
            romaji: 'Yoroshiku onegaishimasu!',
            english: 'Pleased to meet you / Likewise!',
            registerBadge: 'Polite',
            nuanceTip:
              'よろしくおねがいします expresses goodwill at the start of any friendship, meeting, or collaboration.',
            partnerReactionJp: 'まずはおちゃでも飲みましょう！',
            partnerReactionRomaji: 'Mazu wa ocha demo nomimashou!',
            partnerReactionEn: 'Let us start with some green tea!',
          },
          {
            id: 'u5-t2-c2',
            japanese: 'はい、よろしく！',
            romaji: 'Hai, yoroshiku!',
            english: 'Yes, nice to meet you!',
            registerBadge: 'Warm',
            nuanceTip:
              'Shortening to よろしく (yoroshiku) is friendly and casual among peers your own age.',
            partnerReactionJp: 'いいね！よろしく！',
            partnerReactionRomaji: 'Ii ne! Yoroshiku!',
            partnerReactionEn: 'Awesome! Nice to meet you!',
          },
        ],
      },
    ],
  },
  {
    unitId: 'unit-6-hotel',
    badge: 'Scene 6 · Kyoto Ryokan',
    title: 'Ryokan Check-In & Evening Greeting',
    japaneseTitle: '京都の旅館チェックイン',
    location: 'Gion Traditional Inn, 5:45 PM',
    summary:
      'Arrive at a Kyoto inn in the evening, confirm your reservation, and thank the host.',
    culturalNote:
      'In the late afternoon and evening, switch from "Konnichiwa" to "Konbanwa" (Good evening) when entering hotels, ryokan, or restaurants.',
    turns: [
      {
        turnNumber: 1,
        situationPrompt:
          'Lanterns are glowing outside the wooden entrance as you step into the lobby.',
        speakerRole: 'Ryokan Host',
        speakerJapanese: 'こんばんは！お帰りなさいませ。チェックインですか？',
        speakerRomaji: 'Konbanwa! O-kaerinasaimase. Chekku-in desu ka?',
        speakerEnglish: 'Good evening! Welcome. Are you checking in?',
        choices: [
          {
            id: 'u6-t1-c1',
            japanese: 'こんばんは！よやくがあります。',
            romaji: 'Konbanwa! Yoyaku ga arimasu.',
            english: 'Good evening! I have a reservation.',
            registerBadge: 'Polite',
            nuanceTip:
              'よやくがあります (Yoyaku ga arimasu = "I have a reservation") works at hotels, restaurants, and trains.',
            partnerReactionJp: 'ありがとうございます。お名前をお伺いします。',
            partnerReactionRomaji: 'Arigatou gozaimasu. O-namae o o-ukagai shimasu.',
            partnerReactionEn: 'Thank you very much. May I have your name?',
          },
          {
            id: 'u6-t1-c2',
            japanese: 'はい、チェックインおねがいします。',
            romaji: 'Hai, chekku-in onegaishimasu.',
            english: 'Yes, check-in please.',
            registerBadge: 'Polite',
            nuanceTip:
              'Adding おねがいします (onegaishimasu) after a service noun like チェックイン is natural and courteous.',
            partnerReactionJp: 'かしこまりました！お部屋へご案内いたします。',
            partnerReactionRomaji: 'Kashikomarimashita! O-heya e go-annai itashimasu.',
            partnerReactionEn: 'Certainly! I will show you to your room.',
          },
        ],
      },
    ],
  },
];

export function ExploreView({
  profile,
  onUpdateProfile,
  onRecordLearningEvent,
  onStartScenario,
}: ExploreViewProps) {
  const [selectedStoryIndex, setSelectedStoryIndex] = useState<number>(0);
  const [turnIndex, setTurnIndex] = useState<number>(0);
  const [selectedChoiceId, setSelectedChoiceId] = useState<string | null>(null);
  const [completedStoryIds, setCompletedStoryIds] = useState<string[]>(
    () => profile.completedScenarioIds || []
  );
  const [showVoiceComingSoon, setShowVoiceComingSoon] =
    useState<boolean>(false);
  const [showMobileSceneInfo, setShowMobileSceneInfo] =
    useState<boolean>(false);
  const [isVoiceSpeaking, setIsVoiceSpeaking] = useState<boolean>(
    () => getNamiVoiceBroadcastState().isSpeaking
  );

  useEffect(() => {
    return subscribeNamiVoiceState((nextState) => {
      setIsVoiceSpeaking(nextState.isSpeaking);
    });
  }, []);

  const activeStory =
    INTERACTIVE_STORIES[selectedStoryIndex] || INTERACTIVE_STORIES[0];
  const activeUnit =
    JAPANESE_UNITS.find((u) => u.id === activeStory.unitId) ||
    JAPANESE_UNITS[0];
  const currentTurn =
    activeStory.turns[turnIndex] || activeStory.turns[0];
  const chosenChoice =
    currentTurn.choices.find((c) => c.id === selectedChoiceId) || null;
  const isSceneFinished = turnIndex >= activeStory.turns.length;

  const handleListen = (text: string, slow = false) => {
    speakTargetText({
      text,
      languageCode: 'ja',
      rate: slow ? 0.75 : 1.0,
      forceReplay: true,
    });
  };

  const handleSelectStory = (idx: number) => {
    setSelectedStoryIndex(idx);
    setTurnIndex(0);
    setSelectedChoiceId(null);
    setShowVoiceComingSoon(false);
    setShowMobileSceneInfo(false);
    const story = INTERACTIVE_STORIES[idx];
    if (story?.turns[0]) {
      handleListen(story.turns[0].speakerJapanese, false);
    }
  };

  const handlePickChoice = (choice: ScenarioChoice) => {
    setSelectedChoiceId(choice.id);
    handleListen(choice.japanese, false);
    const matchedIds = extractKnowledgeIdsFromSentence(choice.japanese);
    onRecordLearningEvent?.({
      section: 'conversation',
      knowledgeIds:
        matchedIds.length > 0 ? matchedIds : [`conv-${activeStory.unitId}`],
      primarySkill: 'conversation',
      secondarySkills: ['contextual_understanding', 'listening'],
      exerciseType: 'conversation_application',
      difficulty: 'medium',
      learnerResponse: choice.japanese,
      expectedResponse: choice.japanese,
      outcome: 'correct',
      hintUsed: false,
      isIndependent: true,
      contextId: `scenario-${activeStory.unitId}-t${turnIndex}`,
    });
  };

  const handleNextTurn = () => {
    const nextIdx = turnIndex + 1;
    setSelectedChoiceId(null);
    const nextTurnsTotal = (profile.conversationTurnsCompleted || 0) + 1;

    if (nextIdx < activeStory.turns.length) {
      setTurnIndex(nextIdx);
      handleListen(activeStory.turns[nextIdx].speakerJapanese, false);
      onUpdateProfile?.({
        ...profile,
        totalXp: (profile.totalXp || 0) + 5,
        dailyXp: (profile.dailyXp || 0) + 5,
        conversationTurnsCompleted: nextTurnsTotal,
      });
    } else {
      setTurnIndex(nextIdx);
      const alreadyDone = completedStoryIds.includes(activeStory.unitId);
      const nextCompletedIds = alreadyDone
        ? completedStoryIds
        : [...completedStoryIds, activeStory.unitId];
      if (!alreadyDone) {
        setCompletedStoryIds(nextCompletedIds);
      }
      const scenarioXp = alreadyDone ? 10 : 25;
      onUpdateProfile?.({
        ...profile,
        totalXp: (profile.totalXp || 0) + scenarioXp,
        dailyXp: (profile.dailyXp || 0) + scenarioXp,
        completedScenarioIds: Array.from(
          new Set([...(profile.completedScenarioIds || []), activeStory.unitId])
        ),
        conversationTurnsCompleted: nextTurnsTotal,
      });
    }
  };

  return (
    <div className="max-w-[1060px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-8 space-y-6">
      {/* Open Clean Page Header */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600">
            <Compass className="w-3.5 h-3.5" />
            <span>Interactive real-life roleplay</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Tokyo Scenarios
          </h1>
          <p className="text-sm text-slate-500 max-w-xl">
            Step into real cafes, trains, and shops in Japan. Listen to locals and choose how to respond naturally.
          </p>
        </div>

        <button
          type="button"
          data-testid="scenarios-voice-chat-btn"
          onClick={() => setShowVoiceComingSoon((v) => !v)}
          className="tactile-press self-start sm:self-auto min-h-[42px] px-4 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-200/90 shadow-xs font-bold text-xs inline-flex items-center gap-2 cursor-pointer shrink-0 whitespace-nowrap"
        >
          <Mic className="w-4 h-4 text-indigo-600" />
          <span>Voice Chat</span>
          <span className="text-slate-300" aria-hidden="true">·</span>
          <span className="text-amber-700 font-semibold">Soon</span>
        </button>
      </header>

      {/* Voice Chat Coming Soon Notice when clicked */}
      {showVoiceComingSoon && (
        <div
          data-testid="voice-chat-coming-soon"
          className="animate-tray-up surface-card rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="space-y-0.5">
              <div className="text-xs font-semibold text-indigo-600">
                Coming soon
              </div>
              <h2 className="font-display text-base font-extrabold text-slate-900">
                Open Voice Chat is on the way
              </h2>
              <p className="text-xs sm:text-sm text-slate-600">
                Free-form voice conversations are coming soon! Practice real-world Japanese conversations using the interactive roleplays below.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowVoiceComingSoon(false)}
            className="tactile-press min-h-[38px] px-4 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-xs font-bold text-white cursor-pointer shrink-0"
          >
            Got it
          </button>
        </div>
      )}

      {/* Scene Selector: Breezy Horizontal Scroll on Mobile, Clean 3x2 Grid on Desktop (zero clipped titles) */}
      <nav
        aria-label="Select a Japanese real-life scenario"
        className="flex lg:grid lg:grid-cols-3 gap-2.5 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 sm:mx-0 sm:px-0"
      >
        {INTERACTIVE_STORIES.map((story, idx) => {
          const isSelected = idx === selectedStoryIndex;
          const isDone = completedStoryIds.includes(story.unitId);
          return (
            <button
              key={story.unitId}
              type="button"
              onClick={() => handleSelectStory(idx)}
              className={`tactile-press shrink-0 min-w-[210px] lg:min-w-0 px-4 py-3 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-1 ${
                isSelected
                  ? 'bg-gradient-to-br from-indigo-600 to-indigo-700 border-indigo-700 text-white shadow-sm'
                  : 'bg-white hover:bg-slate-50/90 border-slate-200/80 text-slate-900'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`text-[11px] font-mono-tabular font-bold ${
                    isSelected ? 'text-indigo-200' : 'text-indigo-600'
                  }`}
                >
                  Scene {idx + 1}
                </span>
                {isDone && (
                  <CheckCircle2
                    className={`w-4 h-4 shrink-0 ${
                      isSelected ? 'text-emerald-300' : 'text-emerald-600'
                    }`}
                  />
                )}
              </div>
              <div className="font-jp font-bold text-sm leading-snug">
                {story.japaneseTitle}
              </div>
              <div
                className={`text-xs truncate ${
                  isSelected ? 'text-indigo-100' : 'text-slate-500'
                }`}
              >
                {story.title}
              </div>
            </button>
          );
        })}
      </nav>

      {/* Main Interactive Situational Story Stage */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:items-start">
        {/* Left 5 Columns (Desktop Context & Etiquette — Mobile accesses via Tips & Words Bottom Sheet) */}
        <aside className="hidden lg:block lg:col-span-5 surface-card rounded-3xl overflow-hidden">
          <div className="h-52 relative bg-slate-900">
            <img
              src={activeUnit.imageUrl}
              alt={activeStory.title}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/92 via-slate-950/45 to-slate-950/10" />

            <div className="absolute bottom-4 left-5 right-5 text-white space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-white/85">
                <span className="inline-flex items-center gap-1 text-emerald-300 font-semibold truncate">
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{activeStory.location}</span>
                </span>
                <span className="font-mono-tabular font-semibold text-white/80 shrink-0">
                  {Math.min(turnIndex + 1, activeStory.turns.length)}/{activeStory.turns.length}
                </span>
              </div>
              <h2 className="font-display text-2xl font-extrabold leading-tight">
                {activeStory.title}
              </h2>
            </div>
          </div>

          <div className="p-5 space-y-5">
            <p className="text-sm text-slate-600 leading-relaxed">
              {activeStory.summary}
            </p>

            <div className="p-4 rounded-2xl bg-amber-50/75 border border-amber-200/60 space-y-1">
              <div className="text-xs font-bold text-amber-900">
                Japan Etiquette Tip
              </div>
              <p className="text-xs sm:text-[13px] text-amber-950/90 leading-relaxed">
                {activeStory.culturalNote}
              </p>
            </div>

            <div className="space-y-2.5 pt-1 border-t border-slate-100">
              <div className="text-xs font-bold text-slate-500">
                Tap to hear scene words
              </div>
              <div className="grid grid-cols-2 gap-2">
                {activeUnit.wordsTaught.map((word) => (
                  <button
                    key={word.id}
                    type="button"
                    onClick={() => handleListen(word.japanese, false)}
                    className="tactile-press p-2.5 rounded-xl bg-slate-50/90 hover:bg-indigo-50/70 border border-slate-200/75 text-left flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="font-jp text-xs font-bold text-slate-900 truncate">
                        {word.japanese}
                      </div>
                      <div className="text-[11px] font-mono-tabular font-semibold text-indigo-700 truncate">
                        {word.romaji}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {word.english}
                      </div>
                    </div>
                    <Volume2 className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        </aside>

        {/* Right 7 Columns (Open Speak-Style Chat Stage) */}
        <section
          data-testid="scenario-interactive-player"
          className="lg:col-span-7 surface-card rounded-3xl p-5 sm:p-7 space-y-5"
        >
          {/* Mobile Compact Scene Banner (Location + Etiquette Drawer Trigger) */}
          <div className="lg:hidden flex items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div className="min-w-0">
              <div className="flex items-center gap-1 text-xs font-semibold text-indigo-600">
                <MapPin className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{activeStory.location}</span>
              </div>
              <h2 className="font-display text-lg font-extrabold text-slate-900 truncate">
                {activeStory.title}
              </h2>
            </div>

            <button
              type="button"
              data-testid="mobile-scene-etiquette-btn"
              onClick={() => setShowMobileSceneInfo(true)}
              className="tactile-press min-h-[38px] px-3.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200/80 text-amber-950 text-xs font-bold shrink-0 cursor-pointer"
            >
              Tips &amp; Words
            </button>
          </div>

          {!isSceneFinished ? (
            <div
              key={`${activeStory.unitId}-turn-${turnIndex}`}
              className="animate-step-enter space-y-5"
            >
              {/* Unboxed Situation Context Line */}
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100 text-xs sm:text-sm font-medium text-slate-600">
                <span className="leading-relaxed">{currentTurn.situationPrompt}</span>
                <span className="font-mono-tabular text-xs font-bold text-indigo-600 shrink-0">
                  Turn {currentTurn.turnNumber}/{activeStory.turns.length}
                </span>
              </div>

              {/* Native Speaker Chat Bubble (Crafted Aizome Indigo Focal Bubble) */}
              <div className="p-5 sm:p-6 rounded-3xl rounded-tl-lg bg-gradient-to-br from-indigo-600 via-indigo-600 to-indigo-700 text-white space-y-3 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-100">
                    <MessageCircle className="w-4 h-4 shrink-0" />
                    <span>{currentTurn.speakerRole}</span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        handleListen(currentTurn.speakerJapanese, false)
                      }
                      className="tactile-press min-h-[36px] px-3.5 py-1.5 rounded-xl bg-white hover:bg-indigo-50 text-indigo-700 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      {isVoiceSpeaking ? (
                        <AudioWaveBars active barClassName="bg-indigo-600" />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5" />
                      )}
                      <span>{isVoiceSpeaking ? 'Playing' : 'Listen'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleListen(currentTurn.speakerJapanese, true)
                      }
                      aria-label="Listen slow"
                      className="tactile-press min-h-[36px] px-2.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white font-semibold text-xs inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Turtle className="w-3.5 h-3.5 text-amber-300" />
                      <span className="hidden sm:inline">Slow</span>
                    </button>
                  </div>
                </div>

                <div className="font-jp text-2xl sm:text-[26px] font-bold text-white leading-snug tracking-tight">
                  “{currentTurn.speakerJapanese}”
                </div>

                <div className="space-y-0.5 pt-0.5">
                  <div className="text-sm font-mono-tabular font-semibold text-indigo-100">
                    {currentTurn.speakerRomaji}
                  </div>
                  <div className="text-sm text-indigo-200/95">
                    “{currentTurn.speakerEnglish}”
                  </div>
                </div>
              </div>

              {/* Learner Response Choices — Open 3D Tactile Option Cards */}
              <div className="space-y-2.5">
                <div className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
                  {chosenChoice
                    ? 'Your reply'
                    : 'Choose how to reply in Japanese'}
                </div>

                <div className="space-y-2.5">
                  {currentTurn.choices.map((choice, idx) => {
                    const isPicked = selectedChoiceId === choice.id;
                    const staggerClass =
                      idx === 0
                        ? 'animate-stagger-1'
                        : idx === 1
                        ? 'animate-stagger-2'
                        : 'animate-stagger-3';
                    return (
                      <button
                        key={choice.id}
                        type="button"
                        onClick={() => handlePickChoice(choice)}
                        className={`btn-3d w-full p-4 rounded-2xl border-2 border-b-4 text-left transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                          isPicked
                            ? 'animate-success-pop bg-emerald-50 border-emerald-500 border-b-emerald-600'
                            : `${staggerClass} bg-white hover:bg-indigo-50/50 border-slate-200 border-b-slate-300`
                        }`}
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-display text-base sm:text-lg font-extrabold text-slate-900">
                              {choice.japanese}
                            </span>
                            <span className="text-xs font-bold text-indigo-600">
                              · {choice.registerBadge}
                            </span>
                          </div>
                          <div className="text-xs sm:text-sm font-mono-tabular font-semibold text-indigo-700">
                            {choice.romaji}
                          </div>
                          <div className="text-xs sm:text-sm text-slate-600">
                            “{choice.english}”
                          </div>
                        </div>

                        <div className="w-10 h-10 rounded-xl bg-indigo-50 flex items-center justify-center shrink-0">
                          <Volume2 className="w-4 h-4 text-indigo-600" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Instant Partner Reaction & Nuance Insight when a response is picked */}
              {chosenChoice && (
                <div className="animate-tray-up p-4 sm:p-5 rounded-3xl bg-emerald-50 border-2 border-emerald-300 space-y-3.5">
                  <div className="space-y-1">
                    <div className="text-sm font-extrabold text-emerald-900 flex items-center gap-1.5">
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                      <span>Great choice — why this works</span>
                    </div>
                    <p className="text-xs sm:text-sm text-emerald-950 leading-relaxed">
                      {chosenChoice.nuanceTip}
                    </p>
                  </div>

                  {/* Partner's live reaction */}
                  <button
                    type="button"
                    onClick={() =>
                      handleListen(chosenChoice.partnerReactionJp, false)
                    }
                    className="btn-3d w-full text-left p-3.5 rounded-2xl bg-white border-2 border-emerald-200 border-b-3 flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-xs font-bold text-slate-500">
                        {currentTurn.speakerRole} replies:
                      </div>
                      <div className="font-display text-base font-extrabold text-slate-900">
                        “{chosenChoice.partnerReactionJp}”
                      </div>
                      <div className="text-xs text-indigo-700 font-semibold">
                        {chosenChoice.partnerReactionRomaji} — “
                        {chosenChoice.partnerReactionEn}”
                      </div>
                    </div>
                    <Volume2 className="w-5 h-5 text-emerald-600 shrink-0" />
                  </button>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleNextTurn}
                      className="btn-3d min-h-[48px] w-full sm:w-auto px-6 py-2.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 border-b-4 border-emerald-700 text-slate-950 font-extrabold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <span>
                        {turnIndex + 1 < activeStory.turns.length
                          ? 'Next Moment'
                          : 'Complete Scenario'}
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* Scene Completed Card */
            <div className="relative overflow-hidden py-8 text-center space-y-5 animate-pop-spring">
              <div className="relative inline-flex items-center justify-center mx-auto">
                <CelebrationBurst active />
                <NamiMascot mood="celebrate" size="lg" />
              </div>

              <div className="space-y-1.5 max-w-md mx-auto">
                <div className="text-xs font-mono-tabular font-extrabold uppercase tracking-wider text-emerald-700">
                  Scenario Complete
                </div>
                <h3 className="font-display text-2xl font-extrabold text-slate-900">
                  You handled “{activeStory.title}” naturally!
                </h3>
                <p className="text-sm text-slate-600">
                  You practiced real-world greetings and polite requests in{' '}
                  {activeStory.location}.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-center gap-3 pt-2">
                {selectedStoryIndex + 1 < INTERACTIVE_STORIES.length && (
                  <button
                    type="button"
                    onClick={() => handleSelectStory(selectedStoryIndex + 1)}
                    className="btn-3d btn-shimmer min-h-[48px] px-6 py-2.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 border-b-4 border-emerald-700 text-slate-950 font-extrabold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span>Next Scenario</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() =>
                    onStartScenario('guided', activeUnit.scenario, activeUnit)
                  }
                  className="btn-3d min-h-[48px] px-6 py-2.5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 border-b-4 border-indigo-800 text-white font-extrabold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>Practice Unit Words</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setTurnIndex(0);
                    setSelectedChoiceId(null);
                  }}
                  className="btn-3d min-h-[46px] px-4 py-2 rounded-2xl bg-white hover:bg-slate-50 border-2 border-slate-200 border-b-3 text-slate-700 font-extrabold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Replay Scene</span>
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Mobile Native Bottom Sheet for Cultural Etiquette & Scene Vocabulary */}
      {showMobileSceneInfo &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Scene Etiquette and Words"
            className="lg:hidden animate-backdrop-in fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-end"
            onClick={() => setShowMobileSceneInfo(false)}
          >
          <div
            className="animate-sheet-up w-full bg-white rounded-t-3xl border-t-2 border-slate-200 p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] space-y-3.5 max-h-[82dvh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1.5 rounded-full bg-slate-300 mx-auto" />
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-bold text-indigo-700">
                  {activeStory.badge}
                </div>
                <h3 className="font-display text-lg font-extrabold text-slate-900">
                  {activeStory.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowMobileSceneInfo(false)}
                className="min-h-[36px] px-3 py-1 rounded-xl bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Done
              </button>
            </div>

            <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 space-y-1">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-900">
                Real-World Japan Etiquette
              </div>
              <p className="text-xs text-amber-950 leading-relaxed">
                {activeStory.culturalNote}
              </p>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-extrabold text-slate-700">
                Tap to Hear Scene Words
              </div>
              <div className="grid grid-cols-2 gap-2">
                {activeUnit.wordsTaught.map((word) => (
                  <button
                    key={`sheet-${word.id}`}
                    type="button"
                    onClick={() => handleListen(word.japanese, false)}
                    className="tactile-press p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-left flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-slate-900 truncate">
                        {word.japanese}
                      </div>
                      <div className="text-[11px] font-mono-tabular font-bold text-indigo-700 truncate">
                        {word.romaji}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {word.english}
                      </div>
                    </div>
                    <Volume2 className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          </div>
          </div>,
          document.body
        )}
    </div>
  );
}

