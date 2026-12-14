# Human chant sources

CYMA uses human vocal recordings for chant playback. The stated CYMA frequency
is octave-folded into an adult male vocal register; the water visualization
continues to use the stated frequency.

- `human-aum-528.mp3` — “AUM_02_528Hz” by Lamat, Freesound sound 145785.
  Human AUM recording, CC0 1.0. The audible fundamental in the sampled passage
  is approximately 129 Hz; “528Hz” is retained as the source title, not treated
  as the voice's measured fundamental.
- `monk-om.mp3` — “Monk Om” by Iwan Gabovitch (qubodup), Freesound sound
  191662, CC BY 4.0. Preview derivative used by CYMA. Audible fundamental is
  approximately 90 Hz.

Source pages:

- https://freesound.org/people/Lamat/sounds/145785/
- https://freesound.org/people/qubodup/sounds/191662/

## Registered analysis tracks

Each recording has a generated `.analysis.json` companion sampled every 50 ms.
The track stores the measured fundamental, RMS envelope, pitch clarity, and six
dominant spectral peaks. Chant playback reads this data in sync with the audio
loop and scales every measured frequency to the selected chant's registered
water frequency. Generate the tracks with:

```sh
node scripts/analyze-chants.mjs assets/audio/human-aum-528.mp3 assets/audio/monk-om.mp3
```
