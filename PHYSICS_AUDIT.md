# CYMA physics audit

The dish in the model is 12 cm across and filled to 5 mm of water. Surface tension over density is 7.2×10⁻⁵ m³/s². Color names such as “solar plexus” are labels for the interface. They are not resonances of this dish.

## What a pure tone was doing

A 528 Hz tone was drawn as an 8-fold star with about 19 rings. A 440 Hz tone was also forced into a high fold-count. The fold was chosen from a lookup on the ring count (`symmetryOrder`), not from the driven wave number.

That is not a Faraday pattern. In a cell this wide, a single capillary frequency above onset selects **squares** (Edwards & Fauve; Kudrolli & Gollub; Binks & van de Water). Eight-, ten- and twelve-fold figures are quasi-patterns, and they show up when **two** frequencies drive the surface at a ratio that does not lock to a lattice. A pure sine does not make them. Hans Jenny’s and CymaScope photographs of a pure tone in a small cell are rings or a simple polygon; in a wide cell they are a fine lattice whose spacing follows the wavelength.

Severity: high.

Fix: one frequency above onset is a square lattice at the Faraday wave number. The count of waves across the dish is k a / π and it rises with frequency: 50 Hz → 12 waves, 100 Hz → 20, 200 Hz → 33, 432 Hz → 56, 528 Hz → 64, 1000 Hz → 98.

## Dispersion and the subharmonic

The old dispersion was the deep-water formula ω² = g k + (σ/ρ) k³, with no depth. Ring count was then scaled so that a 100 Hz response drew 10 rings, and capped at 26. Higher tones piled up on that cap, so 528 Hz and 1000 Hz could not both be honest.

The relation used now is

ω² = (g k + (σ/ρ) k³) tanh(k h)

with h = 5 mm. For this depth the gravity–capillary crossover is about 13 Hz. Every musical tone in the app is on the capillary side of that, which is why squares, not long gravity rolls, are the single-frequency pattern.

Faraday’s instability answers at f/2 (the subharmonic tongue of the Mathieu equation; Benjamin & Ursell). Below about 16 Hz of drive the subharmonic is only a few hertz, the harmonic tongue has the lower threshold (Kumar & Tuckerman), and the response is taken at f itself. A 440 Hz tone still responds at 220 Hz.

Severity: high.

The measured crest spacing along a radius of the height field matches 2π/(k a) to within 1% from 50 Hz through 1000 Hz.

## The wall

The old radial profile was a Bessel function pinned to J_m(k a) = 0, so the height was forced to zero at the wall, and the order m was arbitrary. A free surface against a vertical wall has zero radial slope: J′_m(k a) = 0.

In this dish that boundary condition only picks the pattern when fewer than about four wavelengths fit (a few hertz). The nearest eigenmode (m, n) is chosen then, and the rendered argument is a zero of J′_m. At musical frequencies many waves fit, the wall is only a circular mask, and the interior is the lattice. Using one global Bessel mode there was the mistake that produced the invented 8-fold star.

Severity: high for the invented order. Medium for the boundary condition, which now applies in the few-wave regime.

## Two tones, chords, and consonance

Simple integer ratios lock. The two (or three) square lattices share a phase and the same axes, so the figure is a periodic superlattice. An octave is the special case: a second drive near 2:1 is the classic route to hexagons, so an octave is a hexagonal lattice at the lower wave number.

A minor second, or any pair closer than about 10% and more than about 1 Hz, is not a new polygon. Both frequencies sit in the same band, so the dish shows one square lattice, pulsing at |f1−f2|, with a few dislocations. A tritone or a cluster has no shared subharmonic. Those are drawn as stripes at incommensurate angles whose phase drifts. That is the quasi-periodic, unlocked regime, not a second invented star.

The Plomp–Levelt score still decides lock versus drift, so a fifth and a tritone stay obviously different. The score is a musical measure. The picture it selects is the physical one: locked lattice versus drifting quasi-pattern.

Severity: high.

A 90° or 60° autocorrelation of the height field is 1.000 for a pure tone, a fifth, a fourth, a major third, an octave, and a major triad. It is about 0.00 for a tritone and about 0.02 for a cluster. A minor second sits near 0.5: still a lattice, but no longer a clean superlattice. Over half a second the fifth does not move; the tritone does.

## Binaural tones

The two ear tones are not mixed in the air, and the beat a listener hears with headphones is neural. The dish cannot show a neural beat. The choice here is to let both oscillators drive the water, as if they were played into the dish together. A 200 Hz / 210 Hz pair is then an acoustic 10 Hz beat of one capillary lattice. The hint under the sliders says so.

Severity: medium. The behavior was undocumented and the pattern was forced to a perfect score of 1, which hid the beat.

## Amplitude

Below the onset threshold the old view either went still or kept the idle drip. A weak tone should show only the forced meniscus: small concentric waves at the drive frequency, strongest at the wall.

Just above onset the lattice is ordered. Far above onset, square patterns break into defect chaos and, at still higher drive, the surface throws droplets (Kudrolli & Gollub). The plan now keeps a meniscus below amplitude 0.22, a clean lattice through the normal listening range, and a breaking pattern only when the drive is very strong. The default volume sits in the clean range. Full volume is allowed to disorder.

High wave numbers are viscously softer (damping grows like k²) but not erased. A fine pattern also fades back to the drip a little faster than a coarse one.

Severity: high for the missing meniscus and the missing loud regime. Medium for viscosity.

## The idle drip

A drop launches a packet. On deep water the short capillary waves have the higher group speed, so they run out ahead of the longer gravity waves, and they also die sooner. The old ripple used one speed for every crest.

The drip is still slowed down so the eye can follow it across the dish. A real capillary ring would cross 6 cm in a fraction of a second. The order is physical: a tight train in front, a broader and longer-lived train behind. That time stretch is artistic.

Severity: medium.

## Light

The old frame filled the disk with the frequency color. Nodal lines did not read as a photograph. The dish is now dark water. Crests take the light, with a specular highlight from a lamp above the surface, and the frequency color only tints those crests. Below onset the meniscus stays dim. The idle surface is silver-blue water rather than the selected chakra color.

Severity: high.

Resolution of the height grid is 304 points across so that a 200 Hz square still has several pixels per cell. A 1000 Hz lattice is only a few pixels per wave. It is finer than 528 Hz and it is not aliased into a false coarse star, but it is at the edge of what this grid can show. That limit is deliberate: a phone should still be able to paint the dish every frame.

## Mandala

Mandala is not a second dish model and it is not a designed star. It is a picture of the measured spectrum. The Physical view remains the Faraday lattice. The line under the switch says so.

What each visual property is driven by:

- Which partials appear: the live analyser (YIN plus interpolated FFT peaks), the same path the microphone uses, for the mic, the tone, a file, binaural tones, and chants. A peak is kept when clarity is above 0.45 and the peak is within 36 dB of the loudest. The analyser keeps 16 peaks, which is the measurement window, not a petal budget.
- Fundamental: the lowest partial that is at least a fifth as strong as the loudest one.
- Ring spacing of a layer: the dish dispersion at that partial’s Faraday response, `k a` with `ω² = (gk + σk³/ρ) tanh(kh)`. Spacing is `2π/(k a)` across the radius. It is not rounded into a ring budget.
- Fold count: harmonic number `n` when the partial sits within 35 cents of `n` times the fundamental. A simple ratio (2:1, 3:2, 4:3, 5:4, 6:5, 5:3, 8:5, and the integer harmonics through 8) within 18 cents uses that integer as the fold. Nothing else is snapped to a favorite shape.
- Recursion depth: how many of those partials clear the analyser (above the noise floor, within 36 dB of the loudest, up to the 16 peaks it keeps). Each one is its own layer, finer when its frequency is higher, nested in the fundamental’s rings.
- Brightness and line weight: the partial’s measured magnitude, left as measured. Layers are not divided by their sum, and a frame is not rescaled so that every spectrum peaks at the same white. Each partial is drawn as a narrow ridge of its own wave. The ridge width is a fixed fraction of that partial’s wavelength (never wider than the grid can sample), so a higher frequency stays a finer line and one partial does not paint over the next. The fold is drawn as that many lobes, narrowed by the same fixed power at every pitch, so the lobes stay countable instead of blending into a disk.
- Dissonance: a partial that is not a harmonic and not a simple ratio keeps its own wavelength. Its rings and its nearest-integer fold both advance at the residual, `|f − n f0|`, so the figure turns at that rate instead of freezing into a star. A slow residual (under 16 Hz) also pulses the whole figure at that beat. Faster residuals are not given an extra amplitude strobe. No noise coat is added.
- The readout under the switch prints the measured fundamental, the partials, the ratios, the folds, and the depth.

Removed from the previous Mandala: the fold ladder that turned 100 Hz into 6 petals and 528 Hz into 8, the ring count clamped between 3 and 16, the petal order clamped at 16, the fixed radial index (2 or 3) that ignored wavelength, the octave rule that doubled a bucket and then capped it at 16, the invented dissonant orders `(hz/7) mod 8`, and the division of every layer by the total magnitude.

## What is still not a measurement

- Chakra names and their colors.
- The drip’s clock, which is slower than a real ring.
- The circular crop of a lattice. The wall condition is enforced only when a single Bessel mode fits.
- How hard a tritone breaks the Physical lattice. That view stays unlocked and quasi-periodic; the stripe angle is still chosen so a fifth and a tritone differ in one frame. Mandala does not use that angle. An unlocked Mandala partial turns at its measured residual.
- Microphone levels that have already passed the noise gate are lifted just above onset, so speech draws a pattern instead of a meniscus.
