import { serve } from '../service.mjs';
import { approve, repay } from './actions.mjs';
await serve('debtor', { 1: approve, 8: repay });
