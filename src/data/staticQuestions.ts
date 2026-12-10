import { validateQuestionBank } from './questions';
import bank from './questionsBank.json';

const result = validateQuestionBank(bank);
if (!result.valid) throw new Error(result.error);

export const STATIC_QUESTIONS = result.questions;
