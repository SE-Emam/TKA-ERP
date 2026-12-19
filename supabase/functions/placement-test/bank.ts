// The placement item bank.
//
// Every item here is original, written for this test against the CEFR can-do
// descriptors and against the four Tech English levels the site already
// publishes (A1 Tech English Starter, A2 Tech Explorer, B1 Future Tech
// Communicator, B2 Tech Professional). No item is copied, translated or
// paraphrased from a commercial test.
//
// Two pools share one scale. The junior pool (ages 7-11) uses shorter sentences
// and a lighter reading load; the teen pool (12-18) goes up to B2. The level a
// student reaches always comes from the answers, never from the pool, so a
// 10-year-old can place above an 18-year-old. A junior who clears the top of the
// junior pool is escalated into the teen pool for the second stage rather than
// being capped.
//
// Answer keys live only in this module, which is imported by the edge function
// and by the unit tests. The browser never receives `correct`; the function
// strips it before serving an item.
//
// This module is deliberately free of Deno and network APIs so the tests can
// import it directly.

export type Band = 'A1' | 'A2' | 'B1' | 'B2';
export type Pool = 'junior' | 'teen';
export type Section = 'grammar' | 'vocabulary' | 'reading';

/** Band order, lowest first. Used for weighting and for the ladder graph. */
export const BANDS: readonly Band[] = ['A1', 'A2', 'B1', 'B2'] as const;

export interface PlacementItem {
  id: string;
  band: Band;
  pool: Pool;
  section: Section;
  /** Present on reading items: the text the question belongs to. */
  textId?: string;
  prompt: string;
  options: readonly [string, string, string, string];
  correct: 0 | 1 | 2 | 3;
}

export interface ReadingText {
  id: string;
  band: Band;
  pool: Pool;
  title: string;
  body: string;
}

/** What the browser is allowed to see for one item. */
export interface ServedItem {
  id: string;
  section: Section;
  prompt: string;
  options: readonly string[];
  /** Reading items carry the text they refer to. */
  text?: { id: string; title: string; body: string };
}

export const READING_TEXTS: ReadingText[] = [
  {
    id: 'r-ja1',
    band: 'A1',
    pool: 'junior',
    title: 'My New Computer',
    body:
      'My name is Omar. I am nine years old. I have a new computer in my room. It is small and blue. I use it for my homework and for games. My sister has a tablet. We do not use the computer in the morning because we go to school.',
  },
  {
    id: 'r-ja2',
    band: 'A2',
    pool: 'junior',
    title: 'A Day Without Internet',
    body:
      'On Saturday the internet stopped working at our house. My brother wanted to watch a video, but he could not. I opened my school book and finished my drawing. In the evening my father called the company, and a man came to fix the line. The next morning everything worked again, and we were very happy.',
  },
  {
    id: 'r-jb1',
    band: 'B1',
    pool: 'junior',
    title: 'The Robot Club',
    body:
      'Every Thursday afternoon, twelve students meet in the science room to build small robots. Their teacher, Miss Hana, gives them a problem and they must find a solution together. Last month the team built a robot that follows a black line on the floor. It was not easy: the robot fell over many times. Miss Hana did not tell them the answer. She asked questions until the students understood what was wrong, and in the end their robot finished the course in under a minute.',
  },
  {
    id: 'r-ta1',
    band: 'A1',
    pool: 'teen',
    title: 'First Day at the Lab',
    body:
      'My name is Sara and I am twelve. Today is my first day in the computer lab. There are ten computers in the room and one big screen on the wall. Our teacher is Mr Adel. He shows us how to open a program and how to save a file. I sit next to my friend Nour. We are very happy because we love computers.',
  },
  {
    id: 'r-ta2',
    band: 'A2',
    pool: 'teen',
    title: 'The School Website',
    body:
      'Last term our class built a website for the school library. We worked in groups: one group wrote the text, another group took photos, and a third group learned how to upload the pages. The site was slow at first because the photos were too big. Our teacher showed us how to make them smaller, and now the site opens quickly on a phone. Students use it every day to check which books are free.',
  },
  {
    id: 'r-tb1',
    band: 'B1',
    pool: 'teen',
    title: 'Learning to Code at Home',
    body:
      'When Youssef was thirteen, he decided to learn programming without a teacher. At first he copied small examples from the internet, but he did not really understand them, so he stopped copying and started writing his own tiny programs instead. Progress was slow. Some weeks nothing worked at all. After eight months, however, he had made a simple game that his friends actually wanted to play, and he realised that the difficult weeks had taught him more than the easy ones.',
  },
  {
    id: 'r-tb2',
    band: 'B2',
    pool: 'teen',
    title: 'Who Is Responsible for the Algorithm?',
    body:
      'A recommendation system does not decide anything by itself: it repeats patterns that its designers chose to reward. When such a system keeps showing a teenager the same kind of video, it is tempting to blame the software, yet the software is only doing what it was optimised to do. The harder question is who accepted that objective in the first place. Engineers can measure the effect, but they rarely choose the target alone; product managers, advertisers and the wider company set the goal, and the public is seldom consulted. A serious discussion of responsibility therefore has to begin before the code is written, not after the damage is visible.',
  },
];

export const ITEMS: PlacementItem[] = [
  // ---------------------------------------------------------------- junior A1
  {
    id: 'ja1-g1',
    band: 'A1',
    pool: 'junior',
    section: 'grammar',
    prompt: 'My brother ___ ten years old.',
    options: ['am', 'is', 'are', 'be'],
    correct: 1,
  },
  {
    id: 'ja1-g2',
    band: 'A1',
    pool: 'junior',
    section: 'grammar',
    prompt: 'I have two ___ at home.',
    options: ['computer', 'computers', 'a computer', 'computeres'],
    correct: 1,
  },
  {
    id: 'ja1-g3',
    band: 'A1',
    pool: 'junior',
    section: 'grammar',
    prompt: 'The mouse is ___ the desk.',
    options: ['on', 'at', 'of', 'to'],
    correct: 0,
  },
  {
    id: 'ja1-g4',
    band: 'A1',
    pool: 'junior',
    section: 'grammar',
    prompt: '___ you like computer games?',
    options: ['Does', 'Do', 'Is', 'Are'],
    correct: 1,
  },
  {
    id: 'ja1-v1',
    band: 'A1',
    pool: 'junior',
    section: 'vocabulary',
    prompt: 'You use this to type words.',
    options: ['screen', 'keyboard', 'printer', 'speaker'],
    correct: 1,
  },
  {
    id: 'ja1-v2',
    band: 'A1',
    pool: 'junior',
    section: 'vocabulary',
    prompt: 'You look at this. It is like a small television.',
    options: ['screen', 'mouse', 'cable', 'battery'],
    correct: 0,
  },
  {
    id: 'ja1-v3',
    band: 'A1',
    pool: 'junior',
    section: 'vocabulary',
    prompt: 'You move this with your hand to click on things.',
    options: ['keyboard', 'mouse', 'screen', 'printer'],
    correct: 1,
  },
  {
    id: 'ja1-r1',
    band: 'A1',
    pool: 'junior',
    section: 'reading',
    textId: 'r-ja1',
    prompt: 'How old is Omar?',
    options: ['Seven', 'Eight', 'Nine', 'Ten'],
    correct: 2,
  },
  {
    id: 'ja1-r2',
    band: 'A1',
    pool: 'junior',
    section: 'reading',
    textId: 'r-ja1',
    prompt: 'What colour is the computer?',
    options: ['Blue', 'Green', 'Red', 'Black'],
    correct: 0,
  },
  {
    id: 'ja1-r3',
    band: 'A1',
    pool: 'junior',
    section: 'reading',
    textId: 'r-ja1',
    prompt: "What does Omar's sister have?",
    options: ['A computer', 'A tablet', 'A phone', 'A game'],
    correct: 1,
  },

  // ---------------------------------------------------------------- junior A2
  {
    id: 'ja2-g1',
    band: 'A2',
    pool: 'junior',
    section: 'grammar',
    prompt: 'Yesterday I ___ my homework on the computer.',
    options: ['finish', 'finished', 'finishing', 'have finish'],
    correct: 1,
  },
  {
    id: 'ja2-g2',
    band: 'A2',
    pool: 'junior',
    section: 'grammar',
    prompt: 'This game is ___ than the old one.',
    options: ['fun', 'more fun', 'most fun', 'funner'],
    correct: 1,
  },
  {
    id: 'ja2-g3',
    band: 'A2',
    pool: 'junior',
    section: 'grammar',
    prompt: 'Look! She ___ television now.',
    options: ['watches', 'watch', 'is watching', 'watched'],
    correct: 2,
  },
  {
    id: 'ja2-g4',
    band: 'A2',
    pool: 'junior',
    section: 'grammar',
    prompt: 'You ___ save your file before you close the program.',
    options: ['must', 'are', 'do', 'were'],
    correct: 0,
  },
  {
    id: 'ja2-v1',
    band: 'A2',
    pool: 'junior',
    section: 'vocabulary',
    prompt: 'A small program that you use on a phone.',
    options: ['app', 'cable', 'folder', 'keyboard'],
    correct: 0,
  },
  {
    id: 'ja2-v2',
    band: 'A2',
    pool: 'junior',
    section: 'vocabulary',
    prompt: 'To move a file from the internet to your computer.',
    options: ['delete', 'download', 'print', 'click'],
    correct: 1,
  },
  {
    id: 'ja2-v3',
    band: 'A2',
    pool: 'junior',
    section: 'vocabulary',
    prompt: 'A secret word that keeps your account safe.',
    options: ['username', 'password', 'picture', 'number'],
    correct: 1,
  },
  {
    id: 'ja2-r1',
    band: 'A2',
    pool: 'junior',
    section: 'reading',
    textId: 'r-ja2',
    prompt: 'What stopped working on Saturday?',
    options: ['The television', 'The internet', 'The telephone', 'The computer'],
    correct: 1,
  },
  {
    id: 'ja2-r2',
    band: 'A2',
    pool: 'junior',
    section: 'reading',
    textId: 'r-ja2',
    prompt: 'What did the writer do while the internet was down?',
    options: ['Watched a video', 'Called a friend', 'Finished a drawing', 'Played a game'],
    correct: 2,
  },
  {
    id: 'ja2-r3',
    band: 'A2',
    pool: 'junior',
    section: 'reading',
    textId: 'r-ja2',
    prompt: 'When did everything work again?',
    options: ['On Saturday evening', 'On Sunday morning', 'On Monday', 'The same afternoon'],
    correct: 1,
  },

  // ---------------------------------------------------------------- junior B1
  {
    id: 'jb1-g1',
    band: 'B1',
    pool: 'junior',
    section: 'grammar',
    prompt: 'I ___ this app for two years.',
    options: ['use', 'used', 'have used', 'am using'],
    correct: 2,
  },
  {
    id: 'jb1-g2',
    band: 'B1',
    pool: 'junior',
    section: 'grammar',
    prompt: 'If you press this button, the program ___.',
    options: ['starts', 'will start', 'started', 'would start'],
    correct: 1,
  },
  {
    id: 'jb1-g3',
    band: 'B1',
    pool: 'junior',
    section: 'grammar',
    prompt: 'The boy ___ won the prize is my friend.',
    options: ['which', 'who', 'whose', 'where'],
    correct: 1,
  },
  {
    id: 'jb1-g4',
    band: 'B1',
    pool: 'junior',
    section: 'grammar',
    prompt: 'The photos ___ every night by the program.',
    options: ['save', 'saves', 'are saved', 'saving'],
    correct: 2,
  },
  {
    id: 'jb1-v1',
    band: 'B1',
    pool: 'junior',
    section: 'vocabulary',
    prompt: 'A copy of your files that you keep in case something goes wrong.',
    options: ['backup', 'update', 'browser', 'folder'],
    correct: 0,
  },
  {
    id: 'jb1-v2',
    band: 'B1',
    pool: 'junior',
    section: 'vocabulary',
    prompt: 'To join a device to the internet.',
    options: ['connect', 'collect', 'compare', 'correct'],
    correct: 0,
  },
  {
    id: 'jb1-v3',
    band: 'B1',
    pool: 'junior',
    section: 'vocabulary',
    prompt: 'A new version of a program that fixes problems.',
    options: ['update', 'backup', 'account', 'password'],
    correct: 0,
  },
  {
    id: 'jb1-r1',
    band: 'B1',
    pool: 'junior',
    section: 'reading',
    textId: 'r-jb1',
    prompt: 'How often does the robot club meet?',
    options: ['Every day', 'Once a week', 'Once a month', 'Twice a month'],
    correct: 1,
  },
  {
    id: 'jb1-r2',
    band: 'B1',
    pool: 'junior',
    section: 'reading',
    textId: 'r-jb1',
    prompt: 'What did Miss Hana do when the robot fell over?',
    options: [
      'She built the robot herself',
      'She asked the students questions',
      'She ended the lesson',
      'She gave them the answer',
    ],
    correct: 1,
  },
  {
    id: 'jb1-r3',
    band: 'B1',
    pool: 'junior',
    section: 'reading',
    textId: 'r-jb1',
    prompt: 'How well did the robot do in the end?',
    options: [
      'It finished the course in under a minute',
      'It fell over again',
      'It could not move',
      'It finished the course in five minutes',
    ],
    correct: 0,
  },

  // ------------------------------------------------------------------ teen A1
  {
    id: 'ta1-g1',
    band: 'A1',
    pool: 'teen',
    section: 'grammar',
    prompt: 'My name ___ Sara and I am twelve.',
    options: ['am', 'is', 'are', 'be'],
    correct: 1,
  },
  {
    id: 'ta1-g2',
    band: 'A1',
    pool: 'teen',
    section: 'grammar',
    prompt: 'We ___ English every Monday.',
    options: ['study', 'studies', 'studying', 'studied'],
    correct: 0,
  },
  {
    id: 'ta1-g3',
    band: 'A1',
    pool: 'teen',
    section: 'grammar',
    prompt: 'There ___ two computers in the room.',
    options: ['is', 'are', 'be', 'has'],
    correct: 1,
  },
  {
    id: 'ta1-g4',
    band: 'A1',
    pool: 'teen',
    section: 'grammar',
    prompt: '___ she like robots?',
    options: ['Do', 'Does', 'Is', 'Are'],
    correct: 1,
  },
  {
    id: 'ta1-v1',
    band: 'A1',
    pool: 'teen',
    section: 'vocabulary',
    prompt: 'The part of a computer that shows pictures and words.',
    options: ['screen', 'mouse', 'printer', 'cable'],
    correct: 0,
  },
  {
    id: 'ta1-v2',
    band: 'A1',
    pool: 'teen',
    section: 'vocabulary',
    prompt: 'You press these to write letters on a computer.',
    options: ['keys', 'screens', 'cables', 'files'],
    correct: 0,
  },
  {
    id: 'ta1-v3',
    band: 'A1',
    pool: 'teen',
    section: 'vocabulary',
    prompt: 'A machine that can do jobs by itself.',
    options: ['robot', 'radio', 'record', 'router'],
    correct: 0,
  },
  {
    id: 'ta1-r1',
    band: 'A1',
    pool: 'teen',
    section: 'reading',
    textId: 'r-ta1',
    prompt: 'How many computers are in the lab?',
    options: ['Two', 'Five', 'Ten', 'Twelve'],
    correct: 2,
  },
  {
    id: 'ta1-r2',
    band: 'A1',
    pool: 'teen',
    section: 'reading',
    textId: 'r-ta1',
    prompt: 'Who is Mr Adel?',
    options: ['A student', 'The teacher', 'Sara\u2019s father', 'Nour\u2019s brother'],
    correct: 1,
  },
  {
    id: 'ta1-r3',
    band: 'A1',
    pool: 'teen',
    section: 'reading',
    textId: 'r-ta1',
    prompt: 'Where does Sara sit?',
    options: ['Next to Nour', 'Next to the door', 'At the front alone', 'Next to Mr Adel'],
    correct: 0,
  },

  // ------------------------------------------------------------------ teen A2
  {
    id: 'ta2-g1',
    band: 'A2',
    pool: 'teen',
    section: 'grammar',
    prompt: 'Last term we ___ a website for our class.',
    options: ['build', 'built', 'building', 'have build'],
    correct: 1,
  },
  {
    id: 'ta2-g2',
    band: 'A2',
    pool: 'teen',
    section: 'grammar',
    prompt: 'This laptop is ___ than the old one.',
    options: ['fast', 'faster', 'fastest', 'more fast'],
    correct: 1,
  },
  {
    id: 'ta2-g3',
    band: 'A2',
    pool: 'teen',
    section: 'grammar',
    prompt: 'I ___ for a new password right now.',
    options: ['look', 'looked', 'am looking', 'looks'],
    correct: 2,
  },
  {
    id: 'ta2-g4',
    band: 'A2',
    pool: 'teen',
    section: 'grammar',
    prompt: 'You ___ share your password with anyone.',
    options: ['must not', 'do not have', 'are not', 'not'],
    correct: 0,
  },
  {
    id: 'ta2-v1',
    band: 'A2',
    pool: 'teen',
    section: 'vocabulary',
    prompt: 'A word or a picture that you click to open another page.',
    options: ['link', 'file', 'folder', 'key'],
    correct: 0,
  },
  {
    id: 'ta2-v2',
    band: 'A2',
    pool: 'teen',
    section: 'vocabulary',
    prompt: 'To put a file from your computer onto the internet.',
    options: ['download', 'upload', 'delete', 'copy'],
    correct: 1,
  },
  {
    id: 'ta2-v3',
    band: 'A2',
    pool: 'teen',
    section: 'vocabulary',
    prompt: 'A person whose job is to write programs.',
    options: ['programmer', 'printer', 'professor', 'provider'],
    correct: 0,
  },
  {
    id: 'ta2-r1',
    band: 'A2',
    pool: 'teen',
    section: 'reading',
    textId: 'r-ta2',
    prompt: 'What did the class build?',
    options: ['A phone app', 'A website for the library', 'A game', 'A robot'],
    correct: 1,
  },
  {
    id: 'ta2-r2',
    band: 'A2',
    pool: 'teen',
    section: 'reading',
    textId: 'r-ta2',
    prompt: 'Why was the site slow at first?',
    options: [
      'The photos were too big',
      'The text was too long',
      'The phones were old',
      'There were too many pages',
    ],
    correct: 0,
  },
  {
    id: 'ta2-r3',
    band: 'A2',
    pool: 'teen',
    section: 'reading',
    textId: 'r-ta2',
    prompt: 'What do students use the site for?',
    options: [
      'To take photos',
      'To check which books are free',
      'To write the text',
      'To buy books',
    ],
    correct: 1,
  },

  // ------------------------------------------------------------------ teen B1
  {
    id: 'tb1-g1',
    band: 'B1',
    pool: 'teen',
    section: 'grammar',
    prompt: 'I ___ never ___ a game before.',
    options: ['have / made', 'has / made', 'am / making', 'did / make'],
    correct: 0,
  },
  {
    id: 'tb1-g2',
    band: 'B1',
    pool: 'teen',
    section: 'grammar',
    prompt: 'If I finish my project, I ___ it to the class.',
    options: ['show', 'will show', 'showed', 'would show'],
    correct: 1,
  },
  {
    id: 'tb1-g3',
    band: 'B1',
    pool: 'teen',
    section: 'grammar',
    prompt: 'The app ___ by a team of students last year.',
    options: ['build', 'built', 'was built', 'is building'],
    correct: 2,
  },
  {
    id: 'tb1-g4',
    band: 'B1',
    pool: 'teen',
    section: 'grammar',
    prompt: 'She asked me where I ___ the file.',
    options: ['save', 'saved', 'had saved', 'will save'],
    correct: 2,
  },
  {
    id: 'tb1-v1',
    band: 'B1',
    pool: 'teen',
    section: 'vocabulary',
    prompt: 'A set of steps that a computer follows to solve a problem.',
    options: ['algorithm', 'archive', 'adapter', 'account'],
    correct: 0,
  },
  {
    id: 'tb1-v2',
    band: 'B1',
    pool: 'teen',
    section: 'vocabulary',
    prompt: 'A program that damages files or steals information.',
    options: ['virus', 'driver', 'backup', 'browser'],
    correct: 0,
  },
  {
    id: 'tb1-v3',
    band: 'B1',
    pool: 'teen',
    section: 'vocabulary',
    prompt: 'To keep something safe from other people.',
    options: ['secure', 'share', 'select', 'store'],
    correct: 0,
  },
  {
    id: 'tb1-r1',
    band: 'B1',
    pool: 'teen',
    section: 'reading',
    textId: 'r-tb1',
    prompt: 'Why did Youssef stop copying examples?',
    options: [
      'He ran out of examples',
      'He did not understand them',
      'His teacher told him to stop',
      'They were too difficult to find',
    ],
    correct: 1,
  },
  {
    id: 'tb1-r2',
    band: 'B1',
    pool: 'teen',
    section: 'reading',
    textId: 'r-tb1',
    prompt: 'How long did it take before he had a game his friends wanted to play?',
    options: ['Two weeks', 'Three months', 'Eight months', 'Two years'],
    correct: 2,
  },
  {
    id: 'tb1-r3',
    band: 'B1',
    pool: 'teen',
    section: 'reading',
    textId: 'r-tb1',
    prompt: 'What did Youssef conclude about the difficult weeks?',
    options: [
      'They were a waste of time',
      'They taught him more than the easy ones',
      'They made him stop coding',
      'They were caused by bad examples',
    ],
    correct: 1,
  },

  // ------------------------------------------------------------------ teen B2
  {
    id: 'tb2-g1',
    band: 'B2',
    pool: 'teen',
    section: 'grammar',
    prompt: 'If I ___ more time, I would test the program again.',
    options: ['have', 'had', 'would have', 'will have'],
    correct: 1,
  },
  {
    id: 'tb2-g2',
    band: 'B2',
    pool: 'teen',
    section: 'grammar',
    prompt: 'The team ___ the update by Friday, but the server failed.',
    options: ['would finish', 'would have finished', 'will finish', 'have finished'],
    correct: 1,
  },
  {
    id: 'tb2-g3',
    band: 'B2',
    pool: 'teen',
    section: 'grammar',
    prompt: 'She denied ___ the file without permission.',
    options: ['to delete', 'deleting', 'delete', 'deleted'],
    correct: 1,
  },
  {
    id: 'tb2-g4',
    band: 'B2',
    pool: 'teen',
    section: 'grammar',
    prompt: 'The manager insisted that the report ___ checked before it was sent.',
    options: ['is', 'be', 'was being', 'will be'],
    correct: 1,
  },
  {
    id: 'tb2-v1',
    band: 'B2',
    pool: 'teen',
    section: 'vocabulary',
    prompt: 'A weakness in a system that someone could use to attack it.',
    options: ['vulnerability', 'variety', 'validity', 'velocity'],
    correct: 0,
  },
  {
    id: 'tb2-v2',
    band: 'B2',
    pool: 'teen',
    section: 'vocabulary',
    prompt: 'Information that a system collects about the people who use it.',
    options: ['data', 'device', 'display', 'document'],
    correct: 0,
  },
  {
    id: 'tb2-v3',
    band: 'B2',
    pool: 'teen',
    section: 'vocabulary',
    prompt: 'To make a process work with less human effort.',
    options: ['automate', 'accumulate', 'associate', 'approximate'],
    correct: 0,
  },
  {
    id: 'tb2-r1',
    band: 'B2',
    pool: 'teen',
    section: 'reading',
    textId: 'r-tb2',
    prompt: 'What is the writer\u2019s main point about recommendation systems?',
    options: [
      'They act independently of the people who built them',
      'They repeat the patterns their designers chose to reward',
      'They are too complicated for engineers to measure',
      'They are harmless because nobody chooses their targets',
    ],
    correct: 1,
  },
  {
    id: 'tb2-r2',
    band: 'B2',
    pool: 'teen',
    section: 'reading',
    textId: 'r-tb2',
    prompt: 'According to the text, who sets the objective the system optimises?',
    options: [
      'Only the engineers',
      'The public, through consultation',
      'Product managers, advertisers and the company',
      'The teenager who watches the videos',
    ],
    correct: 2,
  },
  {
    id: 'tb2-r3',
    band: 'B2',
    pool: 'teen',
    section: 'reading',
    textId: 'r-tb2',
    prompt: 'What does the writer say about the timing of the discussion?',
    options: [
      'It should start before the code is written',
      'It should wait until the damage is visible',
      'It should be left to the software',
      'It has already been completed',
    ],
    correct: 0,
  },
];

/** Items available to one pool, grouped by band. */
export function itemsByBand(pool: Pool): Record<Band, PlacementItem[]> {
  const out = { A1: [], A2: [], B1: [], B2: [] } as Record<Band, PlacementItem[]>;
  for (const item of ITEMS) {
    if (item.pool === pool) out[item.band].push(item);
  }
  return out;
}

export function findItem(id: string): PlacementItem | undefined {
  return ITEMS.find((item) => item.id === id);
}

export function findText(id: string): ReadingText | undefined {
  return READING_TEXTS.find((text) => text.id === id);
}

/**
 * The shape served to the browser: everything except the answer key.
 *
 * The prompt and options of a reading item are served together with its text, so
 * the reader never has to hold two screens in their head.
 */
export function toServedItem(item: PlacementItem): ServedItem {
  const text = item.textId ? findText(item.textId) : undefined;
  return {
    id: item.id,
    section: item.section,
    prompt: item.prompt,
    options: item.options,
    text: text ? { id: text.id, title: text.title, body: text.body } : undefined,
  };
}
