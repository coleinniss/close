// Every screen the router can show, by name.
import {
  landingScreen,
  authScreen,
  joinScreen,
  inviteScreen,
  installScreen,
} from "./setup.js";
import { homeScreen, voiceScreen } from "./home.js";
import { doodleScreen } from "./doodle.js";
import { ritualScreen } from "./ritual.js";
import { keepsakesScreen, monthScreen } from "./keepsakes.js";
import { settingsScreen } from "./settings.js";

export const SCREENS = {
  landing: landingScreen,
  auth: authScreen,
  join: joinScreen,
  invite: inviteScreen,
  install: installScreen,
  home: homeScreen,
  voice: voiceScreen,
  doodle: doodleScreen,
  ritual: ritualScreen,
  keep: keepsakesScreen,
  month: monthScreen,
  settings: settingsScreen,
};
