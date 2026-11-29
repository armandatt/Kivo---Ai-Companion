# Focus sounds

Every focus sound is made in the browser with Web Audio
(`apps/web/lib/focus/soundscapes.ts`). There are **no recordings**, so there is
nothing to license, nothing to download, and nothing to attribute.

| Sound | What it is made of |
|---|---|
| Rain | Pink noise without its rumble or hiss, plus random drops (short band-passed noise bursts) |
| Forest | Band-passed pink noise moving slowly (leaves), plus occasional bird chirps (sine sweeps) |
| Ocean | Low-passed brown noise swelling every ~13 s, plus the hiss of a breaking wave |
| Fireplace | Low-passed brown noise, flickering, plus crackles (very short high-passed bursts) |
| Café | Room tone, six distant voices (pink noise through two formant bands, gated in 120–260 ms syllables, in phrases with pauses), cups and spoons (three inharmonic sine partials, ringing briefly) |
| Brown noise | Low-passed brown noise |
| White noise | Low-passed white noise |

## 29 Nov changes

- **Café sounded like wind.** It was band-passed pink noise with a slow wobble,
  which is how wind is made. Talk is noise shaped like vowels and cut into
  syllables, so café is now built that way, with clinks.
- **Loops are seamless.** Each noise buffer is 6 s and loops. Brown noise
  jumped at the loop point (a tick every 6 s). Buffers are now generated
  0.25 s longer and the tail is cross-faded into the start (`seamless`,
  equal-power), held by `soundscapes.test.ts`.
- **Even loudness.** Each sound's steady layers were measured offline as
  K-weighted RMS (the ITU BS.1770 curve LUFS uses) and evened to rain's with
  `LEVEL`: before, forest was 7.7 dB under rain, brown noise 5.1 dB over,
  white noise and fire about 2 dB over, café about 3 dB under. Random events
  (drops, crackles, voices) were estimated, not measured; fine-tune `LEVEL`
  by ear if one still stands out.

A real café recording would need a properly licensed source (Freesound CC0
needs an account to download; Wikimedia Commons had none). If one is chosen,
record its URL, author and licence here.
