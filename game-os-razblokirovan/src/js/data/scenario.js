import data from './scenario.json';
import { validateScenario } from '../core/scenario-format.js';

export const SCENARIO = validateScenario(data);
