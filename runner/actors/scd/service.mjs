import { serve } from '../service.mjs';
import { originate, receiveApproval } from './actions.mjs';
await serve(
  'scd',
  { 2: originate },
  { 'debtor/approval': ({ id, hash }) => receiveApproval(id, hash) },
);
