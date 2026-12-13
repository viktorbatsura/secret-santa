// participants.json is not in Git (it holds the real usernames). See participants.example.json.
import raw from '../participants.json';
import { buildConfig } from './participants.js';

export const CONFIG = buildConfig(raw);
