import { serve } from '../service.mjs';
import {
  claim,
  mature,
  noTransaction,
  pledge,
  receiveAssignment,
  redeem,
} from './actions.mjs';
await serve(
  'fidc',
  {
    3: noTransaction,
    4: pledge,
    5: noTransaction,
    6: redeem,
    7: mature,
    9: claim,
  },
  { 'scd/assignment': (body) => receiveAssignment(body.id, body) },
);
