import './survey-fields.css';
import type { Rating, SurveyAnswers } from '../../../shared/contracts.js';
import { surveyScale, type SurveyQuestion } from '../../../shared/walk-survey.js';

export function surveyFields(questions: readonly SurveyQuestion[], answers: SurveyAnswers, phase: 'before' | 'after') {
  const first = surveyScale[0], last = surveyScale[surveyScale.length - 1];
  const rows = questions.map(question => {
    const name = phase + '-' + question.id;
    const value = answers[question.id];
    const ratings = surveyScale.map(option => `
      <label class="survey-choice"><input type="radio" name="${name}" data-survey-answer="${question.id}" value="${option.value}" ${value === option.value ? 'checked' : ''}>
        <span aria-hidden="true">${option.value}</span><span class="sr-only">${option.value} · ${option.label}</span></label>`).join('');
    return `<fieldset class="survey-question" data-survey-question="${question.id}">
      <legend>${question.prompt}</legend><div class="survey-options">${ratings}
        <label class="survey-choice survey-unanswered"><input type="radio" name="${name}" data-survey-answer="${question.id}" value="" ${value == null ? 'checked' : ''}><span>응답 안 함</span></label>
      </div></fieldset>`;
  }).join('');
  return `<div class="walk-survey-fields">
    <div class="survey-scale-guide" aria-label="응답 눈금"><span><b>${first.value}</b> ${first.label}</span><span><b>${last.value}</b> ${last.label}</span></div>
    ${rows}</div>`;
}

export function readSurveyAnswers(container: ParentNode): SurveyAnswers {
  const answers: SurveyAnswers = {};
  for (const input of container.querySelectorAll<HTMLInputElement>('input[data-survey-answer]:checked')) {
    const value = Number(input.value);
    if (Number.isInteger(value) && value >= 1 && value <= 5) answers[input.dataset.surveyAnswer!] = value as Rating;
  }
  return answers;
}
