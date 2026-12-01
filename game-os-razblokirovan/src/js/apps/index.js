import { os } from '../core/os.js';
import messages from './messages.js';
import phone from './phone.js';
import safari from './safari.js';
import notes from './notes.js';
import photos from './photos.js';
import maps from './maps.js';
import wallet from './wallet.js';
import voice from './voice.js';
import health from './health.js';
import calendar from './calendar.js';
import weather from './weather.js';
import settings from './settings.js';
import calculator from './calculator.js';

export function registerApps() {
  [messages, phone, safari, notes, photos, maps, wallet, voice, health, calendar, weather, settings, calculator].forEach((a) => os.register(a));
}
