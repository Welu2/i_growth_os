import { prepareResearchCourse, materialSchema, type CourseOptions } from '../../src/domain/researchCourse';
export const options: CourseOptions = { topic: 'Learn chess', minutes: 30, days: 2, level: 'beginner' as const, language: 'English', formats: ['text', 'video'] };
export const outline = { title: 'Chess from the beginning', modules: [{ title: 'Meet the pieces', readingUrls: ['https://handbook.fide.com/chapter/E012023'], lessons: [{ title: 'Moving the knight', objective: 'Recognize a knight move' }, { title: 'Finding a fork', objective: 'Find two targets in one move' }] }] };
export const course = () => prepareResearchCourse(outline, options, 'fixture');
export const material = () => materialSchema.parse({
  sections: [{ heading: 'The knight’s move', text: 'A knight moves two squares in one direction and one square across. This makes an L shape. It can jump over other pieces, so the pieces between its start and destination do not block it.', sourceIds: ['web-1'] }, { heading: 'Choosing a landing square', text: 'Start with an empty board and mark each possible destination. A knight on d4 can reach eight squares. Check the file and rank separately before deciding whether a move is possible.', sourceIds: ['web-1'] }],
  example: { title: 'From d4 to f5', scenario: 'Imagine a knight on d4 on an otherwise empty board. We will identify one legal destination.', steps: ['Move your attention two files right, from d to f, without moving the piece yet.', 'Then move one rank up, from rank 4 to rank 5. The knight can land on f5.'], sourceIds: ['web-1'] },
  practice: { instructions: 'Draw a board, put a knight on d4 and mark each square it can reach. Explain one move aloud.', criteria: 'Identify one legal move and explain its L shape.', minutes: 10 },
  quiz: [{ question: 'Can a knight move from d4 to f5?', choices: ['Yes', 'No'], answer: 0, explanation: 'Yes. The change is two files and one rank, which is a legal knight move.', sourceIds: ['web-1'] }],
  sources: [{ id: 'web-1', title: 'Chess rules', url: 'https://handbook.fide.com/chapter/E012023', retrieved: true }], researchedAt: 1800000000000, model: 'fixture',
});
