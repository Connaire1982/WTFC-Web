// History quiz. Questions come from the CMS. Placeholder questions stay clearly marked.

const londonDate = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

function weekId(date) {
  const d = new Date(date + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return 'week-' + d.toISOString().slice(0, 10);
}

export function historyConfig(play) {
  const cadence = play && play.historyQuizCadence === 'weekly' ? 'weekly' : 'daily';
  const questions = (play && play.historyQuizQuestions) || [];
  return { cadence, questions: questions.filter(q => q && q.question && q.answer && (q.options || []).length) };
}

// The quiz stays hidden until the club has at least one verified question in the CMS.
export function historyReady(play) {
  return historyConfig(play).questions.some(q => q.placeholder !== true && q.verified === true);
}

export function currentRound(play, date) {
  const cfg = historyConfig(play);
  const day = date || londonDate();
  const roundId = cfg.cadence === 'weekly' ? weekId(day) : day;
  const live = cfg.questions.filter(q => q.placeholder !== true && q.verified === true);
  const pool = live.length ? live : cfg.questions.filter(q => q.placeholder === true);
  const take = cfg.cadence === 'weekly' ? pool.slice(0, 5) : pool.slice(0, 3);
  return {
    roundId,
    cadence: cfg.cadence,
    placeholderOnly: !live.length,
    questions: take.map(q => ({
      id: q.id,
      question: q.question,
      options: q.options,
      explanation: q.explanation || '',
      placeholder: q.placeholder === true,
    })),
    answers: Object.fromEntries(take.map(q => [q.id, q.answer])),
  };
}

export function publicRound(round) {
  return {
    roundId: round.roundId,
    cadence: round.cadence,
    placeholderOnly: round.placeholderOnly,
    questions: round.questions.map(q => ({ id: q.id, question: q.question, options: q.options, placeholder: q.placeholder })),
  };
}

export function gradeHistory(round, answers) {
  let score = 0;
  const detail = round.questions.map(q => {
    const given = String((answers && answers[q.id]) || '');
    const correct = given === round.answers[q.id];
    if (correct) score += 1;
    return { id: q.id, correct, answer: round.answers[q.id], explanation: q.explanation, placeholder: q.placeholder };
  });
  return { score, total: round.questions.length, detail };
}
