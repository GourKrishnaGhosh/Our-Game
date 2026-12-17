import assert from "node:assert/strict";
import test from "node:test";
import { soundEngine } from "../src/world/soundEngine.ts";

test("SoundEngine: muting toggle and persistence methods behave safely", () => {
  const initialMuted = soundEngine.isMuted();

  soundEngine.setMuted(true);
  assert.equal(soundEngine.isMuted(), true);

  const toggled = soundEngine.toggleMute();
  assert.equal(toggled, false);
  assert.equal(soundEngine.isMuted(), false);

  soundEngine.setMuted(initialMuted);
});

test("SoundEngine: sound effects safely no-op in headless test environment without throwing", () => {
  assert.doesNotThrow(() => {
    soundEngine.playClick();
    soundEngine.playBuild();
    soundEngine.playUpgrade();
    soundEngine.playDemolish();
    soundEngine.playRoadPave();
    soundEngine.playAviation();
    soundEngine.playCelebration();
    soundEngine.playDayAdvance();
    soundEngine.playAlert();
  });
});
