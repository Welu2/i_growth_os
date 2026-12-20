import { useState } from 'react';
import type { LessonMaterial } from '../domain/researchCourse';

export function ResearchMaterial({ material }: { material: LessonMaterial }) {
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const citations = (ids: string[]) => <p className="lesson-citations">Sources: {ids.map((id, i) => { const source = material.sources.find((s) => s.id === id)!; return <a key={id} href={source.url} target="_blank" rel="noopener noreferrer">{i > 0 ? ' · ' : ''}{source.title}</a>; })}</p>;
  return <div className="authored-material stack"><p className="fine-print">AI-written lesson · web research {new Date(material.researchedAt).toLocaleDateString()}. Examples and exercises are generated teaching aids.</p>{material.sections.map((section, i) => <section key={i}><h4>{section.heading}</h4>{section.text.split('\n').filter(Boolean).map((p, n) => <p key={n}>{p}</p>)}{citations(section.sourceIds)}</section>)}
    <section className="worked-example"><span className="eyebrow">Worked example</span><h4>{material.example.title}</h4><p>{material.example.scenario}</p><ol>{material.example.steps.map((step, i) => <li key={i}>{step}</li>)}</ol>{citations(material.example.sourceIds)}</section>
    <section><h4>Check your understanding</h4>{material.quiz.map((q, i) => <fieldset className="lesson-quiz" key={i}><legend>{q.question}</legend>{q.choices.map((choice, n) => <label key={n}><input type="radio" name={`quiz-${i}`} checked={answers[i] === n} onChange={() => setAnswers({ ...answers, [i]: n })} />{choice}</label>)}{answers[i] !== undefined && <div role="status"><strong>{answers[i] === q.answer ? 'Correct.' : `Try again. The answer is: ${q.choices[q.answer]}.`}</strong><p>{q.explanation}</p>{citations(q.sourceIds)}</div>}</fieldset>)}</section>
    <details><summary>Research sources</summary><p>These pages were retrieved by the research provider. Citations do not guarantee every AI statement is correct.</p><ul>{material.sources.map((s) => <li key={s.id}><a href={s.url} target="_blank" rel="noopener noreferrer">{s.title}</a> · {s.retrieved ? 'Page retrieved' : 'Search source'}</li>)}</ul></details>
  </div>;
}
